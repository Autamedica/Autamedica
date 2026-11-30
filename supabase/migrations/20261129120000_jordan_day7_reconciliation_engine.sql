BEGIN;

-- Day 7: append-only external evidence intake and reconciliation allocations.
-- Provider statements and bank statements are distinct evidence sources.
-- No local "paid" flag or administrator-entered reference can create settlement.

CREATE TABLE IF NOT EXISTS public.jordan_reconciliation_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  care_country text NOT NULL CHECK (care_country IN ('AR','BR')),
  source_kind text NOT NULL CHECK (source_kind IN ('provider_statement','bank_statement')),
  provider_code text NOT NULL CHECK (provider_code IN ('mercadopago','bank')),
  provider_site text NOT NULL CHECK (provider_site IN ('MLA','MLB','BANK')),
  account_reference text NOT NULL CHECK (length(btrim(account_reference)) BETWEEN 2 AND 160),
  currency text NOT NULL CHECK (currency IN ('ARS','BRL')),
  statement_reference text,
  statement_period_start timestamptz,
  statement_period_end timestamptz,
  source_sha256 text NOT NULL CHECK (
    length(source_sha256) = 64 AND source_sha256 !~ '[^0-9a-fA-F]'
  ),
  source_object_reference text,
  imported_by uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE RESTRICT,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT jordan_reconciliation_country_rail_ck CHECK (
    (care_country = 'BR' AND currency = 'BRL'
      AND ((source_kind = 'provider_statement' AND provider_code = 'mercadopago' AND provider_site = 'MLB')
        OR (source_kind = 'bank_statement' AND provider_code = 'bank' AND provider_site = 'BANK')))
    OR
    (care_country = 'AR' AND currency = 'ARS'
      AND ((source_kind = 'provider_statement' AND provider_code = 'mercadopago' AND provider_site = 'MLA')
        OR (source_kind = 'bank_statement' AND provider_code = 'bank' AND provider_site = 'BANK')))
  ),
  CONSTRAINT jordan_reconciliation_period_ck CHECK (
    statement_period_start IS NULL OR statement_period_end IS NULL
    OR statement_period_end >= statement_period_start
  ),
  UNIQUE (care_country, source_kind, provider_code, provider_site, account_reference, source_sha256)
);

CREATE TABLE IF NOT EXISTS public.jordan_reconciliation_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL REFERENCES public.jordan_reconciliation_batches(id) ON DELETE RESTRICT,
  external_movement_id text NOT NULL CHECK (length(btrim(external_movement_id)) BETWEEN 1 AND 220),
  external_payment_id text,
  external_reference text,
  movement_type text NOT NULL CHECK (movement_type IN (
    'patient_collection','provider_fee','provider_payout','refund','chargeback',
    'bank_transfer','bank_fee','withholding','other'
  )),
  direction text NOT NULL CHECK (direction IN ('in','out')),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL CHECK (currency IN ('ARS','BRL')),
  occurred_at timestamptz,
  evidence jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(evidence) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (batch_id, external_movement_id)
);

CREATE INDEX IF NOT EXISTS idx_jordan_reconciliation_movements_payment
  ON public.jordan_reconciliation_movements(external_payment_id)
  WHERE external_payment_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.jordan_reconciliation_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  movement_id uuid NOT NULL REFERENCES public.jordan_reconciliation_movements(id) ON DELETE RESTRICT,
  care_country text NOT NULL CHECK (care_country IN ('AR','BR')),
  currency text NOT NULL CHECK (currency IN ('ARS','BRL')),
  local_entity_type text NOT NULL CHECK (local_entity_type IN (
    'dispatch_payment','commission','doctor_earning','dispatch_refund'
  )),
  local_entity_id uuid NOT NULL,
  expected_amount_minor bigint NOT NULL CHECK (expected_amount_minor > 0),
  allocated_amount_minor bigint NOT NULL CHECK (allocated_amount_minor > 0),
  identity_verified boolean NOT NULL DEFAULT false,
  observation_code text,
  allocated_by uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (movement_id, local_entity_type, local_entity_id)
);

CREATE INDEX IF NOT EXISTS idx_jordan_reconciliation_allocations_entity
  ON public.jordan_reconciliation_allocations(local_entity_type, local_entity_id);

CREATE TABLE IF NOT EXISTS public.jordan_reconciliation_source_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL REFERENCES public.jordan_reconciliation_batches(id) ON DELETE RESTRICT,
  verification_method text NOT NULL CHECK (verification_method IN (
    'provider_api_readback','signed_provider_statement',
    'bank_api_readback','signed_bank_statement'
  )),
  verification_reference text NOT NULL CHECK (length(btrim(verification_reference)) BETWEEN 4 AND 300),
  verified_by uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (batch_id, verification_method, verification_reference)
);
ALTER TABLE public.jordan_reconciliation_source_verifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.jordan_reconciliation_source_verifications FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.jordan_reconciliation_source_verifications TO service_role;


ALTER TABLE public.jordan_reconciliation_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jordan_reconciliation_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jordan_reconciliation_allocations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.jordan_reconciliation_batches FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.jordan_reconciliation_movements FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.jordan_reconciliation_allocations FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.jordan_reconciliation_batches TO service_role;
GRANT SELECT, INSERT ON TABLE public.jordan_reconciliation_movements TO service_role;
GRANT SELECT, INSERT ON TABLE public.jordan_reconciliation_allocations TO service_role;

CREATE OR REPLACE FUNCTION app_private.reject_jordan_reconciliation_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  RAISE EXCEPTION 'jordan_reconciliation_evidence_is_append_only'
    USING ERRCODE = '42501';
END;
$function$;
REVOKE ALL ON FUNCTION app_private.reject_jordan_reconciliation_mutation()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_jordan_reconciliation_batches_immutable
  ON public.jordan_reconciliation_batches;
CREATE TRIGGER trg_jordan_reconciliation_batches_immutable
BEFORE UPDATE OR DELETE ON public.jordan_reconciliation_batches
FOR EACH ROW EXECUTE FUNCTION app_private.reject_jordan_reconciliation_mutation();

DROP TRIGGER IF EXISTS trg_jordan_reconciliation_movements_immutable
  ON public.jordan_reconciliation_movements;
CREATE TRIGGER trg_jordan_reconciliation_movements_immutable
BEFORE UPDATE OR DELETE ON public.jordan_reconciliation_movements
FOR EACH ROW EXECUTE FUNCTION app_private.reject_jordan_reconciliation_mutation();

DROP TRIGGER IF EXISTS trg_jordan_reconciliation_allocations_immutable
  ON public.jordan_reconciliation_allocations;
CREATE TRIGGER trg_jordan_reconciliation_allocations_immutable
BEFORE UPDATE OR DELETE ON public.jordan_reconciliation_allocations
FOR EACH ROW EXECUTE FUNCTION app_private.reject_jordan_reconciliation_mutation();

DROP TRIGGER IF EXISTS trg_jordan_reconciliation_source_verifications_immutable
  ON public.jordan_reconciliation_source_verifications;
CREATE TRIGGER trg_jordan_reconciliation_source_verifications_immutable
BEFORE UPDATE OR DELETE ON public.jordan_reconciliation_source_verifications
FOR EACH ROW EXECUTE FUNCTION app_private.reject_jordan_reconciliation_mutation();

CREATE OR REPLACE FUNCTION public.create_jordan_reconciliation_batch(
  p_care_country text,
  p_source_kind text,
  p_provider_code text,
  p_provider_site text,
  p_account_reference text,
  p_currency text,
  p_source_sha256 text,
  p_imported_by uuid,
  p_statement_reference text DEFAULT NULL,
  p_statement_period_start timestamptz DEFAULT NULL,
  p_statement_period_end timestamptz DEFAULT NULL,
  p_source_object_reference text DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public','pg_temp'
AS $function$
DECLARE v_id uuid;
BEGIN
  IF p_imported_by IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE user_id = p_imported_by AND active IS TRUE
      AND role IN ('admin','platform_admin','organization_admin')
  ) THEN
    RAISE EXCEPTION 'active_finance_admin_required' USING ERRCODE = '42501';
  END IF;
  IF p_metadata IS NULL OR jsonb_typeof(p_metadata) <> 'object' THEN
    RAISE EXCEPTION 'reconciliation_metadata_must_be_object' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.jordan_reconciliation_batches (
    care_country, source_kind, provider_code, provider_site, account_reference,
    currency, statement_reference, statement_period_start, statement_period_end,
    source_sha256, source_object_reference, imported_by, metadata
  ) VALUES (
    p_care_country, p_source_kind, p_provider_code, p_provider_site, btrim(p_account_reference),
    p_currency, p_statement_reference, p_statement_period_start, p_statement_period_end,
    lower(p_source_sha256), p_source_object_reference, p_imported_by, p_metadata
  )
  ON CONFLICT (care_country, source_kind, provider_code, provider_site, account_reference, source_sha256)
  DO NOTHING
  RETURNING id INTO v_id;

  IF v_id IS NULL THEN
    SELECT id INTO v_id FROM public.jordan_reconciliation_batches
    WHERE care_country = p_care_country AND source_kind = p_source_kind
      AND provider_code = p_provider_code AND provider_site = p_provider_site
      AND account_reference = btrim(p_account_reference)
      AND source_sha256 = lower(p_source_sha256);
    RETURN jsonb_build_object('success', true, 'idempotent', true, 'batch_id', v_id);
  END IF;

  RETURN jsonb_build_object('success', true, 'idempotent', false, 'batch_id', v_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.ingest_jordan_reconciliation_movement(
  p_batch_id uuid,
  p_external_movement_id text,
  p_movement_type text,
  p_direction text,
  p_amount_minor bigint,
  p_currency text,
  p_external_payment_id text DEFAULT NULL,
  p_external_reference text DEFAULT NULL,
  p_occurred_at timestamptz DEFAULT NULL,
  p_evidence jsonb DEFAULT '{}'::jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public','pg_temp'
AS $function$
DECLARE v_batch public.jordan_reconciliation_batches%ROWTYPE; v_id uuid; v_existing public.jordan_reconciliation_movements%ROWTYPE;
BEGIN
  SELECT * INTO v_batch FROM public.jordan_reconciliation_batches WHERE id = p_batch_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'reconciliation_batch_not_found' USING ERRCODE = '22023'; END IF;
  IF p_currency IS DISTINCT FROM v_batch.currency THEN
    RAISE EXCEPTION 'reconciliation_movement_currency_mismatch' USING ERRCODE = '22023';
  END IF;
  IF p_evidence IS NULL OR jsonb_typeof(p_evidence) <> 'object' THEN
    RAISE EXCEPTION 'reconciliation_evidence_must_be_object' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.jordan_reconciliation_movements (
    batch_id, external_movement_id, external_payment_id, external_reference,
    movement_type, direction, amount_minor, currency, occurred_at, evidence
  ) VALUES (
    p_batch_id, btrim(p_external_movement_id), NULLIF(btrim(p_external_payment_id), ''),
    NULLIF(btrim(p_external_reference), ''), p_movement_type, p_direction,
    p_amount_minor, p_currency, p_occurred_at, p_evidence
  )
  ON CONFLICT (batch_id, external_movement_id) DO NOTHING
  RETURNING id INTO v_id;

  IF v_id IS NULL THEN
    SELECT * INTO v_existing FROM public.jordan_reconciliation_movements
    WHERE batch_id = p_batch_id AND external_movement_id = btrim(p_external_movement_id);
    IF v_existing.amount_minor IS DISTINCT FROM p_amount_minor
       OR v_existing.currency IS DISTINCT FROM p_currency
       OR v_existing.movement_type IS DISTINCT FROM p_movement_type
       OR v_existing.direction IS DISTINCT FROM p_direction
       OR v_existing.external_payment_id IS DISTINCT FROM NULLIF(btrim(p_external_payment_id), '')
       OR v_existing.external_reference IS DISTINCT FROM NULLIF(btrim(p_external_reference), '')
       OR v_existing.occurred_at IS DISTINCT FROM p_occurred_at
       OR v_existing.evidence IS DISTINCT FROM p_evidence THEN
      RAISE EXCEPTION 'external_movement_id_reused_with_different_payload' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_build_object('success', true, 'idempotent', true, 'movement_id', v_existing.id);
  END IF;
  RETURN jsonb_build_object('success', true, 'idempotent', false, 'movement_id', v_id);
END;
$function$;


CREATE OR REPLACE FUNCTION public.verify_jordan_reconciliation_batch_source(
  p_batch_id uuid,
  p_verification_method text,
  p_verification_reference text,
  p_verified_by uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public','pg_temp'
AS $function$
DECLARE v_batch public.jordan_reconciliation_batches%ROWTYPE; v_id uuid;
BEGIN
  IF p_verified_by IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE user_id = p_verified_by AND active IS TRUE AND role = 'platform_admin'
  ) THEN
    RAISE EXCEPTION 'active_platform_admin_required_for_source_verification' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_batch FROM public.jordan_reconciliation_batches WHERE id = p_batch_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'reconciliation_batch_not_found' USING ERRCODE = '22023'; END IF;
  IF (v_batch.source_kind = 'provider_statement'
      AND p_verification_method NOT IN ('provider_api_readback','signed_provider_statement'))
     OR (v_batch.source_kind = 'bank_statement'
      AND p_verification_method NOT IN ('bank_api_readback','signed_bank_statement')) THEN
    RAISE EXCEPTION 'verification_method_does_not_match_source_kind' USING ERRCODE = '22023';
  END IF;
  IF p_verification_reference IS NULL OR length(btrim(p_verification_reference)) NOT BETWEEN 4 AND 300 THEN
    RAISE EXCEPTION 'source_verification_reference_required' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.jordan_reconciliation_source_verifications (
    batch_id, verification_method, verification_reference, verified_by
  ) VALUES (
    p_batch_id, p_verification_method, btrim(p_verification_reference), p_verified_by
  )
  ON CONFLICT (batch_id, verification_method, verification_reference) DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN
    SELECT id INTO v_id FROM public.jordan_reconciliation_source_verifications
    WHERE batch_id = p_batch_id AND verification_method = p_verification_method
      AND verification_reference = btrim(p_verification_reference);
    RETURN jsonb_build_object('success', true, 'idempotent', true, 'verification_id', v_id);
  END IF;
  RETURN jsonb_build_object('success', true, 'idempotent', false, 'verification_id', v_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.allocate_jordan_reconciliation_movement(
  p_movement_id uuid,
  p_local_entity_type text,
  p_local_entity_id uuid,
  p_allocated_amount_minor bigint,
  p_actor_id uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public','pg_temp'
AS $function$
DECLARE
  v_movement public.jordan_reconciliation_movements%ROWTYPE;
  v_batch public.jordan_reconciliation_batches%ROWTYPE;
  v_country text;
  v_currency text;
  v_expected bigint;
  v_external_payment_id text;
  v_valid boolean := false;
  v_observation text := NULL;
  v_id uuid;
  v_existing_allocation public.jordan_reconciliation_allocations%ROWTYPE;
  v_payment public.pharmacy_dispatch_payments%ROWTYPE;
  v_refund public.pharmacy_dispatch_refunds%ROWTYPE;
  v_request public.pharmacy_dispatch_requests%ROWTYPE;
  v_partner_code text;
  v_commission public.commercial_referral_commissions%ROWTYPE;
  v_earning public.doctor_earnings%ROWTYPE;
  v_doctor_payout_cbu text;
  v_doctor_payout_alias text;
  v_doctor_payout_pix_key text;
BEGIN
  IF p_actor_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE user_id = p_actor_id AND active IS TRUE
      AND role IN ('admin','platform_admin','organization_admin')
  ) THEN RAISE EXCEPTION 'active_finance_admin_required' USING ERRCODE = '42501'; END IF;

  SELECT * INTO v_movement FROM public.jordan_reconciliation_movements WHERE id = p_movement_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'reconciliation_movement_not_found' USING ERRCODE = '22023'; END IF;
  SELECT * INTO v_batch FROM public.jordan_reconciliation_batches WHERE id = v_movement.batch_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'reconciliation_batch_not_found' USING ERRCODE = '22023'; END IF;

  IF p_allocated_amount_minor IS NULL OR p_allocated_amount_minor <= 0 THEN
    RAISE EXCEPTION 'reconciliation_allocation_amount_invalid' USING ERRCODE = '22023';
  END IF;

  IF p_local_entity_type = 'dispatch_payment' THEN
    SELECT * INTO v_payment
    FROM public.pharmacy_dispatch_payments
    WHERE id = p_local_entity_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'dispatch_payment_not_found' USING ERRCODE = '22023'; END IF;
    SELECT * INTO v_request
    FROM public.pharmacy_dispatch_requests
    WHERE id = v_payment.dispatch_request_id;
    SELECT p.code INTO v_partner_code
    FROM public.commercial_referral_partners p
    WHERE p.id = v_request.referral_partner_id;
    v_country := v_request.care_country;
    v_currency := v_payment.currency;
    v_expected := v_payment.amount_minor;
    v_external_payment_id := v_payment.provider_payment_id;

    IF v_partner_code IS DISTINCT FROM 'JORDAN' THEN
      v_observation := 'local_entity_not_jordan';
    ELSIF v_country IS DISTINCT FROM v_batch.care_country OR v_currency IS DISTINCT FROM v_batch.currency THEN
      v_observation := 'country_or_currency_mismatch';
    ELSIF v_batch.source_kind = 'provider_statement'
      AND v_batch.provider_code = 'mercadopago'
      AND ((v_country = 'BR' AND v_batch.provider_site = 'MLB') OR (v_country = 'AR' AND v_batch.provider_site = 'MLA'))
      AND v_movement.movement_type = 'patient_collection'
      AND v_movement.direction = 'in'
      AND v_payment.status IN ('approved','partially_refunded','refunded','charged_back')
      AND v_payment.provider = 'mercadopago'
      AND v_payment.provider_payment_id IS NOT NULL
      AND v_payment.provider_payment_id !~ '[^0-9]'
      AND length(v_payment.provider_payment_id) BETWEEN 1 AND 20
      AND v_payment.provider_payment_id = v_movement.external_payment_id
      AND COALESCE(v_movement.evidence->>'account_reference', v_movement.evidence->>'seller_id')
          = v_batch.account_reference
      AND p_allocated_amount_minor = v_expected
      AND v_movement.amount_minor = v_expected THEN
      v_valid := true;
    ELSE
      v_observation := 'payment_movement_identity_or_amount_mismatch';
    END IF;

  ELSIF p_local_entity_type = 'dispatch_refund' THEN
    -- A refund is its own D6 entity, never the original payment row.
    SELECT * INTO v_refund
    FROM public.pharmacy_dispatch_refunds
    WHERE id = p_local_entity_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'dispatch_refund_not_found' USING ERRCODE = '22023'; END IF;
    SELECT * INTO v_payment
    FROM public.pharmacy_dispatch_payments
    WHERE id = v_refund.dispatch_payment_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'dispatch_refund_payment_not_found' USING ERRCODE = '22023'; END IF;
    SELECT * INTO v_request
    FROM public.pharmacy_dispatch_requests
    WHERE id = v_refund.dispatch_request_id;
    SELECT p.code INTO v_partner_code
    FROM public.commercial_referral_partners p
    WHERE p.id = v_request.referral_partner_id;
    v_country := v_request.care_country;
    v_currency := v_refund.currency;
    v_expected := v_refund.amount_minor;
    v_external_payment_id := v_payment.provider_payment_id;

    IF v_partner_code IS DISTINCT FROM 'JORDAN' THEN
      v_observation := 'local_entity_not_jordan';
    ELSIF v_payment.dispatch_request_id IS DISTINCT FROM v_refund.dispatch_request_id
      OR v_payment.currency IS DISTINCT FROM v_refund.currency
      OR v_country IS DISTINCT FROM v_batch.care_country
      OR v_currency IS DISTINCT FROM v_batch.currency THEN
      v_observation := 'refund_payment_country_or_currency_mismatch';
    ELSIF v_batch.source_kind = 'provider_statement'
      AND v_batch.provider_code = 'mercadopago'
      AND ((v_country = 'BR' AND v_batch.provider_site = 'MLB') OR (v_country = 'AR' AND v_batch.provider_site = 'MLA'))
      AND v_movement.movement_type = 'refund'
      AND v_movement.direction = 'out'
      AND v_refund.provider = 'mercadopago'
      AND v_refund.status IN ('approved','partially_refunded')
      AND v_refund.provider_refund_id IS NOT NULL
      AND v_payment.status IN ('partially_refunded','refunded')
      AND v_payment.provider_payment_id IS NOT NULL
      AND v_payment.provider_payment_id !~ '[^0-9]'
      AND length(v_payment.provider_payment_id) BETWEEN 1 AND 20
      AND v_movement.external_movement_id = v_refund.provider_refund_id
      AND v_movement.external_payment_id = v_payment.provider_payment_id
      AND COALESCE(v_movement.evidence->>'account_reference', v_movement.evidence->>'seller_id')
          = v_batch.account_reference
      AND p_allocated_amount_minor = v_expected
      AND v_movement.amount_minor = v_expected THEN
      v_valid := true;
    ELSIF v_movement.movement_type = 'chargeback' THEN
      v_observation := 'chargeback_requires_distinct_reconciliation_entity';
    ELSE
      v_observation := 'refund_movement_identity_or_amount_mismatch';
    END IF;

  ELSIF p_local_entity_type = 'commission' THEN
    SELECT * INTO v_commission FROM public.commercial_referral_commissions WHERE id = p_local_entity_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'commission_not_found' USING ERRCODE = '22023'; END IF;
    SELECT * INTO v_request FROM public.pharmacy_dispatch_requests WHERE id = v_commission.dispatch_request_id;
    SELECT p.code INTO v_partner_code FROM public.commercial_referral_partners p
      WHERE p.id = v_commission.referral_partner_id;
    v_country := v_request.care_country;
    v_currency := v_commission.currency;
    v_expected := v_commission.amount_minor;
    IF v_partner_code IS DISTINCT FROM 'JORDAN'
      OR v_country IS DISTINCT FROM v_batch.care_country OR v_currency IS DISTINCT FROM v_batch.currency THEN
      v_observation := 'country_or_beneficiary_mismatch';
    ELSIF v_batch.source_kind = 'bank_statement'
      AND v_movement.movement_type = 'bank_transfer'
      AND v_movement.direction = 'out'
      AND v_commission.status = 'eligible'
      AND p_allocated_amount_minor <= v_expected
      AND EXISTS (
        SELECT 1
        FROM public.pharmacy_dispatch_payments pay
        JOIN public.pharmacy_dispatch_pricing_configs pricing
          ON pricing.country_code = v_request.care_country
        WHERE pay.id = v_commission.dispatch_payment_id
          AND pay.dispatch_request_id = v_request.id
          AND pay.status = 'approved'
          AND pay.paid_at IS NOT NULL
          AND pay.provider = 'mercadopago'
          AND pay.provider_payment_id IS NOT NULL
          AND pay.provider_payment_id !~ '[^0-9]'
          AND length(pay.provider_payment_id) BETWEEN 1 AND 20
          AND pay.currency = v_currency
          AND pay.amount_minor = pricing.consultation_price_minor
      ) THEN
      -- Jordan partner payout destination is not represented in the current
      -- partner registry. Keep this allocation observed until a verified
      -- destination is registered; payment eligibility alone is not payout proof.
      v_observation := 'partner_payout_destination_not_configured';
    ELSE
      v_observation := 'commission_payout_not_verified_or_not_eligible';
    END IF;

  ELSIF p_local_entity_type = 'doctor_earning' THEN
    SELECT * INTO v_earning FROM public.doctor_earnings WHERE id = p_local_entity_id;
    IF NOT FOUND OR v_earning.dispatch_request_id IS NULL THEN
      RAISE EXCEPTION 'dispatch_doctor_earning_not_found' USING ERRCODE = '22023';
    END IF;
    SELECT * INTO v_request FROM public.pharmacy_dispatch_requests WHERE id = v_earning.dispatch_request_id;
    SELECT p.code INTO v_partner_code FROM public.commercial_referral_partners p
      WHERE p.id = v_request.referral_partner_id;
    v_country := v_request.care_country;
    v_currency := v_earning.currency;
    v_expected := round(v_earning.gross_amount)::bigint;
    SELECT d.payout_cbu, d.payout_alias, d.payout_pix_key
      INTO v_doctor_payout_cbu, v_doctor_payout_alias, v_doctor_payout_pix_key
      FROM public.doctors d
     WHERE d.id = v_earning.doctor_id;
    IF v_partner_code IS DISTINCT FROM 'JORDAN'
      OR v_request.status::text IS DISTINCT FROM 'completed'
      OR v_country IS DISTINCT FROM v_batch.care_country OR v_currency IS DISTINCT FROM v_batch.currency THEN
      v_observation := 'country_service_or_doctor_mismatch';
    ELSIF v_batch.source_kind = 'bank_statement'
      AND v_movement.movement_type = 'bank_transfer'
      AND v_movement.direction = 'out'
      AND v_earning.status IN ('pending','paid')
      AND v_earning.doctor_id = v_request.assigned_doctor_id
      AND NULLIF(btrim(v_movement.evidence->>'beneficiary_reference'), '') IS NOT NULL
      AND (
        (v_country = 'BR'
          AND v_doctor_payout_pix_key IS NOT NULL
          AND lower(btrim(v_movement.evidence->>'beneficiary_reference')) = lower(btrim(v_doctor_payout_pix_key)))
        OR
        (v_country = 'AR' AND (
          (v_doctor_payout_cbu IS NOT NULL
            AND regexp_replace(btrim(v_movement.evidence->>'beneficiary_reference'), '[[:space:]]', '', 'g')
                = regexp_replace(btrim(v_doctor_payout_cbu), '[[:space:]]', '', 'g'))
          OR (v_doctor_payout_alias IS NOT NULL
            AND lower(btrim(v_movement.evidence->>'beneficiary_reference')) = lower(btrim(v_doctor_payout_alias)))
        ))
      )
      AND p_allocated_amount_minor <= v_expected
      AND EXISTS (
        SELECT 1
        FROM public.pharmacy_dispatch_payments pay
        JOIN public.pharmacy_dispatch_pricing_configs pricing
          ON pricing.country_code = v_request.care_country
        WHERE pay.dispatch_request_id = v_request.id
          AND pay.status = 'approved'
          AND pay.paid_at IS NOT NULL
          AND pay.provider = 'mercadopago'
          AND pay.provider_payment_id IS NOT NULL
          AND pay.provider_payment_id !~ '[^0-9]'
          AND length(pay.provider_payment_id) BETWEEN 1 AND 20
          AND pay.currency = v_currency
          AND pay.amount_minor = pricing.consultation_price_minor
      ) THEN
      v_valid := true;
    ELSE
      v_observation := 'doctor_payout_not_verified_or_service_incomplete';
    END IF;
  ELSE
    RAISE EXCEPTION 'unsupported_reconciliation_entity_type' USING ERRCODE = '22023';
  END IF;

  IF v_valid AND p_allocated_amount_minor > v_expected THEN
    v_valid := false;
    v_observation := 'allocation_exceeds_local_expected_amount';
  END IF;

  INSERT INTO public.jordan_reconciliation_allocations (
    movement_id, care_country, currency, local_entity_type, local_entity_id,
    expected_amount_minor, allocated_amount_minor, identity_verified,
    observation_code, allocated_by
  ) VALUES (
    p_movement_id, v_batch.care_country, v_batch.currency, p_local_entity_type,
    p_local_entity_id, v_expected, p_allocated_amount_minor, v_valid,
    v_observation, p_actor_id
  )
  ON CONFLICT (movement_id, local_entity_type, local_entity_id) DO NOTHING
  RETURNING id INTO v_id;

  IF v_id IS NULL THEN
    SELECT * INTO v_existing_allocation FROM public.jordan_reconciliation_allocations
    WHERE movement_id = p_movement_id AND local_entity_type = p_local_entity_type
      AND local_entity_id = p_local_entity_id;
    IF v_existing_allocation.allocated_amount_minor IS DISTINCT FROM p_allocated_amount_minor
       OR v_existing_allocation.expected_amount_minor IS DISTINCT FROM v_expected
       OR v_existing_allocation.care_country IS DISTINCT FROM v_batch.care_country
       OR v_existing_allocation.currency IS DISTINCT FROM v_batch.currency THEN
      RAISE EXCEPTION 'reconciliation_allocation_reused_with_different_payload'
        USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_build_object('success', true, 'idempotent', true,
      'allocation_id', v_existing_allocation.id,
      'identity_verified', v_existing_allocation.identity_verified,
      'observation_code', v_existing_allocation.observation_code);
  END IF;

  RETURN jsonb_build_object('success', true, 'idempotent', false,
    'allocation_id', v_id, 'identity_verified', v_valid, 'observation_code', v_observation);
END;
$function$;

CREATE OR REPLACE VIEW public.jordan_reconciliation_status AS
WITH entity_totals AS (
  SELECT allocation.local_entity_type, allocation.local_entity_id,
    max(allocation.expected_amount_minor) AS expected_amount_minor,
    sum(allocation.allocated_amount_minor) FILTER (WHERE allocation.identity_verified) AS allocated_amount_minor,
    bool_and(allocation.identity_verified) AS all_allocations_verified,
    bool_and(EXISTS (
      SELECT 1
      FROM public.jordan_reconciliation_movements source_movement
      JOIN public.jordan_reconciliation_source_verifications source_attestation
        ON source_attestation.batch_id = source_movement.batch_id
      WHERE source_movement.id = allocation.movement_id
    )) AS all_sources_verified,
    count(*) AS allocation_count
  FROM public.jordan_reconciliation_allocations allocation
  GROUP BY allocation.local_entity_type, allocation.local_entity_id
),
movement_totals AS (
  SELECT movement_id, sum(allocated_amount_minor) FILTER (WHERE identity_verified) AS allocated_amount_minor,
    bool_and(identity_verified) AS all_allocations_verified
  FROM public.jordan_reconciliation_allocations
  GROUP BY movement_id
)
SELECT
  a.id AS allocation_id,
  a.movement_id,
  a.care_country,
  a.currency,
  a.local_entity_type,
  a.local_entity_id,
  a.expected_amount_minor,
  a.allocated_amount_minor,
  a.identity_verified,
  a.observation_code,
  CASE
    WHEN NOT a.identity_verified THEN 'observed'
    WHEN e.allocated_amount_minor > e.expected_amount_minor THEN 'observed'
    WHEN mt.allocated_amount_minor > m.amount_minor THEN 'observed'
    WHEN e.allocated_amount_minor IS DISTINCT FROM e.expected_amount_minor THEN 'pending'
    WHEN e.all_allocations_verified IS NOT TRUE THEN 'observed'
    WHEN e.all_sources_verified IS NOT TRUE THEN 'pending'
    WHEN source_verification.id IS NULL THEN 'pending'
    WHEN b.source_kind = 'bank_statement'
      AND source_verification.verification_method IN ('bank_api_readback','signed_bank_statement')
      AND m.direction = 'out'
      AND m.movement_type = 'bank_transfer'
      AND mt.allocated_amount_minor = m.amount_minor
      AND mt.all_allocations_verified IS TRUE THEN 'settled'
    WHEN b.source_kind = 'provider_statement'
      AND source_verification.verification_method IN ('provider_api_readback','signed_provider_statement')
      THEN 'reconciled'
    ELSE 'pending'
  END AS reconciliation_status,
  b.source_kind,
  b.provider_code,
  b.provider_site,
  b.account_reference,
  b.source_sha256,
  (source_verification.id IS NOT NULL) AS source_verified,
  source_verification.verification_method,
  m.external_movement_id,
  m.external_payment_id,
  m.external_reference,
  m.movement_type,
  m.direction,
  m.amount_minor AS external_amount_minor,
  m.occurred_at,
  a.created_at
FROM public.jordan_reconciliation_allocations a
JOIN public.jordan_reconciliation_movements m ON m.id = a.movement_id
JOIN public.jordan_reconciliation_batches b ON b.id = m.batch_id
JOIN entity_totals e ON e.local_entity_type = a.local_entity_type AND e.local_entity_id = a.local_entity_id
JOIN movement_totals mt ON mt.movement_id = a.movement_id
LEFT JOIN LATERAL (
  SELECT sv.id, sv.verification_method
  FROM public.jordan_reconciliation_source_verifications sv
  WHERE sv.batch_id = b.id
  ORDER BY sv.created_at DESC
  LIMIT 1
) source_verification ON true;

REVOKE ALL ON public.jordan_reconciliation_status FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.jordan_reconciliation_status TO service_role;

REVOKE ALL ON FUNCTION public.verify_jordan_reconciliation_batch_source(uuid,text,text,uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_jordan_reconciliation_batch_source(uuid,text,text,uuid)
  TO service_role;

REVOKE ALL ON FUNCTION public.create_jordan_reconciliation_batch(
  text,text,text,text,text,text,text,uuid,text,timestamptz,timestamptz,text,jsonb
) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ingest_jordan_reconciliation_movement(
  uuid,text,text,text,bigint,text,text,text,timestamptz,jsonb
) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.allocate_jordan_reconciliation_movement(
  uuid,text,uuid,bigint,uuid
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_jordan_reconciliation_batch(
  text,text,text,text,text,text,text,uuid,text,timestamptz,timestamptz,text,jsonb
) TO service_role;
GRANT EXECUTE ON FUNCTION public.ingest_jordan_reconciliation_movement(
  uuid,text,text,text,bigint,text,text,text,timestamptz,jsonb
) TO service_role;
GRANT EXECUTE ON FUNCTION public.allocate_jordan_reconciliation_movement(
  uuid,text,uuid,bigint,uuid
) TO service_role;

COMMENT ON TABLE public.jordan_reconciliation_batches IS
  'Immutable, country-scoped source statement manifests for Jordan financial reconciliation. source_sha256 binds the original imported evidence.';
COMMENT ON TABLE public.jordan_reconciliation_movements IS
  'Immutable external provider/bank movements; no local status or manually typed transfer reference is settlement evidence.';
COMMENT ON TABLE public.jordan_reconciliation_allocations IS
  'Immutable links between external movements and local Jordan payments, commissions, doctor fees or refunds. Partial and grouped transfers remain traceable.';
COMMENT ON TABLE public.jordan_reconciliation_source_verifications IS
  'Privileged source-authentication attestations. Admin CSV ingestion alone is not trusted evidence; a platform-admin-controlled provider/bank adapter must verify the source before reconciliation or settlement.';
COMMENT ON VIEW public.jordan_reconciliation_status IS
  'Derived statuses: pending, observed, reconciled or settled. Settled requires a bank-statement outgoing transfer whose complete amount is allocated to eligible local liabilities.';

COMMIT;
