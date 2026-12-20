-- Contract regression test for Issue #1038:
-- 1) prescriptions.signature_method accepts 'electronic_verified'
-- 2) medical_orders has pdf_storage_path, pdf_sha256, signature_method, signature_verified_at + CHECK guards
-- 3) Patients see issued/signed prescriptions & medical_orders and NEVER draft or another patient's rows

BEGIN;

DO $guard$
BEGIN
  IF current_setting('autamedica.isolated_test', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'ar_clinical_documents_pipeline_contract must only run on isolated test databases';
  END IF;
END $guard$;

\ir prescription_originals_fixture.sql

DO $tests$
DECLARE
  v_doc_uid uuid := '00000000-0000-4000-8000-00000000b101';
  v_pat_uid uuid := '00000000-0000-4000-8000-00000000b102';
  v_other_uid uuid := '00000000-0000-4000-8000-00000000b103';
  v_doc_id uuid;
  v_pat_id uuid;
  v_rx_active uuid := '00000000-0000-4000-8000-00000000b201';
  v_rx_draft uuid := '00000000-0000-4000-8000-00000000b202';
  v_ord_signed uuid := '00000000-0000-4000-8000-00000000b301';
  v_ord_draft uuid := '00000000-0000-4000-8000-00000000b302';
  v_hash text := repeat('a', 64);
  v_count int;
  v_bad_caught boolean := false;
  v_path text;
  v_successor uuid;
  v_original public.prescriptions%ROWTYPE;
  v_cancelled public.prescriptions%ROWTYPE;
BEGIN
  INSERT INTO auth.users (id, email) VALUES
    (v_doc_uid, 'pipe-doc-' || v_doc_uid || '@example.invalid'),
    (v_pat_uid, 'pipe-pat-' || v_pat_uid || '@example.invalid'),
    (v_other_uid, 'pipe-other-' || v_other_uid || '@example.invalid');

  UPDATE public.profiles SET role = 'doctor', active = true, sss_validation_status = 'valid'
  WHERE user_id = v_doc_uid;
  UPDATE public.profiles SET role = 'patient', active = true
  WHERE user_id IN (v_pat_uid, v_other_uid);

  INSERT INTO public.doctors (user_id, license_type, license_number, specialty, active)
  VALUES (v_doc_uid, 'MN', 'PIPE-99001', 'Clínica Médica', true)
  ON CONFLICT (user_id) DO UPDATE SET
    license_type = excluded.license_type,
    license_number = excluded.license_number,
    active = true
  RETURNING id INTO v_doc_id;

  INSERT INTO public.patients (user_id, care_country, dni, active)
  VALUES (v_pat_uid, 'AR', '40000102', true)
  ON CONFLICT (user_id) DO UPDATE SET care_country = 'AR', dni = '40000102', active = true
  RETURNING id INTO v_pat_id;

  INSERT INTO public.patients (user_id, care_country, dni, active)
  VALUES (v_other_uid, 'AR', '40000103', true)
  ON CONFLICT (user_id) DO UPDATE SET care_country = 'AR', dni = '40000103', active = true;

  INSERT INTO public.prescriptions (id,doctor_id,patient_id,country_code,status,vendor_name,clinical_data)
  VALUES (v_rx_active,v_doc_id,v_pat_id,'AR','draft','pending','{"items":[]}'),
         (v_rx_draft,v_doc_id,v_pat_id,'AR','draft','pending','{}');

  v_path := pg_temp.issue_test_prescription(v_rx_active,v_doc_uid);
  SELECT * INTO STRICT v_original FROM public.prescriptions WHERE id = v_rx_active;
  IF v_original.pdf_storage_path IS DISTINCT FROM v_path OR v_original.pdf_sha256 IS DISTINCT FROM v_hash
    OR v_original.pdf_byte_length IS DISTINCT FROM 42 OR v_original.pdf_issued_at IS NULL
    OR v_original.pdf_author_user_id IS DISTINCT FROM v_doc_uid OR v_original.pdf_author_license IS DISTINCT FROM 'PIPE-99001'
    OR v_original.pdf_integrity_captured_at IS NULL OR v_original.pdf_integrity_effective_at IS NULL
    OR v_original.pdf_integrity_captured_at < v_original.pdf_integrity_effective_at
    OR v_original.pdf_format_version IS DISTINCT FROM '1'
    OR (SELECT count(*) FROM public.prescription_audit_events WHERE prescription_id = v_rx_active
        AND user_id = v_doc_uid AND signature_hash = v_hash AND event_type IN ('issued','ACT_ELECTRONIC_SIGNATURE')) <> 2
  THEN RAISE EXCEPTION 'Incomplete issuance evidence'; END IF;

  IF has_function_privilege('anon','public.has_prescription_issuance_proof(uuid,text)','EXECUTE')
    OR has_function_privilege('authenticated','public.has_prescription_issuance_proof(uuid,text)','EXECUTE')
  THEN RAISE EXCEPTION 'Private issuance proof exposed'; END IF;
  SET LOCAL ROLE service_role;
  IF public.has_prescription_issuance_proof(v_rx_active,v_hash) IS NOT TRUE
    OR public.has_prescription_issuance_proof(v_rx_draft,v_hash) IS NOT FALSE
    OR public.has_prescription_issuance_proof(v_rx_active,repeat('f',64)) IS NOT FALSE
  THEN RAISE EXCEPTION 'Issuance proof must match the published document'; END IF;
  RESET ROLE;

  PERFORM pg_temp.reserve_test_issuance(v_doc_uid,'order',v_ord_signed);
  INSERT INTO public.medical_orders (
    id, doctor_id, patient_id, status, study_type, practices, cuir, qr_code_content,
    signed_pdf_url, pdf_storage_path, pdf_sha256, signature_method, signature_verified_at
  ) VALUES
    (v_ord_signed, v_doc_id, v_pat_id, 'signed', 'laboratory', '[{"name":"Hemograma"}]'::jsonb,
      'O-PIPE9901', 'https://www.autamedica.com/verify/O-PIPE9901', 'https://example.invalid/ord.pdf',
      'medical-orders/00000000-0000-4000-8000-00000000b301.pdf', v_hash, 'electronic_verified', now()),
    (v_ord_draft, v_doc_id, v_pat_id, 'draft', 'imaging', '[{"name":"Rx Torax"}]'::jsonb,
      NULL, NULL, NULL, NULL, NULL, NULL, NULL);

  BEGIN
    UPDATE public.medical_orders SET pdf_sha256 = 'not-a-sha256' WHERE id = v_ord_signed;
  EXCEPTION WHEN check_violation THEN
    v_bad_caught := true;
  END;
  IF NOT v_bad_caught THEN
    RAISE EXCEPTION 'Expected medical_orders_pdf_sha256_check to reject invalid hash';
  END IF;

  PERFORM set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-00000000b102"}', true);
  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000b102', true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  SELECT count(*) INTO v_count FROM public.prescriptions WHERE id IN (v_rx_active, v_rx_draft);
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Expected patient to see exactly 1 active prescription (not draft), got %', v_count;
  END IF;

  IF EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id='prescription-originals' AND name=v_path)
    THEN RAISE EXCEPTION 'Patient bypassed the hash-checking proxy'; END IF;

  SELECT count(*) INTO v_count FROM public.medical_orders WHERE id IN (v_ord_signed, v_ord_draft);
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Expected patient to see exactly 1 signed order (not draft), got %', v_count;
  END IF;

  PERFORM set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-00000000b103"}', true);
  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000b103', true);
  SELECT count(*) INTO v_count FROM public.prescriptions WHERE id = v_rx_active;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Other patient leaked prescription row: %', v_count;
  END IF;

  IF EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id='prescription-originals' AND name=v_path)
    OR has_function_privilege('authenticated','public.finalize_prescription_pdf(uuid,uuid,jsonb,jsonb,jsonb)','EXECUTE')
    OR has_function_privilege('authenticated','public.cancel_prescription_original(uuid,uuid,text)','EXECUTE')
  THEN RAISE EXCEPTION 'Cross-patient archive or RPC access'; END IF;
  RESET ROLE;
  SET LOCAL ROLE anon;
  IF EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id='prescription-originals' AND name=v_path)
    OR has_function_privilege('anon','public.finalize_prescription_pdf(uuid,uuid,jsonb,jsonb,jsonb)','EXECUTE')
    OR has_function_privilege('anon','public.cancel_prescription_original(uuid,uuid,text)','EXECUTE')
  THEN RAISE EXCEPTION 'Anonymous archive or RPC access'; END IF;
  RESET ROLE;

  PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
  PERFORM set_config('request.jwt.claim.role','service_role',true);
  PERFORM set_config('request.jwt.claim.sub','',true);
  SET LOCAL ROLE service_role;
  BEGIN
    UPDATE public.prescriptions SET clinical_data = '{}' WHERE id = v_rx_active;
    RAISE EXCEPTION 'Modified signed prescription';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.prescriptions SET pdf_sha256 = repeat('e',64) WHERE id = v_rx_active;
    RAISE EXCEPTION 'Modified signed hash';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.prescriptions SET status = 'draft' WHERE id = v_rx_active;
    RAISE EXCEPTION 'Reopened original';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    DELETE FROM public.prescriptions WHERE id = v_rx_active;
    RAISE EXCEPTION 'Deleted signed prescription';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE storage.buckets SET public = true WHERE id = 'prescription-originals';
    RAISE EXCEPTION 'Public archive accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE storage.objects SET metadata = '{}' WHERE bucket_id = 'prescription-originals' AND name = v_path;
    RAISE EXCEPTION 'Changed immutable object';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    DELETE FROM storage.objects WHERE bucket_id = 'prescription-originals' AND name = v_path;
    RAISE EXCEPTION 'Deleted immutable object';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.prescriptions SET status = 'cancelled' WHERE id = v_rx_active;
    RAISE EXCEPTION 'Cancelled without event';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.cancel_prescription_original(v_rx_active,v_other_uid,'Fixture');
    RAISE EXCEPTION 'Other actor cancelled';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  SELECT * INTO v_cancelled FROM public.cancel_prescription_original(v_rx_active,v_doc_uid,'Fixture');
  IF public.has_prescription_issuance_proof(v_rx_active,v_hash) IS NOT FALSE
  THEN RAISE EXCEPTION 'Cancelled issuance still accepted'; END IF;
  IF v_cancelled.status <> 'cancelled'
    OR (to_jsonb(v_cancelled) - ARRAY['status','updated_at'])
       IS DISTINCT FROM (to_jsonb(v_original) - ARRAY['status','updated_at'])
    OR NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'prescription-originals' AND name = v_path)
    OR (SELECT count(*) FROM public.prescription_audit_events WHERE prescription_id=v_rx_active AND event_type='cancelled'
        AND user_id=v_doc_uid AND timestamp IS NOT NULL AND metadata->>'reason'='Fixture' AND signature_hash=v_hash) <> 1
    OR NOT EXISTS (SELECT 1 FROM public.dispensation_orders WHERE prescription_id=v_rx_active AND status='cancelled')
  THEN RAISE EXCEPTION 'Cancelled original or audit changed'; END IF;
  BEGIN
    INSERT INTO public.prescriptions(doctor_id,patient_id,country_code,clinical_data,vendor_name,supersedes_prescription_id)
    SELECT v_doc_id,id,'AR','{}','pending',v_rx_active FROM public.patients WHERE user_id=v_other_uid;
    RAISE EXCEPTION 'Cross-patient correction accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  INSERT INTO public.prescriptions(doctor_id,patient_id,country_code,clinical_data,vendor_name,supersedes_prescription_id)
    VALUES (v_doc_id,v_pat_id,'AR','{}','pending',v_rx_active) RETURNING id INTO v_successor;
  RESET ROLE;
  PERFORM pg_temp.issue_test_prescription(v_successor,v_doc_uid);
  IF NOT EXISTS (
    SELECT 1 FROM public.prescriptions prior
    JOIN public.prescriptions successor ON successor.supersedes_prescription_id=prior.id
    JOIN public.prescription_audit_events e ON e.prescription_id=prior.id
    WHERE prior.id=v_rx_active AND prior.status='cancelled' AND prior.pdf_sha256=v_hash
      AND prior.pdf_storage_path=v_path AND successor.id=v_successor AND successor.status='active'
      AND successor.pdf_sha256<>prior.pdf_sha256 AND successor.pdf_storage_path<>v_path
      AND e.event_type='superseded' AND e.user_id=v_doc_uid AND e.metadata->>'successor'=v_successor::text
  ) THEN RAISE EXCEPTION 'Correction lost predecessor or rewrote original'; END IF;

  -- Simulate a reservation that never reached the issuance trigger.
  IF public.has_prescription_issuance_proof(v_successor,repeat('d',64)) IS NOT TRUE
  THEN RAISE EXCEPTION 'Successor has no proof of its own'; END IF;
  UPDATE app_private.mfa_issuances SET issued_at = NULL WHERE document_id = v_successor;
  IF public.has_prescription_issuance_proof(v_successor,repeat('d',64)) IS NOT FALSE
  THEN RAISE EXCEPTION 'Reservation alone accepted as proof'; END IF;
END $tests$;

ROLLBACK;
