-- Disposable-only behavioral smoke test for persistent, market-isolated queue.
-- This fixture contains synthetic records and rolls back all changes.
BEGIN;

-- Stub outbound push in the throwaway local database. No external traffic.
CREATE OR REPLACE FUNCTION app_private.send_authenticated_dispatch_push(
  p_user_id uuid,p_title text,p_body text,p_data jsonb
) RETURNS bigint LANGUAGE sql SECURITY DEFINER
SET search_path TO '' AS $mock_push$ SELECT 1::bigint $mock_push$;

DO $test$
DECLARE
  v_ar uuid;
  v_ar_next uuid;
  v_br uuid;
  v_doctor uuid := gen_random_uuid();
  v_doctor_user uuid := gen_random_uuid();
  v_result jsonb;
BEGIN
  -- No clinician online: the INSERT/dispatch trigger must leave both patients
  -- in a durable queue, without inventing a doctor or expiring the request.
  INSERT INTO public.pharmacy_dispatch_requests(
      patient_dni,patient_phone,patient_name,tier_requested,
      care_country,cloudflare_room_id,status)
  VALUES ('CI-AR','0000000000','Synthetic AR','general',
      'AR','ci-queue-ar-'||gen_random_uuid()::text,'searching')
  RETURNING id INTO v_ar;

  INSERT INTO public.pharmacy_dispatch_requests(
      patient_cpf,patient_phone,patient_name,tier_requested,
      care_country,cloudflare_room_id,status)
  VALUES ('00000000000','0000000000','Synthetic BR','general',
      'BR','ci-queue-br-'||gen_random_uuid()::text,'searching')
  RETURNING id INTO v_br;

  INSERT INTO public.pharmacy_dispatch_requests(
      patient_dni,patient_phone,patient_name,tier_requested,
      care_country,cloudflare_room_id,status)
  VALUES ('CI-AR-NEXT','0000000001','Synthetic AR Next','general',
      'AR','ci-queue-ar-next-'||gen_random_uuid()::text,'searching')
  RETURNING id INTO v_ar_next;

  -- now() is transaction-stable; separate fixture ages so oldest-request
  -- assertions do not depend on random UUID tie-breaking.
  UPDATE public.pharmacy_dispatch_requests SET created_at=now()-interval '3 minutes' WHERE id=v_ar;
  UPDATE public.pharmacy_dispatch_requests SET created_at=now()-interval '2 minutes' WHERE id=v_br;
  UPDATE public.pharmacy_dispatch_requests SET created_at=now()-interval '1 minute' WHERE id=v_ar_next;

  IF (SELECT status::text FROM public.pharmacy_dispatch_requests WHERE id=v_ar) <> 'searching'
     OR (SELECT status::text FROM public.pharmacy_dispatch_requests WHERE id=v_br) <> 'searching'
     OR EXISTS (SELECT 1 FROM public.pharmacy_dispatch_requests
                WHERE id IN (v_ar,v_br)
                  AND (
                    search_started_at IS NULL
                    OR search_timeout_at IS NULL
                    OR search_timeout_at < search_started_at + interval '14 minutes 59 seconds'
                    OR search_timeout_at > search_started_at + interval '15 minutes 1 second'
                  ))
  THEN
    RAISE EXCEPTION 'No-doctor search must persist with a server-owned 15-minute window in its country-specific queue';
  END IF;

  -- The production matcher enforces payment-first before looking for a
  -- clinician. Verify that contract, then disable the gate only inside this
  -- rollback-only fixture to exercise the persistent no-doctor queue.
  SELECT public.match_dispatch_doctors(v_ar) INTO v_result;
  IF v_result->>'code' <> 'COUNTRY_PAYMENT_REQUIRED' THEN
    RAISE EXCEPTION 'Unpaid AR request bypassed payment-first dispatch: %',v_result;
  END IF;

  UPDATE public.pharmacy_dispatch_pricing_configs
  SET require_payment_before_dispatch=false
  WHERE country_code='AR';

  SELECT public.match_dispatch_doctors(v_ar) INTO v_result;
  IF v_result->>'code' <> 'WAITING_FOR_COUNTRY_DOCTOR' THEN
    RAISE EXCEPTION 'Unexpected no-doctor result after test-only payment override: %',v_result;
  END IF;

  -- Activate one synthetic AR physician. Pending clinical approval must
  -- prevent guard activation, irrespective of heartbeat or FCM registration.
  INSERT INTO auth.users(id,email)
    VALUES(v_doctor_user,'queue-ci-'||v_doctor_user||'@example.invalid');
  INSERT INTO public.doctors(
      id,user_id,license_type,license_number,specialty,active)
    VALUES(v_doctor,v_doctor_user,'MN','CI-TEST-123','Medicina General',true);
  IF (SELECT care_country FROM public.doctors WHERE id=v_doctor) IS DISTINCT FROM 'AR' THEN
    RAISE EXCEPTION 'Generated doctor country mismatch';
  END IF;

  INSERT INTO public.doctor_licenses (doctor_id,license_number,license_type,province,status)
  VALUES (v_doctor,'CI-TEST-123','MN','CABA','active');

  UPDATE public.profiles
  SET active=true, role='doctor', sss_validation_status='pending_review', fcm_token=NULL
  WHERE user_id=v_doctor_user;

  IF app_private.is_doctor_dispatch_approved(v_doctor) THEN
    RAISE EXCEPTION 'Pending doctor incorrectly approved';
  END IF;
  PERFORM set_config('request.jwt.claim.role','service_role',true);
  BEGIN
    PERFORM public.set_doctor_duty_status(v_doctor,true,ARRAY['general']::public.dispatch_tier_category[]);
    RAISE EXCEPTION 'Pending doctor was able to activate clinical guard';
  EXCEPTION
    WHEN insufficient_privilege THEN
      NULL; -- Expected DOCTOR_PENDING_CLINICAL_APPROVAL.
  END;

  -- Administrative approval changes only professional validation.
  UPDATE public.profiles
  SET sss_validation_status='valid'
  WHERE user_id=v_doctor_user;

  IF NOT app_private.is_doctor_dispatch_approved(v_doctor) THEN
    RAISE EXCEPTION 'Approved doctor still refused by clinical authorization predicate';
  END IF;

  -- No signal: an explicit on-duty row alone must not create a clinical offer.
  INSERT INTO public.doctor_duty_status(
      doctor_id,is_on_duty,last_heartbeat_at,duty_started_at)
    VALUES(v_doctor,true,NOW()-INTERVAL '121 seconds',NOW());

  IF app_private.has_doctor_dispatch_presence(v_doctor) THEN
    RAISE EXCEPTION 'Heartbeat older than 120 seconds must not qualify, with or without FCM';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.dispatch_offers
    WHERE dispatch_request_id=v_ar AND doctor_id=v_doctor AND status='pending'
  ) THEN
    RAISE EXCEPTION 'Doctor without a presence signal received an offer';
  END IF;

  -- FCM alone is not presence: registering a destination with a stale
  -- heartbeat must neither satisfy the predicate nor wake the queue.
  UPDATE public.profiles
  SET fcm_token='synthetic-dispatch-fcm-token', device_platform='android'
  WHERE user_id=v_doctor_user;

  IF app_private.has_doctor_dispatch_presence(v_doctor) THEN
    RAISE EXCEPTION 'FCM destination alone must not satisfy the live presence predicate';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.dispatch_offers
    WHERE doctor_id=v_doctor AND status='pending'
  ) THEN
    RAISE EXCEPTION 'FCM registration without live presence woke the queue';
  END IF;

  -- Live heartbeat while explicitly on duty wakes the oldest request in the
  -- physician's own country via the duty-status trigger. No explicit matcher
  -- RPC from the test/client substitutes for that trigger.
  UPDATE public.doctor_duty_status
  SET last_heartbeat_at=NOW()
  WHERE doctor_id=v_doctor;

  IF NOT app_private.has_doctor_dispatch_presence(v_doctor) THEN
    RAISE EXCEPTION 'On-duty doctor with fresh heartbeat must satisfy the shared presence predicate';
  END IF;

  IF NOT EXISTS (
       SELECT 1 FROM public.dispatch_offers o
       WHERE o.dispatch_request_id=v_ar AND o.doctor_id=v_doctor
         AND o.status='pending' AND o.expires_at>NOW()
     )
     OR EXISTS (
       SELECT 1 FROM public.dispatch_offers o
       WHERE o.dispatch_request_id IN (v_br,v_ar_next)
     )
  THEN
    RAISE EXCEPTION 'Live heartbeat did not automatically wake only the oldest AR request';
  END IF;

  -- Re-saving the same token must not generate another offer or notification.
  UPDATE public.profiles
  SET fcm_token='synthetic-dispatch-fcm-token'
  WHERE user_id=v_doctor_user;
  IF (
    SELECT count(*) FROM public.dispatch_offers
    WHERE doctor_id=v_doctor AND status='pending' AND expires_at>NOW()
  ) <> 1 THEN
    RAISE EXCEPTION 'Unchanged FCM token caused a duplicate pending offer';
  END IF;

  -- Simulate that the first request/offer has reached its independent 30-second
  -- expiry. A real token rotation then wakes the next AR request because
  -- live presence still holds; the token itself is not the presence signal.
  UPDATE public.dispatch_offers
  SET status='expired'
  WHERE dispatch_request_id=v_ar AND doctor_id=v_doctor AND status='pending';
  UPDATE public.pharmacy_dispatch_requests
  SET status='expired'
  WHERE id=v_ar AND status='searching';

  UPDATE public.profiles
  SET fcm_token='synthetic-dispatch-fcm-token-rotated'
  WHERE user_id=v_doctor_user;

  IF NOT EXISTS (
       SELECT 1 FROM public.dispatch_offers o
       WHERE o.dispatch_request_id=v_ar_next AND o.doctor_id=v_doctor
         AND o.status='pending' AND o.expires_at>NOW()
     )
     OR EXISTS (
       SELECT 1 FROM public.dispatch_offers o
       WHERE o.dispatch_request_id=v_br
     )
  THEN
    RAISE EXCEPTION 'Token rotation with live presence did not wake the next same-country request';
  END IF;

  -- Clearing the destination never wakes a queue or revokes an already-issued
  -- live offer; presence is the fresh heartbeat, so eligibility remains.
  UPDATE public.profiles
  SET fcm_token=NULL, device_platform=NULL
  WHERE user_id=v_doctor_user;
  IF NOT app_private.has_doctor_dispatch_presence(v_doctor) THEN
    RAISE EXCEPTION 'Clearing FCM must not remove live heartbeat presence';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.dispatch_offers
    WHERE dispatch_request_id=v_ar_next AND doctor_id=v_doctor
      AND status='pending' AND expires_at>NOW()
  ) THEN
    RAISE EXCEPTION 'Clearing FCM revoked an already-issued live offer';
  END IF;

  -- An explicitly empty registration is also a no-op for queue wake-up.
  UPDATE public.profiles
  SET fcm_token='',device_platform='android'
  WHERE user_id=v_doctor_user;
  IF NOT EXISTS (
    SELECT 1 FROM public.dispatch_offers
    WHERE dispatch_request_id=v_ar_next AND doctor_id=v_doctor
      AND status='pending' AND expires_at>NOW()
  ) OR EXISTS (
    SELECT 1 FROM public.dispatch_offers
    WHERE dispatch_request_id IN (v_br)
      AND doctor_id=v_doctor
  ) THEN
    RAISE EXCEPTION 'Empty FCM token unexpectedly changed the existing offer or crossed country';
  END IF;

  -- Recovery hashes are strictly server-only, and must be revoked when the
  -- original guest leaves the waiting queue.
  IF has_table_privilege('anon','public.pharmacy_guest_dispatch_sessions','SELECT')
     OR has_table_privilege('authenticated','public.pharmacy_guest_dispatch_sessions','SELECT')
  THEN
    RAISE EXCEPTION 'Guest recovery credential hashes are exposed to clients';
  END IF;

  INSERT INTO public.pharmacy_guest_dispatch_sessions(request_id,token_sha256)
    VALUES(v_br,repeat('a',64));
  UPDATE public.pharmacy_dispatch_requests SET status='cancelled'
    WHERE id=v_br;
  IF NOT EXISTS (
    SELECT 1 FROM public.pharmacy_guest_dispatch_sessions
    WHERE request_id=v_br AND revoked_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Guest recovery credential was not revoked on cancellation';
  END IF;

  -- Age the heartbeat past the live window: future eligibility ends, but the
  -- already-issued live offer must survive and remain claimable.
  UPDATE public.doctor_duty_status
  SET last_heartbeat_at=NOW()-INTERVAL '121 seconds'
  WHERE doctor_id=v_doctor;
  IF app_private.has_doctor_dispatch_presence(v_doctor) THEN
    RAISE EXCEPTION 'Stale heartbeat must end future dispatch eligibility';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.dispatch_offers
    WHERE dispatch_request_id=v_ar_next AND doctor_id=v_doctor
      AND status='pending' AND expires_at>NOW()
  ) THEN
    RAISE EXCEPTION 'Stale heartbeat revoked an already-issued live offer';
  END IF;

  -- A valid, doctor-specific offer is claimable without a second presence
  -- check; claim revalidates duty, clinical approval, country, tier and busy-state.
  PERFORM set_config('request.jwt.claim.role','service_role',true);
  SELECT public.claim_pharmacy_request_tier(v_doctor,v_ar_next) INTO v_result;
  IF COALESCE(v_result->>'success','false') <> 'true'
    OR (SELECT status::text FROM public.pharmacy_dispatch_requests WHERE id=v_ar_next) <> 'matched'
    OR (SELECT assigned_doctor_id FROM public.pharmacy_dispatch_requests WHERE id=v_ar_next) <> v_doctor
  THEN
    RAISE EXCEPTION 'AR offer acceptance failed after heartbeat went stale: %',v_result;
  END IF;

  UPDATE public.pharmacy_dispatch_requests SET status='in_call'
  WHERE id=v_ar_next AND status='matched';

  IF (SELECT status::text FROM public.pharmacy_dispatch_requests WHERE id=v_ar_next) <> 'in_call' THEN
    RAISE EXCEPTION 'Accepted AR patient did not become video-joinable';
  END IF;
END;
$test$;

ROLLBACK;
