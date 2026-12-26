-- Ref #1270: Doctor ranking metrics count verified completed consultations from
-- both appointments and pharmacy_dispatch_requests (deduplicated), exclude QA/test
-- data and unverified/non-completed rows, and recalculate on dispatch completion.
--
-- Canonical public badge evidence contract ("atención completada real"):
--   1. Appointments (`public.appointments`):
--      - Must have `status = 'completed'`, `deleted_at IS NULL`, and non-QA
--        doctor/patient.
--      - Must have at least one verifiable clinical or financial proof:
--          a) Linked `public.calls` row with status IN ('connected', 'ended')
--             and reason NOT IN ('connection_not_established', 'stale_call_timeout'), OR
--          b) Linked `public.telemedicine_sessions` row with status = 'completed'
--             and (started_at IS NOT NULL OR duration_seconds > 0), OR
--          c) Linked clinical artifact: non-deleted `public.medical_records`, OR
--             non-draft/non-cancelled `public.prescriptions`, `public.medical_orders`,
--             or `public.medical_certificates`, OR
--          d) Reconciled financial/credit proof: `public.appointment_payments`
--             with status = 'approved', OR `public.doctor_earnings` with
--             status IN ('pending', 'processing', 'paid'), OR `public.patient_consultation_credits`
--             with status = 'consumed'.
--      - Approved payment is NOT mandatory when call/session/clinical evidence
--        proves the consultation genuinely occurred (e.g. platform billing failure).
--      - Bare `status = 'completed'` rows with no call/session/clinical proof and
--        only pending/missing payment rows are excluded.
--   2. Pharmacy Dispatch (`public.pharmacy_dispatch_requests`):
--      - Must have `status = 'completed'`, `assigned_doctor_id IS NOT NULL`, and
--        non-QA doctor/patient/requester/room.
--      - Must have at least one verifiable clinical or financial proof:
--          a) Dual Cloudflare session IDs (`doctor_cf_session_id` and
--             `patient_cf_session_id` both non-empty), OR
--          b) Both call timestamps (`call_started_at` and `call_ended_at`), OR
--          c) Linked `public.calls` row (`call_id`) with status IN ('connected', 'ended')
--             and reason NOT IN ('connection_not_established', 'stale_call_timeout'), OR
--          d) Linked non-draft/non-cancelled `public.medical_certificates`, OR
--          e) Reconciled financial/credit proof: `public.pharmacy_dispatch_payments`
--             with status = 'approved' and `paid_at IS NOT NULL`, OR
--             `public.doctor_earnings` with status IN ('pending', 'processing', 'paid'), OR
--             `public.patient_consultation_credits` with status = 'consumed'.
--   3. Cross-channel deduplication (`appointment` <-> `pharmacy_dispatch_request`):
--      - Collapsed to 1 when sharing `calls.id` (`calls.appointment_id = a.id` and
--        `dispatch.call_id = calls.id`), sharing a WebRTC room ID across `calls`,
--        `telemedicine_sessions`, or `appointments.meeting_url`, or matching the
--        same `(doctor_id, patient_id)` within +/- 30 minutes (1800 seconds).
--   4. Pricing configs (`pharmacy_dispatch_pricing_configs` ARS 38.000 / 15.000)
--      are untouched.

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

CREATE SCHEMA IF NOT EXISTS app_private;

-- ============================================================================
-- 1. QA / Test Data Classification Helpers (mirrors classifyAccountQa)
-- ============================================================================

CREATE OR REPLACE FUNCTION app_private.is_qa_user_profile(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT CASE
    WHEN p_user_id IS NULL THEN false
    ELSE COALESCE((
      SELECT
        CASE
          WHEN pr.is_qa IS TRUE THEN true
          WHEN pr.is_qa IS FALSE AND pr.qa_marked_at IS NOT NULL THEN false
          ELSE (
            pg_catalog.strpos(v.norm_email, '+qa@') > 0
            OR pg_catalog.strpos(v.norm_email, 'qa.') > 0
            OR pg_catalog.strpos(v.norm_email, 'qa-') > 0
            OR pg_catalog.strpos(v.norm_email, 'qa_') > 0
            OR pg_catalog.strpos(v.norm_email, 'test@') > 0
            OR pg_catalog.strpos(v.norm_email, '.test') > 0
            OR pg_catalog.strpos(v.norm_email, 'e2e') > 0
            OR pg_catalog.strpos(v.norm_email, 'sandbox') > 0
            OR pg_catalog.strpos(v.norm_email, '@example.com') > 0
            OR pg_catalog.strpos(v.norm_email, 'bounced_') > 0
          )
        END
      FROM public.profiles pr
      LEFT JOIN auth.users u ON u.id = pr.user_id
      CROSS JOIN LATERAL (
        SELECT pg_catalog.lower(
          pg_catalog.btrim(
            COALESCE(
              NULLIF(pg_catalog.btrim(COALESCE(pr.email, '')), ''),
              NULLIF(pg_catalog.btrim(COALESCE(u.email, '')), ''),
              ''
            )
          )
        ) AS norm_email
      ) v
      WHERE pr.user_id = p_user_id
      LIMIT 1
    ), false)
  END;
$function$;

REVOKE ALL ON FUNCTION app_private.is_qa_user_profile(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.is_qa_user_profile(uuid) TO service_role;

CREATE OR REPLACE FUNCTION app_private.is_qa_patient(p_patient_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT CASE
    WHEN p_patient_id IS NULL THEN false
    ELSE COALESCE((
      SELECT app_private.is_qa_user_profile(pat.user_id)
      FROM public.patients pat
      WHERE pat.id = p_patient_id
      LIMIT 1
    ), false)
  END;
$function$;

REVOKE ALL ON FUNCTION app_private.is_qa_patient(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.is_qa_patient(uuid) TO service_role;

CREATE OR REPLACE FUNCTION app_private.is_qa_doctor(p_doctor_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT CASE
    WHEN p_doctor_id IS NULL THEN false
    ELSE COALESCE((
      SELECT
        CASE
          WHEN pr.is_qa IS TRUE THEN true
          WHEN pr.is_qa IS FALSE AND pr.qa_marked_at IS NOT NULL THEN false
          WHEN app_private.is_qa_user_profile(d.user_id) THEN true
          WHEN pg_catalog.starts_with(v.norm_license, 'DEMO')
            OR pg_catalog.strpos(v.norm_license, '-DEMO-') > 0
            OR pg_catalog.strpos(v.norm_license, 'TEST') > 0
            OR pg_catalog.starts_with(v.norm_refeps, 'DEMO')
            OR pg_catalog.strpos(v.norm_refeps, '-DEMO-') > 0
            THEN true
          ELSE false
        END
      FROM public.doctors d
      LEFT JOIN public.profiles pr ON pr.user_id = d.user_id
      CROSS JOIN LATERAL (
        SELECT
          pg_catalog.upper(pg_catalog.btrim(COALESCE(d.license_number, ''))) AS norm_license,
          pg_catalog.upper(pg_catalog.btrim(COALESCE(d.refeps_id, ''))) AS norm_refeps
      ) v
      WHERE d.id = p_doctor_id
      LIMIT 1
    ), false)
  END;
$function$;

REVOKE ALL ON FUNCTION app_private.is_qa_doctor(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.is_qa_doctor(uuid) TO service_role;

CREATE OR REPLACE FUNCTION app_private.is_qa_pharmacy_dispatch(p_dispatch_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT CASE
    WHEN p_dispatch_id IS NULL THEN false
    ELSE COALESCE((
      SELECT
        app_private.is_qa_patient(r.patient_id)
        OR app_private.is_qa_user_profile(r.requested_by_user_id)
        OR pg_catalog.starts_with(v.norm_room, 'qa_')
        OR pg_catalog.starts_with(v.norm_room, 'qa-')
        OR pg_catalog.starts_with(v.norm_room, 'e2e_')
        OR pg_catalog.starts_with(v.norm_room, 'e2e-')
        OR pg_catalog.starts_with(v.norm_room, 'test_')
        OR pg_catalog.starts_with(v.norm_room, 'test-')
        OR pg_catalog.starts_with(v.norm_room, 'smoke_')
        OR pg_catalog.starts_with(v.norm_room, 'smoke-')
      FROM public.pharmacy_dispatch_requests r
      CROSS JOIN LATERAL (
        SELECT pg_catalog.lower(pg_catalog.btrim(COALESCE(r.cloudflare_room_id, ''))) AS norm_room
      ) v
      WHERE r.id = p_dispatch_id
      LIMIT 1
    ), false)
  END;
$function$;

REVOKE ALL ON FUNCTION app_private.is_qa_pharmacy_dispatch(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.is_qa_pharmacy_dispatch(uuid) TO service_role;

-- ============================================================================
-- 2. Verified Clinical Attention Evidence Helpers
-- ============================================================================

CREATE OR REPLACE FUNCTION app_private.appointment_has_verified_attention_evidence(p_appointment_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT CASE
    WHEN p_appointment_id IS NULL THEN false
    ELSE (
      -- 1) Call evidence: connected or ended without failed-connection/timeout reason
      EXISTS (
        SELECT 1
        FROM public.calls c
        WHERE c.appointment_id = p_appointment_id
          AND c.status::text IN ('connected', 'ended')
          AND COALESCE(c.reason, '') NOT IN ('connection_not_established', 'stale_call_timeout')
      )
      -- 2) Telemedicine session evidence: completed with real start or positive duration
      OR EXISTS (
        SELECT 1
        FROM public.telemedicine_sessions ts
        WHERE ts.appointment_id = p_appointment_id
          AND ts.status = 'completed'
          AND (ts.started_at IS NOT NULL OR COALESCE(ts.duration_seconds, 0) > 0)
      )
      -- 3) Clinical output evidence linked to the appointment
      OR EXISTS (
        SELECT 1
        FROM public.medical_records mr
        WHERE mr.appointment_id = p_appointment_id
          AND mr.deleted_at IS NULL
      )
      OR EXISTS (
        SELECT 1
        FROM public.prescriptions rx
        WHERE rx.appointment_id = p_appointment_id
          AND rx.status NOT IN ('draft', 'cancelled')
      )
      OR EXISTS (
        SELECT 1
        FROM public.medical_orders mo
        WHERE mo.appointment_id = p_appointment_id
          AND mo.status NOT IN ('draft', 'cancelled')
      )
      OR EXISTS (
        SELECT 1
        FROM public.medical_certificates mc
        WHERE mc.appointment_id = p_appointment_id
          AND mc.status NOT IN ('draft', 'cancelled')
      )
      -- 4) Reconciled financial / earning / credit proof
      OR EXISTS (
        SELECT 1
        FROM public.appointment_payments ap
        WHERE ap.appointment_id = p_appointment_id
          AND ap.status = 'approved'
      )
      OR EXISTS (
        SELECT 1
        FROM public.doctor_earnings de
        WHERE de.appointment_id = p_appointment_id
          AND de.status IN ('pending', 'processing', 'paid')
      )
      OR EXISTS (
        SELECT 1
        FROM public.patient_consultation_credits cc
        WHERE cc.consumed_appointment_id = p_appointment_id
          AND cc.status = 'consumed'
      )
    )
  END;
$function$;

REVOKE ALL ON FUNCTION app_private.appointment_has_verified_attention_evidence(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.appointment_has_verified_attention_evidence(uuid) TO service_role;

COMMENT ON FUNCTION app_private.appointment_has_verified_attention_evidence(uuid) IS
  'Canonical proof predicate for public doctor badge (#1270): returns true when an appointment has verifiable call/session, clinical artifact, or reconciled payment/earning/credit evidence. Approved payment is not required if real call/clinical evidence exists; bare status=completed rows without proof return false.';

CREATE OR REPLACE FUNCTION app_private.pharmacy_dispatch_has_verified_attention_evidence(p_dispatch_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT CASE
    WHEN p_dispatch_id IS NULL THEN false
    ELSE EXISTS (
      SELECT 1
      FROM public.pharmacy_dispatch_requests r
      WHERE r.id = p_dispatch_id
        AND (
          -- 1) Dual Cloudflare session proof
          (
            NULLIF(pg_catalog.btrim(COALESCE(r.doctor_cf_session_id, '')), '') IS NOT NULL
            AND NULLIF(pg_catalog.btrim(COALESCE(r.patient_cf_session_id, '')), '') IS NOT NULL
          )
          -- 2) Call start and end timestamps recorded
          OR (r.call_started_at IS NOT NULL AND r.call_ended_at IS NOT NULL)
          -- 3) Linked call connected or ended normally
          OR (
            r.call_id IS NOT NULL
            AND EXISTS (
              SELECT 1
              FROM public.calls c
              WHERE c.id = r.call_id
                AND c.status::text IN ('connected', 'ended')
                AND COALESCE(c.reason, '') NOT IN ('connection_not_established', 'stale_call_timeout')
            )
          )
          -- 4) Linked issued clinical certificate
          OR EXISTS (
            SELECT 1
            FROM public.medical_certificates mc
            WHERE mc.dispatch_request_id = r.id
              AND mc.status NOT IN ('draft', 'cancelled')
          )
          -- 5) Reconciled payment / doctor earning / consumed credit proof
          OR EXISTS (
            SELECT 1
            FROM public.pharmacy_dispatch_payments p
            WHERE p.dispatch_request_id = r.id
              AND p.status = 'approved'
              AND p.paid_at IS NOT NULL
          )
          OR EXISTS (
            SELECT 1
            FROM public.doctor_earnings de
            WHERE de.dispatch_request_id = r.id
              AND de.status IN ('pending', 'processing', 'paid')
          )
          OR EXISTS (
            SELECT 1
            FROM public.patient_consultation_credits cc
            WHERE cc.consumed_dispatch_request_id = r.id
              AND cc.status = 'consumed'
          )
        )
    )
  END;
$function$;

REVOKE ALL ON FUNCTION app_private.pharmacy_dispatch_has_verified_attention_evidence(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.pharmacy_dispatch_has_verified_attention_evidence(uuid) TO service_role;

COMMENT ON FUNCTION app_private.pharmacy_dispatch_has_verified_attention_evidence(uuid) IS
  'Canonical proof predicate for public doctor badge (#1270): returns true when a pharmacy dispatch request has dual-session/call proof, linked clinical certificate, or reconciled approved payment/earning/credit evidence.';

-- ============================================================================
-- 3. Deduplicated Doctor Consultation Stats & Read-Only Backfill Preview
-- ============================================================================

CREATE OR REPLACE FUNCTION app_private.compute_doctor_consultation_stats(target_doctor_id uuid)
RETURNS TABLE (
  total_consultations integer,
  completed_consultations integer,
  verified_appointments integer,
  verified_dispatches integer,
  deduplicated_overlap integer,
  excluded_unverified_completed_appointments integer,
  excluded_qa_completed integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  WITH doctor_qa AS (
    SELECT app_private.is_qa_doctor(target_doctor_id) AS is_qa
  ),
  raw_dispatches AS (
    SELECT
      r.id,
      r.patient_id,
      r.call_id,
      NULLIF(pg_catalog.btrim(COALESCE(r.cloudflare_room_id, '')), '') AS room_id,
      r.status::text AS status,
      COALESCE(r.call_started_at, r.matched_at, r.created_at) AS event_at,
      (dq.is_qa OR app_private.is_qa_pharmacy_dispatch(r.id)) AS is_qa,
      (
        r.status::text = 'completed'
        AND app_private.pharmacy_dispatch_has_verified_attention_evidence(r.id)
      ) AS is_verified_completed
    FROM public.pharmacy_dispatch_requests r
    CROSS JOIN doctor_qa dq
    WHERE r.assigned_doctor_id = target_doctor_id
  ),
  eligible_dispatches AS (
    SELECT *
    FROM raw_dispatches
    WHERE NOT is_qa
      AND (
        is_verified_completed
        OR status IN ('matched', 'in_call', 'transferring', 'transferred', 'cancelled', 'expired')
      )
  ),
  verified_dispatch_rows AS (
    SELECT *
    FROM eligible_dispatches
    WHERE is_verified_completed
  ),
  raw_appointments AS (
    SELECT
      a.id,
      a.patient_id,
      a.status::text AS status,
      COALESCE(a.start_time, a.created_at) AS event_at,
      NULLIF(pg_catalog.btrim(COALESCE(a.meeting_url, '')), '') AS meeting_url,
      (dq.is_qa OR app_private.is_qa_patient(a.patient_id)) AS is_qa,
      (
        a.status::text = 'completed'
        AND app_private.appointment_has_verified_attention_evidence(a.id)
      ) AS is_verified_completed
    FROM public.appointments a
    CROSS JOIN doctor_qa dq
    WHERE a.doctor_id = target_doctor_id
      AND a.deleted_at IS NULL
  ),
  appointment_dispatch_links AS (
    SELECT
      a.id AS appointment_id,
      EXISTS (
        SELECT 1
        FROM eligible_dispatches d
        WHERE
          (
            d.call_id IS NOT NULL
            AND EXISTS (
              SELECT 1
              FROM public.calls c
              WHERE c.id = d.call_id
                AND c.appointment_id = a.id
            )
          )
          OR (
            d.room_id IS NOT NULL
            AND (
              EXISTS (
                SELECT 1
                FROM public.calls c
                WHERE c.appointment_id = a.id
                  AND c.room_id = d.room_id
              )
              OR EXISTS (
                SELECT 1
                FROM public.telemedicine_sessions ts
                WHERE ts.appointment_id = a.id
                  AND ts.room_id = d.room_id
              )
              OR (
                a.meeting_url IS NOT NULL
                AND pg_catalog.strpos(a.meeting_url, d.room_id) > 0
              )
            )
          )
          OR (
            a.patient_id IS NOT NULL
            AND d.patient_id IS NOT NULL
            AND a.patient_id = d.patient_id
            AND pg_catalog.abs(EXTRACT(EPOCH FROM (d.event_at - a.event_at))) <= 1800
          )
      ) AS matches_any_eligible_dispatch,
      EXISTS (
        SELECT 1
        FROM verified_dispatch_rows d
        WHERE
          (
            d.call_id IS NOT NULL
            AND EXISTS (
              SELECT 1
              FROM public.calls c
              WHERE c.id = d.call_id
                AND c.appointment_id = a.id
            )
          )
          OR (
            d.room_id IS NOT NULL
            AND (
              EXISTS (
                SELECT 1
                FROM public.calls c
                WHERE c.appointment_id = a.id
                  AND c.room_id = d.room_id
              )
              OR EXISTS (
                SELECT 1
                FROM public.telemedicine_sessions ts
                WHERE ts.appointment_id = a.id
                  AND ts.room_id = d.room_id
              )
              OR (
                a.meeting_url IS NOT NULL
                AND pg_catalog.strpos(a.meeting_url, d.room_id) > 0
              )
            )
          )
          OR (
            a.patient_id IS NOT NULL
            AND d.patient_id IS NOT NULL
            AND a.patient_id = d.patient_id
            AND pg_catalog.abs(EXTRACT(EPOCH FROM (d.event_at - a.event_at))) <= 1800
          )
      ) AS matches_verified_dispatch
    FROM raw_appointments a
    WHERE NOT a.is_qa
  ),
  counts AS (
    SELECT
      (
        SELECT COUNT(DISTINCT COALESCE('call:' || d.call_id::text, 'dispatch:' || d.id::text))::integer
        FROM verified_dispatch_rows d
      ) AS v_verified_dispatches,
      (
        SELECT COUNT(*)::integer
        FROM raw_appointments a
        JOIN appointment_dispatch_links l ON l.appointment_id = a.id
        WHERE NOT a.is_qa
          AND a.is_verified_completed
          AND NOT l.matches_verified_dispatch
      ) AS v_verified_appointments,
      (
        SELECT COUNT(*)::integer
        FROM raw_appointments a
        JOIN appointment_dispatch_links l ON l.appointment_id = a.id
        WHERE NOT a.is_qa
          AND a.is_verified_completed
          AND l.matches_verified_dispatch
      ) AS v_dedup_overlap,
      (
        SELECT COUNT(DISTINCT COALESCE('call:' || d.call_id::text, 'dispatch:' || d.id::text))::integer
        FROM eligible_dispatches d
      ) + (
        SELECT COUNT(*)::integer
        FROM raw_appointments a
        JOIN appointment_dispatch_links l ON l.appointment_id = a.id
        WHERE NOT a.is_qa
          AND NOT l.matches_any_eligible_dispatch
          AND (
            a.is_verified_completed
            OR a.status IN ('scheduled', 'confirmed', 'in_progress', 'cancelled', 'no_show')
          )
      ) AS v_total_raw,
      (
        SELECT COUNT(*)::integer
        FROM raw_appointments a
        WHERE NOT a.is_qa
          AND a.status = 'completed'
          AND NOT a.is_verified_completed
      ) AS v_excluded_unverified_appts,
      (
        (
          SELECT COUNT(*)::integer
          FROM raw_appointments a
          WHERE a.is_qa AND a.status = 'completed'
        ) + (
          SELECT COUNT(*)::integer
          FROM raw_dispatches d
          WHERE d.is_qa AND d.status = 'completed'
        )
      ) AS v_excluded_qa
  )
  SELECT
    GREATEST(c.v_total_raw, c.v_verified_dispatches + c.v_verified_appointments)::integer AS total_consultations,
    (c.v_verified_dispatches + c.v_verified_appointments)::integer AS completed_consultations,
    c.v_verified_appointments AS verified_appointments,
    c.v_verified_dispatches AS verified_dispatches,
    c.v_dedup_overlap AS deduplicated_overlap,
    c.v_excluded_unverified_appts AS excluded_unverified_completed_appointments,
    c.v_excluded_qa AS excluded_qa_completed
  FROM counts c;
$function$;

REVOKE ALL ON FUNCTION app_private.compute_doctor_consultation_stats(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.compute_doctor_consultation_stats(uuid) TO service_role;

CREATE OR REPLACE FUNCTION app_private.preview_doctor_ranking_backfill()
RETURNS TABLE (
  doctor_id uuid,
  before_total_consultations integer,
  after_total_consultations integer,
  before_completed_consultations integer,
  after_completed_consultations integer,
  verified_appointments integer,
  verified_dispatches integer,
  deduplicated_overlap integer,
  excluded_unverified_completed_appointments integer,
  excluded_qa_completed integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  WITH target_doctors AS (
    SELECT d.id AS doctor_id
    FROM public.doctors d
    WHERE d.active IS TRUE
    UNION
    SELECT m.doctor_id
    FROM public.doctor_ranking_metrics m
  )
  SELECT
    td.doctor_id,
    COALESCE(m.total_consultations, 0)::integer AS before_total_consultations,
    s.total_consultations AS after_total_consultations,
    COALESCE(m.completed_consultations, 0)::integer AS before_completed_consultations,
    s.completed_consultations AS after_completed_consultations,
    s.verified_appointments,
    s.verified_dispatches,
    s.deduplicated_overlap,
    s.excluded_unverified_completed_appointments,
    s.excluded_qa_completed
  FROM target_doctors td
  LEFT JOIN public.doctor_ranking_metrics m ON m.doctor_id = td.doctor_id
  CROSS JOIN LATERAL app_private.compute_doctor_consultation_stats(td.doctor_id) s
  ORDER BY td.doctor_id ASC;
$function$;

REVOKE ALL ON FUNCTION app_private.preview_doctor_ranking_backfill() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.preview_doctor_ranking_backfill() TO service_role;

COMMENT ON FUNCTION app_private.preview_doctor_ranking_backfill() IS
  'Zero-PII read-only preview of before/after consultation counts per doctor_id for #1270 backfill auditing.';

-- ============================================================================
-- 4. Update Ranking Recalculation Functions (Fixed search_path + Service-Only)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.recalculate_doctor_ranking_positions()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  UPDATE public.doctor_ranking_metrics AS metrics
  SET rank_position = ranked.rn
  FROM (
    SELECT
      doctor_id,
      ROW_NUMBER() OVER (
        ORDER BY overall_score DESC, completed_consultations DESC, community_helpful_reactions DESC, total_reviews DESC, doctor_id ASC
      ) AS rn
    FROM public.doctor_ranking_metrics
  ) AS ranked
  WHERE metrics.doctor_id = ranked.doctor_id
    AND metrics.rank_position IS DISTINCT FROM ranked.rn;
END;
$function$;

REVOKE ALL ON FUNCTION public.recalculate_doctor_ranking_positions() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.recalculate_doctor_ranking_positions() TO service_role;

CREATE OR REPLACE FUNCTION public.recalculate_doctor_metrics(target_doctor_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_avg_rating numeric(3,2);
  v_total_reviews integer;
  v_total_consult integer;
  v_completed integer;
  v_completion_rate numeric(5,2);
  v_avg_punct numeric(3,2);
  v_avg_comm numeric(3,2);
  v_avg_prof numeric(3,2);
  v_avg_clin numeric(3,2);
  v_clinical_score numeric(5,2);
  v_overall numeric(5,2);
  v_last_review timestamptz;
  v_community_replies integer;
  v_community_threads integer;
  v_community_helpful integer;
  v_community_score numeric(5,2);
  v_community_last_activity timestamptz;
BEGIN
  IF target_doctor_id IS NULL THEN
    RETURN;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.doctors d WHERE d.id = target_doctor_id) THEN
    RETURN;
  END IF;

  SELECT
    COALESCE(AVG(r.overall_rating), 0),
    COUNT(*),
    COALESCE(AVG(r.punctuality_rating), 0),
    COALESCE(AVG(r.communication_rating), 0),
    COALESCE(AVG(r.professionalism_rating), 0),
    COALESCE(AVG(r.clinical_quality_rating), 0),
    MAX(r.created_at)
  INTO v_avg_rating, v_total_reviews, v_avg_punct, v_avg_comm, v_avg_prof, v_avg_clin, v_last_review
  FROM public.doctor_reviews r
  WHERE r.doctor_id = target_doctor_id
    AND r.status::text = 'approved'
    AND NOT app_private.is_qa_patient(r.patient_id);

  SELECT
    s.total_consultations,
    s.completed_consultations
  INTO v_total_consult, v_completed
  FROM app_private.compute_doctor_consultation_stats(target_doctor_id) s;

  v_total_consult := COALESCE(v_total_consult, 0);
  v_completed := COALESCE(v_completed, 0);

  SELECT
    COUNT(*),
    COUNT(DISTINCT c.post_id),
    COALESCE(SUM(c.reaction_count), 0),
    MAX(c.created_at)
  INTO v_community_replies, v_community_threads, v_community_helpful, v_community_last_activity
  FROM public.community_post_comments c
  WHERE c.doctor_author_id = target_doctor_id
    AND c.author_role = 'doctor'
    AND c.deleted_at IS NULL;

  v_completion_rate := CASE WHEN v_total_consult > 0
    THEN pg_catalog.round((v_completed::numeric / v_total_consult) * 100, 2)
    ELSE 0
  END;

  v_clinical_score := pg_catalog.round(
    (COALESCE(v_avg_rating, 0) / 5.0 * 40) +
    (COALESCE(v_completion_rate, 0) / 100.0 * 20) +
    (COALESCE(v_avg_comm, 0) / 5.0 * 15) +
    (COALESCE(v_avg_clin, 0) / 5.0 * 15) +
    (LEAST(v_total_reviews, 50) / 50.0 * 10),
  2);

  v_community_score := pg_catalog.round(
    (LEAST(COALESCE(v_community_helpful, 0), 120) / 120.0 * 60) +
    (LEAST(COALESCE(v_community_threads, 0), 40) / 40.0 * 25) +
    (LEAST(COALESCE(v_community_replies, 0), 80) / 80.0 * 15),
  2);

  v_overall := pg_catalog.round(
    LEAST(100, COALESCE(v_clinical_score, 0) + (COALESCE(v_community_score, 0) * 0.15)),
  2);

  INSERT INTO public.doctor_ranking_metrics (
    doctor_id,
    avg_rating,
    total_reviews,
    total_consultations,
    completed_consultations,
    completion_rate,
    avg_punctuality,
    avg_communication,
    avg_professionalism,
    avg_clinical_quality,
    clinical_score,
    community_replies,
    community_threads_helped,
    community_helpful_reactions,
    community_score,
    community_last_activity_at,
    overall_score,
    last_review_at,
    recalculated_at
  ) VALUES (
    target_doctor_id,
    v_avg_rating,
    v_total_reviews,
    v_total_consult,
    v_completed,
    v_completion_rate,
    v_avg_punct,
    v_avg_comm,
    v_avg_prof,
    v_avg_clin,
    v_clinical_score,
    v_community_replies,
    v_community_threads,
    v_community_helpful,
    v_community_score,
    v_community_last_activity,
    v_overall,
    v_last_review,
    pg_catalog.now()
  )
  ON CONFLICT (doctor_id) DO UPDATE SET
    avg_rating = EXCLUDED.avg_rating,
    total_reviews = EXCLUDED.total_reviews,
    total_consultations = EXCLUDED.total_consultations,
    completed_consultations = EXCLUDED.completed_consultations,
    completion_rate = EXCLUDED.completion_rate,
    avg_punctuality = EXCLUDED.avg_punctuality,
    avg_communication = EXCLUDED.avg_communication,
    avg_professionalism = EXCLUDED.avg_professionalism,
    avg_clinical_quality = EXCLUDED.avg_clinical_quality,
    clinical_score = EXCLUDED.clinical_score,
    community_replies = EXCLUDED.community_replies,
    community_threads_helped = EXCLUDED.community_threads_helped,
    community_helpful_reactions = EXCLUDED.community_helpful_reactions,
    community_score = EXCLUDED.community_score,
    community_last_activity_at = EXCLUDED.community_last_activity_at,
    overall_score = EXCLUDED.overall_score,
    last_review_at = EXCLUDED.last_review_at,
    recalculated_at = pg_catalog.now();

  PERFORM public.evaluate_doctor_badges(target_doctor_id);
END;
$function$;

REVOKE ALL ON FUNCTION public.recalculate_doctor_metrics(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.recalculate_doctor_metrics(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.recalculate_all_rankings()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  PERFORM public.recalculate_doctor_metrics(target.doctor_id)
  FROM (
    SELECT d.id AS doctor_id
    FROM public.doctors AS d
    WHERE d.active IS TRUE
    UNION
    SELECT m.doctor_id
    FROM public.doctor_ranking_metrics AS m
  ) AS target;

  PERFORM public.recalculate_doctor_ranking_positions();
END;
$function$;

REVOKE ALL ON FUNCTION public.recalculate_all_rankings() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.recalculate_all_rankings() TO service_role;

COMMENT ON TABLE public.doctor_ranking_metrics IS
  'Cached ranking metrics per doctor, recalculated on reviews, appointments, verified pharmacy dispatches, calls, and reconciled payments (#1270).';

-- ============================================================================
-- 5. Live Recalculation Triggers (Appointments, Dispatches, Payments, Calls)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.trigger_recalculate_on_appointment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_changed boolean := false;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.doctor_id IS NOT NULL THEN
      PERFORM public.recalculate_doctor_metrics(NEW.doctor_id);
      PERFORM public.recalculate_doctor_ranking_positions();
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.doctor_id IS NOT NULL THEN
      PERFORM public.recalculate_doctor_metrics(OLD.doctor_id);
      PERFORM public.recalculate_doctor_ranking_positions();
    END IF;
    RETURN OLD;
  ELSE
    IF NEW.status IS DISTINCT FROM OLD.status
       OR NEW.deleted_at IS DISTINCT FROM OLD.deleted_at
       OR NEW.doctor_id IS DISTINCT FROM OLD.doctor_id
       OR NEW.patient_id IS DISTINCT FROM OLD.patient_id THEN
      IF OLD.doctor_id IS NOT NULL AND OLD.doctor_id IS DISTINCT FROM NEW.doctor_id THEN
        PERFORM public.recalculate_doctor_metrics(OLD.doctor_id);
        v_changed := true;
      END IF;
      IF NEW.doctor_id IS NOT NULL THEN
        PERFORM public.recalculate_doctor_metrics(NEW.doctor_id);
        v_changed := true;
      END IF;
      IF v_changed THEN
        PERFORM public.recalculate_doctor_ranking_positions();
      END IF;
    END IF;
    RETURN NEW;
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.trigger_recalculate_on_appointment() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trigger_recalculate_on_appointment() TO service_role;

DROP TRIGGER IF EXISTS trg_appointment_recalc ON public.appointments;
CREATE TRIGGER trg_appointment_recalc
  AFTER INSERT OR UPDATE OF status, deleted_at, doctor_id, patient_id OR DELETE
  ON public.appointments
  FOR EACH ROW
  EXECUTE FUNCTION public.trigger_recalculate_on_appointment();

CREATE OR REPLACE FUNCTION app_private.trigger_recalculate_on_pharmacy_dispatch()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_changed boolean := false;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.assigned_doctor_id IS NOT NULL THEN
      PERFORM public.recalculate_doctor_metrics(NEW.assigned_doctor_id);
      PERFORM public.recalculate_doctor_ranking_positions();
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.assigned_doctor_id IS NOT NULL THEN
      PERFORM public.recalculate_doctor_metrics(OLD.assigned_doctor_id);
      PERFORM public.recalculate_doctor_ranking_positions();
    END IF;
    RETURN OLD;
  ELSE
    IF NEW.status IS DISTINCT FROM OLD.status
       OR NEW.assigned_doctor_id IS DISTINCT FROM OLD.assigned_doctor_id
       OR NEW.call_id IS DISTINCT FROM OLD.call_id
       OR NEW.doctor_cf_session_id IS DISTINCT FROM OLD.doctor_cf_session_id
       OR NEW.patient_cf_session_id IS DISTINCT FROM OLD.patient_cf_session_id
       OR NEW.call_started_at IS DISTINCT FROM OLD.call_started_at
       OR NEW.call_ended_at IS DISTINCT FROM OLD.call_ended_at
       OR NEW.patient_id IS DISTINCT FROM OLD.patient_id THEN
      IF OLD.assigned_doctor_id IS NOT NULL AND OLD.assigned_doctor_id IS DISTINCT FROM NEW.assigned_doctor_id THEN
        PERFORM public.recalculate_doctor_metrics(OLD.assigned_doctor_id);
        v_changed := true;
      END IF;
      IF NEW.assigned_doctor_id IS NOT NULL THEN
        PERFORM public.recalculate_doctor_metrics(NEW.assigned_doctor_id);
        v_changed := true;
      END IF;
      IF v_changed THEN
        PERFORM public.recalculate_doctor_ranking_positions();
      END IF;
    END IF;
    RETURN NEW;
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.trigger_recalculate_on_pharmacy_dispatch() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.trigger_recalculate_on_pharmacy_dispatch() TO service_role;

-- Alphabetically after trg_record_pharmacy_dispatch_doctor_earning so earning rows
-- already exist when ranking metrics are recalculated on dispatch completion.
DROP TRIGGER IF EXISTS trg_sync_ranking_on_pharmacy_dispatch ON public.pharmacy_dispatch_requests;
CREATE TRIGGER trg_sync_ranking_on_pharmacy_dispatch
  AFTER INSERT OR UPDATE OF status, assigned_doctor_id, call_id, doctor_cf_session_id, patient_cf_session_id, call_started_at, call_ended_at, patient_id OR DELETE
  ON public.pharmacy_dispatch_requests
  FOR EACH ROW
  EXECUTE FUNCTION app_private.trigger_recalculate_on_pharmacy_dispatch();

CREATE OR REPLACE FUNCTION app_private.trigger_recalculate_on_appointment_payment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_doctor_id uuid;
  v_appt_id uuid;
  v_should_recalc boolean := false;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_should_recalc := (NEW.status = 'approved');
    v_doctor_id := NEW.doctor_id;
    v_appt_id := NEW.appointment_id;
  ELSIF TG_OP = 'DELETE' THEN
    v_should_recalc := (OLD.status = 'approved');
    v_doctor_id := OLD.doctor_id;
    v_appt_id := OLD.appointment_id;
  ELSE
    v_should_recalc := (
      NEW.status IS DISTINCT FROM OLD.status
      AND (NEW.status = 'approved' OR OLD.status = 'approved')
    );
    v_doctor_id := COALESCE(NEW.doctor_id, OLD.doctor_id);
    v_appt_id := COALESCE(NEW.appointment_id, OLD.appointment_id);
  END IF;

  IF v_should_recalc AND v_doctor_id IS NOT NULL AND v_appt_id IS NOT NULL THEN
    IF EXISTS (
      SELECT 1
      FROM public.appointments a
      WHERE a.id = v_appt_id
        AND a.status::text = 'completed'
    ) THEN
      PERFORM public.recalculate_doctor_metrics(v_doctor_id);
      PERFORM public.recalculate_doctor_ranking_positions();
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.trigger_recalculate_on_appointment_payment() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.trigger_recalculate_on_appointment_payment() TO service_role;

DROP TRIGGER IF EXISTS trg_sync_ranking_on_appointment_payment ON public.appointment_payments;
CREATE TRIGGER trg_sync_ranking_on_appointment_payment
  AFTER INSERT OR UPDATE OF status OR DELETE
  ON public.appointment_payments
  FOR EACH ROW
  EXECUTE FUNCTION app_private.trigger_recalculate_on_appointment_payment();

CREATE OR REPLACE FUNCTION app_private.trigger_recalculate_on_pharmacy_dispatch_payment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_dispatch_id uuid;
  v_doctor_id uuid;
  v_should_recalc boolean := false;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_should_recalc := (NEW.status = 'approved');
    v_dispatch_id := NEW.dispatch_request_id;
  ELSIF TG_OP = 'DELETE' THEN
    v_should_recalc := (OLD.status = 'approved');
    v_dispatch_id := OLD.dispatch_request_id;
  ELSE
    v_should_recalc := (
      NEW.status IS DISTINCT FROM OLD.status
      AND (NEW.status = 'approved' OR OLD.status = 'approved')
    );
    v_dispatch_id := COALESCE(NEW.dispatch_request_id, OLD.dispatch_request_id);
  END IF;

  IF v_should_recalc AND v_dispatch_id IS NOT NULL THEN
    SELECT r.assigned_doctor_id
    INTO v_doctor_id
    FROM public.pharmacy_dispatch_requests r
    WHERE r.id = v_dispatch_id
      AND r.status::text = 'completed'
      AND r.assigned_doctor_id IS NOT NULL;

    IF v_doctor_id IS NOT NULL THEN
      PERFORM public.recalculate_doctor_metrics(v_doctor_id);
      PERFORM public.recalculate_doctor_ranking_positions();
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.trigger_recalculate_on_pharmacy_dispatch_payment() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.trigger_recalculate_on_pharmacy_dispatch_payment() TO service_role;

DROP TRIGGER IF EXISTS trg_sync_ranking_on_pharmacy_dispatch_payment ON public.pharmacy_dispatch_payments;
CREATE TRIGGER trg_sync_ranking_on_pharmacy_dispatch_payment
  AFTER INSERT OR UPDATE OF status OR DELETE
  ON public.pharmacy_dispatch_payments
  FOR EACH ROW
  EXECUTE FUNCTION app_private.trigger_recalculate_on_pharmacy_dispatch_payment();

CREATE OR REPLACE FUNCTION app_private.trigger_recalculate_on_call_evidence()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_doctor_id uuid;
  v_should_recalc boolean := false;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_should_recalc := (NEW.status::text IN ('connected', 'ended'));
    v_doctor_id := NEW.doctor_id;
  ELSIF TG_OP = 'DELETE' THEN
    v_should_recalc := (OLD.status::text IN ('connected', 'ended'));
    v_doctor_id := OLD.doctor_id;
  ELSE
    v_should_recalc := (
      (NEW.status::text IN ('connected', 'ended') OR OLD.status::text IN ('connected', 'ended'))
      AND (
        NEW.status IS DISTINCT FROM OLD.status
        OR NEW.appointment_id IS DISTINCT FROM OLD.appointment_id
        OR NEW.reason IS DISTINCT FROM OLD.reason
      )
    );
    v_doctor_id := COALESCE(NEW.doctor_id, OLD.doctor_id);
  END IF;

  IF v_should_recalc AND v_doctor_id IS NOT NULL THEN
    PERFORM public.recalculate_doctor_metrics(v_doctor_id);
    PERFORM public.recalculate_doctor_ranking_positions();
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.trigger_recalculate_on_call_evidence() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.trigger_recalculate_on_call_evidence() TO service_role;

DROP TRIGGER IF EXISTS trg_sync_ranking_on_call_evidence ON public.calls;
CREATE TRIGGER trg_sync_ranking_on_call_evidence
  AFTER INSERT OR UPDATE OF status, appointment_id, reason OR DELETE
  ON public.calls
  FOR EACH ROW
  EXECUTE FUNCTION app_private.trigger_recalculate_on_call_evidence();

-- ============================================================================
-- 6. Idempotent Backfill with Zero-PII Before/After Audit Notices
-- ============================================================================

DO $backfill_ranking_1270$
DECLARE
  r record;
  v_total_doctors integer := 0;
  v_changed_doctors integer := 0;
  v_before_completed_sum integer := 0;
  v_after_completed_sum integer := 0;
BEGIN
  FOR r IN SELECT * FROM app_private.preview_doctor_ranking_backfill() LOOP
    v_total_doctors := v_total_doctors + 1;
    v_before_completed_sum := v_before_completed_sum + r.before_completed_consultations;
    v_after_completed_sum := v_after_completed_sum + r.after_completed_consultations;

    IF r.before_completed_consultations IS DISTINCT FROM r.after_completed_consultations
       OR r.before_total_consultations IS DISTINCT FROM r.after_total_consultations THEN
      v_changed_doctors := v_changed_doctors + 1;
      RAISE NOTICE '[ranking-backfill #1270] doctor_id=% completed:%->% total:%->% (verified_appts=% verified_dispatches=% dedup_overlap=% excluded_unverified_appts=% excluded_qa=%)',
        r.doctor_id,
        r.before_completed_consultations,
        r.after_completed_consultations,
        r.before_total_consultations,
        r.after_total_consultations,
        r.verified_appointments,
        r.verified_dispatches,
        r.deduplicated_overlap,
        r.excluded_unverified_completed_appointments,
        r.excluded_qa_completed;
    END IF;
  END LOOP;

  PERFORM public.recalculate_all_rankings();

  RAISE NOTICE '[ranking-backfill #1270] summary: doctors_recalculated=% doctors_changed=% completed_sum:%->%',
    v_total_doctors,
    v_changed_doctors,
    v_before_completed_sum,
    v_after_completed_sum;
END;
$backfill_ranking_1270$;

COMMIT;
