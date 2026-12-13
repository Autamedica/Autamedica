-- Contract regression test for Issue #1045:
--   1) Buscar por etanol, ethanol, álcool etílico e ethyl alcohol resolve para a mesma entrada canônica (DRG-ETANOL).
--   2) Verificar interação etanol+metoprolol e metoprolol+etanol retorna o mesmo alerta (INT-CH27-ETANOL-METOPROLOL).
--   3) Reexecutar upsert idempotente não duplica substância nem interação.
--   4) Usuário authenticated sem permissão de escrita não altera catálogo (RLS); leitura autorizada funciona.
--   5) Regressão: par sem interação (DRG-AMOXICILINA + DRG-METOPROLOL) permanece sem alerta falso (clear).

BEGIN;

DO $guard$
BEGIN
  IF current_setting('autamedica.isolated_test', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'vademecum_ethanol_metoprolol_contract must only run on isolated test databases';
  END IF;
END $guard$;

DO $seed_and_idempotency$
DECLARE
  v_etanol_count int;
  v_syn_count int;
  v_int_count int;
  v_pair_count int;
  v_prescribable_n int;
  v_id text;
  v_term text;
  v_terms text[] := ARRAY['etanol', 'ethanol', 'álcool etílico', 'alcool etilico', 'ethyl alcohol'];
BEGIN
  -- Idempotent re-application check: re-running canonical upsert must not duplicate row or pair.
  UPDATE public.vademecum_active_ingredients
  SET synonyms = ARRAY[
        'Etanol', 'Alcohol etílico', 'Ethanol', 'Álcool etílico',
        'Alcool etilico', 'Alcohol etilico', 'Ethyl alcohol', 'Alcohol', 'Álcool'
      ]::text[],
      updated_at = now()
  WHERE id = 'DRG-ETANOL';

  INSERT INTO public.vademecum_drug_interactions (
    id, source_chapter_id, source_pages, source_section,
    drug_a_id, target_type, target_drug_id, target_family_id,
    interaction_type, severity_tier, clinical_consequence, onset_window,
    action_now, monitoring_required, patient_risk_modifiers, mechanism,
    evidence_level, justified_alternatives, bibliographic_ref,
    validation_status, publication_status, content_hash
  ) VALUES (
    'INT-CH27-ETANOL-METOPROLOL',
    'CH-27',
    'pp. 961-983; CH-14 p. 508',
    'Etanol - Interacciones cardiovasculares y fármacos adrenérgicos',
    'DRG-ETANOL',
    'drug',
    'DRG-METOPROLOL',
    NULL,
    'mixed',
    'moderate_monitor',
    'Potenciación de hipotensión ortostática, bradicardia sintomática, mareo y sedación del SNC al combinar etanol con metoprolol.',
    'hours',
    'Advertir al paciente evitar o limitar el consumo de alcohol durante el tratamiento con metoprolol, especialmente al iniciar o ajustar la dosis.',
    'Presión arterial (decúbito y bipedestación), frecuencia cardiaca y síntomas de hipotensión ortostática o sedación.',
    ARRAY['Adulto mayor']::text[],
    'Efecto vasodilatador e hipotensor aditivo del etanol combinado con el bloqueo beta-1 adrenérgico.',
    'clinical',
    '[]'::jsonb,
    'Goodman & Gilman 14e Cap. 27 / Cap. 14.',
    'validated',
    'approved_published',
    'int-ch27-etanol-metoprolol-v1'
  )
  ON CONFLICT (id) DO UPDATE SET
    updated_at = now();

  SELECT count(*) INTO v_etanol_count
  FROM public.vademecum_active_ingredients
  WHERE public._vademecum_norm(inn_es) = 'etanol'
     OR public._vademecum_norm(inn_en) = 'ethanol'
     OR id = 'DRG-ETANOL';

  IF v_etanol_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: expected exactly 1 canonical DRG-ETANOL entry, got %', v_etanol_count;
  END IF;

  SELECT COALESCE(array_length(synonyms, 1), 0) INTO v_syn_count
  FROM public.vademecum_active_ingredients
  WHERE id = 'DRG-ETANOL';

  IF v_syn_count < 7 THEN
    RAISE EXCEPTION 'FAIL: expected >=7 canonical ES/PT/EN synonyms on DRG-ETANOL, got %', v_syn_count;
  END IF;

  SELECT count(*) INTO v_pair_count
  FROM public.vademecum_drug_interactions
  WHERE ((drug_a_id = 'DRG-ETANOL' AND target_drug_id = 'DRG-METOPROLOL')
     OR (drug_a_id = 'DRG-METOPROLOL' AND target_drug_id = 'DRG-ETANOL'));

  IF v_pair_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: expected exactly 1 canonical ethanol+metoprolol interaction, got %', v_pair_count;
  END IF;

  SELECT count(*) INTO v_int_count
  FROM public.vademecum_drug_interactions
  WHERE drug_a_id = 'DRG-ETANOL' OR target_drug_id = 'DRG-ETANOL';

  IF v_int_count < 11 THEN
    RAISE EXCEPTION 'FAIL: expected >=11 interactions involving DRG-ETANOL after adding metoprolol, got %', v_int_count;
  END IF;

  -- Prescribable picker must remain 0 rows for non-prescribable ethanol trigger.
  SELECT count(*) INTO v_prescribable_n
  FROM public.search_vademecum_ingredients('etanol', 10, false) s
  WHERE s.id = 'DRG-ETANOL';

  IF v_prescribable_n <> 0 THEN
    RAISE EXCEPTION 'FAIL: search_vademecum_ingredients must keep interaction_trigger non-prescribable, got %', v_prescribable_n;
  END IF;

  -- All ES/PT/EN variants resolve to the exact same canonical DRG-ETANOL row via interaction resolver/search.
  FOREACH v_term IN ARRAY v_terms
  LOOP
    SELECT r.id INTO v_id
    FROM public.resolve_vademecum_substance(v_term) r
    LIMIT 1;

    IF v_id IS DISTINCT FROM 'DRG-ETANOL' THEN
      RAISE EXCEPTION 'FAIL: resolve_vademecum_substance(%) returned %, expected DRG-ETANOL', v_term, v_id;
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.search_vademecum_interaction_substances(v_term, 10) s
      WHERE s.id = 'DRG-ETANOL'
    ) THEN
      RAISE EXCEPTION 'FAIL: search_vademecum_interaction_substances(%) missed DRG-ETANOL', v_term;
    END IF;
  END LOOP;
END $seed_and_idempotency$;

SET LOCAL ROLE authenticated;

DO $rls_and_symmetry$
DECLARE
  v_forward jsonb;
  v_reverse jsonb;
  v_alias_forward jsonb;
  v_alias_reverse jsonb;
  v_clean jsonb;
  v_rls_blocked boolean := false;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    '{"role":"authenticated","sub":"00000000-0000-4000-8000-00000000c101"}',
    true
  );

  -- 1) Authorized authenticated read works; write/mutation blocked by RLS.
  IF (SELECT count(*) FROM public.vademecum_active_ingredients WHERE id = 'DRG-ETANOL') <> 1 THEN
    RAISE EXCEPTION 'FAIL: authenticated user cannot read published DRG-ETANOL';
  END IF;

  IF (SELECT count(*) FROM public.vademecum_drug_interactions WHERE id = 'INT-CH27-ETANOL-METOPROLOL') <> 1 THEN
    RAISE EXCEPTION 'FAIL: authenticated user cannot read published INT-CH27-ETANOL-METOPROLOL';
  END IF;

  BEGIN
    INSERT INTO public.vademecum_active_ingredients (
      id, inn_es, inn_en, dcb_pt, primary_chapter_id, monograph_status, evidence_level,
      bibliographic_ref, validation_status
    ) VALUES (
      'DRG-UNAUTHORIZED-TEST', 'Prueba', 'Test', 'Teste', 'CH-27', 'validated_monograph',
      'clinical', 'test', 'validated'
    );
  EXCEPTION WHEN insufficient_privilege THEN
    v_rls_blocked := true;
  END;
  IF NOT v_rls_blocked THEN
    RAISE EXCEPTION 'FAIL: authenticated user was able to INSERT into vademecum_active_ingredients';
  END IF;

  v_rls_blocked := false;
  BEGIN
    UPDATE public.vademecum_drug_interactions
    SET severity_tier = 'minor'
    WHERE id = 'INT-CH27-ETANOL-METOPROLOL';
  EXCEPTION WHEN insufficient_privilege THEN
    v_rls_blocked := true;
  END;
  IF NOT v_rls_blocked THEN
    RAISE EXCEPTION 'FAIL: authenticated user was able to UPDATE vademecum_drug_interactions';
  END IF;

  -- 2) Symmetric interaction evaluation: ethanol + metoprolol === metoprolol + ethanol
  v_forward := public.evaluate_treatment_guardia(
    '[{"drug_id":"DRG-METOPROLOL","raw_name":"Metoprolol","source":"prescriber_candidate"}]'::jsonb,
    '[{"drug_id":"DRG-ETANOL","raw_name":"Etanol","source":"comedication_list"}]'::jsonb,
    '{}'::jsonb,
    false
  );

  v_reverse := public.evaluate_treatment_guardia(
    '[{"drug_id":"DRG-ETANOL","raw_name":"Etanol","source":"prescriber_candidate"}]'::jsonb,
    '[{"drug_id":"DRG-METOPROLOL","raw_name":"Metoprolol","source":"comedication_list"}]'::jsonb,
    '{}'::jsonb,
    false
  );

  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_forward->'interactions', '[]'::jsonb)) x
    WHERE x->>'interaction_id' = 'INT-CH27-ETANOL-METOPROLOL'
      AND x->>'severity_tier' = 'moderate_monitor'
      AND COALESCE(x->>'mechanism', '') <> ''
      AND COALESCE(x->>'action_now', '') <> ''
  ) THEN
    RAISE EXCEPTION 'FAIL: forward metoprolol + etanol evaluation did not return INT-CH27-ETANOL-METOPROLOL: %', v_forward;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_reverse->'interactions', '[]'::jsonb)) x
    WHERE x->>'interaction_id' = 'INT-CH27-ETANOL-METOPROLOL'
      AND x->>'severity_tier' = 'moderate_monitor'
  ) OR (v_forward->>'overall_decision') IS DISTINCT FROM (v_reverse->>'overall_decision') THEN
    RAISE EXCEPTION 'FAIL: symmetric check failed: forward=% reverse=%', v_forward, v_reverse;
  END IF;

  -- 3) Free-text PT/EN alias normalization symmetry
  v_alias_forward := public.evaluate_treatment_guardia(
    '[{"raw_name":"Metoprolol 50 mg","source":"prescriber_candidate"}]'::jsonb,
    '[{"raw_name":"Álcool etílico","source":"comedication_list"}]'::jsonb,
    '{}'::jsonb,
    false
  );
  v_alias_reverse := public.evaluate_treatment_guardia(
    '[{"raw_name":"Ethyl alcohol","source":"prescriber_candidate"}]'::jsonb,
    '[{"raw_name":"Metoprolol 50 mg","source":"comedication_list"}]'::jsonb,
    '{}'::jsonb,
    false
  );

  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_alias_forward->'interactions', '[]'::jsonb)) x
    WHERE x->>'interaction_id' = 'INT-CH27-ETANOL-METOPROLOL'
  ) OR NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_alias_reverse->'interactions', '[]'::jsonb)) x
    WHERE x->>'interaction_id' = 'INT-CH27-ETANOL-METOPROLOL'
  ) THEN
    RAISE EXCEPTION 'FAIL: alias evaluation failed: alias_fwd=% alias_rev=%', v_alias_forward, v_alias_reverse;
  END IF;

  -- 4) Non-interacting regression pair (DRG-AMOXICILINA + DRG-METOPROLOL): zero alerts
  v_clean := public.evaluate_treatment_guardia(
    '[{"drug_id":"DRG-AMOXICILINA","raw_name":"Amoxicilina","source":"prescriber_candidate"}]'::jsonb,
    '[{"drug_id":"DRG-METOPROLOL","raw_name":"Metoprolol","source":"comedication_list"}]'::jsonb,
    '{}'::jsonb,
    false
  );

  IF (v_clean->>'overall_decision') IS DISTINCT FROM 'clear'
     OR jsonb_array_length(COALESCE(v_clean->'interactions', '[]'::jsonb)) <> 0 THEN
    RAISE EXCEPTION 'FAIL: non-interacting control pair amoxicilina+metoprolol triggered unexpected alert: %', v_clean;
  END IF;
END $rls_and_symmetry$;

RESET ROLE;

ROLLBACK;
