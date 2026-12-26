-- ============================================================================
-- Migration: 20261226162700_vademecum_explicit_public_profile_opt_out.sql
-- Ref: #1327
-- Purpose:
--   1) Add explicit physician opt-out columns on public.doctors
--      (`public_profile_opt_out`, `public_profile_opt_out_at`) so opt-out is
--      distinguishable from administrative, system, or profile metadata edits
--      (`public_profile_updated_at`, `public_profile_updated_by`,
--      `public_profile_published_at`).
--   2) Update `public.audit_doctor_public_profile_visibility()` trigger so:
--      - Physician-initiated TRUE -> FALSE transitions record explicit opt-out.
--      - Explicit `public_profile_opt_out = TRUE` forces `public_profile_enabled = FALSE`.
--      - Turning `public_profile_enabled = TRUE` clears any prior opt-out.
--      - Administrative/system disables (actor <> doctor.user_id) do NOT infer
--        physician opt-out unless `public_profile_opt_out = TRUE` is explicitly set.
--   3) Update `public.upsert_vademecum_interaction_validation(...)` to auto-enable
--      `public_profile_enabled` on validation unless `public_profile_opt_out IS TRUE`
--      (removing the broken inferred-opt-out check on updated_at/updated_by/published_at).
--   4) Provide idempotent service_role-only repair helper
--      `app_private.backfill_vademecum_validator_public_profiles()` and execute it
--      to safely enable existing verified non-QA validators without explicit opt-out,
--      while preserving any verifiable post-validation physician opt-out in audit_logs.
--
-- DO NOT APPLY TO PRODUCTION WITHOUT EXPLICIT APPROVAL FROM EDUARDO.
-- ============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- ----------------------------------------------------------------------------
-- 1. EXPLICIT PHYSICIAN OPT-OUT COLUMNS ON public.doctors
-- ----------------------------------------------------------------------------
ALTER TABLE public.doctors
  ADD COLUMN IF NOT EXISTS public_profile_opt_out BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS public_profile_opt_out_at TIMESTAMPTZ;

ALTER TABLE public.doctors
  DROP CONSTRAINT IF EXISTS doctors_public_profile_opt_out_exclusive;
ALTER TABLE public.doctors
  ADD CONSTRAINT doctors_public_profile_opt_out_exclusive
  CHECK (NOT (public_profile_enabled IS TRUE AND public_profile_opt_out IS TRUE));

COMMENT ON COLUMN public.doctors.public_profile_opt_out IS
  'Explicit physician opt-out from automatic public profile activation on vademecum validation. Distinct from administrative, system, or profile metadata updates.';
COMMENT ON COLUMN public.doctors.public_profile_opt_out_at IS
  'Timestamp of the most recent explicit physician opt-out from public profile visibility.';

-- ----------------------------------------------------------------------------
-- 2. VISIBILITY & OPT-OUT AUDIT TRIGGER
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.audit_doctor_public_profile_visibility()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor uuid := CASE
    WHEN NEW.public_profile_updated_by IS DISTINCT FROM OLD.public_profile_updated_by
      AND NEW.public_profile_updated_by IS NOT NULL
      THEN NEW.public_profile_updated_by
    ELSE COALESCE(auth.uid(), NEW.public_profile_updated_by)
  END;
  v_now timestamptz := now();
  v_enabled_changed boolean := NEW.public_profile_enabled IS DISTINCT FROM OLD.public_profile_enabled;
  v_opt_out_changed boolean := NEW.public_profile_opt_out IS DISTINCT FROM OLD.public_profile_opt_out;
BEGIN
  -- 1) Explicit opt-out flag transitions
  IF v_opt_out_changed THEN
    IF NEW.public_profile_opt_out IS TRUE THEN
      NEW.public_profile_enabled := FALSE;
      NEW.public_profile_opt_out_at := COALESCE(NEW.public_profile_opt_out_at, v_now);
    ELSE
      NEW.public_profile_opt_out_at := NULL;
    END IF;
    v_enabled_changed := NEW.public_profile_enabled IS DISTINCT FROM OLD.public_profile_enabled;
  END IF;

  -- 2) Visibility flag transitions
  IF v_enabled_changed THEN
    IF NEW.public_profile_enabled IS TRUE THEN
      -- Re-enabling public visibility clears any prior explicit opt-out.
      NEW.public_profile_opt_out := FALSE;
      NEW.public_profile_opt_out_at := NULL;
      NEW.public_profile_published_at := v_now;
    ELSIF OLD.public_profile_enabled IS TRUE
          AND NEW.public_profile_enabled IS FALSE
          AND NOT v_opt_out_changed
          AND v_actor IS NOT NULL
          AND v_actor = NEW.user_id THEN
      -- Physician-initiated transition TRUE -> FALSE records explicit opt-out.
      -- Administrative/system disables (actor <> NEW.user_id) do NOT infer opt-out.
      NEW.public_profile_opt_out := TRUE;
      NEW.public_profile_opt_out_at := COALESCE(NEW.public_profile_opt_out_at, v_now);
    END IF;
  END IF;

  -- 3) Record timestamps and immutable audit log entry on visibility or opt-out change
  v_opt_out_changed := NEW.public_profile_opt_out IS DISTINCT FROM OLD.public_profile_opt_out;
  IF v_enabled_changed OR v_opt_out_changed THEN
    NEW.public_profile_updated_at := v_now;
    NEW.public_profile_updated_by := v_actor;

    INSERT INTO public.audit_logs(user_id, action, resource_type, resource_id, metadata)
    VALUES (
      NEW.public_profile_updated_by,
      'doctor_public_profile_visibility_changed',
      'doctors',
      NEW.id,
      jsonb_build_object(
        'previous_enabled', OLD.public_profile_enabled,
        'enabled', NEW.public_profile_enabled,
        'previous_opt_out', OLD.public_profile_opt_out,
        'opt_out', NEW.public_profile_opt_out,
        'opt_out_at', NEW.public_profile_opt_out_at,
        'published_at', NEW.public_profile_published_at,
        'changed_at', v_now
      )
    );
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.audit_doctor_public_profile_visibility()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.audit_doctor_public_profile_visibility()
  TO service_role;

DROP TRIGGER IF EXISTS trg_audit_doctor_public_profile_visibility ON public.doctors;
CREATE TRIGGER trg_audit_doctor_public_profile_visibility
  BEFORE UPDATE OF public_profile_enabled, public_profile_opt_out ON public.doctors
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_doctor_public_profile_visibility();

-- ----------------------------------------------------------------------------
-- 3. UPSERT VALIDATION RPC: AUTO-ENABLE UNLESS EXPLICIT public_profile_opt_out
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
        -- physician recorded an explicit opt-out (public_profile_opt_out = TRUE).
        -- Prior administrative, system, or profile metadata updates
        -- (public_profile_updated_at / updated_by / published_at) do NOT block it.
        UPDATE public.doctors d
        SET public_profile_enabled = TRUE,
            public_profile_updated_by = COALESCE(v_user_id, d.user_id)
        WHERE d.id = v_doctor_id
          AND d.public_profile_enabled IS FALSE
          AND d.public_profile_opt_out IS FALSE;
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

REVOKE ALL ON FUNCTION public.upsert_vademecum_interaction_validation(text, text, text, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_vademecum_interaction_validation(text, text, text, integer)
  TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. IDEMPOTENT SAFE BACKFILL FOR EXISTING VERIFIED VALIDATORS WITHOUT OPT-OUT
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.backfill_vademecum_validator_public_profiles()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_repaired integer := 0;
BEGIN
  -- Step 1: Preserve any verifiable post-validation physician self-disable
  -- recorded in audit_logs (doctor turned TRUE -> FALSE AFTER their first
  -- vademecum validation, with no subsequent re-enable). Pre-validation or
  -- administrative/profile metadata updates are intentionally NOT treated
  -- as explicit opt-out.
  UPDATE public.doctors d
  SET public_profile_opt_out = TRUE,
      public_profile_opt_out_at = COALESCE(d.public_profile_opt_out_at, opt.opt_out_at),
      public_profile_updated_by = d.user_id
  FROM (
    SELECT
      al.resource_id AS doctor_id,
      max(al.created_at) AS opt_out_at
    FROM public.audit_logs al
    JOIN public.doctors d2 ON d2.id = al.resource_id
    WHERE al.resource_type = 'doctors'
      AND al.action = 'doctor_public_profile_visibility_changed'
      AND al.user_id = d2.user_id
      AND d2.public_profile_enabled IS FALSE
      AND d2.public_profile_opt_out IS FALSE
      AND al.metadata ->> 'previous_enabled' = 'true'
      AND al.metadata ->> 'enabled' = 'false'
      AND al.created_at >= (
        SELECT min(v.created_at)
        FROM public.vademecum_interaction_validations v
        WHERE v.doctor_id = d2.id
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.audit_logs al_later
        WHERE al_later.resource_type = 'doctors'
          AND al_later.resource_id = d2.id
          AND al_later.action = 'doctor_public_profile_visibility_changed'
          AND al_later.metadata ->> 'enabled' = 'true'
          AND al_later.created_at > al.created_at
      )
    GROUP BY al.resource_id
  ) opt
  WHERE d.id = opt.doctor_id
    AND d.public_profile_enabled IS FALSE
    AND d.public_profile_opt_out IS FALSE;

  -- Step 2: Enable public_profile_enabled for existing active, verified,
  -- non-QA validators who have active non-abuse validations on published
  -- interactions and NO explicit opt-out.
  UPDATE public.doctors d
  SET public_profile_enabled = TRUE,
      public_profile_updated_by = d.user_id
  WHERE d.active IS TRUE
    AND d.public_profile_enabled IS FALSE
    AND d.public_profile_opt_out IS FALSE
    AND d.care_country IN ('AR', 'BR')
    AND app_private.has_verified_doctor_license(d.id)
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.user_id = d.user_id
        AND p.active IS TRUE
        AND p.deleted_at IS NULL
        AND COALESCE(p.is_qa, FALSE) IS FALSE
    )
    AND EXISTS (
      SELECT 1
      FROM public.vademecum_interaction_validations v
      JOIN public.vademecum_drug_interactions i ON i.id = v.interaction_id
      WHERE v.doctor_id = d.id
        AND v.status = 'active'
        AND v.abuse_flag_active IS FALSE
        AND i.publication_status = 'approved_published'
    );

  GET DIAGNOSTICS v_repaired = ROW_COUNT;
  RETURN v_repaired;
END;
$$;

REVOKE ALL ON FUNCTION app_private.backfill_vademecum_validator_public_profiles()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.backfill_vademecum_validator_public_profiles()
  TO service_role;

SELECT app_private.backfill_vademecum_validator_public_profiles();

COMMIT;
