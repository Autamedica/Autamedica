-- Contract test for the shared dispatch-presence predicate.
BEGIN;
DO $presence$
DECLARE
  v_presence text := lower(pg_get_functiondef('app_private.has_doctor_dispatch_presence(uuid)'::regprocedure));
  v_matcher text := lower(pg_get_functiondef('app_private.match_dispatch_doctors_without_switch(uuid)'::regprocedure));
  v_capacity text := lower(pg_get_functiondef('public.get_country_on_duty_capacity(text)'::regprocedure));
  v_wrapper text := lower(pg_get_functiondef('public.match_dispatch_doctors(uuid)'::regprocedure));
  v_claim text := lower(pg_get_functiondef('public.claim_pharmacy_request_tier(uuid,uuid)'::regprocedure));
  v_atomic_claim text := lower(pg_get_functiondef('app_private.claim_pharmacy_dispatch_offer_atomic(uuid,uuid,uuid)'::regprocedure));
BEGIN
  IF position('last_heartbeat_at' IN v_presence) = 0
     OR position('fcm_token' IN v_presence) > 0
     OR position('app_private.dispatch_heartbeat_window()' IN v_presence) = 0
     OR position('is_on_duty' IN v_presence) = 0 THEN
    RAISE EXCEPTION 'Presence helper must require active duty AND a heartbeat in the configured window, without FCM-only eligibility';
  END IF;

  IF position('has_doctor_dispatch_presence(d.id)' IN v_matcher) = 0
     OR position('has_doctor_dispatch_presence(d.id)' IN v_capacity) = 0 THEN
    RAISE EXCEPTION 'Matcher and country capacity do not share the same predicate';
  END IF;

  IF position('country_payment_required' IN v_wrapper) = 0
     OR position('match_dispatch_doctors_without_switch' IN v_wrapper) = 0 THEN
    RAISE EXCEPTION 'Public matcher must enforce configured country payment before delegating';
  END IF;

  IF position('fcm_token' IN v_atomic_claim) > 0
     OR position('last_heartbeat_at >' IN v_atomic_claim) > 0
     OR position('last_heartbeat_at<' IN v_atomic_claim) > 0
     OR position('interval ''90 seconds''' IN v_atomic_claim) > 0
     OR position('valid_offer_required' IN v_atomic_claim) = 0
     OR position('current_active_request_id' IN v_atomic_claim) = 0 THEN
    RAISE EXCEPTION 'Atomic claim must rely on a valid, doctor-specific offer and keep busy-state guard';
  END IF;

  IF position('claim_pharmacy_dispatch_offer_atomic' IN v_claim) = 0 THEN
    RAISE EXCEPTION 'Public claim RPC must delegate to the atomic claim implementation';
  END IF;
END;
$presence$;
-- Behavior: fresh heartbeat receives, stale heartbeat does not, duty off does not.
-- Runs inside this transaction and rolls back; no production data is kept.
DO $presence_behavior$
DECLARE
  v_doctor_id uuid;
BEGIN
  SELECT id INTO v_doctor_id FROM public.doctors ORDER BY created_at LIMIT 1;
  IF v_doctor_id IS NULL THEN
    RAISE NOTICE 'No doctor row available; presence behavior assertions skipped';
    RETURN;
  END IF;

  INSERT INTO public.doctor_duty_status (doctor_id, is_on_duty, last_heartbeat_at)
  VALUES (v_doctor_id, true, now())
  ON CONFLICT (doctor_id) DO UPDATE
    SET is_on_duty = true, last_heartbeat_at = now();
  IF NOT app_private.has_doctor_dispatch_presence(v_doctor_id) THEN
    RAISE EXCEPTION 'On-duty doctor with fresh heartbeat must be dispatch-eligible';
  END IF;

  UPDATE public.doctor_duty_status
     SET last_heartbeat_at = now() - interval '10 minutes'
   WHERE doctor_id = v_doctor_id;
  IF app_private.has_doctor_dispatch_presence(v_doctor_id) THEN
    RAISE EXCEPTION 'On-duty doctor with stale heartbeat must not receive offers';
  END IF;

  UPDATE public.doctor_duty_status
     SET is_on_duty = false, last_heartbeat_at = now()
   WHERE doctor_id = v_doctor_id;
  IF app_private.has_doctor_dispatch_presence(v_doctor_id) THEN
    RAISE EXCEPTION 'Off-duty doctor must not receive offers even with fresh heartbeat';
  END IF;
END;
$presence_behavior$;

-- Exercise the helper even on an empty database, where the doctor fixture skips.
DO $heartbeat_window$
DECLARE
  v_case record;
BEGIN
  FOR v_case IN
    SELECT * FROM (VALUES
      ('', 120), ('  ', 120), ('invalid', 120), ('999999999999', 120),
      ('1', 30), (' 90 ', 90), ('301', 300)
    ) AS cases(raw_value, expected_seconds)
  LOOP
    PERFORM set_config('app.dispatch_heartbeat_seconds', v_case.raw_value, true);
    IF app_private.dispatch_heartbeat_window() IS DISTINCT FROM
       make_interval(secs => v_case.expected_seconds) THEN
      RAISE EXCEPTION 'Unexpected heartbeat window for input "%", expected % seconds',
        v_case.raw_value, v_case.expected_seconds;
    END IF;
  END LOOP;
END;
$heartbeat_window$;

ROLLBACK;
