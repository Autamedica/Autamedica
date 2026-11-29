-- Contract test: a fresh server heartbeat is the only dispatch-presence signal.
-- FCM is a delivery channel and can never qualify an otherwise stale physician.
BEGIN;
DO $presence$
DECLARE
  v_presence text := lower(pg_get_functiondef('app_private.has_doctor_dispatch_presence(uuid)'::regprocedure));
  v_matcher text := lower(pg_get_functiondef('app_private.match_dispatch_doctors_without_switch(uuid)'::regprocedure));
  v_capacity text := lower(pg_get_functiondef('public.get_country_on_duty_capacity(text)'::regprocedure));
  v_wrapper text := lower(pg_get_functiondef('public.match_dispatch_doctors(uuid)'::regprocedure));
  v_trigger text := lower(pg_get_functiondef('app_private.dispatch_waiting_patient_on_doctor_presence()'::regprocedure));
  v_claim text := lower(pg_get_functiondef('public.claim_pharmacy_request_tier(uuid,uuid)'::regprocedure));
  v_heartbeat text := lower(pg_get_functiondef('public.doctor_heartbeat(uuid)'::regprocedure));
BEGIN
  IF position('s.last_heartbeat_at > pg_catalog.now() - interval ''90 seconds''' IN v_presence)=0
     OR position('s.last_heartbeat_at <= pg_catalog.now()' IN v_presence)=0
     OR position('fcm_token' IN v_presence)>0 THEN
    RAISE EXCEPTION 'Presence helper must require heartbeat within 90 seconds and reject future timestamps; FCM is not presence';
  END IF;

  IF position('has_doctor_dispatch_presence(d.id)' IN v_matcher)=0
     OR position('last_heartbeat_at' IN v_matcher)>0
     OR position('fcm_token' IN v_matcher)>0 THEN
    RAISE EXCEPTION 'Matcher must use the strict shared presence predicate only';
  END IF;

  IF position('has_doctor_dispatch_presence(d.id)' IN v_capacity)=0
     OR position('last_heartbeat_at' IN v_capacity)>0
     OR position('fcm_token' IN v_capacity)>0 THEN
    RAISE EXCEPTION 'Country capacity must use the same strict presence predicate';
  END IF;

  IF position('country_payment_required' IN v_wrapper)=0
     OR position('match_dispatch_doctors_without_switch' IN v_wrapper)=0 THEN
    RAISE EXCEPTION 'Public matcher must enforce configured country payment before delegating';
  END IF;

  IF position('new.last_heartbeat_at' IN v_trigger)>0
     OR position('fcm_token' IN v_trigger)>0
     OR position('new.is_on_duty' IN v_trigger)=0 THEN
    RAISE EXCEPTION 'Queue wake-up must remain duty-event driven, not FCM or heartbeat driven';
  END IF;

  IF position('last_heartbeat_at' IN v_claim)>0
     OR position('fcm_token' IN v_claim)>0
     OR position('valid_offer_required' IN v_claim)=0
     OR position('current_active_request_id' IN v_claim)=0 THEN
    RAISE EXCEPTION 'Claim must validate the already-issued doctor-specific offer without using FCM/heartbeat as a second offer signal';
  END IF;

  IF position('get diagnostics v_updated_rows = row_count' IN v_heartbeat)=0
     OR position('if v_updated_rows = 0' IN v_heartbeat)=0 THEN
    RAISE EXCEPTION 'Heartbeat RPC must not report success when no canonical duty row was updated';
  END IF;
END;
$presence$;
ROLLBACK;
