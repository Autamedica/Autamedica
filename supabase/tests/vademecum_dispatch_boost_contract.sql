-- Contract & behavioral tests for #1094 (Vademécum C: capped internal
-- visibility and dispatch-queue boost for verified peer validators).
-- Runs inside a rolled-back transaction in ephemeral local CI Postgres only.
BEGIN;

-- 1. Privilege & matcher-definition contract assertions
DO $privileges_and_matcher$
DECLARE
  v_matcher text := lower(pg_get_functiondef('app_private.match_dispatch_doctors_without_switch(uuid)'::regprocedure));
BEGIN
  IF has_function_privilege('anon', 'app_private.get_doctor_vademecum_dispatch_boost(uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'app_private.get_doctor_vademecum_dispatch_boost(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'app_private.get_doctor_vademecum_dispatch_boost(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: invalid privileges on app_private.get_doctor_vademecum_dispatch_boost(uuid)';
  END IF;

  IF has_function_privilege('anon', 'public.list_doctors_vademecum_visibility_boost(uuid[])', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.list_doctors_vademecum_visibility_boost(uuid[])', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.list_doctors_vademecum_visibility_boost(uuid[])', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: invalid privileges on public.list_doctors_vademecum_visibility_boost(uuid[])';
  END IF;

  IF has_function_privilege('anon', 'public.get_vademecum_validator_metrics()', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.get_vademecum_validator_metrics()', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.get_vademecum_validator_metrics()', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: invalid privileges on public.get_vademecum_validator_metrics()';
  END IF;

  IF position('get_doctor_vademecum_dispatch_boost(d.id)' IN v_matcher) = 0
     OR position('has_doctor_dispatch_presence(d.id)' IN v_matcher) = 0
     OR position('for update of dds skip locked' IN v_matcher) = 0
     OR position('recent.status=''accepted''' IN v_matcher) = 0
     OR position('limit 20' IN v_matcher) = 0
     OR position('when count(*) = 0 then 0::numeric' IN v_matcher) = 0
     OR position('max(recent.offered_at)' IN v_matcher) = 0
     OR position('last_heartbeat_at' IN v_matcher) > 0
     OR position('fcm_token' IN v_matcher) > 0
     OR position('net.http_post' IN v_matcher) > 0 THEN
    RAISE EXCEPTION 'FAIL: matcher definition lost mandatory contract invariants';
  END IF;
END $privileges_and_matcher$;

-- 2. Behavioral matrix (synthetic AR doctors, zero PII, rolled back cleanly)
DO $behavior$
DECLARE
  v_suffix text := replace(gen_random_uuid()::text, '-', '');
  v_doc_a_uid uuid := gen_random_uuid();
  v_doc_b_uid uuid := gen_random_uuid();
  v_doc_c_uid uuid := gen_random_uuid();
  v_unver_uid uuid := gen_random_uuid();

  v_doc_a_id uuid := gen_random_uuid();
  v_doc_b_id uuid := gen_random_uuid();
  v_doc_c_id uuid := gen_random_uuid();

  v_int_ids text[];
  v_currency text;
  v_price_minor integer;
  v_fee_minor integer;

  v_req1 uuid := gen_random_uuid();
  v_req2 uuid := gen_random_uuid();
  v_req3 uuid := gen_random_uuid();
  v_hist_req uuid;
  v_idx integer;
  v_res jsonb;
  v_boost numeric;
  v_batch jsonb;
  v_metrics jsonb;
  v_raised boolean;
  v_duty_ts timestamptz := now() - interval '1 hour';
BEGIN
  -- Block external FCM/pg_net push calls inside this rolled-back transaction.
  CREATE OR REPLACE FUNCTION app_private.send_authenticated_dispatch_push(
    p_user_id uuid, p_title text, p_body text, p_data jsonb
  ) RETURNS bigint
  LANGUAGE sql SECURITY DEFINER SET search_path TO ''
  AS $stub$ SELECT NULL::bigint $stub$;

  SELECT currency, consultation_price_minor, doctor_fee_minor
    INTO v_currency, v_price_minor, v_fee_minor
  FROM public.pharmacy_dispatch_pricing_configs
  WHERE country_code = 'AR';

  UPDATE public.platform_operational_switches
  SET dispatch_engine_enabled = true
  WHERE id = 'global';

  UPDATE public.pharmacy_dispatch_pricing_configs
  SET require_payment_before_dispatch = false
  WHERE country_code = 'AR';

  -- Pick 10 published critical interactions (fallback to any published if fewer critical exist).
  SELECT array_agg(id ORDER BY id) INTO v_int_ids
  FROM (
    SELECT id
    FROM public.vademecum_drug_interactions
    WHERE publication_status = 'approved_published'
      AND severity_tier IN ('contraindicated', 'major_action_required')
    ORDER BY id
    LIMIT 10
  ) crit;

  IF COALESCE(array_length(v_int_ids, 1), 0) < 10 THEN
    RAISE EXCEPTION 'FAIL: expected at least 10 critical published interactions for #1094 test';
  END IF;

  -- Synthetic auth users (zero PII).
  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) VALUES
    (v_doc_a_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'vad1094-a-' || v_suffix || '@synthetic.invalid', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now()),
    (v_doc_b_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'vad1094-b-' || v_suffix || '@synthetic.invalid', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now()),
    (v_doc_c_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'vad1094-c-' || v_suffix || '@synthetic.invalid', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now()),
    (v_unver_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'vad1094-u-' || v_suffix || '@synthetic.invalid', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now());

  UPDATE public.profiles SET role = 'doctor', active = true, sss_validation_status = 'valid', first_name = 'Sint', last_name = 'A', fcm_token = NULL WHERE user_id = v_doc_a_uid;
  UPDATE public.profiles SET role = 'doctor', active = true, sss_validation_status = 'valid', first_name = 'Sint', last_name = 'B', fcm_token = NULL WHERE user_id = v_doc_b_uid;
  UPDATE public.profiles SET role = 'doctor', active = true, sss_validation_status = 'valid', first_name = 'Sint', last_name = 'C', fcm_token = NULL WHERE user_id = v_doc_c_uid;
  UPDATE public.profiles SET role = 'doctor', active = true, sss_validation_status = 'pending_review', first_name = 'Sint', last_name = 'U', fcm_token = NULL WHERE user_id = v_unver_uid;

  INSERT INTO public.doctors (id, user_id, license_type, license_number, specialty, active)
  VALUES (v_doc_a_id, v_doc_a_uid, 'MN', 'V1094-A-' || left(v_suffix, 6), 'Clínica Médica', true)
  ON CONFLICT (user_id) DO UPDATE SET
    license_type = EXCLUDED.license_type,
    license_number = EXCLUDED.license_number,
    specialty = EXCLUDED.specialty,
    active = EXCLUDED.active
  RETURNING id INTO v_doc_a_id;

  INSERT INTO public.doctors (id, user_id, license_type, license_number, specialty, active)
  VALUES (v_doc_b_id, v_doc_b_uid, 'MN', 'V1094-B-' || left(v_suffix, 6), 'Clínica Médica', true)
  ON CONFLICT (user_id) DO UPDATE SET
    license_type = EXCLUDED.license_type,
    license_number = EXCLUDED.license_number,
    specialty = EXCLUDED.specialty,
    active = EXCLUDED.active
  RETURNING id INTO v_doc_b_id;

  INSERT INTO public.doctors (id, user_id, license_type, license_number, specialty, active)
  VALUES (v_doc_c_id, v_doc_c_uid, 'MN', 'V1094-C-' || left(v_suffix, 6), 'Clínica Médica', true)
  ON CONFLICT (user_id) DO UPDATE SET
    license_type = EXCLUDED.license_type,
    license_number = EXCLUDED.license_number,
    specialty = EXCLUDED.specialty,
    active = EXCLUDED.active
  RETURNING id INTO v_doc_c_id;

  INSERT INTO public.doctor_licenses (doctor_id, license_number, license_type, province, status)
  VALUES
    (v_doc_a_id, 'V1094-A-' || left(v_suffix, 6), 'MN', 'CABA', 'active'),
    (v_doc_b_id, 'V1094-B-' || left(v_suffix, 6), 'MN', 'CABA', 'active'),
    (v_doc_c_id, 'V1094-C-' || left(v_suffix, 6), 'MN', 'CABA', 'active');

  IF NOT (
    app_private.is_doctor_dispatch_approved(v_doc_a_id)
    AND app_private.is_doctor_dispatch_approved(v_doc_b_id)
    AND app_private.is_doctor_dispatch_approved(v_doc_c_id)
  ) THEN
    RAISE EXCEPTION 'FAIL: synthetic doctors must be dispatch-approved';
  END IF;

  -- Seed 10 recent critical active validations for doc_a => 10 * (10 + 10 + 5) = 250 => exact cap 0.1000.
  INSERT INTO public.vademecum_interaction_validations (
    interaction_id, doctor_id, verdict, nuance_comment, review_duration_ms, status, abuse_flag_active
  )
  SELECT unnest(v_int_ids), v_doc_a_id, 'correct_with_nuance', 'Revisión sintética para prueba contractual', 12000, 'active', false;

  v_boost := app_private.get_doctor_vademecum_dispatch_boost(v_doc_a_id);
  IF v_boost <> 0.1000 THEN
    RAISE EXCEPTION 'FAIL: expected capped dispatch boost 0.1000 for doc_a, got %', v_boost;
  END IF;
  IF app_private.get_doctor_vademecum_dispatch_boost(v_doc_b_id) <> 0 THEN
    RAISE EXCEPTION 'FAIL: expected 0 dispatch boost for non-validator doc_b';
  END IF;

  -- Seed duty rows without firing auto-wakeup trigger during setup.
  ALTER TABLE public.doctor_duty_status DISABLE TRIGGER trg_dispatch_on_doctor_presence;
  INSERT INTO public.doctor_duty_status (
    doctor_id, is_on_duty, active_tiers, duty_started_at, current_active_request_id, last_heartbeat_at, updated_at
  ) VALUES
    (v_doc_a_id, true, ARRAY['general']::public.dispatch_tier_category[], v_duty_ts, NULL, now() - interval '10 minutes', now()),
    (v_doc_b_id, true, ARRAY['general']::public.dispatch_tier_category[], v_duty_ts, NULL, now(), now()),
    (v_doc_c_id, false, ARRAY['general']::public.dispatch_tier_category[], v_duty_ts, NULL, now(), now())
  ON CONFLICT (doctor_id) DO UPDATE SET
    is_on_duty = EXCLUDED.is_on_duty,
    active_tiers = EXCLUDED.active_tiers,
    duty_started_at = EXCLUDED.duty_started_at,
    current_active_request_id = NULL,
    last_heartbeat_at = EXCLUDED.last_heartbeat_at,
    updated_at = now();
  ALTER TABLE public.doctor_duty_status ENABLE TRIGGER trg_dispatch_on_doctor_presence;

  -- Keep any pre-existing doctors out of the test pool by setting them off-duty inside this rolled-back tx.
  UPDATE public.doctor_duty_status
  SET is_on_duty = false
  WHERE doctor_id NOT IN (v_doc_a_id, v_doc_b_id, v_doc_c_id);

  -- CASE 1: Live presence ALWAYS rules — stale-heartbeat validator doc_a MUST NOT receive offer; doc_b does.
  INSERT INTO public.pharmacy_dispatch_requests (
    id, patient_dni, patient_phone, patient_name, tier_requested, care_country,
    cloudflare_room_id, status, currency, price_minor, doctor_fee_minor
  ) VALUES (
    v_req1, 'CI-1094-1', '0000000001', 'Synthetic 1', 'general', 'AR',
    'cf-1094-1-' || left(v_suffix, 8), 'searching', v_currency, v_price_minor, v_fee_minor
  );

  v_res := app_private.match_dispatch_doctors_without_switch(v_req1);
  IF v_res->>'code' <> 'OFFER_SENT' OR (v_res->>'doctor_id')::uuid <> v_doc_b_id THEN
    RAISE EXCEPTION 'FAIL Case 1 (live presence rules): expected OFFER_SENT to doc_b (%), got %', v_doc_b_id, v_res;
  END IF;

  -- Clear Case 1 offer and expire request so trigger cannot re-dispatch v_req1 before Case 2.
  DELETE FROM public.dispatch_offers WHERE dispatch_request_id = v_req1;
  UPDATE public.pharmacy_dispatch_requests SET status = 'expired' WHERE id = v_req1;

  -- CASE 2: Present active validator doc_a wins equal-acceptance tie over present non-validator doc_b.
  ALTER TABLE public.doctor_duty_status DISABLE TRIGGER trg_dispatch_on_doctor_presence;
  UPDATE public.doctor_duty_status
  SET last_heartbeat_at = now(), duty_started_at = v_duty_ts
  WHERE doctor_id IN (v_doc_a_id, v_doc_b_id);
  ALTER TABLE public.doctor_duty_status ENABLE TRIGGER trg_dispatch_on_doctor_presence;

  INSERT INTO public.pharmacy_dispatch_requests (
    id, patient_dni, patient_phone, patient_name, tier_requested, care_country,
    cloudflare_room_id, status, currency, price_minor, doctor_fee_minor
  ) VALUES (
    v_req2, 'CI-1094-2', '0000000002', 'Synthetic 2', 'general', 'AR',
    'cf-1094-2-' || left(v_suffix, 8), 'searching', v_currency, v_price_minor, v_fee_minor
  );

  v_res := app_private.match_dispatch_doctors_without_switch(v_req2);
  IF v_res->>'code' <> 'OFFER_SENT' OR (v_res->>'doctor_id')::uuid <> v_doc_a_id THEN
    RAISE EXCEPTION 'FAIL Case 2 (validator wins tie): expected OFFER_SENT to doc_a (%), got %', v_doc_a_id, v_res;
  END IF;

  DELETE FROM public.dispatch_offers WHERE dispatch_request_id = v_req2;
  UPDATE public.pharmacy_dispatch_requests SET status = 'expired' WHERE id = v_req2;

  -- CASE 3: Explicit cap prevents deforming dispatch.
  -- doc_a: 7/10 = 0.70 + 0.10 cap = 0.80. doc_c: 9/10 = 0.90 + 0.00 = 0.90 => doc_c MUST win.
  FOR v_idx IN 1..10 LOOP
    v_hist_req := gen_random_uuid();
    INSERT INTO public.pharmacy_dispatch_requests (
      id, patient_dni, patient_phone, patient_name, tier_requested, care_country,
      cloudflare_room_id, status, currency, price_minor, doctor_fee_minor
    ) VALUES (
      v_hist_req, 'CI-1094-H' || v_idx, '0000000099', 'Synthetic Hist ' || v_idx, 'general', 'AR',
      'cf-1094-h-' || v_idx || '-' || left(v_suffix, 6), 'expired', v_currency, v_price_minor, v_fee_minor
    );

    INSERT INTO public.dispatch_offers (
      dispatch_request_id, doctor_id, offered_at, expires_at, status, price_minor, currency
    ) VALUES
      (
        v_hist_req, v_doc_a_id,
        now() - interval '2 hours' - make_interval(mins => v_idx),
        now() - interval '2 hours' - make_interval(mins => v_idx) + interval '30 seconds',
        CASE WHEN v_idx <= 7 THEN 'accepted' ELSE 'expired' END,
        v_fee_minor, v_currency
      ),
      (
        v_hist_req, v_doc_c_id,
        now() - interval '2 hours' - make_interval(mins => v_idx),
        now() - interval '2 hours' - make_interval(mins => v_idx) + interval '30 seconds',
        CASE WHEN v_idx <= 9 THEN 'accepted' ELSE 'expired' END,
        v_fee_minor, v_currency
      );
  END LOOP;

  ALTER TABLE public.doctor_duty_status DISABLE TRIGGER trg_dispatch_on_doctor_presence;
  UPDATE public.doctor_duty_status SET is_on_duty = false WHERE doctor_id = v_doc_b_id;
  UPDATE public.doctor_duty_status SET is_on_duty = true, last_heartbeat_at = now(), duty_started_at = v_duty_ts WHERE doctor_id IN (v_doc_a_id, v_doc_c_id);
  ALTER TABLE public.doctor_duty_status ENABLE TRIGGER trg_dispatch_on_doctor_presence;

  INSERT INTO public.pharmacy_dispatch_requests (
    id, patient_dni, patient_phone, patient_name, tier_requested, care_country,
    cloudflare_room_id, status, currency, price_minor, doctor_fee_minor
  ) VALUES (
    v_req3, 'CI-1094-3', '0000000003', 'Synthetic 3', 'general', 'AR',
    'cf-1094-3-' || left(v_suffix, 8), 'searching', v_currency, v_price_minor, v_fee_minor
  );

  v_res := app_private.match_dispatch_doctors_without_switch(v_req3);
  IF v_res->>'code' <> 'OFFER_SENT' OR (v_res->>'doctor_id')::uuid <> v_doc_c_id THEN
    RAISE EXCEPTION 'FAIL Case 3 (cap prevents deformation): expected OFFER_SENT to doc_c (%), got %', v_doc_c_id, v_res;
  END IF;

  -- CASE 4: Peer-reverted and abuse-flagged validations yield ZERO boost while remaining observable.
  PERFORM set_config('autamedica.vademecum_peer_rpc', 'on', true);
  UPDATE public.vademecum_interaction_validations
  SET status = 'reverted_by_peer'
  WHERE doctor_id = v_doc_a_id
    AND interaction_id = ANY(v_int_ids[1:5]);

  UPDATE public.vademecum_interaction_validations
  SET abuse_flag_active = true, abuse_signal_reason = 'synthetic_burst_signal'
  WHERE doctor_id = v_doc_a_id
    AND interaction_id = ANY(v_int_ids[6:10]);
  PERFORM set_config('autamedica.vademecum_peer_rpc', '', true);

  IF app_private.get_doctor_vademecum_dispatch_boost(v_doc_a_id) <> 0 THEN
    RAISE EXCEPTION 'FAIL Case 4: reverted/abuse-flagged validations must yield 0 dispatch boost';
  END IF;

  SELECT elem INTO v_batch
  FROM jsonb_array_elements(public.list_doctors_vademecum_visibility_boost(ARRAY[v_doc_a_id])) AS elem
  LIMIT 1;

  IF (v_batch->>'active_validations_count')::integer <> 0
     OR (v_batch->>'visibility_boost')::numeric <> 0
     OR (v_batch->>'dispatch_boost')::numeric <> 0
     OR (v_batch->>'reverted_count')::integer <> 5
     OR (v_batch->>'abuse_flagged_count')::integer <> 5
     OR v_batch->>'validator_tier' <> 'none' THEN
    RAISE EXCEPTION 'FAIL Case 4 batch summary mismatch: %', v_batch;
  END IF;

  -- CASE 5: Authenticated observability RPC reports policy, own metrics, live presence, and abuse signals.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_doc_a_uid, 'role', 'authenticated')::text, true);
  v_metrics := public.get_vademecum_validator_metrics();

  IF (v_metrics->'policy'->>'dispatch_boost_max_bps')::integer <> 1000
     OR (v_metrics->'policy'->>'visibility_boost_max_points')::integer <> 10
     OR (v_metrics->'policy'->>'live_presence_mandatory')::boolean IS NOT TRUE
     OR (v_metrics->'my_metrics'->>'reverted_count')::integer <> 5
     OR (v_metrics->'my_metrics'->>'abuse_flagged_count')::integer <> 5
     OR (v_metrics->'my_metrics'->>'has_live_dispatch_presence')::boolean IS NOT TRUE
     OR (v_metrics->'telemetry'->>'open_abuse_signals_count')::integer < 5
     OR (v_metrics->'telemetry'->>'peer_reverted_count')::integer < 5 THEN
    RAISE EXCEPTION 'FAIL Case 5 metrics payload mismatch: %', v_metrics;
  END IF;

  -- Unverified caller must be denied with 42501.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_unver_uid, 'role', 'authenticated')::text, true);
  v_raised := false;
  BEGIN
    PERFORM public.get_vademecum_validator_metrics();
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_raised := true;
  END;
  IF NOT v_raised THEN
    RAISE EXCEPTION 'FAIL Case 5: unverified doctor must be denied get_vademecum_validator_metrics()';
  END IF;
END $behavior$;

ROLLBACK;
