-- Day 3: wake the persistent queue on FCM token rotation, record provider
-- outcomes, and make one-pending-offer / one-claim-per-doctor transactional.
-- This migration is designed for normal reviewed deployment; CI replays it only
-- in its disposable local Supabase instance.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. One pending offer globally per physician.
-- ---------------------------------------------------------------------------
-- An expired row can remain status=pending until the minute cron advances it.
-- Normalize only rows whose 30-second expiry is already in the past. If two
-- still-live offers already exist for one doctor, stop instead of choosing a
-- winner or hiding an existing concurrency incident.
UPDATE public.dispatch_offers
SET status='expired'
WHERE status='pending' AND expires_at <= pg_catalog.now();

DO $single_pending_check$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.dispatch_offers
    WHERE status='pending'
    GROUP BY doctor_id
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION
      'Cannot enforce one pending dispatch offer per doctor: live duplicate offers already exist';
  END IF;
END;
$single_pending_check$;

CREATE UNIQUE INDEX IF NOT EXISTS dispatch_offers_one_pending_per_doctor_uidx
  ON public.dispatch_offers(doctor_id)
  WHERE status='pending';

COMMENT ON INDEX public.dispatch_offers_one_pending_per_doctor_uidx IS
  'Hard database invariant: a physician can have at most one pending dispatch offer at a time. Expired rows must be transitioned before a new offer is issued.';

-- ---------------------------------------------------------------------------
-- 2. Safe, non-clinical push-attempt observability.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.dispatch_push_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id uuid NOT NULL
    REFERENCES public.dispatch_offers(id) ON DELETE CASCADE,
  offer_offered_at timestamptz NOT NULL,
  dispatch_request_id uuid NOT NULL
    REFERENCES public.pharmacy_dispatch_requests(id) ON DELETE CASCADE,
  doctor_id uuid NOT NULL REFERENCES public.doctors(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  country_code text NOT NULL CHECK (country_code IN ('AR','BR')),
  provider_status text NOT NULL DEFAULT 'queued'
    CHECK (provider_status IN (
      'queued','accepted_by_fcm','token_invalid','transient_error',
      'permanent_error','no_token'
    )),
  provider_http_status integer
    CHECK (provider_http_status IS NULL OR provider_http_status BETWEEN 100 AND 599),
  provider_error_code text
    CHECK (provider_error_code IS NULL OR length(provider_error_code) <= 80),
  http_request_id bigint,
  attempted_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT dispatch_push_attempts_offer_cycle_unique
    UNIQUE (offer_id, offer_offered_at)
);

CREATE INDEX IF NOT EXISTS idx_dispatch_push_attempts_offer_time
  ON public.dispatch_push_attempts(offer_id, offer_offered_at DESC);
CREATE INDEX IF NOT EXISTS idx_dispatch_push_attempts_request_time
  ON public.dispatch_push_attempts(dispatch_request_id, attempted_at DESC);
CREATE INDEX IF NOT EXISTS idx_dispatch_push_attempts_status_time
  ON public.dispatch_push_attempts(provider_status, attempted_at DESC);

ALTER TABLE public.dispatch_push_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.dispatch_push_attempts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.dispatch_push_attempts TO service_role;

COMMENT ON TABLE public.dispatch_push_attempts IS
  'Dispatch push request/provider outcome metadata only. Never stores FCM tokens, patient PII, symptoms, or message payloads. accepted_by_fcm means provider acceptance, not handset delivery or physician acceptance.';

-- ---------------------------------------------------------------------------
-- 3. Record dispatch pushes before enqueueing pg_net, then let the Edge
--    Function fill the provider outcome. Other push types retain old behavior.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.send_authenticated_dispatch_push(
  p_user_id uuid, p_title text, p_body text, p_data jsonb
) RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $push$
DECLARE
  v_secret text;
  v_project_url text;
  v_request_id bigint;
  v_attempt_id uuid;
  v_existing_request_id bigint;
  v_offer_id uuid;
  v_dispatch_request_id uuid;
  v_offer_offered_at timestamptz;
  v_doctor_id uuid;
  v_country text;
  v_is_dispatch boolean :=
    COALESCE(p_data->>'type', p_data->>'notification_type') = 'pharmacy_dispatch_incoming';
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'dispatch_target_missing';
  END IF;

  IF v_is_dispatch THEN
    BEGIN
      v_offer_id := NULLIF(p_data->>'offer_id','')::uuid;
      v_dispatch_request_id := NULLIF(p_data->>'request_id','')::uuid;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'dispatch_push_context_invalid: %', SQLSTATE;
      RETURN NULL;
    END;

    IF v_offer_id IS NULL OR v_dispatch_request_id IS NULL THEN
      RAISE WARNING 'dispatch_push_context_missing';
      RETURN NULL;
    END IF;

    SELECT o.doctor_id, r.care_country, o.offered_at
      INTO v_doctor_id, v_country, v_offer_offered_at
    FROM public.dispatch_offers o
    JOIN public.pharmacy_dispatch_requests r
      ON r.id=o.dispatch_request_id
    JOIN public.doctors d
      ON d.id=o.doctor_id
    WHERE o.id=v_offer_id
      AND o.dispatch_request_id=v_dispatch_request_id
      AND d.user_id=p_user_id;

    IF NOT FOUND OR v_country NOT IN ('AR','BR') THEN
      RAISE WARNING 'dispatch_push_context_mismatch';
      RETURN NULL;
    END IF;

    INSERT INTO public.dispatch_push_attempts(
      offer_id, offer_offered_at, dispatch_request_id, doctor_id, user_id, country_code,
      provider_status, attempted_at, updated_at
    ) VALUES (
      v_offer_id, v_offer_offered_at, v_dispatch_request_id,
      v_doctor_id, p_user_id, v_country,
      'queued', pg_catalog.now(), pg_catalog.now()
    )
    ON CONFLICT (offer_id, offer_offered_at) DO NOTHING
    RETURNING id INTO v_attempt_id;

    -- A repeated matcher call for the same offer must not send duplicate pushes.
    IF v_attempt_id IS NULL THEN
      SELECT id, http_request_id
        INTO v_attempt_id, v_existing_request_id
      FROM public.dispatch_push_attempts
      WHERE offer_id=v_offer_id
        AND offer_offered_at=v_offer_offered_at;
      RETURN v_existing_request_id;
    END IF;
  END IF;

  SELECT s.decrypted_secret INTO v_secret
  FROM vault.decrypted_secrets s
  WHERE s.name='autamedica_push_dispatch_secret'
  LIMIT 1;

  IF v_secret IS NULL OR length(v_secret)<32 THEN
    IF v_attempt_id IS NOT NULL THEN
      UPDATE public.dispatch_push_attempts
      SET provider_status='permanent_error',
          provider_error_code='PUSH_SECRET_NOT_CONFIGURED',
          completed_at=pg_catalog.now(),
          updated_at=pg_catalog.now()
      WHERE id=v_attempt_id AND provider_status='queued';
      RETURN NULL;
    END IF;
    RAISE EXCEPTION 'dispatch_push_secret_not_configured';
  END IF;

  SELECT pg_catalog.btrim(s.decrypted_secret) INTO v_project_url
  FROM vault.decrypted_secrets s
  WHERE s.name='autamedica_push_project_url'
  LIMIT 1;

  IF v_project_url IS NULL
    OR v_project_url !~ '^https://[a-z0-9-]+[.]supabase[.]co$'
  THEN
    IF v_attempt_id IS NOT NULL THEN
      UPDATE public.dispatch_push_attempts
      SET provider_status='permanent_error',
          provider_error_code='PUSH_PROJECT_URL_NOT_CONFIGURED',
          completed_at=pg_catalog.now(),
          updated_at=pg_catalog.now()
      WHERE id=v_attempt_id AND provider_status='queued';
      RETURN NULL;
    END IF;
    RAISE EXCEPTION 'dispatch_push_project_url_not_configured';
  END IF;

  SELECT net.http_post(
    url := v_project_url || '/functions/v1/send-push-notification',
    body := jsonb_build_object(
      'userId', p_user_id,
      'title', p_title,
      'body', p_body,
      'data', COALESCE(p_data, '{}'::jsonb) ||
        CASE WHEN v_attempt_id IS NOT NULL
          THEN jsonb_build_object('dispatch_push_attempt_id',v_attempt_id::text)
          ELSE '{}'::jsonb
        END
    ),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_secret
    )
  ) INTO v_request_id;

  IF v_attempt_id IS NOT NULL THEN
    IF v_request_id IS NULL THEN
      UPDATE public.dispatch_push_attempts
      SET provider_status='transient_error',
          provider_error_code='PG_NET_REQUEST_NOT_QUEUED',
          completed_at=pg_catalog.now(),
          updated_at=pg_catalog.now()
      WHERE id=v_attempt_id AND provider_status='queued';
      RETURN NULL;
    END IF;

    -- The Edge Function may already have recorded a result; update only the
    -- pg_net request identifier and never overwrite its outcome.
    UPDATE public.dispatch_push_attempts
    SET http_request_id=v_request_id,
        updated_at=pg_catalog.now()
    WHERE id=v_attempt_id;
  END IF;

  RETURN v_request_id;
EXCEPTION WHEN OTHERS THEN
  IF v_attempt_id IS NOT NULL THEN
    UPDATE public.dispatch_push_attempts
    SET provider_status='transient_error',
        provider_error_code='PG_NET_OR_DISPATCH_PUSH_FAILURE',
        completed_at=pg_catalog.now(),
        updated_at=pg_catalog.now()
    WHERE id=v_attempt_id AND provider_status='queued';
    RAISE WARNING 'dispatch_push_enqueue_failed: %', SQLSTATE;
    RETURN NULL;
  END IF;
  RAISE;
END;
$push$;

REVOKE ALL ON FUNCTION app_private.send_authenticated_dispatch_push(uuid,text,text,jsonb)
  FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Wake one same-country queue item after a non-empty FCM registration is
--    created or rotated. All candidate/payment/offer checks remain in matcher.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.dispatch_waiting_patient_on_fcm_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public','app_private','pg_temp'
AS $wake$
DECLARE
  v_doctor_id uuid;
  v_country text;
  v_request_id uuid;
  v_match_result jsonb;
BEGIN
  IF NULLIF(pg_catalog.btrim(NEW.fcm_token), '') IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP='UPDATE' AND NEW.fcm_token IS NOT DISTINCT FROM OLD.fcm_token THEN
    RETURN NEW;
  END IF;

  SELECT d.id, d.care_country
    INTO v_doctor_id, v_country
  FROM public.doctors d
  JOIN public.doctor_duty_status dds ON dds.doctor_id=d.id
  WHERE d.user_id=NEW.user_id
    AND d.active IS TRUE
    AND d.care_country IN ('AR','BR')
    AND app_private.is_doctor_dispatch_approved(d.id)
    AND NULLIF(pg_catalog.btrim(d.license_number),'') IS NOT NULL
    AND pg_catalog.upper(pg_catalog.btrim(d.license_number)) !~ '^PENDING'
    AND dds.is_on_duty IS TRUE
    AND dds.current_active_request_id IS NULL
  LIMIT 1;

  IF v_doctor_id IS NULL OR v_country IS NULL THEN
    RETURN NEW;
  END IF;

  -- Do not create another queue offer for a physician already holding one.
  IF EXISTS (
    SELECT 1
    FROM public.dispatch_offers o
    WHERE o.doctor_id=v_doctor_id
      AND o.status='pending'
      AND o.expires_at>pg_catalog.now()
  ) THEN
    RETURN NEW;
  END IF;

  SELECT r.id
    INTO v_request_id
  FROM public.pharmacy_dispatch_requests r
  WHERE r.status='searching'
    AND r.care_country=v_country
    AND (r.search_timeout_at IS NULL OR r.search_timeout_at>pg_catalog.now())
    AND NOT EXISTS (
      SELECT 1 FROM public.dispatch_offers o
      WHERE o.dispatch_request_id=r.id
        AND o.status='pending'
        AND o.expires_at>pg_catalog.now()
    )
  ORDER BY r.created_at ASC, r.id ASC
  LIMIT 1;

  IF v_request_id IS NOT NULL THEN
    BEGIN
      -- The wrapper enforces live operational switches, country tariff,
      -- payment-first and all matcher eligibility checks. This trigger only
      -- wakes the existing engine; it never duplicates candidate selection.
      SELECT public.match_dispatch_doctors(v_request_id) INTO v_match_result;
      IF COALESCE(v_match_result->>'code','') NOT IN ('OFFER_SENT','OFFER_ALREADY_PENDING') THEN
        RAISE WARNING 'dispatch_fcm_queue_wakeup_not_dispatched: code=%',
          COALESCE(v_match_result->>'code','NO_RESULT');
      END IF;
    EXCEPTION WHEN OTHERS THEN
      -- FCM registration must commit even if a queued request cannot be nudged.
      RAISE WARNING 'dispatch_fcm_queue_wakeup_deferred: sqlstate=% message=%', SQLSTATE, SQLERRM;
    END;
  END IF;

  RETURN NEW;
END;
$wake$;

REVOKE ALL ON FUNCTION app_private.dispatch_waiting_patient_on_fcm_change()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_dispatch_on_profile_fcm_token_insert ON public.profiles;
DROP TRIGGER IF EXISTS trg_dispatch_on_profile_fcm_token_change ON public.profiles;

CREATE TRIGGER trg_dispatch_on_profile_fcm_token_insert
AFTER INSERT ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION app_private.dispatch_waiting_patient_on_fcm_change();

CREATE TRIGGER trg_dispatch_on_profile_fcm_token_change
AFTER UPDATE OF fcm_token ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION app_private.dispatch_waiting_patient_on_fcm_change();

-- ---------------------------------------------------------------------------
-- 5. Lock one doctor slot while the matcher creates an offer. The request row
--    is already locked first; SKIP LOCKED makes a competing request move on.
-- ---------------------------------------------------------------------------
DO $matcher_lock$
DECLARE
  v_definition text;
  v_marker text := 'LIMIT 1;';
  -- pg_get_functiondef may wrap the column list onto the next line; match
  -- the stable INSERT statement prefix rather than whitespace formatting.
  v_insert_marker text := 'INSERT INTO public.dispatch_offers';
  v_replacement text :=
    'UPDATE public.dispatch_offers' || E'\n' ||
    '  SET status=''expired''' || E'\n' ||
    '  WHERE doctor_id=v_doctor_id AND status=''pending''' || E'\n' ||
    '    AND expires_at<=pg_catalog.now();' || E'\n\n' ||
    '  INSERT INTO public.dispatch_offers';
  v_limit_count integer;
  v_insert_count integer;
BEGIN
  SELECT pg_catalog.pg_get_functiondef(
    'app_private.match_dispatch_doctors_without_switch(uuid)'::regprocedure
  ) INTO v_definition;

  IF position('FOR UPDATE OF DDS SKIP LOCKED' IN pg_catalog.upper(v_definition))=0 THEN
    v_limit_count :=
      (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_marker,'')))
      / pg_catalog.length(v_marker);
    IF v_limit_count<>1 THEN
      RAISE EXCEPTION 'Expected one candidate LIMIT 1 in matcher; refusing unsafe locking patch';
    END IF;
    v_definition := pg_catalog.replace(
      v_definition,
      v_marker,
      'LIMIT 1 FOR UPDATE OF dds SKIP LOCKED;'
    );
  END IF;

  IF position('  UPDATE public.dispatch_offers' IN v_definition)=0
     OR position('expires_at<=pg_catalog.now()' IN pg_catalog.lower(v_definition))=0 THEN
    v_insert_count :=
      (pg_catalog.length(v_definition)-pg_catalog.length(pg_catalog.replace(v_definition,v_insert_marker,'')))
      / pg_catalog.length(v_insert_marker);
    IF v_insert_count<>1 THEN
      RAISE EXCEPTION 'Expected one dispatch-offer insert in matcher; refusing stale-offer cleanup patch';
    END IF;
    v_definition := pg_catalog.replace(v_definition,v_insert_marker,v_replacement);
  END IF;

  IF position('FOR UPDATE OF DDS SKIP LOCKED' IN pg_catalog.upper(v_definition))=0 THEN
    RAISE EXCEPTION 'Matcher candidate row is not protected by SKIP LOCKED';
  END IF;

  EXECUTE v_definition;
END;
$matcher_lock$;

-- ---------------------------------------------------------------------------
-- 6. One atomic claim implementation shared by Android and Web RPCs.
--    Lock order: target request -> stale prior request (only when self-healing)
--    -> doctor's duty row -> offer row. The offered physician is not rechecked
--    for heartbeat/FCM: a current, doctor-specific offer is the capability.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.claim_pharmacy_dispatch_offer_atomic(
  p_doctor_id uuid,
  p_request_id uuid,
  p_offer_id uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public','app_private','auth','pg_temp'
AS $claim$
DECLARE
  v_doctor public.doctors%ROWTYPE;
  v_req public.pharmacy_dispatch_requests%ROWTYPE;
  v_duty public.doctor_duty_status%ROWTYPE;
  v_offer public.dispatch_offers%ROWTYPE;
  v_previous_request_id uuid;
  v_previous_status text;
  v_previous_matched_at timestamptz;
  v_previous_call_started_at timestamptz;
  v_release_previous boolean := false;
  v_call_id uuid;
  v_invite_id uuid;
  v_room_id text;
  v_price_brl numeric;
  v_assigned_at timestamptz;
BEGIN
  SELECT * INTO v_doctor
  FROM public.doctors d
  WHERE d.id=p_doctor_id OR d.user_id=p_doctor_id
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success',false,'code','DOCTOR_NOT_FOUND');
  END IF;

  IF auth.role() IS DISTINCT FROM 'service_role'
     AND (auth.uid() IS NULL OR v_doctor.user_id IS DISTINCT FROM auth.uid()) THEN
    RAISE EXCEPTION 'No autorizado para aceptar esta oferta' USING ERRCODE='42501';
  END IF;

  -- Lock 1: patient request. A second claim for this request waits here and
  -- observes the committed matched state before it can touch the doctor slot.
  SELECT * INTO v_req
  FROM public.pharmacy_dispatch_requests r
  WHERE r.id=p_request_id
  FOR UPDATE;

  IF NOT FOUND OR v_req.status::text<>'searching'
     OR (v_req.search_timeout_at IS NOT NULL AND v_req.search_timeout_at<=pg_catalog.now()) THEN
    RETURN jsonb_build_object(
      'success',false,
      'code','REQUEST_ALREADY_CLAIMED_OR_EXPIRED',
      'message','La consulta ya fue asignada o expiró su ventana de búsqueda.'
    );
  END IF;

  IF v_req.care_country IS NULL
     OR v_req.care_country NOT IN ('AR','BR')
     OR v_req.care_country IS DISTINCT FROM v_doctor.care_country
     OR v_req.care_country IS DISTINCT FROM
        app_private.assert_care_country_pair(v_req.patient_id,v_doctor.id) THEN
    RETURN jsonb_build_object('success',false,'code','COUNTRY_OR_LICENSE_MISMATCH');
  END IF;

  -- Preserve the existing zombie-lock self-heal, but release stale request rows
  -- before acquiring the doctor's row, keeping request -> doctor lock order.
  SELECT dds.current_active_request_id INTO v_previous_request_id
  FROM public.doctor_duty_status dds
  WHERE dds.doctor_id=v_doctor.id;

  IF v_previous_request_id IS NOT NULL AND v_previous_request_id IS DISTINCT FROM p_request_id THEN
    SELECT r.status::text,r.matched_at,r.call_started_at
      INTO v_previous_status,v_previous_matched_at,v_previous_call_started_at
    FROM public.pharmacy_dispatch_requests r
    WHERE r.id=v_previous_request_id;

    IF NOT FOUND OR v_previous_status IN ('completed','cancelled','expired') THEN
      v_release_previous := TRUE;
    ELSIF v_previous_status='matched'
      AND v_previous_call_started_at IS NULL
      AND v_previous_matched_at < pg_catalog.now()-INTERVAL '60 seconds' THEN
      UPDATE public.pharmacy_dispatch_requests
      SET status='cancelled',
          call_ended_at=COALESCE(call_ended_at,pg_catalog.now()),
          updated_at=pg_catalog.now()
      WHERE id=v_previous_request_id
        AND status::text='matched'
        AND call_started_at IS NULL
        AND matched_at < pg_catalog.now()-INTERVAL '60 seconds';
      v_release_previous := FOUND;
    ELSIF COALESCE(v_previous_matched_at,pg_catalog.now()-INTERVAL '61 minutes')
       < pg_catalog.now()-INTERVAL '60 minutes' THEN
      UPDATE public.pharmacy_dispatch_requests
      SET status='expired',
          call_ended_at=COALESCE(call_ended_at,pg_catalog.now()),
          updated_at=pg_catalog.now()
      WHERE id=v_previous_request_id
        AND status::text='matched'
        AND COALESCE(matched_at,created_at) < pg_catalog.now()-INTERVAL '60 minutes';
      v_release_previous := FOUND;
    END IF;
  END IF;

  -- Lock 2: physician's availability row. Competing claims for different
  -- requests serialize here; only one can reserve current_active_request_id.
  SELECT * INTO v_duty
  FROM public.doctor_duty_status dds
  WHERE dds.doctor_id=v_doctor.id
  FOR UPDATE;

  IF NOT FOUND OR v_duty.is_on_duty IS DISTINCT FROM TRUE THEN
    RETURN jsonb_build_object('success',false,'code','DOCTOR_NOT_ON_DUTY');
  END IF;

  IF v_duty.current_active_request_id IS NOT NULL THEN
    IF v_release_previous
      AND v_duty.current_active_request_id IS NOT DISTINCT FROM v_previous_request_id THEN
      UPDATE public.doctor_duty_status
      SET current_active_request_id=NULL,updated_at=pg_catalog.now()
      WHERE doctor_id=v_doctor.id
        AND current_active_request_id=v_previous_request_id;
      v_duty.current_active_request_id := NULL;
    ELSE
      RETURN jsonb_build_object('success',false,'code','DOCTOR_ALREADY_IN_CALL');
    END IF;
  END IF;

  -- Revalidate clinical authority after the lock, not from mutable client input.
  IF v_doctor.active IS DISTINCT FROM TRUE
     OR NOT app_private.is_doctor_dispatch_approved(v_doctor.id)
     OR NULLIF(pg_catalog.btrim(v_doctor.license_number),'') IS NULL
     OR pg_catalog.upper(pg_catalog.btrim(v_doctor.license_number)) ~ '^PENDING' THEN
    RETURN jsonb_build_object('success',false,'code','COUNTRY_OR_LICENSE_MISMATCH');
  END IF;

  IF v_duty.active_tiers IS NOT NULL
     AND pg_catalog.cardinality(v_duty.active_tiers)>0
     AND NOT (
       v_req.tier_requested=ANY(v_duty.active_tiers)
       OR 'general'::public.dispatch_tier_category=ANY(v_duty.active_tiers)
     ) THEN
    RETURN jsonb_build_object('success',false,'code','TIER_MISMATCH');
  END IF;

  -- Lock 3: the exact pending offer, only after request and duty locks.
  IF p_offer_id IS NOT NULL THEN
    SELECT * INTO v_offer
    FROM public.dispatch_offers o
    WHERE o.id=p_offer_id
      AND o.dispatch_request_id=p_request_id
      AND o.doctor_id=v_doctor.id
    FOR UPDATE;
  ELSE
    SELECT * INTO v_offer
    FROM public.dispatch_offers o
    WHERE o.dispatch_request_id=p_request_id
      AND o.doctor_id=v_doctor.id
      AND o.status='pending'
      AND o.expires_at>pg_catalog.now()
    ORDER BY o.offered_at DESC,o.id DESC
    LIMIT 1
    FOR UPDATE;
  END IF;

  IF NOT FOUND THEN
    IF p_offer_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.dispatch_offers o
      WHERE o.id=p_offer_id
        AND o.dispatch_request_id=p_request_id
        AND o.doctor_id=v_doctor.id
        AND o.status='pending'
        AND o.expires_at<=pg_catalog.now()
    ) THEN
      UPDATE public.dispatch_offers
      SET status='expired'
      WHERE id=p_offer_id AND status='pending';
      RETURN jsonb_build_object('success',false,'code','OFFER_EXPIRED');
    END IF;
    RETURN jsonb_build_object('success',false,'code','VALID_OFFER_REQUIRED');
  END IF;

  IF v_offer.status<>'pending' OR v_offer.expires_at<=pg_catalog.now() THEN
    IF v_offer.status='pending' THEN
      UPDATE public.dispatch_offers SET status='expired'
      WHERE id=v_offer.id AND status='pending';
    END IF;
    RETURN jsonb_build_object('success',false,'code','OFFER_EXPIRED');
  END IF;

  IF v_offer.currency IS DISTINCT FROM v_req.currency
     OR v_offer.price_minor IS DISTINCT FROM v_req.doctor_fee_minor
     OR v_req.currency NOT IN ('BRL','ARS') THEN
    RETURN jsonb_build_object('success',false,'code','DISPATCH_OFFER_COUNTRY_QUOTE_MISMATCH');
  END IF;

  -- Accept the exact live offer before creating calls/invites. If anything
  -- below fails, PostgreSQL rolls the accepted offer back with the transaction.
  UPDATE public.dispatch_offers
  SET status='accepted',accepted_at=pg_catalog.now()
  WHERE id=v_offer.id AND status='pending' AND expires_at>pg_catalog.now();

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success',false,'code','OFFER_EXPIRED');
  END IF;

  UPDATE public.dispatch_offers
  SET status='expired'
  WHERE dispatch_request_id=p_request_id
    AND id<>v_offer.id
    AND status='pending';

  v_room_id:=COALESCE(
    v_req.cloudflare_room_id,
    'room_pharm_'||floor(extract(epoch from pg_catalog.now()))::bigint::text
      ||'_'||substring(pg_catalog.md5(pg_catalog.random()::text) from 1 for 8)
  );

  SELECT c.id INTO v_call_id
  FROM public.calls c
  WHERE c.room_id=v_room_id
  ORDER BY c.created_at DESC
  LIMIT 1;

  IF v_call_id IS NULL THEN
    INSERT INTO public.calls(doctor_id,patient_id,room_id,status)
    VALUES(v_doctor.id,v_req.patient_id,v_room_id,'requested')
    RETURNING id INTO v_call_id;
  ELSE
    UPDATE public.calls
    SET doctor_id=v_doctor.id,
        patient_id=COALESCE(patient_id,v_req.patient_id),
        status='requested'
    WHERE id=v_call_id;
  END IF;

  SELECT i.id INTO v_invite_id
  FROM public.call_guest_invites i
  WHERE i.call_id=v_call_id
  ORDER BY i.created_at DESC
  LIMIT 1;

  IF v_invite_id IS NULL THEN
    INSERT INTO public.call_guest_invites(call_id,room_id,guest_name,expires_at)
    VALUES(v_call_id,v_room_id,COALESCE(v_req.patient_name,'Paciente Farmacia'),
      pg_catalog.now()+INTERVAL '24 hours')
    RETURNING id INTO v_invite_id;
  END IF;

  v_price_brl:=CASE WHEN v_req.currency='BRL'
    THEN v_req.price_minor::numeric/100 ELSE NULL END;
  v_assigned_at:=pg_catalog.now();

  UPDATE public.pharmacy_dispatch_requests
  SET assigned_doctor_id=v_doctor.id,
      call_id=v_call_id,
      guest_invite_id=v_invite_id,
      status='matched',
      matched_at=v_assigned_at,
      price_brl=CASE WHEN v_req.currency='BRL' THEN v_req.price_minor::numeric/100 ELSE NULL END,
      price_minor=v_req.price_minor,
      currency=v_offer.currency,
      doctor_fee_minor=v_req.doctor_fee_minor,
      updated_at=v_assigned_at
  WHERE id=p_request_id AND status::text='searching';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'dispatch_request_claim_lost_after_offer_acceptance' USING ERRCODE='40001';
  END IF;

  UPDATE public.doctor_duty_status
  SET current_active_request_id=p_request_id,
      last_heartbeat_at=pg_catalog.now(),
      updated_at=pg_catalog.now()
  WHERE doctor_id=v_doctor.id;

  RETURN jsonb_build_object(
    'success',true,
    'code','MATCH_SUCCESSFUL',
    'request_id',p_request_id,
    'cloudflare_room_id',v_room_id,
    'call_id',v_call_id,
    'guest_invite_id',v_invite_id,
    'patient_dni',v_req.patient_dni,
    'patient_phone',v_req.patient_phone,
    'tier_requested',v_req.tier_requested,
    'requestId',p_request_id::text,
    'callId',v_call_id::text,
    'roomId',v_room_id,
    'guestInviteId',v_invite_id::text,
    'doctorId',v_doctor.id::text,
    'patientName',v_req.patient_name,
    'patientDni',v_req.patient_dni,
    'priceBrl',v_price_brl,
    'priceMinor',v_req.price_minor,
    'doctorFeeMinor',v_req.doctor_fee_minor,
    'currency',v_offer.currency,
    'assignedAt',v_assigned_at
  );
END;
$claim$;

REVOKE ALL ON FUNCTION app_private.claim_pharmacy_dispatch_offer_atomic(uuid,uuid,uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.claim_pharmacy_dispatch_offer_atomic(uuid,uuid,uuid)
  TO service_role;

CREATE OR REPLACE FUNCTION public.claim_pharmacy_request_tier(
  p_doctor_id uuid,
  p_request_id uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public','app_private','auth','pg_temp'
AS $claim$
BEGIN
  RETURN app_private.claim_pharmacy_dispatch_offer_atomic(
    p_doctor_id,p_request_id,NULL::uuid
  );
END;
$claim$;

CREATE OR REPLACE FUNCTION public.claim_dispatch_offer(p_offer_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public','app_private','auth','pg_temp'
AS $claim$
DECLARE
  v_request_id uuid;
  v_doctor_id uuid;
  v_result jsonb;
BEGIN
  SELECT o.dispatch_request_id,o.doctor_id
    INTO v_request_id,v_doctor_id
  FROM public.dispatch_offers o
  WHERE o.id=p_offer_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success',false,'error','offer_not_found');
  END IF;

  -- Keep the public Web RPC's security contract explicit. The shared atomic
  -- helper repeats every check after locking the request/doctor/offer rows.
  IF COALESCE(auth.jwt()->>'role','') <> 'service_role'
     AND NOT EXISTS (
       SELECT 1 FROM public.doctors d
       WHERE d.id=v_doctor_id
         AND d.user_id=auth.uid()
         AND auth.uid() IS NOT NULL
     ) THEN
    RAISE EXCEPTION 'No autorizado para aceptar esta oferta' USING ERRCODE='42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.doctors d
    WHERE d.id=v_doctor_id
      AND d.active IS TRUE
      AND app_private.is_doctor_dispatch_approved(d.id)
      AND NULLIF(btrim(d.license_number),'') IS NOT NULL
      AND upper(btrim(d.license_number)) !~ '^PENDING'
  ) THEN
    RETURN jsonb_build_object('success',false,'error','doctor_not_clinically_eligible');
  END IF;

  v_result := app_private.claim_pharmacy_dispatch_offer_atomic(
    v_doctor_id,v_request_id,p_offer_id
  );
  IF COALESCE(v_result->>'success','false') <> 'true' THEN
    RETURN v_result || jsonb_build_object(
      'error',COALESCE(v_result->>'error',v_result->>'code','claim_failed')
    );
  END IF;
  RETURN v_result;
EXCEPTION WHEN OTHERS THEN
  -- Preserve the legacy Web RPC contract. The exception block rolls back any
  -- subtransaction writes before returning a structured error to the client.
  RETURN jsonb_build_object('success',false,'error',SQLERRM);
END;
$claim$;

-- Preserve the existing client-facing grants; CREATE OR REPLACE keeps ACLs.
COMMIT;
