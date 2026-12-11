-- ============================================================================
-- Migration: 20261210150000_vademecum_publicacion.sql
-- Purpose: publish and approve the curated cohort with numeric adult dosing.
--   * validated monographs with an actual numeric adult dose -> 'approved_published'
--   * validated child rows linked only to that approved cohort receive the same status
--   * the existing clinical API exposes approved rows to prescribing doctors
-- NOT published: validated monographs without a numeric adult dose (includes the 3 appendix-only:
-- pridopidina, dasabuvir, telaprevir), plus 4 extracted_pending_review monographs,
-- chapters, presentations,
-- patient FAQ rows (each batch is published separately, later).
-- RPC bodies are generated from 20261202153500 by scripts/build_publicacion_migration.py.
-- ============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

-- 1) Curator credit (data of the state; the app builds the seal from it, not fixed text).
ALTER TABLE public.vademecum_active_ingredients
    ADD COLUMN IF NOT EXISTS curated_by text;

COMMENT ON COLUMN public.vademecum_active_ingredients.curated_by IS
    'Curator credited for the publication cohort; approved_published is the approval state. No license number is stored.';

-- 2) Keep the existing publication status set; no pending-validation state is introduced.
DO $$
DECLARE
    tbl text;
    con record;
    tbls text[] := ARRAY[
        'vademecum_chapters',
        'vademecum_drug_families',
        'vademecum_active_ingredients',
        'vademecum_drug_interactions',
        'vademecum_patient_context_rules',
        'vademecum_adverse_reactions',
        'vademecum_therapeutic_alternatives'
    ];
BEGIN
    FOREACH tbl IN ARRAY tbls LOOP
        FOR con IN
            SELECT c.conname
            FROM pg_catalog.pg_constraint c
            WHERE c.conrelid = pg_catalog.to_regclass('public.' || tbl)
              AND c.contype = 'c'
              AND pg_catalog.pg_get_constraintdef(c.oid) LIKE '%publication_status%'
        LOOP
            EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', tbl, con.conname);
        END LOOP;
        EXECUTE format(
            'ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (publication_status IN (%L, %L, %L, %L))',
            tbl,
            'chk_' || tbl || '_publication_status',
            'draft_extracted', 'pending_clinical_approval', 'approved_published', 'archived'
        );
    END LOOP;
END $$;

-- 3) Visibility helper.
CREATE OR REPLACE FUNCTION public._vademecum_row_visible(p_status text, p_allow_unapproved boolean)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
    SELECT p_status = 'approved_published'
        OR COALESCE(p_allow_unapproved, false);
$$;

REVOKE ALL ON FUNCTION public._vademecum_row_visible(text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._vademecum_row_visible(text, boolean) TO authenticated, service_role;

-- 4) RLS: approved rows are readable by authenticated catalog consumers; admins may review pending rows.
DO $$
DECLARE
    tbl text;
    tbls text[] := ARRAY[
        'vademecum_chapters',
        'vademecum_drug_families',
        'vademecum_active_ingredients',
        'vademecum_drug_interactions',
        'vademecum_patient_context_rules',
        'vademecum_adverse_reactions',
        'vademecum_therapeutic_alternatives'
    ];
BEGIN
    FOREACH tbl IN ARRAY tbls LOOP
        EXECUTE format('DROP POLICY IF EXISTS "%s_select_published_or_admin" ON public.%I;', tbl, tbl);
        EXECUTE format(
            'CREATE POLICY "%s_select_published_or_admin" ON public.%I FOR SELECT TO authenticated USING ((publication_status = ''approved_published'') OR (SELECT public.is_platform_or_org_admin((SELECT auth.uid()))));',
            tbl, tbl
        );
    END LOOP;
END $$;

-- 5) RPCs (derived from 20261202153500; visibility via public._vademecum_row_visible).
CREATE OR REPLACE FUNCTION public._vademecum_resolve_single_token(
    p_drug_id            text,
    p_raw_name           text,
    p_allow_unapproved   boolean
)
RETURNS TABLE (
    matched_id           text,
    inn_es               text,
    family_id            text,
    monograph_status     text,
    publication_status   text,
    resolution_state     text
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_id_clean text := upper(NULLIF(trim(COALESCE(p_drug_id, '')), ''));
    v_raw_norm text := public._vademecum_norm(p_raw_name);
    v_base_norm text := public._vademecum_strip_dosage(p_raw_name);
    v_row public.vademecum_active_ingredients%ROWTYPE;
BEGIN
    IF v_id_clean IS NOT NULL THEN
        SELECT * INTO v_row
        FROM public.vademecum_active_ingredients
        WHERE id = v_id_clean
        LIMIT 1;
    END IF;

    IF v_row.id IS NULL AND v_base_norm <> '' THEN
        SELECT ing.* INTO v_row
        FROM public.vademecum_active_ingredients ing
        WHERE public._vademecum_norm(ing.inn_es) IN (v_raw_norm, v_base_norm)
           OR public._vademecum_norm(ing.inn_en) IN (v_raw_norm, v_base_norm)
           OR public._vademecum_norm(COALESCE(ing.dcb_pt, '')) IN (v_raw_norm, v_base_norm)
           OR EXISTS (
               SELECT 1
               FROM unnest(ing.synonyms) s
               WHERE public._vademecum_norm(s) IN (v_raw_norm, v_base_norm)
           )
        ORDER BY (ing.monograph_status = 'validated_monograph') DESC, ing.id ASC
        LIMIT 1;
    END IF;

    IF v_row.id IS NULL AND length(v_base_norm) >= 4 THEN
        SELECT ing.* INTO v_row
        FROM public.vademecum_active_ingredients ing
        WHERE GREATEST(
            similarity(public._vademecum_norm(ing.inn_es), v_base_norm),
            similarity(public._vademecum_norm(ing.inn_en), v_base_norm),
            similarity(public._vademecum_norm(COALESCE(ing.dcb_pt, '')), v_base_norm)
        ) >= 0.72
           OR EXISTS (
               SELECT 1
               FROM unnest(ing.synonyms) s
               WHERE similarity(public._vademecum_norm(s), v_base_norm) >= 0.78
           )
        ORDER BY
            (ing.monograph_status = 'validated_monograph') DESC,
            GREATEST(
                similarity(public._vademecum_norm(ing.inn_es), v_base_norm),
                similarity(public._vademecum_norm(ing.inn_en), v_base_norm),
                similarity(public._vademecum_norm(COALESCE(ing.dcb_pt, '')), v_base_norm)
            ) DESC
        LIMIT 1;
    END IF;

    IF v_row.id IS NULL THEN
        matched_id := NULL;
        inn_es := NULL;
        family_id := NULL;
        monograph_status := NULL;
        publication_status := NULL;
        resolution_state := 'not_in_vademecum';
        RETURN NEXT;
        RETURN;
    END IF;

    matched_id := v_row.id;
    inn_es := v_row.inn_es;
    family_id := v_row.family_id;
    monograph_status := v_row.monograph_status;
    publication_status := v_row.publication_status;

    IF NOT public._vademecum_row_visible(v_row.publication_status, p_allow_unapproved) THEN
        resolution_state := 'pending_clinical_approval';
    ELSIF v_row.monograph_status <> 'validated_monograph' THEN
        resolution_state := 'stub_from_cross_reference';
    ELSE
        resolution_state := 'resolved_validated';
    END IF;
    RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public._vademecum_resolve_single_token(text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._vademecum_resolve_single_token(text, text, boolean) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.search_vademecum_ingredients(
    search_query         text,
    max_results          int DEFAULT 20,
    p_include_unapproved boolean DEFAULT false
)
RETURNS SETOF public.vademecum_active_ingredients
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_clean text := trim(COALESCE(search_query, ''));
    v_base_norm text := public._vademecum_strip_dosage(v_clean);
    v_raw_norm text := public._vademecum_norm(v_clean);
    v_limit int := LEAST(GREATEST(COALESCE(max_results, 20), 1), 100);
    v_allow_unapproved boolean := COALESCE(p_include_unapproved, false) AND (
        COALESCE((auth.jwt() ->> 'role') = 'service_role', false)
        OR public.is_platform_or_org_admin(auth.uid())
    );
BEGIN
    IF v_clean = '' OR v_base_norm = '' THEN
        RETURN;
    END IF;

    RETURN QUERY
    SELECT ing.*
    FROM public.vademecum_active_ingredients ing
    WHERE (public._vademecum_row_visible(ing.publication_status, v_allow_unapproved))
      AND (
          upper(ing.id) = upper(v_clean)
          OR upper(COALESCE(ing.atc_code, '')) = upper(v_clean)
          OR public._vademecum_norm(ing.inn_es) LIKE '%' || v_base_norm || '%'
          OR public._vademecum_norm(ing.inn_en) LIKE '%' || v_base_norm || '%'
          OR public._vademecum_norm(COALESCE(ing.dcb_pt, '')) LIKE '%' || v_base_norm || '%'
          OR EXISTS (
              SELECT 1
              FROM unnest(ing.synonyms) s
              WHERE public._vademecum_norm(s) LIKE '%' || v_base_norm || '%'
          )
          OR (length(v_base_norm) >= 4 AND (
              ing.inn_es % v_base_norm
              OR ing.inn_en % v_base_norm
              OR COALESCE(ing.dcb_pt, '') % v_base_norm
          ))
      )
    ORDER BY
        (
            public._vademecum_norm(ing.inn_es) IN (v_raw_norm, v_base_norm)
            OR public._vademecum_norm(ing.inn_en) IN (v_raw_norm, v_base_norm)
            OR public._vademecum_norm(COALESCE(ing.dcb_pt, '')) IN (v_raw_norm, v_base_norm)
        ) DESC,
        (
            public._vademecum_norm(ing.inn_es) LIKE v_base_norm || '%'
            OR public._vademecum_norm(ing.inn_en) LIKE v_base_norm || '%'
            OR public._vademecum_norm(COALESCE(ing.dcb_pt, '')) LIKE v_base_norm || '%'
        ) DESC,
        (ing.monograph_status = 'validated_monograph') DESC,
        GREATEST(
            similarity(public._vademecum_norm(ing.inn_es), v_base_norm),
            similarity(public._vademecum_norm(ing.inn_en), v_base_norm),
            similarity(public._vademecum_norm(COALESCE(ing.dcb_pt, '')), v_base_norm)
        ) DESC,
        ing.inn_es ASC
    LIMIT v_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.search_vademecum_ingredients(text, int, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_vademecum_ingredients(text, int, boolean) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.evaluate_treatment_guardia(
    p_candidate_drugs     jsonb DEFAULT '[]'::jsonb,
    p_comedication_drugs  jsonb DEFAULT '[]'::jsonb,
    p_patient_context     jsonb DEFAULT '{}'::jsonb,
    p_include_unapproved  boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_allow_unapproved boolean := COALESCE(p_include_unapproved, false) AND (
        COALESCE((auth.jwt() ->> 'role') = 'service_role', false)
        OR public.is_platform_or_org_admin(auth.uid())
    );
    v_ctx jsonb := COALESCE(p_patient_context, '{}'::jsonb);
    v_age_years numeric := CASE
        WHEN COALESCE(trim(v_ctx ->> 'age_years'), '') ~ '^\d+(\.\d+)?$'
        THEN (trim(v_ctx ->> 'age_years'))::numeric
        ELSE NULL
    END;
    v_weight_kg numeric := CASE
        WHEN COALESCE(trim(v_ctx ->> 'weight_kg'), '') ~ '^\d+(\.\d+)?$'
        THEN (trim(v_ctx ->> 'weight_kg'))::numeric
        ELSE NULL
    END;
    v_egfr numeric := COALESCE(
        CASE WHEN COALESCE(trim(v_ctx ->> 'egfr_ml_min'), '') ~ '^\d+(\.\d+)?$' THEN (trim(v_ctx ->> 'egfr_ml_min'))::numeric END,
        CASE WHEN COALESCE(trim(v_ctx ->> 'crcl_ml_min'), '') ~ '^\d+(\.\d+)?$' THEN (trim(v_ctx ->> 'crcl_ml_min'))::numeric END
    );
    v_gest_weeks numeric := CASE
        WHEN COALESCE(trim(v_ctx ->> 'gestational_weeks'), '') ~ '^\d+(\.\d+)?$'
        THEN (trim(v_ctx ->> 'gestational_weeks'))::numeric
        ELSE NULL
    END;
    v_is_pregnant boolean := COALESCE((v_ctx ->> 'is_pregnant')::boolean, false) OR (v_gest_weeks IS NOT NULL);
    v_is_lactating boolean := COALESCE((v_ctx ->> 'is_lactating')::boolean, false);
    v_hepatic_stage text := lower(NULLIF(trim(COALESCE(v_ctx ->> 'hepatic_child_pugh', '')), ''));
    v_cie10_codes text[] := ARRAY(
        SELECT upper(trim(x))
        FROM jsonb_array_elements_text(COALESCE(v_ctx -> 'cie10_codes', '[]'::jsonb)) x
        WHERE trim(x) <> ''
    );
    v_allergy_classes text[] := ARRAY(
        SELECT lower(trim(x))
        FROM jsonb_array_elements_text(COALESCE(v_ctx -> 'allergy_classes', '[]'::jsonb)) x
        WHERE trim(x) <> ''
    );
    v_clinical_flags text[] := ARRAY(
        SELECT lower(trim(x))
        FROM jsonb_array_elements_text(COALESCE(v_ctx -> 'clinical_flags', '[]'::jsonb)) x
        WHERE trim(x) <> ''
    );
    v_condition_keys text[] := ARRAY(
        SELECT trim(x)
        FROM jsonb_array_elements_text(COALESCE(v_ctx -> 'condition_keys', '[]'::jsonb)) x
        WHERE trim(x) <> ''
    );

    v_resolved_regimen jsonb := '[]'::jsonb;
    v_unresolved_items jsonb := '[]'::jsonb;
    v_interactions jsonb := '[]'::jsonb;
    v_duplications jsonb := '[]'::jsonb;
    v_context_alerts jsonb := '[]'::jsonb;
    v_red_flag_adrs jsonb := '[]'::jsonb;
    v_alternatives jsonb := '[]'::jsonb;
    v_pending_approval_count int := 0;
    v_has_triple_whammy boolean := false;
    v_overall_decision text := 'clear';
    v_requires_override boolean := false;
BEGIN
    WITH raw_inputs AS (
        SELECT
            'candidate'::text AS regimen_role,
            ord::int AS slot_index,
            CASE
                WHEN jsonb_typeof(el) = 'string' THEN
                    CASE WHEN upper(trim(el #>> '{}')) LIKE 'DRG-%' THEN trim(el #>> '{}') ELSE NULL END
                ELSE NULLIF(trim(COALESCE(el ->> 'drug_id', '')), '')
            END AS explicit_drug_id,
            CASE
                WHEN jsonb_typeof(el) = 'string' THEN trim(el #>> '{}')
                ELSE trim(COALESCE(el ->> 'raw_name', el ->> 'medication_name', el ->> 'generic_name', el ->> 'drug_id', ''))
            END AS raw_name,
            CASE WHEN jsonb_typeof(el) = 'object' THEN COALESCE(el ->> 'source', 'prescription_item') ELSE 'prescription_item' END AS source_origin
        FROM jsonb_array_elements(
            CASE WHEN jsonb_typeof(p_candidate_drugs) = 'array' THEN p_candidate_drugs ELSE '[]'::jsonb END
        ) WITH ORDINALITY AS t(el, ord)

        UNION ALL

        SELECT
            'comedication'::text AS regimen_role,
            ord::int AS slot_index,
            CASE
                WHEN jsonb_typeof(el) = 'string' THEN
                    CASE WHEN upper(trim(el #>> '{}')) LIKE 'DRG-%' THEN trim(el #>> '{}') ELSE NULL END
                ELSE NULLIF(trim(COALESCE(el ->> 'drug_id', '')), '')
            END AS explicit_drug_id,
            CASE
                WHEN jsonb_typeof(el) = 'string' THEN trim(el #>> '{}')
                ELSE trim(COALESCE(el ->> 'raw_name', el ->> 'medication_name', el ->> 'generic_name', el ->> 'drug_id', ''))
            END AS raw_name,
            CASE WHEN jsonb_typeof(el) = 'object' THEN COALESCE(el ->> 'source', 'active_comedication') ELSE 'active_comedication' END AS source_origin
        FROM jsonb_array_elements(
            CASE WHEN jsonb_typeof(p_comedication_drugs) = 'array' THEN p_comedication_drugs ELSE '[]'::jsonb END
        ) WITH ORDINALITY AS t(el, ord)
    ),
    whole_resolution AS (
        SELECT
            ri.*,
            res.matched_id,
            res.inn_es,
            res.family_id,
            res.monograph_status,
            res.publication_status,
            res.resolution_state
        FROM raw_inputs ri
        CROSS JOIN LATERAL public._vademecum_resolve_single_token(
            ri.explicit_drug_id,
            ri.raw_name,
            v_allow_unapproved
        ) res
        WHERE ri.raw_name <> '' OR ri.explicit_drug_id IS NOT NULL
    ),
    expanded_tokens AS (
        -- Matched directly as whole item (including combination drugs with dedicated monographs)
        SELECT
            wr.regimen_role,
            wr.slot_index,
            wr.raw_name,
            wr.source_origin,
            wr.matched_id,
            wr.inn_es,
            wr.family_id,
            wr.monograph_status,
            wr.publication_status,
            wr.resolution_state
        FROM whole_resolution wr
        WHERE wr.matched_id IS NOT NULL
           OR wr.raw_name !~ '(\+|/)'

        UNION ALL

        -- Multi-drug fixed-dose combination fallback (split on '+' or '/' when whole monograph absent)
        SELECT
            wr.regimen_role,
            wr.slot_index,
            trim(part) AS raw_name,
            wr.source_origin,
            part_res.matched_id,
            part_res.inn_es,
            part_res.family_id,
            part_res.monograph_status,
            part_res.publication_status,
            part_res.resolution_state
        FROM whole_resolution wr
        CROSS JOIN LATERAL regexp_split_to_table(wr.raw_name, '\s*(\+|/)\s*') AS part
        CROSS JOIN LATERAL public._vademecum_resolve_single_token(
            NULL,
            trim(part),
            v_allow_unapproved
        ) part_res
        WHERE wr.matched_id IS NULL
          AND wr.raw_name ~ '(\+|/)'
          AND trim(part) <> ''
          AND trim(part) NOT IN ('+', '/')
    ),
    recursive_family_ancestors AS (
        WITH RECURSIVE tree AS (
            SELECT
                id AS root_family_id,
                id AS ancestor_family_id,
                parent_family_id
            FROM public.vademecum_drug_families
            WHERE public._vademecum_row_visible(publication_status, v_allow_unapproved)

            UNION ALL

            SELECT
                t.root_family_id,
                pf.id AS ancestor_family_id,
                pf.parent_family_id
            FROM tree t
            JOIN public.vademecum_drug_families pf ON pf.id = t.parent_family_id
            WHERE public._vademecum_row_visible(pf.publication_status, v_allow_unapproved)
        )
        SELECT
            root_family_id,
            array_agg(DISTINCT ancestor_family_id) AS ancestors
        FROM tree
        GROUP BY root_family_id
    ),
    regimen_eval AS (
        SELECT
            et.regimen_role || ':' || et.slot_index::text || ':' || COALESCE(et.matched_id, et.raw_name) AS slot_key,
            et.*,
            COALESCE(rfa.ancestors, '{}'::text[]) AS family_ancestors,
            ing.guardia_priority,
            ing.guardia_adult_dosing,
            ing.renal_adjustment_summary,
            ing.hepatic_adjustment_summary,
            ing.pregnancy_lactation_summary
        FROM expanded_tokens et
        LEFT JOIN recursive_family_ancestors rfa ON rfa.root_family_id = et.family_id
        LEFT JOIN public.vademecum_active_ingredients ing
               ON ing.id = et.matched_id
              AND (public._vademecum_row_visible(ing.publication_status, v_allow_unapproved))
    ),
    active_approved_regimen AS (
        SELECT *
        FROM regimen_eval
        WHERE matched_id IS NOT NULL
          AND resolution_state <> 'pending_clinical_approval'
    )
    SELECT
        COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'regimen_role', r.regimen_role,
                'slot_index', r.slot_index,
                'raw_name', r.raw_name,
                'source_origin', r.source_origin,
                'drug_id', r.matched_id,
                'inn_es', r.inn_es,
                'family_id', r.family_id,
                'family_ancestors', r.family_ancestors,
                'monograph_status', r.monograph_status,
                'publication_status', r.publication_status,
                'resolution_state', r.resolution_state,
                'guardia_priority', r.guardia_priority,
                'guardia_adult_dosing', r.guardia_adult_dosing,
                'renal_adjustment_summary', r.renal_adjustment_summary,
                'hepatic_adjustment_summary', r.hepatic_adjustment_summary,
                'pregnancy_lactation_summary', r.pregnancy_lactation_summary
            ) ORDER BY (r.regimen_role = 'candidate') DESC, r.slot_index, r.inn_es)
            FROM active_approved_regimen r
        ), '[]'::jsonb),

        COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'regimen_role', r.regimen_role,
                'slot_index', r.slot_index,
                'raw_name', r.raw_name,
                'matched_drug_id', r.matched_id,
                'matched_inn_es', r.inn_es,
                'reason', r.resolution_state
            ) ORDER BY (r.regimen_role = 'candidate') DESC, r.slot_index)
            FROM regimen_eval r
            WHERE r.resolution_state <> 'resolved_validated'
        ), '[]'::jsonb),

        (
            SELECT count(*)::int
            FROM regimen_eval r
            WHERE r.resolution_state = 'pending_clinical_approval'
        ),

        -- Pairwise interactions across the ENTIRE treatment regimen (cand<->cand, cand<->comed, comed<->comed)
        COALESCE((
            SELECT jsonb_agg(row_to_json(int_hit) ORDER BY
                CASE int_hit.severity_tier
                    WHEN 'contraindicated' THEN 1
                    WHEN 'major_action_required' THEN 2
                    WHEN 'moderate_monitor' THEN 3
                    ELSE 4
                END,
                (int_hit.interaction_scope = 'candidate_vs_candidate') DESC,
                (int_hit.interaction_scope = 'candidate_vs_comedication') DESC,
                int_hit.interaction_id
            )
            FROM (
                SELECT DISTINCT ON (
                    i.id,
                    LEAST(r1.slot_key, r2.slot_key),
                    GREATEST(r1.slot_key, r2.slot_key)
                )
                    i.id AS interaction_id,
                    CASE
                        WHEN r1.regimen_role = 'candidate' AND r2.regimen_role = 'candidate' THEN 'candidate_vs_candidate'
                        WHEN r1.regimen_role = 'comedication' AND r2.regimen_role = 'comedication' THEN 'comedication_vs_comedication'
                        ELSE 'candidate_vs_comedication'
                    END AS interaction_scope,
                    r1.matched_id AS left_drug_id,
                    r1.inn_es AS left_inn_es,
                    r1.regimen_role AS left_role,
                    r2.matched_id AS right_drug_id,
                    r2.inn_es AS right_inn_es,
                    r2.regimen_role AS right_role,
                    i.interaction_type,
                    i.severity_tier,
                    i.clinical_consequence,
                    i.onset_window,
                    i.action_now,
                    i.monitoring_required,
                    i.mechanism,
                    i.aucr_or_magnitude,
                    i.evidence_level,
                    i.source_chapter_id,
                    i.source_pages,
                    i.justified_alternatives
                FROM active_approved_regimen r1
                JOIN active_approved_regimen r2
                  ON r1.slot_key < r2.slot_key
                 AND r1.matched_id <> r2.matched_id
                JOIN public.vademecum_drug_interactions i
                  ON (public._vademecum_row_visible(i.publication_status, v_allow_unapproved))
                 AND (
                     (
                         i.drug_a_id = r1.matched_id AND (
                             i.target_drug_id = r2.matched_id
                             OR (i.target_family_id IS NOT NULL AND i.target_family_id = ANY(r2.family_ancestors))
                         )
                     )
                     OR (
                         i.drug_a_id = r2.matched_id AND (
                             i.target_drug_id = r1.matched_id
                             OR (i.target_family_id IS NOT NULL AND i.target_family_id = ANY(r1.family_ancestors))
                         )
                     )
                 )
            ) int_hit
        ), '[]'::jsonb),

        -- Therapeutic duplications & Triple Whammy across full treatment
        COALESCE((
            SELECT jsonb_agg(row_to_json(dup) ORDER BY dup.severity_tier, dup.duplication_type)
            FROM (
                -- Exact ingredient duplication
                SELECT DISTINCT
                    'exact_ingredient_duplicate'::text AS duplication_type,
                    'major_action_required'::text AS severity_tier,
                    r1.matched_id AS shared_code,
                    r1.inn_es AS shared_label,
                    r1.matched_id AS drug_a_id,
                    r1.inn_es AS drug_a_inn_es,
                    r1.regimen_role AS drug_a_role,
                    r2.matched_id AS drug_b_id,
                    r2.inn_es AS drug_b_inn_es,
                    r2.regimen_role AS drug_b_role,
                    format('Duplicación exacta del principio activo %s entre %s y %s.', r1.inn_es, r1.regimen_role, r2.regimen_role) AS clinical_message
                FROM active_approved_regimen r1
                JOIN active_approved_regimen r2
                  ON r1.slot_key < r2.slot_key
                 AND r1.matched_id = r2.matched_id

                UNION ALL

                -- Same clinical pharmacological class duplication (excludes generic PK classifier families)
                SELECT DISTINCT
                    'same_class_duplication'::text AS duplication_type,
                    CASE
                        WHEN fam.id IN ('FAM-NSAID', 'FAM-IECA', 'FAM-ARA2', 'FAM-ARNI', 'FAM-DOAC-ANTI-XA', 'FAM-DOAC-ANTI-IIA', 'FAM-ANTAGONISTAS-VITAMINA-K') THEN 'major_action_required'
                        ELSE 'moderate_monitor'
                    END AS severity_tier,
                    fam.id AS shared_code,
                    fam.name_es AS shared_label,
                    r1.matched_id AS drug_a_id,
                    r1.inn_es AS drug_a_inn_es,
                    r1.regimen_role AS drug_a_role,
                    r2.matched_id AS drug_b_id,
                    r2.inn_es AS drug_b_inn_es,
                    r2.regimen_role AS drug_b_role,
                    format('Posible duplicidad terapéutica en clase %s (%s + %s). Verificar indicación clínica antes de combinar.', fam.name_es, r1.inn_es, r2.inn_es) AS clinical_message
                FROM active_approved_regimen r1
                JOIN active_approved_regimen r2
                  ON r1.slot_key < r2.slot_key
                 AND r1.matched_id <> r2.matched_id
                CROSS JOIN LATERAL unnest(r1.family_ancestors) fa1
                CROSS JOIN LATERAL unnest(r2.family_ancestors) fa2
                JOIN public.vademecum_drug_families fam ON fam.id = fa1
                WHERE fa1 = fa2
                  AND fam.clinical_domain <> 'pk_classifier'
                  AND fam.id NOT IN ('FAM-INHIBIDORES-CYP3A4', 'FAM-INHIBIDORES-PGP', 'FAM-INDUCTORES-FUERTES-CYP')
            ) dup
        ), '[]'::jsonb),

        -- Triple Whammy triad check across full treatment (IECA/ARA2/ARNi + Diuretic + NSAID)
        (
            EXISTS (SELECT 1 FROM active_approved_regimen r WHERE r.family_ancestors && ARRAY['FAM-IECA', 'FAM-ARA2', 'FAM-ARNI']::text[])
            AND EXISTS (SELECT 1 FROM active_approved_regimen r WHERE r.family_ancestors && ARRAY['FAM-DIURETICOS-ASA-TIAZIDA', 'FAM-AHORRADORES-POTASIO']::text[])
            AND EXISTS (SELECT 1 FROM active_approved_regimen r WHERE r.family_ancestors && ARRAY['FAM-NSAID']::text[])
        ),

        -- Context alerts evaluated across ALL drugs in the full treatment (never triggered blindly on empty context!)
        COALESCE((
            SELECT jsonb_agg(row_to_json(ctx_hit) ORDER BY
                CASE ctx_hit.severity_tier
                    WHEN 'contraindicated' THEN 1
                    WHEN 'major_action_required' THEN 2
                    WHEN 'moderate_monitor' THEN 3
                    ELSE 4
                END,
                (ctx_hit.regimen_role = 'candidate') DESC,
                ctx_hit.rule_id
            )
            FROM (
                SELECT DISTINCT ON (r.id, reg.slot_key)
                    r.id AS rule_id,
                    reg.regimen_role,
                    reg.matched_id AS target_drug_id,
                    reg.inn_es AS target_inn_es,
                    r.context_domain,
                    r.condition_key,
                    r.condition_label_es,
                    r.threshold_spec,
                    r.severity_tier,
                    r.clinical_consequence,
                    r.dose_adjustment_rule,
                    r.action_now,
                    r.monitoring_required,
                    r.cross_reactivity_evidence,
                    r.cie10_codes,
                    r.evidence_level,
                    r.source_chapter_id,
                    r.source_pages
                FROM active_approved_regimen reg
                JOIN public.vademecum_patient_context_rules r
                  ON (public._vademecum_row_visible(r.publication_status, v_allow_unapproved))
                 AND (
                     r.drug_id = reg.matched_id
                     OR (r.family_id IS NOT NULL AND r.family_id = ANY(reg.family_ancestors))
                 )
                WHERE
                    (cardinality(v_condition_keys) > 0 AND r.condition_key = ANY(v_condition_keys))
                    OR (cardinality(v_clinical_flags) > 0 AND r.match_clinical_flags && v_clinical_flags)
                    OR (cardinality(v_allergy_classes) > 0 AND r.match_allergy_classes && v_allergy_classes)
                    OR (
                        cardinality(v_cie10_codes) > 0
                        AND cardinality(r.cie10_codes) > 0
                        AND EXISTS (
                            SELECT 1
                            FROM unnest(r.cie10_codes) rc,
                                 unnest(v_cie10_codes) pc
                            WHERE pc LIKE upper(rc) || '%'
                        )
                    )
                    OR (r.context_domain = 'pregnancy' AND v_is_pregnant AND (
                        r.rule_metric IS DISTINCT FROM 'gestational_weeks'
                        OR (r.rule_operator = '>' AND v_gest_weeks IS NOT NULL AND v_gest_weeks > r.rule_min_value)
                        OR (r.rule_operator = '>=' AND v_gest_weeks IS NOT NULL AND v_gest_weeks >= r.rule_min_value)
                    ))
                    OR (r.context_domain = 'lactation' AND v_is_lactating)
                    OR (
                        r.rule_metric IN ('egfr_ml_min', 'crcl_ml_min')
                        AND v_egfr IS NOT NULL
                        AND (
                            (r.rule_operator = '<' AND v_egfr < r.rule_min_value)
                            OR (r.rule_operator = '<=' AND v_egfr <= r.rule_min_value)
                            OR (r.rule_operator = '>' AND v_egfr > r.rule_min_value)
                            OR (r.rule_operator = '>=' AND v_egfr >= r.rule_min_value)
                            OR (r.rule_operator = 'between' AND v_egfr BETWEEN r.rule_min_value AND r.rule_max_value)
                        )
                    )
                    OR (
                        r.rule_metric = 'age_years'
                        AND v_age_years IS NOT NULL
                        AND (
                            (r.rule_operator = '<' AND v_age_years < r.rule_min_value)
                            OR (r.rule_operator = '<=' AND v_age_years <= r.rule_min_value)
                            OR (r.rule_operator = '>' AND v_age_years > r.rule_min_value)
                            OR (r.rule_operator = '>=' AND v_age_years >= r.rule_min_value)
                            OR (r.rule_operator = 'between' AND v_age_years BETWEEN r.rule_min_value AND r.rule_max_value)
                        )
                    )
                    OR (
                        r.rule_metric = 'weight_kg'
                        AND v_weight_kg IS NOT NULL
                        AND (
                            (r.rule_operator = '<' AND v_weight_kg < r.rule_min_value)
                            OR (r.rule_operator = '<=' AND v_weight_kg <= r.rule_min_value)
                        )
                    )
                    OR (
                        r.rule_metric = 'hepatic_child_pugh'
                        AND v_hepatic_stage IS NOT NULL
                        AND v_hepatic_stage NOT IN ('none', 'normal')
                    )
            ) ctx_hit
        ), '[]'::jsonb),

        -- Red-flag & serious adverse reactions across ALL resolved drugs in regimen
        COALESCE((
            SELECT jsonb_agg(row_to_json(adr_hit) ORDER BY
                (adr_hit.guardia_alert_tier = 'red_flag_stop_immediately') DESC,
                (adr_hit.regimen_role = 'candidate') DESC,
                adr_hit.adr_id
            )
            FROM (
                SELECT DISTINCT ON (ar.id, reg.matched_id)
                    ar.id AS adr_id,
                    reg.regimen_role,
                    reg.matched_id AS target_drug_id,
                    reg.inn_es AS target_inn_es,
                    ar.organ_system,
                    ar.reaction_name_es,
                    ar.guardia_alert_tier,
                    ar.clinical_presentation,
                    ar.predisposing_factors,
                    ar.action_now,
                    ar.evidence_level,
                    ar.source_chapter_id,
                    ar.source_pages
                FROM active_approved_regimen reg
                JOIN public.vademecum_adverse_reactions ar
                  ON (public._vademecum_row_visible(ar.publication_status, v_allow_unapproved))
                 AND (
                     ar.drug_id = reg.matched_id
                     OR (ar.family_id IS NOT NULL AND ar.family_id = ANY(reg.family_ancestors))
                 )
                WHERE ar.guardia_alert_tier IN ('red_flag_stop_immediately', 'serious_monitor')
            ) adr_hit
        ), '[]'::jsonb),

        -- Justified alternatives for all resolved drugs in the treatment
        COALESCE((
            SELECT jsonb_agg(row_to_json(alt_hit) ORDER BY alt_hit.problematic_drug_id, alt_hit.alternative_drug_id)
            FROM (
                SELECT DISTINCT ON (alt.id)
                    alt.id AS alternative_id,
                    alt.problematic_drug_id,
                    prob_ing.inn_es AS problematic_inn_es,
                    alt.blocking_scenario_key,
                    alt.blocking_scenario_es,
                    alt.alternative_drug_id,
                    alt_ing.inn_es AS alternative_inn_es,
                    alt.clinical_justification,
                    alt.metabolic_or_safety_advantage,
                    alt.cross_reactivity_status,
                    alt.residual_risks_and_limits,
                    alt.evidence_level,
                    alt.source_chapter_id,
                    alt.source_pages
                FROM active_approved_regimen reg
                JOIN public.vademecum_therapeutic_alternatives alt
                  ON alt.problematic_drug_id = reg.matched_id
                 AND (public._vademecum_row_visible(alt.publication_status, v_allow_unapproved))
                JOIN public.vademecum_active_ingredients prob_ing ON prob_ing.id = alt.problematic_drug_id
                JOIN public.vademecum_active_ingredients alt_ing
                  ON alt_ing.id = alt.alternative_drug_id
                 AND (public._vademecum_row_visible(alt_ing.publication_status, v_allow_unapproved))
            ) alt_hit
        ), '[]'::jsonb)
    INTO
        v_resolved_regimen,
        v_unresolved_items,
        v_pending_approval_count,
        v_interactions,
        v_duplications,
        v_has_triple_whammy,
        v_context_alerts,
        v_red_flag_adrs,
        v_alternatives;

    IF v_has_triple_whammy THEN
        v_duplications := v_duplications || jsonb_build_array(
            jsonb_build_object(
                'duplication_type', 'triple_whammy_nephrotoxic_triad',
                'severity_tier', 'major_action_required',
                'shared_code', 'TRIPLE_WHAMMY',
                'shared_label', 'Triple Whammy (IECA/ARA2/ARNi + Diurético + AINE)',
                'clinical_message', 'Combinación concomitante de inhibidor RAS + diurético + AINE en el tratamiento completo: riesgo agudo de lesión renal aguda prerrenal/hemodinámica e hiperpotasemia.'
            )
        );
    END IF;

    -- Overall Guardia decision hierarchy
    IF EXISTS (
        SELECT 1 FROM jsonb_array_elements(v_interactions) x WHERE x ->> 'severity_tier' = 'contraindicated'
        UNION ALL
        SELECT 1 FROM jsonb_array_elements(v_context_alerts) x WHERE x ->> 'severity_tier' = 'contraindicated'
    ) THEN
        v_overall_decision := 'contraindicated';
        v_requires_override := true;
    ELSIF EXISTS (
        SELECT 1 FROM jsonb_array_elements(v_interactions) x WHERE x ->> 'severity_tier' = 'major_action_required'
        UNION ALL
        SELECT 1 FROM jsonb_array_elements(v_context_alerts) x WHERE x ->> 'severity_tier' = 'major_action_required'
        UNION ALL
        SELECT 1 FROM jsonb_array_elements(v_duplications) x WHERE x ->> 'severity_tier' = 'major_action_required'
    ) THEN
        v_overall_decision := 'major_action_required';
        v_requires_override := true;
    ELSIF jsonb_array_length(v_interactions) > 0
       OR jsonb_array_length(v_context_alerts) > 0
       OR jsonb_array_length(v_duplications) > 0 THEN
        v_overall_decision := 'moderate_monitor';
    ELSIF v_pending_approval_count > 0 AND jsonb_array_length(v_resolved_regimen) = 0 THEN
        v_overall_decision := 'pending_clinical_approval';
    ELSIF jsonb_array_length(v_unresolved_items) > 0 THEN
        v_overall_decision := 'incomplete_coverage';
    ELSE
        v_overall_decision := 'clear';
    END IF;

    RETURN jsonb_build_object(
        'published_only', NOT v_allow_unapproved,
        'pending_approval_count', v_pending_approval_count,
        'overall_decision', v_overall_decision,
        'requires_override_reason', v_requires_override,
        'summary', jsonb_build_object(
            'resolved_count', jsonb_array_length(v_resolved_regimen),
            'unresolved_count', jsonb_array_length(v_unresolved_items),
            'interactions_count', jsonb_array_length(v_interactions),
            'duplications_count', jsonb_array_length(v_duplications),
            'context_alerts_count', jsonb_array_length(v_context_alerts),
            'red_flag_adrs_count', jsonb_array_length(v_red_flag_adrs),
            'alternatives_count', jsonb_array_length(v_alternatives)
        ),
        'resolved_regimen', v_resolved_regimen,
        'unresolved_items', v_unresolved_items,
        'interactions', v_interactions,
        'duplication_alerts', v_duplications,
        'patient_context_alerts', v_context_alerts,
        'guardia_red_flag_adrs', v_red_flag_adrs,
        'justified_alternatives', v_alternatives
    );
END;
$$;

REVOKE ALL ON FUNCTION public.evaluate_treatment_guardia(jsonb, jsonb, jsonb, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.evaluate_treatment_guardia(jsonb, jsonb, jsonb, boolean) TO authenticated, service_role;

-- 6) Reconcile legacy approvals that do not meet the adult-dose publication gate.
-- Keep approval metadata and notes as history while changing current publication status.
UPDATE public.vademecum_active_ingredients
SET publication_status = 'pending_clinical_approval',
    curated_by = NULL
WHERE publication_status = 'approved_published'
  AND (
      validation_status IS DISTINCT FROM 'validated'
      OR monograph_status IS DISTINCT FROM 'validated_monograph'
      OR guardia_adult_dosing IS NULL
      OR guardia_adult_dosing !~* '[0-9]+([.,][0-9]+)?[[:space:]]*(mcg|µg|μg|ug|mg|g|kg|ml|l|ui|iu|u|meq|mmol|mui|inhalaciones|comprimidos|gotas?|tabletas|unidades)([^[:alpha:]]|$)'
  );

-- Publish the complete qualifying cohort, including rows approved before this migration.
UPDATE public.vademecum_active_ingredients
SET publication_status = 'approved_published',
    curated_by = 'Eduardo Marques'
WHERE validation_status = 'validated'
  AND monograph_status = 'validated_monograph'
  AND guardia_adult_dosing ~* '[0-9]+([.,][0-9]+)?[[:space:]]*(mcg|µg|μg|ug|mg|g|kg|ml|l|ui|iu|u|meq|mmol|mui|inhalaciones|comprimidos|gotas?|tabletas|unidades)([^[:alpha:]]|$)';

-- Child rows: validated and linked to this approved monograph cohort only.
-- Recompute child publication from the approved ingredient cohort. This also
-- retracts legacy child approvals that point only to monographs without adult doses.
UPDATE public.vademecum_drug_families
SET publication_status = 'pending_clinical_approval'
WHERE publication_status = 'approved_published';

UPDATE public.vademecum_drug_interactions
SET publication_status = 'pending_clinical_approval'
WHERE publication_status = 'approved_published';

UPDATE public.vademecum_patient_context_rules
SET publication_status = 'pending_clinical_approval'
WHERE publication_status = 'approved_published';

UPDATE public.vademecum_adverse_reactions
SET publication_status = 'pending_clinical_approval'
WHERE publication_status = 'approved_published';

UPDATE public.vademecum_therapeutic_alternatives
SET publication_status = 'pending_clinical_approval'
WHERE publication_status = 'approved_published';

WITH RECURSIVE published_family_ids(id, parent_family_id) AS (
    SELECT f.id, f.parent_family_id
    FROM public.vademecum_drug_families f
    WHERE f.id IN (
        SELECT DISTINCT family_id FROM public.vademecum_active_ingredients
        WHERE publication_status = 'approved_published' AND family_id IS NOT NULL
    )
    UNION
    SELECT parent.id, parent.parent_family_id
    FROM public.vademecum_drug_families parent
    JOIN published_family_ids child ON child.parent_family_id = parent.id
)
UPDATE public.vademecum_drug_families f
SET publication_status = 'approved_published'
WHERE f.publication_status = 'pending_clinical_approval'
  AND f.validation_status = 'validated'
  AND f.id IN (SELECT id FROM published_family_ids);

UPDATE public.vademecum_drug_interactions
SET publication_status = 'approved_published'
WHERE publication_status = 'pending_clinical_approval'
  AND validation_status = 'validated'
  AND drug_a_id IN (
      SELECT id FROM public.vademecum_active_ingredients WHERE publication_status = 'approved_published'
  )
  AND (
      target_drug_id IN (
          SELECT id FROM public.vademecum_active_ingredients WHERE publication_status = 'approved_published'
      )
      OR target_family_id IN (
          WITH RECURSIVE family_ids(id, parent_family_id) AS (
              SELECT f.id, f.parent_family_id
              FROM public.vademecum_drug_families f
              WHERE f.id IN (
                  SELECT DISTINCT family_id FROM public.vademecum_active_ingredients
                  WHERE publication_status = 'approved_published' AND family_id IS NOT NULL
              )
              UNION
              SELECT parent.id, parent.parent_family_id
              FROM public.vademecum_drug_families parent
              JOIN family_ids child ON child.parent_family_id = parent.id
          )
          SELECT id FROM family_ids
      )
  );

UPDATE public.vademecum_patient_context_rules
SET publication_status = 'approved_published'
WHERE publication_status = 'pending_clinical_approval'
  AND validation_status = 'validated'
  AND (
      drug_id IN (
          SELECT id FROM public.vademecum_active_ingredients WHERE publication_status = 'approved_published'
      )
      OR family_id IN (
          WITH RECURSIVE family_ids(id, parent_family_id) AS (
              SELECT f.id, f.parent_family_id
              FROM public.vademecum_drug_families f
              WHERE f.id IN (
                  SELECT DISTINCT family_id FROM public.vademecum_active_ingredients
                  WHERE publication_status = 'approved_published' AND family_id IS NOT NULL
              )
              UNION
              SELECT parent.id, parent.parent_family_id
              FROM public.vademecum_drug_families parent
              JOIN family_ids child ON child.parent_family_id = parent.id
          )
          SELECT id FROM family_ids
      )
  );

UPDATE public.vademecum_adverse_reactions
SET publication_status = 'approved_published'
WHERE publication_status = 'pending_clinical_approval'
  AND validation_status = 'validated'
  AND (
      drug_id IN (
          SELECT id FROM public.vademecum_active_ingredients WHERE publication_status = 'approved_published'
      )
      OR family_id IN (
          WITH RECURSIVE family_ids(id, parent_family_id) AS (
              SELECT f.id, f.parent_family_id
              FROM public.vademecum_drug_families f
              WHERE f.id IN (
                  SELECT DISTINCT family_id FROM public.vademecum_active_ingredients
                  WHERE publication_status = 'approved_published' AND family_id IS NOT NULL
              )
              UNION
              SELECT parent.id, parent.parent_family_id
              FROM public.vademecum_drug_families parent
              JOIN family_ids child ON child.parent_family_id = parent.id
          )
          SELECT id FROM family_ids
      )
  );

UPDATE public.vademecum_therapeutic_alternatives
SET publication_status = 'approved_published'
WHERE publication_status = 'pending_clinical_approval'
  AND validation_status = 'validated'
  AND problematic_drug_id IN (
      SELECT id FROM public.vademecum_active_ingredients WHERE publication_status = 'approved_published'
  )
  AND alternative_drug_id IN (
      SELECT id FROM public.vademecum_active_ingredients WHERE publication_status = 'approved_published'
  );
-- 7) Safety net: require the audited cohort and dose gate.
DO $$
DECLARE
    v_total int;
    v_published int;
    v_pending int;
    v_approved int;
    v_curated int;
BEGIN
    SELECT
        count(*),
        count(*) FILTER (WHERE publication_status = 'approved_published'),
        count(*) FILTER (WHERE publication_status = 'pending_clinical_approval'),
        count(*) FILTER (WHERE publication_status = 'approved_published'),
        count(*) FILTER (WHERE curated_by = 'Eduardo Marques')
    INTO v_total, v_published, v_pending, v_approved, v_curated
    FROM public.vademecum_active_ingredients
    WHERE monograph_status = 'validated_monograph';
    IF v_total <> 335 OR v_published <> 275 OR v_pending <> 60 OR v_approved <> 275 OR v_curated <> 275 THEN
        RAISE EXCEPTION 'vademecum_publicacion: expected total/published/pending/approved/curated=335/275/60/275/275, found %/%/%/%/%',
            v_total, v_published, v_pending, v_approved, v_curated;
    END IF;

    IF (
        SELECT count(*) FROM public.vademecum_active_ingredients
        WHERE id IN ('DRG-PRIDOPIDINA', 'DRG-DASABUVIR', 'DRG-TELAPREVIR')
          AND publication_status = 'pending_clinical_approval'
    ) <> 3 OR EXISTS (
        SELECT 1 FROM public.vademecum_active_ingredients
        WHERE id IN ('DRG-PRIDOPIDINA', 'DRG-DASABUVIR', 'DRG-TELAPREVIR')
          AND publication_status <> 'pending_clinical_approval'
    ) THEN
        RAISE EXCEPTION 'vademecum_publicacion: appendix-only monographs must remain pending';
    END IF;

    IF (
        SELECT count(*) FROM public.vademecum_active_ingredients
        WHERE validation_status = 'extracted_pending_review'
          AND publication_status = 'pending_clinical_approval'
    ) <> 4 OR EXISTS (
        SELECT 1 FROM public.vademecum_active_ingredients
        WHERE validation_status = 'extracted_pending_review'
          AND id NOT IN ('DRG-CARVEDILOL', 'DRG-DILTIAZEM', 'DRG-EPLERENONA', 'DRG-NITROGLICERINA')
    ) THEN
        RAISE EXCEPTION 'vademecum_publicacion: all 4 extracted_pending_review monographs must remain pending';
    END IF;

    IF (
        SELECT count(*) FROM public.vademecum_active_ingredients
        WHERE id IN ('DRG-ACIDO-SALICILICO', 'DRG-ANDEXANET-ALFA', 'DRG-ARGATROBAN', 'DRG-BIVALIRUDINA', 'DRG-DALTEPARINA', 'DRG-DESIRUDINA', 'DRG-DIPIRIDAMOL', 'DRG-ENOXAPARINA', 'DRG-ESTREPTOCINASA', 'DRG-ETORICOXIB', 'DRG-LEPIRUDINA', 'DRG-PEGLOTICASA', 'DRG-RASBURICASA', 'DRG-RETEPLASA', 'DRG-TENECTEPLASA', 'DRG-TINZAPARINA', 'DRG-VORAPAXAR')
          AND publication_status = 'pending_clinical_approval'
    ) <> 17 OR EXISTS (
        SELECT 1 FROM public.vademecum_active_ingredients
        WHERE id IN ('DRG-ACIDO-SALICILICO', 'DRG-ANDEXANET-ALFA', 'DRG-ARGATROBAN', 'DRG-BIVALIRUDINA', 'DRG-DALTEPARINA', 'DRG-DESIRUDINA', 'DRG-DIPIRIDAMOL', 'DRG-ENOXAPARINA', 'DRG-ESTREPTOCINASA', 'DRG-ETORICOXIB', 'DRG-LEPIRUDINA', 'DRG-PEGLOTICASA', 'DRG-RASBURICASA', 'DRG-RETEPLASA', 'DRG-TENECTEPLASA', 'DRG-TINZAPARINA', 'DRG-VORAPAXAR')
          AND publication_status <> 'pending_clinical_approval'
    ) THEN
        RAISE EXCEPTION 'vademecum_publicacion: all 17 legacy approvals without numeric adult doses must be pending';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.vademecum_active_ingredients
        WHERE publication_status = 'approved_published'
          AND COALESCE(guardia_adult_dosing, '') !~* '[0-9]+([.,][0-9]+)?[[:space:]]*(mcg|µg|μg|ug|mg|g|kg|ml|l|ui|iu|u|meq|mmol|mui|inhalaciones|comprimidos|gotas?|tabletas|unidades)([^[:alpha:]]|$)'
    ) THEN
        RAISE EXCEPTION 'vademecum_publicacion: approved monographs must have a numeric adult dose and unit';
    END IF;

END $$;

COMMIT;
