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
BEGIN
  INSERT INTO auth.users (id, email) VALUES
    (v_doc_uid, 'pipe-doc-' || v_doc_uid || '@example.invalid'),
    (v_pat_uid, 'pipe-pat-' || v_pat_uid || '@example.invalid'),
    (v_other_uid, 'pipe-other-' || v_other_uid || '@example.invalid');

  UPDATE public.profiles SET role = 'doctor', active = true, sss_validation_status = 'valid'
  WHERE user_id = v_doc_uid;
  UPDATE public.profiles SET role = 'patient', active = true
  WHERE user_id IN (v_pat_uid, v_other_uid);

  INSERT INTO public.doctors (user_id, care_country, license_type, license_number, specialty, active)
  VALUES (v_doc_uid, 'AR', 'MN', 'PIPE-99001', 'Clínica Médica', true)
  ON CONFLICT (user_id) DO UPDATE SET
    care_country = excluded.care_country,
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

  INSERT INTO public.prescriptions (
    id, doctor_id, patient_id, country_code, status, cuir, vendor_name, vendor_id,
    signature_method, pdf_sha256, pdf_storage_path, signed_pdf_url, clinical_data
  ) VALUES
    (v_rx_active, v_doc_id, v_pat_id, 'AR', 'active', '02680042020102000000000000000000000099901',
      'autamedica_renapdis', '02680042020102000000000000000000000099901',
      'electronic_verified', v_hash, 'prescriptions/02680042020102000000000000000000000099901/rx.pdf',
      'https://example.invalid/rx.pdf', '{"items":[{"generic_name":"Ibuprofeno"}]}'::jsonb),
    (v_rx_draft, v_doc_id, v_pat_id, 'AR', 'draft', NULL,
      'autamedica_renapdis', NULL, NULL, NULL, NULL, NULL, '{"items":[{"generic_name":"Borrador"}]}'::jsonb);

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

  RESET ROLE;
END $tests$;

ROLLBACK;
