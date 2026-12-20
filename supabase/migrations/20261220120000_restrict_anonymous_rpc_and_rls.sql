-- #1051. Apply after the Gen-1 guest API rollout and after outstanding legacy
-- consultations drain. Gen-2 dispatch and its signed guest sessions are separate.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL search_path = pg_catalog;

-- A schema-local REVOKE cannot remove PostgreSQL's global PUBLIC default.
-- Only postgres creates application routines in the versioned migrations.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM anon;

-- Resolve overloads by OID. Leave extension members and platform schemas alone.
-- Existing trigger bindings do not require client EXECUTE on the trigger function.
DO $acl$
DECLARE
  f record;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure AS signature,
           p.prorettype IN ('trigger'::regtype, 'event_trigger'::regtype) AS is_trigger
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.prokind = 'f'
      AND has_function_privilege('anon', p.oid, 'EXECUTE')
      AND NOT EXISTS (
        SELECT FROM pg_depend d
        WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e'
      )
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', f.signature);
    IF has_function_privilege('anon', f.signature, 'EXECUTE') THEN
      RAISE EXCEPTION 'Anonymous EXECUTE inherited from another role on %', f.signature;
    END IF;
    IF f.is_trigger THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM authenticated', f.signature);
    END IF;
  END LOOP;
END;
$acl$;

-- Server maintenance and unused client helpers. Keep invoker helpers required by
-- triggers (community counters, external IDs, role selection) under caller RLS.
REVOKE EXECUTE ON FUNCTION
  public.mark_overdue_screenings(), public.format_user_id(bigint,text),
  public.find_nearby_health_centers(double precision,double precision,double precision,integer)
  FROM PUBLIC, anon, authenticated;

-- These RPCs need a user subject. Service jobs must not impersonate one.
REVOKE EXECUTE ON FUNCTION
  public.take_triage_case(uuid),
  public.search_doctor_eligible_patients(text,integer,text,uuid,uuid),
  public.get_or_create_p2p_chat_session(uuid,uuid,text),
  public.revoke_medical_record_authorization(uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION
  public.take_triage_case(uuid),
  public.search_doctor_eligible_patients(text,integer,text,uuid,uuid),
  public.get_or_create_p2p_chat_session(uuid,uuid,text),
  public.revoke_medical_record_authorization(uuid)
  TO authenticated;

-- Policy predicates are also used inside backend clinical operations.
REVOKE EXECUTE ON FUNCTION
  public.is_clinically_approved_doctor(),
  public.is_clinically_authorized_doctor_read(),
  public.is_clinically_authorized_doctor_read_for_patient(uuid),
  public.doctor_has_patient_read_access(uuid),
  public.has_clinical_legacy_patient_read_grant(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION
  public.is_clinically_approved_doctor(),
  public.is_clinically_authorized_doctor_read(),
  public.is_clinically_authorized_doctor_read_for_patient(uuid),
  public.doctor_has_patient_read_access(uuid),
  public.has_clinical_legacy_patient_read_grant(uuid)
  TO authenticated, service_role;

-- Both already use schema-qualified application objects. No trigger changes.
ALTER FUNCTION public.trg_schedule_appointment_reminders() SET search_path = '';
ALTER FUNCTION public.enqueue_notification(uuid,text,text,text,text,jsonb,text,timestamptz)
  SET search_path = '';

-- The clinical predicates distinguish approval from a temporary read grant.
-- Keep their callers' row policies intact, including unassigned guest offers.
-- A triage mutation needs the same MFA check as clinical table writes.
CREATE OR REPLACE FUNCTION public.take_triage_case(p_case_state_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_doctor_id uuid;
  v_doctor_country text;
  v_updated_count integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.mfa_admin_access() THEN
    RAISE insufficient_privilege;
  END IF;
  SELECT d.id,d.care_country
    INTO v_doctor_id,v_doctor_country
  FROM public.doctors d
  WHERE d.user_id=(SELECT auth.uid())
    AND d.active IS TRUE
  ORDER BY d.created_at DESC
  LIMIT 1;

  IF v_doctor_id IS NULL
     OR NOT app_private.is_doctor_dispatch_approved(v_doctor_id) THEN
    RAISE EXCEPTION 'doctor_not_clinically_approved' USING ERRCODE='42501';
  END IF;

  UPDATE public.clinical_case_states c
  SET assigned_doctor_id=v_doctor_id,
      triage_status='acknowledged',
      acknowledged_at=pg_catalog.now(),
      updated_at=pg_catalog.now()
  FROM public.patients p
  WHERE c.id=p_case_state_id
    AND p.id=c.patient_id
    AND p.care_country=v_doctor_country
    AND c.triage_status='pending'
    AND (c.assigned_doctor_id IS NULL OR c.assigned_doctor_id=v_doctor_id);

  GET DIAGNOSTICS v_updated_count=ROW_COUNT;
  IF v_updated_count=0 THEN
    RAISE EXCEPTION 'triage_case_unavailable_or_country_mismatch' USING ERRCODE='42501';
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.revoke_medical_record_authorization(p_authorization_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $fn$
DECLARE
  actor uuid := auth.uid();
BEGIN
  IF actor IS NULL OR p_authorization_id IS NULL OR NOT public.mfa_admin_access() THEN
    RAISE insufficient_privilege;
  END IF;
  UPDATE public.medical_record_authorizations a
     SET revoked_at = pg_catalog.now()
   WHERE a.id = p_authorization_id AND a.revoked_at IS NULL
     AND (a.authorized_by_user_id = actor OR EXISTS (
       SELECT FROM public.profiles p
       WHERE p.user_id = actor AND p.active AND p.deleted_at IS NULL
         AND p.role = 'platform_admin' AND public.is_platform_or_org_admin(actor)
     ));
  RETURN FOUND;
END;
$fn$;

-- Check the same relationship in either direction, including patient-initiated
-- chat. Keep the case key and return type used by the existing browser client.
CREATE OR REPLACE FUNCTION public.get_or_create_p2p_chat_session(
  target_patient_id uuid, target_doctor_id uuid, target_case_id text DEFAULT 'general_followup'
) RETURNS public.conversation_sessions
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $fn$
DECLARE
  actor uuid := auth.uid();
  chat_session public.conversation_sessions;
BEGIN
  IF actor IS NULL OR NOT public.mfa_admin_access() OR NOT EXISTS (
    SELECT FROM public.patients p
    JOIN public.doctors d ON d.id = target_doctor_id AND d.active
    WHERE p.id = target_patient_id AND p.active
      AND actor IN (p.user_id, d.user_id)
      AND (p.care_country IS NULL OR p.care_country = d.care_country)
      AND app_private.is_doctor_dispatch_approved(d.id)
      AND (EXISTS (
        SELECT FROM public.patient_care_team t
        WHERE t.patient_id = p.id AND t.doctor_id = d.id AND t.active
      ) OR EXISTS (
        SELECT FROM public.appointments a
        WHERE a.patient_id = p.id AND a.doctor_id = d.id AND a.deleted_at IS NULL
          AND a.status::text <> 'cancelled'
      ))
  ) THEN
    RAISE EXCEPTION 'chat_participants_not_allowed' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO chat_session FROM public.conversation_sessions
  WHERE patient_id = target_patient_id AND doctor_id = target_doctor_id
    AND case_id = target_case_id AND workflow_type = 'p2p_chat'
    AND channel = 'chat' AND status = 'active'
  ORDER BY started_at DESC LIMIT 1;
  IF NOT FOUND THEN
    INSERT INTO public.conversation_sessions
      (patient_id, doctor_id, case_id, status, channel, workflow_type)
    VALUES (target_patient_id, target_doctor_id, target_case_id, 'active', 'chat', 'p2p_chat')
    RETURNING * INTO chat_session;
  END IF;
  RETURN chat_session;
END;
$fn$;

-- Keep the cursor and projection from 20261201201500. Reject ended links and
-- apply the clinical gate before reading private identities or profile details.
CREATE OR REPLACE FUNCTION public.search_doctor_eligible_patients(
  p_query text DEFAULT NULL,
  p_limit integer DEFAULT 20,
  p_cursor_sort text DEFAULT NULL,
  p_cursor_patient_id uuid DEFAULT NULL,
  p_patient_id uuid DEFAULT NULL
)
RETURNS TABLE (
  patient_id uuid,
  full_name text,
  dni text,
  birth_date text,
  avatar_url text,
  contact text,
  coverage_name text,
  sort_key text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_doctor_id uuid;
  v_doctor_country text;
  v_license_type text;
  v_uf_brazil text;
  v_globally_approved boolean;
  v_page_size integer := LEAST(GREATEST(COALESCE(p_limit, 20), 1), 50);
  v_fetch_limit integer := v_page_size + 1;
  v_norm_query text := app_private.normalize_patient_search_text(p_query);
  v_escaped_query text := app_private.escape_like_pattern(v_norm_query);
  v_query_digits text := app_private.normalize_document_digits(p_query);
  v_cursor_sort text := NULLIF(p_cursor_sort, '');
BEGIN
  IF v_uid IS NULL OR NOT public.mfa_admin_access() THEN
    RETURN;
  END IF;

  SELECT d.id, d.care_country, d.license_type, d.uf_brazil
    INTO v_doctor_id, v_doctor_country, v_license_type, v_uf_brazil
  FROM public.doctors d
  WHERE d.user_id = v_uid
    AND d.active IS TRUE
  LIMIT 1;

  IF v_doctor_id IS NULL THEN
    RETURN;
  END IF;

  v_doctor_country := CASE
    WHEN upper(btrim(COALESCE(v_doctor_country, ''))) IN ('AR', 'BR')
      THEN upper(btrim(v_doctor_country))
    WHEN upper(btrim(COALESCE(v_license_type, ''))) = 'CRM'
      OR NULLIF(btrim(COALESCE(v_uf_brazil, '')), '') IS NOT NULL
      THEN 'BR'
    WHEN NULLIF(btrim(COALESCE(v_license_type, '')), '') IS NOT NULL
      THEN 'AR'
    ELSE NULL
  END;

  v_globally_approved := public.is_clinically_approved_doctor();

  RETURN QUERY
  WITH authorized_links AS (
    SELECT pct.patient_id
    FROM public.patient_care_team pct
    WHERE pct.doctor_id = v_doctor_id
      AND pct.active IS TRUE
      AND (p_patient_id IS NULL OR pct.patient_id = p_patient_id)
    UNION
    SELECT dp.patient_id
    FROM public.doctor_patient dp
    WHERE dp.doctor_id = v_doctor_id
      AND dp.status = 'active' AND dp.ended_at IS NULL
      AND (p_patient_id IS NULL OR dp.patient_id = p_patient_id)
    UNION
    SELECT a.patient_id
    FROM public.appointments a
    WHERE a.doctor_id = v_doctor_id
      AND a.patient_id IS NOT NULL
      AND a.deleted_at IS NULL
      AND a.status::text <> 'cancelled'
      AND (p_patient_id IS NULL OR a.patient_id = p_patient_id)
    UNION
    SELECT r.patient_id
    FROM public.pharmacy_dispatch_requests r
    WHERE r.assigned_doctor_id = v_doctor_id
      AND r.patient_id IS NOT NULL
      AND r.status IN ('matched', 'in_call', 'transferring', 'transferred', 'completed')
      AND (p_patient_id IS NULL OR r.patient_id = p_patient_id)
    UNION
    SELECT r2.patient_id
    FROM public.pharmacy_dispatch_requests r2
    WHERE r2.previous_doctor_id = v_doctor_id
      AND r2.patient_id IS NOT NULL
      AND r2.status IN ('matched', 'in_call', 'transferring', 'transferred', 'completed')
      AND (p_patient_id IS NULL OR r2.patient_id = p_patient_id)
    UNION
    SELECT ppi.patient_id
    FROM public.patient_private_identities ppi
    WHERE ppi.doctor_id = v_doctor_id
      AND (p_patient_id IS NULL OR ppi.patient_id = p_patient_id)
  ),
  eligible AS MATERIALIZED (
    SELECT al.patient_id FROM authorized_links al
    WHERE v_globally_approved OR public.has_clinical_legacy_patient_read_grant(al.patient_id)
  ),
  hydrated AS (
    SELECT
      p.id AS row_patient_id,
      COALESCE(
        NULLIF(pg_catalog.btrim(COALESCE(pr.first_name, '') || ' ' || COALESCE(pr.last_name, '')), ''),
        NULLIF(pg_catalog.btrim(COALESCE(p.official_full_name, '')), ''),
        NULLIF(pg_catalog.btrim(COALESCE(ev.full_name, '')), ''),
        'Paciente #' || pg_catalog.left(p.id::text, 6)
      ) AS resolved_full_name,
      CASE
        WHEN v_doctor_country = 'BR' THEN COALESCE(
          NULLIF(pg_catalog.btrim(COALESCE(p.cpf, '')), ''),
          NULLIF(pg_catalog.btrim(COALESCE(ev.document_number, '')), ''),
          NULLIF(pg_catalog.btrim(COALESCE(p.dni, '')), '')
        )
        ELSE COALESCE(
          NULLIF(pg_catalog.btrim(COALESCE(p.dni, '')), ''),
          NULLIF(pg_catalog.btrim(COALESCE(ev.document_number, '')), ''),
          NULLIF(pg_catalog.btrim(COALESCE(p.cpf, '')), '')
        )
      END AS resolved_dni,
      COALESCE(
        NULLIF(pg_catalog.btrim(COALESCE(p.birth_date::text, '')), ''),
        NULLIF(pg_catalog.btrim(COALESCE(ev.birth_date::text, '')), '')
      ) AS resolved_birth_date,
      NULLIF(pg_catalog.btrim(COALESCE(pr.avatar_url, '')), '') AS resolved_avatar_url,
      COALESCE(
        NULLIF(pg_catalog.btrim(COALESCE(pr.phone, '')), ''),
        NULLIF(pg_catalog.btrim(COALESCE(pr.email, '')), ''),
        NULLIF(pg_catalog.btrim(COALESCE(ev.phone, '')), ''),
        NULLIF(pg_catalog.btrim(COALESCE(ev.email, '')), '')
      ) AS resolved_contact,
      NULLIF(pg_catalog.btrim(COALESCE(p.puco_coverage_name, '')), '') AS resolved_coverage,
      pg_catalog.lower(COALESCE(pr.email, ev.email, '')) AS norm_email,
      app_private.normalize_document_digits(COALESCE(p.cpf, '')) AS cpf_digits,
      app_private.normalize_document_digits(COALESCE(p.dni, '')) AS dni_digits,
      app_private.normalize_document_digits(COALESCE(ev.document_number, '')) AS ev_doc_digits,
      app_private.normalize_document_digits(COALESCE(p.official_cuil, p.cuil, '')) AS cuil_digits,
      app_private.normalize_document_digits(COALESCE(pr.phone, ev.phone, '')) AS phone_digits
    FROM eligible al
    JOIN public.patients p
      ON p.id = al.patient_id
     AND p.active IS TRUE
    LEFT JOIN public.profiles pr
      ON pr.user_id = p.user_id
    LEFT JOIN LATERAL (
      SELECT
        ppi.full_name,
        ppi.document_number,
        ppi.birth_date,
        ppi.phone,
        ppi.email
      FROM public.patient_private_identities ppi
      WHERE ppi.patient_id = p.id
        AND ppi.doctor_id = v_doctor_id
      ORDER BY ppi.updated_at DESC
      LIMIT 1
    ) ev ON TRUE
    WHERE (
      v_doctor_country IS NULL
      OR p.care_country IS NULL
      OR upper(pg_catalog.btrim(p.care_country)) = v_doctor_country
    )
  ),
  keyed AS (
    SELECT
      h.row_patient_id,
      h.resolved_full_name,
      h.resolved_dni,
      h.resolved_birth_date,
      h.resolved_avatar_url,
      h.resolved_contact,
      h.resolved_coverage,
      app_private.normalize_patient_search_text(h.resolved_full_name) AS computed_sort_key,
      h.norm_email,
      h.cpf_digits,
      h.dni_digits,
      h.ev_doc_digits,
      h.cuil_digits,
      h.phone_digits
    FROM hydrated h
  )
  SELECT
    k.row_patient_id AS patient_id,
    k.resolved_full_name AS full_name,
    k.resolved_dni AS dni,
    k.resolved_birth_date AS birth_date,
    k.resolved_avatar_url AS avatar_url,
    k.resolved_contact AS contact,
    k.resolved_coverage AS coverage_name,
    k.computed_sort_key AS sort_key
  FROM keyed k
  WHERE (
    v_norm_query = ''
    OR k.computed_sort_key LIKE '%' || v_escaped_query || '%' ESCAPE '\'
    OR k.norm_email LIKE '%' || v_escaped_query || '%' ESCAPE '\'
    OR (
      v_query_digits <> ''
      AND (
        k.cpf_digits LIKE '%' || v_query_digits || '%'
        OR k.dni_digits LIKE '%' || v_query_digits || '%'
        OR k.ev_doc_digits LIKE '%' || v_query_digits || '%'
        OR k.cuil_digits LIKE '%' || v_query_digits || '%'
        OR k.phone_digits LIKE '%' || v_query_digits || '%'
      )
    )
  )
    AND (
      v_cursor_sort IS NULL
      OR p_cursor_patient_id IS NULL
      OR (k.computed_sort_key, k.row_patient_id) > (v_cursor_sort, p_cursor_patient_id)
    )
  ORDER BY k.computed_sort_key ASC, k.row_patient_id ASC
  LIMIT v_fetch_limit;
END;
$function$;

-- Gen-1 guest sessions. Preserve the opaque UUID wire format used by Android.
-- The client receives a fresh capability, never the doctor-visible row ID.
-- An indexed digest in existing metadata binds the capability to one request.
CREATE UNIQUE INDEX IF NOT EXISTS pharmacy_consultation_guest_session_idx
  ON public.pharmacy_consultation_requests ((metadata->>'guest_session_sha256'))
  WHERE metadata->>'guest_session_sha256' IS NOT NULL;

-- Reuse the distributed limiter. A bounded bucket limits storage even for
-- invalid random handles. Forwarding headers are only a throttle hint, never
-- authorization. No IP, subject or session value is stored in the limiter.
CREATE OR REPLACE FUNCTION app_private.check_guest_rpc_budget(
  operation text, max_attempts integer, backend_scope text DEFAULT NULL
) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $fn$
DECLARE
  headers jsonb := NULLIF(pg_catalog.current_setting('request.headers', true), '')::jsonb;
  bucket integer;
  scope_key text;
BEGIN
  IF COALESCE(auth.role(), '') NOT IN ('anon', 'authenticated', 'service_role')
     OR (auth.role() = 'authenticated' AND auth.uid() IS NULL) THEN
    RAISE insufficient_privilege;
  END IF;
  -- Verified backend capacity queries are also used by payment preflight.
  IF auth.role() = 'service_role' AND operation = 'capacity' THEN
    RETURN;
  END IF;
  bucket := pg_catalog.hashtext(COALESCE(
    CASE WHEN auth.role() = 'service_role' THEN backend_scope END, auth.uid()::text, headers->>'cf-connecting-ip',
    pg_catalog.split_part(headers->>'x-forwarded-for', ',', -1), 'gateway')) & 4095;
  scope_key := pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(
    'guest-rpc/' || operation || '/' || bucket::text, 'UTF8')), 'hex');
  IF NOT EXISTS (
    SELECT FROM public.consume_guest_recovery_rate_limit(scope_key, max_attempts, 60) r
    WHERE r.allowed
  ) THEN
    RAISE EXCEPTION 'guest_rate_limited' USING ERRCODE = 'PT429';
  END IF;
END;
$fn$;
REVOKE ALL ON FUNCTION app_private.check_guest_rpc_budget(text,integer,text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.create_pharmacy_consultation_request(
  p_pharmacy_id uuid, p_pharmacy_name text, p_patient_dni text, p_patient_name text,
  p_patient_phone text, p_reason text, p_care_country text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $fn$
DECLARE
  session_id uuid := pg_catalog.gen_random_uuid();
  pharmacy_label text;
  country text;
  phone_digits text;
  created timestamptz;
BEGIN
  IF pg_catalog.length(p_care_country)>8 OR NULLIF(pg_catalog.btrim(p_patient_dni),'') IS NULL OR length(p_patient_dni)>32
     OR NULLIF(pg_catalog.btrim(p_patient_name),'') IS NULL OR length(p_patient_name)>120
     OR NULLIF(pg_catalog.btrim(p_patient_phone),'') IS NULL OR length(p_patient_phone)>32
     OR NULLIF(pg_catalog.btrim(p_reason),'') IS NULL OR length(p_reason)>1000
     OR length(p_pharmacy_name)>160 THEN
    RAISE EXCEPTION 'invalid_pharmacy_request_payload' USING ERRCODE='22023';
  END IF;
  phone_digits := pg_catalog.regexp_replace(p_patient_phone,'\D','','g');
  country := pg_catalog.upper(COALESCE(NULLIF(pg_catalog.btrim(p_care_country),''),
    CASE WHEN phone_digits LIKE '55%' THEN 'BR'
         WHEN phone_digits LIKE '598%' THEN 'UY' ELSE 'AR' END));
  IF country NOT IN ('AR','BR') OR phone_digits = '' THEN
    RAISE EXCEPTION 'invalid_pharmacy_request_payload' USING ERRCODE='22023';
  END IF;
  PERFORM app_private.check_guest_rpc_budget('create', 12, phone_digits);
  IF p_pharmacy_id IS NOT NULL THEN
    SELECT ph.name INTO pharmacy_label FROM public.pharmacies ph
    WHERE ph.id = p_pharmacy_id AND ph.active AND ph.deleted_at IS NULL
      AND (ph.care_country IS NULL OR ph.care_country = country);
    IF NOT FOUND THEN
      RAISE EXCEPTION 'invalid_pharmacy_request_payload' USING ERRCODE='22023';
    END IF;
  END IF;

  INSERT INTO public.pharmacy_consultation_requests
    (pharmacy_id, pharmacy_name, patient_dni, patient_name, patient_phone, reason,
     status, care_country, metadata)
  VALUES (p_pharmacy_id, COALESCE(pharmacy_label, NULLIF(pg_catalog.btrim(p_pharmacy_name),''),'Farmacia'),
    pg_catalog.btrim(p_patient_dni), pg_catalog.btrim(p_patient_name),
    pg_catalog.btrim(p_patient_phone), pg_catalog.btrim(p_reason), 'pending', country,
    pg_catalog.jsonb_build_object('guest_session_sha256',
      pg_catalog.encode(pg_catalog.sha256(pg_catalog.uuid_send(session_id)), 'hex')))
  RETURNING created_at INTO created;

  RETURN pg_catalog.jsonb_build_object('id', session_id, 'status', 'pending', 'created_at', created,
    'queue_position', (SELECT count(*) FROM public.pharmacy_consultation_requests q
      WHERE q.status='pending' AND q.care_country=country AND q.created_at<=created));
END;
$fn$;

CREATE OR REPLACE FUNCTION public.get_pharmacy_consultation_request_status(p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $fn$
DECLARE
  result jsonb;
BEGIN
  PERFORM app_private.check_guest_rpc_budget('status', 120, p_request_id::text);
  SELECT pg_catalog.jsonb_build_object(
    'found', true, 'id', p_request_id, 'status', r.status,
    'queue_position', CASE WHEN r.status='pending' THEN (
      SELECT count(*)::integer FROM public.pharmacy_consultation_requests q
      WHERE q.status='pending' AND q.care_country=r.care_country AND q.created_at<=r.created_at
    ) ELSE 0 END,
    'room_id', CASE WHEN r.status IN ('assigned','in_call') THEN r.room_id END,
    'guest_invite_id', CASE WHEN r.status IN ('assigned','in_call') THEN r.guest_invite_id END,
    'created_at', r.created_at, 'assigned_at', r.assigned_at
  ) INTO result
  FROM public.pharmacy_consultation_requests r
  WHERE r.metadata->>'guest_session_sha256' =
    pg_catalog.encode(pg_catalog.sha256(pg_catalog.uuid_send(p_request_id)), 'hex')
  LIMIT 1;
  RETURN COALESCE(result, pg_catalog.jsonb_build_object('found', false));
END;
$fn$;

CREATE OR REPLACE FUNCTION public.cancel_pharmacy_consultation_request(
  p_request_id uuid, p_reason text DEFAULT 'cancelled_by_user'
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $fn$
BEGIN
  PERFORM app_private.check_guest_rpc_budget('cancel', 12, p_request_id::text);
  IF length(p_reason) > 80 THEN
    RAISE EXCEPTION 'invalid_cancellation_reason' USING ERRCODE = '22023';
  END IF;
  UPDATE public.pharmacy_consultation_requests
  SET status='cancelled',
      metadata = pg_catalog.jsonb_set(metadata, '{cancellation_reason}', '"cancelled_by_user"'::jsonb)
  WHERE metadata->>'guest_session_sha256' =
    pg_catalog.encode(pg_catalog.sha256(pg_catalog.uuid_send(p_request_id)), 'hex')
    AND status='pending';
  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('success',false,'error','request_not_found_or_not_pending');
  END IF;
  RETURN pg_catalog.jsonb_build_object('success',true,'request_id',p_request_id);
END;
$fn$;

CREATE OR REPLACE FUNCTION public.get_country_on_duty_capacity(p_care_country text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_count integer;
BEGIN
  IF p_care_country IS NULL OR p_care_country NOT IN ('AR', 'BR') THEN
    RETURN 0;
  END IF;

  PERFORM app_private.check_guest_rpc_budget('capacity', 120);
  SELECT COUNT(*)::integer
    INTO v_count
  FROM public.doctors d
  JOIN public.doctor_duty_status s ON s.doctor_id = d.id
  WHERE d.care_country = p_care_country
    AND d.active IS TRUE
    AND app_private.is_doctor_dispatch_approved(d.id)
    AND NULLIF(pg_catalog.btrim(d.license_number), '') IS NOT NULL
    AND pg_catalog.upper(pg_catalog.btrim(d.license_number)) !~ '^PENDING'
    AND s.is_on_duty IS TRUE
    AND app_private.has_doctor_dispatch_presence(d.id)
    AND s.current_active_request_id IS NULL
    AND (
      s.active_tiers IS NULL
      OR pg_catalog.cardinality(s.active_tiers) = 0
      OR 'general'::public.dispatch_tier_category = ANY(s.active_tiers)
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.dispatch_offers o
      WHERE o.doctor_id = d.id
        AND o.status = 'pending'
        AND o.expires_at > pg_catalog.now()
    );

  RETURN COALESCE(v_count, 0);
END;
$function$;

-- Exact exceptions documented in docs/security/rpc-anon-1051.md.
-- A new overload does not inherit these grants.
REVOKE EXECUTE ON FUNCTION
  public.create_pharmacy_consultation_request(uuid,text,text,text,text,text,text),
  public.get_pharmacy_consultation_request_status(uuid),
  public.cancel_pharmacy_consultation_request(uuid,text),
  public.get_country_on_duty_capacity(text)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION
  public.create_pharmacy_consultation_request(uuid,text,text,text,text,text,text),
  public.get_pharmacy_consultation_request_status(uuid),
  public.cancel_pharmacy_consultation_request(uuid,text),
  public.get_country_on_duty_capacity(text)
  TO anon, authenticated, service_role;

-- Restrict the table layer independently. Do not rewrite any existing policy
-- predicate, grant access to a new role or alter an MFA trigger.
REVOKE ALL ON TABLE
  public.pharmacy_consultation_requests, public.pharmacy_dispatch_requests,
  public.doctor_duty_status, public.dispatch_offers, public.clinical_case_states,
  public.medical_record_authorizations, public.conversation_sessions,
  public.conversation_events, public.patients, public.profiles, public.doctors,
  public.patient_private_identities, public.doctor_patient, public.patient_care_team,
  public.appointments, public.patient_screenings, public.user_roles
  FROM PUBLIC, anon;

-- The doctor queue can advance consultations without replacing the guest
-- capability digest or altering patient input. Backend privileges stay intact.
REVOKE UPDATE ON public.pharmacy_consultation_requests FROM authenticated;
GRANT UPDATE (doctor_id, status, call_id, room_id, guest_invite_id, assigned_at, completed_at)
  ON public.pharmacy_consultation_requests TO authenticated;

-- Remove redundant anonymous grants only where RLS already defaults to deny
-- for the operation. Preserve public read models and explicit guest policies.
DO $rls$
DECLARE
  item record;
BEGIN
  FOR item IN
    SELECT c.oid::regclass AS relation, string_agg(op.priv, ', ') AS privileges
    FROM pg_class c
    CROSS JOIN (VALUES ('r','SELECT'),('a','INSERT'),('w','UPDATE'),('d','DELETE')) op(cmd,priv)
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r','p')
      AND c.relrowsecurity
      AND has_table_privilege('anon', c.oid, op.priv)
      AND NOT EXISTS (
        SELECT FROM pg_depend d
        WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.deptype = 'e'
      )
      AND NOT EXISTS (
        SELECT FROM pg_policy pol
        WHERE pol.polrelid = c.oid AND pol.polpermissive
          AND pol.polcmd::text IN ('*', op.cmd)
          AND (0 = ANY(pol.polroles) OR 'anon'::regrole = ANY(pol.polroles))
      )
    GROUP BY c.oid
  LOOP
    EXECUTE format('REVOKE %s ON TABLE %s FROM PUBLIC, anon', item.privileges, item.relation);
  END LOOP;
END;
$rls$;

ALTER VIEW public.user_identifiers SET (security_invoker = true);
ALTER VIEW public.jordan_reconciliation_status SET (security_invoker = true);
REVOKE ALL ON public.user_identifiers, public.jordan_reconciliation_status, public.v_db_health
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_db_health TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
