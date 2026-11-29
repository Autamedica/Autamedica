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
     OR position('fcm_token' IN v_presence) = 0
     OR position('or exists' IN v_presence) = 0
     OR position('interval ''90 seconds''' IN v_presence) = 0
     OR position('is_on_duty' IN v_presence) = 0 THEN
    RAISE EXCEPTION 'Presence helper does not encode heartbeat OR registered FCM with active duty';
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
ROLLBACK;
