-- Issue #1234: Single-source consultation credit ledger for approved payments
-- without completed clinical attention, direct Gen-2 queue entry with credit,
-- atomic consumption on dual-session completion, and idempotent reconciliation
-- of historical pending_payment / payment_pending states without live spam.
--
-- Invariants preserved:
--   1. Reuses the existing Gen-2 dispatch engine (pharmacy_dispatch_requests,
--      match_dispatch_doctors, finish_pharmacy_consultation); zero parallel engine.
--   2. Reuses existing payment reconciliation & webhook tables; zero duplicate layer.
--   3. Idempotent credit issuance via UNIQUE (source_domain, source_payment_id).
--   4. Zero phone numbers or clinical notes in credit metadata.
--   5. Zero anon privileges; RLS uses (SELECT auth.uid()); internal triggers
--      and mutation RPCs restricted to service_role.

BEGIN;

CREATE SCHEMA IF NOT EXISTS app_private;

-- ---------------------------------------------------------------------------
-- 1. Canonical consultation credit ledger (single source of truth)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.patient_consultation_credits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
  care_country text NOT NULL CHECK (care_country IN ('AR', 'BR')),
  currency text NOT NULL CHECK (currency IN ('ARS', 'BRL')),
  amount_minor integer NOT NULL CHECK (amount_minor > 0),
  source_domain text NOT NULL CHECK (source_domain IN ('pharmacy_dispatch', 'appointment')),
  source_payment_id uuid NOT NULL,
  source_request_id uuid,
  provider_payment_id text,
  status text NOT NULL DEFAULT 'available'
    CHECK (status IN ('available', 'reserved', 'consumed', 'revoked')),
  reserved_dispatch_request_id uuid REFERENCES public.pharmacy_dispatch_requests(id) ON DELETE SET NULL,
  reserved_at timestamptz,
  consumed_dispatch_request_id uuid REFERENCES public.pharmacy_dispatch_requests(id) ON DELETE SET NULL,
  consumed_appointment_id uuid REFERENCES public.appointments(id) ON DELETE SET NULL,
  consumed_at timestamptz,
  revoked_at timestamptz,
  revoke_reason text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_domain, source_payment_id),
  CONSTRAINT patient_consultation_credits_country_currency_ck
    CHECK ((care_country = 'AR' AND currency = 'ARS') OR (care_country = 'BR' AND currency = 'BRL'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_patient_consultation_credits_reserved_dispatch
  ON public.patient_consultation_credits (reserved_dispatch_request_id)
  WHERE status = 'reserved' AND reserved_dispatch_request_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_patient_consultation_credits_consumed_dispatch
  ON public.patient_consultation_credits (consumed_dispatch_request_id)
  WHERE status = 'consumed' AND consumed_dispatch_request_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_patient_consultation_credits_patient_status
  ON public.patient_consultation_credits (patient_id, status, care_country, created_at ASC);

ALTER TABLE public.patient_consultation_credits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.patient_consultation_credits FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.patient_consultation_credits TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.patient_consultation_credits TO service_role;

DROP POLICY IF EXISTS "patient_consultation_credits_select_scoped"
  ON public.patient_consultation_credits;
CREATE POLICY "patient_consultation_credits_select_scoped"
  ON public.patient_consultation_credits
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.patients p
      WHERE p.id = patient_consultation_credits.patient_id
        AND p.user_id = (SELECT auth.uid())
    )
    OR (
      patient_consultation_credits.reserved_dispatch_request_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.doctors d
        WHERE d.user_id = (SELECT auth.uid())
          AND d.active IS TRUE
          AND (
            EXISTS (
              SELECT 1 FROM public.pharmacy_dispatch_requests r
              WHERE r.id = patient_consultation_credits.reserved_dispatch_request_id
                AND r.assigned_doctor_id = d.id
            )
            OR EXISTS (
              SELECT 1 FROM public.dispatch_offers o
              WHERE o.dispatch_request_id = patient_consultation_credits.reserved_dispatch_request_id
                AND o.doctor_id = d.id
                AND o.status = 'pending'
                AND o.expires_at > now()
            )
          )
      )
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles pr
      WHERE pr.user_id = (SELECT auth.uid())
        AND pr.active IS TRUE
        AND pr.role IN ('admin', 'platform_admin', 'organization_admin')
    )
  );

-- ---------------------------------------------------------------------------
-- 2. Additive funding-source columns on Gen-2 pharmacy_dispatch_requests
-- ---------------------------------------------------------------------------
ALTER TABLE public.pharmacy_dispatch_requests
  ADD COLUMN IF NOT EXISTS payment_funding_source text NOT NULL DEFAULT 'direct_payment',
  ADD COLUMN IF NOT EXISTS credit_id uuid REFERENCES public.patient_consultation_credits(id) ON DELETE SET NULL;

DO $dispatch_funding_constraint$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.pharmacy_dispatch_requests'::regclass
      AND conname = 'pharmacy_dispatch_requests_payment_funding_source_ck'
  ) THEN
    ALTER TABLE public.pharmacy_dispatch_requests
      ADD CONSTRAINT pharmacy_dispatch_requests_payment_funding_source_ck
      CHECK (payment_funding_source IN ('direct_payment', 'consultation_credit'));
  END IF;
END;
$dispatch_funding_constraint$;

CREATE INDEX IF NOT EXISTS idx_pharmacy_dispatch_requests_credit_id
  ON public.pharmacy_dispatch_requests (credit_id)
  WHERE credit_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 3. Private verification helper + service_role credit lifecycle RPCs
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
  );
$function$;

REVOKE ALL ON FUNCTION app_private.has_verified_dispatch_credit(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.has_verified_dispatch_credit(uuid)
  TO service_role;

CREATE OR REPLACE FUNCTION public.grant_consultation_credit_for_unattended_payment(
  p_patient_id uuid,
  p_care_country text,
  p_currency text,
  p_amount_minor integer,
  p_source_domain text,
  p_source_payment_id uuid,
  p_source_request_id uuid DEFAULT NULL,
  p_provider_payment_id text DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_existing public.patient_consultation_credits%ROWTYPE;
  v_created public.patient_consultation_credits%ROWTYPE;
  v_clean_meta jsonb;
BEGIN
  IF p_patient_id IS NULL
     OR p_care_country NOT IN ('AR', 'BR')
     OR (p_care_country = 'AR' AND p_currency IS DISTINCT FROM 'ARS')
     OR (p_care_country = 'BR' AND p_currency IS DISTINCT FROM 'BRL')
     OR p_amount_minor IS NULL OR p_amount_minor <= 0
     OR p_source_domain NOT IN ('pharmacy_dispatch', 'appointment')
     OR p_source_payment_id IS NULL THEN
    RAISE EXCEPTION 'invalid_consultation_credit_grant_arguments' USING ERRCODE = '22023';
  END IF;

  v_clean_meta := COALESCE(p_metadata, '{}'::jsonb)
    - ARRAY['phone', 'patient_phone', 'whatsapp', 'clinical_notes', 'symptom_summary'];

  INSERT INTO public.patient_consultation_credits (
    patient_id, care_country, currency, amount_minor,
    source_domain, source_payment_id, source_request_id, provider_payment_id,
    status, metadata
  ) VALUES (
    p_patient_id, p_care_country, p_currency, p_amount_minor,
    p_source_domain, p_source_payment_id, p_source_request_id,
    NULLIF(pg_catalog.btrim(COALESCE(p_provider_payment_id, '')), ''),
    'available', v_clean_meta
  )
  ON CONFLICT (source_domain, source_payment_id) DO NOTHING
  RETURNING * INTO v_created;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'granted', true,
      'already_exists', false,
      'credit_id', v_created.id,
      'status', v_created.status
    );
  END IF;

  SELECT * INTO v_existing
  FROM public.patient_consultation_credits
  WHERE source_domain = p_source_domain
    AND source_payment_id = p_source_payment_id
  LIMIT 1;

  RETURN jsonb_build_object(
    'granted', false,
    'already_exists', true,
    'credit_id', v_existing.id,
    'status', v_existing.status
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.grant_consultation_credit_for_unattended_payment(
  uuid, text, text, integer, text, uuid, uuid, text, jsonb
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_consultation_credit_for_unattended_payment(
  uuid, text, text, integer, text, uuid, uuid, text, jsonb
) TO service_role;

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
  v_credit public.patient_consultation_credits%ROWTYPE;
  v_dispatch_result jsonb := NULL;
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

  -- Idempotent replay: this dispatch already holds a reserved/consumed credit.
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

  SELECT * INTO v_credit
  FROM public.patient_consultation_credits c
  WHERE c.patient_id = p_patient_id
    AND c.care_country = p_care_country
    AND c.status = 'available'
  ORDER BY c.created_at ASC, c.id ASC
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('reserved', false, 'code', 'NO_AVAILABLE_CREDIT');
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

  -- Reuse the canonical Gen-2 dispatch engine.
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

CREATE OR REPLACE FUNCTION public.consume_patient_consultation_credit(
  p_dispatch_request_id uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_credit public.patient_consultation_credits%ROWTYPE;
BEGIN
  IF p_dispatch_request_id IS NULL THEN
    RAISE EXCEPTION 'dispatch_request_id_required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_credit
  FROM public.patient_consultation_credits
  WHERE consumed_dispatch_request_id = p_dispatch_request_id
    AND status = 'consumed'
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'consumed', true,
      'idempotent', true,
      'credit_id', v_credit.id
    );
  END IF;

  SELECT * INTO v_credit
  FROM public.patient_consultation_credits
  WHERE reserved_dispatch_request_id = p_dispatch_request_id
    AND status = 'reserved'
  ORDER BY reserved_at ASC NULLS LAST, id ASC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('consumed', false, 'code', 'NO_RESERVED_CREDIT');
  END IF;

  UPDATE public.patient_consultation_credits
     SET status = 'consumed',
         consumed_dispatch_request_id = p_dispatch_request_id,
         consumed_at = pg_catalog.now(),
         updated_at = pg_catalog.now()
   WHERE id = v_credit.id
     AND status = 'reserved';

  RETURN jsonb_build_object(
    'consumed', true,
    'idempotent', false,
    'credit_id', v_credit.id
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.consume_patient_consultation_credit(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_patient_consultation_credit(uuid)
  TO service_role;

CREATE OR REPLACE FUNCTION public.release_patient_consultation_credit(
  p_dispatch_request_id uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_credit public.patient_consultation_credits%ROWTYPE;
BEGIN
  IF p_dispatch_request_id IS NULL THEN
    RAISE EXCEPTION 'dispatch_request_id_required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_credit
  FROM public.patient_consultation_credits
  WHERE reserved_dispatch_request_id = p_dispatch_request_id
    AND status = 'reserved'
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('released', false, 'code', 'NO_RESERVED_CREDIT');
  END IF;

  UPDATE public.patient_consultation_credits
     SET status = 'available',
         reserved_dispatch_request_id = NULL,
         reserved_at = NULL,
         updated_at = pg_catalog.now()
   WHERE id = v_credit.id
     AND status = 'reserved';

  RETURN jsonb_build_object(
    'released', true,
    'credit_id', v_credit.id
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.release_patient_consultation_credit(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_patient_consultation_credit(uuid)
  TO service_role;

-- ---------------------------------------------------------------------------
-- 4. Surgical patch on Gen-2 dispatch matcher to accept verified credit
--    alongside verified direct payment (preserving all existing guards & boost)
-- ---------------------------------------------------------------------------
DO $patch_matcher_credit_support$
DECLARE
  v_def text;
  v_old text := 'IF v_config.require_payment_before_dispatch AND NOT EXISTS (';
  v_new_public text := 'IF v_config.require_payment_before_dispatch AND NOT app_private.has_verified_dispatch_credit(p_dispatch_id) AND NOT EXISTS (';
  v_new_private text := 'IF v_config.require_payment_before_dispatch AND NOT app_private.has_verified_dispatch_credit(v_req.id) AND NOT EXISTS (';
BEGIN
  SELECT pg_catalog.pg_get_functiondef('public.match_dispatch_doctors(uuid)'::regprocedure)
    INTO v_def;
  IF position('has_verified_dispatch_credit' IN pg_catalog.lower(v_def)) = 0 THEN
    IF position(v_old IN v_def) = 0 THEN
      RAISE EXCEPTION 'Unexpected payment guard in public.match_dispatch_doctors; refusing unsafe migration';
    END IF;
    EXECUTE pg_catalog.replace(v_def, v_old, v_new_public);
  END IF;

  SELECT pg_catalog.pg_get_functiondef('app_private.match_dispatch_doctors_without_switch(uuid)'::regprocedure)
    INTO v_def;
  IF position('has_verified_dispatch_credit' IN pg_catalog.lower(v_def)) = 0 THEN
    IF position(v_old IN v_def) = 0 THEN
      RAISE EXCEPTION 'Unexpected payment guard in app_private.match_dispatch_doctors_without_switch; refusing unsafe migration';
    END IF;
    EXECUTE pg_catalog.replace(v_def, v_old, v_new_private);
  END IF;
END;
$patch_matcher_credit_support$;

REVOKE ALL ON FUNCTION public.match_dispatch_doctors(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.match_dispatch_doctors(uuid)
  TO service_role;

REVOKE ALL ON FUNCTION app_private.match_dispatch_doctors_without_switch(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.match_dispatch_doctors_without_switch(uuid)
  TO service_role;

-- ---------------------------------------------------------------------------
-- 5. Upgrade activate_paid_pharmacy_dispatch(): historical >15m pending_payment
--    transitions to expired + automatic consultation credit without live spam
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.activate_paid_pharmacy_dispatch()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, pg_temp
AS $function$
DECLARE
  v_request public.pharmacy_dispatch_requests%ROWTYPE;
  v_result jsonb;
  v_is_historical boolean := false;
BEGIN
  IF NEW.status <> 'approved' OR NEW.paid_at IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT *
    INTO v_request
    FROM public.pharmacy_dispatch_requests
   WHERE id = NEW.dispatch_request_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  v_is_historical := COALESCE(v_request.payment_started_at, v_request.created_at)
    < clock_timestamp() - interval '15 minutes';

  IF v_request.status = 'pending_payment' AND v_is_historical THEN
    -- Historical approved payment outside the 15-minute live window:
    -- move out of pending_payment into expired and grant 1 credit idempotently
    -- WITHOUT waking live on-duty doctors.
    UPDATE public.pharmacy_dispatch_requests
       SET status = 'expired',
           dispatch_activation_result = jsonb_build_object(
             'success', true,
             'code', 'HISTORICAL_PAID_DISPATCH_EXPIRED_CREDITED',
             'credited', (v_request.patient_id IS NOT NULL)
           ),
           updated_at = clock_timestamp()
     WHERE id = NEW.dispatch_request_id
       AND status = 'pending_payment';

    IF v_request.patient_id IS NOT NULL AND v_request.care_country IN ('AR', 'BR') THEN
      PERFORM public.grant_consultation_credit_for_unattended_payment(
        v_request.patient_id,
        v_request.care_country,
        NEW.currency,
        NEW.amount_minor,
        'pharmacy_dispatch',
        NEW.id,
        v_request.id,
        NEW.provider_payment_id,
        jsonb_build_object('reason', 'historical_pending_payment_reconciled')
      );
    END IF;
    RETURN NEW;
  ELSIF v_request.status = 'pending_payment' THEN
    UPDATE public.pharmacy_dispatch_requests
       SET status = 'searching',
           search_started_at = COALESCE(search_started_at, clock_timestamp()),
           search_timeout_at = clock_timestamp() + interval '15 minutes',
           updated_at = clock_timestamp()
     WHERE id = NEW.dispatch_request_id
     RETURNING * INTO v_request;
  ELSIF v_request.status = 'searching' THEN
    UPDATE public.pharmacy_dispatch_requests
       SET search_started_at = COALESCE(search_started_at, clock_timestamp()),
           search_timeout_at = COALESCE(search_timeout_at, clock_timestamp() + interval '15 minutes'),
           updated_at = clock_timestamp()
     WHERE id = NEW.dispatch_request_id
     RETURNING * INTO v_request;
  ELSE
    -- Never reopen an expired, matched, cancelled, or in-call request.
    IF v_request.status IN ('expired', 'cancelled') THEN
      IF v_request.patient_id IS NOT NULL AND v_request.care_country IN ('AR', 'BR') THEN
        PERFORM public.grant_consultation_credit_for_unattended_payment(
          v_request.patient_id,
          v_request.care_country,
          NEW.currency,
          NEW.amount_minor,
          'pharmacy_dispatch',
          NEW.id,
          v_request.id,
          NEW.provider_payment_id,
          jsonb_build_object('reason', 'approved_after_unattended_dispatch')
        );
      END IF;
      IF v_request.status = 'expired' THEN
        INSERT INTO public.admin_approval_decisions
          (domain, status, proposed_by, summary, risk_reason, impact_scope, payload)
        VALUES
          ('money', 'PENDING_HUMAN_APPROVAL', 'system',
           'Pago aprobado después del vencimiento de la consulta',
           'El pago se confirmó cuando la solicitud ya no estaba buscando médico',
           'Despacho farmacéutico; crédito acreditado automáticamente al paciente',
           jsonb_build_object(
             'action_type', 'expired_paid_dispatch',
             'dispatch_request_id', NEW.dispatch_request_id,
             'payment_id', NEW.id,
             'mp_payment_id', NEW.provider_payment_id,
             'amount_minor', NEW.amount_minor,
             'currency', NEW.currency
           ))
        ON CONFLICT ((payload->>'dispatch_request_id'))
          WHERE payload->>'action_type' = 'expired_paid_dispatch'
        DO NOTHING;
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  v_result := public.match_dispatch_doctors(NEW.dispatch_request_id);

  UPDATE public.pharmacy_dispatch_requests
     SET dispatch_activation_result = v_result,
         updated_at = clock_timestamp()
   WHERE id = NEW.dispatch_request_id;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.activate_paid_pharmacy_dispatch()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.activate_paid_pharmacy_dispatch()
  TO service_role;

-- ---------------------------------------------------------------------------
-- 6. Upgrade finish_pharmacy_consultation() & doctor earning recognition for
--    credit-funded consultations (consume atomically ONLY on dual-session proof)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.finish_pharmacy_consultation(
  p_doctor_id uuid,
  p_request_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_resolved_doc_id uuid;
  v_target_request_id uuid := p_request_id;
  v_req public.pharmacy_dispatch_requests%ROWTYPE;
  v_call_status text;
  v_both_sessions_ready boolean := false;
BEGIN
  SELECT id INTO v_resolved_doc_id
  FROM public.doctors
  WHERE id = p_doctor_id OR user_id = p_doctor_id
  LIMIT 1;

  IF v_resolved_doc_id IS NULL THEN
    v_resolved_doc_id := p_doctor_id;
  END IF;

  IF auth.role() IS DISTINCT FROM 'service_role'
     AND (auth.uid() IS NULL OR (SELECT user_id FROM public.doctors WHERE id = v_resolved_doc_id) IS DISTINCT FROM auth.uid()) THEN
    RAISE EXCEPTION 'No autorizado para finalizar consulta de este médico' USING ERRCODE = '42501';
  END IF;

  IF v_target_request_id IS NULL THEN
    SELECT current_active_request_id INTO v_target_request_id
    FROM public.doctor_duty_status
    WHERE doctor_id = v_resolved_doc_id;
  END IF;

  IF v_target_request_id IS NOT NULL THEN
    SELECT * INTO v_req
    FROM public.pharmacy_dispatch_requests
    WHERE id = v_target_request_id
    FOR UPDATE;

    IF FOUND AND (
      auth.role() = 'service_role'
      OR v_req.assigned_doctor_id IS NULL
      OR v_req.assigned_doctor_id = v_resolved_doc_id
      OR v_req.assigned_doctor_id = p_doctor_id
    ) THEN
      IF v_req.call_id IS NOT NULL THEN
        SELECT status::text INTO v_call_status
        FROM public.calls
        WHERE id = v_req.call_id;
      END IF;

      v_both_sessions_ready := (
        NULLIF(btrim(COALESCE(v_req.doctor_cf_session_id, '')), '') IS NOT NULL
        AND NULLIF(btrim(COALESCE(v_req.patient_cf_session_id, '')), '') IS NOT NULL
      ) OR (v_call_status = 'connected');

      IF v_both_sessions_ready THEN
        UPDATE public.pharmacy_dispatch_requests
        SET status = 'completed',
            call_ended_at = COALESCE(call_ended_at, NOW())
        WHERE id = v_target_request_id;

        UPDATE public.pharmacy_consultation_requests
        SET status = 'completed',
            completed_at = COALESCE(completed_at, NOW())
        WHERE id = v_target_request_id;

        IF v_req.payment_funding_source = 'consultation_credit' OR v_req.credit_id IS NOT NULL THEN
          PERFORM public.consume_patient_consultation_credit(v_target_request_id);
        END IF;

        IF v_req.call_id IS NOT NULL AND v_call_status IN ('accepted', 'connecting', 'connected') THEN
          UPDATE public.calls
          SET status = 'ended'::public.call_status,
              reason = COALESCE(reason, 'consultation_completed')
          WHERE id = v_req.call_id;
        END IF;
      ELSE
        -- Connection failed before both joined: preserve reserved credit and
        -- requeue without charging again.
        IF v_req.status IN ('matched', 'in_call') THEN
          UPDATE public.pharmacy_dispatch_requests
          SET status = 'searching',
              assigned_doctor_id = NULL,
              matched_at = NULL,
              call_started_at = NULL,
              call_id = NULL,
              doctor_cf_session_id = NULL,
              patient_cf_session_id = NULL,
              search_timeout_at = GREATEST(COALESCE(search_timeout_at, NOW()), NOW() + INTERVAL '15 minutes')
          WHERE id = v_target_request_id;
        END IF;

        IF v_req.call_id IS NOT NULL THEN
          IF v_call_status IN ('requested', 'ringing') THEN
            UPDATE public.calls
            SET status = 'canceled'::public.call_status,
                reason = 'connection_not_established'
            WHERE id = v_req.call_id;
          ELSIF v_call_status IN ('accepted', 'connecting') THEN
            UPDATE public.calls
            SET status = 'ended'::public.call_status,
                reason = 'connection_not_established'
            WHERE id = v_req.call_id;
          END IF;
        END IF;
      END IF;
    END IF;
  END IF;

  UPDATE public.doctor_duty_status
  SET current_active_request_id = NULL,
      updated_at = NOW()
  WHERE doctor_id = v_resolved_doc_id;

  RETURN jsonb_build_object(
    'success', true,
    'completed', v_both_sessions_ready,
    'reason', CASE WHEN v_both_sessions_ready THEN 'consultation_completed' ELSE 'connection_not_established' END,
    'doctor_id', v_resolved_doc_id,
    'request_id', v_target_request_id,
    'message', CASE
      WHEN v_both_sessions_ready THEN 'Guardia liberada y consulta finalizada exitosamente.'
      ELSE 'Conexión no completada con ambos participantes; solicitud conservada sin marcar como completada.'
    END
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.finish_pharmacy_consultation(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finish_pharmacy_consultation(uuid, uuid) TO authenticated, service_role;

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
-- 7. Idempotent triggers: unattended dispatches, unattended appointments,
--    approved appointment pending repair, and refund/chargeback credit revoke
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.reconcile_approved_appointment_pending_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NEW.status = 'approved' AND NEW.appointment_id IS NOT NULL THEN
    IF pg_catalog.current_setting('role', true) NOT IN ('anon', 'authenticated') THEN
      UPDATE public.appointments
         SET status = 'confirmed',
             updated_at = pg_catalog.now()
       WHERE id = NEW.appointment_id
         AND status::text = 'payment_pending';
    END IF;
  ELSIF NEW.status IN ('refunded', 'charged_back') THEN
    UPDATE public.patient_consultation_credits
       SET status = 'revoked',
           revoked_at = pg_catalog.now(),
           revoke_reason = NEW.status,
           updated_at = pg_catalog.now()
     WHERE source_domain = 'appointment'
       AND source_payment_id = NEW.id
       AND status = 'available';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.reconcile_approved_appointment_pending_status()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.reconcile_approved_appointment_pending_status()
  TO service_role;

DROP TRIGGER IF EXISTS trg_reconcile_approved_appointment_pending_status
  ON public.appointment_payments;
CREATE TRIGGER trg_reconcile_approved_appointment_pending_status
AFTER INSERT OR UPDATE OF status ON public.appointment_payments
FOR EACH ROW
EXECUTE FUNCTION app_private.reconcile_approved_appointment_pending_status();

CREATE OR REPLACE FUNCTION app_private.revoke_pharmacy_credit_on_payment_reversal()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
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
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.revoke_pharmacy_credit_on_payment_reversal()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.revoke_pharmacy_credit_on_payment_reversal()
  TO service_role;

DROP TRIGGER IF EXISTS trg_revoke_pharmacy_credit_on_payment_reversal
  ON public.pharmacy_dispatch_payments;
CREATE TRIGGER trg_revoke_pharmacy_credit_on_payment_reversal
AFTER UPDATE OF status ON public.pharmacy_dispatch_payments
FOR EACH ROW
WHEN (NEW.status IN ('refunded', 'charged_back'))
EXECUTE FUNCTION app_private.revoke_pharmacy_credit_on_payment_reversal();

CREATE OR REPLACE FUNCTION app_private.sync_consultation_credit_on_unattended_dispatch()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_payment public.pharmacy_dispatch_payments%ROWTYPE;
BEGIN
  IF NEW.status::text NOT IN ('expired', 'cancelled')
     OR OLD.status::text = NEW.status::text THEN
    RETURN NEW;
  END IF;

  -- If funded by a reserved credit, release it back to available.
  IF NEW.payment_funding_source = 'consultation_credit' OR NEW.credit_id IS NOT NULL THEN
    PERFORM public.release_patient_consultation_credit(NEW.id);
    RETURN NEW;
  END IF;

  -- Otherwise, if an approved payment exists and the patient is known, grant 1 credit idempotently.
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

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.sync_consultation_credit_on_unattended_dispatch()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.sync_consultation_credit_on_unattended_dispatch()
  TO service_role;

DROP TRIGGER IF EXISTS trg_sync_consultation_credit_on_unattended_dispatch
  ON public.pharmacy_dispatch_requests;
CREATE TRIGGER trg_sync_consultation_credit_on_unattended_dispatch
AFTER UPDATE OF status ON public.pharmacy_dispatch_requests
FOR EACH ROW
WHEN (NEW.status::text IN ('expired', 'cancelled'))
EXECUTE FUNCTION app_private.sync_consultation_credit_on_unattended_dispatch();

CREATE OR REPLACE FUNCTION app_private.sync_consultation_credit_on_unattended_appointment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_payment public.appointment_payments%ROWTYPE;
  v_country text;
BEGIN
  IF NEW.status::text NOT IN ('cancelled', 'no_show')
     OR OLD.status::text = NEW.status::text
     OR NEW.patient_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_payment
  FROM public.appointment_payments ap
  WHERE ap.appointment_id = NEW.id
    AND ap.status = 'approved'
  ORDER BY ap.paid_at DESC NULLS LAST, ap.created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  v_country := CASE v_payment.currency
    WHEN 'ARS' THEN 'AR'
    WHEN 'BRL' THEN 'BR'
    ELSE NULL
  END;

  IF v_country IS NOT NULL AND v_payment.gross_amount > 0 THEN
    PERFORM public.grant_consultation_credit_for_unattended_payment(
      NEW.patient_id,
      v_country,
      v_payment.currency,
      v_payment.gross_amount,
      'appointment',
      v_payment.id,
      NEW.id,
      v_payment.provider_payment_id,
      jsonb_build_object('reason', 'appointment_' || NEW.status::text)
    );
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.sync_consultation_credit_on_unattended_appointment()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.sync_consultation_credit_on_unattended_appointment()
  TO service_role;

DROP TRIGGER IF EXISTS trg_sync_consultation_credit_on_unattended_appointment
  ON public.appointments;
CREATE TRIGGER trg_sync_consultation_credit_on_unattended_appointment
AFTER UPDATE OF status ON public.appointments
FOR EACH ROW
WHEN (NEW.status::text IN ('cancelled', 'no_show'))
EXECUTE FUNCTION app_private.sync_consultation_credit_on_unattended_appointment();

-- ---------------------------------------------------------------------------
-- 8. Historical stuck pending_payment / payment_pending reconciliation RPC
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reconcile_stuck_pending_payment_states(
  p_active_window_minutes integer DEFAULT 15
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_window_minutes integer := GREATEST(1, COALESCE(p_active_window_minutes, 15));
  v_cutoff timestamptz := pg_catalog.now() - pg_catalog.make_interval(mins => v_window_minutes);
  v_dispatches_expired integer := 0;
  v_appointments_confirmed integer := 0;
  v_credits_granted integer := 0;
  v_grant jsonb;
  r record;
BEGIN
  -- 1. Historical pharmacy dispatches stuck in pending_payment with approved payment (> window).
  FOR r IN
    SELECT req.id AS request_id, req.patient_id, req.care_country,
           pay.id AS payment_id, pay.currency, pay.amount_minor, pay.provider_payment_id
    FROM public.pharmacy_dispatch_requests req
    JOIN public.pharmacy_dispatch_payments pay
      ON pay.dispatch_request_id = req.id
    WHERE req.status::text = 'pending_payment'
      AND pay.status = 'approved'
      AND pay.paid_at IS NOT NULL
      AND COALESCE(req.payment_started_at, req.created_at) < v_cutoff
    FOR UPDATE OF req SKIP LOCKED
  LOOP
    UPDATE public.pharmacy_dispatch_requests
       SET status = 'expired',
           dispatch_activation_result = jsonb_build_object(
             'success', true,
             'code', 'HISTORICAL_PAID_DISPATCH_EXPIRED_CREDITED',
             'credited', (r.patient_id IS NOT NULL)
           ),
           updated_at = pg_catalog.now()
     WHERE id = r.request_id
       AND status::text = 'pending_payment';

    IF FOUND THEN
      v_dispatches_expired := v_dispatches_expired + 1;
      IF r.patient_id IS NOT NULL AND r.care_country IN ('AR', 'BR') THEN
        v_grant := public.grant_consultation_credit_for_unattended_payment(
          r.patient_id,
          r.care_country,
          r.currency,
          r.amount_minor,
          'pharmacy_dispatch',
          r.payment_id,
          r.request_id,
          r.provider_payment_id,
          jsonb_build_object('reason', 'historical_pending_payment_reconciled')
        );
        IF COALESCE((v_grant->>'granted')::boolean, false) THEN
          v_credits_granted := v_credits_granted + 1;
        END IF;
      END IF;
    END IF;
  END LOOP;

  -- 2. Backfill credits for already expired/cancelled paid pharmacy dispatches.
  FOR r IN
    SELECT req.id AS request_id, req.patient_id, req.care_country,
           pay.id AS payment_id, pay.currency, pay.amount_minor, pay.provider_payment_id,
           req.status::text AS dispatch_status
    FROM public.pharmacy_dispatch_requests req
    JOIN public.pharmacy_dispatch_payments pay
      ON pay.dispatch_request_id = req.id
    WHERE req.status::text IN ('expired', 'cancelled')
      AND req.patient_id IS NOT NULL
      AND req.care_country IN ('AR', 'BR')
      AND pay.status = 'approved'
      AND pay.paid_at IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.patient_consultation_credits c
        WHERE c.source_domain = 'pharmacy_dispatch'
          AND c.source_payment_id = pay.id
      )
  LOOP
    v_grant := public.grant_consultation_credit_for_unattended_payment(
      r.patient_id,
      r.care_country,
      r.currency,
      r.amount_minor,
      'pharmacy_dispatch',
      r.payment_id,
      r.request_id,
      r.provider_payment_id,
      jsonb_build_object('reason', 'backfill_dispatch_' || r.dispatch_status)
    );
    IF COALESCE((v_grant->>'granted')::boolean, false) THEN
      v_credits_granted := v_credits_granted + 1;
    END IF;
  END LOOP;

  -- 3. Repair appointments stuck in payment_pending with approved payment.
  UPDATE public.appointments a
     SET status = 'confirmed',
         updated_at = pg_catalog.now()
    FROM public.appointment_payments ap
   WHERE ap.appointment_id = a.id
     AND ap.status = 'approved'
     AND a.status::text = 'payment_pending';
  GET DIAGNOSTICS v_appointments_confirmed = ROW_COUNT;

  -- 4. Backfill credits for cancelled/no_show paid appointments.
  FOR r IN
    SELECT a.id AS appointment_id, a.patient_id, a.status::text AS appt_status,
           ap.id AS payment_id, ap.currency, ap.gross_amount, ap.provider_payment_id
    FROM public.appointments a
    JOIN public.appointment_payments ap
      ON ap.appointment_id = a.id
    WHERE a.status::text IN ('cancelled', 'no_show')
      AND a.patient_id IS NOT NULL
      AND ap.status = 'approved'
      AND ap.currency IN ('ARS', 'BRL')
      AND ap.gross_amount > 0
      AND NOT EXISTS (
        SELECT 1 FROM public.patient_consultation_credits c
        WHERE c.source_domain = 'appointment'
          AND c.source_payment_id = ap.id
      )
  LOOP
    v_grant := public.grant_consultation_credit_for_unattended_payment(
      r.patient_id,
      CASE r.currency WHEN 'ARS' THEN 'AR' ELSE 'BR' END,
      r.currency,
      r.gross_amount,
      'appointment',
      r.payment_id,
      r.appointment_id,
      r.provider_payment_id,
      jsonb_build_object('reason', 'backfill_appointment_' || r.appt_status)
    );
    IF COALESCE((v_grant->>'granted')::boolean, false) THEN
      v_credits_granted := v_credits_granted + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'active_window_minutes', v_window_minutes,
    'pharmacy_dispatches_expired', v_dispatches_expired,
    'appointments_confirmed', v_appointments_confirmed,
    'credits_granted', v_credits_granted,
    'executed_at', pg_catalog.now()
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.reconcile_stuck_pending_payment_states(integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reconcile_stuck_pending_payment_states(integer)
  TO service_role;

-- ---------------------------------------------------------------------------
-- 9. Extend existing get_payment_reconciliation_report() with credit metrics
--    (preserves all existing fields & contract assertions 100%)
-- ---------------------------------------------------------------------------
DO $extend_reconciliation_report$
DECLARE
  v_def text;
  v_target text := $t$'generated_at', now()$t$;
  v_replacement text := $r$'approved_appointment_stuck_payment_pending', (
      SELECT count(*)::integer
      FROM public.appointments a
      JOIN public.appointment_payments ap ON ap.appointment_id = a.id
      WHERE ap.status = 'approved' AND a.status::text = 'payment_pending'
    ),
    'approved_pharmacy_dispatch_stuck_pending_payment', (
      SELECT count(*)::integer
      FROM public.pharmacy_dispatch_requests r
      JOIN public.pharmacy_dispatch_payments p ON p.dispatch_request_id = r.id
      WHERE p.status = 'approved' AND r.status::text = 'pending_payment'
    ),
    'unattended_paid_without_consultation_credit', (
      (
        SELECT count(*)::integer
        FROM public.pharmacy_dispatch_requests r
        JOIN public.pharmacy_dispatch_payments p ON p.dispatch_request_id = r.id
        WHERE p.status = 'approved'
          AND p.paid_at IS NOT NULL
          AND r.patient_id IS NOT NULL
          AND r.status::text IN ('expired', 'cancelled')
          AND NOT EXISTS (
            SELECT 1 FROM public.patient_consultation_credits c
            WHERE c.source_domain = 'pharmacy_dispatch' AND c.source_payment_id = p.id
          )
      ) + (
        SELECT count(*)::integer
        FROM public.appointments a
        JOIN public.appointment_payments ap ON ap.appointment_id = a.id
        WHERE ap.status = 'approved'
          AND a.patient_id IS NOT NULL
          AND a.status::text IN ('cancelled', 'no_show')
          AND NOT EXISTS (
            SELECT 1 FROM public.patient_consultation_credits c
            WHERE c.source_domain = 'appointment' AND c.source_payment_id = ap.id
          )
      )
    ),
    'generated_at', now()$r$;
BEGIN
  SELECT pg_catalog.pg_get_functiondef('public.get_payment_reconciliation_report(integer)'::regprocedure)
    INTO v_def;
  IF position('approved_appointment_stuck_payment_pending' IN v_def) = 0 THEN
    IF position(v_target IN v_def) = 0 THEN
      RAISE EXCEPTION 'Unexpected get_payment_reconciliation_report return payload; refusing unsafe migration';
    END IF;
    EXECUTE pg_catalog.replace(v_def, v_target, v_replacement);
  END IF;
END;
$extend_reconciliation_report$;

REVOKE ALL ON FUNCTION public.get_payment_reconciliation_report(integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_payment_reconciliation_report(integer)
  TO service_role;

-- ---------------------------------------------------------------------------
-- 10. Idempotent backfill upon migration apply
-- ---------------------------------------------------------------------------
SELECT public.reconcile_stuck_pending_payment_states(15);

COMMENT ON TABLE public.patient_consultation_credits IS
  'Single source of truth for consultation credits granted from approved unattended payments; supports idempotent reserve, atomic consume, release, and refund revocation.';

COMMIT;
