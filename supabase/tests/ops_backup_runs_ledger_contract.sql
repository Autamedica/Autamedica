-- Contract test for app_private.ops_backup_runs (Ref #1054).
-- Runs only against disposable local CI Postgres; rolled back completely.
BEGIN;

DO $contract$
DECLARE
  v_rls boolean;
  v_force_rls boolean;
  v_id_1 uuid;
  v_id_2 uuid;
  v_err text;
BEGIN
  IF to_regclass('app_private.ops_backup_runs') IS NULL THEN
    RAISE EXCEPTION 'app_private.ops_backup_runs table missing';
  END IF;

  SELECT c.relrowsecurity, c.relforcerowsecurity
    INTO v_rls, v_force_rls
    FROM pg_class c
   WHERE c.oid = 'app_private.ops_backup_runs'::regclass;

  IF NOT v_rls OR NOT v_force_rls THEN
    RAISE EXCEPTION 'ops_backup_runs must have ENABLE + FORCE ROW LEVEL SECURITY';
  END IF;

  -- Verify anon and authenticated have ZERO table privileges.
  IF has_table_privilege('anon', 'app_private.ops_backup_runs', 'SELECT')
     OR has_table_privilege('anon', 'app_private.ops_backup_runs', 'INSERT')
     OR has_table_privilege('anon', 'app_private.ops_backup_runs', 'UPDATE')
     OR has_table_privilege('anon', 'app_private.ops_backup_runs', 'DELETE')
     OR has_table_privilege('authenticated', 'app_private.ops_backup_runs', 'SELECT')
     OR has_table_privilege('authenticated', 'app_private.ops_backup_runs', 'INSERT')
     OR has_table_privilege('authenticated', 'app_private.ops_backup_runs', 'UPDATE')
     OR has_table_privilege('authenticated', 'app_private.ops_backup_runs', 'DELETE')
  THEN
    RAISE EXCEPTION 'anon/authenticated must have zero privileges on app_private.ops_backup_runs';
  END IF;

  -- Verify service_role has SELECT/INSERT/UPDATE and NO DELETE.
  IF NOT has_table_privilege('service_role', 'app_private.ops_backup_runs', 'SELECT')
     OR NOT has_table_privilege('service_role', 'app_private.ops_backup_runs', 'INSERT')
     OR NOT has_table_privilege('service_role', 'app_private.ops_backup_runs', 'UPDATE')
     OR has_table_privilege('service_role', 'app_private.ops_backup_runs', 'DELETE')
  THEN
    RAISE EXCEPTION 'service_role privilege contract mismatch on app_private.ops_backup_runs';
  END IF;

  -- Verify required columns exist.
  IF (
    SELECT count(*)
      FROM information_schema.columns
     WHERE table_schema = 'app_private'
       AND table_name = 'ops_backup_runs'
       AND column_name IN (
         'id', 'environment', 'started_at', 'finished_at', 'status',
         'size_bytes', 'checksum', 'retention_until', 'storage_location',
         'restore_tested_at', 'restore_result'
       )
  ) <> 11 THEN
    RAISE EXCEPTION 'Required columns missing on app_private.ops_backup_runs';
  END IF;

  -- Exercise service_role lifecycle and last-valid-backup protection.
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  SET LOCAL ROLE service_role;

  -- Reject embedded credentials in storage_location.
  BEGIN
    INSERT INTO app_private.ops_backup_runs (
      environment, status, storage_location
    ) VALUES (
      'isolated_drill', 'running', 'https://user:pass@r2.example.invalid/bucket/run'
    );
    RAISE EXCEPTION 'CREDENTIAL_URL_SHOULD_FAIL';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  -- Insert first valid backup.
  INSERT INTO app_private.ops_backup_runs (
    environment, backup_tier, started_at, finished_at, status,
    size_bytes, checksum, retention_until, storage_location
  ) VALUES (
    'isolated_drill', 'daily',
    now() - interval '2 hours', now() - interval '1 hour', 'completed',
    1024, repeat('a', 64), now() + interval '7 days',
    'r2://autamedica-recovery-offsite-2026/isolated_drill/2026-12-20T031500Z'
  ) RETURNING id INTO v_id_1;

  -- Cannot expire the ONLY valid backup for an environment.
  BEGIN
    UPDATE app_private.ops_backup_runs
       SET status = 'expired'
     WHERE id = v_id_1;
    RAISE EXCEPTION 'LAST_VALID_EXPIRATION_SHOULD_FAIL';
  EXCEPTION WHEN raise_exception THEN
    GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT;
    IF v_err <> 'cannot_expire_last_valid_backup' THEN
      RAISE EXCEPTION 'Unexpected error when expiring last valid backup: %', v_err;
    END IF;
  END;

  -- Insert a second valid backup, then expiring the older one succeeds.
  INSERT INTO app_private.ops_backup_runs (
    environment, backup_tier, started_at, finished_at, status,
    size_bytes, checksum, retention_until, storage_location,
    restore_tested_at, restore_result
  ) VALUES (
    'isolated_drill', 'weekly',
    now() - interval '30 minutes', now() - interval '10 minutes', 'verified',
    2048, repeat('b', 64), now() + interval '28 days',
    'r2://autamedica-recovery-offsite-2026/isolated_drill/2026-12-20T090000Z',
    now() - interval '5 minutes',
    '{"passed":true,"verified_tables":10,"verified_storage_objects":2}'::jsonb
  ) RETURNING id INTO v_id_2;

  UPDATE app_private.ops_backup_runs
     SET status = 'expired'
   WHERE id = v_id_1;

  -- Still cannot expire the remaining last valid backup.
  BEGIN
    UPDATE app_private.ops_backup_runs
       SET status = 'expired'
     WHERE id = v_id_2;
    RAISE EXCEPTION 'SECOND_LAST_VALID_EXPIRATION_SHOULD_FAIL';
  EXCEPTION WHEN raise_exception THEN
    GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT;
    IF v_err <> 'cannot_expire_last_valid_backup' THEN
      RAISE EXCEPTION 'Unexpected error on second last valid backup: %', v_err;
    END IF;
  END;

  RESET ROLE;
END;
$contract$;

ROLLBACK;
