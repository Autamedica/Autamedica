BEGIN;

DO $$
DECLARE
  v_signature regprocedure := to_regprocedure(
    'public.search_doctor_eligible_patients(text,integer,text,uuid,uuid)'
  );
BEGIN
  IF v_signature IS NULL THEN
    RAISE EXCEPTION 'search_doctor_eligible_patients function is missing';
  END IF;

  IF has_function_privilege('anon', v_signature, 'EXECUTE') THEN
    RAISE EXCEPTION 'anonymous role must not execute patient search';
  END IF;

  IF NOT has_function_privilege('authenticated', v_signature, 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated role must execute patient search';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public'
      AND indexname = 'idx_patients_dni_digits'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public'
      AND indexname = 'idx_patients_cpf_digits'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public'
      AND indexname = 'idx_patients_official_name_trgm'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public'
      AND indexname = 'idx_profiles_search_name_trgm'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public'
      AND indexname = 'idx_private_identities_search_name_trgm'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public'
      AND indexname = 'idx_appointments_doctor_patient_active'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public'
      AND indexname = 'idx_pharmacy_dispatch_doctor_patient'
  ) THEN
    RAISE EXCEPTION 'patient search indexes are missing';
  END IF;

  IF app_private.normalize_patient_search_text('  JOSÉ  MARÍA  Conceição  Núñez ') <> 'jose maria conceicao nunez' THEN
    RAISE EXCEPTION 'patient search text normalization failed';
  END IF;

  IF app_private.normalize_document_digits('CPF: 033.823.760-75') <> '03382376075' THEN
    RAISE EXCEPTION 'patient document digits normalization failed';
  END IF;

  IF app_private.escape_like_pattern('a%b_c\d') <> 'a\%b\_c\\d' THEN
    RAISE EXCEPTION 'LIKE wildcard escaping failed';
  END IF;
END;
$$;

ROLLBACK;
