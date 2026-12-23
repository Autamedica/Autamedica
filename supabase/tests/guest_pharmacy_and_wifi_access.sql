-- Guest pharmacy request access is capability-scoped; lead capture is service-role only.
BEGIN;
DO $security_test$
DECLARE
  created jsonb;
  status jsonb;
  cancelled jsonb;
  request_id uuid;
  row_id uuid;
  care_country text;
  operation text;
  budget integer;
  claim_role text;
BEGIN
  PERFORM set_config('request.jwt.claim.sub','',true);
  PERFORM set_config('request.jwt.claims','{"role":"anon"}',true);

  IF has_table_privilege('anon','public.pharmacy_consultation_requests','SELECT')
     OR has_table_privilege('anon','public.pharmacy_consultation_requests','INSERT') THEN
    RAISE EXCEPTION 'anon still has direct access to pharmacy request table';
  END IF;
  IF has_table_privilege('anon','public.wifi_leads','SELECT')
     OR has_table_privilege('anon','public.wifi_leads','INSERT') THEN
    RAISE EXCEPTION 'anon still has direct access to wifi_leads';
  END IF;
  IF NOT has_function_privilege('anon',
       'public.create_pharmacy_consultation_request(uuid,text,text,text,text,text,text)','EXECUTE')
     OR NOT has_function_privilege('anon',
       'public.get_pharmacy_consultation_request_status(uuid)','EXECUTE')
     OR NOT has_function_privilege('anon',
       'public.cancel_pharmacy_consultation_request(uuid,text)','EXECUTE') THEN
    RAISE EXCEPTION 'guest RPC grants are missing';
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='pharmacy_consultation_requests'
      AND column_name='care_country'
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname='public' AND tablename='pharmacy_consultation_requests'
        AND policyname='pharmacy_consultation_requests_select_confined'
        AND qual ILIKE '%care_country%'
    ) OR NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname='public' AND tablename='pharmacy_consultation_requests'
        AND policyname='pharmacy_consultation_requests_update_confined'
        AND qual ILIKE '%care_country%'
    ) THEN
      RAISE EXCEPTION 'pharmacy request queue is not country-scoped';
    END IF;
  END IF;

  EXECUTE 'SET LOCAL ROLE anon';
  PERFORM set_config('request.jwt.claim.role','anon',true);
  created := public.create_pharmacy_consultation_request(
    NULL, 'test', 'test', 'test', '550000', 'test'
  );
  request_id := (created->>'id')::uuid;
  IF request_id IS NULL OR created->>'status' IS DISTINCT FROM 'pending'
     OR created - ARRAY['id','status','created_at','queue_position'] <> '{}'::jsonb THEN
    RAISE EXCEPTION 'Invalid or excessive guest receipt';
  END IF;
  EXECUTE 'RESET ROLE';

  SELECT r.id, r.care_country INTO row_id, care_country
  FROM public.pharmacy_consultation_requests r
  WHERE r.metadata->>'guest_session_sha256' = encode(sha256(uuid_send(request_id)),'hex');
  IF row_id IS NULL OR row_id = request_id OR care_country IS DISTINCT FROM 'BR' THEN
    RAISE EXCEPTION 'Guest capability or country inference failed';
  END IF;
  IF has_column_privilege('authenticated','public.pharmacy_consultation_requests','metadata','UPDATE') THEN
    RAISE EXCEPTION 'Client can overwrite the session digest';
  END IF;

  EXECUTE 'SET LOCAL ROLE anon';
  IF public.get_pharmacy_consultation_request_status(row_id) IS DISTINCT FROM '{"found":false}'::jsonb
     OR public.cancel_pharmacy_consultation_request(row_id)->>'success' IS DISTINCT FROM 'false' THEN
    RAISE EXCEPTION 'Row ID alone authorized a guest operation';
  END IF;
  status := public.get_pharmacy_consultation_request_status(request_id);
  IF status->>'found' IS DISTINCT FROM 'true' OR status->>'status' IS DISTINCT FROM 'pending'
     OR status->>'id' IS DISTINCT FROM request_id::text
     OR status->>'room_id' IS NOT NULL OR status->>'guest_invite_id' IS NOT NULL
     OR status - ARRAY['found','id','status','queue_position','room_id','guest_invite_id',
                       'created_at','assigned_at'] <> '{}'::jsonb THEN
    RAISE EXCEPTION 'Guest status contract changed';
  END IF;

  cancelled := public.cancel_pharmacy_consultation_request(request_id,'test');
  IF cancelled->>'success' IS DISTINCT FROM 'true'
     OR cancelled - ARRAY['success','request_id'] <> '{}'::jsonb
     OR public.cancel_pharmacy_consultation_request(request_id)->>'success' IS DISTINCT FROM 'false' THEN
    RAISE EXCEPTION 'Guest cancellation was not confined to one pending request';
  END IF;
  IF public.get_country_on_duty_capacity('invalid') IS DISTINCT FROM 0
     OR coalesce(public.get_country_on_duty_capacity('AR'), -1) < 0 THEN
    RAISE EXCEPTION 'Invalid public capacity';
  END IF;
  BEGIN
    PERFORM public.create_pharmacy_consultation_request(NULL,NULL,NULL,NULL,NULL,NULL);
    RAISE EXCEPTION 'Guest intake accepted invalid data';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  -- Exercise every guest RPC, including misses. Allow for one minute boundary.
  -- Each caught exception rolls back the attempts for just that operation.
  FOR operation, budget IN VALUES ('create',12), ('cancel',12), ('status',120), ('capacity',120)
  LOOP
    BEGIN
      FOR attempt IN 1..(2 * budget + 1) LOOP
        CASE operation
          WHEN 'create' THEN
            PERFORM public.create_pharmacy_consultation_request(NULL,'test','test','test','550000','test');
          WHEN 'cancel' THEN PERFORM public.cancel_pharmacy_consultation_request(row_id);
          WHEN 'status' THEN PERFORM public.get_pharmacy_consultation_request_status(row_id);
          WHEN 'capacity' THEN PERFORM public.get_country_on_duty_capacity('AR');
        END CASE;
      END LOOP;
      RAISE EXCEPTION 'Guest budget was not enforced for %', operation;
    EXCEPTION WHEN SQLSTATE 'PT429' THEN NULL;
    END;
  END LOOP;
  EXECUTE 'RESET ROLE';

  -- Exercise each entry point with valid arguments so payload validation
  -- cannot mask a missing role or subject check. The SQL role has EXECUTE.
  EXECUTE 'SET LOCAL ROLE authenticated';
  FOREACH claim_role IN ARRAY ARRAY['authenticated', 'unknown', NULL::text] LOOP
    PERFORM set_config('request.jwt.claim.role',coalesce(claim_role,''),true);
    PERFORM set_config('request.jwt.claims',
      jsonb_strip_nulls(jsonb_build_object('role',claim_role))::text,true);
    IF auth.uid() IS NOT NULL OR nullif(auth.role(),'') IS DISTINCT FROM claim_role THEN
      RAISE EXCEPTION 'Invalid guest test context';
    END IF;
    FOREACH operation IN ARRAY ARRAY['create','status','cancel','capacity'] LOOP
      BEGIN
        CASE operation
          WHEN 'create' THEN
            PERFORM public.create_pharmacy_consultation_request(NULL,'test','test','test','550000','test');
          WHEN 'status' THEN PERFORM public.get_pharmacy_consultation_request_status(request_id);
          WHEN 'cancel' THEN PERFORM public.cancel_pharmacy_consultation_request(request_id);
          WHEN 'capacity' THEN PERFORM public.get_country_on_duty_capacity('AR');
        END CASE;
        RAISE EXCEPTION 'Guest % accepted role % without a subject', operation, claim_role;
      EXCEPTION WHEN insufficient_privilege THEN NULL;
      END;
    END LOOP;
  END LOOP;
  EXECUTE 'RESET ROLE';
END
$security_test$;
ROLLBACK;
