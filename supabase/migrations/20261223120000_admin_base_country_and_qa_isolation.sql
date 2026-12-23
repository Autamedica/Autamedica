-- Issue #1069: First-class base country for patients/doctors + QA data isolation
-- Preserves all existing columns and RLS guarantees while adding:
-- 1) Explicit ISO 3166-1 alpha-2 base country + provenance + preferred_locale on profiles
--    and care_country_source on patients/doctors (4 independent dimensions: country, locale, currency, timezone).
-- 2) First-class QA account flags (is_qa, qa_reason, qa_marked_at, qa_marked_by, qa_expires_at)
--    protected by triggers so non-admins cannot mutate them.
-- 3) Audited admin RPC to correct base/care country or toggle QA with mandatory reason + audit trail.
-- 4) QA isolation in market doctor directory, patient-facing visibility, and public doctor profiles.
-- 5) Zero-PII sanitation report RPC for legacy countryless records and mixed QA records.

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- 1) First-class base country, provenance, locale preference, and QA flags on public.profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS base_country_code text REFERENCES public.iso_countries(code),
  ADD COLUMN IF NOT EXISTS base_country_source text,
  ADD COLUMN IF NOT EXISTS preferred_locale text,
  ADD COLUMN IF NOT EXISTS is_qa boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS qa_marked_at timestamptz,
  ADD COLUMN IF NOT EXISTS qa_marked_by uuid REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS qa_reason text,
  ADD COLUMN IF NOT EXISTS qa_expires_at timestamptz;

ALTER TABLE public.patients
  ADD COLUMN IF NOT EXISTS care_country_source text;

ALTER TABLE public.doctors
  ADD COLUMN IF NOT EXISTS care_country_source text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND conname = 'profiles_base_country_code_iso_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_base_country_code_iso_check
      CHECK (base_country_code IS NULL OR base_country_code ~ '^[A-Z]{2}$');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND conname = 'profiles_base_country_source_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_base_country_source_check
      CHECK (
        base_country_source IS NULL
        OR base_country_source IN ('declared', 'document', 'admin', 'legacy_inferred')
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND conname = 'profiles_preferred_locale_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_preferred_locale_check
      CHECK (
        preferred_locale IS NULL
        OR preferred_locale IN ('es', 'pt', 'es-AR', 'pt-BR')
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.patients'::regclass
      AND conname = 'patients_care_country_source_check'
  ) THEN
    ALTER TABLE public.patients
      ADD CONSTRAINT patients_care_country_source_check
      CHECK (
        care_country_source IS NULL
        OR care_country_source IN ('declared', 'document', 'admin', 'legacy_inferred')
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.doctors'::regclass
      AND conname = 'doctors_care_country_source_check'
  ) THEN
    ALTER TABLE public.doctors
      ADD CONSTRAINT doctors_care_country_source_check
      CHECK (
        care_country_source IS NULL
        OR care_country_source IN ('declared', 'document', 'admin', 'legacy_inferred')
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_profiles_base_country_code
  ON public.profiles (base_country_code)
  WHERE base_country_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_is_qa
  ON public.profiles (is_qa)
  WHERE is_qa IS TRUE;

-- 2) Protect QA flags against self-tampering and record zero-PII audit entries on country/QA changes.
CREATE OR REPLACE FUNCTION app_private.guard_profile_qa_and_base_country()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  jwt_role text := COALESCE(
    NULLIF(pg_catalog.current_setting('request.jwt.claim.role', true), ''),
    auth.jwt()->>'role',
    ''
  );
  is_privileged boolean :=
    jwt_role = 'service_role'
    OR (
      session_user IN ('postgres', 'supabase_admin')
      AND auth.uid() IS NULL
      AND jwt_role NOT IN ('authenticated', 'anon')
    )
    OR public.is_system_admin();
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.is_qa IS TRUE AND NOT is_privileged THEN
      RAISE EXCEPTION 'qa_flag_admin_required' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.is_qa IS DISTINCT FROM OLD.is_qa
     OR NEW.qa_reason IS DISTINCT FROM OLD.qa_reason
     OR NEW.qa_expires_at IS DISTINCT FROM OLD.qa_expires_at
     OR NEW.qa_marked_by IS DISTINCT FROM OLD.qa_marked_by THEN
    IF NOT is_privileged THEN
      RAISE EXCEPTION 'qa_flag_admin_required' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF OLD.base_country_code IS NOT NULL
     AND NEW.base_country_code IS NULL
     AND NOT is_privileged THEN
    RAISE EXCEPTION 'base_country_cannot_be_cleared' USING ERRCODE = '42501';
  END IF;

  IF NEW.base_country_code IS DISTINCT FROM OLD.base_country_code
     OR NEW.is_qa IS DISTINCT FROM OLD.is_qa THEN
    NEW.updated_at := clock_timestamp();
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION app_private.guard_profile_qa_and_base_country() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.guard_profile_qa_and_base_country() TO service_role;

DROP TRIGGER IF EXISTS trg_profiles_guard_qa_and_base_country ON public.profiles;
CREATE TRIGGER trg_profiles_guard_qa_and_base_country
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION app_private.guard_profile_qa_and_base_country();

CREATE OR REPLACE FUNCTION app_private.audit_profile_qa_and_base_country_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.base_country_code IS DISTINCT FROM OLD.base_country_code
     OR NEW.base_country_source IS DISTINCT FROM OLD.base_country_source THEN
    INSERT INTO public.audit_logs (
      user_id,
      action,
      resource_type,
      resource_id,
      metadata
    ) VALUES (
      COALESCE(auth.uid(), NEW.qa_marked_by, NEW.user_id),
      'profile_base_country_updated',
      'profile',
      NEW.user_id,
      jsonb_build_object(
        'old_base_country_code', OLD.base_country_code,
        'new_base_country_code', NEW.base_country_code,
        'old_source', OLD.base_country_source,
        'new_source', NEW.base_country_source
      )
    );
  END IF;

  IF NEW.is_qa IS DISTINCT FROM OLD.is_qa THEN
    INSERT INTO public.audit_logs (
      user_id,
      action,
      resource_type,
      resource_id,
      metadata
    ) VALUES (
      COALESCE(auth.uid(), NEW.qa_marked_by, NEW.user_id),
      'profile_qa_flag_updated',
      'profile',
      NEW.user_id,
      jsonb_build_object(
        'old_is_qa', OLD.is_qa,
        'new_is_qa', NEW.is_qa,
        'reason', NEW.qa_reason,
        'expires_at', NEW.qa_expires_at
      )
    );
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION app_private.audit_profile_qa_and_base_country_change() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.audit_profile_qa_and_base_country_change() TO service_role;

DROP TRIGGER IF EXISTS trg_profiles_audit_qa_and_base_country ON public.profiles;
CREATE TRIGGER trg_profiles_audit_qa_and_base_country
  AFTER UPDATE ON public.profiles
  FOR EACH ROW
  WHEN (
    OLD.base_country_code IS DISTINCT FROM NEW.base_country_code
    OR OLD.base_country_source IS DISTINCT FROM NEW.base_country_source
    OR OLD.is_qa IS DISTINCT FROM NEW.is_qa
  )
  EXECUTE FUNCTION app_private.audit_profile_qa_and_base_country_change();

-- 3) Extend guard_patient_care_country to allow audited admin RPC updates
--    while retaining the exact owner-only guard for direct REST writes.
CREATE OR REPLACE FUNCTION app_private.guard_patient_care_country()
RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  admin_override boolean :=
    current_setting('autamedica.admin_country_override', true) IS NOT DISTINCT FROM OLD.id::text
    AND (
      COALESCE(auth.jwt()->>'role', '') = 'service_role'
      OR current_user IN ('postgres', 'supabase_admin')
      OR public.is_system_admin()
    );
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.care_country IS NOT NULL
     AND NEW.care_country IS DISTINCT FROM OLD.care_country THEN
    IF NOT admin_override AND (
       current_user NOT IN ('postgres','supabase_admin')
       OR auth.role() IS DISTINCT FROM 'authenticated'
       OR auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM OLD.user_id
       OR NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.care_country IS NULL
       OR current_setting('autamedica.switch_patient', true) IS DISTINCT FROM OLD.id::text
    ) THEN
      RAISE EXCEPTION 'care_country_already_selected' USING ERRCODE='42501';
    END IF;
  END IF;
  IF NEW.care_country IS NOT NULL AND (TG_OP='INSERT' OR OLD.care_country IS NULL)
     AND auth.uid() IS DISTINCT FROM NEW.user_id
     AND NOT (current_user IN ('postgres','supabase_admin') AND auth.uid() IS NULL
       AND COALESCE(auth.jwt()->>'role','') NOT IN ('authenticated','anon'))
     AND COALESCE(auth.jwt()->>'role','') <> 'service_role'
     AND NOT public.is_system_admin() THEN
    RAISE EXCEPTION 'care_country_selection_owner_required' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END;
$$;

-- 4) Audited admin RPC to update base/care country or QA status with mandatory reason.
CREATE OR REPLACE FUNCTION public.admin_update_account_country_qa(
  p_target_user_id uuid,
  p_actor_user_id uuid,
  p_reason text,
  p_base_country_code text DEFAULT NULL,
  p_care_country text DEFAULT NULL,
  p_is_qa boolean DEFAULT NULL,
  p_qa_expires_at timestamptz DEFAULT NULL,
  p_preferred_locale text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_reason text := pg_catalog.btrim(COALESCE(p_reason, ''));
  v_actor_role text;
  v_patient_id uuid;
  v_prev_override text;
  v_old_base text;
  v_old_qa boolean;
  v_old_care text;
BEGIN
  IF p_target_user_id IS NULL OR p_actor_user_id IS NULL THEN
    RAISE EXCEPTION 'target_and_actor_required' USING ERRCODE = '22023';
  END IF;

  IF pg_catalog.length(v_reason) < 8 THEN
    RAISE EXCEPTION 'audit_reason_required_min_8_chars' USING ERRCODE = '22023';
  END IF;

  SELECT role INTO v_actor_role
  FROM public.profiles
  WHERE user_id = p_actor_user_id AND active IS TRUE AND deleted_at IS NULL;

  IF v_actor_role NOT IN ('admin', 'platform_admin') THEN
    RAISE EXCEPTION 'admin_role_required' USING ERRCODE = '42501';
  END IF;

  IF p_base_country_code IS NOT NULL AND p_base_country_code !~ '^[A-Z]{2}$' THEN
    RAISE EXCEPTION 'invalid_iso_country_code' USING ERRCODE = '22023';
  END IF;

  IF p_care_country IS NOT NULL AND p_care_country NOT IN ('AR', 'BR') THEN
    RAISE EXCEPTION 'invalid_care_country' USING ERRCODE = '22023';
  END IF;

  SELECT base_country_code, is_qa
  INTO STRICT v_old_base, v_old_qa
  FROM public.profiles
  WHERE user_id = p_target_user_id
  FOR UPDATE;

  UPDATE public.profiles
  SET
    base_country_code = COALESCE(p_base_country_code, base_country_code),
    base_country_source = CASE WHEN p_base_country_code IS NOT NULL THEN 'admin' ELSE base_country_source END,
    preferred_locale = COALESCE(p_preferred_locale, preferred_locale),
    is_qa = COALESCE(p_is_qa, is_qa),
    qa_marked_at = CASE WHEN p_is_qa IS NOT NULL THEN clock_timestamp() ELSE qa_marked_at END,
    qa_marked_by = CASE WHEN p_is_qa IS NOT NULL THEN p_actor_user_id ELSE qa_marked_by END,
    qa_reason = CASE WHEN p_is_qa IS NOT NULL THEN v_reason ELSE qa_reason END,
    qa_expires_at = CASE WHEN p_is_qa IS TRUE THEN p_qa_expires_at WHEN p_is_qa IS FALSE THEN NULL ELSE qa_expires_at END,
    updated_at = clock_timestamp()
  WHERE user_id = p_target_user_id;

  IF p_care_country IS NOT NULL THEN
    SELECT id, care_country INTO v_patient_id, v_old_care
    FROM public.patients
    WHERE user_id = p_target_user_id
    FOR UPDATE;

    IF v_patient_id IS NOT NULL THEN
      v_prev_override := current_setting('autamedica.admin_country_override', true);
      PERFORM set_config('autamedica.admin_country_override', v_patient_id::text, true);
      UPDATE public.patients
      SET care_country = p_care_country, care_country_source = 'admin', updated_at = clock_timestamp()
      WHERE id = v_patient_id;
      PERFORM set_config('autamedica.admin_country_override', COALESCE(v_prev_override, ''), true);
    END IF;

    UPDATE public.doctors
    SET care_country = p_care_country, care_country_source = 'admin', updated_at = clock_timestamp()
    WHERE user_id = p_target_user_id;
  END IF;

  INSERT INTO public.audit_logs (
    user_id,
    action,
    resource_type,
    resource_id,
    metadata
  ) VALUES (
    p_actor_user_id,
    'admin_account_country_qa_updated',
    'profile',
    p_target_user_id,
    jsonb_build_object(
      'actor_role', v_actor_role,
      'reason', v_reason,
      'old_base_country_code', v_old_base,
      'new_base_country_code', COALESCE(p_base_country_code, v_old_base),
      'old_care_country', v_old_care,
      'new_care_country', COALESCE(p_care_country, v_old_care),
      'old_is_qa', v_old_qa,
      'new_is_qa', COALESCE(p_is_qa, v_old_qa),
      'qa_expires_at', p_qa_expires_at
    )
  );

  RETURN jsonb_build_object(
    'user_id', p_target_user_id,
    'base_country_code', COALESCE(p_base_country_code, v_old_base),
    'care_country', COALESCE(p_care_country, v_old_care),
    'is_qa', COALESCE(p_is_qa, v_old_qa)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_account_country_qa(uuid, uuid, text, text, text, boolean, timestamptz, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_account_country_qa(uuid, uuid, text, text, text, boolean, timestamptz, text)
  TO service_role;

-- 5) QA isolation in patient-facing doctor discovery and public SEO doctor profiles.
CREATE OR REPLACE FUNCTION public.admin_approved_market_doctors(p_country text)
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT ARRAY(
    SELECT d.id
    FROM public.doctors d
    JOIN public.profiles p ON p.user_id = d.user_id
    WHERE d.active IS TRUE
      AND d.care_country = p_country
      AND p_country IN ('AR', 'BR')
      AND p.active IS TRUE
      AND p.deleted_at IS NULL
      AND p.is_qa IS FALSE
      AND app_private.is_doctor_dispatch_approved(d.id)
  );
$$;
REVOKE ALL ON FUNCTION public.admin_approved_market_doctors(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_approved_market_doctors(text) TO service_role;

CREATE OR REPLACE FUNCTION app_private.can_view_country_doctor(p_doctor_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.doctors d
    JOIN public.profiles dp ON dp.user_id = d.user_id
    WHERE d.id = p_doctor_id AND (
      d.user_id = auth.uid()
      OR public.is_system_admin()
      OR (
        d.active IS TRUE
        AND dp.active IS TRUE
        AND dp.deleted_at IS NULL
        AND (
          dp.is_qa IS FALSE
          OR EXISTS (
            SELECT 1 FROM public.profiles vp
            WHERE vp.user_id = auth.uid() AND vp.is_qa IS TRUE
          )
        )
        AND d.care_country = app_private.viewer_care_country()
        AND app_private.is_doctor_dispatch_approved(d.id)
      )
    )
  );
$$;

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
    AND p.is_qa IS FALSE
    AND p.role IN ('doctor', 'organization_admin', 'platform_admin', 'admin')
    AND d.public_profile_enabled IS TRUE
    AND app_private.has_verified_doctor_license(d.id);
$public_profile$;

REVOKE ALL ON FUNCTION public.get_public_doctor_profile(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_doctor_profile(UUID) TO service_role;

-- 6) Read-only zero-PII sanitation report for legacy countryless records and QA accounts.
CREATE OR REPLACE FUNCTION app_private.admin_country_qa_sanitation_report()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'patients_real_total', (
      SELECT count(*) FROM public.patients pat
      LEFT JOIN public.profiles pr ON pr.user_id = pat.user_id
      WHERE COALESCE(pr.is_qa, false) IS FALSE
    ),
    'patients_real_missing_country', (
      SELECT count(*) FROM public.patients pat
      LEFT JOIN public.profiles pr ON pr.user_id = pat.user_id
      WHERE COALESCE(pr.is_qa, false) IS FALSE
        AND pat.care_country IS NULL
        AND pr.base_country_code IS NULL
    ),
    'patients_qa_total', (
      SELECT count(*) FROM public.patients pat
      JOIN public.profiles pr ON pr.user_id = pat.user_id
      WHERE pr.is_qa IS TRUE
    ),
    'doctors_real_total', (
      SELECT count(*) FROM public.doctors d
      LEFT JOIN public.profiles pr ON pr.user_id = d.user_id
      WHERE COALESCE(pr.is_qa, false) IS FALSE
    ),
    'doctors_real_missing_country', (
      SELECT count(*) FROM public.doctors d
      LEFT JOIN public.profiles pr ON pr.user_id = d.user_id
      WHERE COALESCE(pr.is_qa, false) IS FALSE
        AND d.care_country IS NULL
        AND pr.base_country_code IS NULL
    ),
    'doctors_qa_total', (
      SELECT count(*) FROM public.doctors d
      JOIN public.profiles pr ON pr.user_id = d.user_id
      WHERE pr.is_qa IS TRUE
    ),
    'qa_expired_accounts', (
      SELECT count(*) FROM public.profiles pr
      WHERE pr.is_qa IS TRUE
        AND pr.qa_expires_at IS NOT NULL
        AND pr.qa_expires_at < now()
    )
  );
$$;

REVOKE ALL ON FUNCTION app_private.admin_country_qa_sanitation_report() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.admin_country_qa_sanitation_report() TO service_role;

COMMIT;
