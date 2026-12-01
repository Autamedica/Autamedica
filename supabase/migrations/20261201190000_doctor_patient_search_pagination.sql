-- Server-side, doctor-scoped patient search with keyset pagination.
-- SECURITY INVOKER keeps the caller's authenticated RLS context in force.

BEGIN;

-- Substring search needs trigram indexes; btree indexes alone do not support
-- leading-wildcard ILIKE/LIKE patterns efficiently.
CREATE INDEX IF NOT EXISTS idx_profiles_patient_full_name_trgm
  ON public.profiles USING gin (
    lower(concat_ws(' ', first_name, last_name)) public.gin_trgm_ops
  );

CREATE INDEX IF NOT EXISTS idx_patients_official_full_name_trgm
  ON public.patients USING gin (lower(official_full_name) public.gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_patients_dni_trgm
  ON public.patients USING gin (lower(dni) public.gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_patients_cpf_trgm
  ON public.patients USING gin (lower(cpf) public.gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_profiles_cpf_trgm
  ON public.profiles USING gin (lower(cpf) public.gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_patient_private_identities_full_name_trgm
  ON public.patient_private_identities USING gin (lower(full_name) public.gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_patient_private_identities_document_number_trgm
  ON public.patient_private_identities USING gin (lower(document_number) public.gin_trgm_ops);

CREATE OR REPLACE FUNCTION public.search_doctor_eligible_patients(
  p_query text DEFAULT NULL,
  p_after_id uuid DEFAULT NULL,
  p_limit integer DEFAULT 25,
  p_private_patient_ids uuid[] DEFAULT ARRAY[]::uuid[],
  p_patient_id uuid DEFAULT NULL
)
RETURNS TABLE (
  patient_id uuid,
  full_name text,
  dni text,
  birth_date date,
  avatar_url text,
  contact text,
  coverage_name text,
  care_country text
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
  WITH search_term AS (
    SELECT replace(
      replace(
        replace(lower(trim(coalesce(p_query, ''))), chr(92), chr(92) || chr(92)),
        '%', chr(92) || '%'
      ),
      '_', chr(92) || '_'
    ) AS value
  ),
  doctor_context AS (
    SELECT
      d.id AS doctor_id,
      CASE
        WHEN upper(trim(coalesce(d.license_type, ''))) = 'CRM'
          AND (d.care_country IS NULL OR upper(trim(d.care_country)) = 'BR')
          AND nullif(trim(d.uf_brazil), '') IS NOT NULL
          THEN 'BR'
        WHEN upper(trim(coalesce(d.license_type, ''))) IN ('MN', 'MP')
          AND (d.care_country IS NULL OR upper(trim(d.care_country)) = 'AR')
          THEN 'AR'
        ELSE NULL
      END AS doctor_country
    FROM public.doctors d
    WHERE d.user_id = (SELECT auth.uid())
      AND d.active IS TRUE
    LIMIT 1
  )
  SELECT
    p.id AS patient_id,
    coalesce(
      nullif(trim(concat_ws(' ', pr.first_name, pr.last_name)), ''),
      nullif(trim(p.official_full_name), ''),
      'Paciente #' || left(p.id::text, 6)
    ) AS full_name,
    CASE
      WHEN dc.doctor_country = 'BR' THEN coalesce(nullif(p.cpf, ''), nullif(p.dni, ''), nullif(pr.cpf, ''))
      ELSE coalesce(nullif(p.dni, ''), nullif(p.cpf, ''), nullif(pr.cpf, ''))
    END AS dni,
    p.birth_date,
    pr.avatar_url,
    coalesce(nullif(pr.phone, ''), nullif(pr.email, '')) AS contact,
    p.puco_coverage_name AS coverage_name,
    p.care_country
  FROM doctor_context dc
  CROSS JOIN search_term st
  JOIN public.patients p
    ON p.active IS TRUE
   AND p.care_country = dc.doctor_country
  LEFT JOIN public.profiles pr ON pr.user_id = p.user_id
  WHERE dc.doctor_country IS NOT NULL
    AND public.is_clinically_authorized_doctor_read_for_patient(p.id)
    AND (p_patient_id IS NULL OR p.id = p_patient_id)
    AND (p_after_id IS NULL OR p.id > p_after_id)
    AND (
      p_patient_id IS NOT NULL
      OR nullif(trim(coalesce(p_query, '')), '') IS NULL
      OR (
        char_length(trim(p_query)) >= 3
        AND (
          lower(concat_ws(' ', pr.first_name, pr.last_name)) LIKE '%' || st.value || '%' ESCAPE chr(92)
          OR lower(coalesce(p.official_full_name, '')) LIKE '%' || st.value || '%' ESCAPE chr(92)
          OR lower(coalesce(p.dni, '')) LIKE '%' || st.value || '%' ESCAPE chr(92)
          OR lower(coalesce(p.cpf, '')) LIKE '%' || st.value || '%' ESCAPE chr(92)
          OR lower(coalesce(pr.cpf, '')) LIKE '%' || st.value || '%' ESCAPE chr(92)
          OR p.id = ANY(coalesce(p_private_patient_ids, ARRAY[]::uuid[]))
        )
      )
    )
  ORDER BY p.id
  LIMIT least(greatest(coalesce(p_limit, 25), 1), 51);
$function$;

REVOKE ALL ON FUNCTION public.search_doctor_eligible_patients(text, uuid, integer, uuid[], uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_doctor_eligible_patients(text, uuid, integer, uuid[], uuid)
  TO authenticated, service_role;

COMMIT;
