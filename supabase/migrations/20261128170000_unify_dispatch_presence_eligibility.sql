-- Align matcher and public capacity with the frozen dispatch-presence rule:
-- fresh DB heartbeat OR a non-empty FCM destination registered on the doctor's profile.
-- This is an eligibility signal only; it does not prove provider delivery/receipt.
BEGIN;

CREATE OR REPLACE FUNCTION app_private.has_doctor_dispatch_presence(p_doctor_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.doctors d
    JOIN public.doctor_duty_status s ON s.doctor_id = d.id
    WHERE d.id = p_doctor_id
      AND s.is_on_duty IS TRUE
      AND (
        s.last_heartbeat_at > pg_catalog.now() - INTERVAL '90 seconds'
        OR EXISTS (
          SELECT 1
          FROM public.profiles fcm
          WHERE fcm.user_id = d.user_id
            AND NULLIF(pg_catalog.btrim(fcm.fcm_token), '') IS NOT NULL
        )
      )
  );
$function$;

REVOKE ALL ON FUNCTION app_private.has_doctor_dispatch_presence(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.has_doctor_dispatch_presence(uuid)
  TO service_role;

-- The matcher had lost both presence alternatives in the 2026-11-17
-- heartbeat-independent queue migration. Add the shared predicate without
-- rewriting its payment, country, clinical approval, licence, tier, occupancy,
-- pending-offer, sequential-rotation or ranking guards.
DO $matcher$
DECLARE
  v_definition text;
  v_old text := $old$    AND dds.is_on_duty=true
$old$;
  v_new text := $new$    AND dds.is_on_duty=true
    AND app_private.has_doctor_dispatch_presence(d.id)
$new$;
BEGIN
  SELECT pg_catalog.pg_get_functiondef(
    'app_private.match_dispatch_doctors_without_switch(uuid)'::regprocedure
  ) INTO v_definition;

  IF position(
       'app_private.has_doctor_dispatch_presence(d.id)' IN pg_catalog.lower(v_definition)
     ) > 0 THEN
    NULL; -- Idempotent replay.
  ELSIF position(v_old IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Unexpected matcher duty predicate; refusing unsafe migration';
  ELSE
    EXECUTE pg_catalog.replace(v_definition, v_old, v_new);
  END IF;
END;
$matcher$;

-- Capacity must estimate the same candidate pool used by the matcher.
-- Keep its public result aggregate-only and country-scoped.
CREATE OR REPLACE FUNCTION public.get_country_on_duty_capacity(p_care_country text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_count integer;
BEGIN
  IF p_care_country IS NULL OR p_care_country NOT IN ('AR', 'BR') THEN
    RETURN 0;
  END IF;

  SELECT COUNT(*)::integer
    INTO v_count
  FROM public.doctors d
  JOIN public.doctor_duty_status s ON s.doctor_id = d.id
  WHERE d.care_country = p_care_country
    AND d.active IS TRUE
    AND app_private.is_doctor_dispatch_approved(d.id)
    AND NULLIF(pg_catalog.btrim(d.license_number), '') IS NOT NULL
    AND pg_catalog.upper(pg_catalog.btrim(d.license_number)) !~ '^PENDING'
    AND s.is_on_duty IS TRUE
    AND app_private.has_doctor_dispatch_presence(d.id)
    AND s.current_active_request_id IS NULL
    AND (
      s.active_tiers IS NULL
      OR pg_catalog.cardinality(s.active_tiers) = 0
      OR 'general'::public.dispatch_tier_category = ANY(s.active_tiers)
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.dispatch_offers o
      WHERE o.doctor_id = d.id
        AND o.status = 'pending'
        AND o.expires_at > pg_catalog.now()
    );

  RETURN COALESCE(v_count, 0);
END;
$function$;

-- Preserve the existing aggregate RPC ACL; CREATE OR REPLACE does not reset it.
COMMIT;
