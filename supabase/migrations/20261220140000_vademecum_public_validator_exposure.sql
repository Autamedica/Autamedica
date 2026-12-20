-- ============================================================================
-- Migration: 20261220140000_vademecum_public_validator_exposure.sql
-- Purpose:
--   Expose verified vademecum validators publicly without requiring clinical
--   dispatch approval, while preserving dispatch gates for patient care/boost:
--   1) Add app_private.has_verified_doctor_license(uuid) checking active
--      doctor, active AR/BR profile, and verified active license (MN/MP in AR
--      with non-rejected SISA; CRM with cfm_validation_status='valid' in BR).
--   2) Auto-enable public.doctors.public_profile_enabled on validation unless
--      the doctor (or an admin) has a prior recorded visibility decision
--      (respects explicit opt-out permanently; never reactivates against it).
--   3) Remove app_private.is_doctor_dispatch_approved from public vademecum
--      read models, notes, sitemap, and public doctor profile visibility,
--      replacing it with app_private.has_verified_doctor_license. Dispatch
--      still gates public_profile_accepts_consultations, patient matching,
--      and the dispatch boost.
--   4) Include avatar_url in featured validator payloads and top featured
--      validator summary on paginated /vademecum index items.
--   5) Add service_role-only RPC public.list_public_vademecum_validators(int)
--      for the /vademecum/metodologia public validator directory.
--
-- Strictly additive/function-only: adds zero columns, modifies zero existing
-- clinical rows, opens zero anon privileges.
-- DO NOT APPLY TO PRODUCTION WITHOUT EXPLICIT APPROVAL FROM EDUARDO.
-- ============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- ----------------------------------------------------------------------------
-- 1. VERIFIED LICENSE PREDICATE FOR PUBLIC EXPOSURE (NO DISPATCH REQUIREMENT)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.has_verified_doctor_license(p_doctor_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.doctors d
        JOIN public.profiles p ON p.user_id = d.user_id
        JOIN public.doctor_licenses l ON l.doctor_id = d.id
        WHERE d.id = p_doctor_id
          AND d.active IS TRUE
          AND d.care_country IN ('AR', 'BR')
          AND p.active IS TRUE
          AND p.deleted_at IS NULL
          AND p.role::text IN ('doctor', 'organization_admin', 'platform_admin', 'admin')
          AND l.status = 'active'
          AND NULLIF(pg_catalog.btrim(l.license_number), '') IS NOT NULL
          AND pg_catalog.upper(pg_catalog.btrim(l.license_number)) !~ '^PENDING'
          AND (
              (
                  d.care_country = 'AR'
                  AND l.license_type IN ('MN', 'MP')
                  AND COALESCE(p.sss_validation_status, '') <> 'rejected'
              )
              OR
              (
                  d.care_country = 'BR'
                  AND l.license_type = 'CRM'
                  AND l.cfm_validation_status = 'valid'
              )
          )
    );
$$;

REVOKE ALL ON FUNCTION app_private.has_verified_doctor_license(uuid)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.has_verified_doctor_license(uuid)
    TO service_role;

-- ----------------------------------------------------------------------------
-- 2. CONSENSUS RPC: USE VERIFIED LICENSE + INCLUDE avatar_url ON FEATURED
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_vademecum_interaction_consensus(
    p_interaction_id  text,
    p_public_only     boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_interaction_id text := NULLIF(pg_catalog.btrim(COALESCE(p_interaction_id, '')), '');
    v_public_only boolean := COALESCE(p_public_only, true);
    v_caller_doctor_id uuid := app_private.current_verified_doctor_id();
    v_is_admin boolean := COALESCE(public.is_platform_or_org_admin(auth.uid()), false);
    v_is_service boolean := COALESCE(auth.role(), '') = 'service_role';
    v_top_limit integer := public.get_vademecum_top_featured_limit();
    v_interaction_json jsonb;
    v_pub_status text;
    v_summary jsonb;
    v_featured jsonb;
    v_all_peers jsonb := '[]'::jsonb;
    v_peer_events jsonb := '[]'::jsonb;
    v_history jsonb := '[]'::jsonb;
    v_my_validation jsonb := NULL;
BEGIN
    IF v_interaction_id IS NULL THEN
        RAISE EXCEPTION 'interaction_id_required' USING ERRCODE = '22023';
    END IF;

    IF NOT v_public_only AND NOT (v_is_service OR v_caller_doctor_id IS NOT NULL OR v_is_admin) THEN
        RAISE EXCEPTION 'doctor_verification_required' USING ERRCODE = '42501';
    END IF;

    SELECT
        i.publication_status,
        jsonb_build_object(
            'id', i.id,
            'source_chapter_id', i.source_chapter_id,
            'source_pages', i.source_pages,
            'source_section', i.source_section,
            'drug_a_id', i.drug_a_id,
            'drug_a_name_es', da.inn_es,
            'drug_a_monograph_status', da.monograph_status,
            'drug_a_priority', da.guardia_priority,
            'target_type', i.target_type,
            'target_drug_id', i.target_drug_id,
            'target_drug_name_es', dt.inn_es,
            'target_drug_monograph_status', dt.monograph_status,
            'target_family_id', i.target_family_id,
            'target_family_name_es', ft.name_es,
            'interaction_type', i.interaction_type,
            'severity_tier', i.severity_tier,
            'clinical_consequence', i.clinical_consequence,
            'onset_window', i.onset_window,
            'action_now', i.action_now,
            'monitoring_required', i.monitoring_required,
            'patient_risk_modifiers', COALESCE(i.patient_risk_modifiers, '{}'::text[]),
            'mechanism', i.mechanism,
            'aucr_or_magnitude', i.aucr_or_magnitude,
            'evidence_level', i.evidence_level,
            'bibliographic_ref', i.bibliographic_ref
        )
    INTO v_pub_status, v_interaction_json
    FROM public.vademecum_drug_interactions i
    JOIN public.vademecum_active_ingredients da ON da.id = i.drug_a_id
    LEFT JOIN public.vademecum_active_ingredients dt ON dt.id = i.target_drug_id
    LEFT JOIN public.vademecum_drug_families ft ON ft.id = i.target_family_id
    WHERE i.id = v_interaction_id;

    IF v_interaction_json IS NULL THEN
        RAISE EXCEPTION 'interaction_not_found' USING ERRCODE = 'P0002';
    END IF;

    IF v_pub_status <> 'approved_published' THEN
        RAISE EXCEPTION 'interaction_not_published' USING ERRCODE = '22023';
    END IF;

    SELECT jsonb_build_object(
        'total_validations', count(*)::integer,
        'correct_count', count(*) FILTER (WHERE v.verdict = 'correct')::integer,
        'correct_with_nuance_count', count(*) FILTER (WHERE v.verdict = 'correct_with_nuance')::integer,
        'incorrect_count', count(*) FILTER (WHERE v.verdict = 'incorrect')::integer,
        'last_validated_at', max(v.updated_at),
        'featured_validators_limit', v_top_limit
    )
    INTO v_summary
    FROM public.vademecum_interaction_validations v
    JOIN public.doctors d ON d.id = v.doctor_id
    WHERE v.interaction_id = v_interaction_id
      AND v.status = 'active'
      AND v.abuse_flag_active IS FALSE
      AND d.active IS TRUE
      AND app_private.has_verified_doctor_license(d.id);

    WITH doctor_activity AS (
        SELECT av.doctor_id, count(*)::integer AS active_total
        FROM public.vademecum_interaction_validations av
        WHERE av.status = 'active'
          AND av.abuse_flag_active IS FALSE
        GROUP BY av.doctor_id
    ),
    ranked_featured AS (
        SELECT
            row_number() OVER (
                ORDER BY
                    CASE WHEN v.nuance_comment IS NOT NULL THEN 1 ELSE 0 END DESC,
                    COALESCE(da.active_total, 0) DESC,
                    v.created_at ASC,
                    v.doctor_id ASC
            ) AS featured_rank,
            v.doctor_id,
            pg_catalog.btrim(concat_ws(' ', NULLIF(pg_catalog.btrim(p.first_name), ''), NULLIF(pg_catalog.btrim(p.last_name), ''))) AS full_name,
            p.avatar_url,
            d.specialty,
            d.care_country,
            CASE WHEN d.care_country = 'BR' THEN d.uf_brazil ELSE NULL END AS uf_brazil,
            CASE WHEN d.care_country = 'AR' THEN d.enrollment_jurisdiction ELSE NULL END AS enrollment_jurisdiction,
            COALESCE(
                (
                    SELECT jsonb_agg(
                        jsonb_build_object('license_type', l.license_type, 'license_number', l.license_number)
                        ORDER BY l.license_type, l.license_number
                    )
                    FROM public.doctor_licenses l
                    WHERE l.doctor_id = d.id
                      AND l.status = 'active'
                      AND (
                          (d.care_country = 'AR' AND l.license_type IN ('MN', 'MP'))
                          OR (d.care_country = 'BR' AND l.license_type = 'CRM' AND l.cfm_validation_status = 'valid')
                      )
                ),
                '[]'::jsonb
            ) AS licenses,
            v.verdict,
            v.nuance_comment,
            v.created_at,
            v.updated_at,
            COALESCE(da.active_total, 0) AS active_validations_total
        FROM public.vademecum_interaction_validations v
        JOIN public.doctors d ON d.id = v.doctor_id
        JOIN public.profiles p ON p.user_id = d.user_id
        LEFT JOIN doctor_activity da ON da.doctor_id = v.doctor_id
        WHERE v.interaction_id = v_interaction_id
          AND v.status = 'active'
          AND v.abuse_flag_active IS FALSE
          AND d.active IS TRUE
          AND d.public_profile_enabled IS TRUE
          AND d.care_country IN ('AR', 'BR')
          AND p.active IS TRUE
          AND p.deleted_at IS NULL
          AND app_private.has_verified_doctor_license(d.id)
        ORDER BY
            CASE WHEN v.nuance_comment IS NOT NULL THEN 1 ELSE 0 END DESC,
            COALESCE(da.active_total, 0) DESC,
            v.created_at ASC,
            v.doctor_id ASC
        LIMIT v_top_limit
    )
    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'doctor_id', rf.doctor_id,
                'full_name', rf.full_name,
                'avatar_url', rf.avatar_url,
                'specialty', rf.specialty,
                'care_country', rf.care_country,
                'uf_brazil', rf.uf_brazil,
                'enrollment_jurisdiction', rf.enrollment_jurisdiction,
                'licenses', rf.licenses,
                'verdict', rf.verdict,
                'nuance_comment', rf.nuance_comment,
                'created_at', rf.created_at,
                'updated_at', rf.updated_at,
                'active_validations_total', rf.active_validations_total
            )
            ORDER BY rf.featured_rank ASC
        ),
        '[]'::jsonb
    )
    INTO v_featured
    FROM ranked_featured rf;

    IF NOT v_public_only THEN
        SELECT COALESCE(
            jsonb_agg(
                jsonb_build_object(
                    'id', v.id,
                    'interaction_id', v.interaction_id,
                    'doctor_id', v.doctor_id,
                    'doctor_name', pg_catalog.btrim(concat_ws(' ', NULLIF(pg_catalog.btrim(p.first_name), ''), NULLIF(pg_catalog.btrim(p.last_name), ''))),
                    'specialty', d.specialty,
                    'care_country', d.care_country,
                    'public_profile_enabled', d.public_profile_enabled,
                    'verdict', v.verdict,
                    'nuance_comment', v.nuance_comment,
                    'review_duration_ms', v.review_duration_ms,
                    'seconds_since_prev_validation', v.seconds_since_prev_validation,
                    'revision_number', v.revision_number,
                    'status', v.status,
                    'abuse_flag_active', v.abuse_flag_active,
                    'abuse_signal_reason', v.abuse_signal_reason,
                    'created_at', v.created_at,
                    'updated_at', v.updated_at,
                    'is_mine', (v_caller_doctor_id IS NOT NULL AND v.doctor_id = v_caller_doctor_id)
                )
                ORDER BY
                    CASE WHEN v.status = 'active' AND v.abuse_flag_active IS FALSE THEN 0 ELSE 1 END ASC,
                    v.updated_at DESC,
                    v.id ASC
            ),
            '[]'::jsonb
        )
        INTO v_all_peers
        FROM public.vademecum_interaction_validations v
        JOIN public.doctors d ON d.id = v.doctor_id
        JOIN public.profiles p ON p.user_id = d.user_id
        WHERE v.interaction_id = v_interaction_id;

        SELECT COALESCE(
            jsonb_agg(
                jsonb_build_object(
                    'id', e.id,
                    'validation_id', e.validation_id,
                    'actor_doctor_id', e.actor_doctor_id,
                    'actor_name', COALESCE(
                        NULLIF(pg_catalog.btrim(concat_ws(' ', NULLIF(pg_catalog.btrim(ap.first_name), ''), NULLIF(pg_catalog.btrim(ap.last_name), ''))), ''),
                        'Sistema'
                    ),
                    'event_type', e.event_type,
                    'reason', e.reason,
                    'metadata', e.metadata,
                    'created_at', e.created_at
                )
                ORDER BY e.event_seq DESC
            ),
            '[]'::jsonb
        )
        INTO v_peer_events
        FROM (
            SELECT pe.*
            FROM public.vademecum_validation_peer_events pe
            WHERE pe.interaction_id = v_interaction_id
            ORDER BY pe.event_seq DESC
            LIMIT 50
        ) e
        LEFT JOIN public.doctors ad ON ad.id = e.actor_doctor_id
        LEFT JOIN public.profiles ap ON ap.user_id = ad.user_id;

        SELECT COALESCE(
            jsonb_agg(
                jsonb_build_object(
                    'id', h.id,
                    'validation_id', h.validation_id,
                    'doctor_id', h.doctor_id,
                    'actor_doctor_id', h.actor_doctor_id,
                    'action', h.action,
                    'previous_verdict', h.previous_verdict,
                    'new_verdict', h.new_verdict,
                    'previous_nuance_comment', h.previous_nuance_comment,
                    'new_nuance_comment', h.new_nuance_comment,
                    'reason', h.reason,
                    'revision_number', h.revision_number,
                    'created_at', h.created_at
                )
                ORDER BY h.history_seq DESC
            ),
            '[]'::jsonb
        )
        INTO v_history
        FROM (
            SELECT vh.*
            FROM public.vademecum_interaction_validation_history vh
            WHERE vh.interaction_id = v_interaction_id
            ORDER BY vh.history_seq DESC
            LIMIT 50
        ) h;

        IF v_caller_doctor_id IS NOT NULL THEN
            SELECT jsonb_build_object(
                'id', v.id,
                'verdict', v.verdict,
                'nuance_comment', v.nuance_comment,
                'status', v.status,
                'abuse_flag_active', v.abuse_flag_active,
                'abuse_signal_reason', v.abuse_signal_reason,
                'revision_number', v.revision_number,
                'created_at', v.created_at,
                'updated_at', v.updated_at
            )
            INTO v_my_validation
            FROM public.vademecum_interaction_validations v
            WHERE v.interaction_id = v_interaction_id
              AND v.doctor_id = v_caller_doctor_id;
        END IF;

        RETURN jsonb_build_object(
            'interaction', v_interaction_json,
            'consensus', v_summary || jsonb_build_object(
                'featured_count', jsonb_array_length(v_featured),
                'featured_slots_remaining', GREATEST(0, v_top_limit - jsonb_array_length(v_featured))
            ),
            'featured_validators', v_featured,
            'my_validation', v_my_validation,
            'all_peer_validations', v_all_peers,
            'peer_events', v_peer_events,
            'history', v_history,
            'is_admin', v_is_admin
        );
    END IF;

    RETURN jsonb_build_object(
        'interaction_id', v_interaction_id,
        'consensus', v_summary || jsonb_build_object(
            'featured_count', jsonb_array_length(v_featured),
            'featured_slots_remaining', GREATEST(0, v_top_limit - jsonb_array_length(v_featured))
        ),
        'featured_validators', v_featured
    );
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. UPSERT VALIDATION RPC: AUTO-ENABLE public_profile_enabled UNLESS OPTED OUT
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.upsert_vademecum_interaction_validation(
    p_interaction_id      text,
    p_verdict             text,
    p_nuance_comment      text DEFAULT NULL,
    p_review_duration_ms  integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_interaction_id text := NULLIF(pg_catalog.btrim(COALESCE(p_interaction_id, '')), '');
    v_verdict text := NULLIF(pg_catalog.btrim(COALESCE(p_verdict, '')), '');
    v_nuance text := NULLIF(pg_catalog.btrim(COALESCE(p_nuance_comment, '')), '');
    v_doctor_id uuid := app_private.current_verified_doctor_id();
    v_user_id uuid := auth.uid();
    v_now timestamptz := pg_catalog.clock_timestamp();
    v_pub_status text;
    v_existing public.vademecum_interaction_validations%ROWTYPE;
    v_saved public.vademecum_interaction_validations%ROWTYPE;
    v_prev_event_at timestamptz;
    v_secs_since_prev integer;
    v_burst_window integer := public.get_vademecum_validation_config_int('BURST_WINDOW_SECONDS', 60);
    v_burst_threshold integer := public.get_vademecum_validation_config_int('BURST_THRESHOLD_COUNT', 5);
    v_min_review_ms integer := public.get_vademecum_validation_config_int('MIN_PLAUSIBLE_REVIEW_MS', 2500);
    v_recent_count integer := 0;
    v_abuse_reason text := NULL;
    v_is_update boolean := false;
    v_consensus jsonb;
BEGIN
    IF v_doctor_id IS NULL THEN
        RAISE EXCEPTION 'doctor_verification_required' USING ERRCODE = '42501';
    END IF;

    IF v_interaction_id IS NULL THEN
        RAISE EXCEPTION 'interaction_id_required' USING ERRCODE = '22023';
    END IF;

    IF v_verdict IS NULL OR v_verdict NOT IN ('correct', 'correct_with_nuance', 'incorrect') THEN
        RAISE EXCEPTION 'invalid_verdict' USING ERRCODE = '22023';
    END IF;

    IF v_nuance IS NOT NULL AND char_length(v_nuance) > 2000 THEN
        RAISE EXCEPTION 'nuance_comment_too_long' USING ERRCODE = '22023';
    END IF;

    IF p_review_duration_ms IS NOT NULL AND (p_review_duration_ms < 0 OR p_review_duration_ms > 3600000) THEN
        RAISE EXCEPTION 'invalid_review_duration_ms' USING ERRCODE = '22023';
    END IF;

    SELECT i.publication_status
    INTO v_pub_status
    FROM public.vademecum_drug_interactions i
    WHERE i.id = v_interaction_id;

    IF v_pub_status IS NULL THEN
        RAISE EXCEPTION 'interaction_not_found' USING ERRCODE = 'P0002';
    END IF;

    IF v_pub_status <> 'approved_published' THEN
        RAISE EXCEPTION 'interaction_not_published' USING ERRCODE = '22023';
    END IF;

    SELECT *
    INTO v_existing
    FROM public.vademecum_interaction_validations v
    WHERE v.interaction_id = v_interaction_id
      AND v.doctor_id = v_doctor_id
    FOR UPDATE;

    v_is_update := FOUND;

    IF v_is_update AND (v_existing.status <> 'active' OR v_existing.abuse_flag_active IS TRUE) THEN
        RAISE EXCEPTION 'validation_locked_pending_peer_review' USING ERRCODE = '42501';
    END IF;

    SELECT max(h.created_at)
    INTO v_prev_event_at
    FROM public.vademecum_interaction_validation_history h
    WHERE h.doctor_id = v_doctor_id
      AND h.action IN ('created', 'updated');

    IF v_prev_event_at IS NOT NULL THEN
        v_secs_since_prev := GREATEST(0, floor(EXTRACT(EPOCH FROM (v_now - v_prev_event_at)))::integer);
    END IF;

    SELECT count(*)::integer
    INTO v_recent_count
    FROM public.vademecum_interaction_validation_history h
    WHERE h.doctor_id = v_doctor_id
      AND h.action IN ('created', 'updated')
      AND h.created_at >= v_now - pg_catalog.make_interval(secs => v_burst_window);

    IF (v_recent_count + 1) >= v_burst_threshold THEN
        v_abuse_reason := 'burst_rate_exceeded';
    ELSIF p_review_duration_ms IS NOT NULL
          AND p_review_duration_ms < v_min_review_ms
          AND v_secs_since_prev IS NOT NULL
          AND v_secs_since_prev < 3 THEN
        v_abuse_reason := 'implausible_review_speed';
    END IF;

    PERFORM pg_catalog.set_config('autamedica.vademecum_peer_rpc', 'on', true);

    IF v_is_update THEN
        UPDATE public.vademecum_interaction_validations v
        SET verdict = v_verdict,
            nuance_comment = v_nuance,
            review_duration_ms = p_review_duration_ms,
            seconds_since_prev_validation = v_secs_since_prev,
            revision_number = v_existing.revision_number + 1,
            abuse_flag_active = (v_abuse_reason IS NOT NULL),
            abuse_signal_reason = v_abuse_reason,
            updated_at = v_now
        WHERE v.id = v_existing.id
        RETURNING * INTO v_saved;
    ELSE
        INSERT INTO public.vademecum_interaction_validations (
            interaction_id,
            doctor_id,
            verdict,
            nuance_comment,
            review_duration_ms,
            seconds_since_prev_validation,
            revision_number,
            status,
            abuse_flag_active,
            abuse_signal_reason,
            created_at,
            updated_at
        )
        VALUES (
            v_interaction_id,
            v_doctor_id,
            v_verdict,
            v_nuance,
            p_review_duration_ms,
            v_secs_since_prev,
            1,
            'active',
            (v_abuse_reason IS NOT NULL),
            v_abuse_reason,
            v_now,
            v_now
        )
        RETURNING * INTO v_saved;
    END IF;

    PERFORM pg_catalog.set_config('autamedica.vademecum_peer_rpc', 'off', true);

    INSERT INTO public.vademecum_interaction_validation_history (
        validation_id,
        interaction_id,
        doctor_id,
        actor_doctor_id,
        actor_user_id,
        action,
        previous_verdict,
        new_verdict,
        previous_nuance_comment,
        new_nuance_comment,
        review_duration_ms,
        seconds_since_prev_validation,
        revision_number,
        created_at
    )
    VALUES (
        v_saved.id,
        v_saved.interaction_id,
        v_saved.doctor_id,
        v_doctor_id,
        v_user_id,
        CASE WHEN v_is_update THEN 'updated' ELSE 'created' END,
        CASE WHEN v_is_update THEN v_existing.verdict ELSE NULL END,
        v_saved.verdict,
        CASE WHEN v_is_update THEN v_existing.nuance_comment ELSE NULL END,
        v_saved.nuance_comment,
        v_saved.review_duration_ms,
        v_saved.seconds_since_prev_validation,
        v_saved.revision_number,
        v_now
    );

    IF v_abuse_reason IS NOT NULL THEN
        INSERT INTO public.vademecum_validation_peer_events (
            validation_id,
            interaction_id,
            actor_doctor_id,
            actor_user_id,
            event_type,
            reason,
            metadata,
            created_at
        )
        VALUES (
            v_saved.id,
            v_saved.interaction_id,
            NULL,
            NULL,
            'auto_abuse_burst',
            'Señal automática anti-abuso: patrón rápido de validaciones detectado para revisión entre pares.',
            jsonb_build_object(
                'signal', v_abuse_reason,
                'recent_count_in_window', v_recent_count + 1,
                'burst_window_seconds', v_burst_window,
                'burst_threshold_count', v_burst_threshold,
                'seconds_since_prev_validation', v_secs_since_prev,
                'review_duration_ms', p_review_duration_ms
            ),
            v_now
        );

        INSERT INTO public.vademecum_interaction_validation_history (
            validation_id,
            interaction_id,
            doctor_id,
            actor_doctor_id,
            actor_user_id,
            action,
            previous_verdict,
            new_verdict,
            reason,
            review_duration_ms,
            seconds_since_prev_validation,
            revision_number,
            created_at
        )
        VALUES (
            v_saved.id,
            v_saved.interaction_id,
            v_saved.doctor_id,
            NULL,
            NULL,
            'abuse_flagged',
            v_saved.verdict,
            v_saved.verdict,
            v_abuse_reason,
            v_saved.review_duration_ms,
            v_saved.seconds_since_prev_validation,
            v_saved.revision_number,
            v_now
        );
    ELSE
        -- Validating turns public_profile_enabled ON by default unless the
        -- physician (or admin) previously recorded an explicit opt-out/change.
        UPDATE public.doctors d
        SET public_profile_enabled = TRUE,
            public_profile_updated_by = COALESCE(v_user_id, d.user_id)
        WHERE d.id = v_doctor_id
          AND d.public_profile_enabled IS FALSE
          AND d.public_profile_updated_at IS NULL
          AND d.public_profile_updated_by IS NULL
          AND d.public_profile_published_at IS NULL;
    END IF;

    v_consensus := public.get_vademecum_interaction_consensus(v_interaction_id, false);

    RETURN jsonb_build_object(
        'validation', jsonb_build_object(
            'id', v_saved.id,
            'interaction_id', v_saved.interaction_id,
            'doctor_id', v_saved.doctor_id,
            'verdict', v_saved.verdict,
            'nuance_comment', v_saved.nuance_comment,
            'review_duration_ms', v_saved.review_duration_ms,
            'seconds_since_prev_validation', v_saved.seconds_since_prev_validation,
            'revision_number', v_saved.revision_number,
            'status', v_saved.status,
            'abuse_flag_active', v_saved.abuse_flag_active,
            'abuse_signal_reason', v_saved.abuse_signal_reason,
            'created_at', v_saved.created_at,
            'updated_at', v_saved.updated_at
        ),
        'consensus', v_consensus -> 'consensus',
        'featured_validators', v_consensus -> 'featured_validators',
        'abuse_flagged', (v_abuse_reason IS NOT NULL)
    );
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. COVERAGE & QUEUE RPCS: ALIGN WITH VERIFIED LICENSE PREDICATE
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_vademecum_validation_coverage()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    WITH published AS (
        SELECT i.id, i.severity_tier, i.target_type
        FROM public.vademecum_drug_interactions i
        WHERE i.publication_status = 'approved_published'
    ),
    active_vals AS (
        SELECT
            v.interaction_id,
            v.doctor_id,
            v.verdict,
            v.updated_at
        FROM public.vademecum_interaction_validations v
        JOIN published p ON p.id = v.interaction_id
        JOIN public.doctors d ON d.id = v.doctor_id
        WHERE v.status = 'active'
          AND v.abuse_flag_active IS FALSE
          AND d.active IS TRUE
          AND app_private.has_verified_doctor_license(d.id)
    ),
    per_interaction AS (
        SELECT
            p.id,
            p.severity_tier,
            p.target_type,
            count(av.doctor_id)::integer AS val_count,
            bool_or(av.verdict IN ('correct_with_nuance', 'incorrect')) AS has_disagreement,
            max(av.updated_at) AS last_val_at
        FROM published p
        LEFT JOIN active_vals av ON av.interaction_id = p.id
        GROUP BY p.id, p.severity_tier, p.target_type
    ),
    severity_agg AS (
        SELECT
            pi.severity_tier,
            count(*)::integer AS total,
            count(*) FILTER (WHERE pi.val_count > 0)::integer AS validated
        FROM per_interaction pi
        GROUP BY pi.severity_tier
    )
    SELECT jsonb_build_object(
        'total_published_interactions', (SELECT count(*)::integer FROM published),
        'validated_interactions_count', (SELECT count(*)::integer FROM per_interaction WHERE val_count > 0),
        'interactions_with_disagreement_count', (SELECT count(*)::integer FROM per_interaction WHERE COALESCE(has_disagreement, false)),
        'total_active_validations', (SELECT count(*)::integer FROM active_vals),
        'active_validators_count', (SELECT count(DISTINCT doctor_id)::integer FROM active_vals),
        'featured_validators_limit', public.get_vademecum_top_featured_limit(),
        'last_activity_at', (SELECT max(updated_at) FROM active_vals),
        'by_severity', COALESCE(
            (
                SELECT jsonb_object_agg(
                    sa.severity_tier,
                    jsonb_build_object('total', sa.total, 'validated', sa.validated)
                )
                FROM severity_agg sa
            ),
            '{}'::jsonb
        )
    );
$$;

CREATE OR REPLACE FUNCTION public.get_vademecum_validation_queue(
    p_severity              text DEFAULT NULL,
    p_target_type           text DEFAULT NULL,
    p_only_unvalidated_by_me boolean DEFAULT false,
    p_search                text DEFAULT NULL,
    p_limit                 integer DEFAULT 25,
    p_offset                integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_caller_doctor_id uuid := app_private.current_verified_doctor_id();
    v_is_admin boolean := COALESCE(public.is_platform_or_org_admin(auth.uid()), false);
    v_is_service boolean := COALESCE(auth.role(), '') = 'service_role';
    v_limit integer := LEAST(100, GREATEST(1, COALESCE(p_limit, 25)));
    v_offset integer := GREATEST(0, COALESCE(p_offset, 0));
    v_severity text := NULLIF(pg_catalog.btrim(COALESCE(p_severity, '')), '');
    v_target_type text := NULLIF(pg_catalog.btrim(COALESCE(p_target_type, '')), '');
    v_search_norm text := public._vademecum_norm(COALESCE(p_search, ''));
    v_top_limit integer := public.get_vademecum_top_featured_limit();
    v_total integer := 0;
    v_items jsonb := '[]'::jsonb;
BEGIN
    IF NOT (v_is_service OR v_caller_doctor_id IS NOT NULL OR v_is_admin) THEN
        RAISE EXCEPTION 'doctor_verification_required' USING ERRCODE = '42501';
    END IF;

    IF v_severity IS NOT NULL AND v_severity NOT IN ('contraindicated', 'major_action_required', 'moderate_monitor', 'minor') THEN
        RAISE EXCEPTION 'invalid_severity_filter' USING ERRCODE = '22023';
    END IF;

    IF v_target_type IS NOT NULL AND v_target_type NOT IN ('drug', 'family') THEN
        RAISE EXCEPTION 'invalid_target_type_filter' USING ERRCODE = '22023';
    END IF;

    WITH filtered AS (
        SELECT
            i.id,
            i.source_chapter_id,
            i.source_pages,
            i.drug_a_id,
            da.inn_es AS drug_a_name_es,
            da.guardia_priority AS drug_a_priority,
            i.target_type,
            i.target_drug_id,
            dt.inn_es AS target_drug_name_es,
            i.target_family_id,
            ft.name_es AS target_family_name_es,
            i.interaction_type,
            i.severity_tier,
            i.clinical_consequence,
            i.action_now,
            i.bibliographic_ref,
            COALESCE(stats.total_validations, 0) AS total_validations,
            COALESCE(stats.correct_count, 0) AS correct_count,
            COALESCE(stats.correct_with_nuance_count, 0) AS correct_with_nuance_count,
            COALESCE(stats.incorrect_count, 0) AS incorrect_count,
            COALESCE(stats.featured_count, 0) AS featured_count,
            stats.last_validated_at,
            CASE
                WHEN mv.id IS NULL THEN NULL
                ELSE jsonb_build_object(
                    'id', mv.id,
                    'verdict', mv.verdict,
                    'nuance_comment', mv.nuance_comment,
                    'status', mv.status,
                    'abuse_flag_active', mv.abuse_flag_active,
                    'revision_number', mv.revision_number,
                    'updated_at', mv.updated_at
                )
            END AS my_validation
        FROM public.vademecum_drug_interactions i
        JOIN public.vademecum_active_ingredients da ON da.id = i.drug_a_id
        LEFT JOIN public.vademecum_active_ingredients dt ON dt.id = i.target_drug_id
        LEFT JOIN public.vademecum_drug_families ft ON ft.id = i.target_family_id
        LEFT JOIN LATERAL (
            SELECT
                count(*)::integer AS total_validations,
                count(*) FILTER (WHERE v.verdict = 'correct')::integer AS correct_count,
                count(*) FILTER (WHERE v.verdict = 'correct_with_nuance')::integer AS correct_with_nuance_count,
                count(*) FILTER (WHERE v.verdict = 'incorrect')::integer AS incorrect_count,
                LEAST(
                    v_top_limit,
                    count(*) FILTER (
                        WHERE d.public_profile_enabled IS TRUE
                          AND d.care_country IN ('AR', 'BR')
                          AND p.active IS TRUE
                          AND p.deleted_at IS NULL
                    )::integer
                ) AS featured_count,
                max(v.updated_at) AS last_validated_at
            FROM public.vademecum_interaction_validations v
            JOIN public.doctors d ON d.id = v.doctor_id
            JOIN public.profiles p ON p.user_id = d.user_id
            WHERE v.interaction_id = i.id
              AND v.status = 'active'
              AND v.abuse_flag_active IS FALSE
              AND d.active IS TRUE
              AND app_private.has_verified_doctor_license(d.id)
        ) stats ON true
        LEFT JOIN public.vademecum_interaction_validations mv
            ON mv.interaction_id = i.id
           AND mv.doctor_id = v_caller_doctor_id
        WHERE i.publication_status = 'approved_published'
          AND (v_severity IS NULL OR i.severity_tier = v_severity)
          AND (v_target_type IS NULL OR i.target_type = v_target_type)
          AND (NOT COALESCE(p_only_unvalidated_by_me, false) OR mv.id IS NULL)
          AND (
              v_search_norm = ''
              OR pg_catalog.strpos(public._vademecum_norm(i.id), v_search_norm) > 0
              OR pg_catalog.strpos(public._vademecum_norm(da.inn_es), v_search_norm) > 0
              OR pg_catalog.strpos(public._vademecum_norm(da.inn_en), v_search_norm) > 0
              OR pg_catalog.strpos(public._vademecum_norm(COALESCE(da.dcb_pt, '')), v_search_norm) > 0
              OR pg_catalog.strpos(public._vademecum_norm(COALESCE(dt.inn_es, '')), v_search_norm) > 0
              OR pg_catalog.strpos(public._vademecum_norm(COALESCE(dt.inn_en, '')), v_search_norm) > 0
              OR pg_catalog.strpos(public._vademecum_norm(COALESCE(dt.dcb_pt, '')), v_search_norm) > 0
              OR pg_catalog.strpos(public._vademecum_norm(COALESCE(ft.name_es, '')), v_search_norm) > 0
              OR pg_catalog.strpos(public._vademecum_norm(i.clinical_consequence), v_search_norm) > 0
          )
    ),
    paged AS (
        SELECT *
        FROM filtered f
        ORDER BY
            CASE f.severity_tier
                WHEN 'contraindicated' THEN 1
                WHEN 'major_action_required' THEN 2
                WHEN 'moderate_monitor' THEN 3
                ELSE 4
            END ASC,
            CASE f.drug_a_priority
                WHEN 'critical' THEN 1
                WHEN 'high' THEN 2
                WHEN 'medium' THEN 3
                ELSE 4
            END ASC,
            f.featured_count ASC,
            f.total_validations ASC,
            f.id ASC
        LIMIT v_limit OFFSET v_offset
    )
    SELECT
        (SELECT count(*)::integer FROM filtered),
        COALESCE(
            (
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'id', p.id,
                        'source_chapter_id', p.source_chapter_id,
                        'source_pages', p.source_pages,
                        'drug_a_id', p.drug_a_id,
                        'drug_a_name_es', p.drug_a_name_es,
                        'drug_a_priority', p.drug_a_priority,
                        'target_type', p.target_type,
                        'target_drug_id', p.target_drug_id,
                        'target_drug_name_es', p.target_drug_name_es,
                        'target_family_id', p.target_family_id,
                        'target_family_name_es', p.target_family_name_es,
                        'interaction_type', p.interaction_type,
                        'severity_tier', p.severity_tier,
                        'clinical_consequence', p.clinical_consequence,
                        'action_now', p.action_now,
                        'bibliographic_ref', p.bibliographic_ref,
                        'total_validations', p.total_validations,
                        'correct_count', p.correct_count,
                        'correct_with_nuance_count', p.correct_with_nuance_count,
                        'incorrect_count', p.incorrect_count,
                        'featured_count', p.featured_count,
                        'featured_validators_limit', v_top_limit,
                        'featured_slots_remaining', GREATEST(0, v_top_limit - p.featured_count),
                        'last_validated_at', p.last_validated_at,
                        'my_validation', p.my_validation
                    )
                    ORDER BY
                        CASE p.severity_tier
                            WHEN 'contraindicated' THEN 1
                            WHEN 'major_action_required' THEN 2
                            WHEN 'moderate_monitor' THEN 3
                            ELSE 4
                        END ASC,
                        CASE p.drug_a_priority
                            WHEN 'critical' THEN 1
                            WHEN 'high' THEN 2
                            WHEN 'medium' THEN 3
                            ELSE 4
                        END ASC,
                        p.featured_count ASC,
                        p.total_validations ASC,
                        p.id ASC
                )
                FROM paged p
            ),
            '[]'::jsonb
        )
    INTO v_total, v_items;

    RETURN jsonb_build_object(
        'items', v_items,
        'total', v_total,
        'limit', v_limit,
        'offset', v_offset,
        'featured_validators_limit', v_top_limit,
        'caller_is_verified_doctor', (v_caller_doctor_id IS NOT NULL),
        'is_admin', v_is_admin
    );
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. PUBLIC DOCTOR PROFILE RPC: VERIFIED LICENSE FOR VISIBILITY, DISPATCH FOR CARE
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_public_doctor_profile(p_doctor_id UUID)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO ''
AS $public_profile$
  WITH published_slugs AS (
    SELECT
      i.id,
      i.drug_a_id,
      da.inn_es AS drug_a_name_es,
      da.monograph_status AS drug_a_monograph_status,
      i.target_type,
      COALESCE(dt.inn_es, ft.name_es, i.target_drug_id, i.target_family_id) AS target_name_es,
      dt.monograph_status AS target_monograph_status,
      i.severity_tier,
      (
        public._vademecum_slug(da.inn_es)
        || '-y-'
        || public._vademecum_slug(COALESCE(dt.inn_es, ft.name_es, i.target_drug_id, i.target_family_id))
      ) AS base_slug,
      count(*) OVER (
        PARTITION BY (
          public._vademecum_slug(da.inn_es)
          || '-y-'
          || public._vademecum_slug(COALESCE(dt.inn_es, ft.name_es, i.target_drug_id, i.target_family_id))
        )
      ) AS slug_collision_count
    FROM public.vademecum_drug_interactions i
    JOIN public.vademecum_active_ingredients da ON da.id = i.drug_a_id
    LEFT JOIN public.vademecum_active_ingredients dt ON dt.id = i.target_drug_id
    LEFT JOIN public.vademecum_drug_families ft ON ft.id = i.target_family_id
    WHERE i.publication_status = 'approved_published'
  )
  SELECT jsonb_build_object(
    'id', d.id,
    'care_country', d.care_country,
    'first_name', p.first_name,
    'last_name', p.last_name,
    'avatar_url', p.avatar_url,
    'specialty', d.specialty,
    'subspecialty', d.subspecialty,
    'bio', d.bio,
    'years_experience', d.years_experience,
    'public_profile_accepts_consultations', (
      d.public_profile_accepts_consultations
      AND app_private.is_doctor_dispatch_approved(d.id)
    ),
    'public_profile_headline', NULLIF(pg_catalog.btrim(d.public_profile_headline), ''),
    'education', COALESCE(d.education, '[]'::jsonb),
    'certifications', COALESCE(d.certifications, '[]'::jsonb),
    'clinical_focus_areas', COALESCE(d.clinical_focus_areas, '[]'::jsonb),
    'professional_experience', COALESCE(d.professional_experience, '[]'::jsonb),
    'academic_activity', COALESCE(d.academic_activity, '[]'::jsonb),
    'languages', COALESCE(d.languages, '[]'::jsonb),
    'rqe_number', CASE WHEN d.care_country = 'BR' THEN NULLIF(pg_catalog.btrim(d.rqe_number), '') END,
    'uf_brazil', CASE WHEN d.care_country = 'BR' THEN NULLIF(pg_catalog.btrim(d.uf_brazil), '') END,
    'enrollment_jurisdiction', CASE WHEN d.care_country = 'AR' THEN NULLIF(pg_catalog.btrim(d.enrollment_jurisdiction), '') END,
    'licenses', (
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object('license_type', l.license_type, 'license_number', l.license_number)
          ORDER BY l.license_type, l.license_number
        ),
        '[]'::jsonb
      )
      FROM public.doctor_licenses l
      WHERE l.doctor_id = d.id
        AND l.status = 'active'
        AND (
          (d.care_country = 'AR' AND l.license_type IN ('MN', 'MP'))
          OR
          (d.care_country = 'BR' AND l.license_type = 'CRM' AND l.cfm_validation_status = 'valid')
        )
    ),
    'testimonials', (
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object('comment', r.comment, 'created_at', r.created_at)
          ORDER BY r.created_at DESC
        ),
        '[]'::jsonb
      )
      FROM public.doctor_reviews r
      JOIN public.appointments a ON a.id = r.appointment_id
      WHERE r.doctor_id = d.id
        AND r.status::text = 'approved'
        AND a.status::text = 'completed'
        AND NULLIF(pg_catalog.btrim(r.comment), '') IS NOT NULL
    ),
    'vademecum_validations', (
      SELECT jsonb_build_object(
        'total_active', count(*)::integer,
        'last_validated_at', max(v.updated_at),
        'recent', COALESCE(
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'interaction_id', r.interaction_id,
                'slug', r.canonical_slug,
                'drug_a_name_es', r.drug_a_name_es,
                'drug_a_monograph_status', r.drug_a_monograph_status,
                'target_type', r.target_type,
                'target_name_es', r.target_name_es,
                'target_monograph_status', r.target_monograph_status,
                'severity_tier', r.severity_tier,
                'verdict', r.verdict,
                'nuance_comment', r.nuance_comment,
                'validated_at', r.validated_at,
                'updated_at', r.updated_at
              )
              ORDER BY r.updated_at DESC, r.interaction_id ASC
            )
            FROM (
              SELECT
                ps.id AS interaction_id,
                CASE
                  WHEN ps.slug_collision_count > 1 THEN ps.base_slug || '-' || pg_catalog.lower(ps.id)
                  ELSE ps.base_slug
                END AS canonical_slug,
                ps.drug_a_name_es,
                ps.drug_a_monograph_status,
                ps.target_type,
                ps.target_name_es,
                ps.target_monograph_status,
                ps.severity_tier,
                v2.verdict,
                v2.nuance_comment,
                v2.created_at AS validated_at,
                v2.updated_at
              FROM public.vademecum_interaction_validations v2
              JOIN published_slugs ps ON ps.id = v2.interaction_id
              WHERE v2.doctor_id = d.id
                AND v2.status = 'active'
                AND v2.abuse_flag_active IS FALSE
              ORDER BY v2.updated_at DESC, ps.id ASC
              LIMIT 50
            ) r
          ),
          '[]'::jsonb
        )
      )
      FROM public.vademecum_interaction_validations v
      JOIN published_slugs ps_all ON ps_all.id = v.interaction_id
      WHERE v.doctor_id = d.id
        AND v.status = 'active'
        AND v.abuse_flag_active IS FALSE
    )
  )
  FROM public.doctors d
  JOIN public.profiles p ON p.user_id = d.user_id
  WHERE d.id = p_doctor_id
    AND d.active IS TRUE
    AND d.care_country IN ('AR', 'BR')
    AND p.active IS TRUE
    AND p.deleted_at IS NULL
    AND p.role IN ('doctor', 'organization_admin', 'platform_admin', 'admin')
    AND d.public_profile_enabled IS TRUE
    AND app_private.has_verified_doctor_license(d.id);
$public_profile$;

-- ----------------------------------------------------------------------------
-- 6. PUBLIC SSR RPC: LIST PUBLISHED INTERACTIONS + FEATURED VALIDATOR ON INDEX
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.list_public_vademecum_interactions(
    p_severity     text DEFAULT NULL,
    p_target_type  text DEFAULT NULL,
    p_search       text DEFAULT NULL,
    p_limit        integer DEFAULT 30,
    p_offset       integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_severity text := NULLIF(pg_catalog.btrim(COALESCE(p_severity, '')), '');
    v_target_type text := NULLIF(pg_catalog.btrim(COALESCE(p_target_type, '')), '');
    v_search_norm text := public._vademecum_norm(COALESCE(p_search, ''));
    v_limit integer := LEAST(100, GREATEST(1, COALESCE(p_limit, 30)));
    v_offset integer := GREATEST(0, COALESCE(p_offset, 0));
    v_top_limit integer := public.get_vademecum_top_featured_limit();
    v_coverage jsonb;
    v_total integer := 0;
    v_items jsonb := '[]'::jsonb;
BEGIN
    IF v_severity IS NOT NULL AND v_severity NOT IN ('contraindicated', 'major_action_required', 'moderate_monitor', 'minor') THEN
        RAISE EXCEPTION 'invalid_severity_filter' USING ERRCODE = '22023';
    END IF;

    IF v_target_type IS NOT NULL AND v_target_type NOT IN ('drug', 'family') THEN
        RAISE EXCEPTION 'invalid_target_type_filter' USING ERRCODE = '22023';
    END IF;

    WITH published AS (
        SELECT
            i.id,
            i.target_type,
            i.severity_tier,
            (da.monograph_status = 'interaction_trigger' OR COALESCE(dt.monograph_status, '') = 'interaction_trigger') AS has_trigger
        FROM public.vademecum_drug_interactions i
        JOIN public.vademecum_active_ingredients da ON da.id = i.drug_a_id
        LEFT JOIN public.vademecum_active_ingredients dt ON dt.id = i.target_drug_id
        WHERE i.publication_status = 'approved_published'
    ),
    active_vals AS (
        SELECT
            v.interaction_id,
            v.doctor_id,
            v.verdict,
            v.updated_at
        FROM public.vademecum_interaction_validations v
        JOIN published p ON p.id = v.interaction_id
        JOIN public.doctors d ON d.id = v.doctor_id
        WHERE v.status = 'active'
          AND v.abuse_flag_active IS FALSE
          AND d.active IS TRUE
          AND app_private.has_verified_doctor_license(d.id)
    ),
    per_interaction AS (
        SELECT
            p.id,
            p.severity_tier,
            count(av.doctor_id)::integer AS val_count,
            bool_or(av.verdict IN ('correct_with_nuance', 'incorrect')) AS has_disagreement
        FROM published p
        LEFT JOIN active_vals av ON av.interaction_id = p.id
        GROUP BY p.id, p.severity_tier
    ),
    severity_agg AS (
        SELECT
            pi.severity_tier,
            count(*)::integer AS total,
            count(*) FILTER (WHERE pi.val_count > 0)::integer AS validated
        FROM per_interaction pi
        GROUP BY pi.severity_tier
    )
    SELECT jsonb_build_object(
        'total_published_interactions', (SELECT count(*)::integer FROM published),
        'validated_interactions_count', (SELECT count(*)::integer FROM per_interaction WHERE val_count > 0),
        'interactions_with_disagreement_count', (SELECT count(*)::integer FROM per_interaction WHERE COALESCE(has_disagreement, false)),
        'total_active_validations', (SELECT count(*)::integer FROM active_vals),
        'active_validators_count', (SELECT count(DISTINCT doctor_id)::integer FROM active_vals),
        'featured_validators_limit', v_top_limit,
        'last_activity_at', (SELECT max(updated_at) FROM active_vals),
        'by_severity', COALESCE(
            (
                SELECT jsonb_object_agg(
                    sa.severity_tier,
                    jsonb_build_object('total', sa.total, 'validated', sa.validated)
                )
                FROM severity_agg sa
            ),
            '{}'::jsonb
        ),
        'by_target_type', jsonb_build_object(
            'drug', (SELECT count(*)::integer FROM published WHERE target_type = 'drug'),
            'family', (SELECT count(*)::integer FROM published WHERE target_type = 'family'),
            'trigger_involved', (SELECT count(*)::integer FROM published WHERE has_trigger IS TRUE)
        )
    )
    INTO v_coverage;

    WITH published_base AS (
        SELECT
            i.id,
            i.drug_a_id,
            da.inn_es AS drug_a_name_es,
            da.inn_en AS drug_a_name_en,
            da.dcb_pt AS drug_a_dcb_pt,
            da.monograph_status AS drug_a_monograph_status,
            da.guardia_priority AS drug_a_priority,
            i.target_type,
            i.target_drug_id,
            dt.inn_es AS target_drug_name_es,
            dt.inn_en AS target_drug_name_en,
            dt.dcb_pt AS target_drug_dcb_pt,
            dt.monograph_status AS target_drug_monograph_status,
            i.target_family_id,
            ft.name_es AS target_family_name_es,
            i.interaction_type,
            i.severity_tier,
            i.clinical_consequence,
            i.action_now,
            i.updated_at,
            (
                public._vademecum_slug(da.inn_es)
                || '-y-'
                || public._vademecum_slug(COALESCE(dt.inn_es, ft.name_es, i.target_drug_id, i.target_family_id))
            ) AS base_slug,
            count(*) OVER (
                PARTITION BY (
                    public._vademecum_slug(da.inn_es)
                    || '-y-'
                    || public._vademecum_slug(COALESCE(dt.inn_es, ft.name_es, i.target_drug_id, i.target_family_id))
                )
            ) AS slug_collision_count
        FROM public.vademecum_drug_interactions i
        JOIN public.vademecum_active_ingredients da ON da.id = i.drug_a_id
        LEFT JOIN public.vademecum_active_ingredients dt ON dt.id = i.target_drug_id
        LEFT JOIN public.vademecum_drug_families ft ON ft.id = i.target_family_id
        WHERE i.publication_status = 'approved_published'
    ),
    filtered AS (
        SELECT
            pb.*,
            CASE
                WHEN pb.slug_collision_count > 1 THEN pb.base_slug || '-' || pg_catalog.lower(pb.id)
                ELSE pb.base_slug
            END AS canonical_slug,
            COALESCE(stats.total_validations, 0) AS total_validations,
            COALESCE(stats.correct_count, 0) AS correct_count,
            COALESCE(stats.correct_with_nuance_count, 0) AS correct_with_nuance_count,
            COALESCE(stats.incorrect_count, 0) AS incorrect_count,
            stats.last_validated_at
        FROM published_base pb
        LEFT JOIN LATERAL (
            SELECT
                count(*)::integer AS total_validations,
                count(*) FILTER (WHERE v.verdict = 'correct')::integer AS correct_count,
                count(*) FILTER (WHERE v.verdict = 'correct_with_nuance')::integer AS correct_with_nuance_count,
                count(*) FILTER (WHERE v.verdict = 'incorrect')::integer AS incorrect_count,
                max(v.updated_at) AS last_validated_at
            FROM public.vademecum_interaction_validations v
            JOIN public.doctors d ON d.id = v.doctor_id
            WHERE v.interaction_id = pb.id
              AND v.status = 'active'
              AND v.abuse_flag_active IS FALSE
              AND d.active IS TRUE
              AND app_private.has_verified_doctor_license(d.id)
        ) stats ON true
        WHERE (v_severity IS NULL OR pb.severity_tier = v_severity)
          AND (v_target_type IS NULL OR pb.target_type = v_target_type)
          AND (
              v_search_norm = ''
              OR pg_catalog.strpos(public._vademecum_norm(pb.id), v_search_norm) > 0
              OR pg_catalog.strpos(public._vademecum_norm(pb.drug_a_name_es), v_search_norm) > 0
              OR pg_catalog.strpos(public._vademecum_norm(pb.drug_a_name_en), v_search_norm) > 0
              OR pg_catalog.strpos(public._vademecum_norm(COALESCE(pb.drug_a_dcb_pt, '')), v_search_norm) > 0
              OR pg_catalog.strpos(public._vademecum_norm(COALESCE(pb.target_drug_name_es, '')), v_search_norm) > 0
              OR pg_catalog.strpos(public._vademecum_norm(COALESCE(pb.target_drug_name_en, '')), v_search_norm) > 0
              OR pg_catalog.strpos(public._vademecum_norm(COALESCE(pb.target_drug_dcb_pt, '')), v_search_norm) > 0
              OR pg_catalog.strpos(public._vademecum_norm(COALESCE(pb.target_family_name_es, '')), v_search_norm) > 0
              OR pg_catalog.strpos(public._vademecum_norm(pb.clinical_consequence), v_search_norm) > 0
          )
    ),
    paged AS (
        SELECT *
        FROM filtered f
        ORDER BY
            CASE f.severity_tier
                WHEN 'contraindicated' THEN 1
                WHEN 'major_action_required' THEN 2
                WHEN 'moderate_monitor' THEN 3
                ELSE 4
            END ASC,
            f.total_validations DESC,
            CASE f.drug_a_priority
                WHEN 'critical' THEN 1
                WHEN 'high' THEN 2
                WHEN 'medium' THEN 3
                ELSE 4
            END ASC,
            f.id ASC
        LIMIT v_limit OFFSET v_offset
    )
    SELECT
        (SELECT count(*)::integer FROM filtered),
        COALESCE(
            (
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'id', p.id,
                        'slug', p.canonical_slug,
                        'drug_a_id', p.drug_a_id,
                        'drug_a_name_es', p.drug_a_name_es,
                        'drug_a_monograph_status', p.drug_a_monograph_status,
                        'drug_a_priority', p.drug_a_priority,
                        'target_type', p.target_type,
                        'target_drug_id', p.target_drug_id,
                        'target_drug_name_es', p.target_drug_name_es,
                        'target_drug_monograph_status', p.target_drug_monograph_status,
                        'target_family_id', p.target_family_id,
                        'target_family_name_es', p.target_family_name_es,
                        'interaction_type', p.interaction_type,
                        'severity_tier', p.severity_tier,
                        'clinical_consequence', p.clinical_consequence,
                        'action_now', p.action_now,
                        'total_validations', p.total_validations,
                        'correct_count', p.correct_count,
                        'correct_with_nuance_count', p.correct_with_nuance_count,
                        'incorrect_count', p.incorrect_count,
                        'last_validated_at', p.last_validated_at,
                        'updated_at', p.updated_at,
                        'featured_validator', CASE
                            WHEN top_val.doctor_id IS NOT NULL THEN jsonb_build_object(
                                'doctor_id', top_val.doctor_id,
                                'first_name', top_val.first_name,
                                'last_name', top_val.last_name,
                                'full_name', top_val.full_name,
                                'care_country', top_val.care_country
                            )
                            ELSE NULL
                        END
                    )
                    ORDER BY
                        CASE p.severity_tier
                            WHEN 'contraindicated' THEN 1
                            WHEN 'major_action_required' THEN 2
                            WHEN 'moderate_monitor' THEN 3
                            ELSE 4
                        END ASC,
                        p.total_validations DESC,
                        CASE p.drug_a_priority
                            WHEN 'critical' THEN 1
                            WHEN 'high' THEN 2
                            WHEN 'medium' THEN 3
                            ELSE 4
                        END ASC,
                        p.id ASC
                )
                FROM paged p
                LEFT JOIN LATERAL (
                    SELECT
                        v.doctor_id,
                        pr.first_name,
                        pr.last_name,
                        pg_catalog.btrim(pg_catalog.concat_ws(' ', NULLIF(pg_catalog.btrim(pr.first_name), ''), NULLIF(pg_catalog.btrim(pr.last_name), ''))) AS full_name,
                        d.care_country
                    FROM public.vademecum_interaction_validations v
                    JOIN public.doctors d ON d.id = v.doctor_id
                    JOIN public.profiles pr ON pr.user_id = d.user_id
                    WHERE v.interaction_id = p.id
                      AND v.status = 'active'
                      AND v.abuse_flag_active IS FALSE
                      AND d.active IS TRUE
                      AND d.public_profile_enabled IS TRUE
                      AND d.care_country IN ('AR', 'BR')
                      AND pr.active IS TRUE
                      AND pr.deleted_at IS NULL
                      AND app_private.has_verified_doctor_license(d.id)
                    ORDER BY
                        CASE WHEN v.nuance_comment IS NOT NULL THEN 1 ELSE 0 END DESC,
                        v.created_at ASC,
                        v.doctor_id ASC
                    LIMIT 1
                ) top_val ON p.total_validations > 0
            ),
            '[]'::jsonb
        )
    INTO v_total, v_items;

    RETURN jsonb_build_object(
        'items', v_items,
        'total', v_total,
        'limit', v_limit,
        'offset', v_offset,
        'featured_validators_limit', v_top_limit,
        'coverage', v_coverage
    );
END;
$$;

-- ----------------------------------------------------------------------------
-- 7. PUBLIC SSR RPC: SINGLE INTERACTION DETAIL (NO DISPATCH GATE + avatar_url)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_public_vademecum_interaction(
    p_slug_or_id text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_key text := pg_catalog.lower(NULLIF(pg_catalog.btrim(COALESCE(p_slug_or_id, '')), ''));
    v_interaction_id text;
    v_canonical_slug text;
    v_top_limit integer := public.get_vademecum_top_featured_limit();
    v_interaction jsonb;
    v_summary jsonb;
    v_featured jsonb;
    v_disagreements jsonb;
    v_related jsonb;
    v_drug_a_id text;
    v_target_drug_id text;
    v_target_family_id text;
BEGIN
    IF v_key IS NULL THEN
        RETURN NULL;
    END IF;

    WITH published_slugs AS (
        SELECT
            i.id,
            i.target_type,
            i.drug_a_id,
            i.target_drug_id,
            i.target_family_id,
            (
                public._vademecum_slug(da.inn_es)
                || '-y-'
                || public._vademecum_slug(COALESCE(dt.inn_es, ft.name_es, i.target_drug_id, i.target_family_id))
            ) AS base_slug,
            CASE
                WHEN i.target_type = 'drug' AND dt.inn_es IS NOT NULL
                    THEN public._vademecum_slug(dt.inn_es) || '-y-' || public._vademecum_slug(da.inn_es)
                ELSE NULL
            END AS reverse_slug,
            count(*) OVER (
                PARTITION BY (
                    public._vademecum_slug(da.inn_es)
                    || '-y-'
                    || public._vademecum_slug(COALESCE(dt.inn_es, ft.name_es, i.target_drug_id, i.target_family_id))
                )
            ) AS slug_collision_count
        FROM public.vademecum_drug_interactions i
        JOIN public.vademecum_active_ingredients da ON da.id = i.drug_a_id
        LEFT JOIN public.vademecum_active_ingredients dt ON dt.id = i.target_drug_id
        LEFT JOIN public.vademecum_drug_families ft ON ft.id = i.target_family_id
        WHERE i.publication_status = 'approved_published'
    ),
    resolved AS (
        SELECT
            ps.id,
            CASE
                WHEN ps.slug_collision_count > 1 THEN ps.base_slug || '-' || pg_catalog.lower(ps.id)
                ELSE ps.base_slug
            END AS canonical_slug,
            ps.reverse_slug,
            ps.drug_a_id,
            ps.target_drug_id,
            ps.target_family_id
        FROM published_slugs ps
    )
    SELECT r.id, r.canonical_slug, r.drug_a_id, r.target_drug_id, r.target_family_id
    INTO v_interaction_id, v_canonical_slug, v_drug_a_id, v_target_drug_id, v_target_family_id
    FROM resolved r
    WHERE r.canonical_slug = v_key
       OR r.reverse_slug = v_key
       OR pg_catalog.lower(r.id) = v_key
    ORDER BY
        CASE
            WHEN r.canonical_slug = v_key THEN 1
            WHEN pg_catalog.lower(r.id) = v_key THEN 2
            ELSE 3
        END ASC,
        r.id ASC
    LIMIT 1;

    IF v_interaction_id IS NULL THEN
        RETURN NULL;
    END IF;

    SELECT jsonb_build_object(
        'id', i.id,
        'source_chapter_id', i.source_chapter_id,
        'source_chapter_title', ch.title,
        'source_pages', i.source_pages,
        'source_section', i.source_section,
        'drug_a_id', i.drug_a_id,
        'drug_a_name_es', da.inn_es,
        'drug_a_monograph_status', da.monograph_status,
        'drug_a_dcb_pt', da.dcb_pt,
        'target_type', i.target_type,
        'target_drug_id', i.target_drug_id,
        'target_drug_name_es', dt.inn_es,
        'target_drug_monograph_status', dt.monograph_status,
        'target_drug_dcb_pt', dt.dcb_pt,
        'target_family_id', i.target_family_id,
        'target_family_name_es', ft.name_es,
        'interaction_type', i.interaction_type,
        'severity_tier', i.severity_tier,
        'clinical_consequence', i.clinical_consequence,
        'onset_window', i.onset_window,
        'action_now', i.action_now,
        'monitoring_required', i.monitoring_required,
        'patient_risk_modifiers', COALESCE(i.patient_risk_modifiers, '{}'::text[]),
        'mechanism', i.mechanism,
        'aucr_or_magnitude', i.aucr_or_magnitude,
        'evidence_level', i.evidence_level,
        'bibliographic_ref', i.bibliographic_ref,
        'updated_at', i.updated_at
    )
    INTO v_interaction
    FROM public.vademecum_drug_interactions i
    JOIN public.vademecum_chapters ch ON ch.id = i.source_chapter_id
    JOIN public.vademecum_active_ingredients da ON da.id = i.drug_a_id
    LEFT JOIN public.vademecum_active_ingredients dt ON dt.id = i.target_drug_id
    LEFT JOIN public.vademecum_drug_families ft ON ft.id = i.target_family_id
    WHERE i.id = v_interaction_id
      AND i.publication_status = 'approved_published';

    SELECT jsonb_build_object(
        'total_validations', count(*)::integer,
        'correct_count', count(*) FILTER (WHERE v.verdict = 'correct')::integer,
        'correct_with_nuance_count', count(*) FILTER (WHERE v.verdict = 'correct_with_nuance')::integer,
        'incorrect_count', count(*) FILTER (WHERE v.verdict = 'incorrect')::integer,
        'last_validated_at', max(v.updated_at),
        'featured_validators_limit', v_top_limit
    )
    INTO v_summary
    FROM public.vademecum_interaction_validations v
    JOIN public.doctors d ON d.id = v.doctor_id
    WHERE v.interaction_id = v_interaction_id
      AND v.status = 'active'
      AND v.abuse_flag_active IS FALSE
      AND d.active IS TRUE
      AND app_private.has_verified_doctor_license(d.id);

    WITH doctor_activity AS (
        SELECT av.doctor_id, count(*)::integer AS active_total
        FROM public.vademecum_interaction_validations av
        JOIN public.vademecum_drug_interactions ai ON ai.id = av.interaction_id
        WHERE av.status = 'active'
          AND av.abuse_flag_active IS FALSE
          AND ai.publication_status = 'approved_published'
        GROUP BY av.doctor_id
    ),
    ranked_featured AS (
        SELECT
            row_number() OVER (
                ORDER BY
                    CASE WHEN v.nuance_comment IS NOT NULL THEN 1 ELSE 0 END DESC,
                    COALESCE(da.active_total, 0) DESC,
                    v.created_at ASC,
                    v.doctor_id ASC
            ) AS featured_rank,
            v.doctor_id,
            p.first_name,
            p.last_name,
            pg_catalog.btrim(pg_catalog.concat_ws(' ', NULLIF(pg_catalog.btrim(p.first_name), ''), NULLIF(pg_catalog.btrim(p.last_name), ''))) AS full_name,
            p.avatar_url,
            d.specialty,
            d.care_country,
            CASE WHEN d.care_country = 'BR' THEN NULLIF(pg_catalog.btrim(d.uf_brazil), '') END AS uf_brazil,
            CASE WHEN d.care_country = 'AR' THEN NULLIF(pg_catalog.btrim(d.enrollment_jurisdiction), '') END AS enrollment_jurisdiction,
            CASE WHEN d.care_country = 'BR' THEN NULLIF(pg_catalog.btrim(d.rqe_number), '') END AS rqe_number,
            COALESCE(
                (
                    SELECT jsonb_agg(
                        jsonb_build_object('license_type', l.license_type, 'license_number', l.license_number)
                        ORDER BY l.license_type, l.license_number
                    )
                    FROM public.doctor_licenses l
                    WHERE l.doctor_id = d.id
                      AND l.status = 'active'
                      AND (
                          (d.care_country = 'AR' AND l.license_type IN ('MN', 'MP'))
                          OR (d.care_country = 'BR' AND l.license_type = 'CRM' AND l.cfm_validation_status = 'valid')
                      )
                ),
                '[]'::jsonb
            ) AS licenses,
            v.verdict,
            v.nuance_comment,
            v.created_at,
            v.updated_at,
            COALESCE(da.active_total, 0) AS active_validations_total
        FROM public.vademecum_interaction_validations v
        JOIN public.doctors d ON d.id = v.doctor_id
        JOIN public.profiles p ON p.user_id = d.user_id
        LEFT JOIN doctor_activity da ON da.doctor_id = v.doctor_id
        WHERE v.interaction_id = v_interaction_id
          AND v.status = 'active'
          AND v.abuse_flag_active IS FALSE
          AND d.active IS TRUE
          AND d.public_profile_enabled IS TRUE
          AND d.care_country IN ('AR', 'BR')
          AND p.active IS TRUE
          AND p.deleted_at IS NULL
          AND app_private.has_verified_doctor_license(d.id)
        ORDER BY
            CASE WHEN v.nuance_comment IS NOT NULL THEN 1 ELSE 0 END DESC,
            COALESCE(da.active_total, 0) DESC,
            v.created_at ASC,
            v.doctor_id ASC
        LIMIT v_top_limit
    )
    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'doctor_id', rf.doctor_id,
                'first_name', rf.first_name,
                'last_name', rf.last_name,
                'full_name', rf.full_name,
                'avatar_url', rf.avatar_url,
                'specialty', rf.specialty,
                'care_country', rf.care_country,
                'uf_brazil', rf.uf_brazil,
                'enrollment_jurisdiction', rf.enrollment_jurisdiction,
                'rqe_number', rf.rqe_number,
                'licenses', rf.licenses,
                'verdict', rf.verdict,
                'nuance_comment', rf.nuance_comment,
                'created_at', rf.created_at,
                'updated_at', rf.updated_at,
                'active_validations_total', rf.active_validations_total
            )
            ORDER BY rf.featured_rank ASC
        ),
        '[]'::jsonb
    )
    INTO v_featured
    FROM ranked_featured rf;

    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'verdict', dn.verdict,
                'nuance_comment', dn.nuance_comment,
                'updated_at', dn.updated_at,
                'is_public_validator', dn.is_public_validator,
                'doctor_id', CASE WHEN dn.is_public_validator THEN dn.doctor_id ELSE NULL END,
                'first_name', CASE WHEN dn.is_public_validator THEN dn.first_name ELSE NULL END,
                'last_name', CASE WHEN dn.is_public_validator THEN dn.last_name ELSE NULL END,
                'full_name', CASE WHEN dn.is_public_validator THEN dn.full_name ELSE NULL END,
                'specialty', CASE WHEN dn.is_public_validator THEN dn.specialty ELSE NULL END,
                'care_country', CASE WHEN dn.is_public_validator THEN dn.care_country ELSE NULL END,
                'uf_brazil', CASE WHEN dn.is_public_validator THEN dn.uf_brazil ELSE NULL END,
                'enrollment_jurisdiction', CASE WHEN dn.is_public_validator THEN dn.enrollment_jurisdiction ELSE NULL END,
                'licenses', CASE WHEN dn.is_public_validator THEN dn.licenses ELSE '[]'::jsonb END
            )
            ORDER BY
                CASE WHEN dn.verdict = 'incorrect' THEN 0 ELSE 1 END ASC,
                dn.updated_at DESC
        ),
        '[]'::jsonb
    )
    INTO v_disagreements
    FROM (
        SELECT
            v.verdict,
            v.nuance_comment,
            v.updated_at,
            (
                d.public_profile_enabled IS TRUE
                AND d.care_country IN ('AR', 'BR')
                AND p.active IS TRUE
                AND p.deleted_at IS NULL
            ) AS is_public_validator,
            v.doctor_id,
            p.first_name,
            p.last_name,
            pg_catalog.btrim(pg_catalog.concat_ws(' ', NULLIF(pg_catalog.btrim(p.first_name), ''), NULLIF(pg_catalog.btrim(p.last_name), ''))) AS full_name,
            d.specialty,
            d.care_country,
            CASE WHEN d.care_country = 'BR' THEN NULLIF(pg_catalog.btrim(d.uf_brazil), '') END AS uf_brazil,
            CASE WHEN d.care_country = 'AR' THEN NULLIF(pg_catalog.btrim(d.enrollment_jurisdiction), '') END AS enrollment_jurisdiction,
            COALESCE(
                (
                    SELECT jsonb_agg(
                        jsonb_build_object('license_type', l.license_type, 'license_number', l.license_number)
                        ORDER BY l.license_type, l.license_number
                    )
                    FROM public.doctor_licenses l
                    WHERE l.doctor_id = d.id
                      AND l.status = 'active'
                      AND (
                          (d.care_country = 'AR' AND l.license_type IN ('MN', 'MP'))
                          OR (d.care_country = 'BR' AND l.license_type = 'CRM' AND l.cfm_validation_status = 'valid')
                      )
                ),
                '[]'::jsonb
            ) AS licenses
        FROM public.vademecum_interaction_validations v
        JOIN public.doctors d ON d.id = v.doctor_id
        JOIN public.profiles p ON p.user_id = d.user_id
        WHERE v.interaction_id = v_interaction_id
          AND v.status = 'active'
          AND v.abuse_flag_active IS FALSE
          AND v.verdict IN ('correct_with_nuance', 'incorrect')
          AND v.nuance_comment IS NOT NULL
          AND d.active IS TRUE
          AND app_private.has_verified_doctor_license(d.id)
        ORDER BY
            CASE WHEN v.verdict = 'incorrect' THEN 0 ELSE 1 END ASC,
            v.updated_at DESC
        LIMIT 50
    ) dn;

    WITH published_slugs AS (
        SELECT
            i.id,
            i.drug_a_id,
            da.inn_es AS drug_a_name_es,
            da.monograph_status AS drug_a_monograph_status,
            i.target_type,
            i.target_drug_id,
            i.target_family_id,
            COALESCE(dt.inn_es, ft.name_es, i.target_drug_id, i.target_family_id) AS target_name_es,
            dt.monograph_status AS target_monograph_status,
            i.severity_tier,
            (
                public._vademecum_slug(da.inn_es)
                || '-y-'
                || public._vademecum_slug(COALESCE(dt.inn_es, ft.name_es, i.target_drug_id, i.target_family_id))
            ) AS base_slug,
            count(*) OVER (
                PARTITION BY (
                    public._vademecum_slug(da.inn_es)
                    || '-y-'
                    || public._vademecum_slug(COALESCE(dt.inn_es, ft.name_es, i.target_drug_id, i.target_family_id))
                )
            ) AS slug_collision_count
        FROM public.vademecum_drug_interactions i
        JOIN public.vademecum_active_ingredients da ON da.id = i.drug_a_id
        LEFT JOIN public.vademecum_active_ingredients dt ON dt.id = i.target_drug_id
        LEFT JOIN public.vademecum_drug_families ft ON ft.id = i.target_family_id
        WHERE i.publication_status = 'approved_published'
    ),
    related AS (
        SELECT
            ps.id,
            CASE
                WHEN ps.slug_collision_count > 1 THEN ps.base_slug || '-' || pg_catalog.lower(ps.id)
                ELSE ps.base_slug
            END AS canonical_slug,
            ps.drug_a_name_es,
            ps.drug_a_monograph_status,
            ps.target_type,
            ps.target_name_es,
            ps.target_monograph_status,
            ps.severity_tier,
            COALESCE(
                (
                    SELECT count(*)::integer
                    FROM public.vademecum_interaction_validations v
                    JOIN public.doctors d ON d.id = v.doctor_id
                    WHERE v.interaction_id = ps.id
                      AND v.status = 'active'
                      AND v.abuse_flag_active IS FALSE
                      AND d.active IS TRUE
                      AND app_private.has_verified_doctor_license(d.id)
                ),
                0
            ) AS total_validations
        FROM published_slugs ps
        WHERE ps.id <> v_interaction_id
          AND (
              ps.drug_a_id = v_drug_a_id
              OR (v_target_drug_id IS NOT NULL AND (ps.drug_a_id = v_target_drug_id OR ps.target_drug_id = v_target_drug_id))
              OR (ps.target_drug_id = v_drug_a_id)
              OR (v_target_family_id IS NOT NULL AND ps.target_family_id = v_target_family_id)
          )
        ORDER BY
            CASE ps.severity_tier
                WHEN 'contraindicated' THEN 1
                WHEN 'major_action_required' THEN 2
                WHEN 'moderate_monitor' THEN 3
                ELSE 4
            END ASC,
            total_validations DESC,
            ps.id ASC
        LIMIT 6
    )
    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'id', rel.id,
                'slug', rel.canonical_slug,
                'drug_a_name_es', rel.drug_a_name_es,
                'drug_a_monograph_status', rel.drug_a_monograph_status,
                'target_type', rel.target_type,
                'target_name_es', rel.target_name_es,
                'target_monograph_status', rel.target_monograph_status,
                'severity_tier', rel.severity_tier,
                'total_validations', rel.total_validations
            )
        ),
        '[]'::jsonb
    )
    INTO v_related
    FROM related rel;

    RETURN jsonb_build_object(
        'canonical_slug', v_canonical_slug,
        'has_curated_pt_translation', false,
        'interaction', v_interaction,
        'consensus', v_summary || jsonb_build_object(
            'featured_count', jsonb_array_length(v_featured),
            'featured_slots_remaining', GREATEST(0, v_top_limit - jsonb_array_length(v_featured))
        ),
        'featured_validators', v_featured,
        'disagreement_notes', v_disagreements,
        'related_interactions', v_related
    );
END;
$$;

-- ----------------------------------------------------------------------------
-- 8. PUBLIC SSR RPC: DYNAMIC SITEMAP ENTRIES (NO DISPATCH GATE)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.list_public_vademecum_sitemap_entries()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    WITH published_slugs AS (
        SELECT
            i.id,
            i.updated_at,
            (
                public._vademecum_slug(da.inn_es)
                || '-y-'
                || public._vademecum_slug(COALESCE(dt.inn_es, ft.name_es, i.target_drug_id, i.target_family_id))
            ) AS base_slug,
            count(*) OVER (
                PARTITION BY (
                    public._vademecum_slug(da.inn_es)
                    || '-y-'
                    || public._vademecum_slug(COALESCE(dt.inn_es, ft.name_es, i.target_drug_id, i.target_family_id))
                )
            ) AS slug_collision_count
        FROM public.vademecum_drug_interactions i
        JOIN public.vademecum_active_ingredients da ON da.id = i.drug_a_id
        LEFT JOIN public.vademecum_active_ingredients dt ON dt.id = i.target_drug_id
        LEFT JOIN public.vademecum_drug_families ft ON ft.id = i.target_family_id
        WHERE i.publication_status = 'approved_published'
    ),
    interaction_entries AS (
        SELECT
            CASE
                WHEN ps.slug_collision_count > 1 THEN ps.base_slug || '-' || pg_catalog.lower(ps.id)
                ELSE ps.base_slug
            END AS slug,
            GREATEST(
                ps.updated_at,
                COALESCE(
                    (
                        SELECT max(v.updated_at)
                        FROM public.vademecum_interaction_validations v
                        JOIN public.doctors d ON d.id = v.doctor_id
                        WHERE v.interaction_id = ps.id
                          AND v.status = 'active'
                          AND v.abuse_flag_active IS FALSE
                          AND d.active IS TRUE
                          AND app_private.has_verified_doctor_license(d.id)
                    ),
                    ps.updated_at
                )
            ) AS lastmod
        FROM published_slugs ps
        ORDER BY slug ASC
    ),
    doctor_entries AS (
        SELECT
            d.id,
            d.care_country,
            p.first_name,
            p.last_name,
            GREATEST(
                COALESCE(d.public_profile_updated_at, d.public_profile_published_at, d.updated_at, now()),
                COALESCE(
                    (
                        SELECT max(v.updated_at)
                        FROM public.vademecum_interaction_validations v
                        JOIN public.vademecum_drug_interactions i ON i.id = v.interaction_id
                        WHERE v.doctor_id = d.id
                          AND v.status = 'active'
                          AND v.abuse_flag_active IS FALSE
                          AND i.publication_status = 'approved_published'
                    ),
                    COALESCE(d.public_profile_updated_at, d.public_profile_published_at, d.updated_at, now())
                )
            ) AS lastmod
        FROM public.doctors d
        JOIN public.profiles p ON p.user_id = d.user_id
        WHERE d.active IS TRUE
          AND d.care_country IN ('AR', 'BR')
          AND p.active IS TRUE
          AND p.deleted_at IS NULL
          AND p.role IN ('doctor', 'organization_admin', 'platform_admin', 'admin')
          AND d.public_profile_enabled IS TRUE
          AND app_private.has_verified_doctor_license(d.id)
        ORDER BY d.care_country ASC, d.id ASC
    )
    SELECT jsonb_build_object(
        'interactions', COALESCE(
            (
                SELECT jsonb_agg(
                    jsonb_build_object('slug', ie.slug, 'lastmod', ie.lastmod)
                    ORDER BY ie.slug ASC
                )
                FROM interaction_entries ie
            ),
            '[]'::jsonb
        ),
        'doctors', COALESCE(
            (
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'id', de.id,
                        'care_country', de.care_country,
                        'first_name', de.first_name,
                        'last_name', de.last_name,
                        'lastmod', de.lastmod
                    )
                    ORDER BY de.care_country ASC, de.id ASC
                )
                FROM doctor_entries de
            ),
            '[]'::jsonb
        )
    );
$$;

-- ----------------------------------------------------------------------------
-- 9. PUBLIC SSR RPC: METHODOLOGY PUBLIC VALIDATORS DIRECTORY
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.list_public_vademecum_validators(
    p_limit integer DEFAULT 100
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    WITH validator_counts AS (
        SELECT
            v.doctor_id,
            count(*)::integer AS active_validations_count,
            max(v.updated_at) AS last_validated_at
        FROM public.vademecum_interaction_validations v
        JOIN public.vademecum_drug_interactions i ON i.id = v.interaction_id
        WHERE v.status = 'active'
          AND v.abuse_flag_active IS FALSE
          AND i.publication_status = 'approved_published'
        GROUP BY v.doctor_id
    ),
    public_validators AS (
        SELECT
            d.id AS doctor_id,
            p.first_name,
            p.last_name,
            pg_catalog.btrim(pg_catalog.concat_ws(' ', NULLIF(pg_catalog.btrim(p.first_name), ''), NULLIF(pg_catalog.btrim(p.last_name), ''))) AS full_name,
            p.avatar_url,
            d.specialty,
            d.care_country,
            CASE WHEN d.care_country = 'BR' THEN NULLIF(pg_catalog.btrim(d.uf_brazil), '') END AS uf_brazil,
            CASE WHEN d.care_country = 'AR' THEN NULLIF(pg_catalog.btrim(d.enrollment_jurisdiction), '') END AS enrollment_jurisdiction,
            COALESCE(
                (
                    SELECT jsonb_agg(
                        jsonb_build_object('license_type', l.license_type, 'license_number', l.license_number)
                        ORDER BY l.license_type, l.license_number
                    )
                    FROM public.doctor_licenses l
                    WHERE l.doctor_id = d.id
                      AND l.status = 'active'
                      AND (
                          (d.care_country = 'AR' AND l.license_type IN ('MN', 'MP'))
                          OR (d.care_country = 'BR' AND l.license_type = 'CRM' AND l.cfm_validation_status = 'valid')
                      )
                ),
                '[]'::jsonb
            ) AS licenses,
            vc.active_validations_count,
            vc.last_validated_at
        FROM validator_counts vc
        JOIN public.doctors d ON d.id = vc.doctor_id
        JOIN public.profiles p ON p.user_id = d.user_id
        WHERE d.active IS TRUE
          AND d.public_profile_enabled IS TRUE
          AND d.care_country IN ('AR', 'BR')
          AND p.active IS TRUE
          AND p.deleted_at IS NULL
          AND app_private.has_verified_doctor_license(d.id)
        ORDER BY vc.active_validations_count DESC, vc.last_validated_at DESC, d.id ASC
        LIMIT LEAST(200, GREATEST(1, COALESCE(p_limit, 100)))
    )
    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'doctor_id', pv.doctor_id,
                'first_name', pv.first_name,
                'last_name', pv.last_name,
                'full_name', pv.full_name,
                'avatar_url', pv.avatar_url,
                'specialty', pv.specialty,
                'care_country', pv.care_country,
                'uf_brazil', pv.uf_brazil,
                'enrollment_jurisdiction', pv.enrollment_jurisdiction,
                'licenses', pv.licenses,
                'active_validations_count', pv.active_validations_count,
                'last_validated_at', pv.last_validated_at
            )
            ORDER BY pv.active_validations_count DESC, pv.last_validated_at DESC, pv.doctor_id ASC
        ),
        '[]'::jsonb
    )
    FROM public_validators pv;
$$;

-- ----------------------------------------------------------------------------
-- 10. LEAST-PRIVILEGE FUNCTION GRANTS (ZERO ANON EXECUTE)
-- ----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.get_vademecum_interaction_consensus(text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_vademecum_interaction_consensus(text, boolean) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.upsert_vademecum_interaction_validation(text, text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_vademecum_interaction_validation(text, text, text, integer) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_vademecum_validation_coverage() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_vademecum_validation_coverage() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_vademecum_validation_queue(text, text, boolean, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_vademecum_validation_queue(text, text, boolean, text, integer, integer) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_public_doctor_profile(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_doctor_profile(UUID) TO service_role;

REVOKE ALL ON FUNCTION public.list_public_vademecum_interactions(text, text, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_public_vademecum_interactions(text, text, text, integer, integer) TO service_role;

REVOKE ALL ON FUNCTION public.get_public_vademecum_interaction(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_vademecum_interaction(text) TO service_role;

REVOKE ALL ON FUNCTION public.list_public_vademecum_sitemap_entries() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_public_vademecum_sitemap_entries() TO service_role;

REVOKE ALL ON FUNCTION public.list_public_vademecum_validators(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_public_vademecum_validators(integer) TO service_role;

COMMIT;
