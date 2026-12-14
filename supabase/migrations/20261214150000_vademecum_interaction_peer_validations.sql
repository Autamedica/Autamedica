-- ============================================================================
-- Migration: 20261214150000_vademecum_interaction_peer_validations.sql
-- Issue: #1092 (Vademecum A — Wikipedia-style peer validation of interactions)
-- Purpose:
--   1) Configurable validation parameters (single TOP_FEATURED_VALIDATORS = 20
--      constant for visible featured validators; validation itself has no cap).
--   2) Active peer validations table (1 row per interaction_id x doctor_id),
--      strictly immediate/no central approval gate, scoped to verified doctors
--      via app_private.is_doctor_dispatch_approved(doctor_id).
--   3) Append-only immutable history and separate peer/anti-abuse events tables
--      so peers can dispute/revert/restore via quorum without overwriting
--      another doctor's signed row.
--   4) Strict RLS + REVOKE PUBLIC/anon + minimal authenticated/service_role
--      grants (zero client DELETE/TRUNCATE/TRIGGER/REFERENCES).
--   5) Five SECURITY DEFINER RPCs for validation upsert, peer/editor events,
--      consensus (numeric vs public_profile_enabled opt-in), live coverage,
--      and prioritized doctor work queue.
--
-- Strictly additive: modifies zero existing rows in vademecum_* tables.
-- ============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- ----------------------------------------------------------------------------
-- 1. CONFIGURABLE PARAMETERS (REVERSIBLE, SINGLE SOURCE OF TRUTH)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vademecum_validation_config (
    key          text PRIMARY KEY CHECK (key ~ '^[A-Z0-9_]{3,80}$'),
    value_int    integer NOT NULL CHECK (value_int >= 1),
    description  text NOT NULL CHECK (char_length(pg_catalog.btrim(description)) > 0),
    updated_at   timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.vademecum_validation_config (key, value_int, description)
VALUES
    (
        'TOP_FEATURED_VALIDATORS',
        20,
        'Configurable cap of visible featured opt-in validators per interaction page. Never closes validation for consensus.'
    ),
    (
        'PEER_REVERT_QUORUM',
        2,
        'Distinct verified peer doctors required to revert an active validation via peer consensus.'
    ),
    (
        'PEER_RESTORE_QUORUM',
        2,
        'Distinct verified peer doctors required to restore a peer-reverted validation.'
    ),
    (
        'BURST_WINDOW_SECONDS',
        60,
        'Sliding window in seconds used to detect implausible validation bursts by a single doctor.'
    ),
    (
        'BURST_THRESHOLD_COUNT',
        5,
        'Number of create/update validations within BURST_WINDOW_SECONDS that raises an automatic abuse flag.'
    ),
    (
        'MIN_PLAUSIBLE_REVIEW_MS',
        2500,
        'Minimum plausible review duration in milliseconds before rapid consecutive submissions trigger an abuse signal.'
    )
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.get_vademecum_validation_config_int(
    p_key      text,
    p_default  integer
)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT COALESCE(
        (SELECT c.value_int FROM public.vademecum_validation_config c WHERE c.key = p_key),
        p_default
    );
$$;

CREATE OR REPLACE FUNCTION public.get_vademecum_top_featured_limit()
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT public.get_vademecum_validation_config_int('TOP_FEATURED_VALIDATORS', 20);
$$;

-- ----------------------------------------------------------------------------
-- 2. VERIFIED DOCTOR IDENTITY HELPER
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.current_verified_doctor_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT d.id
    FROM public.doctors d
    WHERE d.user_id = auth.uid()
      AND d.active IS TRUE
      AND app_private.is_doctor_dispatch_approved(d.id)
    ORDER BY d.created_at DESC, d.id DESC
    LIMIT 1;
$$;

-- ----------------------------------------------------------------------------
-- 3. ACTIVE VALIDATIONS TABLE (1 ROW PER INTERACTION x DOCTOR, NO APPROVAL GATE)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vademecum_interaction_validations (
    id                            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    interaction_id                text NOT NULL REFERENCES public.vademecum_drug_interactions(id) ON DELETE RESTRICT,
    doctor_id                     uuid NOT NULL REFERENCES public.doctors(id) ON DELETE RESTRICT,
    verdict                       text NOT NULL CHECK (verdict IN ('correct', 'correct_with_nuance', 'incorrect')),
    nuance_comment                text CHECK (
                                      nuance_comment IS NULL
                                      OR (
                                          NULLIF(pg_catalog.btrim(nuance_comment), '') IS NOT NULL
                                          AND char_length(nuance_comment) <= 2000
                                      )
                                  ),
    review_duration_ms            integer CHECK (
                                      review_duration_ms IS NULL
                                      OR (review_duration_ms >= 0 AND review_duration_ms <= 3600000)
                                  ),
    seconds_since_prev_validation integer CHECK (
                                      seconds_since_prev_validation IS NULL
                                      OR seconds_since_prev_validation >= 0
                                  ),
    revision_number               integer NOT NULL DEFAULT 1 CHECK (revision_number >= 1),
    status                        text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'reverted_by_peer', 'hidden_abuse')),
    abuse_flag_active             boolean NOT NULL DEFAULT false,
    abuse_signal_reason           text CHECK (abuse_signal_reason IS NULL OR char_length(abuse_signal_reason) <= 200),
    last_moderation_event_seq     bigint NOT NULL DEFAULT 0 CHECK (last_moderation_event_seq >= 0),
    created_at                    timestamptz NOT NULL DEFAULT now(),
    updated_at                    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_vademecum_validation_interaction_doctor UNIQUE (interaction_id, doctor_id)
);

CREATE INDEX IF NOT EXISTS idx_vademecum_val_interaction_active
    ON public.vademecum_interaction_validations (interaction_id, created_at ASC)
    WHERE status = 'active' AND abuse_flag_active = false;

CREATE INDEX IF NOT EXISTS idx_vademecum_val_doctor_updated
    ON public.vademecum_interaction_validations (doctor_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_vademecum_val_abuse
    ON public.vademecum_interaction_validations (doctor_id, created_at DESC)
    WHERE abuse_flag_active = true;

CREATE OR REPLACE FUNCTION public.guard_vademecum_validation_direct_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_via_rpc boolean := COALESCE(pg_catalog.current_setting('autamedica.vademecum_peer_rpc', true), '') = 'on';
BEGIN
    IF NEW.interaction_id IS DISTINCT FROM OLD.interaction_id
       OR NEW.doctor_id IS DISTINCT FROM OLD.doctor_id
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'immutable_validation_identity' USING ERRCODE = '42501';
    END IF;

    IF NOT v_via_rpc AND COALESCE(auth.role(), '') <> 'service_role' THEN
        IF OLD.status <> 'active' OR OLD.abuse_flag_active IS TRUE THEN
            RAISE EXCEPTION 'validation_locked_pending_peer_review' USING ERRCODE = '42501';
        END IF;

        IF NEW.status IS DISTINCT FROM OLD.status
           OR NEW.abuse_flag_active IS DISTINCT FROM OLD.abuse_flag_active
           OR NEW.abuse_signal_reason IS DISTINCT FROM OLD.abuse_signal_reason
           OR NEW.last_moderation_event_seq IS DISTINCT FROM OLD.last_moderation_event_seq THEN
            RAISE EXCEPTION 'moderation_fields_require_peer_event_rpc' USING ERRCODE = '42501';
        END IF;

        NEW.revision_number := OLD.revision_number + 1;
        NEW.updated_at := pg_catalog.clock_timestamp();
    END IF;

    NEW.nuance_comment := NULLIF(pg_catalog.btrim(NEW.nuance_comment), '');
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_vademecum_validation_direct_update
    ON public.vademecum_interaction_validations;
CREATE TRIGGER trg_guard_vademecum_validation_direct_update
    BEFORE UPDATE ON public.vademecum_interaction_validations
    FOR EACH ROW EXECUTE FUNCTION public.guard_vademecum_validation_direct_update();

-- ----------------------------------------------------------------------------
-- 4. APPEND-ONLY IMMUTABLE VALIDATION HISTORY
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vademecum_interaction_validation_history (
    id                            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    history_seq                   bigint GENERATED ALWAYS AS IDENTITY,
    validation_id                 uuid NOT NULL REFERENCES public.vademecum_interaction_validations(id) ON DELETE RESTRICT,
    interaction_id                text NOT NULL REFERENCES public.vademecum_drug_interactions(id) ON DELETE RESTRICT,
    doctor_id                     uuid NOT NULL REFERENCES public.doctors(id) ON DELETE RESTRICT,
    actor_doctor_id               uuid REFERENCES public.doctors(id) ON DELETE RESTRICT,
    actor_user_id                 uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    action                        text NOT NULL CHECK (action IN (
                                      'created',
                                      'updated',
                                      'peer_disputed',
                                      'peer_reverted',
                                      'peer_restored',
                                      'abuse_flagged',
                                      'abuse_cleared',
                                      'editor_reverted',
                                      'editor_restored'
                                  )),
    previous_verdict              text CHECK (previous_verdict IS NULL OR previous_verdict IN ('correct', 'correct_with_nuance', 'incorrect')),
    new_verdict                   text CHECK (new_verdict IS NULL OR new_verdict IN ('correct', 'correct_with_nuance', 'incorrect')),
    previous_nuance_comment       text,
    new_nuance_comment            text,
    reason                        text CHECK (reason IS NULL OR char_length(reason) <= 2000),
    review_duration_ms            integer,
    seconds_since_prev_validation integer,
    revision_number               integer NOT NULL CHECK (revision_number >= 1),
    created_at                    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vademecum_val_history_interaction
    ON public.vademecum_interaction_validation_history (interaction_id, history_seq DESC);

CREATE INDEX IF NOT EXISTS idx_vademecum_val_history_validation
    ON public.vademecum_interaction_validation_history (validation_id, history_seq DESC);

CREATE INDEX IF NOT EXISTS idx_vademecum_val_history_doctor
    ON public.vademecum_interaction_validation_history (doctor_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_vademecum_val_history_immutable
    ON public.vademecum_interaction_validation_history;
CREATE TRIGGER trg_vademecum_val_history_immutable
    BEFORE UPDATE OR DELETE ON public.vademecum_interaction_validation_history
    FOR EACH ROW EXECUTE FUNCTION public.prevent_vademecum_audit_mutation();

-- ----------------------------------------------------------------------------
-- 5. APPEND-ONLY SEPARATE PEER & ANTI-ABUSE EVENTS TABLE
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vademecum_validation_peer_events (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    event_seq       bigint GENERATED ALWAYS AS IDENTITY,
    validation_id   uuid NOT NULL REFERENCES public.vademecum_interaction_validations(id) ON DELETE RESTRICT,
    interaction_id  text NOT NULL REFERENCES public.vademecum_drug_interactions(id) ON DELETE RESTRICT,
    actor_doctor_id uuid REFERENCES public.doctors(id) ON DELETE RESTRICT,
    actor_user_id   uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    event_type      text NOT NULL CHECK (event_type IN (
                        'peer_dispute',
                        'peer_revert',
                        'peer_restore',
                        'auto_abuse_burst',
                        'abuse_flag',
                        'abuse_clear',
                        'editor_revert',
                        'editor_restore'
                    )),
    reason          text NOT NULL CHECK (char_length(pg_catalog.btrim(reason)) >= 10 AND char_length(reason) <= 2000),
    metadata        jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vademecum_peer_events_validation
    ON public.vademecum_validation_peer_events (validation_id, event_seq DESC);

CREATE INDEX IF NOT EXISTS idx_vademecum_peer_events_interaction
    ON public.vademecum_validation_peer_events (interaction_id, event_seq DESC);

DROP TRIGGER IF EXISTS trg_vademecum_peer_events_immutable
    ON public.vademecum_validation_peer_events;
CREATE TRIGGER trg_vademecum_peer_events_immutable
    BEFORE UPDATE OR DELETE ON public.vademecum_validation_peer_events
    FOR EACH ROW EXECUTE FUNCTION public.prevent_vademecum_audit_mutation();

-- ----------------------------------------------------------------------------
-- 6. RLS & LEAST-PRIVILEGE GRANTS (ZERO ANON ACCESS)
-- ----------------------------------------------------------------------------
ALTER TABLE public.vademecum_validation_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vademecum_interaction_validations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vademecum_interaction_validation_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vademecum_validation_peer_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.vademecum_validation_config FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.vademecum_interaction_validations FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.vademecum_interaction_validation_history FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.vademecum_validation_peer_events FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.vademecum_validation_config TO authenticated;
GRANT ALL ON TABLE public.vademecum_validation_config TO service_role;

GRANT SELECT, INSERT, UPDATE ON TABLE public.vademecum_interaction_validations TO authenticated;
GRANT ALL ON TABLE public.vademecum_interaction_validations TO service_role;

GRANT SELECT ON TABLE public.vademecum_interaction_validation_history TO authenticated;
GRANT ALL ON TABLE public.vademecum_interaction_validation_history TO service_role;

GRANT SELECT ON TABLE public.vademecum_validation_peer_events TO authenticated;
GRANT ALL ON TABLE public.vademecum_validation_peer_events TO service_role;

DROP POLICY IF EXISTS "vademecum_validation_config_select_auth" ON public.vademecum_validation_config;
CREATE POLICY "vademecum_validation_config_select_auth"
    ON public.vademecum_validation_config
    FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS "vademecum_val_select_verified_or_admin" ON public.vademecum_interaction_validations;
CREATE POLICY "vademecum_val_select_verified_or_admin"
    ON public.vademecum_interaction_validations
    FOR SELECT
    TO authenticated
    USING (
        (SELECT app_private.current_verified_doctor_id()) IS NOT NULL
        OR (SELECT public.is_platform_or_org_admin((SELECT auth.uid())))
    );

DROP POLICY IF EXISTS "vademecum_val_insert_own_verified" ON public.vademecum_interaction_validations;
CREATE POLICY "vademecum_val_insert_own_verified"
    ON public.vademecum_interaction_validations
    FOR INSERT
    TO authenticated
    WITH CHECK (
        doctor_id = (SELECT app_private.current_verified_doctor_id())
        AND status = 'active'
        AND abuse_flag_active = false
        AND EXISTS (
            SELECT 1
            FROM public.vademecum_drug_interactions i
            WHERE i.id = interaction_id
              AND i.publication_status = 'approved_published'
        )
    );

DROP POLICY IF EXISTS "vademecum_val_update_own_verified" ON public.vademecum_interaction_validations;
CREATE POLICY "vademecum_val_update_own_verified"
    ON public.vademecum_interaction_validations
    FOR UPDATE
    TO authenticated
    USING (doctor_id = (SELECT app_private.current_verified_doctor_id()))
    WITH CHECK (doctor_id = (SELECT app_private.current_verified_doctor_id()));

DROP POLICY IF EXISTS "vademecum_val_history_select_verified_or_admin" ON public.vademecum_interaction_validation_history;
CREATE POLICY "vademecum_val_history_select_verified_or_admin"
    ON public.vademecum_interaction_validation_history
    FOR SELECT
    TO authenticated
    USING (
        (SELECT app_private.current_verified_doctor_id()) IS NOT NULL
        OR (SELECT public.is_platform_or_org_admin((SELECT auth.uid())))
    );

DROP POLICY IF EXISTS "vademecum_peer_events_select_verified_or_admin" ON public.vademecum_validation_peer_events;
CREATE POLICY "vademecum_peer_events_select_verified_or_admin"
    ON public.vademecum_validation_peer_events
    FOR SELECT
    TO authenticated
    USING (
        (SELECT app_private.current_verified_doctor_id()) IS NOT NULL
        OR (SELECT public.is_platform_or_org_admin((SELECT auth.uid())))
    );

-- ----------------------------------------------------------------------------
-- 7. RPC 1: CONSENSUS (SEPARATES GLOBAL COUNT FROM OPT-IN PUBLIC ATTRIBUTION)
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
      AND app_private.is_doctor_dispatch_approved(d.id);

    -- Featured ordering never rewards fastest click:
    --   1) validations with clinical nuance/comment first
    --   2) sustained active non-abuse validation activity across vademecum
    --   3) deterministic earliest valid timestamp, then doctor_id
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
                          OR (d.care_country NOT IN ('AR', 'BR'))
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
          AND p.active IS TRUE
          AND p.deleted_at IS NULL
          AND app_private.is_doctor_dispatch_approved(d.id)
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
-- 8. RPC 2: UPSERT OWN VALIDATION (IMMEDIATE, APPEND-ONLY HISTORY, ANTI-ABUSE)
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

    -- Lock any existing row for this doctor + interaction.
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

    -- Measure elapsed time since this doctor's previous create/update submission.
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
-- 9. RPC 3: SEPARATE PEER DISPUTE/REVERT/RESTORE & EDITOR ABUSE INTERVENTION
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_vademecum_validation_peer_event(
    p_validation_id  uuid,
    p_event_type     text,
    p_reason         text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_event_type text := NULLIF(pg_catalog.btrim(COALESCE(p_event_type, '')), '');
    v_reason text := NULLIF(pg_catalog.btrim(COALESCE(p_reason, '')), '');
    v_caller_doctor_id uuid := app_private.current_verified_doctor_id();
    v_user_id uuid := auth.uid();
    v_is_admin boolean := COALESCE(public.is_platform_or_org_admin(v_user_id), false);
    v_now timestamptz := pg_catalog.clock_timestamp();
    v_val public.vademecum_interaction_validations%ROWTYPE;
    v_event_seq bigint;
    v_event_id uuid;
    v_distinct_quorum integer := 0;
    v_required_quorum integer := 0;
    v_new_status text;
    v_new_abuse boolean;
    v_new_abuse_reason text;
    v_new_mod_seq bigint;
    v_history_action text := NULL;
    v_state_changed boolean := false;
BEGIN
    IF p_validation_id IS NULL THEN
        RAISE EXCEPTION 'validation_id_required' USING ERRCODE = '22023';
    END IF;

    IF v_event_type IS NULL OR v_event_type NOT IN (
        'peer_dispute',
        'peer_revert',
        'peer_restore',
        'abuse_flag',
        'abuse_clear',
        'editor_revert',
        'editor_restore'
    ) THEN
        RAISE EXCEPTION 'invalid_peer_event_type' USING ERRCODE = '22023';
    END IF;

    IF v_reason IS NULL OR char_length(v_reason) < 10 OR char_length(v_reason) > 2000 THEN
        RAISE EXCEPTION 'peer_event_reason_invalid_length' USING ERRCODE = '22023';
    END IF;

    SELECT *
    INTO v_val
    FROM public.vademecum_interaction_validations v
    WHERE v.id = p_validation_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'validation_not_found' USING ERRCODE = 'P0002';
    END IF;

    IF v_event_type IN ('editor_revert', 'editor_restore', 'abuse_clear') THEN
        IF NOT v_is_admin THEN
            RAISE EXCEPTION 'admin_editor_role_required' USING ERRCODE = '42501';
        END IF;
    ELSE
        IF v_caller_doctor_id IS NULL THEN
            RAISE EXCEPTION 'doctor_verification_required' USING ERRCODE = '42501';
        END IF;
        IF v_caller_doctor_id = v_val.doctor_id THEN
            RAISE EXCEPTION 'cannot_moderate_own_validation' USING ERRCODE = '42501';
        END IF;
    END IF;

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
        v_val.id,
        v_val.interaction_id,
        v_caller_doctor_id,
        v_user_id,
        v_event_type,
        v_reason,
        jsonb_build_object('previous_status', v_val.status, 'previous_abuse_flag', v_val.abuse_flag_active),
        v_now
    )
    RETURNING id, event_seq INTO v_event_id, v_event_seq;

    v_new_status := v_val.status;
    v_new_abuse := v_val.abuse_flag_active;
    v_new_abuse_reason := v_val.abuse_signal_reason;
    v_new_mod_seq := v_val.last_moderation_event_seq;

    IF v_event_type = 'peer_dispute' THEN
        v_history_action := 'peer_disputed';

    ELSIF v_event_type = 'abuse_flag' THEN
        v_new_abuse := true;
        v_new_abuse_reason := 'peer_flagged_abuse';
        v_history_action := 'abuse_flagged';
        v_state_changed := true;

    ELSIF v_event_type = 'abuse_clear' THEN
        v_new_abuse := false;
        v_new_abuse_reason := NULL;
        v_history_action := 'abuse_cleared';
        v_state_changed := true;

    ELSIF v_event_type = 'peer_revert' THEN
        v_required_quorum := public.get_vademecum_validation_config_int('PEER_REVERT_QUORUM', 2);
        SELECT count(DISTINCT e.actor_doctor_id)::integer
        INTO v_distinct_quorum
        FROM public.vademecum_validation_peer_events e
        WHERE e.validation_id = v_val.id
          AND e.event_type = 'peer_revert'
          AND e.actor_doctor_id IS NOT NULL
          AND e.actor_doctor_id <> v_val.doctor_id
          AND e.event_seq > v_val.last_moderation_event_seq;

        IF v_val.status = 'active' AND v_distinct_quorum >= v_required_quorum THEN
            v_new_status := 'reverted_by_peer';
            v_new_mod_seq := v_event_seq;
            v_history_action := 'peer_reverted';
            v_state_changed := true;
        ELSE
            v_history_action := 'peer_disputed';
        END IF;

    ELSIF v_event_type = 'peer_restore' THEN
        v_required_quorum := public.get_vademecum_validation_config_int('PEER_RESTORE_QUORUM', 2);
        SELECT count(DISTINCT e.actor_doctor_id)::integer
        INTO v_distinct_quorum
        FROM public.vademecum_validation_peer_events e
        WHERE e.validation_id = v_val.id
          AND e.event_type = 'peer_restore'
          AND e.actor_doctor_id IS NOT NULL
          AND e.actor_doctor_id <> v_val.doctor_id
          AND e.event_seq > v_val.last_moderation_event_seq;

        IF v_val.status = 'reverted_by_peer' AND v_distinct_quorum >= v_required_quorum THEN
            v_new_status := 'active';
            v_new_mod_seq := v_event_seq;
            v_history_action := 'peer_restored';
            v_state_changed := true;
        ELSE
            v_history_action := 'peer_disputed';
        END IF;

    ELSIF v_event_type = 'editor_revert' THEN
        v_new_status := 'hidden_abuse';
        v_new_abuse := true;
        v_new_abuse_reason := 'editor_reverted';
        v_new_mod_seq := v_event_seq;
        v_history_action := 'editor_reverted';
        v_state_changed := true;

    ELSIF v_event_type = 'editor_restore' THEN
        v_new_status := 'active';
        v_new_abuse := false;
        v_new_abuse_reason := NULL;
        v_new_mod_seq := v_event_seq;
        v_history_action := 'editor_restored';
        v_state_changed := true;
    END IF;

    IF v_state_changed THEN
        PERFORM pg_catalog.set_config('autamedica.vademecum_peer_rpc', 'on', true);
        UPDATE public.vademecum_interaction_validations v
        SET status = v_new_status,
            abuse_flag_active = v_new_abuse,
            abuse_signal_reason = v_new_abuse_reason,
            last_moderation_event_seq = v_new_mod_seq,
            updated_at = v_now
        WHERE v.id = v_val.id;
        PERFORM pg_catalog.set_config('autamedica.vademecum_peer_rpc', 'off', true);
    END IF;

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
        revision_number,
        created_at
    )
    VALUES (
        v_val.id,
        v_val.interaction_id,
        v_val.doctor_id,
        v_caller_doctor_id,
        v_user_id,
        v_history_action,
        v_val.verdict,
        v_val.verdict,
        v_reason,
        v_val.revision_number,
        v_now
    );

    RETURN jsonb_build_object(
        'event_id', v_event_id,
        'validation_id', v_val.id,
        'interaction_id', v_val.interaction_id,
        'event_type', v_event_type,
        'history_action', v_history_action,
        'state_changed', v_state_changed,
        'status', v_new_status,
        'abuse_flag_active', v_new_abuse,
        'quorum_count', v_distinct_quorum,
        'quorum_required', v_required_quorum
    );
END;
$$;

-- ----------------------------------------------------------------------------
-- 10. RPC 4: LIVE VADEMECUM VALIDATION COVERAGE (NO HARDCODED TOTALS)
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
          AND app_private.is_doctor_dispatch_approved(d.id)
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

-- ----------------------------------------------------------------------------
-- 11. RPC 5: PRIORITIZED VERIFIED-DOCTOR VALIDATION WORK QUEUE
-- ----------------------------------------------------------------------------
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
                count(*) FILTER (WHERE d.public_profile_enabled IS TRUE AND p.active IS TRUE AND p.deleted_at IS NULL)::integer AS featured_count_raw,
                LEAST(v_top_limit, count(*) FILTER (WHERE d.public_profile_enabled IS TRUE AND p.active IS TRUE AND p.deleted_at IS NULL)::integer) AS featured_count,
                max(v.updated_at) AS last_validated_at
            FROM public.vademecum_interaction_validations v
            JOIN public.doctors d ON d.id = v.doctor_id
            JOIN public.profiles p ON p.user_id = d.user_id
            WHERE v.interaction_id = i.id
              AND v.status = 'active'
              AND v.abuse_flag_active IS FALSE
              AND d.active IS TRUE
              AND app_private.is_doctor_dispatch_approved(d.id)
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
-- 12. FUNCTION PRIVILEGES (ZERO PUBLIC / ANON EXECUTE)
-- ----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.guard_vademecum_validation_direct_update() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.get_vademecum_validation_config_int(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_vademecum_validation_config_int(text, integer) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_vademecum_top_featured_limit() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_vademecum_top_featured_limit() TO authenticated, service_role;

REVOKE ALL ON FUNCTION app_private.current_verified_doctor_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app_private.current_verified_doctor_id() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_vademecum_interaction_consensus(text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_vademecum_interaction_consensus(text, boolean) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.upsert_vademecum_interaction_validation(text, text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_vademecum_interaction_validation(text, text, text, integer) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.record_vademecum_validation_peer_event(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_vademecum_validation_peer_event(uuid, text, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_vademecum_validation_coverage() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_vademecum_validation_coverage() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_vademecum_validation_queue(text, text, boolean, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_vademecum_validation_queue(text, text, boolean, text, integer, integer) TO authenticated, service_role;

COMMIT;
