-- ============================================================================
-- Migration: 20261229000000_public_doctor_profile_clean_slugs.sql
-- Ref: #1368
-- Purpose:
--   1) Add country-scoped clean slug (`public_profile_slug`) on `public.doctors`
--      with format/reserved-route checks and unique partial index on
--      `(care_country, public_profile_slug)`.
--   2) Add private slug base + collision-safe allocator helpers and trigger on
--      `public.doctors` so clean slugs are assigned without UUIDs.
--   3) Idempotently backfill `public_profile_slug` for existing active AR/BR
--      doctors without altering `public_profile_enabled` or `public_profile_opt_out`.
--   4) Add `public.get_public_doctor_profile_by_slug(text, text)` (supports clean
--      slug lookup + legacy UUID fallback for 301 canonical redirects) and extend
--      `get_public_doctor_profile`, `list_public_vademecum_sitemap_entries`,
--      `list_public_vademecum_validators`, `list_public_vademecum_interactions`,
--      and `get_public_vademecum_interaction` to expose `public_profile_slug`
--      while enforcing `public_profile_opt_out IS FALSE` and `is_qa IS FALSE`.
-- ============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- ----------------------------------------------------------------------------
-- 1. CLEAN PUBLIC SLUG COLUMN, CHECK CONSTRAINT & UNIQUE INDEX ON public.doctors
-- ----------------------------------------------------------------------------
ALTER TABLE public.doctors
  ADD COLUMN IF NOT EXISTS public_profile_slug TEXT;

ALTER TABLE public.doctors
  DROP CONSTRAINT IF EXISTS doctors_public_profile_slug_format;

ALTER TABLE public.doctors
  ADD CONSTRAINT doctors_public_profile_slug_format
  CHECK (
    public_profile_slug IS NULL
    OR (
      public_profile_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
      AND pg_catalog.length(public_profile_slug) <= 120
      AND public_profile_slug NOT IN (
        'receta-electronica',
        'prescricao-eletronica',
        'index',
        'directorio',
        'buscar',
        'nuevo',
        'editar'
      )
      AND public_profile_slug !~ '[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    )
  );

CREATE UNIQUE INDEX IF NOT EXISTS idx_doctors_care_country_public_profile_slug
  ON public.doctors (care_country, public_profile_slug)
  WHERE public_profile_slug IS NOT NULL
    AND care_country IN ('AR', 'BR');

COMMENT ON COLUMN public.doctors.public_profile_slug IS
  'Clean country-scoped URL slug for verified public physician profiles (no UUID).';

-- ----------------------------------------------------------------------------
-- 2. PRIVATE SLUG NORMALIZER & COLLISION-SAFE ALLOCATOR
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.doctor_slug_base(
  p_first_name text,
  p_last_name text
)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_raw text;
  v_clean text;
BEGIN
  v_raw := pg_catalog.concat_ws(
    ' ',
    NULLIF(pg_catalog.btrim(COALESCE(p_first_name, '')), ''),
    NULLIF(pg_catalog.btrim(COALESCE(p_last_name, '')), '')
  );

  v_clean := pg_catalog.btrim(
    pg_catalog.regexp_replace(
      pg_catalog.translate(
        pg_catalog.lower(COALESCE(v_raw, '')),
        'áéíóúüñàèìòùãõâêîôûäëïöç',
        'aeiouunaeiouaoaeiouaeioc'
      ),
      '[^a-z0-9]+',
      '-',
      'g'
    ),
    '-'
  );

  v_clean := pg_catalog.btrim(pg_catalog.left(v_clean, 108), '-');

  IF v_clean = '' THEN
    v_clean := 'medico';
  END IF;

  IF v_clean IN (
    'receta-electronica',
    'prescricao-eletronica',
    'index',
    'directorio',
    'buscar',
    'nuevo',
    'editar'
  ) THEN
    v_clean := v_clean || '-medico';
  END IF;

  IF v_clean ~ '[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' THEN
    v_clean := 'medico';
  END IF;

  RETURN v_clean;
END;
$$;

CREATE OR REPLACE FUNCTION app_private.allocate_doctor_public_slug(
  p_doctor_id uuid,
  p_care_country text,
  p_first_name text,
  p_last_name text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_country text := pg_catalog.upper(NULLIF(pg_catalog.btrim(COALESCE(p_care_country, '')), ''));
  v_base text;
  v_candidate text;
  v_suffix text;
  v_n integer := 1;
BEGIN
  IF v_country IS NULL OR v_country NOT IN ('AR', 'BR') THEN
    RETURN NULL;
  END IF;

  v_base := app_private.doctor_slug_base(p_first_name, p_last_name);
  v_candidate := v_base;

  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM public.doctors d
      WHERE d.care_country = v_country
        AND d.public_profile_slug = v_candidate
        AND (p_doctor_id IS NULL OR d.id <> p_doctor_id)
    )
    AND v_candidate NOT IN (
      'receta-electronica',
      'prescricao-eletronica',
      'index',
      'directorio',
      'buscar',
      'nuevo',
      'editar'
    )
    AND v_candidate !~ '[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' THEN
      RETURN v_candidate;
    END IF;

    v_n := v_n + 1;
    IF v_n > 100000 THEN
      RAISE EXCEPTION 'doctor_slug_allocation_exhausted' USING ERRCODE = '54000';
    END IF;

    v_suffix := '-' || v_n::text;
    v_candidate := COALESCE(
      NULLIF(pg_catalog.btrim(pg_catalog.left(v_base, 120 - pg_catalog.length(v_suffix)), '-'), ''),
      'medico'
    ) || v_suffix;
  END LOOP;
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. TRIGGER ON public.doctors FOR AUTOMATIC CLEAN SLUG ASSIGNMENT
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.assign_doctor_public_profile_slug()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_new_country text := app_private.credential_country(NEW.license_type, NEW.license_number, NEW.uf_brazil);
  v_old_country text;
  v_first_name text;
  v_last_name text;
  v_has_name boolean := false;
  v_collision boolean := false;
BEGIN
  IF v_new_country IS NULL OR v_new_country NOT IN ('AR', 'BR') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    v_old_country := app_private.credential_country(OLD.license_type, OLD.license_number, OLD.uf_brazil);
  END IF;

  NEW.public_profile_slug := NULLIF(
    pg_catalog.btrim(pg_catalog.lower(COALESCE(NEW.public_profile_slug, ''))),
    ''
  );

  SELECT p.first_name, p.last_name
  INTO v_first_name, v_last_name
  FROM public.profiles p
  WHERE p.user_id = NEW.user_id;

  v_has_name := NULLIF(
    pg_catalog.btrim(
      pg_catalog.concat_ws(
        ' ',
        NULLIF(pg_catalog.btrim(COALESCE(v_first_name, '')), ''),
        NULLIF(pg_catalog.btrim(COALESCE(v_last_name, '')), '')
      )
    ),
    ''
  ) IS NOT NULL;

  IF TG_OP = 'UPDATE'
     AND v_new_country IS DISTINCT FROM v_old_country
     AND NEW.public_profile_slug IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.doctors d
      WHERE d.care_country = v_new_country
        AND d.public_profile_slug = NEW.public_profile_slug
        AND d.id <> NEW.id
    ) INTO v_collision;
  END IF;

  IF (NEW.public_profile_slug IS NULL AND (NEW.public_profile_enabled IS TRUE OR v_has_name))
     OR (TG_OP = 'UPDATE' AND v_new_country IS DISTINCT FROM v_old_country AND v_collision)
     OR (
       TG_OP = 'UPDATE'
       AND COALESCE(OLD.public_profile_enabled, FALSE) IS NOT TRUE
       AND NEW.public_profile_enabled IS TRUE
       AND NEW.public_profile_slug ~ '^medico(-[0-9]+)?$'
       AND v_has_name
     ) THEN
    NEW.public_profile_slug := app_private.allocate_doctor_public_slug(
      NEW.id,
      v_new_country,
      v_first_name,
      v_last_name
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_assign_doctor_public_profile_slug ON public.doctors;
CREATE TRIGGER trg_assign_doctor_public_profile_slug
  BEFORE INSERT OR UPDATE OF public_profile_enabled, license_type, license_number, uf_brazil, public_profile_slug ON public.doctors
  FOR EACH ROW
  EXECUTE FUNCTION public.assign_doctor_public_profile_slug();

-- ----------------------------------------------------------------------------
-- 4. IDEMPOTENT BACKFILL OF public_profile_slug ONLY (NO OPT-IN MUTATIONS)
-- ----------------------------------------------------------------------------
DO $backfill$
DECLARE
  rec RECORD;
BEGIN
  FOR rec IN
    SELECT
      d.id,
      d.care_country,
      p.first_name,
      p.last_name
    FROM public.doctors d
    JOIN public.profiles p ON p.user_id = d.user_id
    WHERE d.active IS TRUE
      AND d.care_country IN ('AR', 'BR')
      AND d.public_profile_slug IS NULL
    ORDER BY COALESCE(d.public_profile_published_at, d.created_at) ASC, d.id ASC
  LOOP
    UPDATE public.doctors
    SET public_profile_slug = app_private.allocate_doctor_public_slug(
      rec.id,
      rec.care_country,
      rec.first_name,
      rec.last_name
    )
    WHERE id = rec.id
      AND public_profile_slug IS NULL;
  END LOOP;
END;
$backfill$;

-- ----------------------------------------------------------------------------
-- 5. PUBLIC SSR RPCs FOR DOCTOR PROFILES (ID & CLEAN SLUG + OPT-OUT/QA GUARD)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_public_doctor_profile(p_doctor_id UUID)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO ''
AS $public_profile$
  WITH published_slugs AS (
    SELECT
      i.id,
      i.drug_a_id,
      da.inn_es AS drug_a_name_es,
      da.monograph_status AS drug_a_monograph_status,
      i.target_type,
      COALESCE(dt.inn_es, ft.name_es, i.target_drug_id, i.target_family_id) AS target_name_es,
      dt.monograph_status AS target_monograph_status,
      i.severity_tier,
      (
        public._vademecum_slug(da.inn_es)
        || '-y-'
        || public._vademecum_slug(COALESCE(dt.inn_es, ft.name_es, i.target_drug_id, i.target_family_id))
      ) AS base_slug,
      count(*) OVER (
        PARTITION BY (
          public._vademecum_slug(da.inn_es)
          || '-y-'
          || public._vademecum_slug(COALESCE(dt.inn_es, ft.name_es, i.target_drug_id, i.target_family_id))
        )
      ) AS slug_collision_count
    FROM public.vademecum_drug_interactions i
    JOIN public.vademecum_active_ingredients da ON da.id = i.drug_a_id
    LEFT JOIN public.vademecum_active_ingredients dt ON dt.id = i.target_drug_id
    LEFT JOIN public.vademecum_drug_families ft ON ft.id = i.target_family_id
    WHERE i.publication_status = 'approved_published'
  )
  SELECT jsonb_build_object(
    'id', d.id,
    'care_country', d.care_country,
    'public_profile_slug', COALESCE(d.public_profile_slug, app_private.doctor_slug_base(p.first_name, p.last_name)),
    'public_profile_published_at', d.public_profile_published_at,
    'public_profile_updated_at', d.public_profile_updated_at,
    'first_name', p.first_name,
    'last_name', p.last_name,
    'avatar_url', p.avatar_url,
    'specialty', d.specialty,
    'subspecialty', d.subspecialty,
    'bio', d.bio,
    'years_experience', d.years_experience,
    'public_profile_accepts_consultations', (
      d.public_profile_accepts_consultations
      AND app_private.is_doctor_dispatch_approved(d.id)
    ),
    'public_profile_headline', NULLIF(pg_catalog.btrim(d.public_profile_headline), ''),
    'education', COALESCE(d.education, '[]'::jsonb),
    'certifications', COALESCE(d.certifications, '[]'::jsonb),
    'clinical_focus_areas', COALESCE(d.clinical_focus_areas, '[]'::jsonb),
    'professional_experience', COALESCE(d.professional_experience, '[]'::jsonb),
    'academic_activity', COALESCE(d.academic_activity, '[]'::jsonb),
    'languages', COALESCE(d.languages, '[]'::jsonb),
    'rqe_number', CASE WHEN d.care_country = 'BR' THEN NULLIF(pg_catalog.btrim(d.rqe_number), '') END,
    'uf_brazil', CASE WHEN d.care_country = 'BR' THEN NULLIF(pg_catalog.btrim(d.uf_brazil), '') END,
    'enrollment_jurisdiction', CASE WHEN d.care_country = 'AR' THEN NULLIF(pg_catalog.btrim(d.enrollment_jurisdiction), '') END,
    'licenses', (
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object('license_type', l.license_type, 'license_number', l.license_number)
          ORDER BY l.license_type, l.license_number
        ),
        '[]'::jsonb
      )
      FROM public.doctor_licenses l
      WHERE l.doctor_id = d.id
        AND l.status = 'active'
        AND (
          (d.care_country = 'AR' AND l.license_type IN ('MN', 'MP'))
          OR
          (d.care_country = 'BR' AND l.license_type = 'CRM' AND l.cfm_validation_status = 'valid')
        )
    ),
    'testimonials', (
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object('comment', r.comment, 'created_at', r.created_at)
          ORDER BY r.created_at DESC
        ),
        '[]'::jsonb
      )
      FROM public.doctor_reviews r
      JOIN public.appointments a ON a.id = r.appointment_id
      WHERE r.doctor_id = d.id
        AND r.status::text = 'approved'
        AND a.status::text = 'completed'
        AND NULLIF(pg_catalog.btrim(r.comment), '') IS NOT NULL
    ),
    'vademecum_validations', (
      SELECT jsonb_build_object(
        'total_active', count(*)::integer,
        'last_validated_at', max(v.updated_at),
        'recent', COALESCE(
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'interaction_id', r.interaction_id,
                'slug', r.canonical_slug,
                'drug_a_name_es', r.drug_a_name_es,
                'drug_a_monograph_status', r.drug_a_monograph_status,
                'target_type', r.target_type,
                'target_name_es', r.target_name_es,
                'target_monograph_status', r.target_monograph_status,
                'severity_tier', r.severity_tier,
                'verdict', r.verdict,
                'nuance_comment', r.nuance_comment,
                'validated_at', r.validated_at,
                'updated_at', r.updated_at
              )
              ORDER BY r.updated_at DESC, r.interaction_id ASC
            )
            FROM (
              SELECT
                ps.id AS interaction_id,
                CASE
                  WHEN ps.slug_collision_count > 1 THEN ps.base_slug || '-' || pg_catalog.lower(ps.id)
                  ELSE ps.base_slug
                END AS canonical_slug,
                ps.drug_a_name_es,
                ps.drug_a_monograph_status,
                ps.target_type,
                ps.target_name_es,
                ps.target_monograph_status,
                ps.severity_tier,
                v2.verdict,
                v2.nuance_comment,
                v2.created_at AS validated_at,
                v2.updated_at
              FROM public.vademecum_interaction_validations v2
              JOIN published_slugs ps ON ps.id = v2.interaction_id
              WHERE v2.doctor_id = d.id
                AND v2.status = 'active'
                AND v2.abuse_flag_active IS FALSE
              ORDER BY v2.updated_at DESC, ps.id ASC
              LIMIT 50
            ) r
          ),
          '[]'::jsonb
        )
      )
      FROM public.vademecum_interaction_validations v
      JOIN published_slugs ps_all ON ps_all.id = v.interaction_id
      WHERE v.doctor_id = d.id
        AND v.status = 'active'
        AND v.abuse_flag_active IS FALSE
    )
  )
  FROM public.doctors d
  JOIN public.profiles p ON p.user_id = d.user_id
  WHERE d.id = p_doctor_id
    AND d.active IS TRUE
    AND d.care_country IN ('AR', 'BR')
    AND p.active IS TRUE
    AND p.deleted_at IS NULL
    AND COALESCE(p.is_qa, FALSE) IS FALSE
    AND p.role IN ('doctor', 'organization_admin', 'platform_admin', 'admin')
    AND d.public_profile_enabled IS TRUE
    AND COALESCE(d.public_profile_opt_out, FALSE) IS FALSE
    AND app_private.has_verified_doctor_license(d.id);
$public_profile$;

CREATE OR REPLACE FUNCTION public.get_public_doctor_profile_by_slug(
  p_care_country text,
  p_slug text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_country text := pg_catalog.upper(NULLIF(pg_catalog.btrim(COALESCE(p_care_country, '')), ''));
  v_slug text := pg_catalog.lower(NULLIF(pg_catalog.btrim(COALESCE(p_slug, '')), ''));
  v_doctor_id uuid;
  v_uuid_text text;
BEGIN
  IF v_country IS NULL
     OR v_country NOT IN ('AR', 'BR')
     OR v_slug IS NULL
     OR pg_catalog.length(v_slug) > 180 THEN
    RETURN NULL;
  END IF;

  -- Step A: Direct index lookup by clean country-scoped slug
  SELECT d.id
  INTO v_doctor_id
  FROM public.doctors d
  JOIN public.profiles p ON p.user_id = d.user_id
  WHERE d.care_country = v_country
    AND d.public_profile_slug = v_slug
    AND d.active IS TRUE
    AND d.public_profile_enabled IS TRUE
    AND COALESCE(d.public_profile_opt_out, FALSE) IS FALSE
    AND p.active IS TRUE
    AND p.deleted_at IS NULL
    AND COALESCE(p.is_qa, FALSE) IS FALSE
    AND p.role IN ('doctor', 'organization_admin', 'platform_admin', 'admin')
    AND app_private.has_verified_doctor_license(d.id)
  LIMIT 1;

  -- Step B: Legacy UUID suffix compatibility for canonical 301 redirects
  IF v_doctor_id IS NULL THEN
    v_uuid_text := (
      pg_catalog.regexp_match(
        v_slug,
        '(?:^|-)([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$'
      )
    )[1];

    IF v_uuid_text IS NOT NULL THEN
      SELECT d.id
      INTO v_doctor_id
      FROM public.doctors d
      WHERE d.id = v_uuid_text::uuid
        AND d.care_country = v_country
      LIMIT 1;
    END IF;
  END IF;

  IF v_doctor_id IS NULL THEN
    RETURN NULL;
  END IF;

  RETURN public.get_public_doctor_profile(v_doctor_id);
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. PUBLIC SSR RPCs: INCLUDE public_profile_slug + QA/OPT-OUT FILTERS
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.list_public_vademecum_interactions(
    p_severity     text DEFAULT NULL,
    p_target_type  text DEFAULT NULL,
    p_search       text DEFAULT NULL,
    p_limit        integer DEFAULT 30,
    p_offset       integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_severity text := NULLIF(pg_catalog.btrim(COALESCE(p_severity, '')), '');
    v_target_type text := NULLIF(pg_catalog.btrim(COALESCE(p_target_type, '')), '');
    v_search_norm text := public._vademecum_norm(COALESCE(p_search, ''));
    v_limit integer := LEAST(100, GREATEST(1, COALESCE(p_limit, 30)));
    v_offset integer := GREATEST(0, COALESCE(p_offset, 0));
    v_top_limit integer := public.get_vademecum_top_featured_limit();
    v_coverage jsonb;
    v_total integer := 0;
    v_items jsonb := '[]'::jsonb;
BEGIN
    IF v_severity IS NOT NULL AND v_severity NOT IN ('contraindicated', 'major_action_required', 'moderate_monitor', 'minor') THEN
        RAISE EXCEPTION 'invalid_severity_filter' USING ERRCODE = '22023';
    END IF;

    IF v_target_type IS NOT NULL AND v_target_type NOT IN ('drug', 'family') THEN
        RAISE EXCEPTION 'invalid_target_type_filter' USING ERRCODE = '22023';
    END IF;

    WITH published AS (
        SELECT
            i.id,
            i.target_type,
            i.severity_tier,
            (da.monograph_status = 'interaction_trigger' OR COALESCE(dt.monograph_status, '') = 'interaction_trigger') AS has_trigger
        FROM public.vademecum_drug_interactions i
        JOIN public.vademecum_active_ingredients da ON da.id = i.drug_a_id
        LEFT JOIN public.vademecum_active_ingredients dt ON dt.id = i.target_drug_id
        WHERE i.publication_status = 'approved_published'
    ),
    active_vals AS (
        SELECT
            v.interaction_id,
            v.doctor_id,
            v.verdict,
            v.updated_at
        FROM public.vademecum_interaction_validations v
        JOIN published p ON p.id = v.interaction_id
        JOIN public.doctors d ON d.id = v.doctor_id
        WHERE v.status = 'active'
          AND v.abuse_flag_active IS FALSE
          AND d.active IS TRUE
          AND app_private.has_verified_doctor_license(d.id)
    ),
    per_interaction AS (
        SELECT
            p.id,
            p.severity_tier,
            count(av.doctor_id)::integer AS val_count,
            bool_or(av.verdict IN ('correct_with_nuance', 'incorrect')) AS has_disagreement
        FROM published p
        LEFT JOIN active_vals av ON av.interaction_id = p.id
        GROUP BY p.id, p.severity_tier
    ),
    severity_agg AS (
        SELECT
            pi.severity_tier,
            count(*)::integer AS total,
            count(*) FILTER (WHERE pi.val_count > 0)::integer AS validated
        FROM per_interaction pi
        GROUP BY pi.severity_tier
    )
    SELECT jsonb_build_object(
        'total_published_interactions', (SELECT count(*)::integer FROM published),
        'validated_interactions_count', (SELECT count(*)::integer FROM per_interaction WHERE val_count > 0),
        'interactions_with_disagreement_count', (SELECT count(*)::integer FROM per_interaction WHERE COALESCE(has_disagreement, false)),
        'total_active_validations', (SELECT count(*)::integer FROM active_vals),
        'active_validators_count', (SELECT count(DISTINCT doctor_id)::integer FROM active_vals),
        'featured_validators_limit', v_top_limit,
        'last_activity_at', (SELECT max(updated_at) FROM active_vals),
        'by_severity', COALESCE(
            (
                SELECT jsonb_object_agg(
                    sa.severity_tier,
                    jsonb_build_object('total', sa.total, 'validated', sa.validated)
                )
                FROM severity_agg sa
            ),
            '{}'::jsonb
        ),
        'by_target_type', jsonb_build_object(
            'drug', (SELECT count(*)::integer FROM published WHERE target_type = 'drug'),
            'family', (SELECT count(*)::integer FROM published WHERE target_type = 'family'),
            'trigger_involved', (SELECT count(*)::integer FROM published WHERE has_trigger IS TRUE)
        )
    )
    INTO v_coverage;

    WITH published_base AS (
        SELECT
            i.id,
            i.drug_a_id,
            da.inn_es AS drug_a_name_es,
            da.inn_en AS drug_a_name_en,
            da.dcb_pt AS drug_a_dcb_pt,
            da.monograph_status AS drug_a_monograph_status,
            da.guardia_priority AS drug_a_priority,
            i.target_type,
            i.target_drug_id,
            dt.inn_es AS target_drug_name_es,
            dt.inn_en AS target_drug_name_en,
            dt.dcb_pt AS target_drug_dcb_pt,
            dt.monograph_status AS target_drug_monograph_status,
            i.target_family_id,
            ft.name_es AS target_family_name_es,
            i.interaction_type,
            i.severity_tier,
            i.clinical_consequence,
            i.action_now,
            i.updated_at,
            (
                public._vademecum_slug(da.inn_es)
                || '-y-'
                || public._vademecum_slug(COALESCE(dt.inn_es, ft.name_es, i.target_drug_id, i.target_family_id))
            ) AS base_slug,
            count(*) OVER (
                PARTITION BY (
                    public._vademecum_slug(da.inn_es)
                    || '-y-'
                    || public._vademecum_slug(COALESCE(dt.inn_es, ft.name_es, i.target_drug_id, i.target_family_id))
                )
            ) AS slug_collision_count
        FROM public.vademecum_drug_interactions i
        JOIN public.vademecum_active_ingredients da ON da.id = i.drug_a_id
        LEFT JOIN public.vademecum_active_ingredients dt ON dt.id = i.target_drug_id
        LEFT JOIN public.vademecum_drug_families ft ON ft.id = i.target_family_id
        WHERE i.publication_status = 'approved_published'
    ),
    filtered AS (
        SELECT
            pb.*,
            CASE
                WHEN pb.slug_collision_count > 1 THEN pb.base_slug || '-' || pg_catalog.lower(pb.id)
                ELSE pb.base_slug
            END AS canonical_slug,
            COALESCE(stats.total_validations, 0) AS total_validations,
            COALESCE(stats.correct_count, 0) AS correct_count,
            COALESCE(stats.correct_with_nuance_count, 0) AS correct_with_nuance_count,
            COALESCE(stats.incorrect_count, 0) AS incorrect_count,
            stats.last_validated_at
        FROM published_base pb
        LEFT JOIN LATERAL (
            SELECT
                count(*)::integer AS total_validations,
                count(*) FILTER (WHERE v.verdict = 'correct')::integer AS correct_count,
                count(*) FILTER (WHERE v.verdict = 'correct_with_nuance')::integer AS correct_with_nuance_count,
                count(*) FILTER (WHERE v.verdict = 'incorrect')::integer AS incorrect_count,
                max(v.updated_at) AS last_validated_at
            FROM public.vademecum_interaction_validations v
            JOIN public.doctors d ON d.id = v.doctor_id
            WHERE v.interaction_id = pb.id
              AND v.status = 'active'
              AND v.abuse_flag_active IS FALSE
              AND d.active IS TRUE
              AND app_private.has_verified_doctor_license(d.id)
        ) stats ON true
        WHERE (v_severity IS NULL OR pb.severity_tier = v_severity)
          AND (v_target_type IS NULL OR pb.target_type = v_target_type)
          AND (
              v_search_norm = ''
              OR pg_catalog.strpos(public._vademecum_norm(pb.id), v_search_norm) > 0
              OR pg_catalog.strpos(public._vademecum_norm(pb.drug_a_name_es), v_search_norm) > 0
              OR pg_catalog.strpos(public._vademecum_norm(pb.drug_a_name_en), v_search_norm) > 0
              OR pg_catalog.strpos(public._vademecum_norm(COALESCE(pb.drug_a_dcb_pt, '')), v_search_norm) > 0
              OR pg_catalog.strpos(public._vademecum_norm(COALESCE(pb.target_drug_name_es, '')), v_search_norm) > 0
              OR pg_catalog.strpos(public._vademecum_norm(COALESCE(pb.target_drug_name_en, '')), v_search_norm) > 0
              OR pg_catalog.strpos(public._vademecum_norm(COALESCE(pb.target_drug_dcb_pt, '')), v_search_norm) > 0
              OR pg_catalog.strpos(public._vademecum_norm(COALESCE(pb.target_family_name_es, '')), v_search_norm) > 0
              OR pg_catalog.strpos(public._vademecum_norm(pb.clinical_consequence), v_search_norm) > 0
          )
    ),
    paged AS (
        SELECT *
        FROM filtered f
        ORDER BY
            CASE f.severity_tier
                WHEN 'contraindicated' THEN 1
                WHEN 'major_action_required' THEN 2
                WHEN 'moderate_monitor' THEN 3
                ELSE 4
            END ASC,
            f.total_validations DESC,
            CASE f.drug_a_priority
                WHEN 'critical' THEN 1
                WHEN 'high' THEN 2
                WHEN 'medium' THEN 3
                ELSE 4
            END ASC,
            f.id ASC
        LIMIT v_limit OFFSET v_offset
    )
    SELECT
        (SELECT count(*)::integer FROM filtered),
        COALESCE(
            (
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'id', p.id,
                        'slug', p.canonical_slug,
                        'drug_a_id', p.drug_a_id,
                        'drug_a_name_es', p.drug_a_name_es,
                        'drug_a_monograph_status', p.drug_a_monograph_status,
                        'drug_a_priority', p.drug_a_priority,
                        'target_type', p.target_type,
                        'target_drug_id', p.target_drug_id,
                        'target_drug_name_es', p.target_drug_name_es,
                        'target_drug_monograph_status', p.target_drug_monograph_status,
                        'target_family_id', p.target_family_id,
                        'target_family_name_es', p.target_family_name_es,
                        'interaction_type', p.interaction_type,
                        'severity_tier', p.severity_tier,
                        'clinical_consequence', p.clinical_consequence,
                        'action_now', p.action_now,
                        'total_validations', p.total_validations,
                        'correct_count', p.correct_count,
                        'correct_with_nuance_count', p.correct_with_nuance_count,
                        'incorrect_count', p.incorrect_count,
                        'last_validated_at', p.last_validated_at,
                        'updated_at', p.updated_at,
                        'featured_validator', CASE
                            WHEN top_val.doctor_id IS NOT NULL THEN jsonb_build_object(
                                'doctor_id', top_val.doctor_id,
                                'public_profile_slug', top_val.public_profile_slug,
                                'first_name', top_val.first_name,
                                'last_name', top_val.last_name,
                                'full_name', top_val.full_name,
                                'care_country', top_val.care_country
                            )
                            ELSE NULL
                        END
                    )
                    ORDER BY
                        CASE p.severity_tier
                            WHEN 'contraindicated' THEN 1
                            WHEN 'major_action_required' THEN 2
                            WHEN 'moderate_monitor' THEN 3
                            ELSE 4
                        END ASC,
                        p.total_validations DESC,
                        CASE p.drug_a_priority
                            WHEN 'critical' THEN 1
                            WHEN 'high' THEN 2
                            WHEN 'medium' THEN 3
                            ELSE 4
                        END ASC,
                        p.id ASC
                )
                FROM paged p
                LEFT JOIN LATERAL (
                    SELECT
                        v.doctor_id,
                        COALESCE(d.public_profile_slug, app_private.doctor_slug_base(pr.first_name, pr.last_name)) AS public_profile_slug,
                        pr.first_name,
                        pr.last_name,
                        pg_catalog.btrim(pg_catalog.concat_ws(' ', NULLIF(pg_catalog.btrim(pr.first_name), ''), NULLIF(pg_catalog.btrim(pr.last_name), ''))) AS full_name,
                        d.care_country
                    FROM public.vademecum_interaction_validations v
                    JOIN public.doctors d ON d.id = v.doctor_id
                    JOIN public.profiles pr ON pr.user_id = d.user_id
                    WHERE v.interaction_id = p.id
                      AND v.status = 'active'
                      AND v.abuse_flag_active IS FALSE
                      AND d.active IS TRUE
                      AND d.public_profile_enabled IS TRUE
                      AND COALESCE(d.public_profile_opt_out, FALSE) IS FALSE
                      AND d.care_country IN ('AR', 'BR')
                      AND pr.active IS TRUE
                      AND pr.deleted_at IS NULL
                      AND COALESCE(pr.is_qa, FALSE) IS FALSE
                      AND app_private.has_verified_doctor_license(d.id)
                    ORDER BY
                        CASE WHEN v.nuance_comment IS NOT NULL THEN 1 ELSE 0 END DESC,
                        v.created_at ASC,
                        v.doctor_id ASC
                    LIMIT 1
                ) top_val ON p.total_validations > 0
            ),
            '[]'::jsonb
        )
    INTO v_total, v_items;

    RETURN jsonb_build_object(
        'items', v_items,
        'total', v_total,
        'limit', v_limit,
        'offset', v_offset,
        'featured_validators_limit', v_top_limit,
        'coverage', v_coverage
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_public_vademecum_interaction(
    p_slug_or_id text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_key text := pg_catalog.lower(NULLIF(pg_catalog.btrim(COALESCE(p_slug_or_id, '')), ''));
    v_interaction_id text;
    v_canonical_slug text;
    v_top_limit integer := public.get_vademecum_top_featured_limit();
    v_interaction jsonb;
    v_summary jsonb;
    v_featured jsonb;
    v_disagreements jsonb;
    v_related jsonb;
    v_drug_a_id text;
    v_target_drug_id text;
    v_target_family_id text;
BEGIN
    IF v_key IS NULL THEN
        RETURN NULL;
    END IF;

    WITH published_slugs AS (
        SELECT
            i.id,
            i.target_type,
            i.drug_a_id,
            i.target_drug_id,
            i.target_family_id,
            (
                public._vademecum_slug(da.inn_es)
                || '-y-'
                || public._vademecum_slug(COALESCE(dt.inn_es, ft.name_es, i.target_drug_id, i.target_family_id))
            ) AS base_slug,
            CASE
                WHEN i.target_type = 'drug' AND dt.inn_es IS NOT NULL
                    THEN public._vademecum_slug(dt.inn_es) || '-y-' || public._vademecum_slug(da.inn_es)
                ELSE NULL
            END AS reverse_slug,
            count(*) OVER (
                PARTITION BY (
                    public._vademecum_slug(da.inn_es)
                    || '-y-'
                    || public._vademecum_slug(COALESCE(dt.inn_es, ft.name_es, i.target_drug_id, i.target_family_id))
                )
            ) AS slug_collision_count
        FROM public.vademecum_drug_interactions i
        JOIN public.vademecum_active_ingredients da ON da.id = i.drug_a_id
        LEFT JOIN public.vademecum_active_ingredients dt ON dt.id = i.target_drug_id
        LEFT JOIN public.vademecum_drug_families ft ON ft.id = i.target_family_id
        WHERE i.publication_status = 'approved_published'
    ),
    resolved AS (
        SELECT
            ps.id,
            CASE
                WHEN ps.slug_collision_count > 1 THEN ps.base_slug || '-' || pg_catalog.lower(ps.id)
                ELSE ps.base_slug
            END AS canonical_slug,
            ps.reverse_slug,
            ps.drug_a_id,
            ps.target_drug_id,
            ps.target_family_id
        FROM published_slugs ps
    )
    SELECT r.id, r.canonical_slug, r.drug_a_id, r.target_drug_id, r.target_family_id
    INTO v_interaction_id, v_canonical_slug, v_drug_a_id, v_target_drug_id, v_target_family_id
    FROM resolved r
    WHERE r.canonical_slug = v_key
       OR r.reverse_slug = v_key
       OR pg_catalog.lower(r.id) = v_key
    ORDER BY
        CASE
            WHEN r.canonical_slug = v_key THEN 1
            WHEN pg_catalog.lower(r.id) = v_key THEN 2
            ELSE 3
        END ASC,
        r.id ASC
    LIMIT 1;

    IF v_interaction_id IS NULL THEN
        RETURN NULL;
    END IF;

    SELECT jsonb_build_object(
        'id', i.id,
        'source_chapter_id', i.source_chapter_id,
        'source_chapter_title', ch.title,
        'source_pages', i.source_pages,
        'source_section', i.source_section,
        'drug_a_id', i.drug_a_id,
        'drug_a_name_es', da.inn_es,
        'drug_a_monograph_status', da.monograph_status,
        'drug_a_dcb_pt', da.dcb_pt,
        'target_type', i.target_type,
        'target_drug_id', i.target_drug_id,
        'target_drug_name_es', dt.inn_es,
        'target_drug_monograph_status', dt.monograph_status,
        'target_drug_dcb_pt', dt.dcb_pt,
        'target_family_id', i.target_family_id,
        'target_family_name_es', ft.name_es,
        'interaction_type', i.interaction_type,
        'severity_tier', i.severity_tier,
        'clinical_consequence', i.clinical_consequence,
        'onset_window', i.onset_window,
        'action_now', i.action_now,
        'monitoring_required', i.monitoring_required,
        'patient_risk_modifiers', COALESCE(i.patient_risk_modifiers, '{}'::text[]),
        'mechanism', i.mechanism,
        'aucr_or_magnitude', i.aucr_or_magnitude,
        'evidence_level', i.evidence_level,
        'bibliographic_ref', i.bibliographic_ref,
        'updated_at', i.updated_at
    )
    INTO v_interaction
    FROM public.vademecum_drug_interactions i
    JOIN public.vademecum_chapters ch ON ch.id = i.source_chapter_id
    JOIN public.vademecum_active_ingredients da ON da.id = i.drug_a_id
    LEFT JOIN public.vademecum_active_ingredients dt ON dt.id = i.target_drug_id
    LEFT JOIN public.vademecum_drug_families ft ON ft.id = i.target_family_id
    WHERE i.id = v_interaction_id
      AND i.publication_status = 'approved_published';

    SELECT jsonb_build_object(
        'total_validations', count(*)::integer,
        'correct_count', count(*) FILTER (WHERE v.verdict = 'correct')::integer,
        'correct_with_nuance_count', count(*) FILTER (WHERE v.verdict = 'correct_with_nuance')::integer,
        'incorrect_count', count(*) FILTER (WHERE v.verdict = 'incorrect')::integer,
        'last_validated_at', max(v.updated_at),
        'featured_validators_limit', v_top_limit
    )
    INTO v_summary
    FROM public.vademecum_interaction_validations v
    JOIN public.doctors d ON d.id = v.doctor_id
    WHERE v.interaction_id = v_interaction_id
      AND v.status = 'active'
      AND v.abuse_flag_active IS FALSE
      AND d.active IS TRUE
      AND app_private.has_verified_doctor_license(d.id);

    WITH doctor_activity AS (
        SELECT av.doctor_id, count(*)::integer AS active_total
        FROM public.vademecum_interaction_validations av
        JOIN public.vademecum_drug_interactions ai ON ai.id = av.interaction_id
        WHERE av.status = 'active'
          AND av.abuse_flag_active IS FALSE
          AND ai.publication_status = 'approved_published'
        GROUP BY av.doctor_id
    ),
    ranked_featured AS (
        SELECT
            row_number() OVER (
                ORDER BY
                    CASE WHEN v.nuance_comment IS NOT NULL THEN 1 ELSE 0 END DESC,
                    COALESCE(da.active_total, 0) DESC,
                    v.created_at ASC,
                    v.doctor_id ASC
            ) AS featured_rank,
            v.doctor_id,
            COALESCE(d.public_profile_slug, app_private.doctor_slug_base(p.first_name, p.last_name)) AS public_profile_slug,
            p.first_name,
            p.last_name,
            pg_catalog.btrim(pg_catalog.concat_ws(' ', NULLIF(pg_catalog.btrim(p.first_name), ''), NULLIF(pg_catalog.btrim(p.last_name), ''))) AS full_name,
            p.avatar_url,
            d.specialty,
            d.care_country,
            CASE WHEN d.care_country = 'BR' THEN NULLIF(pg_catalog.btrim(d.uf_brazil), '') END AS uf_brazil,
            CASE WHEN d.care_country = 'AR' THEN NULLIF(pg_catalog.btrim(d.enrollment_jurisdiction), '') END AS enrollment_jurisdiction,
            CASE WHEN d.care_country = 'BR' THEN NULLIF(pg_catalog.btrim(d.rqe_number), '') END AS rqe_number,
            COALESCE(
                (
                    SELECT jsonb_agg(
                        jsonb_build_object('license_type', l.license_type, 'license_number', l.license_number)
                        ORDER BY l.license_type, l.license_number
                    )
                    FROM public.doctor_licenses l
                    WHERE l.doctor_id = d.id
                      AND l.status = 'active'
                      AND (
                          (d.care_country = 'AR' AND l.license_type IN ('MN', 'MP'))
                          OR (d.care_country = 'BR' AND l.license_type = 'CRM' AND l.cfm_validation_status = 'valid')
                      )
                ),
                '[]'::jsonb
            ) AS licenses,
            v.verdict,
            v.nuance_comment,
            v.created_at,
            v.updated_at,
            COALESCE(da.active_total, 0) AS active_validations_total
        FROM public.vademecum_interaction_validations v
        JOIN public.doctors d ON d.id = v.doctor_id
        JOIN public.profiles p ON p.user_id = d.user_id
        LEFT JOIN doctor_activity da ON da.doctor_id = v.doctor_id
        WHERE v.interaction_id = v_interaction_id
          AND v.status = 'active'
          AND v.abuse_flag_active IS FALSE
          AND d.active IS TRUE
          AND d.public_profile_enabled IS TRUE
          AND COALESCE(d.public_profile_opt_out, FALSE) IS FALSE
          AND d.care_country IN ('AR', 'BR')
          AND p.active IS TRUE
          AND p.deleted_at IS NULL
          AND COALESCE(p.is_qa, FALSE) IS FALSE
          AND app_private.has_verified_doctor_license(d.id)
        ORDER BY
            CASE WHEN v.nuance_comment IS NOT NULL THEN 1 ELSE 0 END DESC,
            COALESCE(da.active_total, 0) DESC,
            v.created_at ASC,
            v.doctor_id ASC
        LIMIT v_top_limit
    )
    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'doctor_id', rf.doctor_id,
                'public_profile_slug', rf.public_profile_slug,
                'first_name', rf.first_name,
                'last_name', rf.last_name,
                'full_name', rf.full_name,
                'avatar_url', rf.avatar_url,
                'specialty', rf.specialty,
                'care_country', rf.care_country,
                'uf_brazil', rf.uf_brazil,
                'enrollment_jurisdiction', rf.enrollment_jurisdiction,
                'rqe_number', rf.rqe_number,
                'licenses', rf.licenses,
                'verdict', rf.verdict,
                'nuance_comment', rf.nuance_comment,
                'created_at', rf.created_at,
                'updated_at', rf.updated_at,
                'active_validations_total', rf.active_validations_total
            )
            ORDER BY rf.featured_rank ASC
        ),
        '[]'::jsonb
    )
    INTO v_featured
    FROM ranked_featured rf;

    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'verdict', dn.verdict,
                'nuance_comment', dn.nuance_comment,
                'updated_at', dn.updated_at,
                'is_public_validator', dn.is_public_validator,
                'doctor_id', CASE WHEN dn.is_public_validator THEN dn.doctor_id ELSE NULL END,
                'public_profile_slug', CASE WHEN dn.is_public_validator THEN dn.public_profile_slug ELSE NULL END,
                'first_name', CASE WHEN dn.is_public_validator THEN dn.first_name ELSE NULL END,
                'last_name', CASE WHEN dn.is_public_validator THEN dn.last_name ELSE NULL END,
                'full_name', CASE WHEN dn.is_public_validator THEN dn.full_name ELSE NULL END,
                'specialty', CASE WHEN dn.is_public_validator THEN dn.specialty ELSE NULL END,
                'care_country', CASE WHEN dn.is_public_validator THEN dn.care_country ELSE NULL END,
                'uf_brazil', CASE WHEN dn.is_public_validator THEN dn.uf_brazil ELSE NULL END,
                'enrollment_jurisdiction', CASE WHEN dn.is_public_validator THEN dn.enrollment_jurisdiction ELSE NULL END,
                'licenses', CASE WHEN dn.is_public_validator THEN dn.licenses ELSE '[]'::jsonb END
            )
            ORDER BY
                CASE WHEN dn.verdict = 'incorrect' THEN 0 ELSE 1 END ASC,
                dn.updated_at DESC
        ),
        '[]'::jsonb
    )
    INTO v_disagreements
    FROM (
        SELECT
            v.verdict,
            v.nuance_comment,
            v.updated_at,
            (
                d.public_profile_enabled IS TRUE
                AND COALESCE(d.public_profile_opt_out, FALSE) IS FALSE
                AND d.care_country IN ('AR', 'BR')
                AND p.active IS TRUE
                AND p.deleted_at IS NULL
                AND COALESCE(p.is_qa, FALSE) IS FALSE
            ) AS is_public_validator,
            v.doctor_id,
            COALESCE(d.public_profile_slug, app_private.doctor_slug_base(p.first_name, p.last_name)) AS public_profile_slug,
            p.first_name,
            p.last_name,
            pg_catalog.btrim(pg_catalog.concat_ws(' ', NULLIF(pg_catalog.btrim(p.first_name), ''), NULLIF(pg_catalog.btrim(p.last_name), ''))) AS full_name,
            d.specialty,
            d.care_country,
            CASE WHEN d.care_country = 'BR' THEN NULLIF(pg_catalog.btrim(d.uf_brazil), '') END AS uf_brazil,
            CASE WHEN d.care_country = 'AR' THEN NULLIF(pg_catalog.btrim(d.enrollment_jurisdiction), '') END AS enrollment_jurisdiction,
            COALESCE(
                (
                    SELECT jsonb_agg(
                        jsonb_build_object('license_type', l.license_type, 'license_number', l.license_number)
                        ORDER BY l.license_type, l.license_number
                    )
                    FROM public.doctor_licenses l
                    WHERE l.doctor_id = d.id
                      AND l.status = 'active'
                      AND (
                          (d.care_country = 'AR' AND l.license_type IN ('MN', 'MP'))
                          OR (d.care_country = 'BR' AND l.license_type = 'CRM' AND l.cfm_validation_status = 'valid')
                      )
                ),
                '[]'::jsonb
            ) AS licenses
        FROM public.vademecum_interaction_validations v
        JOIN public.doctors d ON d.id = v.doctor_id
        JOIN public.profiles p ON p.user_id = d.user_id
        WHERE v.interaction_id = v_interaction_id
          AND v.status = 'active'
          AND v.abuse_flag_active IS FALSE
          AND v.verdict IN ('correct_with_nuance', 'incorrect')
          AND v.nuance_comment IS NOT NULL
          AND d.active IS TRUE
          AND app_private.has_verified_doctor_license(d.id)
        ORDER BY
            CASE WHEN v.verdict = 'incorrect' THEN 0 ELSE 1 END ASC,
            v.updated_at DESC
        LIMIT 50
    ) dn;

    WITH published_slugs AS (
        SELECT
            i.id,
            i.drug_a_id,
            da.inn_es AS drug_a_name_es,
            da.monograph_status AS drug_a_monograph_status,
            i.target_type,
            i.target_drug_id,
            i.target_family_id,
            COALESCE(dt.inn_es, ft.name_es, i.target_drug_id, i.target_family_id) AS target_name_es,
            dt.monograph_status AS target_monograph_status,
            i.severity_tier,
            (
                public._vademecum_slug(da.inn_es)
                || '-y-'
                || public._vademecum_slug(COALESCE(dt.inn_es, ft.name_es, i.target_drug_id, i.target_family_id))
            ) AS base_slug,
            count(*) OVER (
                PARTITION BY (
                    public._vademecum_slug(da.inn_es)
                    || '-y-'
                    || public._vademecum_slug(COALESCE(dt.inn_es, ft.name_es, i.target_drug_id, i.target_family_id))
                )
            ) AS slug_collision_count
        FROM public.vademecum_drug_interactions i
        JOIN public.vademecum_active_ingredients da ON da.id = i.drug_a_id
        LEFT JOIN public.vademecum_active_ingredients dt ON dt.id = i.target_drug_id
        LEFT JOIN public.vademecum_drug_families ft ON ft.id = i.target_family_id
        WHERE i.publication_status = 'approved_published'
    ),
    related AS (
        SELECT
            ps.id,
            CASE
                WHEN ps.slug_collision_count > 1 THEN ps.base_slug || '-' || pg_catalog.lower(ps.id)
                ELSE ps.base_slug
            END AS canonical_slug,
            ps.drug_a_name_es,
            ps.drug_a_monograph_status,
            ps.target_type,
            ps.target_name_es,
            ps.target_monograph_status,
            ps.severity_tier,
            COALESCE(
                (
                    SELECT count(*)::integer
                    FROM public.vademecum_interaction_validations v
                    JOIN public.doctors d ON d.id = v.doctor_id
                    WHERE v.interaction_id = ps.id
                      AND v.status = 'active'
                      AND v.abuse_flag_active IS FALSE
                      AND d.active IS TRUE
                      AND app_private.has_verified_doctor_license(d.id)
                ),
                0
            ) AS total_validations
        FROM published_slugs ps
        WHERE ps.id <> v_interaction_id
          AND (
              ps.drug_a_id = v_drug_a_id
              OR (v_target_drug_id IS NOT NULL AND (ps.drug_a_id = v_target_drug_id OR ps.target_drug_id = v_target_drug_id))
              OR (ps.target_drug_id = v_drug_a_id)
              OR (v_target_family_id IS NOT NULL AND ps.target_family_id = v_target_family_id)
          )
        ORDER BY
            CASE ps.severity_tier
                WHEN 'contraindicated' THEN 1
                WHEN 'major_action_required' THEN 2
                WHEN 'moderate_monitor' THEN 3
                ELSE 4
            END ASC,
            total_validations DESC,
            ps.id ASC
        LIMIT 6
    )
    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'id', rel.id,
                'slug', rel.canonical_slug,
                'drug_a_name_es', rel.drug_a_name_es,
                'drug_a_monograph_status', rel.drug_a_monograph_status,
                'target_type', rel.target_type,
                'target_name_es', rel.target_name_es,
                'target_monograph_status', rel.target_monograph_status,
                'severity_tier', rel.severity_tier,
                'total_validations', rel.total_validations
            )
        ),
        '[]'::jsonb
    )
    INTO v_related
    FROM related rel;

    RETURN jsonb_build_object(
        'canonical_slug', v_canonical_slug,
        'has_curated_pt_translation', false,
        'interaction', v_interaction,
        'consensus', v_summary || jsonb_build_object(
            'featured_count', jsonb_array_length(v_featured),
            'featured_slots_remaining', GREATEST(0, v_top_limit - jsonb_array_length(v_featured))
        ),
        'featured_validators', v_featured,
        'disagreement_notes', v_disagreements,
        'related_interactions', v_related
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.list_public_vademecum_sitemap_entries()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    WITH published_slugs AS (
        SELECT
            i.id,
            i.updated_at,
            (
                public._vademecum_slug(da.inn_es)
                || '-y-'
                || public._vademecum_slug(COALESCE(dt.inn_es, ft.name_es, i.target_drug_id, i.target_family_id))
            ) AS base_slug,
            count(*) OVER (
                PARTITION BY (
                    public._vademecum_slug(da.inn_es)
                    || '-y-'
                    || public._vademecum_slug(COALESCE(dt.inn_es, ft.name_es, i.target_drug_id, i.target_family_id))
                )
            ) AS slug_collision_count
        FROM public.vademecum_drug_interactions i
        JOIN public.vademecum_active_ingredients da ON da.id = i.drug_a_id
        LEFT JOIN public.vademecum_active_ingredients dt ON dt.id = i.target_drug_id
        LEFT JOIN public.vademecum_drug_families ft ON ft.id = i.target_family_id
        WHERE i.publication_status = 'approved_published'
    ),
    interaction_entries AS (
        SELECT
            CASE
                WHEN ps.slug_collision_count > 1 THEN ps.base_slug || '-' || pg_catalog.lower(ps.id)
                ELSE ps.base_slug
            END AS slug,
            GREATEST(
                ps.updated_at,
                COALESCE(
                    (
                        SELECT max(v.updated_at)
                        FROM public.vademecum_interaction_validations v
                        JOIN public.doctors d ON d.id = v.doctor_id
                        WHERE v.interaction_id = ps.id
                          AND v.status = 'active'
                          AND v.abuse_flag_active IS FALSE
                          AND d.active IS TRUE
                          AND app_private.has_verified_doctor_license(d.id)
                    ),
                    ps.updated_at
                )
            ) AS lastmod
        FROM published_slugs ps
        ORDER BY slug ASC
    ),
    doctor_entries AS (
        SELECT
            d.id,
            d.care_country,
            COALESCE(d.public_profile_slug, app_private.doctor_slug_base(p.first_name, p.last_name)) AS public_profile_slug,
            p.first_name,
            p.last_name,
            GREATEST(
                COALESCE(d.public_profile_updated_at, d.public_profile_published_at, d.updated_at, now()),
                COALESCE(
                    (
                        SELECT max(v.updated_at)
                        FROM public.vademecum_interaction_validations v
                        JOIN public.vademecum_drug_interactions i ON i.id = v.interaction_id
                        WHERE v.doctor_id = d.id
                          AND v.status = 'active'
                          AND v.abuse_flag_active IS FALSE
                          AND i.publication_status = 'approved_published'
                    ),
                    COALESCE(d.public_profile_updated_at, d.public_profile_published_at, d.updated_at, now())
                )
            ) AS lastmod
        FROM public.doctors d
        JOIN public.profiles p ON p.user_id = d.user_id
        WHERE d.active IS TRUE
          AND d.care_country IN ('AR', 'BR')
          AND p.active IS TRUE
          AND p.deleted_at IS NULL
          AND COALESCE(p.is_qa, FALSE) IS FALSE
          AND p.role IN ('doctor', 'organization_admin', 'platform_admin', 'admin')
          AND d.public_profile_enabled IS TRUE
          AND COALESCE(d.public_profile_opt_out, FALSE) IS FALSE
          AND app_private.has_verified_doctor_license(d.id)
        ORDER BY d.care_country ASC, d.id ASC
    )
    SELECT jsonb_build_object(
        'interactions', COALESCE(
            (
                SELECT jsonb_agg(
                    jsonb_build_object('slug', ie.slug, 'lastmod', ie.lastmod)
                    ORDER BY ie.slug ASC
                )
                FROM interaction_entries ie
            ),
            '[]'::jsonb
        ),
        'doctors', COALESCE(
            (
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'id', de.id,
                        'public_profile_slug', de.public_profile_slug,
                        'care_country', de.care_country,
                        'first_name', de.first_name,
                        'last_name', de.last_name,
                        'lastmod', de.lastmod
                    )
                    ORDER BY de.care_country ASC, de.id ASC
                )
                FROM doctor_entries de
            ),
            '[]'::jsonb
        )
    );
$$;

CREATE OR REPLACE FUNCTION public.list_public_vademecum_validators(
    p_limit integer DEFAULT 100
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    WITH validator_counts AS (
        SELECT
            v.doctor_id,
            count(*)::integer AS active_validations_count,
            max(v.updated_at) AS last_validated_at
        FROM public.vademecum_interaction_validations v
        JOIN public.vademecum_drug_interactions i ON i.id = v.interaction_id
        WHERE v.status = 'active'
          AND v.abuse_flag_active IS FALSE
          AND i.publication_status = 'approved_published'
        GROUP BY v.doctor_id
    ),
    public_validators AS (
        SELECT
            d.id AS doctor_id,
            COALESCE(d.public_profile_slug, app_private.doctor_slug_base(p.first_name, p.last_name)) AS public_profile_slug,
            p.first_name,
            p.last_name,
            pg_catalog.btrim(pg_catalog.concat_ws(' ', NULLIF(pg_catalog.btrim(p.first_name), ''), NULLIF(pg_catalog.btrim(p.last_name), ''))) AS full_name,
            p.avatar_url,
            d.specialty,
            d.care_country,
            CASE WHEN d.care_country = 'BR' THEN NULLIF(pg_catalog.btrim(d.uf_brazil), '') END AS uf_brazil,
            CASE WHEN d.care_country = 'AR' THEN NULLIF(pg_catalog.btrim(d.enrollment_jurisdiction), '') END AS enrollment_jurisdiction,
            COALESCE(
                (
                    SELECT jsonb_agg(
                        jsonb_build_object('license_type', l.license_type, 'license_number', l.license_number)
                        ORDER BY l.license_type, l.license_number
                    )
                    FROM public.doctor_licenses l
                    WHERE l.doctor_id = d.id
                      AND l.status = 'active'
                      AND (
                          (d.care_country = 'AR' AND l.license_type IN ('MN', 'MP'))
                          OR (d.care_country = 'BR' AND l.license_type = 'CRM' AND l.cfm_validation_status = 'valid')
                      )
                ),
                '[]'::jsonb
            ) AS licenses,
            vc.active_validations_count,
            vc.last_validated_at
        FROM validator_counts vc
        JOIN public.doctors d ON d.id = vc.doctor_id
        JOIN public.profiles p ON p.user_id = d.user_id
        WHERE d.active IS TRUE
          AND d.public_profile_enabled IS TRUE
          AND COALESCE(d.public_profile_opt_out, FALSE) IS FALSE
          AND d.care_country IN ('AR', 'BR')
          AND p.active IS TRUE
          AND p.deleted_at IS NULL
          AND COALESCE(p.is_qa, FALSE) IS FALSE
          AND app_private.has_verified_doctor_license(d.id)
        ORDER BY vc.active_validations_count DESC, vc.last_validated_at DESC, d.id ASC
        LIMIT LEAST(200, GREATEST(1, COALESCE(p_limit, 100)))
    )
    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'doctor_id', pv.doctor_id,
                'public_profile_slug', pv.public_profile_slug,
                'first_name', pv.first_name,
                'last_name', pv.last_name,
                'full_name', pv.full_name,
                'avatar_url', pv.avatar_url,
                'specialty', pv.specialty,
                'care_country', pv.care_country,
                'uf_brazil', pv.uf_brazil,
                'enrollment_jurisdiction', pv.enrollment_jurisdiction,
                'licenses', pv.licenses,
                'active_validations_count', pv.active_validations_count,
                'last_validated_at', pv.last_validated_at
            )
            ORDER BY pv.active_validations_count DESC, pv.last_validated_at DESC, pv.doctor_id ASC
        ),
        '[]'::jsonb
    )
    FROM public_validators pv;
$$;

-- ----------------------------------------------------------------------------
-- 7. LEAST-PRIVILEGE GRANTS (ZERO ANON / AUTHENTICATED / PUBLIC EXECUTE)
-- ----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION app_private.doctor_slug_base(text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.doctor_slug_base(text, text)
  TO service_role;

REVOKE ALL ON FUNCTION app_private.allocate_doctor_public_slug(uuid, text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.allocate_doctor_public_slug(uuid, text, text, text)
  TO service_role;

REVOKE ALL ON FUNCTION public.assign_doctor_public_profile_slug()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.assign_doctor_public_profile_slug()
  TO service_role;

REVOKE ALL ON FUNCTION public.get_public_doctor_profile(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_doctor_profile(uuid)
  TO service_role;

REVOKE ALL ON FUNCTION public.get_public_doctor_profile_by_slug(text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_doctor_profile_by_slug(text, text)
  TO service_role;

REVOKE ALL ON FUNCTION public.list_public_vademecum_sitemap_entries()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_public_vademecum_sitemap_entries()
  TO service_role;

REVOKE ALL ON FUNCTION public.list_public_vademecum_validators(integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_public_vademecum_validators(integer)
  TO service_role;

REVOKE ALL ON FUNCTION public.list_public_vademecum_interactions(text, text, text, integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_public_vademecum_interactions(text, text, text, integer, integer)
  TO service_role;

REVOKE ALL ON FUNCTION public.get_public_vademecum_interaction(text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_vademecum_interaction(text)
  TO service_role;

COMMIT;
