-- Live doctor presence gate for dispatch (Eduardo, 2026-12-12).
-- A doctor receives offers only while explicitly on duty AND with a fresh
-- heartbeat (<= 2 minutes). A registered FCM token alone no longer qualifies:
-- stale on-duty flags must not receive patients. FCM remains a wake-up
-- delivery channel for doctors who are already present, not proof of presence.
-- Heartbeat writers already exist: Android DoctorDutyHeartbeatService (30s
-- foreground service) and the web DoctorsPortalFrame (30s, visible tab only),
-- both writing doctor_duty_status.last_heartbeat_at via doctor_heartbeat,
-- plus doctor_presence.last_seen_at via heartbeat_my_doctor_presence.
BEGIN;

-- Presence table/RPC are idempotently (re)asserted so environments that missed
-- 20261117120000_doctor_online_presence converge without touching clinical data.
CREATE TABLE IF NOT EXISTS public.doctor_presence (
  doctor_id uuid PRIMARY KEY REFERENCES public.doctors(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  last_seen_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS doctor_presence_last_seen_idx
  ON public.doctor_presence (last_seen_at DESC);

ALTER TABLE public.doctor_presence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.doctor_presence FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.doctor_presence TO service_role;

-- The RPC resolves auth.uid() server-side: a doctor can only heartbeat
-- their own presence, never another doctor's.
CREATE OR REPLACE FUNCTION public.heartbeat_my_doctor_presence()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $presence$
DECLARE
  v_user_id uuid := auth.uid();
  v_doctor_id uuid;
  v_now timestamptz := clock_timestamp();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;

  SELECT d.id
    INTO v_doctor_id
  FROM public.doctors d
  JOIN public.profiles p ON p.user_id = d.user_id
  WHERE d.user_id = v_user_id
    AND d.active IS TRUE
    AND p.active IS TRUE
    AND p.role = 'doctor'
  ORDER BY d.created_at DESC
  LIMIT 1;

  IF v_doctor_id IS NULL THEN
    RAISE EXCEPTION 'active_doctor_profile_required' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.doctor_presence (doctor_id, user_id, last_seen_at)
  VALUES (v_doctor_id, v_user_id, v_now)
  ON CONFLICT (doctor_id) DO UPDATE
    SET user_id = EXCLUDED.user_id,
        last_seen_at = EXCLUDED.last_seen_at;

  RETURN jsonb_build_object('online', true, 'last_seen_at', v_now);
END;
$presence$;

REVOKE ALL ON FUNCTION public.heartbeat_my_doctor_presence() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.heartbeat_my_doctor_presence() TO authenticated, service_role;

-- Dispatch lookup index: on-duty doctors ordered/filtered by heartbeat age.
DO $duty_index$
BEGIN
  IF to_regclass('public.doctor_duty_status') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.doctor_duty_status '
         || 'ADD COLUMN IF NOT EXISTS last_heartbeat_at timestamptz';
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_doctor_duty_live_presence '
         || 'ON public.doctor_duty_status (last_heartbeat_at DESC) '
         || 'WHERE is_on_duty = true';
  END IF;
END;
$duty_index$;

-- Canonical eligibility: explicit duty AND heartbeat within 2 minutes.
-- Matcher and country capacity already call this shared predicate, so
-- tightening it here aligns offers and capacity without rewriting their
-- payment, country, approval, licence, tier, occupancy or rotation guards.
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
      AND s.last_heartbeat_at > pg_catalog.now() - INTERVAL '120 seconds'
  );
$function$;

REVOKE ALL ON FUNCTION app_private.has_doctor_dispatch_presence(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.has_doctor_dispatch_presence(uuid)
  TO service_role;

-- Admin aggregates use the same 2-minute freshness window.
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
   AND presence.last_seen_at > clock_timestamp() - interval '120 seconds'
  GROUP BY countries.care_country
  ORDER BY countries.care_country;
$summary$;

REVOKE ALL ON FUNCTION public.admin_get_online_doctors_by_country() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_online_doctors_by_country() TO service_role;

COMMIT;
