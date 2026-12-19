-- Synthetic users only. Run on a disposable database with autamedica.isolated_test=on.
BEGIN;
DO $test$
DECLARE
  dr uuid := gen_random_uuid();
  adm uuid := gen_random_uuid();
  patient uuid := gen_random_uuid();
  sid uuid := gen_random_uuid();
  other_sid uuid := gen_random_uuid();
  admin_sid uuid := gen_random_uuid();
  doc uuid;
  rx uuid := gen_random_uuid();
  proof jsonb;
  reservation uuid;
  registration jsonb := '{"material":{"passkey":{"id":"synthetic-key","counter":0}}}';
  challenge jsonb;
  fixture jsonb := jsonb_build_object('counter',1,'step',10,'hashes',jsonb_build_array('one','two','three','four','five','six','seven','eight'));
  role_name text;
  relation text;
BEGIN
  IF current_setting('autamedica.isolated_test',true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'isolated_test must be on';
  END IF;
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF has_function_privilege(role_name,'public.mfa_action(uuid,uuid,text,jsonb)','EXECUTE') THEN
      RAISE EXCEPTION 'ceremony exposed to %',role_name;
    END IF;
    FOREACH relation IN ARRAY ARRAY['mfa_accounts','mfa_sessions','mfa_events','mfa_issuances'] LOOP
      IF has_table_privilege(role_name,'app_private.'||relation,'SELECT,INSERT,UPDATE,DELETE') THEN
        RAISE EXCEPTION 'private data exposed to %',role_name;
      END IF;
    END LOOP;
  END LOOP;
  INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,
      raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
    SELECT uid,'00000000-0000-0000-0000-000000000000','authenticated','authenticated',
      uid::text||'@synthetic.invalid','',now(),'{"provider":"email","providers":["email"]}',
      '{"role":"patient"}',now(),now() FROM unnest(ARRAY[dr,adm,patient]) u(uid);
  INSERT INTO auth.sessions(id,user_id,created_at,updated_at) VALUES
    (sid,dr,now(),now()),(other_sid,dr,now(),now()),(admin_sid,adm,now(),now());
  UPDATE public.profiles SET active=true,role='admin' WHERE user_id=adm;
  UPDATE public.profiles SET active=true,role='doctor' WHERE user_id=dr;
  INSERT INTO public.doctors(user_id,license_number,license_type,specialty,active)
    VALUES(dr,'CI-'||left(dr::text,8),'MN','General',true) ON CONFLICT(user_id) DO UPDATE SET active=true RETURNING id INTO doc;
  CREATE TEMP TABLE proof_probe(doctor_id uuid,status text,id uuid);
  CREATE TRIGGER mfa_probe AFTER INSERT OR UPDATE ON proof_probe FOR EACH ROW EXECUTE FUNCTION app_private.mfa_issue_guard('prescription');

  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',patient,'role','authenticated')::text,true);
  IF NOT public.mfa_admin_access() THEN RAISE EXCEPTION 'patient blocked'; END IF;
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',patient,'role','authenticated',
    'app_metadata',jsonb_build_object('role','farmalink_auditor'))::text,true);
  IF public.mfa_admin_access() THEN RAISE EXCEPTION 'auditor clinical access'; END IF;
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',adm,'role','authenticated','session_id',admin_sid)::text,true);
  IF public.mfa_admin_access() OR public.is_platform_or_org_admin() THEN RAISE EXCEPTION 'unverified admin'; END IF;
  PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
  PERFORM set_config('request.headers',jsonb_build_object('x-issuer-session',sid)::text,true);
  BEGIN
    INSERT INTO proof_probe VALUES(doc,'active',rx);
    RAISE EXCEPTION 'unverified service write';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  IF public.mfa_action(dr,sid,'begin','{"op":"setup"}')->>'error' IS DISTINCT FROM 'denied' THEN
    RAISE EXCEPTION 'TOTP enrolled before passkey';
  END IF;
  challenge := public.mfa_action(dr,sid,'begin','{"op":"register","material":{}}');
  PERFORM public.mfa_action(dr,sid,'claim',challenge);
  challenge := public.mfa_action(dr,sid,'confirm',challenge||registration);
  IF app_private.mfa_valid(dr,sid) THEN RAISE EXCEPTION 'unconfirmed registration'; END IF;
  IF public.mfa_action(dr,sid,'finish',challenge||fixture)->>'error' IS DISTINCT FROM 'denied' THEN
    RAISE EXCEPTION 'finish without claim';
  END IF;
  IF public.mfa_action(dr,other_sid,'claim',challenge)->>'error' IS DISTINCT FROM 'denied' THEN
    RAISE EXCEPTION 'cross-session claim';
  END IF;
  IF public.mfa_action(dr,sid,'claim',challenge)->>'op' IS DISTINCT FROM 'confirm'
    OR public.mfa_action(dr,sid,'claim',challenge)->>'error' IS DISTINCT FROM 'denied' THEN
    RAISE EXCEPTION 'claim not single-use';
  END IF;
  IF public.mfa_action(dr,sid,'finish',challenge||fixture)->>'ok' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'could not complete proof';
  END IF;
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',dr,'role','authenticated','session_id',sid,'aal','aal2')::text,true);
  IF public.mfa_verified_session() IS DISTINCT FROM sid THEN RAISE EXCEPTION 'missing verified login'; END IF;
  BEGIN
    INSERT INTO proof_probe VALUES(doc,'active',rx);
    RAISE EXCEPTION 'verified AAL2 alone issued';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
  BEGIN
    INSERT INTO proof_probe VALUES(doc,'active',rx);
    RAISE EXCEPTION 'verified service session alone issued';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  challenge := public.mfa_action(dr,sid,'begin',jsonb_build_object('op','passkey',
    'material',jsonb_build_object('scope','prescription:'||rx)));
  PERFORM public.mfa_action(dr,sid,'claim',challenge);
  proof := public.mfa_action(dr,sid,'finish',challenge||'{"counter":2}'::jsonb)
    ||jsonb_build_object('scope','prescription:'||rx,'document',rx);
  IF public.mfa_action(dr,sid,'reserve',proof||'{"scope":"order:other"}'::jsonb)->>'error' IS DISTINCT FROM 'denied'
    OR public.mfa_action(dr,sid,'reserve',proof||jsonb_build_object('document',gen_random_uuid()))->>'error' IS DISTINCT FROM 'denied'
    OR public.mfa_action(dr,other_sid,'reserve',proof)->>'error' IS DISTINCT FROM 'denied' THEN
    RAISE EXCEPTION 'scope/session mix-up';
  END IF;
  reservation := (public.mfa_action(dr,sid,'reserve',proof)->>'reservation')::uuid;
  IF reservation IS NULL OR public.mfa_action(dr,sid,'reserve',proof)->>'error' IS DISTINCT FROM 'denied' THEN
    RAISE EXCEPTION 'reservation missing or reused';
  END IF;
  PERFORM set_config('request.headers',jsonb_build_object('x-issuer-grant',reservation)::text,true);
  BEGIN
    INSERT INTO proof_probe VALUES(doc,'active',gen_random_uuid());
    RAISE EXCEPTION 'cross-document grant';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  INSERT INTO proof_probe VALUES(doc,'active',rx);
  IF NOT EXISTS(SELECT FROM app_private.mfa_issuances WHERE document_id=rx AND user_id=dr
    AND credential_id='synthetic-key' AND confirmed_at<=issued_at AND reservation_id=reservation) THEN
    RAISE EXCEPTION 'missing timestamp and credential for issued prescription';
  END IF;
  BEGIN
    INSERT INTO proof_probe VALUES(doc,'active',rx);
    RAISE EXCEPTION 'reused reservation';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  challenge := public.mfa_action(dr,sid,'begin',jsonb_build_object('op','passkey',
    'material',jsonb_build_object('scope','prescription:'||rx)));
  PERFORM public.mfa_action(dr,sid,'claim',challenge);
  proof := public.mfa_action(dr,sid,'finish',challenge||'{"counter":3}'::jsonb)
    ||jsonb_build_object('scope','prescription:'||rx,'document',rx);
  UPDATE app_private.mfa_sessions SET confirmed_at=now()-interval '2 minutes' WHERE session_id=sid;
  IF public.mfa_action(dr,sid,'reserve',proof)->>'error' IS DISTINCT FROM 'denied' THEN
    RAISE EXCEPTION 'expired confirmation accepted';
  END IF;
  -- A gateway assertion rotates once to the exact new draft and cannot
  -- subsequently authorize any other local or gateway request.
  rx := gen_random_uuid();
  challenge := public.mfa_action(dr,sid,'begin',jsonb_build_object('op','passkey',
    'material',jsonb_build_object('scope','edge_prescription:'||repeat('a',64))));
  PERFORM public.mfa_action(dr,sid,'claim',challenge);
  proof := public.mfa_action(dr,sid,'finish',challenge||'{"counter":4}'::jsonb)
    ||jsonb_build_object('scope','edge_prescription:'||repeat('a',64),'document',rx);
  IF public.mfa_action(dr,sid,'bind_draft',proof||jsonb_build_object('scope','edge_prescription:'||repeat('b',64)))->>'error'
    IS DISTINCT FROM 'denied' THEN RAISE EXCEPTION 'gateway body substitution'; END IF;
  challenge := public.mfa_action(dr,sid,'bind_draft',proof);
  IF challenge->>'proof' IS NULL OR challenge->>'proof'=proof->>'proof'
    OR public.mfa_action(dr,sid,'bind_draft',proof)->>'error' IS DISTINCT FROM 'denied' THEN
    RAISE EXCEPTION 'gateway proof retained';
  END IF;
  reservation := (public.mfa_action(dr,sid,'reserve',challenge||jsonb_build_object('scope','prescription:'||rx,'document',rx))->>'reservation')::uuid;
  PERFORM set_config('request.headers',jsonb_build_object('x-issuer-grant',reservation)::text,true);
  INSERT INTO proof_probe VALUES(doc,'active',rx);
  IF NOT EXISTS(SELECT FROM app_private.mfa_issuances WHERE document_id=rx AND issued_at IS NOT NULL) THEN
    RAISE EXCEPTION 'gateway issued without audit';
  END IF;
  challenge := public.mfa_action(dr,sid,'begin','{"op":"setup","material":{"seed":"synthetic"}}');
  PERFORM public.mfa_action(dr,sid,'claim',challenge);
  IF public.mfa_action(dr,sid,'finish',challenge||fixture)->>'ok' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'backup setup failed';
  END IF;
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',dr,'role','authenticated','session_id',other_sid,'aal','aal2')::text,true);
  IF public.mfa_verified_session() IS NOT NULL THEN RAISE EXCEPTION 'wrong session'; END IF;
  BEGIN
    INSERT INTO proof_probe VALUES(doc,'active',rx);
    RAISE EXCEPTION 'forged service header';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
  challenge := public.mfa_action(dr,other_sid,'begin','{"op":"totp","material":{}}');
  PERFORM public.mfa_action(dr,other_sid,'claim',challenge);
  IF public.mfa_action(dr,other_sid,'finish',challenge||fixture)->>'error' IS DISTINCT FROM 'denied' THEN
    RAISE EXCEPTION 'TOTP reuse';
  END IF;
  challenge := public.mfa_action(dr,other_sid,'begin','{"op":"totp","material":{}}');
  PERFORM public.mfa_action(dr,other_sid,'claim',challenge);
  proof := public.mfa_action(dr,other_sid,'finish',challenge||'{"step":11,"backupHash":"temporary"}'::jsonb);
  IF proof->>'ok' IS DISTINCT FROM 'true' OR proof->>'proof' IS NOT NULL OR app_private.mfa_valid(dr,other_sid) THEN
    RAISE EXCEPTION 'TOTP granted privileges or failed';
  END IF;
  FOR n IN 1..5 LOOP
    IF public.mfa_action(dr,other_sid,'recover','{"hash":"one"}')->>'error' IS DISTINCT FROM 'denied' THEN
      RAISE EXCEPTION 'recovery without revocation';
    END IF;
  END LOOP;
  IF public.mfa_action(dr,sid,'recover','{"hash":"one"}')->>'error' IS DISTINCT FROM 'limited' THEN
    RAISE EXCEPTION 'shared rate limit bypass';
  END IF;
  IF public.mfa_action(adm,admin_sid,'revoke',jsonb_build_object('target',dr))->>'error' IS DISTINCT FROM 'denied' THEN
    RAISE EXCEPTION 'unverified reset';
  END IF;
  UPDATE app_private.mfa_accounts SET window_start=now()-interval '6 minutes' WHERE user_id=dr;
  challenge := public.mfa_action(adm,admin_sid,'begin','{"op":"register","material":{}}');
  PERFORM public.mfa_action(adm,admin_sid,'claim',challenge);
  challenge := public.mfa_action(adm,admin_sid,'confirm',challenge||registration);
  PERFORM public.mfa_action(adm,admin_sid,'claim',challenge);
  PERFORM public.mfa_action(adm,admin_sid,'finish',challenge||fixture);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',adm,'role','authenticated','session_id',admin_sid)::text,true);
  IF NOT public.is_platform_or_org_admin() THEN RAISE EXCEPTION 'verified admin blocked'; END IF;
  PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
  challenge := public.mfa_action(dr,other_sid,'begin','{"op":"totp","material":{}}');
  PERFORM public.mfa_action(dr,other_sid,'claim',challenge);
  IF public.mfa_action(adm,admin_sid,'revoke',jsonb_build_object('target',dr))->>'ok' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'revocation failed';
  END IF;
  IF public.mfa_action(dr,other_sid,'finish',challenge||'{"step":12,"backupHash":"new"}'::jsonb)->>'error' IS DISTINCT FROM 'denied' THEN
    RAISE EXCEPTION 'in-flight verification survived revocation';
  END IF;
  BEGIN
    INSERT INTO proof_probe VALUES(doc,'active',rx);
    RAISE EXCEPTION 'revoked device issued';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  IF public.mfa_action(dr,sid,'begin','{"op":"register"}')->>'error' IS DISTINCT FROM 'denied' THEN
    RAISE EXCEPTION 'revocation reopened first enrollment';
  END IF;
  IF public.mfa_action(dr,sid,'recover','{"hash":"one"}')->>'ok' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'recovery failed';
  END IF;
  IF public.mfa_action(dr,sid,'recover','{"hash":"one"}')->>'error' IS DISTINCT FROM 'denied'
    OR app_private.mfa_valid(dr,sid) OR public.mfa_action(dr,other_sid,'status','{}')->>'canEnroll' <> 'false' THEN
    RAISE EXCEPTION 'recovery code replay or bypass';
  END IF;
  IF NOT EXISTS(SELECT FROM app_private.mfa_events WHERE event='revoked' AND subject=dr AND actor=adm) THEN
    RAISE EXCEPTION 'missing actor/subject audit';
  END IF;
END;
$test$;
ROLLBACK;
