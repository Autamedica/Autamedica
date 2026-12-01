BEGIN;

DO $$
DECLARE
  v_signature regprocedure := to_regprocedure(
    'public.search_doctor_eligible_patients(text,text,uuid,integer,uuid)'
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
      AND indexname = 'idx_profiles_patient_name_trgm'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public'
      AND indexname = 'idx_patients_official_name_trgm'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public'
      AND indexname = 'idx_patient_private_identities_name_trgm'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public'
      AND indexname = 'idx_dispatch_requests_assigned_doctor_status_patient'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public'
      AND indexname = 'idx_appointments_doctor_patient_active'
  ) THEN
    RAISE EXCEPTION 'patient search indexes are missing';
  END IF;

  IF public.normalize_patient_search_text('Árbol João Núñez') <> 'arbol joao nunez' THEN
    RAISE EXCEPTION 'patient search normalization failed';
  END IF;
END;
$$;

ROLLBACK;
