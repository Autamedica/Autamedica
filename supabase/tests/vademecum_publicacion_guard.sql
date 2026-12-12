-- Disposable local DB ONLY. Run after the base vademecum seeds,
-- 20261210150000_vademecum_publicacion.sql, and
-- 20261212120000_vademecum_fase_a_triage_and_review_closure.sql have been applied.
-- Confirms the publication cohort, honest curator metadata, Fase A closures,
-- resolved cardiovascular review drugs, and excluded batches.

BEGIN;

DO $guard$
BEGIN
  IF current_setting('autamedica.isolated_test', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'isolated_test must be on';
  END IF;
END $guard$;

DO $publication_counts$
DECLARE
  v_total int;
  v_published int;
  v_pending_no_dose int;
  v_pending_review int;
  v_pending int;
  v_approved int;
  v_curated int;
  v_resolved_published int;
  v_closed_pending int;
  v_cotrim_ints int;
BEGIN
  IF EXISTS (
    SELECT 1
    FROM unnest(ARRAY[
      'vademecum_chapters',
      'vademecum_drug_families',
      'vademecum_active_ingredients',
      'vademecum_drug_interactions',
      'vademecum_patient_context_rules',
      'vademecum_adverse_reactions',
      'vademecum_therapeutic_alternatives'
    ]) AS expected(table_name)
    WHERE NOT EXISTS (
      SELECT 1
      FROM pg_catalog.pg_constraint c
      WHERE c.conrelid = pg_catalog.to_regclass('public.' || expected.table_name)
        AND c.contype = 'c'
        AND pg_catalog.pg_get_constraintdef(c.oid) LIKE '%approved_published%'
        AND pg_catalog.pg_get_constraintdef(c.oid) NOT LIKE '%published_pending_validation%'
    )
  ) THEN
    RAISE EXCEPTION 'FAIL: all seven catalog tables must retain approved_published and omit pending-validation status';
  END IF;

  SELECT
    count(*),
    count(*) FILTER (WHERE publication_status = 'approved_published'),
    count(*) FILTER (
      WHERE validation_status = 'validated'
        AND COALESCE(guardia_adult_dosing, '') !~* '[0-9]+([.,][0-9]+)?[[:space:]]*(mcg|µg|μg|ug|mg|g|kg|ml|l|ui|iu|u|meq|mmol|mui|inhalaciones|comprimidos|gotas?|tabletas|unidades)([^[:alpha:]]|$)'
        AND publication_status = 'pending_clinical_approval'
    ),
    count(*) FILTER (
      WHERE validation_status = 'extracted_pending_review'
        AND publication_status = 'pending_clinical_approval'
    ),
    count(*) FILTER (WHERE publication_status = 'pending_clinical_approval'),
    count(*) FILTER (WHERE publication_status = 'approved_published'),
    count(*) FILTER (WHERE curated_by = 'Eduardo Marques')
  INTO v_total, v_published, v_pending_no_dose, v_pending_review, v_pending, v_approved, v_curated
  FROM public.vademecum_active_ingredients;

  IF v_total <> 336 OR v_published <> 282 OR v_pending_no_dose <> 54
     OR v_pending_review <> 0 OR v_pending <> 54 OR v_approved <> 282 OR v_curated <> 282
  THEN
    RAISE EXCEPTION 'FAIL: publication counts total/published/no-dose/review/pending/approved/curated=%/%/%/%/%/%/%',
      v_total, v_published, v_pending_no_dose, v_pending_review, v_pending, v_approved, v_curated;
  END IF;

  IF (
    SELECT count(*) FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-PRIDOPIDINA', 'DRG-DASABUVIR', 'DRG-TELAPREVIR')
      AND publication_status = 'pending_clinical_approval'
  ) <> 3 THEN
    RAISE EXCEPTION 'FAIL: appendix-only drugs must remain pending';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.vademecum_active_ingredients
    WHERE validation_status = 'extracted_pending_review'
  ) THEN
    RAISE EXCEPTION 'FAIL: zero extracted_pending_review monographs should remain after Fase A closure';
  END IF;

  SELECT count(*) INTO v_resolved_published
  FROM public.vademecum_active_ingredients
  WHERE id IN (
      'DRG-DIPIRONA', 'DRG-TEICOPLANINA', 'DRG-NORFLOXACINA',
      'DRG-CARVEDILOL', 'DRG-DILTIAZEM', 'DRG-EPLERENONA', 'DRG-NITROGLICERINA'
    )
    AND validation_status = 'validated'
    AND publication_status = 'approved_published'
    AND curated_by = 'Eduardo Marques';

  IF v_resolved_published <> 7 THEN
    RAISE EXCEPTION 'FAIL: expected all 7 Fase A + review resolved drugs published, got %', v_resolved_published;
  END IF;

  SELECT count(*) INTO v_closed_pending
  FROM public.vademecum_active_ingredients
  WHERE id IN (
      'DRG-SULFAMETOXAZOL', 'DRG-CLOXACILINA', 'DRG-ACIDO-NALIDIXICO',
      'DRG-BETRIXABAN', 'DRG-CIRAPARANTAG', 'DRG-BACITRACINA'
    )
    AND publication_status = 'pending_clinical_approval'
    AND NULLIF(btrim(guardia_adult_dosing), '') IS NULL
    AND NULLIF(btrim(approval_notes), '') IS NOT NULL;

  IF v_closed_pending <> 6 THEN
    RAISE EXCEPTION 'FAIL: expected all 6 closed Fase A huecos pending with written notes, got %', v_closed_pending;
  END IF;

  SELECT count(*) INTO v_cotrim_ints
  FROM public.vademecum_drug_interactions
  WHERE (drug_a_id = 'DRG-COTRIMOXAZOL' OR target_drug_id = 'DRG-COTRIMOXAZOL')
    AND validation_status = 'validated';

  IF v_cotrim_ints < 7 OR NOT EXISTS (
    SELECT 1 FROM public.vademecum_active_ingredients
    WHERE id = 'DRG-COTRIMOXAZOL'
      AND publication_status = 'approved_published'
      AND guardia_adult_dosing ~* '[0-9]+([.,][0-9]+)?[[:space:]]*(mg|g)'
  ) THEN
    RAISE EXCEPTION 'FAIL: DRG-COTRIMOXAZOL must be published with numeric dosing and >=7 validated interactions (got %)', v_cotrim_ints;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.vademecum_active_ingredients
    WHERE id IN (
      'DRG-ACIDO-SALICILICO', 'DRG-ANDEXANET-ALFA', 'DRG-ARGATROBAN',
      'DRG-BIVALIRUDINA', 'DRG-DALTEPARINA', 'DRG-DESIRUDINA',
      'DRG-DIPIRIDAMOL', 'DRG-ENOXAPARINA', 'DRG-ESTREPTOCINASA',
      'DRG-ETORICOXIB', 'DRG-LEPIRUDINA', 'DRG-PEGLOTICASA',
      'DRG-RASBURICASA', 'DRG-RETEPLASA', 'DRG-TENECTEPLASA',
      'DRG-TINZAPARINA', 'DRG-VORAPAXAR'
    )
      AND publication_status <> 'pending_clinical_approval'
  ) THEN
    RAISE EXCEPTION 'FAIL: 17 legacy approvals without numeric adult doses must be pending';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.vademecum_active_ingredients
    WHERE publication_status = 'approved_published'
      AND COALESCE(guardia_adult_dosing, '') !~* '[0-9]+([.,][0-9]+)?[[:space:]]*(mcg|µg|μg|ug|mg|g|kg|ml|l|ui|iu|u|meq|mmol|mui|inhalaciones|comprimidos|gotas?|tabletas|unidades)([^[:alpha:]]|$)'
  ) THEN
    RAISE EXCEPTION 'FAIL: approved drugs must have a numeric adult dose and unit';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.vademecum_drug_families
    WHERE publication_status = 'approved_published' AND validation_status IS DISTINCT FROM 'validated'
  ) OR EXISTS (
    SELECT 1 FROM public.vademecum_drug_interactions
    WHERE publication_status = 'approved_published' AND validation_status IS DISTINCT FROM 'validated'
  ) OR EXISTS (
    SELECT 1 FROM public.vademecum_patient_context_rules
    WHERE publication_status = 'approved_published' AND validation_status IS DISTINCT FROM 'validated'
  ) OR EXISTS (
    SELECT 1 FROM public.vademecum_adverse_reactions
    WHERE publication_status = 'approved_published' AND validation_status IS DISTINCT FROM 'validated'
  ) OR EXISTS (
    SELECT 1 FROM public.vademecum_therapeutic_alternatives
    WHERE publication_status = 'approved_published' AND validation_status IS DISTINCT FROM 'validated'
  ) THEN
    RAISE EXCEPTION 'FAIL: every published child row must have validated status';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-ESTREPTOCINASA', 'DRG-LEPIRUDINA')
      AND publication_status <> 'pending_clinical_approval'
  ) THEN
    RAISE EXCEPTION 'FAIL: streptokinase and lepirudin without doses must remain pending';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.vademecum_patient_context_rules
    WHERE id = 'CTX-FASEA-DIP-001'
      AND drug_id = 'DRG-DIPIRONA'
      AND condition_key = 'third_trimester_ge_28w'
      AND rule_metric = 'gestational_weeks'
      AND rule_operator = '>='
      AND rule_min_value = 28.0
      AND publication_status = 'approved_published'
  ) THEN
    RAISE EXCEPTION 'FAIL: CTX-FASEA-DIP-001 must enforce gestational_weeks >= 28.0 and be published';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.vademecum_patient_faq
    WHERE publication_status <> 'pending_clinical_approval'
  ) OR EXISTS (
    SELECT 1 FROM public.vademecum_presentations
    WHERE publication_status <> 'pending_clinical_approval'
  ) THEN
    RAISE EXCEPTION 'FAIL: patient FAQ and presentations must remain pending in this publication batch';
  END IF;
END $publication_counts$;

SET LOCAL ROLE authenticated;

DO $dipirona_pregnancy_boundary$
DECLARE
  v_eval jsonb;
  v_hit boolean;
  v_week int;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000099"}',
    true
  );

  v_eval := public.evaluate_treatment_guardia(
    '["DRG-DIPIRONA"]'::jsonb,
    '[]'::jsonb,
    '{"is_pregnant": true, "gestational_weeks": 27}'::jsonb,
    false
  );
  SELECT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval -> 'patient_context_alerts', '[]'::jsonb)) a
    WHERE a ->> 'rule_id' = 'CTX-FASEA-DIP-001'
  ) INTO v_hit;
  IF v_hit OR v_eval ->> 'overall_decision' <> 'clear' THEN
    RAISE EXCEPTION 'FAIL: CTX-FASEA-DIP-001 must not trigger at gestational_weeks=27 (decision=%, alerts=%)',
      v_eval ->> 'overall_decision', v_eval -> 'patient_context_alerts';
  END IF;

  FOREACH v_week IN ARRAY ARRAY[28, 32, 33] LOOP
    v_eval := public.evaluate_treatment_guardia(
      '["DRG-DIPIRONA"]'::jsonb,
      '[]'::jsonb,
      jsonb_build_object('is_pregnant', true, 'gestational_weeks', v_week),
      false
    );
    SELECT EXISTS (
      SELECT 1
      FROM jsonb_array_elements(COALESCE(v_eval -> 'patient_context_alerts', '[]'::jsonb)) a
      WHERE a ->> 'rule_id' = 'CTX-FASEA-DIP-001'
        AND a ->> 'condition_key' = 'third_trimester_ge_28w'
        AND a ->> 'severity_tier' = 'contraindicated'
    ) INTO v_hit;
    IF NOT v_hit OR v_eval ->> 'overall_decision' <> 'contraindicated' THEN
      RAISE EXCEPTION 'FAIL: CTX-FASEA-DIP-001 must trigger contraindicated at gestational_weeks=% (decision=%, alerts=%)',
        v_week, v_eval ->> 'overall_decision', v_eval -> 'patient_context_alerts';
    END IF;
  END LOOP;
END $dipirona_pregnancy_boundary$;

RESET ROLE;

ROLLBACK;
