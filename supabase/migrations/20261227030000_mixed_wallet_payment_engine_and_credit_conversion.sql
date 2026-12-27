-- Issue #1335: Unified monetary mixed-payment engine (patient wallet first + Mercado Pago
-- only for the exact difference), atomic wallet holds via locked_credit_cents, idempotent
-- commit/release/refund lifecycles across appointments and pharmacy dispatch (AR/ARS & BR/BRL),
-- and reversible exact-amount conversion of legacy patient_consultation_credits to patient_wallets.
--
-- Invariants preserved:
--   1. Existing pricing configs (AR ARS 38.000 / doctor ARS 15.000; BR BRL 79 / doctor BRL 50) untouched.
--   2. Zero cross-currency conversion (ARS wallets only fund ARS; BRL wallets only fund BRL).
--   3. Balances never go negative; concurrent checkouts serialize on patient_wallets row lock (FOR UPDATE).
--   4. Every wallet hold, commit, release, and refund is idempotent and linked in patient_wallet_ledger.
--   5. Zero anon privileges; all SECURITY DEFINER functions use fixed search_path and service_role ACLs;
--      client-visible RLS policies use (SELECT auth.uid()).
--   6. No legacy credit worth less than the active consultation tariff can ever grant a full consultation.

BEGIN;

CREATE SCHEMA IF NOT EXISTS app_private;

-- ---------------------------------------------------------------------------
-- 1. Atomic wallet reservations table (backed by patient_wallets.locked_credit_cents)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.patient_wallet_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
  payment_domain text NOT NULL CHECK (payment_domain IN ('appointment', 'pharmacy_dispatch')),
  target_id uuid NOT NULL,
  currency text NOT NULL CHECK (currency IN ('ARS', 'BRL')),
  total_amount_cents bigint NOT NULL CHECK (total_amount_cents > 0),
  wallet_amount_cents bigint NOT NULL CHECK (wallet_amount_cents > 0),
  external_amount_cents bigint NOT NULL CHECK (external_amount_cents >= 0),
  status text NOT NULL DEFAULT 'reserved'
    CHECK (status IN ('reserved', 'committed', 'released', 'expired', 'refunded')),
  idempotency_key text NOT NULL UNIQUE,
  debit_ledger_id uuid REFERENCES public.patient_wallet_ledger(id) ON DELETE SET NULL,
  refund_ledger_id uuid REFERENCES public.patient_wallet_ledger(id) ON DELETE SET NULL,
  provider_payment_id text,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 minutes'),
  committed_at timestamptz,
  released_at timestamptz,
  release_reason text,
  refunded_at timestamptz,
  refund_reason text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT patient_wallet_reservations_sum_ck
    CHECK (wallet_amount_cents + external_amount_cents = total_amount_cents)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_patient_wallet_reservations_active_target
  ON public.patient_wallet_reservations (payment_domain, target_id)
  WHERE status IN ('reserved', 'committed');

CREATE INDEX IF NOT EXISTS idx_patient_wallet_reservations_patient_status
  ON public.patient_wallet_reservations (patient_id, status, expires_at);

ALTER TABLE public.patient_wallet_reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.patient_wallet_reservations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.patient_wallet_reservations TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.patient_wallet_reservations TO service_role;

DROP POLICY IF EXISTS "patient_wallet_reservations_select_own"
  ON public.patient_wallet_reservations;
CREATE POLICY "patient_wallet_reservations_select_own"
  ON public.patient_wallet_reservations
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.patients p
      WHERE p.id = patient_wallet_reservations.patient_id
        AND p.user_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles pr
      WHERE pr.user_id = (SELECT auth.uid())
        AND pr.active IS TRUE
        AND pr.role IN ('admin', 'platform_admin', 'organization_admin')
    )
  );

-- ---------------------------------------------------------------------------
-- 2. Reversible audit log for converting consultation_credits -> patient_wallets
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.consultation_credit_wallet_migrations (
  credit_id uuid PRIMARY KEY REFERENCES public.patient_consultation_credits(id) ON DELETE RESTRICT,
  patient_id uuid NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
  care_country text NOT NULL CHECK (care_country IN ('AR', 'BR')),
  currency text NOT NULL CHECK (currency IN ('ARS', 'BRL')),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  wallet_ledger_id uuid REFERENCES public.patient_wallet_ledger(id) ON DELETE RESTRICT,
  previous_credit_status text NOT NULL DEFAULT 'available',
  migrated_at timestamptz DEFAULT now(),
  rolled_back_at timestamptz,
  rollback_ledger_id uuid REFERENCES public.patient_wallet_ledger(id) ON DELETE SET NULL,
  CONSTRAINT consultation_credit_wallet_migrations_outcome_ck CHECK (
    (wallet_ledger_id IS NOT NULL AND migrated_at IS NOT NULL)
    OR (wallet_ledger_id IS NULL AND migrated_at IS NULL
        AND rolled_back_at IS NULL AND rollback_ledger_id IS NULL)
  ),
  CONSTRAINT consultation_credit_wallet_migrations_country_currency_ck
    CHECK ((care_country = 'AR' AND currency = 'ARS') OR (care_country = 'BR' AND currency = 'BRL'))
);

ALTER TABLE public.consultation_credit_wallet_migrations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.consultation_credit_wallet_migrations FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.consultation_credit_wallet_migrations TO service_role;

-- ---------------------------------------------------------------------------
-- 3. Additive schema extensions on existing ledger and payment tables
-- ---------------------------------------------------------------------------
ALTER TABLE public.patient_wallet_ledger
  ADD COLUMN IF NOT EXISTS dispatch_request_id uuid REFERENCES public.pharmacy_dispatch_requests(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS dispatch_payment_id uuid REFERENCES public.pharmacy_dispatch_payments(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reservation_id uuid REFERENCES public.patient_wallet_reservations(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_patient_wallet_ledger_dispatch
  ON public.patient_wallet_ledger (dispatch_request_id)
  WHERE dispatch_request_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_patient_wallet_ledger_reservation
  ON public.patient_wallet_ledger (reservation_id)
  WHERE reservation_id IS NOT NULL;

ALTER TABLE public.patient_wallet_ledger
  DROP CONSTRAINT IF EXISTS patient_wallet_ledger_kind_check;
ALTER TABLE public.patient_wallet_ledger
  ADD CONSTRAINT patient_wallet_ledger_kind_check
  CHECK (kind IN (
    'credit_grant',
    'appointment_payment',
    'dispatch_payment',
    'refund_credit',
    'credit_reversal',
    'manual_adjustment'
  ));

ALTER TABLE public.appointment_payments
  ADD COLUMN IF NOT EXISTS wallet_credit_cents bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS external_amount_cents bigint,
  ADD COLUMN IF NOT EXISTS wallet_reservation_id uuid REFERENCES public.patient_wallet_reservations(id) ON DELETE SET NULL;

DO $appt_payment_mixed_constraints$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.appointment_payments'::regclass
      AND conname = 'appointment_payments_wallet_credit_cents_ck'
  ) THEN
    ALTER TABLE public.appointment_payments
      ADD CONSTRAINT appointment_payments_wallet_credit_cents_ck
      CHECK (wallet_credit_cents >= 0);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.appointment_payments'::regclass
      AND conname = 'appointment_payments_external_amount_cents_ck'
  ) THEN
    ALTER TABLE public.appointment_payments
      ADD CONSTRAINT appointment_payments_external_amount_cents_ck
      CHECK (external_amount_cents IS NULL OR external_amount_cents >= 0);
  END IF;
END;
$appt_payment_mixed_constraints$;

ALTER TABLE public.pharmacy_dispatch_payments
  ADD COLUMN IF NOT EXISTS wallet_credit_cents integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS external_amount_minor integer,
  ADD COLUMN IF NOT EXISTS wallet_reservation_id uuid REFERENCES public.patient_wallet_reservations(id) ON DELETE SET NULL;

DO $dispatch_payment_mixed_constraints$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.pharmacy_dispatch_payments'::regclass
      AND conname = 'pharmacy_dispatch_payments_wallet_credit_cents_ck'
  ) THEN
    ALTER TABLE public.pharmacy_dispatch_payments
      ADD CONSTRAINT pharmacy_dispatch_payments_wallet_credit_cents_ck
      CHECK (wallet_credit_cents >= 0 AND wallet_credit_cents <= amount_minor);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.pharmacy_dispatch_payments'::regclass
      AND conname = 'pharmacy_dispatch_payments_external_amount_minor_ck'
  ) THEN
    ALTER TABLE public.pharmacy_dispatch_payments
      ADD CONSTRAINT pharmacy_dispatch_payments_external_amount_minor_ck
      CHECK (external_amount_minor IS NULL OR (external_amount_minor >= 0 AND external_amount_minor <= amount_minor));
  END IF;
END;
$dispatch_payment_mixed_constraints$;

ALTER TABLE public.pharmacy_dispatch_payments
  DROP CONSTRAINT IF EXISTS pharmacy_dispatch_payments_provider_check;
ALTER TABLE public.pharmacy_dispatch_payments
  ADD CONSTRAINT pharmacy_dispatch_payments_provider_check
  CHECK (provider IN ('mercadopago', 'manual', 'autamedica_wallet'));

ALTER TABLE public.pharmacy_dispatch_requests
  DROP CONSTRAINT IF EXISTS pharmacy_dispatch_requests_payment_funding_source_ck;
ALTER TABLE public.pharmacy_dispatch_requests
  ADD CONSTRAINT pharmacy_dispatch_requests_payment_funding_source_ck
  CHECK (payment_funding_source IN (
    'direct_payment',
    'consultation_credit',
    'patient_wallet',
    'mixed_wallet_mercadopago'
  ));

DO $expand_escalation_funding_source$
DECLARE
  v_constraint_name text;
BEGIN
  IF to_regclass('public.dispatch_escalation_notifications') IS NOT NULL THEN
    SELECT conname INTO v_constraint_name
    FROM pg_constraint
    WHERE conrelid = 'public.dispatch_escalation_notifications'::regclass
      AND pg_get_constraintdef(oid) ILIKE '%funding_source%';
    IF v_constraint_name IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.dispatch_escalation_notifications DROP CONSTRAINT %I', v_constraint_name);
    END IF;
    ALTER TABLE public.dispatch_escalation_notifications
      ADD CONSTRAINT dispatch_escalation_notifications_funding_source_check
      CHECK (funding_source IN (
        'direct_payment',
        'consultation_credit',
        'patient_wallet',
        'mixed_wallet_mercadopago'
      ));
  END IF;
END;
$expand_escalation_funding_source$;

ALTER TABLE public.patient_consultation_credits
  ADD COLUMN IF NOT EXISTS converted_to_wallet_ledger_id uuid REFERENCES public.patient_wallet_ledger(id) ON DELETE SET NULL;

ALTER TABLE public.patient_consultation_credits
  DROP CONSTRAINT IF EXISTS patient_consultation_credits_status_check;
ALTER TABLE public.patient_consultation_credits
  ADD CONSTRAINT patient_consultation_credits_status_check
  CHECK (status IN ('available', 'reserved', 'consumed', 'revoked', 'converted_to_wallet'));

-- ---------------------------------------------------------------------------
-- 4. Update pharmacy payment identity guard to allow clean retry after failure
--    while keeping confirmed/pending/terminal records strictly immutable
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_pharmacy_dispatch_payment()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = 'pg_catalog', 'public'
AS $function$
DECLARE
  v_retryable boolean := OLD.status IN ('initializing', 'failed', 'rejected', 'cancelled');
BEGIN
  IF NEW.dispatch_request_id IS DISTINCT FROM OLD.dispatch_request_id
     OR NEW.currency IS DISTINCT FROM OLD.currency
     OR NEW.amount_minor IS DISTINCT FROM OLD.amount_minor THEN
    RAISE EXCEPTION 'pharmacy_payment_identity_immutable' USING ERRCODE = '42501';
  END IF;

  IF NOT v_retryable THEN
    IF NEW.provider IS DISTINCT FROM OLD.provider
       OR NEW.wallet_credit_cents IS DISTINCT FROM OLD.wallet_credit_cents
       OR NEW.external_amount_minor IS DISTINCT FROM OLD.external_amount_minor
       OR NEW.wallet_reservation_id IS DISTINCT FROM OLD.wallet_reservation_id
       OR (OLD.provider_preference_id IS NOT NULL AND NEW.provider_preference_id IS DISTINCT FROM OLD.provider_preference_id)
       OR (OLD.provider_payment_id IS NOT NULL AND NEW.provider_payment_id IS DISTINCT FROM OLD.provider_payment_id) THEN
      RAISE EXCEPTION 'pharmacy_payment_identity_immutable' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF OLD.status IN ('refunded', 'charged_back') AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'pharmacy_financial_terminal_state' USING ERRCODE = '42501';
  END IF;

  IF OLD.status IN ('approved', 'partially_refunded')
     AND NEW.status IN ('initializing', 'pending', 'failed', 'rejected', 'cancelled') THEN
    RAISE EXCEPTION 'pharmacy_approved_payment_cannot_regress' USING ERRCODE = '42501';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.guard_pharmacy_dispatch_payment()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guard_pharmacy_dispatch_payment()
  TO service_role;

-- ---------------------------------------------------------------------------
-- 5. Preserve exact signature of grant_patient_wallet_credit while fixing
--    source attribution metadata (topup vs credit migration vs refund vs admin)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.grant_patient_wallet_credit(
  p_patient_id uuid,
  p_amount_cents bigint,
  p_reason text,
  p_appointment_id uuid DEFAULT NULL,
  p_created_by uuid DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL,
  p_expires_at timestamptz DEFAULT NULL
)
RETURNS TABLE (
  success boolean,
  ledger_id uuid,
  new_available_credit_cents bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_ref text;
  v_wallet public.patient_wallets;
  v_ledger_id uuid;
  v_source text;
BEGIN
  IF p_patient_id IS NULL THEN
    RAISE EXCEPTION 'patient_id_required';
  END IF;

  IF p_amount_cents IS NULL OR p_amount_cents <= 0 THEN
    RAISE EXCEPTION 'amount_must_be_positive';
  END IF;

  v_ref := COALESCE(
    NULLIF(p_idempotency_key, ''),
    'patient_credit_grant:' || p_patient_id::text || ':' || pg_catalog.gen_random_uuid()::text
  );

  SELECT l.id
  INTO v_ledger_id
  FROM public.patient_wallet_ledger l
  WHERE l.ref = v_ref
  LIMIT 1;

  IF v_ledger_id IS NOT NULL THEN
    SELECT w.*
    INTO v_wallet
    FROM public.patient_wallets w
    WHERE w.patient_id = p_patient_id;

    success := true;
    ledger_id := v_ledger_id;
    new_available_credit_cents := COALESCE(v_wallet.available_credit_cents, 0);
    RETURN NEXT;
    RETURN;
  END IF;

  PERFORM public.ensure_patient_wallet(p_patient_id);

  SELECT *
  INTO v_wallet
  FROM public.patient_wallets
  WHERE patient_id = p_patient_id
  FOR UPDATE;

  UPDATE public.patient_wallets
  SET available_credit_cents = available_credit_cents + p_amount_cents
  WHERE id = v_wallet.id
  RETURNING * INTO v_wallet;

  v_source := CASE
    WHEN v_ref LIKE 'wallet_topup:%' THEN 'mercadopago_topup'
    WHEN v_ref LIKE 'consultation_credit_convert:%' THEN 'consultation_credit_migration'
    WHEN v_ref LIKE 'wallet_refund:%' OR v_ref LIKE 'unattended_%' THEN 'refund_credit'
    ELSE 'admin_credit'
  END;

  INSERT INTO public.patient_wallet_ledger (
    patient_id,
    kind,
    amount_cents,
    currency,
    balance_after_cents,
    ref,
    appointment_id,
    reason,
    metadata,
    created_by,
    expires_at
  )
  VALUES (
    p_patient_id,
    'credit_grant',
    p_amount_cents,
    v_wallet.currency,
    v_wallet.available_credit_cents,
    v_ref,
    p_appointment_id,
    p_reason,
    jsonb_build_object('source', v_source, 'non_withdrawable', true),
    COALESCE(p_created_by, auth.uid()),
    p_expires_at
  )
  RETURNING id INTO v_ledger_id;

  success := true;
  ledger_id := v_ledger_id;
  new_available_credit_cents := v_wallet.available_credit_cents;
  RETURN NEXT;
END;
$function$;

REVOKE ALL ON FUNCTION public.grant_patient_wallet_credit(
  uuid, bigint, text, uuid, uuid, text, timestamptz
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_patient_wallet_credit(
  uuid, bigint, text, uuid, uuid, text, timestamptz
) TO service_role;

-- ---------------------------------------------------------------------------
-- 6. Core atomic wallet reservation lifecycle RPCs
-- ---------------------------------------------------------------------------

-- 6a. Release expired reservations back to available_credit_cents (deadlock-safe order)
CREATE OR REPLACE FUNCTION public.release_expired_patient_wallet_reservations(
  p_patient_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_res public.patient_wallet_reservations%ROWTYPE;
  v_wallet public.patient_wallets%ROWTYPE;
  v_released_count integer := 0;
  v_released_cents bigint := 0;
BEGIN
  FOR v_res IN
    SELECT r.*
    FROM public.patient_wallet_reservations r
    WHERE r.status = 'reserved'
      AND r.expires_at <= pg_catalog.now()
      AND (p_patient_id IS NULL OR r.patient_id = p_patient_id)
    ORDER BY r.patient_id ASC, r.created_at ASC, r.id ASC
    FOR UPDATE SKIP LOCKED
  LOOP
    SELECT * INTO v_wallet
    FROM public.patient_wallets
    WHERE patient_id = v_res.patient_id
    FOR UPDATE;

    IF FOUND THEN
      UPDATE public.patient_wallets
         SET locked_credit_cents = GREATEST(0, locked_credit_cents - v_res.wallet_amount_cents),
             available_credit_cents = available_credit_cents + v_res.wallet_amount_cents,
             updated_at = pg_catalog.now()
       WHERE id = v_wallet.id;
    END IF;

    UPDATE public.patient_wallet_reservations
       SET status = 'expired',
           released_at = pg_catalog.now(),
           release_reason = COALESCE(release_reason, 'reservation_ttl_expired'),
           updated_at = pg_catalog.now()
     WHERE id = v_res.id
       AND status = 'reserved';

    IF FOUND THEN
      v_released_count := v_released_count + 1;
      v_released_cents := v_released_cents + v_res.wallet_amount_cents;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'released_count', v_released_count,
    'released_cents', v_released_cents
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.release_expired_patient_wallet_reservations(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_expired_patient_wallet_reservations(uuid)
  TO service_role;

-- 6b. Authoritative server-side mixed quote (read-only + lazy expired-hold release)
CREATE OR REPLACE FUNCTION public.quote_patient_mixed_payment(
  p_patient_id uuid,
  p_total_amount_cents bigint,
  p_currency text,
  p_payment_domain text DEFAULT NULL,
  p_target_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_min_external_cents CONSTANT bigint := 100;
  v_wallet public.patient_wallets%ROWTYPE;
  v_existing public.patient_wallet_reservations%ROWTYPE;
  v_available bigint := 0;
  v_locked bigint := 0;
  v_wallet_applied bigint := 0;
  v_external bigint := 0;
  v_raw_external bigint := 0;
  v_mode text := 'external_only';
BEGIN
  IF p_total_amount_cents IS NULL OR p_total_amount_cents <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_total_amount');
  END IF;

  IF p_currency IS NULL OR p_currency NOT IN ('ARS', 'BRL') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'billing_currency_unsupported');
  END IF;

  IF p_patient_id IS NULL THEN
    RETURN jsonb_build_object(
      'ok', true,
      'mode', 'external_only',
      'currency', p_currency,
      'total_amount_cents', p_total_amount_cents,
      'wallet_available_cents', 0,
      'wallet_locked_cents', 0,
      'wallet_applied_cents', 0,
      'external_amount_cents', p_total_amount_cents,
      'remaining_wallet_cents', 0,
      'reservation_id', NULL,
      'reservation_status', NULL
    );
  END IF;

  PERFORM public.release_expired_patient_wallet_reservations(p_patient_id);

  SELECT * INTO v_wallet
  FROM public.patient_wallets
  WHERE patient_id = p_patient_id;

  IF FOUND THEN
    IF v_wallet.currency IS DISTINCT FROM p_currency THEN
      RETURN jsonb_build_object(
        'ok', false,
        'error', 'billing_currency_conflict',
        'wallet_currency', v_wallet.currency,
        'expected_currency', p_currency
      );
    END IF;
    v_available := COALESCE(v_wallet.available_credit_cents, 0);
    v_locked := COALESCE(v_wallet.locked_credit_cents, 0);
  END IF;

  IF p_payment_domain IN ('appointment', 'pharmacy_dispatch') AND p_target_id IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.patient_wallet_reservations r
    WHERE r.payment_domain = p_payment_domain
      AND r.target_id = p_target_id
      AND r.status IN ('reserved', 'committed')
    LIMIT 1;

    IF FOUND THEN
      IF v_existing.currency IS DISTINCT FROM p_currency THEN
        RETURN jsonb_build_object('ok', false, 'error', 'billing_currency_conflict');
      END IF;
      RETURN jsonb_build_object(
        'ok', true,
        'mode', CASE WHEN v_existing.external_amount_cents = 0 THEN 'wallet_full' ELSE 'mixed' END,
        'currency', v_existing.currency,
        'total_amount_cents', v_existing.total_amount_cents,
        'wallet_available_cents', v_available,
        'wallet_locked_cents', v_locked,
        'wallet_applied_cents', v_existing.wallet_amount_cents,
        'external_amount_cents', v_existing.external_amount_cents,
        'remaining_wallet_cents', v_available,
        'reservation_id', v_existing.id,
        'reservation_status', v_existing.status
      );
    END IF;
  END IF;

  IF v_available <= 0 THEN
    v_mode := 'external_only';
    v_wallet_applied := 0;
    v_external := p_total_amount_cents;
  ELSIF v_available >= p_total_amount_cents THEN
    v_mode := 'wallet_full';
    v_wallet_applied := p_total_amount_cents;
    v_external := 0;
  ELSE
    v_raw_external := p_total_amount_cents - v_available;
    IF v_raw_external < v_min_external_cents THEN
      IF p_total_amount_cents > v_min_external_cents THEN
        v_wallet_applied := p_total_amount_cents - v_min_external_cents;
        v_external := v_min_external_cents;
        v_mode := 'mixed';
      ELSE
        v_wallet_applied := 0;
        v_external := p_total_amount_cents;
        v_mode := 'external_only';
      END IF;
    ELSE
      v_wallet_applied := v_available;
      v_external := v_raw_external;
      v_mode := 'mixed';
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'mode', v_mode,
    'currency', p_currency,
    'total_amount_cents', p_total_amount_cents,
    'wallet_available_cents', v_available,
    'wallet_locked_cents', v_locked,
    'wallet_applied_cents', v_wallet_applied,
    'external_amount_cents', v_external,
    'remaining_wallet_cents', GREATEST(0, v_available - v_wallet_applied),
    'reservation_id', NULL,
    'reservation_status', NULL
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.quote_patient_mixed_payment(uuid, bigint, text, text, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.quote_patient_mixed_payment(uuid, bigint, text, text, uuid)
  TO service_role;

-- 6c. Atomic wallet reservation (row-locked FOR UPDATE on patient_wallets)
CREATE OR REPLACE FUNCTION public.reserve_patient_wallet_for_payment(
  p_patient_id uuid,
  p_payment_domain text,
  p_target_id uuid,
  p_total_amount_cents bigint,
  p_currency text,
  p_idempotency_key text DEFAULT NULL,
  p_ttl_minutes integer DEFAULT 30
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_min_external_cents CONSTANT bigint := 100;
  v_ttl integer := GREATEST(5, LEAST(120, COALESCE(p_ttl_minutes, 30)));
  v_wallet public.patient_wallets%ROWTYPE;
  v_existing public.patient_wallet_reservations%ROWTYPE;
  v_created public.patient_wallet_reservations%ROWTYPE;
  v_key text;
  v_wallet_applied bigint := 0;
  v_external bigint := 0;
  v_raw_external bigint := 0;
BEGIN
  IF p_patient_id IS NULL
     OR p_target_id IS NULL
     OR p_payment_domain NOT IN ('appointment', 'pharmacy_dispatch')
     OR p_total_amount_cents IS NULL OR p_total_amount_cents <= 0
     OR p_currency IS NULL OR p_currency NOT IN ('ARS', 'BRL') THEN
    RAISE EXCEPTION 'invalid_wallet_reservation_arguments' USING ERRCODE = '22023';
  END IF;

  PERFORM public.release_expired_patient_wallet_reservations(p_patient_id);

  SELECT * INTO v_wallet
  FROM public.patient_wallets
  WHERE patient_id = p_patient_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', true,
      'mode', 'external_only',
      'idempotent', false,
      'reservation_id', NULL,
      'currency', p_currency,
      'total_amount_cents', p_total_amount_cents,
      'wallet_applied_cents', 0,
      'external_amount_cents', p_total_amount_cents,
      'available_credit_cents', 0,
      'locked_credit_cents', 0
    );
  END IF;

  IF v_wallet.currency IS DISTINCT FROM p_currency THEN
    RAISE EXCEPTION 'billing_currency_conflict' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_existing
  FROM public.patient_wallet_reservations r
  WHERE r.payment_domain = p_payment_domain
    AND r.target_id = p_target_id
    AND r.status IN ('reserved', 'committed')
  LIMIT 1
  FOR UPDATE;

  IF FOUND THEN
    IF v_existing.currency IS DISTINCT FROM p_currency THEN
      RAISE EXCEPTION 'billing_currency_conflict' USING ERRCODE = '42501';
    END IF;
    IF v_existing.total_amount_cents = p_total_amount_cents OR v_existing.status = 'committed' THEN
      RETURN jsonb_build_object(
        'ok', true,
        'mode', CASE WHEN v_existing.external_amount_cents = 0 THEN 'wallet_full' ELSE 'mixed' END,
        'idempotent', true,
        'reservation_id', v_existing.id,
        'reservation_status', v_existing.status,
        'currency', v_existing.currency,
        'total_amount_cents', v_existing.total_amount_cents,
        'wallet_applied_cents', v_existing.wallet_amount_cents,
        'external_amount_cents', v_existing.external_amount_cents,
        'available_credit_cents', v_wallet.available_credit_cents,
        'locked_credit_cents', v_wallet.locked_credit_cents,
        'expires_at', v_existing.expires_at
      );
    END IF;
    -- Tariff changed while reservation was still open: release old hold and re-quote.
    UPDATE public.patient_wallets
       SET locked_credit_cents = GREATEST(0, locked_credit_cents - v_existing.wallet_amount_cents),
           available_credit_cents = available_credit_cents + v_existing.wallet_amount_cents,
           updated_at = pg_catalog.now()
     WHERE id = v_wallet.id
     RETURNING * INTO v_wallet;

    UPDATE public.patient_wallet_reservations
       SET status = 'released',
           released_at = pg_catalog.now(),
           release_reason = 'requoted_total_amount_changed',
           updated_at = pg_catalog.now()
     WHERE id = v_existing.id;
  END IF;

  IF v_wallet.available_credit_cents <= 0 THEN
    RETURN jsonb_build_object(
      'ok', true,
      'mode', 'external_only',
      'idempotent', false,
      'reservation_id', NULL,
      'currency', p_currency,
      'total_amount_cents', p_total_amount_cents,
      'wallet_applied_cents', 0,
      'external_amount_cents', p_total_amount_cents,
      'available_credit_cents', v_wallet.available_credit_cents,
      'locked_credit_cents', v_wallet.locked_credit_cents
    );
  END IF;

  IF v_wallet.available_credit_cents >= p_total_amount_cents THEN
    v_wallet_applied := p_total_amount_cents;
    v_external := 0;
  ELSE
    v_raw_external := p_total_amount_cents - v_wallet.available_credit_cents;
    IF v_raw_external < v_min_external_cents THEN
      IF p_total_amount_cents > v_min_external_cents THEN
        v_wallet_applied := p_total_amount_cents - v_min_external_cents;
        v_external := v_min_external_cents;
      ELSE
        RETURN jsonb_build_object(
          'ok', true,
          'mode', 'external_only',
          'idempotent', false,
          'reservation_id', NULL,
          'currency', p_currency,
          'total_amount_cents', p_total_amount_cents,
          'wallet_applied_cents', 0,
          'external_amount_cents', p_total_amount_cents,
          'available_credit_cents', v_wallet.available_credit_cents,
          'locked_credit_cents', v_wallet.locked_credit_cents
        );
      END IF;
    ELSE
      v_wallet_applied := v_wallet.available_credit_cents;
      v_external := v_raw_external;
    END IF;
  END IF;

  v_key := COALESCE(
    NULLIF(pg_catalog.btrim(COALESCE(p_idempotency_key, '')), ''),
    'wallet_res:' || p_payment_domain || ':' || p_target_id::text || ':' || pg_catalog.gen_random_uuid()::text
  );

  SELECT * INTO v_existing
  FROM public.patient_wallet_reservations
  WHERE idempotency_key = v_key
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'ok', true,
      'mode', CASE WHEN v_existing.external_amount_cents = 0 THEN 'wallet_full' ELSE 'mixed' END,
      'idempotent', true,
      'reservation_id', v_existing.id,
      'reservation_status', v_existing.status,
      'currency', v_existing.currency,
      'total_amount_cents', v_existing.total_amount_cents,
      'wallet_applied_cents', v_existing.wallet_amount_cents,
      'external_amount_cents', v_existing.external_amount_cents,
      'available_credit_cents', v_wallet.available_credit_cents,
      'locked_credit_cents', v_wallet.locked_credit_cents,
      'expires_at', v_existing.expires_at
    );
  END IF;

  UPDATE public.patient_wallets
     SET available_credit_cents = available_credit_cents - v_wallet_applied,
         locked_credit_cents = locked_credit_cents + v_wallet_applied,
         updated_at = pg_catalog.now()
   WHERE id = v_wallet.id
   RETURNING * INTO v_wallet;

  INSERT INTO public.patient_wallet_reservations (
    patient_id,
    payment_domain,
    target_id,
    currency,
    total_amount_cents,
    wallet_amount_cents,
    external_amount_cents,
    status,
    idempotency_key,
    expires_at,
    metadata
  ) VALUES (
    p_patient_id,
    p_payment_domain,
    p_target_id,
    p_currency,
    p_total_amount_cents,
    v_wallet_applied,
    v_external,
    'reserved',
    v_key,
    pg_catalog.now() + pg_catalog.make_interval(mins => v_ttl),
    jsonb_build_object(
      'mode', CASE WHEN v_external = 0 THEN 'wallet_full' ELSE 'mixed' END,
      'ttl_minutes', v_ttl
    )
  )
  RETURNING * INTO v_created;

  RETURN jsonb_build_object(
    'ok', true,
    'mode', CASE WHEN v_external = 0 THEN 'wallet_full' ELSE 'mixed' END,
    'idempotent', false,
    'reservation_id', v_created.id,
    'reservation_status', v_created.status,
    'currency', v_created.currency,
    'total_amount_cents', v_created.total_amount_cents,
    'wallet_applied_cents', v_created.wallet_amount_cents,
    'external_amount_cents', v_created.external_amount_cents,
    'available_credit_cents', v_wallet.available_credit_cents,
    'locked_credit_cents', v_wallet.locked_credit_cents,
    'expires_at', v_created.expires_at
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.reserve_patient_wallet_for_payment(
  uuid, text, uuid, bigint, text, text, integer
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_patient_wallet_for_payment(
  uuid, text, uuid, bigint, text, text, integer
) TO service_role;

-- 6d. Atomic, idempotent commit of a wallet reservation once external payment approves
CREATE OR REPLACE FUNCTION public.commit_patient_wallet_reservation(
  p_reservation_id uuid,
  p_provider_payment_id text DEFAULT NULL,
  p_appointment_payment_id uuid DEFAULT NULL,
  p_dispatch_payment_id uuid DEFAULT NULL,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_res public.patient_wallet_reservations%ROWTYPE;
  v_wallet public.patient_wallets%ROWTYPE;
  v_ledger_id uuid;
  v_ref text;
  v_kind text;
  v_reason text;
BEGIN
  IF p_reservation_id IS NULL THEN
    RAISE EXCEPTION 'reservation_id_required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_res
  FROM public.patient_wallet_reservations
  WHERE id = p_reservation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('committed', false, 'code', 'RESERVATION_NOT_FOUND');
  END IF;

  SELECT * INTO v_wallet
  FROM public.patient_wallets
  WHERE patient_id = v_res.patient_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('committed', false, 'code', 'WALLET_NOT_FOUND');
  END IF;

  IF v_res.status = 'committed' THEN
    RETURN jsonb_build_object(
      'committed', true,
      'idempotent', true,
      'reservation_id', v_res.id,
      'ledger_id', v_res.debit_ledger_id,
      'wallet_amount_cents', v_res.wallet_amount_cents,
      'available_credit_cents', v_wallet.available_credit_cents,
      'locked_credit_cents', v_wallet.locked_credit_cents
    );
  END IF;

  IF v_res.status = 'refunded' THEN
    RETURN jsonb_build_object(
      'committed', false,
      'code', 'RESERVATION_ALREADY_REFUNDED',
      'reservation_id', v_res.id
    );
  END IF;

  IF v_res.status IN ('released', 'expired') THEN
    -- Late PSP approval after hold expiry: re-debit atomically only if balance covers it.
    IF v_wallet.available_credit_cents < v_res.wallet_amount_cents THEN
      RETURN jsonb_build_object(
        'committed', false,
        'code', 'RESERVATION_EXPIRED_INSUFFICIENT_BALANCE',
        'reservation_id', v_res.id,
        'required_cents', v_res.wallet_amount_cents,
        'available_credit_cents', v_wallet.available_credit_cents
      );
    END IF;

    UPDATE public.patient_wallets
       SET available_credit_cents = available_credit_cents - v_res.wallet_amount_cents,
           updated_at = pg_catalog.now()
     WHERE id = v_wallet.id
     RETURNING * INTO v_wallet;
  ELSE
    -- Normal path: consume from locked_credit_cents.
    IF v_wallet.locked_credit_cents < v_res.wallet_amount_cents THEN
      RETURN jsonb_build_object(
        'committed', false,
        'code', 'LOCKED_BALANCE_UNDERFLOW',
        'reservation_id', v_res.id
      );
    END IF;

    UPDATE public.patient_wallets
       SET locked_credit_cents = locked_credit_cents - v_res.wallet_amount_cents,
           updated_at = pg_catalog.now()
     WHERE id = v_wallet.id
     RETURNING * INTO v_wallet;
  END IF;

  v_ref := 'wallet_reservation_commit:' || v_res.id::text;
  v_kind := CASE
    WHEN v_res.payment_domain = 'pharmacy_dispatch' THEN 'dispatch_payment'
    ELSE 'appointment_payment'
  END;
  v_reason := COALESCE(
    NULLIF(pg_catalog.btrim(COALESCE(p_reason, '')), ''),
    CASE
      WHEN v_res.external_amount_cents > 0 THEN 'Pago mixto (billetera + Mercado Pago)'
      ELSE 'Pago de consulta con saldo AutaMedica'
    END
  );

  SELECT id INTO v_ledger_id
  FROM public.patient_wallet_ledger
  WHERE ref = v_ref
  LIMIT 1;

  IF v_ledger_id IS NULL THEN
    INSERT INTO public.patient_wallet_ledger (
      patient_id,
      kind,
      amount_cents,
      currency,
      balance_after_cents,
      ref,
      appointment_id,
      appointment_payment_id,
      dispatch_request_id,
      dispatch_payment_id,
      reservation_id,
      reason,
      metadata
    ) VALUES (
      v_res.patient_id,
      v_kind,
      v_res.wallet_amount_cents,
      v_res.currency,
      v_wallet.available_credit_cents,
      v_ref,
      CASE WHEN v_res.payment_domain = 'appointment' THEN v_res.target_id ELSE NULL END,
      p_appointment_payment_id,
      CASE WHEN v_res.payment_domain = 'pharmacy_dispatch' THEN v_res.target_id ELSE NULL END,
      p_dispatch_payment_id,
      v_res.id,
      v_reason,
      jsonb_build_object(
        'source', CASE WHEN v_res.external_amount_cents > 0 THEN 'mixed_wallet_mercadopago' ELSE 'patient_wallet' END,
        'payment_domain', v_res.payment_domain,
        'target_id', v_res.target_id,
        'provider_payment_id', p_provider_payment_id,
        'total_amount_cents', v_res.total_amount_cents,
        'wallet_amount_cents', v_res.wallet_amount_cents,
        'external_amount_cents', v_res.external_amount_cents
      )
    )
    RETURNING id INTO v_ledger_id;
  END IF;

  UPDATE public.patient_wallet_reservations
     SET status = 'committed',
         committed_at = COALESCE(committed_at, pg_catalog.now()),
         debit_ledger_id = COALESCE(debit_ledger_id, v_ledger_id),
         provider_payment_id = COALESCE(NULLIF(pg_catalog.btrim(COALESCE(p_provider_payment_id, '')), ''), provider_payment_id),
         updated_at = pg_catalog.now()
   WHERE id = v_res.id;

  RETURN jsonb_build_object(
    'committed', true,
    'idempotent', false,
    'reservation_id', v_res.id,
    'ledger_id', v_ledger_id,
    'wallet_amount_cents', v_res.wallet_amount_cents,
    'available_credit_cents', v_wallet.available_credit_cents,
    'locked_credit_cents', v_wallet.locked_credit_cents
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.commit_patient_wallet_reservation(uuid, text, uuid, uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.commit_patient_wallet_reservation(uuid, text, uuid, uuid, text)
  TO service_role;

-- 6e. Atomic, idempotent release of an uncommitted wallet reservation (failure/reject/cancel/abandon)
CREATE OR REPLACE FUNCTION public.release_patient_wallet_reservation(
  p_reservation_id uuid,
  p_reason text DEFAULT 'external_payment_failed'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_res public.patient_wallet_reservations%ROWTYPE;
  v_wallet public.patient_wallets%ROWTYPE;
BEGIN
  IF p_reservation_id IS NULL THEN
    RAISE EXCEPTION 'reservation_id_required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_res
  FROM public.patient_wallet_reservations
  WHERE id = p_reservation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('released', false, 'code', 'RESERVATION_NOT_FOUND');
  END IF;

  SELECT * INTO v_wallet
  FROM public.patient_wallets
  WHERE patient_id = v_res.patient_id
  FOR UPDATE;

  IF v_res.status IN ('released', 'expired') THEN
    RETURN jsonb_build_object(
      'released', true,
      'idempotent', true,
      'reservation_id', v_res.id,
      'restored_cents', 0,
      'available_credit_cents', COALESCE(v_wallet.available_credit_cents, 0),
      'locked_credit_cents', COALESCE(v_wallet.locked_credit_cents, 0)
    );
  END IF;

  IF v_res.status IN ('committed', 'refunded') THEN
    RETURN jsonb_build_object(
      'released', false,
      'code', 'RESERVATION_ALREADY_COMMITTED',
      'reservation_id', v_res.id,
      'status', v_res.status
    );
  END IF;

  IF v_wallet.id IS NOT NULL THEN
    UPDATE public.patient_wallets
       SET locked_credit_cents = GREATEST(0, locked_credit_cents - v_res.wallet_amount_cents),
           available_credit_cents = available_credit_cents + v_res.wallet_amount_cents,
           updated_at = pg_catalog.now()
     WHERE id = v_wallet.id
     RETURNING * INTO v_wallet;
  END IF;

  UPDATE public.patient_wallet_reservations
     SET status = 'released',
         released_at = pg_catalog.now(),
         release_reason = COALESCE(NULLIF(pg_catalog.btrim(COALESCE(p_reason, '')), ''), 'external_payment_failed'),
         updated_at = pg_catalog.now()
   WHERE id = v_res.id
     AND status = 'reserved';

  RETURN jsonb_build_object(
    'released', true,
    'idempotent', false,
    'reservation_id', v_res.id,
    'restored_cents', v_res.wallet_amount_cents,
    'available_credit_cents', COALESCE(v_wallet.available_credit_cents, 0),
    'locked_credit_cents', COALESCE(v_wallet.locked_credit_cents, 0)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.release_patient_wallet_reservation(uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_patient_wallet_reservation(uuid, text)
  TO service_role;

-- 6f. Coherent reversal of the wallet leg when external PSP payment is refunded/charged back
CREATE OR REPLACE FUNCTION public.refund_patient_wallet_reservation(
  p_reservation_id uuid,
  p_reason text DEFAULT 'external_payment_refunded',
  p_provider_payment_id text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_res public.patient_wallet_reservations%ROWTYPE;
  v_wallet public.patient_wallets%ROWTYPE;
  v_ledger_id uuid;
  v_ref text;
  v_reason text;
BEGIN
  IF p_reservation_id IS NULL THEN
    RAISE EXCEPTION 'reservation_id_required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_res
  FROM public.patient_wallet_reservations
  WHERE id = p_reservation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('refunded', false, 'code', 'RESERVATION_NOT_FOUND');
  END IF;

  IF v_res.status = 'refunded' THEN
    SELECT * INTO v_wallet
    FROM public.patient_wallets
    WHERE patient_id = v_res.patient_id;
    RETURN jsonb_build_object(
      'refunded', true,
      'idempotent', true,
      'reservation_id', v_res.id,
      'ledger_id', v_res.refund_ledger_id,
      'restored_cents', 0,
      'available_credit_cents', COALESCE(v_wallet.available_credit_cents, 0)
    );
  END IF;

  IF v_res.status = 'reserved' THEN
    RETURN public.release_patient_wallet_reservation(p_reservation_id, p_reason);
  END IF;

  IF v_res.status IN ('released', 'expired') THEN
    RETURN jsonb_build_object(
      'refunded', true,
      'idempotent', true,
      'reservation_id', v_res.id,
      'restored_cents', 0,
      'code', 'ALREADY_RELEASED'
    );
  END IF;

  SELECT * INTO v_wallet
  FROM public.patient_wallets
  WHERE patient_id = v_res.patient_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('refunded', false, 'code', 'WALLET_NOT_FOUND');
  END IF;

  v_ref := 'wallet_reservation_refund:' || v_res.id::text;
  v_reason := COALESCE(NULLIF(pg_catalog.btrim(COALESCE(p_reason, '')), ''), 'Reversión de saldo por reembolso/contracargo');

  -- Never grant duplicate wallet refund + external refund if an unattended-dispatch
  -- wallet credit already restored the full paid total (wallet + external) to the wallet.
  IF v_res.payment_domain = 'pharmacy_dispatch' AND EXISTS (
    SELECT 1
    FROM public.pharmacy_dispatch_payments p
    JOIN public.patient_wallet_ledger ul
      ON ul.ref = 'unattended_dispatch_wallet_credit:' || p.id::text
    WHERE p.dispatch_request_id = v_res.target_id
  ) THEN
    -- Reverse only the external leg from the wallet so the patient keeps wallet_amount_cents
    -- in wallet + receives external_amount_cents from Mercado Pago (exact total, zero duplication).
    DECLARE
      v_ext_reversal bigint := LEAST(v_wallet.available_credit_cents, v_res.external_amount_cents);
      v_rev_ref text := 'wallet_reservation_ext_dedup:' || v_res.id::text;
    BEGIN
      SELECT id INTO v_ledger_id
      FROM public.patient_wallet_ledger
      WHERE ref = v_rev_ref
      LIMIT 1;

      IF v_ledger_id IS NULL AND v_ext_reversal > 0 THEN
        UPDATE public.patient_wallets
           SET available_credit_cents = available_credit_cents - v_ext_reversal,
               updated_at = pg_catalog.now()
         WHERE id = v_wallet.id
         RETURNING * INTO v_wallet;

        INSERT INTO public.patient_wallet_ledger (
          patient_id,
          kind,
          amount_cents,
          currency,
          balance_after_cents,
          ref,
          dispatch_request_id,
          reservation_id,
          reason,
          metadata
        ) VALUES (
          v_res.patient_id,
          'credit_reversal',
          v_ext_reversal,
          v_res.currency,
          v_wallet.available_credit_cents,
          v_rev_ref,
          v_res.target_id,
          v_res.id,
          'Ajuste por reembolso externo (evita duplicación con saldo acreditado)',
          jsonb_build_object(
            'source', 'mixed_payment_refund_dedup',
            'payment_domain', v_res.payment_domain,
            'target_id', v_res.target_id,
            'provider_payment_id', COALESCE(NULLIF(pg_catalog.btrim(COALESCE(p_provider_payment_id, '')), ''), v_res.provider_payment_id),
            'external_amount_cents', v_res.external_amount_cents,
            'reversed_cents', v_ext_reversal
          )
        )
        RETURNING id INTO v_ledger_id;
      END IF;

      UPDATE public.patient_wallet_reservations
         SET status = 'refunded',
             refunded_at = COALESCE(refunded_at, pg_catalog.now()),
             refund_reason = v_reason || ' (dedup_unattended_credit)',
             refund_ledger_id = COALESCE(refund_ledger_id, v_ledger_id),
             updated_at = pg_catalog.now()
       WHERE id = v_res.id;

      RETURN jsonb_build_object(
        'refunded', true,
        'idempotent', false,
        'deduplicated_against_unattended_credit', true,
        'reservation_id', v_res.id,
        'ledger_id', v_ledger_id,
        'restored_cents', 0,
        'reversed_external_credit_cents', v_ext_reversal,
        'available_credit_cents', v_wallet.available_credit_cents
      );
    END;
  END IF;

  SELECT id INTO v_ledger_id
  FROM public.patient_wallet_ledger
  WHERE ref = v_ref
  LIMIT 1;

  IF v_ledger_id IS NULL THEN
    UPDATE public.patient_wallets
       SET available_credit_cents = available_credit_cents + v_res.wallet_amount_cents,
           updated_at = pg_catalog.now()
     WHERE id = v_wallet.id
     RETURNING * INTO v_wallet;

    INSERT INTO public.patient_wallet_ledger (
      patient_id,
      kind,
      amount_cents,
      currency,
      balance_after_cents,
      ref,
      appointment_id,
      dispatch_request_id,
      reservation_id,
      reason,
      metadata
    ) VALUES (
      v_res.patient_id,
      'refund_credit',
      v_res.wallet_amount_cents,
      v_res.currency,
      v_wallet.available_credit_cents,
      v_ref,
      CASE WHEN v_res.payment_domain = 'appointment' THEN v_res.target_id ELSE NULL END,
      CASE WHEN v_res.payment_domain = 'pharmacy_dispatch' THEN v_res.target_id ELSE NULL END,
      v_res.id,
      v_reason,
      jsonb_build_object(
        'source', 'mixed_payment_refund',
        'payment_domain', v_res.payment_domain,
        'target_id', v_res.target_id,
        'provider_payment_id', COALESCE(NULLIF(pg_catalog.btrim(COALESCE(p_provider_payment_id, '')), ''), v_res.provider_payment_id),
        'wallet_amount_cents', v_res.wallet_amount_cents,
        'external_amount_cents', v_res.external_amount_cents,
        'policy', 'external_leg_refunded_by_psp_wallet_leg_restored'
      )
    )
    RETURNING id INTO v_ledger_id;
  END IF;

  UPDATE public.patient_wallet_reservations
     SET status = 'refunded',
         refunded_at = COALESCE(refunded_at, pg_catalog.now()),
         refund_reason = v_reason,
         refund_ledger_id = COALESCE(refund_ledger_id, v_ledger_id),
         updated_at = pg_catalog.now()
   WHERE id = v_res.id;

  -- Never leave an available consultation credit alongside a wallet refund.
  UPDATE public.patient_consultation_credits
     SET status = 'revoked',
         revoked_at = pg_catalog.now(),
         revoke_reason = 'mixed_wallet_refunded',
         updated_at = pg_catalog.now()
   WHERE source_domain = v_res.payment_domain
     AND source_request_id = v_res.target_id
     AND status = 'available';

  RETURN jsonb_build_object(
    'refunded', true,
    'idempotent', false,
    'reservation_id', v_res.id,
    'ledger_id', v_ledger_id,
    'restored_cents', v_res.wallet_amount_cents,
    'available_credit_cents', v_wallet.available_credit_cents
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.refund_patient_wallet_reservation(uuid, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refund_patient_wallet_reservation(uuid, text, text)
  TO service_role;

-- ---------------------------------------------------------------------------
-- 7. Full-wallet settlement RPC for Guardia / Pharmacy Dispatch
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.pay_pharmacy_dispatch_with_patient_wallet(
  p_dispatch_request_id uuid,
  p_patient_id uuid,
  p_idempotency_key text DEFAULT NULL
)
RETURNS TABLE (
  success boolean,
  message text,
  dispatch_payment_id uuid,
  ledger_id uuid,
  amount_cents integer,
  new_available_credit_cents bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_req public.pharmacy_dispatch_requests%ROWTYPE;
  v_pricing public.pharmacy_dispatch_pricing_configs%ROWTYPE;
  v_wallet public.patient_wallets%ROWTYPE;
  v_payment public.pharmacy_dispatch_payments%ROWTYPE;
  v_ledger_id uuid;
  v_ref text;
  v_amount_minor integer;
  v_currency text;
BEGIN
  IF p_dispatch_request_id IS NULL OR p_patient_id IS NULL THEN
    RAISE EXCEPTION 'dispatch_and_patient_required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_req
  FROM public.pharmacy_dispatch_requests
  WHERE id = p_dispatch_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'dispatch_not_found';
  END IF;

  IF v_req.patient_id IS DISTINCT FROM p_patient_id THEN
    RAISE EXCEPTION 'dispatch_access_denied' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_pricing
  FROM public.pharmacy_dispatch_pricing_configs
  WHERE country_code = v_req.care_country;

  IF NOT FOUND OR v_pricing.consultation_price_minor IS NULL OR v_pricing.consultation_price_minor <= 0 THEN
    RAISE EXCEPTION 'pharmacy_dispatch_pricing_not_configured';
  END IF;

  v_amount_minor := v_pricing.consultation_price_minor;
  v_currency := v_pricing.currency;

  SELECT * INTO v_payment
  FROM public.pharmacy_dispatch_payments
  WHERE dispatch_request_id = p_dispatch_request_id
  FOR UPDATE;

  IF FOUND AND v_payment.status = 'approved' THEN
    SELECT * INTO v_wallet
    FROM public.patient_wallets
    WHERE patient_id = p_patient_id;

    success := true;
    message := 'dispatch_already_paid';
    dispatch_payment_id := v_payment.id;
    ledger_id := NULL;
    amount_cents := v_payment.amount_minor;
    new_available_credit_cents := COALESCE(v_wallet.available_credit_cents, 0);
    RETURN NEXT;
    RETURN;
  END IF;

  PERFORM public.release_expired_patient_wallet_reservations(p_patient_id);

  SELECT * INTO v_wallet
  FROM public.patient_wallets
  WHERE patient_id = p_patient_id
  FOR UPDATE;

  IF NOT FOUND THEN
    success := false;
    message := 'insufficient_patient_credit';
    dispatch_payment_id := NULL;
    ledger_id := NULL;
    amount_cents := v_amount_minor;
    new_available_credit_cents := 0;
    RETURN NEXT;
    RETURN;
  END IF;

  IF v_wallet.currency IS DISTINCT FROM v_currency THEN
    RAISE EXCEPTION 'billing_currency_conflict' USING ERRCODE = '42501';
  END IF;

  IF v_payment.id IS NOT NULL AND v_payment.currency IS DISTINCT FROM v_currency THEN
    RAISE EXCEPTION 'billing_currency_conflict' USING ERRCODE = '42501';
  END IF;

  -- If this dispatch holds an active reservation, release it first before full debit.
  IF v_payment.id IS NOT NULL AND v_payment.wallet_reservation_id IS NOT NULL THEN
    PERFORM public.release_patient_wallet_reservation(
      v_payment.wallet_reservation_id,
      'upgraded_to_full_wallet_payment'
    );
    SELECT * INTO v_wallet
    FROM public.patient_wallets
    WHERE patient_id = p_patient_id
    FOR UPDATE;
  END IF;

  IF v_wallet.available_credit_cents < v_amount_minor THEN
    success := false;
    message := 'insufficient_patient_credit';
    dispatch_payment_id := NULL;
    ledger_id := NULL;
    amount_cents := v_amount_minor;
    new_available_credit_cents := v_wallet.available_credit_cents;
    RETURN NEXT;
    RETURN;
  END IF;

  v_ref := COALESCE(
    NULLIF(pg_catalog.btrim(COALESCE(p_idempotency_key, '')), ''),
    'patient_wallet_dispatch_payment:' || p_dispatch_request_id::text
  );

  SELECT l.id INTO v_ledger_id
  FROM public.patient_wallet_ledger l
  WHERE l.ref = v_ref
  LIMIT 1;

  IF v_ledger_id IS NOT NULL THEN
    SELECT * INTO v_payment
    FROM public.pharmacy_dispatch_payments
    WHERE dispatch_request_id = p_dispatch_request_id;

    success := true;
    message := 'idempotent_replay';
    dispatch_payment_id := v_payment.id;
    ledger_id := v_ledger_id;
    amount_cents := v_amount_minor;
    new_available_credit_cents := v_wallet.available_credit_cents;
    RETURN NEXT;
    RETURN;
  END IF;

  UPDATE public.patient_wallets
     SET available_credit_cents = available_credit_cents - v_amount_minor,
         updated_at = pg_catalog.now()
   WHERE id = v_wallet.id
   RETURNING * INTO v_wallet;

  INSERT INTO public.patient_wallet_ledger (
    patient_id,
    kind,
    amount_cents,
    currency,
    balance_after_cents,
    ref,
    dispatch_request_id,
    reason,
    metadata
  ) VALUES (
    p_patient_id,
    'dispatch_payment',
    v_amount_minor,
    v_currency,
    v_wallet.available_credit_cents,
    v_ref,
    p_dispatch_request_id,
    'Pago de consulta de guardia con saldo AutaMedica',
    jsonb_build_object(
      'source', 'patient_wallet',
      'payment_domain', 'pharmacy_dispatch',
      'dispatch_request_id', p_dispatch_request_id,
      'non_withdrawable', true
    )
  )
  RETURNING id INTO v_ledger_id;

  UPDATE public.pharmacy_dispatch_requests
     SET payment_funding_source = 'patient_wallet',
         updated_at = pg_catalog.now()
   WHERE id = p_dispatch_request_id;

  IF v_payment.id IS NULL THEN
    INSERT INTO public.pharmacy_dispatch_payments (
      dispatch_request_id,
      amount_minor,
      wallet_credit_cents,
      external_amount_minor,
      wallet_reservation_id,
      currency,
      provider,
      provider_payment_id,
      status,
      paid_at,
      referral_source_code,
      metadata
    ) VALUES (
      p_dispatch_request_id,
      v_amount_minor,
      v_amount_minor,
      0,
      NULL,
      v_currency,
      'autamedica_wallet',
      'wallet_' || v_ledger_id::text,
      'approved',
      pg_catalog.now(),
      v_req.referral_source_code,
      jsonb_build_object(
        'payment_type', 'pharmacy_consultation',
        'dispatch_id', p_dispatch_request_id,
        'funding_source', 'patient_wallet',
        'wallet_ledger_id', v_ledger_id,
        'wallet_credit_cents', v_amount_minor,
        'external_amount_minor', 0
      )
    )
    RETURNING * INTO v_payment;
  ELSE
    UPDATE public.pharmacy_dispatch_payments
       SET provider = 'autamedica_wallet',
           provider_payment_id = 'wallet_' || v_ledger_id::text,
           wallet_credit_cents = v_amount_minor,
           external_amount_minor = 0,
           wallet_reservation_id = NULL,
           status = 'approved',
           paid_at = COALESCE(paid_at, pg_catalog.now()),
           metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
             'funding_source', 'patient_wallet',
             'wallet_ledger_id', v_ledger_id,
             'wallet_credit_cents', v_amount_minor,
             'external_amount_minor', 0
           ),
           updated_at = pg_catalog.now()
     WHERE id = v_payment.id
     RETURNING * INTO v_payment;
  END IF;

  UPDATE public.patient_wallet_ledger
     SET dispatch_payment_id = v_payment.id
   WHERE id = v_ledger_id;

  success := true;
  message := 'paid_with_patient_wallet';
  dispatch_payment_id := v_payment.id;
  ledger_id := v_ledger_id;
  amount_cents := v_amount_minor;
  new_available_credit_cents := v_wallet.available_credit_cents;
  RETURN NEXT;
END;
$function$;

REVOKE ALL ON FUNCTION public.pay_pharmacy_dispatch_with_patient_wallet(uuid, uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pay_pharmacy_dispatch_with_patient_wallet(uuid, uuid, text)
  TO service_role;

-- ---------------------------------------------------------------------------
-- 8. Update patient_wallet_get_balance to lazily release expired reservations
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.patient_wallet_get_balance(
  p_patient_id uuid DEFAULT NULL
)
RETURNS TABLE (
  patient_id uuid,
  available_credit_cents bigint,
  locked_credit_cents bigint,
  total_credit_cents bigint,
  currency text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_patient_id uuid;
  v_wallet public.patient_wallets;
BEGIN
  IF p_patient_id IS NOT NULL THEN
    v_patient_id := p_patient_id;
  ELSE
    SELECT p.id INTO v_patient_id
      FROM public.patients p
     WHERE p.user_id = auth.uid()
     LIMIT 1;
  END IF;

  IF v_patient_id IS NULL THEN
    RETURN;
  END IF;

  IF COALESCE(auth.jwt() ->> 'role', '') <> 'service_role' THEN
    IF auth.uid() IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.patients p
       WHERE p.id = v_patient_id AND p.user_id = auth.uid()
    ) THEN
      RAISE EXCEPTION 'patient_wallet_access_denied'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  v_wallet := public.ensure_patient_wallet(v_patient_id);

  IF COALESCE(v_wallet.locked_credit_cents, 0) > 0 THEN
    PERFORM public.release_expired_patient_wallet_reservations(v_patient_id);
    SELECT * INTO v_wallet
    FROM public.patient_wallets
    WHERE public.patient_wallets.patient_id = v_patient_id;
  END IF;

  patient_id := v_patient_id;
  available_credit_cents := v_wallet.available_credit_cents;
  locked_credit_cents := v_wallet.locked_credit_cents;
  total_credit_cents := v_wallet.available_credit_cents + v_wallet.locked_credit_cents;
  currency := v_wallet.currency;
  RETURN NEXT;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.patient_wallet_get_balance(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.patient_wallet_get_balance(uuid)
  TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 9. Update confirm_mobile_appointment_payment to verify external_amount_cents
--    and atomically commit any linked wallet reservation
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.confirm_mobile_appointment_payment(
  p_appointment_id uuid,
  p_patient_id uuid,
  p_doctor_id uuid,
  p_amount_cents integer,
  p_currency text,
  p_provider_payment_id text,
  p_paid_at timestamptz DEFAULT NULL
)
RETURNS TABLE (appointment_payment_id uuid, already_approved boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_appointment public.appointments;
  v_payment public.appointment_payments;
  v_already boolean;
  v_expected_external_cents bigint;
  v_commit jsonb;
BEGIN
  IF p_appointment_id IS NULL OR p_patient_id IS NULL OR p_doctor_id IS NULL
     OR p_amount_cents IS NULL OR p_amount_cents <= 0
     OR p_currency IS NULL OR p_currency NOT IN ('ARS', 'BRL')
     OR p_provider_payment_id IS NULL
     OR p_provider_payment_id !~ '^[0-9]{1,32}$' THEN
    RAISE EXCEPTION 'mobile_payment_invalid_arguments';
  END IF;

  SELECT a.* INTO v_appointment
    FROM public.appointments AS a
   WHERE a.id = p_appointment_id
   FOR UPDATE;
  IF NOT FOUND
     OR v_appointment.patient_id IS DISTINCT FROM p_patient_id
     OR v_appointment.doctor_id IS DISTINCT FROM p_doctor_id THEN
    RAISE EXCEPTION 'mobile_payment_appointment_mismatch';
  END IF;

  IF COALESCE(v_appointment.status, '') NOT IN
     ('payment_pending', 'pending_payment', 'scheduled', 'confirmed') THEN
    RAISE EXCEPTION 'mobile_payment_appointment_not_confirmable';
  END IF;

  SELECT ap.* INTO v_payment
    FROM public.appointment_payments AS ap
   WHERE ap.appointment_id = p_appointment_id
   FOR UPDATE;

  v_expected_external_cents := COALESCE(v_payment.external_amount_cents, v_payment.gross_amount);

  IF NOT FOUND
     OR v_payment.patient_id IS DISTINCT FROM p_patient_id
     OR v_payment.doctor_id IS DISTINCT FROM p_doctor_id
     OR v_expected_external_cents IS DISTINCT FROM p_amount_cents::bigint
     OR v_payment.currency IS DISTINCT FROM p_currency
     OR v_payment.provider IS DISTINCT FROM 'mercadopago' THEN
    RAISE EXCEPTION 'mobile_payment_record_mismatch';
  END IF;

  IF v_payment.status NOT IN ('pending', 'approved') THEN
    RAISE EXCEPTION 'mobile_payment_status_not_confirmable';
  END IF;

  IF v_payment.provider_payment_id IS NOT NULL
     AND v_payment.provider_payment_id IS DISTINCT FROM p_provider_payment_id THEN
    RAISE EXCEPTION 'mobile_payment_id_conflict';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.appointment_payments AS other
     WHERE other.provider_payment_id = p_provider_payment_id
       AND other.id <> v_payment.id
  ) THEN
    RAISE EXCEPTION 'mobile_payment_provider_id_already_used';
  END IF;

  v_already := v_payment.status = 'approved';
  IF NOT v_already THEN
    IF v_payment.wallet_reservation_id IS NOT NULL THEN
      v_commit := public.commit_patient_wallet_reservation(
        v_payment.wallet_reservation_id,
        p_provider_payment_id,
        v_payment.id,
        NULL,
        'Pago mixto de consulta médica (billetera + Mercado Pago)'
      );
      IF COALESCE((v_commit->>'committed')::boolean, false) IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'mobile_payment_wallet_commit_failed:%', COALESCE(v_commit->>'code', 'unknown');
      END IF;
    END IF;

    UPDATE public.appointment_payments AS ap
       SET status = 'approved',
           provider_payment_id = p_provider_payment_id,
           paid_at = COALESCE(p_paid_at, now()),
           updated_at = now()
     WHERE ap.id = v_payment.id;
  END IF;

  IF v_appointment.status IS DISTINCT FROM 'confirmed' THEN
    UPDATE public.appointments AS a
       SET status = 'confirmed', updated_at = now()
     WHERE a.id = p_appointment_id;
  END IF;

  INSERT INTO public.care_episodes (
    patient_id, doctor_id, source_appointment_id, source_payment_id,
    status, included_ceeds_reviews, used_ceeds_reviews, funding_source,
    patient_visible_label, pricing_model, opened_at, valid_until, metadata
  ) VALUES (
    p_patient_id, p_doctor_id, p_appointment_id, v_payment.id,
    'open', 1, 0, 'included_consultation',
    'Consulta AutaMedica con revision de cierre incluida',
    'episode_safe_closure',
    COALESCE(p_paid_at, v_payment.paid_at, now()),
    COALESCE(v_appointment.start_time, p_paid_at, v_payment.paid_at, now()) + INTERVAL '14 days',
    jsonb_build_object(
      'appointment_type', v_appointment.type,
      'patient_charge_strategy', 'included_in_initial_consultation',
      'patient_billable_ceeds_review', false,
      'safe_closure_pool_amount', round(v_payment.gross_amount::numeric * 0.15)::integer,
      'currency', p_currency,
      'wallet_credit_cents', COALESCE(v_payment.wallet_credit_cents, 0),
      'external_amount_cents', v_expected_external_cents
    )
  ) ON CONFLICT (source_appointment_id) DO NOTHING;

  appointment_payment_id := v_payment.id;
  already_approved := v_already;
  RETURN NEXT;
END;
$function$;

REVOKE ALL ON FUNCTION public.confirm_mobile_appointment_payment(
  uuid, uuid, uuid, integer, text, text, timestamptz
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_mobile_appointment_payment(
  uuid, uuid, uuid, integer, text, text, timestamptz
) TO service_role;

-- ---------------------------------------------------------------------------
-- 10. Reversible exact-value conversion of patient_consultation_credits -> patient_wallets
--     + strict price-parity guard in reserve_patient_consultation_credit
-- ---------------------------------------------------------------------------
-- guard_new_wallet_market runs BEFORE INSERT, even with ON CONFLICT DO NOTHING.
-- Lock an existing wallet regardless of the current market. Only open a new
-- one if the source market is still active, serialized with country changes.
CREATE OR REPLACE FUNCTION app_private.lock_patient_wallet_for_credit(
  p_patient_id uuid,
  p_care_country text
)
RETURNS public.patient_wallets
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  v_wallet public.patient_wallets%ROWTYPE;
BEGIN
  SELECT * INTO v_wallet
  FROM public.patient_wallets
  WHERE patient_id = p_patient_id
  FOR UPDATE;

  IF NOT FOUND THEN
    PERFORM 1 FROM public.patients
    WHERE id = p_patient_id AND active IS TRUE AND care_country = p_care_country
    FOR SHARE;
    IF NOT FOUND THEN
      RETURN NULL;
    END IF;

    PERFORM public.ensure_patient_wallet(p_patient_id);
    SELECT * INTO STRICT v_wallet
    FROM public.patient_wallets
    WHERE patient_id = p_patient_id
    FOR UPDATE;
  END IF;

  RETURN v_wallet;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.lock_patient_wallet_for_credit(uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.convert_consultation_credits_to_wallet(
  p_patient_id uuid DEFAULT NULL,
  p_dry_run boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_before_available_count integer := 0;
  v_before_available_ars bigint := 0;
  v_before_available_brl bigint := 0;
  v_before_wallet_ars bigint := 0;
  v_before_wallet_brl bigint := 0;
  v_after_available_count integer := 0;
  v_after_wallet_ars bigint := 0;
  v_after_wallet_brl bigint := 0;
  v_converted_count integer := 0;
  v_converted_ars bigint := 0;
  v_converted_brl bigint := 0;
  v_skipped_currency_conflict integer := 0;
  v_credit public.patient_consultation_credits%ROWTYPE;
  v_wallet public.patient_wallets%ROWTYPE;
  v_ref text;
  v_ledger_id uuid;
BEGIN
  SELECT
    count(*)::integer,
    COALESCE(sum(amount_minor) FILTER (WHERE currency = 'ARS'), 0)::bigint,
    COALESCE(sum(amount_minor) FILTER (WHERE currency = 'BRL'), 0)::bigint
  INTO v_before_available_count, v_before_available_ars, v_before_available_brl
  FROM public.patient_consultation_credits c
  WHERE c.status = 'available'
    AND (p_patient_id IS NULL OR c.patient_id = p_patient_id);

  SELECT
    COALESCE(sum(available_credit_cents) FILTER (WHERE currency = 'ARS'), 0)::bigint,
    COALESCE(sum(available_credit_cents) FILTER (WHERE currency = 'BRL'), 0)::bigint
  INTO v_before_wallet_ars, v_before_wallet_brl
  FROM public.patient_wallets w
  WHERE p_patient_id IS NULL OR w.patient_id = p_patient_id;

  IF p_dry_run THEN
    RETURN jsonb_build_object(
      'dry_run', true,
      'before_available_count', v_before_available_count,
      'before_available_sum_by_currency', jsonb_build_object('ARS', v_before_available_ars, 'BRL', v_before_available_brl),
      'before_wallet_sum_by_currency', jsonb_build_object('ARS', v_before_wallet_ars, 'BRL', v_before_wallet_brl),
      'converted_count', 0,
      'converted_sum_by_currency', jsonb_build_object('ARS', 0, 'BRL', 0),
      'skipped_currency_conflict', 0
    );
  END IF;

  FOR v_credit IN
    SELECT c.*
    FROM public.patient_consultation_credits c
    WHERE c.status = 'available'
      AND (p_patient_id IS NULL OR c.patient_id = p_patient_id)
    ORDER BY c.patient_id ASC, c.created_at ASC, c.id ASC
    FOR UPDATE SKIP LOCKED
  LOOP
    v_wallet := app_private.lock_patient_wallet_for_credit(v_credit.patient_id, v_credit.care_country);
    IF v_wallet.currency IS DISTINCT FROM v_credit.currency THEN
      INSERT INTO public.consultation_credit_wallet_migrations (
        credit_id, patient_id, care_country, currency, amount_minor, wallet_ledger_id, migrated_at
      ) VALUES (
        v_credit.id, v_credit.patient_id, v_credit.care_country, v_credit.currency,
        v_credit.amount_minor, NULL, NULL
      )
      ON CONFLICT (credit_id) DO NOTHING;

      v_skipped_currency_conflict := v_skipped_currency_conflict + 1;
      CONTINUE;
    END IF;

    v_ref := 'consultation_credit_convert:' || v_credit.id::text;

    SELECT id INTO v_ledger_id
    FROM public.patient_wallet_ledger
    WHERE ref = v_ref
    LIMIT 1;

    IF v_ledger_id IS NULL THEN
      UPDATE public.patient_wallets
         SET available_credit_cents = available_credit_cents + v_credit.amount_minor,
             updated_at = pg_catalog.now()
       WHERE id = v_wallet.id
       RETURNING * INTO v_wallet;

      INSERT INTO public.patient_wallet_ledger (
        patient_id,
        kind,
        amount_cents,
        currency,
        balance_after_cents,
        ref,
        reason,
        metadata
      ) VALUES (
        v_credit.patient_id,
        'credit_grant',
        v_credit.amount_minor,
        v_credit.currency,
        v_wallet.available_credit_cents,
        v_ref,
        'Conversión exacta de crédito de consulta a saldo en billetera',
        jsonb_build_object(
          'source', 'consultation_credit_migration',
          'non_withdrawable', true,
          'credit_id', v_credit.id,
          'source_domain', v_credit.source_domain,
          'source_payment_id', v_credit.source_payment_id,
          'provider_payment_id', v_credit.provider_payment_id
        )
      )
      RETURNING id INTO v_ledger_id;
    END IF;

    UPDATE public.patient_consultation_credits
       SET status = 'converted_to_wallet',
           converted_to_wallet_ledger_id = v_ledger_id,
           updated_at = pg_catalog.now()
     WHERE id = v_credit.id
       AND status = 'available';

    -- A previously skipped credit can become eligible on a later run.
    INSERT INTO public.consultation_credit_wallet_migrations AS audit (
      credit_id,
      patient_id,
      care_country,
      currency,
      amount_minor,
      wallet_ledger_id,
      previous_credit_status
    ) VALUES (
      v_credit.id,
      v_credit.patient_id,
      v_credit.care_country,
      v_credit.currency,
      v_credit.amount_minor,
      v_ledger_id,
      'available'
    )
    ON CONFLICT (credit_id) DO UPDATE
      SET wallet_ledger_id = EXCLUDED.wallet_ledger_id,
          migrated_at = EXCLUDED.migrated_at
      WHERE audit.wallet_ledger_id IS NULL;

    v_converted_count := v_converted_count + 1;
    IF v_credit.currency = 'ARS' THEN
      v_converted_ars := v_converted_ars + v_credit.amount_minor;
    ELSE
      v_converted_brl := v_converted_brl + v_credit.amount_minor;
    END IF;
  END LOOP;

  SELECT count(*)::integer INTO v_after_available_count
  FROM public.patient_consultation_credits c
  WHERE c.status = 'available'
    AND (p_patient_id IS NULL OR c.patient_id = p_patient_id);

  SELECT
    COALESCE(sum(available_credit_cents) FILTER (WHERE currency = 'ARS'), 0)::bigint,
    COALESCE(sum(available_credit_cents) FILTER (WHERE currency = 'BRL'), 0)::bigint
  INTO v_after_wallet_ars, v_after_wallet_brl
  FROM public.patient_wallets w
  WHERE p_patient_id IS NULL OR w.patient_id = p_patient_id;

  RETURN jsonb_build_object(
    'dry_run', false,
    'before_available_count', v_before_available_count,
    'after_available_count', v_after_available_count,
    'before_available_sum_by_currency', jsonb_build_object('ARS', v_before_available_ars, 'BRL', v_before_available_brl),
    'before_wallet_sum_by_currency', jsonb_build_object('ARS', v_before_wallet_ars, 'BRL', v_before_wallet_brl),
    'after_wallet_sum_by_currency', jsonb_build_object('ARS', v_after_wallet_ars, 'BRL', v_after_wallet_brl),
    'converted_count', v_converted_count,
    'converted_sum_by_currency', jsonb_build_object('ARS', v_converted_ars, 'BRL', v_converted_brl),
    'skipped_currency_conflict', v_skipped_currency_conflict,
    'exact_conservation_ars', (v_after_wallet_ars - v_before_wallet_ars = v_converted_ars),
    'exact_conservation_brl', (v_after_wallet_brl - v_before_wallet_brl = v_converted_brl)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.convert_consultation_credits_to_wallet(uuid, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.convert_consultation_credits_to_wallet(uuid, boolean)
  TO service_role;

CREATE OR REPLACE FUNCTION public.rollback_consultation_credit_wallet_conversion(
  p_credit_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_mig public.consultation_credit_wallet_migrations%ROWTYPE;
  v_wallet public.patient_wallets%ROWTYPE;
  v_ledger_id uuid;
  v_ref text;
BEGIN
  IF p_credit_id IS NULL THEN
    RAISE EXCEPTION 'credit_id_required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_mig
  FROM public.consultation_credit_wallet_migrations
  WHERE credit_id = p_credit_id
    AND wallet_ledger_id IS NOT NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('rolled_back', false, 'code', 'MIGRATION_NOT_FOUND');
  END IF;

  IF v_mig.rolled_back_at IS NOT NULL THEN
    RETURN jsonb_build_object(
      'rolled_back', true,
      'idempotent', true,
      'credit_id', p_credit_id,
      'rollback_ledger_id', v_mig.rollback_ledger_id
    );
  END IF;

  SELECT * INTO v_wallet
  FROM public.patient_wallets
  WHERE patient_id = v_mig.patient_id
  FOR UPDATE;

  IF NOT FOUND OR v_wallet.available_credit_cents < v_mig.amount_minor THEN
    RETURN jsonb_build_object(
      'rolled_back', false,
      'code', 'WALLET_FUNDS_ALREADY_SPENT_OR_LOCKED',
      'credit_id', p_credit_id,
      'required_cents', v_mig.amount_minor,
      'available_credit_cents', COALESCE(v_wallet.available_credit_cents, 0)
    );
  END IF;

  v_ref := 'consultation_credit_rollback:' || p_credit_id::text;

  UPDATE public.patient_wallets
     SET available_credit_cents = available_credit_cents - v_mig.amount_minor,
         updated_at = pg_catalog.now()
   WHERE id = v_wallet.id
   RETURNING * INTO v_wallet;

  INSERT INTO public.patient_wallet_ledger (
    patient_id,
    kind,
    amount_cents,
    currency,
    balance_after_cents,
    ref,
    reason,
    metadata
  ) VALUES (
    v_mig.patient_id,
    'credit_reversal',
    v_mig.amount_minor,
    v_mig.currency,
    v_wallet.available_credit_cents,
    v_ref,
    'Reversión controlada de migración de crédito de consulta',
    jsonb_build_object('source', 'consultation_credit_migration_rollback', 'credit_id', p_credit_id)
  )
  RETURNING id INTO v_ledger_id;

  UPDATE public.patient_consultation_credits
     SET status = v_mig.previous_credit_status,
         converted_to_wallet_ledger_id = NULL,
         updated_at = pg_catalog.now()
   WHERE id = p_credit_id;

  UPDATE public.consultation_credit_wallet_migrations
     SET rolled_back_at = pg_catalog.now(),
         rollback_ledger_id = v_ledger_id
   WHERE credit_id = p_credit_id;

  RETURN jsonb_build_object(
    'rolled_back', true,
    'idempotent', false,
    'credit_id', p_credit_id,
    'rollback_ledger_id', v_ledger_id,
    'new_available_credit_cents', v_wallet.available_credit_cents
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.rollback_consultation_credit_wallet_conversion(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rollback_consultation_credit_wallet_conversion(uuid)
  TO service_role;

-- ---------------------------------------------------------------------------
-- 11. Upgrade reserve_patient_consultation_credit: NEVER let a credit worth
--     less than the active consultation tariff pay for a full consultation!
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reserve_patient_consultation_credit(
  p_patient_id uuid,
  p_dispatch_request_id uuid,
  p_care_country text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public', 'app_private', 'pg_temp'
AS $function$
DECLARE
  v_req public.pharmacy_dispatch_requests%ROWTYPE;
  v_pricing public.pharmacy_dispatch_pricing_configs%ROWTYPE;
  v_credit public.patient_consultation_credits%ROWTYPE;
  v_dispatch_result jsonb := NULL;
  v_conversion jsonb := NULL;
  v_converted_cents bigint := 0;
BEGIN
  IF p_patient_id IS NULL OR p_dispatch_request_id IS NULL OR p_care_country NOT IN ('AR', 'BR') THEN
    RAISE EXCEPTION 'invalid_consultation_credit_reserve_arguments' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_req
  FROM public.pharmacy_dispatch_requests
  WHERE id = p_dispatch_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('reserved', false, 'code', 'DISPATCH_REQUEST_NOT_FOUND');
  END IF;

  IF v_req.patient_id IS DISTINCT FROM p_patient_id OR v_req.care_country IS DISTINCT FROM p_care_country THEN
    RETURN jsonb_build_object('reserved', false, 'code', 'DISPATCH_OWNERSHIP_OR_COUNTRY_MISMATCH');
  END IF;

  IF v_req.credit_id IS NOT NULL AND v_req.payment_funding_source = 'consultation_credit' THEN
    SELECT * INTO v_credit
    FROM public.patient_consultation_credits
    WHERE id = v_req.credit_id;
    IF FOUND AND v_credit.status IN ('reserved', 'consumed') THEN
      RETURN jsonb_build_object(
        'reserved', true,
        'idempotent', true,
        'credit_id', v_credit.id,
        'dispatch_request_id', v_req.id,
        'status', v_req.status::text
      );
    END IF;
  END IF;

  IF v_req.status::text NOT IN ('pending_payment', 'searching') THEN
    RETURN jsonb_build_object('reserved', false, 'code', 'DISPATCH_NOT_ELIGIBLE_FOR_CREDIT');
  END IF;

  SELECT * INTO v_pricing
  FROM public.pharmacy_dispatch_pricing_configs
  WHERE country_code = p_care_country;

  IF NOT FOUND OR v_pricing.consultation_price_minor IS NULL OR v_pricing.consultation_price_minor <= 0 THEN
    RETURN jsonb_build_object('reserved', false, 'code', 'PRICING_NOT_CONFIGURED');
  END IF;

  -- Only a credit whose exact amount_minor >= active consultation tariff can directly
  -- cover the consultation. Any smaller credit is converted to patient_wallets by its
  -- exact amount_minor so the patient pays only the difference via Mercado Pago.
  SELECT * INTO v_credit
  FROM public.patient_consultation_credits c
  WHERE c.patient_id = p_patient_id
    AND c.care_country = p_care_country
    AND c.currency = v_pricing.currency
    AND c.status = 'available'
    AND c.amount_minor >= v_pricing.consultation_price_minor
  ORDER BY c.amount_minor ASC, c.created_at ASC, c.id ASC
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  IF NOT FOUND THEN
    -- Convert any smaller available credits to exact monetary wallet balance so
    -- mixed wallet + Mercado Pago checkout can apply them immediately.
    IF EXISTS (
      SELECT 1 FROM public.patient_consultation_credits c
      WHERE c.patient_id = p_patient_id
        AND c.care_country = p_care_country
        AND c.currency = v_pricing.currency
        AND c.status = 'available'
    ) THEN
      v_conversion := public.convert_consultation_credits_to_wallet(p_patient_id, false);
      v_converted_cents := COALESCE(
        (v_conversion->'converted_sum_by_currency'->>v_pricing.currency)::bigint,
        0
      );
      RETURN jsonb_build_object(
        'reserved', false,
        'code', 'CREDIT_CONVERTED_TO_WALLET_PARTIAL',
        'converted_to_wallet_cents', v_converted_cents,
        'required_price_minor', v_pricing.consultation_price_minor,
        'currency', v_pricing.currency
      );
    END IF;
    RETURN jsonb_build_object('reserved', false, 'code', 'NO_AVAILABLE_CREDIT');
  END IF;

  -- If the credit exceeds the current consultation price, convert it to wallet
  -- and settle exact tariff from wallet so the patient keeps the exact surplus!
  IF v_credit.amount_minor > v_pricing.consultation_price_minor THEN
    PERFORM public.convert_consultation_credits_to_wallet(p_patient_id, false);
    RETURN jsonb_build_object(
      'reserved', false,
      'code', 'CREDIT_CONVERTED_TO_WALLET_WITH_SURPLUS',
      'required_price_minor', v_pricing.consultation_price_minor,
      'currency', v_pricing.currency
    );
  END IF;

  UPDATE public.patient_consultation_credits
     SET status = 'reserved',
         reserved_dispatch_request_id = p_dispatch_request_id,
         reserved_at = pg_catalog.now(),
         updated_at = pg_catalog.now()
   WHERE id = v_credit.id
     AND status = 'available';

  IF NOT FOUND THEN
    RETURN jsonb_build_object('reserved', false, 'code', 'CREDIT_CONCURRENTLY_CLAIMED');
  END IF;

  UPDATE public.pharmacy_dispatch_requests
     SET payment_funding_source = 'consultation_credit',
         credit_id = v_credit.id,
         status = 'searching',
         search_started_at = COALESCE(search_started_at, pg_catalog.now()),
         search_timeout_at = pg_catalog.now() + interval '15 minutes',
         updated_at = pg_catalog.now()
   WHERE id = p_dispatch_request_id
     AND status::text IN ('pending_payment', 'searching');

  v_dispatch_result := public.match_dispatch_doctors(p_dispatch_request_id);

  UPDATE public.pharmacy_dispatch_requests
     SET dispatch_activation_result = v_dispatch_result,
         updated_at = pg_catalog.now()
   WHERE id = p_dispatch_request_id;

  RETURN jsonb_build_object(
    'reserved', true,
    'idempotent', false,
    'credit_id', v_credit.id,
    'dispatch_request_id', p_dispatch_request_id,
    'status', 'searching',
    'dispatch_result', v_dispatch_result
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.reserve_patient_consultation_credit(uuid, uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_patient_consultation_credit(uuid, uuid, text)
  TO service_role;

-- ---------------------------------------------------------------------------
-- 12. Dispatch verification & doctor earning recognition for full-wallet and mixed payments
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.has_verified_dispatch_credit(
  p_dispatch_id uuid
) RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.pharmacy_dispatch_requests r
    JOIN public.patient_consultation_credits c
      ON c.id = r.credit_id
    WHERE r.id = p_dispatch_id
      AND r.payment_funding_source = 'consultation_credit'
      AND c.status IN ('reserved', 'consumed')
      AND c.care_country = r.care_country
      AND (r.patient_id IS NULL OR c.patient_id = r.patient_id)
      AND (
        c.reserved_dispatch_request_id = r.id
        OR c.consumed_dispatch_request_id = r.id
      )
  ) OR EXISTS (
    SELECT 1
    FROM public.pharmacy_dispatch_requests r
    JOIN public.pharmacy_dispatch_pricing_configs cfg
      ON cfg.country_code = r.care_country
    JOIN public.pharmacy_dispatch_payments p
      ON p.dispatch_request_id = r.id
    JOIN public.patient_wallet_ledger l
      ON l.dispatch_request_id = r.id
     AND l.kind = 'dispatch_payment'
     AND l.currency = cfg.currency
    WHERE r.id = p_dispatch_id
      AND p.status = 'approved'
      AND p.paid_at IS NOT NULL
      AND p.provider = 'autamedica_wallet'
      AND p.currency = cfg.currency
      AND p.amount_minor = cfg.consultation_price_minor
      AND p.wallet_credit_cents = cfg.consultation_price_minor
      AND COALESCE(p.external_amount_minor, 0) = 0
      AND p.provider_payment_id = 'wallet_' || l.id::text
  );
$function$;

REVOKE ALL ON FUNCTION app_private.has_verified_dispatch_credit(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.has_verified_dispatch_credit(uuid)
  TO service_role;

CREATE OR REPLACE FUNCTION app_private.record_pharmacy_dispatch_doctor_earning()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_config public.pharmacy_dispatch_pricing_configs%ROWTYPE;
  v_fee_minor integer;
  v_currency text;
  v_payment_provenance text;
  v_manual_by text;
  v_manual_at text;
BEGIN
  IF NEW.status::text <> 'completed'
     OR OLD.status::text = 'completed'
     OR NEW.assigned_doctor_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_config
  FROM public.pharmacy_dispatch_pricing_configs
  WHERE country_code = NEW.care_country;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  v_fee_minor := v_config.doctor_fee_minor;
  v_currency := v_config.currency;

  IF v_fee_minor IS NULL OR v_fee_minor <= 0 OR v_currency IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT
    CASE
      WHEN p.provider = 'autamedica_wallet' THEN 'patient_wallet'
      WHEN p.provider = 'mercadopago' AND COALESCE(p.wallet_credit_cents, 0) > 0 THEN 'mixed_wallet_mercadopago'
      WHEN left(COALESCE(p.provider_payment_id, ''), 16) = 'MANUAL_OVERRIDE_'
        THEN 'manual_override'
      ELSE 'mercadopago'
    END,
    CASE WHEN left(COALESCE(p.provider_payment_id, ''), 16) = 'MANUAL_OVERRIDE_'
      THEN p.metadata->>'manual_override_by' END,
    CASE WHEN left(COALESCE(p.provider_payment_id, ''), 16) = 'MANUAL_OVERRIDE_'
      THEN p.metadata->>'manual_override_at' END
  INTO v_payment_provenance, v_manual_by, v_manual_at
  FROM public.pharmacy_dispatch_payments p
  WHERE p.dispatch_request_id = NEW.id
    AND p.status = 'approved'
    AND p.paid_at IS NOT NULL
    AND p.currency = v_config.currency
    AND p.amount_minor = v_config.consultation_price_minor
    AND (
      (p.provider = 'mercadopago' AND p.provider_payment_id ~ '^[0-9]{1,20}$')
      OR (p.provider = 'autamedica_wallet' AND p.provider_payment_id ~ '^wallet_[0-9a-f-]{36}$' AND p.wallet_credit_cents = v_config.consultation_price_minor)
      OR (
        p.provider = 'manual'
        AND left(COALESCE(p.provider_payment_id, ''), 16) = 'MANUAL_OVERRIDE_'
        AND NULLIF(p.metadata->>'manual_override_by', '') IS NOT NULL
        AND NULLIF(p.metadata->>'manual_override_at', '') IS NOT NULL
        AND NULLIF(p.metadata->>'manual_override_reason', '') IS NOT NULL
        AND NULLIF(p.metadata->>'manual_override_evidence_reference', '') IS NOT NULL
      )
    )
  ORDER BY p.paid_at DESC NULLS LAST, p.created_at DESC
  LIMIT 1;

  IF v_payment_provenance IS NULL AND app_private.has_verified_dispatch_credit(NEW.id) THEN
    v_payment_provenance := 'consultation_credit';
  END IF;

  IF v_config.require_payment_before_dispatch AND v_payment_provenance IS NULL THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.doctor_earnings (
    doctor_id, appointment_id, appointment_payment_id, dispatch_request_id,
    gross_amount, platform_fee_amount, processor_fee_amount, net_amount,
    currency, status, metadata, created_at, updated_at
  ) VALUES (
    NEW.assigned_doctor_id, NULL, NULL, NEW.id,
    v_fee_minor, 0, 0, v_fee_minor,
    v_currency, 'pending',
    jsonb_build_object(
      'source', 'pharmacy_dispatch',
      'dispatch_request_id', NEW.id,
      'care_country', NEW.care_country,
      'doctor_fee_minor', v_fee_minor,
      'currency', v_currency,
      'payment_provenance', v_payment_provenance,
      'manual_override_by', v_manual_by,
      'manual_override_at', v_manual_at,
      'pricing_config_country', v_config.country_code,
      'credit_id', NEW.credit_id
    ),
    now(), now()
  )
  ON CONFLICT (dispatch_request_id) WHERE dispatch_request_id IS NOT NULL
  DO NOTHING;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.record_pharmacy_dispatch_doctor_earning()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.record_pharmacy_dispatch_doctor_earning()
  TO service_role;

-- ---------------------------------------------------------------------------
-- 13. Automatic wallet reservation settlement/release/refund triggers on
--     both appointment_payments and pharmacy_dispatch_payments
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.sync_wallet_reservation_on_appointment_payment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_commit jsonb;
BEGIN
  IF NEW.wallet_reservation_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.status = 'approved' THEN
    v_commit := public.commit_patient_wallet_reservation(
      NEW.wallet_reservation_id,
      NEW.provider_payment_id,
      NEW.id,
      NULL,
      'Pago mixto de consulta médica (billetera + Mercado Pago)'
    );
    IF COALESCE((v_commit->>'committed')::boolean, false) IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'appointment_wallet_reservation_commit_failed:%', COALESCE(v_commit->>'code', 'unknown');
    END IF;
  ELSIF NEW.status IN ('rejected', 'cancelled') THEN
    PERFORM public.release_patient_wallet_reservation(
      NEW.wallet_reservation_id,
      'appointment_payment_' || NEW.status
    );
  ELSIF NEW.status IN ('refunded', 'charged_back') THEN
    PERFORM public.refund_patient_wallet_reservation(
      NEW.wallet_reservation_id,
      'appointment_payment_' || NEW.status,
      NEW.provider_payment_id
    );
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.sync_wallet_reservation_on_appointment_payment()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.sync_wallet_reservation_on_appointment_payment()
  TO service_role;

DROP TRIGGER IF EXISTS trg_sync_wallet_reservation_on_appointment_payment
  ON public.appointment_payments;
CREATE TRIGGER trg_sync_wallet_reservation_on_appointment_payment
AFTER INSERT OR UPDATE OF status ON public.appointment_payments
FOR EACH ROW
WHEN (NEW.wallet_reservation_id IS NOT NULL)
EXECUTE FUNCTION app_private.sync_wallet_reservation_on_appointment_payment();

CREATE OR REPLACE FUNCTION app_private.sync_wallet_reservation_on_dispatch_payment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_commit jsonb;
BEGIN
  IF NEW.wallet_reservation_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.status = 'approved' THEN
    v_commit := public.commit_patient_wallet_reservation(
      NEW.wallet_reservation_id,
      NEW.provider_payment_id,
      NULL,
      NEW.id,
      'Pago mixto de consulta de guardia (billetera + Mercado Pago)'
    );
    IF COALESCE((v_commit->>'committed')::boolean, false) IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'dispatch_wallet_reservation_commit_failed:%', COALESCE(v_commit->>'code', 'unknown');
    END IF;

    UPDATE public.pharmacy_dispatch_requests
       SET payment_funding_source = 'mixed_wallet_mercadopago',
           updated_at = pg_catalog.now()
     WHERE id = NEW.dispatch_request_id
       AND payment_funding_source IS DISTINCT FROM 'mixed_wallet_mercadopago';
  ELSIF NEW.status IN ('rejected', 'cancelled', 'failed') THEN
    PERFORM public.release_patient_wallet_reservation(
      NEW.wallet_reservation_id,
      'dispatch_payment_' || NEW.status
    );
  ELSIF NEW.status IN ('refunded', 'charged_back') THEN
    PERFORM public.refund_patient_wallet_reservation(
      NEW.wallet_reservation_id,
      'dispatch_payment_' || NEW.status,
      NEW.provider_payment_id
    );
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.sync_wallet_reservation_on_dispatch_payment()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.sync_wallet_reservation_on_dispatch_payment()
  TO service_role;

DROP TRIGGER IF EXISTS trg_sync_wallet_reservation_on_dispatch_payment
  ON public.pharmacy_dispatch_payments;
CREATE TRIGGER trg_sync_wallet_reservation_on_dispatch_payment
AFTER INSERT OR UPDATE OF status ON public.pharmacy_dispatch_payments
FOR EACH ROW
WHEN (NEW.wallet_reservation_id IS NOT NULL)
EXECUTE FUNCTION app_private.sync_wallet_reservation_on_dispatch_payment();

-- ---------------------------------------------------------------------------
-- 14. Unattended dispatch wallet restoration: if a wallet-funded or mixed-funded
--     dispatch expires/cancels before attention, restore the exact paid amount
--     to patient_wallets (idempotently, never double-credited alongside refunds).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.revoke_pharmacy_credit_on_payment_reversal()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_unattended public.patient_wallet_ledger%ROWTYPE;
  v_wallet public.patient_wallets%ROWTYPE;
  v_rev_ref text;
  v_rev_amount bigint;
BEGIN
  IF NEW.status IN ('refunded', 'charged_back') THEN
    UPDATE public.patient_consultation_credits
       SET status = 'revoked',
           revoked_at = pg_catalog.now(),
           revoke_reason = NEW.status,
           updated_at = pg_catalog.now()
     WHERE source_domain = 'pharmacy_dispatch'
       AND source_payment_id = NEW.id
       AND status = 'available';

    -- For non-mixed payments that had previously credited wallet on unattended expiry,
    -- reverse that wallet credit idempotently when MP refunds/charges back.
    IF NEW.wallet_reservation_id IS NULL THEN
      SELECT * INTO v_unattended
      FROM public.patient_wallet_ledger
      WHERE ref = 'unattended_dispatch_wallet_credit:' || NEW.id::text
      LIMIT 1;

      IF FOUND THEN
        v_rev_ref := 'unattended_dispatch_wallet_reversal:' || NEW.id::text;
        IF NOT EXISTS (SELECT 1 FROM public.patient_wallet_ledger WHERE ref = v_rev_ref) THEN
          SELECT * INTO v_wallet
          FROM public.patient_wallets
          WHERE patient_id = v_unattended.patient_id
          FOR UPDATE;

          IF FOUND THEN
            v_rev_amount := LEAST(v_wallet.available_credit_cents, v_unattended.amount_cents);
            IF v_rev_amount > 0 THEN
              UPDATE public.patient_wallets
                 SET available_credit_cents = available_credit_cents - v_rev_amount,
                     updated_at = pg_catalog.now()
               WHERE id = v_wallet.id
               RETURNING * INTO v_wallet;

              INSERT INTO public.patient_wallet_ledger (
                patient_id, kind, amount_cents, currency, balance_after_cents,
                ref, dispatch_request_id, dispatch_payment_id, reason, metadata
              ) VALUES (
                v_unattended.patient_id, 'credit_reversal', v_rev_amount, v_unattended.currency,
                v_wallet.available_credit_cents, v_rev_ref, NEW.dispatch_request_id, NEW.id,
                'Reversión de crédito por reembolso/contracargo externo (' || NEW.status || ')',
                jsonb_build_object('source', 'external_refund_reversal', 'provider_payment_id', NEW.provider_payment_id)
              );
            END IF;
          END IF;
        END IF;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.revoke_pharmacy_credit_on_payment_reversal()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.revoke_pharmacy_credit_on_payment_reversal()
  TO service_role;

CREATE OR REPLACE FUNCTION app_private.sync_consultation_credit_on_unattended_dispatch()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_payment public.pharmacy_dispatch_payments%ROWTYPE;
  v_wallet public.patient_wallets%ROWTYPE;
  v_res_id uuid;
BEGIN
  IF NEW.status::text NOT IN ('expired', 'cancelled')
     OR OLD.status::text = NEW.status::text THEN
    RETURN NEW;
  END IF;

  -- Legacy consultation credit: release back to available.
  IF NEW.payment_funding_source = 'consultation_credit' OR NEW.credit_id IS NOT NULL THEN
    PERFORM public.release_patient_consultation_credit(NEW.id);
    RETURN NEW;
  END IF;

  -- Release any open (uncommitted) wallet reservation tied to this dispatch.
  FOR v_res_id IN
    SELECT r.id
    FROM public.patient_wallet_reservations r
    WHERE r.payment_domain = 'pharmacy_dispatch'
      AND r.target_id = NEW.id
      AND r.status = 'reserved'
  LOOP
    PERFORM public.release_patient_wallet_reservation(v_res_id, 'dispatch_' || NEW.status::text);
  END LOOP;

  IF NEW.patient_id IS NULL OR NEW.care_country NOT IN ('AR', 'BR') THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_payment
  FROM public.pharmacy_dispatch_payments p
  WHERE p.dispatch_request_id = NEW.id
    AND p.status = 'approved'
    AND p.paid_at IS NOT NULL
  ORDER BY p.paid_at DESC NULLS LAST, p.created_at DESC
  LIMIT 1;

  IF FOUND THEN
    -- Credit the patient's monetary wallet for the exact amount paid (never a
    -- unit consultation credit that could inflate value against future tariffs).
    v_wallet := app_private.lock_patient_wallet_for_credit(NEW.patient_id, NEW.care_country);
    IF v_wallet.currency = v_payment.currency THEN
      PERFORM public.grant_patient_wallet_credit(
        NEW.patient_id,
        v_payment.amount_minor::bigint,
        'Saldo acreditado por consulta de guardia no atendida (' || NEW.status::text || ')',
        NULL,
        NULL,
        'unattended_dispatch_wallet_credit:' || v_payment.id::text,
        NULL
      );
    ELSE
      PERFORM public.grant_consultation_credit_for_unattended_payment(
        NEW.patient_id,
        NEW.care_country,
        v_payment.currency,
        v_payment.amount_minor,
        'pharmacy_dispatch',
        v_payment.id,
        NEW.id,
        v_payment.provider_payment_id,
        jsonb_build_object('reason', 'dispatch_' || NEW.status::text)
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.sync_consultation_credit_on_unattended_dispatch()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.sync_consultation_credit_on_unattended_dispatch()
  TO service_role;

-- ---------------------------------------------------------------------------
-- 15. Idempotent conversion of existing available patient_consultation_credits
--     to patient_wallets by their exact amount_minor (reversible via
--     rollback_consultation_credit_wallet_conversion).
-- ---------------------------------------------------------------------------
SELECT public.convert_consultation_credits_to_wallet(NULL, false);

COMMENT ON TABLE public.patient_wallet_reservations IS
  'Atomic wallet holds backed by patient_wallets.locked_credit_cents for mixed wallet + Mercado Pago checkout across appointments and pharmacy dispatch.';
COMMENT ON TABLE public.consultation_credit_wallet_migrations IS
  'Exact-amount audit log of legacy credit conversions. NULL wallet_ledger_id and migrated_at mean skipped_currency_conflict.';

COMMIT;
