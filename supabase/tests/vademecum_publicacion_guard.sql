-- Disposable local DB ONLY. Run after the base vademecum seeds,
-- 20261210150000_vademecum_publicacion.sql,
-- 20261212120000_vademecum_fase_a_triage_and_review_closure.sql, and
-- 20261212150000_vademecum_pk_engine_and_blockers.sql have been applied.
-- Confirms the PR 1 + CH-14 + CH-18 + CH-59 + CH-60 + CH-44 + CH-50 + CH-53 + CH-29 + CH-25 + CH-22 + CH-43 + CH-51 + CH-71 + CH-72 + CH-73 + CH-74 + CH-75 + CH-76 publication cohort (942/299/643), PK classifiers,
-- interaction_trigger non-drugs, strict numeric dosing gate, and zero orphan families.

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
  v_published_drugs int;
  v_published_triggers int;
  v_pending_no_dose int;
  v_pending_review int;
  v_pending int;
  v_curated int;
  v_blockers_published int;
  v_closed_pending int;
  v_cotrim_ints int;
  v_orphan_target_fams int;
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
    count(*) FILTER (WHERE publication_status = 'approved_published' AND monograph_status = 'validated_monograph'),
    count(*) FILTER (WHERE publication_status = 'approved_published' AND monograph_status = 'interaction_trigger'),
    count(*) FILTER (
      WHERE monograph_status = 'validated_monograph'
        AND validation_status = 'validated'
        AND COALESCE(guardia_adult_dosing, '') !~* '[0-9]+([.,][0-9]+)?[[:space:]]*(mcg|µg|μg|ug|mg|g|kg|ml|l|ui|iu|u|meq|mmol|mui|inhalaciones|comprimidos|gotas?|tabletas|unidades)([^[:alpha:]]|$)'
        AND publication_status = 'pending_clinical_approval'
    ),
    count(*) FILTER (WHERE validation_status = 'extracted_pending_review'),
    count(*) FILTER (WHERE publication_status = 'pending_clinical_approval'),
    count(*) FILTER (WHERE curated_by = 'Eduardo Marques')
  INTO v_total, v_published, v_published_drugs, v_published_triggers, v_pending_no_dose, v_pending_review, v_pending, v_curated
  FROM public.vademecum_active_ingredients;

  IF v_total <> 942 OR v_published <> 299 OR v_published_drugs <> 297 OR v_published_triggers <> 2
     OR v_pending_no_dose <> 170 OR v_pending_review <> 0 OR v_pending <> 643 OR v_curated <> 299
  THEN
    RAISE EXCEPTION 'FAIL: publication counts total/pub/drugs/triggers/no-dose/review/pending/curated=%/%/%/%/%/%/%/%',
      v_total, v_published, v_published_drugs, v_published_triggers, v_pending_no_dose, v_pending_review, v_pending, v_curated;
  END IF;

  IF (
    SELECT count(*) FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-PRIDOPIDINA', 'DRG-DASABUVIR', 'DRG-TELAPREVIR')
      AND publication_status = 'pending_clinical_approval'
  ) <> 3 THEN
    RAISE EXCEPTION 'FAIL: appendix-only drugs must remain pending';
  END IF;

  SELECT count(*) INTO v_blockers_published
  FROM public.vademecum_active_ingredients
  WHERE id IN (
      'DRG-FENITOINA', 'DRG-KETOCONAZOL', 'DRG-HIDROXIDO-AL-MG', 'DRG-ETORICOXIB',
      'DRG-FENOBARBITAL', 'DRG-VARDENAFIL', 'DRG-TADALAFILO', 'DRG-CLORURO-POTASIO',
      'DRG-PREGABALINA', 'DRG-AMLODIPINO', 'DRG-ENOXAPARINA', 'DRG-NISTATINA',
      'DRG-N-ACETILCISTEINA', 'DRG-FINASTERIDA', 'DRG-PRAMIPEXOL'
    )
    AND monograph_status = 'validated_monograph'
    AND validation_status = 'validated'
    AND publication_status = 'approved_published'
    AND curated_by = 'Eduardo Marques';

  IF v_blockers_published <> 15 THEN
    RAISE EXCEPTION 'FAIL: expected all 15 PR1 blockers published, got %', v_blockers_published;
  END IF;

  IF (
    SELECT count(*) FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-ETANOL', 'DRG-JUGO-TORONJA')
      AND monograph_status = 'interaction_trigger'
      AND validation_status = 'validated'
      AND publication_status = 'approved_published'
      AND guardia_adult_dosing IS NULL
      AND dosing_source IS NULL
  ) <> 2 THEN
    RAISE EXCEPTION 'FAIL: DRG-ETANOL and DRG-JUGO-TORONJA must be published interaction_trigger rows with NULL dosing';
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
      'DRG-DIPIRIDAMOL', 'DRG-ESTREPTOCINASA', 'DRG-LEPIRUDINA',
      'DRG-PEGLOTICASA', 'DRG-RASBURICASA', 'DRG-RETEPLASA',
      'DRG-TENECTEPLASA', 'DRG-TINZAPARINA', 'DRG-VORAPAXAR'
    )
      AND publication_status <> 'pending_clinical_approval'
  ) THEN
    RAISE EXCEPTION 'FAIL: 15 remaining legacy non-numeric rows must stay pending';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.vademecum_active_ingredients
    WHERE publication_status = 'approved_published'
      AND monograph_status = 'validated_monograph'
      AND COALESCE(guardia_adult_dosing, '') !~* '[0-9]+([.,][0-9]+)?[[:space:]]*(mcg|µg|μg|ug|mg|g|kg|ml|l|ui|iu|u|meq|mmol|mui|inhalaciones|comprimidos|gotas?|tabletas|unidades)([^[:alpha:]]|$)'
  ) THEN
    RAISE EXCEPTION 'FAIL: every approved validated_monograph must have a numeric adult dose and unit';
  END IF;

  WITH RECURSIVE pub_fams(id, parent_family_id) AS (
    SELECT f.id, f.parent_family_id
    FROM public.vademecum_drug_families f
    WHERE f.id IN (
      SELECT DISTINCT family_id FROM public.vademecum_active_ingredients
      WHERE publication_status = 'approved_published' AND family_id IS NOT NULL
      UNION
      SELECT DISTINCT unnest(COALESCE(pk_classifier_families, '{}'::text[]))
      FROM public.vademecum_active_ingredients
      WHERE publication_status = 'approved_published'
    )
    UNION
    SELECT parent.id, parent.parent_family_id
    FROM public.vademecum_drug_families parent
    JOIN pub_fams child ON child.parent_family_id = parent.id
  )
  SELECT count(DISTINCT i.target_family_id) INTO v_orphan_target_fams
  FROM public.vademecum_drug_interactions i
  WHERE i.publication_status = 'approved_published'
    AND i.target_family_id IS NOT NULL
    AND i.target_family_id NOT IN (SELECT id FROM pub_fams);

  IF v_orphan_target_fams <> 0 THEN
    RAISE EXCEPTION 'FAIL: % published interaction target_family_id(s) have zero published members', v_orphan_target_fams;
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

ROLLBACK;
