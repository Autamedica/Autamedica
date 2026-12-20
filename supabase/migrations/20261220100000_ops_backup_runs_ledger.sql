-- Ref #1054: Versioned operational backup/restore ledger.
-- Versioned only in this migration; apply via controlled release workflow.
-- Access model: ops/admin backend via service_role only; anon and authenticated
-- have zero table privileges and an explicit restrictive deny-all RLS policy.
-- Never store credentials, secrets, signed URLs, or patient/clinical PII here.
BEGIN;

CREATE SCHEMA IF NOT EXISTS app_private;

CREATE TABLE IF NOT EXISTS app_private.ops_backup_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  environment text NOT NULL
    CHECK (environment IN ('production', 'staging', 'isolated_drill')),
  backup_tier text NOT NULL DEFAULT 'daily'
    CHECK (backup_tier IN ('daily', 'weekly', 'monthly', 'manual')),
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  status text NOT NULL
    CHECK (status IN ('running', 'completed', 'verified', 'failed', 'expired')),
  size_bytes bigint
    CHECK (size_bytes IS NULL OR size_bytes >= 0),
  checksum text
    CHECK (checksum IS NULL OR checksum ~ '^[0-9a-f]{64}$'),
  retention_until timestamptz,
  storage_location text NOT NULL
    CHECK (
      length(trim(storage_location)) > 0
      AND storage_location !~* '(://[^/\s]+:[^/\s]+@|[?&](token|key|secret|signature|password)=|secret_access_key|service_role)'
    ),
  restore_tested_at timestamptz,
  restore_result jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ops_backup_runs_time_order_chk
    CHECK (finished_at IS NULL OR finished_at >= started_at),
  CONSTRAINT ops_backup_runs_valid_fields_chk
    CHECK (
      status NOT IN ('completed', 'verified')
      OR (
        finished_at IS NOT NULL
        AND size_bytes IS NOT NULL
        AND checksum IS NOT NULL
        AND retention_until IS NOT NULL
      )
    ),
  CONSTRAINT ops_backup_runs_restore_result_chk
    CHECK (
      (restore_tested_at IS NULL OR restore_result IS NOT NULL)
      AND (restore_result IS NULL OR jsonb_typeof(restore_result) = 'object')
    )
);

COMMENT ON TABLE app_private.ops_backup_runs IS
  'Operational ledger for encrypted DB+Storage backups, retention windows, and isolated restore verification summaries (Ref #1054). No secrets or PII.';

CREATE INDEX IF NOT EXISTS ops_backup_runs_env_started_idx
  ON app_private.ops_backup_runs (environment, started_at DESC);

CREATE INDEX IF NOT EXISTS ops_backup_runs_valid_retention_idx
  ON app_private.ops_backup_runs (environment, retention_until)
  WHERE status IN ('completed', 'verified');

CREATE INDEX IF NOT EXISTS ops_backup_runs_restore_tested_idx
  ON app_private.ops_backup_runs (environment, restore_tested_at DESC)
  WHERE restore_tested_at IS NOT NULL;

CREATE OR REPLACE FUNCTION app_private.guard_ops_backup_runs_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_remaining_valid bigint;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status IN ('completed', 'verified') THEN
      SELECT count(*)
        INTO v_remaining_valid
        FROM app_private.ops_backup_runs r
       WHERE r.environment = OLD.environment
         AND r.status IN ('completed', 'verified')
         AND r.id <> OLD.id;
      IF v_remaining_valid = 0 THEN
        RAISE EXCEPTION 'cannot_delete_last_valid_backup'
          USING ERRCODE = 'P0001';
      END IF;
    END IF;
    RETURN OLD;
  END IF;

  -- UPDATE path
  NEW.updated_at := now();

  IF OLD.status IN ('completed', 'verified') AND NEW.status = 'expired' THEN
    SELECT count(*)
      INTO v_remaining_valid
      FROM app_private.ops_backup_runs r
     WHERE r.environment = OLD.environment
       AND r.status IN ('completed', 'verified')
       AND r.id <> OLD.id;
    IF v_remaining_valid = 0 THEN
      RAISE EXCEPTION 'cannot_expire_last_valid_backup'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION app_private.guard_ops_backup_runs_mutation()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_guard_ops_backup_runs_mutation
  ON app_private.ops_backup_runs;

CREATE TRIGGER trg_guard_ops_backup_runs_mutation
  BEFORE UPDATE OR DELETE ON app_private.ops_backup_runs
  FOR EACH ROW
  EXECUTE FUNCTION app_private.guard_ops_backup_runs_mutation();

ALTER TABLE app_private.ops_backup_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_private.ops_backup_runs FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE app_private.ops_backup_runs
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE app_private.ops_backup_runs
  TO service_role;

DROP POLICY IF EXISTS ops_backup_runs_deny_client_roles
  ON app_private.ops_backup_runs;
CREATE POLICY ops_backup_runs_deny_client_roles
  ON app_private.ops_backup_runs
  AS RESTRICTIVE
  FOR ALL
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS ops_backup_runs_service_role_select
  ON app_private.ops_backup_runs;
CREATE POLICY ops_backup_runs_service_role_select
  ON app_private.ops_backup_runs
  FOR SELECT
  TO service_role
  USING ((SELECT auth.role()) = 'service_role');

DROP POLICY IF EXISTS ops_backup_runs_service_role_insert
  ON app_private.ops_backup_runs;
CREATE POLICY ops_backup_runs_service_role_insert
  ON app_private.ops_backup_runs
  FOR INSERT
  TO service_role
  WITH CHECK ((SELECT auth.role()) = 'service_role');

DROP POLICY IF EXISTS ops_backup_runs_service_role_update
  ON app_private.ops_backup_runs;
CREATE POLICY ops_backup_runs_service_role_update
  ON app_private.ops_backup_runs
  FOR UPDATE
  TO service_role
  USING ((SELECT auth.role()) = 'service_role')
  WITH CHECK ((SELECT auth.role()) = 'service_role');

COMMIT;
