-- Disposable database ONLY. All synthetic fixtures roll back; no dispatch pushes.
BEGIN;
DO $$ BEGIN
  IF current_setting('autamedica.isolated_test',true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'isolated_test must be on';
  END IF;
END $$;
CREATE TEMP TABLE country_fixture(kind text PRIMARY KEY,uid uuid,id uuid);
GRANT SELECT ON country_fixture TO authenticated,service_role,anon;
INSERT INTO country_fixture VALUES
 ('patient_ar',gen_random_uuid(),gen_random_uuid()),
 ('patient_br',gen_random_uuid(),gen_random_uuid()),
 ('patient_unknown',gen_random_uuid(),gen_random_uuid()),
 ('doctor_ar',gen_random_uuid(),gen_random_uuid()),
 ('doctor_br',gen_random_uuid(),gen_random_uuid());
INSERT INTO auth.users(id,email)
 SELECT uid,'country-ci-'||uid||'@example.invalid' FROM country_fixture;
UPDATE public.profiles p SET role=CASE WHEN f.kind LIKE 'doctor%' THEN 'doctor' ELSE 'patient' END,active=true
 FROM country_fixture f WHERE p.user_id=f.uid;
INSERT INTO public.patients(user_id,active)
 SELECT uid,true FROM country_fixture WHERE kind LIKE 'patient%'
 ON CONFLICT(user_id) DO NOTHING;
UPDATE public.patients p SET care_country=CASE f.kind WHEN 'patient_ar' THEN 'AR' WHEN 'patient_br' THEN 'BR' END
 FROM country_fixture f WHERE p.user_id=f.uid AND f.kind LIKE 'patient%';
UPDATE country_fixture f SET id=p.id FROM public.patients p WHERE p.user_id=f.uid AND f.kind LIKE 'patient%';
-- Synthetic DNI retained in a BR visit and on return to AR.
UPDATE public.patients SET dni='12345678' WHERE user_id=(SELECT uid FROM country_fixture WHERE kind='patient_ar');

-- Use the stable user UUID for both license numbers. Upsert can return an existing doctor UUID.
INSERT INTO public.doctors(id,user_id,license_type,license_number,uf_brazil,specialty,active)
 SELECT id,uid,CASE kind WHEN 'doctor_br' THEN 'CRM' ELSE 'MN' END,
 'CI-'||uid::text,CASE kind WHEN 'doctor_br' THEN 'RS' ELSE NULL END,'CI country isolation',true
 FROM country_fixture WHERE kind LIKE 'doctor%'
 ON CONFLICT(user_id) DO UPDATE SET license_type=excluded.license_type,
 license_number=excluded.license_number,uf_brazil=excluded.uf_brazil,active=true;
UPDATE country_fixture f SET id=d.id FROM public.doctors d WHERE d.user_id=f.uid AND f.kind LIKE 'doctor%';
-- A secondary credential must never relabel the primary doctor's market.
INSERT INTO public.doctor_licenses(doctor_id,license_type,license_number,uf_brazil,status)
 SELECT id,'CRM','765432','SP','active' FROM country_fixture WHERE kind='doctor_ar';
INSERT INTO public.doctor_licenses(doctor_id,license_type,license_number,status)
 SELECT id,'MN','765432','active' FROM country_fixture WHERE kind='doctor_br';

-- Only Admin-approved clinicians may appear in the guard radar. Positive
-- synthetic fixtures must carry their country's own verified credentials.
UPDATE public.profiles p SET sss_validation_status='valid'
FROM country_fixture f WHERE p.user_id=f.uid AND f.kind='doctor_ar';

INSERT INTO public.doctor_licenses(doctor_id,license_type,license_number,province,status)
SELECT id,'MN','CI-'||uid::text,'CABA','active'
FROM country_fixture WHERE kind='doctor_ar';

INSERT INTO public.doctor_licenses(doctor_id,license_type,license_number,uf_brazil,status,cfm_validation_status,
  cfm_evidence_path,cfm_review_notes,cfm_reviewed_by,cfm_reviewed_at,cfm_last_checked_at)
SELECT id,'CRM','CI-'||uid::text,'RS','active','valid',
  'ci/'||id::text||'/evidence.pdf','Synthetic CI administrative review',uid,now(),now()
FROM country_fixture WHERE kind='doctor_br';

-- An active AR doctor with a current licence but no Admin approval
-- must not be listed to patients.
DO $pending_directory$
DECLARE
  v_uid uuid := gen_random_uuid();
  v_doc_id uuid;
BEGIN
  INSERT INTO auth.users(id,email)
  VALUES(v_uid,'pending-country-ci-'||v_uid||'@example.invalid');
  UPDATE public.profiles SET role='doctor',active=true,
    sss_validation_status='pending_review' WHERE user_id=v_uid;
  SELECT id INTO v_doc_id FROM public.doctors WHERE user_id=v_uid LIMIT 1;
  IF v_doc_id IS NULL THEN
    INSERT INTO public.doctors(user_id,license_type,license_number,specialty,active)
    VALUES(v_uid,'MN','CI-PENDING-NO-ADMIN','Synthetic',true)
    RETURNING id INTO v_doc_id;
  ELSE
    UPDATE public.doctors SET license_type='MN',license_number='CI-PENDING-NO-ADMIN',active=true
    WHERE id=v_doc_id;
  END IF;
  INSERT INTO public.doctor_licenses(doctor_id,license_type,license_number,province,status)
  VALUES(v_doc_id,'MN','CI-PENDING-NO-ADMIN','CABA','active');
END;
$pending_directory$;

-- Synthetic historical data only: verify country hardening preserves cleanup.
ALTER TABLE public.doctor_patient DISABLE TRIGGER trg_country_pair;
INSERT INTO public.doctor_patient(patient_id,doctor_id)
 SELECT p.id,d.id FROM country_fixture p,country_fixture d
 WHERE p.kind='patient_unknown' AND d.kind='doctor_ar';
ALTER TABLE public.doctor_patient ENABLE TRIGGER trg_country_pair;
ALTER TABLE public.conversation_sessions DISABLE TRIGGER trg_country_optional_physician;
INSERT INTO public.conversation_sessions(patient_id,doctor_id,case_id,channel,workflow_type,status,started_at)
 SELECT p.id,d.id,'ci-country-legacy-'||p.id,'chat','anamnesis','active',now()-interval '1 day'
 FROM country_fixture p,country_fixture d WHERE p.kind='patient_unknown' AND d.kind='doctor_ar';
ALTER TABLE public.conversation_sessions ENABLE TRIGGER trg_country_optional_physician;
UPDATE public.conversation_sessions SET status='failed',ended_at=now()
 WHERE case_id LIKE 'ci-country-legacy-%';
DO $$ BEGIN
  BEGIN
    UPDATE public.conversation_sessions SET status='active',ended_at=null
     WHERE case_id LIKE 'ci-country-legacy-%';
    RAISE EXCEPTION 'Legacy unknown-country conversation resumed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
INSERT INTO public.doctor_duty_status(doctor_id,is_on_duty,last_heartbeat_at,duty_started_at)
 SELECT id,true,now(),now() FROM country_fixture WHERE kind LIKE 'doctor%'
 ON CONFLICT(doctor_id) DO UPDATE SET is_on_duty=true,last_heartbeat_at=now();
UPDATE public.profiles SET matricula_nacional='CI-AR-SECONDARY'
 WHERE user_id=(SELECT uid FROM country_fixture WHERE kind='doctor_br');

-- Simulate a scoped legacy RPC: SECURITY DEFINER must not turn the caller into
-- a trusted provisioner merely because the function executes as postgres.
CREATE FUNCTION pg_temp.country_definer_attempt(p_patient uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 UPDATE public.patients SET care_country='AR' WHERE id=p_patient;
$$;
DO $$ BEGIN
  EXECUTE format('GRANT USAGE ON SCHEMA %I TO authenticated',
    (SELECT nspname FROM pg_namespace WHERE oid=pg_my_temp_schema()));
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.country_definer_attempt(uuid) TO authenticated;
SET LOCAL ROLE authenticated;
DO $patient_checks$
DECLARE market text; v_uid uuid; v_country text; v_id uuid;
BEGIN
  FOREACH market IN ARRAY ARRAY['ar','br','unknown'] LOOP
    SELECT uid INTO v_uid FROM country_fixture WHERE kind='patient_'||market;
    v_country := CASE market WHEN 'ar' THEN 'AR' WHEN 'br' THEN 'BR' END;
    PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',v_uid)::text,true);
    IF EXISTS(SELECT 1 FROM public.doctors) THEN
      RAISE EXCEPTION 'Directory leak for %',market;
    END IF;
    IF market='unknown' AND EXISTS(SELECT 1 FROM public.doctors) THEN
      RAISE EXCEPTION 'Unknown country directory did not fail closed';
    END IF;
    IF market <> 'unknown' AND NOT EXISTS(
      SELECT 1 FROM jsonb_array_elements(public.get_patient_doctor_directory()) d
      JOIN country_fixture f ON f.id::text=d->>'id' WHERE f.kind='doctor_'||market
    ) THEN RAISE EXCEPTION 'Matching doctor hidden for %',market; END IF;
    IF market='ar' AND EXISTS(
      SELECT 1 FROM jsonb_array_elements(public.get_patient_doctor_directory()) d
      WHERE d->>'license_number'='CI-PENDING-NO-ADMIN'
    ) THEN RAISE EXCEPTION 'Pending unapproved doctor exposed in AR directory'; END IF;
    IF EXISTS(SELECT 1 FROM jsonb_array_elements(public.get_patient_doctor_directory()) d
      WHERE d->>'care_country' IS DISTINCT FROM v_country
         OR (v_country='BR' AND d#>>'{profile,matricula_nacional}' IS NOT NULL)
         OR (v_country='AR' AND d->>'uf_brazil' IS NOT NULL)) THEN
      RAISE EXCEPTION 'Curated directory exposes mixed credentials';
    END IF;
    IF EXISTS(SELECT 1 FROM public.doctor_licenses l
      WHERE (market='ar' AND l.license_type='CRM')
         OR (market='br' AND l.license_type IN ('MN','MP'))
         OR market='unknown') THEN RAISE EXCEPTION 'Credential country leak for %',market; END IF;
    IF EXISTS(SELECT 1 FROM public.profiles p JOIN country_fixture f ON p.user_id=f.uid
      WHERE f.kind LIKE 'doctor%' AND (market='unknown' OR f.kind <> 'doctor_'||market)) THEN
      RAISE EXCEPTION 'Doctor profile leak for %',market;
    END IF;
    IF market <> 'unknown' AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(public.get_active_on_duty_doctors()) x
      JOIN country_fixture f ON f.id::text=x->>'id' WHERE f.kind='doctor_'||market) THEN
      RAISE EXCEPTION 'Matching duty doctor hidden';
    END IF;
    IF EXISTS(SELECT 1 FROM jsonb_array_elements(public.get_active_on_duty_doctors()) x
      JOIN country_fixture f ON f.id::text=x->>'id' WHERE f.kind <> 'doctor_'||market) THEN
      RAISE EXCEPTION 'Duty RPC country leak';
    END IF;
  END LOOP;
  -- A treating doctor cannot choose an unknown patient's country on their behalf.
  SELECT uid INTO v_uid FROM country_fixture WHERE kind='doctor_ar';
  PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',v_uid)::text,true);
  BEGIN
    UPDATE public.patients SET care_country='AR' WHERE user_id=(SELECT uid FROM country_fixture WHERE kind='patient_unknown');
    -- RLS may filter the row before the owner guard runs; either outcome is safe.
    IF FOUND THEN RAISE EXCEPTION 'Doctor chose another patient country'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM pg_temp.country_definer_attempt((SELECT id FROM country_fixture WHERE kind='patient_unknown'));
    RAISE EXCEPTION 'SECURITY DEFINER bypassed country selection ownership';
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM <> 'care_country_selection_owner_required' THEN RAISE; END IF;
  END;
  SELECT uid INTO v_uid FROM country_fixture WHERE kind='patient_ar';
  PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',v_uid)::text,true);
  BEGIN
    UPDATE public.patients SET care_country='BR' WHERE user_id=v_uid;
    RAISE EXCEPTION 'Patient switched country after initial selection';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $patient_checks$;
RESET ROLE;

-- A deliberate switch is an owner-only compare-and-set. The raw REST update
-- just tested must still fail. All reads after confirmation use the new market.
INSERT INTO public.doctor_availability(doctor_id,day_of_week,start_time,end_time,slot_duration,is_active)
 SELECT id,2,'10:00','11:00',30,true FROM country_fixture WHERE kind IN ('doctor_ar','doctor_br');
SET LOCAL ROLE authenticated;
DO $switch$
DECLARE
  actor uuid;
  next_country text;
  previous text := 'AR';
  seen integer;
  before_docs jsonb;
  after_docs jsonb;
BEGIN
  IF has_function_privilege('anon','public.set_my_care_country(text,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Guest switch permission';
  END IF;
  IF has_function_privilege('authenticated','public.admin_approved_market_doctors(text)','EXECUTE')
     OR has_function_privilege('anon','public.admin_approved_market_doctors(text)','EXECUTE') THEN
    RAISE EXCEPTION 'Server directory exposed to a client role';
  END IF;
  SELECT uid INTO actor FROM country_fixture WHERE kind='patient_ar';
  PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',actor)::text,true);
  SELECT jsonb_build_array(dni,cpf) INTO before_docs FROM public.patients WHERE user_id=actor;
  IF before_docs->>0 IS NULL THEN RAISE EXCEPTION 'Missing synthetic identity'; END IF;
  FOREACH next_country IN ARRAY ARRAY['BR','AR'] LOOP
    IF public.set_my_care_country(next_country,previous) IS DISTINCT FROM next_country
      THEN RAISE EXCEPTION 'Switch not confirmed'; END IF;
    IF nullif(current_setting('autamedica.switch_patient',true),'') IS NOT NULL THEN
      RAISE EXCEPTION 'Switch authorization leaked past the RPC';
    END IF;
    IF next_country='BR' THEN
      -- A second definer in the same transaction must not inherit permission.
      BEGIN
        PERFORM pg_temp.country_definer_attempt((SELECT id FROM country_fixture WHERE kind='patient_ar'));
        RAISE EXCEPTION 'Another definer reused switch authorization';
      EXCEPTION WHEN insufficient_privilege THEN
        IF SQLERRM <> 'care_country_already_selected' THEN RAISE; END IF;
      END;
    END IF;
    IF app_private.viewer_care_country() IS DISTINCT FROM next_country THEN
      RAISE EXCEPTION 'Stale session country';
    END IF;
    SELECT count(*) INTO seen FROM public.doctor_availability a
      JOIN country_fixture f ON f.id=a.doctor_id WHERE f.kind='doctor_'||lower(next_country);
    IF seen < 1 OR EXISTS(SELECT 1 FROM public.doctor_availability a JOIN country_fixture f
        ON f.id=a.doctor_id WHERE f.kind<>'doctor_'||lower(next_country)) THEN
      RAISE EXCEPTION 'Wrong availability in %', next_country;
    END IF;
    IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(public.get_patient_doctor_directory()) d
        JOIN country_fixture f ON f.id::text=d->>'id' WHERE f.kind='doctor_'||lower(next_country))
       OR EXISTS(SELECT 1 FROM jsonb_array_elements(public.get_patient_doctor_directory()) d
        WHERE d->>'care_country' IS DISTINCT FROM next_country) THEN
      RAISE EXCEPTION 'Mixed directory after switch to %', next_country;
    END IF;
    BEGIN
      PERFORM public.set_my_care_country(previous,previous);
      RAISE EXCEPTION 'Stale client overwrote a newer country';
    EXCEPTION WHEN serialization_failure THEN NULL; END;
    SELECT jsonb_build_array(dni,cpf) INTO after_docs FROM public.patients WHERE user_id=actor;
    IF before_docs IS DISTINCT FROM after_docs OR app_private.viewer_care_country() IS DISTINCT FROM next_country
      THEN RAISE EXCEPTION 'Identity changed or rollback leaked'; END IF;
    previous := next_country;
  END LOOP;
  BEGIN
    PERFORM public.set_my_care_country('XX','AR');
    RAISE EXCEPTION 'Unknown country accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $switch$;
RESET ROLE;

-- Service-role API writes cannot bypass pairing. Both mismatch directions and unknown.
SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claims','{"role":"service_role"}',true);
DO $service_checks$
DECLARE p record; d record; v_market text; v_doc uuid; v_visit uuid; approved_ids uuid[];
BEGIN
  FOREACH v_market IN ARRAY ARRAY['AR','BR'] LOOP
    approved_ids := public.admin_approved_market_doctors(v_market);
    IF EXISTS (SELECT 1 FROM country_fixture f WHERE f.kind IN ('doctor_ar','doctor_br')
      AND (f.id = ANY(approved_ids)) IS DISTINCT FROM (f.kind='doctor_'||lower(v_market))) THEN
      RAISE EXCEPTION 'Server directory returned the wrong providers for %', v_market;
    END IF;
  END LOOP;
  BEGIN
    INSERT INTO public.pharmacy_dispatch_requests(care_country,currency,patient_dni,patient_phone,
        patient_name,tier_requested,status,cloudflare_room_id)
      VALUES('BR','ARS','12345678','0000000000','Synthetic CI','general','searching','ci-'||gen_random_uuid());
    RAISE EXCEPTION 'Dispatch accepted foreign denomination';
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM <> 'billing_currency_conflict' THEN RAISE; END IF;
  END;
  FOR p IN SELECT * FROM country_fixture WHERE kind LIKE 'patient%' LOOP
    FOR d IN SELECT * FROM country_fixture WHERE kind LIKE 'doctor%' LOOP
      IF p.kind='patient_ar' AND d.kind='doctor_ar' OR p.kind='patient_br' AND d.kind='doctor_br' THEN
        INSERT INTO public.appointments(patient_id,doctor_id,start_time,end_time,status,type)
        VALUES(p.id,d.id,now()+interval '20 days',now()+interval '20 days 30 minutes','scheduled','telemedicine') RETURNING id INTO v_visit;
        IF NOT EXISTS(SELECT 1 FROM public.get_doctor_busy_slots(d.id,current_date+20,current_date+20)) THEN
          RAISE EXCEPTION 'Trusted availability query lost booked slots';
        END IF;
        v_market := CASE p.kind WHEN 'patient_ar' THEN 'AR' ELSE 'BR' END;
        BEGIN
          INSERT INTO public.appointment_payments(appointment_id,patient_id,doctor_id,gross_amount,currency)
          VALUES(v_visit,p.id,d.id,100,CASE v_market WHEN 'AR' THEN 'BRL' ELSE 'ARS' END);
          RAISE EXCEPTION 'Payment accepted in opposite currency';
        EXCEPTION WHEN insufficient_privilege THEN
          IF SQLERRM <> 'billing_currency_conflict' THEN RAISE; END IF;
        END;
        INSERT INTO public.appointment_payments(appointment_id,patient_id,doctor_id,gross_amount,currency)
        VALUES(v_visit,p.id,d.id,100,CASE v_market WHEN 'AR' THEN 'ARS' ELSE 'BRL' END);
        BEGIN
          INSERT INTO public.medical_certificates(patient_id,doctor_id,country_code,cuir,certificate_type,status)
          VALUES(p.id,d.id,CASE v_market WHEN 'AR' THEN 'BR' ELSE 'AR' END,
            'CI-'||gen_random_uuid(),'constancia_atencion','draft');
          RAISE EXCEPTION 'Certificate accepted in opposite jurisdiction';
        EXCEPTION WHEN insufficient_privilege THEN NULL; END;
        INSERT INTO public.prescriptions(patient_id,doctor_id,country_code,clinical_data,vendor_name,status)
        VALUES(p.id,d.id,v_market,'{}','internal','draft') RETURNING id INTO v_doc;
        BEGIN
          UPDATE public.prescriptions SET country_code=CASE v_market WHEN 'AR' THEN 'BR' ELSE 'AR' END WHERE id=v_doc;
          RAISE EXCEPTION 'Existing prescription country forged';
        EXCEPTION WHEN insufficient_privilege THEN NULL; END;
        INSERT INTO public.medical_certificates(patient_id,doctor_id,country_code,cuir,certificate_type,status)
        VALUES(p.id,d.id,v_market,'CI-'||gen_random_uuid(),'constancia_atencion','draft');
        INSERT INTO public.medical_orders(patient_id,doctor_id,study_type,practices,status)
        VALUES(p.id,d.id,'laboratory','[]','draft');
      ELSE
        BEGIN
          INSERT INTO public.appointments(patient_id,doctor_id,start_time,end_time,status,type)
          VALUES(p.id,d.id,now()+interval '21 days',now()+interval '21 days 30 minutes','scheduled','telemedicine');
          RAISE EXCEPTION 'Cross-country service appointment accepted: % -> %',p.kind,d.kind;
        EXCEPTION WHEN insufficient_privilege THEN NULL; END;
        BEGIN
          INSERT INTO public.doctor_patient(patient_id,doctor_id) VALUES(p.id,d.id);
          RAISE EXCEPTION 'Cross-country legacy care relationship accepted';
        EXCEPTION WHEN insufficient_privilege THEN NULL; END;
        BEGIN
          INSERT INTO public.patient_care_team(patient_id,doctor_id,active) VALUES(p.id,d.id,true);
          RAISE EXCEPTION 'Cross-country care team accepted';
        EXCEPTION WHEN insufficient_privilege THEN NULL; END;
        BEGIN
          INSERT INTO public.prescriptions(patient_id,doctor_id,country_code) VALUES(p.id,d.id,'AR');
          RAISE EXCEPTION 'Cross-country prescription accepted';
        EXCEPTION WHEN insufficient_privilege THEN NULL; END;
        BEGIN
          INSERT INTO public.medical_certificates(patient_id,doctor_id,country_code) VALUES(p.id,d.id,'AR');
          RAISE EXCEPTION 'Cross-country certificate accepted';
        EXCEPTION WHEN insufficient_privilege THEN NULL; END;
        BEGIN
          INSERT INTO public.medical_records(patient_id,doctor_id,type,title,content)
          VALUES(p.id,d.id,'consultation','CI country rejection','{}');
          RAISE EXCEPTION 'Cross-country medical record accepted';
        EXCEPTION WHEN insufficient_privilege THEN NULL; END;
        BEGIN
          INSERT INTO public.calls(patient_id,doctor_id,room_id,status)
          VALUES(p.id,d.id,'ci-country-'||gen_random_uuid(),'requested');
          RAISE EXCEPTION 'Cross-country service call accepted';
        EXCEPTION WHEN insufficient_privilege THEN NULL; END;
      END IF;
    END LOOP;
  END LOOP;
END $service_checks$;
-- With only AR doctors live, a BR request must remain queued without
-- an AR offer or cross-border notification. No-doctor is not an error.
-- This fixture has already completed the payment-first gate so the matcher
-- can exercise the no-candidate queue branch; production pricing stays intact.
UPDATE public.pharmacy_dispatch_pricing_configs
SET require_payment_before_dispatch=false
WHERE country_code='BR';
UPDATE public.doctor_duty_status SET is_on_duty=false,last_heartbeat_at=now()-interval '1 day'
 WHERE doctor_id IN (SELECT id FROM public.doctors WHERE care_country='BR');
DO $no_candidate$
DECLARE v_request uuid; v_patient record; v_result jsonb;
BEGIN
  SELECT * INTO v_patient FROM country_fixture WHERE kind='patient_br';
  INSERT INTO public.pharmacy_dispatch_requests(patient_dni,patient_phone,patient_name,
    tier_requested,status,requested_by_user_id,care_country,cloudflare_room_id)
  VALUES('CI-'||v_patient.id,'0000000000','Synthetic CI patient','general','searching',v_patient.uid,'BR','ci-country-room-'||v_patient.id)
  RETURNING id INTO v_request;
  -- Gen2 may invoke matching explicitly rather than through the legacy trigger.
  SELECT public.match_dispatch_doctors(v_request) INTO v_result;
  IF v_result->>'code' IS DISTINCT FROM 'WAITING_FOR_COUNTRY_DOCTOR'
     OR NOT EXISTS(
       SELECT 1 FROM public.pharmacy_dispatch_requests
       WHERE id=v_request AND status='searching'
         AND search_started_at IS NOT NULL
         AND search_timeout_at BETWEEN search_started_at + interval '14 minutes 59 seconds'
                                   AND search_started_at + interval '15 minutes 1 second'
     )
     OR EXISTS(SELECT 1 FROM public.dispatch_offers WHERE dispatch_request_id=v_request) THEN
    RAISE EXCEPTION 'BR dispatch country/persistent-queue failure: result %, status %, offers %',
      v_result,(SELECT status FROM public.pharmacy_dispatch_requests WHERE id=v_request),
      (SELECT count(*) FROM public.dispatch_offers WHERE dispatch_request_id=v_request);
  END IF;
  BEGIN
    INSERT INTO public.pharmacy_dispatch_payments(dispatch_request_id,currency,amount_minor)
      SELECT id,'ARS',price_minor FROM public.pharmacy_dispatch_requests WHERE id=v_request;
    RAISE EXCEPTION 'Foreign payment accepted for a BR dispatch';
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM <> 'billing_currency_conflict' THEN RAISE; END IF;
  END;
END $no_candidate$;
RESET ROLE;

SET LOCAL ROLE authenticated;
DO $history$
DECLARE actor uuid; owner_id uuid;
BEGIN
  SELECT uid INTO actor FROM country_fixture WHERE kind='patient_br';
  PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',actor)::text,true);
  BEGIN
    PERFORM public.set_my_care_country('AR','BR');
    RAISE EXCEPTION 'An active BR queue was moved to AR';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN
    IF SQLERRM <> 'care_country_visit_active' THEN RAISE; END IF;
  END;
  IF app_private.viewer_care_country() IS DISTINCT FROM 'BR' THEN RAISE EXCEPTION 'Queue country changed'; END IF;
  SELECT uid,id INTO actor,owner_id FROM country_fixture WHERE kind='patient_ar';
  PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',actor)::text,true);
  PERFORM public.set_my_care_country('BR','AR');
  IF EXISTS (SELECT 1 FROM public.appointments WHERE patient_id=owner_id)
      OR EXISTS (SELECT 1 FROM public.prescriptions WHERE patient_id=owner_id AND country_code='AR')
      OR EXISTS (SELECT 1 FROM public.medical_certificates WHERE patient_id=owner_id AND country_code='AR') THEN
    RAISE EXCEPTION 'AR encounter visible in BR';
  END IF;
  PERFORM public.set_my_care_country('AR','BR');
  IF NOT EXISTS (SELECT 1 FROM public.appointments WHERE patient_id=owner_id) THEN
    RAISE EXCEPTION 'AR appointment lost on return';
  END IF;
END $history$;
RESET ROLE;
-- Catalog checks ensure every clinical write path has the guard, including future APIs.
DO $contracts$
DECLARE v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['appointments','calls','patient_care_team','doctor_patient','appointment_waitlist','care_episodes','medical_orders','prescriptions','medical_certificates'] LOOP
    IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid=('public.'||v_table)::regclass
      AND tgname='trg_country_pair' AND tgenabled='O') THEN
      RAISE EXCEPTION 'Missing country guard: %',v_table;
    END IF;
  END LOOP;
  IF app_private.credential_country('MN','123','RS') <> 'AR'
     OR app_private.credential_country('CRM','123','RS') <> 'BR'
     OR app_private.credential_country('CRM','123','XX') IS NOT NULL
     OR app_private.credential_country('CRO','123','RS') IS NOT NULL
     OR app_private.credential_country('MN','PENDING',NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'Credential classifier confused country/type/UF';
  END IF;
END $contracts$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',
 (SELECT uid FROM country_fixture WHERE kind='patient_unknown'))::text,true);
UPDATE public.patients SET care_country='BR' WHERE id=(SELECT id FROM country_fixture WHERE kind='patient_unknown');
DO $$ BEGIN
  IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(public.get_patient_doctor_directory()) d
    JOIN country_fixture f ON f.id::text=d->>'id' WHERE f.kind='doctor_br') THEN
    RAISE EXCEPTION 'Own initial country selection did not unlock matching directory';
  END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
  IF has_table_privilege('anon','public.doctors','SELECT') THEN
    RAISE EXCEPTION 'Anonymous direct SELECT remains granted on public.doctors';
  END IF;
  IF has_function_privilege('anon','public.cancel_my_pending_payment_dispatches()','EXECUTE') THEN
    RAISE EXCEPTION 'Guest cancel_my_pending_payment_dispatches permission';
  END IF;
END $$;

-- Issue #1277 regression: abandoned unpaid pending_payment dispatches expire safely
-- on switch without deleting rows/payments, recent pending_payment dispatches report
-- care_country_dispatch_pending_payment and unlock via cancel_my_pending_payment_dispatches(),
-- while future pending-payment appointments and in-progress appointments report their own codes.
DO $issue_1277$
DECLARE
  v_patient_uid uuid;
  v_patient_id uuid;
  v_doctor_id uuid;
  v_abandoned_id uuid;
  v_recent_id uuid;
  v_appt_pending_id uuid;
  v_appt_live_id uuid;
  v_cancelled_count integer;
BEGIN
  SELECT uid, id INTO v_patient_uid, v_patient_id FROM country_fixture WHERE kind = 'patient_ar';
  SELECT id INTO v_doctor_id FROM country_fixture WHERE kind = 'doctor_ar';

  -- Clear prior authenticated JWT claim before inserting synthetic service fixtures.
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);

  -- 1. Abandoned (>15m) unpaid pending_payment dispatch does not block AR -> BR forever.
  INSERT INTO public.pharmacy_dispatch_requests(
    patient_dni, patient_phone, patient_name, tier_requested, status,
    requested_by_user_id, care_country, cloudflare_room_id, created_at, payment_started_at
  )
  VALUES (
    'CI-1277-OLD', '0000000000', 'Synthetic CI abandoned', 'general', 'pending_payment',
    v_patient_uid, 'AR', 'ci-1277-abandoned-' || gen_random_uuid(),
    now() - interval '2 hours', now() - interval '2 hours'
  )
  RETURNING id INTO v_abandoned_id;

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', v_patient_uid)::text, true);
  IF public.set_my_care_country('BR', 'AR') IS DISTINCT FROM 'BR' THEN
    RAISE EXCEPTION 'Abandoned pending_payment dispatch blocked AR -> BR switch';
  END IF;
  -- Return to AR to exercise remaining causes.
  PERFORM public.set_my_care_country('AR', 'BR');
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);

  IF NOT EXISTS (
    SELECT 1 FROM public.pharmacy_dispatch_requests
    WHERE id = v_abandoned_id AND status = 'expired'
  ) THEN
    RAISE EXCEPTION 'Abandoned pending_payment dispatch was deleted or not marked expired';
  END IF;

  -- 2. Recent (<15m) unpaid pending_payment dispatch blocks with specific code and unlocks on cancel.
  INSERT INTO public.pharmacy_dispatch_requests(
    patient_dni, patient_phone, patient_name, tier_requested, status,
    requested_by_user_id, care_country, cloudflare_room_id, created_at, payment_started_at
  )
  VALUES (
    'CI-1277-NEW', '0000000000', 'Synthetic CI recent', 'general', 'pending_payment',
    v_patient_uid, 'AR', 'ci-1277-recent-' || gen_random_uuid(),
    now() - interval '2 minutes', now() - interval '2 minutes'
  )
  RETURNING id INTO v_recent_id;

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', v_patient_uid)::text, true);
  BEGIN
    PERFORM public.set_my_care_country('BR', 'AR');
    RAISE EXCEPTION 'Recent pending_payment dispatch failed to block switch';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN
    IF SQLERRM <> 'care_country_dispatch_pending_payment' THEN RAISE; END IF;
  END;

  v_cancelled_count := public.cancel_my_pending_payment_dispatches();
  IF v_cancelled_count < 1 THEN
    RAISE EXCEPTION 'cancel_my_pending_payment_dispatches did not cancel recent pending_payment row';
  END IF;
  IF public.set_my_care_country('BR', 'AR') IS DISTINCT FROM 'BR' THEN
    RAISE EXCEPTION 'Switch failed after cancelling pending_payment dispatch';
  END IF;
  PERFORM public.set_my_care_country('AR', 'BR');
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);

  IF NOT EXISTS (
    SELECT 1 FROM public.pharmacy_dispatch_requests
    WHERE id = v_recent_id AND status = 'cancelled'
  ) THEN
    RAISE EXCEPTION 'Cancelled pending_payment dispatch row was not preserved as cancelled';
  END IF;

  -- 3. Future appointment pending payment blocks with care_country_appointment_payment_pending.
  INSERT INTO public.appointments(patient_id, doctor_id, start_time, end_time, status, type)
  VALUES (
    v_patient_id, v_doctor_id, now() + interval '2 days', now() + interval '2 days 30 minutes',
    'payment_pending', 'telemedicine'
  )
  RETURNING id INTO v_appt_pending_id;

  INSERT INTO public.appointment_payments(
    appointment_id, patient_id, doctor_id, gross_amount, currency, status, checkout_url
  )
  VALUES (
    v_appt_pending_id, v_patient_id, v_doctor_id, 100, 'ARS', 'pending', 'https://example.invalid/checkout'
  );

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', v_patient_uid)::text, true);
  BEGIN
    PERFORM public.set_my_care_country('BR', 'AR');
    RAISE EXCEPTION 'Future payment_pending appointment failed to block switch';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN
    IF SQLERRM <> 'care_country_appointment_payment_pending' THEN RAISE; END IF;
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);

  -- 4. In-progress appointment blocks with care_country_appointment_in_progress (takes precedence).
  INSERT INTO public.appointments(patient_id, doctor_id, start_time, end_time, status, type)
  VALUES (
    v_patient_id, v_doctor_id, now() - interval '5 minutes', now() + interval '25 minutes',
    'in_progress', 'telemedicine'
  )
  RETURNING id INTO v_appt_live_id;

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', v_patient_uid)::text, true);
  BEGIN
    PERFORM public.set_my_care_country('BR', 'AR');
    RAISE EXCEPTION 'In-progress appointment failed to block switch';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN
    IF SQLERRM <> 'care_country_appointment_in_progress' THEN RAISE; END IF;
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
END $issue_1277$;
ROLLBACK;

