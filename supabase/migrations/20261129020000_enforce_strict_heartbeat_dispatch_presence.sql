-- Reassert the non-negotiable dispatch rule after the Day 2 presence unification:
-- every new offer requires a server heartbeat in the last 90 seconds.
-- FCM is delivery-only and is never an availability substitute.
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
      AND s.last_heartbeat_at > pg_catalog.now() - INTERVAL '90 seconds'
      AND s.last_heartbeat_at <= pg_catalog.now()
  );
$function$;

REVOKE ALL ON FUNCTION app_private.has_doctor_dispatch_presence(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.has_doctor_dispatch_presence(uuid)
  TO service_role;

-- Support both the earlier direct-heartbeat matcher and the later shared-helper
-- matcher. Refuse unknown definitions rather than applying a partial rewrite.
DO $matcher$
DECLARE
  v_definition text;
  v_old_strict text := $old$    AND dds.is_on_duty=true
    AND dds.last_heartbeat_at >= now() - interval '90 seconds'
    AND dds.last_heartbeat_at <= now()$old$;
  v_old_anchor text := $anchor$    AND dds.is_on_duty=true$anchor$;
  v_new text := $new$    AND dds.is_on_duty=true
    AND app_private.has_doctor_dispatch_presence(d.id)$new$;
BEGIN
  SELECT pg_catalog.pg_get_functiondef(
    'app_private.match_dispatch_doctors_without_switch(uuid)'::regprocedure
  ) INTO v_definition;

  IF position('app_private.has_doctor_dispatch_presence(d.id)' IN pg_catalog.lower(v_definition)) > 0 THEN
    NULL; -- The helper below is replaced with the strict implementation above.
  ELSIF position(v_old_strict IN v_definition) > 0 THEN
    EXECUTE pg_catalog.replace(v_definition, v_old_strict, v_new);
  ELSIF position(v_old_anchor IN v_definition) > 0 THEN
    EXECUTE pg_catalog.replace(v_definition, v_old_anchor, v_new);
  ELSE
    RAISE EXCEPTION 'Unexpected dispatch matcher definition; refusing unsafe heartbeat migration';
  END IF;
END;
$matcher$;

-- Capacity must report the same candidate pool as the strict offer matcher.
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

-- Heartbeat success is returned only when the canonical on-duty row was updated.
CREATE OR REPLACE FUNCTION public.doctor_heartbeat(p_doctor_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_doctor_id UUID;
    v_now TIMESTAMPTZ := NOW();
    v_updated_rows INTEGER := 0;
BEGIN
    SELECT id INTO v_doctor_id
    FROM public.doctors
    WHERE id = p_doctor_id OR user_id = p_doctor_id
    LIMIT 1;

    IF v_doctor_id IS NULL THEN
        v_doctor_id := p_doctor_id;
    END IF;

    IF auth.role() IS DISTINCT FROM 'service_role'
       AND (auth.uid() IS NULL
            OR (SELECT user_id FROM public.doctors WHERE id = v_doctor_id) IS DISTINCT FROM auth.uid()) THEN
        RAISE EXCEPTION 'No autorizado para emitir heartbeat de este médico' USING ERRCODE = '42501';
    END IF;

    IF NOT app_private.is_doctor_dispatch_approved(v_doctor_id) THEN
        RAISE EXCEPTION 'DOCTOR_PENDING_CLINICAL_APPROVAL' USING ERRCODE = '42501';
    END IF;

    UPDATE public.doctor_duty_status
    SET last_heartbeat_at = v_now,
        updated_at = v_now
    WHERE doctor_id = v_doctor_id
      AND is_on_duty = true;
    GET DIAGNOSTICS v_updated_rows = ROW_COUNT;

    IF v_updated_rows = 0 THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'DOCTOR_NOT_ON_DUTY',
            'timestamp', v_now,
            'updated_rows', v_updated_rows
        );
    END IF;

    UPDATE public.doctor_on_duty_sessions
    SET last_heartbeat_at = v_now
    WHERE doctor_id = v_doctor_id
      AND status = 'active';

    RETURN jsonb_build_object(
        'success', true,
        'timestamp', v_now,
        'updated_rows', v_updated_rows
    );
END;
$function$;

COMMIT;
