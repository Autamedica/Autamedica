-- Issue #1115: Real server-side queue position and wait estimate for
-- immediate-care pharmacy dispatch requests.
--
-- Security and privacy invariants:
--   1. SECURITY DEFINER with fixed empty search_path; every object is
--      schema-qualified.
--   2. Zero PII and zero enumeration: returns only aggregate queue metrics
--      for the caller's own request (matched by auth.uid() or verified
--      server-side service_role caller). Foreign and non-existent request IDs
--      both return {"found": false}.
--   3. Minimal grants: revoked from PUBLIC and anon; granted only to
--      authenticated and service_role.
--   4. Strictly read-only: does not modify heartbeat/presence functions,
--      existing RLS policies, dispatch matching, payments, or clinical logic.
--   5. Reuses app_private.has_doctor_dispatch_presence(d.id) and
--      app_private.is_doctor_dispatch_approved(d.id) so "available" is never
--      confused with "attending" or stale on-duty flags.

BEGIN;

CREATE INDEX IF NOT EXISTS idx_pharmacy_dispatch_waiting_country_tier_fifo
  ON public.pharmacy_dispatch_requests (
    care_country,
    tier_requested,
    search_started_at,
    created_at,
    id
  )
  WHERE status = 'searching';

CREATE OR REPLACE FUNCTION public.get_my_pharmacy_dispatch_queue_status(
  p_request_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $queue_status$
DECLARE
  v_jwt_role text := COALESCE(auth.role(), '');
  v_is_service boolean := (v_jwt_role = 'service_role');
  v_uid uuid := auth.uid();
  v_req public.pharmacy_dispatch_requests%ROWTYPE;
  v_req_sort_ts timestamptz;
  v_ahead integer := 0;
  v_position integer := 0;
  v_position_basis text := 'not_waiting';
  v_present_doctors integer := 0;
  v_attending_doctors integer := 0;
  v_free_doctors integer := 0;
  v_avg_minutes constant integer := 8;
  v_free_estimate_minutes constant integer := 2;
  v_matched_estimate_minutes constant integer := 1;
  v_estimated_minutes integer := 0;
  v_estimate_basis text := 'not_waiting';
  v_now timestamptz := pg_catalog.now();
BEGIN
  IF p_request_id IS NULL THEN
    RAISE EXCEPTION 'request_id_required' USING ERRCODE = '22023';
  END IF;

  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF v_is_service THEN
    SELECT r.*
      INTO v_req
    FROM public.pharmacy_dispatch_requests r
    WHERE r.id = p_request_id
    LIMIT 1;
  ELSE
    SELECT r.*
      INTO v_req
    FROM public.pharmacy_dispatch_requests r
    WHERE r.id = p_request_id
      AND r.requested_by_user_id = v_uid
    LIMIT 1;
  END IF;

  -- Identical response for foreign and missing IDs to avoid enumeration.
  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('found', false);
  END IF;

  IF v_req.care_country IS NULL OR v_req.care_country NOT IN ('AR', 'BR') THEN
    RETURN pg_catalog.jsonb_build_object(
      'found', true,
      'request_id', v_req.id,
      'status', v_req.status::text,
      'care_country', v_req.care_country,
      'tier_requested', v_req.tier_requested::text,
      'queue_position', 0,
      'requests_ahead', 0,
      'position_basis', 'country_missing',
      'present_doctors_count', 0,
      'attending_doctors_count', 0,
      'free_doctors_count', 0,
      'assumed_avg_minutes', v_avg_minutes,
      'estimated_minutes', 0,
      'estimate_basis', 'country_missing',
      'computed_at', v_now
    );
  END IF;

  -- Aggregate doctors with live dispatch presence in the same country/tier.
  -- Distinguishes total present, currently attending, and free (unoccupied).
  SELECT
    COUNT(*)::integer,
    COUNT(*) FILTER (WHERE s.current_active_request_id IS NOT NULL)::integer,
    COUNT(*) FILTER (WHERE s.current_active_request_id IS NULL)::integer
    INTO v_present_doctors, v_attending_doctors, v_free_doctors
  FROM public.doctors d
  JOIN public.doctor_duty_status s ON s.doctor_id = d.id
  WHERE d.care_country = v_req.care_country
    AND d.active IS TRUE
    AND app_private.is_doctor_dispatch_approved(d.id)
    AND NULLIF(pg_catalog.btrim(d.license_number), '') IS NOT NULL
    AND pg_catalog.upper(pg_catalog.btrim(d.license_number)) !~ '^PENDING'
    AND s.is_on_duty IS TRUE
    AND app_private.has_doctor_dispatch_presence(d.id)
    AND (
      s.active_tiers IS NULL
      OR pg_catalog.cardinality(s.active_tiers) = 0
      OR v_req.tier_requested = ANY(s.active_tiers)
      OR 'general'::public.dispatch_tier_category = ANY(s.active_tiers)
    );

  v_present_doctors := COALESCE(v_present_doctors, 0);
  v_attending_doctors := COALESCE(v_attending_doctors, 0);
  v_free_doctors := COALESCE(v_free_doctors, 0);

  IF v_req.status::text = 'searching' THEN
    v_req_sort_ts := COALESCE(v_req.search_started_at, v_req.created_at);

    SELECT COUNT(*)::integer
      INTO v_ahead
    FROM public.pharmacy_dispatch_requests q
    WHERE q.id <> v_req.id
      AND q.status = 'searching'::public.dispatch_request_status
      AND q.care_country = v_req.care_country
      AND q.tier_requested = v_req.tier_requested
      AND (q.search_timeout_at IS NULL OR q.search_timeout_at > v_now)
      AND (
        COALESCE(q.search_started_at, q.created_at),
        q.created_at,
        q.id
      ) < (
        v_req_sort_ts,
        v_req.created_at,
        v_req.id
      );

    v_ahead := COALESCE(v_ahead, 0);
    v_position := v_ahead + 1;
    v_position_basis := 'searching_fifo';
  ELSIF v_req.status::text = 'pending_payment' THEN
    -- Payment-first requests enter behind currently active searching requests
    -- once payment clears; unpaid checkouts never displace paying patients.
    SELECT COUNT(*)::integer
      INTO v_ahead
    FROM public.pharmacy_dispatch_requests q
    WHERE q.status = 'searching'::public.dispatch_request_status
      AND q.care_country = v_req.care_country
      AND q.tier_requested = v_req.tier_requested
      AND (q.search_timeout_at IS NULL OR q.search_timeout_at > v_now);

    v_ahead := COALESCE(v_ahead, 0);
    v_position := v_ahead + 1;
    v_position_basis := 'pending_payment_projected';
  ELSIF v_req.status::text = 'matched' THEN
    v_ahead := 0;
    v_position := 1;
    v_position_basis := 'matched_assigned';
  ELSE
    v_ahead := 0;
    v_position := 0;
    v_position_basis := 'not_waiting';
  END IF;

  -- Deterministic wait estimate shared with Android estimateQueueWaitMinutes().
  -- Matches the 8-minute baseline already used in pharmacy-on-demand.service.ts.
  IF v_req.status::text = 'matched' THEN
    v_estimated_minutes := v_matched_estimate_minutes;
    v_estimate_basis := 'matched_connecting';
  ELSIF v_req.status::text IN ('searching', 'pending_payment') AND v_position > 0 THEN
    IF v_free_doctors > 0 AND v_position <= v_free_doctors THEN
      v_estimated_minutes := v_free_estimate_minutes;
      v_estimate_basis := 'free_doctor_available';
    ELSIF v_present_doctors > 0 THEN
      v_estimated_minutes := GREATEST(
        v_free_estimate_minutes,
        pg_catalog.ceil(
          (GREATEST(v_position - v_free_doctors, 1)::numeric * v_avg_minutes::numeric)
          / v_present_doctors::numeric
        )::integer
      );
      v_estimate_basis := 'present_doctors_formula';
    ELSE
      -- Baseline when 0 doctors currently hold live dispatch presence:
      -- queue_position * assumed_avg_minutes (equivalent to 1 virtual slot).
      v_estimated_minutes := v_position * v_avg_minutes;
      v_estimate_basis := 'no_present_doctors_baseline';
    END IF;
  ELSE
    v_estimated_minutes := 0;
    v_estimate_basis := 'not_waiting';
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'found', true,
    'request_id', v_req.id,
    'status', v_req.status::text,
    'care_country', v_req.care_country,
    'tier_requested', v_req.tier_requested::text,
    'queue_position', v_position,
    'requests_ahead', v_ahead,
    'position_basis', v_position_basis,
    'present_doctors_count', v_present_doctors,
    'attending_doctors_count', v_attending_doctors,
    'free_doctors_count', v_free_doctors,
    'assumed_avg_minutes', v_avg_minutes,
    'estimated_minutes', v_estimated_minutes,
    'estimate_basis', v_estimate_basis,
    'computed_at', v_now
  );
END;
$queue_status$;

REVOKE ALL ON FUNCTION public.get_my_pharmacy_dispatch_queue_status(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_pharmacy_dispatch_queue_status(uuid)
  TO authenticated, service_role;

COMMIT;
