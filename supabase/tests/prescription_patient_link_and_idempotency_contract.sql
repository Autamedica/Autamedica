-- Contract regression test for Issue #1065:
-- 1) Inserting into public.prescriptions automatically establishes/reactivates an active public.doctor_patient link.
-- 2) (doctor_id, idempotency_key) enforces per-doctor idempotency while allowing NULL or distinct keys.
-- 3) chk_prescriptions_idempotency_key_len rejects short idempotency keys.
-- 4) Legacy public.medical_records rows with type = 'prescription' reject NULL patient_id (SQLSTATE 23502).
-- 5) RLS on public.prescriptions restricts visibility to the owning patient/doctor and hides other patients' rows.

BEGIN;

DO $guard$
BEGIN
  IF current_setting('autamedica.isolated_test', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'prescription_patient_link_and_idempotency_contract must only run on isolated test databases';
  END IF;
END $guard$;

\ir prescription_originals_fixture.sql

DO $tests$
DECLARE
  v_doc1_uid uuid := '1065d101-0000-4000-8000-00000000a101';
  v_doc2_uid uuid := '1065d102-0000-4000-8000-00000000a102';
  v_pat1_uid uuid := '1065a201-0000-4000-8000-00000000a201';
  v_pat2_uid uuid := '1065a202-0000-4000-8000-00000000a202';
  v_pat3_uid uuid := '1065a203-0000-4000-8000-00000000a203';
  v_doc1_id uuid;
  v_doc2_id uuid;
  v_pat1_id uuid;
  v_pat2_id uuid;
  v_pat3_id uuid;
  v_rx_1 uuid := '1065f301-0000-4000-8000-00000000a301';
  v_rx_2 uuid := '1065f302-0000-4000-8000-00000000a302';
  v_rx_3 uuid := '1065f303-0000-4000-8000-00000000a303';
  v_dp_status text;
  v_dp_ended_at timestamptz;
  v_dup_caught boolean := false;
  v_short_caught boolean := false;
  v_legacy_orphan_caught boolean := false;
  v_count bigint;
BEGIN
  INSERT INTO auth.users (id, email) VALUES
    (v_doc1_uid, 'rx-doc1-' || v_doc1_uid || '@example.invalid'),
    (v_doc2_uid, 'rx-doc2-' || v_doc2_uid || '@example.invalid'),
    (v_pat1_uid, 'rx-pat1-' || v_pat1_uid || '@example.invalid'),
    (v_pat2_uid, 'rx-pat2-' || v_pat2_uid || '@example.invalid'),
    (v_pat3_uid, 'rx-pat3-' || v_pat3_uid || '@example.invalid');

  UPDATE public.profiles
  SET role = 'doctor', active = true, deleted_at = NULL, sss_validation_status = 'valid'
  WHERE user_id IN (v_doc1_uid, v_doc2_uid);

  UPDATE public.profiles
  SET role = 'patient', active = true, deleted_at = NULL
  WHERE user_id IN (v_pat1_uid, v_pat2_uid, v_pat3_uid);

  INSERT INTO public.doctors (user_id, license_type, license_number, specialty, active)
  VALUES (v_doc1_uid, 'MN', 'RX-106501', 'Clínica Médica', true)
  ON CONFLICT (user_id) DO UPDATE SET
    license_type = excluded.license_type,
    license_number = excluded.license_number,
    active = true
  RETURNING id INTO v_doc1_id;

  INSERT INTO public.doctors (user_id, license_type, license_number, specialty, active)
  VALUES (v_doc2_uid, 'MN', 'RX-106502', 'Clínica Médica', true)
  ON CONFLICT (user_id) DO UPDATE SET
    license_type = excluded.license_type,
    license_number = excluded.license_number,
    active = true
  RETURNING id INTO v_doc2_id;

  INSERT INTO public.patients (user_id, care_country, dni, active)
  VALUES (v_pat1_uid, 'AR', '41106501', true)
  ON CONFLICT (user_id) DO UPDATE SET care_country = 'AR', dni = '41106501', active = true
  RETURNING id INTO v_pat1_id;

  INSERT INTO public.patients (user_id, care_country, dni, active)
  VALUES (v_pat2_uid, 'AR', '41106502', true)
  ON CONFLICT (user_id) DO UPDATE SET care_country = 'AR', dni = '41106502', active = true
  RETURNING id INTO v_pat2_id;

  INSERT INTO public.patients (user_id, care_country, dni, active)
  VALUES (v_pat3_uid, 'AR', '41106503', true)
  ON CONFLICT (user_id) DO UPDATE SET care_country = 'AR', dni = '41106503', active = true
  RETURNING id INTO v_pat3_id;

  -- Ensure no initial doctor_patient link exists between v_doc1_id and v_pat1_id.
  DELETE FROM public.doctor_patient WHERE doctor_id = v_doc1_id AND patient_id = v_pat1_id;

  -- 1) Inserting a prescription auto-establishes active doctor_patient link.
  INSERT INTO public.prescriptions (
    id, doctor_id, patient_id, country_code, status, cuir, vendor_name, vendor_id,
    idempotency_key, clinical_data
  ) VALUES (
    v_rx_1, v_doc1_id, v_pat1_id, 'AR', 'draft', NULL, 'pending', NULL,
    'idem-key-1065-first', '{"medication_name":"Ibuprofeno","items":[{"generic_name":"Ibuprofeno"}]}'::jsonb
  );

  SELECT status, ended_at INTO v_dp_status, v_dp_ended_at
  FROM public.doctor_patient
  WHERE doctor_id = v_doc1_id AND patient_id = v_pat1_id;

  IF NOT FOUND OR v_dp_status <> 'active' OR v_dp_ended_at IS NOT NULL THEN
    RAISE EXCEPTION 'Expected active doctor_patient link on prescription insert (status=%, ended_at=%)', v_dp_status, v_dp_ended_at;
  END IF;

  -- 2) Reactivate ended doctor_patient link on a subsequent prescription insert.
  UPDATE public.doctor_patient
  SET status = 'inactive', ended_at = now()
  WHERE doctor_id = v_doc1_id AND patient_id = v_pat1_id;

  INSERT INTO public.prescriptions (
    id, doctor_id, patient_id, country_code, status, cuir, vendor_name, vendor_id,
    idempotency_key, clinical_data
  ) VALUES (
    v_rx_2, v_doc1_id, v_pat1_id, 'AR', 'draft', NULL, 'pending', NULL,
    NULL, '{"medication_name":"Paracetamol","items":[{"generic_name":"Paracetamol"}]}'::jsonb
  );

  SELECT status, ended_at INTO v_dp_status, v_dp_ended_at
  FROM public.doctor_patient
  WHERE doctor_id = v_doc1_id AND patient_id = v_pat1_id;

  IF v_dp_status <> 'active' OR v_dp_ended_at IS NOT NULL THEN
    RAISE EXCEPTION 'Expected ended doctor_patient link to reactivate on prescription insert';
  END IF;

  -- 3) Duplicate (doctor_id, idempotency_key) must fail; distinct doctor with same key succeeds.
  BEGIN
    INSERT INTO public.prescriptions (
      doctor_id, patient_id, country_code, status, vendor_name, idempotency_key, clinical_data
    ) VALUES (
      v_doc1_id, v_pat1_id, 'AR', 'draft', 'pending', 'idem-key-1065-first',
      '{"medication_name":"Duplicado","items":[{"generic_name":"Duplicado"}]}'::jsonb
    );
  EXCEPTION WHEN unique_violation THEN
    v_dup_caught := true;
  END;
  IF NOT v_dup_caught THEN
    RAISE EXCEPTION 'Expected duplicate (doctor_id, idempotency_key) to raise unique_violation';
  END IF;

  -- Distinct doctor using same key string must still be allowed.
  INSERT INTO public.prescriptions (
    doctor_id, patient_id, country_code, status, vendor_name, idempotency_key, clinical_data
  ) VALUES (
    v_doc2_id, v_pat2_id, 'AR', 'draft', 'pending', 'idem-key-1065-first',
    '{"medication_name":"Otro medico","items":[{"generic_name":"Otro medico"}]}'::jsonb
  );

  -- 4) Short idempotency_key must raise check_violation.
  BEGIN
    INSERT INTO public.prescriptions (
      doctor_id, patient_id, country_code, status, vendor_name, idempotency_key, clinical_data
    ) VALUES (
      v_doc1_id, v_pat1_id, 'AR', 'draft', 'pending', 'short',
      '{"medication_name":"ShortKey","items":[{"generic_name":"ShortKey"}]}'::jsonb
    );
  EXCEPTION WHEN check_violation THEN
    v_short_caught := true;
  END;
  IF NOT v_short_caught THEN
    RAISE EXCEPTION 'Expected short idempotency_key to raise check_violation';
  END IF;

  -- 5) Legacy medical_records prescription with NULL patient_id must fail (SQLSTATE 23502).
  BEGIN
    INSERT INTO public.medical_records (patient_id, doctor_id, type, title, content)
    VALUES (NULL, v_doc1_id, 'prescription', 'Orphan Rx', '{}'::jsonb);
  EXCEPTION WHEN not_null_violation THEN
    v_legacy_orphan_caught := true;
  END;
  IF NOT v_legacy_orphan_caught THEN
    RAISE EXCEPTION 'Expected medical_records type=prescription with NULL patient_id to raise 23502';
  END IF;

  PERFORM pg_temp.issue_test_prescription(v_rx_1, v_doc1_uid);

  -- 6) RLS visibility: owning patient reads active prescription; unrelated patient reads 0 rows.
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', v_pat1_uid)::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_pat1_uid::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  SELECT count(*) INTO v_count FROM public.prescriptions WHERE id = v_rx_1;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Expected owning patient to read active prescription, got %', v_count;
  END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', v_pat2_uid)::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_pat2_uid::text, true);
  SELECT count(*) INTO v_count FROM public.prescriptions WHERE id = v_rx_1;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Expected unrelated patient to read 0 rows for another patient prescription, got %', v_count;
  END IF;

  RESET ROLE;

  -- 7) Filtered backfill skips legacy/inactive pairs without hitting 42501 care_country_mismatch_or_unset,
  -- while still establishing missing active links for active same-country pairs.
  INSERT INTO public.prescriptions (
    id, doctor_id, patient_id, country_code, status, cuir, vendor_name, vendor_id,
    idempotency_key, clinical_data
  ) VALUES (
    v_rx_3, v_doc2_id, v_pat3_id, 'AR', 'draft', NULL, 'pending', NULL,
    NULL, '{"medication_name":"Amoxicilina","items":[{"generic_name":"Amoxicilina"}]}'::jsonb
  );

  DELETE FROM public.doctor_patient
  WHERE doctor_id = v_doc2_id AND patient_id IN (v_pat2_id, v_pat3_id);

  UPDATE public.patients
  SET active = false
  WHERE id = v_pat3_id;

  INSERT INTO public.doctor_patient (doctor_id, patient_id, status, ended_at)
  SELECT DISTINCT p.doctor_id, p.patient_id, 'active', NULL::timestamptz
  FROM public.prescriptions p
  JOIN public.doctors d ON d.id = p.doctor_id
  JOIN public.patients pt ON pt.id = p.patient_id
  WHERE p.doctor_id IS NOT NULL
    AND p.patient_id IS NOT NULL
    AND p.status <> 'cancelled'
    AND d.active IS TRUE
    AND pt.active IS TRUE
    AND d.care_country IS NOT NULL
    AND pt.care_country = d.care_country
  ON CONFLICT (doctor_id, patient_id) DO UPDATE
    SET status = 'active',
        ended_at = NULL
    WHERE public.doctor_patient.status <> 'active'
       OR public.doctor_patient.ended_at IS NOT NULL;

  SELECT count(*) INTO v_count
  FROM public.doctor_patient
  WHERE doctor_id = v_doc2_id AND patient_id = v_pat2_id AND status = 'active' AND ended_at IS NULL;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Expected filtered backfill to restore active same-country doctor_patient link, got %', v_count;
  END IF;

  SELECT count(*) INTO v_count
  FROM public.doctor_patient
  WHERE doctor_id = v_doc2_id AND patient_id = v_pat3_id;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Expected filtered backfill to skip inactive patient link, got %', v_count;
  END IF;
END $tests$;

ROLLBACK;
