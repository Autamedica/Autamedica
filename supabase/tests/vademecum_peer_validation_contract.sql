-- Disposable local DB ONLY. Contract tests for #1092 (Vademecum A):
--   1. Zero anon privileges on new tables/RPCs; zero TRUNCATE/TRIGGER/REFERENCES for authenticated/anon.
--   2. Status constraint contains no central approval gate ('pending_approval').
--   3. Rejects unverified doctors and patients with 42501.
--   4. Rejects pending_clinical_approval interactions (22023); accepts published drug and family interactions.
--   5. Immediate validity on save, 1 row per (interaction_id, doctor_id), updates increment revision_number,
--      and history/peer-events tables are immutable (22000 on UPDATE/DELETE).
--   6. RLS isolation: Doctor B cannot update/delete Doctor A's validation row.
--   7. Global consensus count separated from opt-in (doctors.public_profile_enabled).
--   8. Configurable TOP_FEATURED_VALIDATORS cap never closes validation and prioritizes nuance over fastest click.
--   9. Peer revert/restore quorum (2 distinct peers), self-moderation blocked, locked author cannot self-reopen,
--      and editor intervention (editor_revert / abuse_clear) audited in history.
--  10. Automatic anti-abuse burst flag excludes rapid-fire submissions (5 in 60s) from active consensus.
--  11. Queue prioritization (contraindicated before minor) and live coverage scoped to approved_published only.

BEGIN;
\ir issuer_mfa_fixture.sql

DO $guard$
BEGIN
  IF current_setting('autamedica.isolated_test', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'vademecum_peer_validation_contract must only run on isolated test databases';
  END IF;
END $guard$;

-- 1. Privilege and schema-contract checks
DO $privileges_and_constraints$
DECLARE
  v_tbl text;
  v_fn regprocedure;
  v_status_def text;
BEGIN
  FOREACH v_tbl IN ARRAY ARRAY[
    'public.vademecum_validation_config',
    'public.vademecum_interaction_validations',
    'public.vademecum_interaction_validation_history',
    'public.vademecum_validation_peer_events'
  ] LOOP
    IF has_table_privilege('anon', v_tbl, 'SELECT')
       OR has_table_privilege('anon', v_tbl, 'INSERT')
       OR has_table_privilege('anon', v_tbl, 'UPDATE')
       OR has_table_privilege('anon', v_tbl, 'DELETE')
       OR has_table_privilege('anon', v_tbl, 'TRUNCATE')
       OR has_table_privilege('anon', v_tbl, 'TRIGGER')
       OR has_table_privilege('anon', v_tbl, 'REFERENCES')
    THEN
      RAISE EXCEPTION 'FAIL: anon unexpectedly has table privilege on %', v_tbl;
    END IF;

    IF has_table_privilege('authenticated', v_tbl, 'DELETE')
       OR has_table_privilege('authenticated', v_tbl, 'TRUNCATE')
       OR has_table_privilege('authenticated', v_tbl, 'TRIGGER')
       OR has_table_privilege('authenticated', v_tbl, 'REFERENCES')
    THEN
      RAISE EXCEPTION 'FAIL: authenticated has forbidden privilege on %', v_tbl;
    END IF;
  END LOOP;

  FOREACH v_fn IN ARRAY ARRAY[
    'public.get_vademecum_validation_config_int(text,integer)'::regprocedure,
    'public.get_vademecum_top_featured_limit()'::regprocedure,
    'app_private.current_verified_doctor_id()'::regprocedure,
    'public.get_vademecum_interaction_consensus(text,boolean)'::regprocedure,
    'public.upsert_vademecum_interaction_validation(text,text,text,integer)'::regprocedure,
    'public.record_vademecum_validation_peer_event(uuid,text,text)'::regprocedure,
    'public.get_vademecum_validation_coverage()'::regprocedure,
    'public.get_vademecum_validation_queue(text,text,boolean,text,integer,integer)'::regprocedure
  ] LOOP
    IF has_function_privilege('anon', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'FAIL: anon must not execute %', v_fn;
    END IF;
    IF NOT has_function_privilege('authenticated', v_fn, 'EXECUTE')
       OR NOT has_function_privilege('service_role', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'FAIL: missing authenticated/service_role execute on %', v_fn;
    END IF;
  END LOOP;

  IF has_function_privilege('anon', 'app_private.backfill_vademecum_validator_public_profiles()'::regprocedure, 'EXECUTE')
     OR has_function_privilege('authenticated', 'app_private.backfill_vademecum_validator_public_profiles()'::regprocedure, 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'app_private.backfill_vademecum_validator_public_profiles()'::regprocedure, 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: app_private.backfill_vademecum_validator_public_profiles() must be service_role-only';
  END IF;

  IF (SELECT public.get_vademecum_top_featured_limit()) <> 20 THEN
    RAISE EXCEPTION 'FAIL: expected default TOP_FEATURED_VALIDATORS = 20';
  END IF;

  SELECT string_agg(pg_get_constraintdef(c.oid), ' | ')
  INTO v_status_def
  FROM pg_constraint c
  WHERE c.conrelid = 'public.vademecum_interaction_validations'::regclass
    AND c.contype = 'c';

  IF v_status_def ILIKE '%pending_approval%' OR v_status_def NOT ILIKE '%reverted_by_peer%' THEN
    RAISE EXCEPTION 'FAIL: unexpected status constraint definition: %', v_status_def;
  END IF;
END $privileges_and_constraints$;

-- 2. Full behavioral matrix using synthetic doctors/patient/admin
DO $behavior$
DECLARE
  v_suffix text := replace(gen_random_uuid()::text, '-', '');
  v_doc1_uid uuid := gen_random_uuid();
  v_doc2_uid uuid := gen_random_uuid();
  v_doc3_uid uuid := gen_random_uuid();
  v_doc_auto_uid uuid := gen_random_uuid();
  v_doc_prior_uid uuid := gen_random_uuid();
  v_doc_pre_optout_uid uuid := gen_random_uuid();
  v_doc_bf_repair_uid uuid := gen_random_uuid();
  v_doc_bf_optout_uid uuid := gen_random_uuid();
  v_doc_bf_post_optout_uid uuid := gen_random_uuid();
  v_doc_bf_nonval_uid uuid := gen_random_uuid();
  v_doc_burst_uid uuid := gen_random_uuid();
  v_doc_unver_uid uuid := gen_random_uuid();
  v_pat_uid uuid := gen_random_uuid();
  v_admin_uid uuid := gen_random_uuid();

  v_doc1_id uuid := gen_random_uuid();
  v_doc2_id uuid := gen_random_uuid();
  v_doc3_id uuid := gen_random_uuid();
  v_doc_auto_id uuid := gen_random_uuid();
  v_doc_prior_id uuid := gen_random_uuid();
  v_doc_pre_optout_id uuid := gen_random_uuid();
  v_doc_bf_repair_id uuid := gen_random_uuid();
  v_doc_bf_optout_id uuid := gen_random_uuid();
  v_doc_bf_post_optout_id uuid := gen_random_uuid();
  v_doc_bf_nonval_id uuid := gen_random_uuid();
  v_doc_burst_id uuid := gen_random_uuid();
  v_doc_unver_id uuid := gen_random_uuid();
  v_auto_enabled boolean;
  v_auto_opt_out boolean;
  v_auto_opt_out_at timestamptz;
  v_repaired_count int;
  v_pub_validators jsonb;
  v_pub_profile jsonb;
  v_pub_detail jsonb;
  v_pub_sitemap jsonb;

  v_pub_drug_int text;
  v_pub_family_int text;
  v_pending_int text;
  v_extra_ints text[];

  v_val1_id uuid;
  v_res jsonb;
  v_cov jsonb;
  v_queue jsonb;
  v_raised boolean;
  v_rows int;
  v_idx int;
BEGIN
  -- Locate published drug, published family, pending interaction, and 5 distinct published interactions dynamically.
  SELECT id INTO v_pub_drug_int
  FROM public.vademecum_drug_interactions
  WHERE id = 'INT-CH27-ETANOL-METOPROLOL'
    AND publication_status = 'approved_published'
  LIMIT 1;
  IF v_pub_drug_int IS NULL THEN
    SELECT id INTO v_pub_drug_int
    FROM public.vademecum_drug_interactions
    WHERE target_type = 'drug' AND publication_status = 'approved_published'
    ORDER BY id LIMIT 1;
  END IF;

  SELECT id INTO v_pub_family_int
  FROM public.vademecum_drug_interactions
  WHERE target_type = 'family' AND publication_status = 'approved_published'
  ORDER BY id LIMIT 1;

  SELECT id INTO v_pending_int
  FROM public.vademecum_drug_interactions
  WHERE publication_status = 'pending_clinical_approval'
  ORDER BY id LIMIT 1;

  SELECT array_agg(id ORDER BY id) INTO v_extra_ints
  FROM (
    SELECT id
    FROM public.vademecum_drug_interactions
    WHERE publication_status = 'approved_published'
      AND id <> v_pub_drug_int
      AND id <> v_pub_family_int
    ORDER BY id
    LIMIT 5
  ) s;

  IF v_pub_drug_int IS NULL OR v_pub_family_int IS NULL OR v_pending_int IS NULL OR array_length(v_extra_ints, 1) < 5 THEN
    RAISE EXCEPTION 'FAIL: missing seeded vademecum interactions for test matrix';
  END IF;

  -- Create synthetic auth users (zero PII)
  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) VALUES
    (v_doc1_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'vad-doc1-' || v_suffix || '@synthetic.invalid', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now()),
    (v_doc2_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'vad-doc2-' || v_suffix || '@synthetic.invalid', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now()),
    (v_doc3_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'vad-doc3-' || v_suffix || '@synthetic.invalid', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now()),
    (v_doc_burst_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'vad-burst-' || v_suffix || '@synthetic.invalid', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now()),
    (v_doc_unver_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'vad-unver-' || v_suffix || '@synthetic.invalid', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now()),
    (v_pat_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'vad-pat-' || v_suffix || '@synthetic.invalid', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"patient"}'::jsonb, now(), now()),
    (v_admin_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'vad-admin-' || v_suffix || '@synthetic.invalid', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"admin"}'::jsonb, now(), now());

  UPDATE public.profiles SET role = 'doctor', active = true, first_name = 'Sint', last_name = 'Uno' WHERE user_id = v_doc1_uid;
  UPDATE public.profiles SET role = 'doctor', active = true, first_name = 'Sint', last_name = 'Dos' WHERE user_id = v_doc2_uid;
  UPDATE public.profiles SET role = 'doctor', active = true, first_name = 'Sint', last_name = 'Tres' WHERE user_id = v_doc3_uid;
  UPDATE public.profiles SET role = 'doctor', active = true, first_name = 'Sint', last_name = 'Burst' WHERE user_id = v_doc_burst_uid;
  UPDATE public.profiles SET role = 'doctor', active = true, sss_validation_status = 'pending_review' WHERE user_id = v_doc_unver_uid;
  UPDATE public.profiles SET role = 'patient', active = true WHERE user_id = v_pat_uid;
  UPDATE public.profiles SET role = 'admin', active = true WHERE user_id = v_admin_uid;

  INSERT INTO public.doctors (id, user_id, license_type, license_number, uf_brazil, specialty, active, public_profile_enabled, public_profile_updated_by)
  VALUES (v_doc1_id, v_doc1_uid, 'CRM', 'V1092-1-' || left(v_suffix, 6), 'SP', 'Cardiologia', true, true, v_doc1_uid)
  ON CONFLICT (user_id) DO UPDATE SET
    license_type = EXCLUDED.license_type,
    license_number = EXCLUDED.license_number,
    uf_brazil = EXCLUDED.uf_brazil,
    specialty = EXCLUDED.specialty,
    active = EXCLUDED.active,
    public_profile_enabled = EXCLUDED.public_profile_enabled,
    public_profile_updated_by = EXCLUDED.public_profile_updated_by
  RETURNING id INTO v_doc1_id;

  INSERT INTO public.doctors (id, user_id, license_type, license_number, uf_brazil, specialty, active, public_profile_enabled, public_profile_updated_by)
  VALUES (v_doc2_id, v_doc2_uid, 'CRM', 'V1092-2-' || left(v_suffix, 6), 'RJ', 'Clínica Médica', true, true, v_doc2_uid)
  ON CONFLICT (user_id) DO UPDATE SET
    license_type = EXCLUDED.license_type,
    license_number = EXCLUDED.license_number,
    uf_brazil = EXCLUDED.uf_brazil,
    specialty = EXCLUDED.specialty,
    active = EXCLUDED.active,
    public_profile_enabled = EXCLUDED.public_profile_enabled,
    public_profile_updated_by = EXCLUDED.public_profile_updated_by
  RETURNING id INTO v_doc2_id;

  INSERT INTO public.doctors (id, user_id, license_type, license_number, uf_brazil, specialty, active, public_profile_enabled, public_profile_opt_out, public_profile_updated_by)
  VALUES (v_doc3_id, v_doc3_uid, 'CRM', 'V1092-3-' || left(v_suffix, 6), 'RS', 'Clínica Médica', true, false, true, v_doc3_uid)
  ON CONFLICT (user_id) DO UPDATE SET
    license_type = EXCLUDED.license_type,
    license_number = EXCLUDED.license_number,
    uf_brazil = EXCLUDED.uf_brazil,
    specialty = EXCLUDED.specialty,
    active = EXCLUDED.active,
    public_profile_enabled = EXCLUDED.public_profile_enabled,
    public_profile_opt_out = EXCLUDED.public_profile_opt_out,
    public_profile_updated_by = EXCLUDED.public_profile_updated_by
  RETURNING id INTO v_doc3_id;

  INSERT INTO public.doctors (id, user_id, license_type, license_number, uf_brazil, specialty, active, public_profile_enabled, public_profile_updated_by)
  VALUES (v_doc_burst_id, v_doc_burst_uid, 'CRM', 'V1092-4-' || left(v_suffix, 6), 'MG', 'Clínica Médica', true, true, v_doc_burst_uid)
  ON CONFLICT (user_id) DO UPDATE SET
    license_type = EXCLUDED.license_type,
    license_number = EXCLUDED.license_number,
    uf_brazil = EXCLUDED.uf_brazil,
    specialty = EXCLUDED.specialty,
    active = EXCLUDED.active,
    public_profile_enabled = EXCLUDED.public_profile_enabled,
    public_profile_updated_by = EXCLUDED.public_profile_updated_by
  RETURNING id INTO v_doc_burst_id;

  INSERT INTO public.doctors (id, user_id, license_type, license_number, uf_brazil, specialty, active, public_profile_enabled, public_profile_updated_by)
  VALUES (v_doc_unver_id, v_doc_unver_uid, 'CRM', 'V1092-5-' || left(v_suffix, 6), 'SP', 'Clínica Médica', true, false, v_doc_unver_uid)
  ON CONFLICT (user_id) DO UPDATE SET
    license_type = EXCLUDED.license_type,
    license_number = EXCLUDED.license_number,
    uf_brazil = EXCLUDED.uf_brazil,
    specialty = EXCLUDED.specialty,
    active = EXCLUDED.active,
    public_profile_enabled = EXCLUDED.public_profile_enabled,
    public_profile_updated_by = EXCLUDED.public_profile_updated_by
  RETURNING id INTO v_doc_unver_id;

  INSERT INTO public.doctor_licenses (
    doctor_id, license_type, license_number, uf_brazil, status,
    cfm_validation_status, cfm_evidence_path, cfm_review_notes,
    cfm_reviewed_by, cfm_reviewed_at, cfm_last_checked_at
  ) VALUES
    (v_doc1_id, 'CRM', 'V1092-1-' || left(v_suffix, 6), 'SP', 'active', 'valid', 'ci/1092/d1.pdf', 'Synthetic test', v_admin_uid, now(), now()),
    (v_doc2_id, 'CRM', 'V1092-2-' || left(v_suffix, 6), 'RJ', 'active', 'valid', 'ci/1092/d2.pdf', 'Synthetic test', v_admin_uid, now(), now()),
    (v_doc3_id, 'CRM', 'V1092-3-' || left(v_suffix, 6), 'RS', 'active', 'valid', 'ci/1092/d3.pdf', 'Synthetic test', v_admin_uid, now(), now()),
    (v_doc_burst_id, 'CRM', 'V1092-4-' || left(v_suffix, 6), 'MG', 'active', 'valid', 'ci/1092/d4.pdf', 'Synthetic test', v_admin_uid, now(), now());

  IF NOT app_private.is_doctor_dispatch_approved(v_doc1_id)
     OR app_private.is_doctor_dispatch_approved(v_doc_unver_id) THEN
    RAISE EXCEPTION 'FAIL: synthetic doctor dispatch approval fixture mismatch';
  END IF;

  -- Switch to unverified doctor: must fail 42501
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_doc_unver_uid, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v_raised := false;
  BEGIN
    PERFORM public.upsert_vademecum_interaction_validation(v_pub_drug_int, 'correct', NULL, 5000);
  EXCEPTION WHEN insufficient_privilege THEN
    v_raised := true;
  END;
  IF NOT v_raised THEN RAISE EXCEPTION 'FAIL: unverified doctor was allowed to validate'; END IF;

  -- Switch to patient: must fail 42501
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_pat_uid, 'role', 'authenticated')::text, true);
  v_raised := false;
  BEGIN
    PERFORM public.upsert_vademecum_interaction_validation(v_pub_drug_int, 'correct', NULL, 5000);
  EXCEPTION WHEN insufficient_privilege THEN
    v_raised := true;
  END;
  IF NOT v_raised THEN RAISE EXCEPTION 'FAIL: patient was allowed to validate'; END IF;

  -- Switch to Doctor 1: pending interaction must fail 22023
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_doc1_uid, 'role', 'authenticated')::text, true);
  v_raised := false;
  BEGIN
    PERFORM public.upsert_vademecum_interaction_validation(v_pending_int, 'correct', NULL, 5000);
  EXCEPTION WHEN invalid_parameter_value THEN
    v_raised := true;
  END;
  IF NOT v_raised THEN RAISE EXCEPTION 'FAIL: pending interaction was allowed to be validated'; END IF;

  -- Doctor 1 validates published drug (fast, no nuance) & published family
  v_res := public.upsert_vademecum_interaction_validation(v_pub_drug_int, 'correct', NULL, 8000);
  v_val1_id := (v_res -> 'validation' ->> 'id')::uuid;
  IF (v_res -> 'consensus' ->> 'total_validations')::int <> 1 OR (v_res -> 'validation' ->> 'status') <> 'active' THEN
    RAISE EXCEPTION 'FAIL: validation did not activate immediately: %', v_res;
  END IF;

  PERFORM public.upsert_vademecum_interaction_validation(v_pub_family_int, 'correct_with_nuance', 'Considerar monitoreo clínico adicional en insuficiencia renal.', 12000);

  -- Doctor 1 updates same drug interaction -> revision_number becomes 2, still 1 row
  v_res := public.upsert_vademecum_interaction_validation(v_pub_drug_int, 'incorrect', 'Revisar redacción clínica de ventana temporal.', 9000);
  IF (v_res -> 'validation' ->> 'revision_number')::int <> 2 THEN
    RAISE EXCEPTION 'FAIL: expected revision_number=2 after edit, got %', v_res;
  END IF;
  -- Reset Doctor 1 to plain 'correct' (no nuance) so featured test proves nuance outranks earliest click
  v_res := public.upsert_vademecum_interaction_validation(v_pub_drug_int, 'correct', NULL, 9000);

  -- Doctor 2 validates same drug interaction WITH nuance (later timestamp)
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_doc2_uid, 'role', 'authenticated')::text, true);
  v_res := public.upsert_vademecum_interaction_validation(v_pub_drug_int, 'correct_with_nuance', 'Advertir sobre hipotensión ortostática al iniciar tratamiento.', 14000);

  -- RLS isolation: Doctor 2 cannot directly UPDATE Doctor 1's validation row
  UPDATE public.vademecum_interaction_validations SET verdict = 'incorrect' WHERE id = v_val1_id;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN
    RAISE EXCEPTION 'FAIL: Doctor 2 mutated Doctor 1 validation via RLS';
  END IF;

  -- Doctor 3 (public_profile_enabled = false) validates same drug interaction
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_doc3_uid, 'role', 'authenticated')::text, true);
  PERFORM public.upsert_vademecum_interaction_validation(v_pub_drug_int, 'correct', NULL, 10000);

  -- Global consensus counts all 3; featured exposes only opt-in Doctor 1 & Doctor 2
  v_res := public.get_vademecum_interaction_consensus(v_pub_drug_int, true);
  IF (v_res -> 'consensus' ->> 'total_validations')::int <> 3 THEN
    RAISE EXCEPTION 'FAIL: expected total_validations=3 (including non-opt-in), got %', v_res -> 'consensus';
  END IF;
  IF jsonb_array_length(v_res -> 'featured_validators') <> 2 THEN
    RAISE EXCEPTION 'FAIL: expected 2 featured opt-in validators, got %', v_res -> 'featured_validators';
  END IF;

  -- Cap TOP_FEATURED_VALIDATORS = 1 temporarily: validation stays open (3 total) and nuance-bearing Doctor 2 wins #1
  RESET ROLE;
  UPDATE public.vademecum_validation_config SET value_int = 1 WHERE key = 'TOP_FEATURED_VALIDATORS';
  SET LOCAL ROLE authenticated;
  v_res := public.get_vademecum_interaction_consensus(v_pub_drug_int, true);
  IF (v_res -> 'consensus' ->> 'total_validations')::int <> 3 THEN
    RAISE EXCEPTION 'FAIL: featured cap must never reduce total consensus';
  END IF;
  IF jsonb_array_length(v_res -> 'featured_validators') <> 1
     OR (v_res -> 'featured_validators' -> 0 ->> 'doctor_id')::uuid <> v_doc2_id THEN
    RAISE EXCEPTION 'FAIL: expected Doctor 2 (with nuance) as sole featured validator, got %', v_res -> 'featured_validators';
  END IF;

  -- Restore TOP_FEATURED_VALIDATORS = 20 and test disabling Doctor 2 opt-in removes identity while preserving count
  RESET ROLE;
  UPDATE public.vademecum_validation_config SET value_int = 20 WHERE key = 'TOP_FEATURED_VALIDATORS';
  UPDATE public.doctors SET public_profile_enabled = false, public_profile_updated_by = v_doc2_uid WHERE id = v_doc2_id;
  SET LOCAL ROLE authenticated;
  v_res := public.get_vademecum_interaction_consensus(v_pub_drug_int, true);
  IF (v_res -> 'consensus' ->> 'total_validations')::int <> 3
     OR jsonb_array_length(v_res -> 'featured_validators') <> 1
     OR (v_res -> 'featured_validators' -> 0 ->> 'doctor_id')::uuid <> v_doc1_id THEN
    RAISE EXCEPTION 'FAIL: disabling opt-in must hide identity without removing vote from consensus: %', v_res;
  END IF;

  -- History & peer events immutability (22000)
  RESET ROLE;
  v_raised := false;
  BEGIN
    UPDATE public.vademecum_interaction_validation_history SET reason = 'tampered' WHERE validation_id = v_val1_id;
  EXCEPTION WHEN data_exception THEN
    v_raised := true;
  END;
  IF NOT v_raised THEN RAISE EXCEPTION 'FAIL: history table allowed UPDATE'; END IF;

  v_raised := false;
  BEGIN
    DELETE FROM public.vademecum_interaction_validation_history WHERE validation_id = v_val1_id;
  EXCEPTION WHEN data_exception THEN
    v_raised := true;
  END;
  IF NOT v_raised THEN RAISE EXCEPTION 'FAIL: history table allowed DELETE'; END IF;

  -- Peer moderation: Doctor 1 cannot self-revert; 1 peer vote does not revert; 2 distinct peers revert to reverted_by_peer
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_doc1_uid, 'role', 'authenticated')::text, true);
  v_raised := false;
  BEGIN
    PERFORM public.record_vademecum_validation_peer_event(v_val1_id, 'peer_revert', 'Intento de auto-reversión inválido.');
  EXCEPTION WHEN insufficient_privilege THEN
    v_raised := true;
  END;
  IF NOT v_raised THEN RAISE EXCEPTION 'FAIL: author was allowed to self-revert'; END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_doc2_uid, 'role', 'authenticated')::text, true);
  v_res := public.record_vademecum_validation_peer_event(v_val1_id, 'peer_revert', 'Discrepancia clínica sobre la acción inmediata.');
  IF (v_res ->> 'state_changed')::boolean IS TRUE OR (v_res ->> 'status') <> 'active' THEN
    RAISE EXCEPTION 'FAIL: single peer vote should not reach quorum=2: %', v_res;
  END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_doc3_uid, 'role', 'authenticated')::text, true);
  v_res := public.record_vademecum_validation_peer_event(v_val1_id, 'peer_revert', 'Segundo voto par confirmando reversión por discrepancia.');
  IF (v_res ->> 'state_changed')::boolean IS NOT TRUE OR (v_res ->> 'status') <> 'reverted_by_peer' THEN
    RAISE EXCEPTION 'FAIL: two distinct peers should revert validation: %', v_res;
  END IF;

  -- Consensus drops from 3 to 2 after peer revert; locked author cannot self-reopen
  v_res := public.get_vademecum_interaction_consensus(v_pub_drug_int, true);
  IF (v_res -> 'consensus' ->> 'total_validations')::int <> 2 THEN
    RAISE EXCEPTION 'FAIL: reverted validation must be excluded from consensus: %', v_res -> 'consensus';
  END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_doc1_uid, 'role', 'authenticated')::text, true);
  v_raised := false;
  BEGIN
    PERFORM public.upsert_vademecum_interaction_validation(v_pub_drug_int, 'correct', 'Intento de reabrir', 9000);
  EXCEPTION WHEN insufficient_privilege THEN
    v_raised := true;
  END;
  IF NOT v_raised THEN RAISE EXCEPTION 'FAIL: reverted author must not self-reopen'; END IF;

  -- Two distinct peers restore Doctor 1
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_doc2_uid, 'role', 'authenticated')::text, true);
  PERFORM public.record_vademecum_validation_peer_event(v_val1_id, 'peer_restore', 'Aclaración clínica revisada y aceptada por par 1.');
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_doc3_uid, 'role', 'authenticated')::text, true);
  v_res := public.record_vademecum_validation_peer_event(v_val1_id, 'peer_restore', 'Aclaración clínica revisada y aceptada por par 2.');
  IF (v_res ->> 'status') <> 'active' THEN
    RAISE EXCEPTION 'FAIL: two distinct peers should restore validation: %', v_res;
  END IF;

  -- Editor intervention (admin only)
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_doc2_uid, 'role', 'authenticated')::text, true);
  v_raised := false;
  BEGIN
    PERFORM public.record_vademecum_validation_peer_event(v_val1_id, 'editor_revert', 'Doctor normal no puede usar editor_revert.');
  EXCEPTION WHEN insufficient_privilege THEN
    v_raised := true;
  END;
  IF NOT v_raised THEN RAISE EXCEPTION 'FAIL: non-admin doctor invoked editor_revert'; END IF;

  RESET ROLE;
  PERFORM pg_temp.verify_test_session(v_admin_uid);
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.role','authenticated',true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin_uid, 'role', 'authenticated',
    'session_id',current_setting('test.mfa_session'))::text, true);
  v_res := public.record_vademecum_validation_peer_event(v_val1_id, 'editor_revert', 'Intervención editorial de prueba por abuso.');
  IF (v_res ->> 'status') <> 'hidden_abuse' THEN
    RAISE EXCEPTION 'FAIL: editor_revert did not set hidden_abuse: %', v_res;
  END IF;
  v_res := public.record_vademecum_validation_peer_event(v_val1_id, 'editor_restore', 'Restauración editorial trazable de prueba.');
  IF (v_res ->> 'status') <> 'active' THEN
    RAISE EXCEPTION 'FAIL: editor_restore did not restore active: %', v_res;
  END IF;

  -- Automatic anti-abuse burst flag: 5 validations inside 60s flags the 5th and excludes it from consensus
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_doc_burst_uid, 'role', 'authenticated')::text, true);
  FOR v_idx IN 1..5 LOOP
    v_res := public.upsert_vademecum_interaction_validation(v_extra_ints[v_idx], 'correct', NULL, 5000);
  END LOOP;
  IF (v_res ->> 'abuse_flagged')::boolean IS NOT TRUE
     OR (v_res -> 'validation' ->> 'abuse_flag_active')::boolean IS NOT TRUE
     OR (v_res -> 'validation' ->> 'abuse_signal_reason') <> 'burst_rate_exceeded' THEN
    RAISE EXCEPTION 'FAIL: 5th rapid validation should trigger burst_rate_exceeded: %', v_res;
  END IF;
  v_res := public.get_vademecum_interaction_consensus(v_extra_ints[5], true);
  IF (v_res -> 'consensus' ->> 'total_validations')::int <> 0 THEN
    RAISE EXCEPTION 'FAIL: burst-flagged validation must be excluded from active consensus: %', v_res;
  END IF;

  -- Queue ordering and coverage invariants (only approved_published)
  v_queue := public.get_vademecum_validation_queue(NULL, NULL, false, NULL, 10, 0);
  IF (v_queue -> 'items' -> 0 ->> 'severity_tier') <> 'contraindicated' THEN
    RAISE EXCEPTION 'FAIL: queue must prioritize contraindicated interactions first: %', v_queue -> 'items' -> 0;
  END IF;

  v_cov := public.get_vademecum_validation_coverage();
  IF (v_cov ->> 'total_published_interactions')::int <> (
    SELECT count(*)::int FROM public.vademecum_drug_interactions WHERE publication_status = 'approved_published'
  ) THEN
    RAISE EXCEPTION 'FAIL: coverage total mismatch: %', v_cov;
  END IF;
  IF (v_cov ->> 'validated_interactions_count')::int < 2 THEN
    RAISE EXCEPTION 'FAIL: expected >= 2 validated interactions in coverage: %', v_cov;
  END IF;

  -- 12. Validating auto-enables public_profile_enabled unless explicit opt-out was recorded
  RESET ROLE;
  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) VALUES (
    v_doc_auto_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    'vad-auto-' || v_suffix || '@synthetic.invalid', '', now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now()
  );

  UPDATE public.profiles
  SET role = 'doctor', active = true, first_name = 'Sint', last_name = 'Auto'
  WHERE user_id = v_doc_auto_uid;

  INSERT INTO public.doctors (
    id, user_id, license_type, license_number, uf_brazil, specialty, active,
    public_profile_enabled, public_profile_updated_at, public_profile_updated_by, public_profile_published_at
  )
  VALUES (
    v_doc_auto_id, v_doc_auto_uid, 'CRM', 'V1092-A-' || left(v_suffix, 6), 'PR', 'Clínica Médica', true,
    false, NULL, NULL, NULL
  )
  ON CONFLICT (user_id) DO UPDATE SET
    license_type = EXCLUDED.license_type,
    license_number = EXCLUDED.license_number,
    uf_brazil = EXCLUDED.uf_brazil,
    specialty = EXCLUDED.specialty,
    active = EXCLUDED.active,
    public_profile_enabled = false,
    public_profile_updated_at = NULL,
    public_profile_updated_by = NULL,
    public_profile_published_at = NULL
  RETURNING id INTO v_doc_auto_id;

  INSERT INTO public.doctor_licenses (
    doctor_id, license_type, license_number, uf_brazil, status,
    cfm_validation_status, cfm_evidence_path, cfm_review_notes,
    cfm_reviewed_by, cfm_reviewed_at, cfm_last_checked_at
  ) VALUES (
    v_doc_auto_id, 'CRM', 'V1092-A-' || left(v_suffix, 6), 'PR', 'active',
    'valid', 'ci/1092/auto.pdf', 'Synthetic auto-enable test', v_admin_uid, now(), now()
  );

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_doc_auto_uid, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v_res := public.upsert_vademecum_interaction_validation(v_pub_family_int, 'correct', NULL, 9000);
  RESET ROLE;

  SELECT d.public_profile_enabled INTO v_auto_enabled
  FROM public.doctors d
  WHERE d.id = v_doc_auto_id;

  IF v_auto_enabled IS NOT TRUE
     OR NOT EXISTS (
       SELECT 1 FROM jsonb_array_elements(v_res -> 'featured_validators') fv
       WHERE (fv ->> 'doctor_id')::uuid = v_doc_auto_id
     ) THEN
    RAISE EXCEPTION 'FAIL: first validation must auto-enable public_profile_enabled: enabled=% res=%', v_auto_enabled, v_res;
  END IF;

  -- Explicit opt-out: once physician turns public_profile_enabled OFF, trigger records
  -- public_profile_opt_out = TRUE and later validations must NOT reactivate it
  UPDATE public.doctors
  SET public_profile_enabled = false,
      public_profile_updated_by = v_doc_auto_uid
  WHERE id = v_doc_auto_id;

  SELECT d.public_profile_opt_out, d.public_profile_opt_out_at
  INTO v_auto_opt_out, v_auto_opt_out_at
  FROM public.doctors d
  WHERE d.id = v_doc_auto_id;

  IF v_auto_opt_out IS NOT TRUE OR v_auto_opt_out_at IS NULL THEN
    RAISE EXCEPTION 'FAIL: physician-initiated disable must record explicit public_profile_opt_out: opt_out=% at=%',
      v_auto_opt_out, v_auto_opt_out_at;
  END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_doc_auto_uid, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v_res := public.upsert_vademecum_interaction_validation(v_pub_drug_int, 'correct', NULL, 9000);
  RESET ROLE;

  SELECT d.public_profile_enabled, d.public_profile_opt_out
  INTO v_auto_enabled, v_auto_opt_out
  FROM public.doctors d
  WHERE d.id = v_doc_auto_id;

  IF v_auto_enabled IS TRUE
     OR v_auto_opt_out IS NOT TRUE
     OR EXISTS (
       SELECT 1 FROM jsonb_array_elements(v_res -> 'featured_validators') fv
       WHERE (fv ->> 'doctor_id')::uuid = v_doc_auto_id
     ) THEN
    RAISE EXCEPTION 'FAIL: explicit opt-out must not be reactivated by validation: enabled=% opt_out=% res=%',
      v_auto_enabled, v_auto_opt_out, v_res;
  END IF;

  -- 13. Issue #1327: explicit opt-out vs prior non-opt-out metadata, admin disable, and safe backfill
  -- 13a. Prior non-opt-out metadata (updated_by/updated_at/published_at ALL non-null) must NOT block auto-enable
  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) VALUES
    (v_doc_prior_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'vad-1327-prior-' || v_suffix || '@synthetic.invalid', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now()),
    (v_doc_pre_optout_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'vad-1327-preopt-' || v_suffix || '@synthetic.invalid', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now()),
    (v_doc_bf_repair_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'vad-1327-bfrep-' || v_suffix || '@synthetic.invalid', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now()),
    (v_doc_bf_optout_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'vad-1327-bfopt-' || v_suffix || '@synthetic.invalid', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now()),
    (v_doc_bf_post_optout_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'vad-1327-bfpost-' || v_suffix || '@synthetic.invalid', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now()),
    (v_doc_bf_nonval_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'vad-1327-bfnon-' || v_suffix || '@synthetic.invalid', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now());

  UPDATE public.profiles SET role = 'doctor', active = true, first_name = 'Sint', last_name = 'PrevMeta' WHERE user_id = v_doc_prior_uid;
  UPDATE public.profiles SET role = 'doctor', active = true, first_name = 'Sint', last_name = 'PreOptOut' WHERE user_id = v_doc_pre_optout_uid;
  UPDATE public.profiles SET role = 'doctor', active = true, sss_validation_status = 'valid', first_name = 'Sint', last_name = 'BackfillOk' WHERE user_id = v_doc_bf_repair_uid;
  UPDATE public.profiles SET role = 'doctor', active = true, first_name = 'Sint', last_name = 'BackfillOptOut' WHERE user_id = v_doc_bf_optout_uid;
  UPDATE public.profiles SET role = 'doctor', active = true, first_name = 'Sint', last_name = 'BackfillPostOpt' WHERE user_id = v_doc_bf_post_optout_uid;
  UPDATE public.profiles SET role = 'doctor', active = true, first_name = 'Sint', last_name = 'BackfillNonVal' WHERE user_id = v_doc_bf_nonval_uid;

  INSERT INTO public.doctors (
    id, user_id, license_type, license_number, uf_brazil, specialty, active,
    public_profile_enabled, public_profile_opt_out,
    public_profile_updated_at, public_profile_updated_by, public_profile_published_at
  ) VALUES (
    v_doc_prior_id, v_doc_prior_uid, 'CRM', 'V1327-PM-' || left(v_suffix, 6), 'SP', 'Cardiologia', true,
    false, false, now() - interval '30 days', v_admin_uid, now() - interval '30 days'
  )
  ON CONFLICT (user_id) DO UPDATE SET
    license_type = EXCLUDED.license_type,
    license_number = EXCLUDED.license_number,
    uf_brazil = EXCLUDED.uf_brazil,
    specialty = EXCLUDED.specialty,
    active = EXCLUDED.active,
    public_profile_enabled = false,
    public_profile_opt_out = false,
    public_profile_updated_at = EXCLUDED.public_profile_updated_at,
    public_profile_updated_by = EXCLUDED.public_profile_updated_by,
    public_profile_published_at = EXCLUDED.public_profile_published_at
  RETURNING id INTO v_doc_prior_id;

  INSERT INTO public.doctors (
    id, user_id, license_type, license_number, uf_brazil, specialty, active,
    public_profile_enabled, public_profile_opt_out, public_profile_updated_by
  ) VALUES (
    v_doc_pre_optout_id, v_doc_pre_optout_uid, 'CRM', 'V1327-PO-' || left(v_suffix, 6), 'RJ', 'Clínica Médica', true,
    false, true, v_doc_pre_optout_uid
  )
  ON CONFLICT (user_id) DO UPDATE SET
    license_type = EXCLUDED.license_type,
    license_number = EXCLUDED.license_number,
    uf_brazil = EXCLUDED.uf_brazil,
    specialty = EXCLUDED.specialty,
    active = EXCLUDED.active,
    public_profile_enabled = false,
    public_profile_opt_out = true,
    public_profile_updated_by = EXCLUDED.public_profile_updated_by
  RETURNING id INTO v_doc_pre_optout_id;

  INSERT INTO public.doctors (
    id, user_id, license_type, license_number, uf_brazil, enrollment_jurisdiction, specialty, active,
    public_profile_enabled, public_profile_opt_out,
    public_profile_updated_at, public_profile_updated_by, public_profile_published_at
  ) VALUES (
    v_doc_bf_repair_id, v_doc_bf_repair_uid, 'MN', 'V1327-BR-' || left(v_suffix, 6), NULL, 'CABA', 'Clínica Médica', true,
    false, false, now() - interval '30 days', v_doc_bf_repair_uid, now() - interval '30 days'
  )
  ON CONFLICT (user_id) DO UPDATE SET
    license_type = EXCLUDED.license_type,
    license_number = EXCLUDED.license_number,
    uf_brazil = NULL,
    enrollment_jurisdiction = EXCLUDED.enrollment_jurisdiction,
    specialty = EXCLUDED.specialty,
    active = EXCLUDED.active,
    public_profile_enabled = false,
    public_profile_opt_out = false,
    public_profile_updated_at = EXCLUDED.public_profile_updated_at,
    public_profile_updated_by = EXCLUDED.public_profile_updated_by,
    public_profile_published_at = EXCLUDED.public_profile_published_at
  RETURNING id INTO v_doc_bf_repair_id;

  INSERT INTO public.doctors (
    id, user_id, license_type, license_number, uf_brazil, specialty, active,
    public_profile_enabled, public_profile_opt_out, public_profile_updated_by
  ) VALUES (
    v_doc_bf_optout_id, v_doc_bf_optout_uid, 'CRM', 'V1327-BO-' || left(v_suffix, 6), 'RS', 'Clínica Médica', true,
    false, true, v_doc_bf_optout_uid
  )
  ON CONFLICT (user_id) DO UPDATE SET
    license_type = EXCLUDED.license_type,
    license_number = EXCLUDED.license_number,
    uf_brazil = EXCLUDED.uf_brazil,
    specialty = EXCLUDED.specialty,
    active = EXCLUDED.active,
    public_profile_enabled = false,
    public_profile_opt_out = true,
    public_profile_updated_by = EXCLUDED.public_profile_updated_by
  RETURNING id INTO v_doc_bf_optout_id;

  INSERT INTO public.doctors (
    id, user_id, license_type, license_number, uf_brazil, specialty, active,
    public_profile_enabled, public_profile_opt_out,
    public_profile_updated_at, public_profile_updated_by, public_profile_published_at
  ) VALUES (
    v_doc_bf_post_optout_id, v_doc_bf_post_optout_uid, 'CRM', 'V1327-BP-' || left(v_suffix, 6), 'MG', 'Clínica Médica', true,
    false, false, now() - interval '1 day', v_doc_bf_post_optout_uid, now() - interval '2 days'
  )
  ON CONFLICT (user_id) DO UPDATE SET
    license_type = EXCLUDED.license_type,
    license_number = EXCLUDED.license_number,
    uf_brazil = EXCLUDED.uf_brazil,
    specialty = EXCLUDED.specialty,
    active = EXCLUDED.active,
    public_profile_enabled = false,
    public_profile_opt_out = false,
    public_profile_updated_at = EXCLUDED.public_profile_updated_at,
    public_profile_updated_by = EXCLUDED.public_profile_updated_by,
    public_profile_published_at = EXCLUDED.public_profile_published_at
  RETURNING id INTO v_doc_bf_post_optout_id;

  INSERT INTO public.doctors (
    id, user_id, license_type, license_number, uf_brazil, specialty, active,
    public_profile_enabled, public_profile_opt_out
  ) VALUES (
    v_doc_bf_nonval_id, v_doc_bf_nonval_uid, 'CRM', 'V1327-BN-' || left(v_suffix, 6), 'PR', 'Clínica Médica', true,
    false, false
  )
  ON CONFLICT (user_id) DO UPDATE SET
    license_type = EXCLUDED.license_type,
    license_number = EXCLUDED.license_number,
    uf_brazil = EXCLUDED.uf_brazil,
    specialty = EXCLUDED.specialty,
    active = EXCLUDED.active,
    public_profile_enabled = false,
    public_profile_opt_out = false
  RETURNING id INTO v_doc_bf_nonval_id;

  INSERT INTO public.doctor_licenses (doctor_id, license_type, license_number, status)
  VALUES (v_doc_bf_repair_id, 'MN', 'V1327-BR-' || left(v_suffix, 6), 'active');

  INSERT INTO public.doctor_licenses (
    doctor_id, license_type, license_number, uf_brazil, status,
    cfm_validation_status, cfm_evidence_path, cfm_review_notes,
    cfm_reviewed_by, cfm_reviewed_at, cfm_last_checked_at
  ) VALUES
    (v_doc_prior_id, 'CRM', 'V1327-PM-' || left(v_suffix, 6), 'SP', 'active', 'valid', 'ci/1327/pm.pdf', 'Synthetic #1327', v_admin_uid, now(), now()),
    (v_doc_pre_optout_id, 'CRM', 'V1327-PO-' || left(v_suffix, 6), 'RJ', 'active', 'valid', 'ci/1327/po.pdf', 'Synthetic #1327', v_admin_uid, now(), now()),
    (v_doc_bf_optout_id, 'CRM', 'V1327-BO-' || left(v_suffix, 6), 'RS', 'active', 'valid', 'ci/1327/bo.pdf', 'Synthetic #1327', v_admin_uid, now(), now()),
    (v_doc_bf_post_optout_id, 'CRM', 'V1327-BP-' || left(v_suffix, 6), 'MG', 'active', 'valid', 'ci/1327/bp.pdf', 'Synthetic #1327', v_admin_uid, now(), now()),
    (v_doc_bf_nonval_id, 'CRM', 'V1327-BN-' || left(v_suffix, 6), 'PR', 'active', 'valid', 'ci/1327/bn.pdf', 'Synthetic #1327', v_admin_uid, now(), now());

  -- Prior non-opt-out metadata does NOT block auto-enable on validation
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_doc_prior_uid, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v_res := public.upsert_vademecum_interaction_validation(v_pub_family_int, 'correct', NULL, 9000);
  RESET ROLE;

  SELECT d.public_profile_enabled, d.public_profile_opt_out
  INTO v_auto_enabled, v_auto_opt_out
  FROM public.doctors d
  WHERE d.id = v_doc_prior_id;

  IF v_auto_enabled IS NOT TRUE
     OR v_auto_opt_out IS TRUE
     OR NOT EXISTS (
       SELECT 1 FROM jsonb_array_elements(v_res -> 'featured_validators') fv
       WHERE (fv ->> 'doctor_id')::uuid = v_doc_prior_id
     ) THEN
    RAISE EXCEPTION 'FAIL: prior non-opt-out metadata must NOT block auto-enable: enabled=% opt_out=% res=%',
      v_auto_enabled, v_auto_opt_out, v_res;
  END IF;

  -- 13b. Admin disable (actor <> doctor.user_id) must NOT infer physician opt-out
  UPDATE public.doctors
  SET public_profile_enabled = false,
      public_profile_updated_by = v_admin_uid
  WHERE id = v_doc_prior_id;

  SELECT d.public_profile_enabled, d.public_profile_opt_out
  INTO v_auto_enabled, v_auto_opt_out
  FROM public.doctors d
  WHERE d.id = v_doc_prior_id;

  IF v_auto_enabled IS TRUE OR v_auto_opt_out IS TRUE THEN
    RAISE EXCEPTION 'FAIL: admin disable must not infer physician opt-out: enabled=% opt_out=%',
      v_auto_enabled, v_auto_opt_out;
  END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_doc_prior_uid, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v_res := public.upsert_vademecum_interaction_validation(v_pub_drug_int, 'correct', NULL, 9000);
  RESET ROLE;

  SELECT d.public_profile_enabled INTO v_auto_enabled
  FROM public.doctors d
  WHERE d.id = v_doc_prior_id;

  IF v_auto_enabled IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL: validation after non-opt-out admin disable must re-enable public_profile_enabled';
  END IF;

  -- 13c. Explicit opt-out recorded before first validation must NOT auto-enable
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_doc_pre_optout_uid, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v_res := public.upsert_vademecum_interaction_validation(v_pub_family_int, 'correct', NULL, 9000);
  RESET ROLE;

  SELECT d.public_profile_enabled, d.public_profile_opt_out
  INTO v_auto_enabled, v_auto_opt_out
  FROM public.doctors d
  WHERE d.id = v_doc_pre_optout_id;

  IF v_auto_enabled IS TRUE
     OR v_auto_opt_out IS NOT TRUE
     OR EXISTS (
       SELECT 1 FROM jsonb_array_elements(v_res -> 'featured_validators') fv
       WHERE (fv ->> 'doctor_id')::uuid = v_doc_pre_optout_id
     ) THEN
    RAISE EXCEPTION 'FAIL: pre-validation explicit opt-out must stay private: enabled=% opt_out=%',
      v_auto_enabled, v_auto_opt_out;
  END IF;

  -- 13d. Safe backfill repairs existing validators without opt-out (even with prior pre-validation audit/timestamps)
  --      and never exposes validators with explicit opt-out, post-validation self-disable, or non-validators
  INSERT INTO public.vademecum_interaction_validations (
    interaction_id, doctor_id, verdict, nuance_comment, review_duration_ms,
    status, abuse_flag_active, created_at, updated_at
  ) VALUES
    (v_pub_drug_int, v_doc_bf_repair_id, 'correct', NULL, 9000, 'active', false, now() - interval '2 days', now() - interval '2 days'),
    (v_pub_drug_int, v_doc_bf_optout_id, 'correct', NULL, 9000, 'active', false, now() - interval '2 days', now() - interval '2 days'),
    (v_pub_drug_int, v_doc_bf_post_optout_id, 'correct', NULL, 9000, 'active', false, now() - interval '2 days', now() - interval '2 days');

  -- Pre-validation visibility toggle (30d ago < validation 2d ago) must NOT block repair
  INSERT INTO public.audit_logs (user_id, action, resource_type, resource_id, metadata, created_at)
  VALUES (
    v_doc_bf_repair_uid,
    'doctor_public_profile_visibility_changed',
    'doctors',
    v_doc_bf_repair_id,
    '{"previous_enabled": true, "enabled": false}'::jsonb,
    now() - interval '30 days'
  );

  -- Post-validation physician self-disable (1d ago > validation 2d ago) MUST be preserved as opt-out
  INSERT INTO public.audit_logs (user_id, action, resource_type, resource_id, metadata, created_at)
  VALUES (
    v_doc_bf_post_optout_uid,
    'doctor_public_profile_visibility_changed',
    'doctors',
    v_doc_bf_post_optout_id,
    '{"previous_enabled": true, "enabled": false}'::jsonb,
    now() - interval '1 day'
  );

  v_repaired_count := app_private.backfill_vademecum_validator_public_profiles();
  IF v_repaired_count < 1 THEN
    RAISE EXCEPTION 'FAIL: backfill must repair at least the synthetic validator without opt-out (got %)', v_repaired_count;
  END IF;

  SELECT d.public_profile_enabled, d.public_profile_opt_out
  INTO v_auto_enabled, v_auto_opt_out
  FROM public.doctors d
  WHERE d.id = v_doc_bf_repair_id;
  IF v_auto_enabled IS NOT TRUE OR v_auto_opt_out IS TRUE THEN
    RAISE EXCEPTION 'FAIL: existing validator without opt-out was not repaired by backfill: enabled=% opt_out=%',
      v_auto_enabled, v_auto_opt_out;
  END IF;

  SELECT d.public_profile_enabled, d.public_profile_opt_out
  INTO v_auto_enabled, v_auto_opt_out
  FROM public.doctors d
  WHERE d.id = v_doc_bf_optout_id;
  IF v_auto_enabled IS TRUE OR v_auto_opt_out IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL: existing validator with explicit opt-out was exposed by backfill: enabled=% opt_out=%',
      v_auto_enabled, v_auto_opt_out;
  END IF;

  SELECT d.public_profile_enabled, d.public_profile_opt_out
  INTO v_auto_enabled, v_auto_opt_out
  FROM public.doctors d
  WHERE d.id = v_doc_bf_post_optout_id;
  IF v_auto_enabled IS TRUE OR v_auto_opt_out IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL: post-validation self-disable was not preserved as opt-out by backfill: enabled=% opt_out=%',
      v_auto_enabled, v_auto_opt_out;
  END IF;

  SELECT d.public_profile_enabled INTO v_auto_enabled
  FROM public.doctors d
  WHERE d.id = v_doc_bf_nonval_id;
  IF v_auto_enabled IS TRUE THEN
    RAISE EXCEPTION 'FAIL: non-validator doctor must not be enabled by backfill';
  END IF;

  -- Backfill must be idempotent
  IF app_private.backfill_vademecum_validator_public_profiles() <> 0 THEN
    RAISE EXCEPTION 'FAIL: second backfill call must be idempotent (return 0)';
  END IF;

  -- Full public chain check after backfill: validators RPC, profile RPC, detail RPC, sitemap RPC
  v_pub_validators := public.list_public_vademecum_validators(100);
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_pub_validators) v
    WHERE (v ->> 'doctor_id')::uuid = v_doc_bf_repair_id
      AND (v ->> 'full_name') = 'Sint BackfillOk'
      AND jsonb_array_length(v -> 'licenses') >= 1
  ) OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_pub_validators) v
    WHERE (v ->> 'doctor_id')::uuid IN (v_doc_bf_optout_id, v_doc_bf_post_optout_id, v_doc_pre_optout_id)
  ) THEN
    RAISE EXCEPTION 'FAIL: list_public_vademecum_validators mismatch after backfill: %', v_pub_validators;
  END IF;

  v_pub_profile := public.get_public_doctor_profile(v_doc_bf_repair_id);
  IF v_pub_profile IS NULL
     OR (v_pub_profile ->> 'id')::uuid <> v_doc_bf_repair_id
     OR public.get_public_doctor_profile(v_doc_bf_optout_id) IS NOT NULL
     OR public.get_public_doctor_profile(v_doc_bf_post_optout_id) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: get_public_doctor_profile mismatch after backfill: %', v_pub_profile;
  END IF;

  v_pub_detail := public.get_public_vademecum_interaction(v_pub_drug_int);
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_pub_detail -> 'featured_validators') fv
    WHERE (fv ->> 'doctor_id')::uuid = v_doc_bf_repair_id
  ) OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_pub_detail -> 'featured_validators') fv
    WHERE (fv ->> 'doctor_id')::uuid IN (v_doc_bf_optout_id, v_doc_bf_post_optout_id)
  ) THEN
    RAISE EXCEPTION 'FAIL: get_public_vademecum_interaction mismatch after backfill: %', v_pub_detail -> 'featured_validators';
  END IF;

  v_pub_sitemap := public.list_public_vademecum_sitemap_entries();
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_pub_sitemap -> 'doctors') d
    WHERE (d ->> 'id')::uuid = v_doc_bf_repair_id
  ) OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_pub_sitemap -> 'doctors') d
    WHERE (d ->> 'id')::uuid IN (v_doc_bf_optout_id, v_doc_bf_post_optout_id)
  ) THEN
    RAISE EXCEPTION 'FAIL: list_public_vademecum_sitemap_entries mismatch after backfill: %', v_pub_sitemap -> 'doctors';
  END IF;

  RESET ROLE;
END $behavior$;

ROLLBACK;
