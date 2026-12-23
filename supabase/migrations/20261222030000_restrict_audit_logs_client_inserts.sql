-- Ref #605. Reconcile the reported client grants and policies even when
-- version 20261031091920 is already in the migration ledger.
DO $audit$
BEGIN
  SET LOCAL lock_timeout = '5s';

  REVOKE INSERT ON TABLE public.audit_logs FROM PUBLIC, anon, authenticated;
  GRANT INSERT ON TABLE public.audit_logs TO service_role;

  DROP POLICY IF EXISTS "Anyone authenticated can insert logs" ON public.audit_logs;

  -- Leave a service-only or restrictive variant intact.
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_policies
    WHERE schemaname = 'public' AND tablename = 'audit_logs'
      AND policyname = 'audit_logs_insert_system'
      AND cmd = 'INSERT' AND permissive = 'PERMISSIVE'
      AND roles && ARRAY['public', 'anon', 'authenticated']::name[]
  ) THEN
    DROP POLICY audit_logs_insert_system ON public.audit_logs;
  END IF;

  IF has_any_column_privilege('authenticated', 'public.audit_logs', 'INSERT')
     OR has_any_column_privilege('anon', 'public.audit_logs', 'INSERT') THEN
    RAISE EXCEPTION 'A client role still has INSERT on public.audit_logs';
  END IF;

  -- The backend bypasses RLS and the trigger inserts as its owner.
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_roles
    WHERE rolname = 'service_role' AND (rolbypassrls OR rolsuper)
      AND has_table_privilege(oid, 'public.audit_logs', 'INSERT')
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc
    WHERE oid = 'public.fn_audit_sensitive_change()'::regprocedure AND prosecdef
      AND has_table_privilege(proowner, 'public.audit_logs', 'INSERT')
  ) THEN
    RAISE EXCEPTION 'Trusted audit writer privileges missing';
  END IF;
END;
$audit$;
