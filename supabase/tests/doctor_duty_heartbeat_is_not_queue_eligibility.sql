-- Contract: offer eligibility and public capacity share one presence predicate:
-- explicit duty AND heartbeat younger than the configured window (default 120s).
-- An FCM token alone never qualifies.
-- Acceptance is different: a valid, doctor-specific, unexpired offer is required;
-- presence is not re-evaluated after an offer has already been assigned.
BEGIN;
DO $guard_contract$
DECLARE
  v_presence text := lower(pg_get_functiondef('app_private.has_doctor_dispatch_presence(uuid)'::regprocedure));
  v_capacity text := lower(pg_get_functiondef('public.get_country_on_duty_capacity(text)'::regprocedure));
  v_active text := lower(pg_get_functiondef('public.get_active_on_duty_doctors()'::regprocedure));
  v_matcher text := lower(pg_get_functiondef('app_private.match_dispatch_doctors_without_switch(uuid)'::regprocedure));
  v_trigger text := lower(pg_get_functiondef('app_private.dispatch_waiting_patient_on_doctor_presence()'::regprocedure));
  v_claim text := lower(pg_get_functiondef('public.claim_pharmacy_request_tier(uuid,uuid)'::regprocedure));
  v_atomic_claim text := lower(pg_get_functiondef('app_private.claim_pharmacy_dispatch_offer_atomic(uuid,uuid,uuid)'::regprocedure));
  v_activation text := lower(pg_get_functiondef('public.activate_paid_pharmacy_dispatch()'::regprocedure));
  v_expiry text := lower(pg_get_functiondef('public.expire_stale_dispatch_requests()'::regprocedure));
  v_cancel text := lower(pg_get_functiondef('public.cancel_my_pharmacy_dispatch_request(uuid)'::regprocedure));
BEGIN
  IF position('last_heartbeat_at' IN v_presence) = 0
     OR position('app_private.dispatch_heartbeat_window()' IN v_presence) = 0
     OR position('fcm_token' IN v_presence) > 0
     OR position('is_on_duty' IN v_presence) = 0 THEN
    RAISE EXCEPTION 'Shared presence predicate must require active duty AND a fresh heartbeat in the configured window, without FCM fallback';
  END IF;

  IF position('has_doctor_dispatch_presence(d.id)' IN v_matcher) = 0
     OR position('last_heartbeat_at' IN v_matcher) > 0
     OR position('fcm_token' IN v_matcher) > 0 THEN
    RAISE EXCEPTION 'Matcher must use the shared presence predicate, not an independent reachability rule';
  END IF;

  IF position('has_doctor_dispatch_presence(d.id)' IN v_capacity) = 0
     OR position('last_heartbeat_at' IN v_capacity) > 0
     OR position('fcm_token' IN v_capacity) > 0 THEN
    RAISE EXCEPTION 'Country capacity must use the same shared presence predicate';
  END IF;

  IF position('is_on_duty' IN v_matcher) = 0
     OR position('is_doctor_dispatch_approved' IN v_matcher) = 0
     OR position('care_country' IN v_matcher) = 0
     OR position('license_number' IN v_matcher) = 0
     OR position('current_active_request_id' IN v_matcher) = 0
     OR position('active_tiers' IN v_matcher) = 0 THEN
    RAISE EXCEPTION 'Matcher lost clinical approval, country, licence, duty, tier or occupancy guards';
  END IF;

  IF position('new.last_heartbeat_at' IN v_trigger) > 0
     OR position('fcm_token' IN v_trigger) > 0
     OR position('is_on_duty' IN v_trigger) = 0 THEN
    RAISE EXCEPTION 'Queue wake-up must remain duty-event driven; presence eligibility belongs in matcher';
  END IF;

  IF position('last_heartbeat_at >' IN v_atomic_claim) > 0
     OR position('last_heartbeat_at<' IN v_atomic_claim) > 0
     OR position('interval ''90 seconds''' IN v_atomic_claim) > 0
     OR position('fcm_token' IN v_atomic_claim) > 0
     OR position('is_on_duty' IN v_atomic_claim) = 0
     OR position('is_doctor_dispatch_approved' IN v_atomic_claim) = 0
     OR position('care_country' IN v_atomic_claim) = 0
     OR position('license_number' IN v_atomic_claim) = 0
     OR position('valid_offer_required' IN v_atomic_claim) = 0
     OR position('current_active_request_id' IN v_atomic_claim) = 0
     OR position('active_tiers' IN v_atomic_claim) = 0 THEN
    RAISE EXCEPTION 'Atomic claim must validate its active offer and clinical/duty/country/tier/busy guards without rechecking presence';
  END IF;

  IF position('claim_pharmacy_dispatch_offer_atomic' IN v_claim) = 0 THEN
    RAISE EXCEPTION 'Public claim RPC must delegate to the atomic claim implementation';
  END IF;

  IF position('last_heartbeat_at' IN v_active) > 0 THEN
    RAISE EXCEPTION 'Active doctor radar must show explicit guard duty independently of heartbeat';
  END IF;

  IF position('interval ''30 seconds''' IN v_matcher) = 0 THEN
    RAISE EXCEPTION 'Sequential doctor offer must retain its 30-second expiry';
  END IF;
  IF position('recent.status=''accepted''' IN v_matcher) = 0
     OR position('limit 20' IN v_matcher) = 0 THEN
    RAISE EXCEPTION 'Doctor selection must prioritize acceptance rate over the last 20 offers';
  END IF;
  IF position('when count(*) = 0 then 0::numeric' IN v_matcher) = 0 THEN
    RAISE EXCEPTION 'Doctors without history must not receive an artificial 100 percent acceptance rate';
  END IF;
  IF position('max(recent.offered_at)' IN v_matcher) = 0 THEN
    RAISE EXCEPTION 'Ties must prioritize the doctor waiting longest since their last offer';
  END IF;
  IF position('search_timeout_at is null' IN v_matcher) = 0
     OR position('search_timeout_at > now()' IN v_matcher) = 0 THEN
    RAISE EXCEPTION 'Matcher must stop issuing new offers once the 15-minute search expires';
  END IF;
  IF position('new.search_started_at := pg_catalog.now()' IN lower(pg_get_functiondef('app_private.initialize_pharmacy_dispatch_search_window()'::regprocedure))) = 0
     OR position('new.search_timeout_at := new.search_started_at + interval ''15 minutes''' IN lower(pg_get_functiondef('app_private.initialize_pharmacy_dispatch_search_window()'::regprocedure))) = 0 THEN
    RAISE EXCEPTION 'Local search timestamps must be server-owned on insert';
  END IF;
  IF position('interval ''15 minutes''' IN v_activation) = 0 THEN
    RAISE EXCEPTION 'Approved payment must start a full 15-minute local search window';
  END IF;
  IF position('interval ''15 minutes''' IN v_expiry) = 0
     OR position('interval ''25 seconds''' IN v_expiry) > 0 THEN
    RAISE EXCEPTION 'Search expiry must use the same 15-minute window as payment activation';
  END IF;
  IF position('wait_window_not_reached' IN v_cancel) = 0
     OR position('interval ''15 minutes''' IN v_cancel) = 0
     OR position('status in (''searching'',''expired'')' IN v_cancel) = 0
     OR position('offer.status=''pending''' IN v_cancel) = 0
     OR position('offer.expires_at>now()' IN v_cancel) = 0 THEN
    RAISE EXCEPTION 'Patient cancellation must unlock only after 15 minutes for an unassigned request';
  END IF;
END;
$guard_contract$;
ROLLBACK;
