-- Standardize ISO 3166-1 alpha-2 nationality and residence columns on profiles
-- while keeping care_country explicit and never silently derived (#1046).

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- 1) Canonical ISO 3166-1 alpha-2 country catalog (reference lookup for authenticated callers).
CREATE TABLE IF NOT EXISTS public.iso_countries (
  code text PRIMARY KEY CHECK (code ~ '^[A-Z]{2}$'),
  name_es text NOT NULL,
  name_pt text NOT NULL,
  is_care_country boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true
);

INSERT INTO public.iso_countries (code, name_es, name_pt, is_care_country, active)
VALUES
  ('AR', 'Argentina', 'Argentina', true, true),
  ('BR', 'Brasil', 'Brasil', true, true),
  ('UY', 'Uruguay', 'Uruguai', false, true),
  ('CL', 'Chile', 'Chile', false, true),
  ('PY', 'Paraguay', 'Paraguai', false, true),
  ('BO', 'Bolivia', 'Bolívia', false, true),
  ('PE', 'Perú', 'Peru', false, true),
  ('CO', 'Colombia', 'Colômbia', false, true),
  ('EC', 'Ecuador', 'Equador', false, true),
  ('VE', 'Venezuela', 'Venezuela', false, true),
  ('MX', 'México', 'México', false, true),
  ('US', 'Estados Unidos', 'Estados Unidos', false, true),
  ('CA', 'Canadá', 'Canadá', false, true),
  ('ES', 'España', 'Espanha', false, true),
  ('PT', 'Portugal', 'Portugal', false, true),
  ('IT', 'Italia', 'Itália', false, true),
  ('FR', 'Francia', 'França', false, true),
  ('DE', 'Alemania', 'Alemanha', false, true),
  ('GB', 'Reino Unido', 'Reino Unido', false, true),
  ('CH', 'Suiza', 'Suíça', false, true),
  ('NL', 'Países Bajos', 'Países Baixos', false, true),
  ('BE', 'Bélgica', 'Bélgica', false, true),
  ('IE', 'Irlanda', 'Irlanda', false, true),
  ('IL', 'Israel', 'Israel', false, true),
  ('JP', 'Japón', 'Japão', false, true),
  ('CN', 'China', 'China', false, true),
  ('KR', 'Corea del Sur', 'Coreia do Sul', false, true),
  ('AU', 'Australia', 'Austrália', false, true),
  ('NZ', 'Nueva Zelanda', 'Nova Zelândia', false, true),
  ('ZA', 'Sudáfrica', 'África do Sul', false, true),
  ('PA', 'Panamá', 'Panamá', false, true),
  ('CR', 'Costa Rica', 'Costa Rica', false, true),
  ('DO', 'República Dominicana', 'República Dominicana', false, true),
  ('GT', 'Guatemala', 'Guatemala', false, true),
  ('HN', 'Honduras', 'Honduras', false, true),
  ('NI', 'Nicaragua', 'Nicarágua', false, true),
  ('SV', 'El Salvador', 'El Salvador', false, true),
  ('CU', 'Cuba', 'Cuba', false, true),
  ('PR', 'Puerto Rico', 'Porto Rico', false, true)
ON CONFLICT (code) DO UPDATE SET
  name_es = excluded.name_es,
  name_pt = excluded.name_pt,
  is_care_country = excluded.is_care_country,
  active = excluded.active;

ALTER TABLE public.iso_countries ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.iso_countries FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.iso_countries TO authenticated, service_role;

DROP POLICY IF EXISTS "iso_countries_select_authenticated" ON public.iso_countries;
CREATE POLICY "iso_countries_select_authenticated"
  ON public.iso_countries
  FOR SELECT
  TO authenticated
  USING (active IS TRUE);

-- 2) Separate, strictly typed ISO 3166-1 alpha-2 country columns on public.profiles.
--    Never derives care_country from nationality/residence or vice versa.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS nationality_country_code text REFERENCES public.iso_countries(code),
  ADD COLUMN IF NOT EXISTS residence_country_code text REFERENCES public.iso_countries(code);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND conname = 'profiles_nationality_country_code_iso_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_nationality_country_code_iso_check
      CHECK (nationality_country_code IS NULL OR nationality_country_code ~ '^[A-Z]{2}$');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND conname = 'profiles_residence_country_code_iso_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_residence_country_code_iso_check
      CHECK (residence_country_code IS NULL OR residence_country_code ~ '^[A-Z]{2}$');
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_profiles_nationality_country_code
  ON public.profiles (nationality_country_code)
  WHERE nationality_country_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_residence_country_code
  ON public.profiles (residence_country_code)
  WHERE residence_country_code IS NOT NULL;

-- 3) Touch updated_at and record zero-PII audit trail when country identity changes.
CREATE OR REPLACE FUNCTION app_private.touch_profile_country_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.nationality_country_code IS DISTINCT FROM OLD.nationality_country_code
     OR NEW.residence_country_code IS DISTINCT FROM OLD.residence_country_code THEN
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION app_private.touch_profile_country_updated_at() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.touch_profile_country_updated_at() TO service_role;

DROP TRIGGER IF EXISTS trg_profiles_country_identity_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_country_identity_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  WHEN (
    OLD.nationality_country_code IS DISTINCT FROM NEW.nationality_country_code
    OR OLD.residence_country_code IS DISTINCT FROM NEW.residence_country_code
  )
  EXECUTE FUNCTION app_private.touch_profile_country_updated_at();

CREATE OR REPLACE FUNCTION app_private.audit_profile_country_identity_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.audit_logs (
    user_id,
    action,
    resource_type,
    resource_id,
    metadata
  ) VALUES (
    NEW.user_id,
    'profile_country_identity_updated',
    'profile',
    NEW.user_id,
    jsonb_build_object(
      'old_nationality_country_code', OLD.nationality_country_code,
      'new_nationality_country_code', NEW.nationality_country_code,
      'old_residence_country_code', OLD.residence_country_code,
      'new_residence_country_code', NEW.residence_country_code
    )
  );
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION app_private.audit_profile_country_identity_change() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.audit_profile_country_identity_change() TO service_role;

DROP TRIGGER IF EXISTS trg_profiles_country_identity_audit ON public.profiles;
CREATE TRIGGER trg_profiles_country_identity_audit
  AFTER UPDATE ON public.profiles
  FOR EACH ROW
  WHEN (
    OLD.nationality_country_code IS DISTINCT FROM NEW.nationality_country_code
    OR OLD.residence_country_code IS DISTINCT FROM NEW.residence_country_code
  )
  EXECUTE FUNCTION app_private.audit_profile_country_identity_change();

-- 4) Read-only zero-PII aggregate qx report for identity country integrity.
CREATE OR REPLACE FUNCTION app_private.identity_country_contract_report()
RETURNS TABLE (
  total_profiles bigint,
  profiles_with_nationality bigint,
  profiles_missing_nationality bigint,
  profiles_with_residence bigint,
  profiles_missing_residence bigint,
  total_patients bigint,
  patients_with_care_country bigint,
  patients_missing_care_country bigint,
  patients_nationality_differs_care_country bigint,
  total_doctors bigint,
  doctors_with_care_country bigint,
  nationality_distribution jsonb,
  care_country_distribution jsonb
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT
    (SELECT count(*) FROM public.profiles) AS total_profiles,
    (SELECT count(*) FROM public.profiles WHERE nationality_country_code IS NOT NULL) AS profiles_with_nationality,
    (SELECT count(*) FROM public.profiles WHERE nationality_country_code IS NULL) AS profiles_missing_nationality,
    (SELECT count(*) FROM public.profiles WHERE residence_country_code IS NOT NULL) AS profiles_with_residence,
    (SELECT count(*) FROM public.profiles WHERE residence_country_code IS NULL) AS profiles_missing_residence,
    (SELECT count(*) FROM public.patients) AS total_patients,
    (SELECT count(*) FROM public.patients WHERE care_country IS NOT NULL) AS patients_with_care_country,
    (SELECT count(*) FROM public.patients WHERE care_country IS NULL) AS patients_missing_care_country,
    (
      SELECT count(*)
      FROM public.patients pat
      JOIN public.profiles pr ON pr.user_id = pat.user_id
      WHERE pr.nationality_country_code IS NOT NULL
        AND pat.care_country IS NOT NULL
        AND pr.nationality_country_code <> pat.care_country
    ) AS patients_nationality_differs_care_country,
    (SELECT count(*) FROM public.doctors) AS total_doctors,
    (SELECT count(*) FROM public.doctors WHERE care_country IS NOT NULL) AS doctors_with_care_country,
    COALESCE(
      (
        SELECT jsonb_object_agg(code_key, code_count)
        FROM (
          SELECT COALESCE(nationality_country_code, 'NULL') AS code_key, count(*) AS code_count
          FROM public.profiles
          GROUP BY 1
        ) s
      ),
      '{}'::jsonb
    ) AS nationality_distribution,
    COALESCE(
      (
        SELECT jsonb_object_agg(care_key, care_count)
        FROM (
          SELECT COALESCE(care_country, 'NULL') AS care_key, count(*) AS care_count
          FROM public.patients
          GROUP BY 1
        ) s
      ),
      '{}'::jsonb
    ) AS care_country_distribution;
$$;

REVOKE ALL ON FUNCTION app_private.identity_country_contract_report() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.identity_country_contract_report() TO service_role;

COMMIT;
