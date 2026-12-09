-- Disposable local DB ONLY (QA2 C15 vademecum seed + dosing guard contract).
-- Verifies that:
--   1. The seed migrations load 78 chapters (6 completed_validated: APP-02, CH-30,
--      CH-36, CH-42, CH-57, CH-58) and 247 active ingredients (152 validated, 91 cross-ref
--      stubs, 4 extracted_pending_review) with 0 rows published
--      (publication_status = 'pending_clinical_approval').
--   2. Upgraded CH-58 stubs (DRG-AMPICILINA, DRG-PENICILINA-G, FAM-BETALACTAMICOS) and
--      CH-57 stubs (DRG-COTRIMOXAZOL, DRG-CIPROFLOXACINA, DRG-METRONIDAZOL)
--      replace placeholder cross-reference text cleanly on conflict.
--   3. approve_vademecum_publication() rejects non-admin authenticated callers (42501)
--      and is not executable by anon.
--   4. Approving CH-30, CH-36, and CH-42 publishes EXACTLY 87 monographs
--      (21 + 33 + 33), excluding the 3 validated CH-36 rows without adult dosing,
--      all unapproved CH-58/CH-57 rows, all 91 stubs, all 4 pending extractions, and APP-02.
--   5. Approving CH-58 publishes EXACTLY 23 monographs with adult dosing (total 110),
--      and approving CH-57 publishes EXACTLY 9 monographs with adult dosing (total 119),
--      excluding all null-dosing monographs (e.g. amoxicilina/clavulanato, norfloxacina,
--      delafloxacina) and all 91 stubs (including tinidazol).
--   6. Authenticated search_vademecum_ingredients(..., p_include_unapproved => false)
--      keeps unapproved monographs hidden before approval and returns ciprofloxacina,
--      levofloxacina, metronidazol and cotrimoxazol only after CH-57 approval.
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
  v_chapters_published int;
  v_ing_total int;
  v_ing_val int;
  v_ing_with_dosing int;
  v_ing_no_dosing int;
  v_ing_stubs int;
  v_ing_pending int;
  v_ing_published int;
  v_stale_stub_count int;
  v_fn regprocedure := 'public.approve_vademecum_publication(text,text,text,uuid)'::regprocedure;
BEGIN
  IF has_function_privilege('anon', v_fn, 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: anon must not have EXECUTE on approve_vademecum_publication';
  END IF;

  SELECT
    count(*),
    count(*) FILTER (WHERE status = 'completed_validated'),
    count(*) FILTER (WHERE publication_status = 'approved_published')
  INTO v_chapters_total, v_chapters_completed, v_chapters_published
  FROM public.vademecum_chapters;

  IF v_chapters_total <> 78 OR v_chapters_completed <> 6 OR v_chapters_published <> 0 THEN
    RAISE EXCEPTION 'FAIL: unexpected chapter counts total=%, completed=%, published=%',
      v_chapters_total, v_chapters_completed, v_chapters_published;
  END IF;

  SELECT
    count(*),
    count(*) FILTER (WHERE monograph_status = 'validated_monograph' AND validation_status = 'validated'),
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
    count(*) FILTER (WHERE monograph_status = 'stub_from_cross_reference' AND validation_status = 'cross_ref_stub'),
    count(*) FILTER (WHERE monograph_status = 'validated_monograph' AND validation_status = 'extracted_pending_review'),
    count(*) FILTER (WHERE publication_status = 'approved_published')
  INTO v_ing_total, v_ing_val, v_ing_with_dosing, v_ing_no_dosing, v_ing_stubs, v_ing_pending, v_ing_published
  FROM public.vademecum_active_ingredients;

  IF v_ing_total <> 247
     OR v_ing_val <> 152
     OR v_ing_with_dosing <> 119
     OR v_ing_no_dosing <> 33
     OR v_ing_stubs <> 91
     OR v_ing_pending <> 4
     OR v_ing_published <> 0
  THEN
    RAISE EXCEPTION 'FAIL: unexpected ingredient counts total=%, val=%, with_dosing=%, no_dosing=%, stubs=%, pending=%, published=%',
      v_ing_total, v_ing_val, v_ing_with_dosing, v_ing_no_dosing, v_ing_stubs, v_ing_pending, v_ing_published;
  END IF;

  SELECT count(*) INTO v_stale_stub_count
  FROM public.vademecum_active_ingredients
  WHERE id IN ('DRG-AMPICILINA', 'DRG-PENICILINA-G', 'DRG-COTRIMOXAZOL', 'DRG-CIPROFLOXACINA', 'DRG-METRONIDAZOL')
    AND (
      monograph_status <> 'validated_monograph'
      OR validation_status <> 'validated'
      OR source_pages LIKE '%Pendiente%'
      OR source_pages LIKE '%Referencia cruzada%'
      OR EXISTS (
        SELECT 1 FROM unnest(guardia_clinical_indications) g WHERE g LIKE '%Pendiente%'
      )
    );

  IF v_stale_stub_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: upgraded CH-57/CH-58 stubs retained placeholder fields (count=%)', v_stale_stub_count;
  END IF;
END $seed_counts$;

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
  IF (v_r36 -> 'updated_counts' ->> 'active_ingredients')::int <> 33 THEN
    RAISE EXCEPTION 'FAIL: CH-36 expected 33 published ingredients (excluding 3 without adult dosing), got %', v_r36;
  END IF;
  IF (v_r42 -> 'updated_counts' ->> 'active_ingredients')::int <> 33 THEN
    RAISE EXCEPTION 'FAIL: CH-42 expected 33 published ingredients, got %', v_r42;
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

  IF v_published_total <> 87
     OR v_no_dosing_published <> 0
     OR v_stubs_published <> 0
     OR v_pending_published <> 0
     OR v_ch58_published <> 0
     OR v_app02_interactions_published <> 0
  THEN
    RAISE EXCEPTION 'FAIL: post-approval invariant violated total=%, no_dosing=%, stubs=%, pending=%, ch58=%, app02=%',
      v_published_total, v_no_dosing_published, v_stubs_published, v_pending_published, v_ch58_published, v_app02_interactions_published;
  END IF;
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

-- 5. Approve CH-58 as service_role and verify exact 23 published (excluding 22 without adult dosing + all stubs).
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
     OR (v_r58 -> 'updated_counts' ->> 'active_ingredients')::int <> 23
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

  IF v_published_total <> 110 OR v_no_dosing_published <> 0 OR v_stubs_published <> 0 THEN
    RAISE EXCEPTION 'FAIL: CH-58 post-approval invariant violated total=%, no_dosing=%, stubs=%',
      v_published_total, v_no_dosing_published, v_stubs_published;
  END IF;
END $approve_ch58$;

-- 6. Approve CH-57 as service_role and verify exact 9 published (excluding 8 without adult dosing + all stubs).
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
     OR (v_r57 -> 'updated_counts' ->> 'active_ingredients')::int <> 9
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

  IF v_published_total <> 119 OR v_no_dosing_published <> 0 OR v_stubs_published <> 0 THEN
    RAISE EXCEPTION 'FAIL: CH-57 post-approval invariant violated total=%, no_dosing=%, stubs=%',
      v_published_total, v_no_dosing_published, v_stubs_published;
  END IF;
END $approve_ch57$;

-- 7. Verify authenticated search returns amoxicilina, ampicilina, ciprofloxacina, levofloxacina,
-- metronidazol and cotrimoxazol after CH-58/CH-57 approvals while excluding null-dosing & stub rows.
SET LOCAL ROLE authenticated;

DO $search_checks_post_ch57$
DECLARE
  v_amox_n int;
  v_amp_n int;
  v_cipro_n int;
  v_levo_n int;
  v_metro_n int;
  v_cotri_n int;
  v_null_dosing_leak int;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000099"}',
    true
  );

  SELECT count(*) INTO v_amox_n
  FROM public.search_vademecum_ingredients('amoxicilina', 10, false)
  WHERE id = 'DRG-AMOXICILINA';

  SELECT count(*) INTO v_amp_n
  FROM public.search_vademecum_ingredients('ampicilina', 10, false)
  WHERE id = 'DRG-AMPICILINA';

  SELECT count(*) INTO v_cipro_n
  FROM public.search_vademecum_ingredients('ciprofloxacina', 10, false)
  WHERE id = 'DRG-CIPROFLOXACINA';

  SELECT count(*) INTO v_levo_n
  FROM public.search_vademecum_ingredients('levofloxacina', 10, false)
  WHERE id = 'DRG-LEVOFLOXACINA';

  SELECT count(*) INTO v_metro_n
  FROM public.search_vademecum_ingredients('metronidazol', 10, false)
  WHERE id = 'DRG-METRONIDAZOL';

  SELECT count(*) INTO v_cotri_n
  FROM public.search_vademecum_ingredients('cotrimoxazol', 10, false)
  WHERE id = 'DRG-COTRIMOXAZOL';

  SELECT count(*) INTO v_null_dosing_leak
  FROM (
    SELECT * FROM public.search_vademecum_ingredients('amoxicilina', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('norfloxacina', 20, false)
    UNION ALL
    SELECT * FROM public.search_vademecum_ingredients('tinidazol', 20, false)
  ) s
  WHERE s.id IN ('DRG-AMOXICILINA-CLAVULANATO', 'DRG-NORFLOXACINA', 'DRG-TINIDAZOL')
     OR NULLIF(btrim(s.guardia_adult_dosing), '') IS NULL
     OR s.publication_status <> 'approved_published';

  IF v_amox_n <> 1 OR v_amp_n <> 1 OR v_cipro_n <> 1 OR v_levo_n <> 1 OR v_metro_n <> 1 OR v_cotri_n <> 1 OR v_null_dosing_leak <> 0 THEN
    RAISE EXCEPTION 'FAIL: post-CH57 search check failed amox=%, amp=%, cipro=%, levo=%, metro=%, cotri=%, leak=%',
      v_amox_n, v_amp_n, v_cipro_n, v_levo_n, v_metro_n, v_cotri_n, v_null_dosing_leak;
  END IF;
END $search_checks_post_ch57$;

RESET ROLE;

SELECT 'PASS: vademecum seed counts, CH-58/CH-57 dosing guards (87+23+9=119), fail-closed auth, and search visibility verified' AS result;

ROLLBACK;
