-- Binational (AR/MLA + BR/MLB) pharmacy refund parity and verified commercial
-- partner payout destinations for Day 7 financial reconciliation.
--
-- Scope:
-- 1. Expands Day 6 refund table, insert guard, and admin review triggers from
--    BR-only to AR (ARS/MLA via company broker) and BR (BRL/MLB), preserving
--    strict country-currency pairing and pre-assignment cancellation guards.
-- 2. Adds private, platform_admin-verified payout destination registry for
--    commercial referral partners (Jordan) so bank transfer reconciliation can
--    verify beneficiary_reference and reach settled status fail-closed.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Enable AR (ARS) alongside BR (BRL) in Day 6 pharmacy refunds
-- ---------------------------------------------------------------------------
ALTER TABLE public.pharmacy_dispatch_refunds
  DROP CONSTRAINT IF EXISTS pharmacy_dispatch_refunds_brazil_only_ck;
ALTER TABLE public.pharmacy_dispatch_refunds
  DROP CONSTRAINT IF EXISTS pharmacy_dispatch_refunds_supported_currency_ck;
ALTER TABLE public.pharmacy_dispatch_refunds
  ADD CONSTRAINT pharmacy_dispatch_refunds_supported_currency_ck
  CHECK (currency IN ('BRL', 'ARS'));

CREATE OR REPLACE FUNCTION public.enforce_br_pharmacy_dispatch_refund()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_request public.pharmacy_dispatch_requests%ROWTYPE;
  v_payment public.pharmacy_dispatch_payments%ROWTYPE;
BEGIN
  SELECT * INTO v_request
  FROM public.pharmacy_dispatch_requests
  WHERE id = NEW.dispatch_request_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'pharmacy_refund_request_not_found' USING ERRCODE='23503';
  END IF;

  SELECT * INTO v_payment
  FROM public.pharmacy_dispatch_payments
  WHERE id = NEW.dispatch_payment_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'pharmacy_refund_payment_not_found' USING ERRCODE='23503';
  END IF;

  IF NOT (
       (v_request.care_country = 'BR' AND NEW.currency = 'BRL' AND v_payment.currency = 'BRL')
       OR (v_request.care_country = 'AR' AND NEW.currency = 'ARS' AND v_payment.currency = 'ARS')
     )
     OR v_payment.dispatch_request_id IS DISTINCT FROM v_request.id
     OR v_payment.provider IS DISTINCT FROM 'mercadopago'
     OR v_payment.provider_payment_id IS NULL
     OR length(v_payment.provider_payment_id) NOT BETWEEN 1 AND 20
     OR v_payment.provider_payment_id ~ '[^0-9]'
     OR v_payment.status NOT IN ('approved','partially_refunded')
     OR NEW.amount_minor > v_payment.amount_minor THEN
    RAISE EXCEPTION 'pharmacy_refund_requires_verified_country_payment'
      USING ERRCODE='23514';
  END IF;

  IF v_request.status::text NOT IN ('cancelled','expired')
     OR v_request.assigned_doctor_id IS NOT NULL
     OR v_request.call_id IS NOT NULL
     OR v_request.call_started_at IS NOT NULL THEN
    RAISE EXCEPTION 'pharmacy_refund_requires_pre_assignment_cancellation'
      USING ERRCODE='23514';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.enforce_br_pharmacy_dispatch_refund()
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.queue_cancelled_paid_dispatch_refund_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_payment public.pharmacy_dispatch_payments%ROWTYPE;
BEGIN
  IF NEW.care_country NOT IN ('BR', 'AR')
     OR NEW.status::text <> 'cancelled'
     OR OLD.status::text NOT IN ('searching','expired')
     OR NEW.assigned_doctor_id IS NOT NULL
     OR NEW.call_id IS NOT NULL
     OR NEW.call_started_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_payment
  FROM public.pharmacy_dispatch_payments p
  WHERE p.dispatch_request_id = NEW.id
    AND p.status = 'approved'
    AND p.provider = 'mercadopago'
    AND p.provider_payment_id IS NOT NULL
    AND p.provider_payment_id ~ '^[0-9]{1,20}$'
    AND p.paid_at IS NOT NULL
  ORDER BY p.paid_at DESC NULLS LAST, p.created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN RETURN NEW; END IF;

  IF EXISTS (
    SELECT 1 FROM public.admin_approval_decisions d
    WHERE d.payload->>'dispatch_request_id' = NEW.id::text
      AND d.payload->>'action_type' = 'expired_paid_dispatch'
      AND d.status = 'PENDING_HUMAN_APPROVAL'
  ) THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.admin_approval_decisions
    (domain, status, proposed_by, summary, risk_reason, impact_scope, payload)
  VALUES
    ('money', 'PENDING_HUMAN_APPROVAL', 'system',
     'Solicitud pagada cancelada antes de la asignación',
     'Solo se admite cancelación previa a asignación/llamada; debe resolverse el pago con evidencia del PSP',
     'Farmacia Express; revisión administrativa y posible reembolso',
     jsonb_build_object(
       'action_type', 'cancelled_paid_dispatch',
       'dispatch_request_id', NEW.id,
       'payment_id', v_payment.id,
       'mp_payment_id', v_payment.provider_payment_id,
       'amount_minor', v_payment.amount_minor,
       'currency', v_payment.currency,
       'care_country', NEW.care_country
     ))
  ON CONFLICT ((payload->>'dispatch_request_id'))
    WHERE payload->>'action_type' = 'cancelled_paid_dispatch'
  DO NOTHING;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.queue_cancelled_paid_dispatch_refund_review()
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.queue_late_paid_cancelled_dispatch_refund_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_request public.pharmacy_dispatch_requests%ROWTYPE;
BEGIN
  IF NEW.status <> 'approved'
     OR (TG_OP = 'UPDATE' AND OLD.status = NEW.status)
     OR NEW.provider <> 'mercadopago'
     OR NEW.provider_payment_id IS NULL
     OR NEW.provider_payment_id !~ '^[0-9]{1,20}$'
     OR NEW.paid_at IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_request
  FROM public.pharmacy_dispatch_requests r
  WHERE r.id = NEW.dispatch_request_id
    AND r.care_country IN ('BR', 'AR')
    AND r.status::text = 'cancelled'
    AND r.assigned_doctor_id IS NULL
    AND r.call_id IS NULL
    AND r.call_started_at IS NULL;
  IF NOT FOUND THEN RETURN NEW; END IF;

  INSERT INTO public.admin_approval_decisions
    (domain, status, proposed_by, summary, risk_reason, impact_scope, payload)
  VALUES
    ('money', 'PENDING_HUMAN_APPROVAL', 'system',
     'Pago confirmado después de cancelar la solicitud',
     'El proveedor confirmó un cobro para una solicitud ya cancelada; requiere revisión financiera',
     'Farmacia Express; revisión administrativa y posible reembolso',
     jsonb_build_object(
       'action_type', 'cancelled_paid_dispatch',
       'dispatch_request_id', v_request.id,
       'payment_id', NEW.id,
       'mp_payment_id', NEW.provider_payment_id,
       'amount_minor', NEW.amount_minor,
       'currency', NEW.currency,
       'care_country', v_request.care_country,
       'late_payment_after_cancellation', true
     ))
  ON CONFLICT ((payload->>'dispatch_request_id'))
    WHERE payload->>'action_type' = 'cancelled_paid_dispatch'
  DO NOTHING;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.queue_late_paid_cancelled_dispatch_refund_review()
  FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Private, verified payout destination registry for commercial partners
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.commercial_referral_partner_payout_destinations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referral_partner_id uuid NOT NULL
    REFERENCES public.commercial_referral_partners(id) ON DELETE RESTRICT,
  care_country text NOT NULL CHECK (care_country IN ('AR', 'BR')),
  currency text NOT NULL CHECK (currency IN ('ARS', 'BRL')),
  payout_rail text NOT NULL,
  destination_reference text NOT NULL
    CHECK (length(btrim(destination_reference)) BETWEEN 3 AND 160),
  account_holder_name text NOT NULL
    CHECK (length(btrim(account_holder_name)) BETWEEN 2 AND 160),
  tax_id text NOT NULL
    CHECK (length(btrim(tax_id)) BETWEEN 8 AND 32),
  active boolean NOT NULL DEFAULT true,
  verified_at timestamptz,
  verified_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  verification_method text CHECK (
    verification_method IS NULL
    OR verification_method IN (
      'bank_microdeposit',
      'signed_payout_mandate',
      'provider_account_readback'
    )
  ),
  verification_reference text CHECK (
    verification_reference IS NULL
    OR length(btrim(verification_reference)) BETWEEN 4 AND 300
  ),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT partner_payout_country_currency_rail_ck CHECK (
    (care_country = 'BR' AND currency = 'BRL' AND payout_rail IN ('pix', 'bank_transfer'))
    OR (care_country = 'AR' AND currency = 'ARS' AND payout_rail IN ('cbu', 'alias', 'bank_transfer'))
  ),
  CONSTRAINT partner_payout_verification_consistency_ck CHECK (
    (verified_at IS NULL AND verified_by IS NULL AND verification_method IS NULL AND verification_reference IS NULL)
    OR (verified_at IS NOT NULL AND verified_by IS NOT NULL AND verification_method IS NOT NULL AND verification_reference IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS commercial_referral_partner_payout_active_uidx
  ON public.commercial_referral_partner_payout_destinations (referral_partner_id, care_country, currency)
  WHERE active IS TRUE;

ALTER TABLE public.commercial_referral_partner_payout_destinations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.commercial_referral_partner_payout_destinations
  FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.commercial_referral_partner_payout_destinations
  TO service_role;

CREATE OR REPLACE FUNCTION public.upsert_commercial_partner_payout_destination(
  p_partner_code text,
  p_care_country text,
  p_currency text,
  p_payout_rail text,
  p_destination_reference text,
  p_account_holder_name text,
  p_tax_id text,
  p_verification_method text,
  p_verification_reference text,
  p_actor_id uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public', 'pg_temp'
AS $function$
DECLARE
  v_partner_id uuid;
  v_dest_id uuid;
  v_country text := upper(btrim(COALESCE(p_care_country, '')));
  v_currency text := upper(btrim(COALESCE(p_currency, '')));
  v_rail text := lower(btrim(COALESCE(p_payout_rail, '')));
  v_ref text := btrim(COALESCE(p_destination_reference, ''));
  v_holder text := btrim(COALESCE(p_account_holder_name, ''));
  v_tax text := btrim(COALESCE(p_tax_id, ''));
  v_ver_method text := lower(btrim(COALESCE(p_verification_method, '')));
  v_ver_ref text := btrim(COALESCE(p_verification_reference, ''));
BEGIN
  IF p_actor_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE user_id = p_actor_id AND active IS TRUE AND role IN ('admin', 'platform_admin')
  ) THEN
    RAISE EXCEPTION 'active_platform_admin_required_for_partner_payout_destination'
      USING ERRCODE = '42501';
  END IF;

  SELECT id INTO v_partner_id
  FROM public.commercial_referral_partners
  WHERE code = upper(btrim(COALESCE(p_partner_code, '')))
  LIMIT 1;
  IF v_partner_id IS NULL THEN
    RAISE EXCEPTION 'commercial_partner_not_found' USING ERRCODE = '22023';
  END IF;

  IF NOT (
    (v_country = 'BR' AND v_currency = 'BRL' AND v_rail IN ('pix', 'bank_transfer'))
    OR (v_country = 'AR' AND v_currency = 'ARS' AND v_rail IN ('cbu', 'alias', 'bank_transfer'))
  ) THEN
    RAISE EXCEPTION 'partner_payout_country_currency_rail_mismatch' USING ERRCODE = '22023';
  END IF;

  IF length(v_ref) NOT BETWEEN 3 AND 160
     OR length(v_holder) NOT BETWEEN 2 AND 160
     OR length(v_tax) NOT BETWEEN 8 AND 32
     OR v_ver_method NOT IN ('bank_microdeposit', 'signed_payout_mandate', 'provider_account_readback')
     OR length(v_ver_ref) NOT BETWEEN 4 AND 300 THEN
    RAISE EXCEPTION 'partner_payout_destination_payload_invalid' USING ERRCODE = '22023';
  END IF;

  UPDATE public.commercial_referral_partner_payout_destinations
  SET active = false,
      updated_at = now()
  WHERE referral_partner_id = v_partner_id
    AND care_country = v_country
    AND currency = v_currency
    AND active IS TRUE;

  INSERT INTO public.commercial_referral_partner_payout_destinations (
    referral_partner_id,
    care_country,
    currency,
    payout_rail,
    destination_reference,
    account_holder_name,
    tax_id,
    active,
    verified_at,
    verified_by,
    verification_method,
    verification_reference
  ) VALUES (
    v_partner_id,
    v_country,
    v_currency,
    v_rail,
    v_ref,
    v_holder,
    v_tax,
    true,
    now(),
    p_actor_id,
    v_ver_method,
    v_ver_ref
  )
  RETURNING id INTO v_dest_id;

  INSERT INTO public.audit_logs (user_id, action, resource_type, resource_id, metadata)
  VALUES (
    p_actor_id,
    'commercial_partner_payout_destination_verified',
    'commercial_referral_partner_payout_destinations',
    v_dest_id,
    jsonb_build_object(
      'partner_code', upper(btrim(p_partner_code)),
      'care_country', v_country,
      'currency', v_currency,
      'payout_rail', v_rail,
      'verification_method', v_ver_method
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'destination_id', v_dest_id,
    'care_country', v_country,
    'currency', v_currency,
    'payout_rail', v_rail,
    'verified', true
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.upsert_commercial_partner_payout_destination(
  text, text, text, text, text, text, text, text, text, uuid
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_commercial_partner_payout_destination(
  text, text, text, text, text, text, text, text, text, uuid
) TO service_role;

-- ---------------------------------------------------------------------------
-- 3. Align source verification admin check with chk_profiles_role ('admin' / 'platform_admin')
--    and wire verified partner payout destinations into Day 7 reconciliation
-- ---------------------------------------------------------------------------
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
    WHERE user_id = p_verified_by AND active IS TRUE AND role IN ('admin', 'platform_admin')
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

REVOKE ALL ON FUNCTION public.verify_jordan_reconciliation_batch_source(uuid,text,text,uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_jordan_reconciliation_batch_source(uuid,text,text,uuid)
  TO service_role;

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
  v_partner_dest public.commercial_referral_partner_payout_destinations%ROWTYPE;
  v_earning public.doctor_earnings%ROWTYPE;
  v_doctor_payout_cbu text;
  v_doctor_payout_alias text;
  v_doctor_payout_pix_key text;
  v_beneficiary_ref text;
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
      SELECT * INTO v_partner_dest
      FROM public.commercial_referral_partner_payout_destinations d
      WHERE d.referral_partner_id = v_commission.referral_partner_id
        AND d.care_country = v_country
        AND d.currency = v_currency
        AND d.active IS TRUE
        AND d.verified_at IS NOT NULL
      LIMIT 1;

      v_beneficiary_ref := NULLIF(btrim(COALESCE(v_movement.evidence->>'beneficiary_reference', '')), '');
      IF NOT FOUND THEN
        -- Fail closed until a platform_admin verifies a payout destination for this partner/country.
        v_observation := 'partner_payout_destination_not_configured';
      ELSIF v_beneficiary_ref IS NULL THEN
        v_observation := 'partner_beneficiary_reference_missing';
      ELSIF (
        (v_partner_dest.payout_rail IN ('pix', 'alias')
          AND lower(v_beneficiary_ref) = lower(btrim(v_partner_dest.destination_reference)))
        OR
        (v_partner_dest.payout_rail IN ('cbu', 'bank_transfer')
          AND lower(regexp_replace(v_beneficiary_ref, '[[:space:]]', '', 'g'))
              = lower(regexp_replace(btrim(v_partner_dest.destination_reference), '[[:space:]]', '', 'g')))
      ) THEN
        v_valid := true;
      ELSE
        v_observation := 'partner_beneficiary_reference_mismatch';
      END IF;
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

REVOKE ALL ON FUNCTION public.allocate_jordan_reconciliation_movement(
  uuid, text, uuid, bigint, uuid
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.allocate_jordan_reconciliation_movement(
  uuid, text, uuid, bigint, uuid
) TO service_role;

COMMENT ON TABLE public.commercial_referral_partner_payout_destinations IS
  'Private, platform_admin-verified payout destinations for commercial referral partners (AR/BR). Used fail-closed by Day 7 reconciliation.';

COMMIT;
