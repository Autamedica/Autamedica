-- Issue #1531: Persist structured official RENAPER address server-side and
-- prevent duplicate patient rows when doctors resolve Argentine eventual
-- patients by DNI.
-- GATE EDUARDO: Included in PR for review; DO NOT apply automatically.
BEGIN;

ALTER TABLE public.patients
  ADD COLUMN IF NOT EXISTS official_address jsonb;

COMMENT ON COLUMN public.patients.official_address IS
  'Domicilio estructurado retornado por MSAL BUS RENAPER; administrado por servidor y nunca expuesto completo en UI cliente.';

CREATE OR REPLACE FUNCTION public.guard_official_identity_columns()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $f$
BEGIN
 IF COALESCE(auth.role(),'') <> 'service_role' THEN
  IF TG_OP='INSERT' AND (
    COALESCE(to_jsonb(NEW)->>'identity_status','unverified') <> 'unverified'
    OR COALESCE(to_jsonb(NEW)->>'official_full_name','') <> ''
    OR COALESCE(to_jsonb(NEW)->>'official_first_name','') <> ''
    OR COALESCE(to_jsonb(NEW)->>'official_last_name','') <> ''
    OR COALESCE(to_jsonb(NEW)->>'official_cuil','') <> ''
    OR COALESCE(to_jsonb(NEW)->>'official_birth_date','') <> ''
    OR COALESCE(to_jsonb(NEW)->>'official_gender','') <> ''
    OR COALESCE(to_jsonb(NEW)->>'official_address','') <> ''
    OR COALESCE(to_jsonb(NEW)->>'puco_coverage_name','') <> ''
    OR COALESCE(to_jsonb(NEW)->>'puco_coverage_code','') <> ''
    OR COALESCE(to_jsonb(NEW)->>'identity_verified_at','') <> ''
    OR COALESCE(to_jsonb(NEW)->>'identity_source','') <> ''
  ) THEN RAISE EXCEPTION 'official_identity_server_managed' USING ERRCODE='42501'; END IF;
  IF TG_OP='UPDATE' AND (
   to_jsonb(NEW)->'identity_status' IS DISTINCT FROM to_jsonb(OLD)->'identity_status'
   OR to_jsonb(NEW)->'official_full_name' IS DISTINCT FROM to_jsonb(OLD)->'official_full_name'
   OR to_jsonb(NEW)->'official_first_name' IS DISTINCT FROM to_jsonb(OLD)->'official_first_name'
   OR to_jsonb(NEW)->'official_last_name' IS DISTINCT FROM to_jsonb(OLD)->'official_last_name'
   OR to_jsonb(NEW)->'official_cuil' IS DISTINCT FROM to_jsonb(OLD)->'official_cuil'
   OR to_jsonb(NEW)->'official_birth_date' IS DISTINCT FROM to_jsonb(OLD)->'official_birth_date'
   OR to_jsonb(NEW)->'official_gender' IS DISTINCT FROM to_jsonb(OLD)->'official_gender'
   OR to_jsonb(NEW)->'official_address' IS DISTINCT FROM to_jsonb(OLD)->'official_address'
   OR to_jsonb(NEW)->'puco_coverage_name' IS DISTINCT FROM to_jsonb(OLD)->'puco_coverage_name'
   OR to_jsonb(NEW)->'puco_coverage_code' IS DISTINCT FROM to_jsonb(OLD)->'puco_coverage_code'
   OR to_jsonb(NEW)->'identity_verified_at' IS DISTINCT FROM to_jsonb(OLD)->'identity_verified_at'
   OR to_jsonb(NEW)->'identity_source' IS DISTINCT FROM to_jsonb(OLD)->'identity_source'
  ) THEN RAISE EXCEPTION 'official_identity_server_managed' USING ERRCODE='42501'; END IF;
  IF TG_OP='UPDATE' AND to_jsonb(OLD)->>'identity_status'='verified_renaper' THEN
   IF TG_TABLE_NAME='patients' AND (
    to_jsonb(NEW)->'dni' IS DISTINCT FROM to_jsonb(OLD)->'dni'
    OR to_jsonb(NEW)->'cuil' IS DISTINCT FROM to_jsonb(OLD)->'cuil'
    OR to_jsonb(NEW)->'birth_date' IS DISTINCT FROM to_jsonb(OLD)->'birth_date'
    OR to_jsonb(NEW)->'gender' IS DISTINCT FROM to_jsonb(OLD)->'gender'
   ) THEN RAISE EXCEPTION 'verified_patient_identity_locked' USING ERRCODE='42501'; END IF;
   IF TG_TABLE_NAME='doctors' AND (
    to_jsonb(NEW)->'dni' IS DISTINCT FROM to_jsonb(OLD)->'dni'
    OR to_jsonb(NEW)->'cuil' IS DISTINCT FROM to_jsonb(OLD)->'cuil'
    OR to_jsonb(NEW)->'gender' IS DISTINCT FROM to_jsonb(OLD)->'gender'
   ) THEN RAISE EXCEPTION 'verified_doctor_identity_locked' USING ERRCODE='42501'; END IF;
  END IF;
 END IF;
 RETURN NEW;
END;
$f$;

REVOKE ALL ON FUNCTION public.guard_official_identity_columns() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guard_official_identity_columns() TO service_role;

-- Keep the exact 10-argument signature and Receita Federal BR CPF weights
-- (v_len + 2 - v_idx) while deduplicating Argentine patients by DNI across
-- repeated eventual registrations.
CREATE OR REPLACE FUNCTION public.create_doctor_eventual_patient(
  p_doctor_id uuid,
  p_care_country text,
  p_full_name text,
  p_document_type text,
  p_document_number text,
  p_birth_date date,
  p_gender text DEFAULT NULL,
  p_phone text DEFAULT NULL,
  p_email text DEFAULT NULL,
  p_consent_scope text DEFAULT 'prescription_issuance_and_delivery'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_doctor_user_id uuid;
  v_doctor_country text;
  v_document text;
  v_document_type text;
  v_name text;
  v_gender text;
  v_phone text;
  v_email text;
  v_patient_id uuid;
  v_reused boolean := false;
  v_sum integer;
  v_digit integer;
  v_idx integer;
  v_len integer;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'eventual_patient_backend_only' USING ERRCODE = '42501';
  END IF;

  SELECT d.user_id, d.care_country
    INTO v_doctor_user_id, v_doctor_country
  FROM public.doctors d
  WHERE d.id = p_doctor_id AND d.active IS TRUE;

  IF NOT FOUND OR v_doctor_country IS DISTINCT FROM p_care_country
     OR p_care_country NOT IN ('AR', 'BR') THEN
    RAISE EXCEPTION 'eventual_patient_doctor_country_invalid' USING ERRCODE = '22023';
  END IF;
  IF v_doctor_user_id IS NULL THEN
    RAISE EXCEPTION 'eventual_patient_doctor_identity_missing' USING ERRCODE = '42501';
  END IF;

  v_name := regexp_replace(btrim(COALESCE(p_full_name, '')), '\s+', ' ', 'g');
  IF char_length(v_name) < 3 OR char_length(v_name) > 200
     OR array_length(string_to_array(v_name, ' '), 1) < 2 THEN
    RAISE EXCEPTION 'eventual_patient_name_invalid' USING ERRCODE = '22023';
  END IF;

  v_document := regexp_replace(COALESCE(p_document_number, ''), '[^0-9]', '', 'g');
  v_document_type := upper(btrim(COALESCE(p_document_type, '')));
  IF p_care_country = 'AR' THEN
    IF v_document_type <> 'DNI' OR v_document !~ '^[0-9]{7,8}$' THEN
      RAISE EXCEPTION 'eventual_patient_dni_invalid' USING ERRCODE = '22023';
    END IF;
  ELSE
    IF v_document_type <> 'CPF' OR v_document !~ '^[0-9]{11}$'
       OR v_document = repeat(substr(v_document, 1, 1), 11) THEN
      RAISE EXCEPTION 'eventual_patient_cpf_invalid' USING ERRCODE = '22023';
    END IF;
    FOR v_len IN 9..10 LOOP
      v_sum := 0;
      FOR v_idx IN 1..v_len LOOP
        -- v_idx is 1-based, so (v_len + 2 - v_idx) yields weights 10..2 (v_len=9) and 11..2 (v_len=10).
        v_sum := v_sum + substr(v_document, v_idx, 1)::integer * (v_len + 2 - v_idx);
      END LOOP;
      v_digit := mod(v_sum * 10, 11);
      IF v_digit = 10 THEN v_digit := 0; END IF;
      IF v_digit <> substr(v_document, v_len + 1, 1)::integer THEN
        RAISE EXCEPTION 'eventual_patient_cpf_invalid' USING ERRCODE = '22023';
      END IF;
    END LOOP;
  END IF;

  IF p_birth_date IS NULL OR p_birth_date < DATE '1900-01-01' OR p_birth_date >= CURRENT_DATE + 1 THEN
    RAISE EXCEPTION 'eventual_patient_birth_date_invalid' USING ERRCODE = '22023';
  END IF;
  v_gender := NULLIF(lower(btrim(COALESCE(p_gender, ''))), '');
  IF p_care_country = 'BR' AND (v_gender IS NULL OR v_gender NOT IN ('male', 'female')) THEN
    RAISE EXCEPTION 'eventual_patient_gender_required' USING ERRCODE = '22023';
  END IF;
  IF v_gender IS NOT NULL AND v_gender NOT IN ('male', 'female', 'other', 'prefer_not_to_say') THEN
    RAISE EXCEPTION 'eventual_patient_gender_invalid' USING ERRCODE = '22023';
  END IF;
  v_phone := NULLIF(regexp_replace(COALESCE(p_phone, ''), '[^0-9+]', '', 'g'), '');
  v_email := NULLIF(btrim(COALESCE(p_email, '')), '');
  IF v_phone IS NOT NULL AND v_phone !~ '^\+?[0-9]{6,20}$' THEN
    RAISE EXCEPTION 'eventual_patient_contact_invalid' USING ERRCODE = '22023';
  END IF;
  IF v_email IS NOT NULL AND v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN
    RAISE EXCEPTION 'eventual_patient_contact_invalid' USING ERRCODE = '22023';
  END IF;
  IF p_consent_scope IS DISTINCT FROM 'prescription_issuance_and_delivery' THEN
    RAISE EXCEPTION 'eventual_patient_consent_required' USING ERRCODE = '22023';
  END IF;

  -- Lock on country + document to prevent concurrent duplicate patients rows for the same DNI.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_care_country || ':' || v_document_type || ':' || v_document, 0)
  );

  -- 1. First reuse this doctor's existing eventual record.
  SELECT pi.patient_id INTO v_patient_id
  FROM public.patient_private_identities pi
  JOIN public.patients p ON p.id = pi.patient_id AND p.active IS TRUE
  WHERE pi.doctor_id = p_doctor_id
    AND pi.care_country = p_care_country
    AND pi.document_type = v_document_type
    AND pi.document_number = v_document
  LIMIT 1;

  -- 2. For Argentina DNI, reuse any existing active Argentine patient with the same DNI
  --    (registered or eventual) so we never duplicate rows or collide with patients_dni_key.
  IF v_patient_id IS NULL AND p_care_country = 'AR' AND v_document_type = 'DNI' THEN
    SELECT p.id INTO v_patient_id
    FROM public.patients p
    WHERE p.active IS TRUE
      AND (p.care_country = 'AR' OR p.care_country IS NULL)
      AND regexp_replace(COALESCE(p.dni, ''), '[^0-9]', '', 'g') = v_document
    ORDER BY (p.identity_status = 'verified_renaper') DESC, (p.user_id IS NOT NULL) DESC, p.created_at ASC
    LIMIT 1;
  END IF;

  IF v_patient_id IS NULL AND p_care_country = 'AR' AND v_document_type = 'DNI' THEN
    SELECT pi.patient_id INTO v_patient_id
    FROM public.patient_private_identities pi
    JOIN public.patients p ON p.id = pi.patient_id AND p.active IS TRUE
    WHERE pi.care_country = 'AR'
      AND pi.document_type = 'DNI'
      AND pi.document_number = v_document
    ORDER BY pi.created_at ASC
    LIMIT 1;
  END IF;

  -- 3. For Brazil CPF, keep existing scoped reuse semantics.
  IF v_patient_id IS NULL THEN
    SELECT pi.patient_id INTO v_patient_id
    FROM public.patient_private_identities pi
    JOIN public.patients p ON p.id = pi.patient_id AND p.active IS TRUE
    WHERE pi.care_country = p_care_country
      AND pi.document_type = v_document_type
      AND pi.document_number = v_document
      AND (
        EXISTS (SELECT 1 FROM public.patient_care_team pct
                WHERE pct.patient_id = p.id AND pct.doctor_id = p_doctor_id AND pct.active IS TRUE)
        OR EXISTS (SELECT 1 FROM public.appointments a
                   WHERE a.patient_id = p.id AND a.doctor_id = p_doctor_id
                     AND a.deleted_at IS NULL AND a.status::text IN ('scheduled','confirmed','in_progress','completed'))
      )
    ORDER BY pi.created_at DESC
    LIMIT 1;
  END IF;

  IF v_patient_id IS NULL THEN
    SELECT p.id INTO v_patient_id
    FROM public.patients p
    WHERE p.active IS TRUE
      AND p.care_country = p_care_country
      AND ((v_document_type = 'CPF' AND regexp_replace(COALESCE(p.cpf, ''), '[^0-9]', '', 'g') = v_document)
        OR (v_document_type = 'DNI' AND regexp_replace(COALESCE(p.dni, ''), '[^0-9]', '', 'g') = v_document))
      AND (
        EXISTS (SELECT 1 FROM public.patient_care_team pct
                WHERE pct.patient_id = p.id AND pct.doctor_id = p_doctor_id AND pct.active IS TRUE)
        OR EXISTS (SELECT 1 FROM public.appointments a
                   WHERE a.patient_id = p.id AND a.doctor_id = p_doctor_id
                     AND a.deleted_at IS NULL AND a.status::text IN ('scheduled','confirmed','in_progress','completed'))
      )
    ORDER BY p.created_at DESC
    LIMIT 1;
  END IF;

  IF v_patient_id IS NOT NULL THEN
    v_reused := true;
  ELSE
    INSERT INTO public.patients (
      user_id, care_country, dni, birth_date, gender, active, lgpd_consent, lgpd_consent_date, timezone
    ) VALUES (
      NULL,
      p_care_country,
      CASE WHEN p_care_country = 'AR' AND v_document_type = 'DNI' THEN v_document ELSE NULL END,
      CASE WHEN p_care_country = 'AR' THEN p_birth_date ELSE NULL END,
      CASE WHEN p_care_country = 'AR' THEN v_gender ELSE NULL END,
      TRUE,
      TRUE,
      pg_catalog.now(),
      CASE WHEN p_care_country = 'BR' THEN 'America/Sao_Paulo'
           ELSE 'America/Argentina/Buenos_Aires' END
    )
    RETURNING id INTO v_patient_id;
  END IF;

  UPDATE public.patients
  SET lgpd_consent = TRUE,
      lgpd_consent_date = pg_catalog.now(),
      care_country = COALESCE(care_country, p_care_country),
      dni = CASE WHEN p_care_country = 'AR' AND v_document_type = 'DNI' AND dni IS NULL THEN v_document ELSE dni END,
      birth_date = CASE WHEN p_care_country = 'AR' AND birth_date IS NULL THEN p_birth_date ELSE birth_date END,
      gender = CASE WHEN p_care_country = 'AR' AND gender IS NULL THEN v_gender ELSE gender END,
      updated_at = pg_catalog.now()
  WHERE id = v_patient_id AND active IS TRUE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'eventual_patient_inactive' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.patient_care_team (patient_id, doctor_id, role, assigned_date, active)
  VALUES (v_patient_id, p_doctor_id, 'primary', CURRENT_DATE, TRUE)
  ON CONFLICT (patient_id, doctor_id)
  DO UPDATE SET active = TRUE, assigned_date = CURRENT_DATE, updated_at = pg_catalog.now();

  INSERT INTO public.patient_private_identities (
    patient_id, doctor_id, care_country, document_type, document_number,
    full_name, birth_date, gender, phone, email, consent_at, consent_by,
    consent_scope, updated_at
  ) VALUES (
    v_patient_id, p_doctor_id, p_care_country, v_document_type, v_document,
    v_name, p_birth_date, v_gender, v_phone, v_email, pg_catalog.now(),
    v_doctor_user_id, 'prescription_issuance_and_delivery', pg_catalog.now()
  )
  ON CONFLICT (doctor_id, care_country, document_type, document_number)
  DO UPDATE SET
    patient_id = EXCLUDED.patient_id,
    full_name = EXCLUDED.full_name,
    birth_date = EXCLUDED.birth_date,
    gender = EXCLUDED.gender,
    phone = EXCLUDED.phone,
    email = EXCLUDED.email,
    consent_at = EXCLUDED.consent_at,
    consent_by = EXCLUDED.consent_by,
    consent_scope = EXCLUDED.consent_scope,
    updated_at = EXCLUDED.updated_at
  RETURNING patient_id INTO v_patient_id;

  RETURN pg_catalog.jsonb_build_object('patient_id', v_patient_id, 'reused', v_reused);
END;
$function$;

REVOKE ALL ON FUNCTION public.create_doctor_eventual_patient(
  uuid, text, text, text, text, date, text, text, text, text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_doctor_eventual_patient(
  uuid, text, text, text, text, date, text, text, text, text
) TO service_role;

COMMIT;
