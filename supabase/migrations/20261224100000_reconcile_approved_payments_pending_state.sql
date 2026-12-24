-- Idempotent consultation credits for paid-without-attention consultations & state reconciliation.
--
-- Business rules:
-- 1. NO money refunds: an approved payment without a completed consultation idempotently grants
--    1 consultation credit (2 approved unattended payments => 2 credits, never duplicated).
-- 2. With available credit (>= 1), an authenticated patient enters the immediate-care queue
--    directly (`status = 'searching'`, `payment_funding_source = 'consultation_credit'`) without
--    paying again.
-- 3. Upon consultation completion (`finish_pharmacy_consultation` with both sessions verified),
--    1 reserved credit is consumed atomically and idempotently. When balance reaches 0, the next
--    consultation returns to the normal payment flow (`pending_payment`).
-- 4. Historical approved payments stuck in `pending_payment` (> 15 min) are reconciled out of
--    `pending_payment` to `expired` WITHOUT reactivating live doctor matching, and idempotently
--    mint their corresponding consultation credit(s).
-- 5. Zero phone numbers in schema comments, triggers, RPC payloads, or reconciliation reports.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Patient consultation credits ledger (1 credit = 1 paid consultation)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.patient_consultation_credits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
  care_country text NOT NULL CHECK (care_country IN ('AR', 'BR')),
  currency text NOT NULL CHECK (currency IN ('ARS', 'BRL')),
  amount_minor integer NOT NULL CHECK (amount_minor > 0),
  source_domain text NOT NULL CHECK (source_domain IN ('pharmacy_dispatch', 'appointment')),
  source_payment_id uuid NOT NULL,
  source_entity_id uuid NOT NULL,
  provider_payment_id text,
  idempotency_key text NOT NULL UNIQUE CHECK (length(btrim(idempotency_key)) BETWEEN 8 AND 200),
  status text NOT NULL DEFAULT 'available'
    CHECK (status IN ('available', 'reserved', 'consumed', 'revoked')),
  reserved_dispatch_request_id uuid REFERENCES public.pharmacy_dispatch_requests(id) ON DELETE SET NULL,
  consumed_dispatch_request_id uuid REFERENCES public.pharmacy_dispatch_requests(id) ON DELETE SET NULL,
  consumed_appointment_id uuid REFERENCES public.appointments(id) ON DELETE SET NULL,
  reason text NOT NULL DEFAULT 'paid_without_consultation',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  granted_at timestamptz NOT NULL DEFAULT now(),
  reserved_at timestamptz,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_domain, source_payment_id),
  CONSTRAINT patient_consultation_credits_reserved_requires_dispatch
    CHECK (status <> 'reserved' OR reserved_dispatch_request_id IS NOT NULL),
  CONSTRAINT patient_consultation_credits_consumed_requires_target
    CHECK (
      status <> 'consumed'
      OR (consumed_at IS NOT NULL AND (consumed_dispatch_request_id IS NOT NULL OR consumed_appointment_id IS NOT NULL))
    )
);

CREATE INDEX IF NOT EXISTS idx_patient_consultation_credits_patient_status
  ON public.patient_consultation_credits (patient_id, care_country, status, granted_at ASC);

CREATE UNIQUE INDEX IF NOT EXISTS uq_patient_consultation_credits_reserved_dispatch
  ON public.patient_consultation_credits (reserved_dispatch_request_id)
  WHERE status = 'reserved' AND reserved_dispatch_request_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_patient_consultation_credits_consumed_dispatch
  ON public.patient_consultation_credits (consumed_dispatch_request_id)
  WHERE status = 'consumed' AND consumed_dispatch_request_id IS NOT NULL;

ALTER TABLE public.patient_consultation_credits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.patient_consultation_credits FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.patient_consultation_credits TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.patient_consultation_credits TO service_role;

DROP POLICY IF EXISTS "patient_consultation_credits_select_patient_doctor_or_admin"
  ON public.patient_consultation_credits;
CREATE POLICY "patient_consultation_credits_select_patient_doctor_or_admin"
  ON public.patient_consultation_credits
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.patients p
      WHERE p.id = patient_consultation_credits.patient_id
        AND p.user_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1
      FROM public.doctors d
      JOIN public.pharmacy_dispatch_requests r
        ON r.patient_id = patient_consultation_credits.patient_id
       AND r.care_country = d.care_country
      LEFT JOIN public.dispatch_offers o
        ON o.dispatch_request_id = r.id
       AND o.doctor_id = d.id
       AND o.status = 'pending'
       AND o.expires_at > now()
      WHERE d.user_id = (SELECT auth.uid())
        AND d.active IS TRUE
        AND (r.assigned_doctor_id = d.id OR o.id IS NOT NULL)
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles pr
      WHERE pr.user_id = (SELECT auth.uid())
        AND pr.active IS TRUE
        AND pr.role IN ('admin', 'platform_admin', 'organization_admin')
    )
  );

-- Additive columns on pharmacy_dispatch_requests to link credit-funded queue entries.
ALTER TABLE public.pharmacy_dispatch_requests
  ADD COLUMN IF NOT EXISTS payment_funding_source text NOT NULL DEFAULT 'direct_payment',
  ADD COLUMN IF NOT EXISTS credit_id uuid REFERENCES public.patient_consultation_credits(id) ON DELETE SET NULL;

DO $dispatch_funding_ck$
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
$dispatch_funding_ck$;

-- ---------------------------------------------------------------------------
-- 2. Controlled service_role RPCs for credit lifecycle (grant/reserve/consume/release)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.grant_consultation_credit_for_unattended_payment(
  p_patient_id uuid,
  p_care_country text,
  p_currency text,
  p_amount_minor integer,
  p_source_domain text,
  p_source_payment_id uuid,
  p_source_entity_id uuid,
  p_provider_payment_id text DEFAULT NULL,
  p_reason text DEFAULT 'paid_without_consultation',
  p_metadata jsonb DEFAULT '{}'::jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_country text := upper(btrim(COALESCE(p_care_country, '')));
  v_currency text := upper(btrim(COALESCE(p_currency, '')));
  v_idem text;
  v_credit_id uuid;
  v_inserted boolean := false;
  v_available_count integer := 0;
BEGIN
  IF p_patient_id IS NULL
     OR p_source_payment_id IS NULL
     OR p_source_entity_id IS NULL
     OR p_source_domain NOT IN ('pharmacy_dispatch', 'appointment')
     OR v_country NOT IN ('AR', 'BR')
     OR v_currency NOT IN ('ARS', 'BRL')
     OR p_amount_minor IS NULL
     OR p_amount_minor <= 0 THEN
    RAISE EXCEPTION 'invalid_consultation_credit_arguments' USING ERRCODE = '22023';
  END IF;

  v_idem := 'consultation_credit:' || p_source_domain || ':' || p_source_payment_id::text;

  INSERT INTO public.patient_consultation_credits (
    patient_id, care_country, currency, amount_minor,
    source_domain, source_payment_id, source_entity_id,
    provider_payment_id, idempotency_key, status, reason, metadata
  ) VALUES (
    p_patient_id, v_country, v_currency, p_amount_minor,
    p_source_domain, p_source_payment_id, p_source_entity_id,
    NULLIF(btrim(COALESCE(p_provider_payment_id, '')), ''),
    v_idem, 'available',
    COALESCE(NULLIF(btrim(COALESCE(p_reason, '')), ''), 'paid_without_consultation'),
    COALESCE(p_metadata, '{}'::jsonb)
  )
  ON CONFLICT (source_domain, source_payment_id) DO NOTHING
  RETURNING id INTO v_credit_id;

  IF v_credit_id IS NOT NULL THEN
    v_inserted := true;
  ELSE
    SELECT id INTO v_credit_id
    FROM public.patient_consultation_credits
    WHERE source_domain = p_source_domain
      AND source_payment_id = p_source_payment_id
    LIMIT 1;
  END IF;

  SELECT count(*)::integer INTO v_available_count
  FROM public.patient_consultation_credits
  WHERE patient_id = p_patient_id
    AND status = 'available';

  RETURN jsonb_build_object(
    'success', true,
    'granted', v_inserted,
    'idempotent', NOT v_inserted,
    'credit_id', v_credit_id,
    'available_credits_count', v_available_count
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.grant_consultation_credit_for_unattended_payment(
  uuid, text, text, integer, text, uuid, uuid, text, text, jsonb
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_consultation_credit_for_unattended_payment(
  uuid, text, text, integer, text, uuid, uuid, text, text, jsonb
) TO service_role;

CREATE OR REPLACE FUNCTION public.reserve_patient_consultation_credit(
  p_patient_id uuid,
  p_care_country text,
  p_dispatch_request_id uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_country text := upper(btrim(COALESCE(p_care_country, '')));
  v_existing public.patient_consultation_credits%ROWTYPE;
  v_credit public.patient_consultation_credits%ROWTYPE;
  v_remaining integer := 0;
BEGIN
  IF p_patient_id IS NULL OR p_dispatch_request_id IS NULL OR v_country NOT IN ('AR', 'BR') THEN
    RAISE EXCEPTION 'invalid_credit_reservation_arguments' USING ERRCODE = '22023';
  END IF;

  -- Idempotent replay if this dispatch already reserved or consumed a credit.
  SELECT * INTO v_existing
  FROM public.patient_consultation_credits
  WHERE (reserved_dispatch_request_id = p_dispatch_request_id AND status = 'reserved')
     OR (consumed_dispatch_request_id = p_dispatch_request_id AND status = 'consumed')
  LIMIT 1;

  IF FOUND THEN
    SELECT count(*)::integer INTO v_remaining
    FROM public.patient_consultation_credits
    WHERE patient_id = p_patient_id
      AND care_country = v_country
      AND status = 'available';

    RETURN jsonb_build_object(
      'reserved', true,
      'idempotent', true,
      'credit_id', v_existing.id,
      'status', v_existing.status,
      'remaining_available_credits', v_remaining
    );
  END IF;

  -- Claim the oldest available credit atomically.
  SELECT * INTO v_credit
  FROM public.patient_consultation_credits
  WHERE patient_id = p_patient_id
    AND care_country = v_country
    AND status = 'available'
  ORDER BY granted_at ASC, id ASC
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'reserved', false,
      'idempotent', false,
      'credit_id', NULL,
      'remaining_available_credits', 0
    );
  END IF;

  UPDATE public.patient_consultation_credits
     SET status = 'reserved',
         reserved_dispatch_request_id = p_dispatch_request_id,
         reserved_at = now(),
         updated_at = now()
   WHERE id = v_credit.id
  RETURNING * INTO v_credit;

  UPDATE public.pharmacy_dispatch_requests
     SET credit_id = v_credit.id,
         payment_funding_source = 'consultation_credit',
         status = CASE WHEN status = 'pending_payment' THEN 'searching'::public.dispatch_request_status ELSE status END,
         search_started_at = COALESCE(search_started_at, now()),
         search_timeout_at = COALESCE(search_timeout_at, now() + interval '15 minutes'),
         updated_at = now()
   WHERE id = p_dispatch_request_id
     AND patient_id = p_patient_id;

  SELECT count(*)::integer INTO v_remaining
  FROM public.patient_consultation_credits
  WHERE patient_id = p_patient_id
    AND care_country = v_country
    AND status = 'available';

  RETURN jsonb_build_object(
    'reserved', true,
    'idempotent', false,
    'credit_id', v_credit.id,
    'status', v_credit.status,
    'remaining_available_credits', v_remaining
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.reserve_patient_consultation_credit(uuid, text, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_patient_consultation_credit(uuid, text, uuid)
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
  v_remaining integer := 0;
BEGIN
  IF p_dispatch_request_id IS NULL THEN
    RAISE EXCEPTION 'dispatch_request_id_required' USING ERRCODE = '22023';
  END IF;

  -- Check if already consumed (idempotent).
  SELECT * INTO v_credit
  FROM public.patient_consultation_credits
  WHERE consumed_dispatch_request_id = p_dispatch_request_id
    AND status = 'consumed'
  LIMIT 1;

  IF FOUND THEN
    SELECT count(*)::integer INTO v_remaining
    FROM public.patient_consultation_credits
    WHERE patient_id = v_credit.patient_id
      AND care_country = v_credit.care_country
      AND status = 'available';

    RETURN jsonb_build_object(
      'success', true,
      'consumed', true,
      'idempotent', true,
      'credit_id', v_credit.id,
      'remaining_available_credits', v_remaining
    );
  END IF;

  SELECT * INTO v_credit
  FROM public.patient_consultation_credits
  WHERE reserved_dispatch_request_id = p_dispatch_request_id
    AND status = 'reserved'
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', true,
      'consumed', false,
      'idempotent', true,
      'credit_id', NULL,
      'remaining_available_credits', NULL
    );
  END IF;

  UPDATE public.patient_consultation_credits
     SET status = 'consumed',
         consumed_dispatch_request_id = p_dispatch_request_id,
         consumed_at = now(),
         updated_at = now()
   WHERE id = v_credit.id
  RETURNING * INTO v_credit;

  SELECT count(*)::integer INTO v_remaining
  FROM public.patient_consultation_credits
  WHERE patient_id = v_credit.patient_id
    AND care_country = v_credit.care_country
    AND status = 'available';

  RETURN jsonb_build_object(
    'success', true,
    'consumed', true,
    'idempotent', false,
    'credit_id', v_credit.id,
    'remaining_available_credits', v_remaining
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
  v_remaining integer := 0;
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
    RETURN jsonb_build_object('success', true, 'released', false, 'credit_id', NULL);
  END IF;

  UPDATE public.patient_consultation_credits
     SET status = 'available',
         reserved_dispatch_request_id = NULL,
         reserved_at = NULL,
         updated_at = now()
   WHERE id = v_credit.id
  RETURNING * INTO v_credit;

  SELECT count(*)::integer INTO v_remaining
  FROM public.patient_consultation_credits
  WHERE patient_id = v_credit.patient_id
    AND care_country = v_credit.care_country
    AND status = 'available';

  RETURN jsonb_build_object(
    'success', true,
    'released', true,
    'credit_id', v_credit.id,
    'available_credits_count', v_remaining
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.release_patient_consultation_credit(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_patient_consultation_credit(uuid)
  TO service_role;

-- ---------------------------------------------------------------------------
-- 3. Automatic idempotent credit generation / release triggers (NO money refunds)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.reconcile_approved_appointment_pending_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NEW.status <> 'approved' THEN
    RETURN NEW;
  END IF;

  IF current_user IN ('postgres', 'service_role')
     AND COALESCE(current_setting('role', true), '') NOT IN ('anon', 'authenticated') THEN
    UPDATE public.appointments
       SET status = 'confirmed',
           updated_at = now()
     WHERE id = NEW.appointment_id
       AND status = 'payment_pending'
       AND start_time >= now();
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.reconcile_approved_appointment_pending_status()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_reconcile_approved_appointment_pending_status
  ON public.appointment_payments;
CREATE TRIGGER trg_reconcile_approved_appointment_pending_status
AFTER INSERT OR UPDATE OF status ON public.appointment_payments
FOR EACH ROW
WHEN (NEW.status = 'approved')
EXECUTE FUNCTION app_private.reconcile_approved_appointment_pending_status();

CREATE OR REPLACE FUNCTION app_private.sync_consultation_credit_on_unattended_dispatch()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_payment public.pharmacy_dispatch_payments%ROWTYPE;
BEGIN
  IF NEW.status::text NOT IN ('expired', 'cancelled') THEN
    RETURN NEW;
  END IF;

  -- If this request reserved an existing credit and never completed, release that credit back.
  IF NEW.payment_funding_source = 'consultation_credit' OR NEW.credit_id IS NOT NULL THEN
    PERFORM public.release_patient_consultation_credit(NEW.id);
    RETURN NEW;
  END IF;

  IF NEW.patient_id IS NULL OR NEW.care_country NOT IN ('AR', 'BR') THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_payment
  FROM public.pharmacy_dispatch_payments p
  WHERE p.dispatch_request_id = NEW.id
    AND p.status = 'approved'
  ORDER BY p.paid_at DESC NULLS LAST, p.created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  PERFORM public.grant_consultation_credit_for_unattended_payment(
    NEW.patient_id,
    NEW.care_country,
    v_payment.currency,
    v_payment.amount_minor,
    'pharmacy_dispatch',
    v_payment.id,
    NEW.id,
    v_payment.provider_payment_id,
    'paid_without_consultation',
    jsonb_build_object('dispatch_status', NEW.status::text)
  );

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.sync_consultation_credit_on_unattended_dispatch()
  FROM PUBLIC, anon, authenticated, service_role;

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
  IF NEW.status NOT IN ('cancelled', 'no_show') OR NEW.patient_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_payment
  FROM public.appointment_payments ap
  WHERE ap.appointment_id = NEW.id
    AND ap.status = 'approved'
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  SELECT p.care_country INTO v_country
  FROM public.patients p
  WHERE p.id = NEW.patient_id;

  IF v_country NOT IN ('AR', 'BR') THEN
    v_country := CASE WHEN upper(v_payment.currency) = 'BRL' THEN 'BR' ELSE 'AR' END;
  END IF;

  PERFORM public.grant_consultation_credit_for_unattended_payment(
    NEW.patient_id,
    v_country,
    v_payment.currency,
    v_payment.gross_amount,
    'appointment',
    v_payment.id,
    NEW.id,
    v_payment.provider_payment_id,
    'paid_without_consultation',
    jsonb_build_object('appointment_status', NEW.status)
  );

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.sync_consultation_credit_on_unattended_appointment()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_sync_consultation_credit_on_unattended_appointment
  ON public.appointments;
CREATE TRIGGER trg_sync_consultation_credit_on_unattended_appointment
AFTER UPDATE OF status ON public.appointments
FOR EACH ROW
WHEN (NEW.status IN ('cancelled', 'no_show'))
EXECUTE FUNCTION app_private.sync_consultation_credit_on_unattended_appointment();

-- ---------------------------------------------------------------------------
-- 4. Harden activate_paid_pharmacy_dispatch() (historical -> expired + credit, no live match)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.activate_paid_pharmacy_dispatch()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, pg_temp
AS $function$
DECLARE
  v_request public.pharmacy_dispatch_requests%ROWTYPE;
  v_effective_paid_at timestamptz;
  v_reference_time timestamptz;
  v_result jsonb;
BEGIN
  IF NEW.status <> 'approved' THEN
    RETURN NEW;
  END IF;

  v_effective_paid_at := COALESCE(NEW.paid_at, NEW.updated_at, NEW.created_at, clock_timestamp());

  SELECT *
    INTO v_request
    FROM public.pharmacy_dispatch_requests
   WHERE id = NEW.dispatch_request_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  IF v_request.status = 'pending_payment' THEN
    v_reference_time := COALESCE(NEW.paid_at, v_request.payment_started_at, v_request.created_at, v_effective_paid_at);

    -- Historical approved payment outside the 15-minute live dispatch window:
    -- move out of pending_payment safely WITHOUT triggering live doctor matching,
    -- and idempotently credit 1 consultation to the patient (no refund).
    IF v_reference_time < clock_timestamp() - interval '15 minutes' THEN
      v_result := jsonb_build_object(
        'success', false,
        'code', 'HISTORICAL_PAID_DISPATCH_EXPIRED_CREDITED',
        'reconciled_from', 'pending_payment',
        'payment_id', NEW.id,
        'mp_payment_id', NEW.provider_payment_id,
        'reconciled_at', clock_timestamp()
      );

      UPDATE public.pharmacy_dispatch_requests
         SET status = 'expired',
             dispatch_activation_result = v_result,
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
          'paid_without_consultation',
          jsonb_build_object('reconciled_from', 'pending_payment')
        );
      END IF;

      RETURN NEW;
    END IF;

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
    -- Never silently reopen an expired, matched, cancelled, completed, or in-call request.
    IF v_request.status IN ('expired', 'cancelled')
       AND v_request.patient_id IS NOT NULL
       AND v_request.care_country IN ('AR', 'BR')
       AND v_request.payment_funding_source <> 'consultation_credit' THEN
      PERFORM public.grant_consultation_credit_for_unattended_payment(
        v_request.patient_id,
        v_request.care_country,
        NEW.currency,
        NEW.amount_minor,
        'pharmacy_dispatch',
        NEW.id,
        v_request.id,
        NEW.provider_payment_id,
        'paid_without_consultation',
        jsonb_build_object('late_approval_request_status', v_request.status::text)
      );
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

DROP TRIGGER IF EXISTS trg_activate_paid_pharmacy_dispatch
  ON public.pharmacy_dispatch_payments;
CREATE TRIGGER trg_activate_paid_pharmacy_dispatch
AFTER INSERT OR UPDATE OF status, paid_at ON public.pharmacy_dispatch_payments
FOR EACH ROW
WHEN (NEW.status = 'approved')
EXECUTE FUNCTION public.activate_paid_pharmacy_dispatch();

REVOKE ALL ON FUNCTION public.activate_paid_pharmacy_dispatch()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.activate_paid_pharmacy_dispatch()
  TO service_role;

-- ---------------------------------------------------------------------------
-- 5. Atomic credit consumption in finish_pharmacy_consultation()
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
  v_credit_result jsonb := NULL;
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
        -- Atomically and idempotently consume the reserved consultation credit FIRST
        -- (same transaction) before marking the request 'completed'.
        v_credit_result := public.consume_patient_consultation_credit(v_target_request_id);

        UPDATE public.pharmacy_dispatch_requests
        SET status = 'completed',
            call_ended_at = COALESCE(call_ended_at, NOW())
        WHERE id = v_target_request_id;

        UPDATE public.pharmacy_consultation_requests
        SET status = 'completed',
            completed_at = COALESCE(completed_at, NOW())
        WHERE id = v_target_request_id;

        IF v_req.call_id IS NOT NULL AND v_call_status IN ('accepted', 'connecting', 'connected') THEN
          UPDATE public.calls
          SET status = 'ended'::public.call_status,
              reason = COALESCE(reason, 'consultation_completed')
          WHERE id = v_req.call_id;
        END IF;
      ELSE
        -- Connection never completed with both participants: do NOT consume credit
        -- and do NOT burn the paid request as 'completed'.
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
    'credit_consumed', COALESCE((v_credit_result->>'consumed')::boolean, false),
    'remaining_available_credits', v_credit_result->'remaining_available_credits',
    'message', CASE
      WHEN v_both_sessions_ready THEN 'Guardia liberada y consulta finalizada exitosamente.'
      ELSE 'Conexión no completada con ambos participantes; solicitud conservada sin marcar como completada.'
    END
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.finish_pharmacy_consultation(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finish_pharmacy_consultation(uuid, uuid) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 6. Idempotent reconciliation & credit backfill RPC (service_role only)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reconcile_stuck_pending_payment_states(
  p_active_window_minutes integer DEFAULT 15
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_window_mins integer := GREATEST(1, LEAST(COALESCE(p_active_window_minutes, 15), 1440));
  v_reconciled_appointments integer := 0;
  v_reconciled_pharmacy_historical integer := 0;
  v_reconciled_pharmacy_live integer := 0;
  v_credits_granted integer := 0;
  v_row record;
  v_match_result jsonb;
  v_credit_res jsonb;
BEGIN
  -- 6a. Appointments stuck in payment_pending despite an approved payment -> confirmed.
  -- Suppress historical email/WhatsApp confirmation notices for past appointments.
  UPDATE public.appointments a
     SET status = 'confirmed',
         updated_at = now()
   WHERE a.status = 'payment_pending'
     AND a.start_time >= now()
     AND EXISTS (
       SELECT 1
       FROM public.appointment_payments ap
       WHERE ap.appointment_id = a.id
         AND ap.status = 'approved'
     );
  GET DIAGNOSTICS v_reconciled_appointments = ROW_COUNT;

  PERFORM set_config('autamedica.suppress_historical_confirmation_notice', 'on', true);
  UPDATE public.appointments a
     SET status = 'confirmed',
         updated_at = now()
   WHERE a.status = 'payment_pending'
     AND a.start_time < now()
     AND EXISTS (
       SELECT 1
       FROM public.appointment_payments ap
       WHERE ap.appointment_id = a.id
         AND ap.status = 'approved'
     );
  PERFORM set_config('autamedica.suppress_historical_confirmation_notice', 'off', true);

  -- 6b. Pharmacy dispatch requests stuck in pending_payment despite an approved payment.
  FOR v_row IN
    SELECT
      r.id AS dispatch_request_id,
      r.patient_id,
      r.care_country,
      r.created_at AS request_created_at,
      r.payment_started_at,
      p.id AS payment_id,
      p.provider_payment_id,
      p.amount_minor,
      p.currency,
      p.paid_at,
      p.created_at AS payment_created_at
    FROM public.pharmacy_dispatch_requests r
    JOIN public.pharmacy_dispatch_payments p
      ON p.dispatch_request_id = r.id
    WHERE r.status = 'pending_payment'
      AND p.status = 'approved'
    FOR UPDATE OF r SKIP LOCKED
  LOOP
    IF COALESCE(v_row.paid_at, v_row.payment_started_at, v_row.request_created_at, v_row.payment_created_at)
       < now() - make_interval(mins => v_window_mins) THEN
      -- Historical approved payment: move out of pending_payment without live matching
      -- and grant 1 consultation credit idempotently (NO money refund).
      UPDATE public.pharmacy_dispatch_requests
         SET status = 'expired',
             dispatch_activation_result = jsonb_build_object(
               'success', false,
               'code', 'HISTORICAL_PAID_DISPATCH_EXPIRED_CREDITED',
               'reconciled_from', 'pending_payment',
               'payment_id', v_row.payment_id,
               'mp_payment_id', v_row.provider_payment_id,
               'reconciled_at', now()
             ),
             updated_at = now()
       WHERE id = v_row.dispatch_request_id
         AND status = 'pending_payment';

      IF FOUND THEN
        v_reconciled_pharmacy_historical := v_reconciled_pharmacy_historical + 1;

        IF v_row.patient_id IS NOT NULL AND v_row.care_country IN ('AR', 'BR') THEN
          v_credit_res := public.grant_consultation_credit_for_unattended_payment(
            v_row.patient_id,
            v_row.care_country,
            v_row.currency,
            v_row.amount_minor,
            'pharmacy_dispatch',
            v_row.payment_id,
            v_row.dispatch_request_id,
            v_row.provider_payment_id,
            'paid_without_consultation',
            jsonb_build_object('reconciled_from', 'pending_payment')
          );
          IF COALESCE((v_credit_res->>'granted')::boolean, false) THEN
            v_credits_granted := v_credits_granted + 1;
          END IF;
        END IF;
      END IF;
    ELSE
      UPDATE public.pharmacy_dispatch_requests
         SET status = 'searching',
             search_started_at = COALESCE(search_started_at, now()),
             search_timeout_at = COALESCE(search_timeout_at, now() + interval '15 minutes'),
             updated_at = now()
       WHERE id = v_row.dispatch_request_id
         AND status = 'pending_payment';

      IF FOUND THEN
        v_match_result := public.match_dispatch_doctors(v_row.dispatch_request_id);
        UPDATE public.pharmacy_dispatch_requests
           SET dispatch_activation_result = v_match_result,
               updated_at = now()
         WHERE id = v_row.dispatch_request_id;
        v_reconciled_pharmacy_live := v_reconciled_pharmacy_live + 1;
      END IF;
    END IF;
  END LOOP;

  -- 6c. Idempotent credit backfill for any already-expired/cancelled paid pharmacy requests.
  FOR v_row IN
    SELECT
      r.id AS dispatch_request_id,
      r.patient_id,
      r.care_country,
      r.status::text AS request_status,
      p.id AS payment_id,
      p.provider_payment_id,
      p.amount_minor,
      p.currency
    FROM public.pharmacy_dispatch_requests r
    JOIN public.pharmacy_dispatch_payments p
      ON p.dispatch_request_id = r.id
    WHERE r.status::text IN ('expired', 'cancelled')
      AND r.patient_id IS NOT NULL
      AND r.care_country IN ('AR', 'BR')
      AND r.payment_funding_source <> 'consultation_credit'
      AND p.status = 'approved'
      AND NOT EXISTS (
        SELECT 1 FROM public.patient_consultation_credits c
        WHERE c.source_domain = 'pharmacy_dispatch'
          AND c.source_payment_id = p.id
      )
  LOOP
    v_credit_res := public.grant_consultation_credit_for_unattended_payment(
      v_row.patient_id,
      v_row.care_country,
      v_row.currency,
      v_row.amount_minor,
      'pharmacy_dispatch',
      v_row.payment_id,
      v_row.dispatch_request_id,
      v_row.provider_payment_id,
      'paid_without_consultation',
      jsonb_build_object('backfill_from_status', v_row.request_status)
    );
    IF COALESCE((v_credit_res->>'granted')::boolean, false) THEN
      v_credits_granted := v_credits_granted + 1;
    END IF;
  END LOOP;

  -- 6d. Idempotent credit backfill for any cancelled/no_show paid appointments.
  FOR v_row IN
    SELECT
      a.id AS appointment_id,
      a.patient_id,
      a.status AS appointment_status,
      COALESCE(
        NULLIF(upper(btrim(COALESCE(pt.care_country, ''))), ''),
        CASE WHEN upper(ap.currency) = 'BRL' THEN 'BR' ELSE 'AR' END
      ) AS care_country,
      ap.id AS payment_id,
      ap.provider_payment_id,
      ap.gross_amount,
      ap.currency
    FROM public.appointments a
    JOIN public.appointment_payments ap
      ON ap.appointment_id = a.id
    LEFT JOIN public.patients pt
      ON pt.id = a.patient_id
    WHERE a.status IN ('cancelled', 'no_show')
      AND a.patient_id IS NOT NULL
      AND ap.status = 'approved'
      AND NOT EXISTS (
        SELECT 1 FROM public.patient_consultation_credits c
        WHERE c.source_domain = 'appointment'
          AND c.source_payment_id = ap.id
      )
  LOOP
    IF v_row.care_country IN ('AR', 'BR') THEN
      v_credit_res := public.grant_consultation_credit_for_unattended_payment(
        v_row.patient_id,
        v_row.care_country,
        v_row.currency,
        v_row.gross_amount,
        'appointment',
        v_row.payment_id,
        v_row.appointment_id,
        v_row.provider_payment_id,
        'paid_without_consultation',
        jsonb_build_object('backfill_from_status', v_row.appointment_status)
      );
      IF COALESCE((v_credit_res->>'granted')::boolean, false) THEN
        v_credits_granted := v_credits_granted + 1;
      END IF;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'reconciled_appointments_count', v_reconciled_appointments,
    'reconciled_pharmacy_historical_count', v_reconciled_pharmacy_historical,
    'reconciled_pharmacy_live_count', v_reconciled_pharmacy_live,
    'credits_granted_count', v_credits_granted,
    'active_window_minutes', v_window_mins,
    'executed_at', now()
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.reconcile_stuck_pending_payment_states(integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reconcile_stuck_pending_payment_states(integer)
  TO service_role;

-- Run idempotent reconciliation and credit backfill on migration apply.
DO $reconcile_backfill$
BEGIN
  PERFORM public.reconcile_stuck_pending_payment_states(15);
END;
$reconcile_backfill$;

-- ---------------------------------------------------------------------------
-- 7. Extend PII-free reconciliation report with stuck pending_payment & credit checks
-- ---------------------------------------------------------------------------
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

  SELECT count(*)::integer INTO v_confirmed_without_settlement
  FROM public.appointment_payments ap
  WHERE ap.status IN ('approved', 'partially_refunded', 'refunded', 'charged_back')
    AND NOT EXISTS (
      SELECT 1 FROM public.payment_settlements ps
      WHERE ps.payment_domain = 'appointment'
        AND ps.payment_id = ap.id
    );

  SELECT count(*)::integer INTO v_overdue_unsettled
  FROM public.appointment_payments ap
  JOIN public.payment_settlements ps
    ON ps.payment_domain = 'appointment' AND ps.payment_id = ap.id
  WHERE ap.status = 'approved'
    AND COALESCE(ap.confirmed_at, ap.paid_at, ap.created_at) < now() - make_interval(hours => v_sla_hours)
    AND ps.status IN ('pending', 'processing', 'failed');

  SELECT COALESCE(sum(duplicate_count), 0)::integer
    INTO v_duplicates_prevented
  FROM public.payment_webhook_events;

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

  WITH div_rows AS (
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

    SELECT jsonb_build_object(
      'code', 'approved_appointment_stuck_payment_pending',
      'payment_domain', 'appointment',
      'payment_id', ap.id,
      'currency', ap.currency,
      'expected_cents', ap.gross_amount,
      'actual_cents', ap.gross_amount
    ) AS item
    FROM public.appointment_payments ap
    JOIN public.appointments a ON a.id = ap.appointment_id
    WHERE ap.status = 'approved'
      AND a.status = 'payment_pending'

    UNION ALL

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

    SELECT jsonb_build_object(
      'code', 'approved_pharmacy_dispatch_stuck_pending_payment',
      'payment_domain', 'pharmacy_dispatch',
      'payment_id', pp.id,
      'currency', pp.currency,
      'expected_cents', pp.amount_minor,
      'actual_cents', pp.amount_minor
    ) AS item
    FROM public.pharmacy_dispatch_payments pp
    JOIN public.pharmacy_dispatch_requests pr ON pr.id = pp.dispatch_request_id
    WHERE pp.status = 'approved'
      AND pr.status = 'pending_payment'

    UNION ALL

    SELECT jsonb_build_object(
      'code', 'unattended_paid_without_consultation_credit',
      'payment_domain', 'pharmacy_dispatch',
      'payment_id', pp.id,
      'currency', pp.currency,
      'expected_cents', pp.amount_minor,
      'actual_cents', 0
    ) AS item
    FROM public.pharmacy_dispatch_payments pp
    JOIN public.pharmacy_dispatch_requests pr ON pr.id = pp.dispatch_request_id
    WHERE pp.status = 'approved'
      AND pr.patient_id IS NOT NULL
      AND pr.status::text IN ('expired', 'cancelled')
      AND pr.payment_funding_source <> 'consultation_credit'
      AND NOT EXISTS (
        SELECT 1 FROM public.patient_consultation_credits c
        WHERE c.source_domain = 'pharmacy_dispatch'
          AND c.source_payment_id = pp.id
      )

    UNION ALL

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

COMMENT ON TABLE public.patient_consultation_credits IS
  'Idempotent consultation credits granted for approved payments without a completed consultation (1 approved unattended payment = 1 credit; no money refund).';

-- ---------------------------------------------------------------------------
-- 8. Surgical patch: allow reserved consultation credits in existing matcher,
--    doctor earning recognition, and suppress historical appointment notices.
-- ---------------------------------------------------------------------------
DO $patch_matcher_for_credit$
DECLARE
  v_definition text;
  v_old text := $old$    AND (
        (pay.provider='mercadopago' AND pay.provider_payment_id ~ '^[0-9]{1,20}$')
        OR (left(COALESCE(pay.provider_payment_id,''),16)='MANUAL_OVERRIDE_'
            AND NULLIF(pay.metadata->>'manual_override_by','') IS NOT NULL)
      )
  ) THEN
    RETURN jsonb_build_object('success',false,'code','COUNTRY_PAYMENT_REQUIRED');
  END IF;$old$;
  v_new text := $new$    AND (
        (pay.provider='mercadopago' AND pay.provider_payment_id ~ '^[0-9]{1,20}$')
        OR (left(COALESCE(pay.provider_payment_id,''),16)='MANUAL_OVERRIDE_'
            AND NULLIF(pay.metadata->>'manual_override_by','') IS NOT NULL)
      )
  ) AND NOT (
    v_req.payment_funding_source='consultation_credit'
    AND v_req.credit_id IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.patient_consultation_credits cc
      WHERE cc.id=v_req.credit_id
        AND cc.patient_id=v_req.patient_id
        AND cc.care_country=v_req.care_country
        AND cc.currency=v_req.currency
        AND cc.status='reserved'
        AND cc.reserved_dispatch_request_id=v_req.id
    )
  ) THEN
    RETURN jsonb_build_object('success',false,'code','COUNTRY_PAYMENT_REQUIRED');
  END IF;$new$;
BEGIN
  SELECT pg_catalog.pg_get_functiondef(
    'app_private.match_dispatch_doctors_without_switch(uuid)'::regprocedure
  ) INTO v_definition;

  IF position('patient_consultation_credits' IN pg_catalog.lower(v_definition)) > 0 THEN
    NULL; -- Idempotent replay.
  ELSIF position(v_old IN v_definition) > 0 THEN
    v_definition := pg_catalog.replace(v_definition, v_old, v_new);
    EXECUTE v_definition;
  ELSE
    RAISE EXCEPTION 'Unexpected matcher payment guard; refusing unsafe credit patch';
  END IF;
END;
$patch_matcher_for_credit$;

REVOKE ALL ON FUNCTION app_private.match_dispatch_doctors_without_switch(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.match_dispatch_doctors_without_switch(uuid)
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

  IF v_payment_provenance IS NULL
     AND NEW.payment_funding_source = 'consultation_credit'
     AND NEW.credit_id IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM public.patient_consultation_credits cc
       WHERE cc.id = NEW.credit_id
         AND cc.patient_id = NEW.patient_id
         AND cc.care_country = NEW.care_country
         AND cc.currency = v_config.currency
         AND cc.status = 'consumed'
         AND cc.consumed_dispatch_request_id = NEW.id
     ) THEN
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
      'pricing_config_country', v_config.country_code
    ),
    now(), now()
  )
  ON CONFLICT (dispatch_request_id) WHERE dispatch_request_id IS NOT NULL
  DO NOTHING;

  RETURN NEW;
END;
$function$;

DO $patch_confirmed_notice_guard$
DECLARE
  v_definition text;
  v_marker text := $old$  if tg_op = 'UPDATE' and coalesce(old.status, '') = 'confirmed' then
    return new;
  end if;$old$;
  v_replacement text := $new$  if tg_op = 'UPDATE' and coalesce(old.status, '') = 'confirmed' then
    return new;
  end if;

  if current_setting('autamedica.suppress_historical_confirmation_notice', true) = 'on' then
    return new;
  end if;$new$;
BEGIN
  SELECT pg_catalog.pg_get_functiondef(
    'growth_os.enqueue_doctor_confirmed_appointment()'::regprocedure
  ) INTO v_definition;

  IF position('suppress_historical_confirmation_notice' IN v_definition) > 0 THEN
    NULL; -- Idempotent replay.
  ELSIF position(v_marker IN v_definition) > 0 THEN
    v_definition := pg_catalog.replace(v_definition, v_marker, v_replacement);
    EXECUTE v_definition;
  END IF;
END;
$patch_confirmed_notice_guard$;

-- ---------------------------------------------------------------------------
-- 9. Read-only aggregate waiting-queue RPC (zero PII, zero phone numbers)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_waiting_queue_aggregate_digest(
  p_care_country text,
  p_max_age_minutes integer DEFAULT 1440
) RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $agg$
DECLARE
  v_country text := upper(btrim(COALESCE(p_care_country, '')));
  v_currency text;
  v_max_age integer := GREATEST(15, LEAST(COALESCE(p_max_age_minutes, 1440), 10080));
  v_cutoff timestamptz := pg_catalog.now() - make_interval(mins => v_max_age);
  v_waiting integer := 0;
  v_credited integer := 0;
  v_paid integer := 0;
  v_total_minor bigint := 0;
  v_oldest timestamptz;
BEGIN
  IF v_country NOT IN ('AR', 'BR') THEN
    RAISE EXCEPTION 'invalid_care_country' USING ERRCODE = '22023';
  END IF;

  v_currency := CASE WHEN v_country = 'BR' THEN 'BRL' ELSE 'ARS' END;

  SELECT
    COUNT(*)::integer,
    COUNT(*) FILTER (WHERE r.payment_funding_source = 'consultation_credit')::integer,
    COUNT(*) FILTER (WHERE r.payment_funding_source <> 'consultation_credit')::integer,
    COALESCE(SUM(
      CASE
        WHEN r.payment_funding_source = 'consultation_credit' THEN COALESCE(c.amount_minor, r.price_minor, 0)
        ELSE COALESCE(p.amount_minor, r.price_minor, 0)
      END
    ), 0)::bigint,
    MIN(COALESCE(r.search_started_at, r.created_at))
  INTO v_waiting, v_credited, v_paid, v_total_minor, v_oldest
  FROM public.pharmacy_dispatch_requests r
  LEFT JOIN public.patient_consultation_credits c
    ON c.id = r.credit_id
  LEFT JOIN public.pharmacy_dispatch_payments p
    ON p.dispatch_request_id = r.id
   AND p.status = 'approved'
  WHERE r.care_country = v_country
    AND r.status = 'searching'
    AND COALESCE(r.search_started_at, r.created_at) >= v_cutoff
    AND (
      r.payment_funding_source = 'consultation_credit'
      OR p.id IS NOT NULL
    );

  RETURN jsonb_build_object(
    'care_country', v_country,
    'currency', v_currency,
    'waiting_count', COALESCE(v_waiting, 0),
    'credited_waiting_count', COALESCE(v_credited, 0),
    'paid_waiting_count', COALESCE(v_paid, 0),
    'total_accumulated_minor', COALESCE(v_total_minor, 0),
    'oldest_waiting_at', v_oldest,
    'max_age_minutes', v_max_age,
    'computed_at', pg_catalog.now()
  );
END;
$agg$;

REVOKE ALL ON FUNCTION public.get_waiting_queue_aggregate_digest(text, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_waiting_queue_aggregate_digest(text, integer)
  TO service_role;

COMMIT;
