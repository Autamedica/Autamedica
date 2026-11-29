-- Static contract for Day 3 FCM wake-up and serialized offer/claim behavior.
-- Detailed contention is exercised by scripts/db/test_dispatch_offer_concurrency.py.
BEGIN;
DO $contract$
DECLARE
  v_matcher text := pg_catalog.lower(pg_catalog.pg_get_functiondef(
    'app_private.match_dispatch_doctors_without_switch(uuid)'::regprocedure
  ));
  v_wake text := pg_catalog.lower(pg_catalog.pg_get_functiondef(
    'app_private.dispatch_waiting_patient_on_fcm_change()'::regprocedure
  ));
  v_claim text := pg_catalog.lower(pg_catalog.pg_get_functiondef(
    'app_private.claim_pharmacy_dispatch_offer_atomic(uuid,uuid,uuid)'::regprocedure
  ));
  v_web_claim text := pg_catalog.lower(pg_catalog.pg_get_functiondef(
    'public.claim_dispatch_offer(uuid)'::regprocedure
  ));
  v_android_claim text := pg_catalog.lower(pg_catalog.pg_get_functiondef(
    'public.claim_pharmacy_request_tier(uuid,uuid)'::regprocedure
  ));
  v_attempt_cols text[];
  v_index_def text;
BEGIN
  IF to_regclass('public.dispatch_offers_one_pending_per_doctor_uidx') IS NULL THEN
    RAISE EXCEPTION 'Global one-pending-offer unique index is missing';
  END IF;

  SELECT pg_catalog.pg_get_indexdef('public.dispatch_offers_one_pending_per_doctor_uidx'::regclass)
    INTO v_index_def;
  IF pg_catalog.position('UNIQUE' IN pg_catalog.upper(v_index_def))=0
     OR pg_catalog.position('(doctor_id)' IN v_index_def)=0
     OR pg_catalog.position('status' IN pg_catalog.lower(v_index_def))=0
     OR pg_catalog.position('pending' IN pg_catalog.lower(v_index_def))=0 THEN
    RAISE EXCEPTION 'Pending-offer uniqueness index does not guard doctor_id WHERE status=pending: %',v_index_def;
  END IF;

  IF pg_catalog.position('for update of dds skip locked' IN v_matcher)=0
     OR pg_catalog.position('has_doctor_dispatch_presence(d.id)' IN v_matcher)=0 THEN
    RAISE EXCEPTION 'Matcher must lock/skip the physician duty row and reuse shared presence';
  END IF;

  IF pg_catalog.position('new.fcm_token' IN v_wake)=0
     OR pg_catalog.position('old.fcm_token' IN v_wake)=0
     OR pg_catalog.position('public.match_dispatch_doctors' IN v_wake)=0
     OR pg_catalog.position('care_country' IN v_wake)=0
     OR pg_catalog.position('current_active_request_id' IN v_wake)=0 THEN
    RAISE EXCEPTION 'FCM change trigger must ignore unchanged/empty tokens and wake the existing same-country matcher';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_trigger t
    WHERE t.tgrelid='public.profiles'::regclass
      AND t.tgname='trg_dispatch_on_profile_fcm_token_insert'
      AND NOT t.tgisinternal
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_trigger t
    WHERE t.tgrelid='public.profiles'::regclass
      AND t.tgname='trg_dispatch_on_profile_fcm_token_change'
      AND NOT t.tgisinternal
  ) THEN
    RAISE EXCEPTION 'FCM INSERT and token-change triggers must be installed separately';
  END IF;

  IF pg_catalog.position('-- lock 1:' IN v_claim)=0
     OR pg_catalog.position('-- lock 2:' IN v_claim)=0
     OR pg_catalog.position('-- lock 3:' IN v_claim)=0
     OR NOT (
       pg_catalog.position('-- lock 1:' IN v_claim)
       < pg_catalog.position('-- lock 2:' IN v_claim)
       AND pg_catalog.position('-- lock 2:' IN v_claim)
       < pg_catalog.position('-- lock 3:' IN v_claim)
     ) THEN
    RAISE EXCEPTION 'Atomic claim must use request -> duty -> offer lock order';
  END IF;

  IF pg_catalog.position('claim_pharmacy_dispatch_offer_atomic' IN v_web_claim)=0
     OR pg_catalog.position('claim_pharmacy_dispatch_offer_atomic' IN v_android_claim)=0 THEN
    RAISE EXCEPTION 'Web and Android claim entry points must delegate to the same atomic implementation';
  END IF;

  IF to_regclass('public.dispatch_push_attempts') IS NULL THEN
    RAISE EXCEPTION 'Dispatch push attempts table is missing';
  END IF;

  SELECT pg_catalog.array_agg(column_name)
    INTO v_attempt_cols
  FROM information_schema.columns
  WHERE table_schema='public' AND table_name='dispatch_push_attempts';

  IF v_attempt_cols IS NULL
     OR NOT (v_attempt_cols @> ARRAY['offer_id','dispatch_request_id','doctor_id','user_id','country_code','provider_status','provider_http_status','provider_error_code','http_request_id','attempted_at','completed_at'])
     OR v_attempt_cols && ARRAY['fcm_token','token','patient_dni','patient_cpf','patient_phone','patient_name','symptom_summary','message_payload'] THEN
    RAISE EXCEPTION 'Dispatch push-attempt schema must be non-clinical and token-free';
  END IF;

  IF has_table_privilege('anon','public.dispatch_push_attempts','SELECT')
     OR has_table_privilege('authenticated','public.dispatch_push_attempts','SELECT') THEN
    RAISE EXCEPTION 'Dispatch push-attempt history is exposed to client roles';
  END IF;
END;
$contract$;
ROLLBACK;
