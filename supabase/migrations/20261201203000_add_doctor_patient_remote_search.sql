BEGIN;

-- Remote, bounded patient search for the authenticated clinician.
-- The function derives the doctor from auth.uid(); callers cannot supply a doctor_id.
CREATE OR REPLACE FUNCTION public.normalize_patient_search_text(p_value text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path TO ''
AS $function$
  SELECT translate(
    lower(coalesce(p_value, '')),
    'áàäâãåéèëêíìïîóòöôõúùüûñç',
    'aaaaaaeeeeiiiiooooouuuunc'
  );
$function$;

CREATE INDEX IF NOT EXISTS idx_profiles_patient_name_trgm
  ON public.profiles USING gin (
    public.normalize_patient_search_text(coalesce(first_name, '') || ' ' || coalesce(last_name, '')) gin_trgm_ops
  );

CREATE INDEX IF NOT EXISTS idx_patients_official_name_trgm
  ON public.patients USING gin (
    public.normalize_patient_search_text(official_full_name) gin_trgm_ops
  );

CREATE INDEX IF NOT EXISTS idx_patient_private_identities_doctor_document
  ON public.patient_private_identities (doctor_id, document_number, patient_id);

CREATE INDEX IF NOT EXISTS idx_patient_private_identities_doctor_patient_updated
  ON public.patient_private_identities (doctor_id, patient_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_dispatch_requests_assigned_doctor_status_patient
  ON public.pharmacy_dispatch_requests (assigned_doctor_id, status, patient_id)
  WHERE assigned_doctor_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_appointments_doctor_patient_active
  ON public.appointments (doctor_id, patient_id)
  WHERE patient_id IS NOT NULL AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_patient_private_identities_name_trgm
  ON public.patient_private_identities USING gin (
    public.normalize_patient_search_text(full_name) gin_trgm_ops
  );

CREATE OR REPLACE FUNCTION public.search_doctor_eligible_patients(
  p_query text DEFAULT '',
  p_cursor_name text DEFAULT NULL,
  p_cursor_id uuid DEFAULT NULL,
  p_page_size integer DEFAULT 20,
  p_patient_id uuid DEFAULT NULL
)
RETURNS TABLE (
  patient_id uuid,
  full_name text,
  dni text,
  birth_date date,
  avatar_url text,
  contact text,
  coverage_name text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_doctor_id uuid;
  v_country text;
  v_query text := public.normalize_patient_search_text(trim(coalesce(p_query, '')));
  v_digits text := regexp_replace(coalesce(p_query, ''), '[^0-9]', '', 'g');
BEGIN
  IF (SELECT auth.uid()) IS NULL OR NOT public.is_clinically_approved_doctor() THEN
    RAISE EXCEPTION 'doctor_patient_search_forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT d.id,
         CASE
           WHEN upper(trim(d.license_type)) = 'CRM'
             AND (d.care_country IS NULL OR upper(trim(d.care_country)) = 'BR')
             AND nullif(trim(d.uf_brazil), '') IS NOT NULL THEN 'BR'
           WHEN upper(trim(d.license_type)) IN ('MN', 'MP')
             AND (d.care_country IS NULL OR upper(trim(d.care_country)) = 'AR') THEN 'AR'
           ELSE NULL
         END
    INTO v_doctor_id, v_country
  FROM public.doctors d
  WHERE d.user_id = (SELECT auth.uid())
    AND d.active IS TRUE
  LIMIT 1;

  IF v_doctor_id IS NULL THEN
    RAISE EXCEPTION 'doctor_profile_required' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH eligible_ids AS (
    SELECT dp.patient_id
    FROM public.doctor_patient dp
    WHERE dp.doctor_id = v_doctor_id
      AND (p_patient_id IS NULL OR dp.patient_id = p_patient_id)

    UNION

    SELECT pct.patient_id
    FROM public.patient_care_team pct
    WHERE pct.doctor_id = v_doctor_id
      AND pct.active IS TRUE
      AND (p_patient_id IS NULL OR pct.patient_id = p_patient_id)

    UNION

    SELECT a.patient_id
    FROM public.appointments a
    WHERE a.doctor_id = v_doctor_id
      AND a.patient_id IS NOT NULL
      AND (p_patient_id IS NULL OR a.patient_id = p_patient_id)
      AND a.deleted_at IS NULL

    UNION

    SELECT r.patient_id
    FROM public.pharmacy_dispatch_requests r
    WHERE r.assigned_doctor_id = v_doctor_id
      AND r.patient_id IS NOT NULL
      AND (p_patient_id IS NULL OR r.patient_id = p_patient_id)
      AND r.status IN ('matched', 'in_call', 'transferring', 'transferred', 'completed')

    UNION

    SELECT ppi.patient_id
    FROM public.patient_private_identities ppi
    WHERE ppi.doctor_id = v_doctor_id
      AND (p_patient_id IS NULL OR ppi.patient_id = p_patient_id)
  ),
  eligible AS (
    SELECT
      p.id AS patient_id,
      coalesce(
        nullif(trim(concat_ws(' ', pr.first_name, pr.last_name)), ''),
        nullif(trim(p.official_full_name), ''),
        nullif(trim(ppi.full_name), ''),
        'Paciente #' || left(p.id::text, 6)
      ) AS full_name,
      CASE WHEN v_country = 'BR'
        THEN coalesce(nullif(p.cpf, ''), nullif(p.dni, ''), nullif(ppi.document_number, ''))
        ELSE coalesce(nullif(p.dni, ''), nullif(ppi.document_number, ''))
      END AS dni,
      coalesce(p.birth_date, ppi.birth_date) AS birth_date,
      pr.avatar_url,
      coalesce(nullif(pr.phone, ''), nullif(pr.email, ''), nullif(ppi.phone, ''), nullif(ppi.email, '')) AS contact,
      p.puco_coverage_name AS coverage_name,
      public.normalize_patient_search_text(coalesce(
        nullif(trim(concat_ws(' ', pr.first_name, pr.last_name)), ''),
        nullif(trim(p.official_full_name), ''),
        nullif(trim(ppi.full_name), ''),
        ''
      )) AS normalized_name
    FROM eligible_ids ei
    JOIN public.patients p ON p.id = ei.patient_id
    LEFT JOIN public.profiles pr ON pr.user_id = p.user_id
    LEFT JOIN LATERAL (
      SELECT x.full_name, x.document_number, x.birth_date, x.phone, x.email
      FROM public.patient_private_identities x
      WHERE x.doctor_id = v_doctor_id AND x.patient_id = p.id
      ORDER BY x.updated_at DESC NULLS LAST
      LIMIT 1
    ) ppi ON true
    WHERE p.active IS TRUE
      AND (v_country IS NULL OR p.care_country = v_country)
      AND public.doctor_has_patient_access_by_id(p.id)
      AND (p_patient_id IS NULL OR p.id = p_patient_id)
      AND (
        v_query = ''
        OR public.normalize_patient_search_text(coalesce(pr.first_name, '') || ' ' || coalesce(pr.last_name, ''))
             LIKE '%' || v_query || '%'
        OR public.normalize_patient_search_text(p.official_full_name) LIKE '%' || v_query || '%'
        OR public.normalize_patient_search_text(ppi.full_name) LIKE '%' || v_query || '%'
        OR (
          v_digits <> ''
          AND (
            coalesce(p.dni, '') LIKE v_digits || '%'
            OR coalesce(p.cpf, '') LIKE v_digits || '%'
            OR coalesce(ppi.document_number, '') LIKE v_digits || '%'
          )
        )
      )
  )
  SELECT e.patient_id, e.full_name, e.dni, e.birth_date, e.avatar_url, e.contact, e.coverage_name
  FROM eligible e
  WHERE p_patient_id IS NOT NULL
     OR p_cursor_name IS NULL
     OR (e.normalized_name, e.patient_id) >
        (public.normalize_patient_search_text(p_cursor_name), p_cursor_id)
  ORDER BY e.normalized_name, e.patient_id
  LIMIT greatest(1, least(coalesce(p_page_size, 20), 50));
END;
$function$;

REVOKE ALL ON FUNCTION public.search_doctor_eligible_patients(text, text, uuid, integer, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.search_doctor_eligible_patients(text, text, uuid, integer, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.search_doctor_eligible_patients(text, text, uuid, integer, uuid) TO authenticated;

COMMIT;
