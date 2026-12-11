-- Disposable local DB ONLY. Run after the base vademecum seeds and
-- 20261210150000_vademecum_publicacion.sql have been applied.
-- Confirms the publication cohort, honest curator metadata, and excluded batches.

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

  IF v_total <> 335 OR v_published <> 275 OR v_pending_no_dose <> 56
     OR v_pending_review <> 4 OR v_pending <> 60 OR v_approved <> 275 OR v_curated <> 275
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
      AND (id NOT IN ('DRG-CARVEDILOL', 'DRG-DILTIAZEM', 'DRG-EPLERENONA', 'DRG-NITROGLICERINA')
        OR publication_status <> 'pending_clinical_approval')
  ) THEN
    RAISE EXCEPTION 'FAIL: extracted_pending_review drugs must remain pending and match the four expected IDs';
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
