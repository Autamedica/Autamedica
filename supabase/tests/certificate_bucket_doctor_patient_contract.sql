-- Contract regression test for Issue #1047:
-- 1) medical-documents bucket stays private (public = false)
-- 2) patient reads own signed certificate row + matching private storage object; other patient gets 0 rows
-- 3) doctor reads patient certificate & storage object ONLY while doctor_patient link is active (ended_at IS NULL)
-- 4) revoking doctor_patient (status = 'inactive') populates ended_at and immediately blocks doctor access without deleting patient document
-- 5) client writes to certificates/% are blocked; anon gets 0 rows; reconciliation helper detects orphans accurately

BEGIN;
\ir issuer_mfa_fixture.sql

DO $guard$
BEGIN
  IF current_setting('autamedica.isolated_test', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'certificate_bucket_doctor_patient_contract must only run on isolated test databases';
  END IF;
END $guard$;

DO $tests$
DECLARE
  v_doc1_uid uuid := '1047d101-0000-4000-8000-00000000c101';
  v_doc2_uid uuid := '1047d102-0000-4000-8000-00000000c102';
  v_pat1_uid uuid := '1047a201-0000-4000-8000-00000000c201';
  v_pat2_uid uuid := '1047a202-0000-4000-8000-00000000c202';
  v_doc1_id uuid;
  v_doc2_id uuid;
  v_pat1_id uuid;
  v_pat2_id uuid;
  v_cert_signed uuid := '1047c401-0000-4000-8000-00000000c401';
  v_cert_draft uuid := '1047c402-0000-4000-8000-00000000c402';
  v_obj_path text := 'certificates/signed/1047c401-0000-4000-8000-00000000c401.pdf';
  v_orphan_path text := 'certificates/electronic/1047c999-0000-4000-8000-00000000c999/orphan.pdf';
  v_hash text := repeat('a', 64);
  v_bucket_public boolean;
  v_dp_status text;
  v_dp_ended_at timestamptz;
  v_count bigint;
  v_write_blocked boolean := false;
  v_rec_before record;
  v_rec_after record;
BEGIN
  SELECT public INTO v_bucket_public
  FROM storage.buckets
  WHERE id = 'medical-documents';
  IF NOT FOUND OR v_bucket_public IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'medical-documents bucket must exist and stay private (public = false)';
  END IF;

  INSERT INTO auth.users (id, email) VALUES
    (v_doc1_uid, 'cert-doc1-' || v_doc1_uid || '@example.invalid'),
    (v_doc2_uid, 'cert-doc2-' || v_doc2_uid || '@example.invalid'),
    (v_pat1_uid, 'cert-pat1-' || v_pat1_uid || '@example.invalid'),
    (v_pat2_uid, 'cert-pat2-' || v_pat2_uid || '@example.invalid');

  UPDATE public.profiles
  SET role = 'doctor', active = true, deleted_at = NULL, sss_validation_status = 'valid'
  WHERE user_id IN (v_doc1_uid, v_doc2_uid);

  UPDATE public.profiles
  SET role = 'patient', active = true, deleted_at = NULL
  WHERE user_id IN (v_pat1_uid, v_pat2_uid);

  INSERT INTO public.doctors (user_id, license_type, license_number, specialty, active)
  VALUES (v_doc1_uid, 'MN', 'CERT-991047', 'Clínica Médica', true)
  ON CONFLICT (user_id) DO UPDATE SET
    license_type = excluded.license_type,
    license_number = excluded.license_number,
    active = true
  RETURNING id INTO v_doc1_id;

  INSERT INTO public.doctors (user_id, license_type, license_number, specialty, active)
  VALUES (v_doc2_uid, 'MN', 'CERT-991048', 'Clínica Médica', true)
  ON CONFLICT (user_id) DO UPDATE SET
    license_type = excluded.license_type,
    license_number = excluded.license_number,
    active = true
  RETURNING id INTO v_doc2_id;

  INSERT INTO public.doctor_licenses (doctor_id, license_number, license_type, status)
  VALUES
    (v_doc1_id, 'CERT-991047', 'MN', 'active'),
    (v_doc2_id, 'CERT-991048', 'MN', 'active')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.patients (user_id, care_country, dni, active)
  VALUES (v_pat1_uid, 'AR', '40104701', true)
  ON CONFLICT (user_id) DO UPDATE SET care_country = 'AR', dni = '40104701', active = true
  RETURNING id INTO v_pat1_id;

  INSERT INTO public.patients (user_id, care_country, dni, active)
  VALUES (v_pat2_uid, 'AR', '40104702', true)
  ON CONFLICT (user_id) DO UPDATE SET care_country = 'AR', dni = '40104702', active = true
  RETURNING id INTO v_pat2_id;

  INSERT INTO public.doctor_patient (doctor_id, patient_id)
  VALUES (v_doc1_id, v_pat1_id)
  ON CONFLICT (doctor_id, patient_id) DO UPDATE SET status = 'active', ended_at = NULL;

  SELECT status, ended_at INTO v_dp_status, v_dp_ended_at
  FROM public.doctor_patient
  WHERE doctor_id = v_doc1_id AND patient_id = v_pat1_id;
  IF v_dp_status <> 'active' OR v_dp_ended_at IS NOT NULL THEN
    RAISE EXCEPTION 'Expected active doctor_patient link with null ended_at, got status=%, ended_at=%', v_dp_status, v_dp_ended_at;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM storage.objects
    WHERE bucket_id = 'medical-documents' AND name = v_obj_path
  ) THEN
    INSERT INTO storage.objects (bucket_id, name)
    VALUES ('medical-documents', v_obj_path);
  END IF;

  UPDATE public.doctors SET enrollment_jurisdiction = 'CABA' WHERE id = v_doc1_id;
  IF NOT public.record_refeps_check(v_doc1_id,'monthly','active',NULL,
    (SELECT revision FROM app_private.refeps_roster WHERE doctor_id = v_doc1_id))
  THEN RAISE EXCEPTION 'Fixture lacks a current credential'; END IF;
  PERFORM pg_temp.reserve_test_issuance(v_doc1_uid,'certificate',v_cert_signed);
  INSERT INTO public.medical_certificates (
    id, doctor_id, patient_id, certificate_type, days_of_rest,
    start_date, end_date, diagnosis, hide_diagnosis, cuir, qr_code_content,
    country_code, status, storage_bucket, signed_pdf_url, signature_hash,
    signature_method, signature_verified_at
  ) VALUES
    (v_cert_signed, v_doc1_id, v_pat1_id, 'reposo_laboral', 2,
      current_date, current_date + 1, 'PRUEBA CONTRACTUAL 1047', true,
      'AR-CERT-1047-SIGNED', 'https://autamedica.com/verify/AR-CERT-1047-SIGNED',
      'AR', 'signed', 'medical-documents', v_obj_path, v_hash, 'ac_external', now()),
    (v_cert_draft, v_doc1_id, v_pat1_id, 'constancia_atencion', 0,
      current_date, NULL, NULL, false,
      'AR-CERT-1047-DRAFT', 'https://autamedica.com/verify/AR-CERT-1047-DRAFT',
      'AR', 'draft', 'medical-documents', NULL, NULL, NULL, NULL);

  -- 1) Patient 1 reads own signed certificate (not draft) and matching storage object.
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', v_pat1_uid)::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_pat1_uid::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  SELECT count(*) INTO v_count FROM public.medical_certificates WHERE id IN (v_cert_signed, v_cert_draft);
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Expected Patient 1 to see 1 signed certificate, got %', v_count;
  END IF;

  SELECT count(*) INTO v_count FROM storage.objects WHERE bucket_id = 'medical-documents' AND name = v_obj_path;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Expected Patient 1 to see 1 storage object for own signed certificate, got %', v_count;
  END IF;

  -- Authenticated client writes into certificates/% must be rejected by RLS.
  BEGIN
    INSERT INTO storage.objects (bucket_id, name)
    VALUES ('medical-documents', 'certificates/electronic/1047c998-0000-4000-8000-00000000c998/forged.pdf');
  EXCEPTION WHEN insufficient_privilege THEN
    v_write_blocked := true;
  END;
  IF NOT v_write_blocked THEN
    RAISE EXCEPTION 'Authenticated client was able to insert into medical-documents/certificates/%%';
  END IF;

  -- 2) Unrelated Patient 2 sees 0 certificate rows and 0 storage objects.
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', v_pat2_uid)::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_pat2_uid::text, true);
  SET LOCAL ROLE authenticated;

  SELECT count(*) INTO v_count FROM public.medical_certificates WHERE id IN (v_cert_signed, v_cert_draft);
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Patient 2 leaked certificate metadata: %', v_count;
  END IF;

  SELECT count(*) INTO v_count FROM storage.objects WHERE bucket_id = 'medical-documents' AND name = v_obj_path;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Patient 2 leaked certificate storage object: %', v_count;
  END IF;

  -- 3) Doctor 1 (active link) sees signed & own draft certificate metadata + signed storage object.
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', v_doc1_uid)::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_doc1_uid::text, true);
  SET LOCAL ROLE authenticated;

  SELECT count(*) INTO v_count FROM public.medical_certificates WHERE id = v_cert_signed;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Expected actively linked Doctor 1 to see signed certificate, got %', v_count;
  END IF;

  SELECT count(*) INTO v_count FROM storage.objects WHERE bucket_id = 'medical-documents' AND name = v_obj_path;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Expected actively linked Doctor 1 to see signed certificate object, got %', v_count;
  END IF;

  -- 4) Doctor 2 (no doctor_patient link) sees 0 metadata rows and 0 storage objects.
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', v_doc2_uid)::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_doc2_uid::text, true);
  SET LOCAL ROLE authenticated;

  SELECT count(*) INTO v_count FROM public.medical_certificates WHERE id IN (v_cert_signed, v_cert_draft);
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Unlinked Doctor 2 leaked certificate metadata: %', v_count;
  END IF;

  SELECT count(*) INTO v_count FROM storage.objects WHERE bucket_id = 'medical-documents' AND name = v_obj_path;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Unlinked Doctor 2 leaked certificate storage object: %', v_count;
  END IF;

  -- 5) Revoking doctor_patient auto-populates ended_at and revokes Doctor 1 access immediately without deleting patient document.
  RESET ROLE;
  UPDATE public.doctor_patient
  SET status = 'inactive'
  WHERE doctor_id = v_doc1_id AND patient_id = v_pat1_id;

  SELECT status, ended_at INTO v_dp_status, v_dp_ended_at
  FROM public.doctor_patient
  WHERE doctor_id = v_doc1_id AND patient_id = v_pat1_id;
  IF v_dp_status <> 'inactive' OR v_dp_ended_at IS NULL THEN
    RAISE EXCEPTION 'Expected trigger to populate ended_at on inactive doctor_patient link';
  END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', v_doc1_uid)::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_doc1_uid::text, true);
  SET LOCAL ROLE authenticated;

  SELECT count(*) INTO v_count FROM public.medical_certificates WHERE id IN (v_cert_signed, v_cert_draft);
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Revoked Doctor 1 retained access to medical_certificates (% rows)', v_count;
  END IF;

  SELECT count(*) INTO v_count FROM storage.objects WHERE bucket_id = 'medical-documents' AND name = v_obj_path;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Revoked Doctor 1 retained access to storage.objects (% rows)', v_count;
  END IF;

  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', v_pat1_uid)::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_pat1_uid::text, true);
  SET LOCAL ROLE authenticated;

  SELECT count(*) INTO v_count FROM public.medical_certificates WHERE id = v_cert_signed;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Patient 1 lost certificate after doctor link revocation';
  END IF;

  SELECT count(*) INTO v_count FROM storage.objects WHERE bucket_id = 'medical-documents' AND name = v_obj_path;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Patient 1 lost storage object after doctor link revocation';
  END IF;

  -- 6) Anon sees 0 rows in both tables/buckets.
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claim.role', 'anon', true);
  SET LOCAL ROLE anon;

  BEGIN
    SELECT count(*) INTO v_count FROM public.medical_certificates WHERE id IN (v_cert_signed, v_cert_draft);
  EXCEPTION WHEN insufficient_privilege THEN
    v_count := 0;
  END;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Anon role saw medical_certificates: %', v_count;
  END IF;

  BEGIN
    SELECT count(*) INTO v_count FROM storage.objects WHERE bucket_id = 'medical-documents' AND name LIKE 'certificates/%';
  EXCEPTION WHEN insufficient_privilege THEN
    v_count := 0;
  END;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Anon role saw certificate storage.objects: %', v_count;
  END IF;

  RESET ROLE;

  -- 7) Reconciliation helper ACL and orphan detection.
  IF has_function_privilege('anon', 'app_private.certificate_storage_reconciliation()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'app_private.certificate_storage_reconciliation()', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'app_private.certificate_storage_reconciliation()', 'EXECUTE') THEN
    RAISE EXCEPTION 'certificate_storage_reconciliation ACL must remain service_role-only';
  END IF;

  SELECT * INTO v_rec_before FROM app_private.certificate_storage_reconciliation();
  INSERT INTO storage.objects (bucket_id, name) VALUES ('medical-documents', v_orphan_path);
  SELECT * INTO v_rec_after FROM app_private.certificate_storage_reconciliation();

  IF v_rec_after.bucket_certificate_objects <> v_rec_before.bucket_certificate_objects + 1
     OR v_rec_after.orphan_storage_objects <> v_rec_before.orphan_storage_objects + 1 THEN
    RAISE EXCEPTION 'Orphan reconciliation mismatch: before=% after=%', v_rec_before, v_rec_after;
  END IF;

  -- 8) Creating a new appointment reactivates a previously revoked doctor_patient link.
  INSERT INTO public.appointments (doctor_id, patient_id, start_time, status)
  VALUES (v_doc1_id, v_pat1_id, now() + interval '1 day', 'scheduled');

  SELECT status, ended_at INTO v_dp_status, v_dp_ended_at
  FROM public.doctor_patient
  WHERE doctor_id = v_doc1_id AND patient_id = v_pat1_id;
  IF v_dp_status <> 'active' OR v_dp_ended_at IS NOT NULL THEN
    RAISE EXCEPTION 'Expected new appointment to reactivate doctor_patient link, got status=%, ended_at=%', v_dp_status, v_dp_ended_at;
  END IF;
END $tests$;

ROLLBACK;
