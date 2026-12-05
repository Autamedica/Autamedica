-- Disposable local DB ONLY. Verifies that direct authenticated patient INSERTs
-- into public.appointments cannot bypass payment_pending for paid doctors, cannot
-- book doctors with unconfigured (NULL) consultation_fee, and cannot self-confirm
-- zero-fee appointments, while preserving legitimate patient and doctor bookings.
BEGIN;
DO $guard$
BEGIN
  IF current_setting('autamedica.isolated_test', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'isolated_test must be on';
  END IF;
END $guard$;

DO $setup$
DECLARE
  v_patient_user uuid := gen_random_uuid();
  v_paid_doc_user uuid := gen_random_uuid();
  v_null_doc_user uuid := gen_random_uuid();
  v_free_doc_user uuid := gen_random_uuid();
  v_patient_id uuid;
  v_paid_doc_id uuid := gen_random_uuid();
  v_null_doc_id uuid := gen_random_uuid();
  v_free_doc_id uuid := gen_random_uuid();
  v_suffix text := replace(gen_random_uuid()::text, '-', '');
BEGIN
  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) VALUES
    (v_patient_user, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'pay-guard-pat-' || v_suffix || '@synthetic.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"patient"}'::jsonb, now(), now()),
    (v_paid_doc_user, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'pay-guard-paid-' || v_suffix || '@synthetic.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now()),
    (v_null_doc_user, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'pay-guard-null-' || v_suffix || '@synthetic.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now()),
    (v_free_doc_user, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'pay-guard-free-' || v_suffix || '@synthetic.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now());

  UPDATE public.profiles SET role = 'patient', active = true WHERE user_id = v_patient_user;
  UPDATE public.profiles SET role = 'doctor', active = true, sss_validation_status = 'valid'
   WHERE user_id IN (v_paid_doc_user, v_null_doc_user, v_free_doc_user);

  SELECT id INTO v_patient_id FROM public.patients WHERE user_id = v_patient_user LIMIT 1;
  IF v_patient_id IS NULL THEN
    v_patient_id := gen_random_uuid();
    INSERT INTO public.patients (id, user_id, care_country, active)
    VALUES (v_patient_id, v_patient_user, 'AR', true);
  ELSE
    UPDATE public.patients SET care_country = 'AR', active = true WHERE id = v_patient_id;
  END IF;

  INSERT INTO public.doctors (id, user_id, license_number, license_type, specialty, consultation_fee, active)
  VALUES (v_paid_doc_id, v_paid_doc_user, 'MN-PAID-' || left(v_suffix, 8), 'MN', 'Clínica Médica', 1500000, true)
  ON CONFLICT (user_id) DO UPDATE
    SET license_number = EXCLUDED.license_number,
        license_type = EXCLUDED.license_type,
        specialty = EXCLUDED.specialty,
        consultation_fee = EXCLUDED.consultation_fee,
        active = true
  RETURNING id INTO v_paid_doc_id;

  INSERT INTO public.doctors (id, user_id, license_number, license_type, specialty, consultation_fee, active)
  VALUES (v_null_doc_id, v_null_doc_user, 'MN-NULL-' || left(v_suffix, 8), 'MN', 'Clínica Médica', NULL, true)
  ON CONFLICT (user_id) DO UPDATE
    SET license_number = EXCLUDED.license_number,
        license_type = EXCLUDED.license_type,
        specialty = EXCLUDED.specialty,
        consultation_fee = NULL,
        active = true
  RETURNING id INTO v_null_doc_id;

  INSERT INTO public.doctors (id, user_id, license_number, license_type, specialty, consultation_fee, active)
  VALUES (v_free_doc_id, v_free_doc_user, 'MN-FREE-' || left(v_suffix, 8), 'MN', 'Clínica Médica', 0, true)
  ON CONFLICT (user_id) DO UPDATE
    SET license_number = EXCLUDED.license_number,
        license_type = EXCLUDED.license_type,
        specialty = EXCLUDED.specialty,
        consultation_fee = 0,
        active = true
  RETURNING id INTO v_free_doc_id;

  INSERT INTO public.doctor_licenses (doctor_id, license_number, license_type, status)
  VALUES
    (v_paid_doc_id, 'MN-PAID-' || left(v_suffix, 8), 'MN', 'active'),
    (v_null_doc_id, 'MN-NULL-' || left(v_suffix, 8), 'MN', 'active'),
    (v_free_doc_id, 'MN-FREE-' || left(v_suffix, 8), 'MN', 'active');

  INSERT INTO public.patient_care_team (patient_id, doctor_id, role, active)
  VALUES (v_patient_id, v_paid_doc_id, 'primary', true)
  ON CONFLICT (patient_id, doctor_id) DO UPDATE SET active = true;

  PERFORM set_config('test.pay_guard.patient_uid', v_patient_user::text, true);
  PERFORM set_config('test.pay_guard.patient_id', v_patient_id::text, true);
  PERFORM set_config('test.pay_guard.paid_doc_uid', v_paid_doc_user::text, true);
  PERFORM set_config('test.pay_guard.paid_doc_id', v_paid_doc_id::text, true);
  PERFORM set_config('test.pay_guard.null_doc_id', v_null_doc_id::text, true);
  PERFORM set_config('test.pay_guard.free_doc_id', v_free_doc_id::text, true);
END $setup$;

SET LOCAL ROLE authenticated;
DO $checks$
DECLARE
  v_patient_uid uuid := current_setting('test.pay_guard.patient_uid')::uuid;
  v_patient_id uuid := current_setting('test.pay_guard.patient_id')::uuid;
  v_paid_doc_uid uuid := current_setting('test.pay_guard.paid_doc_uid')::uuid;
  v_paid_doc_id uuid := current_setting('test.pay_guard.paid_doc_id')::uuid;
  v_null_doc_id uuid := current_setting('test.pay_guard.null_doc_id')::uuid;
  v_free_doc_id uuid := current_setting('test.pay_guard.free_doc_id')::uuid;
  v_created_id uuid;
  v_rejected boolean;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    jsonb_build_object('role', 'authenticated', 'sub', v_patient_uid)::text,
    true
  );

  -- 1. Patient MUST NOT insert 'scheduled' for a paid doctor.
  v_rejected := false;
  BEGIN
    INSERT INTO public.appointments (patient_id, doctor_id, start_time, end_time, type, status)
    VALUES (v_patient_id, v_paid_doc_id, now() + interval '3 days', now() + interval '3 days 30 minutes', 'telemedicine', 'scheduled');
  EXCEPTION WHEN SQLSTATE '42501' THEN
    IF SQLERRM = 'appointment_payment_required_for_paid_doctor' THEN
      v_rejected := true;
    END IF;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: patient bypassed payment_pending with status=scheduled for paid doctor';
  END IF;

  -- 1b. Patient MUST NOT omit status (relying on DEFAULT 'scheduled') for a paid doctor.
  v_rejected := false;
  BEGIN
    INSERT INTO public.appointments (patient_id, doctor_id, start_time, end_time, type)
    VALUES (v_patient_id, v_paid_doc_id, now() + interval '3 days 2 hours', now() + interval '3 days 2 hours 30 minutes', 'telemedicine');
  EXCEPTION WHEN SQLSTATE '42501' THEN
    IF SQLERRM = 'appointment_payment_required_for_paid_doctor' THEN
      v_rejected := true;
    END IF;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: patient bypassed payment_pending by omitting status (DEFAULT scheduled)';
  END IF;

  -- 2. Patient MUST NOT insert 'confirmed' for a paid doctor.
  v_rejected := false;
  BEGIN
    INSERT INTO public.appointments (patient_id, doctor_id, start_time, end_time, type, status)
    VALUES (v_patient_id, v_paid_doc_id, now() + interval '4 days', now() + interval '4 days 30 minutes', 'telemedicine', 'confirmed');
  EXCEPTION WHEN SQLSTATE '42501' THEN
    IF SQLERRM = 'appointment_payment_required_for_paid_doctor' THEN
      v_rejected := true;
    END IF;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: patient bypassed payment_pending with status=confirmed for paid doctor';
  END IF;

  -- 3. Patient MUST NOT book a doctor with NULL consultation_fee (fail closed).
  v_rejected := false;
  BEGIN
    INSERT INTO public.appointments (patient_id, doctor_id, start_time, end_time, type, status)
    VALUES (v_patient_id, v_null_doc_id, now() + interval '5 days', now() + interval '5 days 30 minutes', 'telemedicine', 'scheduled');
  EXCEPTION WHEN SQLSTATE '42501' THEN
    IF SQLERRM = 'doctor_consultation_fee_unconfigured' THEN
      v_rejected := true;
    END IF;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: patient booked doctor with NULL consultation_fee as free';
  END IF;

  -- 4. Patient CAN insert 'payment_pending' for a paid doctor.
  INSERT INTO public.appointments (patient_id, doctor_id, start_time, end_time, type, status)
  VALUES (v_patient_id, v_paid_doc_id, now() + interval '6 days', now() + interval '6 days 30 minutes', 'telemedicine', 'payment_pending')
  RETURNING id INTO v_created_id;
  IF v_created_id IS NULL THEN
    RAISE EXCEPTION 'FAIL: legitimate payment_pending insert was not created';
  END IF;

  -- 5. Zero-fee doctor: patient MUST NOT self-confirm, but CAN insert 'scheduled'.
  v_rejected := false;
  BEGIN
    INSERT INTO public.appointments (patient_id, doctor_id, start_time, end_time, type, status)
    VALUES (v_patient_id, v_free_doc_id, now() + interval '7 days', now() + interval '7 days 30 minutes', 'telemedicine', 'confirmed');
  EXCEPTION WHEN SQLSTATE '42501' THEN
    IF SQLERRM = 'appointment_patient_initial_status_not_allowed' THEN
      v_rejected := true;
    END IF;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: patient inserted confirmed directly for zero-fee doctor';
  END IF;

  INSERT INTO public.appointments (patient_id, doctor_id, start_time, end_time, type, status)
  VALUES (v_patient_id, v_free_doc_id, now() + interval '8 days', now() + interval '8 days 30 minutes', 'telemedicine', 'scheduled')
  RETURNING id INTO v_created_id;
  IF v_created_id IS NULL THEN
    RAISE EXCEPTION 'FAIL: legitimate zero-fee scheduled insert was blocked';
  END IF;

  -- 6. Paid doctor inserting directly onto their own schedule remains allowed.
  PERFORM set_config(
    'request.jwt.claims',
    jsonb_build_object('role', 'authenticated', 'sub', v_paid_doc_uid)::text,
    true
  );
  INSERT INTO public.appointments (patient_id, doctor_id, start_time, end_time, type, status)
  VALUES (v_patient_id, v_paid_doc_id, now() + interval '9 days', now() + interval '9 days 30 minutes', 'telemedicine', 'scheduled')
  RETURNING id INTO v_created_id;
  IF v_created_id IS NULL THEN
    RAISE EXCEPTION 'FAIL: doctor-created scheduled appointment was blocked';
  END IF;
END $checks$;

RESET ROLE;
ROLLBACK;
