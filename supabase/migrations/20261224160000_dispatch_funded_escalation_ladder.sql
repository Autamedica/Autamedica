-- Escalera de aviso para paciente financiado esperando en dispatch Gen-2.
-- Construida sobre el motor existente (pharmacy_dispatch_requests,
-- match_dispatch_doctors, advance_expired_dispatch_offers,
-- claim_pharmacy_dispatch_offer_atomic, patient_consultation_credits).
--
-- Invariantes:
--   1. Opt-in explícito de médicos con default FALSE por canal.
--   2. Idempotencia estricta por (solicitud, paso, médico, canal).
--   3. Corte inmediato cuando la solicitud deja de estar en 'searching'
--      (matched, in_call, completed, cancelled, expired).
--   4. WhatsApp (minuto 5 médicos y minuto 10 aviso Eduardo) opera como cola
--      idempotente para OpenClaw en teléfono, sin credenciales WhatsApp en
--      servidor y sin datos clínicos ni PII de paciente.
--   5. Cero permisos anon/PUBLIC; RLS con (SELECT auth.uid()); funciones
--      SECURITY DEFINER con search_path fijo restringidas a service_role.

BEGIN;

CREATE SCHEMA IF NOT EXISTS app_private;

-- ---------------------------------------------------------------------------
-- 1. Preferencias de opt-in de médicos para invitaciones de cola (default false)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.doctor_dispatch_alert_preferences (
  doctor_id uuid PRIMARY KEY REFERENCES public.doctors(id) ON DELETE CASCADE,
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  queue_invite_push_enabled boolean NOT NULL DEFAULT false,
  queue_invite_whatsapp_enabled boolean NOT NULL DEFAULT false,
  queue_invite_email_enabled boolean NOT NULL DEFAULT false,
  cooldown_minutes integer NOT NULL DEFAULT 15
    CHECK (cooldown_minutes BETWEEN 5 AND 120),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.doctor_dispatch_alert_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.doctor_dispatch_alert_preferences FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.doctor_dispatch_alert_preferences TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.doctor_dispatch_alert_preferences TO service_role;

DROP POLICY IF EXISTS "doctor_dispatch_alert_preferences_select_own"
  ON public.doctor_dispatch_alert_preferences;
CREATE POLICY "doctor_dispatch_alert_preferences_select_own"
  ON public.doctor_dispatch_alert_preferences
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "doctor_dispatch_alert_preferences_insert_own"
  ON public.doctor_dispatch_alert_preferences;
CREATE POLICY "doctor_dispatch_alert_preferences_insert_own"
  ON public.doctor_dispatch_alert_preferences
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.doctors d
      WHERE d.id = doctor_dispatch_alert_preferences.doctor_id
        AND d.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "doctor_dispatch_alert_preferences_update_own"
  ON public.doctor_dispatch_alert_preferences;
CREATE POLICY "doctor_dispatch_alert_preferences_update_own"
  ON public.doctor_dispatch_alert_preferences
  FOR UPDATE
  TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.doctors d
      WHERE d.id = doctor_dispatch_alert_preferences.doctor_id
        AND d.user_id = (SELECT auth.uid())
    )
  );

COMMENT ON TABLE public.doctor_dispatch_alert_preferences IS
  'Explicit opt-in preferences (default false) for validated physicians to receive non-clinical queue invitation alerts when a funded patient waits in dispatch.';

-- ---------------------------------------------------------------------------
-- 2. Registro e idempotencia de la escalera de aviso (sin datos clínicos)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.dispatch_escalation_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dispatch_request_id uuid NOT NULL
    REFERENCES public.pharmacy_dispatch_requests(id) ON DELETE CASCADE,
  escalation_step text NOT NULL
    CHECK (escalation_step IN (
      'min_0_fresh_duty',
      'min_2_push_broadcast',
      'min_5_whatsapp',
      'min_5_email',
      'min_10_ops_whatsapp'
    )),
  doctor_id uuid REFERENCES public.doctors(id) ON DELETE SET NULL,
  channel text NOT NULL
    CHECK (channel IN ('duty_engine', 'push', 'whatsapp', 'email')),
  country_code text NOT NULL CHECK (country_code IN ('AR', 'BR')),
  funding_source text NOT NULL
    CHECK (funding_source IN ('direct_payment', 'consultation_credit')),
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN (
      'queued',
      'queued_for_openclaw',
      'sent',
      'skipped_cooldown',
      'skipped_disabled',
      'skipped_cutoff',
      'token_invalid',
      'failed'
    )),
  provider_status text
    CHECK (provider_status IS NULL OR length(provider_status) <= 80),
  provider_error_code text
    CHECK (provider_error_code IS NULL OR length(provider_error_code) <= 120),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(metadata) = 'object'),
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Idempotencia estricta por (solicitud, paso, médico, canal)
CREATE UNIQUE INDEX IF NOT EXISTS uq_dispatch_escalation_doctor
  ON public.dispatch_escalation_notifications (
    dispatch_request_id,
    escalation_step,
    doctor_id,
    channel
  )
  WHERE doctor_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_dispatch_escalation_ops
  ON public.dispatch_escalation_notifications (
    dispatch_request_id,
    escalation_step,
    channel
  )
  WHERE doctor_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_dispatch_escalation_doctor_cooldown
  ON public.dispatch_escalation_notifications (doctor_id, channel, created_at DESC)
  WHERE doctor_id IS NOT NULL AND status IN ('queued', 'queued_for_openclaw', 'sent');

CREATE INDEX IF NOT EXISTS idx_dispatch_escalation_openclaw_queue
  ON public.dispatch_escalation_notifications (created_at ASC)
  WHERE status = 'queued_for_openclaw' AND channel = 'whatsapp';

CREATE INDEX IF NOT EXISTS idx_dispatch_escalation_request
  ON public.dispatch_escalation_notifications (dispatch_request_id, created_at DESC);

ALTER TABLE public.dispatch_escalation_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.dispatch_escalation_notifications FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.dispatch_escalation_notifications TO service_role;

COMMENT ON TABLE public.dispatch_escalation_notifications IS
  'Idempotent operational ledger and OpenClaw phone WhatsApp queue for funded dispatch escalation steps (min 0/2/5/10). Never stores clinical details, patient PII, or raw push tokens.';

-- ---------------------------------------------------------------------------
-- 3. Corte automático cuando la solicitud se asigna, atiende, cancela o expira
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.cut_off_dispatch_escalation_on_status_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $cutoff$
BEGIN
  IF OLD.status::text = 'searching'
     AND NEW.status::text IN ('matched', 'in_call', 'completed', 'cancelled', 'expired') THEN
    UPDATE public.dispatch_escalation_notifications
       SET status = 'skipped_cutoff',
           provider_error_code = 'REQUEST_' || pg_catalog.upper(NEW.status::text),
           updated_at = pg_catalog.now()
     WHERE dispatch_request_id = NEW.id
       AND status IN ('queued', 'queued_for_openclaw');
  END IF;
  RETURN NEW;
END;
$cutoff$;

REVOKE ALL ON FUNCTION app_private.cut_off_dispatch_escalation_on_status_change()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.cut_off_dispatch_escalation_on_status_change()
  TO service_role;

DROP TRIGGER IF EXISTS trg_cut_off_dispatch_escalation_on_status_change
  ON public.pharmacy_dispatch_requests;
CREATE TRIGGER trg_cut_off_dispatch_escalation_on_status_change
AFTER UPDATE OF status ON public.pharmacy_dispatch_requests
FOR EACH ROW
WHEN (OLD.status::text = 'searching' AND NEW.status::text IN ('matched', 'in_call', 'completed', 'cancelled', 'expired'))
EXECUTE FUNCTION app_private.cut_off_dispatch_escalation_on_status_change();

-- ---------------------------------------------------------------------------
-- 4. RPC de lectura: solicitudes 'searching' financiadas elegibles para escalera
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.list_funded_searching_dispatches_for_escalation(
  p_limit integer DEFAULT 50
)
RETURNS TABLE (
  dispatch_request_id uuid,
  care_country text,
  funding_source text,
  search_started_at timestamptz,
  search_timeout_at timestamptz,
  waiting_seconds integer,
  fresh_on_duty_count integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $list_funded$
  SELECT
    r.id AS dispatch_request_id,
    r.care_country,
    CASE
      WHEN app_private.has_verified_dispatch_credit(r.id) THEN 'consultation_credit'
      ELSE 'direct_payment'
    END AS funding_source,
    COALESCE(r.search_started_at, r.created_at) AS search_started_at,
    r.search_timeout_at,
    GREATEST(
      0,
      pg_catalog.floor(
        extract(epoch FROM (pg_catalog.now() - COALESCE(r.search_started_at, r.created_at)))
      )::integer
    ) AS waiting_seconds,
    (
      SELECT count(*)::integer
      FROM public.doctors d
      WHERE d.active IS TRUE
        AND d.care_country = r.care_country
        AND app_private.is_doctor_dispatch_approved(d.id)
        AND NULLIF(pg_catalog.btrim(d.license_number), '') IS NOT NULL
        AND pg_catalog.upper(pg_catalog.btrim(d.license_number)) !~ '^PENDING'
        AND app_private.has_doctor_dispatch_presence(d.id)
    ) AS fresh_on_duty_count
  FROM public.pharmacy_dispatch_requests r
  WHERE r.status::text = 'searching'
    AND r.assigned_doctor_id IS NULL
    AND r.care_country IN ('AR', 'BR')
    AND (r.search_timeout_at IS NULL OR r.search_timeout_at > pg_catalog.now())
    AND (
      app_private.has_verified_dispatch_credit(r.id)
      OR EXISTS (
        SELECT 1
        FROM public.pharmacy_dispatch_payments p
        WHERE p.dispatch_request_id = r.id
          AND p.status = 'approved'
          AND p.paid_at IS NOT NULL
      )
    )
  ORDER BY COALESCE(r.search_started_at, r.created_at) ASC, r.id ASC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
$list_funded$;

REVOKE ALL ON FUNCTION public.list_funded_searching_dispatches_for_escalation(integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_funded_searching_dispatches_for_escalation(integer)
  TO service_role;

-- ---------------------------------------------------------------------------
-- 5. RPC de lectura: médicos validados del país con opt-in y fuera de cooldown
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.list_dispatch_escalation_candidates(
  p_care_country text,
  p_channel text,
  p_default_cooldown_minutes integer DEFAULT 15,
  p_limit integer DEFAULT 50
)
RETURNS TABLE (
  doctor_id uuid,
  user_id uuid,
  care_country text,
  phone text,
  email text,
  cooldown_minutes integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $candidates$
DECLARE
  v_cooldown integer := GREATEST(5, LEAST(COALESCE(p_default_cooldown_minutes, 15), 120));
  v_limit integer := GREATEST(1, LEAST(COALESCE(p_limit, 50), 100));
BEGIN
  IF p_care_country NOT IN ('AR', 'BR') THEN
    RAISE EXCEPTION 'invalid_escalation_care_country' USING ERRCODE = '22023';
  END IF;

  IF p_channel NOT IN ('push', 'whatsapp', 'email') THEN
    RAISE EXCEPTION 'invalid_escalation_channel' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT
    d.id AS doctor_id,
    d.user_id,
    d.care_country,
    CASE WHEN p_channel = 'whatsapp' THEN NULLIF(pg_catalog.btrim(p.phone), '') ELSE NULL END AS phone,
    CASE WHEN p_channel = 'email' THEN NULLIF(pg_catalog.btrim(p.email), '') ELSE NULL END AS email,
    GREATEST(pref.cooldown_minutes, v_cooldown) AS cooldown_minutes
  FROM public.doctors d
  JOIN public.profiles p
    ON p.user_id = d.user_id
  JOIN public.doctor_dispatch_alert_preferences pref
    ON pref.doctor_id = d.id
   AND pref.user_id = d.user_id
  WHERE d.active IS TRUE
    AND p.active IS TRUE
    AND d.care_country = p_care_country
    AND app_private.is_doctor_dispatch_approved(d.id)
    AND NULLIF(pg_catalog.btrim(d.license_number), '') IS NOT NULL
    AND pg_catalog.upper(pg_catalog.btrim(d.license_number)) !~ '^PENDING'
    AND (
      (p_channel = 'push'
        AND pref.queue_invite_push_enabled IS TRUE
        AND NULLIF(pg_catalog.btrim(p.fcm_token), '') IS NOT NULL)
      OR (p_channel = 'whatsapp'
        AND pref.queue_invite_whatsapp_enabled IS TRUE
        AND NULLIF(pg_catalog.btrim(p.phone), '') IS NOT NULL)
      OR (p_channel = 'email'
        AND pref.queue_invite_email_enabled IS TRUE
        AND NULLIF(pg_catalog.btrim(p.email), '') IS NOT NULL)
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.doctor_duty_status dds
      WHERE dds.doctor_id = d.id
        AND dds.current_active_request_id IS NOT NULL
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.dispatch_escalation_notifications n
      WHERE n.doctor_id = d.id
        AND n.channel = p_channel
        AND n.status IN ('queued', 'queued_for_openclaw', 'sent')
        AND n.created_at > pg_catalog.now()
          - pg_catalog.make_interval(mins => GREATEST(pref.cooldown_minutes, v_cooldown))
    )
  ORDER BY d.created_at ASC, d.id ASC
  LIMIT v_limit;
END;
$candidates$;

REVOKE ALL ON FUNCTION public.list_dispatch_escalation_candidates(text, text, integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_dispatch_escalation_candidates(text, text, integer, integer)
  TO service_role;

-- ---------------------------------------------------------------------------
-- 6. RPC de lectura para cola OpenClaw del teléfono (solo service_role)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.list_openclaw_dispatch_escalation_queue(
  p_limit integer DEFAULT 25
)
RETURNS TABLE (
  notification_id uuid,
  dispatch_request_id uuid,
  escalation_step text,
  doctor_id uuid,
  country_code text,
  funding_source text,
  metadata jsonb,
  created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $openclaw_queue$
  SELECT
    n.id AS notification_id,
    n.dispatch_request_id,
    n.escalation_step,
    n.doctor_id,
    n.country_code,
    n.funding_source,
    n.metadata,
    n.created_at
  FROM public.dispatch_escalation_notifications n
  JOIN public.pharmacy_dispatch_requests r
    ON r.id = n.dispatch_request_id
  WHERE n.status = 'queued_for_openclaw'
    AND n.channel = 'whatsapp'
    AND r.status::text = 'searching'
    AND r.assigned_doctor_id IS NULL
    AND (r.search_timeout_at IS NULL OR r.search_timeout_at > pg_catalog.now())
  ORDER BY n.created_at ASC, n.id ASC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 25), 1), 100);
$openclaw_queue$;

REVOKE ALL ON FUNCTION public.list_openclaw_dispatch_escalation_queue(integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_openclaw_dispatch_escalation_queue(integer)
  TO service_role;

COMMIT;
