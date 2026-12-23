-- Runs only on a throwaway CI Supabase database.
BEGIN;
\ir issuer_mfa_fixture.sql

CREATE FUNCTION pg_temp.assert_audit_permissions() RETURNS void
LANGUAGE plpgsql AS $guard$
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.audit_logs'::regclass)
     OR has_any_column_privilege('anon','public.audit_logs','INSERT')
     OR has_any_column_privilege('authenticated','public.audit_logs','INSERT')
     OR NOT has_table_privilege('service_role','public.audit_logs','INSERT')
  THEN
    RAISE EXCEPTION 'Audit append-only access contracts are not satisfied';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_proc
    WHERE oid = 'public.fn_audit_sensitive_change()'::regprocedure AND prosecdef
  ) THEN
    RAISE EXCEPTION 'Trusted audit trigger writer is missing';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='audit_logs'
      AND cmd IN ('INSERT','ALL') AND permissive = 'PERMISSIVE'
      AND roles && ARRAY['public','authenticated','anon']::name[]
  ) THEN
    RAISE EXCEPTION 'A permissive client audit insertion policy remains';
  END IF;
END;
$guard$;

-- A clean replay already includes 20261031091920. Also exercise the new
-- migration against the grants and both permissive policies from #605.
SELECT pg_temp.assert_audit_permissions();
GRANT INSERT ON TABLE public.audit_logs TO anon, authenticated;
CREATE POLICY "Anyone authenticated can insert logs" ON public.audit_logs
  FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY audit_logs_insert_system ON public.audit_logs
  FOR INSERT TO authenticated, service_role
  WITH CHECK (auth.uid() IS NOT NULL OR auth.role() = 'service_role');
\ir ../migrations/20261222030000_restrict_audit_logs_client_inserts.sql
SELECT pg_temp.assert_audit_permissions();

DO $behavior$
DECLARE
  patient_uid uuid := gen_random_uuid();
  admin_uid uuid := gen_random_uuid();
  claimed_uid uuid;
  patient_row_id uuid;
  report_id uuid := gen_random_uuid();
  certificate_id uuid := gen_random_uuid();
BEGIN
  INSERT INTO auth.users (id, email) VALUES
    (patient_uid, patient_uid || '@example.invalid'),
    (admin_uid, admin_uid || '@example.invalid');
  UPDATE public.profiles SET role = 'admin', active = true WHERE user_id = admin_uid;
  SELECT id INTO STRICT patient_row_id FROM public.patients WHERE user_id = patient_uid;

  SET LOCAL ROLE anon;
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  BEGIN
    INSERT INTO public.audit_logs (action, resource_type) VALUES ('INSERT', 'appointments');
    RAISE EXCEPTION 'Anonymous client inserted an audit event';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims',
    json_build_object('role', 'authenticated', 'sub', patient_uid)::text, true);

  -- Both subjects exist and satisfy the audit_logs foreign key.
  FOREACH claimed_uid IN ARRAY ARRAY[patient_uid, admin_uid] LOOP
    BEGIN
      INSERT INTO public.audit_logs (user_id, action, resource_type, resource_id, metadata)
      VALUES (claimed_uid, 'INSERT', 'appointments', gen_random_uuid(), '{"forged":true}');
      RAISE EXCEPTION 'Authenticated patient inserted an audit event for %', claimed_uid;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END LOOP;

  -- Exercise the real tr_audit_symptom_reports binding under patient RLS.
  INSERT INTO public.symptom_reports (id, patient_id, reported_by_id, symptom_name, severity)
  VALUES (report_id, patient_row_id, patient_uid, 'synthetic', 1);
  IF EXISTS (SELECT 1 FROM public.audit_logs WHERE resource_id = report_id) THEN
    RAISE EXCEPTION 'Patient could read the admin-only audit trail';
  END IF;
  RESET ROLE;

  SET LOCAL ROLE service_role;
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  INSERT INTO public.audit_logs (user_id, action, resource_type, resource_id, metadata)
  VALUES (patient_uid, 'certificate_pdf_downloaded', 'medical_certificate', certificate_id,
          '{"actor_role":"patient","mode":"pdf_stream","outcome":"granted"}');
  RESET ROLE;

  -- Read through the existing admin SELECT and restrictive MFA policies.
  PERFORM pg_temp.verify_test_session(admin_uid);
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claims', json_build_object(
    'role', 'authenticated', 'sub', admin_uid, 'session_id', current_setting('test.mfa_session')
  )::text, true);

  IF NOT EXISTS (
    SELECT 1 FROM public.audit_logs
    WHERE resource_type = 'symptom_reports' AND resource_id = report_id
      AND action = 'INSERT' AND user_id = patient_uid AND metadata->>'schema' = 'public'
  ) THEN
    RAISE EXCEPTION 'Verified admin could not read the patient-triggered audit event';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.audit_logs
    WHERE resource_type = 'medical_certificate' AND resource_id = certificate_id
      AND action = 'certificate_pdf_downloaded' AND user_id = patient_uid
  ) THEN
    RAISE EXCEPTION 'Verified admin could not read the service_role audit event';
  END IF;
  RESET ROLE;
END;
$behavior$;
ROLLBACK;
