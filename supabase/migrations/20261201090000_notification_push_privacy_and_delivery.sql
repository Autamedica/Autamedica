BEGIN;

ALTER TABLE public.notification_queue DROP CONSTRAINT IF EXISTS chk_notification_queue_type;

UPDATE public.notification_queue
SET type = 'PRESCRIPTION_READY',
    data = COALESCE(data, '{}'::jsonb) || jsonb_build_object('type', 'PRESCRIPTION_READY', 'event_type', 'PRESCRIPTION_READY')
WHERE type = 'PRESCRIPTION_ISSUED';
ALTER TABLE public.notification_queue ADD CONSTRAINT chk_notification_queue_type CHECK (type IN (
  'APPOINTMENT_REMINDER', 'PRESCRIPTION_READY', 'PRESCRIPTION_EXPIRING',
  'CERTIFICATE_ISSUED', 'CERTIFICATE_READY', 'GENERAL',
  'PHARMACY_DISPATCH_INCOMING', 'pharmacy_dispatch_incoming', 'MESSAGE_NEW'
));

CREATE OR REPLACE FUNCTION public.handle_chat_notification()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $chat$
DECLARE
  v_target_user_id uuid;
  v_actor_user_id uuid;
  v_target_audience text;
  v_session record;
BEGIN
  SELECT * INTO v_session FROM public.conversation_sessions WHERE id = NEW.session_id;
  IF v_session.id IS NULL OR v_session.channel <> 'chat'
     OR v_session.workflow_type <> 'p2p_chat'
     OR v_session.doctor_id IS NULL OR v_session.patient_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.role = 'patient' THEN
    SELECT p.user_id INTO v_actor_user_id FROM public.patients p WHERE p.id = v_session.patient_id;
    SELECT d.user_id INTO v_target_user_id FROM public.doctors d WHERE d.id = v_session.doctor_id;
    v_target_audience := 'doctor';
  ELSIF NEW.role = 'doctor' THEN
    SELECT d.user_id INTO v_actor_user_id FROM public.doctors d WHERE d.id = v_session.doctor_id;
    SELECT p.user_id INTO v_target_user_id FROM public.patients p WHERE p.id = v_session.patient_id;
    v_target_audience := 'patient';
  ELSE
    RETURN NEW;
  END IF;

  IF v_target_user_id IS NULL OR v_actor_user_id IS NULL OR v_target_user_id = v_actor_user_id THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.portal_notifications (
    user_id, audience, category, type, title, body, action_url, dedupe_key, priority, context_data
  ) VALUES (
    v_target_user_id, v_target_audience, 'chat', 'new_message', 'Nuevo mensaje',
    'Tenés un nuevo mensaje en AutaMedica.',
    CASE WHEN v_target_audience = 'doctor'
      THEN '/doctors/consultations?patient=' || v_session.patient_id
      ELSE '/patients/dashboard' END,
    'chat_msg_' || NEW.id, 'normal',
    jsonb_build_object(
      'event_type', 'MESSAGE_NEW', 'entity_id', NEW.id::text,
      'chat_room_id', v_session.id::text, 'actor_user_id', v_actor_user_id::text
    )
  ) ON CONFLICT (user_id, dedupe_key) DO NOTHING;
  RETURN NEW;
END;
$chat$;

REVOKE ALL ON FUNCTION public.handle_chat_notification() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION app_private.push_portal_notification_to_fcm()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $portal_push$
DECLARE
  v_context jsonb := COALESCE(NEW.context_data, '{}'::jsonb);
  v_push_type text;
  v_entity_id text;
  v_data jsonb;
BEGIN
  IF NULLIF(v_context->>'actor_user_id', '') = NEW.user_id::text THEN RETURN NEW; END IF;

  v_push_type := CASE NEW.type
    WHEN 'event_call_started' THEN 'CALL_STARTED'
    WHEN 'event_appointment_cancelled' THEN 'APPOINTMENT_CANCELLED'
    WHEN 'event_appointment_scheduled' THEN 'APPOINTMENT_NEW'
    WHEN 'event_appointment_payment_confirmed' THEN 'APPOINTMENT_NEW'
    WHEN 'event_consultation_report_generated' THEN 'GENERAL'
    WHEN 'new_message' THEN 'MESSAGE_NEW'
    ELSE NULL
  END;
  IF v_push_type IS NULL THEN RETURN NEW; END IF;

  v_entity_id := COALESCE(
    v_context->>'appointmentId', v_context->>'appointment_id',
    v_context->>'callId', v_context->>'call_id',
    v_context->>'chat_room_id', v_context->>'chatRoomId',
    v_context->>'consultationId', v_context->>'consultation_id',
    v_context->>'prescription_id', v_context->>'prescriptionId',
    v_context->>'certificate_id', v_context->>'certificateId',
    v_context->>'entity_id', NEW.id::text
  );
  v_data := pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
    'type', v_push_type, 'event_type', COALESCE(v_context->>'event_type', NEW.type),
    'entity_id', v_entity_id,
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
DROP TRIGGER IF EXISTS trg_portal_notification_fcm_push ON public.portal_notifications;
CREATE TRIGGER trg_portal_notification_fcm_push AFTER INSERT ON public.portal_notifications
FOR EACH ROW EXECUTE FUNCTION app_private.push_portal_notification_to_fcm();

-- notification_queue is delivered by reminder-worker only when scheduled_at is due.
-- An INSERT trigger here would send reminders hours early and duplicate the worker.
DROP TRIGGER IF EXISTS trg_notification_queue_fcm_push ON public.notification_queue;
DROP FUNCTION IF EXISTS app_private.push_notification_queue_to_fcm();

CREATE OR REPLACE FUNCTION public.enqueue_prescription_notification()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $prescription_push$
DECLARE v_patient_user_id uuid;
BEGIN
  IF NEW.patient_id IS NULL OR NEW.status <> 'sent'
     OR NULLIF(pg_catalog.btrim(NEW.cuir), '') IS NULL
     OR NULLIF(pg_catalog.btrim(NEW.signed_pdf_url), '') IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT p.user_id INTO v_patient_user_id FROM public.patients p WHERE p.id = NEW.patient_id;
  IF v_patient_user_id IS NULL THEN RETURN NEW; END IF;

  PERFORM public.enqueue_notification(
    p_user_id := v_patient_user_id,
    p_type := 'PRESCRIPTION_READY',
    p_title := 'Receta disponible',
    p_body := 'Tu receta digital firmada está disponible en AutaMedica.',
    p_deep_link := 'autamedica://prescriptions',
    p_data := pg_catalog.jsonb_build_object(
      'type', 'PRESCRIPTION_READY', 'event_type', 'PRESCRIPTION_READY',
      'entity_id', NEW.id::text, 'prescription_id', NEW.id::text
    ),
    p_dedupe_key := 'prescription_issued:' || NEW.id::text,
    p_scheduled_at := pg_catalog.now()
  );
  RETURN NEW;
END;
$prescription_push$;

REVOKE ALL ON FUNCTION public.enqueue_prescription_notification() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_enqueue_prescription_notification ON public.prescriptions;
-- Preserve trg_enqueue_patient_prescription_ready_insert: it owns transactional email delivery.
CREATE TRIGGER trg_enqueue_prescription_notification
AFTER INSERT OR UPDATE OF status ON public.prescriptions
FOR EACH ROW WHEN (
  NEW.status = 'sent'
  AND NULLIF(pg_catalog.btrim(NEW.cuir), '') IS NOT NULL
  AND NULLIF(pg_catalog.btrim(NEW.signed_pdf_url), '') IS NOT NULL
)
EXECUTE FUNCTION public.enqueue_prescription_notification();

CREATE OR REPLACE FUNCTION public.drain_notification_queue(p_batch_size integer DEFAULT 50)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $drain$
DECLARE
  v_items jsonb;
BEGIN
  WITH drained AS (
    SELECT id
    FROM public.notification_queue
    WHERE (status = 'pending' AND scheduled_at <= now())
       OR (status = 'processing' AND updated_at <= now() - interval '5 minutes')
    ORDER BY scheduled_at ASC
    LIMIT p_batch_size
    FOR UPDATE SKIP LOCKED
  ),
  claimed AS (
    UPDATE public.notification_queue q
    SET status = 'processing', attempts = attempts + 1, last_error = NULL, updated_at = now()
    FROM drained d
    WHERE q.id = d.id
    RETURNING q.id, q.user_id, q.type, q.title, q.body, q.deep_link, q.data, q.attempts
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', c.id, 'user_id', c.user_id, 'type', c.type, 'title', c.title,
    'body', c.body, 'deep_link', c.deep_link, 'data', c.data, 'attempts', c.attempts
  )), '[]'::jsonb)
  INTO v_items
  FROM claimed c;
  RETURN v_items;
END;
$drain$;

COMMIT;
