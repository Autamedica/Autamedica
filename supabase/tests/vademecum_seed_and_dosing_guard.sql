-- Disposable local DB ONLY (QA2 C15 vademecum seed + dosing guard contract).
-- Verifies that:
--   1. The seed migration loads 78 chapters and 183 active ingredients
--      (90 validated, 89 cross-ref stubs, 4 extracted_pending_review) with
--      0 rows published (publication_status = 'pending_clinical_approval').
--   2. approve_vademecum_publication() rejects non-admin authenticated callers (42501)
--      and is not executable by anon.
--   3. Approving CH-30, CH-36, and CH-42 publishes EXACTLY 87 monographs
--      (21 + 33 + 33), excluding the 3 validated CH-36 rows without adult dosing
--      (DRG-BETRIXABAN, DRG-CIRAPARANTAG, DRG-TICLOPIDINA), all 89 stubs,
--      all 4 pending extractions, and APP-02 (46 interactions).
--   4. Authenticated search_vademecum_ingredients(..., p_include_unapproved => false)
--      returns enalapril, ibuprofeno, and paracetamol, while hiding DRG-BETRIXABAN,
--      DRG-AMPICILINA (stub), and DRG-CARVEDILOL (pending extraction).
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
  v_ing_val90 int;
  v_ing_val87 int;
  v_ing_no_dosing int;
  v_ing_stubs int;
  v_ing_pending int;
  v_ing_published int;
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

  IF v_chapters_total <> 78 OR v_chapters_completed <> 4 OR v_chapters_published <> 0 THEN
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
  INTO v_ing_total, v_ing_val90, v_ing_val87, v_ing_no_dosing, v_ing_stubs, v_ing_pending, v_ing_published
  FROM public.vademecum_active_ingredients;

  IF v_ing_total <> 183
     OR v_ing_val90 <> 90
     OR v_ing_val87 <> 87
     OR v_ing_no_dosing <> 3
     OR v_ing_stubs <> 89
     OR v_ing_pending <> 4
     OR v_ing_published <> 0
  THEN
    RAISE EXCEPTION 'FAIL: unexpected ingredient counts total=%, val90=%, val87=%, no_dosing=%, stubs=%, pending=%, published=%',
      v_ing_total, v_ing_val90, v_ing_val87, v_ing_no_dosing, v_ing_stubs, v_ing_pending, v_ing_published;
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

-- 3. Approve CH-30, CH-36, CH-42 as service_role and verify exact 87 published.
DO $approve_87$
DECLARE
  v_r30 jsonb;
  v_r36 jsonb;
  v_r42 jsonb;
  v_published_total int;
  v_no_dosing_published int;
  v_stubs_published int;
  v_pending_published int;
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
  WHERE id IN ('DRG-BETRIXABAN', 'DRG-CIRAPARANTAG', 'DRG-TICLOPIDINA')
    AND publication_status = 'approved_published';

  SELECT count(*) INTO v_stubs_published
  FROM public.vademecum_active_ingredients
  WHERE monograph_status = 'stub_from_cross_reference'
    AND publication_status = 'approved_published';

  SELECT count(*) INTO v_pending_published
  FROM public.vademecum_active_ingredients
  WHERE validation_status = 'extracted_pending_review'
    AND publication_status = 'approved_published';

  SELECT count(*) INTO v_app02_interactions_published
  FROM public.vademecum_drug_interactions
  WHERE source_chapter_id = 'APP-02'
    AND publication_status = 'approved_published';

  IF v_published_total <> 87
     OR v_no_dosing_published <> 0
     OR v_stubs_published <> 0
     OR v_pending_published <> 0
     OR v_app02_interactions_published <> 0
  THEN
    RAISE EXCEPTION 'FAIL: post-approval invariant violated total=%, no_dosing=%, stubs=%, pending=%, app02=%',
      v_published_total, v_no_dosing_published, v_stubs_published, v_pending_published, v_app02_interactions_published;
  END IF;
END $approve_87$;

-- 4. Verify authenticated search_vademecum_ingredients(..., p_include_unapproved => false).
SET LOCAL ROLE authenticated;

DO $search_checks$
DECLARE
  v_enalapril_n int;
  v_ibuprofeno_n int;
  v_paracetamol_n int;
  v_betrixaban_n int;
  v_stub_n int;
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

  SELECT count(*) INTO v_stub_n
  FROM public.search_vademecum_ingredients('ampicilina', 10, false)
  WHERE id = 'DRG-AMPICILINA'
     OR publication_status <> 'approved_published';

  SELECT count(*) INTO v_pending_n
  FROM public.search_vademecum_ingredients('carvedilol', 10, false)
  WHERE id = 'DRG-CARVEDILOL'
     OR publication_status <> 'approved_published';

  IF v_enalapril_n <> 1 OR v_ibuprofeno_n <> 1 OR v_paracetamol_n <> 1 THEN
    RAISE EXCEPTION 'FAIL: expected approved search matches enalapril=%, ibuprofeno=%, paracetamol=%',
      v_enalapril_n, v_ibuprofeno_n, v_paracetamol_n;
  END IF;

  IF v_betrixaban_n <> 0 OR v_stub_n <> 0 OR v_pending_n <> 0 THEN
    RAISE EXCEPTION 'FAIL: unapproved monographs leaked into search betrixaban=%, stub=%, pending=%',
      v_betrixaban_n, v_stub_n, v_pending_n;
  END IF;
END $search_checks$;

RESET ROLE;

SELECT 'PASS: vademecum seed counts, 87-only dosing guard, fail-closed auth, and search visibility verified' AS result;

ROLLBACK;
