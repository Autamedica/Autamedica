-- Disposable local DB ONLY. Contract tests for #1093 (Vademecum B):
--   1. Zero anon/authenticated EXECUTE on public SSR RPCs; zero anon EXECUTE on _vademecum_slug;
--      zero anon SELECT on vademecum_*, doctors, profiles; service_role EXECUTE granted.
--   2. list_public_vademecum_interactions returns only approved_published and live coverage
--      matching exact DB counts across drug, family, and interaction_trigger entries.
--   3. get_public_vademecum_interaction resolves canonical, reversed drug<->drug, and ID;
--      resolves family and DRG-JUGO-TORONJA; returns NULL for pending_clinical_approval;
--      exposes has_curated_pt_translation = false.
--   4. Global consensus vs opt-in separation: AR opt-in (CABA/MN), BR opt-in (SP/CRM),
--      BR non-opt-in (verdict incorrect + nuance), unverified doctor excluded.
--      Disagreement notes expose dissent without leaking identity when non-opt-in.
--   5. Configurable TOP_FEATURED_VALIDATORS caps featured_validators without closing consensus.
--   6. get_public_doctor_profile(UUID) reincorporates AR enrollment_jurisdiction, keeps
--      BR uf_brazil, never returns city, includes vademecum_validations, returns NULL if non-opt-in.
--   7. list_public_vademecum_sitemap_entries matches published count with unique slugs and
--      includes only verified opt-in AR/BR doctors.

BEGIN;

DO $guard$
BEGIN
  IF current_setting('autamedica.isolated_test', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'vademecum_public_seo_contract must only run on isolated test databases';
  END IF;
END $guard$;

-- 1. Privilege invariants
DO $privileges$
DECLARE
  v_fn regprocedure;
  v_tbl text;
BEGIN
  FOREACH v_fn IN ARRAY ARRAY[
    'public.get_public_doctor_profile(uuid)'::regprocedure,
    'public.get_public_doctor_profile_by_slug(text,text)'::regprocedure,
    'public.list_public_vademecum_interactions(text,text,text,integer,integer)'::regprocedure,
    'public.get_public_vademecum_interaction(text)'::regprocedure,
    'public.list_public_vademecum_sitemap_entries()'::regprocedure,
    'public.list_public_vademecum_validators(integer)'::regprocedure,
    'app_private.has_verified_doctor_license(uuid)'::regprocedure
  ] LOOP
    IF has_function_privilege('anon', v_fn, 'EXECUTE')
       OR has_function_privilege('authenticated', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'FAIL: anon/authenticated must not execute %', v_fn;
    END IF;
    IF NOT has_function_privilege('service_role', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'FAIL: service_role missing execute on %', v_fn;
    END IF;
  END LOOP;

  IF has_function_privilege('anon', 'public._vademecum_slug(text)'::regprocedure, 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: anon must not execute _vademecum_slug';
  END IF;

  FOREACH v_tbl IN ARRAY ARRAY[
    'public.vademecum_drug_interactions',
    'public.vademecum_active_ingredients',
    'public.vademecum_drug_families',
    'public.vademecum_interaction_validations',
    'public.doctors',
    'public.profiles'
  ] LOOP
    IF has_table_privilege('anon', v_tbl, 'SELECT') THEN
      RAISE EXCEPTION 'FAIL: anon must not have direct SELECT on %', v_tbl;
    END IF;
  END LOOP;
END $privileges$;

-- 2-7. Behavioral matrix with synthetic AR/BR verified doctors & non-opt-in doctor
DO $behavior$
DECLARE
  v_suffix text := replace(gen_random_uuid()::text, '-', '');
  v_ar_uid uuid := gen_random_uuid();
  v_br_uid uuid := gen_random_uuid();
  v_priv_uid uuid := gen_random_uuid();
  v_unver_uid uuid := gen_random_uuid();
  v_nodisp_uid uuid := gen_random_uuid();
  v_admin_uid uuid := gen_random_uuid();

  v_ar_doc_id uuid := gen_random_uuid();
  v_br_doc_id uuid := gen_random_uuid();
  v_priv_doc_id uuid := gen_random_uuid();
  v_unver_doc_id uuid := gen_random_uuid();
  v_nodisp_doc_id uuid := gen_random_uuid();
  v_homonym_uid uuid := gen_random_uuid();
  v_homonym_doc_id uuid := gen_random_uuid();
  v_qa_uid uuid := gen_random_uuid();
  v_qa_doc_id uuid := gen_random_uuid();
  v_nodisp_prof jsonb;
  v_homonym_prof jsonb;
  v_by_slug_clean jsonb;
  v_by_slug_legacy jsonb;
  v_ar_slug text;
  v_homonym_slug text;
  v_qa_slug text;
  v_validators jsonb;

  v_published_total int;
  v_list jsonb;
  v_detail jsonb;
  v_rev_detail jsonb;
  v_id_detail jsonb;
  v_family_id text;
  v_toronja_id text;
  v_pending_id text;
  v_ar_prof jsonb;
  v_br_prof jsonb;
  v_priv_prof jsonb;
  v_sitemap jsonb;
  v_unique_slugs int;
  v_slug_count int;
  v_has_anon_dissent boolean;
BEGIN
  SELECT count(*)::int INTO v_published_total
  FROM public.vademecum_drug_interactions
  WHERE publication_status = 'approved_published';

  SELECT id INTO v_family_id
  FROM public.vademecum_drug_interactions
  WHERE target_type = 'family' AND publication_status = 'approved_published'
  ORDER BY id LIMIT 1;

  SELECT i.id INTO v_toronja_id
  FROM public.vademecum_drug_interactions i
  WHERE i.publication_status = 'approved_published'
    AND (i.drug_a_id = 'DRG-JUGO-TORONJA' OR i.target_drug_id = 'DRG-JUGO-TORONJA')
  ORDER BY i.id LIMIT 1;

  SELECT id INTO v_pending_id
  FROM public.vademecum_drug_interactions
  WHERE publication_status = 'pending_clinical_approval'
  ORDER BY id LIMIT 1;

  IF v_family_id IS NULL OR v_toronja_id IS NULL OR v_pending_id IS NULL THEN
    RAISE EXCEPTION 'FAIL: missing seeded family/toronja/pending interactions';
  END IF;

  -- Synthetic auth users (zero PII)
  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) VALUES
    (v_ar_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'vad-seo-ar-' || v_suffix || '@synthetic.invalid', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now()),
    (v_br_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'vad-seo-br-' || v_suffix || '@synthetic.invalid', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now()),
    (v_priv_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'vad-seo-priv-' || v_suffix || '@synthetic.invalid', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now()),
    (v_unver_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'vad-seo-unver-' || v_suffix || '@synthetic.invalid', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now()),
    (v_admin_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'vad-seo-admin-' || v_suffix || '@synthetic.invalid', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"admin"}'::jsonb, now(), now());

  UPDATE public.profiles SET role = 'doctor', active = true, sss_validation_status = 'valid', first_name = 'Sint', last_name = 'Arg' WHERE user_id = v_ar_uid;
  UPDATE public.profiles SET role = 'doctor', active = true, first_name = 'Sint', last_name = 'Bra' WHERE user_id = v_br_uid;
  UPDATE public.profiles SET role = 'doctor', active = true, first_name = 'Sint', last_name = 'Privado' WHERE user_id = v_priv_uid;
  UPDATE public.profiles SET role = 'doctor', active = true, sss_validation_status = 'pending_review', first_name = 'Sint', last_name = 'NoVer' WHERE user_id = v_unver_uid;
  UPDATE public.profiles SET role = 'admin', active = true WHERE user_id = v_admin_uid;

  INSERT INTO public.doctors (id, user_id, license_type, license_number, uf_brazil, enrollment_jurisdiction, specialty, active, public_profile_enabled, public_profile_updated_by)
  VALUES (v_ar_doc_id, v_ar_uid, 'MN', 'V1093-AR-' || left(v_suffix, 6), NULL, 'CABA', 'Clínica Médica', true, true, v_ar_uid)
  ON CONFLICT (user_id) DO UPDATE SET
    license_type = EXCLUDED.license_type,
    license_number = EXCLUDED.license_number,
    uf_brazil = EXCLUDED.uf_brazil,
    enrollment_jurisdiction = EXCLUDED.enrollment_jurisdiction,
    specialty = EXCLUDED.specialty,
    active = EXCLUDED.active,
    public_profile_enabled = EXCLUDED.public_profile_enabled,
    public_profile_updated_by = EXCLUDED.public_profile_updated_by
  RETURNING id INTO v_ar_doc_id;

  INSERT INTO public.doctors (id, user_id, license_type, license_number, uf_brazil, enrollment_jurisdiction, specialty, active, public_profile_enabled, public_profile_updated_by)
  VALUES (v_br_doc_id, v_br_uid, 'CRM', 'V1093-BR-' || left(v_suffix, 6), 'SP', NULL, 'Cardiologia', true, true, v_br_uid)
  ON CONFLICT (user_id) DO UPDATE SET
    license_type = EXCLUDED.license_type,
    license_number = EXCLUDED.license_number,
    uf_brazil = EXCLUDED.uf_brazil,
    enrollment_jurisdiction = EXCLUDED.enrollment_jurisdiction,
    specialty = EXCLUDED.specialty,
    active = EXCLUDED.active,
    public_profile_enabled = EXCLUDED.public_profile_enabled,
    public_profile_updated_by = EXCLUDED.public_profile_updated_by
  RETURNING id INTO v_br_doc_id;

  INSERT INTO public.doctors (id, user_id, license_type, license_number, uf_brazil, enrollment_jurisdiction, specialty, active, public_profile_enabled, public_profile_opt_out, public_profile_updated_by)
  VALUES (v_priv_doc_id, v_priv_uid, 'CRM', 'V1093-PV-' || left(v_suffix, 6), 'RJ', NULL, 'Clínica Médica', true, false, true, v_priv_uid)
  ON CONFLICT (user_id) DO UPDATE SET
    license_type = EXCLUDED.license_type,
    license_number = EXCLUDED.license_number,
    uf_brazil = EXCLUDED.uf_brazil,
    enrollment_jurisdiction = EXCLUDED.enrollment_jurisdiction,
    specialty = EXCLUDED.specialty,
    active = EXCLUDED.active,
    public_profile_enabled = EXCLUDED.public_profile_enabled,
    public_profile_opt_out = EXCLUDED.public_profile_opt_out,
    public_profile_updated_by = EXCLUDED.public_profile_updated_by
  RETURNING id INTO v_priv_doc_id;

  INSERT INTO public.doctors (id, user_id, license_type, license_number, uf_brazil, enrollment_jurisdiction, specialty, active, public_profile_enabled, public_profile_updated_by)
  VALUES (v_unver_doc_id, v_unver_uid, 'MN', 'V1093-NV-' || left(v_suffix, 6), NULL, 'CABA', 'Clínica Médica', true, true, v_unver_uid)
  ON CONFLICT (user_id) DO UPDATE SET
    license_type = EXCLUDED.license_type,
    license_number = EXCLUDED.license_number,
    uf_brazil = EXCLUDED.uf_brazil,
    enrollment_jurisdiction = EXCLUDED.enrollment_jurisdiction,
    specialty = EXCLUDED.specialty,
    active = EXCLUDED.active,
    public_profile_enabled = EXCLUDED.public_profile_enabled,
    public_profile_updated_by = EXCLUDED.public_profile_updated_by
  RETURNING id INTO v_unver_doc_id;

  INSERT INTO public.doctor_licenses (doctor_id, license_type, license_number, status)
  VALUES (v_ar_doc_id, 'MN', 'V1093-AR-' || left(v_suffix, 6), 'active');

  INSERT INTO public.doctor_licenses (
    doctor_id, license_type, license_number, uf_brazil, status,
    cfm_validation_status, cfm_evidence_path, cfm_review_notes,
    cfm_reviewed_by, cfm_reviewed_at, cfm_last_checked_at
  ) VALUES
    (v_br_doc_id, 'CRM', 'V1093-BR-' || left(v_suffix, 6), 'SP', 'active', 'valid', 'ci/1093/br.pdf', 'Synthetic CFM review', v_admin_uid, now(), now()),
    (v_priv_doc_id, 'CRM', 'V1093-PV-' || left(v_suffix, 6), 'RJ', 'active', 'valid', 'ci/1093/pv.pdf', 'Synthetic CFM review', v_admin_uid, now(), now());

  IF NOT app_private.is_doctor_dispatch_approved(v_ar_doc_id)
     OR NOT app_private.is_doctor_dispatch_approved(v_br_doc_id)
     OR NOT app_private.is_doctor_dispatch_approved(v_priv_doc_id)
     OR app_private.is_doctor_dispatch_approved(v_unver_doc_id) THEN
    RAISE EXCEPTION 'FAIL: synthetic AR/BR dispatch approval fixture mismatch';
  END IF;

  -- Seed 3 verified validations on INT-CH27-ETANOL-METOPROLOL (2 opt-in, 1 non-opt-in dissent)
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_ar_uid, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM public.upsert_vademecum_interaction_validation('INT-CH27-ETANOL-METOPROLOL', 'correct', NULL, 8000);

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_br_uid, 'role', 'authenticated')::text, true);
  PERFORM public.upsert_vademecum_interaction_validation('INT-CH27-ETANOL-METOPROLOL', 'correct_with_nuance', 'Orientar sobre hipotensión ortostática y consumo de alcohol.', 12000);

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_priv_uid, 'role', 'authenticated')::text, true);
  PERFORM public.upsert_vademecum_interaction_validation('INT-CH27-ETANOL-METOPROLOL', 'incorrect', 'Revisar redacción clínica sobre la magnitud del efecto.', 10000);
  RESET ROLE;

  -- 2. List RPC & coverage
  v_list := public.list_public_vademecum_interactions(NULL, NULL, NULL, 25, 0);
  IF (v_list -> 'coverage' ->> 'total_published_interactions')::int <> v_published_total
     OR (v_list -> 'coverage' -> 'by_target_type' ->> 'trigger_involved')::int < 2 THEN
    RAISE EXCEPTION 'FAIL: list coverage mismatch: %', v_list -> 'coverage';
  END IF;

  -- 3. Detail RPC resolution (canonical, reversed, ID, family, trigger, pending=NULL)
  v_detail := public.get_public_vademecum_interaction('etanol-y-metoprolol');
  v_rev_detail := public.get_public_vademecum_interaction('metoprolol-y-etanol');
  v_id_detail := public.get_public_vademecum_interaction('INT-CH27-ETANOL-METOPROLOL');

  IF v_detail IS NULL
     OR (v_detail ->> 'canonical_slug') <> 'etanol-y-metoprolol'
     OR (v_rev_detail ->> 'canonical_slug') <> 'etanol-y-metoprolol'
     OR (v_id_detail ->> 'canonical_slug') <> 'etanol-y-metoprolol'
     OR (v_detail ->> 'has_curated_pt_translation')::boolean IS NOT FALSE THEN
    RAISE EXCEPTION 'FAIL: slug resolution or hreflang contract mismatch: % / % / %',
      v_detail ->> 'canonical_slug', v_rev_detail ->> 'canonical_slug', v_id_detail ->> 'canonical_slug';
  END IF;

  IF public.get_public_vademecum_interaction(v_family_id) IS NULL
     OR public.get_public_vademecum_interaction(v_toronja_id) IS NULL THEN
    RAISE EXCEPTION 'FAIL: family or DRG-JUGO-TORONJA interaction did not resolve';
  END IF;

  IF public.get_public_vademecum_interaction(v_pending_id) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: pending_clinical_approval interaction leaked to public RPC';
  END IF;

  -- 4. Consensus vs opt-in separation + anonymous dissent note
  IF (v_detail -> 'consensus' ->> 'total_validations')::int <> 3
     OR (v_detail -> 'consensus' ->> 'incorrect_count')::int <> 1
     OR jsonb_array_length(v_detail -> 'featured_validators') <> 2 THEN
    RAISE EXCEPTION 'FAIL: expected 3 total / 1 incorrect / 2 opt-in featured, got %', v_detail;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_detail -> 'disagreement_notes') n
    WHERE (n ->> 'verdict') = 'incorrect'
      AND (n ->> 'is_public_validator')::boolean IS FALSE
      AND (n -> 'doctor_id') = 'null'::jsonb
      AND (n ->> 'nuance_comment') LIKE 'Revisar redacción%'
  ) INTO v_has_anon_dissent;

  IF NOT v_has_anon_dissent THEN
    RAISE EXCEPTION 'FAIL: non-opt-in dissent note missing or leaked identity: %', v_detail -> 'disagreement_notes';
  END IF;

  -- 5. Configurable TOP_FEATURED_VALIDATORS cap never reduces total consensus
  UPDATE public.vademecum_validation_config SET value_int = 1 WHERE key = 'TOP_FEATURED_VALIDATORS';
  v_detail := public.get_public_vademecum_interaction('etanol-y-metoprolol');
  IF (v_detail -> 'consensus' ->> 'total_validations')::int <> 3
     OR jsonb_array_length(v_detail -> 'featured_validators') <> 1
     OR (v_detail -> 'featured_validators' -> 0 ->> 'doctor_id')::uuid <> v_br_doc_id THEN
    RAISE EXCEPTION 'FAIL: TOP_FEATURED_VALIDATORS=1 behavior mismatch: %', v_detail;
  END IF;
  UPDATE public.vademecum_validation_config SET value_int = 20 WHERE key = 'TOP_FEATURED_VALIDATORS';

  -- 6. get_public_doctor_profile(UUID): AR enrollment_jurisdiction, BR uf_brazil, no city, validations
  v_ar_prof := public.get_public_doctor_profile(v_ar_doc_id);
  v_br_prof := public.get_public_doctor_profile(v_br_doc_id);
  v_priv_prof := public.get_public_doctor_profile(v_priv_doc_id);

  IF (v_ar_prof ->> 'enrollment_jurisdiction') <> 'CABA'
     OR (v_ar_prof -> 'uf_brazil') <> 'null'::jsonb
     OR (v_ar_prof ? 'city')
     OR (v_ar_prof -> 'vademecum_validations' ->> 'total_active')::int <> 1
     OR (v_ar_prof -> 'vademecum_validations' -> 'recent' -> 0 ->> 'slug') <> 'etanol-y-metoprolol' THEN
    RAISE EXCEPTION 'FAIL: AR public doctor profile mismatch: %', v_ar_prof;
  END IF;

  IF (v_br_prof ->> 'uf_brazil') <> 'SP'
     OR (v_br_prof -> 'enrollment_jurisdiction') <> 'null'::jsonb
     OR (v_br_prof ? 'city')
     OR (v_br_prof -> 'vademecum_validations' ->> 'total_active')::int <> 1 THEN
    RAISE EXCEPTION 'FAIL: BR public doctor profile mismatch: %', v_br_prof;
  END IF;

  IF v_priv_prof IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: non-opt-in doctor profile must return NULL';
  END IF;

  -- 7. Sitemap RPC parity & uniqueness
  v_sitemap := public.list_public_vademecum_sitemap_entries();
  SELECT count(*)::int, count(DISTINCT e ->> 'slug')::int
  INTO v_slug_count, v_unique_slugs
  FROM jsonb_array_elements(v_sitemap -> 'interactions') e;

  IF v_slug_count <> v_published_total OR v_unique_slugs <> v_published_total THEN
    RAISE EXCEPTION 'FAIL: sitemap interactions count/uniqueness mismatch (got %, unique %, expected %)',
      v_slug_count, v_unique_slugs, v_published_total;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_sitemap -> 'doctors') d WHERE (d ->> 'id')::uuid = v_ar_doc_id
  ) OR NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_sitemap -> 'doctors') d WHERE (d ->> 'id')::uuid = v_br_doc_id
  ) OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_sitemap -> 'doctors') d WHERE (d ->> 'id')::uuid = v_priv_doc_id
  ) OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_sitemap -> 'doctors') d WHERE (d ->> 'id')::uuid = v_unver_doc_id
  ) THEN
    RAISE EXCEPTION 'FAIL: sitemap doctors opt-in/verified filter mismatch: %', v_sitemap -> 'doctors';
  END IF;

  -- 8. Verified license without dispatch approval appears publicly in ficha, index, profile (no booking CTA), sitemap, and metodologia
  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) VALUES (
    v_nodisp_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    'vad-seo-nodisp-' || v_suffix || '@synthetic.invalid', '', now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now()
  );

  UPDATE public.profiles
  SET role = 'doctor',
      active = true,
      sss_validation_status = 'pending_review',
      first_name = 'Sint',
      last_name = 'SinDispatch',
      avatar_url = 'https://qxjjrpksmwwrmubhvjew.supabase.co/storage/v1/object/public/avatars/sint-nodisp.png'
  WHERE user_id = v_nodisp_uid;

  INSERT INTO public.doctors (
    id, user_id, license_type, license_number, uf_brazil, enrollment_jurisdiction, specialty,
    active, public_profile_enabled, public_profile_updated_by, public_profile_accepts_consultations
  )
  VALUES (
    v_nodisp_doc_id, v_nodisp_uid, 'MN', 'V1093-ND-' || left(v_suffix, 6), NULL, 'Córdoba', 'Medicina Interna',
    true, true, v_nodisp_uid, true
  )
  ON CONFLICT (user_id) DO UPDATE SET
    license_type = EXCLUDED.license_type,
    license_number = EXCLUDED.license_number,
    enrollment_jurisdiction = EXCLUDED.enrollment_jurisdiction,
    specialty = EXCLUDED.specialty,
    active = EXCLUDED.active,
    public_profile_enabled = EXCLUDED.public_profile_enabled,
    public_profile_updated_by = EXCLUDED.public_profile_updated_by,
    public_profile_accepts_consultations = EXCLUDED.public_profile_accepts_consultations
  RETURNING id INTO v_nodisp_doc_id;

  INSERT INTO public.doctor_licenses (doctor_id, license_type, license_number, status)
  VALUES (v_nodisp_doc_id, 'MN', 'V1093-ND-' || left(v_suffix, 6), 'active');

  IF app_private.is_doctor_dispatch_approved(v_nodisp_doc_id)
     OR NOT app_private.has_verified_doctor_license(v_nodisp_doc_id) THEN
    RAISE EXCEPTION 'FAIL: non-dispatch verified license fixture mismatch';
  END IF;

  INSERT INTO public.vademecum_interaction_validations (
    interaction_id, doctor_id, verdict, nuance_comment, review_duration_ms, status, abuse_flag_active
  ) VALUES (
    'INT-CH27-ETANOL-METOPROLOL', v_nodisp_doc_id, 'correct_with_nuance',
    'Evaluar hipotensión ortostática y función hepática.', 11000, 'active', false
  );

  v_detail := public.get_public_vademecum_interaction('etanol-y-metoprolol');
  IF (v_detail -> 'consensus' ->> 'total_validations')::int <> 4
     OR NOT EXISTS (
       SELECT 1 FROM jsonb_array_elements(v_detail -> 'featured_validators') fv
       WHERE (fv ->> 'doctor_id')::uuid = v_nodisp_doc_id
         AND (fv ->> 'avatar_url') = 'https://qxjjrpksmwwrmubhvjew.supabase.co/storage/v1/object/public/avatars/sint-nodisp.png'
     )
     OR NOT EXISTS (
       SELECT 1 FROM jsonb_array_elements(v_detail -> 'disagreement_notes') dn
       WHERE (dn ->> 'doctor_id')::uuid = v_nodisp_doc_id
         AND (dn ->> 'is_public_validator')::boolean IS TRUE
     ) THEN
    RAISE EXCEPTION 'FAIL: non-dispatch verified validator missing from detail/avatar/notes: %', v_detail;
  END IF;

  v_list := public.list_public_vademecum_interactions(NULL, NULL, 'etanol', 10, 0);
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_list -> 'items') item
    WHERE (item ->> 'id') = 'INT-CH27-ETANOL-METOPROLOL'
      AND NULLIF(btrim(COALESCE(item -> 'featured_validator' ->> 'full_name', '')), '') IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'FAIL: index list missing featured_validator summary: %', v_list -> 'items';
  END IF;

  v_nodisp_prof := public.get_public_doctor_profile(v_nodisp_doc_id);
  IF v_nodisp_prof IS NULL
     OR (v_nodisp_prof ->> 'enrollment_jurisdiction') <> 'Córdoba'
     OR (v_nodisp_prof ->> 'public_profile_accepts_consultations')::boolean IS NOT FALSE
     OR (v_nodisp_prof -> 'vademecum_validations' ->> 'total_active')::int <> 1 THEN
    RAISE EXCEPTION 'FAIL: non-dispatch verified doctor profile mismatch: %', v_nodisp_prof;
  END IF;

  v_sitemap := public.list_public_vademecum_sitemap_entries();
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_sitemap -> 'doctors') d WHERE (d ->> 'id')::uuid = v_nodisp_doc_id
  ) OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_sitemap -> 'doctors') d WHERE (d ->> 'id')::uuid = v_priv_doc_id
  ) OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_sitemap -> 'doctors') d WHERE (d ->> 'id')::uuid = v_unver_doc_id
  ) THEN
    RAISE EXCEPTION 'FAIL: sitemap must include non-dispatch verified doctor and exclude opt-out/unverified: %', v_sitemap -> 'doctors';
  END IF;

  v_validators := public.list_public_vademecum_validators(100);
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_validators) v
    WHERE (v ->> 'doctor_id')::uuid = v_nodisp_doc_id
      AND (v ->> 'active_validations_count')::int = 1
      AND (v ->> 'avatar_url') = 'https://qxjjrpksmwwrmubhvjew.supabase.co/storage/v1/object/public/avatars/sint-nodisp.png'
      AND NOT (v ? 'email')
      AND NOT (v ? 'phone')
      AND NOT (v ? 'cpf')
      AND NOT (v ? 'dni')
  ) OR NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_validators) v WHERE (v ->> 'doctor_id')::uuid = v_ar_doc_id
  ) OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_validators) v WHERE (v ->> 'doctor_id')::uuid = v_priv_doc_id
  ) OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_validators) v WHERE (v ->> 'doctor_id')::uuid = v_unver_doc_id
  ) THEN
    RAISE EXCEPTION 'FAIL: list_public_vademecum_validators filter or payload mismatch: %', v_validators;
  END IF;

  -- 9. Clean public_profile_slug (#1368): no UUIDs, collision disambiguation, legacy UUID resolution, and QA/opt-out isolation
  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM set_config('request.jwt.claim.role', '', true);

  v_ar_slug := v_ar_prof ->> 'public_profile_slug';
  IF v_ar_slug IS NULL
     OR v_ar_slug !~ '^sint-arg(-[0-9]+)?$'
     OR v_ar_slug ~ '[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'FAIL: AR profile missing clean public_profile_slug: %', v_ar_prof;
  END IF;

  v_by_slug_clean := public.get_public_doctor_profile_by_slug('AR', v_ar_slug);
  v_by_slug_legacy := public.get_public_doctor_profile_by_slug('ar', v_ar_slug || '-' || v_ar_doc_id::text);
  IF v_by_slug_clean IS NULL
     OR (v_by_slug_clean ->> 'id')::uuid <> v_ar_doc_id
     OR v_by_slug_legacy IS NULL
     OR (v_by_slug_legacy ->> 'id')::uuid <> v_ar_doc_id
     OR (v_by_slug_legacy ->> 'public_profile_slug') <> v_ar_slug
     OR public.get_public_doctor_profile_by_slug('BR', v_ar_slug) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: get_public_doctor_profile_by_slug clean/legacy/country mismatch: clean=% legacy=%',
      v_by_slug_clean, v_by_slug_legacy;
  END IF;

  IF public.get_public_doctor_profile_by_slug('BR', 'sint-privado-' || v_priv_doc_id::text) IS NOT NULL
     OR public.get_public_doctor_profile_by_slug('AR', 'sint-nover-' || v_unver_doc_id::text) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: opt-out or unverified doctor exposed by get_public_doctor_profile_by_slug';
  END IF;

  -- Homonym in AR gets deterministic -N clean slug without UUID
  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) VALUES (
    v_homonym_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    'vad-seo-hom-' || v_suffix || '@synthetic.invalid', '', now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now()
  );

  UPDATE public.profiles
  SET role = 'doctor',
      active = true,
      sss_validation_status = 'valid',
      first_name = 'Sint',
      last_name = 'Arg'
  WHERE user_id = v_homonym_uid;

  INSERT INTO public.doctors (
    id, user_id, license_type, license_number, uf_brazil, enrollment_jurisdiction, specialty,
    active, public_profile_enabled, public_profile_updated_by
  )
  VALUES (
    v_homonym_doc_id, v_homonym_uid, 'MN', 'V1368-HM-' || left(v_suffix, 6), NULL, 'CABA', 'Clínica Médica',
    true, true, v_homonym_uid
  )
  ON CONFLICT (user_id) DO UPDATE SET
    license_type = EXCLUDED.license_type,
    license_number = EXCLUDED.license_number,
    enrollment_jurisdiction = EXCLUDED.enrollment_jurisdiction,
    specialty = EXCLUDED.specialty,
    active = EXCLUDED.active,
    public_profile_enabled = EXCLUDED.public_profile_enabled,
    public_profile_updated_by = EXCLUDED.public_profile_updated_by
  RETURNING id INTO v_homonym_doc_id;

  INSERT INTO public.doctor_licenses (doctor_id, license_type, license_number, status)
  VALUES (v_homonym_doc_id, 'MN', 'V1368-HM-' || left(v_suffix, 6), 'active');

  v_homonym_prof := public.get_public_doctor_profile(v_homonym_doc_id);
  v_homonym_slug := v_homonym_prof ->> 'public_profile_slug';
  IF v_homonym_prof IS NULL
     OR v_homonym_slug = v_ar_slug
     OR v_homonym_slug !~ '^sint-arg-[0-9]+$'
     OR (public.get_public_doctor_profile_by_slug('AR', v_homonym_slug) ->> 'id')::uuid <> v_homonym_doc_id THEN
    RAISE EXCEPTION 'FAIL: same-country homonym clean slug disambiguation mismatch: %', v_homonym_prof;
  END IF;

  -- QA physician must never appear in profile, sitemap, or validators RPCs
  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) VALUES (
    v_qa_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    'vad-seo-qa-' || v_suffix || '@synthetic.invalid', '', now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now()
  );

  UPDATE public.profiles
  SET role = 'doctor',
      active = true,
      first_name = 'Sint',
      last_name = 'QaMedico'
  WHERE user_id = v_qa_uid;

  PERFORM public.admin_update_account_country_qa(
    v_qa_uid,
    v_admin_uid,
    'Synthetic QA exclusion check #1368',
    NULL,
    NULL,
    true,
    NULL,
    NULL
  );

  INSERT INTO public.doctors (
    id, user_id, license_type, license_number, uf_brazil, enrollment_jurisdiction, specialty,
    active, public_profile_enabled, public_profile_updated_by
  )
  VALUES (
    v_qa_doc_id, v_qa_uid, 'CRM', 'V1368-QA-' || left(v_suffix, 6), 'SP', NULL, 'Clínica Médica',
    true, true, v_admin_uid
  )
  ON CONFLICT (user_id) DO UPDATE SET
    license_type = EXCLUDED.license_type,
    license_number = EXCLUDED.license_number,
    uf_brazil = EXCLUDED.uf_brazil,
    specialty = EXCLUDED.specialty,
    active = EXCLUDED.active,
    public_profile_enabled = EXCLUDED.public_profile_enabled,
    public_profile_updated_by = EXCLUDED.public_profile_updated_by
  RETURNING id INTO v_qa_doc_id;

  INSERT INTO public.doctor_licenses (
    doctor_id, license_type, license_number, uf_brazil, status,
    cfm_validation_status, cfm_evidence_path, cfm_review_notes,
    cfm_reviewed_by, cfm_reviewed_at, cfm_last_checked_at
  ) VALUES (
    v_qa_doc_id, 'CRM', 'V1368-QA-' || left(v_suffix, 6), 'SP', 'active',
    'valid', 'ci/1368/qa.pdf', 'Synthetic QA check', v_admin_uid, now(), now()
  );

  SELECT d.public_profile_slug INTO v_qa_slug FROM public.doctors d WHERE d.id = v_qa_doc_id;
  IF public.get_public_doctor_profile(v_qa_doc_id) IS NOT NULL
     OR (v_qa_slug IS NOT NULL AND public.get_public_doctor_profile_by_slug('BR', v_qa_slug) IS NOT NULL)
     OR public.get_public_doctor_profile_by_slug('BR', 'qa-' || v_qa_doc_id::text) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: QA doctor profile leaked to public RPC';
  END IF;

  v_sitemap := public.list_public_vademecum_sitemap_entries();
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_sitemap -> 'doctors') d
    WHERE (d ->> 'id')::uuid = v_ar_doc_id
      AND (d ->> 'public_profile_slug') = v_ar_slug
  ) OR NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_sitemap -> 'doctors') d
    WHERE (d ->> 'id')::uuid = v_homonym_doc_id
      AND (d ->> 'public_profile_slug') = v_homonym_slug
  ) OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_sitemap -> 'doctors') d
    WHERE (d ->> 'id')::uuid = v_qa_doc_id
  ) THEN
    RAISE EXCEPTION 'FAIL: sitemap clean slug or QA filter mismatch: %', v_sitemap -> 'doctors';
  END IF;

  v_validators := public.list_public_vademecum_validators(100);
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_validators) v
    WHERE (v ->> 'doctor_id')::uuid = v_ar_doc_id
      AND (v ->> 'public_profile_slug') = v_ar_slug
  ) OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_validators) v
    WHERE (v ->> 'doctor_id')::uuid = v_qa_doc_id
  ) THEN
    RAISE EXCEPTION 'FAIL: validators clean slug or QA filter mismatch: %', v_validators;
  END IF;

  v_detail := public.get_public_vademecum_interaction('etanol-y-metoprolol');
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_detail -> 'featured_validators') fv
    WHERE (fv ->> 'doctor_id')::uuid = v_ar_doc_id
      AND (fv ->> 'public_profile_slug') = v_ar_slug
  ) OR NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_detail -> 'disagreement_notes') dn
    WHERE (dn ->> 'verdict') = 'incorrect'
      AND (dn ->> 'is_public_validator')::boolean IS FALSE
      AND (dn -> 'public_profile_slug') = 'null'::jsonb
  ) THEN
    RAISE EXCEPTION 'FAIL: interaction detail validator slug or opt-out slug masking mismatch: %', v_detail;
  END IF;

  v_list := public.list_public_vademecum_interactions(NULL, NULL, 'etanol', 10, 0);
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_list -> 'items') item
    WHERE (item ->> 'id') = 'INT-CH27-ETANOL-METOPROLOL'
      AND NULLIF(btrim(COALESCE(item -> 'featured_validator' ->> 'public_profile_slug', '')), '') IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'FAIL: interaction list featured_validator missing clean slug: %', v_list -> 'items';
  END IF;
END $behavior$;

ROLLBACK;
