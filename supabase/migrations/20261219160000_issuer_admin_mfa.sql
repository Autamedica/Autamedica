BEGIN;

-- Only the service-role ceremony RPC below may handle factor material.
CREATE SCHEMA IF NOT EXISTS app_private;
CREATE TABLE app_private.mfa_accounts (
  user_id uuid PRIMARY KEY REFERENCES auth.users ON DELETE CASCADE,
  passkey jsonb,
  totp_seed text,
  last_step bigint,
  recovery_hashes text[] NOT NULL DEFAULT '{}',
  revoked boolean NOT NULL DEFAULT false,
  backup_hash text,
  backup_until timestamptz,
  replacement_session uuid,
  replacement_until timestamptz,
  window_start timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0
);
CREATE TABLE app_private.mfa_sessions (
  session_id uuid PRIMARY KEY REFERENCES auth.sessions ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES app_private.mfa_accounts ON DELETE CASCADE,
  verified_until timestamptz,
  issue_proof uuid,
  issue_scope text,
  confirmed_at timestamptz,
  challenge_id uuid,
  operation text,
  material jsonb,
  expires_at timestamptz,
  claimed boolean NOT NULL DEFAULT false
);
CREATE INDEX mfa_sessions_user_idx ON app_private.mfa_sessions(user_id);
-- A reservation precedes any signing side effect. Only the document trigger
-- can mark it issued, in the same transaction as the clinical write. Keep
-- historical evidence even after logout, device rotation or account deletion.
CREATE TABLE app_private.mfa_issuances (
  reservation_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  session_id uuid NOT NULL,
  scope text NOT NULL,
  document_id uuid,
  external_id text,
  credential_id text NOT NULL,
  confirmed_at timestamptz NOT NULL,
  reserved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  issued_at timestamptz
);
CREATE INDEX mfa_issuances_doc_idx ON app_private.mfa_issuances(document_id,issued_at);
ALTER TABLE app_private.mfa_issuances ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app_private.mfa_issuances FROM PUBLIC, anon, authenticated, service_role;
CREATE TABLE app_private.mfa_events (
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  actor uuid NOT NULL,
  subject uuid NOT NULL,
  event text NOT NULL
);
ALTER TABLE app_private.mfa_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_private.mfa_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_private.mfa_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app_private.mfa_accounts, app_private.mfa_sessions, app_private.mfa_events
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION app_private.mfa_valid(p_user uuid, p_session uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT FROM app_private.mfa_sessions m
    JOIN app_private.mfa_accounts a ON a.user_id = m.user_id
    JOIN auth.sessions s ON s.id = m.session_id AND s.user_id = m.user_id
    WHERE m.user_id = p_user AND m.session_id = p_session AND NOT a.revoked AND a.passkey IS NOT NULL
      AND m.verified_until > statement_timestamp()
      AND (s.not_after IS NULL OR s.not_after > statement_timestamp())
  );
$$;
REVOKE ALL ON FUNCTION app_private.mfa_valid(uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;

-- No user/session parameters. PostgREST verifies the JWT before resolving either RPC.
CREATE FUNCTION public.mfa_session_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT id FROM auth.sessions WHERE user_id = auth.uid()
    AND id = (auth.jwt()->>'session_id')::uuid AND auth.role() = 'authenticated'
    AND (not_after IS NULL OR not_after > statement_timestamp());
$$;
CREATE FUNCTION public.mfa_verified_session()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.mfa_session_id() WHERE app_private.mfa_valid(auth.uid(), public.mfa_session_id());
$$;
REVOKE ALL ON FUNCTION public.mfa_session_id(), public.mfa_verified_session() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.mfa_session_id(), public.mfa_verified_session() TO authenticated;

-- Serialize all changes per account. Reserve an attempt BEFORE verification
-- (including aborted requests). A claim cannot be completed after replacement,
-- revocation, expiry or a second request consuming that challenge.
CREATE FUNCTION public.mfa_action(p_user uuid, p_session uuid, p_action text, p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  a app_private.mfa_accounts;
  s app_private.mfa_sessions;
  t timestamptz;
  target uuid;
  token uuid;
  scope_name text;
  backup boolean;
  op text;
  enrolled boolean;
  verified boolean;
  can_enroll boolean;
  fresh boolean;
  admin_ok boolean;
  denied constant jsonb := '{"error":"denied"}';
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RETURN denied; END IF;
  SELECT created_at > clock_timestamp() - interval '15 minutes' INTO fresh
    FROM auth.sessions WHERE id = p_session AND user_id = p_user
      AND (not_after IS NULL OR not_after > clock_timestamp());
  IF NOT FOUND THEN RETURN denied; END IF;
  INSERT INTO app_private.mfa_accounts(user_id) VALUES (p_user) ON CONFLICT DO NOTHING;
  SELECT * INTO STRICT a FROM app_private.mfa_accounts WHERE user_id = p_user FOR UPDATE;
  t := clock_timestamp();
  verified := app_private.mfa_valid(p_user,p_session);
  enrolled := a.passkey IS NOT NULL OR a.totp_seed IS NOT NULL;
  can_enroll := CASE WHEN a.revoked THEN
      coalesce(a.replacement_session = p_session AND a.replacement_until > t, false)
    WHEN enrolled THEN verified ELSE coalesce(fresh,false) END;
  admin_ok := verified AND EXISTS (
    SELECT FROM public.profiles WHERE user_id = p_user AND active IS TRUE
      AND role::text IN ('admin','platform_admin')
  ) AND NOT EXISTS (
    SELECT FROM auth.users WHERE id = p_user AND raw_app_meta_data->>'role' = 'farmalink_auditor'
  );
  IF p_action = 'status' THEN
    RETURN jsonb_build_object('verified',verified,'canEnroll',can_enroll,'admin',admin_ok,
      'passkey',a.passkey IS NOT NULL,'totp',a.totp_seed IS NOT NULL,'revoked',a.revoked);
  END IF;

  IF p_action IN ('bind_draft','reserve') THEN
    -- The API computes the expected scope itself. The browser only supplies
    -- the random proof returned after verification, never the reservation.
    scope_name := p_data->>'scope';
    IF NOT verified OR scope_name IS NULL OR EXISTS (
      SELECT FROM auth.users WHERE id=p_user AND raw_app_meta_data->>'role'='farmalink_auditor'
    ) THEN RETURN denied; END IF;
    SELECT * INTO s FROM app_private.mfa_sessions
      WHERE session_id=p_session AND user_id=p_user AND issue_scope=scope_name
        AND issue_proof=(p_data->>'proof')::uuid AND confirmed_at > t-interval '90 seconds';
    IF NOT FOUND THEN RETURN denied; END IF;
    target := (p_data->>'document')::uuid;
    IF split_part(scope_name,':',1) IN ('prescription','recovery','certificate','firmar','order','order_update')
      AND split_part(scope_name,':',2) IS DISTINCT FROM target::text THEN RETURN denied; END IF;
    IF p_action='bind_draft' THEN
      -- The mobile gateway creates the UUID for the exact request body
      -- confirmed by the user. Rotate the proof without extending its age.
      IF target IS NULL OR scope_name !~ '^edge_prescription:[0-9a-f]{64}$' THEN RETURN denied; END IF;
      UPDATE app_private.mfa_sessions SET issue_scope='prescription:'||target,
        issue_proof=gen_random_uuid() WHERE session_id=p_session RETURNING issue_proof INTO token;
      RETURN jsonb_build_object('proof',token);
    END IF;
    UPDATE app_private.mfa_sessions SET issue_proof=NULL,issue_scope=NULL,confirmed_at=NULL
      WHERE session_id=p_session;
    INSERT INTO app_private.mfa_issuances(user_id,session_id,scope,document_id,external_id,credential_id,confirmed_at)
      VALUES(p_user,p_session,scope_name,target,p_data->>'external',a.passkey->>'id',s.confirmed_at)
      RETURNING reservation_id INTO token;
    RETURN jsonb_build_object('reservation',token);
  END IF;

  IF p_action = 'revoke' THEN
    target := (p_data->>'target')::uuid;
    IF NOT admin_ok OR target IS NULL OR target = p_user THEN
      INSERT INTO app_private.mfa_events VALUES (t,p_user,p_user,'revocation_denied');
      RETURN denied;
    END IF;
    -- Never turn a reset into first enrollment. Retain only hashed recovery codes.
    UPDATE app_private.mfa_accounts SET revoked = true, passkey = NULL,
      totp_seed = NULL, last_step = NULL, replacement_session = NULL, replacement_until = NULL
      WHERE user_id = target AND NOT revoked AND passkey IS NOT NULL;
    IF NOT FOUND THEN RETURN denied; END IF;
    DELETE FROM app_private.mfa_sessions WHERE user_id = target;
    INSERT INTO app_private.mfa_events VALUES (t,p_user,target,'revoked');
    RETURN '{"ok":true}';
  END IF;

  IF p_action IN ('claim','recover') THEN
    IF a.window_start <= t - interval '5 minutes' THEN
      UPDATE app_private.mfa_accounts SET window_start = t, attempts = 1 WHERE user_id = p_user;
    ELSIF a.attempts >= 5 THEN
      INSERT INTO app_private.mfa_events VALUES (t,p_user,p_user,'rate_limited');
      RETURN '{"error":"limited"}';
    ELSE
      UPDATE app_private.mfa_accounts SET attempts = attempts + 1 WHERE user_id = p_user;
    END IF;
    IF p_action = 'recover' THEN
      backup := coalesce(a.backup_hash=p_data->>'hash' AND a.backup_until > t,false);
      IF NOT a.revoked OR fresh IS NOT TRUE OR
        NOT (backup OR coalesce((p_data->>'hash') = ANY(a.recovery_hashes),false)) THEN
        INSERT INTO app_private.mfa_events VALUES (t,p_user,p_user,'recovery_denied');
        RETURN denied;
      END IF;
      UPDATE app_private.mfa_accounts SET
        backup_hash=NULL, backup_until=NULL, recovery_hashes = array_remove(recovery_hashes,p_data->>'hash'),
        replacement_session = p_session, replacement_until = t + interval '10 minutes'
        WHERE user_id = p_user;
      DELETE FROM app_private.mfa_sessions WHERE user_id = p_user;
      INSERT INTO app_private.mfa_events VALUES (t,p_user,p_user,'replacement_authorized');
      RETURN '{"ok":true}';
    END IF;
  END IF;

  IF p_action = 'begin' THEN
    op := p_data->>'op';
    IF op IS NULL OR op NOT IN ('register','setup','passkey','totp')
      OR (op IN ('register','setup') AND NOT can_enroll)
      OR (op = 'register' AND a.passkey IS NOT NULL)
      OR (op = 'setup' AND (a.totp_seed IS NOT NULL OR NOT verified))
      OR (op = 'totp' AND fresh IS NOT TRUE)
      OR (op = 'passkey' AND a.passkey IS NULL)
      OR (op = 'totp' AND a.totp_seed IS NULL) THEN RETURN denied; END IF;
    INSERT INTO app_private.mfa_sessions(session_id,user_id,challenge_id,operation,material,expires_at)
      VALUES(p_session,p_user,gen_random_uuid(),op,p_data->'material',t+interval '3 minutes')
      ON CONFLICT(session_id) DO UPDATE SET challenge_id=excluded.challenge_id,
        operation=op,material=excluded.material,expires_at=excluded.expires_at,claimed=false,
        issue_proof=NULL,issue_scope=NULL,confirmed_at=NULL
      RETURNING * INTO s;
    INSERT INTO app_private.mfa_events VALUES (t,p_user,p_user,op||'_started');
    RETURN jsonb_build_object('id',s.challenge_id,'credentialId',a.passkey->>'id');
  END IF;

  SELECT * INTO s FROM app_private.mfa_sessions WHERE session_id=p_session AND user_id=p_user;
  IF NOT FOUND OR s.challenge_id IS NULL OR s.challenge_id IS DISTINCT FROM (p_data->>'id')::uuid
    OR s.expires_at <= t OR (s.operation IN ('register','confirm','setup') AND NOT can_enroll) THEN
    INSERT INTO app_private.mfa_events VALUES (t,p_user,p_user,'challenge_denied');
    RETURN denied;
  END IF;
  op := s.operation;
  IF p_action = 'claim' THEN
    IF s.claimed THEN RETURN denied; END IF;
    UPDATE app_private.mfa_sessions SET claimed=true WHERE session_id=p_session;
    RETURN jsonb_build_object('op',op,'material',s.material,'passkey',
      CASE WHEN op='passkey' THEN a.passkey END,'seed',CASE WHEN op='totp' THEN a.totp_seed END);
  END IF;
  IF NOT s.claimed THEN RETURN denied; END IF;
  IF p_action = 'confirm' AND op = 'register' THEN
    -- Registration alone is never a proof. Require a signed assertion with UV.
    UPDATE app_private.mfa_sessions SET challenge_id=gen_random_uuid(),operation='confirm',
      claimed=false,material=p_data->'material',expires_at=t+interval '3 minutes'
      WHERE session_id=p_session RETURNING * INTO s;
    RETURN jsonb_build_object('id',s.challenge_id);
  END IF;
  UPDATE app_private.mfa_sessions SET challenge_id=NULL,material=NULL,operation=NULL,
    claimed=false,expires_at=NULL WHERE session_id=p_session;
  IF p_action IS DISTINCT FROM 'finish' OR op NOT IN ('confirm','setup','passkey','totp')
    OR (op='confirm' AND a.passkey IS NOT NULL) OR (op='setup' AND a.totp_seed IS NOT NULL)
    OR (op IN ('totp','setup') AND (p_data->>'step' IS NULL OR (p_data->>'step')::bigint <= coalesce(a.last_step,-1)))
    OR (op IN ('confirm','passkey') AND (p_data->>'counter' IS NULL OR
      (op='passkey' AND (a.passkey->>'counter')::bigint > 0 AND
        (p_data->>'counter')::bigint <= (a.passkey->>'counter')::bigint))) THEN
    INSERT INTO app_private.mfa_events VALUES (t,p_user,p_user,op||'_failed');
    RETURN denied;
  END IF;
  IF op IN ('setup','confirm') THEN
    IF NOT enrolled AND jsonb_array_length(p_data->'hashes') IS DISTINCT FROM 8 THEN RETURN denied; END IF;
    UPDATE app_private.mfa_accounts SET revoked=false,replacement_session=NULL,replacement_until=NULL,
      recovery_hashes=CASE WHEN enrolled THEN recovery_hashes ELSE
        ARRAY(SELECT jsonb_array_elements_text(p_data->'hashes')) END,
      totp_seed=CASE WHEN op='setup' THEN s.material->>'seed' ELSE totp_seed END,
      passkey=CASE WHEN op='confirm' THEN s.material->'passkey' ELSE passkey END WHERE user_id=p_user;
    DELETE FROM app_private.mfa_sessions WHERE user_id=p_user AND session_id<>p_session;
    INSERT INTO app_private.mfa_events VALUES (t,p_user,p_user,op||'_enrolled');
  END IF;
  IF op IN ('totp','setup') THEN
    UPDATE app_private.mfa_accounts SET last_step=(p_data->>'step')::bigint WHERE user_id=p_user;
  ELSE
    UPDATE app_private.mfa_accounts SET passkey=jsonb_set(passkey,'{counter}',p_data->'counter') WHERE user_id=p_user;
  END IF;
  -- Only WebAuthn UV establishes privileged access. A TOTP can supply a
  -- temporary recovery code for a phone change, still requiring admin
  -- revocation, fresh login and a new signed WebAuthn registration.
  IF op='totp' THEN
    IF fresh IS NOT TRUE OR p_data->>'backupHash' IS NULL THEN RETURN denied; END IF;
    UPDATE app_private.mfa_accounts SET backup_hash=p_data->>'backupHash',
      backup_until=t+interval '10 minutes' WHERE user_id=p_user;
  ELSIF op IN ('passkey','confirm') THEN
    scope_name := CASE WHEN op='passkey' THEN s.material->>'scope' END;
    token := CASE WHEN scope_name IS NOT NULL THEN gen_random_uuid() END;
    UPDATE app_private.mfa_sessions SET verified_until=t+interval '15 minutes',
      issue_proof=token,issue_scope=scope_name,confirmed_at=CASE WHEN token IS NOT NULL THEN t END
      WHERE session_id=p_session;
  END IF;
  -- A successful check frees the attempt budget. Failed and abandoned
  -- verifications remain rate limited across sessions.
  UPDATE app_private.mfa_accounts SET attempts=0,window_start=t WHERE user_id=p_user;
  INSERT INTO app_private.mfa_events VALUES (t,p_user,p_user,op||'_verified');
  RETURN jsonb_build_object('ok',true,'showCodes',NOT enrolled,'proof',token);
END;
$$;
REVOKE ALL ON FUNCTION public.mfa_action(uuid,uuid,text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mfa_action(uuid,uuid,text,jsonb) TO service_role;

-- A restrictive policy cannot authorize a row by itself. Keep existing policies,
-- including clinical eligibility and ownership, intact.
DO $policies$
DECLARE
  doc text;
  draft text;
BEGIN
  FOREACH doc IN ARRAY ARRAY['prescriptions','medical_certificates','medical_orders'] LOOP
    draft := '(NOT public.is_doctor() OR public.is_clinically_approved_doctor())
      AND status::text NOT IN (''signed'',''active'',''sent'')';
    EXECUTE format('CREATE POLICY mfa_issue_insert ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated
      WITH CHECK (%s)',doc,draft);
    EXECUTE format('CREATE POLICY mfa_issue_update ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated
      USING (NOT public.is_doctor() OR public.is_clinically_approved_doctor()) WITH CHECK (%s)',doc,draft);
  END LOOP;
END;
$policies$;

-- Only a service request carrying a reserved, matching grant can finalize.
-- Do not trust caller-supplied headers on authenticated or anonymous RPCs.
CREATE FUNCTION app_private.mfa_issue_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  issuer uuid;
  grant_id uuid;
  kind text;
BEGIN
  IF TG_OP='UPDATE' AND OLD.status IS NOT DISTINCT FROM NEW.status
    AND OLD.doctor_id=NEW.doctor_id AND OLD.id=NEW.id THEN RETURN NEW; END IF;
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'MFA_REQUIRED' USING ERRCODE = '42501';
  END IF;
  kind := TG_ARGV[0];
  grant_id := (nullif(current_setting('request.headers',true),'')::jsonb->>'x-issuer-grant')::uuid;
  SELECT user_id INTO issuer FROM public.doctors WHERE id=NEW.doctor_id;
  PERFORM 1 FROM app_private.mfa_accounts WHERE user_id=issuer AND NOT revoked FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'MFA_REQUIRED' USING ERRCODE = '42501'; END IF;
  UPDATE app_private.mfa_issuances i SET issued_at=clock_timestamp()
    WHERE reservation_id=grant_id AND user_id=issuer AND issued_at IS NULL
      AND document_id=NEW.id AND split_part(scope,':',1)=ANY(string_to_array(kind,','))
      AND confirmed_at > clock_timestamp()-interval '90 seconds'
      AND app_private.mfa_valid(issuer,i.session_id)
      AND credential_id=(SELECT passkey->>'id' FROM app_private.mfa_accounts WHERE user_id=issuer);
  IF NOT FOUND THEN RAISE EXCEPTION 'MFA_REQUIRED' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION app_private.mfa_issue_guard() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER mfa_certificate AFTER INSERT OR UPDATE ON public.medical_certificates
  FOR EACH ROW WHEN (NEW.status::text='signed') EXECUTE FUNCTION app_private.mfa_issue_guard('certificate');
CREATE TRIGGER mfa_order AFTER INSERT OR UPDATE ON public.medical_orders
  FOR EACH ROW WHEN (NEW.status::text='signed') EXECUTE FUNCTION app_private.mfa_issue_guard('order,order_create,order_update,edge_order');
CREATE TRIGGER mfa_prescription AFTER INSERT OR UPDATE ON public.prescriptions
  FOR EACH ROW WHEN (NEW.status::text IN ('active','signed','sent')) EXECUTE FUNCTION app_private.mfa_issue_guard('prescription,recovery');

-- Existing definer RPCs use this predicate even when RLS is bypassed.
CREATE OR REPLACE FUNCTION public.is_platform_or_org_admin(p_uid uuid DEFAULT auth.uid())
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT FROM public.profiles WHERE user_id=p_uid
    AND role::text IN ('admin','platform_admin','organization_admin')
    AND (auth.role()='service_role' OR (auth.role()='authenticated' AND p_uid=auth.uid()
      AND active IS TRUE AND public.mfa_verified_session() IS NOT NULL
      AND coalesce(auth.jwt()->'app_metadata'->>'role','') <> 'farmalink_auditor')));
$$;

CREATE FUNCTION public.mfa_admin_access() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE
    WHEN auth.jwt()->'app_metadata'->>'role'='farmalink_auditor' THEN false
    WHEN auth.jwt()->'app_metadata'->>'role' IN ('admin','platform_admin','organization_admin')
      OR EXISTS (SELECT FROM public.profiles WHERE user_id=auth.uid()
        AND role::text IN ('admin','platform_admin','organization_admin'))
      THEN public.mfa_verified_session() IS NOT NULL
    ELSE true END;
$$;
REVOKE ALL ON FUNCTION public.mfa_admin_access() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.mfa_admin_access() TO authenticated;
-- Cover inline admin policies as well as the shared predicate. No changes
-- to grants, policy predicates or rows for non-admin patient accounts.
DO $policies$
DECLARE
  rel text;
BEGIN
  FOR rel IN SELECT DISTINCT tablename FROM pg_catalog.pg_policies
    WHERE schemaname='public' AND (
      tablename IN ('api_keys','platform_operational_switches','admin_approval_decisions',
        'prescriptions','medical_orders','medical_certificates','patients','medical_records')
      OR concat_ws(' ',policyname,qual,with_check) ~* 'admin')
  LOOP
    IF rel='audit_logs' THEN
      -- Only SELECT has a client policy. Leave all writes default-denied
      -- and the trusted append-only audit writer unchanged.
      CREATE POLICY mfa_admin ON public.audit_logs AS RESTRICTIVE FOR SELECT TO authenticated
        USING ((SELECT public.mfa_admin_access()));
    ELSIF rel IN ('appointment_followups','appointment_history','appointment_reminders',
      'appointment_waitlist','appointments','calls','care_episodes','clinical_case_states',
      'consultation_transcripts','conversation_sessions','dispatch_offers','dispensation_clarifications',
      'dispensation_events','dispensation_orders','dispensation_validations','lab_results',
      'medication_logs','medical_certificates','medical_chats','medical_messages','medical_orders',
      'medical_records','patient_alerts','patient_care_team','patients','pharmacy_audit_events',
      'pharmacy_consultation_requests','pharmacy_dispatch_requests','prescription_audit_events',
      'prescriptions','symptom_reports','telemedicine_sessions','vital_signs') THEN
      -- Preserve the dual-role doctor gate of 20261111120000. Existing
      -- patient-specific policies still restrict legacy reads to their rows.
      EXECUTE format('CREATE POLICY mfa_admin ON public.%I AS RESTRICTIVE FOR ALL TO authenticated
        USING ((SELECT public.mfa_admin_access()) AND
          (NOT public.is_doctor() OR public.is_clinically_authorized_doctor_read()))
        WITH CHECK ((SELECT public.mfa_admin_access()) AND
          (NOT public.is_doctor() OR public.is_clinically_approved_doctor()))',rel);
    ELSE
      EXECUTE format('CREATE POLICY mfa_admin ON public.%I AS RESTRICTIVE FOR ALL TO authenticated
        USING ((SELECT public.mfa_admin_access())) WITH CHECK ((SELECT public.mfa_admin_access()))',rel);
    END IF;
  END LOOP;
END;
$policies$;
COMMIT;
