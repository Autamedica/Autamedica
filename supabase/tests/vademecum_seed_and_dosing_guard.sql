-- Disposable local DB ONLY (QA2 C15 vademecum seed + dosing guard contract).
-- Verifies that:
--   1. The seed migrations load 78 chapters (24 completed_validated: APP-02, CH-14, CH-18, CH-22,
--      CH-25, CH-29, CH-30, CH-36, CH-42, CH-43, CH-44, CH-50, CH-51, CH-53, CH-57, CH-58, CH-59, CH-60, CH-71, CH-72, CH-73, CH-74, CH-75, CH-76; 33 in_progress partial chapters) and 942 active
--      ingredients (940 validated_monograph: 774 with nonblank dosing text [459 Goodman 14e
--      + 302 FDA label + 9 DailyMed + 4 ANVISA bula] and 166 NULL; plus 2 non-prescribable
--      interaction_trigger rows [DRG-ETANOL, DRG-JUGO-TORONJA] with NULL dosing; 0 stubs;
--      0 extracted_pending_review). Publication + Fase A + PR1 approve 299 entries
--      (297 prescribable drugs with numeric dose+unit + 2 interaction_trigger); 643 remain pending
--      (473 dose-completed pending approval [21 #1330 + 45 CH-14 + 25 CH-18 + 9 CH-59 + 14 CH-60 + 15 CH-50 + 21 CH-44 + 10 CH-53 + 18 CH-29 + 9 CH-25 + 22 CH-22 + 30 CH-43 + 28 CH-51 + 82 CH-71 + 44 CH-72 + 20 CH-73 + 29 CH-74 + 24 CH-75 + 7 CH-76] + 170 blocked
--      [16 legacy + 22 CH-14 + 4 CH-18 + 2 CH-59 + 3 CH-60 + 2 CH-50 + 16 CH-44 + 4 CH-53 + 13 CH-29 + 4 CH-25 + 8 CH-22 + 3 CH-43 + 5 CH-51 + 6 CH-71 + 14 CH-72 + 5 CH-73 + 6 CH-74 + 32 CH-75 + 5 CH-76]; 0 CH-14/CH-18/CH-22/CH-25/CH-29/CH-43/CH-44/CH-51/CH-53/CH-59/CH-60/CH-50/CH-71/CH-72/CH-73/CH-74/CH-75/CH-76 new rows published).
--   2. Upgraded stubs retain zero placeholder text (0 drug stubs, 0 family stubs),
--      dosing_source tracks 'Goodman 14e' (459), 'FDA label' (302), 'DailyMed' (9),
--      'ANVISA bula' (4), and NULL (168), INT-T181-A5-065 QTc safety fix is present, and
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

-- 1. Verify exact seeded counts (299 previously approved entries, 0 new publications).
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

  IF v_chapters_total <> 78 OR v_chapters_completed <> 24 OR v_chapters_in_progress <> 33 OR v_chapters_published <> 0 THEN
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

  IF v_ing_total <> 942
     OR v_ing_val <> 940
     OR v_ing_triggers <> 2
     OR v_ing_with_dosing <> 774
     OR v_ing_no_dosing <> 166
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

  IF v_src_goodman <> 459 OR v_src_fda <> 302 OR v_src_dailymed <> 9 OR v_src_anvisa <> 4 OR v_src_null <> 168 THEN
    RAISE EXCEPTION 'FAIL: unexpected dosing_source distribution goodman=%, fda=%, dailymed=%, anvisa=%, null=%',
      v_src_goodman, v_src_fda, v_src_dailymed, v_src_anvisa, v_src_null;
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-IMATINIB', 'DRG-BORTEZOMIB', 'DRG-TALIDOMIDA', 'DRG-LENALIDOMIDA', 'DRG-TEMSIROLIMUS', 'DRG-REGORAFENIB', 'DRG-RUCAPARIB')
      AND primary_chapter_id = 'CH-71'
      AND dosing_source = 'Goodman 14e'
      AND publication_status = 'pending_clinical_approval'
      AND NULLIF(btrim(guardia_adult_dosing), '') IS NOT NULL
  ) <> 7 THEN
    RAISE EXCEPTION 'FAIL: 7 CH-71 Goodman drugs must be seeded pending_clinical_approval with dosing';
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-ERLOTINIB', 'DRG-OSIMERTINIB', 'DRG-CRIZOTINIB', 'DRG-DASATINIB', 'DRG-IBRUTINIB', 'DRG-PALBOCICLIB', 'DRG-VANDETANIB', 'DRG-IDELALISIB')
      AND primary_chapter_id = 'CH-71'
      AND dosing_source = 'FDA label'
      AND publication_status = 'pending_clinical_approval'
      AND NULLIF(btrim(guardia_adult_dosing), '') IS NOT NULL
  ) <> 8 THEN
    RAISE EXCEPTION 'FAIL: CH-71 openFDA fallback drugs must be seeded pending_clinical_approval with FDA label dosing';
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-MOBOCERTINIB', 'DRG-INFIGRATINIB', 'DRG-COPANLISIB', 'DRG-UMBRALISIB', 'DRG-PANOBINOSTAT', 'DRG-OMACETAXINA')
      AND guardia_adult_dosing IS NULL
      AND dosing_source IS NULL
      AND publication_status = 'pending_clinical_approval'
  ) <> 6 THEN
    RAISE EXCEPTION 'FAIL: 6 CH-71 blocked drugs must retain NULL dosing/source and pending_clinical_approval';
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-IPILIMUMAB', 'DRG-PEMBROLIZUMAB', 'DRG-OFATUMUMAB', 'DRG-ALEMTUZUMAB', 'DRG-GEMTUZUMAB-OZOGAMICINA')
      AND primary_chapter_id = 'CH-72'
      AND dosing_source = 'Goodman 14e'
      AND publication_status = 'pending_clinical_approval'
      AND NULLIF(btrim(guardia_adult_dosing), '') IS NOT NULL
  ) <> 5 THEN
    RAISE EXCEPTION 'FAIL: CH-72 Goodman drugs must be seeded pending_clinical_approval with dosing';
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-CETUXIMAB', 'DRG-TRASTUZUMAB', 'DRG-BEVACIZUMAB', 'DRG-NIVOLUMAB', 'DRG-RITUXIMAB', 'DRG-BLINATUMOMAB', 'DRG-ADO-TRASTUZUMAB-EMTANSINA', 'DRG-PEGASPARGASA')
      AND primary_chapter_id = 'CH-72'
      AND dosing_source = 'FDA label'
      AND publication_status = 'pending_clinical_approval'
      AND NULLIF(btrim(guardia_adult_dosing), '') IS NOT NULL
  ) <> 8 THEN
    RAISE EXCEPTION 'FAIL: CH-72 openFDA fallback drugs must be seeded pending_clinical_approval with FDA label dosing';
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN (
      'DRG-NECITUMUMAB', 'DRG-OLARATUMAB', 'DRG-RELATLIMAB', 'DRG-MOXETUMOMAB-PASUDOTOX',
      'DRG-TOSITUMOMAB-I131', 'DRG-IBRITUMOMAB-TIUXETAN', 'DRG-TISAGENLECLEUCEL',
      'DRG-LISOCABTAGENE-MARALEUCEL', 'DRG-BREXUCABTAGENE-AUTOLEUCEL',
      'DRG-AXICABTAGENE-CILOLEUCEL', 'DRG-IDECABTAGENE-VICLEUCEL',
      'DRG-SIPULEUCEL-T', 'DRG-LIFILEUCEL', 'DRG-ASPARAGINASA'
    )
      AND guardia_adult_dosing IS NULL
      AND dosing_source IS NULL
      AND publication_status = 'pending_clinical_approval'
  ) <> 14 THEN
    RAISE EXCEPTION 'FAIL: 14 CH-72 blocked drugs must retain NULL dosing/source and pending_clinical_approval';
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-TAMOXIFENO', 'DRG-ANASTROZOL', 'DRG-LETROZOL', 'DRG-EXEMESTANO', 'DRG-FULVESTRANT', 'DRG-ENZALUTAMIDA', 'DRG-ABIRATERONA', 'DRG-DEGARELIX', 'DRG-RELUGOLIX')
      AND primary_chapter_id = 'CH-73'
      AND dosing_source = 'Goodman 14e'
      AND publication_status = 'pending_clinical_approval'
      AND NULLIF(btrim(guardia_adult_dosing), '') IS NOT NULL
  ) <> 9 THEN
    RAISE EXCEPTION 'FAIL: CH-73 Goodman drugs must be seeded pending_clinical_approval with dosing';
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-TOREMIFENO', 'DRG-MEGESTROL', 'DRG-LEUPROLIDA', 'DRG-GOSERELINA', 'DRG-TRIPTORELINA', 'DRG-CETRORELIX', 'DRG-NILUTAMIDA', 'DRG-FLUTAMIDA')
      AND primary_chapter_id = 'CH-73'
      AND dosing_source = 'FDA label'
      AND publication_status = 'pending_clinical_approval'
      AND NULLIF(btrim(guardia_adult_dosing), '') IS NOT NULL
  ) <> 8 THEN
    RAISE EXCEPTION 'FAIL: 8 CH-73 openFDA fallback drugs must be seeded pending_clinical_approval with FDA label dosing';
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-HISTRELINA', 'DRG-BUSERELINA', 'DRG-ABARELIX', 'DRG-AMINOGLUTETIMIDA', 'DRG-FORMESTANO')
      AND guardia_adult_dosing IS NULL
      AND dosing_source IS NULL
      AND publication_status = 'pending_clinical_approval'
  ) <> 5 THEN
    RAISE EXCEPTION 'FAIL: 5 CH-73 blocked drugs must retain NULL dosing/source and pending_clinical_approval';
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-BIMATOPROST', 'DRG-TROPICAMIDA', 'DRG-AFLIBERCEPT', 'DRG-RANIBIZUMAB', 'DRG-FLUOCINOLONA')
      AND primary_chapter_id = 'CH-74'
      AND dosing_source = 'Goodman 14e'
      AND publication_status = 'pending_clinical_approval'
      AND NULLIF(btrim(guardia_adult_dosing), '') IS NOT NULL
  ) <> 5 THEN
    RAISE EXCEPTION 'FAIL: CH-74 Goodman drugs must be seeded pending_clinical_approval with dosing';
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-LATANOPROST', 'DRG-DORZOLAMIDA', 'DRG-NETARSUDIL', 'DRG-LEVOBUNOLOL', 'DRG-LOTEPREDNOL', 'DRG-LIFITEGRAST', 'DRG-NATAMICINA', 'DRG-VERTEPORFINA')
      AND primary_chapter_id = 'CH-74'
      AND dosing_source = 'FDA label'
      AND publication_status = 'pending_clinical_approval'
      AND NULLIF(btrim(guardia_adult_dosing), '') IS NOT NULL
  ) <> 8 THEN
    RAISE EXCEPTION 'FAIL: CH-74 openFDA fallback drugs must be seeded pending_clinical_approval with FDA label dosing';
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-RIPASUDIL', 'DRG-LODOXAMIDA', 'DRG-OCRIPLASMINA', 'DRG-HIDROXIANFETAMINA', 'DRG-ANTAZOLINA', 'DRG-PROPAMIDINA')
      AND guardia_adult_dosing IS NULL
      AND dosing_source IS NULL
      AND publication_status = 'pending_clinical_approval'
  ) <> 6 THEN
    RAISE EXCEPTION 'FAIL: 6 CH-74 blocked drugs must retain NULL dosing/source and pending_clinical_approval';
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-INSULINA-REGULAR', 'DRG-GLIMEPIRIDA', 'DRG-PIOGLITAZONA', 'DRG-CANAGLIFLOZINA', 'DRG-GLUCAGON', 'DRG-DIAZOXIDO')
      AND primary_chapter_id = 'CH-51'
      AND dosing_source = 'Goodman 14e'
      AND publication_status = 'pending_clinical_approval'
      AND NULLIF(btrim(guardia_adult_dosing), '') IS NOT NULL
  ) <> 6 THEN
    RAISE EXCEPTION 'FAIL: CH-51 Goodman drugs must be seeded pending_clinical_approval with dosing';
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-INSULINA-INHALADA', 'DRG-DASIGLUCAGON')
      AND primary_chapter_id = 'CH-51'
      AND dosing_source = 'FDA label'
      AND publication_status = 'pending_clinical_approval'
      AND NULLIF(btrim(guardia_adult_dosing), '') IS NOT NULL
  ) <> 2 THEN
    RAISE EXCEPTION 'FAIL: 2 CH-51 openFDA fallback drugs must be seeded pending_clinical_approval with FDA label dosing';
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-FENFORMINA', 'DRG-BUFORMINA', 'DRG-TROGLITAZONA', 'DRG-ALBIGLUTIDA', 'DRG-VOGLIBOSA')
      AND guardia_adult_dosing IS NULL
      AND dosing_source IS NULL
      AND publication_status = 'pending_clinical_approval'
  ) <> 5 THEN
    RAISE EXCEPTION 'FAIL: 5 CH-51 blocked drugs must retain NULL dosing/source and pending_clinical_approval';
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-ISOTRETINOINA', 'DRG-ACITRETINA', 'DRG-BEXAROTENO', 'DRG-CALCIPOTRIOL', 'DRG-METOXSALENO', 'DRG-MAFENIDA', 'DRG-BIMEKIZUMAB', 'DRG-TRALOKINUMAB')
      AND primary_chapter_id = 'CH-75'
      AND dosing_source = 'Goodman 14e'
      AND publication_status = 'pending_clinical_approval'
      AND NULLIF(btrim(guardia_adult_dosing), '') IS NOT NULL
  ) <> 8 THEN
    RAISE EXCEPTION 'FAIL: CH-75 Goodman drugs must be seeded pending_clinical_approval with dosing';
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-CLOBETASOL', 'DRG-HALOBETASOL', 'DRG-TAZAROTENO', 'DRG-SARECICLINA', 'DRG-PERMETRINA', 'DRG-APREMILAST', 'DRG-DEUCRAVACITINIB', 'DRG-LEBRIKIZUMAB')
      AND primary_chapter_id = 'CH-75'
      AND dosing_source = 'FDA label'
      AND publication_status = 'pending_clinical_approval'
      AND NULLIF(btrim(guardia_adult_dosing), '') IS NOT NULL
  ) <> 8 THEN
    RAISE EXCEPTION 'FAIL: CH-75 openFDA fallback drugs must be seeded pending_clinical_approval with FDA label dosing';
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE primary_chapter_id = 'CH-75'
      AND guardia_adult_dosing IS NULL
      AND dosing_source IS NULL
      AND publication_status = 'pending_clinical_approval'
  ) <> 32 THEN
    RAISE EXCEPTION 'FAIL: 32 CH-75 qualitative/withdrawn blocked drugs must retain NULL dosing/source and pending_clinical_approval';
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-PENICILAMINA', 'DRG-TRIENTINA', 'DRG-DEFEROXAMINA')
      AND primary_chapter_id = 'CH-76'
      AND dosing_source = 'Goodman 14e'
      AND publication_status = 'pending_clinical_approval'
      AND NULLIF(btrim(guardia_adult_dosing), '') IS NOT NULL
  ) <> 3 THEN
    RAISE EXCEPTION 'FAIL: 3 CH-76 Goodman drugs must be seeded pending_clinical_approval with dosing';
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-EDETATO-CALCIO-DISODICO', 'DRG-DEFERASIROX', 'DRG-DEFERIPRONA')
      AND primary_chapter_id = 'CH-76'
      AND dosing_source = 'FDA label'
      AND publication_status = 'pending_clinical_approval'
      AND NULLIF(btrim(guardia_adult_dosing), '') IS NOT NULL
  ) <> 3 THEN
    RAISE EXCEPTION 'FAIL: 3 CH-76 openFDA fallback drugs must be seeded pending_clinical_approval with FDA label dosing';
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id = 'DRG-DIMERCAPROL'
      AND primary_chapter_id = 'CH-76'
      AND dosing_source = 'DailyMed'
      AND publication_status = 'pending_clinical_approval'
      AND NULLIF(btrim(guardia_adult_dosing), '') IS NOT NULL
  ) <> 1 THEN
    RAISE EXCEPTION 'FAIL: DRG-DIMERCAPROL must be seeded pending_clinical_approval with DailyMed dosing';
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-SUCCIMERO', 'DRG-DMPS', 'DRG-EDETATO-DISODICO', 'DRG-N-ACETILPENICILAMINA', 'DRG-OLTIPRAZ')
      AND primary_chapter_id = 'CH-76'
      AND guardia_adult_dosing IS NULL
      AND dosing_source IS NULL
      AND publication_status = 'pending_clinical_approval'
  ) <> 5 THEN
    RAISE EXCEPTION 'FAIL: 5 CH-76 blocked drugs must retain NULL dosing/source and pending_clinical_approval';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.vademecum_active_ingredients
    WHERE id = 'DRG-N-ACETILCISTEINA'
      AND primary_chapter_id = 'CH-76'
      AND dosing_source = 'FDA label'
      AND publication_status = 'approved_published'
      AND NULLIF(btrim(guardia_adult_dosing), '') IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'FAIL: pre-existing published DRG-N-ACETILCISTEINA in CH-76 must remain intact';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.vademecum_active_ingredients
    WHERE id = 'DRG-FEXOFENADINA'
      AND primary_chapter_id = 'CH-43'
      AND dosing_source = 'Goodman 14e'
      AND publication_status = 'pending_clinical_approval'
      AND NULLIF(btrim(guardia_adult_dosing), '') IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'FAIL: DRG-FEXOFENADINA must be seeded pending_clinical_approval with Goodman 14e dosing';
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-APROTININA', 'DRG-TERFENADINA', 'DRG-ASTEMIZOL')
      AND guardia_adult_dosing IS NULL
      AND dosing_source IS NULL
      AND publication_status = 'pending_clinical_approval'
  ) <> 3 THEN
    RAISE EXCEPTION 'FAIL: 3 CH-43 blocked withdrawn drugs must retain NULL dosing/source and pending_clinical_approval';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.vademecum_active_ingredients
    WHERE id = 'DRG-BETAMETASONA'
      AND primary_chapter_id = 'CH-50'
      AND dosing_source = 'Goodman 14e'
      AND publication_status = 'pending_clinical_approval'
      AND NULLIF(btrim(guardia_adult_dosing), '') IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'FAIL: DRG-BETAMETASONA must be seeded pending_clinical_approval with Goodman 14e dosing';
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-RELACORILANT', 'DRG-MIRICORILANT')
      AND guardia_adult_dosing IS NULL
      AND dosing_source IS NULL
      AND publication_status = 'pending_clinical_approval'
  ) <> 2 THEN
    RAISE EXCEPTION 'FAIL: 2 CH-50 blocked drugs must retain NULL dosing/source and pending_clinical_approval';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.vademecum_active_ingredients
    WHERE id = 'DRG-TIOTROPIO'
      AND primary_chapter_id = 'CH-44'
      AND dosing_source = 'Goodman 14e'
      AND publication_status = 'pending_clinical_approval'
      AND NULLIF(btrim(guardia_adult_dosing), '') IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'FAIL: DRG-TIOTROPIO must be seeded pending_clinical_approval with Goodman 14e dosing';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.vademecum_active_ingredients
    WHERE id = 'DRG-ROFLUMILAST'
      AND primary_chapter_id = 'CH-44'
      AND dosing_source = 'FDA label'
      AND publication_status = 'pending_clinical_approval'
      AND guardia_adult_dosing ILIKE '%500 mcg%'
  ) THEN
    RAISE EXCEPTION 'FAIL: DRG-ROFLUMILAST must be seeded pending_clinical_approval with FDA label 500 mcg dosing';
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN (
      'DRG-FLUNISOLIDA', 'DRG-SULFATO-MAGNESIO', 'DRG-NEDOCROMIL', 'DRG-DOXOFILINA',
      'DRG-ENPROFILINA', 'DRG-PRANLUKAST', 'DRG-BAMBUTEROL', 'DRG-TULOBUTEROL',
      'DRG-RIMITEROL', 'DRG-CARBOCISTEINA', 'DRG-METILCISTEINA', 'DRG-ERDOSTEINA',
      'DRG-BROMHEXINA', 'DRG-MOGUISTEINA', 'DRG-GEFAPIXANT', 'DRG-ALMITRINA'
    )
      AND guardia_adult_dosing IS NULL
      AND dosing_source IS NULL
      AND publication_status = 'pending_clinical_approval'
  ) <> 16 THEN
    RAISE EXCEPTION 'FAIL: 16 CH-44 blocked drugs must retain NULL dosing/source and pending_clinical_approval';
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

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-FAMOTIDINA', 'DRG-VONOPRAZAN')
      AND primary_chapter_id = 'CH-53'
      AND dosing_source = 'Goodman 14e'
      AND publication_status = 'pending_clinical_approval'
      AND NULLIF(btrim(guardia_adult_dosing), '') IS NOT NULL
  ) <> 2 THEN
    RAISE EXCEPTION 'FAIL: CH-53 Goodman drugs DRG-FAMOTIDINA and DRG-VONOPRAZAN must be seeded pending_clinical_approval with dosing';
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-BICARBONATO-SODIO', 'DRG-CARBONATO-CALCIO')
      AND primary_chapter_id = 'CH-53'
      AND dosing_source = 'FDA label'
      AND publication_status = 'pending_clinical_approval'
      AND NULLIF(btrim(guardia_adult_dosing), '') IS NOT NULL
  ) <> 2 THEN
    RAISE EXCEPTION 'FAIL: CH-53 openFDA fallback drugs must be seeded pending_clinical_approval with FDA label dosing';
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-MAGALDRATO', 'DRG-REBAMIPIDA', 'DRG-ECABET', 'DRG-CARBENOXOLONA')
      AND guardia_adult_dosing IS NULL
      AND dosing_source IS NULL
      AND publication_status = 'pending_clinical_approval'
  ) <> 4 THEN
    RAISE EXCEPTION 'FAIL: 4 CH-53 blocked drugs must retain NULL dosing/source and pending_clinical_approval';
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

  DECLARE
    v_ch25_status text;
    v_ch25_pub text;
    v_ch25_drugs int;
    v_ch25_ints int;
    v_ch25_ctx int;
    v_ch25_adr int;
    v_ch25_alt int;
    v_ch25_prev_pub int;
    v_ch25_goodman_pend int;
    v_ch25_fda_pend int;
    v_ch25_blocked_pend int;
  BEGIN
    SELECT status, publication_status, drugs_extracted, interactions_count, context_rules_count, adverse_rx_count, alternatives_count
    INTO v_ch25_status, v_ch25_pub, v_ch25_drugs, v_ch25_ints, v_ch25_ctx, v_ch25_adr, v_ch25_alt
    FROM public.vademecum_chapters
    WHERE id = 'CH-25';

    IF v_ch25_status <> 'completed_validated'
       OR v_ch25_pub <> 'pending_clinical_approval'
       OR v_ch25_drugs <> 15 OR v_ch25_ints <> 40 OR v_ch25_ctx <> 20 OR v_ch25_adr <> 15 OR v_ch25_alt <> 11 THEN
      RAISE EXCEPTION 'FAIL: CH-25 metadata mismatch status=%, pub=%, counts=%/%/%/%/%',
        v_ch25_status, v_ch25_pub, v_ch25_drugs, v_ch25_ints, v_ch25_ctx, v_ch25_adr, v_ch25_alt;
    END IF;

    SELECT count(*) INTO v_ch25_prev_pub
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-BUPIVACAINA', 'DRG-LIDOCAINA')
      AND primary_chapter_id = 'CH-25'
      AND publication_status = 'approved_published'
      AND dosing_source = 'Goodman 14e'
      AND NULLIF(btrim(guardia_adult_dosing), '') IS NOT NULL;

    IF v_ch25_prev_pub <> 2 THEN
      RAISE EXCEPTION 'FAIL: 2 pre-existing CH-25 drugs must remain approved_published (got %)', v_ch25_prev_pub;
    END IF;

    SELECT count(*) INTO v_ch25_goodman_pend
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-COCAINA', 'DRG-MEPIVACAINA', 'DRG-ROPIVACAINA', 'DRG-TETRACAINA')
      AND primary_chapter_id = 'CH-25'
      AND dosing_source = 'Goodman 14e'
      AND publication_status = 'pending_clinical_approval'
      AND NULLIF(btrim(guardia_adult_dosing), '') IS NOT NULL;

    IF v_ch25_goodman_pend <> 4 THEN
      RAISE EXCEPTION 'FAIL: 4 CH-25 Goodman drugs must be seeded pending_clinical_approval with dosing (got %)', v_ch25_goodman_pend;
    END IF;

    SELECT count(*) INTO v_ch25_fda_pend
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-ARTICAINA', 'DRG-CLOROPROCAINA', 'DRG-PRILOCAINA', 'DRG-DICLONINA', 'DRG-PROPARACAINA')
      AND primary_chapter_id = 'CH-25'
      AND dosing_source = 'FDA label'
      AND publication_status = 'pending_clinical_approval'
      AND NULLIF(btrim(guardia_adult_dosing), '') IS NOT NULL;

    IF v_ch25_fda_pend <> 5 THEN
      RAISE EXCEPTION 'FAIL: 5 CH-25 FDA label drugs must be seeded pending_clinical_approval with dosing (got %)', v_ch25_fda_pend;
    END IF;

    SELECT count(*) INTO v_ch25_blocked_pend
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-PROCAINA', 'DRG-DIBUCAINA', 'DRG-PRAMOXINA', 'DRG-BENZOCAINA')
      AND guardia_adult_dosing IS NULL
      AND dosing_source IS NULL
      AND publication_status = 'pending_clinical_approval';

    IF v_ch25_blocked_pend <> 4 THEN
      RAISE EXCEPTION 'FAIL: 4 CH-25 blocked drugs must retain NULL dosing/source and pending_clinical_approval (got %)', v_ch25_blocked_pend;
    END IF;
  END;

  -- CH-22 (#1378): completed_validated, 30 new rows seeded pending_clinical_approval (0 published, 8 blocked NULL).
  DECLARE
    v_ch22_status text;
    v_ch22_pub text;
    v_ch22_drugs int;
    v_ch22_ints int;
    v_ch22_ctx int;
    v_ch22_adr int;
    v_ch22_alt int;
    v_ch22_blocked_pending int;
  BEGIN
    SELECT status, publication_status, drugs_extracted, interactions_count, context_rules_count, adverse_rx_count, alternatives_count
    INTO v_ch22_status, v_ch22_pub, v_ch22_drugs, v_ch22_ints, v_ch22_ctx, v_ch22_adr, v_ch22_alt
    FROM public.vademecum_chapters
    WHERE id = 'CH-22';

    IF v_ch22_status <> 'completed_validated'
       OR v_ch22_pub <> 'pending_clinical_approval'
       OR v_ch22_drugs <> 35 OR v_ch22_ints <> 51 OR v_ch22_ctx <> 25 OR v_ch22_adr <> 17 OR v_ch22_alt <> 14 THEN
      RAISE EXCEPTION 'FAIL: CH-22 metadata mismatch status=%, pub=%, counts=%/%/%/%/%',
        v_ch22_status, v_ch22_pub, v_ch22_drugs, v_ch22_ints, v_ch22_ctx, v_ch22_adr, v_ch22_alt;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.vademecum_active_ingredients
      WHERE id = 'DRG-ALPRAZOLAM'
        AND primary_chapter_id = 'CH-22'
        AND dosing_source = 'FDA label'
        AND publication_status = 'pending_clinical_approval'
        AND NULLIF(btrim(guardia_adult_dosing), '') IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'FAIL: DRG-ALPRAZOLAM must be seeded pending_clinical_approval with FDA label dosing';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.vademecum_active_ingredients
      WHERE id = 'DRG-ZOLPIDEM'
        AND primary_chapter_id = 'CH-22'
        AND dosing_source = 'Goodman 14e'
        AND publication_status = 'pending_clinical_approval'
        AND NULLIF(btrim(guardia_adult_dosing), '') IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'FAIL: DRG-ZOLPIDEM must be seeded pending_clinical_approval with Goodman 14e dosing';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.vademecum_active_ingredients
      WHERE id = 'DRG-SECOBARBITAL'
        AND primary_chapter_id = 'CH-22'
        AND dosing_source = 'DailyMed'
        AND publication_status = 'pending_clinical_approval'
        AND NULLIF(btrim(guardia_adult_dosing), '') IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'FAIL: DRG-SECOBARBITAL must be seeded pending_clinical_approval with DailyMed dosing';
    END IF;

    SELECT count(*) INTO v_ch22_blocked_pending
    FROM public.vademecum_active_ingredients
    WHERE id IN (
      'DRG-ZOPICLONA', 'DRG-AMOBARBITAL', 'DRG-BUTABARBITAL', 'DRG-MEFOBARBITAL',
      'DRG-HIDRATO-DE-CLORAL', 'DRG-CLOMETIAZOL', 'DRG-AGOMELATINA', 'DRG-RITANSERINA'
    )
      AND guardia_adult_dosing IS NULL
      AND dosing_source IS NULL
      AND publication_status = 'pending_clinical_approval';

    IF v_ch22_blocked_pending <> 8 THEN
      RAISE EXCEPTION 'FAIL: 8 CH-22 blocked drugs must retain NULL dosing/source and pending_clinical_approval (got %)', v_ch22_blocked_pending;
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

-- Reset the 299 approved ingredients inside this rollback-only transaction so the
-- chapter-by-chapter approval scenarios start with no published ingredients.
UPDATE public.vademecum_active_ingredients
SET publication_status = 'pending_clinical_approval', approved_by = NULL, approved_at = NULL, curated_by = NULL
WHERE publication_status = 'approved_published';

-- Keep already published APP-02 PK classifiers visible. Approving a drug's own
-- chapter does not restore these shared families, which Guardia needs for INT-CH29-067.
UPDATE public.vademecum_drug_families
SET publication_status = 'pending_clinical_approval', approved_by = NULL, approved_at = NULL
WHERE publication_status = 'approved_published'
  AND NOT (source_chapter_id = 'APP-02' AND clinical_domain = 'pk_classifier');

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
    PERFORM public.approve_vademecum_publication('CH-32', 'approved_published', 'should reject partial chapter', NULL);
    RAISE EXCEPTION 'FAIL: approve_vademecum_publication must reject in_progress chapter CH-32';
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
     OR (v_r58 -> 'updated_counts' ->> 'interactions')::int <> 29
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
     OR (v_r14 -> 'updated_counts' ->> 'active_ingredients')::int <> 50
     OR (v_r14 -> 'updated_counts' ->> 'interactions')::int <> 81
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

  IF v_published_total <> 197 OR v_no_dosing_published <> 0 THEN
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
     OR (v_r18 -> 'updated_counts' ->> 'interactions')::int <> 47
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

  IF v_published_total <> 231 OR v_no_dosing_published <> 0 OR v_stubs_published <> 0 THEN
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

  IF v_published_total <> 243 OR v_no_dosing_published <> 0 OR v_stubs_published <> 0 THEN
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

  IF v_published_total <> 262 OR v_no_dosing_published <> 0 OR v_stubs_published <> 0 THEN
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

-- 7f. Approve CH-50 as service_role inside rollback-only test transaction and verify exact 19 published
--     (4 reused Goodman + 12 new Goodman [incl. DRG-BETAMETASONA] + 2 FDA label + 1 DailyMed; excluding
--     2 NULL-dosing blocked rows), plus search visibility, zero leak of blocked CH-50 monographs,
--     and live Mifepristona x Prednisona / Cosintropina x Hidrocortisona Guardia alerts.
DO $approve_ch50$
DECLARE
  v_r50 jsonb;
  v_published_total int;
  v_no_dosing_published int;
  v_stubs_published int;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  v_r50 := public.approve_vademecum_publication('CH-50', 'approved_published', 'CI contract test CH-50', NULL);

  IF (v_r50 -> 'updated_counts' ->> 'families')::int <> 6
     OR (v_r50 -> 'updated_counts' ->> 'active_ingredients')::int <> 19
     OR (v_r50 -> 'updated_counts' ->> 'interactions')::int <> 52
     OR (v_r50 -> 'updated_counts' ->> 'patient_context_rules')::int <> 24
     OR (v_r50 -> 'updated_counts' ->> 'adverse_reactions')::int <> 17
     OR (v_r50 -> 'updated_counts' ->> 'therapeutic_alternatives')::int <> 13
  THEN
    RAISE EXCEPTION 'FAIL: CH-50 unexpected approval counts: %', v_r50;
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

  IF v_published_total <> 281 OR v_no_dosing_published <> 0 OR v_stubs_published <> 0 THEN
    RAISE EXCEPTION 'FAIL: CH-50 post-approval invariant violated total=%, no_dosing=%, stubs=%',
      v_published_total, v_no_dosing_published, v_stubs_published;
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-RELACORILANT', 'DRG-MIRICORILANT')
      AND publication_status = 'pending_clinical_approval'
      AND guardia_adult_dosing IS NULL
  ) <> 2 THEN
    RAISE EXCEPTION 'FAIL: 2 CH-50 blocked drugs must remain pending with NULL dosing';
  END IF;
END $approve_ch50$;

SET LOCAL ROLE authenticated;

DO $search_checks_post_ch50$
DECLARE
  v_beta_n int;
  v_fludro_n int;
  v_acth_n int;
  v_levoketo_n int;
  v_crh_n int;
  v_ch50_blocked_leak int;
  v_eval_mife jsonb;
  v_eval_cosyn jsonb;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000099"}',
    true
  );

  SELECT count(*) INTO v_beta_n
  FROM public.search_vademecum_ingredients('betametasona', 10, false)
  WHERE id = 'DRG-BETAMETASONA' AND dosing_source = 'Goodman 14e';

  SELECT count(*) INTO v_fludro_n
  FROM public.search_vademecum_ingredients('fludrocortisona', 10, false)
  WHERE id = 'DRG-FLUDROCORTISONA' AND dosing_source = 'Goodman 14e';

  SELECT count(*) INTO v_acth_n
  FROM public.search_vademecum_ingredients('corticotropina', 10, false)
  WHERE id = 'DRG-CORTICOTROPINA' AND dosing_source = 'FDA label';

  SELECT count(*) INTO v_levoketo_n
  FROM public.search_vademecum_ingredients('levoketoconazol', 10, false)
  WHERE id = 'DRG-LEVOKETOCONAZOL' AND dosing_source = 'FDA label';

  SELECT count(*) INTO v_crh_n
  FROM public.search_vademecum_ingredients('corticorrelina', 10, false)
  WHERE id = 'DRG-CORTICORRELINA' AND dosing_source = 'DailyMed';

  SELECT count(*) INTO v_ch50_blocked_leak
  FROM (
    SELECT * FROM public.search_vademecum_ingredients('relacorilant', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('miricorilant', 20, false)
  ) s
  WHERE s.id IN ('DRG-RELACORILANT', 'DRG-MIRICORILANT')
     OR NULLIF(btrim(s.guardia_adult_dosing), '') IS NULL
     OR s.publication_status <> 'approved_published';

  IF v_beta_n <> 1 OR v_fludro_n <> 1 OR v_acth_n <> 1 OR v_levoketo_n <> 1 OR v_crh_n <> 1 OR v_ch50_blocked_leak <> 0 THEN
    RAISE EXCEPTION 'FAIL: post-CH-50 search check failed beta=%, fludro=%, acth=%, levoketo=%, crh=%, blocked_leak=%',
      v_beta_n, v_fludro_n, v_acth_n, v_levoketo_n, v_crh_n, v_ch50_blocked_leak;
  END IF;

  v_eval_mife := public.evaluate_treatment_guardia(
    '["DRG-MIFEPRISTONA"]'::jsonb,
    '["DRG-PREDNISONA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_mife -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH50-031'
      AND i ->> 'severity_tier' = 'contraindicated'
  ) THEN
    RAISE EXCEPTION 'FAIL: Mifepristona + Prednisona must trigger INT-CH50-031 contraindicated (eval=%)', v_eval_mife;
  END IF;

  v_eval_cosyn := public.evaluate_treatment_guardia(
    '["DRG-COSINTROPINA"]'::jsonb,
    '["DRG-HIDROCORTISONA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_cosyn -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH50-028'
      AND i ->> 'severity_tier' = 'major_action_required'
  ) THEN
    RAISE EXCEPTION 'FAIL: Cosintropina + Hidrocortisona must trigger INT-CH50-028 major_action_required (eval=%)', v_eval_cosyn;
  END IF;
END $search_checks_post_ch50$;

RESET ROLE;

-- 7g. Approve CH-44 as service_role inside rollback-only test transaction and verify exact 30 published
--     (9 reused Goodman + 10 new Goodman + 11 new FDA label; excluding 16 NULL-dosing blocked rows),
--     plus search visibility, zero leak of blocked CH-44 monographs, and live Zafirlukast x Warfarina
--     and Roflumilast x Fluvoxamina Guardia alerts.
DO $approve_ch44$
DECLARE
  v_r44 jsonb;
  v_published_total int;
  v_no_dosing_published int;
  v_stubs_published int;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  v_r44 := public.approve_vademecum_publication('CH-44', 'approved_published', 'CI contract test CH-44', NULL);

  IF (v_r44 -> 'updated_counts' ->> 'families')::int <> 10
     OR (v_r44 -> 'updated_counts' ->> 'active_ingredients')::int <> 30
     OR (v_r44 -> 'updated_counts' ->> 'interactions')::int <> 50
     OR (v_r44 -> 'updated_counts' ->> 'patient_context_rules')::int <> 26
     OR (v_r44 -> 'updated_counts' ->> 'adverse_reactions')::int <> 23
     OR (v_r44 -> 'updated_counts' ->> 'therapeutic_alternatives')::int <> 12
  THEN
    RAISE EXCEPTION 'FAIL: CH-44 unexpected approval counts: %', v_r44;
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

  IF v_published_total <> 311 OR v_no_dosing_published <> 0 OR v_stubs_published <> 0 THEN
    RAISE EXCEPTION 'FAIL: CH-44 post-approval invariant violated total=%, no_dosing=%, stubs=%',
      v_published_total, v_no_dosing_published, v_stubs_published;
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN (
      'DRG-FLUNISOLIDA', 'DRG-SULFATO-MAGNESIO', 'DRG-NEDOCROMIL', 'DRG-DOXOFILINA',
      'DRG-ENPROFILINA', 'DRG-PRANLUKAST', 'DRG-BAMBUTEROL', 'DRG-TULOBUTEROL',
      'DRG-RIMITEROL', 'DRG-CARBOCISTEINA', 'DRG-METILCISTEINA', 'DRG-ERDOSTEINA',
      'DRG-BROMHEXINA', 'DRG-MOGUISTEINA', 'DRG-GEFAPIXANT', 'DRG-ALMITRINA'
    )
      AND publication_status = 'pending_clinical_approval'
      AND guardia_adult_dosing IS NULL
  ) <> 16 THEN
    RAISE EXCEPTION 'FAIL: 16 CH-44 blocked drugs must remain pending with NULL dosing';
  END IF;
END $approve_ch44$;

SET LOCAL ROLE authenticated;

DO $search_checks_post_ch44$
DECLARE
  v_tiotrop_n int;
  v_roflu_n int;
  v_omali_n int;
  v_tezep_n int;
  v_ch44_blocked_leak int;
  v_eval_zaf_warf jsonb;
  v_eval_rof_fluv jsonb;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000099"}',
    true
  );

  SELECT count(*) INTO v_tiotrop_n
  FROM public.search_vademecum_ingredients('tiotropio', 10, false)
  WHERE id = 'DRG-TIOTROPIO' AND dosing_source = 'Goodman 14e';

  SELECT count(*) INTO v_roflu_n
  FROM public.search_vademecum_ingredients('roflumilast', 10, false)
  WHERE id = 'DRG-ROFLUMILAST' AND dosing_source = 'FDA label';

  SELECT count(*) INTO v_omali_n
  FROM public.search_vademecum_ingredients('omalizumab', 10, false)
  WHERE id = 'DRG-OMALIZUMAB' AND dosing_source = 'FDA label';

  SELECT count(*) INTO v_tezep_n
  FROM public.search_vademecum_ingredients('tezepelumab', 10, false)
  WHERE id = 'DRG-TEZEPELUMAB' AND dosing_source = 'Goodman 14e';

  SELECT count(*) INTO v_ch44_blocked_leak
  FROM (
    SELECT * FROM public.search_vademecum_ingredients('flunisolida', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('doxofilina', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('gefapixant', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('almitrina', 20, false)
  ) s
  WHERE s.id IN ('DRG-FLUNISOLIDA', 'DRG-DOXOFILINA', 'DRG-GEFAPIXANT', 'DRG-ALMITRINA')
     OR NULLIF(btrim(s.guardia_adult_dosing), '') IS NULL
     OR s.publication_status <> 'approved_published';

  IF v_tiotrop_n <> 1 OR v_roflu_n <> 1 OR v_omali_n <> 1 OR v_tezep_n <> 1 OR v_ch44_blocked_leak <> 0 THEN
    RAISE EXCEPTION 'FAIL: post-CH-44 search check failed tiotrop=%, roflu=%, omali=%, tezep=%, blocked_leak=%',
      v_tiotrop_n, v_roflu_n, v_omali_n, v_tezep_n, v_ch44_blocked_leak;
  END IF;

  v_eval_zaf_warf := public.evaluate_treatment_guardia(
    '["DRG-ZAFIRLUKAST"]'::jsonb,
    '["DRG-WARFARINA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_zaf_warf -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH44-012'
      AND i ->> 'severity_tier' = 'major_action_required'
  ) THEN
    RAISE EXCEPTION 'FAIL: Zafirlukast + Warfarina must trigger INT-CH44-012 major_action_required (eval=%)', v_eval_zaf_warf;
  END IF;

  v_eval_rof_fluv := public.evaluate_treatment_guardia(
    '["DRG-ROFLUMILAST"]'::jsonb,
    '["DRG-FLUVOXAMINA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_rof_fluv -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH44-004'
      AND i ->> 'severity_tier' = 'major_action_required'
  ) THEN
    RAISE EXCEPTION 'FAIL: Roflumilast + Fluvoxamina must trigger INT-CH44-004 major_action_required (eval=%)', v_eval_rof_fluv;
  END IF;
END $search_checks_post_ch44$;

RESET ROLE;

-- 7h. Approve CH-53 as service_role inside rollback-only test transaction and verify exact 18 published
--     (8 previously published + 8 new Goodman + 2 FDA label; excluding 4 NULL-dosing blocked rows),
--     plus search visibility, zero leak of blocked CH-53 monographs, and live Sucralfato/IBP/NaHCO3 Guardia alerts.
DO $approve_ch53$
DECLARE
  v_r53 jsonb;
  v_published_total int;
  v_no_dosing_published int;
  v_stubs_published int;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  v_r53 := public.approve_vademecum_publication('CH-53', 'approved_published', 'CI contract test CH-53', NULL);

  IF (v_r53 -> 'updated_counts' ->> 'families')::int <> 5
     OR (v_r53 -> 'updated_counts' ->> 'active_ingredients')::int <> 18
     OR (v_r53 -> 'updated_counts' ->> 'interactions')::int <> 61
     OR (v_r53 -> 'updated_counts' ->> 'patient_context_rules')::int <> 24
     OR (v_r53 -> 'updated_counts' ->> 'adverse_reactions')::int <> 18
     OR (v_r53 -> 'updated_counts' ->> 'therapeutic_alternatives')::int <> 16
  THEN
    RAISE EXCEPTION 'FAIL: CH-53 unexpected approval counts: %', v_r53;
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

  IF v_published_total <> 329 OR v_no_dosing_published <> 0 OR v_stubs_published <> 0 THEN
    RAISE EXCEPTION 'FAIL: CH-53 post-approval invariant violated total=%, no_dosing=%, stubs=%',
      v_published_total, v_no_dosing_published, v_stubs_published;
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-MAGALDRATO', 'DRG-REBAMIPIDA', 'DRG-ECABET', 'DRG-CARBENOXOLONA')
      AND publication_status = 'pending_clinical_approval'
      AND guardia_adult_dosing IS NULL
  ) <> 4 THEN
    RAISE EXCEPTION 'FAIL: 4 CH-53 blocked drugs must remain pending with NULL dosing';
  END IF;
END $approve_ch53$;

SET LOCAL ROLE authenticated;

DO $search_checks_post_ch53$
DECLARE
  v_famot_n int;
  v_vonop_n int;
  v_sucral_n int;
  v_bicarb_n int;
  v_calc_n int;
  v_ch53_blocked_leak int;
  v_eval_sucral_fq jsonb;
  v_eval_eso_warf jsonb;
  v_eval_nahco3_aas jsonb;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000099"}',
    true
  );

  SELECT count(*) INTO v_famot_n
  FROM public.search_vademecum_ingredients('famotidina', 10, false)
  WHERE id = 'DRG-FAMOTIDINA' AND dosing_source = 'Goodman 14e';

  SELECT count(*) INTO v_vonop_n
  FROM public.search_vademecum_ingredients('vonoprazan', 10, false)
  WHERE id = 'DRG-VONOPRAZAN' AND dosing_source = 'Goodman 14e';

  SELECT count(*) INTO v_sucral_n
  FROM public.search_vademecum_ingredients('sucralfato', 10, false)
  WHERE id = 'DRG-SUCRALFATO' AND dosing_source = 'Goodman 14e';

  SELECT count(*) INTO v_bicarb_n
  FROM public.search_vademecum_ingredients('bicarbonato', 10, false)
  WHERE id = 'DRG-BICARBONATO-SODIO' AND dosing_source = 'FDA label';

  SELECT count(*) INTO v_calc_n
  FROM public.search_vademecum_ingredients('carbonato de calcio', 10, false)
  WHERE id = 'DRG-CARBONATO-CALCIO' AND dosing_source = 'FDA label';

  SELECT count(*) INTO v_ch53_blocked_leak
  FROM (
    SELECT * FROM public.search_vademecum_ingredients('magaldrato', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('rebamipida', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('ecabet', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('carbenoxolona', 20, false)
  ) s
  WHERE s.id IN ('DRG-MAGALDRATO', 'DRG-REBAMIPIDA', 'DRG-ECABET', 'DRG-CARBENOXOLONA')
     OR NULLIF(btrim(s.guardia_adult_dosing), '') IS NULL
     OR s.publication_status <> 'approved_published';

  IF v_famot_n <> 1 OR v_vonop_n <> 1 OR v_sucral_n <> 1 OR v_bicarb_n <> 1 OR v_calc_n <> 1 OR v_ch53_blocked_leak <> 0 THEN
    RAISE EXCEPTION 'FAIL: post-CH-53 search check failed famot=%, vonop=%, sucral=%, bicarb=%, calc=%, blocked_leak=%',
      v_famot_n, v_vonop_n, v_sucral_n, v_bicarb_n, v_calc_n, v_ch53_blocked_leak;
  END IF;

  v_eval_sucral_fq := public.evaluate_treatment_guardia(
    '["DRG-SUCRALFATO"]'::jsonb,
    '["DRG-CIPROFLOXACINA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_sucral_fq -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH53-030'
      AND i ->> 'severity_tier' = 'major_action_required'
  ) THEN
    RAISE EXCEPTION 'FAIL: Sucralfato + Ciprofloxacina must trigger INT-CH53-030 major_action_required (eval=%)', v_eval_sucral_fq;
  END IF;

  v_eval_eso_warf := public.evaluate_treatment_guardia(
    '["DRG-ESOMEPRAZOL"]'::jsonb,
    '["DRG-WARFARINA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_eso_warf -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH53-001'
      AND i ->> 'severity_tier' = 'moderate_monitor'
  ) THEN
    RAISE EXCEPTION 'FAIL: Esomeprazol + Warfarina must trigger INT-CH53-001 moderate_monitor (eval=%)', v_eval_eso_warf;
  END IF;

  v_eval_nahco3_aas := public.evaluate_treatment_guardia(
    '["DRG-BICARBONATO-SODIO"]'::jsonb,
    '["DRG-ACIDO-ACETILSALICILICO"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_nahco3_aas -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH53-043'
      AND i ->> 'severity_tier' = 'major_action_required'
  ) THEN
    RAISE EXCEPTION 'FAIL: Bicarbonato de sodio + AAS must trigger INT-CH53-043 major_action_required (eval=%)', v_eval_nahco3_aas;
  END IF;
END $search_checks_post_ch53$;

RESET ROLE;

-- 7i. Approve CH-29 as service_role inside rollback-only test transaction and verify exact 23 published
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

  IF v_published_total <> 352 OR v_no_dosing_published <> 0 OR v_stubs_published <> 0 THEN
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

  -- CH-29 p. 1074: INT-CH29-067 targets the CYP3A4 inhibitor family (APP-02).
  v_eval := public.evaluate_treatment_guardia(
    '["DRG-TOLVAPTAN"]'::jsonb,
    '["DRG-CLARITROMICINA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_eval -> 'resolved_regimen') r
    WHERE r ->> 'drug_id' = 'DRG-CLARITROMICINA'
      AND (r -> 'family_ancestors') ? 'FAM-INHIBIDORES-CYP3A4'
  ) THEN
    RAISE EXCEPTION 'FAIL: CH-29 Guardia must resolve Claritromicina as a CYP3A4 inhibitor';
  END IF;
  SELECT EXISTS (
    SELECT 1 FROM jsonb_array_elements(COALESCE(v_eval -> 'interactions', '[]'::jsonb)) x
    WHERE x ->> 'interaction_id' = 'INT-CH29-067'
      AND x ->> 'severity_tier' = 'contraindicated'
  ) INTO v_hit_int;
  IF NOT v_hit_int OR v_eval ->> 'overall_decision' IS DISTINCT FROM 'contraindicated' THEN
    RAISE EXCEPTION 'FAIL: CH-29 Tolvaptan+Claritromicina check failed (int067=%, decision=%)',
      v_hit_int, v_eval ->> 'overall_decision';
  END IF;
END $search_checks_post_ch29$;

RESET ROLE;

-- 7j. Approve CH-25 as service_role inside rollback-only test transaction and verify exact 11 published
-- (2 pre-existing + 4 Goodman 14e + 5 FDA label; excluding 4 NULL blocked).
DO $approve_ch25$
DECLARE
  v_r25 jsonb;
  v_published_total int;
  v_no_dosing_published int;
  v_stubs_published int;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  v_r25 := public.approve_vademecum_publication('CH-25', 'approved_published', 'CI contract test CH-25', NULL);

  IF (v_r25 -> 'updated_counts' ->> 'families')::int <> 3
     OR (v_r25 -> 'updated_counts' ->> 'active_ingredients')::int <> 11
     OR (v_r25 -> 'updated_counts' ->> 'interactions')::int <> 40
     OR (v_r25 -> 'updated_counts' ->> 'patient_context_rules')::int <> 20
     OR (v_r25 -> 'updated_counts' ->> 'adverse_reactions')::int <> 15
     OR (v_r25 -> 'updated_counts' ->> 'therapeutic_alternatives')::int <> 11
  THEN
    RAISE EXCEPTION 'FAIL: CH-25 unexpected approval counts: %', v_r25;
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

  IF v_published_total <> 363 OR v_no_dosing_published <> 0 OR v_stubs_published <> 0 THEN
    RAISE EXCEPTION 'FAIL: CH-25 post-approval invariant violated total=%, no_dosing=%, stubs=%',
      v_published_total, v_no_dosing_published, v_stubs_published;
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-PROCAINA', 'DRG-DIBUCAINA', 'DRG-PRAMOXINA', 'DRG-BENZOCAINA')
      AND publication_status = 'pending_clinical_approval'
      AND guardia_adult_dosing IS NULL
  ) <> 4 THEN
    RAISE EXCEPTION 'FAIL: 4 CH-25 blocked drugs must remain pending with NULL dosing';
  END IF;
END $approve_ch25$;

SET LOCAL ROLE authenticated;

DO $search_checks_post_ch25$
DECLARE
  v_ropi_n int;
  v_mepi_n int;
  v_arti_n int;
  v_clor_n int;
  v_pril_n int;
  v_ch25_blocked_leak int;
  v_eval jsonb;
  v_hit_int boolean;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000099"}',
    true
  );

  SELECT count(*) INTO v_ropi_n FROM public.search_vademecum_ingredients('ropivacaína', 20, false) WHERE id = 'DRG-ROPIVACAINA' AND dosing_source = 'Goodman 14e';
  SELECT count(*) INTO v_mepi_n FROM public.search_vademecum_ingredients('mepivacaína', 20, false) WHERE id = 'DRG-MEPIVACAINA' AND dosing_source = 'Goodman 14e';
  SELECT count(*) INTO v_arti_n FROM public.search_vademecum_ingredients('articaína', 20, false) WHERE id = 'DRG-ARTICAINA' AND dosing_source = 'FDA label';
  SELECT count(*) INTO v_clor_n FROM public.search_vademecum_ingredients('cloroprocaína', 20, false) WHERE id = 'DRG-CLOROPROCAINA' AND dosing_source = 'FDA label';
  SELECT count(*) INTO v_pril_n FROM public.search_vademecum_ingredients('prilocaína', 20, false) WHERE id = 'DRG-PRILOCAINA' AND dosing_source = 'FDA label';

  SELECT count(*) INTO v_ch25_blocked_leak
  FROM (
    SELECT * FROM public.search_vademecum_ingredients('procaína', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('dibucaína', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('pramoxina', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('benzocaína', 20, false)
  ) s
  WHERE s.id IN ('DRG-PROCAINA', 'DRG-DIBUCAINA', 'DRG-PRAMOXINA', 'DRG-BENZOCAINA')
     OR NULLIF(btrim(s.guardia_adult_dosing), '') IS NULL
     OR s.publication_status <> 'approved_published';

  IF v_ropi_n <> 1 OR v_mepi_n <> 1 OR v_arti_n <> 1 OR v_clor_n <> 1 OR v_pril_n <> 1 OR v_ch25_blocked_leak <> 0 THEN
    RAISE EXCEPTION 'FAIL: post-CH-25 search check failed ropi=%, mepi=%, arti=%, clor=%, pril=%, blocked_leak=%',
      v_ropi_n, v_mepi_n, v_arti_n, v_clor_n, v_pril_n, v_ch25_blocked_leak;
  END IF;

  -- Cocaína (CH-25) + Adrenalina (CH-14): contraindicated catecholamine sensitization (INT-CH25-001)
  v_eval := public.evaluate_treatment_guardia(
    '["DRG-COCAINA"]'::jsonb,
    '["DRG-ADRENALINA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  SELECT EXISTS (
    SELECT 1 FROM jsonb_array_elements(COALESCE(v_eval -> 'interactions', '[]'::jsonb)) x
    WHERE x ->> 'interaction_id' = 'INT-CH25-001'
      AND x ->> 'severity_tier' = 'contraindicated'
  ) INTO v_hit_int;
  IF NOT v_hit_int OR v_eval ->> 'overall_decision' IS DISTINCT FROM 'contraindicated' THEN
    RAISE EXCEPTION 'FAIL: CH-25 Cocaina+Adrenalina check failed (int001=%, decision=%)',
      v_hit_int, v_eval ->> 'overall_decision';
  END IF;

  -- Ropivacaína (CH-25) + Fluvoxamina (CH-18): CYP1A2 inhibition (INT-CH25-022)
  v_eval := public.evaluate_treatment_guardia(
    '["DRG-ROPIVACAINA"]'::jsonb,
    '["DRG-FLUVOXAMINA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  SELECT EXISTS (
    SELECT 1 FROM jsonb_array_elements(COALESCE(v_eval -> 'interactions', '[]'::jsonb)) x
    WHERE x ->> 'interaction_id' = 'INT-CH25-022'
      AND x ->> 'severity_tier' = 'major_action_required'
  ) INTO v_hit_int;
  IF NOT v_hit_int OR v_eval ->> 'overall_decision' IS DISTINCT FROM 'major_action_required' THEN
    RAISE EXCEPTION 'FAIL: CH-25 Ropivacaina+Fluvoxamina check failed (int022=%, decision=%)',
      v_hit_int, v_eval ->> 'overall_decision';
  END IF;

  -- Bupivacaína (CH-25) + Claritromicina (CH-60 / APP-02 CYP3A4 inhibitor family): INT-CH25-019
  v_eval := public.evaluate_treatment_guardia(
    '["DRG-BUPIVACAINA"]'::jsonb,
    '["DRG-CLARITROMICINA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  SELECT EXISTS (
    SELECT 1 FROM jsonb_array_elements(COALESCE(v_eval -> 'interactions', '[]'::jsonb)) x
    WHERE x ->> 'interaction_id' = 'INT-CH25-019'
      AND x ->> 'severity_tier' = 'major_action_required'
  ) INTO v_hit_int;
  IF NOT v_hit_int OR v_eval ->> 'overall_decision' IS DISTINCT FROM 'major_action_required' THEN
    RAISE EXCEPTION 'FAIL: CH-25 Bupivacaina+Claritromicina check failed (int019=%, decision=%)',
      v_hit_int, v_eval ->> 'overall_decision';
  END IF;
END $search_checks_post_ch25$;

RESET ROLE;

-- 7k. Approve CH-22 as service_role inside rollback-only test transaction and verify exact 27 published
-- (5 pre-existing + 17 Goodman 14e + 4 FDA label + 1 DailyMed; excluding 8 NULL blocked).
DO $approve_ch22$
DECLARE
  v_r22 jsonb;
  v_published_total int;
  v_no_dosing_published int;
  v_stubs_published int;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  v_r22 := public.approve_vademecum_publication('CH-22', 'approved_published', 'CI contract test CH-22', NULL);

  IF (v_r22 -> 'updated_counts' ->> 'families')::int <> 5
     OR (v_r22 -> 'updated_counts' ->> 'active_ingredients')::int <> 27
     OR (v_r22 -> 'updated_counts' ->> 'interactions')::int <> 51
     OR (v_r22 -> 'updated_counts' ->> 'patient_context_rules')::int <> 25
     OR (v_r22 -> 'updated_counts' ->> 'adverse_reactions')::int <> 17
     OR (v_r22 -> 'updated_counts' ->> 'therapeutic_alternatives')::int <> 14
  THEN
    RAISE EXCEPTION 'FAIL: CH-22 unexpected approval counts: %', v_r22;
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

  IF v_published_total <> 390 OR v_no_dosing_published <> 0 OR v_stubs_published <> 0 THEN
    RAISE EXCEPTION 'FAIL: CH-22 post-approval invariant violated total=%, no_dosing=%, stubs=%',
      v_published_total, v_no_dosing_published, v_stubs_published;
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN (
      'DRG-ZOPICLONA', 'DRG-AMOBARBITAL', 'DRG-BUTABARBITAL', 'DRG-MEFOBARBITAL',
      'DRG-HIDRATO-DE-CLORAL', 'DRG-CLOMETIAZOL', 'DRG-AGOMELATINA', 'DRG-RITANSERINA'
    )
      AND publication_status = 'pending_clinical_approval'
      AND guardia_adult_dosing IS NULL
  ) <> 8 THEN
    RAISE EXCEPTION 'FAIL: 8 CH-22 blocked drugs must remain pending with NULL dosing';
  END IF;
END $approve_ch22$;

SET LOCAL ROLE authenticated;

DO $search_checks_post_ch22$
DECLARE
  v_alpraz_n int;
  v_zolp_n int;
  v_remim_n int;
  v_tiop_n int;
  v_ch22_blocked_leak int;
  v_eval jsonb;
  v_hit_int boolean;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000099"}',
    true
  );

  SELECT count(*) INTO v_alpraz_n FROM public.search_vademecum_ingredients('alprazolam', 20, false) WHERE id = 'DRG-ALPRAZOLAM';
  SELECT count(*) INTO v_zolp_n FROM public.search_vademecum_ingredients('zolpidem', 20, false) WHERE id = 'DRG-ZOLPIDEM';
  SELECT count(*) INTO v_remim_n FROM public.search_vademecum_ingredients('remimazolam', 20, false) WHERE id = 'DRG-REMIMAZOLAM';
  SELECT count(*) INTO v_tiop_n FROM public.search_vademecum_ingredients('tiopental', 20, false) WHERE id = 'DRG-TIOPENTAL';

  SELECT count(*) INTO v_ch22_blocked_leak
  FROM (
    SELECT * FROM public.search_vademecum_ingredients('zopiclona', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('amobarbital', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('butabarbital', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('mefobarbital', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('hidrato de cloral', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('clometiazol', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('agomelatina', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('ritanserina', 20, false)
  ) s
  WHERE s.id IN (
      'DRG-ZOPICLONA', 'DRG-AMOBARBITAL', 'DRG-BUTABARBITAL', 'DRG-MEFOBARBITAL',
      'DRG-HIDRATO-DE-CLORAL', 'DRG-CLOMETIAZOL', 'DRG-AGOMELATINA', 'DRG-RITANSERINA'
    )
     OR NULLIF(btrim(s.guardia_adult_dosing), '') IS NULL
     OR s.publication_status <> 'approved_published';

  IF v_alpraz_n <> 1 OR v_zolp_n <> 1 OR v_remim_n <> 1 OR v_tiop_n <> 1 OR v_ch22_blocked_leak <> 0 THEN
    RAISE EXCEPTION 'FAIL: post-CH-22 search check failed alpraz=%, zolp=%, remim=%, tiop=%, blocked_leak=%',
      v_alpraz_n, v_zolp_n, v_remim_n, v_tiop_n, v_ch22_blocked_leak;
  END IF;

  -- CH-22 pp. 785-787: Triazolam + Claritromicina (CYP3A4 inhibitor) contraindicated alert (INT-CH22-002).
  v_eval := public.evaluate_treatment_guardia(
    '["DRG-TRIAZOLAM"]'::jsonb,
    '["DRG-CLARITROMICINA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  SELECT EXISTS (
    SELECT 1 FROM jsonb_array_elements(COALESCE(v_eval -> 'interactions', '[]'::jsonb)) x
    WHERE x ->> 'interaction_id' = 'INT-CH22-002'
      AND x ->> 'severity_tier' = 'contraindicated'
  ) INTO v_hit_int;
  IF NOT v_hit_int OR v_eval ->> 'overall_decision' IS DISTINCT FROM 'contraindicated' THEN
    RAISE EXCEPTION 'FAIL: CH-22 Triazolam+Claritromicina check failed (int002=%, decision=%)',
      v_hit_int, v_eval ->> 'overall_decision';
  END IF;

  -- CH-22 pp. 785-787: Alprazolam + Claritromicina (CYP3A4 inhibitor) major alert (INT-CH22-001).
  v_eval := public.evaluate_treatment_guardia(
    '["DRG-ALPRAZOLAM"]'::jsonb,
    '["DRG-CLARITROMICINA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  SELECT EXISTS (
    SELECT 1 FROM jsonb_array_elements(COALESCE(v_eval -> 'interactions', '[]'::jsonb)) x
    WHERE x ->> 'interaction_id' = 'INT-CH22-001'
      AND x ->> 'severity_tier' = 'major_action_required'
  ) INTO v_hit_int;
  IF NOT v_hit_int THEN
    RAISE EXCEPTION 'FAIL: CH-22 Alprazolam+Claritromicina check failed (int001=%, decision=%)',
      v_hit_int, v_eval ->> 'overall_decision';
  END IF;

  -- CH-22 p. 792: Flumazenil + Tiopental (FAM-BARBITURICOS) contraindicated alert (INT-CH22-027).
  v_eval := public.evaluate_treatment_guardia(
    '["DRG-FLUMAZENIL"]'::jsonb,
    '["DRG-TIOPENTAL"]'::jsonb,
    '{}'::jsonb,
    false
  );
  SELECT EXISTS (
    SELECT 1 FROM jsonb_array_elements(COALESCE(v_eval -> 'interactions', '[]'::jsonb)) x
    WHERE x ->> 'interaction_id' = 'INT-CH22-027'
      AND x ->> 'severity_tier' = 'contraindicated'
  ) INTO v_hit_int;
  IF NOT v_hit_int OR v_eval ->> 'overall_decision' IS DISTINCT FROM 'contraindicated' THEN
    RAISE EXCEPTION 'FAIL: CH-22 Flumazenil+Tiopental check failed (int027=%, decision=%)',
      v_hit_int, v_eval ->> 'overall_decision';
  END IF;

  -- CH-22 p. 793: Tasimelteón + Fluvoxamina (CYP1A2 inhibitor) contraindicated alert (INT-CH22-028).
  v_eval := public.evaluate_treatment_guardia(
    '["DRG-TASIMELTEON"]'::jsonb,
    '["DRG-FLUVOXAMINA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  SELECT EXISTS (
    SELECT 1 FROM jsonb_array_elements(COALESCE(v_eval -> 'interactions', '[]'::jsonb)) x
    WHERE x ->> 'interaction_id' = 'INT-CH22-028'
      AND x ->> 'severity_tier' = 'contraindicated'
  ) INTO v_hit_int;
  IF NOT v_hit_int OR v_eval ->> 'overall_decision' IS DISTINCT FROM 'contraindicated' THEN
    RAISE EXCEPTION 'FAIL: CH-22 Tasimelteon+Fluvoxamina check failed (int028=%, decision=%)',
      v_hit_int, v_eval ->> 'overall_decision';
  END IF;

  -- CH-22 pp. 797-798: Secobarbital + Warfarina CYP induction alert (INT-CH22-043).
  v_eval := public.evaluate_treatment_guardia(
    '["DRG-SECOBARBITAL"]'::jsonb,
    '["DRG-WARFARINA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  SELECT EXISTS (
    SELECT 1 FROM jsonb_array_elements(COALESCE(v_eval -> 'interactions', '[]'::jsonb)) x
    WHERE x ->> 'interaction_id' = 'INT-CH22-043'
      AND x ->> 'severity_tier' = 'major_action_required'
  ) INTO v_hit_int;
  IF NOT v_hit_int THEN
    RAISE EXCEPTION 'FAIL: CH-22 Secobarbital+Warfarina check failed (int043=%, decision=%)',
      v_hit_int, v_eval ->> 'overall_decision';
  END IF;
END $search_checks_post_ch22$;

RESET ROLE;

-- 7l. Approve CH-43 as service_role inside rollback-only test transaction and verify exact 36 published
--     (6 reused Goodman + 26 new Goodman + 4 FDA label; excluding 3 NULL-dosing blocked withdrawn rows:
--     Aprotinina, Terfenadina, Astemizol), plus search visibility, zero leak of blocked CH-43 monographs,
--     and live Pitolisant x Difenhidramina / Pitolisant x Fluoxetina / Icatibant x Enalapril Guardia alerts.
DO $approve_ch43$
DECLARE
  v_r43 jsonb;
  v_published_total int;
  v_no_dosing_published int;
  v_stubs_published int;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  v_r43 := public.approve_vademecum_publication('CH-43', 'approved_published', 'CI contract test CH-43', NULL);

  IF (v_r43 -> 'updated_counts' ->> 'families')::int <> 7
     OR (v_r43 -> 'updated_counts' ->> 'active_ingredients')::int <> 36
     OR (v_r43 -> 'updated_counts' ->> 'interactions')::int <> 48
     OR (v_r43 -> 'updated_counts' ->> 'patient_context_rules')::int <> 22
     OR (v_r43 -> 'updated_counts' ->> 'adverse_reactions')::int <> 15
     OR (v_r43 -> 'updated_counts' ->> 'therapeutic_alternatives')::int <> 12
  THEN
    RAISE EXCEPTION 'FAIL: CH-43 unexpected approval counts: %', v_r43;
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

  IF v_published_total <> 426 OR v_no_dosing_published <> 0 OR v_stubs_published <> 0 THEN
    RAISE EXCEPTION 'FAIL: CH-43 post-approval invariant violated total=%, no_dosing=%, stubs=%',
      v_published_total, v_no_dosing_published, v_stubs_published;
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-APROTININA', 'DRG-TERFENADINA', 'DRG-ASTEMIZOL')
      AND publication_status = 'pending_clinical_approval'
      AND guardia_adult_dosing IS NULL
  ) <> 3 THEN
    RAISE EXCEPTION 'FAIL: 3 CH-43 blocked withdrawn drugs must remain pending with NULL dosing';
  END IF;
END $approve_ch43$;

SET LOCAL ROLE authenticated;

DO $search_checks_post_ch43$
DECLARE
  v_fexo_n int;
  v_icati_n int;
  v_pitol_n int;
  v_garad_n int;
  v_dexcl_n int;
  v_ch43_blocked_leak int;
  v_eval_pitol_h1 jsonb;
  v_eval_pitol_fluox jsonb;
  v_eval_icati_ieca jsonb;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000099"}',
    true
  );

  SELECT count(*) INTO v_fexo_n
  FROM public.search_vademecum_ingredients('fexofenadina', 10, false)
  WHERE id = 'DRG-FEXOFENADINA' AND dosing_source = 'Goodman 14e';

  SELECT count(*) INTO v_icati_n
  FROM public.search_vademecum_ingredients('icatibant', 10, false)
  WHERE id = 'DRG-ICATIBANT' AND dosing_source = 'Goodman 14e';

  SELECT count(*) INTO v_pitol_n
  FROM public.search_vademecum_ingredients('pitolisant', 10, false)
  WHERE id = 'DRG-PITOLISANT' AND dosing_source = 'FDA label';

  SELECT count(*) INTO v_garad_n
  FROM public.search_vademecum_ingredients('garadacimab', 10, false)
  WHERE id = 'DRG-GARADACIMAB' AND dosing_source = 'FDA label';

  SELECT count(*) INTO v_dexcl_n
  FROM public.search_vademecum_ingredients('dexclorfeniramina', 10, false)
  WHERE id = 'DRG-DEXCLORFENIRAMINA' AND dosing_source = 'FDA label';

  SELECT count(*) INTO v_ch43_blocked_leak
  FROM (
    SELECT * FROM public.search_vademecum_ingredients('aprotinina', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('terfenadina', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('astemizol', 20, false)
  ) s
  WHERE s.id IN ('DRG-APROTININA', 'DRG-TERFENADINA', 'DRG-ASTEMIZOL')
     OR NULLIF(btrim(s.guardia_adult_dosing), '') IS NULL
     OR s.publication_status <> 'approved_published';

  IF v_fexo_n <> 1 OR v_icati_n <> 1 OR v_pitol_n <> 1 OR v_garad_n <> 1 OR v_dexcl_n <> 1 OR v_ch43_blocked_leak <> 0 THEN
    RAISE EXCEPTION 'FAIL: post-CH-43 search check failed fexo=%, icati=%, pitol=%, garad=%, dexcl=%, blocked_leak=%',
      v_fexo_n, v_icati_n, v_pitol_n, v_garad_n, v_dexcl_n, v_ch43_blocked_leak;
  END IF;

  v_eval_pitol_h1 := public.evaluate_treatment_guardia(
    '["DRG-PITOLISANT"]'::jsonb,
    '["DRG-DIFENHIDRAMINA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_pitol_h1 -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH43-033'
      AND i ->> 'severity_tier' = 'major_action_required'
  ) THEN
    RAISE EXCEPTION 'FAIL: Pitolisant + Difenhidramina must trigger INT-CH43-033 major_action_required (eval=%)', v_eval_pitol_h1;
  END IF;

  v_eval_pitol_fluox := public.evaluate_treatment_guardia(
    '["DRG-PITOLISANT"]'::jsonb,
    '["DRG-FLUOXETINA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_pitol_fluox -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH43-034'
      AND i ->> 'severity_tier' = 'major_action_required'
  ) THEN
    RAISE EXCEPTION 'FAIL: Pitolisant + Fluoxetina must trigger INT-CH43-034 major_action_required (eval=%)', v_eval_pitol_fluox;
  END IF;

  v_eval_icati_ieca := public.evaluate_treatment_guardia(
    '["DRG-ICATIBANT"]'::jsonb,
    '["DRG-ENALAPRIL"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_icati_ieca -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH43-042'
      AND i ->> 'severity_tier' = 'moderate_monitor'
  ) THEN
    RAISE EXCEPTION 'FAIL: Icatibant + Enalapril must trigger INT-CH43-042 moderate_monitor (eval=%)', v_eval_icati_ieca;
  END IF;
END $search_checks_post_ch43$;

RESET ROLE;

-- 7m. Approve CH-51 as service_role inside rollback-only test transaction and verify exact 38 published
--     (10 reused Goodman + 26 new Goodman + 2 FDA label; excluding 5 NULL-dosing blocked rows:
--     Fenformina, Buformina, Troglitazona, Albiglutida, Voglibosa), plus search visibility, zero leak
--     of blocked CH-51 monographs, and live Pramlintida x Insulina lispro / Saxagliptina x Claritromicina
--     / Glimepirida x Diazoxido / Colesevelam x Warfarina Guardia alerts.
DO $approve_ch51$
DECLARE
  v_r51 jsonb;
  v_published_total int;
  v_no_dosing_published int;
  v_stubs_published int;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  v_r51 := public.approve_vademecum_publication('CH-51', 'approved_published', 'CI contract test CH-51', NULL);

  IF (v_r51 -> 'updated_counts' ->> 'families')::int <> 12
     OR (v_r51 -> 'updated_counts' ->> 'active_ingredients')::int <> 38
     OR (v_r51 -> 'updated_counts' ->> 'interactions')::int <> 93
     OR (v_r51 -> 'updated_counts' ->> 'patient_context_rules')::int <> 46
     OR (v_r51 -> 'updated_counts' ->> 'adverse_reactions')::int <> 28
     OR (v_r51 -> 'updated_counts' ->> 'therapeutic_alternatives')::int <> 18
  THEN
    RAISE EXCEPTION 'FAIL: CH-51 unexpected approval counts: %', v_r51;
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

  IF v_published_total <> 464 OR v_no_dosing_published <> 0 OR v_stubs_published <> 0 THEN
    RAISE EXCEPTION 'FAIL: CH-51 post-approval invariant violated total=%, no_dosing=%, stubs=%',
      v_published_total, v_no_dosing_published, v_stubs_published;
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-FENFORMINA', 'DRG-BUFORMINA', 'DRG-TROGLITAZONA', 'DRG-ALBIGLUTIDA', 'DRG-VOGLIBOSA')
      AND publication_status = 'pending_clinical_approval'
      AND guardia_adult_dosing IS NULL
  ) <> 5 THEN
    RAISE EXCEPTION 'FAIL: 5 CH-51 blocked drugs must remain pending with NULL dosing';
  END IF;
END $approve_ch51$;

SET LOCAL ROLE authenticated;

DO $search_checks_post_ch51$
DECLARE
  v_reg_n int;
  v_glim_n int;
  v_pio_n int;
  v_dasi_n int;
  v_inha_n int;
  v_ch51_blocked_leak int;
  v_eval_pram_ins jsonb;
  v_eval_saxa_clari jsonb;
  v_eval_glim_diaz jsonb;
  v_eval_cole_warf jsonb;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000099"}',
    true
  );

  SELECT count(*) INTO v_reg_n
  FROM public.search_vademecum_ingredients('insulina regular', 10, false)
  WHERE id = 'DRG-INSULINA-REGULAR' AND dosing_source = 'Goodman 14e';

  SELECT count(*) INTO v_glim_n
  FROM public.search_vademecum_ingredients('glimepirida', 10, false)
  WHERE id = 'DRG-GLIMEPIRIDA' AND dosing_source = 'Goodman 14e';

  SELECT count(*) INTO v_pio_n
  FROM public.search_vademecum_ingredients('pioglitazona', 10, false)
  WHERE id = 'DRG-PIOGLITAZONA' AND dosing_source = 'Goodman 14e';

  SELECT count(*) INTO v_dasi_n
  FROM public.search_vademecum_ingredients('dasiglucagon', 10, false)
  WHERE id = 'DRG-DASIGLUCAGON' AND dosing_source = 'FDA label';

  SELECT count(*) INTO v_inha_n
  FROM public.search_vademecum_ingredients('afrezza', 10, false)
  WHERE id = 'DRG-INSULINA-INHALADA' AND dosing_source = 'FDA label';

  SELECT count(*) INTO v_ch51_blocked_leak
  FROM (
    SELECT * FROM public.search_vademecum_ingredients('fenformina', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('buformina', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('troglitazona', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('albiglutida', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('voglibosa', 20, false)
  ) s
  WHERE s.id IN ('DRG-FENFORMINA', 'DRG-BUFORMINA', 'DRG-TROGLITAZONA', 'DRG-ALBIGLUTIDA', 'DRG-VOGLIBOSA')
     OR NULLIF(btrim(s.guardia_adult_dosing), '') IS NULL
     OR s.publication_status <> 'approved_published';

  IF v_reg_n <> 1 OR v_glim_n <> 1 OR v_pio_n <> 1 OR v_dasi_n <> 1 OR v_inha_n <> 1 OR v_ch51_blocked_leak <> 0 THEN
    RAISE EXCEPTION 'FAIL: post-CH-51 search check failed reg=%, glim=%, pio=%, dasi=%, inha=%, blocked_leak=%',
      v_reg_n, v_glim_n, v_pio_n, v_dasi_n, v_inha_n, v_ch51_blocked_leak;
  END IF;

  v_eval_pram_ins := public.evaluate_treatment_guardia(
    '["DRG-PRAMLINTIDA"]'::jsonb,
    '["DRG-INSULINA-LISPRO"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_pram_ins -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH51-067'
      AND i ->> 'severity_tier' = 'major_action_required'
  ) THEN
    RAISE EXCEPTION 'FAIL: Pramlintida + Insulina lispro must trigger INT-CH51-067 major_action_required (eval=%)', v_eval_pram_ins;
  END IF;

  v_eval_saxa_clari := public.evaluate_treatment_guardia(
    '["DRG-SAXAGLIPTINA"]'::jsonb,
    '["DRG-CLARITROMICINA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_saxa_clari -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH51-053'
      AND i ->> 'severity_tier' = 'major_action_required'
  ) THEN
    RAISE EXCEPTION 'FAIL: Saxagliptina + Claritromicina must trigger INT-CH51-053 major_action_required (eval=%)', v_eval_saxa_clari;
  END IF;

  v_eval_glim_diaz := public.evaluate_treatment_guardia(
    '["DRG-GLIMEPIRIDA"]'::jsonb,
    '["DRG-DIAZOXIDO"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_glim_diaz -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH51-014'
      AND i ->> 'severity_tier' = 'major_action_required'
  ) THEN
    RAISE EXCEPTION 'FAIL: Glimepirida + Diazoxido must trigger INT-CH51-014 major_action_required (eval=%)', v_eval_glim_diaz;
  END IF;

  v_eval_cole_warf := public.evaluate_treatment_guardia(
    '["DRG-COLESEVELAM"]'::jsonb,
    '["DRG-WARFARINA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_cole_warf -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH51-069'
      AND i ->> 'severity_tier' = 'major_action_required'
  ) THEN
    RAISE EXCEPTION 'FAIL: Colesevelam + Warfarina must trigger INT-CH51-069 major_action_required (eval=%)', v_eval_cole_warf;
  END IF;
END $search_checks_post_ch51$;

RESET ROLE;

-- 7n. Approve CH-74 (#1471) as service_role inside rollback-only test transaction and verify exact 29 published
--     (9 Goodman 14e + 20 FDA label; excluding 6 NULL-dosing blocked rows: Ripasudil, Lodoxamida,
--     Ocriplasmina, Hidroxianfetamina, Antazolina, Propamidina), plus search visibility, zero leak
--     of blocked CH-74 monographs, and live Guardia alerts carrying the 6 #1431 medical action labels.
DO $approve_ch74$
DECLARE
  v_r74 jsonb;
  v_published_total int;
  v_no_dosing_published int;
  v_stubs_published int;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  v_r74 := public.approve_vademecum_publication('CH-74', 'approved_published', 'CI contract test CH-74', NULL);

  IF (v_r74 -> 'updated_counts' ->> 'families')::int <> 6
     OR (v_r74 -> 'updated_counts' ->> 'active_ingredients')::int <> 29
     OR (v_r74 -> 'updated_counts' ->> 'interactions')::int <> 45
     OR (v_r74 -> 'updated_counts' ->> 'patient_context_rules')::int <> 20
     OR (v_r74 -> 'updated_counts' ->> 'adverse_reactions')::int <> 18
     OR (v_r74 -> 'updated_counts' ->> 'therapeutic_alternatives')::int <> 12
  THEN
    RAISE EXCEPTION 'FAIL: CH-74 unexpected approval counts: %', v_r74;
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

  IF v_published_total <> 493 OR v_no_dosing_published <> 0 OR v_stubs_published <> 0 THEN
    RAISE EXCEPTION 'FAIL: CH-74 post-approval invariant violated total=%, no_dosing=%, stubs=%',
      v_published_total, v_no_dosing_published, v_stubs_published;
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-RIPASUDIL', 'DRG-LODOXAMIDA', 'DRG-OCRIPLASMINA', 'DRG-HIDROXIANFETAMINA', 'DRG-ANTAZOLINA', 'DRG-PROPAMIDINA')
      AND publication_status = 'pending_clinical_approval'
      AND guardia_adult_dosing IS NULL
  ) <> 6 THEN
    RAISE EXCEPTION 'FAIL: 6 CH-74 blocked drugs must remain pending with NULL dosing';
  END IF;
END $approve_ch74$;

SET LOCAL ROLE authenticated;

DO $search_checks_post_ch74$
DECLARE
  v_lat_n int;
  v_afli_n int;
  v_dorz_n int;
  v_levo_n int;
  v_ch74_blocked_leak int;
  v_eval_nata_diflu jsonb;
  v_eval_lat_trav jsonb;
  v_eval_dorz_tim jsonb;
  v_eval_levo_salb jsonb;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000099"}',
    true
  );

  SELECT count(*) INTO v_lat_n
  FROM public.search_vademecum_ingredients('latanoprost', 10, false)
  WHERE id = 'DRG-LATANOPROST' AND dosing_source = 'FDA label';

  SELECT count(*) INTO v_afli_n
  FROM public.search_vademecum_ingredients('aflibercept', 10, false)
  WHERE id = 'DRG-AFLIBERCEPT' AND dosing_source = 'Goodman 14e';

  SELECT count(*) INTO v_dorz_n
  FROM public.search_vademecum_ingredients('dorzolamida', 10, false)
  WHERE id = 'DRG-DORZOLAMIDA' AND dosing_source = 'FDA label';

  SELECT count(*) INTO v_levo_n
  FROM public.search_vademecum_ingredients('levobunolol', 10, false)
  WHERE id = 'DRG-LEVOBUNOLOL' AND dosing_source = 'FDA label';

  SELECT count(*) INTO v_ch74_blocked_leak
  FROM (
    SELECT * FROM public.search_vademecum_ingredients('ripasudil', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('lodoxamida', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('ocriplasmina', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('hidroxianfetamina', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('antazolina', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('propamidina', 20, false)
  ) s
  WHERE s.id IN ('DRG-RIPASUDIL', 'DRG-LODOXAMIDA', 'DRG-OCRIPLASMINA', 'DRG-HIDROXIANFETAMINA', 'DRG-ANTAZOLINA', 'DRG-PROPAMIDINA')
     OR NULLIF(btrim(s.guardia_adult_dosing), '') IS NULL
     OR s.publication_status <> 'approved_published';

  IF v_lat_n <> 1 OR v_afli_n <> 1 OR v_dorz_n <> 1 OR v_levo_n <> 1 OR v_ch74_blocked_leak <> 0 THEN
    RAISE EXCEPTION 'FAIL: post-CH-74 search check failed lat=%, afli=%, dorz=%, levo=%, blocked_leak=%',
      v_lat_n, v_afli_n, v_dorz_n, v_levo_n, v_ch74_blocked_leak;
  END IF;

  v_eval_nata_diflu := public.evaluate_treatment_guardia(
    '["DRG-NATAMICINA"]'::jsonb,
    '["DRG-DIFLUPREDNATO"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_nata_diflu -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH74-034'
      AND i ->> 'severity_tier' = 'contraindicated'
      AND i ->> 'action_now' LIKE 'NO DAR — %'
  ) THEN
    RAISE EXCEPTION 'FAIL: Natamicina + Difluprednato must trigger INT-CH74-034 contraindicated NO DAR (eval=%)', v_eval_nata_diflu;
  END IF;

  v_eval_lat_trav := public.evaluate_treatment_guardia(
    '["DRG-LATANOPROST"]'::jsonb,
    '["DRG-TRAVOPROST"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_lat_trav -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH74-012'
      AND i ->> 'severity_tier' = 'major_action_required'
      AND i ->> 'action_now' LIKE 'NO SIRVE — %'
  ) THEN
    RAISE EXCEPTION 'FAIL: Latanoprost + Travoprost must trigger INT-CH74-012 major_action_required NO SIRVE (eval=%)', v_eval_lat_trav;
  END IF;

  v_eval_dorz_tim := public.evaluate_treatment_guardia(
    '["DRG-DORZOLAMIDA"]'::jsonb,
    '["DRG-TIMOLOL"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_dorz_tim -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH74-024'
      AND i ->> 'severity_tier' = 'moderate_monitor'
      AND i ->> 'action_now' LIKE 'SEPARAR HORARIOS — %'
  ) THEN
    RAISE EXCEPTION 'FAIL: Dorzolamida + Timolol must trigger INT-CH74-024 moderate_monitor SEPARAR HORARIOS (eval=%)', v_eval_dorz_tim;
  END IF;

  v_eval_levo_salb := public.evaluate_treatment_guardia(
    '["DRG-LEVOBUNOLOL"]'::jsonb,
    '["DRG-SALBUTAMOL"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_levo_salb -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH74-002'
      AND i ->> 'severity_tier' = 'major_action_required'
      AND i ->> 'action_now' LIKE 'EVITAR — %'
  ) THEN
    RAISE EXCEPTION 'FAIL: Levobunolol + Salbutamol must trigger INT-CH74-002 major_action_required EVITAR (eval=%)', v_eval_levo_salb;
  END IF;
END $search_checks_post_ch74$;

RESET ROLE;

-- 7o. Approve CH-75 (#1472) as service_role inside rollback-only test transaction and verify exact 24 published
--     (10 Goodman + 14 FDA label; excluding 32 NULL-dosing qualitative/withdrawn blocked rows),
--     plus search visibility, zero leak of blocked CH-75 monographs, and live dermatologic Guardia
--     alerts (Isotretinoina x Doxiciclina [NO DAR], Bexaroteno x Claritromicina [EVITAR],
--     Mafenida x Acetazolamida [EVITAR], Sareciclina x Warfarina [AJUSTAR DOSIS],
--     Sareciclina x Hidroxido Al/Mg [SEPARAR HORARIOS], Bexaroteno x Dexametasona [VIGILAR]).
DO $approve_ch75$
DECLARE
  v_r75 jsonb;
  v_published_total int;
  v_no_dosing_published int;
  v_stubs_published int;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  v_r75 := public.approve_vademecum_publication('CH-75', 'approved_published', 'CI contract test CH-75', NULL);

  IF (v_r75 -> 'updated_counts' ->> 'families')::int <> 12
     OR (v_r75 -> 'updated_counts' ->> 'active_ingredients')::int <> 24
     OR (v_r75 -> 'updated_counts' ->> 'interactions')::int <> 45
     OR (v_r75 -> 'updated_counts' ->> 'patient_context_rules')::int <> 26
     OR (v_r75 -> 'updated_counts' ->> 'adverse_reactions')::int <> 20
     OR (v_r75 -> 'updated_counts' ->> 'therapeutic_alternatives')::int <> 14
  THEN
    RAISE EXCEPTION 'FAIL: CH-75 unexpected approval counts: %', v_r75;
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

  IF v_published_total <> 517 OR v_no_dosing_published <> 0 OR v_stubs_published <> 0 THEN
    RAISE EXCEPTION 'FAIL: CH-75 post-approval invariant violated total=%, no_dosing=%, stubs=%',
      v_published_total, v_no_dosing_published, v_stubs_published;
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE primary_chapter_id = 'CH-75'
      AND publication_status = 'pending_clinical_approval'
      AND guardia_adult_dosing IS NULL
  ) <> 32 THEN
    RAISE EXCEPTION 'FAIL: 32 CH-75 blocked drugs must remain pending with NULL dosing';
  END IF;
END $approve_ch75$;

SET LOCAL ROLE authenticated;

DO $search_checks_post_ch75$
DECLARE
  v_iso_n int;
  v_aci_n int;
  v_clob_n int;
  v_calc_n int;
  v_apre_n int;
  v_ch75_blocked_leak int;
  v_eval_iso_doxy jsonb;
  v_eval_bex_clari jsonb;
  v_eval_maf_acet jsonb;
  v_eval_sar_warf jsonb;
  v_eval_sar_antac jsonb;
  v_eval_bex_dexa jsonb;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000099"}',
    true
  );

  SELECT count(*) INTO v_iso_n
  FROM public.search_vademecum_ingredients('isotretinoina', 10, false)
  WHERE id = 'DRG-ISOTRETINOINA' AND dosing_source = 'Goodman 14e';

  SELECT count(*) INTO v_aci_n
  FROM public.search_vademecum_ingredients('acitretina', 10, false)
  WHERE id = 'DRG-ACITRETINA' AND dosing_source = 'Goodman 14e';

  SELECT count(*) INTO v_clob_n
  FROM public.search_vademecum_ingredients('clobetasol', 10, false)
  WHERE id = 'DRG-CLOBETASOL' AND dosing_source = 'FDA label';

  SELECT count(*) INTO v_calc_n
  FROM public.search_vademecum_ingredients('calcipotriol', 10, false)
  WHERE id = 'DRG-CALCIPOTRIOL' AND dosing_source = 'Goodman 14e';

  SELECT count(*) INTO v_apre_n
  FROM public.search_vademecum_ingredients('apremilast', 10, false)
  WHERE id = 'DRG-APREMILAST' AND dosing_source = 'FDA label';

  SELECT count(*) INTO v_ch75_blocked_leak
  FROM (
    SELECT * FROM public.search_vademecum_ingredients('lindano', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('mebutato', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('mequinol', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('monobenzona', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('adapaleno', 20, false)
  ) s
  WHERE s.id IN ('DRG-LINDANO', 'DRG-MEBUTATO-DE-INGENOL', 'DRG-MEQUINOL', 'DRG-MONOBENZONA', 'DRG-ADAPALENO')
     OR NULLIF(btrim(s.guardia_adult_dosing), '') IS NULL
     OR s.publication_status <> 'approved_published';

  IF v_iso_n <> 1 OR v_aci_n <> 1 OR v_clob_n <> 1 OR v_calc_n <> 1 OR v_apre_n <> 1 OR v_ch75_blocked_leak <> 0 THEN
    RAISE EXCEPTION 'FAIL: post-CH-75 search check failed iso=%, aci=%, clob=%, calc=%, apre=%, blocked_leak=%',
      v_iso_n, v_aci_n, v_clob_n, v_calc_n, v_apre_n, v_ch75_blocked_leak;
  END IF;

  v_eval_iso_doxy := public.evaluate_treatment_guardia(
    '["DRG-ISOTRETINOINA"]'::jsonb,
    '["DRG-DOXICICLINA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_iso_doxy -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH75-001'
      AND i ->> 'severity_tier' = 'contraindicated'
  ) THEN
    RAISE EXCEPTION 'FAIL: Isotretinoina + Doxiciclina must trigger INT-CH75-001 contraindicated (eval=%)', v_eval_iso_doxy;
  END IF;

  v_eval_bex_clari := public.evaluate_treatment_guardia(
    '["DRG-BEXAROTENO"]'::jsonb,
    '["DRG-CLARITROMICINA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_bex_clari -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH75-011'
      AND i ->> 'severity_tier' = 'major_action_required'
  ) THEN
    RAISE EXCEPTION 'FAIL: Bexaroteno + Claritromicina must trigger INT-CH75-011 major_action_required (eval=%)', v_eval_bex_clari;
  END IF;

  v_eval_maf_acet := public.evaluate_treatment_guardia(
    '["DRG-MAFENIDA"]'::jsonb,
    '["DRG-ACETAZOLAMIDA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_maf_acet -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH75-038'
      AND i ->> 'severity_tier' = 'major_action_required'
  ) THEN
    RAISE EXCEPTION 'FAIL: Mafenida + Acetazolamida must trigger INT-CH75-038 major_action_required (eval=%)', v_eval_maf_acet;
  END IF;

  v_eval_sar_warf := public.evaluate_treatment_guardia(
    '["DRG-SARECICLINA"]'::jsonb,
    '["DRG-WARFARINA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_sar_warf -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH75-042'
      AND i ->> 'severity_tier' = 'major_action_required'
  ) THEN
    RAISE EXCEPTION 'FAIL: Sareciclina + Warfarina must trigger INT-CH75-042 major_action_required (eval=%)', v_eval_sar_warf;
  END IF;

  v_eval_sar_antac := public.evaluate_treatment_guardia(
    '["DRG-SARECICLINA"]'::jsonb,
    '["DRG-HIDROXIDO-AL-MG"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_sar_antac -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH75-041'
      AND i ->> 'severity_tier' = 'major_action_required'
  ) THEN
    RAISE EXCEPTION 'FAIL: Sareciclina + Hidroxido Al/Mg must trigger INT-CH75-041 major_action_required (eval=%)', v_eval_sar_antac;
  END IF;

  v_eval_bex_dexa := public.evaluate_treatment_guardia(
    '["DRG-BEXAROTENO"]'::jsonb,
    '["DRG-DEXAMETASONA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_bex_dexa -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH75-015'
      AND i ->> 'severity_tier' = 'moderate_monitor'
  ) THEN
    RAISE EXCEPTION 'FAIL: Bexaroteno + Dexametasona must trigger INT-CH75-015 moderate_monitor (eval=%)', v_eval_bex_dexa;
  END IF;
END $search_checks_post_ch75$;

RESET ROLE;

-- 7p. Approve CH-73 (#1469) as service_role inside rollback-only test transaction and verify exact 20 published
--     (12 Goodman 14e + 8 FDA label; excluding 5 NULL-dosing blocked rows: Histrelina, Buserelina,
--     Abarelix, Aminoglutetimida, Formestano), plus search visibility, zero leak of blocked CH-73
--     monographs, and live #1431 action-label Guardia alerts.
DO $approve_ch73$
DECLARE
  v_r73 jsonb;
  v_published_total int;
  v_no_dosing_published int;
  v_stubs_published int;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  v_r73 := public.approve_vademecum_publication('CH-73', 'approved_published', 'CI contract test CH-73', NULL);

  IF (v_r73 -> 'updated_counts' ->> 'families')::int <> 7
     OR (v_r73 -> 'updated_counts' ->> 'active_ingredients')::int <> 20
     OR (v_r73 -> 'updated_counts' ->> 'interactions')::int <> 67
     OR (v_r73 -> 'updated_counts' ->> 'patient_context_rules')::int <> 24
     OR (v_r73 -> 'updated_counts' ->> 'adverse_reactions')::int <> 18
     OR (v_r73 -> 'updated_counts' ->> 'therapeutic_alternatives')::int <> 12
  THEN
    RAISE EXCEPTION 'FAIL: CH-73 unexpected approval counts: %', v_r73;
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

  IF v_published_total <> 537 OR v_no_dosing_published <> 0 OR v_stubs_published <> 0 THEN
    RAISE EXCEPTION 'FAIL: CH-73 post-approval invariant violated total=%, no_dosing=%, stubs=%',
      v_published_total, v_no_dosing_published, v_stubs_published;
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-HISTRELINA', 'DRG-BUSERELINA', 'DRG-ABARELIX', 'DRG-AMINOGLUTETIMIDA', 'DRG-FORMESTANO')
      AND publication_status = 'pending_clinical_approval'
      AND guardia_adult_dosing IS NULL
  ) <> 5 THEN
    RAISE EXCEPTION 'FAIL: 5 CH-73 blocked drugs must remain pending with NULL dosing';
  END IF;
END $approve_ch73$;

SET LOCAL ROLE authenticated;

DO $search_checks_post_ch73$
DECLARE
  v_tam_n int;
  v_ana_n int;
  v_enz_n int;
  v_abi_n int;
  v_leu_n int;
  v_tor_n int;
  v_ch73_blocked_leak int;
  v_eval_tam_warf jsonb;
  v_eval_tam_ana jsonb;
  v_eval_rel_eri jsonb;
  v_eval_enz_warf jsonb;
  v_eval_abi_meto jsonb;
  v_eval_dar_praz jsonb;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000099"}',
    true
  );

  SELECT count(*) INTO v_tam_n
  FROM public.search_vademecum_ingredients('tamoxifeno', 10, false)
  WHERE id = 'DRG-TAMOXIFENO' AND dosing_source = 'Goodman 14e';

  SELECT count(*) INTO v_ana_n
  FROM public.search_vademecum_ingredients('anastrozol', 10, false)
  WHERE id = 'DRG-ANASTROZOL' AND dosing_source = 'Goodman 14e';

  SELECT count(*) INTO v_enz_n
  FROM public.search_vademecum_ingredients('enzalutamida', 10, false)
  WHERE id = 'DRG-ENZALUTAMIDA' AND dosing_source = 'Goodman 14e';

  SELECT count(*) INTO v_abi_n
  FROM public.search_vademecum_ingredients('abiraterona', 10, false)
  WHERE id = 'DRG-ABIRATERONA' AND dosing_source = 'Goodman 14e';

  SELECT count(*) INTO v_leu_n
  FROM public.search_vademecum_ingredients('leuprolida', 10, false)
  WHERE id = 'DRG-LEUPROLIDA' AND dosing_source = 'FDA label';

  SELECT count(*) INTO v_tor_n
  FROM public.search_vademecum_ingredients('toremifeno', 10, false)
  WHERE id = 'DRG-TOREMIFENO' AND dosing_source = 'FDA label';

  SELECT count(*) INTO v_ch73_blocked_leak
  FROM (
    SELECT * FROM public.search_vademecum_ingredients('histrelina', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('buserelina', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('abarelix', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('aminoglutetimida', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('formestano', 20, false)
  ) s
  WHERE s.id IN ('DRG-HISTRELINA', 'DRG-BUSERELINA', 'DRG-ABARELIX', 'DRG-AMINOGLUTETIMIDA', 'DRG-FORMESTANO')
     OR NULLIF(btrim(s.guardia_adult_dosing), '') IS NULL
     OR s.publication_status <> 'approved_published';

  IF v_tam_n <> 1 OR v_ana_n <> 1 OR v_enz_n <> 1 OR v_abi_n <> 1 OR v_leu_n <> 1 OR v_tor_n <> 1 OR v_ch73_blocked_leak <> 0 THEN
    RAISE EXCEPTION 'FAIL: post-CH-73 search check failed tam=%, ana=%, enz=%, abi=%, leu=%, tor=%, blocked_leak=%',
      v_tam_n, v_ana_n, v_enz_n, v_abi_n, v_leu_n, v_tor_n, v_ch73_blocked_leak;
  END IF;

  v_eval_tam_warf := public.evaluate_treatment_guardia(
    '["DRG-TAMOXIFENO"]'::jsonb,
    '["DRG-WARFARINA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_tam_warf -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH73-002'
      AND i ->> 'severity_tier' = 'major_action_required'
      AND i ->> 'action_now' LIKE 'AJUSTAR DOSIS — %'
  ) THEN
    RAISE EXCEPTION 'FAIL: Tamoxifeno + Warfarina must trigger INT-CH73-002 AJUSTAR DOSIS (eval=%)', v_eval_tam_warf;
  END IF;

  v_eval_tam_ana := public.evaluate_treatment_guardia(
    '["DRG-TAMOXIFENO"]'::jsonb,
    '["DRG-ANASTROZOL"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_tam_ana -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH73-005'
      AND i ->> 'severity_tier' = 'major_action_required'
      AND i ->> 'action_now' LIKE 'NO SIRVE — %'
  ) THEN
    RAISE EXCEPTION 'FAIL: Tamoxifeno + Anastrozol must trigger INT-CH73-005 NO SIRVE (eval=%)', v_eval_tam_ana;
  END IF;

  v_eval_rel_eri := public.evaluate_treatment_guardia(
    '["DRG-RELUGOLIX"]'::jsonb,
    '["DRG-ERITROMICINA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_rel_eri -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH73-020'
      AND i ->> 'severity_tier' = 'moderate_monitor'
      AND i ->> 'action_now' LIKE 'SEPARAR HORARIOS — %'
  ) THEN
    RAISE EXCEPTION 'FAIL: Relugolix + Eritromicina must trigger INT-CH73-020 SEPARAR HORARIOS (eval=%)', v_eval_rel_eri;
  END IF;

  v_eval_enz_warf := public.evaluate_treatment_guardia(
    '["DRG-ENZALUTAMIDA"]'::jsonb,
    '["DRG-WARFARINA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_enz_warf -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH73-030'
      AND i ->> 'severity_tier' = 'major_action_required'
      AND i ->> 'action_now' LIKE 'EVITAR — %'
  ) THEN
    RAISE EXCEPTION 'FAIL: Enzalutamida + Warfarina must trigger INT-CH73-030 EVITAR (eval=%)', v_eval_enz_warf;
  END IF;

  v_eval_abi_meto := public.evaluate_treatment_guardia(
    '["DRG-ABIRATERONA"]'::jsonb,
    '["DRG-METOPROLOL"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_abi_meto -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH73-057'
      AND i ->> 'severity_tier' = 'major_action_required'
      AND i ->> 'action_now' LIKE 'AJUSTAR DOSIS — %'
  ) THEN
    RAISE EXCEPTION 'FAIL: Abiraterona + Metoprolol must trigger INT-CH73-057 AJUSTAR DOSIS (eval=%)', v_eval_abi_meto;
  END IF;

  v_eval_dar_praz := public.evaluate_treatment_guardia(
    '["DRG-DAROLUTAMIDA"]'::jsonb,
    '["DRG-PRAZOSINA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_dar_praz -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH73-047'
      AND i ->> 'severity_tier' = 'moderate_monitor'
      AND i ->> 'action_now' LIKE 'VIGILAR — %'
  ) THEN
    RAISE EXCEPTION 'FAIL: Darolutamida + Prazosina must trigger INT-CH73-047 VIGILAR (eval=%)', v_eval_dar_praz;
  END IF;
END $search_checks_post_ch73$;

RESET ROLE;

-- 7q. Approve CH-72 (#1470) as service_role inside rollback-only test transaction and verify exact 44 published
--     (5 Goodman 14e + 39 FDA label; excluding 14 NULL-dosing blocked rows: Necitumumab, Olaratumab,
--     Relatlimab, Moxetumomab pasudotox, Tositumomab-I131, Ibritumomab tiuxetan, 5 CAR-T,
--     Sipuleucel-T, Lifileucel, L-Asparaginasa), plus search visibility, zero leak of blocked CH-72
--     monographs, and live Guardia alerts carrying all 6 #1431 medical action labels.
DO $approve_ch72$
DECLARE
  v_r72 jsonb;
  v_published_total int;
  v_no_dosing_published int;
  v_stubs_published int;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  v_r72 := public.approve_vademecum_publication('CH-72', 'approved_published', 'CI contract test CH-72', NULL);

  IF (v_r72 -> 'updated_counts' ->> 'families')::int <> 8
     OR (v_r72 -> 'updated_counts' ->> 'active_ingredients')::int <> 44
     OR (v_r72 -> 'updated_counts' ->> 'interactions')::int <> 54
     OR (v_r72 -> 'updated_counts' ->> 'patient_context_rules')::int <> 22
     OR (v_r72 -> 'updated_counts' ->> 'adverse_reactions')::int <> 20
     OR (v_r72 -> 'updated_counts' ->> 'therapeutic_alternatives')::int <> 12
  THEN
    RAISE EXCEPTION 'FAIL: CH-72 unexpected approval counts: %', v_r72;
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

  IF v_published_total <> 581 OR v_no_dosing_published <> 0 OR v_stubs_published <> 0 THEN
    RAISE EXCEPTION 'FAIL: CH-72 post-approval invariant violated total=%, no_dosing=%, stubs=%',
      v_published_total, v_no_dosing_published, v_stubs_published;
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN (
      'DRG-NECITUMUMAB', 'DRG-OLARATUMAB', 'DRG-RELATLIMAB', 'DRG-MOXETUMOMAB-PASUDOTOX',
      'DRG-TOSITUMOMAB-I131', 'DRG-IBRITUMOMAB-TIUXETAN', 'DRG-TISAGENLECLEUCEL',
      'DRG-LISOCABTAGENE-MARALEUCEL', 'DRG-BREXUCABTAGENE-AUTOLEUCEL',
      'DRG-AXICABTAGENE-CILOLEUCEL', 'DRG-IDECABTAGENE-VICLEUCEL',
      'DRG-SIPULEUCEL-T', 'DRG-LIFILEUCEL', 'DRG-ASPARAGINASA'
    )
      AND publication_status = 'pending_clinical_approval'
      AND guardia_adult_dosing IS NULL
  ) <> 14 THEN
    RAISE EXCEPTION 'FAIL: 14 CH-72 blocked drugs must remain pending with NULL dosing';
  END IF;
END $approve_ch72$;

SET LOCAL ROLE authenticated;

DO $search_checks_post_ch72$
DECLARE
  v_pembro_n int;
  v_ipi_n int;
  v_bev_n int;
  v_ritux_n int;
  v_ch72_blocked_leak int;
  v_eval_trast_tdm1 jsonb;
  v_eval_ipi_nivo jsonb;
  v_eval_cetux_pani jsonb;
  v_eval_pegasp_warf jsonb;
  v_eval_ritux_difenh jsonb;
  v_eval_trast_pert jsonb;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000099"}',
    true
  );

  SELECT count(*) INTO v_pembro_n
  FROM public.search_vademecum_ingredients('pembrolizumab', 10, false)
  WHERE id = 'DRG-PEMBROLIZUMAB' AND dosing_source = 'Goodman 14e';

  SELECT count(*) INTO v_ipi_n
  FROM public.search_vademecum_ingredients('ipilimumab', 10, false)
  WHERE id = 'DRG-IPILIMUMAB' AND dosing_source = 'Goodman 14e';

  SELECT count(*) INTO v_bev_n
  FROM public.search_vademecum_ingredients('bevacizumab', 10, false)
  WHERE id = 'DRG-BEVACIZUMAB' AND dosing_source = 'FDA label';

  SELECT count(*) INTO v_ritux_n
  FROM public.search_vademecum_ingredients('rituximab', 10, false)
  WHERE id = 'DRG-RITUXIMAB' AND dosing_source = 'FDA label';

  SELECT count(*) INTO v_ch72_blocked_leak
  FROM (
    SELECT * FROM public.search_vademecum_ingredients('necitumumab', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('olaratumab', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('relatlimab', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('moxetumomab', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('tositumomab', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('ibritumomab', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('tisagenlecleucel', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('lisocabtagene', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('brexucabtagene', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('axicabtagene', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('idecabtagene', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('sipuleucel', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('lifileucel', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('asparaginasa', 20, false)
  ) s
  WHERE s.id IN (
      'DRG-NECITUMUMAB', 'DRG-OLARATUMAB', 'DRG-RELATLIMAB', 'DRG-MOXETUMOMAB-PASUDOTOX',
      'DRG-TOSITUMOMAB-I131', 'DRG-IBRITUMOMAB-TIUXETAN', 'DRG-TISAGENLECLEUCEL',
      'DRG-LISOCABTAGENE-MARALEUCEL', 'DRG-BREXUCABTAGENE-AUTOLEUCEL',
      'DRG-AXICABTAGENE-CILOLEUCEL', 'DRG-IDECABTAGENE-VICLEUCEL',
      'DRG-SIPULEUCEL-T', 'DRG-LIFILEUCEL', 'DRG-ASPARAGINASA'
    )
     OR NULLIF(btrim(s.guardia_adult_dosing), '') IS NULL
     OR s.publication_status <> 'approved_published';

  IF v_pembro_n <> 1 OR v_ipi_n <> 1 OR v_bev_n <> 1 OR v_ritux_n <> 1 OR v_ch72_blocked_leak <> 0 THEN
    RAISE EXCEPTION 'FAIL: post-CH-72 search check failed pembro=%, ipi=%, bev=%, ritux=%, blocked_leak=%',
      v_pembro_n, v_ipi_n, v_bev_n, v_ritux_n, v_ch72_blocked_leak;
  END IF;

  v_eval_trast_tdm1 := public.evaluate_treatment_guardia(
    '["DRG-TRASTUZUMAB"]'::jsonb,
    '["DRG-ADO-TRASTUZUMAB-EMTANSINA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_trast_tdm1 -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH72-001'
      AND i ->> 'severity_tier' = 'contraindicated'
      AND i ->> 'action_now' LIKE 'NO DAR — %'
  ) THEN
    RAISE EXCEPTION 'FAIL: Trastuzumab + T-DM1 must trigger INT-CH72-001 contraindicated NO DAR (eval=%)', v_eval_trast_tdm1;
  END IF;

  v_eval_ipi_nivo := public.evaluate_treatment_guardia(
    '["DRG-IPILIMUMAB"]'::jsonb,
    '["DRG-NIVOLUMAB"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_ipi_nivo -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH72-007'
      AND i ->> 'severity_tier' = 'major_action_required'
      AND i ->> 'action_now' LIKE 'EVITAR — %'
  ) THEN
    RAISE EXCEPTION 'FAIL: Ipilimumab + Nivolumab must trigger INT-CH72-007 major_action_required EVITAR (eval=%)', v_eval_ipi_nivo;
  END IF;

  v_eval_cetux_pani := public.evaluate_treatment_guardia(
    '["DRG-CETUXIMAB"]'::jsonb,
    '["DRG-PANITUMUMAB"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_cetux_pani -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH72-033'
      AND i ->> 'severity_tier' = 'major_action_required'
      AND i ->> 'action_now' LIKE 'NO SIRVE — %'
  ) THEN
    RAISE EXCEPTION 'FAIL: Cetuximab + Panitumumab must trigger INT-CH72-033 major_action_required NO SIRVE (eval=%)', v_eval_cetux_pani;
  END IF;

  v_eval_pegasp_warf := public.evaluate_treatment_guardia(
    '["DRG-PEGASPARGASA"]'::jsonb,
    '["DRG-WARFARINA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_pegasp_warf -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH72-042'
      AND i ->> 'severity_tier' = 'major_action_required'
      AND i ->> 'action_now' LIKE 'AJUSTAR DOSIS — %'
  ) THEN
    RAISE EXCEPTION 'FAIL: Pegaspargasa + Warfarina must trigger INT-CH72-042 major_action_required AJUSTAR DOSIS (eval=%)', v_eval_pegasp_warf;
  END IF;

  v_eval_ritux_difenh := public.evaluate_treatment_guardia(
    '["DRG-RITUXIMAB"]'::jsonb,
    '["DRG-DIFENHIDRAMINA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_ritux_difenh -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH72-043'
      AND i ->> 'severity_tier' = 'moderate_monitor'
      AND i ->> 'action_now' LIKE 'SEPARAR HORARIOS — %'
  ) THEN
    RAISE EXCEPTION 'FAIL: Rituximab + Difenhidramina must trigger INT-CH72-043 moderate_monitor SEPARAR HORARIOS (eval=%)', v_eval_ritux_difenh;
  END IF;

  v_eval_trast_pert := public.evaluate_treatment_guardia(
    '["DRG-TRASTUZUMAB"]'::jsonb,
    '["DRG-PERTUZUMAB"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_trast_pert -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH72-047'
      AND i ->> 'severity_tier' = 'moderate_monitor'
      AND i ->> 'action_now' LIKE 'VIGILAR — %'
  ) THEN
    RAISE EXCEPTION 'FAIL: Trastuzumab + Pertuzumab must trigger INT-CH72-047 moderate_monitor VIGILAR (eval=%)', v_eval_trast_pert;
  END IF;
END $search_checks_post_ch72$;

RESET ROLE;

-- 7r. Approve CH-71 (#1468) as service_role inside rollback-only test transaction and verify exact 85 published
--     (3 pre-existing FDA-completed [Midostaurina, Ribociclib, Venetoclax] + 7 new Goodman 14e + 75 new FDA label;
--     excluding 6 NULL-dosing blocked rows: Mobocertinib, Infigratinib, Copanlisib, Umbralisib, Panobinostat,
--     Omacetaxina), plus search visibility, zero leak of blocked CH-71 monographs, and live Guardia alerts
--     carrying all 6 #1431 medical action labels.
DO $approve_ch71$
DECLARE
  v_r71 jsonb;
  v_published_total int;
  v_no_dosing_published int;
  v_stubs_published int;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  v_r71 := public.approve_vademecum_publication('CH-71', 'approved_published', 'CI contract test CH-71', NULL);

  IF (v_r71 -> 'updated_counts' ->> 'families')::int <> 16
     OR (v_r71 -> 'updated_counts' ->> 'active_ingredients')::int <> 85
     OR (v_r71 -> 'updated_counts' ->> 'interactions')::int <> 77
     OR (v_r71 -> 'updated_counts' ->> 'patient_context_rules')::int <> 29
     OR (v_r71 -> 'updated_counts' ->> 'adverse_reactions')::int <> 27
     OR (v_r71 -> 'updated_counts' ->> 'therapeutic_alternatives')::int <> 14
  THEN
    RAISE EXCEPTION 'FAIL: CH-71 unexpected approval counts: %', v_r71;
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

  IF v_published_total <> 666 OR v_no_dosing_published <> 0 OR v_stubs_published <> 0 THEN
    RAISE EXCEPTION 'FAIL: CH-71 post-approval invariant violated total=%, no_dosing=%, stubs=%',
      v_published_total, v_no_dosing_published, v_stubs_published;
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE id IN ('DRG-MOBOCERTINIB', 'DRG-INFIGRATINIB', 'DRG-COPANLISIB', 'DRG-UMBRALISIB', 'DRG-PANOBINOSTAT', 'DRG-OMACETAXINA')
      AND publication_status = 'pending_clinical_approval'
      AND guardia_adult_dosing IS NULL
  ) <> 6 THEN
    RAISE EXCEPTION 'FAIL: 6 CH-71 blocked drugs must remain pending with NULL dosing';
  END IF;
END $approve_ch71$;

SET LOCAL ROLE authenticated;

DO $search_checks_post_ch71$
DECLARE
  v_imat_n int;
  v_bort_n int;
  v_osim_n int;
  v_dasa_n int;
  v_ch71_blocked_leak int;
  v_eval_idel_mid jsonb;
  v_eval_erlo_omep jsonb;
  v_eval_dasa_anti jsonb;
  v_eval_palb_clar jsonb;
  v_eval_criz_prop jsonb;
  v_eval_erlo_warf jsonb;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000099"}',
    true
  );

  SELECT count(*) INTO v_imat_n
  FROM public.search_vademecum_ingredients('imatinib', 10, false)
  WHERE id = 'DRG-IMATINIB' AND dosing_source = 'Goodman 14e';

  SELECT count(*) INTO v_bort_n
  FROM public.search_vademecum_ingredients('bortezomib', 10, false)
  WHERE id = 'DRG-BORTEZOMIB' AND dosing_source = 'Goodman 14e';

  SELECT count(*) INTO v_osim_n
  FROM public.search_vademecum_ingredients('osimertinib', 10, false)
  WHERE id = 'DRG-OSIMERTINIB' AND dosing_source = 'FDA label';

  SELECT count(*) INTO v_dasa_n
  FROM public.search_vademecum_ingredients('dasatinib', 10, false)
  WHERE id = 'DRG-DASATINIB' AND dosing_source = 'FDA label';

  SELECT count(*) INTO v_ch71_blocked_leak
  FROM (
    SELECT * FROM public.search_vademecum_ingredients('mobocertinib', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('infigratinib', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('copanlisib', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('umbralisib', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('panobinostat', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('omacetaxina', 20, false)
  ) s
  WHERE s.id IN ('DRG-MOBOCERTINIB', 'DRG-INFIGRATINIB', 'DRG-COPANLISIB', 'DRG-UMBRALISIB', 'DRG-PANOBINOSTAT', 'DRG-OMACETAXINA')
     OR NULLIF(btrim(s.guardia_adult_dosing), '') IS NULL
     OR s.publication_status <> 'approved_published';

  IF v_imat_n <> 1 OR v_bort_n <> 1 OR v_osim_n <> 1 OR v_dasa_n <> 1 OR v_ch71_blocked_leak <> 0 THEN
    RAISE EXCEPTION 'FAIL: post-CH-71 search check failed imat=%, bort=%, osim=%, dasa=%, blocked_leak=%',
      v_imat_n, v_bort_n, v_osim_n, v_dasa_n, v_ch71_blocked_leak;
  END IF;

  v_eval_idel_mid := public.evaluate_treatment_guardia(
    '["DRG-IDELALISIB"]'::jsonb,
    '["DRG-MIDAZOLAM"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_idel_mid -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH71-008'
      AND i ->> 'severity_tier' = 'contraindicated'
      AND i ->> 'action_now' LIKE 'NO DAR — %'
  ) THEN
    RAISE EXCEPTION 'FAIL: Idelalisib + Midazolam must trigger INT-CH71-008 contraindicated NO DAR (eval=%)', v_eval_idel_mid;
  END IF;

  v_eval_erlo_omep := public.evaluate_treatment_guardia(
    '["DRG-ERLOTINIB"]'::jsonb,
    '["DRG-OMEPRAZOL"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_erlo_omep -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH71-013'
      AND i ->> 'severity_tier' = 'major_action_required'
      AND i ->> 'action_now' LIKE 'NO SIRVE — %'
  ) THEN
    RAISE EXCEPTION 'FAIL: Erlotinib + Omeprazol must trigger INT-CH71-013 major_action_required NO SIRVE (eval=%)', v_eval_erlo_omep;
  END IF;

  v_eval_dasa_anti := public.evaluate_treatment_guardia(
    '["DRG-DASATINIB"]'::jsonb,
    '["DRG-HIDROXIDO-AL-MG"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_dasa_anti -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH71-022'
      AND i ->> 'severity_tier' = 'moderate_monitor'
      AND i ->> 'action_now' LIKE 'SEPARAR HORARIOS — %'
  ) THEN
    RAISE EXCEPTION 'FAIL: Dasatinib + Hidroxido Al/Mg must trigger INT-CH71-022 moderate_monitor SEPARAR HORARIOS (eval=%)', v_eval_dasa_anti;
  END IF;

  v_eval_palb_clar := public.evaluate_treatment_guardia(
    '["DRG-PALBOCICLIB"]'::jsonb,
    '["DRG-CLARITROMICINA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_palb_clar -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH71-034'
      AND i ->> 'severity_tier' = 'major_action_required'
      AND i ->> 'action_now' LIKE 'AJUSTAR DOSIS — %'
  ) THEN
    RAISE EXCEPTION 'FAIL: Palbociclib + Claritromicina must trigger INT-CH71-034 major_action_required AJUSTAR DOSIS (eval=%)', v_eval_palb_clar;
  END IF;

  v_eval_criz_prop := public.evaluate_treatment_guardia(
    '["DRG-CRIZOTINIB"]'::jsonb,
    '["DRG-PROPRANOLOL"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_criz_prop -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH71-046'
      AND i ->> 'severity_tier' = 'major_action_required'
      AND i ->> 'action_now' LIKE 'EVITAR — %'
  ) THEN
    RAISE EXCEPTION 'FAIL: Crizotinib + Propranolol must trigger INT-CH71-046 major_action_required EVITAR (eval=%)', v_eval_criz_prop;
  END IF;

  v_eval_erlo_warf := public.evaluate_treatment_guardia(
    '["DRG-ERLOTINIB"]'::jsonb,
    '["DRG-WARFARINA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_erlo_warf -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH71-060'
      AND i ->> 'severity_tier' = 'moderate_monitor'
      AND i ->> 'action_now' LIKE 'VIGILAR — %'
  ) THEN
    RAISE EXCEPTION 'FAIL: Erlotinib + Warfarina must trigger INT-CH71-060 moderate_monitor VIGILAR (eval=%)', v_eval_erlo_warf;
  END IF;
END $search_checks_post_ch71$;

RESET ROLE;

-- 7s. Approve CH-76 (#1473) as service_role inside rollback-only test transaction and verify exact 8 approved
--     (1 pre-existing DRG-N-ACETILCISTEINA + 7 new numeric-dose [3 Goodman + 3 FDA label + 1 DailyMed];
--     excluding 5 NULL-dosing blocked rows), plus search visibility, zero leak of blocked CH-76 monographs,
--     and live environmental toxicology Guardia alerts across all 6 #1431 action labels
--     (Deferasirox x Hidroxido Al/Mg [NO DAR], Deferasirox x Teofilina [EVITAR],
--     Deferoxamina x Deferasirox [NO SIRVE], Deferasirox x Repaglinida [AJUSTAR DOSIS],
--     Deferiprona x Hidroxido Al/Mg [SEPARAR HORARIOS], Deferasirox x Midazolam [VIGILAR]).
DO $approve_ch76$
DECLARE
  v_r76 jsonb;
  v_published_total int;
  v_no_dosing_published int;
  v_stubs_published int;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  v_r76 := public.approve_vademecum_publication('CH-76', 'approved_published', 'CI contract test CH-76', NULL);

  IF (v_r76 -> 'updated_counts' ->> 'families')::int <> 3
     OR (v_r76 -> 'updated_counts' ->> 'active_ingredients')::int <> 8
     OR (v_r76 -> 'updated_counts' ->> 'interactions')::int <> 34
     OR (v_r76 -> 'updated_counts' ->> 'patient_context_rules')::int <> 18
     OR (v_r76 -> 'updated_counts' ->> 'adverse_reactions')::int <> 16
     OR (v_r76 -> 'updated_counts' ->> 'therapeutic_alternatives')::int <> 10
  THEN
    RAISE EXCEPTION 'FAIL: CH-76 unexpected approval counts: %', v_r76;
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

  IF v_published_total <> 674 OR v_no_dosing_published <> 0 OR v_stubs_published <> 0 THEN
    RAISE EXCEPTION 'FAIL: CH-76 post-approval invariant violated total=%, no_dosing=%, stubs=%',
      v_published_total, v_no_dosing_published, v_stubs_published;
  END IF;

  IF (
    SELECT count(*)
    FROM public.vademecum_active_ingredients
    WHERE primary_chapter_id = 'CH-76'
      AND publication_status = 'pending_clinical_approval'
      AND guardia_adult_dosing IS NULL
  ) <> 5 THEN
    RAISE EXCEPTION 'FAIL: 5 CH-76 blocked drugs must remain pending with NULL dosing';
  END IF;
END $approve_ch76$;

SET LOCAL ROLE authenticated;

DO $search_checks_post_ch76$
DECLARE
  v_pen_n int;
  v_tri_n int;
  v_dfo_n int;
  v_edta_n int;
  v_dfx_n int;
  v_dfp_n int;
  v_bal_n int;
  v_ch76_blocked_leak int;
  v_eval_dfx_antac jsonb;
  v_eval_dfx_teo jsonb;
  v_eval_dfo_dfx jsonb;
  v_eval_dfx_repa jsonb;
  v_eval_dfp_antac jsonb;
  v_eval_dfx_mida jsonb;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000099"}',
    true
  );

  SELECT count(*) INTO v_pen_n
  FROM public.search_vademecum_ingredients('penicilamina', 10, false)
  WHERE id = 'DRG-PENICILAMINA' AND dosing_source = 'Goodman 14e';

  SELECT count(*) INTO v_tri_n
  FROM public.search_vademecum_ingredients('trientina', 10, false)
  WHERE id = 'DRG-TRIENTINA' AND dosing_source = 'Goodman 14e';

  SELECT count(*) INTO v_dfo_n
  FROM public.search_vademecum_ingredients('deferoxamina', 10, false)
  WHERE id = 'DRG-DEFEROXAMINA' AND dosing_source = 'Goodman 14e';

  SELECT count(*) INTO v_edta_n
  FROM public.search_vademecum_ingredients('edetato', 10, false)
  WHERE id = 'DRG-EDETATO-CALCIO-DISODICO' AND dosing_source = 'FDA label';

  SELECT count(*) INTO v_dfx_n
  FROM public.search_vademecum_ingredients('deferasirox', 10, false)
  WHERE id = 'DRG-DEFERASIROX' AND dosing_source = 'FDA label';

  SELECT count(*) INTO v_dfp_n
  FROM public.search_vademecum_ingredients('deferiprona', 10, false)
  WHERE id = 'DRG-DEFERIPRONA' AND dosing_source = 'FDA label';

  SELECT count(*) INTO v_bal_n
  FROM public.search_vademecum_ingredients('dimercaprol', 10, false)
  WHERE id = 'DRG-DIMERCAPROL' AND dosing_source = 'DailyMed';

  SELECT count(*) INTO v_ch76_blocked_leak
  FROM (
    SELECT * FROM public.search_vademecum_ingredients('succimero', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('dmps', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('edetato', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('acetilpenicilamina', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('oltipraz', 20, false)
  ) s
  WHERE s.id IN ('DRG-SUCCIMERO', 'DRG-DMPS', 'DRG-EDETATO-DISODICO', 'DRG-N-ACETILPENICILAMINA', 'DRG-OLTIPRAZ')
     OR NULLIF(btrim(s.guardia_adult_dosing), '') IS NULL
     OR s.publication_status <> 'approved_published';

  IF v_pen_n <> 1 OR v_tri_n <> 1 OR v_dfo_n <> 1 OR v_edta_n <> 1 OR v_dfx_n <> 1 OR v_dfp_n <> 1 OR v_bal_n <> 1 OR v_ch76_blocked_leak <> 0 THEN
    RAISE EXCEPTION 'FAIL: post-CH-76 search check failed pen=%, tri=%, dfo=%, edta=%, dfx=%, dfp=%, bal=%, blocked_leak=%',
      v_pen_n, v_tri_n, v_dfo_n, v_edta_n, v_dfx_n, v_dfp_n, v_bal_n, v_ch76_blocked_leak;
  END IF;

  v_eval_dfx_antac := public.evaluate_treatment_guardia(
    '["DRG-DEFERASIROX"]'::jsonb,
    '["DRG-HIDROXIDO-AL-MG"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_dfx_antac -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH76-019'
      AND i ->> 'severity_tier' = 'contraindicated'
  ) THEN
    RAISE EXCEPTION 'FAIL: Deferasirox + Hidroxido Al/Mg must trigger INT-CH76-019 contraindicated (eval=%)', v_eval_dfx_antac;
  END IF;

  v_eval_dfx_teo := public.evaluate_treatment_guardia(
    '["DRG-DEFERASIROX"]'::jsonb,
    '["DRG-TEOFILINA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_dfx_teo -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH76-021'
      AND i ->> 'severity_tier' = 'major_action_required'
  ) THEN
    RAISE EXCEPTION 'FAIL: Deferasirox + Teofilina must trigger INT-CH76-021 major_action_required (eval=%)', v_eval_dfx_teo;
  END IF;

  v_eval_dfo_dfx := public.evaluate_treatment_guardia(
    '["DRG-DEFEROXAMINA"]'::jsonb,
    '["DRG-DEFERASIROX"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_dfo_dfx -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH76-016'
      AND i ->> 'severity_tier' = 'major_action_required'
  ) THEN
    RAISE EXCEPTION 'FAIL: Deferoxamina + Deferasirox must trigger INT-CH76-016 major_action_required (eval=%)', v_eval_dfo_dfx;
  END IF;

  v_eval_dfx_repa := public.evaluate_treatment_guardia(
    '["DRG-DEFERASIROX"]'::jsonb,
    '["DRG-REPAGLINIDA"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_dfx_repa -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH76-022'
      AND i ->> 'severity_tier' = 'major_action_required'
  ) THEN
    RAISE EXCEPTION 'FAIL: Deferasirox + Repaglinida must trigger INT-CH76-022 major_action_required (eval=%)', v_eval_dfx_repa;
  END IF;

  v_eval_dfp_antac := public.evaluate_treatment_guardia(
    '["DRG-DEFERIPRONA"]'::jsonb,
    '["DRG-HIDROXIDO-AL-MG"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_dfp_antac -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH76-029'
      AND i ->> 'severity_tier' = 'moderate_monitor'
  ) THEN
    RAISE EXCEPTION 'FAIL: Deferiprona + Hidroxido Al/Mg must trigger INT-CH76-029 moderate_monitor (eval=%)', v_eval_dfp_antac;
  END IF;

  v_eval_dfx_mida := public.evaluate_treatment_guardia(
    '["DRG-DEFERASIROX"]'::jsonb,
    '["DRG-MIDAZOLAM"]'::jsonb,
    '{}'::jsonb,
    false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_eval_dfx_mida -> 'interactions', '[]'::jsonb)) i
    WHERE i ->> 'interaction_id' = 'INT-CH76-026'
      AND i ->> 'severity_tier' = 'moderate_monitor'
  ) THEN
    RAISE EXCEPTION 'FAIL: Deferasirox + Midazolam must trigger INT-CH76-026 moderate_monitor (eval=%)', v_eval_dfx_mida;
  END IF;
END $search_checks_post_ch76$;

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

SELECT 'PASS: vademecum PR1 + #1330 + CH-14 (#1352) + CH-18 (#1360) + CH-44 (#1356) + CH-59 (#1358) + CH-60 (#1359) + CH-50 (#1354) + CH-53 (#1357) + CH-29 (#1355) + CH-25 (#1379) + CH-22 (#1378) + CH-43 (#1380) + CH-51 (#1333) + CH-71 (#1468) + CH-72 (#1470) + CH-73 (#1469) + CH-74 (#1471) + CH-75 (#1472) + CH-76 (#1473) seed & PK engine counts (942 entries: 940 validated_monograph + 2 interaction_trigger; 299 approved / 643 pending [473 dose-completed pending approval + 170 blocked; 0 CH-14/CH-18/CH-22/CH-25/CH-29/CH-43/CH-44/CH-51/CH-53/CH-59/CH-60/CH-50/CH-71/CH-72/CH-73/CH-74/CH-75/CH-76 new rows published]; 774 nonblank dosing / 166 NULL + 2 triggers; 0 pending review; 0 stubs), dosing_source (459 Goodman + 302 FDA + 9 DailyMed + 4 ANVISA bula + 168 NULL), CH-71 oncologic kinase inhibitors & small-molecule targeted pathways (EGFR/HER2, ALK/ROS1/TRK, FGFR/MET/RET/KIT, Hedgehog, RAS/RAF/MEK, CDK4/6, BCR-ABL, BTK, JAK, VEGFR, PI3K/mTOR, proteasome, IMiDs, PARP, epigenetic, 6 #1431 action labels & 6 blocked NULL), CH-72 oncologic mAbs/checkpoint/ADCs/CAR-T/asparaginases (6 #1431 action labels & 14 blocked NULL), CH-73 SERM/SERD/IA/GnRH/Antiandrogenos-AR/Abiraterona/#1431 action labels/5 blocked NULL, CH-74 ocular pharmacology (prostaglandins, CAI, ROCK, ocular BB/alpha/antimuscarinics/steroids/NSAIDs, anti-VEGF, photodynamic, 6 #1431 action labels & 6 blocked NULL), CH-75 Retinoides/MTX dermatologico/Topicos absorcion sistemica/6 action labels/32 blocked NULL, CH-76 toxicologia ambiental/quelantes (CaNa2EDTA, BAL, Penicilamina, Trientina, Deferoxamina, Deferasirox, Deferiprona, NAC intacta, 6 #1431 action labels & 5 blocked NULL), PK families & triggers verified' AS result;

ROLLBACK;
