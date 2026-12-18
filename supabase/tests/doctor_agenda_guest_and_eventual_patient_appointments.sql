-- Disposable local DB ONLY. Verifies Defeito Novo 9 (P1):
-- 1. Clinically approved doctors can create express guest appointments (patient_id IS NULL) on their own schedule.
-- 2. Clinically approved doctors can create appointments for eventual/pharmacy patients (patients.user_id IS NULL) linked in the same care_country.
-- 3. Cross-country (BR doctor -> AR patient), unapproved doctors, spoofed doctor_id, and doctors with care_country IS NULL remain strictly blocked (42501).
BEGIN;

DO $guard$
BEGIN
  IF current_setting('autamedica.isolated_test', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'isolated_test must be on';
  END IF;
END $guard$;

DO $setup$
DECLARE
  v_suffix text := replace(gen_random_uuid()::text, '-', '');
  v_doc_br_uid uuid := gen_random_uuid();
  v_doc_br2_uid uuid := gen_random_uuid();
  v_doc_pending_uid uuid := gen_random_uuid();
  v_doc_unset_uid uuid := gen_random_uuid();
  v_doc_br_id uuid := gen_random_uuid();
  v_doc_br2_id uuid := gen_random_uuid();
  v_doc_pending_id uuid := gen_random_uuid();
  v_doc_unset_id uuid := gen_random_uuid();
  v_eventual_br_pat_id uuid := gen_random_uuid();
  v_eventual_ar_pat_id uuid := gen_random_uuid();
BEGIN
  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) VALUES
    (v_doc_br_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'novo9-doc-br-' || v_suffix || '@synthetic.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now()),
    (v_doc_br2_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'novo9-doc-br2-' || v_suffix || '@synthetic.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now()),
    (v_doc_pending_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'novo9-doc-pending-' || v_suffix || '@synthetic.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now()),
    (v_doc_unset_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'novo9-doc-unset-' || v_suffix || '@synthetic.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now());

  UPDATE public.profiles
     SET role = 'doctor', active = true
   WHERE user_id IN (v_doc_br_uid, v_doc_br2_uid, v_doc_pending_uid, v_doc_unset_uid);

  UPDATE public.profiles
     SET sss_validation_status = 'pending_review'
   WHERE user_id = v_doc_pending_uid;

  UPDATE public.profiles
     SET sss_validation_status = 'valid'
   WHERE user_id = v_doc_unset_uid;

  INSERT INTO public.doctors (id, user_id, license_type, license_number, uf_brazil, specialty, active)
  VALUES (v_doc_br_id, v_doc_br_uid, 'CRM', 'N9-BR1-' || left(v_suffix, 6), 'SP', 'Clínica Geral', true)
  ON CONFLICT (user_id) DO UPDATE
    SET license_type = EXCLUDED.license_type,
        license_number = EXCLUDED.license_number,
        uf_brazil = EXCLUDED.uf_brazil,
        active = true
  RETURNING id INTO v_doc_br_id;

  INSERT INTO public.doctors (id, user_id, license_type, license_number, uf_brazil, specialty, active)
  VALUES (v_doc_br2_id, v_doc_br2_uid, 'CRM', 'N9-BR2-' || left(v_suffix, 6), 'RJ', 'Clínica Geral', true)
  ON CONFLICT (user_id) DO UPDATE
    SET license_type = EXCLUDED.license_type,
        license_number = EXCLUDED.license_number,
        uf_brazil = EXCLUDED.uf_brazil,
        active = true
  RETURNING id INTO v_doc_br2_id;

  INSERT INTO public.doctors (id, user_id, license_type, license_number, uf_brazil, specialty, active)
  VALUES (v_doc_pending_id, v_doc_pending_uid, 'CRM', 'N9-PEND-' || left(v_suffix, 6), 'SP', 'Clínica Geral', true)
  ON CONFLICT (user_id) DO UPDATE
    SET license_type = EXCLUDED.license_type,
        license_number = EXCLUDED.license_number,
        uf_brazil = EXCLUDED.uf_brazil,
        active = true
  RETURNING id INTO v_doc_pending_id;

  INSERT INTO public.doctors (id, user_id, license_type, license_number, specialty, active)
  VALUES (v_doc_unset_id, v_doc_unset_uid, 'MSP', 'N9-UNSET-' || left(v_suffix, 6), 'Clínica', true)
  ON CONFLICT (user_id) DO UPDATE
    SET license_type = EXCLUDED.license_type,
        license_number = EXCLUDED.license_number,
        uf_brazil = NULL,
        active = true
  RETURNING id INTO v_doc_unset_id;

  IF (SELECT care_country FROM public.doctors WHERE id = v_doc_unset_id) IS NOT NULL THEN
    RAISE EXCEPTION 'Expected synthetic unset doctor to have NULL care_country';
  END IF;

  -- Clinically approve v_doc_br_id, v_doc_br2_id (BR CRM), and v_doc_unset_id (AR MN)
  INSERT INTO public.doctor_licenses (
    doctor_id, license_type, license_number, uf_brazil, status,
    cfm_validation_status, cfm_evidence_path, cfm_review_notes,
    cfm_reviewed_by, cfm_reviewed_at, cfm_last_checked_at
  ) VALUES
    (v_doc_br_id, 'CRM', 'N9-BR1-' || left(v_suffix, 6), 'SP', 'active',
     'valid', 'ci/novo9/br1.pdf', 'Synthetic CI approval', v_doc_br_uid, now(), now()),
    (v_doc_br2_id, 'CRM', 'N9-BR2-' || left(v_suffix, 6), 'RJ', 'active',
     'valid', 'ci/novo9/br2.pdf', 'Synthetic CI approval', v_doc_br2_uid, now(), now());

  INSERT INTO public.doctor_licenses (doctor_id, license_type, license_number, province, status)
  VALUES (v_doc_unset_id, 'MN', 'N9-UNSET-' || left(v_suffix, 6), 'CABA', 'active');

  -- Exercise identity/approval separately from the saved-availability gate.
  INSERT INTO public.doctor_availability (doctor_id, day_of_week, start_time, end_time, slot_duration, is_active)
  VALUES
    (v_doc_br_id, 1, '09:00', '12:00', 30, true),
    (v_doc_br2_id, 1, '09:00', '12:00', 30, true),
    (v_doc_pending_id, 1, '09:00', '12:00', 30, true),
    (v_doc_unset_id, 1, '09:00', '12:00', 30, true);

  -- Eventual/pharmacy patients with user_id IS NULL
  INSERT INTO public.patients (id, user_id, care_country, active)
  VALUES
    (v_eventual_br_pat_id, NULL, 'BR', true),
    (v_eventual_ar_pat_id, NULL, 'AR', true);

  -- Link eventual BR patient to v_doc_br_id via doctor_patient (same pattern as post-dispatch roster)
  INSERT INTO public.doctor_patient (doctor_id, patient_id)
  VALUES (v_doc_br_id, v_eventual_br_pat_id)
  ON CONFLICT (doctor_id, patient_id) DO NOTHING;

  PERFORM set_config('test.novo9.doc_br_uid', v_doc_br_uid::text, true);
  PERFORM set_config('test.novo9.doc_br_id', v_doc_br_id::text, true);
  PERFORM set_config('test.novo9.doc_br2_id', v_doc_br2_id::text, true);
  PERFORM set_config('test.novo9.doc_pending_uid', v_doc_pending_uid::text, true);
  PERFORM set_config('test.novo9.doc_pending_id', v_doc_pending_id::text, true);
  PERFORM set_config('test.novo9.doc_unset_uid', v_doc_unset_uid::text, true);
  PERFORM set_config('test.novo9.doc_unset_id', v_doc_unset_id::text, true);
  PERFORM set_config('test.novo9.eventual_br_pat_id', v_eventual_br_pat_id::text, true);
  PERFORM set_config('test.novo9.eventual_ar_pat_id', v_eventual_ar_pat_id::text, true);
END $setup$;

SET LOCAL ROLE authenticated;

DO $checks$
DECLARE
  v_doc_br_uid uuid := current_setting('test.novo9.doc_br_uid')::uuid;
  v_doc_br_id uuid := current_setting('test.novo9.doc_br_id')::uuid;
  v_doc_br2_id uuid := current_setting('test.novo9.doc_br2_id')::uuid;
  v_doc_pending_uid uuid := current_setting('test.novo9.doc_pending_uid')::uuid;
  v_doc_pending_id uuid := current_setting('test.novo9.doc_pending_id')::uuid;
  v_doc_unset_uid uuid := current_setting('test.novo9.doc_unset_uid')::uuid;
  v_doc_unset_id uuid := current_setting('test.novo9.doc_unset_id')::uuid;
  v_eventual_br_pat_id uuid := current_setting('test.novo9.eventual_br_pat_id')::uuid;
  v_eventual_ar_pat_id uuid := current_setting('test.novo9.eventual_ar_pat_id')::uuid;
  v_created_id uuid;
  v_rejected boolean;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    jsonb_build_object('role', 'authenticated', 'sub', v_doc_br_uid)::text,
    true
  );

  -- 1. Approved BR doctor CAN create express guest appointment (patient_id IS NULL)
  INSERT INTO public.appointments (patient_id, doctor_id, start_time, end_time, type, status, notes)
  VALUES (NULL, v_doc_br_id, now() + interval '5 days', now() + interval '5 days 30 minutes', 'telemedicine', 'confirmed', '[INVITADO: Paciente Teste BR]')
  RETURNING id INTO v_created_id;
  IF v_created_id IS NULL THEN
    RAISE EXCEPTION 'FAIL: approved doctor could not create express guest appointment';
  END IF;

  -- 2. Approved BR doctor CAN create appointment for eventual BR patient (patients.user_id IS NULL)
  v_created_id := NULL;
  INSERT INTO public.appointments (patient_id, doctor_id, start_time, end_time, type, status, notes)
  VALUES (v_eventual_br_pat_id, v_doc_br_id, now() + interval '6 days', now() + interval '6 days 30 minutes', 'telemedicine', 'confirmed', 'Retorno eventual BR')
  RETURNING id INTO v_created_id;
  IF v_created_id IS NULL THEN
    RAISE EXCEPTION 'FAIL: approved doctor could not create appointment for eventual BR patient';
  END IF;

  -- 3. Cross-country (BR doctor -> AR eventual patient) MUST be rejected with 42501
  v_rejected := false;
  BEGIN
    INSERT INTO public.appointments (patient_id, doctor_id, start_time, end_time, type, status)
    VALUES (v_eventual_ar_pat_id, v_doc_br_id, now() + interval '7 days', now() + interval '7 days 30 minutes', 'telemedicine', 'confirmed');
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: cross-country appointment was allowed';
  END IF;

  -- 4. Approved BR doctor MUST NOT spoof another doctor's doctor_id
  v_rejected := false;
  BEGIN
    INSERT INTO public.appointments (patient_id, doctor_id, start_time, end_time, type, status)
    VALUES (NULL, v_doc_br2_id, now() + interval '8 days', now() + interval '8 days 30 minutes', 'telemedicine', 'confirmed');
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: doctor spoofed another doctor_id on guest appointment';
  END IF;

  -- 5. Pending (unapproved) doctor MUST NOT create guest appointment
  PERFORM set_config(
    'request.jwt.claims',
    jsonb_build_object('role', 'authenticated', 'sub', v_doc_pending_uid)::text,
    true
  );
  v_rejected := false;
  BEGIN
    INSERT INTO public.appointments (patient_id, doctor_id, start_time, end_time, type, status)
    VALUES (NULL, v_doc_pending_id, now() + interval '9 days', now() + interval '9 days 30 minutes', 'telemedicine', 'confirmed');
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: pending unapproved doctor created guest appointment';
  END IF;

  -- 6. Doctor with care_country IS NULL MUST be rejected on guest appointment
  PERFORM set_config(
    'request.jwt.claims',
    jsonb_build_object('role', 'authenticated', 'sub', v_doc_unset_uid)::text,
    true
  );
  v_rejected := false;
  BEGIN
    INSERT INTO public.appointments (patient_id, doctor_id, start_time, end_time, type, status)
    VALUES (NULL, v_doc_unset_id, now() + interval '10 days', now() + interval '10 days 30 minutes', 'telemedicine', 'confirmed');
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: doctor with care_country IS NULL created guest appointment';
  END IF;
END $checks$;

RESET ROLE;
ROLLBACK;
