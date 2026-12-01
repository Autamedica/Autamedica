-- Contract test for the paginated doctor patient-search RPC.
-- Run only in the disposable migration-replay test database.
BEGIN;

DO $contract$
DECLARE
  v_proc regprocedure := to_regprocedure(
    'public.search_doctor_eligible_patients(text,uuid,integer,uuid[],uuid)'
  );
  v_security_definer boolean;
  v_definition text;
BEGIN
  IF v_proc IS NULL THEN
    RAISE EXCEPTION 'search_doctor_eligible_patients RPC is missing';
  END IF;

  SELECT prosecdef INTO v_security_definer
  FROM pg_proc
  WHERE oid = v_proc;

  IF v_security_definer IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'patient search must run as SECURITY INVOKER';
  END IF;

  IF NOT has_function_privilege('authenticated', v_proc, 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated role cannot execute patient search';
  END IF;

  IF has_function_privilege('anon', v_proc, 'EXECUTE') THEN
    RAISE EXCEPTION 'anon must not execute doctor patient search';
  END IF;

  v_definition := pg_get_functiondef(v_proc);
  IF position('auth.uid()' IN v_definition) = 0
     OR position('is_clinically_authorized_doctor_read_for_patient' IN v_definition) = 0
     OR position('care_country' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'patient search lost authenticated doctor, clinical access, or jurisdiction gates';
  END IF;

  IF to_regclass('public.idx_profiles_patient_full_name_trgm') IS NULL
     OR to_regclass('public.idx_patients_official_full_name_trgm') IS NULL
     OR to_regclass('public.idx_patients_dni_trgm') IS NULL
     OR to_regclass('public.idx_patients_cpf_trgm') IS NULL
     OR to_regclass('public.idx_patient_private_identities_full_name_trgm') IS NULL
     OR to_regclass('public.idx_patient_private_identities_document_number_trgm') IS NULL THEN
    RAISE EXCEPTION 'one or more patient search trigram indexes are missing';
  END IF;
END;
$contract$;

ROLLBACK;
