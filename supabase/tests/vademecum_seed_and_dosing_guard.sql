-- Disposable local DB ONLY (QA2 C15 vademecum seed + dosing guard contract).
-- Verifies that:
--   1. The seed migrations load 78 chapters (11 completed_validated: APP-02, CH-14, CH-18, CH-29,
--      CH-30, CH-36, CH-42, CH-57, CH-58, CH-59, CH-60; 42 in_progress partial chapters) and 491 active
--      ingredients (489 validated_monograph: 435 with nonblank dosing text [310 Goodman 14e
--      + 115 FDA label + 6 DailyMed + 4 ANVISA bula] and 54 NULL; plus 2 non-prescribable
--      interaction_trigger rows [DRG-ETANOL, DRG-JUGO-TORONJA] with NULL dosing; 0 stubs;
--      0 extracted_pending_review). Publication + Fase A + PR1 approve 299 entries
--      (297 prescribable drugs with numeric dose+unit + 2 interaction_trigger); 192 remain pending
--      (132 dose-completed pending approval [21 #1330 + 45 CH-14 + 25 CH-18 + 9 CH-59 + 14 CH-60 + 18 CH-29] + 60 blocked
--      [16 legacy + 22 CH-14 + 4 CH-18 + 2 CH-59 + 3 CH-60 + 13 CH-29]; 0 CH-14/CH-18/CH-59/CH-60/CH-29 new rows published).
--   2. Upgraded stubs retain zero placeholder text (0 drug stubs, 0 family stubs),
--      dosing_source tracks 'Goodman 14e' (310), 'FDA label' (115), 'DailyMed' (6),
--      'ANVISA bula' (4), and NULL (56), INT-T181-A5-065 QTc safety fix is present, and
--      PK classifier families + interaction_trigger fire live Guardia alerts without leaking
--      triggers into prescribable search.
--   3. approve_vademecum_publication() rejects non-admin authenticated callers (42501),
--      is not executable by anon, and rejects partial 'in_progress' chapters (23514).
--   4. Approving CH-30, CH-36, and CH-42 publishes EXACTLY 89 monographs
--      (21 + 34 + 34, including DailyMed Ticlopidina and ANVISA bula Dipirona), excluding
--      Betrixaban and Ciraparantag (NULL), all unapproved CH-58/CH-57/in_progress rows, and APP-02.
--   5. Approving CH-58 publishes EXACTLY 43 monographs (total 132; including ANVISA bula
--      Teicoplanina, excluding 2 NULL: Bacitracina, Cloxacilina), and approving CH-57 publishes
--      EXACTLY 15 monographs (total 147; including ANVISA bula Norfloxacina, excluding 2 NULL:
--      Acido nalidixico, Sulfametoxazol monotherapy).
--   6. Authenticated search_vademecum_ingredients(..., p_include_unapproved => false)
--      keeps unapproved monographs (including Top-181 in_progress chapters) and
--      interaction_trigger rows hidden and returns approved monographs only.
-- All mutations roll back cleanly at the end of the transaction.

BEGIN;

DO $guard$
BEGIN
  IF current_setting('autamedica.isolated_test', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'isolated_test must be on';
  END IF;
END $guard$;

-- 1. Verify exact seeded counts (0 approved_published after migration).
DO $seed_counts$
DECLARE
  v_chapters_total int;
  v_chapters_completed int;
  v_chapters_in_progress int;
  v_chapters_published int;
  v_ing_total int;
  v_ing_val int;
  v_ing_triggers int;
  v_ing_with_dosing int;
  v_ing_no_dosing int;
  v_ing_stubs int;
  v_ing_pending int;
  v_ing_published int;
  v_fam_stubs int;
  v_src_goodman int;
  v_src_fda int;
  v_src_dailymed int;
  v_src_anvisa int;
  v_src_null int;
  v_stale_stub_count int;
  v_fn regprocedure := 'public.approve_vademecum_publication(text,text,text,uuid)'::regprocedure;
BEGIN
  IF has_function_privilege('anon', v_fn, 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: anon must not have EXECUTE on approve_vademecum_publication';
  END IF;

  SELECT
    count(*),
    count(*) FILTER (WHERE status = 'completed_validated'),
    count(*) FILTER (WHERE status = 'in_progress'),
    count(*) FILTER (WHERE publication_status = 'approved_published')
  INTO v_chapters_total, v_chapters_completed, v_chapters_in_progress, v_chapters_published
  FROM public.vademecum_chapters;

  IF v_chapters_total <> 78 OR v_chapters_completed <> 11 OR v_chapters_in_progress <> 42 OR v_chapters_published <> 0 THEN
    RAISE EXCEPTION 'FAIL: unexpected chapter counts total=%, completed=%, in_progress=%, published=%',
      v_chapters_total, v_chapters_completed, v_chapters_in_progress, v_chapters_published;
  END IF;

  SELECT
    count(*),
    count(*) FILTER (WHERE monograph_status = 'validated_monograph' AND validation_status = 'validated'),
    count(*) FILTER (WHERE monograph_status = 'interaction_trigger' AND validation_status = 'validated'),
    count(*) FILTER (
      WHERE monograph_status = 'validated_monograph'
        AND validation_status = 'validated'
        AND NULLIF(btrim(guardia_adult_dosing), '') IS NOT NULL
    ),
    count(*) FILTER (
      WHERE monograph_status = 'validated_monograph'
        AND validation_status = 'validated'
        AND NULLIF(btrim(guardia_adult_dosing), '') IS NULL
    ),
    count(*) FILTER (WHERE monograph_status = 'stub_from_cross_reference' OR validation_status = 'cross_ref_stub'),
    count(*) FILTER (WHERE monograph_status = 'validated_monograph' AND validation_status = 'extracted_pending_review'),
    count(*) FILTER (WHERE publication_status = 'approved_published')
  INTO v_ing_total, v_ing_val, v_ing_triggers, v_ing_with_dosing, v_ing_no_dosing, v_ing_stubs, v_ing_pending, v_ing_published
  FROM public.vademecum_active_ingredients;

  IF v_ing_total <> 491
     OR v_ing_val <> 489
     OR v_ing_triggers <> 2
     OR v_ing_with_dosing <> 435
     OR v_ing_no_dosing <> 54
     OR v_ing_stubs <> 0
     OR v_ing_pending <> 0
     OR v_ing_published <> 299
  THEN
    RAISE EXCEPTION 'FAIL: unexpected ingredient counts total=%, val=%, triggers=%, with_dosing=%, no_dosing=%, stubs=%, pending=%, published=%',
      v_ing_total, v_ing_val, v_ing_triggers, v_ing_with_dosing, v_ing_no_dosing, v_ing_stubs, v_ing_pending, v_ing_published;
  END IF;

  SELECT count(*) INTO v_fam_stubs
  FROM public.vademecum_drug_families
  WHERE validation_status = 'cross_ref_stub';

  IF v_fam_stubs <> 0 THEN
    RAISE EXCEPTION 'FAIL: expected 0 family cross_ref_stubs, got %', v_fam_stubs;
  END IF;

  SELECT
    count(*) FILTER (WHERE dosing_source = 'Goodman 14e'),
    count(*) FILTER (WHERE dosing_source = 'FDA label'),
    count(*) FILTER (WHERE dosing_source = 'DailyMed'),
    count(*) FILTER (WHERE dosing_source = 'ANVISA bula'),
    count(*) FILTER (WHERE dosing_source IS NULL)
  INTO v_src_goodman, v_src_fda, v_src_dailymed, v_src_anvisa, v_src_null
  FROM public.vademecum_active_ingredients;

  IF v_src_goodman <> 310 OR v_src_fda <> 115 OR v_src_dailymed <> 6 OR v_src_anvisa <> 4 OR v_src_null <> 56 THEN
    RAISE EXCEPTION 'FAIL: unexpected dosing_source distribution goodman=%, fda=%, dailymed=%, anvisa=%, null=%',
      v_src_goodman, v_src_fda, v_src_dailymed, v_src_anvisa, v_src_null;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.vademecum_active_ingredients
    WHERE id = 'DRG-AMIKACINA'
      AND primary_chapter_id = 'CH-59'
      AND dosing_source = 'Goodman 14e'
      AND publication_status = 'pending_clinical_approval'
      AND NULLIF(btrim(guardia_adult_dosing), '') IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'FAIL: DRG-AMIKACINA must be seeded pending_clinical_approval with Goodman 14e dosing';
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-NETILMICINA', 'DRG-KANAMICINA')
      AND guardia_adult_dosing IS NULL
      AND dosing_source IS NULL
      AND publication_status = 'pending_clinical_approval'
  ) <> 2 THEN
    RAISE EXCEPTION 'FAIL: 2 CH-59 blocked drugs must retain NULL dosing/source and pending_clinical_approval';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.vademecum_active_ingredients
    WHERE id = 'DRG-ESCITALOPRAM'
      AND primary_chapter_id = 'CH-18'
      AND dosing_source = 'Goodman 14e'
      AND publication_status = 'pending_clinical_approval'
      AND NULLIF(btrim(guardia_adult_dosing), '') IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'FAIL: DRG-ESCITALOPRAM must be seeded pending_clinical_approval with Goodman 14e dosing';
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-MIANSERINA', 'DRG-REBOXETINA', 'DRG-MOCLOBEMIDA', 'DRG-BREXANOLONA')
      AND guardia_adult_dosing IS NULL
      AND dosing_source IS NULL
      AND publication_status = 'pending_clinical_approval'
  ) <> 4 THEN
    RAISE EXCEPTION 'FAIL: 4 CH-18 blocked drugs must retain NULL dosing/source and pending_clinical_approval';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.vademecum_drug_interactions
    WHERE id = 'INT-T181-A5-065'
      AND publication_status = 'pending_clinical_approval'
      AND action_now NOT ILIKE '%ni toxicidad aditiva%'
      AND action_now NOT ILIKE '%preferir azitromicina%'
      AND action_now ILIKE '%QTc%'
  ) THEN
    RAISE EXCEPTION 'FAIL: INT-T181-A5-065 must stay pending and omit unsafe azithromycin/QTc recommendation';
  END IF;

  SELECT count(*) INTO v_stale_stub_count
  FROM public.vademecum_active_ingredients
  WHERE (
      id IN (
        'DRG-AMPICILINA', 'DRG-PENICILINA-G', 'DRG-COTRIMOXAZOL', 'DRG-CIPROFLOXACINA',
        'DRG-METRONIDAZOL', 'DRG-OMEPRAZOL', 'DRG-FLUOXETINA', 'DRG-METOPROLOL',
        'DRG-AZITROMICINA', 'DRG-FLUCONAZOL', 'DRG-RIFAMPICINA', 'DRG-DIGOXINA', 'DRG-INSULINA-NPH'
      )
      AND (monograph_status <> 'validated_monograph' OR validation_status <> 'validated')
    )
    OR source_pages LIKE '%Pendiente%'
    OR source_pages LIKE '%Referencia cruzada%'
    OR EXISTS (
      SELECT 1 FROM unnest(guardia_clinical_indications) g WHERE g LIKE '%Pendiente%'
    );

  IF v_stale_stub_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: upgraded stubs retained placeholder fields (count=%)', v_stale_stub_count;
  END IF;

  DECLARE
    v_ch29_status text;
    v_ch29_pub text;
    v_ch29_drugs int;
    v_ch29_ints int;
    v_ch29_ctx int;
    v_ch29_adr int;
    v_ch29_alt int;
    v_ch29_blocked_pending int;
  BEGIN
    SELECT status, publication_status, drugs_extracted, interactions_count, context_rules_count, adverse_rx_count, alternatives_count
    INTO v_ch29_status, v_ch29_pub, v_ch29_drugs, v_ch29_ints, v_ch29_ctx, v_ch29_adr, v_ch29_alt
    FROM public.vademecum_chapters
    WHERE id = 'CH-29';

    IF v_ch29_status <> 'completed_validated'
       OR v_ch29_pub <> 'pending_clinical_approval'
       OR v_ch29_drugs <> 36 OR v_ch29_ints <> 86 OR v_ch29_ctx <> 30 OR v_ch29_adr <> 21 OR v_ch29_alt <> 13 THEN
      RAISE EXCEPTION 'FAIL: CH-29 metadata mismatch status=%, pub=%, counts=%/%/%/%/%',
        v_ch29_status, v_ch29_pub, v_ch29_drugs, v_ch29_ints, v_ch29_ctx, v_ch29_adr, v_ch29_alt;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.vademecum_active_ingredients
      WHERE id = 'DRG-CLORTALIDONA'
        AND primary_chapter_id = 'CH-29'
        AND dosing_source = 'Goodman 14e'
        AND publication_status = 'pending_clinical_approval'
        AND NULLIF(btrim(guardia_adult_dosing), '') IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'FAIL: DRG-CLORTALIDONA must be seeded pending_clinical_approval with Goodman 14e dosing';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.vademecum_active_ingredients
      WHERE id = 'DRG-TOLVAPTAN'
        AND primary_chapter_id = 'CH-29'
        AND dosing_source = 'FDA label'
        AND publication_status = 'pending_clinical_approval'
        AND NULLIF(btrim(guardia_adult_dosing), '') IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'FAIL: DRG-TOLVAPTAN must be seeded pending_clinical_approval with FDA label dosing';
    END IF;

    SELECT count(*) INTO v_ch29_blocked_pending
    FROM public.vademecum_active_ingredients
    WHERE id IN (
      'DRG-GLICERINA', 'DRG-ISOSORBIDA-OSMOTICA', 'DRG-UREA', 'DRG-AZOSEMIDA',
      'DRG-PIRETANIDA', 'DRG-BENDROFLUMETIAZIDA', 'DRG-METICLOTIAZIDA', 'DRG-CANRENONA',
      'DRG-CANRENOATO-POTASIO', 'DRG-NESIRITIDA', 'DRG-CARPERITIDA', 'DRG-LIPRESINA',
      'DRG-CONIVAPTAN'
    )
      AND guardia_adult_dosing IS NULL
      AND dosing_source IS NULL
      AND publication_status = 'pending_clinical_approval';

    IF v_ch29_blocked_pending <> 13 THEN
      RAISE EXCEPTION 'FAIL: 13 CH-29 blocked drugs must retain NULL dosing/source and pending_clinical_approval (got %)', v_ch29_blocked_pending;
    END IF;
  END;
END $seed_counts$;

-- 1a. Verify CTX-FASEA-DIP-001 third-trimester boundary (week 28 inclusive, without optional flag).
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

  -- Week 27 with is_pregnant=true and no third_trimester_pregnancy flag must NOT trigger CTX-FASEA-DIP-001.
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

  -- Weeks 28, 32, and 33 with is_pregnant=true and no optional flag MUST trigger CTX-FASEA-DIP-001.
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

-- 1b. PR 1 live contract tests: PK classifier families, interaction_trigger non-drugs,
--     FAM-CATIONES-ANTIACIDOS chelation, and newly unlocked Top-315 blockers.
DO $pr1_pk_engine_and_triggers$
DECLARE
  v_eval jsonb;
  v_hit boolean;
  v_dup_hit boolean;
  v_trig_search_n int;
  v_case record;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000099"}',
    true
  );

  -- Non-prescribable interaction_trigger rows must NEVER leak into search_vademecum_ingredients.
  SELECT count(*) INTO v_trig_search_n
  FROM (
    SELECT id FROM public.search_vademecum_ingredients('etanol', 10, false)
    UNION ALL
    SELECT id FROM public.search_vademecum_ingredients('toronja', 10, false)
    UNION ALL
    SELECT id FROM public.search_vademecum_ingredients('pomelo', 10, false)
  ) s
  WHERE s.id IN ('DRG-ETANOL', 'DRG-JUGO-TORONJA');

  IF v_trig_search_n <> 0 THEN
    RAISE EXCEPTION 'FAIL: interaction_trigger rows leaked into search_vademecum_ingredients (count=%)', v_trig_search_n;
  END IF;

  -- Verify live Guardia alerts across every PK classifier family, interaction_trigger,
  -- FAM-CATIONES-ANTIACIDOS, and critical direct blockers.
  FOR v_case IN
    SELECT * FROM (VALUES
      -- FAM-INHIBIDORES-CYP3A4 (4 contraindicated + 2 major via pk_classifier_families)
      ('DRG-TICAGRELOR',   'DRG-CLARITROMICINA', 'INT-CH36-025',    'contraindicated'),
      ('DRG-COLCHICINA',   'DRG-ITRACONAZOL',    'INT-CH42-023',    'contraindicated'),
      ('DRG-DOMPERIDONA',  'DRG-VORICONAZOL',    'INT-T181-A3-035', 'contraindicated'),
      ('DRG-EPLERENONA',   'DRG-RITONAVIR',      'INT-WIN-002',     'contraindicated'),
      ('DRG-RIVAROXABAN',  'DRG-POSACONAZOL',    'INT-CH36-045',    'major_action_required'),
      ('DRG-APIXABAN',     'DRG-ITRACONAZOL',    'INT-CH36-049',    'major_action_required'),
      ('DRG-EPLERENONA',   'DRG-KETOCONAZOL',    'INT-WIN-003',     'contraindicated'),
      -- FAM-INDUCTORES-FUERTES-CYP (via rifampicina, fenitoina, fenobarbital)
      ('DRG-RIVAROXABAN',  'DRG-RIFAMPICINA',    'INT-CH36-047',    'contraindicated'),
      ('DRG-APIXABAN',     'DRG-FENITOINA',      'INT-CH36-051',    'contraindicated'),
      ('DRG-TICAGRELOR',   'DRG-FENOBARBITAL',   'INT-CH36-026',    'major_action_required'),
      ('DRG-DEXAMETASONA', 'DRG-RIFAMPICINA',    'INT-T181-A1-037', 'major_action_required'),
      -- FAM-INHIBIDORES-PGP (itraconazol via pk_classifier_families)
      ('DRG-DABIGATRAN',   'DRG-ITRACONAZOL',    'INT-CH36-006',    'major_action_required'),
      -- FAM-CATIONES-ANTIACIDOS (6 chelation alerts via DRG-HIDROXIDO-AL-MG)
      ('DRG-CIPROFLOXACINA', 'DRG-HIDROXIDO-AL-MG', 'INT-CH57-013',    'major_action_required'),
      ('DRG-LEVOFLOXACINA',  'DRG-HIDROXIDO-AL-MG', 'INT-CH57-014',    'major_action_required'),
      ('DRG-MOXIFLOXACINA',  'DRG-HIDROXIDO-AL-MG', 'INT-CH57-015',    'major_action_required'),
      ('DRG-OFLOXACINA',     'DRG-HIDROXIDO-AL-MG', 'INT-CH57-016',    'major_action_required'),
      ('DRG-NORFLOXACINA',   'DRG-HIDROXIDO-AL-MG', 'INT-CH57-017',    'major_action_required'),
      ('DRG-DOXICICLINA',    'DRG-HIDROXIDO-AL-MG', 'INT-T181-A5-004', 'moderate_monitor'),
      -- interaction_trigger without dosing: ethanol & grapefruit (direct + CYP3A4 class)
      ('DRG-MORFINA',      'DRG-ETANOL',         'INT-T181-A4-032', 'contraindicated'),
      ('DRG-PARACETAMOL',  'DRG-ETANOL',         'INT-CH42-018',    'major_action_required'),
      ('DRG-SIMVASTATINA', 'DRG-JUGO-TORONJA',   'INT-APP02-017',   'major_action_required'),
      ('DRG-TICAGRELOR',   'DRG-JUGO-TORONJA',   'INT-CH36-025',    'contraindicated'),
      -- Direct Top-315 blockers unlocked in PR 1
      ('DRG-NITROGLICERINA',  'DRG-VARDENAFIL',       'INT-WIN-008',     'contraindicated'),
      ('DRG-NITROGLICERINA',  'DRG-TADALAFILO',       'INT-T181-A2-054', 'contraindicated'),
      ('DRG-ESPIRONOLACTONA', 'DRG-CLORURO-POTASIO',  'INT-T181-A2-045', 'contraindicated'),
      ('DRG-SIMVASTATINA',    'DRG-AMLODIPINO',       'INT-T181-A2-010', 'major_action_required'),
      ('DRG-PREGABALINA',     'DRG-MORFINA',          'INT-T181-A4-034', 'major_action_required'),
      ('DRG-ETORICOXIB',      'DRG-ENALAPRIL',        'INT-CH42-071',    'major_action_required')
    ) AS t(cand_id, comed_id, expected_int_id, expected_sev)
  LOOP
    v_eval := public.evaluate_treatment_guardia(
      jsonb_build_array(v_case.cand_id),
      jsonb_build_array(v_case.comed_id),
      '{}'::jsonb,
      false
    );
    SELECT EXISTS (
      SELECT 1
      FROM jsonb_array_elements(COALESCE(v_eval -> 'interactions', '[]'::jsonb)) i
      WHERE i ->> 'interaction_id' = v_case.expected_int_id
        AND i ->> 'severity_tier' = v_case.expected_sev
    ) INTO v_hit;

    IF NOT v_hit OR jsonb_array_length(COALESCE(v_eval -> 'unresolved_items', '[]'::jsonb)) <> 0 THEN
      RAISE EXCEPTION 'FAIL: PR1 interaction % (% + %) expected severity %, got decision=%, unresolved=%, interactions=%',
        v_case.expected_int_id, v_case.cand_id, v_case.comed_id, v_case.expected_sev,
        v_eval ->> 'overall_decision', v_eval -> 'unresolved_items', v_eval -> 'interactions';
    END IF;
  END LOOP;

  -- Two unrelated therapeutic drugs sharing a pk_classifier family must NOT raise same_class_duplication.
  v_eval := public.evaluate_treatment_guardia(
    '["DRG-ITRACONAZOL"]'::jsonb,
    '["DRG-CLARITROMICINA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  SELECT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval -> 'duplication_alerts', '[]'::jsonb)) d
    WHERE d ->> 'shared_code' = 'FAM-INHIBIDORES-CYP3A4'
  ) INTO v_dup_hit;
  IF v_dup_hit THEN
    RAISE EXCEPTION 'FAIL: pk_classifier family FAM-INHIBIDORES-CYP3A4 must not trigger same_class_duplication';
  END IF;
END $pr1_pk_engine_and_triggers$;

RESET ROLE;

-- This suite exercises the approval RPC from an unpublished seed baseline. The preceding guard
-- verifies the new PR's 275-row approved cohort; reset that cohort inside this rollback-only
-- transaction so the legacy chapter-by-chapter approval scenarios remain isolated.
UPDATE public.vademecum_active_ingredients
SET publication_status = 'pending_clinical_approval', approved_by = NULL, approved_at = NULL, curated_by = NULL
WHERE publication_status = 'approved_published';

UPDATE public.vademecum_drug_families
SET publication_status = 'pending_clinical_approval', approved_by = NULL, approved_at = NULL
WHERE publication_status = 'approved_published';

UPDATE public.vademecum_drug_interactions
SET publication_status = 'pending_clinical_approval', approved_by = NULL, approved_at = NULL
WHERE publication_status = 'approved_published';

UPDATE public.vademecum_patient_context_rules
SET publication_status = 'pending_clinical_approval', approved_by = NULL, approved_at = NULL
WHERE publication_status = 'approved_published';

UPDATE public.vademecum_adverse_reactions
SET publication_status = 'pending_clinical_approval', approved_by = NULL, approved_at = NULL
WHERE publication_status = 'approved_published';

UPDATE public.vademecum_therapeutic_alternatives
SET publication_status = 'pending_clinical_approval', approved_by = NULL, approved_at = NULL
WHERE publication_status = 'approved_published';

-- 1b. Verify vademecum_presentations table schema, ACLs, and BR Batch 1 seeded counts (0 published).
DO $presentations_contract$
DECLARE
  v_pres_total int;
  v_pres_drugs int;
  v_pres_br int;
  v_pres_val int;
  v_pres_pub int;
  v_pres_src int;
  v_rls_enabled boolean;
BEGIN
  IF to_regclass('public.vademecum_presentations') IS NULL THEN
    RAISE EXCEPTION 'FAIL: public.vademecum_presentations table missing';
  END IF;

  SELECT relrowsecurity INTO v_rls_enabled
  FROM pg_class
  WHERE oid = 'public.vademecum_presentations'::regclass;

  IF v_rls_enabled IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'FAIL: RLS must be enabled on public.vademecum_presentations';
  END IF;

  IF has_table_privilege('anon', 'public.vademecum_presentations'::regclass, 'SELECT')
     OR has_table_privilege('authenticated', 'public.vademecum_presentations'::regclass, 'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES')
  THEN
    RAISE EXCEPTION 'FAIL: excessive ACL privilege granted on public.vademecum_presentations';
  END IF;

  SELECT
    count(*),
    count(DISTINCT drug_id),
    count(*) FILTER (WHERE country = 'BR'),
    count(*) FILTER (WHERE validation_status = 'validated'),
    count(*) FILTER (WHERE publication_status = 'approved_published'),
    count(*) FILTER (WHERE source = 'medicamentos.api.br')
  INTO v_pres_total, v_pres_drugs, v_pres_br, v_pres_val, v_pres_pub, v_pres_src
  FROM public.vademecum_presentations;

  IF v_pres_total <> 171
     OR v_pres_drugs <> 45
     OR v_pres_br <> 171
     OR v_pres_val <> 171
     OR v_pres_pub <> 0
     OR v_pres_src <> 171
  THEN
    RAISE EXCEPTION 'FAIL: unexpected presentations counts total=%, drugs=%, br=%, val=%, pub=%, src=%',
      v_pres_total, v_pres_drugs, v_pres_br, v_pres_val, v_pres_pub, v_pres_src;
  END IF;
END $presentations_contract$;

-- 2. Verify non-admin authenticated user (including NULL profile lookup) is rejected (42501).
DO $auth_reject$
DECLARE
  v_denied boolean := false;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000099"}',
    true
  );
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000099', true);

  BEGIN
    PERFORM public.approve_vademecum_publication('CH-30', 'approved_published', 'unauthorized test', NULL);
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;

  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL: non-admin user was able to invoke approve_vademecum_publication';
  END IF;
END $auth_reject$;

-- 3. Approve CH-30, CH-36, CH-42 as service_role and verify exact 87 published (CH-58 still pending).
DO $approve_87$
DECLARE
  v_r30 jsonb;
  v_r36 jsonb;
  v_r42 jsonb;
  v_published_total int;
  v_no_dosing_published int;
  v_stubs_published int;
  v_pending_published int;
  v_ch58_published int;
  v_app02_interactions_published int;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  v_r30 := public.approve_vademecum_publication('CH-30', 'approved_published', 'CI contract test CH-30', NULL);
  v_r36 := public.approve_vademecum_publication('CH-36', 'approved_published', 'CI contract test CH-36', NULL);
  v_r42 := public.approve_vademecum_publication('CH-42', 'approved_published', 'CI contract test CH-42', NULL);

  IF (v_r30 -> 'updated_counts' ->> 'active_ingredients')::int <> 21 THEN
    RAISE EXCEPTION 'FAIL: CH-30 expected 21 published ingredients, got %', v_r30;
  END IF;
  IF (v_r36 -> 'updated_counts' ->> 'active_ingredients')::int <> 34 THEN
    RAISE EXCEPTION 'FAIL: CH-36 expected 34 published ingredients (incl. DailyMed Ticlopidina, excl. 2 NULL), got %', v_r36;
  END IF;
  IF (v_r42 -> 'updated_counts' ->> 'active_ingredients')::int <> 34 THEN
    RAISE EXCEPTION 'FAIL: CH-42 expected 34 published ingredients (incl. ANVISA bula Dipirona), got %', v_r42;
  END IF;

  SELECT count(*) INTO v_published_total
  FROM public.vademecum_active_ingredients
  WHERE publication_status = 'approved_published';

  SELECT count(*) INTO v_no_dosing_published
  FROM public.vademecum_active_ingredients
  WHERE NULLIF(btrim(guardia_adult_dosing), '') IS NULL
    AND publication_status = 'approved_published';

  SELECT count(*) INTO v_stubs_published
  FROM public.vademecum_active_ingredients
  WHERE monograph_status = 'stub_from_cross_reference'
    AND publication_status = 'approved_published';

  SELECT count(*) INTO v_pending_published
  FROM public.vademecum_active_ingredients
  WHERE validation_status = 'extracted_pending_review'
    AND publication_status = 'approved_published';

  SELECT count(*) INTO v_ch58_published
  FROM public.vademecum_active_ingredients
  WHERE primary_chapter_id = 'CH-58'
    AND publication_status = 'approved_published';

  SELECT count(*) INTO v_app02_interactions_published
  FROM public.vademecum_drug_interactions
  WHERE source_chapter_id = 'APP-02'
    AND publication_status = 'approved_published';

  IF v_published_total <> 89
     OR v_no_dosing_published <> 0
     OR v_stubs_published <> 0
     OR v_pending_published <> 0
     OR v_ch58_published <> 0
     OR v_app02_interactions_published <> 0
  THEN
    RAISE EXCEPTION 'FAIL: post-approval invariant violated total=%, no_dosing=%, stubs=%, pending=%, ch58=%, app02=%',
      v_published_total, v_no_dosing_published, v_stubs_published, v_pending_published, v_ch58_published, v_app02_interactions_published;
  END IF;

  -- Partial in_progress chapters from Top-181 must NOT be approvable until completed_validated.
  BEGIN
    PERFORM public.approve_vademecum_publication('CH-51', 'approved_published', 'should reject partial chapter', NULL);
    RAISE EXCEPTION 'FAIL: approve_vademecum_publication must reject in_progress chapter CH-51';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
END $approve_87$;

-- 4. Verify authenticated search_vademecum_ingredients(..., p_include_unapproved => false) before CH-58 approval.
SET LOCAL ROLE authenticated;

DO $search_checks_pre_ch58$
DECLARE
  v_enalapril_n int;
  v_ibuprofeno_n int;
  v_paracetamol_n int;
  v_betrixaban_n int;
  v_amox_n int;
  v_amp_n int;
  v_pending_n int;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000099"}',
    true
  );

  SELECT count(*) INTO v_enalapril_n
  FROM public.search_vademecum_ingredients('enalapril', 10, false)
  WHERE id = 'DRG-ENALAPRIL';

  SELECT count(*) INTO v_ibuprofeno_n
  FROM public.search_vademecum_ingredients('ibuprofeno', 10, false)
  WHERE id = 'DRG-IBUPROFENO';

  SELECT count(*) INTO v_paracetamol_n
  FROM public.search_vademecum_ingredients('paracetamol', 10, false)
  WHERE id = 'DRG-PARACETAMOL';

  SELECT count(*) INTO v_betrixaban_n
  FROM public.search_vademecum_ingredients('betrixaban', 10, false)
  WHERE id = 'DRG-BETRIXABAN'
     OR publication_status <> 'approved_published'
     OR NULLIF(btrim(guardia_adult_dosing), '') IS NULL;

  SELECT count(*) INTO v_amox_n
  FROM public.search_vademecum_ingredients('amoxicilina', 10, false);

  SELECT count(*) INTO v_amp_n
  FROM public.search_vademecum_ingredients('ampicilina', 10, false);

  SELECT count(*) INTO v_pending_n
  FROM public.search_vademecum_ingredients('carvedilol', 10, false)
  WHERE id = 'DRG-CARVEDILOL'
     OR publication_status <> 'approved_published';

  IF v_enalapril_n <> 1 OR v_ibuprofeno_n <> 1 OR v_paracetamol_n <> 1 THEN
    RAISE EXCEPTION 'FAIL: expected approved search matches enalapril=%, ibuprofeno=%, paracetamol=%',
      v_enalapril_n, v_ibuprofeno_n, v_paracetamol_n;
  END IF;

  IF v_betrixaban_n <> 0 OR v_amox_n <> 0 OR v_amp_n <> 0 OR v_pending_n <> 0 THEN
    RAISE EXCEPTION 'FAIL: unapproved monographs leaked into search betrixaban=%, amox=%, amp=%, pending=%',
      v_betrixaban_n, v_amox_n, v_amp_n, v_pending_n;
  END IF;
END $search_checks_pre_ch58$;

RESET ROLE;

-- 5. Approve CH-58 as service_role and verify exact 43 published (23 Goodman + 19 FDA/DailyMed + 1 ANVISA bula; excluding 2 NULL + stubs).
DO $approve_ch58$
DECLARE
  v_r58 jsonb;
  v_published_total int;
  v_no_dosing_published int;
  v_stubs_published int;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  v_r58 := public.approve_vademecum_publication('CH-58', 'approved_published', 'CI contract test CH-58', NULL);

  IF (v_r58 -> 'updated_counts' ->> 'families')::int <> 7
     OR (v_r58 -> 'updated_counts' ->> 'active_ingredients')::int <> 43
     OR (v_r58 -> 'updated_counts' ->> 'interactions')::int <> 27
     OR (v_r58 -> 'updated_counts' ->> 'patient_context_rules')::int <> 23
     OR (v_r58 -> 'updated_counts' ->> 'adverse_reactions')::int <> 17
     OR (v_r58 -> 'updated_counts' ->> 'therapeutic_alternatives')::int <> 15
  THEN
    RAISE EXCEPTION 'FAIL: CH-58 unexpected approval counts: %', v_r58;
  END IF;

  SELECT count(*) INTO v_published_total
  FROM public.vademecum_active_ingredients
  WHERE publication_status = 'approved_published';

  SELECT count(*) INTO v_no_dosing_published
  FROM public.vademecum_active_ingredients
  WHERE NULLIF(btrim(guardia_adult_dosing), '') IS NULL
    AND publication_status = 'approved_published';

  SELECT count(*) INTO v_stubs_published
  FROM public.vademecum_active_ingredients
  WHERE monograph_status = 'stub_from_cross_reference'
    AND publication_status = 'approved_published';

  IF v_published_total <> 132 OR v_no_dosing_published <> 0 OR v_stubs_published <> 0 THEN
    RAISE EXCEPTION 'FAIL: CH-58 post-approval invariant violated total=%, no_dosing=%, stubs=%',
      v_published_total, v_no_dosing_published, v_stubs_published;
  END IF;
END $approve_ch58$;

-- 6. Approve CH-57 as service_role and verify exact 15 published (9 Goodman + 5 FDA/DailyMed + 1 ANVISA bula; excluding 2 NULL + stubs).
DO $approve_ch57$
DECLARE
  v_r57 jsonb;
  v_published_total int;
  v_no_dosing_published int;
  v_stubs_published int;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  v_r57 := public.approve_vademecum_publication('CH-57', 'approved_published', 'CI contract test CH-57', NULL);

  IF (v_r57 -> 'updated_counts' ->> 'families')::int <> 3
     OR (v_r57 -> 'updated_counts' ->> 'active_ingredients')::int <> 15
     OR (v_r57 -> 'updated_counts' ->> 'interactions')::int <> 29
     OR (v_r57 -> 'updated_counts' ->> 'patient_context_rules')::int <> 21
     OR (v_r57 -> 'updated_counts' ->> 'adverse_reactions')::int <> 16
     OR (v_r57 -> 'updated_counts' ->> 'therapeutic_alternatives')::int <> 10
  THEN
    RAISE EXCEPTION 'FAIL: CH-57 unexpected approval counts: %', v_r57;
  END IF;

  SELECT count(*) INTO v_published_total
  FROM public.vademecum_active_ingredients
  WHERE publication_status = 'approved_published';

  SELECT count(*) INTO v_no_dosing_published
  FROM public.vademecum_active_ingredients
  WHERE NULLIF(btrim(guardia_adult_dosing), '') IS NULL
    AND publication_status = 'approved_published';

  SELECT count(*) INTO v_stubs_published
  FROM public.vademecum_active_ingredients
  WHERE monograph_status = 'stub_from_cross_reference'
    AND publication_status = 'approved_published';

  IF v_published_total <> 147 OR v_no_dosing_published <> 0 OR v_stubs_published <> 0 THEN
    RAISE EXCEPTION 'FAIL: CH-57 post-approval invariant violated total=%, no_dosing=%, stubs=%',
      v_published_total, v_no_dosing_published, v_stubs_published;
  END IF;
END $approve_ch57$;

-- 7. Verify authenticated search returns Goodman + FDA/DailyMed/ANVISA approved monographs while excluding remaining NULL-dosing & stub rows.
SET LOCAL ROLE authenticated;

DO $search_checks_post_ch57$
DECLARE
  v_amox_n int;
  v_amox_clav_n int;
  v_cefepima_n int;
  v_ticlo_n int;
  v_dela_n int;
  v_cipro_n int;
  v_dipirona_n int;
  v_teico_n int;
  v_norflox_n int;
  v_null_dosing_leak int;
  v_pres_leak int;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000099"}',
    true
  );

  SELECT count(*) INTO v_amox_n
  FROM public.search_vademecum_ingredients('amoxicilina', 10, false)
  WHERE id = 'DRG-AMOXICILINA';

  SELECT count(*) INTO v_amox_clav_n
  FROM public.search_vademecum_ingredients('amoxicilina', 20, false)
  WHERE id = 'DRG-AMOXICILINA-CLAVULANATO' AND dosing_source = 'FDA label';

  SELECT count(*) INTO v_cefepima_n
  FROM public.search_vademecum_ingredients('cefepima', 10, false)
  WHERE id = 'DRG-CEFEPIMA' AND dosing_source = 'FDA label';

  SELECT count(*) INTO v_ticlo_n
  FROM public.search_vademecum_ingredients('ticlopidina', 10, false)
  WHERE id = 'DRG-TICLOPIDINA' AND dosing_source = 'DailyMed';

  SELECT count(*) INTO v_dela_n
  FROM public.search_vademecum_ingredients('delafloxacina', 10, false)
  WHERE id = 'DRG-DELAFLOXACINA' AND dosing_source = 'FDA label';

  SELECT count(*) INTO v_cipro_n
  FROM public.search_vademecum_ingredients('ciprofloxacina', 10, false)
  WHERE id = 'DRG-CIPROFLOXACINA' AND dosing_source = 'Goodman 14e';

  SELECT count(*) INTO v_dipirona_n
  FROM public.search_vademecum_ingredients('dipirona', 10, false)
  WHERE id = 'DRG-DIPIRONA' AND dosing_source = 'ANVISA bula';

  SELECT count(*) INTO v_teico_n
  FROM public.search_vademecum_ingredients('teicoplanina', 10, false)
  WHERE id = 'DRG-TEICOPLANINA' AND dosing_source = 'ANVISA bula';

  SELECT count(*) INTO v_norflox_n
  FROM public.search_vademecum_ingredients('norfloxacina', 10, false)
  WHERE id = 'DRG-NORFLOXACINA' AND dosing_source = 'ANVISA bula';

  SELECT count(*) INTO v_null_dosing_leak
  FROM (
    SELECT * FROM public.search_vademecum_ingredients('bacitracina', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('cloxacilina', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('nalidixico', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('sulfametoxazol', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('tinidazol', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('metformina', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('salbutamol', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('omeprazol', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('diazepam', 20, false)
  ) s
  WHERE s.id IN (
      'DRG-BACITRACINA', 'DRG-CLOXACILINA', 'DRG-ACIDO-NALIDIXICO', 'DRG-SULFAMETOXAZOL',
      'DRG-TINIDAZOL', 'DRG-METFORMINA', 'DRG-SALBUTAMOL', 'DRG-OMEPRAZOL', 'DRG-DIAZEPAM'
    )
     OR NULLIF(btrim(s.guardia_adult_dosing), '') IS NULL
     OR s.publication_status <> 'approved_published';

  SELECT count(*) INTO v_pres_leak
  FROM public.vademecum_presentations;

  IF v_amox_n <> 1 OR v_amox_clav_n <> 1 OR v_cefepima_n <> 1 OR v_ticlo_n <> 1
     OR v_dela_n <> 1 OR v_cipro_n <> 1 OR v_dipirona_n <> 1 OR v_teico_n <> 1
     OR v_norflox_n <> 1 OR v_null_dosing_leak <> 0 OR v_pres_leak <> 0
  THEN
    RAISE EXCEPTION 'FAIL: post-Fase-A search check failed amox=%, amox_clav=%, cefepima=%, ticlo=%, dela=%, cipro=%, dip=%, teico=%, norflox=%, leak=%, pres_leak=%',
      v_amox_n, v_amox_clav_n, v_cefepima_n, v_ticlo_n, v_dela_n, v_cipro_n, v_dipirona_n, v_teico_n, v_norflox_n, v_null_dosing_leak, v_pres_leak;
  END IF;
END $search_checks_post_ch57$;

DO $faq_auth_leak$
DECLARE
  v_faq_leak int;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000099"}',
    true
  );
  SELECT count(*) INTO v_faq_leak FROM public.vademecum_patient_faq;
  IF v_faq_leak <> 0 THEN
    RAISE EXCEPTION 'FAIL: unapproved patient_faq rows leaked to non-admin authenticated caller: %', v_faq_leak;
  END IF;
END $faq_auth_leak$;

RESET ROLE;

-- 7b. Approve CH-14 as service_role inside rollback-only test transaction and verify exact 52 published
--     (7 reused Goodman + 10 new Goodman + 35 new FDA label; excluding 22 NULL-dosing blocked rows),
--     plus Bisoprolol search visibility and zero leak of NULL-dosing blocked CH-14 monographs.
DO $approve_ch14$
DECLARE
  v_r14 jsonb;
  v_published_total int;
  v_no_dosing_published int;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  v_r14 := public.approve_vademecum_publication('CH-14', 'approved_published', 'CI contract test CH-14', NULL);

  IF (v_r14 -> 'updated_counts' ->> 'families')::int <> 10
     OR (v_r14 -> 'updated_counts' ->> 'active_ingredients')::int <> 52
     OR (v_r14 -> 'updated_counts' ->> 'interactions')::int <> 80
     OR (v_r14 -> 'updated_counts' ->> 'patient_context_rules')::int <> 27
     OR (v_r14 -> 'updated_counts' ->> 'adverse_reactions')::int <> 24
     OR (v_r14 -> 'updated_counts' ->> 'therapeutic_alternatives')::int <> 15
  THEN
    RAISE EXCEPTION 'FAIL: CH-14 unexpected approval counts: %', v_r14;
  END IF;

  SELECT count(*) INTO v_published_total
  FROM public.vademecum_active_ingredients
  WHERE publication_status = 'approved_published';

  SELECT count(*) INTO v_no_dosing_published
  FROM public.vademecum_active_ingredients
  WHERE NULLIF(btrim(guardia_adult_dosing), '') IS NULL
    AND publication_status = 'approved_published';

  IF v_published_total <> 199 OR v_no_dosing_published <> 0 THEN
    RAISE EXCEPTION 'FAIL: CH-14 post-approval invariant violated total=%, no_dosing=%',
      v_published_total, v_no_dosing_published;
  END IF;
END $approve_ch14$;

SET LOCAL ROLE authenticated;

DO $search_checks_post_ch14$
DECLARE
  v_biso_n int;
  v_esmolol_n int;
  v_ch14_null_leak int;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000099"}',
    true
  );

  SELECT count(*) INTO v_biso_n
  FROM public.search_vademecum_ingredients('bisoprolol', 10, false)
  WHERE id = 'DRG-BISOPROLOL' AND dosing_source = 'FDA label';

  SELECT count(*) INTO v_esmolol_n
  FROM public.search_vademecum_ingredients('esmolol', 10, false)
  WHERE id = 'DRG-ESMOLOL' AND dosing_source = 'Goodman 14e';

  SELECT count(*) INTO v_ch14_null_leak
  FROM (
    SELECT * FROM public.search_vademecum_ingredients('dopexamina', 10, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('pemolina', 10, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('yohimbina', 10, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('oximetazolina', 10, false)
  ) s
  WHERE s.id IN ('DRG-DOPEXAMINA', 'DRG-PEMOLINA', 'DRG-YOHIMBINA', 'DRG-OXIMETAZOLINA')
     OR NULLIF(btrim(s.guardia_adult_dosing), '') IS NULL
     OR s.publication_status <> 'approved_published';

  IF v_biso_n <> 1 OR v_esmolol_n <> 1 OR v_ch14_null_leak <> 0 THEN
    RAISE EXCEPTION 'FAIL: post-CH-14 search check failed bisoprolol=%, esmolol=%, null_leak=%',
      v_biso_n, v_esmolol_n, v_ch14_null_leak;
  END IF;
END $search_checks_post_ch14$;

RESET ROLE;

-- 7c. Approve CH-18 as service_role and verify exact 34 published (9 pre-existing incl. DRG-BUSPIRONA + 25 new dosed; excluding 4 NULL blocked).
DO $approve_ch18$
DECLARE
  v_r18 jsonb;
  v_published_total int;
  v_no_dosing_published int;
  v_stubs_published int;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  v_r18 := public.approve_vademecum_publication('CH-18', 'approved_published', 'CI contract test CH-18', NULL);

  IF (v_r18 -> 'updated_counts' ->> 'families')::int <> 5
     OR (v_r18 -> 'updated_counts' ->> 'active_ingredients')::int <> 34
     OR (v_r18 -> 'updated_counts' ->> 'interactions')::int <> 46
     OR (v_r18 -> 'updated_counts' ->> 'patient_context_rules')::int <> 21
     OR (v_r18 -> 'updated_counts' ->> 'adverse_reactions')::int <> 17
     OR (v_r18 -> 'updated_counts' ->> 'therapeutic_alternatives')::int <> 11
  THEN
    RAISE EXCEPTION 'FAIL: CH-18 unexpected approval counts: %', v_r18;
  END IF;

  SELECT count(*) INTO v_published_total
  FROM public.vademecum_active_ingredients
  WHERE publication_status = 'approved_published';

  SELECT count(*) INTO v_no_dosing_published
  FROM public.vademecum_active_ingredients
  WHERE NULLIF(btrim(guardia_adult_dosing), '') IS NULL
    AND publication_status = 'approved_published';

  SELECT count(*) INTO v_stubs_published
  FROM public.vademecum_active_ingredients
  WHERE monograph_status = 'stub_from_cross_reference'
    AND publication_status = 'approved_published';

  IF v_published_total <> 233 OR v_no_dosing_published <> 0 OR v_stubs_published <> 0 THEN
    RAISE EXCEPTION 'FAIL: CH-18 post-approval invariant violated total=%, no_dosing=%, stubs=%',
      v_published_total, v_no_dosing_published, v_stubs_published;
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-MIANSERINA', 'DRG-REBOXETINA', 'DRG-MOCLOBEMIDA', 'DRG-BREXANOLONA')
      AND publication_status = 'pending_clinical_approval'
      AND guardia_adult_dosing IS NULL
  ) <> 4 THEN
    RAISE EXCEPTION 'FAIL: 4 CH-18 blocked drugs must remain pending with NULL dosing';
  END IF;
END $approve_ch18$;

SET LOCAL ROLE authenticated;

DO $search_checks_post_ch18$
DECLARE
  v_escit_n int;
  v_desven_n int;
  v_ch18_blocked_leak int;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000099"}',
    true
  );

  SELECT count(*) INTO v_escit_n
  FROM public.search_vademecum_ingredients('escitalopram', 10, false)
  WHERE id = 'DRG-ESCITALOPRAM' AND dosing_source = 'Goodman 14e';

  SELECT count(*) INTO v_desven_n
  FROM public.search_vademecum_ingredients('desvenlafaxina', 10, false)
  WHERE id = 'DRG-DESVENLAFAXINA' AND dosing_source = 'FDA label';

  SELECT count(*) INTO v_ch18_blocked_leak
  FROM (
    SELECT * FROM public.search_vademecum_ingredients('mianserina', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('reboxetina', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('moclobemida', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('brexanolona', 20, false)
  ) s
  WHERE s.id IN ('DRG-MIANSERINA', 'DRG-REBOXETINA', 'DRG-MOCLOBEMIDA', 'DRG-BREXANOLONA')
     OR NULLIF(btrim(s.guardia_adult_dosing), '') IS NULL
     OR s.publication_status <> 'approved_published';

  IF v_escit_n <> 1 OR v_desven_n <> 1 OR v_ch18_blocked_leak <> 0 THEN
    RAISE EXCEPTION 'FAIL: post-CH-18 search check failed escit=%, desven=%, blocked_leak=%',
      v_escit_n, v_desven_n, v_ch18_blocked_leak;
  END IF;
END $search_checks_post_ch18$;

RESET ROLE;

-- 7d. Approve CH-59 as service_role and verify exact 12 published (9 Goodman + 3 FDA label; excluding 2 NULL blocked).
DO $approve_ch59$
DECLARE
  v_r59 jsonb;
  v_published_total int;
  v_no_dosing_published int;
  v_stubs_published int;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  v_r59 := public.approve_vademecum_publication('CH-59', 'approved_published', 'CI contract test CH-59', NULL);

  IF (v_r59 -> 'updated_counts' ->> 'families')::int <> 3
     OR (v_r59 -> 'updated_counts' ->> 'active_ingredients')::int <> 12
     OR (v_r59 -> 'updated_counts' ->> 'interactions')::int <> 37
     OR (v_r59 -> 'updated_counts' ->> 'patient_context_rules')::int <> 26
     OR (v_r59 -> 'updated_counts' ->> 'adverse_reactions')::int <> 17
     OR (v_r59 -> 'updated_counts' ->> 'therapeutic_alternatives')::int <> 10
  THEN
    RAISE EXCEPTION 'FAIL: CH-59 unexpected approval counts: %', v_r59;
  END IF;

  SELECT count(*) INTO v_published_total
  FROM public.vademecum_active_ingredients
  WHERE publication_status = 'approved_published';

  SELECT count(*) INTO v_no_dosing_published
  FROM public.vademecum_active_ingredients
  WHERE NULLIF(btrim(guardia_adult_dosing), '') IS NULL
    AND publication_status = 'approved_published';

  SELECT count(*) INTO v_stubs_published
  FROM public.vademecum_active_ingredients
  WHERE monograph_status = 'stub_from_cross_reference'
    AND publication_status = 'approved_published';

  IF v_published_total <> 245 OR v_no_dosing_published <> 0 OR v_stubs_published <> 0 THEN
    RAISE EXCEPTION 'FAIL: CH-59 post-approval invariant violated total=%, no_dosing=%, stubs=%',
      v_published_total, v_no_dosing_published, v_stubs_published;
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-NETILMICINA', 'DRG-KANAMICINA')
      AND publication_status = 'pending_clinical_approval'
      AND guardia_adult_dosing IS NULL
  ) <> 2 THEN
    RAISE EXCEPTION 'FAIL: 2 CH-59 blocked drugs must remain pending with NULL dosing';
  END IF;
END $approve_ch59$;

SET LOCAL ROLE authenticated;

DO $search_checks_post_ch59$
DECLARE
  v_amik_n int;
  v_tobra_n int;
  v_colis_n int;
  v_meten_n int;
  v_ch59_blocked_leak int;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000099"}',
    true
  );

  SELECT count(*) INTO v_amik_n
  FROM public.search_vademecum_ingredients('amikacina', 10, false)
  WHERE id = 'DRG-AMIKACINA' AND dosing_source = 'Goodman 14e';

  SELECT count(*) INTO v_tobra_n
  FROM public.search_vademecum_ingredients('tobramicina', 10, false)
  WHERE id = 'DRG-TOBRAMICINA' AND dosing_source = 'Goodman 14e';

  SELECT count(*) INTO v_colis_n
  FROM public.search_vademecum_ingredients('colistina', 10, false)
  WHERE id = 'DRG-COLISTINA' AND dosing_source = 'FDA label';

  SELECT count(*) INTO v_meten_n
  FROM public.search_vademecum_ingredients('metenamina', 10, false)
  WHERE id = 'DRG-METENAMINA' AND dosing_source = 'FDA label';

  SELECT count(*) INTO v_ch59_blocked_leak
  FROM (
    SELECT * FROM public.search_vademecum_ingredients('netilmicina', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('kanamicina', 20, false)
  ) s
  WHERE s.id IN ('DRG-NETILMICINA', 'DRG-KANAMICINA')
     OR NULLIF(btrim(s.guardia_adult_dosing), '') IS NULL
     OR s.publication_status <> 'approved_published';

  IF v_amik_n <> 1 OR v_tobra_n <> 1 OR v_colis_n <> 1 OR v_meten_n <> 1 OR v_ch59_blocked_leak <> 0 THEN
    RAISE EXCEPTION 'FAIL: post-CH-59 search check failed amik=%, tobra=%, colis=%, meten=%, blocked_leak=%',
      v_amik_n, v_tobra_n, v_colis_n, v_meten_n, v_ch59_blocked_leak;
  END IF;
END $search_checks_post_ch59$;

RESET ROLE;

-- 7e. Approve CH-60 as service_role inside rollback-only test transaction and verify exact 19 published
--     (5 reused Goodman + 11 new Goodman + 2 FDA label + 1 DailyMed; excluding 4 NULL-dosing blocked rows),
--     plus search visibility, zero leak of blocked CH-60 monographs, and live Linezolid x IMAO/ATC Guardia alerts.
DO $approve_ch60$
DECLARE
  v_r60 jsonb;
  v_published_total int;
  v_no_dosing_published int;
  v_stubs_published int;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  v_r60 := public.approve_vademecum_publication('CH-60', 'approved_published', 'CI contract test CH-60', NULL);

  IF (v_r60 -> 'updated_counts' ->> 'families')::int <> 8
     OR (v_r60 -> 'updated_counts' ->> 'active_ingredients')::int <> 19
     OR (v_r60 -> 'updated_counts' ->> 'interactions')::int <> 46
     OR (v_r60 -> 'updated_counts' ->> 'patient_context_rules')::int <> 21
     OR (v_r60 -> 'updated_counts' ->> 'adverse_reactions')::int <> 18
     OR (v_r60 -> 'updated_counts' ->> 'therapeutic_alternatives')::int <> 11
  THEN
    RAISE EXCEPTION 'FAIL: CH-60 unexpected approval counts: %', v_r60;
  END IF;

  SELECT count(*) INTO v_published_total
  FROM public.vademecum_active_ingredients
  WHERE publication_status = 'approved_published';

  SELECT count(*) INTO v_no_dosing_published
  FROM public.vademecum_active_ingredients
  WHERE NULLIF(btrim(guardia_adult_dosing), '') IS NULL
    AND publication_status = 'approved_published';

  SELECT count(*) INTO v_stubs_published
  FROM public.vademecum_active_ingredients
  WHERE monograph_status = 'stub_from_cross_reference'
    AND publication_status = 'approved_published';

  IF v_published_total <> 264 OR v_no_dosing_published <> 0 OR v_stubs_published <> 0 THEN
    RAISE EXCEPTION 'FAIL: CH-60 post-approval invariant violated total=%, no_dosing=%, stubs=%',
      v_published_total, v_no_dosing_published, v_stubs_published;
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-TELITROMICINA', 'DRG-RETAPAMULINA', 'DRG-CETROMICINA', 'DRG-SOLITROMICINA')
      AND publication_status = 'pending_clinical_approval'
      AND guardia_adult_dosing IS NULL
  ) <> 4 THEN
    RAISE EXCEPTION 'FAIL: 4 CH-60 blocked drugs must remain pending with NULL dosing';
  END IF;
END $approve_ch60$;

SET LOCAL ROLE authenticated;

DO $search_checks_post_ch60$
DECLARE
  v_linezolid_n int;
  v_demeclo_n int;
  v_mupiro_n int;
  v_ch60_blocked_leak int;
  v_eval_imao jsonb;
  v_eval_atc jsonb;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000099"}',
    true
  );

  SELECT count(*) INTO v_linezolid_n
  FROM public.search_vademecum_ingredients('linezolid', 10, false)
  WHERE id = 'DRG-LINEZOLID' AND dosing_source = 'Goodman 14e';

  SELECT count(*) INTO v_demeclo_n
  FROM public.search_vademecum_ingredients('demeclociclina', 10, false)
  WHERE id = 'DRG-DEMECLOCICLINA' AND dosing_source = 'FDA label';

  SELECT count(*) INTO v_mupiro_n
  FROM public.search_vademecum_ingredients('mupirocina', 10, false)
  WHERE id = 'DRG-MUPIROCINA' AND dosing_source = 'DailyMed';

  SELECT count(*) INTO v_ch60_blocked_leak
  FROM (
    SELECT * FROM public.search_vademecum_ingredients('retapamulina', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('cetromicina', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('solitromicina', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('telitromicina', 20, false)
  ) s
  WHERE s.id IN ('DRG-RETAPAMULINA', 'DRG-CETROMICINA', 'DRG-SOLITROMICINA', 'DRG-TELITROMICINA')
     OR NULLIF(btrim(s.guardia_adult_dosing), '') IS NULL
     OR s.publication_status <> 'approved_published';

  IF v_linezolid_n <> 1 OR v_demeclo_n <> 1 OR v_mupiro_n <> 1 OR v_ch60_blocked_leak <> 0 THEN
    RAISE EXCEPTION 'FAIL: post-CH-60 search check failed linezolid=%, demeclo=%, mupiro=%, blocked_leak=%',
      v_linezolid_n, v_demeclo_n, v_mupiro_n, v_ch60_blocked_leak;
  END IF;

  v_eval_imao := public.evaluate_treatment_guardia(
    '["DRG-LINEZOLID"]'::jsonb,
    '["DRG-FENELZINA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_imao -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH60-035'
      AND i ->> 'severity_tier' = 'contraindicated'
  ) THEN
    RAISE EXCEPTION 'FAIL: Linezolid + Fenelzina must trigger INT-CH60-035 contraindicated (eval=%)', v_eval_imao;
  END IF;

  v_eval_atc := public.evaluate_treatment_guardia(
    '["DRG-LINEZOLID"]'::jsonb,
    '["DRG-AMITRIPTILINA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_atc -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH60-036'
      AND i ->> 'severity_tier' = 'contraindicated'
  ) THEN
    RAISE EXCEPTION 'FAIL: Linezolid + Amitriptilina must trigger INT-CH60-036 contraindicated (eval=%)', v_eval_atc;
  END IF;
END $search_checks_post_ch60$;

RESET ROLE;

-- 7f. Approve CH-29 as service_role inside rollback-only test transaction and verify exact 23 published
-- (5 pre-existing + 7 Goodman 14e + 11 FDA label; excluding 13 NULL blocked).
DO $approve_ch29$
DECLARE
  v_r29 jsonb;
  v_published_total int;
  v_no_dosing_published int;
  v_stubs_published int;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  v_r29 := public.approve_vademecum_publication('CH-29', 'approved_published', 'CI contract test CH-29', NULL);

  IF (v_r29 -> 'updated_counts' ->> 'families')::int <> 7
     OR (v_r29 -> 'updated_counts' ->> 'active_ingredients')::int <> 23
     OR (v_r29 -> 'updated_counts' ->> 'interactions')::int <> 86
     OR (v_r29 -> 'updated_counts' ->> 'patient_context_rules')::int <> 30
     OR (v_r29 -> 'updated_counts' ->> 'adverse_reactions')::int <> 21
     OR (v_r29 -> 'updated_counts' ->> 'therapeutic_alternatives')::int <> 13
  THEN
    RAISE EXCEPTION 'FAIL: CH-29 unexpected approval counts: %', v_r29;
  END IF;

  SELECT count(*) INTO v_published_total
  FROM public.vademecum_active_ingredients
  WHERE publication_status = 'approved_published';

  SELECT count(*) INTO v_no_dosing_published
  FROM public.vademecum_active_ingredients
  WHERE NULLIF(btrim(guardia_adult_dosing), '') IS NULL
    AND publication_status = 'approved_published';

  SELECT count(*) INTO v_stubs_published
  FROM public.vademecum_active_ingredients
  WHERE monograph_status = 'stub_from_cross_reference'
    AND publication_status = 'approved_published';

  IF v_published_total <> 287 OR v_no_dosing_published <> 0 OR v_stubs_published <> 0 THEN
    RAISE EXCEPTION 'FAIL: CH-29 post-approval invariant violated total=%, no_dosing=%, stubs=%',
      v_published_total, v_no_dosing_published, v_stubs_published;
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN (
      'DRG-GLICERINA', 'DRG-ISOSORBIDA-OSMOTICA', 'DRG-UREA', 'DRG-AZOSEMIDA',
      'DRG-PIRETANIDA', 'DRG-BENDROFLUMETIAZIDA', 'DRG-METICLOTIAZIDA', 'DRG-CANRENONA',
      'DRG-CANRENOATO-POTASIO', 'DRG-NESIRITIDA', 'DRG-CARPERITIDA', 'DRG-LIPRESINA',
      'DRG-CONIVAPTAN'
    )
      AND publication_status = 'pending_clinical_approval'
      AND guardia_adult_dosing IS NULL
  ) <> 13 THEN
    RAISE EXCEPTION 'FAIL: 13 CH-29 blocked drugs must remain pending with NULL dosing';
  END IF;
END $approve_ch29$;

SET LOCAL ROLE authenticated;

DO $search_checks_post_ch29$
DECLARE
  v_bumet_n int;
  v_clort_n int;
  v_acet_n int;
  v_tolv_n int;
  v_ch29_blocked_leak int;
  v_eval jsonb;
  v_has_triple_whammy boolean;
  v_hit_int boolean;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000099"}',
    true
  );

  SELECT count(*) INTO v_bumet_n FROM public.search_vademecum_ingredients('bumetanida', 20, false) WHERE id = 'DRG-BUMETANIDA';
  SELECT count(*) INTO v_clort_n FROM public.search_vademecum_ingredients('clortalidona', 20, false) WHERE id = 'DRG-CLORTALIDONA';
  SELECT count(*) INTO v_acet_n FROM public.search_vademecum_ingredients('acetazolamida', 20, false) WHERE id = 'DRG-ACETAZOLAMIDA';
  SELECT count(*) INTO v_tolv_n FROM public.search_vademecum_ingredients('tolvaptán', 20, false) WHERE id = 'DRG-TOLVAPTAN';

  SELECT count(*) INTO v_ch29_blocked_leak
  FROM (
    SELECT * FROM public.search_vademecum_ingredients('azosemida', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('piretanida', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('bendroflumetiazida', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('canrenona', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('nesiritida', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('conivaptán', 20, false)
  ) s
  WHERE s.id IN (
      'DRG-AZOSEMIDA', 'DRG-PIRETANIDA', 'DRG-BENDROFLUMETIAZIDA',
      'DRG-CANRENONA', 'DRG-NESIRITIDA', 'DRG-CONIVAPTAN'
    )
     OR NULLIF(btrim(s.guardia_adult_dosing), '') IS NULL
     OR s.publication_status <> 'approved_published';

  IF v_bumet_n <> 1 OR v_clort_n <> 1 OR v_acet_n <> 1 OR v_tolv_n <> 1 OR v_ch29_blocked_leak <> 0 THEN
    RAISE EXCEPTION 'FAIL: post-CH-29 search check failed bumet=%, clort=%, acet=%, tolv=%, blocked_leak=%',
      v_bumet_n, v_clort_n, v_acet_n, v_tolv_n, v_ch29_blocked_leak;
  END IF;

  -- Triple Whammy: Clortalidona (CH-29) + Enalapril (CH-30) + Ibuprofeno (CH-42)
  v_eval := public.evaluate_treatment_guardia(
    '["DRG-CLORTALIDONA"]'::jsonb,
    '["DRG-ENALAPRIL", "DRG-IBUPROFENO"]'::jsonb,
    '{}'::jsonb,
    false
  );
  SELECT EXISTS (
    SELECT 1 FROM jsonb_array_elements(COALESCE(v_eval -> 'duplication_alerts', '[]'::jsonb)) d
    WHERE d ->> 'duplication_type' = 'triple_whammy_nephrotoxic_triad'
  ) INTO v_has_triple_whammy;
  SELECT EXISTS (
    SELECT 1 FROM jsonb_array_elements(COALESCE(v_eval -> 'interactions', '[]'::jsonb)) x
    WHERE x ->> 'interaction_id' = 'INT-CH29-027'
  ) INTO v_hit_int;
  IF NOT v_has_triple_whammy OR NOT v_hit_int OR v_eval ->> 'overall_decision' <> 'major_action_required' THEN
    RAISE EXCEPTION 'FAIL: CH-29 Triple Whammy check failed (triple=%, int027=%, decision=%)',
      v_has_triple_whammy, v_hit_int, v_eval ->> 'overall_decision';
  END IF;

  -- Amilorida + Espironolactona dual K+-sparing contraindicated hyperkalemia alert (INT-CH29-048)
  v_eval := public.evaluate_treatment_guardia(
    '["DRG-AMILORIDA"]'::jsonb,
    '["DRG-ESPIRONOLACTONA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  SELECT EXISTS (
    SELECT 1 FROM jsonb_array_elements(COALESCE(v_eval -> 'interactions', '[]'::jsonb)) x
    WHERE x ->> 'interaction_id' = 'INT-CH29-048'
  ) INTO v_hit_int;
  IF NOT v_hit_int OR v_eval ->> 'overall_decision' <> 'contraindicated' THEN
    RAISE EXCEPTION 'FAIL: CH-29 Amilorida+Espironolactona check failed (int048=%, decision=%)',
      v_hit_int, v_eval ->> 'overall_decision';
  END IF;

  -- Ácido etacrínico + Gentamicina ototoxicity alert (INT-CH29-005 -> FAM-AMINOGLUCOSIDOS)
  v_eval := public.evaluate_treatment_guardia(
    '["DRG-ACIDO-ETACRINICO"]'::jsonb,
    '["DRG-GENTAMICINA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  SELECT EXISTS (
    SELECT 1 FROM jsonb_array_elements(COALESCE(v_eval -> 'interactions', '[]'::jsonb)) x
    WHERE x ->> 'interaction_id' = 'INT-CH29-005'
  ) INTO v_hit_int;
  IF NOT v_hit_int OR v_eval ->> 'overall_decision' <> 'major_action_required' THEN
    RAISE EXCEPTION 'FAIL: CH-29 Etacrinico+Gentamicina check failed (int005=%, decision=%)',
      v_hit_int, v_eval ->> 'overall_decision';
  END IF;

  -- Tolvaptán + Claritromicina potent CYP3A4 inhibitor contraindication (INT-CH29-067)
  v_eval := public.evaluate_treatment_guardia(
    '["DRG-TOLVAPTAN"]'::jsonb,
    '["DRG-CLARITROMICINA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  SELECT EXISTS (
    SELECT 1 FROM jsonb_array_elements(COALESCE(v_eval -> 'interactions', '[]'::jsonb)) x
    WHERE x ->> 'interaction_id' = 'INT-CH29-067'
  ) INTO v_hit_int;
  IF NOT v_hit_int OR v_eval ->> 'overall_decision' <> 'contraindicated' THEN
    RAISE EXCEPTION 'FAIL: CH-29 Tolvaptan+Claritromicina check failed (int067=%, decision=%)',
      v_hit_int, v_eval ->> 'overall_decision';
  END IF;
END $search_checks_post_ch29$;

RESET ROLE;

-- 8. Verify patient FAQ seed invariants, privileges, and CHECK consistency guard.
DO $patient_faq_checks$
DECLARE
  v_total int;
  v_drugs int;
  v_pending_rev int;
  v_published int;
  v_no_data int;
  v_caution int;
  v_urgent int;
  v_avoid int;
  v_safe int;
  v_bad_no_data int;
  v_bad_answered int;
BEGIN
  IF has_table_privilege('anon', 'public.vademecum_patient_faq', 'SELECT')
     OR has_table_privilege('authenticated', 'public.vademecum_patient_faq', 'INSERT')
     OR has_table_privilege('authenticated', 'public.vademecum_patient_faq', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.vademecum_patient_faq', 'DELETE')
  THEN
    RAISE EXCEPTION 'FAIL: unexpected write or anon privilege on public.vademecum_patient_faq';
  END IF;

  SELECT
    count(*),
    count(DISTINCT drug_id),
    count(*) FILTER (WHERE validation_status = 'extracted_pending_review'),
    count(*) FILTER (WHERE publication_status = 'approved_published'),
    count(*) FILTER (WHERE action_tier = 'no_data'),
    count(*) FILTER (WHERE action_tier = 'caution'),
    count(*) FILTER (WHERE action_tier = 'seek_care_urgent'),
    count(*) FILTER (WHERE action_tier = 'avoid'),
    count(*) FILTER (WHERE action_tier = 'safe'),
    count(*) FILTER (WHERE action_tier = 'no_data' AND (answer_es IS NOT NULL OR answer_pt IS NOT NULL)),
    count(*) FILTER (
      WHERE action_tier <> 'no_data'
        AND (NULLIF(btrim(answer_es), '') IS NULL OR NULLIF(btrim(answer_pt), '') IS NULL OR NULLIF(btrim(source), '') IS NULL OR NULLIF(btrim(source_ref), '') IS NULL)
    )
  INTO v_total, v_drugs, v_pending_rev, v_published, v_no_data, v_caution, v_urgent, v_avoid, v_safe, v_bad_no_data, v_bad_answered
  FROM public.vademecum_patient_faq;

  IF v_total <> 80 OR v_drugs <> 10 OR v_pending_rev <> 80 OR v_published <> 0
     OR v_no_data <> 38 OR v_caution <> 20 OR v_urgent <> 9 OR v_avoid <> 7 OR v_safe <> 6
     OR v_bad_no_data <> 0 OR v_bad_answered <> 0
  THEN
    RAISE EXCEPTION 'FAIL: unexpected vademecum_patient_faq counts total=%, drugs=%, pending=%, pub=%, tiers=%/%/%/%/%, bad=%/%',
      v_total, v_drugs, v_pending_rev, v_published, v_no_data, v_caution, v_urgent, v_avoid, v_safe, v_bad_no_data, v_bad_answered;
  END IF;

  BEGIN
    INSERT INTO public.vademecum_patient_faq (
      id, drug_id, question_key, question_es, question_pt, answer_es, answer_pt, action_tier, source, source_ref
    ) VALUES (
      'FAQ-TEST-INVALID', 'DRG-ENALAPRIL', 'alcohol', 'Q ES', 'Q PT', NULL, 'PT', 'caution', 'FDA label', 'setid test'
    );
    RAISE EXCEPTION 'FAIL: chk_vademecum_patient_faq_answer_consistency did not reject NULL answer on non-no_data row';
  EXCEPTION
    WHEN check_violation THEN
      NULL;
  END;
END $patient_faq_checks$;

SELECT 'PASS: vademecum PR1 + #1330 + CH-14 (#1352) + CH-18 (#1360) + CH-59 (#1358) + CH-60 (#1359) + CH-29 (#1355) seed & PK engine counts (491 entries: 489 validated_monograph + 2 interaction_trigger; 299 approved / 192 pending [132 dose-completed pending approval + 60 blocked; 0 CH-14/CH-18/CH-59/CH-60/CH-29 new pending drugs published]; 435 nonblank dosing / 54 NULL + 2 triggers; 0 pending review; 0 stubs), dosing_source (310 Goodman + 115 FDA + 6 DailyMed + 4 ANVISA bula + 56 NULL), INT-T181-A5-065 QTc fix, CH-14 Bisoprolol, CH-18 Escitalopram, CH-59 approval/search, CH-60 Linezolid/IMAO/ATC gaps & CH-29 Triple Whammy/Tolvaptan/blocked gate, PK families & triggers verified' AS result;

ROLLBACK;
