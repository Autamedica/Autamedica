-- Disposable CI database only. Every fixture is synthetic and rolled back.
BEGIN;

DO $checks$
DECLARE
  owner_uid uuid := gen_random_uuid();
  peer_uid uuid := gen_random_uuid();
  doctor uuid;
  peer uuid;
  license text := 'CI-' || left(owner_uid::text, 8);
  snapshot jsonb;
  item text;
  rejected_constraint text;
BEGIN
  IF current_setting('autamedica.isolated_test', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'isolated_test must be on';
  END IF;
  IF has_function_privilege('anon', 'public.get_my_doctor_credentials()', 'EXECUTE')
    OR has_function_privilege('anon', 'public.can_issue_doctor_document(text,uuid)', 'EXECUTE')
    OR has_table_privilege('authenticated', 'public.doctor_credential_files', 'SELECT,INSERT,UPDATE,DELETE')
    OR has_table_privilege('anon', 'public.doctor_credential_files', 'SELECT,INSERT,UPDATE,DELETE')
    OR NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'doctor-credential-evidence' AND NOT public)
  THEN RAISE EXCEPTION 'Private credential ACL or bucket contract failed'; END IF;

  INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  SELECT uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    uid::text || '@synthetic.invalid', '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
    '{"role":"doctor"}'::jsonb, now(), now()
  FROM unnest(ARRAY[owner_uid, peer_uid]) AS users(uid);
  UPDATE public.profiles SET role = 'doctor', active = true, sss_validation_status = 'pending_review'
    WHERE user_id IN (owner_uid, peer_uid);
  DELETE FROM public.doctors WHERE user_id = owner_uid;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', owner_uid, 'role', 'authenticated')::text, true);

  SET LOCAL ROLE authenticated;
  snapshot := public.get_my_doctor_credentials();
  IF snapshot->>'code' IS DISTINCT FROM 'DOCTOR_PROFILE_MISSING' OR snapshot ? 'id' THEN
    RAISE EXCEPTION 'Missing physician row must be explicit';
  END IF;
  RESET ROLE;

  INSERT INTO public.doctors (user_id, license_number, license_type, specialty, active)
    VALUES (owner_uid, license, 'MN', 'General', false) RETURNING id INTO doctor;
  INSERT INTO public.doctors (user_id, license_number, license_type, specialty, active)
    VALUES (peer_uid, 'CI-' || left(peer_uid::text, 8), 'MN', 'General', false)
    ON CONFLICT (user_id) DO UPDATE SET active = false RETURNING id INTO peer;
  INSERT INTO public.doctor_credential_files (doctor_id, kind, extension) VALUES
    (doctor, 'identity', 'pdf'), (peer, 'degree', 'png');
  INSERT INTO public.doctor_credential_files
    (doctor_id, kind, extension, review_status, reviewed_by, reviewed_at, correction_reason)
    VALUES (doctor, 'degree', 'jpg', 'rejected', peer_uid, now(), 'Ilegible');

  SET LOCAL ROLE authenticated;
  snapshot := public.get_my_doctor_credentials();
  IF snapshot->>'id' IS DISTINCT FROM doctor::text
    OR snapshot->>'user_id' IS DISTINCT FROM owner_uid::text
    OR snapshot->>'guard_approved' IS DISTINCT FROM 'false'
    OR snapshot->>'care_country' IS DISTINCT FROM 'AR'
    OR jsonb_array_length(snapshot->'credential_files') IS DISTINCT FROM 2
    OR NOT (snapshot->'credential_files' @> '[{"kind":"degree","status":"rejected","correction_reason":"Ilegible"},{"kind":"identity","status":"pending_review"}]')
    OR snapshot::text LIKE '%' || peer_uid::text || '%'
    OR snapshot::text ~ '(reviewed_by|cfm_evidence_path|cfm_review_notes|extension)'
  THEN RAISE EXCEPTION 'Inactive owner must see only their own safe submission metadata'; END IF;
  BEGIN
    UPDATE public.doctor_credential_files SET review_status = 'accepted' WHERE doctor_id = doctor;
    RAISE EXCEPTION 'Doctor changed a review';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RESET ROLE;

  UPDATE public.doctor_credential_files SET review_status = 'accepted', reviewed_by = peer_uid,
    reviewed_at = now(), correction_reason = NULL WHERE doctor_id = doctor;
  IF app_private.is_doctor_dispatch_approved(doctor) THEN
    RAISE EXCEPTION 'Accepting a file must never approve clinical access';
  END IF;

  -- Technical activation and even a previously approved license cannot authorize
  -- the current credential without an active matching row.
  UPDATE public.profiles SET sss_validation_status = 'valid' WHERE user_id = owner_uid;
  UPDATE public.doctors SET active = true WHERE id = doctor;
  INSERT INTO public.doctor_licenses (doctor_id, license_number, license_type, status)
    VALUES (doctor, license || '-old', 'MN', 'active');
  SET LOCAL ROLE authenticated;
  IF public.is_clinically_approved_doctor() OR public.can_issue_doctor_document('certificate', doctor) THEN
    RAISE EXCEPTION 'Prior approval leaked across a license replacement';
  END IF;
  RESET ROLE;

  INSERT INTO public.doctor_licenses (doctor_id, license_number, license_type, status)
    VALUES (doctor, license, 'MN', 'active');
  SET LOCAL ROLE authenticated;
  IF public.get_my_doctor_credentials()->>'guard_approved' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'Verified doctor should have dashboard access';
  END IF;
  FOREACH item IN ARRAY ARRAY['prescription', 'medical_order', 'certificate'] LOOP
    IF public.can_issue_doctor_document(item, doctor) THEN
      RAISE EXCEPTION 'Missing signature/stamp should block %', item;
    END IF;
  END LOOP;
  BEGIN
    INSERT INTO public.appointments (patient_id, doctor_id, start_time, end_time, type, status)
    VALUES (NULL, doctor, now() + interval '1 day', now() + interval '1 day 30 minutes', 'telemedicine', 'confirmed');
    RAISE EXCEPTION 'Guest appointment without saved availability';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RESET ROLE;

  -- Exact full days already fail the database CHECK. A legacy template with
  -- seconds is still 00:00–23:59 at the precision used by the clients.
  BEGIN
    INSERT INTO public.doctor_availability (doctor_id, day_of_week, start_time, end_time, slot_duration, is_active)
      VALUES (doctor, 0, '00:00', '23:59', 30, true);
    RAISE EXCEPTION 'Full-day availability must be rejected';
  EXCEPTION WHEN check_violation THEN
    GET STACKED DIAGNOSTICS rejected_constraint = CONSTRAINT_NAME;
    IF rejected_constraint IS DISTINCT FROM 'chk_no_full_day_availability' THEN RAISE; END IF;
  END;
  INSERT INTO public.doctor_availability (doctor_id, day_of_week, start_time, end_time, slot_duration, is_active)
    SELECT doctor, dow, '00:00:01', '23:59:01', 30, true FROM generate_series(0, 6) AS days(dow);
  SET LOCAL ROLE authenticated;
  BEGIN
    INSERT INTO public.appointments (patient_id, doctor_id, start_time, end_time, type, status)
    VALUES (NULL, doctor, now() + interval '2 days', now() + interval '2 days 30 minutes', 'telemedicine', 'confirmed');
    RAISE EXCEPTION 'Automatic all-week template allowed a guest appointment';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RESET ROLE;

  UPDATE public.doctors SET signature_image_url = 'https://synthetic.invalid/signature',
    stamp_image_url = 'https://synthetic.invalid/stamp' WHERE id = doctor;
  SET LOCAL ROLE authenticated;
  IF public.can_issue_doctor_document('prescription') OR NOT public.can_issue_doctor_document('certificate') THEN
    RAISE EXCEPTION 'Prescription requirements must be distinguished from certificate requirements';
  END IF;
  RESET ROLE;
  UPDATE public.doctors SET refeps_id = 'CI-REFEPS', professional_address = 'Synthetic' WHERE id = doctor;
  SET LOCAL ROLE authenticated;
  FOREACH item IN ARRAY ARRAY['prescription', 'medical_order', 'certificate'] LOOP
    IF NOT public.can_issue_doctor_document(item, doctor) OR public.can_issue_doctor_document(item, peer) THEN
      RAISE EXCEPTION 'Wrong clinical document authorization for %', item;
    END IF;
  END LOOP;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', peer_uid, 'role', 'authenticated')::text, true);
  IF public.can_issue_doctor_document('prescription', doctor) THEN
    RAISE EXCEPTION 'Authenticated user could impersonate another doctor';
  END IF;
  RESET ROLE;

  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  SET LOCAL ROLE service_role;
  IF NOT public.can_issue_doctor_document('medical_order', doctor)
     OR public.can_issue_doctor_document('medical_order', peer)
     OR public.can_issue_doctor_document('medical_order')
     OR public.can_issue_doctor_document('unknown', doctor) THEN
    RAISE EXCEPTION 'Service issuer failed to check explicit doctor and document kind';
  END IF;
  RESET ROLE;
  UPDATE public.profiles SET role = 'patient' WHERE user_id = owner_uid;
  IF app_private.is_doctor_dispatch_approved(doctor) OR public.can_issue_doctor_document('certificate', doctor)
  THEN RAISE EXCEPTION 'A lingering doctor row cannot override a revoked role'; END IF;
  UPDATE public.profiles SET role = 'doctor', active = false WHERE user_id = owner_uid;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', owner_uid, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.get_my_doctor_credentials();
    RAISE EXCEPTION 'Inactive account was mistaken for missing credentials';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  IF public.can_issue_doctor_document('certificate') THEN RAISE EXCEPTION 'Revoked profile issued'; END IF;
  RESET ROLE;
  RAISE NOTICE 'Doctor credential identity, isolation, approval and issuance contract passed';
END
$checks$;

ROLLBACK;
