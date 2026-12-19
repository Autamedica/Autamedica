-- Dispatch heartbeat guard (#1048):
-- - Configurable heartbeat window via app_private.dispatch_heartbeat_window()
--   (current_setting('app.dispatch_heartbeat_seconds', true), safe parse, clamped 30..300s, default 120s).
-- - Remove FCM token fallback from app_private.has_doctor_dispatch_presence(uuid)
--   so only an explicit on-duty flag + fresh DB heartbeat qualifies.
-- - Align admin_get_online_doctors_by_country() with the same window.
-- - Recreate advance_expired_dispatch_offers() preserving existing logic +
--   idempotent expiry of pending offers lacking fresh heartbeat (SKIP LOCKED, re-queue existing, no PII logs).
BEGIN;

CREATE OR REPLACE FUNCTION app_private.dispatch_heartbeat_window()
RETURNS interval
LANGUAGE plpgsql
STABLE
SET search_path TO ''
AS $window$
DECLARE
  v_raw text := pg_catalog.nullif(
    pg_catalog.btrim(pg_catalog.current_setting('app.dispatch_heartbeat_seconds', true)),
    ''
  );
  v_seconds integer;
BEGIN
  IF v_raw IS NULL OR v_raw !~ '^[0-9]+$' THEN
    v_seconds := 120;
  ELSE
    BEGIN
      v_seconds := v_raw::integer;
    EXCEPTION WHEN OTHERS THEN
      v_seconds := 120;
    END;
  END IF;

  IF v_seconds < 30 THEN
    v_seconds := 30;
  ELSIF v_seconds > 300 THEN
    v_seconds := 300;
  END IF;

  RETURN pg_catalog.make_interval(secs => v_seconds);
END;
$window$;

REVOKE ALL ON FUNCTION app_private.dispatch_heartbeat_window()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.dispatch_heartbeat_window()
  TO service_role;

CREATE OR REPLACE FUNCTION app_private.has_doctor_dispatch_presence(p_doctor_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.doctor_duty_status s
    WHERE s.doctor_id = p_doctor_id
      AND s.is_on_duty IS TRUE
      AND s.last_heartbeat_at IS NOT NULL
      AND s.last_heartbeat_at > pg_catalog.now() - app_private.dispatch_heartbeat_window()
  );
$function$;

REVOKE ALL ON FUNCTION app_private.has_doctor_dispatch_presence(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.has_doctor_dispatch_presence(uuid)
  TO service_role;

CREATE OR REPLACE FUNCTION public.admin_get_online_doctors_by_country()
RETURNS TABLE (care_country text, online_count bigint)
LANGUAGE sql
SECURITY DEFINER
SET search_path TO ''
AS $summary$
  SELECT
    countries.care_country,
    count(DISTINCT presence.doctor_id)::bigint AS online_count
  FROM (VALUES ('AR'::text), ('BR'::text)) AS countries(care_country)
  LEFT JOIN public.doctors d
    ON upper(d.care_country) = countries.care_country
   AND d.active IS TRUE
  LEFT JOIN public.profiles p
    ON p.user_id = d.user_id
   AND p.active IS TRUE
   AND p.role = 'doctor'
  LEFT JOIN public.doctor_presence presence
    ON presence.doctor_id = d.id
   AND p.user_id IS NOT NULL
   AND presence.last_seen_at > pg_catalog.now() - app_private.dispatch_heartbeat_window()
  GROUP BY countries.care_country
  ORDER BY countries.care_country;
$summary$;

REVOKE ALL ON FUNCTION public.admin_get_online_doctors_by_country()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_online_doctors_by_country()
  TO service_role;

CREATE OR REPLACE FUNCTION public.advance_expired_dispatch_offers()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public', 'app_private', 'pg_temp'
AS $advance$
DECLARE
  v_offer RECORD;
  v_orphan RECORD;
BEGIN
  FOR v_offer IN
    SELECT do2.id, do2.dispatch_request_id
    FROM public.dispatch_offers do2
    LEFT JOIN public.doctor_duty_status dds
      ON dds.doctor_id = do2.doctor_id
    WHERE do2.status = 'pending'
      AND (
        do2.expires_at <= pg_catalog.now()
        OR dds.doctor_id IS NULL
        OR dds.is_on_duty IS DISTINCT FROM true
        OR dds.last_heartbeat_at IS NULL
        OR dds.last_heartbeat_at <= pg_catalog.now() - app_private.dispatch_heartbeat_window()
      )
    FOR UPDATE OF do2 SKIP LOCKED
  LOOP
    UPDATE public.dispatch_offers
    SET status = 'expired'
    WHERE id = v_offer.id
      AND status = 'pending';

    IF FOUND THEN
      BEGIN
        PERFORM public.match_dispatch_doctors(v_offer.dispatch_request_id);
      EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'advance_expired_dispatch_offers_retry_failed: %', SQLSTATE;
      END;
    END IF;
  END LOOP;

  FOR v_orphan IN
    SELECT r.id
    FROM public.pharmacy_dispatch_requests r
    WHERE r.status = 'searching'
      AND r.care_country IN ('AR', 'BR')
      AND (r.search_timeout_at IS NULL OR r.search_timeout_at > pg_catalog.now())
      AND NOT EXISTS (
        SELECT 1
        FROM public.dispatch_offers o
        WHERE o.dispatch_request_id = r.id
          AND o.status = 'pending'
          AND o.expires_at > pg_catalog.now()
      )
    ORDER BY r.created_at ASC, r.id ASC
    LIMIT 50
  LOOP
    BEGIN
      PERFORM public.match_dispatch_doctors(v_orphan.id);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'advance_orphaned_dispatch_request_failed: %', SQLSTATE;
    END;
  END LOOP;
END;
$advance$;

REVOKE ALL ON FUNCTION public.advance_expired_dispatch_offers()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.advance_expired_dispatch_offers()
  TO service_role;

COMMIT;
