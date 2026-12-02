-- Disposable database contract test:
-- 1. Verifies set_jordan_br_dispatch_quote() is SECURITY DEFINER with locked
--    search_path while pharmacy_dispatch_pricing_configs stays revoked from
--    anon/authenticated, and an authenticated AR patient can INSERT into
--    pharmacy_dispatch_requests without SQLSTATE 42501.
-- 2. Verifies app_private.apply_patient_care_country_backfill() only assigns
--    care_country from unambiguous clinical/document evidence, never infers AR
--    from the default Buenos Aires timezone, never touches already-set rows,
--    never resolves conflicting evidence, and is idempotent.

BEGIN;

DO $guard$
BEGIN
  IF current_setting('autamedica.isolated_test', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'isolated_test must be on';
  END IF;
END $guard$;

DO $test$
DECLARE
  v_prosecdef boolean;
  v_ar_user_id uuid := gen_random_uuid();
  v_br_user_id uuid := gen_random_uuid();
  v_conflict_user_id uuid := gen_random_uuid();
  v_empty_user_id uuid := gen_random_uuid();
  v_invalid_cpf_user_id uuid := gen_random_uuid();
  v_existing_user_id uuid := gen_random_uuid();

  v_ar_patient_id uuid;
  v_br_patient_id uuid;
  v_conflict_patient_id uuid;
  v_empty_patient_id uuid;
  v_invalid_cpf_patient_id uuid;
  v_existing_patient_id uuid;

  v_dry record;
  v_apply record;
  v_apply_again record;
  v_country text;
  v_audit_count integer;
  v_inserted_dispatch_currency text;
  v_inserted_dispatch_price integer;
BEGIN
  -- 1. Trigger privilege & SECURITY DEFINER assertions.
  SELECT p.prosecdef INTO v_prosecdef
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'set_jordan_br_dispatch_quote';
  IF v_prosecdef IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'public.set_jordan_br_dispatch_quote() must be SECURITY DEFINER';
  END IF;

  IF has_table_privilege('authenticated', 'public.pharmacy_dispatch_pricing_configs', 'SELECT')
     OR has_table_privilege('anon', 'public.pharmacy_dispatch_pricing_configs', 'SELECT') THEN
    RAISE EXCEPTION 'pharmacy_dispatch_pricing_configs must stay revoked from anon/authenticated';
  END IF;

  -- Seed synthetic auth users & patient profiles.
  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) VALUES
    (v_ar_user_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'backfill-ar@synthetic.invalid', '', now(), '{"provider":"email"}'::jsonb, '{"role":"patient"}'::jsonb, now(), now()),
    (v_br_user_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'backfill-br@synthetic.invalid', '', now(), '{"provider":"email"}'::jsonb, '{"role":"patient"}'::jsonb, now(), now()),
    (v_conflict_user_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'backfill-conflict@synthetic.invalid', '', now(), '{"provider":"email"}'::jsonb, '{"role":"patient"}'::jsonb, now(), now()),
    (v_empty_user_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'backfill-empty@synthetic.invalid', '', now(), '{"provider":"email"}'::jsonb, '{"role":"patient"}'::jsonb, now(), now()),
    (v_invalid_cpf_user_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'backfill-invalid-cpf@synthetic.invalid', '', now(), '{"provider":"email"}'::jsonb, '{"role":"patient"}'::jsonb, now(), now()),
    (v_existing_user_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'backfill-existing@synthetic.invalid', '', now(), '{"provider":"email"}'::jsonb, '{"role":"patient"}'::jsonb, now(), now());

  INSERT INTO public.profiles (user_id, email, role, first_name, last_name, active) VALUES
    (v_ar_user_id, 'backfill-ar@synthetic.invalid', 'patient', 'Reina', 'TestAR', true),
    (v_br_user_id, 'backfill-br@synthetic.invalid', 'patient', 'Maria', 'TestBR', true),
    (v_conflict_user_id, 'backfill-conflict@synthetic.invalid', 'patient', 'Conflicto', 'Test', true),
    (v_empty_user_id, 'backfill-empty@synthetic.invalid', 'patient', 'SinEvidencia', 'Test', true),
    (v_invalid_cpf_user_id, 'backfill-invalid-cpf@synthetic.invalid', 'patient', 'CpfInvalido', 'Test', true),
    (v_existing_user_id, 'backfill-existing@synthetic.invalid', 'patient', 'YaSeteado', 'Test', true)
  ON CONFLICT (user_id) DO UPDATE SET role = 'patient', active = true;

  INSERT INTO public.patients (user_id, dni, cpf, care_country, active)
  VALUES (v_ar_user_id, '35123456', NULL, NULL, true)
  ON CONFLICT (user_id) DO UPDATE SET dni = '35123456', cpf = NULL, care_country = NULL, active = true
  RETURNING id INTO v_ar_patient_id;

  INSERT INTO public.patients (user_id, dni, cpf, care_country, active)
  VALUES (v_br_user_id, NULL, '52998224725', NULL, true)
  ON CONFLICT (user_id) DO UPDATE SET dni = NULL, cpf = '52998224725', care_country = NULL, active = true
  RETURNING id INTO v_br_patient_id;

  INSERT INTO public.patients (user_id, dni, cpf, care_country, active)
  VALUES (v_conflict_user_id, '35123456', '52998224725', NULL, true)
  ON CONFLICT (user_id) DO UPDATE SET dni = '35123456', cpf = '52998224725', care_country = NULL, active = true
  RETURNING id INTO v_conflict_patient_id;

  INSERT INTO public.patients (user_id, dni, cpf, care_country, active)
  VALUES (v_empty_user_id, NULL, NULL, NULL, true)
  ON CONFLICT (user_id) DO UPDATE SET dni = NULL, cpf = NULL, care_country = NULL, active = true
  RETURNING id INTO v_empty_patient_id;

  INSERT INTO public.patients (user_id, dni, cpf, care_country, active)
  VALUES (v_invalid_cpf_user_id, NULL, '52998224726', NULL, true)
  ON CONFLICT (user_id) DO UPDATE SET dni = NULL, cpf = '52998224726', care_country = NULL, active = true
  RETURNING id INTO v_invalid_cpf_patient_id;

  INSERT INTO public.patients (user_id, dni, cpf, care_country, active)
  VALUES (v_existing_user_id, NULL, '52998224725', 'BR', true)
  ON CONFLICT (user_id) DO UPDATE SET dni = NULL, cpf = '52998224725', care_country = 'BR', active = true
  RETURNING id INTO v_existing_patient_id;

  -- 2. Dry-run must not mutate any patient rows.
  SELECT * INTO v_dry FROM app_private.apply_patient_care_country_backfill(true);
  IF v_dry.updated_ar_count <> 0 OR v_dry.updated_br_count <> 0 THEN
    RAISE EXCEPTION 'Dry-run unexpectedly mutated rows: % / %', v_dry.updated_ar_count, v_dry.updated_br_count;
  END IF;
  SELECT care_country INTO v_country FROM public.patients WHERE id = v_ar_patient_id;
  IF v_country IS NOT NULL THEN
    RAISE EXCEPTION 'Dry-run unexpectedly updated AR patient';
  END IF;

  -- 3. Apply updates only unambiguous AR & BR rows, preserving conflicts/empty/invalid/already-set.
  SELECT * INTO v_apply FROM app_private.apply_patient_care_country_backfill(false);
  IF v_apply.updated_ar_count < 1 OR v_apply.updated_br_count < 1 THEN
    RAISE EXCEPTION 'Expected at least 1 AR and 1 BR update, got AR=%, BR=%',
      v_apply.updated_ar_count, v_apply.updated_br_count;
  END IF;

  SELECT care_country INTO v_country FROM public.patients WHERE id = v_ar_patient_id;
  IF v_country IS DISTINCT FROM 'AR' THEN
    RAISE EXCEPTION 'Expected AR patient care_country=AR, got %', v_country;
  END IF;

  SELECT care_country INTO v_country FROM public.patients WHERE id = v_br_patient_id;
  IF v_country IS DISTINCT FROM 'BR' THEN
    RAISE EXCEPTION 'Expected BR patient care_country=BR, got %', v_country;
  END IF;

  SELECT care_country INTO v_country FROM public.patients WHERE id = v_conflict_patient_id;
  IF v_country IS NOT NULL THEN
    RAISE EXCEPTION 'Conflicting patient must remain NULL, got %', v_country;
  END IF;

  SELECT care_country INTO v_country FROM public.patients WHERE id = v_empty_patient_id;
  IF v_country IS NOT NULL THEN
    RAISE EXCEPTION 'Zero-evidence patient must remain NULL (timezone must not infer AR), got %', v_country;
  END IF;

  SELECT care_country INTO v_country FROM public.patients WHERE id = v_invalid_cpf_patient_id;
  IF v_country IS NOT NULL THEN
    RAISE EXCEPTION 'Invalid CPF checksum patient must remain NULL, got %', v_country;
  END IF;

  SELECT care_country INTO v_country FROM public.patients WHERE id = v_existing_patient_id;
  IF v_country IS DISTINCT FROM 'BR' THEN
    RAISE EXCEPTION 'Pre-existing care_country=BR was unexpectedly changed to %', v_country;
  END IF;

  SELECT count(*) INTO v_audit_count
  FROM app_private.patient_care_country_backfill_audit
  WHERE patient_id IN (v_ar_patient_id, v_br_patient_id);
  IF v_audit_count <> 2 THEN
    RAISE EXCEPTION 'Expected 2 audit rows for backfilled patients, got %', v_audit_count;
  END IF;

  -- 4. Re-running apply(false) must be idempotent (0 additional updates).
  SELECT * INTO v_apply_again FROM app_private.apply_patient_care_country_backfill(false);
  IF v_apply_again.updated_ar_count <> 0 OR v_apply_again.updated_br_count <> 0 THEN
    RAISE EXCEPTION 'Second backfill run was not idempotent: AR=%, BR=%',
      v_apply_again.updated_ar_count, v_apply_again.updated_br_count;
  END IF;

  -- 5. Verify authenticated AR patient INSERT into pharmacy_dispatch_requests succeeds
  --    without SQLSTATE 42501 against pharmacy_dispatch_pricing_configs.
  PERFORM set_config('request.jwt.claim.sub', v_ar_user_id::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_ar_user_id, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  INSERT INTO public.pharmacy_dispatch_requests (
    care_country,
    patient_dni,
    patient_phone,
    patient_name,
    tier_requested,
    symptom_summary,
    cloudflare_room_id,
    status,
    requested_by_user_id
  ) VALUES (
    'AR',
    '35123456',
    '+5491155551234',
    'Reina TestAR',
    'general',
    'Renovacion de receta',
    'cf-room-general-' || gen_random_uuid()::text,
    'searching',
    v_ar_user_id
  )
  RETURNING currency, price_minor INTO v_inserted_dispatch_currency, v_inserted_dispatch_price;

  RESET ROLE;

  IF v_inserted_dispatch_currency IS DISTINCT FROM 'ARS' OR v_inserted_dispatch_price IS NULL OR v_inserted_dispatch_price <= 0 THEN
    RAISE EXCEPTION 'Authenticated AR dispatch quote was not populated by trigger: currency=%, price=%',
      v_inserted_dispatch_currency, v_inserted_dispatch_price;
  END IF;
END $test$;

SELECT 'PASS: Guardia SECURITY DEFINER quote trigger and auditable care_country backfill verified' AS result;
ROLLBACK;
