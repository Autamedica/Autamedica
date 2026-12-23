-- Ref #1049: End-to-end payment, attribution, settlement, and append-only ledger reconciliation.
--
-- Scope:
-- 1. Deduplicated minimized provider webhook event log (payment_webhook_events).
-- 2. 1:1 payment attribution registry captured at purchase and immutable after confirmation,
--    with audited correction RPC (payment_attributions).
-- 3. Explicit settlement/payout entity with resumable state machine and idempotency keys
--    (payment_settlements), preventing double payouts after mid-settlement failures.
-- 4. Strict append-only financial ledger (payment_ledger_entries) with compensating entries
--    referencing originals, plus immutability triggers on pharmacy_dispatch_financial_*.
-- 5. Additive columns and state-machine lifecycle guard on appointment_payments & doctor_earnings.
-- 6. Periodic reconciliation audit run table + qx reconciliation report RPC (zero PII).
-- 7. Strict RLS: payer reads own payments, beneficiary reads own settlements, admin reads
--    all finance rows, ledger/settlement writes via service_role/RPC only, anon denied.

BEGIN;

CREATE SCHEMA IF NOT EXISTS app_private;

-- ---------------------------------------------------------------------------
-- 1. Deduplicated, minimized provider webhook log
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL CHECK (provider IN ('mercadopago', 'manual', 'patient_wallet')),
  provider_event_id text NOT NULL CHECK (length(btrim(provider_event_id)) BETWEEN 1 AND 200),
  provider_payment_id text,
  event_type text NOT NULL CHECK (length(btrim(event_type)) BETWEEN 1 AND 80),
  payment_domain text NOT NULL DEFAULT 'unknown'
    CHECK (payment_domain IN ('appointment', 'pharmacy_dispatch', 'wallet_topup', 'subscription', 'unknown')),
  provider_status text,
  minimized_payload jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (
      jsonb_typeof(minimized_payload) = 'object'
      AND NOT (minimized_payload ?| ARRAY[
        'card', 'cardholder', 'card_number', 'security_code', 'cvv',
        'payer_email', 'email', 'phone', 'cpf', 'dni', 'identification'
      ])
    ),
  processing_status text NOT NULL DEFAULT 'received'
    CHECK (processing_status IN (
      'received', 'processed', 'ignored_duplicate', 'ignored_out_of_order', 'failed'
    )),
  duplicate_count integer NOT NULL DEFAULT 0 CHECK (duplicate_count >= 0),
  error_detail text,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  UNIQUE (provider, provider_event_id)
);

CREATE INDEX IF NOT EXISTS idx_payment_webhook_events_provider_payment
  ON public.payment_webhook_events (provider, provider_payment_id)
  WHERE provider_payment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payment_webhook_events_status_received
  ON public.payment_webhook_events (processing_status, received_at DESC);

ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.payment_webhook_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.payment_webhook_events TO service_role;

-- ---------------------------------------------------------------------------
-- 2. Payment attributions (1:1 active per payment, immutable once confirmed)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_attributions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_domain text NOT NULL CHECK (payment_domain IN ('appointment', 'pharmacy_dispatch')),
  payment_id uuid NOT NULL,
  idempotency_key text NOT NULL UNIQUE CHECK (length(btrim(idempotency_key)) BETWEEN 8 AND 180),
  origin_type text NOT NULL
    CHECK (origin_type IN ('direct', 'partner_qr', 'pharmacy', 'campaign', 'doctor_referral')),
  payer_id uuid,
  payee_doctor_id uuid REFERENCES public.doctors(id) ON DELETE RESTRICT,
  partner_id uuid REFERENCES public.commercial_referral_partners(id) ON DELETE RESTRICT,
  source_code text,
  campaign_code text,
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  locked_at timestamptz,
  correction_of_attribution_id uuid REFERENCES public.payment_attributions(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'superseded')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_attributions_active_payment
  ON public.payment_attributions (payment_domain, payment_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_payment_attributions_payer
  ON public.payment_attributions (payer_id, created_at DESC)
  WHERE payer_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payment_attributions_doctor
  ON public.payment_attributions (payee_doctor_id, created_at DESC)
  WHERE payee_doctor_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payment_attributions_partner
  ON public.payment_attributions (partner_id, created_at DESC)
  WHERE partner_id IS NOT NULL;

ALTER TABLE public.payment_attributions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.payment_attributions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.payment_attributions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.payment_attributions TO service_role;

DROP POLICY IF EXISTS "payment_attributions_select_payer_payee_or_admin" ON public.payment_attributions;
CREATE POLICY "payment_attributions_select_payer_payee_or_admin"
  ON public.payment_attributions
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.patients p
      WHERE p.id = payment_attributions.payer_id
        AND p.user_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM public.doctors d
      WHERE d.id = payment_attributions.payee_doctor_id
        AND d.user_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles pr
      WHERE pr.user_id = (SELECT auth.uid())
        AND pr.active IS TRUE
        AND pr.role IN ('admin', 'platform_admin', 'organization_admin')
    )
  );

CREATE OR REPLACE FUNCTION app_private.guard_payment_attribution_immutability()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'payment_attribution_cannot_be_deleted' USING ERRCODE = '42501';
  END IF;

  IF OLD.locked_at IS NOT NULL THEN
    IF current_setting('autamedica.audited_attribution_correction', true) IS DISTINCT FROM 'on' THEN
      RAISE EXCEPTION 'payment_attribution_locked_after_confirmation' USING ERRCODE = '42501';
    END IF;
    -- Even under audited correction, only status transition active -> superseded is permitted.
    IF NEW.status IS DISTINCT FROM 'superseded'
       OR OLD.status IS DISTINCT FROM 'active'
       OR NEW.payment_domain IS DISTINCT FROM OLD.payment_domain
       OR NEW.payment_id IS DISTINCT FROM OLD.payment_id
       OR NEW.origin_type IS DISTINCT FROM OLD.origin_type
       OR NEW.partner_id IS DISTINCT FROM OLD.partner_id
       OR NEW.source_code IS DISTINCT FROM OLD.source_code
       OR NEW.campaign_code IS DISTINCT FROM OLD.campaign_code
       OR NEW.amount_cents IS DISTINCT FROM OLD.amount_cents
       OR NEW.currency IS DISTINCT FROM OLD.currency THEN
      RAISE EXCEPTION 'payment_attribution_correction_must_append_new_row' USING ERRCODE = '42501';
    END IF;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.guard_payment_attribution_immutability()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_guard_payment_attribution_immutability ON public.payment_attributions;
CREATE TRIGGER trg_guard_payment_attribution_immutability
BEFORE UPDATE OR DELETE ON public.payment_attributions
FOR EACH ROW EXECUTE FUNCTION app_private.guard_payment_attribution_immutability();

-- ---------------------------------------------------------------------------
-- 3. Payment settlements / payouts (resumable state machine, no double payout)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_settlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key text NOT NULL UNIQUE CHECK (length(btrim(idempotency_key)) BETWEEN 8 AND 180),
  payment_domain text NOT NULL CHECK (payment_domain IN ('appointment', 'pharmacy_dispatch')),
  payment_id uuid NOT NULL,
  attribution_id uuid REFERENCES public.payment_attributions(id) ON DELETE RESTRICT,
  beneficiary_type text NOT NULL CHECK (beneficiary_type IN ('doctor', 'partner', 'pharmacy')),
  beneficiary_id uuid NOT NULL,
  doctor_earning_id uuid UNIQUE REFERENCES public.doctor_earnings(id) ON DELETE RESTRICT,
  commission_id uuid UNIQUE REFERENCES public.commercial_referral_commissions(id) ON DELETE RESTRICT,
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  gross_amount_cents integer NOT NULL CHECK (gross_amount_cents > 0),
  platform_fee_cents integer NOT NULL DEFAULT 0 CHECK (platform_fee_cents >= 0),
  processor_fee_cents integer NOT NULL DEFAULT 0 CHECK (processor_fee_cents >= 0),
  net_amount_cents integer NOT NULL
    CHECK (
      net_amount_cents >= 0
      AND net_amount_cents = gross_amount_cents - platform_fee_cents - processor_fee_cents
    ),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'settled', 'failed', 'reversed', 'cancelled')),
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  payout_reference text,
  payout_destination_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(payout_destination_snapshot) = 'object'),
  last_error text,
  initiated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  settled_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  processing_started_at timestamptz,
  settled_at timestamptz,
  reversed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (payment_domain, payment_id, beneficiary_type, beneficiary_id),
  CONSTRAINT payment_settlements_settled_requires_proof
    CHECK (status <> 'settled' OR (settled_at IS NOT NULL AND NULLIF(btrim(COALESCE(payout_reference, '')), '') IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS idx_payment_settlements_beneficiary_status
  ON public.payment_settlements (beneficiary_type, beneficiary_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payment_settlements_status_created
  ON public.payment_settlements (status, created_at ASC);

ALTER TABLE public.payment_settlements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.payment_settlements FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.payment_settlements TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.payment_settlements TO service_role;

DROP POLICY IF EXISTS "payment_settlements_select_beneficiary_or_admin" ON public.payment_settlements;
CREATE POLICY "payment_settlements_select_beneficiary_or_admin"
  ON public.payment_settlements
  FOR SELECT
  TO authenticated
  USING (
    (
      payment_settlements.beneficiary_type = 'doctor'
      AND EXISTS (
        SELECT 1 FROM public.doctors d
        WHERE d.id = payment_settlements.beneficiary_id
          AND d.user_id = (SELECT auth.uid())
      )
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles pr
      WHERE pr.user_id = (SELECT auth.uid())
        AND pr.active IS TRUE
        AND pr.role IN ('admin', 'platform_admin', 'organization_admin')
    )
  );

CREATE OR REPLACE FUNCTION app_private.guard_payment_settlement_state_machine()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'payment_settlement_cannot_be_deleted' USING ERRCODE = '42501';
  END IF;

  IF NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key
     OR NEW.payment_domain IS DISTINCT FROM OLD.payment_domain
     OR NEW.payment_id IS DISTINCT FROM OLD.payment_id
     OR NEW.beneficiary_type IS DISTINCT FROM OLD.beneficiary_type
     OR NEW.beneficiary_id IS DISTINCT FROM OLD.beneficiary_id
     OR NEW.currency IS DISTINCT FROM OLD.currency
     OR NEW.gross_amount_cents IS DISTINCT FROM OLD.gross_amount_cents
     OR NEW.platform_fee_cents IS DISTINCT FROM OLD.platform_fee_cents
     OR NEW.processor_fee_cents IS DISTINCT FROM OLD.processor_fee_cents
     OR NEW.net_amount_cents IS DISTINCT FROM OLD.net_amount_cents THEN
    RAISE EXCEPTION 'payment_settlement_identity_or_amount_immutable' USING ERRCODE = '42501';
  END IF;

  IF OLD.status IS DISTINCT FROM NEW.status THEN
    IF OLD.status = 'pending' AND NEW.status NOT IN ('processing', 'cancelled', 'settled') THEN
      RAISE EXCEPTION 'invalid_settlement_transition:%->%', OLD.status, NEW.status USING ERRCODE = '22023';
    ELSIF OLD.status = 'processing' AND NEW.status NOT IN ('settled', 'failed') THEN
      RAISE EXCEPTION 'invalid_settlement_transition:%->%', OLD.status, NEW.status USING ERRCODE = '22023';
    ELSIF OLD.status = 'failed' AND NEW.status NOT IN ('processing', 'cancelled') THEN
      RAISE EXCEPTION 'invalid_settlement_transition:%->%', OLD.status, NEW.status USING ERRCODE = '22023';
    ELSIF OLD.status = 'settled' AND NEW.status NOT IN ('reversed') THEN
      RAISE EXCEPTION 'settlement_already_settled_cannot_repay:%->%', OLD.status, NEW.status USING ERRCODE = '42501';
    ELSIF OLD.status IN ('reversed', 'cancelled') THEN
      RAISE EXCEPTION 'settlement_terminal_state:%->%', OLD.status, NEW.status USING ERRCODE = '42501';
    END IF;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.guard_payment_settlement_state_machine()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_guard_payment_settlement_state_machine ON public.payment_settlements;
CREATE TRIGGER trg_guard_payment_settlement_state_machine
BEFORE UPDATE OR DELETE ON public.payment_settlements
FOR EACH ROW EXECUTE FUNCTION app_private.guard_payment_settlement_state_machine();

-- ---------------------------------------------------------------------------
-- 4. Strict append-only financial ledger (payment_ledger_entries)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_ledger_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key text NOT NULL UNIQUE CHECK (length(btrim(idempotency_key)) BETWEEN 8 AND 200),
  payment_domain text NOT NULL CHECK (payment_domain IN ('appointment', 'pharmacy_dispatch')),
  payment_id uuid NOT NULL,
  attribution_id uuid REFERENCES public.payment_attributions(id) ON DELETE RESTRICT,
  settlement_id uuid REFERENCES public.payment_settlements(id) ON DELETE RESTRICT,
  entry_type text NOT NULL CHECK (entry_type IN (
    'payment_gross',
    'platform_fee',
    'processor_fee',
    'partner_commission',
    'settlement_accrual',
    'settlement_payout',
    'refund_gross',
    'refund_fee_reversal',
    'chargeback_gross',
    'adjustment_compensating'
  )),
  direction text NOT NULL CHECK (direction IN ('credit', 'debit')),
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  payer_id uuid,
  payee_id uuid,
  compensates_entry_id uuid REFERENCES public.payment_ledger_entries(id) ON DELETE RESTRICT,
  provider_event_id text,
  evidence_reference text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payment_ledger_entries_payment
  ON public.payment_ledger_entries (payment_domain, payment_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_payment_ledger_entries_currency_type
  ON public.payment_ledger_entries (currency, entry_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payment_ledger_entries_settlement
  ON public.payment_ledger_entries (settlement_id)
  WHERE settlement_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payment_ledger_entries_compensates
  ON public.payment_ledger_entries (compensates_entry_id)
  WHERE compensates_entry_id IS NOT NULL;

ALTER TABLE public.payment_ledger_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.payment_ledger_entries FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.payment_ledger_entries TO authenticated;
GRANT SELECT, INSERT ON TABLE public.payment_ledger_entries TO service_role;

DROP POLICY IF EXISTS "payment_ledger_entries_select_scoped" ON public.payment_ledger_entries;
CREATE POLICY "payment_ledger_entries_select_scoped"
  ON public.payment_ledger_entries
  FOR SELECT
  TO authenticated
  USING (
    (
      payment_ledger_entries.entry_type IN ('payment_gross', 'refund_gross', 'chargeback_gross')
      AND EXISTS (
        SELECT 1 FROM public.patients p
        WHERE p.id = payment_ledger_entries.payer_id
          AND p.user_id = (SELECT auth.uid())
      )
    )
    OR EXISTS (
      SELECT 1 FROM public.doctors d
      WHERE d.id = payment_ledger_entries.payee_id
        AND d.user_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles pr
      WHERE pr.user_id = (SELECT auth.uid())
        AND pr.active IS TRUE
        AND pr.role IN ('admin', 'platform_admin', 'organization_admin')
    )
  );

CREATE OR REPLACE FUNCTION app_private.reject_payment_ledger_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  RAISE EXCEPTION 'payment_ledger_is_append_only' USING ERRCODE = '42501';
END;
$function$;

REVOKE ALL ON FUNCTION app_private.reject_payment_ledger_mutation()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_payment_ledger_entries_append_only ON public.payment_ledger_entries;
CREATE TRIGGER trg_payment_ledger_entries_append_only
BEFORE UPDATE OR DELETE ON public.payment_ledger_entries
FOR EACH ROW EXECUTE FUNCTION app_private.reject_payment_ledger_mutation();

-- Also harden pharmacy_dispatch_financial_events/entries with trigger-level immutability.
DROP TRIGGER IF EXISTS trg_pharmacy_financial_events_append_only ON public.pharmacy_dispatch_financial_events;
CREATE TRIGGER trg_pharmacy_financial_events_append_only
BEFORE UPDATE OR DELETE ON public.pharmacy_dispatch_financial_events
FOR EACH ROW EXECUTE FUNCTION app_private.reject_payment_ledger_mutation();

DROP TRIGGER IF EXISTS trg_pharmacy_financial_entries_append_only ON public.pharmacy_dispatch_financial_entries;
CREATE TRIGGER trg_pharmacy_financial_entries_append_only
BEFORE UPDATE OR DELETE ON public.pharmacy_dispatch_financial_entries
FOR EACH ROW EXECUTE FUNCTION app_private.reject_payment_ledger_mutation();

-- ---------------------------------------------------------------------------
-- 5. Periodic reconciliation audit runs (append-only, zero PII)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_reconciliation_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_source text NOT NULL CHECK (run_source IN ('scheduled_job', 'admin_manual', 'webhook_recovery')),
  triggered_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  status text NOT NULL CHECK (status IN ('clean', 'divergences_detected', 'provider_partial')),
  "checked_payments_count" integer NOT NULL DEFAULT 0 CHECK (checked_payments_count >= 0),
  duplicates_prevented_count integer NOT NULL DEFAULT 0 CHECK (duplicates_prevented_count >= 0),
  missing_attribution_count integer NOT NULL DEFAULT 0 CHECK (missing_attribution_count >= 0),
  overdue_settlement_count integer NOT NULL DEFAULT 0 CHECK (overdue_settlement_count >= 0),
  ledger_mismatch_count integer NOT NULL DEFAULT 0 CHECK (ledger_mismatch_count >= 0),
  provider_mismatch_count integer NOT NULL DEFAULT 0 CHECK (provider_mismatch_count >= 0),
  total_divergences_count integer NOT NULL DEFAULT 0 CHECK (total_divergences_count >= 0),
  summary_by_currency jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(summary_by_currency) = 'object'),
  divergences jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(divergences) = 'array'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payment_reconciliation_runs_created
  ON public.payment_reconciliation_runs (created_at DESC);

ALTER TABLE public.payment_reconciliation_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.payment_reconciliation_runs FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON TABLE public.payment_reconciliation_runs TO service_role;

DROP TRIGGER IF EXISTS trg_payment_reconciliation_runs_append_only ON public.payment_reconciliation_runs;
CREATE TRIGGER trg_payment_reconciliation_runs_append_only
BEFORE UPDATE OR DELETE ON public.payment_reconciliation_runs
FOR EACH ROW EXECUTE FUNCTION app_private.reject_payment_ledger_mutation();

-- ---------------------------------------------------------------------------
-- 6. Additive columns & state-machine guards on appointment_payments & doctor_earnings
-- ---------------------------------------------------------------------------
ALTER TABLE public.appointment_payments
  ADD COLUMN IF NOT EXISTS idempotency_key text,
  ADD COLUMN IF NOT EXISTS confirmed_at timestamptz,
  ADD COLUMN IF NOT EXISTS settled_at timestamptz,
  ADD COLUMN IF NOT EXISTS attribution_id uuid REFERENCES public.payment_attributions(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS settlement_id uuid REFERENCES public.payment_settlements(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS provider_fee_cents integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS refunded_amount_cents integer NOT NULL DEFAULT 0;

UPDATE public.appointment_payments
   SET idempotency_key = 'appointment_payment:' || id::text
 WHERE idempotency_key IS NULL;

UPDATE public.appointment_payments
   SET confirmed_at = COALESCE(paid_at, updated_at, created_at)
 WHERE status = 'approved' AND confirmed_at IS NULL;

UPDATE public.appointment_payments
   SET refunded_amount_cents = gross_amount
 WHERE status = 'refunded' AND refunded_amount_cents = 0;

ALTER TABLE public.appointment_payments
  DROP CONSTRAINT IF EXISTS appointment_payments_status_check;

ALTER TABLE public.appointment_payments
  ADD CONSTRAINT appointment_payments_status_check
  CHECK (status IN (
    'pending', 'approved', 'partially_refunded', 'refunded',
    'charged_back', 'rejected', 'cancelled'
  ));

DO $ap_constraints$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.appointment_payments'::regclass
      AND conname = 'appointment_payments_idempotency_key_key'
  ) THEN
    ALTER TABLE public.appointment_payments
      ADD CONSTRAINT appointment_payments_idempotency_key_key UNIQUE (idempotency_key);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.appointment_payments'::regclass
      AND conname = 'appointment_payments_provider_fee_cents_ck'
  ) THEN
    ALTER TABLE public.appointment_payments
      ADD CONSTRAINT appointment_payments_provider_fee_cents_ck CHECK (provider_fee_cents >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.appointment_payments'::regclass
      AND conname = 'appointment_payments_refunded_amount_cents_ck'
  ) THEN
    ALTER TABLE public.appointment_payments
      ADD CONSTRAINT appointment_payments_refunded_amount_cents_ck
      CHECK (refunded_amount_cents >= 0 AND refunded_amount_cents <= gross_amount);
  END IF;
END;
$ap_constraints$;

ALTER TABLE public.doctor_earnings
  ADD COLUMN IF NOT EXISTS idempotency_key text,
  ADD COLUMN IF NOT EXISTS settlement_id uuid REFERENCES public.payment_settlements(id) ON DELETE RESTRICT;

UPDATE public.doctor_earnings
   SET idempotency_key = 'doctor_earning:' || id::text
 WHERE idempotency_key IS NULL;

ALTER TABLE public.doctor_earnings
  DROP CONSTRAINT IF EXISTS doctor_earnings_status_check;

ALTER TABLE public.doctor_earnings
  ADD CONSTRAINT doctor_earnings_status_check
  CHECK (status IN ('pending', 'processing', 'paid', 'failed', 'cancelled', 'refunded'));

DO $de_constraints$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.doctor_earnings'::regclass
      AND conname = 'doctor_earnings_idempotency_key_key'
  ) THEN
    ALTER TABLE public.doctor_earnings
      ADD CONSTRAINT doctor_earnings_idempotency_key_key UNIQUE (idempotency_key);
  END IF;
END;
$de_constraints$;

-- Ensure finance admins can read appointment_payments and doctor_earnings via RLS too.
DROP POLICY IF EXISTS "Finance admins can read appointment payments" ON public.appointment_payments;
CREATE POLICY "Finance admins can read appointment payments"
  ON public.appointment_payments
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles pr
      WHERE pr.user_id = (SELECT auth.uid())
        AND pr.active IS TRUE
        AND pr.role IN ('admin', 'platform_admin', 'organization_admin')
    )
  );

DROP POLICY IF EXISTS "Finance admins can read doctor earnings" ON public.doctor_earnings;
CREATE POLICY "Finance admins can read doctor earnings"
  ON public.doctor_earnings
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles pr
      WHERE pr.user_id = (SELECT auth.uid())
        AND pr.active IS TRUE
        AND pr.role IN ('admin', 'platform_admin', 'organization_admin')
    )
  );

-- Extend market guard so historical partial refunds / chargebacks are also treated as historical states.
CREATE OR REPLACE FUNCTION app_private.guard_appointment_payment_market()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE country text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (NEW.appointment_id, NEW.patient_id, NEW.doctor_id, NEW.currency)
       IS DISTINCT FROM (OLD.appointment_id, OLD.patient_id, OLD.doctor_id, OLD.currency) THEN
      RAISE EXCEPTION 'billing_currency_conflict' USING ERRCODE = '42501';
    END IF;
    IF NEW.status IS NOT DISTINCT FROM OLD.status
       OR NEW.status IN ('cancelled', 'refunded', 'partially_refunded', 'charged_back', 'rejected') THEN
      RETURN NEW;
    END IF;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.appointments a
    WHERE a.id = NEW.appointment_id
      AND a.doctor_id = NEW.doctor_id
      AND a.patient_id = NEW.patient_id
      AND a.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'appointment_payment_identity_mismatch' USING ERRCODE = '42501';
  END IF;
  country := app_private.assert_care_country_pair(NEW.patient_id, NEW.doctor_id);
  IF NEW.currency IS DISTINCT FROM (CASE country WHEN 'AR' THEN 'ARS' WHEN 'BR' THEN 'BRL' END) THEN
    RAISE EXCEPTION 'billing_currency_conflict' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.guard_appointment_payment_market()
  FROM PUBLIC, anon, authenticated, service_role;

-- Explicit payment state machine & identity immutability trigger on appointment_payments.
CREATE OR REPLACE FUNCTION app_private.guard_appointment_payment_lifecycle()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NEW.idempotency_key IS NULL OR btrim(NEW.idempotency_key) = '' THEN
    NEW.idempotency_key := 'appointment_payment:' || NEW.id::text;
  END IF;

  IF NEW.status = 'approved' AND NEW.confirmed_at IS NULL THEN
    NEW.confirmed_at := COALESCE(NEW.paid_at, now());
  END IF;

  IF NEW.status = 'refunded' AND NEW.refunded_amount_cents = 0 THEN
    NEW.refunded_amount_cents := NEW.gross_amount;
  END IF;

  IF TG_OP = 'INSERT' THEN
    RETURN NEW;
  END IF;

  -- Immutable payment identity once created.
  IF NEW.appointment_id IS DISTINCT FROM OLD.appointment_id
     OR NEW.patient_id IS DISTINCT FROM OLD.patient_id
     OR NEW.doctor_id IS DISTINCT FROM OLD.doctor_id
     OR NEW.currency IS DISTINCT FROM OLD.currency
     OR NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key
     OR (OLD.status IN ('approved', 'partially_refunded', 'refunded', 'charged_back')
         AND NEW.gross_amount IS DISTINCT FROM OLD.gross_amount)
     OR (OLD.provider_payment_id IS NOT NULL
         AND OLD.status IN ('approved', 'partially_refunded', 'refunded', 'charged_back')
         AND NEW.provider_payment_id IS DISTINCT FROM OLD.provider_payment_id) THEN
    RAISE EXCEPTION 'appointment_payment_identity_immutable' USING ERRCODE = '42501';
  END IF;

  -- Attribution is immutable after confirmation unless modified by audited correction RPC.
  IF OLD.attribution_id IS NOT NULL
     AND NEW.attribution_id IS DISTINCT FROM OLD.attribution_id
     AND current_setting('autamedica.audited_attribution_correction', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'payment_attribution_locked_after_confirmation' USING ERRCODE = '42501';
  END IF;

  -- Terminal states cannot leave.
  IF OLD.status IN ('refunded', 'charged_back') AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'appointment_payment_terminal_state:%->%', OLD.status, NEW.status USING ERRCODE = '42501';
  END IF;

  -- Approved / partially refunded payments cannot regress to pending / rejected / cancelled.
  IF OLD.status IN ('approved', 'partially_refunded')
     AND NEW.status IN ('pending', 'rejected', 'cancelled') THEN
    RAISE EXCEPTION 'appointment_payment_cannot_regress:%->%', OLD.status, NEW.status USING ERRCODE = '42501';
  END IF;

  IF OLD.status = 'partially_refunded' AND NEW.status = 'approved' THEN
    RAISE EXCEPTION 'appointment_payment_cannot_regress:%->%', OLD.status, NEW.status USING ERRCODE = '42501';
  END IF;

  -- Refunded amount cannot decrease.
  IF NEW.refunded_amount_cents < OLD.refunded_amount_cents THEN
    RAISE EXCEPTION 'appointment_payment_refund_amount_cannot_decrease' USING ERRCODE = '42501';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.guard_appointment_payment_lifecycle()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_guard_appointment_payment_lifecycle ON public.appointment_payments;
CREATE TRIGGER trg_guard_appointment_payment_lifecycle
BEFORE INSERT OR UPDATE ON public.appointment_payments
FOR EACH ROW EXECUTE FUNCTION app_private.guard_appointment_payment_lifecycle();

-- ---------------------------------------------------------------------------
-- 7. Automatic idempotent attribution + settlement + append-only ledger triggers
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.sync_appointment_payment_reconciliation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_attribution_id uuid;
  v_settlement_id uuid;
  v_earning_id uuid;
  v_earning_status text;
  v_patient_user_id uuid;
  v_partner_code text;
  v_partner_id uuid;
  v_source_code text;
  v_campaign_code text;
  v_origin_type text := 'direct';
  v_platform_fee integer;
  v_processor_fee integer;
  v_net_amount integer;
  v_payout_cbu text;
  v_payout_alias text;
  v_payout_pix_key text;
  v_gross_entry_id uuid;
  v_platform_fee_entry_id uuid;
  v_accrual_entry_id uuid;
  v_prev_refunded integer := 0;
  v_refund_delta integer := 0;
  v_prev_fee integer := 0;
  v_fee_delta integer := 0;
  v_already_adjusted_accrual integer := 0;
  v_remaining_accrual_reversal integer := 0;
  v_settlement_status text;
BEGIN
  IF NEW.status NOT IN ('approved', 'partially_refunded', 'refunded', 'charged_back') THEN
    RETURN NEW;
  END IF;

  -- 1. Resolve immutable 1:1 attribution (partner first-touch or explicit metadata or direct).
  SELECT p.user_id INTO v_patient_user_id
  FROM public.patients p
  WHERE p.id = NEW.patient_id;

  IF v_patient_user_id IS NOT NULL THEN
    SELECT pa.partner_code, pa.location_code
      INTO v_partner_code, v_source_code
    FROM public.partner_attributions pa
    WHERE pa.patient_user_id = v_patient_user_id
    LIMIT 1;

    IF v_partner_code IS NOT NULL THEN
      SELECT crp.id INTO v_partner_id
      FROM public.commercial_referral_partners crp
      WHERE lower(crp.code) = lower(v_partner_code)
      LIMIT 1;
      v_origin_type := 'partner_qr';
    END IF;
  END IF;

  IF v_origin_type = 'direct' THEN
    IF NULLIF(btrim(COALESCE(NEW.metadata->>'origin_type', '')), '') IN ('direct', 'partner_qr', 'pharmacy', 'campaign', 'doctor_referral') THEN
      v_origin_type := btrim(NEW.metadata->>'origin_type');
    END IF;
    v_source_code := COALESCE(v_source_code, NULLIF(btrim(COALESCE(NEW.metadata->>'source_code', '')), ''));
    v_campaign_code := NULLIF(btrim(COALESCE(NEW.metadata->>'campaign_code', '')), '');
  END IF;

  INSERT INTO public.payment_attributions (
    payment_domain, payment_id, idempotency_key, origin_type,
    payer_id, payee_doctor_id, partner_id, source_code, campaign_code,
    currency, amount_cents, locked_at, status, metadata
  ) VALUES (
    'appointment', NEW.id, 'attribution:appointment:' || NEW.id::text, v_origin_type,
    NEW.patient_id, NEW.doctor_id, v_partner_id, v_source_code, v_campaign_code,
    NEW.currency, NEW.gross_amount, COALESCE(NEW.confirmed_at, NEW.paid_at, now()), 'active',
    jsonb_build_object(
      'appointment_id', NEW.appointment_id,
      'provider', NEW.provider,
      'partner_code', v_partner_code
    )
  )
  ON CONFLICT (idempotency_key) DO NOTHING;

  SELECT pa.id INTO v_attribution_id
  FROM public.payment_attributions pa
  WHERE pa.payment_domain = 'appointment'
    AND pa.payment_id = NEW.id
    AND pa.status = 'active'
  LIMIT 1;

  -- 2. Compute exact integer-cent fees (preserving existing 1800 bps = 18% platform fee).
  v_platform_fee := round((NEW.gross_amount::numeric * 1800) / 10000)::integer;
  v_processor_fee := LEAST(GREATEST(0, COALESCE(NEW.provider_fee_cents, 0)), GREATEST(0, NEW.gross_amount - v_platform_fee));
  v_net_amount := GREATEST(0, NEW.gross_amount - v_platform_fee - v_processor_fee);

  SELECT d.payout_cbu, d.payout_alias, d.payout_pix_key
    INTO v_payout_cbu, v_payout_alias, v_payout_pix_key
  FROM public.doctors d
  WHERE d.id = NEW.doctor_id;

  -- 3. Ensure 1:1 doctor_earnings row.
  INSERT INTO public.doctor_earnings (
    doctor_id, appointment_id, appointment_payment_id,
    gross_amount, platform_fee_amount, processor_fee_amount, net_amount,
    currency, status, payout_cbu_snapshot, payout_alias_snapshot,
    idempotency_key, metadata
  ) VALUES (
    NEW.doctor_id, NEW.appointment_id, NEW.id,
    NEW.gross_amount, v_platform_fee, v_processor_fee, v_net_amount,
    NEW.currency, 'pending', v_payout_cbu, v_payout_alias,
    'doctor_earning:appointment:' || NEW.id::text,
    jsonb_build_object(
      'source', 'appointment_payment',
      'commission_bps', 1800,
      'provider', NEW.provider
    )
  )
  ON CONFLICT (appointment_id) DO NOTHING;

  SELECT de.id, de.status INTO v_earning_id, v_earning_status
  FROM public.doctor_earnings de
  WHERE de.appointment_id = NEW.appointment_id
  LIMIT 1;

  -- 4. Ensure 1:1 payment_settlements row.
  INSERT INTO public.payment_settlements (
    idempotency_key, payment_domain, payment_id, attribution_id,
    beneficiary_type, beneficiary_id, doctor_earning_id,
    currency, gross_amount_cents, platform_fee_cents, processor_fee_cents, net_amount_cents,
    status, payout_destination_snapshot
  ) VALUES (
    'settlement:appointment:' || NEW.id::text || ':doctor:' || NEW.doctor_id::text,
    'appointment', NEW.id, v_attribution_id,
    'doctor', NEW.doctor_id, v_earning_id,
    NEW.currency, NEW.gross_amount, v_platform_fee, v_processor_fee, v_net_amount,
    'pending',
    jsonb_strip_nulls(jsonb_build_object(
      'payout_cbu', v_payout_cbu,
      'payout_alias', v_payout_alias,
      'payout_pix_key', v_payout_pix_key
    ))
  )
  ON CONFLICT (idempotency_key) DO NOTHING;

  SELECT ps.id, ps.status INTO v_settlement_id, v_settlement_status
  FROM public.payment_settlements ps
  WHERE ps.payment_domain = 'appointment'
    AND ps.payment_id = NEW.id
    AND ps.beneficiary_type = 'doctor'
    AND ps.beneficiary_id = NEW.doctor_id
  LIMIT 1;

  -- Back-link nullable foreign keys once (does not touch status/fee/refund columns so no recursion).
  IF (NEW.attribution_id IS NULL AND v_attribution_id IS NOT NULL)
     OR (NEW.settlement_id IS NULL AND v_settlement_id IS NOT NULL) THEN
    UPDATE public.appointment_payments
       SET attribution_id = COALESCE(attribution_id, v_attribution_id),
           settlement_id = COALESCE(settlement_id, v_settlement_id)
     WHERE id = NEW.id
       AND (attribution_id IS NULL OR settlement_id IS NULL);
  END IF;

  IF v_earning_id IS NOT NULL AND v_settlement_id IS NOT NULL THEN
    UPDATE public.doctor_earnings
       SET settlement_id = v_settlement_id
     WHERE id = v_earning_id
       AND settlement_id IS NULL;
  END IF;

  -- 5. Post balanced append-only ledger entries for confirmation (idempotent via idempotency_key).
  INSERT INTO public.payment_ledger_entries (
    idempotency_key, payment_domain, payment_id, attribution_id, settlement_id,
    entry_type, direction, amount_cents, currency, payer_id, payee_id,
    evidence_reference, metadata
  ) VALUES (
    'ledger:appointment:' || NEW.id::text || ':payment_gross',
    'appointment', NEW.id, v_attribution_id, v_settlement_id,
    'payment_gross', 'credit', NEW.gross_amount, NEW.currency, NEW.patient_id, NEW.doctor_id,
    NEW.provider_payment_id,
    jsonb_build_object('provider', NEW.provider, 'appointment_id', NEW.appointment_id)
  )
  ON CONFLICT (idempotency_key) DO NOTHING;

  SELECT id INTO v_gross_entry_id
  FROM public.payment_ledger_entries
  WHERE idempotency_key = 'ledger:appointment:' || NEW.id::text || ':payment_gross';

  IF v_platform_fee > 0 THEN
    INSERT INTO public.payment_ledger_entries (
      idempotency_key, payment_domain, payment_id, attribution_id, settlement_id,
      entry_type, direction, amount_cents, currency, payer_id, payee_id,
      evidence_reference, metadata
    ) VALUES (
      'ledger:appointment:' || NEW.id::text || ':platform_fee',
      'appointment', NEW.id, v_attribution_id, v_settlement_id,
      'platform_fee', 'debit', v_platform_fee, NEW.currency, NEW.patient_id, NEW.doctor_id,
      NEW.provider_payment_id,
      jsonb_build_object('commission_bps', 1800)
    )
    ON CONFLICT (idempotency_key) DO NOTHING;

    SELECT id INTO v_platform_fee_entry_id
    FROM public.payment_ledger_entries
    WHERE idempotency_key = 'ledger:appointment:' || NEW.id::text || ':platform_fee';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    v_prev_fee := LEAST(GREATEST(0, COALESCE(OLD.provider_fee_cents, 0)), GREATEST(0, NEW.gross_amount - v_platform_fee));
  END IF;
  v_fee_delta := GREATEST(0, v_processor_fee - v_prev_fee);
  IF v_fee_delta > 0 THEN
    INSERT INTO public.payment_ledger_entries (
      idempotency_key, payment_domain, payment_id, attribution_id, settlement_id,
      entry_type, direction, amount_cents, currency, payer_id, payee_id,
      evidence_reference, metadata
    ) VALUES (
      'ledger:appointment:' || NEW.id::text || ':processor_fee:' || v_prev_fee::text || ':' || v_processor_fee::text,
      'appointment', NEW.id, v_attribution_id, v_settlement_id,
      'processor_fee', 'debit', v_fee_delta, NEW.currency, NEW.patient_id, NEW.doctor_id,
      NEW.provider_payment_id,
      jsonb_build_object('provider_fee_total_cents', v_processor_fee)
    )
    ON CONFLICT (idempotency_key) DO NOTHING;

    -- If settlement accrual already existed before fee evidence arrived, post compensating adjustment.
    IF TG_OP = 'UPDATE' AND OLD.status IN ('approved', 'partially_refunded', 'refunded', 'charged_back') THEN
      SELECT id INTO v_accrual_entry_id
      FROM public.payment_ledger_entries
      WHERE idempotency_key = 'ledger:appointment:' || NEW.id::text || ':settlement_accrual';

      IF v_accrual_entry_id IS NOT NULL THEN
        INSERT INTO public.payment_ledger_entries (
          idempotency_key, payment_domain, payment_id, attribution_id, settlement_id,
          entry_type, direction, amount_cents, currency, payer_id, payee_id,
          compensates_entry_id, evidence_reference, metadata
        ) VALUES (
          'ledger:appointment:' || NEW.id::text || ':processor_fee_adj:' || v_prev_fee::text || ':' || v_processor_fee::text,
          'appointment', NEW.id, v_attribution_id, v_settlement_id,
          'adjustment_compensating', 'credit', v_fee_delta, NEW.currency, NEW.patient_id, NEW.doctor_id,
          v_accrual_entry_id, NEW.provider_payment_id,
          jsonb_build_object('reason', 'processor_fee_settlement_adjustment')
        )
        ON CONFLICT (idempotency_key) DO NOTHING;
      END IF;
    END IF;
  END IF;

  IF v_net_amount > 0 THEN
    INSERT INTO public.payment_ledger_entries (
      idempotency_key, payment_domain, payment_id, attribution_id, settlement_id,
      entry_type, direction, amount_cents, currency, payer_id, payee_id,
      evidence_reference, metadata
    ) VALUES (
      'ledger:appointment:' || NEW.id::text || ':settlement_accrual',
      'appointment', NEW.id, v_attribution_id, v_settlement_id,
      'settlement_accrual', 'debit', v_net_amount, NEW.currency, NEW.patient_id, NEW.doctor_id,
      NEW.provider_payment_id,
      jsonb_build_object('settlement_id', v_settlement_id)
    )
    ON CONFLICT (idempotency_key) DO NOTHING;

    SELECT id INTO v_accrual_entry_id
    FROM public.payment_ledger_entries
    WHERE idempotency_key = 'ledger:appointment:' || NEW.id::text || ':settlement_accrual';
  END IF;

  -- 6. Compensating entries for refunds & chargebacks (referencing original entries, never mutating).
  IF TG_OP = 'UPDATE' THEN
    v_prev_refunded := GREATEST(0, COALESCE(OLD.refunded_amount_cents, 0));
  END IF;

  IF NEW.status IN ('partially_refunded', 'refunded') THEN
    v_refund_delta := GREATEST(
      0,
      CASE
        WHEN NEW.status = 'refunded' AND NEW.refunded_amount_cents = 0 THEN NEW.gross_amount
        ELSE NEW.refunded_amount_cents
      END - v_prev_refunded
    );

    IF v_refund_delta > 0 THEN
      INSERT INTO public.payment_ledger_entries (
        idempotency_key, payment_domain, payment_id, attribution_id, settlement_id,
        entry_type, direction, amount_cents, currency, payer_id, payee_id,
        compensates_entry_id, evidence_reference, metadata
      ) VALUES (
        'ledger:appointment:' || NEW.id::text || ':refund_gross:' || v_prev_refunded::text || ':' || (v_prev_refunded + v_refund_delta)::text,
        'appointment', NEW.id, v_attribution_id, v_settlement_id,
        'refund_gross', 'debit', v_refund_delta, NEW.currency, NEW.patient_id, NEW.doctor_id,
        v_gross_entry_id, NEW.provider_payment_id,
        jsonb_build_object('status', NEW.status, 'total_refunded_cents', v_prev_refunded + v_refund_delta)
      )
      ON CONFLICT (idempotency_key) DO NOTHING;

      IF NEW.status = 'partially_refunded' AND v_accrual_entry_id IS NOT NULL THEN
        INSERT INTO public.payment_ledger_entries (
          idempotency_key, payment_domain, payment_id, attribution_id, settlement_id,
          entry_type, direction, amount_cents, currency, payer_id, payee_id,
          compensates_entry_id, evidence_reference, metadata
        ) VALUES (
          'ledger:appointment:' || NEW.id::text || ':partial_refund_adj:' || v_prev_refunded::text || ':' || (v_prev_refunded + v_refund_delta)::text,
          'appointment', NEW.id, v_attribution_id, v_settlement_id,
          'adjustment_compensating', 'credit', v_refund_delta, NEW.currency, NEW.patient_id, NEW.doctor_id,
          v_accrual_entry_id, NEW.provider_payment_id,
          jsonb_build_object('reason', 'partial_refund_settlement_adjustment')
        )
        ON CONFLICT (idempotency_key) DO NOTHING;
      END IF;
    END IF;

    IF NEW.status = 'refunded' THEN
      IF v_platform_fee > 0 AND v_platform_fee_entry_id IS NOT NULL THEN
        INSERT INTO public.payment_ledger_entries (
          idempotency_key, payment_domain, payment_id, attribution_id, settlement_id,
          entry_type, direction, amount_cents, currency, payer_id, payee_id,
          compensates_entry_id, evidence_reference, metadata
        ) VALUES (
          'ledger:appointment:' || NEW.id::text || ':refund_fee_reversal',
          'appointment', NEW.id, v_attribution_id, v_settlement_id,
          'refund_fee_reversal', 'credit', v_platform_fee, NEW.currency, NEW.patient_id, NEW.doctor_id,
          v_platform_fee_entry_id, NEW.provider_payment_id,
          jsonb_build_object('reason', 'full_refund_platform_fee_reversal')
        )
        ON CONFLICT (idempotency_key) DO NOTHING;
      END IF;

      IF v_accrual_entry_id IS NOT NULL THEN
        SELECT COALESCE(sum(ple.amount_cents), 0)::integer
          INTO v_already_adjusted_accrual
        FROM public.payment_ledger_entries ple
        WHERE ple.payment_domain = 'appointment'
          AND ple.payment_id = NEW.id
          AND ple.entry_type = 'adjustment_compensating'
          AND ple.metadata->>'reason' IN (
            'partial_refund_settlement_adjustment',
            'processor_fee_settlement_adjustment',
            'full_refund_settlement_reversal'
          );

        SELECT GREATEST(0, COALESCE(ple.amount_cents, 0) - v_already_adjusted_accrual)
          INTO v_remaining_accrual_reversal
        FROM public.payment_ledger_entries ple
        WHERE ple.id = v_accrual_entry_id;

        IF v_remaining_accrual_reversal > 0 THEN
          INSERT INTO public.payment_ledger_entries (
            idempotency_key, payment_domain, payment_id, attribution_id, settlement_id,
            entry_type, direction, amount_cents, currency, payer_id, payee_id,
            compensates_entry_id, evidence_reference, metadata
          ) VALUES (
            'ledger:appointment:' || NEW.id::text || ':refund_settlement_reversal',
            'appointment', NEW.id, v_attribution_id, v_settlement_id,
            'adjustment_compensating', 'credit', v_remaining_accrual_reversal, NEW.currency, NEW.patient_id, NEW.doctor_id,
            v_accrual_entry_id, NEW.provider_payment_id,
            jsonb_build_object('reason', 'full_refund_settlement_reversal')
          )
          ON CONFLICT (idempotency_key) DO NOTHING;
        END IF;
      END IF;

      IF v_settlement_id IS NOT NULL THEN
        IF v_settlement_status IN ('pending', 'failed') THEN
          UPDATE public.payment_settlements
             SET status = 'cancelled', last_error = 'payment_refunded'
           WHERE id = v_settlement_id AND status IN ('pending', 'failed');
        ELSIF v_settlement_status = 'settled' THEN
          UPDATE public.payment_settlements
             SET status = 'reversed', reversed_at = now(), last_error = 'payment_refunded_after_settlement'
           WHERE id = v_settlement_id AND status = 'settled';
        END IF;
      END IF;
    END IF;

  ELSIF NEW.status = 'charged_back' THEN
    INSERT INTO public.payment_ledger_entries (
      idempotency_key, payment_domain, payment_id, attribution_id, settlement_id,
      entry_type, direction, amount_cents, currency, payer_id, payee_id,
      compensates_entry_id, evidence_reference, metadata
    ) VALUES (
      'ledger:appointment:' || NEW.id::text || ':chargeback_gross',
      'appointment', NEW.id, v_attribution_id, v_settlement_id,
      'chargeback_gross', 'debit', NEW.gross_amount, NEW.currency, NEW.patient_id, NEW.doctor_id,
      v_gross_entry_id, NEW.provider_payment_id,
      jsonb_build_object('status', 'charged_back')
    )
    ON CONFLICT (idempotency_key) DO NOTHING;

    IF v_platform_fee > 0 AND v_platform_fee_entry_id IS NOT NULL THEN
      INSERT INTO public.payment_ledger_entries (
        idempotency_key, payment_domain, payment_id, attribution_id, settlement_id,
        entry_type, direction, amount_cents, currency, payer_id, payee_id,
        compensates_entry_id, evidence_reference, metadata
      ) VALUES (
        'ledger:appointment:' || NEW.id::text || ':chargeback_fee_reversal',
        'appointment', NEW.id, v_attribution_id, v_settlement_id,
        'refund_fee_reversal', 'credit', v_platform_fee, NEW.currency, NEW.patient_id, NEW.doctor_id,
        v_platform_fee_entry_id, NEW.provider_payment_id,
        jsonb_build_object('reason', 'chargeback_platform_fee_reversal')
      )
      ON CONFLICT (idempotency_key) DO NOTHING;
    END IF;

    IF v_accrual_entry_id IS NOT NULL THEN
      SELECT COALESCE(sum(ple.amount_cents), 0)::integer
        INTO v_already_adjusted_accrual
      FROM public.payment_ledger_entries ple
      WHERE ple.payment_domain = 'appointment'
        AND ple.payment_id = NEW.id
        AND ple.entry_type = 'adjustment_compensating'
        AND ple.metadata->>'reason' IN (
          'partial_refund_settlement_adjustment',
          'processor_fee_settlement_adjustment',
          'chargeback_settlement_reversal'
        );

      SELECT GREATEST(0, COALESCE(ple.amount_cents, 0) - v_already_adjusted_accrual)
        INTO v_remaining_accrual_reversal
      FROM public.payment_ledger_entries ple
      WHERE ple.id = v_accrual_entry_id;

      IF v_remaining_accrual_reversal > 0 THEN
        INSERT INTO public.payment_ledger_entries (
          idempotency_key, payment_domain, payment_id, attribution_id, settlement_id,
          entry_type, direction, amount_cents, currency, payer_id, payee_id,
          compensates_entry_id, evidence_reference, metadata
        ) VALUES (
          'ledger:appointment:' || NEW.id::text || ':chargeback_settlement_reversal',
          'appointment', NEW.id, v_attribution_id, v_settlement_id,
          'adjustment_compensating', 'credit', v_remaining_accrual_reversal, NEW.currency, NEW.patient_id, NEW.doctor_id,
          v_accrual_entry_id, NEW.provider_payment_id,
          jsonb_build_object('reason', 'chargeback_settlement_reversal')
        )
        ON CONFLICT (idempotency_key) DO NOTHING;
      END IF;
    END IF;

    IF v_settlement_id IS NOT NULL THEN
      IF v_settlement_status IN ('pending', 'failed') THEN
        UPDATE public.payment_settlements
           SET status = 'cancelled', last_error = 'payment_charged_back'
         WHERE id = v_settlement_id AND status IN ('pending', 'failed');
      ELSIF v_settlement_status = 'settled' THEN
        UPDATE public.payment_settlements
           SET status = 'reversed', reversed_at = now(), last_error = 'payment_charged_back_after_settlement'
         WHERE id = v_settlement_id AND status = 'settled';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.sync_appointment_payment_reconciliation()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_sync_appointment_payment_reconciliation ON public.appointment_payments;
CREATE TRIGGER trg_sync_appointment_payment_reconciliation
AFTER INSERT OR UPDATE OF status, refunded_amount_cents, provider_fee_cents
ON public.appointment_payments
FOR EACH ROW EXECUTE FUNCTION app_private.sync_appointment_payment_reconciliation();

-- Bridge pharmacy_dispatch_payments confirmations into unified payment_attributions.
CREATE OR REPLACE FUNCTION app_private.sync_pharmacy_payment_attribution_bridge()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_req public.pharmacy_dispatch_requests%ROWTYPE;
BEGIN
  IF NEW.status NOT IN ('approved', 'partially_refunded', 'refunded', 'charged_back') THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_req
  FROM public.pharmacy_dispatch_requests r
  WHERE r.id = NEW.dispatch_request_id;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.payment_attributions (
    payment_domain, payment_id, idempotency_key, origin_type,
    payer_id, payee_doctor_id, partner_id, source_code,
    currency, amount_cents, locked_at, status, metadata
  ) VALUES (
    'pharmacy_dispatch', NEW.id, 'attribution:pharmacy_dispatch:' || NEW.id::text,
    CASE WHEN v_req.referral_partner_id IS NOT NULL THEN 'partner_qr' ELSE 'pharmacy' END,
    v_req.patient_id, v_req.assigned_doctor_id, v_req.referral_partner_id,
    COALESCE(NEW.referral_source_code, v_req.referral_source_code),
    NEW.currency, NEW.amount_minor, COALESCE(NEW.paid_at, now()), 'active',
    jsonb_build_object('dispatch_request_id', v_req.id, 'care_country', v_req.care_country)
  )
  ON CONFLICT (idempotency_key) DO NOTHING;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.sync_pharmacy_payment_attribution_bridge()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_sync_pharmacy_payment_attribution_bridge ON public.pharmacy_dispatch_payments;
CREATE TRIGGER trg_sync_pharmacy_payment_attribution_bridge
AFTER INSERT OR UPDATE OF status
ON public.pharmacy_dispatch_payments
FOR EACH ROW EXECUTE FUNCTION app_private.sync_pharmacy_payment_attribution_bridge();

-- ---------------------------------------------------------------------------
-- 8. Controlled service_role RPCs
-- ---------------------------------------------------------------------------

-- 8a. Deduplicate & store minimized provider webhook event.
CREATE OR REPLACE FUNCTION public.record_payment_webhook_event(
  p_provider text,
  p_provider_event_id text,
  p_provider_payment_id text,
  p_event_type text,
  p_payment_domain text DEFAULT 'unknown',
  p_provider_status text DEFAULT NULL,
  p_minimized_payload jsonb DEFAULT '{}'::jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_event public.payment_webhook_events%ROWTYPE;
  v_clean_payload jsonb;
BEGIN
  IF p_provider NOT IN ('mercadopago', 'manual', 'patient_wallet')
     OR NULLIF(btrim(COALESCE(p_provider_event_id, '')), '') IS NULL
     OR NULLIF(btrim(COALESCE(p_event_type, '')), '') IS NULL THEN
    RAISE EXCEPTION 'invalid_payment_webhook_event_arguments' USING ERRCODE = '22023';
  END IF;

  -- Strip any forbidden card/PII keys defensively at DB boundary too.
  v_clean_payload := COALESCE(p_minimized_payload, '{}'::jsonb)
    - ARRAY[
      'card', 'cardholder', 'card_number', 'security_code', 'cvv',
      'payer_email', 'email', 'phone', 'cpf', 'dni', 'identification'
    ];

  INSERT INTO public.payment_webhook_events (
    provider, provider_event_id, provider_payment_id, event_type,
    payment_domain, provider_status, minimized_payload, processing_status
  ) VALUES (
    p_provider, btrim(p_provider_event_id), NULLIF(btrim(COALESCE(p_provider_payment_id, '')), ''),
    btrim(p_event_type),
    CASE WHEN p_payment_domain IN ('appointment', 'pharmacy_dispatch', 'wallet_topup', 'subscription', 'unknown')
         THEN p_payment_domain ELSE 'unknown' END,
    NULLIF(btrim(COALESCE(p_provider_status, '')), ''),
    v_clean_payload,
    'received'
  )
  ON CONFLICT (provider, provider_event_id) DO UPDATE
    SET duplicate_count = public.payment_webhook_events.duplicate_count + 1
  RETURNING * INTO v_event;

  RETURN jsonb_build_object(
    'event_id', v_event.id,
    'is_duplicate', v_event.duplicate_count > 0,
    'duplicate_count', v_event.duplicate_count,
    'processing_status', v_event.processing_status
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.record_payment_webhook_event(text, text, text, text, text, text, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_payment_webhook_event(text, text, text, text, text, text, jsonb)
  TO service_role;

-- 8b. Update webhook event processing outcome.
CREATE OR REPLACE FUNCTION public.complete_payment_webhook_event(
  p_event_id uuid,
  p_processing_status text,
  p_error_detail text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF p_event_id IS NULL
     OR p_processing_status NOT IN ('processed', 'ignored_duplicate', 'ignored_out_of_order', 'failed') THEN
    RAISE EXCEPTION 'invalid_webhook_completion_arguments' USING ERRCODE = '22023';
  END IF;

  UPDATE public.payment_webhook_events
     SET processing_status = p_processing_status,
         error_detail = CASE WHEN p_processing_status = 'failed' THEN left(COALESCE(p_error_detail, ''), 500) ELSE NULL END,
         processed_at = now()
   WHERE id = p_event_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'payment_webhook_event_not_found' USING ERRCODE = '22023';
  END IF;

  RETURN jsonb_build_object('success', true, 'event_id', p_event_id, 'processing_status', p_processing_status);
END;
$function$;

REVOKE ALL ON FUNCTION public.complete_payment_webhook_event(uuid, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_payment_webhook_event(uuid, text, text)
  TO service_role;

-- 8c. Resumable settlement state machine RPC (begin -> complete / fail / reverse).
-- Guarantees a mid-settlement failure can be retried with the same idempotency_key
-- without ever creating a duplicate settlement or paying twice.
CREATE OR REPLACE FUNCTION public.execute_payment_settlement_step(
  p_settlement_id uuid,
  p_action text,
  p_idempotency_key text,
  p_actor_id uuid,
  p_payout_reference text DEFAULT NULL,
  p_error_detail text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_settlement public.payment_settlements%ROWTYPE;
  v_clean_ref text := NULLIF(btrim(COALESCE(p_payout_reference, '')), '');
  v_ledger_id uuid;
BEGIN
  IF p_settlement_id IS NULL
     OR p_action NOT IN ('begin', 'complete', 'fail', 'reverse')
     OR NULLIF(btrim(COALESCE(p_idempotency_key, '')), '') IS NULL THEN
    RAISE EXCEPTION 'invalid_settlement_step_arguments' USING ERRCODE = '22023';
  END IF;

  IF p_actor_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles pr
    WHERE pr.user_id = p_actor_id
      AND pr.active IS TRUE
      AND pr.role IN ('admin', 'platform_admin', 'organization_admin')
  ) THEN
    RAISE EXCEPTION 'active_finance_admin_required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_settlement
  FROM public.payment_settlements
  WHERE id = p_settlement_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'payment_settlement_not_found' USING ERRCODE = '22023';
  END IF;

  IF p_action = 'begin' THEN
    IF v_settlement.status = 'settled' THEN
      RAISE EXCEPTION 'settlement_already_settled' USING ERRCODE = '42501';
    END IF;
    IF v_settlement.status IN ('reversed', 'cancelled') THEN
      RAISE EXCEPTION 'settlement_in_terminal_state:%', v_settlement.status USING ERRCODE = '42501';
    END IF;
    IF v_settlement.status = 'processing' THEN
      -- Resuming an interrupted in-flight attempt does not duplicate or reset proof.
      RETURN jsonb_build_object(
        'success', true,
        'idempotent', true,
        'resumed', true,
        'settlement_id', v_settlement.id,
        'status', v_settlement.status,
        'attempt_count', v_settlement.attempt_count
      );
    END IF;

    UPDATE public.payment_settlements
       SET status = 'processing',
           attempt_count = attempt_count + 1,
           initiated_by = p_actor_id,
           processing_started_at = now(),
           last_error = NULL
     WHERE id = v_settlement.id
    RETURNING * INTO v_settlement;

    IF v_settlement.doctor_earning_id IS NOT NULL THEN
      UPDATE public.doctor_earnings
         SET status = 'processing', updated_at = now()
       WHERE id = v_settlement.doctor_earning_id
         AND status IN ('pending', 'failed');
    END IF;

    RETURN jsonb_build_object(
      'success', true,
      'idempotent', false,
      'resumed', v_settlement.attempt_count > 1,
      'settlement_id', v_settlement.id,
      'status', v_settlement.status,
      'attempt_count', v_settlement.attempt_count
    );

  ELSIF p_action = 'fail' THEN
    IF v_settlement.status = 'settled' THEN
      RAISE EXCEPTION 'settlement_already_settled' USING ERRCODE = '42501';
    END IF;
    IF v_settlement.status = 'failed' THEN
      RETURN jsonb_build_object(
        'success', true,
        'idempotent', true,
        'settlement_id', v_settlement.id,
        'status', v_settlement.status,
        'attempt_count', v_settlement.attempt_count
      );
    END IF;
    IF v_settlement.status <> 'processing' THEN
      RAISE EXCEPTION 'settlement_must_be_processing_to_fail:%', v_settlement.status USING ERRCODE = '22023';
    END IF;

    UPDATE public.payment_settlements
       SET status = 'failed',
           last_error = left(COALESCE(NULLIF(btrim(COALESCE(p_error_detail, '')), ''), 'settlement_step_failed'), 500)
     WHERE id = v_settlement.id
    RETURNING * INTO v_settlement;

    IF v_settlement.doctor_earning_id IS NOT NULL THEN
      UPDATE public.doctor_earnings
         SET status = 'failed', updated_at = now()
       WHERE id = v_settlement.doctor_earning_id
         AND status = 'processing';
    END IF;

    RETURN jsonb_build_object(
      'success', true,
      'idempotent', false,
      'settlement_id', v_settlement.id,
      'status', v_settlement.status,
      'attempt_count', v_settlement.attempt_count
    );

  ELSIF p_action = 'complete' THEN
    IF v_clean_ref IS NULL THEN
      RAISE EXCEPTION 'payout_reference_required' USING ERRCODE = '22023';
    END IF;

    IF v_settlement.status = 'settled' THEN
      IF v_settlement.payout_reference = v_clean_ref THEN
        RETURN jsonb_build_object(
          'success', true,
          'idempotent', true,
          'settlement_id', v_settlement.id,
          'status', v_settlement.status,
          'payout_reference', v_settlement.payout_reference,
          'settled_at', v_settlement.settled_at
        );
      END IF;
      RAISE EXCEPTION 'settlement_already_settled_with_different_reference' USING ERRCODE = '42501';
    END IF;

    IF v_settlement.status <> 'processing' THEN
      RAISE EXCEPTION 'settlement_must_be_processing_to_complete:%', v_settlement.status USING ERRCODE = '22023';
    END IF;

    UPDATE public.payment_settlements
       SET status = 'settled',
           payout_reference = v_clean_ref,
           settled_by = p_actor_id,
           settled_at = now(),
           last_error = NULL
     WHERE id = v_settlement.id
    RETURNING * INTO v_settlement;

    INSERT INTO public.payment_ledger_entries (
      idempotency_key, payment_domain, payment_id, attribution_id, settlement_id,
      entry_type, direction, amount_cents, currency, payee_id,
      evidence_reference, metadata
    ) VALUES (
      'ledger:settlement:' || v_settlement.id::text || ':payout',
      v_settlement.payment_domain, v_settlement.payment_id,
      v_settlement.attribution_id, v_settlement.id,
      'settlement_payout', 'credit', v_settlement.net_amount_cents,
      v_settlement.currency, v_settlement.beneficiary_id,
      v_clean_ref,
      jsonb_build_object(
        'settled_by', p_actor_id,
        'attempt_count', v_settlement.attempt_count,
        'step_idempotency_key', btrim(p_idempotency_key)
      )
    )
    ON CONFLICT (idempotency_key) DO NOTHING
    RETURNING id INTO v_ledger_id;

    IF v_settlement.doctor_earning_id IS NOT NULL THEN
      UPDATE public.doctor_earnings
         SET status = 'paid',
             paid_at = v_settlement.settled_at,
             metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
               'payment_reference', v_clean_ref,
               'payout_approved_by', p_actor_id,
               'settlement_id', v_settlement.id
             ),
             updated_at = now()
       WHERE id = v_settlement.doctor_earning_id;
    END IF;

    IF v_settlement.payment_domain = 'appointment' THEN
      UPDATE public.appointment_payments
         SET settled_at = v_settlement.settled_at
       WHERE id = v_settlement.payment_id
         AND settled_at IS NULL;
    END IF;

    RETURN jsonb_build_object(
      'success', true,
      'idempotent', false,
      'settlement_id', v_settlement.id,
      'status', v_settlement.status,
      'payout_reference', v_settlement.payout_reference,
      'settled_at', v_settlement.settled_at,
      'ledger_entry_id', v_ledger_id
    );

  ELSE -- reverse
    IF v_settlement.status = 'reversed' THEN
      RETURN jsonb_build_object(
        'success', true,
        'idempotent', true,
        'settlement_id', v_settlement.id,
        'status', v_settlement.status,
        'reversed_at', v_settlement.reversed_at
      );
    END IF;
    IF v_settlement.status <> 'settled' THEN
      RAISE EXCEPTION 'only_settled_settlement_can_be_reversed:%', v_settlement.status USING ERRCODE = '22023';
    END IF;

    UPDATE public.payment_settlements
       SET status = 'reversed',
           reversed_at = now(),
           last_error = left(COALESCE(NULLIF(btrim(COALESCE(p_error_detail, '')), ''), 'settlement_reversed'), 500)
     WHERE id = v_settlement.id
    RETURNING * INTO v_settlement;

    INSERT INTO public.payment_ledger_entries (
      idempotency_key, payment_domain, payment_id, attribution_id, settlement_id,
      entry_type, direction, amount_cents, currency, payee_id,
      compensates_entry_id, evidence_reference, metadata
    )
    SELECT
      'ledger:settlement:' || v_settlement.id::text || ':payout_reversal',
      v_settlement.payment_domain, v_settlement.payment_id,
      v_settlement.attribution_id, v_settlement.id,
      'adjustment_compensating', 'debit', v_settlement.net_amount_cents,
      v_settlement.currency, v_settlement.beneficiary_id,
      orig.id, v_settlement.payout_reference,
      jsonb_build_object('reason', COALESCE(p_error_detail, 'settlement_reversed'), 'reversed_by', p_actor_id)
    FROM public.payment_ledger_entries orig
    WHERE orig.idempotency_key = 'ledger:settlement:' || v_settlement.id::text || ':payout'
    ON CONFLICT (idempotency_key) DO NOTHING;

    IF v_settlement.doctor_earning_id IS NOT NULL THEN
      UPDATE public.doctor_earnings
         SET status = 'refunded', updated_at = now()
       WHERE id = v_settlement.doctor_earning_id;
    END IF;

    RETURN jsonb_build_object(
      'success', true,
      'idempotent', false,
      'settlement_id', v_settlement.id,
      'status', v_settlement.status,
      'reversed_at', v_settlement.reversed_at
    );
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.execute_payment_settlement_step(uuid, text, text, uuid, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.execute_payment_settlement_step(uuid, text, text, uuid, text, text)
  TO service_role;

-- 8d. Audited correction of a locked payment attribution (supersedes old, appends new, logs audit).
CREATE OR REPLACE FUNCTION public.correct_payment_attribution(
  p_attribution_id uuid,
  p_actor_id uuid,
  p_reason text,
  p_origin_type text,
  p_partner_id uuid DEFAULT NULL,
  p_source_code text DEFAULT NULL,
  p_campaign_code text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_old public.payment_attributions%ROWTYPE;
  v_new_id uuid;
  v_reason text := btrim(COALESCE(p_reason, ''));
BEGIN
  IF p_actor_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles pr
    WHERE pr.user_id = p_actor_id
      AND pr.active IS TRUE
      AND pr.role IN ('admin', 'platform_admin')
  ) THEN
    RAISE EXCEPTION 'active_platform_admin_required_for_attribution_correction' USING ERRCODE = '42501';
  END IF;

  IF length(v_reason) < 8 THEN
    RAISE EXCEPTION 'attribution_correction_reason_required' USING ERRCODE = '22023';
  END IF;

  IF p_origin_type NOT IN ('direct', 'partner_qr', 'pharmacy', 'campaign', 'doctor_referral') THEN
    RAISE EXCEPTION 'invalid_attribution_origin_type' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_old
  FROM public.payment_attributions
  WHERE id = p_attribution_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'payment_attribution_not_found' USING ERRCODE = '22023';
  END IF;

  IF v_old.status <> 'active' THEN
    RAISE EXCEPTION 'payment_attribution_already_superseded' USING ERRCODE = '22023';
  END IF;

  PERFORM set_config('autamedica.audited_attribution_correction', 'on', true);

  UPDATE public.payment_attributions
     SET status = 'superseded'
   WHERE id = v_old.id;

  INSERT INTO public.payment_attributions (
    payment_domain, payment_id, idempotency_key, origin_type,
    payer_id, payee_doctor_id, partner_id, source_code, campaign_code,
    currency, amount_cents, locked_at, correction_of_attribution_id, status, metadata
  ) VALUES (
    v_old.payment_domain, v_old.payment_id,
    'attribution:correction:' || v_old.id::text || ':' || gen_random_uuid()::text,
    p_origin_type,
    v_old.payer_id, v_old.payee_doctor_id, p_partner_id,
    NULLIF(btrim(COALESCE(p_source_code, '')), ''),
    NULLIF(btrim(COALESCE(p_campaign_code, '')), ''),
    v_old.currency, v_old.amount_cents, now(), v_old.id, 'active',
    COALESCE(v_old.metadata, '{}'::jsonb) || jsonb_build_object(
      'correction_reason', v_reason,
      'corrected_by', p_actor_id,
      'corrected_at', now()
    )
  )
  RETURNING id INTO v_new_id;

  IF v_old.payment_domain = 'appointment' THEN
    UPDATE public.appointment_payments
       SET attribution_id = v_new_id
     WHERE id = v_old.payment_id;
  END IF;

  INSERT INTO public.audit_logs (user_id, action, resource_type, resource_id, metadata)
  VALUES (
    p_actor_id,
    'payment_attribution_corrected',
    'payment_attributions',
    v_new_id,
    jsonb_build_object(
      'previous_attribution_id', v_old.id,
      'payment_domain', v_old.payment_domain,
      'payment_id', v_old.payment_id,
      'previous_origin_type', v_old.origin_type,
      'new_origin_type', p_origin_type,
      'reason', v_reason
    )
  );

  PERFORM set_config('autamedica.audited_attribution_correction', 'off', true);

  RETURN jsonb_build_object(
    'success', true,
    'previous_attribution_id', v_old.id,
    'new_attribution_id', v_new_id
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.correct_payment_attribution(uuid, uuid, text, text, uuid, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.correct_payment_attribution(uuid, uuid, text, text, uuid, text, text)
  TO service_role;

-- 8e. PII-free qx reconciliation report RPC across appointments + pharmacy + ledger.
CREATE OR REPLACE FUNCTION public.get_payment_reconciliation_report(
  p_overdue_hours integer DEFAULT 72
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_counts_by_status_currency jsonb;
  v_totals_by_currency jsonb;
  v_divergences jsonb;
  v_confirmed_without_attribution integer := 0;
  v_confirmed_without_settlement integer := 0;
  v_overdue_unsettled integer := 0;
  v_duplicates_prevented integer := 0;
  v_checked_payments integer := 0;
  v_sla_hours integer := GREATEST(1, COALESCE(p_overdue_hours, 72));
BEGIN
  WITH all_payments AS (
    SELECT 'appointment'::text AS payment_domain, ap.id AS payment_id,
           ap.currency, ap.status, ap.gross_amount::bigint AS amount_cents,
           ap.confirmed_at
    FROM public.appointment_payments ap
    UNION ALL
    SELECT 'pharmacy_dispatch'::text AS payment_domain, pp.id AS payment_id,
           pp.currency, pp.status, pp.amount_minor::bigint AS amount_cents,
           pp.paid_at AS confirmed_at
    FROM public.pharmacy_dispatch_payments pp
  )
  SELECT count(*)::integer INTO v_checked_payments FROM all_payments;

  WITH all_payments AS (
    SELECT ap.currency, ap.status
    FROM public.appointment_payments ap
    UNION ALL
    SELECT pp.currency, pp.status
    FROM public.pharmacy_dispatch_payments pp
  ),
  grouped AS (
    SELECT currency, status, count(*)::integer AS cnt
    FROM all_payments
    GROUP BY currency, status
  ),
  per_currency AS (
    SELECT currency, jsonb_object_agg(status, cnt) AS statuses
    FROM grouped
    GROUP BY currency
  )
  SELECT COALESCE(jsonb_object_agg(currency, statuses), '{}'::jsonb)
    INTO v_counts_by_status_currency
  FROM per_currency;

  -- Confirmed payments without an active attribution.
  SELECT count(*)::integer INTO v_confirmed_without_attribution
  FROM (
    SELECT 'appointment'::text AS payment_domain, ap.id AS payment_id
    FROM public.appointment_payments ap
    WHERE ap.status IN ('approved', 'partially_refunded', 'refunded', 'charged_back')
    UNION ALL
    SELECT 'pharmacy_dispatch'::text AS payment_domain, pp.id AS payment_id
    FROM public.pharmacy_dispatch_payments pp
    WHERE pp.status IN ('approved', 'partially_refunded', 'refunded', 'charged_back')
  ) confirmed
  WHERE NOT EXISTS (
    SELECT 1 FROM public.payment_attributions pa
    WHERE pa.payment_domain = confirmed.payment_domain
      AND pa.payment_id = confirmed.payment_id
      AND pa.status = 'active'
  );

  -- Confirmed appointment payments missing a settlement row.
  SELECT count(*)::integer INTO v_confirmed_without_settlement
  FROM public.appointment_payments ap
  WHERE ap.status IN ('approved', 'partially_refunded', 'refunded', 'charged_back')
    AND NOT EXISTS (
      SELECT 1 FROM public.payment_settlements ps
      WHERE ps.payment_domain = 'appointment'
        AND ps.payment_id = ap.id
    );

  -- Overdue unsettled payments past SLA.
  SELECT count(*)::integer INTO v_overdue_unsettled
  FROM public.appointment_payments ap
  JOIN public.payment_settlements ps
    ON ps.payment_domain = 'appointment' AND ps.payment_id = ap.id
  WHERE ap.status = 'approved'
    AND COALESCE(ap.confirmed_at, ap.paid_at, ap.created_at) < now() - make_interval(hours => v_sla_hours)
    AND ps.status IN ('pending', 'processing', 'failed');

  -- Duplicate webhooks prevented.
  SELECT COALESCE(sum(duplicate_count), 0)::integer
    INTO v_duplicates_prevented
  FROM public.payment_webhook_events;

  -- Multi-currency totals: gross - fees - refunds - chargebacks = net (strictly per currency).
  WITH appointment_ledger AS (
    SELECT
      ple.currency,
      COALESCE(sum(ple.amount_cents) FILTER (WHERE ple.entry_type = 'payment_gross'), 0)::bigint AS gross_cents,
      COALESCE(sum(ple.amount_cents) FILTER (WHERE ple.entry_type = 'platform_fee'), 0)::bigint
        - COALESCE(sum(ple.amount_cents) FILTER (WHERE ple.entry_type = 'refund_fee_reversal'), 0)::bigint AS platform_fee_cents,
      COALESCE(sum(ple.amount_cents) FILTER (WHERE ple.entry_type = 'processor_fee'), 0)::bigint AS processor_fee_cents,
      COALESCE(sum(ple.amount_cents) FILTER (WHERE ple.entry_type = 'partner_commission'), 0)::bigint AS partner_commission_cents,
      COALESCE(sum(ple.amount_cents) FILTER (WHERE ple.entry_type = 'refund_gross'), 0)::bigint AS refunded_cents,
      COALESCE(sum(ple.amount_cents) FILTER (WHERE ple.entry_type = 'chargeback_gross'), 0)::bigint AS chargeback_cents,
      COALESCE(sum(ple.amount_cents) FILTER (WHERE ple.entry_type = 'settlement_accrual'), 0)::bigint
        - COALESCE(sum(ple.amount_cents) FILTER (
            WHERE ple.entry_type = 'adjustment_compensating'
              AND ple.metadata->>'reason' IN (
                'full_refund_settlement_reversal',
                'partial_refund_settlement_adjustment',
                'processor_fee_settlement_adjustment',
                'chargeback_settlement_reversal'
              )
          ), 0)::bigint AS ledger_net_accrued_cents
    FROM public.payment_ledger_entries ple
    GROUP BY ple.currency
  ),
  pharmacy_ledger AS (
    SELECT
      fe.currency,
      COALESCE(sum(fe.amount_minor) FILTER (WHERE fe.event_type = 'payment_captured'), 0)::bigint AS gross_cents,
      0::bigint AS platform_fee_cents,
      COALESCE(sum(fe.amount_minor) FILTER (WHERE fe.event_type = 'psp_fee'), 0)::bigint AS processor_fee_cents,
      COALESCE(sum(fe.amount_minor) FILTER (WHERE fe.event_type = 'partner_commission_accrued'), 0)::bigint
        - COALESCE(sum(fe.amount_minor) FILTER (WHERE fe.event_type = 'partner_commission_reversed'), 0)::bigint AS partner_commission_cents,
      COALESCE(sum(fe.amount_minor) FILTER (WHERE fe.event_type = 'payment_refunded'), 0)::bigint AS refunded_cents,
      COALESCE(sum(fe.amount_minor) FILTER (WHERE fe.event_type = 'payment_chargeback'), 0)::bigint AS chargeback_cents,
      0::bigint AS ledger_net_accrued_cents
    FROM public.pharmacy_dispatch_financial_events fe
    GROUP BY fe.currency
  ),
  currencies AS (
    SELECT currency FROM appointment_ledger
    UNION
    SELECT currency FROM pharmacy_ledger
  ),
  combined AS (
    SELECT
      c.currency,
      COALESCE(a.gross_cents, 0) + COALESCE(p.gross_cents, 0) AS gross_cents,
      COALESCE(a.platform_fee_cents, 0) + COALESCE(p.platform_fee_cents, 0) AS platform_fee_cents,
      COALESCE(a.processor_fee_cents, 0) + COALESCE(p.processor_fee_cents, 0) AS processor_fee_cents,
      COALESCE(a.partner_commission_cents, 0) + COALESCE(p.partner_commission_cents, 0) AS partner_commission_cents,
      COALESCE(a.refunded_cents, 0) + COALESCE(p.refunded_cents, 0) AS refunded_cents,
      COALESCE(a.chargeback_cents, 0) + COALESCE(p.chargeback_cents, 0) AS chargeback_cents,
      COALESCE(a.gross_cents, 0)
        - COALESCE(a.platform_fee_cents, 0)
        - COALESCE(a.processor_fee_cents, 0)
        - COALESCE(a.refunded_cents, 0)
        - COALESCE(a.chargeback_cents, 0) AS appointment_formula_net_cents,
      COALESCE(a.ledger_net_accrued_cents, 0) AS appointment_ledger_net_cents
    FROM currencies c
    LEFT JOIN appointment_ledger a ON a.currency = c.currency
    LEFT JOIN pharmacy_ledger p ON p.currency = c.currency
  )
  SELECT COALESCE(
    jsonb_object_agg(
      currency,
      jsonb_build_object(
        'gross_cents', gross_cents,
        'platform_fee_cents', platform_fee_cents,
        'processor_fee_cents', processor_fee_cents,
        'partner_commission_cents', partner_commission_cents,
        'total_fees_cents', platform_fee_cents + processor_fee_cents + partner_commission_cents,
        'refunded_cents', refunded_cents,
        'chargeback_cents', chargeback_cents,
        'net_cents', gross_cents - (platform_fee_cents + processor_fee_cents + partner_commission_cents) - refunded_cents - chargeback_cents,
        'appointment_reconciliation_delta_cents', appointment_formula_net_cents - appointment_ledger_net_cents
      )
    ),
    '{}'::jsonb
  ) INTO v_totals_by_currency
  FROM combined;

  -- Divergence list (zero PII: only opaque IDs, currency, cents, and code).
  WITH div_rows AS (
    -- Missing attribution on confirmed appointment payment.
    SELECT jsonb_build_object(
      'code', 'missing_attribution',
      'payment_domain', 'appointment',
      'payment_id', ap.id,
      'currency', ap.currency,
      'expected_cents', ap.gross_amount,
      'actual_cents', 0
    ) AS item
    FROM public.appointment_payments ap
    WHERE ap.status IN ('approved', 'partially_refunded', 'refunded', 'charged_back')
      AND NOT EXISTS (
        SELECT 1 FROM public.payment_attributions pa
        WHERE pa.payment_domain = 'appointment' AND pa.payment_id = ap.id AND pa.status = 'active'
      )

    UNION ALL

    -- Missing settlement on confirmed appointment payment.
    SELECT jsonb_build_object(
      'code', 'missing_settlement',
      'payment_domain', 'appointment',
      'payment_id', ap.id,
      'currency', ap.currency,
      'expected_cents', ap.gross_amount,
      'actual_cents', 0
    ) AS item
    FROM public.appointment_payments ap
    WHERE ap.status IN ('approved', 'partially_refunded', 'refunded', 'charged_back')
      AND NOT EXISTS (
        SELECT 1 FROM public.payment_settlements ps
        WHERE ps.payment_domain = 'appointment' AND ps.payment_id = ap.id
      )

    UNION ALL

    -- Payment gross vs ledger gross mismatch on confirmed appointment payment.
    SELECT jsonb_build_object(
      'code', 'ledger_gross_mismatch',
      'payment_domain', 'appointment',
      'payment_id', ap.id,
      'currency', ap.currency,
      'expected_cents', ap.gross_amount,
      'actual_cents', COALESCE((
        SELECT sum(ple.amount_cents)::integer
        FROM public.payment_ledger_entries ple
        WHERE ple.payment_domain = 'appointment'
          AND ple.payment_id = ap.id
          AND ple.entry_type = 'payment_gross'
      ), 0)
    ) AS item
    FROM public.appointment_payments ap
    WHERE ap.status IN ('approved', 'partially_refunded', 'refunded', 'charged_back')
      AND COALESCE((
        SELECT sum(ple.amount_cents)::integer
        FROM public.payment_ledger_entries ple
        WHERE ple.payment_domain = 'appointment'
          AND ple.payment_id = ap.id
          AND ple.entry_type = 'payment_gross'
      ), 0) IS DISTINCT FROM ap.gross_amount

    UNION ALL

    -- Pharmacy payment missing attribution.
    SELECT jsonb_build_object(
      'code', 'missing_attribution',
      'payment_domain', 'pharmacy_dispatch',
      'payment_id', pp.id,
      'currency', pp.currency,
      'expected_cents', pp.amount_minor,
      'actual_cents', 0
    ) AS item
    FROM public.pharmacy_dispatch_payments pp
    WHERE pp.status IN ('approved', 'partially_refunded', 'refunded', 'charged_back')
      AND NOT EXISTS (
        SELECT 1 FROM public.payment_attributions pa
        WHERE pa.payment_domain = 'pharmacy_dispatch' AND pa.payment_id = pp.id AND pa.status = 'active'
      )

    UNION ALL

    -- Unbalanced pharmacy double-entry ledger event.
    SELECT jsonb_build_object(
      'code', 'pharmacy_ledger_unbalanced',
      'payment_domain', 'pharmacy_dispatch',
      'payment_id', fe.dispatch_payment_id,
      'currency', fe.currency,
      'expected_cents', fe.amount_minor,
      'actual_cents', COALESCE(sum(le.debit_minor) - sum(le.credit_minor), -1)
    ) AS item
    FROM public.pharmacy_dispatch_financial_events fe
    LEFT JOIN public.pharmacy_dispatch_financial_entries le ON le.event_id = fe.id
    GROUP BY fe.id, fe.dispatch_payment_id, fe.currency, fe.amount_minor
    HAVING COALESCE(sum(le.debit_minor), 0) <> fe.amount_minor
        OR COALESCE(sum(le.credit_minor), 0) <> fe.amount_minor
  )
  SELECT COALESCE(jsonb_agg(item), '[]'::jsonb) INTO v_divergences FROM div_rows;

  RETURN jsonb_build_object(
    'checked_payments_count', v_checked_payments,
    'counts_by_status_currency', v_counts_by_status_currency,
    'confirmed_without_attribution', v_confirmed_without_attribution,
    'confirmed_without_settlement', v_confirmed_without_settlement,
    'overdue_unsettled_after_sla', v_overdue_unsettled,
    'sla_hours', v_sla_hours,
    'duplicates_prevented', v_duplicates_prevented,
    'totals_by_currency', v_totals_by_currency,
    'divergences', v_divergences,
    'unexplained_divergences_count', jsonb_array_length(v_divergences),
    'generated_at', now()
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_payment_reconciliation_report(integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_payment_reconciliation_report(integer)
  TO service_role;

-- ---------------------------------------------------------------------------
-- 9. Idempotent backfill for existing confirmed payments
-- ---------------------------------------------------------------------------
DO $backfill$
DECLARE
  r record;
  v_attr_id uuid;
  v_earning_id uuid;
  v_settlement_id uuid;
  v_platform_fee integer;
  v_net_amount integer;
  v_gross_entry_id uuid;
  v_fee_entry_id uuid;
  v_accrual_entry_id uuid;
  v_payout_ref text;
BEGIN
  FOR r IN
    SELECT ap.*, de.id AS existing_earning_id, de.status AS existing_earning_status,
           de.paid_at AS existing_earning_paid_at, de.metadata AS existing_earning_metadata,
           d.payout_cbu, d.payout_alias, d.payout_pix_key
    FROM public.appointment_payments ap
    LEFT JOIN public.doctor_earnings de ON de.appointment_id = ap.appointment_id
    LEFT JOIN public.doctors d ON d.id = ap.doctor_id
    WHERE ap.status IN ('approved', 'partially_refunded', 'refunded', 'charged_back')
  LOOP
    INSERT INTO public.payment_attributions (
      payment_domain, payment_id, idempotency_key, origin_type,
      payer_id, payee_doctor_id, currency, amount_cents, locked_at, status, metadata
    ) VALUES (
      'appointment', r.id, 'attribution:appointment:' || r.id::text, 'direct',
      r.patient_id, r.doctor_id, r.currency, r.gross_amount,
      COALESCE(r.confirmed_at, r.paid_at, r.created_at), 'active',
      jsonb_build_object('backfill', true, 'appointment_id', r.appointment_id)
    )
    ON CONFLICT (idempotency_key) DO NOTHING;

    SELECT id INTO v_attr_id
    FROM public.payment_attributions
    WHERE payment_domain = 'appointment' AND payment_id = r.id AND status = 'active'
    LIMIT 1;

    v_platform_fee := round((r.gross_amount::numeric * 1800) / 10000)::integer;
    v_net_amount := GREATEST(0, r.gross_amount - v_platform_fee - COALESCE(r.provider_fee_cents, 0));

    IF r.existing_earning_id IS NULL THEN
      INSERT INTO public.doctor_earnings (
        doctor_id, appointment_id, appointment_payment_id,
        gross_amount, platform_fee_amount, processor_fee_amount, net_amount,
        currency, status, payout_cbu_snapshot, payout_alias_snapshot,
        idempotency_key, metadata
      ) VALUES (
        r.doctor_id, r.appointment_id, r.id,
        r.gross_amount, v_platform_fee, COALESCE(r.provider_fee_cents, 0), v_net_amount,
        r.currency,
        CASE WHEN r.status = 'refunded' THEN 'refunded' ELSE 'pending' END,
        r.payout_cbu, r.payout_alias,
        'doctor_earning:appointment:' || r.id::text,
        jsonb_build_object('backfill', true, 'commission_bps', 1800)
      )
      ON CONFLICT (appointment_id) DO NOTHING;
    END IF;

    SELECT id INTO v_earning_id
    FROM public.doctor_earnings
    WHERE appointment_id = r.appointment_id
    LIMIT 1;

    v_payout_ref := COALESCE(
      NULLIF(btrim(COALESCE(r.existing_earning_metadata->>'payment_reference', '')), ''),
      CASE WHEN r.existing_earning_status = 'paid' THEN 'LEGACY_PAID_' || v_earning_id::text ELSE NULL END
    );

    INSERT INTO public.payment_settlements (
      idempotency_key, payment_domain, payment_id, attribution_id,
      beneficiary_type, beneficiary_id, doctor_earning_id,
      currency, gross_amount_cents, platform_fee_cents, processor_fee_cents, net_amount_cents,
      status, payout_reference, settled_at, payout_destination_snapshot
    ) VALUES (
      'settlement:appointment:' || r.id::text || ':doctor:' || r.doctor_id::text,
      'appointment', r.id, v_attr_id,
      'doctor', r.doctor_id, v_earning_id,
      r.currency, r.gross_amount, v_platform_fee, COALESCE(r.provider_fee_cents, 0), v_net_amount,
      CASE
        WHEN r.status IN ('refunded', 'charged_back') AND r.existing_earning_status = 'paid' THEN 'reversed'
        WHEN r.status IN ('refunded', 'charged_back') THEN 'cancelled'
        WHEN r.existing_earning_status = 'paid' THEN 'settled'
        ELSE 'pending'
      END,
      v_payout_ref,
      CASE WHEN r.existing_earning_status = 'paid' THEN COALESCE(r.existing_earning_paid_at, r.updated_at, now()) ELSE NULL END,
      jsonb_strip_nulls(jsonb_build_object('payout_cbu', r.payout_cbu, 'payout_alias', r.payout_alias, 'payout_pix_key', r.payout_pix_key))
    )
    ON CONFLICT (idempotency_key) DO NOTHING;

    SELECT id INTO v_settlement_id
    FROM public.payment_settlements
    WHERE payment_domain = 'appointment' AND payment_id = r.id
      AND beneficiary_type = 'doctor' AND beneficiary_id = r.doctor_id
    LIMIT 1;

    UPDATE public.appointment_payments
       SET attribution_id = COALESCE(attribution_id, v_attr_id),
           settlement_id = COALESCE(settlement_id, v_settlement_id)
     WHERE id = r.id
       AND (attribution_id IS NULL OR settlement_id IS NULL);

    IF v_earning_id IS NOT NULL AND v_settlement_id IS NOT NULL THEN
      UPDATE public.doctor_earnings
         SET settlement_id = v_settlement_id
       WHERE id = v_earning_id AND settlement_id IS NULL;
    END IF;

    INSERT INTO public.payment_ledger_entries (
      idempotency_key, payment_domain, payment_id, attribution_id, settlement_id,
      entry_type, direction, amount_cents, currency, payer_id, payee_id,
      evidence_reference, metadata
    ) VALUES (
      'ledger:appointment:' || r.id::text || ':payment_gross',
      'appointment', r.id, v_attr_id, v_settlement_id,
      'payment_gross', 'credit', r.gross_amount, r.currency, r.patient_id, r.doctor_id,
      r.provider_payment_id, jsonb_build_object('backfill', true)
    )
    ON CONFLICT (idempotency_key) DO NOTHING;

    SELECT id INTO v_gross_entry_id FROM public.payment_ledger_entries
    WHERE idempotency_key = 'ledger:appointment:' || r.id::text || ':payment_gross';

    IF v_platform_fee > 0 THEN
      INSERT INTO public.payment_ledger_entries (
        idempotency_key, payment_domain, payment_id, attribution_id, settlement_id,
        entry_type, direction, amount_cents, currency, payer_id, payee_id,
        evidence_reference, metadata
      ) VALUES (
        'ledger:appointment:' || r.id::text || ':platform_fee',
        'appointment', r.id, v_attr_id, v_settlement_id,
        'platform_fee', 'debit', v_platform_fee, r.currency, r.patient_id, r.doctor_id,
        r.provider_payment_id, jsonb_build_object('backfill', true, 'commission_bps', 1800)
      )
      ON CONFLICT (idempotency_key) DO NOTHING;

      SELECT id INTO v_fee_entry_id FROM public.payment_ledger_entries
      WHERE idempotency_key = 'ledger:appointment:' || r.id::text || ':platform_fee';
    END IF;

    IF v_net_amount > 0 THEN
      INSERT INTO public.payment_ledger_entries (
        idempotency_key, payment_domain, payment_id, attribution_id, settlement_id,
        entry_type, direction, amount_cents, currency, payer_id, payee_id,
        evidence_reference, metadata
      ) VALUES (
        'ledger:appointment:' || r.id::text || ':settlement_accrual',
        'appointment', r.id, v_attr_id, v_settlement_id,
        'settlement_accrual', 'debit', v_net_amount, r.currency, r.patient_id, r.doctor_id,
        r.provider_payment_id, jsonb_build_object('backfill', true)
      )
      ON CONFLICT (idempotency_key) DO NOTHING;

      SELECT id INTO v_accrual_entry_id FROM public.payment_ledger_entries
      WHERE idempotency_key = 'ledger:appointment:' || r.id::text || ':settlement_accrual';
    END IF;

    IF r.status = 'refunded' THEN
      INSERT INTO public.payment_ledger_entries (
        idempotency_key, payment_domain, payment_id, attribution_id, settlement_id,
        entry_type, direction, amount_cents, currency, payer_id, payee_id,
        compensates_entry_id, evidence_reference, metadata
      ) VALUES (
        'ledger:appointment:' || r.id::text || ':refund_gross:0:' || r.gross_amount::text,
        'appointment', r.id, v_attr_id, v_settlement_id,
        'refund_gross', 'debit', r.gross_amount, r.currency, r.patient_id, r.doctor_id,
        v_gross_entry_id, r.provider_payment_id, jsonb_build_object('backfill', true)
      )
      ON CONFLICT (idempotency_key) DO NOTHING;

      IF v_platform_fee > 0 AND v_fee_entry_id IS NOT NULL THEN
        INSERT INTO public.payment_ledger_entries (
          idempotency_key, payment_domain, payment_id, attribution_id, settlement_id,
          entry_type, direction, amount_cents, currency, payer_id, payee_id,
          compensates_entry_id, evidence_reference, metadata
        ) VALUES (
          'ledger:appointment:' || r.id::text || ':refund_fee_reversal',
          'appointment', r.id, v_attr_id, v_settlement_id,
          'refund_fee_reversal', 'credit', v_platform_fee, r.currency, r.patient_id, r.doctor_id,
          v_fee_entry_id, r.provider_payment_id, jsonb_build_object('backfill', true)
        )
        ON CONFLICT (idempotency_key) DO NOTHING;
      END IF;

      IF v_net_amount > 0 AND v_accrual_entry_id IS NOT NULL THEN
        INSERT INTO public.payment_ledger_entries (
          idempotency_key, payment_domain, payment_id, attribution_id, settlement_id,
          entry_type, direction, amount_cents, currency, payer_id, payee_id,
          compensates_entry_id, evidence_reference, metadata
        ) VALUES (
          'ledger:appointment:' || r.id::text || ':refund_settlement_reversal',
          'appointment', r.id, v_attr_id, v_settlement_id,
          'adjustment_compensating', 'credit', v_net_amount, r.currency, r.patient_id, r.doctor_id,
          v_accrual_entry_id, r.provider_payment_id,
          jsonb_build_object('backfill', true, 'reason', 'full_refund_settlement_reversal')
        )
        ON CONFLICT (idempotency_key) DO NOTHING;
      END IF;
    END IF;
  END LOOP;

  -- Backfill pharmacy_dispatch_payments attributions.
  FOR r IN
    SELECT pp.id, pp.dispatch_request_id, pp.currency, pp.amount_minor, pp.paid_at,
           pp.referral_source_code AS pay_source,
           pr.patient_id, pr.assigned_doctor_id, pr.referral_partner_id,
           pr.referral_source_code AS req_source, pr.care_country
    FROM public.pharmacy_dispatch_payments pp
    JOIN public.pharmacy_dispatch_requests pr ON pr.id = pp.dispatch_request_id
    WHERE pp.status IN ('approved', 'partially_refunded', 'refunded', 'charged_back')
  LOOP
    INSERT INTO public.payment_attributions (
      payment_domain, payment_id, idempotency_key, origin_type,
      payer_id, payee_doctor_id, partner_id, source_code,
      currency, amount_cents, locked_at, status, metadata
    ) VALUES (
      'pharmacy_dispatch', r.id, 'attribution:pharmacy_dispatch:' || r.id::text,
      CASE WHEN r.referral_partner_id IS NOT NULL THEN 'partner_qr' ELSE 'pharmacy' END,
      r.patient_id, r.assigned_doctor_id, r.referral_partner_id,
      COALESCE(r.pay_source, r.req_source),
      r.currency, r.amount_minor, COALESCE(r.paid_at, now()), 'active',
      jsonb_build_object('backfill', true, 'dispatch_request_id', r.dispatch_request_id, 'care_country', r.care_country)
    )
    ON CONFLICT (idempotency_key) DO NOTHING;
  END LOOP;
END;
$backfill$;

COMMENT ON TABLE public.payment_webhook_events IS
  'Deduplicated, PII-minimized provider webhook journal keyed by (provider, provider_event_id).';
COMMENT ON TABLE public.payment_attributions IS
  '1:1 active commercial/origin attribution per payment, locked after payment confirmation; corrections append a new row via audited RPC.';
COMMENT ON TABLE public.payment_settlements IS
  'Resumable settlement/payout state machine with integer minor units and idempotency keys preventing double payouts.';
COMMENT ON TABLE public.payment_ledger_entries IS
  'Strict append-only financial ledger in integer cents; refunds and corrections post compensating entries referencing originals.';
COMMENT ON TABLE public.payment_reconciliation_runs IS
  'Append-only periodic reconciliation run log with PII-free per-currency totals and divergence reports.';

COMMIT;
