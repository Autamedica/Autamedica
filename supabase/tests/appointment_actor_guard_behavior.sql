-- Disposable local DB ONLY. Fixtures roll back, no real clinicians/patients.
-- Keep RLS, scheduling, history, provenance and country checks without notifications.
BEGIN;
\ir issuer_mfa_fixture.sql

ALTER TABLE public.profiles DISABLE TRIGGER USER;
ALTER TABLE public.doctors DISABLE TRIGGER USER;
ALTER TABLE public.patients DISABLE TRIGGER USER;
ALTER TABLE public.appointments DISABLE TRIGGER USER;
ALTER TABLE public.appointments ENABLE TRIGGER trg_appointment_actor_guard;
ALTER TABLE public.appointments ENABLE TRIGGER trg_appointment_metadata_immutable;
ALTER TABLE public.appointments ENABLE TRIGGER trg_appointment_conflict;
ALTER TABLE public.appointments ENABLE TRIGGER trg_appointment_history;
ALTER TABLE public.appointments ENABLE TRIGGER trg_country_pair;

-- One independent appointment per actor and ordered pair, including SQL NULL.
CREATE TEMP TABLE actor_cases ON COMMIT DROP AS
WITH states(status) AS (
  VALUES ('payment_pending'), ('scheduled'), ('confirmed'), ('in_progress'),
         ('cancelled'), ('no_show'), ('completed'), (NULL)
)
SELECT gen_random_uuid() AS id, actor, src.status AS before_status, dst.status AS after_status,
       now() + interval '20 days' + row_number() OVER () * interval '2 hours' AS slot
FROM states src CROSS JOIN states dst CROSS JOIN (VALUES ('patient'), ('doctor')) actors(actor);
GRANT SELECT ON actor_cases TO authenticated;

DO $setup$
DECLARE
  v_patient_user uuid := gen_random_uuid();
  v_doctor_user uuid := gen_random_uuid();
  v_other_user uuid := gen_random_uuid();
  v_admin_user uuid := gen_random_uuid();
  v_patient uuid := gen_random_uuid();
  v_doctor uuid := gen_random_uuid();
  v_other_patient uuid := gen_random_uuid();
  v_other_doctor uuid := gen_random_uuid();
  v_patient_appt uuid := gen_random_uuid();
  v_doctor_appt uuid := gen_random_uuid();
  v_guest_appt uuid := gen_random_uuid();
  v_payment_appt uuid := gen_random_uuid();
BEGIN
  INSERT INTO auth.users(id,instance_id,aud,role,email,created_at,updated_at)
  SELECT u,'00000000-0000-0000-0000-000000000000','authenticated','authenticated',
         'ci-actor-'||u||'@example.invalid',now(),now()
  FROM unnest(ARRAY[v_patient_user,v_doctor_user,v_other_user,v_admin_user]) AS users(u);
  INSERT INTO public.profiles(user_id) VALUES(v_patient_user),(v_doctor_user),(v_other_user),(v_admin_user)
    ON CONFLICT(user_id) DO NOTHING;
  -- The auth.users signup trigger may have already provisioned a patient.
  -- Reuse that row instead of violating unique(patient.user_id).
  SELECT id INTO v_patient FROM public.patients WHERE user_id=v_patient_user LIMIT 1;
  IF v_patient IS NULL THEN
    v_patient := gen_random_uuid();
    INSERT INTO public.patients(id,user_id,active,care_country)
    VALUES(v_patient,v_patient_user,true,'AR');
  ELSE
    UPDATE public.patients SET active=true,care_country='AR' WHERE id=v_patient;
  END IF;
  UPDATE public.profiles SET role='patient',active=true WHERE user_id=v_patient_user;
  INSERT INTO public.patients(id,active,care_country) VALUES(v_other_patient,true,'AR');
  UPDATE public.profiles SET role='admin',active=true WHERE user_id=v_admin_user;
  INSERT INTO public.doctors(id,user_id,license_number,license_type,specialty,active)
  VALUES(v_doctor,v_doctor_user,'CI-ACTOR-'||v_doctor,'MN','General',true),
        (v_other_doctor,v_other_user,'CI-ACTOR-'||v_other_doctor,'MN','General',true);
  UPDATE public.profiles
  SET role='doctor',active=true,sss_validation_status='valid'
  WHERE user_id IN (v_doctor_user,v_other_user);
  INSERT INTO public.doctor_licenses(doctor_id,license_number,license_type,status)
  VALUES(v_doctor,'CI-ACTOR-'||v_doctor,'MN','active'),
        (v_other_doctor,'CI-ACTOR-'||v_other_doctor,'MN','active');
  INSERT INTO public.appointments(id,patient_id,doctor_id,start_time,end_time,type,status)
  VALUES(v_patient_appt,v_patient,v_doctor,now()+interval '8 days',now()+interval '8 days 30 minutes','telemedicine','scheduled'),
        (v_doctor_appt,v_patient,v_doctor,now()+interval '9 days',now()+interval '9 days 30 minutes','telemedicine','scheduled'),
        (v_guest_appt,NULL,v_doctor,now()+interval '12 days',now()+interval '12 days 30 minutes','telemedicine','scheduled'),
        (v_payment_appt,v_patient,v_doctor,now()+interval '11 days',now()+interval '11 days 30 minutes','telemedicine','payment_pending');
  INSERT INTO public.appointments(id,patient_id,doctor_id,start_time,end_time,duration_minutes,type,status)
  SELECT id,v_patient,v_doctor,slot,slot+interval '30 minutes',
         CASE WHEN before_status='payment_pending' THEN NULL ELSE 30 END,'telemedicine',before_status
  FROM actor_cases;
  INSERT INTO public.appointment_payments(appointment_id,patient_id,doctor_id,gross_amount,currency,status,provider)
  VALUES(v_payment_appt,v_patient,v_doctor,1000,'ARS','pending','mercadopago');
  PERFORM set_config('test.actor_patient_uid',v_patient_user::text,true);
  PERFORM set_config('test.actor_doctor_uid',v_doctor_user::text,true);
  PERFORM set_config('test.actor_other_uid',v_other_user::text,true);
  PERFORM set_config('test.actor_admin_uid',v_admin_user::text,true);
  PERFORM set_config('test.actor_other_doctor',v_other_doctor::text,true);
  PERFORM set_config('test.actor_other_patient',v_other_patient::text,true);
  PERFORM set_config('test.actor_payment_appointment',v_payment_appt::text,true);
  PERFORM set_config('test.actor_patient_appointment',v_patient_appt::text,true);
  PERFORM set_config('test.actor_doctor_appointment',v_doctor_appt::text,true);
  PERFORM set_config('test.actor_guest_appointment',v_guest_appt::text,true);
END $setup$;

SET LOCAL ROLE anon;
DO $anonymous$
BEGIN
  PERFORM set_config('request.jwt.claims','{"role":"anon"}',true);
  BEGIN
    UPDATE public.appointments SET status='completed'
    WHERE id=current_setting('test.actor_patient_appointment')::uuid;
    IF FOUND THEN RAISE EXCEPTION 'Anonymous write succeeded'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $anonymous$;

SET LOCAL ROLE authenticated;
DO $matrix$
DECLARE
  c record;
  allowed boolean;
  actual text;
  moved_to timestamptz;
BEGIN
  FOR c IN SELECT * FROM actor_cases LOOP
    PERFORM set_config('request.jwt.claims',jsonb_build_object(
      'role','authenticated','sub',current_setting('test.actor_'||c.actor||'_uid'))::text,true);

    allowed := c.before_status IS NOT DISTINCT FROM c.after_status OR coalesce(
      CASE c.actor
        WHEN 'patient' THEN c.before_status IN ('payment_pending','scheduled','confirmed')
                             AND c.after_status='cancelled'
        WHEN 'doctor' THEN (c.before_status,c.after_status) IN (
          ('scheduled','confirmed'), ('scheduled','cancelled'), ('scheduled','no_show'),
          ('scheduled','in_progress'), ('confirmed','cancelled'), ('confirmed','no_show'),
          ('confirmed','in_progress'), ('in_progress','completed')
        )
      END, false);
    BEGIN
      UPDATE public.appointments SET status=c.after_status
      WHERE id=c.id AND status IS NOT DISTINCT FROM c.before_status RETURNING status INTO actual;
      IF NOT FOUND OR NOT allowed OR actual IS DISTINCT FROM c.after_status THEN
        RAISE EXCEPTION 'Unexpected transition result for % from % to %',c.actor,c.before_status,c.after_status;
      END IF;
    EXCEPTION WHEN insufficient_privilege THEN
      IF allowed OR SQLERRM <> 'appointment_'||c.actor||'_transition_not_allowed' THEN RAISE; END IF;
    END;

    -- Exercise schedule changes from each state separately, including terminal rows.
    IF c.before_status IS NOT DISTINCT FROM c.after_status THEN
      allowed := c.actor='patient' AND coalesce(c.before_status IN ('payment_pending','scheduled','confirmed'),false);
      BEGIN
        UPDATE public.appointments
        SET start_time=c.slot+interval '1 hour',
            end_time=c.slot+interval '1 hour'+make_interval(mins => coalesce(duration_minutes,45))
        WHERE id=c.id RETURNING start_time INTO moved_to;
        IF NOT FOUND OR NOT allowed OR moved_to IS DISTINCT FROM c.slot+interval '1 hour' THEN
          RAISE EXCEPTION 'Unexpected reschedule result for % in %',c.actor,c.before_status;
        END IF;
      EXCEPTION WHEN insufficient_privilege THEN
        IF allowed OR SQLERRM <> 'appointment_'||c.actor||'_transition_not_allowed' THEN RAISE; END IF;
      END;
    END IF;
  END LOOP;
END $matrix$;

DO $participants$
DECLARE
  actor text;
  appt uuid := current_setting('test.actor_patient_appointment')::uuid;
BEGIN
  FOREACH actor IN ARRAY ARRAY['patient','doctor'] LOOP
    PERFORM set_config('request.jwt.claims',jsonb_build_object(
      'role','authenticated','sub',current_setting('test.actor_'||actor||'_uid'))::text,true);
    BEGIN
      UPDATE public.appointments SET doctor_id=current_setting('test.actor_other_doctor')::uuid,
        status='cancelled' WHERE id=appt;
      RAISE EXCEPTION '% changed physician while cancelling',actor;
    EXCEPTION WHEN insufficient_privilege THEN
      IF SQLERRM <> 'appointment_participants_immutable_for_direct_clients' THEN RAISE; END IF;
    END;
    BEGIN
      UPDATE public.appointments SET patient_id=current_setting('test.actor_other_patient')::uuid WHERE id=appt;
      RAISE EXCEPTION '% replaced patient',actor;
    EXCEPTION WHEN insufficient_privilege THEN
      IF SQLERRM <> 'appointment_participants_immutable_for_direct_clients' THEN RAISE; END IF;
    END;
    BEGIN
      UPDATE public.appointments SET start_time=start_time+interval '1 hour',
        end_time=end_time+interval '1 hour',status='cancelled' WHERE id=appt;
      RAISE EXCEPTION '% rescheduled and cancelled in a single write',actor;
    EXCEPTION WHEN insufficient_privilege THEN
      IF SQLERRM <> 'appointment_'||actor||'_transition_not_allowed' THEN RAISE; END IF;
    END;
  END LOOP;
END $participants$;

DO $checks$
DECLARE
  v_patient_uid uuid := current_setting('test.actor_patient_uid')::uuid;
  v_doctor_uid uuid := current_setting('test.actor_doctor_uid')::uuid;
  v_patient_appt uuid := current_setting('test.actor_patient_appointment')::uuid;
  v_doctor_appt uuid := current_setting('test.actor_doctor_appointment')::uuid;
BEGIN
  PERFORM set_config('request.jwt.claims','{"role":"authenticated"}',true);
  BEGIN
    UPDATE public.appointments SET status='cancelled'
    WHERE id=v_patient_appt;
    IF FOUND THEN RAISE EXCEPTION 'Missing subject was allowed to update appointment'; END IF;
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;

  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('role','authenticated','sub',current_setting('test.actor_other_uid'))::text,true);
  IF NOT public.is_clinically_approved_doctor() THEN RAISE EXCEPTION 'Invalid other doctor fixture'; END IF;
  BEGIN
    UPDATE public.appointments SET status='cancelled' WHERE id=v_patient_appt;
    IF FOUND THEN RAISE EXCEPTION 'Other doctor cancelled appointment'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.appointments SET doctor_id=public.get_my_doctor_id(),status='completed'
    WHERE id=v_doctor_appt;
    IF FOUND THEN RAISE EXCEPTION 'Other doctor took over appointment'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('role','authenticated','sub',v_patient_uid)::text,true);

  BEGIN
    UPDATE public.appointments SET start_time=now()-interval '1 hour',end_time=now() WHERE id=v_patient_appt;
    RAISE EXCEPTION 'Patient moved appointment into the past';
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM <> 'appointment_patient_transition_not_allowed' THEN RAISE; END IF;
  END;
  BEGIN
    UPDATE public.appointments SET end_time=start_time WHERE id=v_patient_appt;
    RAISE EXCEPTION 'Patient removed appointment interval';
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM <> 'appointment_patient_transition_not_allowed' THEN RAISE; END IF;
  END;
  BEGIN
    UPDATE public.appointments SET start_time=start_time+interval '1 hour',
      end_time=end_time+interval '7 days' WHERE id=v_patient_appt;
    RAISE EXCEPTION 'Patient extended the slot beyond the requested duration';
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM <> 'appointment_patient_transition_not_allowed' THEN RAISE; END IF;
  END;
  UPDATE public.appointments SET start_time=start_time+interval '1 hour',
    end_time=start_time+interval '105 minutes',duration_minutes=45 WHERE id=v_patient_appt;
  IF NOT FOUND THEN RAISE EXCEPTION 'Web patient reschedule blocked'; END IF;
  UPDATE public.appointments SET start_time=start_time+interval '1 hour',
    end_time=start_time+interval '90 minutes' WHERE id=v_patient_appt;
  IF NOT FOUND THEN RAISE EXCEPTION 'Web start-only PATCH blocked'; END IF;
  UPDATE public.appointments SET duration_minutes=35,end_time=start_time+interval '35 minutes'
  WHERE id=v_patient_appt;
  IF NOT FOUND THEN RAISE EXCEPTION 'Web duration-only PATCH blocked'; END IF;

  BEGIN
    UPDATE public.appointments SET status='completed' WHERE id=v_patient_appt;
    RAISE EXCEPTION 'Patient was allowed to mark appointment completed';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;
  BEGIN
    UPDATE public.appointments SET doctor_id=NULL WHERE id=v_patient_appt;
    RAISE EXCEPTION 'Patient was allowed to detach assigned physician';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;
  BEGIN
    UPDATE public.appointments SET patient_id=NULL WHERE id=v_patient_appt;
    RAISE EXCEPTION 'Patient was allowed to detach patient identity';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;

  -- Existing appointment provenance cannot be forged via direct Data API UPDATE.
  BEGIN
    UPDATE public.appointments SET created_by=v_doctor_uid WHERE id=v_patient_appt;
    RAISE EXCEPTION 'Patient forged doctor-created payment exemption';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;
  BEGIN
    UPDATE public.appointments SET deleted_at=now() WHERE id=v_patient_appt;
    RAISE EXCEPTION 'Patient erased appointment audit trail';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;
  BEGIN
    UPDATE public.appointments SET referral_sent=true WHERE id=v_patient_appt;
    RAISE EXCEPTION 'Patient forged referral delivery';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;

  -- New appointment provenance must also be protected at INSERT time.
  BEGIN
    INSERT INTO public.appointments
      (patient_id,doctor_id,start_time,end_time,type,status,created_by)
    SELECT a.patient_id,a.doctor_id,
           now()+interval '10 days',now()+interval '10 days 30 minutes',
           'telemedicine','scheduled',v_doctor_uid
    FROM public.appointments a WHERE a.id=v_patient_appt;
    RAISE EXCEPTION 'Patient inserted appointment impersonating doctor';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;

  UPDATE public.appointments SET notes='ci harmless patient note'
  WHERE id=v_patient_appt;
  IF NOT FOUND THEN RAISE EXCEPTION 'Legitimate patient note edit blocked'; END IF;
  UPDATE public.appointments SET status='cancelled' WHERE id=v_patient_appt;
  IF NOT FOUND THEN RAISE EXCEPTION 'Legitimate patient cancellation blocked'; END IF;

  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('role','authenticated','sub',v_doctor_uid)::text,true);

  BEGIN
    UPDATE public.appointments SET status='completed' WHERE id=v_doctor_appt;
    RAISE EXCEPTION 'Doctor skipped required appointment workflow';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;
  UPDATE public.appointments SET status='in_progress' WHERE id=v_doctor_appt;
  IF NOT FOUND THEN RAISE EXCEPTION 'Legitimate doctor start blocked'; END IF;
  UPDATE public.appointments SET status='completed' WHERE id=v_doctor_appt;
  IF NOT FOUND THEN RAISE EXCEPTION 'Legitimate doctor completion blocked'; END IF;
  BEGIN
    UPDATE public.appointments SET patient_id=NULL WHERE id=v_doctor_appt;
    RAISE EXCEPTION 'Doctor was allowed to detach patient identity';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;
  BEGIN
    UPDATE public.appointments SET patient_id=current_setting('test.actor_other_patient')::uuid
    WHERE id=current_setting('test.actor_guest_appointment')::uuid;
    RAISE EXCEPTION 'Doctor attached a different patient to a guest visit';
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM <> 'appointment_participants_immutable_for_direct_clients' THEN RAISE; END IF;
  END;
  UPDATE public.appointments SET status='no_show' WHERE id=current_setting('test.actor_guest_appointment')::uuid;
  IF NOT FOUND THEN RAISE EXCEPTION 'Assigned doctor could not record guest absence'; END IF;
END $checks$;

DO $unverified_admin$
BEGIN
  PERFORM set_config('request.jwt.claims',jsonb_build_object(
    'role','authenticated','sub',current_setting('test.actor_admin_uid'))::text,true);
  BEGIN
    UPDATE public.appointments SET status='confirmed'
    WHERE id=current_setting('test.actor_payment_appointment')::uuid;
    IF FOUND THEN RAISE EXCEPTION 'Admin bypassed MFA'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $unverified_admin$;

RESET ROLE;
SELECT pg_temp.verify_test_session(current_setting('test.actor_admin_uid')::uuid);
SET LOCAL ROLE authenticated;
DO $admin$
DECLARE
  appt uuid;
BEGIN
  PERFORM set_config('request.jwt.claim.role','authenticated',true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object(
    'role','authenticated','sub',current_setting('test.actor_admin_uid'),
    'session_id',current_setting('test.mfa_session'))::text,true);
  IF NOT public.is_system_admin() OR NOT public.mfa_admin_access() THEN
    RAISE EXCEPTION 'Invalid admin fixture';
  END IF;
  SELECT id INTO STRICT appt FROM actor_cases
  WHERE actor='doctor' AND before_status='scheduled' AND after_status='scheduled';
  UPDATE public.appointments SET doctor_id=current_setting('test.actor_other_doctor')::uuid,
    patient_id=current_setting('test.actor_other_patient')::uuid,status='confirmed',
    start_time=start_time+interval '1 hour',end_time=end_time+interval '1 hour'
  WHERE id=appt;
  IF NOT FOUND THEN RAISE EXCEPTION 'Admin correction blocked'; END IF;
END $admin$;

SET LOCAL ROLE service_role;
DO $backend$
DECLARE
  a public.appointments%ROWTYPE;
  flow record;
  appt uuid;
BEGIN
  PERFORM set_config('request.jwt.claim.role','service_role',true);
  PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
  SELECT * INTO STRICT a FROM public.appointments WHERE id=current_setting('test.actor_payment_appointment')::uuid;
  -- Real SECURITY DEFINER confirmation with synthetic provider data, no network.
  PERFORM public.confirm_mobile_appointment_payment(a.id,a.patient_id,a.doctor_id,1000,'ARS','598000001');
  UPDATE public.appointments SET start_time=start_time+interval '1 hour',end_time=end_time+interval '1 hour'
  WHERE id=a.id AND status='confirmed';
  IF NOT FOUND THEN RAISE EXCEPTION 'Backend confirmation or doctor PATCH blocked'; END IF;
  UPDATE public.appointments SET status='in_progress' WHERE id=a.id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Backend call start blocked'; END IF;
  UPDATE public.appointments SET status='completed' WHERE id=a.id AND status='in_progress';
  IF NOT FOUND THEN RAISE EXCEPTION 'Backend report closure blocked'; END IF;

  -- Existing privileged web/Edge paths (including retries) stay distinct from
  -- direct Android permissions. No external calls or notification triggers.
  FOR flow IN SELECT * FROM (VALUES
    (1,'payment_pending','cancelled'), (2,'scheduled','confirmed'),
    (3,'scheduled','in_progress'), (4,'scheduled','cancelled'), (5,'confirmed','cancelled'),
    (6,'scheduled','no_show'), (7,'confirmed','no_show'),
    (8,'no_show','in_progress'), (9,'no_show','cancelled')
  ) AS backend(days,src,dst) LOOP
    INSERT INTO public.appointments(patient_id,doctor_id,start_time,end_time,type,status)
    VALUES(a.patient_id,a.doctor_id,now()+make_interval(days => 40+flow.days),
           now()+make_interval(days => 40+flow.days,mins => 30),'telemedicine',flow.src)
    RETURNING id INTO appt;
    UPDATE public.appointments SET status=flow.dst WHERE id=appt AND status=flow.src;
    IF NOT FOUND THEN RAISE EXCEPTION 'Backend % to % blocked',flow.src,flow.dst; END IF;
  END LOOP;
  UPDATE public.appointments SET doctor_id=current_setting('test.actor_other_doctor')::uuid,
    patient_id=current_setting('test.actor_other_patient')::uuid
  WHERE id=current_setting('test.actor_patient_appointment')::uuid;
  IF NOT FOUND THEN RAISE EXCEPTION 'Service role correction blocked'; END IF;
END $backend$;

RESET ROLE;
-- Also undo all fixture-only trigger changes.
ROLLBACK;
