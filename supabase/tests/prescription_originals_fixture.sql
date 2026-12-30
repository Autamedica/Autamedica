-- Included by isolated transactional SQL contracts. Only Storage metadata is
-- simulated here. The byte round trip is covered by the issuer's Vitest suite.
\ir issuer_mfa_fixture.sql

CREATE OR REPLACE FUNCTION pg_temp.issue_test_prescription(p_rx uuid, p_actor uuid)
RETURNS text LANGUAGE plpgsql AS $fixture$
DECLARE
  r public.prescriptions%ROWTYPE;
  v_license text;
  v_cuir text := '02680042020102000000000000000000000099901';
  v_path text := 'AR/' || p_rx || '/' || gen_random_uuid() || '.pdf';
  v_result text;
BEGIN
  IF current_setting('autamedica.isolated_test', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'isolated database required';
  END IF;
  SELECT * INTO STRICT r FROM public.prescriptions WHERE id = p_rx;
  IF r.supersedes_prescription_id IS NOT NULL THEN
    v_cuir := '02680042020102000000000000000000000099801';
  END IF;
  UPDATE public.doctors SET signature_image_url = 'signature.png', stamp_image_url = 'stamp.png',
    specialty = 'General', refeps_id = 'CI-REFEPS', professional_address = 'Synthetic', enrollment_jurisdiction = 'CABA'
  WHERE id = r.doctor_id RETURNING license_number INTO v_license;
  INSERT INTO public.doctor_licenses(doctor_id,license_number,license_type,status)
    VALUES (r.doctor_id,v_license,'MN','active') ON CONFLICT DO NOTHING;
  IF NOT EXISTS (SELECT FROM app_private.ar_license_evidence
    WHERE doctor_id = r.doctor_id AND evidence_status = 'verified') THEN
    IF NOT public.record_refeps_check(r.doctor_id,'monthly','active',NULL,
      (SELECT revision FROM app_private.refeps_roster WHERE doctor_id = r.doctor_id))
    THEN RAISE EXCEPTION 'Fixture lacks a current credential'; END IF;
  END IF;
  INSERT INTO storage.objects (bucket_id,name,metadata)
    VALUES ('prescription-originals',v_path,'{"size":42,"mimetype":"application/pdf"}');
  PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
  PERFORM set_config('request.jwt.claim.role','service_role',true);
  PERFORM set_config('request.headers','{}',true);
  SET LOCAL ROLE service_role;
  v_result := public.finalize_prescription_pdf(p_rx,p_actor,r.clinical_data,
    jsonb_build_object('prescription_type','standard','medication','Fixture','formulation','Fixture',
      'quantity_units',1,'duration_days',1,'dispense_window_start',current_date,
      'dispense_window_end',current_date+1,'clinical_semaphore','green','is_controlled_substance',false,
      'drug_category','default'),
    jsonb_build_object('doctorId',r.doctor_id,'patientId',r.patient_id,'country','AR','license',v_license,
      'path',v_path,'hash',repeat(CASE WHEN r.supersedes_prescription_id IS NULL THEN 'a' ELSE 'd' END,64),'byteLength',42,'signatureMethod','electronic_verified',
      'cuir',v_cuir,'vendorName','autamedica_renapdis','vendorId',v_cuir,'operation','initial',
      'issuedAt',now(),'expiresAt',now()+interval '1 day',
      'signature',jsonb_build_object('method','ELECTRONIC_ATTRIBUTABLE','refeps_id','CI-REFEPS',
        'signature_image_sha256',repeat('b',64),'stamp_image_sha256',repeat('c',64))));
  RESET ROLE;
  IF v_result IS DISTINCT FROM v_path THEN RAISE EXCEPTION 'finalization failed'; END IF;
  RETURN v_path;
END $fixture$;
