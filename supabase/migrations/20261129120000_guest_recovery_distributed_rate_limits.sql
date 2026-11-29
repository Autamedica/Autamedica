-- Distributed abuse controls for anonymous queue recovery.
-- Scope identifiers are HMAC-SHA256 digests; raw IP/identity/request data is never stored.
-- One row per scope preserves an active block across fixed-window boundaries.
BEGIN;

CREATE TABLE IF NOT EXISTS app_private.guest_recovery_rate_limits (
  scope_hash text PRIMARY KEY CHECK (scope_hash ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  blocked_until timestamptz,
  expires_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS guest_recovery_rate_limits_expiry_idx
  ON app_private.guest_recovery_rate_limits (expires_at);

REVOKE ALL ON TABLE app_private.guest_recovery_rate_limits FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON TABLE app_private.guest_recovery_rate_limits TO service_role;

CREATE OR REPLACE FUNCTION public.consume_guest_recovery_rate_limit(
  p_scope_hash text,
  p_max_attempts integer,
  p_window_seconds integer,
  p_block_seconds integer DEFAULT 0
)
RETURNS TABLE (allowed boolean, retry_after_seconds integer, attempts integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_now timestamptz := clock_timestamp();
  v_window_seconds integer := LEAST(GREATEST(COALESCE(p_window_seconds, 600), 1), 86400);
  v_max_attempts integer := LEAST(GREATEST(COALESCE(p_max_attempts, 1), 1), 1000);
  v_block_seconds integer := LEAST(GREATEST(COALESCE(p_block_seconds, 0), 0), 86400);
  v_window_start timestamptz;
  v_window_end timestamptz;
  v_attempts integer;
  v_blocked_until timestamptz;
BEGIN
  IF p_scope_hash IS NULL OR p_scope_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid_guest_recovery_scope';
  END IF;

  v_window_start := to_timestamp(
    floor(extract(epoch FROM v_now) / v_window_seconds) * v_window_seconds
  );
  v_window_end := v_window_start + make_interval(secs => v_window_seconds);

  INSERT INTO app_private.guest_recovery_rate_limits AS current_limit
    (scope_hash, window_started_at, attempts, expires_at)
  VALUES (p_scope_hash, v_window_start, 1,
    v_window_end + make_interval(secs => v_block_seconds + 86400))
  ON CONFLICT (scope_hash)
  DO UPDATE SET
    window_started_at = CASE
      WHEN current_limit.window_started_at < EXCLUDED.window_started_at
        THEN EXCLUDED.window_started_at
      ELSE current_limit.window_started_at
    END,
    attempts = CASE
      WHEN current_limit.window_started_at < EXCLUDED.window_started_at
        THEN 1
      ELSE current_limit.attempts + 1
    END,
    blocked_until = CASE
      WHEN current_limit.blocked_until > v_now
        THEN current_limit.blocked_until
      WHEN (CASE
        WHEN current_limit.window_started_at < EXCLUDED.window_started_at THEN 1
        ELSE current_limit.attempts + 1
      END) > v_max_attempts
        THEN v_now + make_interval(secs => v_block_seconds)
      ELSE NULL
    END,
    expires_at = GREATEST(current_limit.expires_at, EXCLUDED.expires_at)
  RETURNING current_limit.attempts, current_limit.blocked_until
    INTO v_attempts, v_blocked_until;

  -- Bounded cleanup prevents unbounded growth without making each request scan the table.
  DELETE FROM app_private.guest_recovery_rate_limits
  WHERE ctid IN (
    SELECT ctid
    FROM app_private.guest_recovery_rate_limits
    WHERE expires_at < v_now - interval '1 day'
    LIMIT 50
  );

  allowed := v_attempts <= v_max_attempts
    AND (v_blocked_until IS NULL OR v_blocked_until <= v_now);
  retry_after_seconds := CASE
    WHEN allowed THEN GREATEST(0, CEIL(extract(epoch FROM (v_window_end - v_now)))::integer)
    ELSE GREATEST(1, CEIL(extract(epoch FROM (
      GREATEST(v_window_end, COALESCE(v_blocked_until, v_window_end)) - v_now
    )))::integer)
  END;
  attempts := v_attempts;
  RETURN NEXT;
END;
$function$;

REVOKE ALL ON FUNCTION public.consume_guest_recovery_rate_limit(text, integer, integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_guest_recovery_rate_limit(text, integer, integer, integer)
  TO service_role;

COMMIT;
