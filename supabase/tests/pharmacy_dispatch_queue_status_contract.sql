-- Issue #1115 contract test for public.get_my_pharmacy_dispatch_queue_status(uuid).
-- Uses synthetic records only and rolls back every change.
BEGIN;

-- Prevent outbound notifications inside the throwaway test transaction.
CREATE OR REPLACE FUNCTION app_private.send_authenticated_dispatch_push(
  p_user_id uuid, p_title text, p_body text, p_data jsonb
) RETURNS bigint
LANGUAGE sql
SECURITY DEFINER
SET search_path TO ''
AS $mock_push$ SELECT 1::bigint $mock_push$;

DO $test$
DECLARE
  v_user_a uuid := gen_random_uuid();
  v_user_b uuid := gen_random_uuid();
  v_user_doc1 uuid := gen_random_uuid();
  v_user_doc2 uuid := gen_random_uuid();
  v_user_doc_stale uuid := gen_random_uuid();
  v_doc1 uuid := gen_random_uuid();
  v_doc2 uuid := gen_random_uuid();
  v_doc_stale uuid := gen_random_uuid();
  v_req_ar_1 uuid;
  v_req_ar_2 uuid;
  v_req_ar_3 uuid;
  v_req_br_1 uuid;
  v_req_ar_paid_wait uuid;
  v_req_ar_expired uuid;
  v_req_ar_timeout uuid;
  v_req_ar_matched uuid;
  v_res jsonb;
  v_prosecdef boolean;
  v_proconfig text[];
  v_forbidden_key text;
  v_forbidden_keys text[] := ARRAY[
    'patient_name', 'patient_dni', 'patient_cpf', 'patient_phone',
    'symptom_summary', 'doctor_name', 'assigned_doctor_id'
  ];
BEGIN
  -- 1. Metadata, search_path and ACL contract.
  SELECT p.prosecdef, p.proconfig
    INTO v_prosecdef, v_proconfig
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname = 'get_my_pharmacy_dispatch_queue_status'
    AND pg_get_function_identity_arguments(p.oid) = 'p_request_id uuid';

  IF v_prosecdef IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'get_my_pharmacy_dispatch_queue_status must be SECURITY DEFINER';
  END IF;

  IF v_proconfig IS NULL OR NOT ('search_path=""' = ANY(v_proconfig) OR 'search_path=' = ANY(v_proconfig)) THEN
    RAISE EXCEPTION 'get_my_pharmacy_dispatch_queue_status must pin empty search_path, got: %', v_proconfig;
  END IF;

  IF has_function_privilege('anon', 'public.get_my_pharmacy_dispatch_queue_status(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'anon must not execute get_my_pharmacy_dispatch_queue_status';
  END IF;

  IF NOT has_function_privilege('authenticated', 'public.get_my_pharmacy_dispatch_queue_status(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated must execute get_my_pharmacy_dispatch_queue_status';
  END IF;

  IF NOT has_function_privilege('service_role', 'public.get_my_pharmacy_dispatch_queue_status(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'service_role must execute get_my_pharmacy_dispatch_queue_status';
  END IF;

  -- 2. Synthetic users and requests (zero real PII).
  INSERT INTO auth.users(id, email)
  VALUES
    (v_user_a, 'queue-a-' || v_user_a || '@example.invalid'),
    (v_user_b, 'queue-b-' || v_user_b || '@example.invalid'),
    (v_user_doc1, 'queue-d1-' || v_user_doc1 || '@example.invalid'),
    (v_user_doc2, 'queue-d2-' || v_user_doc2 || '@example.invalid'),
    (v_user_doc_stale, 'queue-d3-' || v_user_doc_stale || '@example.invalid');

  INSERT INTO public.pharmacy_dispatch_requests(
    patient_dni, patient_phone, patient_name, tier_requested,
    care_country, cloudflare_room_id, status, requested_by_user_id
  ) VALUES
    ('CI-Q1', '0000000001', 'Synthetic A1', 'general', 'AR', 'ci-q1-' || gen_random_uuid(), 'searching', v_user_a)
  RETURNING id INTO v_req_ar_1;

  INSERT INTO public.pharmacy_dispatch_requests(
    patient_cpf, patient_phone, patient_name, tier_requested,
    care_country, cloudflare_room_id, status, requested_by_user_id
  ) VALUES
    ('00000000000', '0000000002', 'Synthetic BR1', 'general', 'BR', 'ci-qb-' || gen_random_uuid(), 'searching', v_user_b)
  RETURNING id INTO v_req_br_1;

  INSERT INTO public.pharmacy_dispatch_requests(
    patient_dni, patient_phone, patient_name, tier_requested,
    care_country, cloudflare_room_id, status, requested_by_user_id
  ) VALUES
    ('CI-Q2', '0000000003', 'Synthetic A2', 'general', 'AR', 'ci-q2-' || gen_random_uuid(), 'searching', v_user_b)
  RETURNING id INTO v_req_ar_2;

  INSERT INTO public.pharmacy_dispatch_requests(
    patient_dni, patient_phone, patient_name, tier_requested,
    care_country, cloudflare_room_id, status, requested_by_user_id
  ) VALUES
    ('CI-Q3', '0000000004', 'Synthetic A3', 'general', 'AR', 'ci-q3-' || gen_random_uuid(), 'searching', v_user_a)
  RETURNING id INTO v_req_ar_3;

  INSERT INTO public.pharmacy_dispatch_requests(
    patient_dni, patient_phone, patient_name, tier_requested,
    care_country, cloudflare_room_id, status, requested_by_user_id
  ) VALUES
    ('CI-QP', '0000000005', 'Synthetic AP', 'general', 'AR', 'ci-qp-' || gen_random_uuid(), 'pending_payment', v_user_a)
  RETURNING id INTO v_req_ar_paid_wait;

  INSERT INTO public.pharmacy_dispatch_requests(
    patient_dni, patient_phone, patient_name, tier_requested,
    care_country, cloudflare_room_id, status, requested_by_user_id
  ) VALUES
    ('CI-QE', '0000000006', 'Synthetic AE', 'general', 'AR', 'ci-qe-' || gen_random_uuid(), 'expired', v_user_a)
  RETURNING id INTO v_req_ar_expired;

  INSERT INTO public.pharmacy_dispatch_requests(
    patient_dni, patient_phone, patient_name, tier_requested,
    care_country, cloudflare_room_id, status, requested_by_user_id
  ) VALUES
    ('CI-QT', '0000000007', 'Synthetic AT', 'general', 'AR', 'ci-qt-' || gen_random_uuid(), 'searching', v_user_b)
  RETURNING id INTO v_req_ar_timeout;

  INSERT INTO public.pharmacy_dispatch_requests(
    patient_dni, patient_phone, patient_name, tier_requested,
    care_country, cloudflare_room_id, status, requested_by_user_id
  ) VALUES
    ('CI-QM', '0000000008', 'Synthetic AM', 'general', 'AR', 'ci-qm-' || gen_random_uuid(), 'matched', v_user_a)
  RETURNING id INTO v_req_ar_matched;

  -- Deterministic FIFO timestamps separated from random UUID order.
  UPDATE public.pharmacy_dispatch_requests
  SET created_at = now() - interval '10 minutes',
      search_started_at = now() - interval '10 minutes',
      search_timeout_at = now() + interval '5 minutes'
  WHERE id = v_req_ar_expired;

  UPDATE public.pharmacy_dispatch_requests
  SET created_at = now() - interval '9 minutes',
      search_started_at = now() - interval '9 minutes',
      search_timeout_at = now() - interval '1 minute'
  WHERE id = v_req_ar_timeout;

  UPDATE public.pharmacy_dispatch_requests
  SET created_at = now() - interval '8 minutes',
      search_started_at = now() - interval '8 minutes',
      search_timeout_at = now() + interval '7 minutes'
  WHERE id = v_req_ar_1;

  UPDATE public.pharmacy_dispatch_requests
  SET created_at = now() - interval '7 minutes',
      search_started_at = now() - interval '7 minutes',
      search_timeout_at = now() + interval '8 minutes'
  WHERE id = v_req_br_1;

  UPDATE public.pharmacy_dispatch_requests
  SET created_at = now() - interval '6 minutes',
      search_started_at = now() - interval '6 minutes',
      search_timeout_at = now() + interval '9 minutes'
  WHERE id = v_req_ar_2;

  UPDATE public.pharmacy_dispatch_requests
  SET created_at = now() - interval '5 minutes',
      search_started_at = now() - interval '5 minutes',
      search_timeout_at = now() + interval '10 minutes'
  WHERE id = v_req_ar_3;

  -- 3. Unauthenticated caller must fail closed with 42501.
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claims', '{"role":"authenticated"}', true);
  BEGIN
    PERFORM public.get_my_pharmacy_dispatch_queue_status(v_req_ar_1);
    RAISE EXCEPTION 'Unauthenticated call should have failed';
  EXCEPTION
    WHEN insufficient_privilege THEN
      NULL;
  END;

  -- 4. Patient A querying Patient B request gets {"found": false} (no enumeration).
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_user_a::text, 'role', 'authenticated')::text, true);

  SELECT public.get_my_pharmacy_dispatch_queue_status(v_req_ar_2) INTO v_res;
  IF COALESCE((v_res->>'found')::boolean, true) IS NOT FALSE THEN
    RAISE EXCEPTION 'Cross-patient lookup leaked presence: %', v_res;
  END IF;

  -- 5. Zero present doctors: position 1 -> 8 min baseline, position 3 -> 24 min baseline.
  SELECT public.get_my_pharmacy_dispatch_queue_status(v_req_ar_1) INTO v_res;
  IF (v_res->>'queue_position')::integer <> 1
     OR (v_res->>'requests_ahead')::integer <> 0
     OR (v_res->>'present_doctors_count')::integer <> 0
     OR (v_res->>'attending_doctors_count')::integer <> 0
     OR (v_res->>'estimated_minutes')::integer <> 8
     OR v_res->>'estimate_basis' <> 'no_present_doctors_baseline'
     OR v_res->>'position_basis' <> 'searching_fifo'
  THEN
    RAISE EXCEPTION 'Unexpected position 1 / 0 doctors response: %', v_res;
  END IF;

  FOREACH v_forbidden_key IN ARRAY v_forbidden_keys LOOP
    IF v_res ? v_forbidden_key THEN
      RAISE EXCEPTION 'PII/internal key leaked in queue status: %', v_forbidden_key;
    END IF;
  END LOOP;

  SELECT public.get_my_pharmacy_dispatch_queue_status(v_req_ar_3) INTO v_res;
  IF (v_res->>'queue_position')::integer <> 3
     OR (v_res->>'requests_ahead')::integer <> 2
     OR (v_res->>'estimated_minutes')::integer <> 24
     OR v_res->>'estimate_basis' <> 'no_present_doctors_baseline'
  THEN
    RAISE EXCEPTION 'Unexpected position 3 / country-isolated response: %', v_res;
  END IF;

  -- pending_payment projects behind active searching rows (3 active -> pos 4 -> 32 min).
  SELECT public.get_my_pharmacy_dispatch_queue_status(v_req_ar_paid_wait) INTO v_res;
  IF (v_res->>'queue_position')::integer <> 4
     OR v_res->>'position_basis' <> 'pending_payment_projected'
     OR (v_res->>'estimated_minutes')::integer <> 32
  THEN
    RAISE EXCEPTION 'Unexpected pending_payment projection: %', v_res;
  END IF;

  -- matched request is position 1 with 1 min connecting estimate.
  SELECT public.get_my_pharmacy_dispatch_queue_status(v_req_ar_matched) INTO v_res;
  IF (v_res->>'queue_position')::integer <> 1
     OR (v_res->>'estimated_minutes')::integer <> 1
     OR v_res->>'estimate_basis' <> 'matched_connecting'
  THEN
    RAISE EXCEPTION 'Unexpected matched queue status: %', v_res;
  END IF;

  -- 6. Doctors: 1 free live, 1 attending live, 1 stale (>120s, must not count).
  INSERT INTO public.doctors(id, user_id, license_type, license_number, specialty, active)
  VALUES
    (v_doc1, v_user_doc1, 'MN', 'CI-QDOC-1', 'Medicina General', true),
    (v_doc2, v_user_doc2, 'MN', 'CI-QDOC-2', 'Medicina General', true),
    (v_doc_stale, v_user_doc_stale, 'MN', 'CI-QDOC-3', 'Medicina General', true);

  INSERT INTO public.doctor_licenses(doctor_id, license_number, license_type, province, status)
  VALUES
    (v_doc1, 'CI-QDOC-1', 'MN', 'CABA', 'active'),
    (v_doc2, 'CI-QDOC-2', 'MN', 'CABA', 'active'),
    (v_doc_stale, 'CI-QDOC-3', 'MN', 'CABA', 'active');

  UPDATE public.profiles
  SET active = true, role = 'doctor', sss_validation_status = 'valid'
  WHERE user_id IN (v_user_doc1, v_user_doc2, v_user_doc_stale);

  INSERT INTO public.doctor_duty_status(
    doctor_id, is_on_duty, last_heartbeat_at, duty_started_at, current_active_request_id
  ) VALUES
    (v_doc1, true, now(), now(), NULL),
    (v_doc2, true, now(), now(), v_req_ar_matched),
    (v_doc_stale, true, now() - interval '121 seconds', now(), NULL);

  -- Pos 1 with 1 free, 1 attending (2 present): immediate free doctor -> 2 min.
  SELECT public.get_my_pharmacy_dispatch_queue_status(v_req_ar_1) INTO v_res;
  IF (v_res->>'present_doctors_count')::integer <> 2
     OR (v_res->>'attending_doctors_count')::integer <> 1
     OR (v_res->>'free_doctors_count')::integer <> 1
     OR (v_res->>'estimated_minutes')::integer <> 2
     OR v_res->>'estimate_basis' <> 'free_doctor_available'
  THEN
    RAISE EXCEPTION 'Unexpected free-doctor estimate (must ignore stale heartbeat): %', v_res;
  END IF;

  -- Pos 3 with 1 free, 2 present: ceil(((3 - 1) * 8) / 2) = 8 min.
  SELECT public.get_my_pharmacy_dispatch_queue_status(v_req_ar_3) INTO v_res;
  IF (v_res->>'queue_position')::integer <> 3
     OR (v_res->>'estimated_minutes')::integer <> 8
     OR v_res->>'estimate_basis' <> 'present_doctors_formula'
  THEN
    RAISE EXCEPTION 'Unexpected present-doctors formula result: %', v_res;
  END IF;

  -- 7. Advancing queue updates position dynamically across polls (3 -> 2).
  UPDATE public.pharmacy_dispatch_requests
  SET status = 'cancelled'
  WHERE id = v_req_ar_1;

  SELECT public.get_my_pharmacy_dispatch_queue_status(v_req_ar_3) INTO v_res;
  IF (v_res->>'queue_position')::integer <> 2
     OR (v_res->>'requests_ahead')::integer <> 1
  THEN
    RAISE EXCEPTION 'Queue position did not advance after cancellation: %', v_res;
  END IF;

  -- 8. service_role can fetch guest request status safely for API route forwarding.
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);

  SELECT public.get_my_pharmacy_dispatch_queue_status(v_req_ar_2) INTO v_res;
  IF COALESCE((v_res->>'found')::boolean, false) IS NOT TRUE
     OR (v_res->>'queue_position')::integer <> 1
  THEN
    RAISE EXCEPTION 'service_role lookup failed for active request: %', v_res;
  END IF;
END;
$test$;

ROLLBACK;
