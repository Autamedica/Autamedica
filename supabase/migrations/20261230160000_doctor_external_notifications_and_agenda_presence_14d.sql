-- Ref #1429: Doctor external paid-appointment notifications (T0, T-pre 2h/15m, T-room),
-- non-PII per-channel delivery log, and 14-day recent-presence agenda signals.
-- Additive migration: safe to deploy before activating external delivery or pause gates.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Explicit agenda reconfirmation timestamp on doctor_presence
-- ---------------------------------------------------------------------------
ALTER TABLE public.doctor_presence
  ADD COLUMN IF NOT EXISTS agenda_reconfirmed_at timestamptz;

COMMENT ON COLUMN public.doctor_presence.agenda_reconfirmed_at IS
  'Latest explicit 1-click agenda availability reconfirmation timestamp (#1429).';

-- ---------------------------------------------------------------------------
-- 2. Canonical 14-day agenda recent-activity helpers (app_private, service-only)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.get_doctor_agenda_last_activity(p_doctor_id uuid)
RETURNS timestamptz
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $fn$
  SELECT NULLIF(
    GREATEST(
      COALESCE((SELECT dp.last_seen_at FROM public.doctor_presence dp WHERE dp.doctor_id = p_doctor_id), '-infinity'::timestamptz),
      COALESCE((SELECT dp.agenda_reconfirmed_at FROM public.doctor_presence dp WHERE dp.doctor_id = p_doctor_id), '-infinity'::timestamptz),
      COALESCE((SELECT dds.last_heartbeat_at FROM public.doctor_duty_status dds WHERE dds.doctor_id = p_doctor_id), '-infinity'::timestamptz),
      COALESCE((
        SELECT MAX(COALESCE(da.updated_at, da.created_at))
        FROM public.doctor_availability da
        WHERE da.doctor_id = p_doctor_id
          AND da.is_active IS TRUE
      ), '-infinity'::timestamptz)
    ),
    '-infinity'::timestamptz
  );
$fn$;

REVOKE ALL ON FUNCTION app_private.get_doctor_agenda_last_activity(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.get_doctor_agenda_last_activity(uuid) TO service_role;

CREATE OR REPLACE FUNCTION app_private.is_doctor_agenda_recently_active(
  p_doctor_id uuid,
  p_window interval DEFAULT interval '14 days'
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $fn$
  SELECT COALESCE(
    app_private.get_doctor_agenda_last_activity(p_doctor_id) >= pg_catalog.now() - p_window,
    false
  );
$fn$;

REVOKE ALL ON FUNCTION app_private.is_doctor_agenda_recently_active(uuid, interval) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.is_doctor_agenda_recently_active(uuid, interval) TO service_role;

-- ---------------------------------------------------------------------------
-- 3. Enrich app_private.patient_doctor_directory() with 14d presence metadata
--    compatible with Android #1500 (`filterDoctorsByRecentPresencePolicy`) and Web.
--    Preserves all existing columns/rows for ranking and country isolation contracts.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.patient_doctor_directory()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  WITH base AS (
    SELECT d.*, p.first_name, p.last_name, p.avatar_url, p.sss_validation_status,
           COALESCE(m.completed_consultations, 0) AS completed_consultations,
           COALESCE(m.overall_score, 0) AS base_overall_score,
           dp.last_seen_at AS presence_last_seen_at,
           app_private.get_doctor_agenda_last_activity(d.id) AS agenda_last_activity_at
    FROM public.doctors d
    JOIN public.profiles p ON p.user_id = d.user_id
    LEFT JOIN public.doctor_ranking_metrics m ON m.doctor_id = d.id
    LEFT JOIN public.doctor_presence dp ON dp.doctor_id = d.id
    WHERE auth.uid() IS NOT NULL AND d.active IS TRUE
      AND d.care_country = app_private.viewer_care_country()
      AND app_private.is_doctor_dispatch_approved(d.id)
  ),
  boost AS (
    SELECT (elem->>'doctor_id')::uuid AS doctor_id,
           COALESCE((elem->>'active_validations_count')::integer, 0) AS active_validations_count,
           COALESCE((elem->>'visibility_boost')::numeric, 0) AS visibility_boost
    FROM pg_catalog.jsonb_array_elements(
      public.list_doctors_vademecum_visibility_boost(
        (SELECT COALESCE(pg_catalog.array_agg(id), '{}'::uuid[]) FROM base)
      )
    ) AS elem
  ),
  enriched AS (
    SELECT b.*,
           COALESCE(v.active_validations_count, 0) AS vademecum_validations_count,
           COALESCE(v.visibility_boost, 0) AS vademecum_visibility_boost,
           pg_catalog.round(
             LEAST(100::numeric, b.base_overall_score + COALESCE(v.visibility_boost, 0)), 2
           ) AS overall_score,
           pg_catalog.row_number() OVER (
             ORDER BY b.completed_consultations DESC, b.base_overall_score DESC, b.created_at ASC
           )::integer AS rank_position,
           COALESCE(b.agenda_last_activity_at >= pg_catalog.now() - interval '14 days', false) AS has_recent_presence
    FROM base b
    LEFT JOIN boost v ON v.doctor_id = b.id
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', e.id, 'user_id', e.user_id, 'specialty', e.specialty, 'subspecialty', e.subspecialty,
    'license_number', e.license_number, 'license_type', e.license_type, 'care_country', e.care_country,
    'uf_brazil', CASE WHEN e.care_country = 'BR' THEN e.uf_brazil END,
    'enrollment_jurisdiction', CASE WHEN e.care_country = 'AR' THEN e.enrollment_jurisdiction END,
    'consultation_fee', e.consultation_fee, 'years_experience', e.years_experience,
    'bio', e.bio, 'languages', e.languages, 'active', e.active, 'created_at', e.created_at, 'updated_at', e.updated_at,
    'first_name', e.first_name, 'last_name', e.last_name, 'avatar_url', e.avatar_url,
    'sss_validation_status', CASE WHEN e.care_country = 'AR' THEN e.sss_validation_status END,
    'rank_position', e.rank_position,
    'completed_consultations', e.completed_consultations,
    'overall_score', e.overall_score,
    'base_overall_score', e.base_overall_score,
    'vademecum_validations_count', e.vademecum_validations_count,
    'vademecum_visibility_boost', e.vademecum_visibility_boost,
    'is_vademecum_validator', e.vademecum_validations_count > 0,
    'last_seen_at', e.agenda_last_activity_at,
    'presence_last_seen_at', e.presence_last_seen_at,
    'has_recent_presence', e.has_recent_presence,
    'agenda_paused', NOT e.has_recent_presence,
    'profile', jsonb_build_object(
      'user_id', e.user_id, 'first_name', e.first_name, 'last_name', e.last_name,
      'avatar_url', e.avatar_url, 'role', 'doctor',
      'sss_validation_status', CASE WHEN e.care_country = 'AR' THEN e.sss_validation_status END,
      'matricula_nacional', CASE WHEN e.care_country = 'AR' AND e.license_type = 'MN' THEN e.license_number END
    )
  ) ORDER BY e.overall_score DESC, e.completed_consultations DESC, e.created_at ASC), '[]'::jsonb)
  FROM enriched e;
$function$;

REVOKE ALL ON FUNCTION app_private.patient_doctor_directory() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app_private.patient_doctor_directory() TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Non-PII per-channel delivery log for appointment notifications (#1429)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS growth_os.appointment_notification_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id uuid NOT NULL REFERENCES public.appointments(id) ON DELETE CASCADE,
  doctor_id uuid REFERENCES public.doctors(id) ON DELETE SET NULL,
  doctor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (event_type IN (
    't0_confirmed',
    't_pre_2h',
    't_pre_15m',
    't_room_patient_waiting',
    't_plus_5_realert',
    'paused_doctor_upcoming_paid'
  )),
  channel text NOT NULL CHECK (channel IN ('email', 'fcm', 'portal')),
  dedupe_key text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN (
    'queued',
    'sent',
    'delivered',
    'failed',
    'no_token',
    'fallback_activated',
    'expired',
    'suppressed'
  )),
  provider text CHECK (provider IS NULL OR length(provider) <= 40),
  provider_message_id text CHECK (provider_message_id IS NULL OR length(provider_message_id) <= 200),
  provider_error_code text CHECK (provider_error_code IS NULL OR length(provider_error_code) <= 120),
  fallback_activated boolean NOT NULL DEFAULT false,
  fallback_for_channel text CHECK (fallback_for_channel IS NULL OR fallback_for_channel IN ('email', 'fcm')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  last_attempt_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX IF NOT EXISTS idx_appt_notif_deliveries_appointment_event
  ON growth_os.appointment_notification_deliveries (appointment_id, event_type, channel);

CREATE INDEX IF NOT EXISTS idx_appt_notif_deliveries_status_created
  ON growth_os.appointment_notification_deliveries (status, created_at DESC);

ALTER TABLE growth_os.appointment_notification_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE growth_os.appointment_notification_deliveries FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE growth_os.appointment_notification_deliveries TO service_role;

DROP POLICY IF EXISTS service_role_all_appointment_notification_deliveries
  ON growth_os.appointment_notification_deliveries;
CREATE POLICY service_role_all_appointment_notification_deliveries
  ON growth_os.appointment_notification_deliveries
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

COMMENT ON TABLE growth_os.appointment_notification_deliveries IS
  'Per-channel appointment notification delivery telemetry without PII (no emails, phones, tokens, names, or clinical content).';

-- ---------------------------------------------------------------------------
-- 5. Expand growth_os.email_jobs allowed job types for T-pre, T-room, Day-11
-- ---------------------------------------------------------------------------
ALTER TABLE growth_os.email_jobs DROP CONSTRAINT IF EXISTS email_jobs_job_type_check;
ALTER TABLE growth_os.email_jobs ADD CONSTRAINT email_jobs_job_type_check
  CHECK (job_type IN (
    'welcome',
    'anamnesis_reminder',
    'appointment_reminder',
    'newsletter',
    'doctor_new_appointment',
    'doctor_appointment_reminder_2h',
    'doctor_appointment_reminder_15m',
    'doctor_patient_waiting_room',
    'doctor_agenda_reconfirm_warning',
    'doctor_appointment_cancelled',
    'doctor_anamnesis_ready',
    'patient_appointment_cancelled',
    'patient_prescription_ready',
    'patient_medical_order_ready',
    'nurturing',
    'community_new_topic',
    'community_new_comment'
  ));

-- ---------------------------------------------------------------------------
-- 6. Upgrade doctor confirmed-appointment trigger:
--    - Respect doctor timezone / care_country (no hardcoded Buenos Aires)
--    - Direct appointment deep link (?appointmentId=<id>)
--    - Enqueue T-pre (2h and 15m) respecting late-booking rules
--    - Record non-PII delivery telemetry rows
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION growth_os.enqueue_doctor_confirmed_appointment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = growth_os, public
AS $$
DECLARE
  v_doctor_profile record;
  v_patient_profile record;
  v_timezone text;
  v_country text;
  v_locale text;
  v_start text;
  v_patient_name text;
  v_doctor_email text;
  v_deep_link text;
  v_portal_path text;
BEGIN
  IF new.doctor_id IS NULL OR new.patient_id IS NULL OR new.start_time IS NULL THEN
    RETURN new;
  END IF;

  IF new.status <> 'confirmed' THEN
    RETURN new;
  END IF;

  IF tg_op = 'UPDATE' AND coalesce(old.status, '') = 'confirmed' THEN
    RETURN new;
  END IF;

  SELECT
    pr.user_id,
    lower(pr.email) AS email,
    nullif(btrim(coalesce(pr.first_name, '')), '') AS first_name,
    coalesce(nullif(upper(btrim(coalesce(d.care_country, ''))), ''), 'AR') AS care_country,
    nullif(btrim(coalesce(d.timezone, '')), '') AS timezone
  INTO v_doctor_profile
  FROM public.doctors d
  JOIN public.profiles pr ON pr.user_id = d.user_id
  WHERE d.id = new.doctor_id
  LIMIT 1;

  IF v_doctor_profile.user_id IS NULL THEN
    RETURN new;
  END IF;

  v_country := CASE WHEN v_doctor_profile.care_country = 'BR' THEN 'BR' ELSE 'AR' END;
  v_locale := CASE WHEN v_country = 'BR' THEN 'pt' ELSE 'es' END;
  v_timezone := coalesce(
    v_doctor_profile.timezone,
    CASE WHEN v_country = 'BR' THEN 'America/Sao_Paulo' ELSE 'America/Argentina/Buenos_Aires' END
  );

  v_doctor_email := growth_os.normalize_notification_contact('email', v_doctor_profile.email);

  SELECT nullif(btrim(concat_ws(' ', pr.first_name, pr.last_name)), '') AS full_name
  INTO v_patient_profile
  FROM public.patients p
  JOIN public.profiles pr ON pr.user_id = p.user_id
  WHERE p.id = new.patient_id
  LIMIT 1;

  BEGIN
    v_start := to_char(new.start_time AT TIME ZONE v_timezone, 'DD/MM/YYYY HH24:MI');
  EXCEPTION WHEN OTHERS THEN
    v_timezone := CASE WHEN v_country = 'BR' THEN 'America/Sao_Paulo' ELSE 'America/Argentina/Buenos_Aires' END;
    v_start := to_char(new.start_time AT TIME ZONE v_timezone, 'DD/MM/YYYY HH24:MI');
  END;

  v_patient_name := coalesce(
    v_patient_profile.full_name,
    CASE WHEN v_locale = 'pt' THEN 'Um paciente' ELSE 'Un paciente' END
  );
  v_deep_link := 'https://doctor.autamedica.com/doctors/appointments?appointmentId=' || new.id::text;
  v_portal_path := '/doctors/appointments?appointmentId=' || new.id::text;

  -- T0 Email (immediate) + T-pre scheduled reminders (2h if >2h lead, 15m if >15m lead)
  IF v_doctor_email <> ''
     AND growth_os.is_notification_contact_suppressed('email', v_doctor_email) IS FALSE THEN
    INSERT INTO growth_os.email_jobs (
      job_type,
      recipient_email,
      recipient_name,
      user_id,
      appointment_id,
      dedupe_key,
      template_data
    )
    VALUES (
      'doctor_new_appointment',
      v_doctor_email,
      v_doctor_profile.first_name,
      v_doctor_profile.user_id,
      new.id,
      'doctor_new_appointment:' || new.id::text,
      jsonb_build_object(
        'appointment_id', new.id,
        'appointment_start_time', new.start_time,
        'appointment_time', v_start,
        'doctor_timezone', v_timezone,
        'country', v_country,
        'locale', v_locale,
        'patient_name', v_patient_name,
        'notification_event', 't0_confirmed',
        'action_url', v_deep_link
      )
    )
    ON CONFLICT (dedupe_key) DO NOTHING;

    INSERT INTO growth_os.appointment_notification_deliveries (
      appointment_id, doctor_id, doctor_user_id, event_type, channel, dedupe_key, status, provider
    )
    VALUES (
      new.id, new.doctor_id, v_doctor_profile.user_id, 't0_confirmed', 'email',
      new.id::text || ':t0_confirmed:email', 'queued', 'brevo'
    )
    ON CONFLICT (dedupe_key) DO NOTHING;

    -- T-pre 2h (only when booked > 2h ahead)
    IF new.start_time - interval '2 hours' > now() THEN
      INSERT INTO growth_os.email_jobs (
        job_type, recipient_email, recipient_name, user_id, appointment_id,
        dedupe_key, scheduled_for, template_data
      )
      VALUES (
        'doctor_appointment_reminder_2h',
        v_doctor_email,
        v_doctor_profile.first_name,
        v_doctor_profile.user_id,
        new.id,
        'doctor_appt_t_pre_2h:' || new.id::text,
        new.start_time - interval '2 hours',
        jsonb_build_object(
          'appointment_id', new.id,
          'appointment_start_time', new.start_time,
          'appointment_time', v_start,
          'doctor_timezone', v_timezone,
          'country', v_country,
          'locale', v_locale,
          'patient_name', v_patient_name,
          'notification_event', 't_pre_2h',
          'action_url', v_deep_link
        )
      )
      ON CONFLICT (dedupe_key) DO NOTHING;
    END IF;

    -- T-pre 15m (only when booked > 15m ahead)
    IF new.start_time - interval '15 minutes' > now() THEN
      INSERT INTO growth_os.email_jobs (
        job_type, recipient_email, recipient_name, user_id, appointment_id,
        dedupe_key, scheduled_for, template_data
      )
      VALUES (
        'doctor_appointment_reminder_15m',
        v_doctor_email,
        v_doctor_profile.first_name,
        v_doctor_profile.user_id,
        new.id,
        'doctor_appt_t_pre_15m:' || new.id::text,
        new.start_time - interval '15 minutes',
        jsonb_build_object(
          'appointment_id', new.id,
          'appointment_start_time', new.start_time,
          'appointment_time', v_start,
          'doctor_timezone', v_timezone,
          'country', v_country,
          'locale', v_locale,
          'patient_name', v_patient_name,
          'notification_event', 't_pre_15m',
          'action_url', v_deep_link
        )
      )
      ON CONFLICT (dedupe_key) DO NOTHING;
    END IF;
  END IF;

  -- Internal portal notification (also triggers trg_portal_notification_fcm_push for FCM in parallel)
  INSERT INTO public.portal_notifications (
    user_id,
    audience,
    category,
    type,
    title,
    body,
    action_url,
    action_label,
    priority,
    dedupe_key,
    context_data
  )
  VALUES (
    v_doctor_profile.user_id,
    'doctor',
    'appointment',
    'event_appointment_payment_confirmed',
    CASE WHEN v_locale = 'pt' THEN 'Consulta paga e confirmada' ELSE 'Consulta pagada y confirmada' END,
    CASE WHEN v_locale = 'pt'
      THEN v_patient_name || ' confirmou o pagamento para ' || v_start || '.'
      ELSE v_patient_name || ' confirmó el pago para ' || v_start || '.' END,
    v_portal_path,
    'Abrir turno',
    'urgent',
    'event:appointment.payment_confirmed:' || new.id::text,
    jsonb_build_object(
      'appointmentId', new.id,
      'appointment_id', new.id,
      'doctorId', new.doctor_id,
      'patientId', new.patient_id,
      'startTime', new.start_time,
      'doctorTimezone', v_timezone,
      'delivery_event_type', 't0_confirmed'
    )
  )
  ON CONFLICT (user_id, dedupe_key) DO NOTHING;

  RETURN new;
END;
$$;

REVOKE ALL ON FUNCTION growth_os.enqueue_doctor_confirmed_appointment() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION growth_os.enqueue_doctor_confirmed_appointment() TO service_role;

-- ---------------------------------------------------------------------------
-- 7. Upgrade app_private.push_portal_notification_to_fcm() for new doctor types
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.push_portal_notification_to_fcm()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $portal_push$
DECLARE
  v_context jsonb := COALESCE(NEW.context_data, '{}'::jsonb);
  v_push_type text;
  v_entity_id text;
  v_appointment_id text;
  v_delivery_event text;
  v_data jsonb;
BEGIN
  IF NULLIF(v_context->>'actor_user_id', '') = NEW.user_id::text THEN RETURN NEW; END IF;

  v_push_type := CASE NEW.type
    WHEN 'event_call_started' THEN 'CALL_STARTED'
    WHEN 'event_appointment_cancelled' THEN 'APPOINTMENT_CANCELLED'
    WHEN 'event_appointment_scheduled' THEN 'APPOINTMENT_NEW'
    WHEN 'event_appointment_payment_confirmed' THEN 'APPOINTMENT_NEW'
    WHEN 'doctor_appointment_reminder_2h' THEN 'APPOINTMENT_REMINDER'
    WHEN 'doctor_appointment_reminder_15m' THEN 'APPOINTMENT_REMINDER'
    WHEN 'doctor_patient_waiting_room' THEN 'PATIENT_CONNECTED'
    WHEN 't_plus_5_realert' THEN 'PATIENT_CONNECTED'
    WHEN 'doctor_agenda_reconfirm_warning' THEN 'GENERAL'
    WHEN 'event_consultation_report_generated' THEN 'GENERAL'
    WHEN 'new_message' THEN 'MESSAGE_NEW'
    ELSE NULL
  END;
  IF v_push_type IS NULL THEN RETURN NEW; END IF;

  v_appointment_id := COALESCE(v_context->>'appointmentId', v_context->>'appointment_id');
  v_entity_id := COALESCE(
    v_appointment_id,
    v_context->>'callId', v_context->>'call_id',
    v_context->>'chat_room_id', v_context->>'chatRoomId',
    v_context->>'consultationId', v_context->>'consultation_id',
    v_context->>'prescription_id', v_context->>'prescriptionId',
    v_context->>'certificate_id', v_context->>'certificateId',
    v_context->>'entity_id', NEW.id::text
  );
  v_delivery_event := COALESCE(
    v_context->>'delivery_event_type',
    v_context->>'notification_event',
    CASE NEW.type
      WHEN 'event_appointment_payment_confirmed' THEN 't0_confirmed'
      WHEN 'doctor_appointment_reminder_2h' THEN 't_pre_2h'
      WHEN 'doctor_appointment_reminder_15m' THEN 't_pre_15m'
      WHEN 'doctor_patient_waiting_room' THEN 't_room_patient_waiting'
      WHEN 't_plus_5_realert' THEN 't_plus_5_realert'
      ELSE NULL
    END
  );
  v_data := pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
    'type', v_push_type,
    'event_type', COALESCE(v_context->>'event_type', NEW.type),
    'entity_id', v_entity_id,
    'appointment_id', v_appointment_id,
    'delivery_event_type', v_delivery_event,
    'recipient_audience', NEW.audience
  ));
  PERFORM app_private.send_authenticated_dispatch_push(NEW.user_id, NEW.title, NEW.body, v_data);
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'portal_notification_fcm_dispatch_failed: type=% sqlstate=%', NEW.type, SQLSTATE;
  RETURN NEW;
END;
$portal_push$;

REVOKE ALL ON FUNCTION app_private.push_portal_notification_to_fcm() FROM PUBLIC, anon, authenticated;

COMMIT;
