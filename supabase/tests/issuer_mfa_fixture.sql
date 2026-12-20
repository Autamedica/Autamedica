-- Only included inside disposable, rolled-back contracts. The synthetic key
-- and counter stand in for the server's WebAuthn verification. Use the real
-- claim, finish, reserve and clinical triggers, including for legacy fixtures.
CREATE OR REPLACE FUNCTION pg_temp.verify_test_session(p_actor uuid, p_scope text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql AS $fixture$
DECLARE
  sid uuid := gen_random_uuid();
  challenge jsonb;
  result jsonb;
BEGIN
  INSERT INTO auth.sessions(id,user_id,created_at,updated_at)
    VALUES (sid,p_actor,now(),now());
  INSERT INTO app_private.mfa_accounts(user_id,passkey)
    VALUES (p_actor,jsonb_build_object('id','fixture-'||p_actor,'counter',0))
    ON CONFLICT (user_id) DO NOTHING;
  PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
  PERFORM set_config('request.jwt.claim.role','service_role',true);
  challenge := public.mfa_action(p_actor,sid,'begin',jsonb_build_object('op','passkey',
    'material',jsonb_build_object('scope',p_scope)));
  IF public.mfa_action(p_actor,sid,'claim',challenge)->>'op' IS DISTINCT FROM 'passkey' THEN
    RAISE EXCEPTION 'Missing test passkey challenge';
  END IF;
  result := public.mfa_action(p_actor,sid,'finish',challenge||'{"counter":0}'::jsonb);
  IF result->>'ok' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Test verification failed'; END IF;
  PERFORM set_config('test.mfa_session',sid::text,true);
  RETURN (result->>'proof')::uuid;
END $fixture$;

CREATE OR REPLACE FUNCTION pg_temp.reserve_test_issuance(p_actor uuid, kind text, doc uuid)
RETURNS void LANGUAGE plpgsql AS $fixture$
DECLARE
  scope_name text := kind||':'||doc||CASE WHEN kind='certificate' THEN ':'||repeat('a',64) ELSE '' END;
  proof uuid;
  reservation uuid;
BEGIN
  IF current_setting('autamedica.isolated_test',true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'Isolated database required';
  END IF;
  proof := pg_temp.verify_test_session(p_actor,scope_name);
  reservation := (public.mfa_action(p_actor,current_setting('test.mfa_session')::uuid,'reserve',
    jsonb_build_object('proof',proof,'scope',scope_name,'document',doc))->>'reservation')::uuid;
  IF reservation IS NULL THEN RAISE EXCEPTION 'Missing test reservation'; END IF;
  PERFORM set_config('request.headers',jsonb_build_object('x-issuer-grant',reservation)::text,true);
END $fixture$;
