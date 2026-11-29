-- Disposable local contract/behavior test for guest recovery rate limits.
BEGIN;

DO $test$
DECLARE
  v_key text := repeat('a', 64);
  v_cross_key text := repeat('b', 64);
  v_allowed boolean;
  v_retry integer;
  v_attempts integer;
BEGIN
  IF has_table_privilege('anon','app_private.guest_recovery_rate_limits','SELECT')
     OR has_table_privilege('authenticated','app_private.guest_recovery_rate_limits','SELECT')
     OR has_function_privilege('anon',
       'public.consume_guest_recovery_rate_limit(text,integer,integer,integer)','EXECUTE')
     OR has_function_privilege('authenticated',
       'public.consume_guest_recovery_rate_limit(text,integer,integer,integer)','EXECUTE')
  THEN
    RAISE EXCEPTION 'Guest recovery limiter is exposed outside service_role';
  END IF;

  SELECT allowed,retry_after_seconds,attempts
    INTO v_allowed,v_retry,v_attempts
  FROM public.consume_guest_recovery_rate_limit(v_key,2,600,900);
  IF NOT v_allowed OR v_attempts <> 1 THEN
    RAISE EXCEPTION 'First recovery attempt should be allowed';
  END IF;

  SELECT allowed,retry_after_seconds,attempts
    INTO v_allowed,v_retry,v_attempts
  FROM public.consume_guest_recovery_rate_limit(v_key,2,600,900);
  IF NOT v_allowed OR v_attempts <> 2 THEN
    RAISE EXCEPTION 'Second recovery attempt should be allowed';
  END IF;

  SELECT allowed,retry_after_seconds,attempts
    INTO v_allowed,v_retry,v_attempts
  FROM public.consume_guest_recovery_rate_limit(v_key,2,600,900);
  IF v_allowed OR v_attempts <> 3 OR v_retry < 1 THEN
    RAISE EXCEPTION 'Third recovery attempt must be blocked with a retry delay';
  END IF;

  SELECT allowed,retry_after_seconds,attempts
    INTO v_allowed,v_retry,v_attempts
  FROM public.consume_guest_recovery_rate_limit(v_key,2,600,900);
  IF v_allowed OR v_attempts <> 4 THEN
    RAISE EXCEPTION 'Blocked window must remain blocked under concurrent/repeated attempts';
  END IF;

  -- Simulate a bucket that was blocked in the previous fixed window.
  -- The block must survive the next window boundary instead of resetting.
  INSERT INTO app_private.guest_recovery_rate_limits
    (scope_hash, window_started_at, attempts, blocked_until, expires_at)
  VALUES (
    v_cross_key,
    clock_timestamp() - interval '2 seconds',
    2,
    clock_timestamp() + interval '30 seconds',
    clock_timestamp() + interval '1 day'
  );

  SELECT allowed,retry_after_seconds,attempts
    INTO v_allowed,v_retry,v_attempts
  FROM public.consume_guest_recovery_rate_limit(v_cross_key,1,1,30);
  IF v_allowed OR v_retry < 1 THEN
    RAISE EXCEPTION 'An active block must survive a fixed-window rollover';
  END IF;

  IF EXISTS (
    SELECT 1 FROM app_private.guest_recovery_rate_limits
    WHERE scope_hash !~ '^[0-9a-f]{64}END;
$test$;

ROLLBACK;

  ) THEN
    RAISE EXCEPTION 'Unexpected raw recovery identifier persisted';
  END IF;
END;
$test$;

ROLLBACK;
