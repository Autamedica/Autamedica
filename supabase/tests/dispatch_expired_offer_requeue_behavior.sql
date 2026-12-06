-- Behavioral test for QA2 Defeito Novo 1 (P0):
-- Paid searching requests must re-offer after a 30s offer expires instead of
-- stranding in 'searching' for 5-15 minutes, while explicit declines retain
-- the 5-minute cooldown and cross-country isolation stays strict.
BEGIN;

CREATE OR REPLACE FUNCTION app_private.send_authenticated_dispatch_push(
  p_user_id uuid, p_title text, p_body text, p_data jsonb
) RETURNS bigint LANGUAGE sql SECURITY DEFINER
SET search_path TO '' AS $mock_push$ SELECT 1::bigint $mock_push$;

DO $test$
DECLARE
  v_br_doc uuid := gen_random_uuid();
  v_br_user uuid := gen_random_uuid();
  v_reviewer uuid := gen_random_uuid();
  v_ar_doc uuid := gen_random_uuid();
  v_ar_user uuid := gen_random_uuid();
  v_br_req uuid;
  v_payment uuid;
  v_offer_id uuid;
  v_result jsonb;
  v_ar_offers jsonb;
  v_br_offers jsonb;
  v_price_minor integer;
BEGIN
  SELECT consultation_price_minor
    INTO v_price_minor
  FROM public.pharmacy_dispatch_pricing_configs
  WHERE country_code = 'BR';

  -- Create reviewer + approved BR doctor on duty with fresh heartbeat
  INSERT INTO auth.users(id, email)
    VALUES (v_br_user, 'requeue-br-' || v_br_user || '@example.invalid');
  INSERT INTO auth.users(id, email)
    VALUES (v_reviewer, 'requeue-reviewer-' || v_reviewer || '@example.invalid');
  UPDATE public.profiles SET active = true, role = 'doctor' WHERE user_id = v_br_user;
  UPDATE public.profiles SET active = true, role = 'admin' WHERE user_id = v_reviewer;

  INSERT INTO public.doctors(id, user_id, license_type, license_number, uf_brazil, specialty, active)
    VALUES (v_br_doc, v_br_user, 'CRM', '965432', 'SP', 'Medicina General', true);

  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  INSERT INTO public.doctor_licenses(
    doctor_id, license_number, license_type, uf_brazil, status,
    cfm_validation_status, cfm_evidence_path, cfm_review_notes,
    cfm_reviewed_by, cfm_reviewed_at, cfm_last_checked_at
  ) VALUES (
    v_br_doc, '965432', 'CRM', 'SP', 'active',
    'valid', 'ci/' || v_br_doc::text || '/cfm-proof.pdf',
    'Verified CRM-SP active in CFM registry for isolated requeue test',
    v_reviewer, now(), now()
  );
  INSERT INTO public.doctor_duty_status(doctor_id, is_on_duty, last_heartbeat_at, duty_started_at)
    VALUES (v_br_doc, true, now(), now() - interval '10 minutes');

  -- Create approved AR doctor on duty to confirm zero cross-country leakage
  INSERT INTO auth.users(id, email)
    VALUES (v_ar_user, 'requeue-ar-' || v_ar_user || '@example.invalid');
  INSERT INTO public.doctors(id, user_id, license_type, license_number, specialty, active)
    VALUES (v_ar_doc, v_ar_user, 'MN', '554433', 'Medicina General', true);
  INSERT INTO public.doctor_licenses(doctor_id, license_number, license_type, province, status)
    VALUES (v_ar_doc, '554433', 'MN', 'CABA', 'active');
  UPDATE public.profiles
  SET active = true, role = 'doctor', sss_validation_status = 'valid'
  WHERE user_id = v_ar_user;
  INSERT INTO public.doctor_duty_status(doctor_id, is_on_duty, last_heartbeat_at, duty_started_at)
    VALUES (v_ar_doc, true, now(), now() - interval '10 minutes');

  -- Create paid BR dispatch request (quote columns are populated by server trigger)
  INSERT INTO public.pharmacy_dispatch_requests(
    patient_cpf, patient_phone, patient_name, tier_requested,
    care_country, cloudflare_room_id, status
  ) VALUES (
    '73928461591', '+5511999990001', 'QA Paid BR Patient', 'general',
    'BR', 'ci-requeue-br-' || gen_random_uuid()::text, 'searching'
  ) RETURNING id INTO v_br_req;

  INSERT INTO public.pharmacy_dispatch_payments(
    dispatch_request_id, amount_minor, currency, provider, status
  ) VALUES (
    v_br_req, v_price_minor, 'BRL', 'mercadopago', 'pending'
  ) RETURNING id INTO v_payment;

  UPDATE public.pharmacy_dispatch_payments
  SET status = 'approved',
      provider_payment_id = '123456789012',
      paid_at = now()
  WHERE id = v_payment;

  -- 1. Initial match issues (or retained via trigger) a 30-second offer to the BR doctor.
  SELECT public.match_dispatch_doctors(v_br_req) INTO v_result;
  IF COALESCE(v_result->>'code', '') NOT IN ('OFFER_SENT', 'OFFER_ALREADY_PENDING') THEN
    RAISE EXCEPTION 'Initial paid BR match failed: %', v_result;
  END IF;

  SELECT id INTO v_offer_id
  FROM public.dispatch_offers
  WHERE dispatch_request_id = v_br_req AND doctor_id = v_br_doc;
  IF v_offer_id IS NULL THEN
    RAISE EXCEPTION 'Expected initial dispatch offer for BR doctor';
  END IF;

  -- 2. Simulate the 30s offer expiring and already being marked 'expired' 50s after offered_at
  --    (exact scenario where the paid patient used to be stranded for 5-15 minutes).
  UPDATE public.dispatch_offers
  SET status = 'expired',
      offered_at = now() - interval '50 seconds',
      expires_at = now() - interval '20 seconds'
  WHERE id = v_offer_id;

  -- 3. AR doctor polling must NOT wake or see the BR request.
  PERFORM set_config('request.jwt.claim.sub', v_ar_user::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SELECT public.get_my_pending_dispatch_offers() INTO v_ar_offers;
  IF jsonb_array_length(v_ar_offers) <> 0 THEN
    RAISE EXCEPTION 'AR doctor unexpectedly received BR offer: %', v_ar_offers;
  END IF;

  -- 4. advance_expired_dispatch_offers() must recover the orphaned paid BR request
  --    and re-issue a fresh live pending offer to the BR doctor.
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM public.advance_expired_dispatch_offers();

  IF NOT EXISTS (
    SELECT 1 FROM public.dispatch_offers
    WHERE id = v_offer_id
      AND status = 'pending'
      AND expires_at > now()
  ) THEN
    RAISE EXCEPTION 'Orphaned paid BR request was NOT re-offered after expired offer cooldown';
  END IF;

  -- 5. Simulate another missed offer (50s old) and verify BR doctor polling wakes it directly.
  UPDATE public.dispatch_offers
  SET status = 'expired',
      offered_at = now() - interval '50 seconds',
      expires_at = now() - interval '20 seconds'
  WHERE id = v_offer_id;

  PERFORM set_config('request.jwt.claim.sub', v_br_user::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SELECT public.get_my_pending_dispatch_offers() INTO v_br_offers;
  IF jsonb_array_length(v_br_offers) <> 1 OR (v_br_offers->0->>'id')::uuid <> v_br_req THEN
    RAISE EXCEPTION 'BR doctor queue poll did not recover orphaned paid BR request: %', v_br_offers;
  END IF;

  -- 6. Explicit doctor decline MUST still keep the 5-minute cooldown (no immediate spam).
  UPDATE public.dispatch_offers
  SET status = 'declined',
      offered_at = now() - interval '50 seconds',
      expires_at = now() - interval '20 seconds'
  WHERE id = v_offer_id;

  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM public.advance_expired_dispatch_offers();

  IF EXISTS (
    SELECT 1 FROM public.dispatch_offers
    WHERE id = v_offer_id
      AND status = 'pending'
      AND expires_at > now()
  ) THEN
    RAISE EXCEPTION 'Explicitly declined offer bypassed its 5-minute cooldown';
  END IF;
END;
$test$;

ROLLBACK;
