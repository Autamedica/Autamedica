BEGIN;

-- Day 5 is BR/Jordan-only. Existing payment rows remain the compatibility
-- projection; these two immutable tables preserve provider history and
-- financial allocations without replacing the existing payment/commission APIs.
ALTER TABLE public.pharmacy_dispatch_payments
  ADD COLUMN IF NOT EXISTS provider_status_detail text,
  ADD COLUMN IF NOT EXISTS provider_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS provider_seller_id text,
  ADD COLUMN IF NOT EXISTS provider_fee_minor integer
    CHECK (provider_fee_minor IS NULL OR provider_fee_minor >= 0),
  ADD COLUMN IF NOT EXISTS provider_net_received_minor integer
    CHECK (provider_net_received_minor IS NULL OR provider_net_received_minor >= 0),
  ADD COLUMN IF NOT EXISTS review_required boolean NOT NULL DEFAULT false;

ALTER TABLE public.pharmacy_dispatch_payments
  DROP CONSTRAINT IF EXISTS pharmacy_dispatch_payments_status_check;
ALTER TABLE public.pharmacy_dispatch_payments
  ADD CONSTRAINT pharmacy_dispatch_payments_status_check
  CHECK (status IN (
    'initializing','pending','pending_payment','approved','rejected',
    'cancelled','refunded','failed','expired','under_review'
  ));

CREATE TABLE IF NOT EXISTS public.pharmacy_dispatch_payment_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dispatch_request_id uuid NOT NULL
    REFERENCES public.pharmacy_dispatch_requests(id) ON DELETE RESTRICT,
  dispatch_payment_id uuid NOT NULL
    REFERENCES public.pharmacy_dispatch_payments(id) ON DELETE RESTRICT,
  provider text NOT NULL CHECK (provider = 'mercadopago'),
  event_source text NOT NULL
    CHECK (event_source IN ('local','webhook','poll','admin_reconcile')),
  event_type text NOT NULL
    CHECK (event_type IN (
      'checkout_created','checkout_pending','local_state_transition',
      'provider_state_verified','provider_anomaly'
    )),
  provider_event_id text,
  provider_payment_id text,
  provider_approved_at timestamptz,
  provider_status text,
  normalized_status text NOT NULL
    CHECK (normalized_status IN (
      'created','pending','approved','rejected','cancelled','expired',
      'refunded','under_review','failed'
    )),
  amount_minor integer CHECK (amount_minor IS NULL OR amount_minor >= 0),
  currency text CHECK (currency IS NULL OR currency = 'BRL'),
  seller_id text,
  reason_code text,
  idempotency_key text NOT NULL UNIQUE
    CHECK (length(idempotency_key) BETWEEN 12 AND 220),
  evidence jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(evidence) = 'object'),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pharmacy_payment_events_dispatch_time
  ON public.pharmacy_dispatch_payment_events(dispatch_request_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_pharmacy_payment_events_provider_payment
  ON public.pharmacy_dispatch_payment_events(provider_payment_id)
  WHERE provider_payment_id IS NOT NULL;

ALTER TABLE public.pharmacy_dispatch_payment_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.pharmacy_dispatch_payment_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.pharmacy_dispatch_payment_events TO service_role;

CREATE TABLE IF NOT EXISTS public.pharmacy_dispatch_financial_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dispatch_request_id uuid NOT NULL
    REFERENCES public.pharmacy_dispatch_requests(id) ON DELETE RESTRICT,
  dispatch_payment_id uuid NOT NULL
    REFERENCES public.pharmacy_dispatch_payments(id) ON DELETE RESTRICT,
  source_event_id uuid NOT NULL
    REFERENCES public.pharmacy_dispatch_payment_events(id) ON DELETE RESTRICT,
  entry_type text NOT NULL
    CHECK (entry_type IN (
      'patient_payment_confirmed','doctor_fee_reserved','doctor_fee_settled',
      'commercial_commission_generated','commercial_commission_settled',
      'platform_gross_margin','provider_processing_fee','platform_net_margin',
      'compensating_adjustment'
    )),
  amount_minor integer NOT NULL CHECK (
    entry_type = 'platform_net_margin'
    OR (entry_type = 'platform_gross_margin' AND amount_minor >= 0)
    OR (entry_type = 'provider_processing_fee' AND amount_minor >= 0)
    OR (entry_type NOT IN ('platform_net_margin','platform_gross_margin','provider_processing_fee') AND amount_minor > 0)
  ),
  currency text NOT NULL CHECK (currency = 'BRL'),
  entry_status text NOT NULL
    CHECK (entry_status IN ('confirmed','reserved','generated','settled','reversed','under_review')),
  beneficiary_type text
    CHECK (beneficiary_type IS NULL OR beneficiary_type IN ('doctor','partner','platform','payment_provider')),
  beneficiary_id uuid,
  idempotency_key text NOT NULL UNIQUE
    CHECK (length(idempotency_key) BETWEEN 12 AND 220),
  reversal_of_entry_id uuid
    REFERENCES public.pharmacy_dispatch_financial_ledger(id) ON DELETE RESTRICT,
  source_reference text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pharmacy_financial_ledger_dispatch
  ON public.pharmacy_dispatch_financial_ledger(dispatch_request_id, created_at);
CREATE INDEX IF NOT EXISTS idx_pharmacy_financial_ledger_payment
  ON public.pharmacy_dispatch_financial_ledger(dispatch_payment_id, entry_type);

ALTER TABLE public.pharmacy_dispatch_financial_ledger ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.pharmacy_dispatch_financial_ledger FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.pharmacy_dispatch_financial_ledger TO service_role;

CREATE OR REPLACE FUNCTION app_private.reject_jordan_financial_history_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  RAISE EXCEPTION 'jordan_financial_history_is_append_only'
    USING ERRCODE = '42501';
END;
$function$;

REVOKE ALL ON FUNCTION app_private.reject_jordan_financial_history_mutation()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_pharmacy_payment_events_immutable
  ON public.pharmacy_dispatch_payment_events;
CREATE TRIGGER trg_pharmacy_payment_events_immutable
BEFORE UPDATE OR DELETE ON public.pharmacy_dispatch_payment_events
FOR EACH ROW EXECUTE FUNCTION app_private.reject_jordan_financial_history_mutation();

DROP TRIGGER IF EXISTS trg_pharmacy_financial_ledger_immutable
  ON public.pharmacy_dispatch_financial_ledger;
CREATE TRIGGER trg_pharmacy_financial_ledger_immutable
BEFORE UPDATE OR DELETE ON public.pharmacy_dispatch_financial_ledger
FOR EACH ROW EXECUTE FUNCTION app_private.reject_jordan_financial_history_mutation();

-- Record local checkout lifecycle transitions, but only for the BR Jordan
-- channel. This does not treat an internal state as PSP payment evidence.
CREATE OR REPLACE FUNCTION app_private.record_jordan_local_payment_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_country text;
  v_partner_code text;
  v_event_type text;
  v_normalized_status text;
  v_idempotency_key text;
BEGIN
  SELECT r.care_country, p.code
    INTO v_country, v_partner_code
  FROM public.pharmacy_dispatch_requests r
  LEFT JOIN public.commercial_referral_partners p ON p.id = r.referral_partner_id
  WHERE r.id = NEW.dispatch_request_id;

  IF v_country IS DISTINCT FROM 'BR' OR v_partner_code IS DISTINCT FROM 'JORDAN' THEN
    RETURN NEW;
  END IF;

  v_normalized_status := CASE NEW.status
    WHEN 'initializing' THEN 'created'
    WHEN 'pending' THEN 'pending'
    WHEN 'pending_payment' THEN 'pending'
    WHEN 'approved' THEN 'approved'
    WHEN 'rejected' THEN 'rejected'
    WHEN 'cancelled' THEN 'cancelled'
    WHEN 'expired' THEN 'expired'
    WHEN 'refunded' THEN 'under_review'
    WHEN 'under_review' THEN 'under_review'
    ELSE 'failed'
  END;

  v_event_type := CASE
    WHEN TG_OP = 'INSERT' THEN 'checkout_created'
    WHEN NEW.status = 'pending' THEN 'checkout_pending'
    ELSE 'local_state_transition'
  END;

  v_idempotency_key := 'local:' || NEW.id::text || ':' ||
    v_event_type || ':' || NEW.status::text || ':' ||
    COALESCE(NEW.updated_at, NEW.created_at, now())::text;

  INSERT INTO public.pharmacy_dispatch_payment_events (
    dispatch_request_id, dispatch_payment_id, provider, event_source,
    event_type, provider_payment_id, provider_status, normalized_status,
    amount_minor, currency, reason_code, idempotency_key, evidence
  ) VALUES (
    NEW.dispatch_request_id, NEW.id, 'mercadopago', 'local',
    v_event_type, NEW.provider_payment_id, NULL, v_normalized_status,
    NEW.amount_minor, NEW.currency, NULL, v_idempotency_key,
    jsonb_build_object(
      'provider_preference_id_present', NEW.provider_preference_id IS NOT NULL,
      'source', 'internal_checkout_lifecycle'
    )
  )
  ON CONFLICT (idempotency_key) DO NOTHING;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.record_jordan_local_payment_event()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_record_jordan_payment_insert_event
  ON public.pharmacy_dispatch_payments;
CREATE TRIGGER trg_record_jordan_payment_insert_event
AFTER INSERT ON public.pharmacy_dispatch_payments
FOR EACH ROW EXECUTE FUNCTION app_private.record_jordan_local_payment_event();

DROP TRIGGER IF EXISTS trg_record_jordan_payment_status_event
  ON public.pharmacy_dispatch_payments;
CREATE TRIGGER trg_record_jordan_payment_status_event
AFTER UPDATE OF status ON public.pharmacy_dispatch_payments
FOR EACH ROW
WHEN (OLD.status IS DISTINCT FROM NEW.status)
EXECUTE FUNCTION app_private.record_jordan_local_payment_event();

-- A manual override must never impersonate a provider-confirmed Jordan payment.
CREATE OR REPLACE FUNCTION app_private.guard_jordan_provider_approved_payment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_country text;
  v_partner_code text;
  v_expected_amount integer;
  v_expected_currency text;
BEGIN
  IF NEW.status <> 'approved' THEN
    RETURN NEW;
  END IF;

  -- Existing provider approval may be annotated for review when a second
  -- charge is discovered. Preserve the original verified payment identity.
  IF TG_OP = 'UPDATE'
     AND OLD.status = 'approved'
     AND NEW.status = 'approved'
     AND NEW.provider_payment_id IS NOT DISTINCT FROM OLD.provider_payment_id
     AND NEW.amount_minor IS NOT DISTINCT FROM OLD.amount_minor
     AND NEW.currency IS NOT DISTINCT FROM OLD.currency
     AND OLD.provider_verified_at IS NOT NULL
     AND OLD.provider_seller_id IS NOT NULL THEN
    RETURN NEW;
  END IF;

  SELECT r.care_country, p.code
    INTO v_country, v_partner_code
  FROM public.pharmacy_dispatch_requests r
  LEFT JOIN public.commercial_referral_partners p ON p.id = r.referral_partner_id
  WHERE r.id = NEW.dispatch_request_id;

  IF v_country = 'BR' AND v_partner_code = 'JORDAN' THEN
    SELECT c.consultation_price_minor, c.currency
      INTO v_expected_amount, v_expected_currency
    FROM public.pharmacy_dispatch_pricing_configs c
    WHERE c.country_code = 'BR';

    IF NOT FOUND
       OR NEW.provider IS DISTINCT FROM 'mercadopago'
       OR NEW.provider_payment_id IS NULL
       OR NEW.provider_payment_id !~ '^[0-9]{1,20}
$function$;

REVOKE ALL ON FUNCTION app_private.guard_jordan_provider_approved_payment()
  FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_guard_jordan_provider_approved_payment
  ON public.pharmacy_dispatch_payments;
CREATE TRIGGER trg_guard_jordan_provider_approved_payment
BEFORE INSERT OR UPDATE OF status, provider_payment_id, paid_at, provider_verified_at,
  provider_seller_id, review_required, metadata
ON public.pharmacy_dispatch_payments
FOR EACH ROW EXECUTE FUNCTION app_private.guard_jordan_provider_approved_payment();

-- Replace the legacy OR-deduplication rule. A first-visit commission requires:
-- an immutable registered acrylic QR + active Jordan beneficiary + the exact
-- composite key (BR, normalized CPF, normalized phone). Matching only one
-- component must not suppress or create another person's commission.
CREATE OR REPLACE FUNCTION public.sync_pharmacy_referral_commission()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
  v_partner uuid;
  v_country text;
  v_partner_code text;
  v_partner_active boolean;
  v_phone text;
  v_cpf text;
  v_qr_id uuid;
  v_source_code text;
  v_pharmacy_id uuid;
  v_qr_source_code text;
  v_qr_pharmacy_id uuid;
  v_prior_paid boolean := false;
  v_commission_minor integer;
  v_price_minor integer;
  v_currency text;
BEGIN
  IF NEW.status = 'approved' THEN
    SELECT d.referral_partner_id, d.care_country, d.patient_phone,
           COALESCE(d.patient_cpf, d.patient_dni), p.code, p.active,
           d.pharmacy_acrylic_qr_id, d.referral_source_code, d.pharmacy_id,
           q.source_code, q.pharmacy_id
      INTO v_partner, v_country, v_phone, v_cpf, v_partner_code, v_partner_active,
           v_qr_id, v_source_code, v_pharmacy_id, v_qr_source_code, v_qr_pharmacy_id
    FROM public.pharmacy_dispatch_requests d
    LEFT JOIN public.commercial_referral_partners p ON p.id = d.referral_partner_id
    LEFT JOIN public.pharmacy_acrylic_qr_codes q ON q.id = d.pharmacy_acrylic_qr_id
    WHERE d.id = NEW.dispatch_request_id;

    IF v_partner IS NULL OR v_country IS DISTINCT FROM 'BR'
       OR v_partner_code IS DISTINCT FROM 'JORDAN'
       OR v_partner_active IS DISTINCT FROM TRUE THEN
      RETURN NEW;
    END IF;

    IF v_qr_id IS NULL OR v_qr_source_code IS DISTINCT FROM v_source_code
       OR v_qr_pharmacy_id IS DISTINCT FROM v_pharmacy_id THEN
      RETURN NEW;
    END IF;

    IF NEW.provider IS DISTINCT FROM 'mercadopago'
       OR NEW.currency IS DISTINCT FROM 'BRL'
       OR NEW.provider_payment_id IS NULL
       OR NEW.provider_payment_id !~ '^[0-9]{1,20}$'
       OR NEW.paid_at IS NULL
       OR NEW.provider_verified_at IS NULL
       OR NEW.provider_seller_id IS NULL THEN
      RETURN NEW;
    END IF;

    SELECT c.consultation_price_minor, c.partner_commission_minor, c.currency
      INTO v_price_minor, v_commission_minor, v_currency
    FROM public.pharmacy_dispatch_pricing_configs c
    WHERE c.country_code = 'BR';

    IF NOT FOUND OR v_price_minor IS NULL OR v_price_minor <> NEW.amount_minor
       OR v_commission_minor IS NULL OR v_commission_minor <= 0
       OR v_currency IS DISTINCT FROM 'BRL' THEN
      RETURN NEW;
    END IF;

    v_phone := regexp_replace(COALESCE(v_phone, ''), '[^0-9]', '', 'g');
    IF left(v_phone, 2) = '55' AND length(v_phone) IN (12, 13) THEN
      v_phone := substring(v_phone FROM 3);
    END IF;
    IF length(v_phone) NOT IN (10, 11) THEN v_phone := NULL; END IF;

    v_cpf := regexp_replace(COALESCE(v_cpf, ''), '[^0-9]', '', 'g');
    IF length(v_cpf) <> 11 THEN v_cpf := NULL; END IF;

    -- The frozen operating key is the full pair. Missing either component
    -- fails closed; no KYC claim is made.
    IF v_phone IS NULL OR v_cpf IS NULL THEN
      RETURN NEW;
    END IF;

    PERFORM pg_advisory_xact_lock(
      hashtext(v_partner::text),
      hashtext('BR:' || v_cpf || ':' || v_phone)
    );

    SELECT EXISTS (
      SELECT 1
      FROM public.pharmacy_dispatch_payments pp
      JOIN public.pharmacy_dispatch_requests pr ON pr.id = pp.dispatch_request_id
      WHERE pp.dispatch_request_id <> NEW.dispatch_request_id
        AND (
          pp.status IN ('approved', 'refunded')
          OR (pp.status = 'under_review' AND pp.paid_at IS NOT NULL)
        )
        AND pr.care_country = 'BR'
        AND regexp_replace(COALESCE(pr.patient_cpf, pr.patient_dni, ''), '[^0-9]', '', 'g') = v_cpf
        AND CASE
          WHEN left(regexp_replace(COALESCE(pr.patient_phone, ''), '[^0-9]', '', 'g'), 2) = '55'
               AND length(regexp_replace(COALESCE(pr.patient_phone, ''), '[^0-9]', '', 'g')) IN (12, 13)
            THEN substring(regexp_replace(COALESCE(pr.patient_phone, ''), '[^0-9]', '', 'g') FROM 3)
          ELSE regexp_replace(COALESCE(pr.patient_phone, ''), '[^0-9]', '', 'g')
        END = v_phone
    ) INTO v_prior_paid;

    IF v_prior_paid THEN
      RETURN NEW;
    END IF;

    INSERT INTO public.commercial_referral_commissions (
      dispatch_request_id, dispatch_payment_id, referral_partner_id,
      amount_minor, currency, status, eligible_at
    ) VALUES (
      NEW.dispatch_request_id, NEW.id, v_partner,
      v_commission_minor, v_currency, 'eligible', now()
    )
    ON CONFLICT (dispatch_request_id) DO NOTHING;

  ELSIF NEW.status IN ('refunded', 'cancelled', 'rejected') THEN
    UPDATE public.commercial_referral_commissions
       SET status = 'reversed', reversed_at = now()
     WHERE dispatch_payment_id = NEW.id AND status = 'eligible';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.sync_pharmacy_referral_commission()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_sync_pharmacy_referral_commission
  ON public.pharmacy_dispatch_payments;
CREATE TRIGGER trg_sync_pharmacy_referral_commission
AFTER INSERT OR UPDATE OF status ON public.pharmacy_dispatch_payments
FOR EACH ROW EXECUTE FUNCTION public.sync_pharmacy_referral_commission();

CREATE OR REPLACE FUNCTION public.apply_jordan_payment_evidence(
  p_dispatch_request_id uuid,
  p_provider_payment_id text,
  p_provider_status text,
  p_status_detail text,
  p_amount_minor integer,
  p_currency text,
  p_external_reference text,
  p_metadata_dispatch_id text,
  p_payment_type text,
  p_provider_event_id text,
  p_idempotency_key text,
  p_event_source text,
  p_date_approved timestamptz,
  p_collector_id text,
  p_seller_id text,
  p_provider_country text,
  p_provider_site text,
  p_provider_fee_minor integer DEFAULT NULL,
  p_provider_net_received_minor integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_request public.pharmacy_dispatch_requests%ROWTYPE;
  v_payment public.pharmacy_dispatch_payments%ROWTYPE;
  v_partner_code text;
  v_partner_active boolean;
  v_event_id uuid;
  v_next_status text;
  v_apply_status text;
  v_review_reason text := NULL;
  v_price_minor integer;
  v_doctor_fee_minor integer;
  v_commission_tariff_minor integer;
  v_price_currency text;
  v_commission_minor integer := 0;
  v_phone text;
  v_cpf text;
  v_prior_paid boolean := false;
  v_platform_minor integer;
  v_commission public.commercial_referral_commissions%ROWTYPE;
  v_commission_found boolean := false;
  v_qr_valid boolean := false;
  v_now timestamptz := now();
  v_preserve_approved boolean := false;
BEGIN
  IF p_dispatch_request_id IS NULL
     OR p_idempotency_key IS NULL
     OR length(p_idempotency_key) NOT BETWEEN 12 AND 220
     OR p_event_source NOT IN ('webhook', 'poll', 'admin_reconcile') THEN
    RAISE EXCEPTION 'invalid_jordan_payment_evidence_request'
      USING ERRCODE = '22023';
  END IF;

  SELECT r, p.code, p.active
    INTO v_request, v_partner_code, v_partner_active
  FROM public.pharmacy_dispatch_requests r
  LEFT JOIN public.commercial_referral_partners p ON p.id = r.referral_partner_id
  WHERE r.id = p_dispatch_request_id
  FOR UPDATE OF r;

  IF NOT FOUND OR v_request.care_country IS DISTINCT FROM 'BR'
     OR v_request.tier_requested::text IS DISTINCT FROM 'general'
     OR v_partner_code IS DISTINCT FROM 'JORDAN' THEN
    RETURN jsonb_build_object('handled', false, 'is_jordan_dispatch', false,
      'reason', 'br_jordan_general_dispatch_required');
  END IF;

  SELECT * INTO v_payment
  FROM public.pharmacy_dispatch_payments
  WHERE dispatch_request_id = p_dispatch_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('handled', false, 'is_jordan_dispatch', true,
      'reason', 'local_checkout_not_found');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.pharmacy_dispatch_payment_events e
    WHERE e.idempotency_key = p_idempotency_key
  ) THEN
    RETURN jsonb_build_object('handled', true, 'is_jordan_dispatch', true,
      'duplicate', true, 'status', v_payment.status, 'review_required', v_payment.review_required);
  END IF;

  SELECT c.consultation_price_minor, c.doctor_fee_minor,
         c.partner_commission_minor, c.currency
    INTO v_price_minor, v_doctor_fee_minor, v_commission_tariff_minor, v_price_currency
  FROM public.pharmacy_dispatch_pricing_configs c
  WHERE c.country_code = 'BR';

  IF NOT FOUND OR v_price_minor IS NULL OR v_doctor_fee_minor IS NULL
     OR v_price_minor <= 0 OR v_doctor_fee_minor <= 0
     OR v_doctor_fee_minor >= v_price_minor
     OR v_price_currency IS DISTINCT FROM 'BRL' THEN
    v_review_reason := 'jordan_pricing_configuration_invalid';
  END IF;

  IF v_partner_active IS DISTINCT FROM TRUE THEN
    v_review_reason := COALESCE(v_review_reason, 'jordan_partner_inactive');
  END IF;

  IF v_payment.provider IS DISTINCT FROM 'mercadopago'
     OR v_payment.currency IS DISTINCT FROM 'BRL'
     OR v_payment.amount_minor IS DISTINCT FROM v_price_minor
     OR p_currency IS DISTINCT FROM 'BRL'
     OR p_amount_minor IS DISTINCT FROM v_payment.amount_minor THEN
    v_review_reason := COALESCE(v_review_reason, 'payment_amount_or_currency_mismatch');
  END IF;

  IF p_provider_payment_id IS NULL OR p_provider_payment_id !~ '^[0-9]{1,20}$' THEN
    v_review_reason := COALESCE(v_review_reason, 'provider_payment_id_invalid');
  END IF;

  IF p_external_reference IS DISTINCT FROM ('pharm:' || p_dispatch_request_id::text)
     OR p_metadata_dispatch_id IS DISTINCT FROM p_dispatch_request_id::text
     OR p_payment_type IS DISTINCT FROM 'pharmacy_consultation' THEN
    v_review_reason := COALESCE(v_review_reason, 'provider_dispatch_reference_mismatch');
  END IF;

  IF p_provider_country IS DISTINCT FROM 'BR'
     OR p_provider_site IS DISTINCT FROM 'MLB'
     OR p_collector_id IS NULL
     OR p_seller_id IS NULL
     OR p_collector_id IS DISTINCT FROM p_seller_id THEN
    v_review_reason := COALESCE(v_review_reason, 'provider_seller_account_mismatch');
  END IF;

  IF p_provider_payment_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.pharmacy_dispatch_payments other
    WHERE other.provider_payment_id = p_provider_payment_id
      AND other.id <> v_payment.id
  ) THEN
    v_review_reason := COALESCE(v_review_reason, 'provider_payment_attached_to_another_request');
  END IF;

  IF v_payment.provider_payment_id IS NOT NULL
     AND v_payment.provider_payment_id IS DISTINCT FROM p_provider_payment_id THEN
    v_review_reason := COALESCE(v_review_reason, 'multiple_provider_payments_for_request');
    v_preserve_approved := v_payment.status = 'approved';
  END IF;

  v_next_status := CASE lower(COALESCE(p_provider_status, ''))
    WHEN 'approved' THEN CASE WHEN p_date_approved IS NULL THEN 'under_review' ELSE 'approved' END
    WHEN 'pending' THEN 'pending'
    WHEN 'in_process' THEN 'pending'
    WHEN 'authorized' THEN 'pending'
    WHEN 'pending_contingency' THEN 'pending'
    WHEN 'rejected' THEN 'rejected'
    WHEN 'cancelled' THEN 'cancelled'
    WHEN 'canceled' THEN 'cancelled'
    WHEN 'expired' THEN 'expired'
    WHEN 'refunded' THEN 'under_review'
    WHEN 'charged_back' THEN 'under_review'
    WHEN 'in_mediation' THEN 'under_review'
    ELSE 'under_review'
  END;

  IF lower(COALESCE(p_provider_status, '')) = 'approved' AND p_date_approved IS NULL THEN
    v_review_reason := COALESCE(v_review_reason, 'provider_approval_missing_date');
  END IF;

  IF v_next_status = 'under_review' THEN
    v_review_reason := COALESCE(v_review_reason, 'provider_state_requires_day6_or_manual_review');
  END IF;

  IF p_provider_fee_minor IS NOT NULL AND p_provider_net_received_minor IS NOT NULL
     AND (p_provider_net_received_minor > p_amount_minor
       OR p_provider_fee_minor <> p_amount_minor - p_provider_net_received_minor) THEN
    v_review_reason := COALESCE(v_review_reason, 'provider_fee_net_amount_mismatch');
  END IF;

  IF (v_payment.status = 'approved' AND v_next_status IN ('pending','rejected','cancelled','expired'))
     OR (v_payment.status = 'refunded' AND v_next_status <> 'refunded') THEN
    v_review_reason := COALESCE(v_review_reason, 'provider_status_contradicts_recorded_payment');
  END IF;

  IF v_next_status = 'approved' AND v_request.status::text IN ('expired','cancelled') THEN
    v_review_reason := COALESCE(v_review_reason, 'payment_approved_after_request_terminal_state');
  END IF;

  IF v_review_reason IS NOT NULL THEN
    v_next_status := 'under_review';
  END IF;

  -- Determine the final distribution BEFORE the payment can become approved.
  -- The existing AFTER UPDATE trigger may call the doctor matcher immediately.
  IF v_next_status = 'approved' AND v_review_reason IS NULL THEN
    SELECT * INTO v_commission
    FROM public.commercial_referral_commissions c
    WHERE c.dispatch_request_id = p_dispatch_request_id
      AND c.dispatch_payment_id = v_payment.id
      AND c.status IN ('eligible','paid')
    LIMIT 1;
    v_commission_found := FOUND;

    SELECT EXISTS (
      SELECT 1
      FROM public.pharmacy_dispatch_requests d
      JOIN public.pharmacy_acrylic_qr_codes q ON q.id = d.pharmacy_acrylic_qr_id
      WHERE d.id = p_dispatch_request_id
        AND d.pharmacy_acrylic_qr_id IS NOT NULL
        AND q.source_code = d.referral_source_code
        AND q.pharmacy_id = d.pharmacy_id
    ) INTO v_qr_valid;

    v_commission_minor := 0;
    IF v_commission_found THEN
      IF NOT v_qr_valid THEN
        v_review_reason := 'existing_commission_without_valid_qr';
      ELSE
        v_commission_minor := v_commission.amount_minor;
      END IF;
    ELSIF v_qr_valid THEN
      v_phone := regexp_replace(COALESCE(v_request.patient_phone, ''), '[^0-9]', '', 'g');
      IF left(v_phone, 2) = '55' AND length(v_phone) IN (12, 13) THEN
        v_phone := substring(v_phone FROM 3);
      END IF;
      IF length(v_phone) NOT IN (10, 11) THEN v_phone := NULL; END IF;
      v_cpf := regexp_replace(COALESCE(v_request.patient_cpf, v_request.patient_dni, ''), '[^0-9]', '', 'g');
      IF length(v_cpf) <> 11 THEN v_cpf := NULL; END IF;

      IF v_phone IS NOT NULL AND v_cpf IS NOT NULL THEN
        -- Same lock order/keys as sync_pharmacy_referral_commission:
        -- phone first, then CPF, both scoped to the active Jordan partner.
        PERFORM pg_advisory_xact_lock(
          hashtext(v_request.referral_partner_id::text), hashtext('phone:' || v_phone)
        );
        PERFORM pg_advisory_xact_lock(
          hashtext(v_request.referral_partner_id::text), hashtext('cpf:' || v_cpf)
        );

        SELECT EXISTS (
          SELECT 1
          FROM public.pharmacy_dispatch_payments pp
          JOIN public.pharmacy_dispatch_requests pr ON pr.id = pp.dispatch_request_id
          WHERE pp.dispatch_request_id <> p_dispatch_request_id
            AND (
              pp.status IN ('approved', 'refunded')
              OR (pp.status = 'under_review' AND pp.paid_at IS NOT NULL)
            )
            AND pr.care_country = 'BR'
            AND (
              (v_phone IS NOT NULL AND
                CASE
                  WHEN left(regexp_replace(COALESCE(pr.patient_phone,''),'[^0-9]','','g'),2)='55'
                       AND length(regexp_replace(COALESCE(pr.patient_phone,''),'[^0-9]','','g')) IN (12,13)
                    THEN substring(regexp_replace(COALESCE(pr.patient_phone,''),'[^0-9]','','g') FROM 3)
                  ELSE regexp_replace(COALESCE(pr.patient_phone,''),'[^0-9]','','g')
                END = v_phone)
              AND (v_cpf IS NOT NULL AND
                regexp_replace(COALESCE(pr.patient_cpf,pr.patient_dni,''),'[^0-9]','','g') = v_cpf)
            )
        ) INTO v_prior_paid;

        IF NOT v_prior_paid THEN
          IF v_commission_tariff_minor IS NULL OR v_commission_tariff_minor <= 0
             OR v_price_currency IS DISTINCT FROM 'BRL' THEN
            v_review_reason := 'jordan_commission_pricing_invalid';
          ELSE
            v_commission_minor := v_commission_tariff_minor;
          END IF;
        END IF;
      END IF;
    END IF;

    v_platform_minor := v_price_minor - v_doctor_fee_minor - v_commission_minor;
    IF v_platform_minor < 0 THEN
      v_review_reason := COALESCE(v_review_reason, 'financial_allocation_exceeds_payment');
    END IF;

    -- Reserve the commission in this transaction before the payment approval
    -- trigger can dispatch a doctor; its existing unique key prevents duplication.
    IF v_review_reason IS NULL
       AND v_commission_minor > 0
       AND NOT v_commission_found
       AND NOT v_prior_paid THEN
      INSERT INTO public.commercial_referral_commissions (
        dispatch_request_id, dispatch_payment_id, referral_partner_id,
        amount_minor, currency, status, eligible_at
      ) VALUES (
        p_dispatch_request_id, v_payment.id, v_request.referral_partner_id,
        v_commission_minor, 'BRL', 'eligible', v_now
      )
      ON CONFLICT (dispatch_request_id) DO NOTHING;

      SELECT * INTO v_commission
      FROM public.commercial_referral_commissions c
      WHERE c.dispatch_request_id = p_dispatch_request_id
        AND c.dispatch_payment_id = v_payment.id
        AND c.status IN ('eligible','paid')
      LIMIT 1;
      v_commission_found := FOUND;
      IF NOT v_commission_found THEN
        v_commission_minor := 0;
        v_platform_minor := v_price_minor - v_doctor_fee_minor;
      END IF;
    END IF;

    IF v_review_reason IS NOT NULL THEN
      v_next_status := 'under_review';
    END IF;
  END IF;

  v_apply_status := CASE
    WHEN v_preserve_approved AND v_payment.status = 'approved' THEN 'approved'
    ELSE v_next_status
  END;

  INSERT INTO public.pharmacy_dispatch_payment_events (
    dispatch_request_id, dispatch_payment_id, provider, event_source,
    event_type, provider_event_id, provider_payment_id, provider_approved_at, provider_status,
    normalized_status, amount_minor, currency, seller_id, reason_code,
    idempotency_key, evidence, occurred_at
  ) VALUES (
    p_dispatch_request_id, v_payment.id, 'mercadopago', p_event_source,
    CASE WHEN v_review_reason IS NULL THEN 'provider_state_verified' ELSE 'provider_anomaly' END,
    p_provider_event_id, p_provider_payment_id, p_date_approved, p_provider_status,
    v_next_status, p_amount_minor, p_currency, p_seller_id, v_review_reason,
    p_idempotency_key,
    jsonb_build_object(
      'merchant_country', p_provider_country,
      'merchant_site', p_provider_site,
      'collector_matches_seller', p_collector_id IS NOT NULL AND p_collector_id = p_seller_id,
      'provider_fee_present', p_provider_fee_minor IS NOT NULL,
      'provider_net_received_present', p_provider_net_received_minor IS NOT NULL
    ),
    v_now
  )
  ON CONFLICT (idempotency_key) DO NOTHING
  RETURNING id INTO v_event_id;

  IF v_event_id IS NULL THEN
    RETURN jsonb_build_object('handled', true, 'is_jordan_dispatch', true,
      'duplicate', true, 'status', v_payment.status, 'review_required', v_payment.review_required);
  END IF;

  UPDATE public.pharmacy_dispatch_payments
  SET status = v_apply_status,
      -- Never attach an anomalous provider ID to the local payment projection.
      -- The ID remains preserved in the immutable evidence event for later review.
      provider_payment_id = CASE
        WHEN v_review_reason IS NULL AND v_payment.provider_payment_id IS NULL THEN p_provider_payment_id
        ELSE v_payment.provider_payment_id
      END,
      paid_at = CASE
        WHEN v_apply_status = 'approved' THEN COALESCE(v_payment.paid_at, p_date_approved)
        ELSE v_payment.paid_at
      END,
      provider_status_detail = p_status_detail,
      provider_verified_at = v_now,
      provider_seller_id = COALESCE(v_payment.provider_seller_id, p_seller_id),
      provider_fee_minor = COALESCE(p_provider_fee_minor, v_payment.provider_fee_minor),
      provider_net_received_minor = COALESCE(p_provider_net_received_minor, v_payment.provider_net_received_minor),
      review_required = v_review_reason IS NOT NULL,
      updated_at = v_now
  WHERE id = v_payment.id;

  IF v_apply_status <> 'approved' OR v_review_reason IS NOT NULL THEN
    RETURN jsonb_build_object('handled', true, 'is_jordan_dispatch', true,
      'status', v_apply_status, 'review_required', v_review_reason IS NOT NULL,
      'reason', v_review_reason, 'payment_event_id', v_event_id);
  END IF;

  -- Financial allocation was validated before the approval transition.

  INSERT INTO public.pharmacy_dispatch_financial_ledger (
    dispatch_request_id, dispatch_payment_id, source_event_id, entry_type,
    amount_minor, currency, entry_status, beneficiary_type, beneficiary_id,
    idempotency_key, source_reference, metadata
  ) VALUES
    (
      p_dispatch_request_id, v_payment.id, v_event_id, 'patient_payment_confirmed',
      v_price_minor, 'BRL', 'confirmed', 'platform', NULL,
      'jordan:' || v_payment.id::text || ':patient-payment',
      'mercadopago:' || p_provider_payment_id,
      jsonb_build_object('provider_payment_id', p_provider_payment_id)
    ),
    (
      p_dispatch_request_id, v_payment.id, v_event_id, 'doctor_fee_reserved',
      v_doctor_fee_minor, 'BRL', 'reserved', 'doctor', NULL,
      'jordan:' || v_payment.id::text || ':doctor-fee',
      'dispatch:' || p_dispatch_request_id::text,
      jsonb_build_object('payout_created', false, 'doctor_assignment_pending', true)
    ),
    (
      p_dispatch_request_id, v_payment.id, v_event_id, 'platform_gross_margin',
      v_platform_minor, 'BRL', 'generated', 'platform', NULL,
      'jordan:' || v_payment.id::text || ':platform-gross',
      'dispatch:' || p_dispatch_request_id::text,
      jsonb_build_object('commission_minor', v_commission_minor,
                         'doctor_fee_minor', v_doctor_fee_minor)
    )
  ON CONFLICT (idempotency_key) DO NOTHING;

  IF v_commission_minor > 0 THEN
    INSERT INTO public.pharmacy_dispatch_financial_ledger (
      dispatch_request_id, dispatch_payment_id, source_event_id, entry_type,
      amount_minor, currency, entry_status, beneficiary_type, beneficiary_id,
      idempotency_key, source_reference, metadata
    ) VALUES (
      p_dispatch_request_id, v_payment.id, v_event_id, 'commercial_commission_generated',
      v_commission_minor, 'BRL', 'generated', 'partner', v_commission.referral_partner_id,
      'jordan:' || v_payment.id::text || ':partner-commission',
      'commission:' || v_commission.id::text,
      jsonb_build_object('commission_id', v_commission.id, 'paid_out', false)
    )
    ON CONFLICT (idempotency_key) DO NOTHING;
  END IF;

  IF COALESCE(p_provider_fee_minor, v_payment.provider_fee_minor) IS NOT NULL THEN
    -- A known zero fee is still evidence; do not confuse it with an unknown fee.
    INSERT INTO public.pharmacy_dispatch_financial_ledger (
      dispatch_request_id, dispatch_payment_id, source_event_id, entry_type,
      amount_minor, currency, entry_status, beneficiary_type, beneficiary_id,
      idempotency_key, source_reference, metadata
    ) VALUES (
      p_dispatch_request_id, v_payment.id, v_event_id, 'provider_processing_fee',
      COALESCE(p_provider_fee_minor, v_payment.provider_fee_minor), 'BRL', 'confirmed',
      'payment_provider', NULL,
      'jordan:' || v_payment.id::text || ':provider-fee',
      'mercadopago:' || p_provider_payment_id,
      jsonb_build_object('source', 'provider_fee_details')
    )
    ON CONFLICT (idempotency_key) DO NOTHING;

    -- Zero and negative net margin are both known financial results.
    INSERT INTO public.pharmacy_dispatch_financial_ledger (
      dispatch_request_id, dispatch_payment_id, source_event_id, entry_type,
      amount_minor, currency, entry_status, beneficiary_type, beneficiary_id,
      idempotency_key, source_reference, metadata
    ) VALUES (
      p_dispatch_request_id, v_payment.id, v_event_id, 'platform_net_margin',
      v_platform_minor - COALESCE(p_provider_fee_minor, v_payment.provider_fee_minor),
      'BRL', 'generated', 'platform', NULL,
      'jordan:' || v_payment.id::text || ':platform-net',
      'dispatch:' || p_dispatch_request_id::text,
      jsonb_build_object('gross_margin_minor', v_platform_minor,
                         'processor_fee_minor', COALESCE(p_provider_fee_minor, v_payment.provider_fee_minor))
    )
    ON CONFLICT (idempotency_key) DO NOTHING;
  END IF;

  RETURN jsonb_build_object('handled', true, 'is_jordan_dispatch', true,
    'status', 'approved', 'review_required', false,
    'payment_event_id', v_event_id,
    'doctor_fee_reserved_minor', v_doctor_fee_minor,
    'commission_generated_minor', v_commission_minor,
    'platform_gross_margin_minor', v_platform_minor,
    'processor_fee_minor', COALESCE(p_provider_fee_minor, v_payment.provider_fee_minor));
END;
$function$;

REVOKE ALL ON FUNCTION public.apply_jordan_payment_evidence(
  uuid, text, text, text, integer, text, text, text, text, text,
  text, text, timestamptz, text, text, text, text, integer, integer
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_jordan_payment_evidence(
  uuid, text, text, text, integer, text, text, text, text, text,
  text, text, timestamptz, text, text, text, text, integer, integer
) TO service_role;

COMMENT ON TABLE public.pharmacy_dispatch_payment_events IS
  'Append-only PSP and checkout state history for BR Jordan dispatches; no patient PII or raw provider payloads.';
COMMENT ON TABLE public.pharmacy_dispatch_financial_ledger IS
  'Append-only BR Jordan financial allocations. Generated/reserved amounts are not proof of payout; corrections are compensating entries.';
COMMENT ON FUNCTION public.apply_jordan_payment_evidence(
  uuid, text, text, text, integer, text, text, text, text, text,
  text, text, timestamptz, text, text, text, text, integer, integer
) IS
  'Applies server-verified Mercado Pago evidence to one BR/Jordan dispatch atomically; only service_role may execute.';


-- Records an externally executed partner transfer. This function does not
-- initiate any payment; it appends a settlement event and ledger entry while
-- marking the commission projection paid in the same DB transaction.
CREATE OR REPLACE FUNCTION public.admin_mark_jordan_commission_paid(
  p_commission_id uuid,
  p_payment_reference text,
  p_actor_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_commission public.commercial_referral_commissions%ROWTYPE;
  v_payment public.pharmacy_dispatch_payments%ROWTYPE;
  v_request public.pharmacy_dispatch_requests%ROWTYPE;
  v_partner public.commercial_referral_partners%ROWTYPE;
  v_initial public.commercial_referral_commissions%ROWTYPE;
  v_event_id uuid;
  v_expected_commission integer;
  v_was_paid boolean := false;
  v_settlement_entry_exists boolean := false;
BEGIN
  IF p_commission_id IS NULL OR p_actor_id IS NULL
     OR p_payment_reference IS NULL
     OR length(btrim(p_payment_reference)) NOT BETWEEN 4 AND 200 THEN
    RAISE EXCEPTION 'jordan_commission_settlement_input_invalid'
      USING ERRCODE = '22023';
  END IF;

  -- Initial unlocked read obtains immutable foreign-key identities only.
  SELECT * INTO v_initial
  FROM public.commercial_referral_commissions
  WHERE id = p_commission_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'code', 'COMMISSION_NOT_FOUND');
  END IF;

  -- Common lock order for finance operations: request -> payment -> commission.
  SELECT * INTO v_request
  FROM public.pharmacy_dispatch_requests
  WHERE id = v_initial.dispatch_request_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'code', 'DISPATCH_NOT_FOUND');
  END IF;

  SELECT * INTO v_partner
  FROM public.commercial_referral_partners
  WHERE id = v_initial.referral_partner_id;
  IF NOT FOUND OR v_request.care_country IS DISTINCT FROM 'BR'
     OR v_request.tier_requested::text IS DISTINCT FROM 'general'
     OR v_partner.code IS DISTINCT FROM 'JORDAN'
     OR v_partner.active IS DISTINCT FROM TRUE THEN
    RETURN jsonb_build_object('success', false, 'code', 'BR_JORDAN_COMMISSION_REQUIRED');
  END IF;

  SELECT * INTO v_payment
  FROM public.pharmacy_dispatch_payments
  WHERE id = v_initial.dispatch_payment_id
    AND dispatch_request_id = v_initial.dispatch_request_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'code', 'PAYMENT_NOT_FOUND');
  END IF;

  SELECT * INTO v_commission
  FROM public.commercial_referral_commissions
  WHERE id = p_commission_id
    AND dispatch_request_id = v_initial.dispatch_request_id
    AND dispatch_payment_id = v_initial.dispatch_payment_id
    AND referral_partner_id = v_initial.referral_partner_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'code', 'COMMISSION_IDENTITY_CHANGED');
  END IF;

  IF v_commission.status = 'paid' THEN
    IF v_commission.payment_reference IS DISTINCT FROM btrim(p_payment_reference) THEN
      RETURN jsonb_build_object('success', false, 'code', 'COMMISSION_ALREADY_SETTLED_WITH_DIFFERENT_REFERENCE');
    END IF;
    v_was_paid := true;
    SELECT EXISTS (
      SELECT 1 FROM public.pharmacy_dispatch_financial_ledger l
      WHERE l.idempotency_key = 'jordan:' || v_commission.id::text || ':commission-settled'
    ) INTO v_settlement_entry_exists;
    IF v_settlement_entry_exists THEN
      RETURN jsonb_build_object('success', true, 'idempotent', true,
        'commission_id', v_commission.id, 'status', v_commission.status,
        'payment_reference', v_commission.payment_reference);
    END IF;
  ELSIF v_commission.status <> 'eligible' THEN
    RETURN jsonb_build_object('success', false, 'code', 'COMMISSION_NOT_ELIGIBLE');
  END IF;

  IF v_payment.status IS DISTINCT FROM 'approved'
     OR v_payment.provider IS DISTINCT FROM 'mercadopago'
     OR v_payment.provider_payment_id IS NULL
     OR v_payment.provider_payment_id !~ '^[0-9]{1,20}$'
     OR v_payment.provider_verified_at IS NULL
     OR v_payment.provider_seller_id IS NULL
     OR v_payment.review_required IS TRUE
     OR v_payment.currency IS DISTINCT FROM 'BRL'
     OR v_payment.paid_at IS NULL THEN
    RETURN jsonb_build_object('success', false, 'code', 'PROVIDER_VERIFIED_PAYMENT_REQUIRED');
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.pharmacy_dispatch_requests d
    JOIN public.pharmacy_acrylic_qr_codes q ON q.id = d.pharmacy_acrylic_qr_id
    WHERE d.id = v_request.id
      AND d.pharmacy_acrylic_qr_id IS NOT NULL
      AND q.source_code = d.referral_source_code
      AND q.pharmacy_id = d.pharmacy_id
  ) THEN
    RETURN jsonb_build_object('success', false, 'code', 'VALID_JORDAN_QR_ATTRIBUTION_REQUIRED');
  END IF;

  SELECT c.partner_commission_minor
    INTO v_expected_commission
  FROM public.pharmacy_dispatch_pricing_configs c
  WHERE c.country_code = 'BR' AND c.currency = 'BRL';
  IF NOT FOUND OR v_commission.amount_minor IS DISTINCT FROM v_expected_commission
     OR v_commission.currency IS DISTINCT FROM 'BRL' THEN
    RETURN jsonb_build_object('success', false, 'code', 'COMMISSION_TARIFF_MISMATCH');
  END IF;

  INSERT INTO public.pharmacy_dispatch_payment_events (
    dispatch_request_id, dispatch_payment_id, provider, event_source,
    event_type, provider_event_id, provider_payment_id, provider_approved_at,
    provider_status, normalized_status, amount_minor, currency, seller_id,
    reason_code, idempotency_key, evidence, occurred_at
  ) VALUES (
    v_request.id, v_payment.id, 'mercadopago', 'admin_reconcile',
    'local_state_transition', NULL, v_payment.provider_payment_id, v_payment.paid_at,
    'commission_settled', 'approved', v_payment.amount_minor, 'BRL',
    v_payment.provider_seller_id, NULL,
    'jordan:commission:' || v_commission.id::text || ':settlement-event',
    jsonb_build_object(
      'commission_id', v_commission.id,
      'payment_reference', btrim(p_payment_reference),
      'actor_id', p_actor_id,
      'external_transfer_initiated', false
    ),
    now()
  )
  ON CONFLICT (idempotency_key) DO NOTHING
  RETURNING id INTO v_event_id;

  IF v_event_id IS NULL THEN
    SELECT id INTO v_event_id
    FROM public.pharmacy_dispatch_payment_events
    WHERE idempotency_key = 'jordan:commission:' || v_commission.id::text || ':settlement-event';
  END IF;

  IF NOT v_was_paid THEN
    UPDATE public.commercial_referral_commissions
       SET status = 'paid',
           payment_reference = btrim(p_payment_reference),
           paid_at = now(),
           paid_by = p_actor_id
     WHERE id = v_commission.id
       AND status = 'eligible';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'jordan_commission_settlement_race' USING ERRCODE = '40001';
    END IF;
  END IF;

  INSERT INTO public.pharmacy_dispatch_financial_ledger (
    dispatch_request_id, dispatch_payment_id, source_event_id, entry_type,
    amount_minor, currency, entry_status, beneficiary_type, beneficiary_id,
    idempotency_key, source_reference, metadata
  ) VALUES (
    v_request.id, v_payment.id, v_event_id, 'commercial_commission_settled',
    v_commission.amount_minor, 'BRL', 'settled', 'partner',
    v_commission.referral_partner_id,
    'jordan:' || v_commission.id::text || ':commission-settled',
    btrim(p_payment_reference),
    jsonb_build_object(
      'commission_id', v_commission.id,
      'actor_id', p_actor_id,
      'external_transfer_initiated', false
    )
  )
  ON CONFLICT (idempotency_key) DO NOTHING;

  INSERT INTO public.audit_logs (
    user_id, action, resource_type, resource_id, metadata
  ) VALUES (
    p_actor_id, 'pharmacy_referral_commission_paid',
    'commercial_referral_commissions', v_commission.id,
    jsonb_build_object(
      'payment_reference', btrim(p_payment_reference),
      'amount_minor', v_commission.amount_minor,
      'currency', 'BRL',
      'dispatch_request_id', v_request.id,
      'ledger_entry_type', 'commercial_commission_settled'
    )
  );

  RETURN jsonb_build_object(
    'success', true, 'idempotent', v_was_paid,
    'ledger_backfilled', v_was_paid,
    'commission_id', v_commission.id, 'status', 'paid',
    'payment_reference', btrim(p_payment_reference),
    'amount_minor', v_commission.amount_minor, 'currency', 'BRL'
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_mark_jordan_commission_paid(uuid,text,uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_mark_jordan_commission_paid(uuid,text,uuid)
  TO service_role;

COMMENT ON FUNCTION public.admin_mark_jordan_commission_paid(uuid,text,uuid) IS
  'Records a previously completed Jordan BR partner transfer by external reference; never sends money and appends the settlement to the immutable financial ledger.';



-- Records an externally executed doctor transfer for a completed Jordan BR
-- dispatch. It updates the existing earning projection and appends an immutable
-- ledger entry in one transaction; it never initiates a bank/payment transfer.
CREATE OR REPLACE FUNCTION public.admin_mark_jordan_doctor_fee_paid(
  p_earning_id uuid,
  p_payment_reference text,
  p_actor_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_initial public.doctor_earnings%ROWTYPE;
  v_earning public.doctor_earnings%ROWTYPE;
  v_request public.pharmacy_dispatch_requests%ROWTYPE;
  v_payment public.pharmacy_dispatch_payments%ROWTYPE;
  v_partner public.commercial_referral_partners%ROWTYPE;
  v_event_id uuid;
  v_expected_fee integer;
  v_ref_before text;
  v_ledger_exists boolean := false;
BEGIN
  IF p_earning_id IS NULL OR p_actor_id IS NULL
     OR p_payment_reference IS NULL
     OR length(btrim(p_payment_reference)) NOT BETWEEN 4 AND 200 THEN
    RAISE EXCEPTION 'jordan_doctor_settlement_input_invalid'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_initial
  FROM public.doctor_earnings
  WHERE id = p_earning_id;
  IF NOT FOUND OR v_initial.dispatch_request_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'code', 'PHARMACY_DISPATCH_EARNING_REQUIRED');
  END IF;

  -- Lock order matches provider approval and commission settlement.
  SELECT * INTO v_request
  FROM public.pharmacy_dispatch_requests
  WHERE id = v_initial.dispatch_request_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'code', 'DISPATCH_NOT_FOUND');
  END IF;

  SELECT * INTO v_partner
  FROM public.commercial_referral_partners
  WHERE id = v_request.referral_partner_id;
  IF NOT FOUND OR v_request.care_country IS DISTINCT FROM 'BR'
     OR v_request.tier_requested::text IS DISTINCT FROM 'general'
     OR v_request.status::text IS DISTINCT FROM 'completed'
     OR v_partner.code IS DISTINCT FROM 'JORDAN'
     OR v_partner.active IS DISTINCT FROM TRUE
     OR v_request.assigned_doctor_id IS DISTINCT FROM v_initial.doctor_id THEN
    RETURN jsonb_build_object('success', false, 'code', 'COMPLETED_BR_JORDAN_DOCTOR_EARNING_REQUIRED');
  END IF;

  SELECT * INTO v_payment
  FROM public.pharmacy_dispatch_payments
  WHERE dispatch_request_id = v_request.id
  FOR UPDATE;
  IF NOT FOUND OR v_payment.status IS DISTINCT FROM 'approved'
     OR v_payment.provider IS DISTINCT FROM 'mercadopago'
     OR v_payment.provider_payment_id IS NULL
     OR v_payment.provider_payment_id !~ '^[0-9]{1,20}$'
     OR v_payment.provider_verified_at IS NULL
     OR v_payment.provider_seller_id IS NULL
     OR v_payment.review_required IS TRUE
     OR v_payment.currency IS DISTINCT FROM 'BRL'
     OR v_payment.paid_at IS NULL THEN
    RETURN jsonb_build_object('success', false, 'code', 'PROVIDER_VERIFIED_PAYMENT_REQUIRED');
  END IF;

  SELECT * INTO v_earning
  FROM public.doctor_earnings
  WHERE id = p_earning_id
    AND dispatch_request_id = v_request.id
    AND doctor_id = v_request.assigned_doctor_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'code', 'DOCTOR_EARNING_IDENTITY_CHANGED');
  END IF;

  v_ref_before := COALESCE(v_earning.metadata->>'payment_reference', '');
  IF v_earning.status = 'paid' THEN
    IF v_ref_before IS DISTINCT FROM btrim(p_payment_reference) THEN
      RETURN jsonb_build_object('success', false, 'code', 'DOCTOR_EARNING_ALREADY_PAID_WITH_DIFFERENT_REFERENCE');
    END IF;
    SELECT EXISTS (
      SELECT 1 FROM public.pharmacy_dispatch_financial_ledger l
      WHERE l.idempotency_key = 'jordan:' || v_earning.id::text || ':doctor-fee-settled'
    ) INTO v_ledger_exists;
    IF v_ledger_exists THEN
      RETURN jsonb_build_object('success', true, 'idempotent', true,
        'earning_id', v_earning.id, 'status', 'paid', 'payment_reference', v_ref_before);
    END IF;
  ELSIF v_earning.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'code', 'DOCTOR_EARNING_NOT_PAYABLE');
  END IF;

  SELECT c.doctor_fee_minor
    INTO v_expected_fee
  FROM public.pharmacy_dispatch_pricing_configs c
  WHERE c.country_code = 'BR' AND c.currency = 'BRL';
  IF NOT FOUND OR v_expected_fee IS NULL OR v_expected_fee <= 0
     OR v_earning.currency IS DISTINCT FROM 'BRL'
     OR round(v_earning.gross_amount)::integer IS DISTINCT FROM v_expected_fee THEN
    RETURN jsonb_build_object('success', false, 'code', 'DOCTOR_FEE_TARIFF_MISMATCH');
  END IF;

  INSERT INTO public.pharmacy_dispatch_payment_events (
    dispatch_request_id, dispatch_payment_id, provider, event_source,
    event_type, provider_event_id, provider_payment_id, provider_approved_at,
    provider_status, normalized_status, amount_minor, currency, seller_id,
    reason_code, idempotency_key, evidence, occurred_at
  ) VALUES (
    v_request.id, v_payment.id, 'mercadopago', 'admin_reconcile',
    'local_state_transition', NULL, v_payment.provider_payment_id, v_payment.paid_at,
    'doctor_fee_settled', 'approved', v_payment.amount_minor, 'BRL',
    v_payment.provider_seller_id, NULL,
    'jordan:earning:' || v_earning.id::text || ':settlement-event',
    jsonb_build_object(
      'earning_id', v_earning.id,
      'doctor_id', v_earning.doctor_id,
      'payment_reference', btrim(p_payment_reference),
      'actor_id', p_actor_id,
      'external_transfer_initiated', false
    ),
    now()
  )
  ON CONFLICT (idempotency_key) DO NOTHING
  RETURNING id INTO v_event_id;

  IF v_event_id IS NULL THEN
    SELECT id INTO v_event_id
    FROM public.pharmacy_dispatch_payment_events
    WHERE idempotency_key = 'jordan:earning:' || v_earning.id::text || ':settlement-event';
  END IF;

  IF v_earning.status <> 'paid' THEN
    UPDATE public.doctor_earnings
       SET status = 'paid',
           paid_at = now(),
           metadata = COALESCE(
             CASE WHEN jsonb_typeof(metadata) = 'object' THEN metadata ELSE '{}'::jsonb END,
             '{}'::jsonb
           ) || jsonb_build_object(
             'payment_reference', btrim(p_payment_reference),
             'payout_approved_by', p_actor_id,
             'settlement_source', 'admin_mark_jordan_doctor_fee_paid'
           ),
           updated_at = now()
     WHERE id = v_earning.id
       AND status = 'pending';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'jordan_doctor_settlement_race' USING ERRCODE = '40001';
    END IF;
  END IF;

  INSERT INTO public.pharmacy_dispatch_financial_ledger (
    dispatch_request_id, dispatch_payment_id, source_event_id, entry_type,
    amount_minor, currency, entry_status, beneficiary_type, beneficiary_id,
    idempotency_key, source_reference, metadata
  ) VALUES (
    v_request.id, v_payment.id, v_event_id, 'doctor_fee_settled',
    v_expected_fee, 'BRL', 'settled', 'doctor', v_earning.doctor_id,
    'jordan:' || v_earning.id::text || ':doctor-fee-settled',
    btrim(p_payment_reference),
    jsonb_build_object(
      'earning_id', v_earning.id,
      'actor_id', p_actor_id,
      'external_transfer_initiated', false
    )
  )
  ON CONFLICT (idempotency_key) DO NOTHING;

  INSERT INTO public.audit_logs (
    user_id, action, resource_type, resource_id, metadata
  ) VALUES (
    p_actor_id, 'pharmacy_doctor_earning_paid',
    'doctor_earnings', v_earning.id,
    jsonb_build_object(
      'payment_reference', btrim(p_payment_reference),
      'amount_minor', v_expected_fee,
      'currency', 'BRL',
      'dispatch_request_id', v_request.id,
      'ledger_entry_type', 'doctor_fee_settled'
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'idempotent', v_earning.status = 'paid',
    'ledger_backfilled', v_earning.status = 'paid',
    'earning_id', v_earning.id, 'status', 'paid',
    'payment_reference', btrim(p_payment_reference),
    'amount_minor', v_expected_fee, 'currency', 'BRL'
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_mark_jordan_doctor_fee_paid(uuid,text,uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_mark_jordan_doctor_fee_paid(uuid,text,uuid)
  TO service_role;

COMMENT ON FUNCTION public.admin_mark_jordan_doctor_fee_paid(uuid,text,uuid) IS
  'Records a previously completed Jordan BR doctor transfer by external reference; never sends money and appends the settlement to the immutable financial ledger.';



CREATE OR REPLACE FUNCTION public.dispatch_jordan_after_payment_approval()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public','pg_temp'
AS $function$
DECLARE v_status text; v_country text; v_tier text;
BEGIN
  IF NEW.status <> 'approved' OR NEW.review_required IS TRUE
     OR (TG_OP = 'UPDATE' AND OLD.status = NEW.status) THEN RETURN NEW; END IF;
  IF NEW.provider <> 'mercadopago' OR NEW.currency <> 'BRL'
     OR NEW.provider_payment_id IS NULL OR NEW.provider_payment_id !~ '^[0-9]{1,20}$'
     OR NEW.paid_at IS NULL OR NEW.provider_verified_at IS NULL OR NEW.provider_seller_id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT r.status::text, r.care_country, r.tier_requested::text
    INTO v_status, v_country, v_tier
  FROM public.pharmacy_dispatch_requests r WHERE r.id = NEW.dispatch_request_id;
  IF v_status = 'searching' AND v_country = 'BR' AND v_tier = 'general' THEN
    PERFORM public.match_dispatch_doctors(NEW.dispatch_request_id);
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.dispatch_jordan_after_payment_approval()
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.match_dispatch_doctors(p_dispatch_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public','app_private','pg_temp'
AS $function$
DECLARE v_enabled boolean; v_country text; v_tier text;
BEGIN
  SELECT dispatch_engine_enabled INTO v_enabled FROM public.platform_operational_switches WHERE id = 'global';
  IF v_enabled IS DISTINCT FROM TRUE THEN
    RETURN jsonb_build_object('success', false, 'code', 'DISPATCH_ENGINE_DISABLED');
  END IF;
  SELECT care_country, tier_requested::text INTO v_country, v_tier
  FROM public.pharmacy_dispatch_requests WHERE id = p_dispatch_id;
  IF v_country = 'BR' THEN
    IF v_tier IS DISTINCT FROM 'general' THEN
      RETURN jsonb_build_object('success', false, 'code', 'BRAZIL_GENERAL_CONSULTATION_ONLY');
    END IF;
    IF NOT EXISTS (
      SELECT 1
      FROM public.pharmacy_dispatch_payments pay
      JOIN public.pharmacy_dispatch_pricing_configs pricing
        ON pricing.country_code = 'BR' AND pricing.currency = 'BRL'
      WHERE pay.dispatch_request_id = p_dispatch_id
        AND pay.status = 'approved'
        AND pay.review_required IS FALSE
        AND pay.provider = 'mercadopago'
        AND pay.provider_payment_id ~ '^[0-9]{1,20}$'
        AND pay.paid_at IS NOT NULL
        AND pay.currency = pricing.currency
        AND pay.amount_minor = pricing.consultation_price_minor
        AND pay.provider_verified_at IS NOT NULL
        AND pay.provider_seller_id IS NOT NULL
    ) THEN
      RETURN jsonb_build_object('success', false, 'code', 'BRAZIL_PAYMENT_REQUIRED_OR_UNDER_REVIEW');
    END IF;
  END IF;
  RETURN app_private.match_dispatch_doctors_without_switch(p_dispatch_id);
END;
$function$;


COMMIT;