-- Scalable, authorized, cursor-paginated patient selector search for doctors.
--
-- Justification:
-- 1. public.patient_private_identities is revoked from authenticated roles,
--    requiring a scoped SECURITY DEFINER read path to include doctor-owned
--    eventual patients alongside profile-backed patients in a single query.
-- 2. Functional pg_trgm / digits indexes enable accent-insensitive, case-insensitive,
--    and CPF/DNI format-agnostic lookup without full-table scans or COUNT(*).
-- 3. Strictly enforces existing clinical read gates:
--    auth.uid(), active doctor, matching care_country, authorized clinical links,
--    and (is_clinically_approved_doctor() OR has_clinical_legacy_patient_read_grant()).

BEGIN;

CREATE SCHEMA IF NOT EXISTS app_private;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Immutable accent + case + whitespace normalizer suitable for GIN trigram indexes.
CREATE OR REPLACE FUNCTION app_private.normalize_patient_search_text(p_input text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $function$
  SELECT pg_catalog.regexp_replace(
    pg_catalog.btrim(
      pg_catalog.translate(
        pg_catalog.lower(COALESCE(p_input, '')),
        'áàâãäåéèêëíìîïóòôõöúùûüýÿçñÁÀÂÃÄÅÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÝŸÇÑ',
        'aaaaaaeeeeiiiiooooouuuuyycnAAAAAAEEEEIIIIOOOOOUUUUYYCN'
      )
    ),
    '\s+',
    ' ',
    'g'
  );
$function$;

REVOKE ALL ON FUNCTION app_private.normalize_patient_search_text(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_private.normalize_patient_search_text(text)
  TO authenticated, service_role;

-- Immutable digits-only normalizer for CPF, DNI, CUIL, and phone numbers.
CREATE OR REPLACE FUNCTION app_private.normalize_document_digits(p_input text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $function$
  SELECT pg_catalog.regexp_replace(COALESCE(p_input, ''), '[^0-9]', '', 'g');
$function$;

REVOKE ALL ON FUNCTION app_private.normalize_document_digits(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_private.normalize_document_digits(text)
  TO authenticated, service_role;

-- Immutable LIKE wildcard escaper so user input containing %, _, or \ never acts as SQL wildcards.
CREATE OR REPLACE FUNCTION app_private.escape_like_pattern(p_input text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $function$
  SELECT pg_catalog.replace(
    pg_catalog.replace(
      pg_catalog.replace(COALESCE(p_input, ''), '\', '\\'),
      '%',
      '\%'
    ),
    '_',
    '\_'
  );
$function$;

REVOKE ALL ON FUNCTION app_private.escape_like_pattern(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_private.escape_like_pattern(text)
  TO authenticated, service_role;

-- Additive indexes for high-scale lookup across millions of records.
CREATE INDEX IF NOT EXISTS idx_patients_dni_digits
  ON public.patients (app_private.normalize_document_digits(dni))
  WHERE active IS TRUE AND dni IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_patients_cpf_digits
  ON public.patients (app_private.normalize_document_digits(cpf))
  WHERE active IS TRUE AND cpf IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_patients_official_name_trgm
  ON public.patients
  USING gin (app_private.normalize_patient_search_text(official_full_name) gin_trgm_ops)
  WHERE active IS TRUE AND official_full_name IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_search_name_trgm
  ON public.profiles
  USING gin (
    app_private.normalize_patient_search_text(
      COALESCE(first_name, '') || ' ' || COALESCE(last_name, '')
    ) gin_trgm_ops
  );

CREATE INDEX IF NOT EXISTS idx_private_identities_search_name_trgm
  ON public.patient_private_identities
  USING gin (
    app_private.normalize_patient_search_text(full_name) gin_trgm_ops
  );

CREATE INDEX IF NOT EXISTS idx_appointments_doctor_patient_active
  ON public.appointments (doctor_id, patient_id)
  WHERE patient_id IS NOT NULL AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_pharmacy_dispatch_doctor_patient
  ON public.pharmacy_dispatch_requests (assigned_doctor_id, patient_id)
  WHERE patient_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_pharmacy_dispatch_prev_doctor_patient
  ON public.pharmacy_dispatch_requests (previous_doctor_id, patient_id)
  WHERE previous_doctor_id IS NOT NULL AND patient_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.search_doctor_eligible_patients(
  p_query text DEFAULT NULL,
  p_limit integer DEFAULT 20,
  p_cursor_sort text DEFAULT NULL,
  p_cursor_patient_id uuid DEFAULT NULL,
  p_patient_id uuid DEFAULT NULL
)
RETURNS TABLE (
  patient_id uuid,
  full_name text,
  dni text,
  birth_date text,
  avatar_url text,
  contact text,
  coverage_name text,
  sort_key text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_doctor_id uuid;
  v_doctor_country text;
  v_license_type text;
  v_uf_brazil text;
  v_globally_approved boolean;
  v_page_size integer := LEAST(GREATEST(COALESCE(p_limit, 20), 1), 50);
  v_fetch_limit integer := v_page_size + 1;
  v_norm_query text := app_private.normalize_patient_search_text(p_query);
  v_escaped_query text := app_private.escape_like_pattern(v_norm_query);
  v_query_digits text := app_private.normalize_document_digits(p_query);
  v_cursor_sort text := NULLIF(p_cursor_sort, '');
BEGIN
  IF v_uid IS NULL THEN
    RETURN;
  END IF;

  SELECT d.id, d.care_country, d.license_type, d.uf_brazil
    INTO v_doctor_id, v_doctor_country, v_license_type, v_uf_brazil
  FROM public.doctors d
  WHERE d.user_id = v_uid
    AND d.active IS TRUE
  LIMIT 1;

  IF v_doctor_id IS NULL THEN
    RETURN;
  END IF;

  v_doctor_country := CASE
    WHEN upper(btrim(COALESCE(v_doctor_country, ''))) IN ('AR', 'BR')
      THEN upper(btrim(v_doctor_country))
    WHEN upper(btrim(COALESCE(v_license_type, ''))) = 'CRM'
      OR NULLIF(btrim(COALESCE(v_uf_brazil, '')), '') IS NOT NULL
      THEN 'BR'
    WHEN NULLIF(btrim(COALESCE(v_license_type, '')), '') IS NOT NULL
      THEN 'AR'
    ELSE NULL
  END;

  v_globally_approved := public.is_clinically_approved_doctor();

  RETURN QUERY
  WITH authorized_links AS (
    SELECT pct.patient_id
    FROM public.patient_care_team pct
    WHERE pct.doctor_id = v_doctor_id
      AND pct.active IS TRUE
      AND (p_patient_id IS NULL OR pct.patient_id = p_patient_id)
    UNION
    SELECT dp.patient_id
    FROM public.doctor_patient dp
    WHERE dp.doctor_id = v_doctor_id
      AND (p_patient_id IS NULL OR dp.patient_id = p_patient_id)
    UNION
    SELECT a.patient_id
    FROM public.appointments a
    WHERE a.doctor_id = v_doctor_id
      AND a.patient_id IS NOT NULL
      AND a.deleted_at IS NULL
      AND a.status::text <> 'cancelled'
      AND (p_patient_id IS NULL OR a.patient_id = p_patient_id)
    UNION
    SELECT r.patient_id
    FROM public.pharmacy_dispatch_requests r
    WHERE r.assigned_doctor_id = v_doctor_id
      AND r.patient_id IS NOT NULL
      AND r.status IN ('matched', 'in_call', 'transferring', 'transferred', 'completed')
      AND (p_patient_id IS NULL OR r.patient_id = p_patient_id)
    UNION
    SELECT r2.patient_id
    FROM public.pharmacy_dispatch_requests r2
    WHERE r2.previous_doctor_id = v_doctor_id
      AND r2.patient_id IS NOT NULL
      AND r2.status IN ('matched', 'in_call', 'transferring', 'transferred', 'completed')
      AND (p_patient_id IS NULL OR r2.patient_id = p_patient_id)
    UNION
    SELECT ppi.patient_id
    FROM public.patient_private_identities ppi
    WHERE ppi.doctor_id = v_doctor_id
      AND (p_patient_id IS NULL OR ppi.patient_id = p_patient_id)
  ),
  hydrated AS (
    SELECT
      p.id AS row_patient_id,
      COALESCE(
        NULLIF(pg_catalog.btrim(COALESCE(pr.first_name, '') || ' ' || COALESCE(pr.last_name, '')), ''),
        NULLIF(pg_catalog.btrim(COALESCE(p.official_full_name, '')), ''),
        NULLIF(pg_catalog.btrim(COALESCE(ev.full_name, '')), ''),
        'Paciente #' || pg_catalog.left(p.id::text, 6)
      ) AS resolved_full_name,
      CASE
        WHEN v_doctor_country = 'BR' THEN COALESCE(
          NULLIF(pg_catalog.btrim(COALESCE(p.cpf, '')), ''),
          NULLIF(pg_catalog.btrim(COALESCE(ev.document_number, '')), ''),
          NULLIF(pg_catalog.btrim(COALESCE(p.dni, '')), '')
        )
        ELSE COALESCE(
          NULLIF(pg_catalog.btrim(COALESCE(p.dni, '')), ''),
          NULLIF(pg_catalog.btrim(COALESCE(ev.document_number, '')), ''),
          NULLIF(pg_catalog.btrim(COALESCE(p.cpf, '')), '')
        )
      END AS resolved_dni,
      COALESCE(
        NULLIF(pg_catalog.btrim(COALESCE(p.birth_date::text, '')), ''),
        NULLIF(pg_catalog.btrim(COALESCE(ev.birth_date::text, '')), '')
      ) AS resolved_birth_date,
      NULLIF(pg_catalog.btrim(COALESCE(pr.avatar_url, '')), '') AS resolved_avatar_url,
      COALESCE(
        NULLIF(pg_catalog.btrim(COALESCE(pr.phone, '')), ''),
        NULLIF(pg_catalog.btrim(COALESCE(pr.email, '')), ''),
        NULLIF(pg_catalog.btrim(COALESCE(ev.phone, '')), ''),
        NULLIF(pg_catalog.btrim(COALESCE(ev.email, '')), '')
      ) AS resolved_contact,
      NULLIF(pg_catalog.btrim(COALESCE(p.puco_coverage_name, '')), '') AS resolved_coverage,
      pg_catalog.lower(COALESCE(pr.email, ev.email, '')) AS norm_email,
      app_private.normalize_document_digits(COALESCE(p.cpf, '')) AS cpf_digits,
      app_private.normalize_document_digits(COALESCE(p.dni, '')) AS dni_digits,
      app_private.normalize_document_digits(COALESCE(ev.document_number, '')) AS ev_doc_digits,
      app_private.normalize_document_digits(COALESCE(p.official_cuil, p.cuil, '')) AS cuil_digits,
      app_private.normalize_document_digits(COALESCE(pr.phone, ev.phone, '')) AS phone_digits
    FROM authorized_links al
    JOIN public.patients p
      ON p.id = al.patient_id
     AND p.active IS TRUE
    LEFT JOIN public.profiles pr
      ON pr.user_id = p.user_id
    LEFT JOIN LATERAL (
      SELECT
        ppi.full_name,
        ppi.document_number,
        ppi.birth_date,
        ppi.phone,
        ppi.email
      FROM public.patient_private_identities ppi
      WHERE ppi.patient_id = p.id
        AND ppi.doctor_id = v_doctor_id
      ORDER BY ppi.updated_at DESC
      LIMIT 1
    ) ev ON TRUE
    WHERE (
      v_doctor_country IS NULL
      OR p.care_country IS NULL
      OR upper(pg_catalog.btrim(p.care_country)) = v_doctor_country
    )
  ),
  keyed AS (
    SELECT
      h.row_patient_id,
      h.resolved_full_name,
      h.resolved_dni,
      h.resolved_birth_date,
      h.resolved_avatar_url,
      h.resolved_contact,
      h.resolved_coverage,
      app_private.normalize_patient_search_text(h.resolved_full_name) AS computed_sort_key,
      h.norm_email,
      h.cpf_digits,
      h.dni_digits,
      h.ev_doc_digits,
      h.cuil_digits,
      h.phone_digits
    FROM hydrated h
  )
  SELECT
    k.row_patient_id AS patient_id,
    k.resolved_full_name AS full_name,
    k.resolved_dni AS dni,
    k.resolved_birth_date AS birth_date,
    k.resolved_avatar_url AS avatar_url,
    k.resolved_contact AS contact,
    k.resolved_coverage AS coverage_name,
    k.computed_sort_key AS sort_key
  FROM keyed k
  WHERE (
    v_norm_query = ''
    OR k.computed_sort_key LIKE '%' || v_escaped_query || '%' ESCAPE '\'
    OR k.norm_email LIKE '%' || v_escaped_query || '%' ESCAPE '\'
    OR (
      v_query_digits <> ''
      AND (
        k.cpf_digits LIKE '%' || v_query_digits || '%'
        OR k.dni_digits LIKE '%' || v_query_digits || '%'
        OR k.ev_doc_digits LIKE '%' || v_query_digits || '%'
        OR k.cuil_digits LIKE '%' || v_query_digits || '%'
        OR k.phone_digits LIKE '%' || v_query_digits || '%'
      )
    )
  )
    AND (
      v_globally_approved
      OR public.has_clinical_legacy_patient_read_grant(k.row_patient_id)
    )
    AND (
      v_cursor_sort IS NULL
      OR p_cursor_patient_id IS NULL
      OR (k.computed_sort_key, k.row_patient_id) > (v_cursor_sort, p_cursor_patient_id)
    )
  ORDER BY k.computed_sort_key ASC, k.row_patient_id ASC
  LIMIT v_fetch_limit;
END;
$function$;

REVOKE ALL ON FUNCTION public.search_doctor_eligible_patients(text, integer, text, uuid, uuid)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_doctor_eligible_patients(text, integer, text, uuid, uuid)
  TO authenticated, service_role;

COMMIT;
