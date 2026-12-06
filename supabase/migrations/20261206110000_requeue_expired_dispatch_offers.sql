-- QA2 Defeito Novo 1 (P0): prevent paid on-demand patients from being stranded
-- in 'searching' after a 30-second doctor offer expires.
--
-- Root causes fixed:
-- 1. match_dispatch_doctors_without_switch applied a 5-minute lockout to every
--    prior offer (including missed/expired 30s offers), starving sole/few on-duty
--    physicians. Keep the 5-minute cooldown for explicit 'declined' offers, and
--    allow missed/expired offers to re-offer after 45 seconds (15s after the 30s
--    expiry, while still preferring other doctors via MAX(offered_at) ordering).
-- 2. advance_expired_dispatch_offers only scanned currently-pending expired offers;
--    once marked 'expired' with no immediate candidate, an orphaned 'searching'
--    request was never revisited until 15-minute search_timeout_at. Now it also
--    re-dispatches active 'searching' requests that hold zero live pending offers.
-- 3. get_my_pending_dispatch_offers gently wakes one oldest same-country orphaned
--    request when an approved, free, present on-duty physician currently has no
--    live pending offer, and removes the stale heartbeat visibility filter on
--    already-assigned live offers.
BEGIN;

-- 1. Differentiate explicit 'declined' cooldown (5 min) from expired offer cooldown (45 s)
--    without altering presence, SKIP LOCKED, 30s offer TTL, ranking, payment, or country guards.
DO $matcher_reoffer_cooldown$
DECLARE
  v_definition text;
  v_old text := $old$OR doe.offered_at>now()-interval '5 minutes'$old$;
  v_new text := $new$OR (doe.status='declined' AND doe.offered_at>now()-interval '5 minutes')
          OR (doe.status<>'declined' AND doe.offered_at>now()-interval '45 seconds')$new$;
BEGIN
  SELECT pg_catalog.pg_get_functiondef(
    'app_private.match_dispatch_doctors_without_switch(uuid)'::regprocedure
  ) INTO v_definition;

  IF position('doe.status=''declined'' AND doe.offered_at>now()-interval ''5 minutes''' IN v_definition) > 0 THEN
    NULL; -- Idempotent replay.
  ELSIF position(v_old IN v_definition) > 0 THEN
    v_definition := pg_catalog.replace(v_definition, v_old, v_new);
    EXECUTE v_definition;
  ELSE
    RAISE EXCEPTION 'Unexpected dispatch offer cooldown predicate; refusing unsafe migration';
  END IF;
END;
$matcher_reoffer_cooldown$;

-- 2. Advance overdue pending offers AND re-queue orphaned searching requests without live offers.
CREATE OR REPLACE FUNCTION public.advance_expired_dispatch_offers()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public', 'app_private', 'pg_temp'
AS $advance$
DECLARE
  v_offer RECORD;
  v_orphan RECORD;
BEGIN
  FOR v_offer IN
    SELECT do2.id, do2.dispatch_request_id
    FROM public.dispatch_offers do2
    WHERE do2.status = 'pending'
      AND do2.expires_at <= pg_catalog.now()
    FOR UPDATE SKIP LOCKED
  LOOP
    UPDATE public.dispatch_offers
    SET status = 'expired'
    WHERE id = v_offer.id
      AND status = 'pending';

    BEGIN
      PERFORM public.match_dispatch_doctors(v_offer.dispatch_request_id);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'advance_expired_dispatch_offers_retry_failed: %', SQLSTATE;
    END;
  END LOOP;

  FOR v_orphan IN
    SELECT r.id
    FROM public.pharmacy_dispatch_requests r
    WHERE r.status = 'searching'
      AND r.care_country IN ('AR', 'BR')
      AND (r.search_timeout_at IS NULL OR r.search_timeout_at > pg_catalog.now())
      AND NOT EXISTS (
        SELECT 1
        FROM public.dispatch_offers o
        WHERE o.dispatch_request_id = r.id
          AND o.status = 'pending'
          AND o.expires_at > pg_catalog.now()
      )
    ORDER BY r.created_at ASC, r.id ASC
    LIMIT 50
  LOOP
    BEGIN
      PERFORM public.match_dispatch_doctors(v_orphan.id);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'advance_orphaned_dispatch_request_failed: %', SQLSTATE;
    END;
  END LOOP;
END;
$advance$;

REVOKE ALL ON FUNCTION public.advance_expired_dispatch_offers() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.advance_expired_dispatch_offers() TO service_role;

-- 3. Keep physician queue polling aligned with duty visibility and wake one oldest
--    same-country searching request when an eligible free on-duty doctor has no live offer.
CREATE OR REPLACE FUNCTION public.get_my_pending_dispatch_offers()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public', 'app_private', 'pg_temp'
AS $doctor_offers$
DECLARE
  v_user uuid := auth.uid();
  v_doctor_id uuid;
  v_country text;
  v_active_request_id uuid;
  v_orphan_request_id uuid;
  v_has_live_offer boolean := false;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE='42501';
  END IF;

  SELECT d.id, d.care_country, dds.current_active_request_id
    INTO v_doctor_id, v_country, v_active_request_id
  FROM public.doctors d
  JOIN public.doctor_duty_status dds ON dds.doctor_id = d.id
  WHERE d.user_id = v_user
    AND d.active IS TRUE
    AND app_private.is_doctor_dispatch_approved(d.id)
    AND d.care_country IN ('AR', 'BR')
    AND NULLIF(pg_catalog.btrim(d.license_number), '') IS NOT NULL
    AND pg_catalog.upper(pg_catalog.btrim(d.license_number)) !~ '^PENDING'
    AND dds.is_on_duty IS TRUE
  LIMIT 1;

  IF v_doctor_id IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.dispatch_offers o
    JOIN public.pharmacy_dispatch_requests r ON r.id = o.dispatch_request_id
    WHERE o.doctor_id = v_doctor_id
      AND o.status = 'pending'
      AND o.expires_at > pg_catalog.now()
      AND r.status = 'searching'
      AND r.care_country = v_country
  ) INTO v_has_live_offer;

  IF NOT v_has_live_offer
     AND v_active_request_id IS NULL
     AND app_private.has_doctor_dispatch_presence(v_doctor_id)
  THEN
    SELECT r.id
      INTO v_orphan_request_id
    FROM public.pharmacy_dispatch_requests r
    WHERE r.status = 'searching'
      AND r.care_country = v_country
      AND (r.search_timeout_at IS NULL OR r.search_timeout_at > pg_catalog.now())
      AND NOT EXISTS (
        SELECT 1
        FROM public.dispatch_offers o
        WHERE o.dispatch_request_id = r.id
          AND o.status = 'pending'
          AND o.expires_at > pg_catalog.now()
      )
    ORDER BY r.created_at ASC, r.id ASC
    LIMIT 1;

    IF v_orphan_request_id IS NOT NULL THEN
      BEGIN
        PERFORM public.match_dispatch_doctors(v_orphan_request_id);
      EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'doctor_queue_poll_reoffer_deferred: %', SQLSTATE;
      END;
    END IF;
  END IF;

  RETURN COALESCE(
    (SELECT jsonb_agg(jsonb_build_object(
      'id', r.id,
      'offer_id', o.id,
      'offer_expires_at', o.expires_at,
      'patient_dni', r.patient_dni,
      'patient_cpf', r.patient_cpf,
      'patient_phone', r.patient_phone,
      'patient_name', r.patient_name,
      'tier_requested', r.tier_requested,
      'symptom_summary', r.symptom_summary,
      'status', r.status,
      'assigned_doctor_id', r.assigned_doctor_id,
      'cloudflare_room_id', r.cloudflare_room_id,
      'care_country', r.care_country,
      'created_at', r.created_at
    ) ORDER BY r.created_at ASC)
     FROM public.dispatch_offers o
     JOIN public.pharmacy_dispatch_requests r ON r.id = o.dispatch_request_id
     WHERE o.doctor_id = v_doctor_id
       AND o.status = 'pending'
       AND o.expires_at > pg_catalog.now()
       AND r.status = 'searching'
       AND r.care_country = v_country),
    '[]'::jsonb
  );
END;
$doctor_offers$;

REVOKE ALL ON FUNCTION public.get_my_pending_dispatch_offers() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_pending_dispatch_offers() TO authenticated, service_role;

COMMIT;
