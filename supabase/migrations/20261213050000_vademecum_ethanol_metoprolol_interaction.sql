-- ============================================================================
-- Migration: 20261213050000_vademecum_ethanol_metoprolol_interaction.sql
-- Purpose (Issue #1045):
--   1) Improve public._vademecum_norm(text) to fold [-_/]+ into spaces before
--      collapsing whitespace while preserving diacritic folding across ES/PT/EN.
--   2) Canonicalize ES/PT/EN synonyms on the single DRG-ETANOL trigger row
--      ('Etanol', 'Alcohol etílico', 'Ethanol', 'Álcool etílico',
--       'Alcool etilico', 'Alcohol etilico', 'Ethyl alcohol', 'Alcohol', 'Álcool')
--      without creating duplicate entries or changing cohort counts.
--   3) Idempotently upsert canonical interaction INT-CH27-ETANOL-METOPROLOL
--      pairing DRG-ETANOL x DRG-METOPROLOL with severity_tier = 'moderate_monitor'
--      and clinically reviewed mechanism/recommendation (symmetric lookup).
--   4) Add read-only SECURITY INVOKER RPCs resolve_vademecum_substance and
--      search_vademecum_interaction_substances that include published
--      interaction_trigger rows alongside validated_monograph drugs, while
--      preserving search_vademecum_ingredients(text, int, boolean) prescribable
--      filtering unchanged.
-- ============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- 1) Normalize separators (hyphens, underscores, slashes) uniformly with diacritics.
CREATE OR REPLACE FUNCTION public._vademecum_norm(p_text text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
    SELECT pg_catalog.btrim(
        pg_catalog.regexp_replace(
            pg_catalog.regexp_replace(
                pg_catalog.translate(
                    pg_catalog.lower(COALESCE(p_text, '')),
                    'áéíóúüñàãõâêôç',
                    'aeiouunaaoaeoc'
                ),
                '[-_/]+',
                ' ',
                'g'
            ),
            '\s+',
            ' ',
            'g'
        )
    );
$$;

-- Fix PostgreSQL POSIX word boundary (\y instead of \b backspace) so free-text
-- strength suffixes such as 'Metoprolol 50 mg' strip cleanly during lookup.
CREATE OR REPLACE FUNCTION public._vademecum_strip_dosage(p_raw_name text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
    SELECT public._vademecum_norm(
        pg_catalog.regexp_replace(
            pg_catalog.regexp_replace(
                COALESCE(p_raw_name, ''),
                '\([^)]*\)',
                ' ',
                'g'
            ),
            '\s+\d+([.,/]\d+)*\s*((mg|mcg|ug|µg|g|kg|ml|l|ui|iu|meq|mmol|comprimidos?|capsulas?|ampollas?|sobres?|aerosol|gotas?|jeringas?)\y|%).*$',
            '',
            'i'
        )
    );
$$;

-- 2) Canonicalize ES/PT/EN synonyms on the single canonical DRG-ETANOL trigger entry.
UPDATE public.vademecum_active_ingredients
SET
    inn_es = 'Etanol',
    inn_en = 'Ethanol',
    dcb_pt = 'Álcool etílico',
    synonyms = ARRAY[
        'Etanol',
        'Alcohol etílico',
        'Ethanol',
        'Álcool etílico',
        'Alcool etilico',
        'Alcohol etilico',
        'Ethyl alcohol',
        'Alcohol',
        'Álcool'
    ]::text[],
    monograph_status = 'interaction_trigger',
    validation_status = 'validated',
    publication_status = 'approved_published',
    guardia_adult_dosing = NULL,
    dosing_source = NULL,
    curated_by = COALESCE(NULLIF(pg_catalog.btrim(curated_by), ''), 'Eduardo Marques'),
    approved_at = COALESCE(approved_at, now()),
    content_hash = 'drg-etanol-canonical-v2',
    updated_at = now()
WHERE id = 'DRG-ETANOL';

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.vademecum_active_ingredients WHERE id = 'DRG-ETANOL') THEN
        RAISE EXCEPTION 'canonical_ethanol_missing: expected DRG-ETANOL seed row';
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM public.vademecum_active_ingredients
        WHERE id = 'DRG-METOPROLOL'
          AND publication_status = 'approved_published'
    ) THEN
        RAISE EXCEPTION 'metoprolol_not_published: expected DRG-METOPROLOL to be approved_published';
    END IF;
END $$;

-- 3) Idempotent canonical interaction DRG-ETANOL x DRG-METOPROLOL (CH-27).
-- Note: target_chapter 'CH-27' preserves APP-02 guard invariant in vademecum_seed_and_dosing_guard.sql.
INSERT INTO public.vademecum_drug_interactions (
    id,
    source_chapter_id,
    source_pages,
    source_section,
    drug_a_id,
    target_type,
    target_drug_id,
    target_family_id,
    interaction_type,
    severity_tier,
    clinical_consequence,
    onset_window,
    action_now,
    monitoring_required,
    patient_risk_modifiers,
    mechanism,
    aucr_or_magnitude,
    evidence_level,
    justified_alternatives,
    bibliographic_ref,
    validation_status,
    publication_status,
    approved_at,
    approval_notes,
    content_hash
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
    ARRAY[
        'Adulto mayor',
        'Consumo agudo o crónico de alcohol',
        'Depleción de volumen o antihipertensivos/diuréticos concomitantes',
        'Hepatopatía crónica'
    ]::text[],
    'Efecto vasodilatador e hipotensor aditivo del etanol combinado con el bloqueo beta-1 adrenérgico y atenuación de la taquicardia compensadora por metoprolol, además de posible modulación hepática del aclaramiento.',
    NULL,
    'clinical',
    '[]'::jsonb,
    'Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed., Cap. 27 (Etanol), pp. 961-983; Cap. 14 / Cap. 33 (Metoprolol); fichas técnicas ANMAT/FDA de metoprolol.',
    'validated',
    'approved_published',
    now(),
    'Relación canónica simétrica etanol x metoprolol publicada para alerta clínica (#1045).',
    'int-ch27-etanol-metoprolol-v1'
)
ON CONFLICT (id) DO UPDATE SET
    source_chapter_id = EXCLUDED.source_chapter_id,
    source_pages = EXCLUDED.source_pages,
    source_section = EXCLUDED.source_section,
    drug_a_id = EXCLUDED.drug_a_id,
    target_type = EXCLUDED.target_type,
    target_drug_id = EXCLUDED.target_drug_id,
    target_family_id = EXCLUDED.target_family_id,
    interaction_type = EXCLUDED.interaction_type,
    severity_tier = EXCLUDED.severity_tier,
    clinical_consequence = EXCLUDED.clinical_consequence,
    onset_window = EXCLUDED.onset_window,
    action_now = EXCLUDED.action_now,
    monitoring_required = EXCLUDED.monitoring_required,
    patient_risk_modifiers = EXCLUDED.patient_risk_modifiers,
    mechanism = EXCLUDED.mechanism,
    aucr_or_magnitude = EXCLUDED.aucr_or_magnitude,
    evidence_level = EXCLUDED.evidence_level,
    justified_alternatives = EXCLUDED.justified_alternatives,
    bibliographic_ref = EXCLUDED.bibliographic_ref,
    validation_status = 'validated',
    publication_status = 'approved_published',
    approved_at = COALESCE(public.vademecum_drug_interactions.approved_at, EXCLUDED.approved_at),
    approval_notes = EXCLUDED.approval_notes,
    content_hash = EXCLUDED.content_hash,
    updated_at = now();

-- 4) Read-only interaction substance resolver & searcher (includes interaction_trigger rows
--    while keeping search_vademecum_ingredients strictly limited to prescribable drugs).
CREATE OR REPLACE FUNCTION public.resolve_vademecum_substance(p_query text)
RETURNS TABLE (
    id                 text,
    inn_es             text,
    inn_en             text,
    dcb_pt             text,
    synonyms           text[],
    family_id          text,
    monograph_status   text,
    publication_status text,
    prescribable       boolean,
    resolution_state   text
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_res record;
BEGIN
    IF pg_catalog.btrim(COALESCE(p_query, '')) = '' THEN
        RETURN;
    END IF;

    SELECT * INTO v_res
    FROM public._vademecum_resolve_single_token(NULL, p_query, false)
    LIMIT 1;

    IF v_res.matched_id IS NULL THEN
        RETURN;
    END IF;

    RETURN QUERY
    SELECT
        ing.id,
        ing.inn_es,
        ing.inn_en,
        ing.dcb_pt,
        ing.synonyms,
        ing.family_id,
        ing.monograph_status,
        ing.publication_status,
        (ing.monograph_status = 'validated_monograph')::boolean AS prescribable,
        v_res.resolution_state
    FROM public.vademecum_active_ingredients ing
    WHERE ing.id = v_res.matched_id
      AND public._vademecum_row_visible(ing.publication_status, false)
      AND ing.monograph_status IN ('validated_monograph', 'interaction_trigger');
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_vademecum_substance(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resolve_vademecum_substance(text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.search_vademecum_interaction_substances(
    search_query text,
    max_results  integer DEFAULT 20
)
RETURNS SETOF public.vademecum_active_ingredients
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_clean text := pg_catalog.btrim(COALESCE(search_query, ''));
    v_raw_norm text := public._vademecum_norm(v_clean);
    v_base_norm text := public._vademecum_strip_dosage(v_clean);
    v_limit int := LEAST(GREATEST(COALESCE(max_results, 20), 1), 100);
BEGIN
    IF v_clean = '' OR (v_base_norm = '' AND v_raw_norm = '') THEN
        RETURN;
    END IF;

    RETURN QUERY
    SELECT ing.*
    FROM public.vademecum_active_ingredients ing
    WHERE public._vademecum_row_visible(ing.publication_status, false)
      AND ing.monograph_status IN ('validated_monograph', 'interaction_trigger')
      AND (
          upper(ing.id) = upper(v_clean)
          OR upper(COALESCE(ing.atc_code, '')) = upper(v_clean)
          OR public._vademecum_norm(ing.inn_es) LIKE '%' || COALESCE(NULLIF(v_base_norm, ''), v_raw_norm) || '%'
          OR public._vademecum_norm(ing.inn_en) LIKE '%' || COALESCE(NULLIF(v_base_norm, ''), v_raw_norm) || '%'
          OR public._vademecum_norm(COALESCE(ing.dcb_pt, '')) LIKE '%' || COALESCE(NULLIF(v_base_norm, ''), v_raw_norm) || '%'
          OR EXISTS (
              SELECT 1
              FROM unnest(ing.synonyms) s
              WHERE public._vademecum_norm(s) LIKE '%' || COALESCE(NULLIF(v_base_norm, ''), v_raw_norm) || '%'
          )
      )
    ORDER BY
        (
            public._vademecum_norm(ing.inn_es) IN (v_raw_norm, v_base_norm)
            OR public._vademecum_norm(ing.inn_en) IN (v_raw_norm, v_base_norm)
            OR public._vademecum_norm(COALESCE(ing.dcb_pt, '')) IN (v_raw_norm, v_base_norm)
            OR EXISTS (
                SELECT 1
                FROM unnest(ing.synonyms) s
                WHERE public._vademecum_norm(s) IN (v_raw_norm, v_base_norm)
            )
        ) DESC,
        (ing.monograph_status = 'validated_monograph') DESC,
        ing.inn_es ASC
    LIMIT v_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.search_vademecum_interaction_substances(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_vademecum_interaction_substances(text, integer) TO authenticated, service_role;

COMMIT;
