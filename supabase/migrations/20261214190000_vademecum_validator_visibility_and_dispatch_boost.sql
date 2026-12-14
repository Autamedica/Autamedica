-- #1094 (Vademécum C): Transparent, explicitly capped internal visibility and
-- dispatch-queue ordering boost for verified physicians who actively validate
-- published vademecum interactions.
--
-- Non-negotiable invariants preserved:
--   1. Live presence (is_on_duty = true AND heartbeat <= 120s) ALWAYS rules:
--      validating never sends dispatch offers to an absent or stale physician.
--   2. All mandatory dispatch gates (active, care_country, dispatch approval,
--      valid license, active tier, free current_active_request_id, no pending
--      offer, declined 5m / expired 45s cooldown, payment-first, 15m timeout,
--      FOR UPDATE OF dds SKIP LOCKED, authenticated push) remain intact.
--   3. The boost is explicitly capped and configurable in
--      public.vademecum_validation_config so it cannot deform dispatch:
--        - dispatch boost cap:  DISPATCH_BOOST_MAX_BPS = 1000 (+0.1000 / +10pp)
--        - visibility boost cap: VISIBILITY_BOOST_MAX_POINTS = 10 (+10 pts / 100)
--   4. Only active, non-abuse-flagged validations on approved_published
--      interactions count. Peer-reverted or abuse-flagged validations yield 0.
--   5. Zero anon privileges on any helper or RPC.

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. TRANSPARENT CONFIGURABLE BOOST PARAMETERS
-- ----------------------------------------------------------------------------
INSERT INTO public.vademecum_validation_config (key, value_int, description)
VALUES
    (
        'DISPATCH_BOOST_MAX_BPS',
        1000,
        'Maximum additive dispatch acceptance-score boost in basis points (1000 = +0.1000). Applied strictly after live presence and all mandatory gates.'
    ),
    (
        'VISIBILITY_BOOST_MAX_POINTS',
        10,
        'Maximum additive internal visibility/ranking score boost on the 0..100 scale.'
    ),
    (
        'BOOST_RECENCY_WINDOW_DAYS',
        30,
        'Recency window in days granting the recency weight bonus for updated active validations.'
    ),
    (
        'BOOST_BASE_WEIGHT_PER_VALIDATION',
        10,
        'Base raw weight earned per active, non-abuse validation on an approved_published interaction.'
    ),
    (
        'BOOST_CRITICAL_BONUS_WEIGHT',
        10,
        'Extra raw weight earned per active validation on contraindicated or major_action_required interactions.'
    ),
    (
        'BOOST_RECENCY_BONUS_WEIGHT',
        5,
        'Extra raw weight earned per active validation updated within BOOST_RECENCY_WINDOW_DAYS.'
    ),
    (
        'BOOST_FULL_CAP_WEIGHT_POINTS',
        250,
        'Raw weight required to reach 100% of the capped boost (e.g. 10 recent critical validations = 250).'
    )
ON CONFLICT (key) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 2. PRIVATE DISPATCH BOOST SCORING HELPER (SERVICE/MATCHER ONLY)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.get_doctor_vademecum_dispatch_boost(
    p_doctor_id uuid
)
RETURNS numeric
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    WITH cfg AS (
        SELECT
            public.get_vademecum_validation_config_int('DISPATCH_BOOST_MAX_BPS', 1000) AS max_bps,
            public.get_vademecum_validation_config_int('BOOST_RECENCY_WINDOW_DAYS', 30) AS recency_days,
            public.get_vademecum_validation_config_int('BOOST_BASE_WEIGHT_PER_VALIDATION', 10) AS base_w,
            public.get_vademecum_validation_config_int('BOOST_CRITICAL_BONUS_WEIGHT', 10) AS crit_w,
            public.get_vademecum_validation_config_int('BOOST_RECENCY_BONUS_WEIGHT', 5) AS rec_w,
            GREATEST(public.get_vademecum_validation_config_int('BOOST_FULL_CAP_WEIGHT_POINTS', 250), 1) AS full_cap
    ),
    agg AS (
        SELECT
            COALESCE(
                SUM(
                    cfg.base_w
                    + CASE
                        WHEN i.severity_tier IN ('contraindicated', 'major_action_required')
                            THEN cfg.crit_w
                        ELSE 0
                    END
                    + CASE
                        WHEN v.updated_at >= pg_catalog.now() - pg_catalog.make_interval(days => cfg.recency_days)
                            THEN cfg.rec_w
                        ELSE 0
                    END
                ),
                0
            ) AS raw_weight
        FROM public.vademecum_interaction_validations v
        JOIN public.vademecum_drug_interactions i
          ON i.id = v.interaction_id
        CROSS JOIN cfg
        WHERE p_doctor_id IS NOT NULL
          AND v.doctor_id = p_doctor_id
          AND v.status = 'active'
          AND v.abuse_flag_active IS FALSE
          AND i.publication_status = 'approved_published'
    )
    SELECT CASE
        WHEN p_doctor_id IS NULL THEN 0::numeric
        ELSE pg_catalog.round(
            LEAST(agg.raw_weight::numeric / cfg.full_cap::numeric, 1::numeric)
            * (cfg.max_bps::numeric / 10000::numeric),
            4
        )
    END
    FROM agg
    CROSS JOIN cfg;
$$;

REVOKE ALL ON FUNCTION app_private.get_doctor_vademecum_dispatch_boost(uuid)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.get_doctor_vademecum_dispatch_boost(uuid)
    TO service_role;

-- ----------------------------------------------------------------------------
-- 3. SURGICAL PATCH ON app_private.match_dispatch_doctors_without_switch(uuid)
--    Preserves every WHERE guard, cooldown, SKIP LOCKED, and contract-test token.
-- ----------------------------------------------------------------------------
DO $matcher_vademecum_boost$
DECLARE
    v_definition text;
    v_old text := $old$ORDER BY (
    SELECT CASE
      WHEN COUNT(*) = 0 THEN 0::numeric
      ELSE COUNT(*) FILTER (WHERE recent.status='accepted')::numeric / COUNT(*)::numeric
    END
    FROM (
      SELECT offer.status
      FROM public.dispatch_offers offer
      WHERE offer.doctor_id=d.id
      ORDER BY offer.offered_at DESC, offer.id DESC
      LIMIT 20
    ) recent
  ) DESC,$old$;
    v_new text := $new$ORDER BY (
    (
      SELECT CASE
        WHEN COUNT(*) = 0 THEN 0::numeric
        ELSE COUNT(*) FILTER (WHERE recent.status='accepted')::numeric / COUNT(*)::numeric
      END
      FROM (
        SELECT offer.status
        FROM public.dispatch_offers offer
        WHERE offer.doctor_id=d.id
        ORDER BY offer.offered_at DESC, offer.id DESC
        LIMIT 20
      ) recent
    ) + app_private.get_doctor_vademecum_dispatch_boost(d.id)
  ) DESC,$new$;
BEGIN
    SELECT pg_catalog.pg_get_functiondef(
        'app_private.match_dispatch_doctors_without_switch(uuid)'::regprocedure
    ) INTO v_definition;

    IF position('get_doctor_vademecum_dispatch_boost(d.id)' IN pg_catalog.lower(v_definition)) > 0 THEN
        NULL; -- Idempotent replay.
    ELSIF position(v_old IN v_definition) > 0 THEN
        v_definition := pg_catalog.replace(v_definition, v_old, v_new);
        EXECUTE v_definition;
    ELSE
        RAISE EXCEPTION 'Unexpected dispatch matcher ORDER BY clause; refusing unsafe migration';
    END IF;
END;
$matcher_vademecum_boost$;

REVOKE ALL ON FUNCTION app_private.match_dispatch_doctors_without_switch(uuid)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.match_dispatch_doctors_without_switch(uuid)
    TO service_role;

-- ----------------------------------------------------------------------------
-- 4. SERVER-ONLY BATCH RPC FOR INTERNAL VISIBILITY & RANKING
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.list_doctors_vademecum_visibility_boost(
    p_doctor_ids uuid[]
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    WITH cfg AS (
        SELECT
            public.get_vademecum_validation_config_int('DISPATCH_BOOST_MAX_BPS', 1000) AS max_bps,
            public.get_vademecum_validation_config_int('VISIBILITY_BOOST_MAX_POINTS', 10) AS max_vis_points,
            public.get_vademecum_validation_config_int('BOOST_RECENCY_WINDOW_DAYS', 30) AS recency_days,
            public.get_vademecum_validation_config_int('BOOST_BASE_WEIGHT_PER_VALIDATION', 10) AS base_w,
            public.get_vademecum_validation_config_int('BOOST_CRITICAL_BONUS_WEIGHT', 10) AS crit_w,
            public.get_vademecum_validation_config_int('BOOST_RECENCY_BONUS_WEIGHT', 5) AS rec_w,
            GREATEST(public.get_vademecum_validation_config_int('BOOST_FULL_CAP_WEIGHT_POINTS', 250), 1) AS full_cap
    ),
    per_doctor AS (
        SELECT
            v.doctor_id,
            COUNT(*) FILTER (
                WHERE v.status = 'active'
                  AND v.abuse_flag_active IS FALSE
                  AND i.publication_status = 'approved_published'
            )::integer AS active_validations_count,
            COUNT(*) FILTER (
                WHERE v.status = 'active'
                  AND v.abuse_flag_active IS FALSE
                  AND i.publication_status = 'approved_published'
                  AND i.severity_tier IN ('contraindicated', 'major_action_required')
            )::integer AS critical_validations_count,
            COUNT(*) FILTER (
                WHERE v.status = 'active'
                  AND v.abuse_flag_active IS FALSE
                  AND i.publication_status = 'approved_published'
                  AND v.updated_at >= pg_catalog.now() - pg_catalog.make_interval(days => cfg.recency_days)
            )::integer AS recent_30d_validations_count,
            COUNT(*) FILTER (
                WHERE v.status = 'active'
                  AND v.abuse_flag_active IS FALSE
                  AND i.publication_status = 'approved_published'
                  AND NULLIF(pg_catalog.btrim(v.nuance_comment), '') IS NOT NULL
            )::integer AS nuance_validations_count,
            pg_catalog.round(
                AVG(v.review_duration_ms) FILTER (
                    WHERE v.status = 'active'
                      AND v.abuse_flag_active IS FALSE
                      AND i.publication_status = 'approved_published'
                      AND v.review_duration_ms IS NOT NULL
                )
            )::integer AS avg_review_duration_ms,
            COUNT(*) FILTER (
                WHERE v.status = 'reverted_by_peer'
            )::integer AS reverted_count,
            COUNT(*) FILTER (
                WHERE v.abuse_flag_active IS TRUE
                   OR v.status = 'hidden_abuse'
            )::integer AS abuse_flagged_count,
            COALESCE(
                SUM(
                    CASE
                        WHEN v.status = 'active'
                         AND v.abuse_flag_active IS FALSE
                         AND i.publication_status = 'approved_published'
                            THEN cfg.base_w
                                 + CASE
                                     WHEN i.severity_tier IN ('contraindicated', 'major_action_required')
                                         THEN cfg.crit_w
                                     ELSE 0
                                 END
                                 + CASE
                                     WHEN v.updated_at >= pg_catalog.now() - pg_catalog.make_interval(days => cfg.recency_days)
                                         THEN cfg.rec_w
                                     ELSE 0
                                 END
                        ELSE 0
                    END
                ),
                0
            ) AS raw_weight,
            MAX(v.updated_at) FILTER (
                WHERE v.status = 'active'
                  AND v.abuse_flag_active IS FALSE
                  AND i.publication_status = 'approved_published'
            ) AS last_validated_at
        FROM public.vademecum_interaction_validations v
        JOIN public.vademecum_drug_interactions i
          ON i.id = v.interaction_id
        CROSS JOIN cfg
        WHERE p_doctor_ids IS NOT NULL
          AND pg_catalog.cardinality(p_doctor_ids) > 0
          AND v.doctor_id = ANY(p_doctor_ids)
        GROUP BY v.doctor_id, cfg.recency_days, cfg.base_w, cfg.crit_w, cfg.rec_w
    )
    SELECT CASE
        WHEN p_doctor_ids IS NULL OR pg_catalog.cardinality(p_doctor_ids) = 0
            THEN '[]'::jsonb
        ELSE COALESCE(
            (
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'doctor_id', pd.doctor_id,
                        'active_validations_count', pd.active_validations_count,
                        'critical_validations_count', pd.critical_validations_count,
                        'recent_30d_validations_count', pd.recent_30d_validations_count,
                        'nuance_validations_count', pd.nuance_validations_count,
                        'avg_review_duration_ms', pd.avg_review_duration_ms,
                        'reverted_count', pd.reverted_count,
                        'abuse_flagged_count', pd.abuse_flagged_count,
                        'visibility_boost', pg_catalog.round(
                            LEAST(pd.raw_weight::numeric / cfg.full_cap::numeric, 1::numeric)
                            * cfg.max_vis_points::numeric,
                            2
                        ),
                        'visibility_boost_cap', cfg.max_vis_points,
                        'dispatch_boost', pg_catalog.round(
                            LEAST(pd.raw_weight::numeric / cfg.full_cap::numeric, 1::numeric)
                            * (cfg.max_bps::numeric / 10000::numeric),
                            4
                        ),
                        'dispatch_boost_cap', pg_catalog.round(cfg.max_bps::numeric / 10000::numeric, 4),
                        'last_validated_at', pd.last_validated_at,
                        'validator_tier', CASE
                            WHEN pd.active_validations_count >= 10 THEN 'clinical_referent'
                            WHEN pd.active_validations_count >= 5 THEN 'featured'
                            WHEN pd.active_validations_count >= 1 THEN 'active'
                            ELSE 'none'
                        END
                    )
                    ORDER BY pd.doctor_id
                )
                FROM per_doctor pd
                CROSS JOIN cfg
            ),
            '[]'::jsonb
        )
    END;
$$;

REVOKE ALL ON FUNCTION public.list_doctors_vademecum_visibility_boost(uuid[])
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_doctors_vademecum_visibility_boost(uuid[])
    TO service_role;

-- ----------------------------------------------------------------------------
-- 5. AUTHENTICATED OBSERVABILITY RPC FOR VERIFIED DOCTORS & ADMINS
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_vademecum_validator_metrics()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_doctor_id uuid := app_private.current_verified_doctor_id();
    v_is_admin boolean := COALESCE(public.is_platform_or_org_admin(auth.uid()), false);
    v_is_service boolean := COALESCE(auth.role(), '') = 'service_role';
    v_max_bps integer := public.get_vademecum_validation_config_int('DISPATCH_BOOST_MAX_BPS', 1000);
    v_max_vis_points integer := public.get_vademecum_validation_config_int('VISIBILITY_BOOST_MAX_POINTS', 10);
    v_recency_days integer := public.get_vademecum_validation_config_int('BOOST_RECENCY_WINDOW_DAYS', 30);
    v_base_w integer := public.get_vademecum_validation_config_int('BOOST_BASE_WEIGHT_PER_VALIDATION', 10);
    v_crit_w integer := public.get_vademecum_validation_config_int('BOOST_CRITICAL_BONUS_WEIGHT', 10);
    v_rec_w integer := public.get_vademecum_validation_config_int('BOOST_RECENCY_BONUS_WEIGHT', 5);
    v_full_cap integer := GREATEST(public.get_vademecum_validation_config_int('BOOST_FULL_CAP_WEIGHT_POINTS', 250), 1);
    v_dispatch_cap numeric := pg_catalog.round(v_max_bps::numeric / 10000::numeric, 4);
    v_my_metrics jsonb := NULL;
    v_my_row jsonb;
    v_telemetry jsonb;
BEGIN
    IF NOT (v_is_service OR v_doctor_id IS NOT NULL OR v_is_admin) THEN
        RAISE EXCEPTION 'doctor_verification_required' USING ERRCODE = '42501';
    END IF;

    IF v_doctor_id IS NOT NULL THEN
        SELECT elem
          INTO v_my_row
        FROM jsonb_array_elements(public.list_doctors_vademecum_visibility_boost(ARRAY[v_doctor_id])) AS elem
        LIMIT 1;

        IF v_my_row IS NULL THEN
            v_my_row := jsonb_build_object(
                'doctor_id', v_doctor_id,
                'active_validations_count', 0,
                'critical_validations_count', 0,
                'recent_30d_validations_count', 0,
                'nuance_validations_count', 0,
                'avg_review_duration_ms', NULL,
                'reverted_count', 0,
                'abuse_flagged_count', 0,
                'visibility_boost', 0,
                'visibility_boost_cap', v_max_vis_points,
                'dispatch_boost', 0,
                'dispatch_boost_cap', v_dispatch_cap,
                'last_validated_at', NULL,
                'validator_tier', 'none'
            );
        END IF;

        v_my_metrics := v_my_row || jsonb_build_object(
            'has_live_dispatch_presence', COALESCE(app_private.has_doctor_dispatch_presence(v_doctor_id), false)
        );
    END IF;

    SELECT jsonb_build_object(
        'total_published_interactions', (
            SELECT COUNT(*)::integer
            FROM public.vademecum_drug_interactions i
            WHERE i.publication_status = 'approved_published'
        ),
        'validated_interactions_count', (
            SELECT COUNT(DISTINCT v.interaction_id)::integer
            FROM public.vademecum_interaction_validations v
            JOIN public.vademecum_drug_interactions i ON i.id = v.interaction_id
            WHERE i.publication_status = 'approved_published'
              AND v.status = 'active'
              AND v.abuse_flag_active IS FALSE
        ),
        'dense_consensus_interactions_count', (
            SELECT COUNT(*)::integer
            FROM (
                SELECT v.interaction_id
                FROM public.vademecum_interaction_validations v
                JOIN public.vademecum_drug_interactions i ON i.id = v.interaction_id
                WHERE i.publication_status = 'approved_published'
                  AND v.status = 'active'
                  AND v.abuse_flag_active IS FALSE
                GROUP BY v.interaction_id
                HAVING COUNT(*) >= 3
            ) dense
        ),
        'active_validators_count', (
            SELECT COUNT(DISTINCT v.doctor_id)::integer
            FROM public.vademecum_interaction_validations v
            JOIN public.vademecum_drug_interactions i ON i.id = v.interaction_id
            WHERE i.publication_status = 'approved_published'
              AND v.status = 'active'
              AND v.abuse_flag_active IS FALSE
        ),
        'avg_review_duration_ms', (
            SELECT pg_catalog.round(AVG(v.review_duration_ms))::integer
            FROM public.vademecum_interaction_validations v
            JOIN public.vademecum_drug_interactions i ON i.id = v.interaction_id
            WHERE i.publication_status = 'approved_published'
              AND v.status = 'active'
              AND v.abuse_flag_active IS FALSE
              AND v.review_duration_ms IS NOT NULL
        ),
        'open_abuse_signals_count', (
            SELECT COUNT(*)::integer
            FROM public.vademecum_interaction_validations v
            WHERE v.abuse_flag_active IS TRUE
        ),
        'peer_reverted_count', (
            SELECT COUNT(*)::integer
            FROM public.vademecum_interaction_validations v
            WHERE v.status = 'reverted_by_peer'
        ),
        'peer_disputed_events_count', (
            SELECT COUNT(*)::integer
            FROM public.vademecum_validation_peer_events e
            WHERE e.event_type = 'peer_dispute'
        )
    ) INTO v_telemetry;

    RETURN jsonb_build_object(
        'policy', jsonb_build_object(
            'dispatch_boost_max_bps', v_max_bps,
            'dispatch_boost_cap', v_dispatch_cap,
            'visibility_boost_max_points', v_max_vis_points,
            'recency_window_days', v_recency_days,
            'base_weight_per_validation', v_base_w,
            'critical_bonus_weight', v_crit_w,
            'recency_bonus_weight', v_rec_w,
            'full_cap_weight_points', v_full_cap,
            'live_presence_mandatory', true
        ),
        'my_metrics', v_my_metrics,
        'telemetry', v_telemetry
    );
END;
$$;

REVOKE ALL ON FUNCTION public.get_vademecum_validator_metrics()
    FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_vademecum_validator_metrics()
    TO authenticated, service_role;

COMMIT;
