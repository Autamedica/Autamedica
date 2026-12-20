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
  IF public.get_pharmacy_consultation_request_status(row_id) <> '{"found":false}'::jsonb
     OR public.cancel_pharmacy_consultation_request(row_id)->>'success' IS DISTINCT FROM 'false' THEN
    RAISE EXCEPTION 'Row ID alone authorized a guest operation';
  END IF;
  status := public.get_pharmacy_consultation_request_status(request_id);
  IF status->>'found' IS DISTINCT FROM 'true' OR status->>'status' IS DISTINCT FROM 'pending'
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
     OR public.get_country_on_duty_capacity('AR') < 0 THEN
    RAISE EXCEPTION 'Invalid public capacity';
  END IF;
  BEGIN
    PERFORM public.create_pharmacy_consultation_request(NULL,NULL,NULL,NULL,NULL,NULL);
    RAISE EXCEPTION 'Guest intake accepted invalid data';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  -- At most 12 cancellations per minute. Span a possible window boundary.
  BEGIN
    FOR attempt IN 1..25 LOOP
      PERFORM public.cancel_pharmacy_consultation_request(row_id);
    END LOOP;
    RAISE EXCEPTION 'Guest cancellation budget was not enforced';
  EXCEPTION WHEN SQLSTATE 'PT429' THEN NULL;
  END;
  EXECUTE 'RESET ROLE';
END
$security_test$;
ROLLBACK;
