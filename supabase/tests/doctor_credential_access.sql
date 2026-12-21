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
    stamp_image_url = 'https://synthetic.invalid/stamp', enrollment_jurisdiction = 'CABA',
    refeps_id = 'CI-REFEPS', professional_address = 'Synthetic' WHERE id = doctor;
  UPDATE public.profiles SET sss_last_checked_at = now() WHERE user_id = owner_uid;
  SET LOCAL ROLE authenticated;
  IF public.license_evidence_status() IS DISTINCT FROM 'missing'
    OR public.can_issue_doctor_document('certificate') OR public.can_issue_doctor_document('prescription')
    OR NOT public.can_issue_doctor_document('medical_order') THEN
    RAISE EXCEPTION 'An internal valid flag and timestamp cannot establish official verification';
  END IF;
  RESET ROLE;
  UPDATE public.profiles SET sss_validation_status = 'exempt' WHERE user_id = owner_uid;
  IF public.can_issue_doctor_document('certificate') OR public.can_issue_doctor_document('prescription') THEN
    RAISE EXCEPTION 'Undocumented exemption authorized issuance';
  END IF;
  UPDATE public.profiles SET sss_validation_status = 'valid' WHERE user_id = owner_uid;
  UPDATE public.profiles SET role = 'admin', active = true WHERE user_id = peer_uid;
  UPDATE public.doctors SET professional_address = NULL WHERE id = doctor;
  IF public.record_refeps_check(doctor,'admin','active') OR
     public.record_license_verification(doctor,'admin','active',NULL,NULL,peer_uid,owner_uid,
       'MN',license,'other','CI-REFEPS',clock_timestamp()) THEN
    RAISE EXCEPTION 'Unbound or mismatched positive accepted';
  END IF;
  IF NOT public.record_license_verification(doctor,'admin','active',NULL,NULL,peer_uid,owner_uid,
    'MN',license,'CABA','CI-REFEPS',clock_timestamp()) THEN
    RAISE EXCEPTION 'Bound administrative decision rejected';
  END IF;
  IF NOT EXISTS (
    SELECT FROM app_private.doctor_refeps_checks c JOIN public.audit_logs a ON a.id = c.audit_log_id
    WHERE c.doctor_id = doctor AND c.professional_user_id = owner_uid AND c.license_number = license
      AND c.license_type = 'MN' AND c.jurisdiction = 'CABA' AND c.actor_user_id = peer_uid
      AND c.verification_method = 'directory_and_bus_fhir_practitioner'
      AND a.resource_id = doctor AND a.user_id = peer_uid AND a.metadata->>'refeps_check_id' = c.id::text
  ) THEN RAISE EXCEPTION 'Missing verification audit trail'; END IF;
  BEGIN
    UPDATE app_private.doctor_refeps_checks SET valid_until = now() WHERE doctor_id = doctor;
    RAISE EXCEPTION 'Verification evidence was mutable';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  SET LOCAL ROLE authenticated;
  IF public.can_issue_doctor_document('prescription') OR NOT public.can_issue_doctor_document('certificate') THEN
    RAISE EXCEPTION 'Prescription requirements must be distinguished from certificate requirements';
  END IF;
  RESET ROLE;
  UPDATE public.doctors SET enrollment_jurisdiction = 'other', professional_address = 'Synthetic' WHERE id = doctor;
  IF public.license_evidence_status() IS DISTINCT FROM 'changed'
    OR public.can_issue_doctor_document('prescription') OR public.can_issue_doctor_document('certificate') THEN
    RAISE EXCEPTION 'Verification leaked across jurisdictions';
  END IF;
  UPDATE public.doctors SET enrollment_jurisdiction = 'CABA' WHERE id = doctor;
  SET LOCAL ROLE authenticated;
  FOREACH item IN ARRAY ARRAY['prescription', 'medical_order', 'certificate'] LOOP
    IF NOT public.can_issue_doctor_document(item, doctor) OR public.can_issue_doctor_document(item, peer) THEN
      RAISE EXCEPTION 'Wrong clinical document authorization for %', item;
    END IF;
  END LOOP;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', peer_uid, 'role', 'authenticated')::text, true);
  IF public.can_issue_doctor_document('prescription', doctor) OR public.license_evidence_status(doctor) IS NOT NULL THEN
    RAISE EXCEPTION 'Authenticated user could impersonate or inspect another doctor';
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
  -- Ref #1120. Reuse this approved physician without changing any SSS or license decision.
  DECLARE
    rev text;
    counts record;
    initial record;
    reason_code text;
  BEGIN
    IF has_function_privilege('authenticated', 'public.due_refeps_checks()', 'EXECUTE')
      OR has_function_privilege('authenticated','public.record_refeps_check(uuid,text,text,timestamptz,text)','EXECUTE')
      OR has_function_privilege('anon','public.license_evidence_status(uuid)','EXECUTE')
      OR has_function_privilege('authenticated','public.admin_license_verification_monitoring(uuid[])','EXECUTE')
      OR has_function_privilege('authenticated',
        'public.record_license_verification(uuid,text,text,timestamptz,text,uuid,uuid,text,text,text,text,timestamptz)','EXECUTE')
      OR has_table_privilege('anon','app_private.doctor_refeps_checks','SELECT,INSERT,UPDATE,DELETE')
      OR has_table_privilege('service_role','app_private.doctor_refeps_checks','INSERT,UPDATE,DELETE')
      OR NOT (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class
        WHERE oid = 'app_private.doctor_refeps_checks'::regclass)
      OR has_function_privilege('anon','public.refeps_monthly_report(date)','EXECUTE')
      OR has_function_privilege('authenticated','public.admin_refeps_blocks(uuid[])','EXECUTE')
      OR has_table_privilege('authenticated','app_private.doctor_refeps_checks','SELECT,INSERT,UPDATE,DELETE')
    THEN RAISE EXCEPTION 'ReFePS history or checks accessible to clients'; END IF;
    UPDATE app_private.doctor_refeps_checks SET next_check_at = now() - interval '1 minute'
      WHERE doctor_id = doctor;
    SELECT * INTO initial FROM public.refeps_monthly_report();
    SELECT revision INTO STRICT rev FROM app_private.refeps_roster WHERE doctor_id = doctor;
    SET LOCAL ROLE service_role;
    IF NOT public.record_refeps_check(doctor, 'monthly', 'active', now() + interval '3 months', rev)
      OR public.record_refeps_check(doctor, 'monthly', 'suspended', NULL, rev)
      OR NOT public.can_issue_doctor_document('prescription', doctor)
    THEN RAISE EXCEPTION 'Valid doctor blocked or duplicate result accepted'; END IF;
    RESET ROLE;
    IF NOT EXISTS (SELECT 1 FROM app_private.doctor_refeps_checks WHERE doctor_id = doctor
      AND source = 'national_refeps_api' AND result = 'valid' AND valid_until = checked_at + interval '1 month'
      AND origin = 'monthly' AND audit_log_id IS NOT NULL AND next_check_at < valid_until)
    THEN RAISE EXCEPTION 'Missing official source, validity or scheduled refresh'; END IF;

    -- Advance only synthetic due times, retaining every attempt and the previous decision.
    FOREACH reason_code IN ARRAY ARRAY['timeout','suspended','unavailable','revoked','expired'] LOOP
      UPDATE app_private.doctor_refeps_checks SET next_check_at = now() - interval '1 minute'
        WHERE doctor_id = doctor;
      SELECT revision INTO STRICT rev FROM app_private.refeps_roster WHERE doctor_id = doctor;
      IF NOT public.record_refeps_check(doctor,'monthly',reason_code,NULL,rev)
      THEN RAISE EXCEPTION 'Due check was skipped'; END IF;
      IF reason_code IN ('timeout','unavailable') AND NOT EXISTS (
        SELECT 1 FROM app_private.doctor_refeps_checks WHERE doctor_id = doctor AND reason = reason_code
          AND result = 'error' AND next_check_at = checked_at + interval '6 hours'
      ) THEN RAISE EXCEPTION 'Retry not recorded'; END IF;
      FOREACH item IN ARRAY ARRAY['prescription','certificate','medical_order'] LOOP
        IF public.can_issue_doctor_document(item,doctor) IS DISTINCT FROM (reason_code = 'timeout')
        THEN RAISE EXCEPTION 'Wrong issuance decision for % after %', item, reason_code; END IF;
      END LOOP;
      SELECT * INTO counts FROM public.refeps_monthly_report();
      IF counts.reviewed <> initial.reviewed + 1 OR counts.reviewed <> counts.valid + counts.irregular + counts.errors
        OR counts.errors <> initial.errors + (CASE WHEN reason_code IN ('timeout','unavailable') THEN 1 ELSE 0 END)
      THEN RAISE EXCEPTION 'Incorrect monthly denominator'; END IF;
    END LOOP;
    IF NOT EXISTS (SELECT FROM public.admin_license_verification_monitoring(ARRAY[doctor])
      WHERE doctor_id = doctor AND evidence_status = 'irregular' AND last_error_at IS NOT NULL)
    THEN RAISE EXCEPTION 'Missing operator evidence status or failed check'; END IF;
    IF public.admin_refeps_blocks(ARRAY[doctor]) IS DISTINCT FROM ARRAY[doctor]
    THEN RAISE EXCEPTION 'Blocked doctor missing from administrator list'; END IF;
    IF counts.attempts <> initial.attempts + 6 OR counts.irregular <> initial.irregular + 1
      OR (SELECT count(*) FROM public.portal_notifications WHERE user_id = peer_uid AND audience = 'admin'
        AND type = 'refeps_irregular' AND priority = 'urgent' AND context_data->>'doctor_id' = doctor::text) <> 3
    THEN RAISE EXCEPTION 'Lost attempts or missing urgent admin alerts'; END IF;
    PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', owner_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    IF NOT public.refeps_issue_blocked() OR public.can_issue_doctor_document('certificate')
    THEN RAISE EXCEPTION 'Owner did not receive the ReFePS denial'; END IF;
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', peer_uid, 'role', 'authenticated')::text, true);
    IF public.refeps_issue_blocked(doctor) THEN RAISE EXCEPTION 'ReFePS status leaked'; END IF;
    PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
    IF public.record_license_verification(doctor,'admin','active',NULL,NULL,peer_uid,owner_uid,
      'MN',license,'CABA','CI-REFEPS',now()) THEN
      RAISE EXCEPTION 'Stale approval overrode a newer irregular result';
    END IF;
    PERFORM public.record_license_verification(doctor,'admin','active',now() + interval '1 day',NULL,
      peer_uid,owner_uid,'MN',license,'CABA','CI-REFEPS',clock_timestamp());
    IF NOT public.can_issue_doctor_document('certificate',doctor)
    THEN RAISE EXCEPTION 'Official revalidation did not clear block'; END IF;
    PERFORM public.record_license_verification(doctor,'admin','active',now() - interval '1 minute',NULL,
      peer_uid,owner_uid,'MN',license,'CABA','CI-REFEPS',clock_timestamp());
    IF public.can_issue_doctor_document('prescription',doctor) THEN RAISE EXCEPTION 'Expired license issued'; END IF;
    PERFORM public.record_license_verification(doctor,'admin','active',NULL,NULL,
      peer_uid,owner_uid,'MN',license,'CABA','CI-REFEPS',clock_timestamp());
  END;
  -- End #1120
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
