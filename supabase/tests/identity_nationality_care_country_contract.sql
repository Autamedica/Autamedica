-- Contract regression test for Issue #1046:
-- 1) public.iso_countries enforces uppercase ISO 3166-1 alpha-2 codes and is authenticated-only
-- 2) profiles.nationality_country_code and residence_country_code reject lowercase, free text, and invalid ISO codes
-- 3) nationality != care_country stays separated (e.g. nationality 'UY' with care_country 'AR')
-- 4) updating profile country fields advances updated_at and records a zero-PII audit log entry
-- 5) cross-user and anon access are blocked; aggregate qx report reflects counts without PII

BEGIN;

DO $guard$
BEGIN
  IF current_setting('autamedica.isolated_test', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'identity_nationality_care_country_contract must only run on isolated test databases';
  END IF;
END $guard$;

DO $tests$
DECLARE
  v_pat1_uid uuid := '1046a101-0000-4000-8000-000000000101';
  v_pat2_uid uuid := '1046a102-0000-4000-8000-000000000102';
  v_pat1_id uuid;
  v_updated_at_before timestamptz;
  v_updated_at_after timestamptz;
  v_count bigint;
  v_audit_count bigint;
  v_rejected boolean;
  v_report_before record;
  v_report_after record;
BEGIN
  IF (SELECT count(*) FROM public.iso_countries) <> 249
     OR NOT EXISTS (SELECT 1 FROM public.iso_countries WHERE code = 'AR' AND is_care_country IS TRUE)
     OR NOT EXISTS (SELECT 1 FROM public.iso_countries WHERE code = 'BR' AND is_care_country IS TRUE)
     OR NOT EXISTS (SELECT 1 FROM public.iso_countries WHERE code = 'IN' AND is_care_country IS FALSE)
     OR NOT EXISTS (SELECT 1 FROM public.iso_countries WHERE code = 'UY' AND is_care_country IS FALSE) THEN
    RAISE EXCEPTION 'iso_countries seed missing expected 249-code catalog or AR/BR/IN/UY rows';
  END IF;

  SELECT * INTO v_report_before FROM app_private.identity_country_contract_report();

  INSERT INTO auth.users (id, email) VALUES
    (v_pat1_uid, 'nat-pat1-' || v_pat1_uid || '@example.invalid'),
    (v_pat2_uid, 'nat-pat2-' || v_pat2_uid || '@example.invalid');

  UPDATE public.profiles
  SET role = 'patient', active = true, deleted_at = NULL
  WHERE user_id IN (v_pat1_uid, v_pat2_uid);

  INSERT INTO public.patients (user_id, care_country, dni, active)
  VALUES (v_pat1_uid, 'AR', '40104601', true)
  ON CONFLICT (user_id) DO UPDATE SET care_country = 'AR', dni = '40104601', active = true
  RETURNING id INTO v_pat1_id;

  INSERT INTO public.patients (user_id, care_country, dni, active)
  VALUES (v_pat2_uid, 'BR', '40104602', true)
  ON CONFLICT (user_id) DO UPDATE SET care_country = 'BR', active = true;

  -- 1) Reject lowercase, free-text, and unsupported ISO codes.
  v_rejected := false;
  BEGIN
    UPDATE public.profiles SET nationality_country_code = 'uy' WHERE user_id = v_pat1_uid;
  EXCEPTION WHEN check_violation OR foreign_key_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'Lowercase ISO code was accepted on profiles.nationality_country_code';
  END IF;

  v_rejected := false;
  BEGIN
    UPDATE public.profiles SET nationality_country_code = 'Uruguay' WHERE user_id = v_pat1_uid;
  EXCEPTION WHEN check_violation OR foreign_key_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'Free-text country was accepted on profiles.nationality_country_code';
  END IF;

  v_rejected := false;
  BEGIN
    UPDATE public.profiles SET residence_country_code = 'XX' WHERE user_id = v_pat1_uid;
  EXCEPTION WHEN check_violation OR foreign_key_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'Unsupported ISO code XX was accepted on profiles.residence_country_code';
  END IF;

  -- 2) Set valid ISO nationality != care_country as the authenticated user.
  SELECT updated_at INTO v_updated_at_before FROM public.profiles WHERE user_id = v_pat1_uid;
  UPDATE public.profiles SET updated_at = now() - interval '1 hour' WHERE user_id = v_pat1_uid;
  SELECT updated_at INTO v_updated_at_before FROM public.profiles WHERE user_id = v_pat1_uid;

  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', v_pat1_uid)::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_pat1_uid::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  PERFORM pg_sleep(0.01);

  UPDATE public.profiles
  SET nationality_country_code = 'UY',
      residence_country_code = 'AR'
  WHERE user_id = v_pat1_uid;

  RESET ROLE;

  SELECT updated_at INTO v_updated_at_after FROM public.profiles WHERE user_id = v_pat1_uid;
  IF v_updated_at_after <= v_updated_at_before THEN
    RAISE EXCEPTION 'Expected profile country update trigger to advance updated_at';
  END IF;

  IF (SELECT care_country FROM public.patients WHERE id = v_pat1_id) <> 'AR' THEN
    RAISE EXCEPTION 'Patient care_country mutated unexpectedly when nationality changed to UY';
  END IF;

  SELECT count(*) INTO v_audit_count
  FROM public.audit_logs
  WHERE action = 'profile_country_identity_updated'
    AND resource_type = 'profile'
    AND resource_id = v_pat1_uid
    AND metadata->>'new_nationality_country_code' = 'UY'
    AND metadata->>'new_residence_country_code' = 'AR';
  IF v_audit_count <> 1 THEN
    RAISE EXCEPTION 'Expected 1 zero-PII audit_logs entry for profile country change, got %', v_audit_count;
  END IF;

  -- 3) Cross-user RLS isolation.
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', v_pat2_uid)::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_pat2_uid::text, true);
  SET LOCAL ROLE authenticated;

  SELECT count(*) INTO v_count FROM public.profiles WHERE user_id = v_pat1_uid;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Other user leaked profile row: %', v_count;
  END IF;

  UPDATE public.profiles SET nationality_country_code = 'BR' WHERE user_id = v_pat1_uid;
  RESET ROLE;

  IF (SELECT nationality_country_code FROM public.profiles WHERE user_id = v_pat1_uid) <> 'UY' THEN
    RAISE EXCEPTION 'Cross-user UPDATE altered patient 1 nationality_country_code';
  END IF;

  -- 4) Anon lockdown on iso_countries, profiles, patients.
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claim.role', 'anon', true);
  SET LOCAL ROLE anon;

  BEGIN
    SELECT count(*) INTO v_count FROM public.iso_countries;
  EXCEPTION WHEN insufficient_privilege THEN
    v_count := 0;
  END;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Anon role can read public.iso_countries: %', v_count;
  END IF;

  BEGIN
    SELECT count(*) INTO v_count FROM public.profiles WHERE user_id = v_pat1_uid;
  EXCEPTION WHEN insufficient_privilege THEN
    v_count := 0;
  END;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Anon role can read public.profiles: %', v_count;
  END IF;

  RESET ROLE;

  -- 5) Aggregate qx report verification and service_role-only ACL.
  IF has_function_privilege('anon', 'app_private.identity_country_contract_report()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'app_private.identity_country_contract_report()', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'app_private.identity_country_contract_report()', 'EXECUTE') THEN
    RAISE EXCEPTION 'identity_country_contract_report ACL must stay service_role-only';
  END IF;

  SELECT * INTO v_report_after FROM app_private.identity_country_contract_report();
  IF v_report_after.profiles_with_nationality <> v_report_before.profiles_with_nationality + 1
     OR v_report_after.patients_nationality_differs_care_country <> v_report_before.patients_nationality_differs_care_country + 1 THEN
    RAISE EXCEPTION 'Unexpected identity country qx report delta: before=% after=%', v_report_before, v_report_after;
  END IF;
END $tests$;

ROLLBACK;
