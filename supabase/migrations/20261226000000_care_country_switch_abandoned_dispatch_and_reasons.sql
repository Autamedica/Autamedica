-- Issue #1277: Abandoned pending_payment pharmacy dispatches must not block
-- patient care-country switches forever, and set_my_care_country must report
-- distinct blocking causes so Web and Android can show localized, actionable copy.
-- Never delete dispatch rows, payment records, wallet balances, or credits.
BEGIN;

CREATE OR REPLACE FUNCTION public.set_my_care_country(p_country text, p_expected_country text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor uuid := auth.uid();
  patient uuid;
  previous text;
  confirmed text;
  previous_switch text;
BEGIN
  IF actor IS NULL OR auth.role() IS DISTINCT FROM 'authenticated' THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;
  IF p_country IS NULL OR p_country NOT IN ('AR', 'BR')
     OR (p_expected_country IS NOT NULL AND p_expected_country NOT IN ('AR', 'BR')) THEN
    RAISE EXCEPTION 'care_country_invalid' USING ERRCODE = '22023';
  END IF;

  SELECT p.id, p.care_country INTO STRICT patient, previous
    FROM public.patients p
    JOIN public.profiles pr ON pr.user_id = p.user_id
   WHERE p.user_id = actor
     AND p.active IS TRUE
     AND pr.active IS TRUE
     AND pr.deleted_at IS NULL
     AND pr.role = 'patient'
   FOR UPDATE OF p;

  IF previous IS DISTINCT FROM p_expected_country THEN
    RAISE EXCEPTION 'care_country_changed' USING ERRCODE = '40001';
  END IF;
  IF previous = p_country THEN
    RETURN previous;
  END IF;

  IF previous IS NOT NULL THEN
    -- Safely expire abandoned unpaid pending_payment dispatches past the 15-minute
    -- live checkout window. History, payment rows, wallets, and credits stay intact.
    -- If a delayed webhook later approves one of these payments, activate_paid_pharmacy_dispatch()
    -- automatically grants a consultation credit in the original market currency.
    UPDATE public.pharmacy_dispatch_requests r
       SET status = 'expired',
           dispatch_activation_result = COALESCE(
             r.dispatch_activation_result,
             jsonb_build_object(
               'success', false,
               'code', 'ABANDONED_PENDING_PAYMENT_EXPIRED',
               'reason', 'expired_before_care_country_switch'
             )
           ),
           updated_at = pg_catalog.now()
     WHERE r.patient_id = patient
       AND r.status = 'pending_payment'
       AND COALESCE(r.payment_started_at, r.created_at) < pg_catalog.now() - interval '15 minutes'
       AND NOT EXISTS (
         SELECT 1
           FROM public.pharmacy_dispatch_payments pay
          WHERE pay.dispatch_request_id = r.id
            AND pay.status = 'approved'
       );

    -- Keep live visits and active checkouts in the market where they began,
    -- reporting each blocking cause distinctly for localized UI guidance.
    IF EXISTS (
      SELECT 1
        FROM public.appointments a
       WHERE a.patient_id = patient
         AND a.deleted_at IS NULL
         AND a.status = 'in_progress'
    ) THEN
      RAISE EXCEPTION 'care_country_appointment_in_progress'
        USING ERRCODE = '55000', DETAIL = 'appointment_in_progress';
    END IF;

    IF EXISTS (
      SELECT 1
        FROM public.pharmacy_dispatch_requests r
       WHERE r.patient_id = patient
         AND r.status IN ('searching', 'matched', 'in_call')
    ) THEN
      RAISE EXCEPTION 'care_country_visit_active'
        USING ERRCODE = '55000', DETAIL = 'active_dispatch_live';
    END IF;

    IF EXISTS (
      SELECT 1
        FROM public.appointment_payments pay
       WHERE pay.patient_id = patient
         AND pay.status = 'pending'
         AND pay.checkout_url IS NOT NULL
         AND EXISTS (
           SELECT 1
             FROM public.appointments a
            WHERE a.id = pay.appointment_id
              AND a.deleted_at IS NULL
              AND a.status = 'payment_pending'
              AND a.start_time > pg_catalog.now()
         )
    ) THEN
      RAISE EXCEPTION 'care_country_appointment_payment_pending'
        USING ERRCODE = '55000', DETAIL = 'pending_appointment_payment';
    END IF;

    IF EXISTS (
      SELECT 1
        FROM public.pharmacy_dispatch_requests r
       WHERE r.patient_id = patient
         AND r.status = 'pending_payment'
    ) THEN
      RAISE EXCEPTION 'care_country_dispatch_pending_payment'
        USING ERRCODE = '55000', DETAIL = 'pending_payment_dispatch';
    END IF;
  END IF;

  -- Scope the marker to this UPDATE without requiring a custom function SET
  -- at migration time. An exception rolls back both the update and SET LOCAL.
  previous_switch := pg_catalog.current_setting('autamedica.switch_patient', true);
  PERFORM pg_catalog.set_config('autamedica.switch_patient', patient::text, true);
  UPDATE public.patients
     SET care_country = p_country
   WHERE id = patient
     AND user_id = actor
     AND active IS TRUE
   RETURNING care_country INTO STRICT confirmed;
  PERFORM pg_catalog.set_config('autamedica.switch_patient', COALESCE(previous_switch, ''), true);
  RETURN confirmed;
END;
$$;

REVOKE ALL ON FUNCTION public.set_my_care_country(text, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.set_my_care_country(text, text) TO authenticated;

-- Allow an authenticated patient to cancel their own unpaid pending_payment
-- guardia dispatches directly from the country-switch dialog without deleting
-- history, approved payments, wallets, or consultation credits.
CREATE OR REPLACE FUNCTION public.cancel_my_pending_payment_dispatches()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor uuid := auth.uid();
  patient uuid;
  v_cancelled integer := 0;
BEGIN
  IF actor IS NULL OR auth.role() IS DISTINCT FROM 'authenticated' THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;

  SELECT p.id INTO STRICT patient
    FROM public.patients p
    JOIN public.profiles pr ON pr.user_id = p.user_id
   WHERE p.user_id = actor
     AND p.active IS TRUE
     AND pr.active IS TRUE
     AND pr.deleted_at IS NULL
     AND pr.role = 'patient'
   FOR UPDATE OF p;

  UPDATE public.pharmacy_dispatch_requests r
     SET status = 'cancelled',
         dispatch_activation_result = COALESCE(
           r.dispatch_activation_result,
           jsonb_build_object(
             'success', false,
             'code', 'PATIENT_CANCELLED_PENDING_PAYMENT',
             'reason', 'cancelled_for_care_country_switch'
           )
         ),
         updated_at = pg_catalog.now()
   WHERE r.patient_id = patient
     AND r.status = 'pending_payment'
     AND NOT EXISTS (
       SELECT 1
         FROM public.pharmacy_dispatch_payments pay
        WHERE pay.dispatch_request_id = r.id
          AND pay.status = 'approved'
     );

  GET DIAGNOSTICS v_cancelled = ROW_COUNT;
  RETURN v_cancelled;
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_my_pending_payment_dispatches() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.cancel_my_pending_payment_dispatches() TO authenticated;

-- Extend stale dispatch cleanup to expire abandoned unpaid pending_payment
-- dispatches past the 15-minute checkout window while preserving all existing
-- search/matched/in_call expiry guarantees and never deleting payment history.
CREATE OR REPLACE FUNCTION public.expire_stale_dispatch_requests()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_request public.pharmacy_dispatch_requests%ROWTYPE;
  p public.pharmacy_dispatch_payments%ROWTYPE;
  v_search_expired integer := 0;
  v_pending_payment_expired integer := 0;
  v_matched_expired integer := 0;
  v_in_call_cancelled integer := 0;
  v_calls_closed integer := 0;
  v_approval_count integer := 0;
  v_doctors_released integer := 0;
  v_count integer := 0;
BEGIN
  FOR v_request IN
    SELECT *
    FROM public.pharmacy_dispatch_requests req
    WHERE req.status = 'searching'
      AND COALESCE(req.search_timeout_at,
                   COALESCE(req.search_started_at, req.created_at) + interval '15 minutes') <= pg_catalog.now()
      AND NOT EXISTS (
        SELECT 1
        FROM public.pharmacy_dispatch_payments active_payment
        WHERE active_payment.dispatch_request_id = req.id
          AND active_payment.status IN ('initializing', 'pending', 'pending_payment')
      )
    FOR UPDATE OF req SKIP LOCKED
  LOOP
    UPDATE public.pharmacy_dispatch_requests
       SET status = 'expired', updated_at = pg_catalog.now()
     WHERE id = v_request.id AND status = 'searching';
    IF NOT FOUND THEN CONTINUE; END IF;
    v_search_expired := v_search_expired + 1;

    SELECT * INTO p
    FROM public.pharmacy_dispatch_payments
    WHERE dispatch_request_id = v_request.id AND status = 'approved'
    ORDER BY paid_at DESC NULLS LAST, created_at DESC
    LIMIT 1;

    IF FOUND THEN
      INSERT INTO public.admin_approval_decisions
        (domain, status, proposed_by, summary, risk_reason, impact_scope, payload)
      VALUES
        ('money', 'PENDING_HUMAN_APPROVAL', 'system',
         'Consulta QR pagada expiró sin médico asignado',
         'Pago aprobado sin asignación médica antes del vencimiento',
         'Despacho farmacéutico; reapertura de búsqueda o reembolso del pago',
         jsonb_build_object(
           'action_type', 'expired_paid_dispatch',
           'dispatch_request_id', v_request.id,
           'payment_id', p.id,
           'mp_payment_id', p.provider_payment_id,
           'amount', p.amount_minor / 100.0
         ))
      ON CONFLICT ((payload->>'dispatch_request_id'))
        WHERE payload->>'action_type' = 'expired_paid_dispatch'
      DO NOTHING;
      IF FOUND THEN v_approval_count := v_approval_count + 1; END IF;
    END IF;
  END LOOP;

  UPDATE public.pharmacy_dispatch_requests AS req
     SET status = 'expired',
         dispatch_activation_result = COALESCE(
           req.dispatch_activation_result,
           jsonb_build_object(
             'success', false,
             'code', 'ABANDONED_PENDING_PAYMENT_EXPIRED',
             'reason', 'stale_pending_payment_timeout'
           )
         ),
         updated_at = pg_catalog.now()
   WHERE req.status = 'pending_payment'
     AND COALESCE(req.payment_started_at, req.created_at) < pg_catalog.now() - interval '15 minutes'
     AND NOT EXISTS (
       SELECT 1
       FROM public.pharmacy_dispatch_payments paid
       WHERE paid.dispatch_request_id = req.id
         AND paid.status = 'approved'
     );
  GET DIAGNOSTICS v_pending_payment_expired = ROW_COUNT;

  UPDATE public.pharmacy_dispatch_requests AS req
     SET status = 'expired', updated_at = pg_catalog.now()
   WHERE req.status = 'matched'
     AND COALESCE(req.matched_at, req.updated_at, req.created_at) < pg_catalog.now() - interval '60 minutes';
  GET DIAGNOSTICS v_matched_expired = ROW_COUNT;

  UPDATE public.calls AS c
     SET status = CASE WHEN c.status::text = 'connecting' THEN 'ended'::public.call_status
                       ELSE 'canceled'::public.call_status END,
         reason = COALESCE(c.reason, 'stale_call_timeout')
   WHERE c.status::text IN ('requested', 'ringing', 'accepted', 'connecting')
     AND c.created_at < pg_catalog.now() - interval '2 hours';
  GET DIAGNOSTICS v_calls_closed = ROW_COUNT;

  UPDATE public.pharmacy_dispatch_requests AS req
     SET status = 'cancelled',
         call_ended_at = COALESCE(req.call_ended_at, pg_catalog.now()),
         updated_at = pg_catalog.now()
    FROM public.calls AS c
   WHERE req.status = 'in_call'
     AND req.call_id = c.id
     AND (
       c.status::text IN ('ended', 'canceled', 'declined')
       OR COALESCE(c.ended_at, req.updated_at, req.call_started_at, req.created_at)
            < pg_catalog.now() - interval '3 hours'
     );
  GET DIAGNOSTICS v_in_call_cancelled = ROW_COUNT;

  UPDATE public.pharmacy_dispatch_requests AS req
     SET status = 'cancelled',
         call_ended_at = COALESCE(req.call_ended_at, pg_catalog.now()),
         updated_at = pg_catalog.now()
   WHERE req.status = 'in_call'
     AND req.call_id IS NULL
     AND COALESCE(req.updated_at, req.call_started_at, req.created_at) < pg_catalog.now() - interval '3 hours';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  v_in_call_cancelled := v_in_call_cancelled + v_count;

  UPDATE public.doctor_duty_status AS duty
     SET current_active_request_id = NULL
   WHERE duty.current_active_request_id IS NOT NULL
     AND NOT EXISTS (
       SELECT 1
       FROM public.pharmacy_dispatch_requests AS req
       WHERE req.id = duty.current_active_request_id
         AND req.status::text IN ('matched', 'in_call')
     );
  GET DIAGNOSTICS v_doctors_released = ROW_COUNT;

  RETURN jsonb_build_object(
    'search_expired_count', v_search_expired,
    'pending_payment_expired_count', v_pending_payment_expired,
    'matched_expired_count', v_matched_expired,
    'in_call_cancelled_count', v_in_call_cancelled,
    'calls_closed_count', v_calls_closed,
    'doctor_slots_released_count', v_doctors_released,
    'approval_count', v_approval_count,
    'executed_at', pg_catalog.now()
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.expire_stale_dispatch_requests() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_stale_dispatch_requests() TO service_role;

-- Safe idempotent backfill for abandoned unpaid pending_payment dispatches
-- older than 15 minutes. Preserves dispatch rows, payment audit trail, wallets,
-- and consultation credits; never converts currencies.
UPDATE public.pharmacy_dispatch_requests r
   SET status = 'expired',
       dispatch_activation_result = COALESCE(
         r.dispatch_activation_result,
         jsonb_build_object(
           'success', false,
           'code', 'ABANDONED_PENDING_PAYMENT_EXPIRED',
           'reason', 'backfill_expired_abandoned_pending_payment'
         )
       ),
       updated_at = pg_catalog.now()
 WHERE r.status = 'pending_payment'
   AND COALESCE(r.payment_started_at, r.created_at) < pg_catalog.now() - interval '15 minutes'
   AND NOT EXISTS (
     SELECT 1
       FROM public.pharmacy_dispatch_payments pay
      WHERE pay.dispatch_request_id = r.id
        AND pay.status = 'approved'
   );

COMMIT;
