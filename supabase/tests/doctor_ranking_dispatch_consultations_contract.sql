-- Rollback-only isolated contract & regression test for Issue #1270:
-- Doctor ranking metrics count verified completed consultations from both
-- appointments and pharmacy_dispatch_requests (deduplicated), exclude
-- unverified unpaid appointments, non-completed statuses, and QA data,
-- and preserve AR pricing (ARS 38.000 consultation / ARS 15.000 doctor fee).
-- Requires SET autamedica.isolated_test = 'on'. Zero real patient/doctor data.
BEGIN;

DO $guard$
BEGIN
  IF current_setting('autamedica.isolated_test', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'isolated_test must be on';
  END IF;
END $guard$;

-- ---------------------------------------------------------------------------
-- 1. ACL, search_path, and AR pricing invariants
-- ---------------------------------------------------------------------------
DO $contracts$
DECLARE
  v_sig text;
  v_oid regprocedure;
  v_path text;
  v_price integer;
  v_fee integer;
BEGIN
  FOREACH v_sig IN ARRAY ARRAY[
    'app_private.is_qa_user_profile(uuid)',
    'app_private.is_qa_patient(uuid)',
    'app_private.is_qa_doctor(uuid)',
    'app_private.is_qa_pharmacy_dispatch(uuid)',
    'app_private.appointment_has_verified_attention_evidence(uuid)',
    'app_private.pharmacy_dispatch_has_verified_attention_evidence(uuid)',
    'app_private.compute_doctor_consultation_stats(uuid)',
    'app_private.preview_doctor_ranking_backfill()',
    'app_private.trigger_recalculate_on_pharmacy_dispatch()',
    'app_private.trigger_recalculate_on_appointment_payment()',
    'app_private.trigger_recalculate_on_pharmacy_dispatch_payment()',
    'app_private.trigger_recalculate_on_call_evidence()',
    'public.recalculate_doctor_metrics(uuid)',
    'public.recalculate_doctor_ranking_positions()',
    'public.recalculate_all_rankings()',
    'public.trigger_recalculate_on_appointment()'
  ] LOOP
    v_oid := to_regprocedure(v_sig);
    IF v_oid IS NULL THEN
      RAISE EXCEPTION 'missing_ranking_function:%', v_sig;
    END IF;

    IF has_function_privilege('anon', v_oid, 'EXECUTE')
       OR has_function_privilege('authenticated', v_oid, 'EXECUTE')
       OR NOT has_function_privilege('service_role', v_oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'ranking_function_acl_violation:%', v_sig;
    END IF;

    SELECT setting INTO v_path
    FROM pg_proc p, unnest(p.proconfig) setting
    WHERE p.oid = v_oid
      AND starts_with(setting, 'search_path=');

    IF v_path IS NULL THEN
      RAISE EXCEPTION 'ranking_function_missing_search_path:%', v_sig;
    END IF;
  END LOOP;

  -- Pricing invariant: AR consultation ARS 38.000 (3800000) and doctor fee ARS 15.000 (1500000) intact.
  SELECT consultation_price_minor, doctor_fee_minor
  INTO STRICT v_price, v_fee
  FROM public.pharmacy_dispatch_pricing_configs
  WHERE country_code = 'AR';

  IF v_price <> 3800000 OR v_fee <> 1500000 THEN
    RAISE EXCEPTION 'ar_pricing_invariant_broken: price=% fee=%', v_price, v_fee;
  END IF;
END $contracts$;

-- ---------------------------------------------------------------------------
-- 2. Behavioral regressions (exact Issue #1270 scenarios, synthetic fixtures)
-- ---------------------------------------------------------------------------
DO $regression$
DECLARE
  v_suffix text := replace(gen_random_uuid()::text, '-', '');
  v_doc_uid uuid := gen_random_uuid();
  v_doc_id uuid := gen_random_uuid();
  v_pat_real_1_uid uuid := gen_random_uuid();
  v_pat_real_2_uid uuid := gen_random_uuid();
  v_pat_qa_flag_uid uuid := gen_random_uuid();
  v_pat_qa_email_uid uuid := gen_random_uuid();
  v_pat_real_1 uuid := gen_random_uuid();
  v_pat_real_2 uuid := gen_random_uuid();
  v_pat_qa_flag uuid := gen_random_uuid();
  v_pat_qa_email uuid := gen_random_uuid();

  -- Appointments
  v_appt_bare_pending uuid := gen_random_uuid();
  v_appt_bare_nopay uuid := gen_random_uuid();
  v_appt_real_call_nopay uuid := gen_random_uuid();
  v_appt_failed_call_nopay uuid := gen_random_uuid();
  v_appt_dedup_call uuid := gen_random_uuid();
  v_appt_dedup_window uuid := gen_random_uuid();
  v_appt_cancelled uuid := gen_random_uuid();
  v_appt_no_show uuid := gen_random_uuid();
  v_appt_pay_pending uuid := gen_random_uuid();
  v_appt_soft_deleted uuid := gen_random_uuid();
  v_appt_qa_flag uuid := gen_random_uuid();

  -- Dispatches
  v_disp_paid uuid := gen_random_uuid();
  v_disp_dedup_call uuid := gen_random_uuid();
  v_disp_dedup_window uuid := gen_random_uuid();
  v_disp_cancelled uuid := gen_random_uuid();
  v_disp_expired uuid := gen_random_uuid();
  v_disp_pending_pay uuid := gen_random_uuid();
  v_disp_qa_flag uuid := gen_random_uuid();
  v_disp_qa_email uuid := gen_random_uuid();
  v_disp_qa_room uuid := gen_random_uuid();

  -- Calls & payments
  v_call_real_nopay uuid := gen_random_uuid();
  v_call_failed uuid := gen_random_uuid();
  v_call_shared uuid := gen_random_uuid();
  v_call_soft_del uuid := gen_random_uuid();
  v_pay_appt_dedup_win uuid := gen_random_uuid();
  v_pay_appt_qa_flag uuid := gen_random_uuid();
  v_pay_disp_paid uuid := gen_random_uuid();
  v_pay_disp_dedup_win uuid := gen_random_uuid();
  v_pay_disp_qa_flag uuid := gen_random_uuid();
  v_pay_disp_qa_email uuid := gen_random_uuid();

  v_completed integer;
  v_total integer;
  v_earning_net integer;
  v_dir_json jsonb;
  v_dir_completed integer;
  v_stats record;
  v_preview record;
BEGIN
  -- Seed synthetic auth users (non-QA emails use @synthetic.invalid, QA uses is_qa / +qa@)
  INSERT INTO auth.users (id, email) VALUES
    (v_doc_uid, 'ranking-doc-' || v_suffix || '@synthetic.invalid'),
    (v_pat_real_1_uid, 'ranking-pat1-' || v_suffix || '@synthetic.invalid'),
    (v_pat_real_2_uid, 'ranking-pat2-' || v_suffix || '@synthetic.invalid'),
    (v_pat_qa_flag_uid, 'ranking-pat-flag-' || v_suffix || '@synthetic.invalid'),
    (v_pat_qa_email_uid, 'paciente.' || v_suffix || '+qa@autamedica.test');

  UPDATE public.profiles
     SET role = 'doctor', active = true, sss_validation_status = 'valid', is_qa = false
   WHERE user_id = v_doc_uid;

  UPDATE public.profiles
     SET role = 'patient', active = true, is_qa = false
   WHERE user_id IN (v_pat_real_1_uid, v_pat_real_2_uid, v_pat_qa_email_uid);

  UPDATE public.profiles
     SET role = 'patient', active = true, is_qa = true, qa_reason = 'Synthetic QA isolation test'
   WHERE user_id = v_pat_qa_flag_uid;

  INSERT INTO public.patients (id, user_id, active)
  VALUES
    (v_pat_real_1, v_pat_real_1_uid, true),
    (v_pat_real_2, v_pat_real_2_uid, true),
    (v_pat_qa_flag, v_pat_qa_flag_uid, true),
    (v_pat_qa_email, v_pat_qa_email_uid, true)
  ON CONFLICT (user_id) DO NOTHING;

  UPDATE public.patients SET care_country = 'AR', active = true
   WHERE user_id = v_pat_real_1_uid RETURNING id INTO v_pat_real_1;
  UPDATE public.patients SET care_country = 'AR', active = true
   WHERE user_id = v_pat_real_2_uid RETURNING id INTO v_pat_real_2;
  UPDATE public.patients SET care_country = 'AR', active = true
   WHERE user_id = v_pat_qa_flag_uid RETURNING id INTO v_pat_qa_flag;
  UPDATE public.patients SET care_country = 'AR', active = true
   WHERE user_id = v_pat_qa_email_uid RETURNING id INTO v_pat_qa_email;

  INSERT INTO public.doctors (id, user_id, license_number, license_type, specialty, consultation_fee, active)
  VALUES (v_doc_id, v_doc_uid, 'SYN-AR-' || v_suffix, 'MN', 'Clínica Médica', 3800000, true)
  ON CONFLICT (user_id) DO UPDATE
    SET license_number = EXCLUDED.license_number,
        license_type = EXCLUDED.license_type,
        specialty = EXCLUDED.specialty,
        consultation_fee = EXCLUDED.consultation_fee,
        active = true
  RETURNING id INTO v_doc_id;

  INSERT INTO public.doctor_licenses (doctor_id, license_type, license_number, province, status)
  VALUES (v_doc_id, 'MN', 'SYN-AR-' || v_suffix, 'CABA', 'active');

  -- -------------------------------------------------------------------------
  -- Scenario A: 2 bare unpaid completed appointments (exact Issue #1270 bug)
  --   1) status='completed' with appointment_payments pending ARS 25.000, no MP ID, no call
  --   2) status='completed' with no payment row, no call
  -- Must NOT inflate completed_consultations.
  -- -------------------------------------------------------------------------
  INSERT INTO public.appointments (id, patient_id, doctor_id, start_time, end_time, type, status)
  VALUES
    (v_appt_bare_pending, v_pat_real_1, v_doc_id, now() - interval '30 days', now() - interval '30 days' + interval '30 minutes', 'telemedicine', 'completed'),
    (v_appt_bare_nopay, v_pat_real_1, v_doc_id, now() - interval '25 days', now() - interval '25 days' + interval '30 minutes', 'telemedicine', 'completed');

  INSERT INTO public.appointment_payments (
    appointment_id, patient_id, doctor_id, gross_amount, currency, status, provider
  ) VALUES (
    v_appt_bare_pending, v_pat_real_1, v_doc_id, 2500000, 'ARS', 'pending', 'mercadopago'
  );

  SELECT completed_consultations, total_consultations
  INTO v_completed, v_total
  FROM public.doctor_ranking_metrics
  WHERE doctor_id = v_doc_id;

  IF v_completed <> 0 THEN
    RAISE EXCEPTION 'FAIL Scenario A: bare unpaid completed appointments counted as % (expected 0)', v_completed;
  END IF;

  -- -------------------------------------------------------------------------
  -- Scenario B: Paid completed AR pharmacy dispatch (ARS 38.000 MP approved,
  -- ARS 15.000 doctor earning) MUST auto-increment completed_consultations to 1
  -- and appear in get_patient_doctor_directory().
  -- -------------------------------------------------------------------------
  -- Trusted service_role JWT context required by public.assign_dispatch_patient_id()
  -- when seeding server-managed pharmacy_dispatch_requests with requested_by_user_id.
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  INSERT INTO public.pharmacy_dispatch_requests (
    id, patient_id, requested_by_user_id, assigned_doctor_id,
    patient_dni, patient_phone, patient_name,
    tier_requested, cloudflare_room_id, status, care_country,
    matched_at, call_started_at
  ) VALUES (
    v_disp_paid, v_pat_real_1, v_pat_real_1_uid, v_doc_id,
    '90012701', '+5491155551270', 'SYNTHETIC REAL PATIENT 1',
    'general', 'room_pharm_syn_1270_paid_' || v_suffix, 'in_call', 'AR',
    now() - interval '15 days', now() - interval '15 days'
  );

  INSERT INTO public.pharmacy_dispatch_payments (
    id, dispatch_request_id, amount_minor, currency, provider, status
  ) VALUES (
    v_pay_disp_paid, v_disp_paid, 3800000, 'ARS', 'mercadopago', 'initializing'
  );

  UPDATE public.pharmacy_dispatch_payments
     SET status = 'pending',
         provider_preference_id = 'SYN-PREF-1270-' || v_suffix,
         checkout_url = 'https://synthetic.invalid/pay/' || v_suffix
   WHERE id = v_pay_disp_paid;

  UPDATE public.pharmacy_dispatch_payments
     SET status = 'approved',
         provider_payment_id = '9912700001',
         paid_at = now() - interval '15 days'
   WHERE id = v_pay_disp_paid;

  -- Complete the dispatch (trigger must record ARS 15.000 earning AND recalculate ranking)
  UPDATE public.pharmacy_dispatch_requests
     SET status = 'completed',
         doctor_cf_session_id = 'cf-doc-' || v_suffix,
         patient_cf_session_id = 'cf-pat-' || v_suffix,
         call_ended_at = now() - interval '15 days' + interval '15 minutes'
   WHERE id = v_disp_paid;

  SELECT net_amount INTO v_earning_net
  FROM public.doctor_earnings
  WHERE dispatch_request_id = v_disp_paid;

  IF v_earning_net IS DISTINCT FROM 1500000 THEN
    RAISE EXCEPTION 'FAIL Scenario B: expected ARS 15.000 earning (1500000), got %', v_earning_net;
  END IF;

  SELECT completed_consultations INTO v_completed
  FROM public.doctor_ranking_metrics
  WHERE doctor_id = v_doc_id;

  IF v_completed <> 1 THEN
    RAISE EXCEPTION 'FAIL Scenario B: paid completed dispatch not counted automatically (got %, expected 1)', v_completed;
  END IF;

  -- Verify public badge RPC (get_patient_doctor_directory) reflects completed_consultations = 1
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claim.sub', v_pat_real_1_uid::text, true);
  PERFORM set_config(
    'request.jwt.claims',
    jsonb_build_object('role', 'authenticated', 'sub', v_pat_real_1_uid)::text,
    true
  );

  SELECT public.get_patient_doctor_directory() INTO v_dir_json;

  RESET ROLE;
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);

  SELECT (elem->>'completed_consultations')::integer
  INTO v_dir_completed
  FROM jsonb_array_elements(v_dir_json) elem
  WHERE (elem->>'id')::uuid = v_doc_id;

  IF v_dir_completed IS DISTINCT FROM 1 THEN
    RAISE EXCEPTION 'FAIL Scenario B: get_patient_doctor_directory returned % (expected 1)', v_dir_completed;
  END IF;

  -- -------------------------------------------------------------------------
  -- Scenario C: Real completed appointment WITH call evidence counts even
  -- without payment (billing failure on platform), while failed call reason
  -- ('connection_not_established') does NOT count.
  -- -------------------------------------------------------------------------
  INSERT INTO public.appointments (id, patient_id, doctor_id, start_time, end_time, type, status)
  VALUES
    (v_appt_real_call_nopay, v_pat_real_2, v_doc_id, now() - interval '12 days', now() - interval '12 days' + interval '30 minutes', 'telemedicine', 'completed'),
    (v_appt_failed_call_nopay, v_pat_real_2, v_doc_id, now() - interval '11 days', now() - interval '11 days' + interval '30 minutes', 'telemedicine', 'completed');

  INSERT INTO public.calls (id, room_id, doctor_id, patient_id, appointment_id, status, created_at, accepted_at, ended_at, reason)
  VALUES
    (v_call_real_nopay, 'room_syn_1270_ok_' || v_suffix, v_doc_id, v_pat_real_2, v_appt_real_call_nopay, 'ended', now() - interval '12 days' - interval '1 minute', now() - interval '12 days', now() - interval '12 days' + interval '15 minutes', 'consultation_completed'),
    (v_call_failed, 'room_syn_1270_fail_' || v_suffix, v_doc_id, v_pat_real_2, v_appt_failed_call_nopay, 'ended', now() - interval '11 days' - interval '1 minute', NULL, now() - interval '11 days' + interval '1 minute', 'connection_not_established');

  SELECT completed_consultations INTO v_completed
  FROM public.doctor_ranking_metrics
  WHERE doctor_id = v_doc_id;

  IF v_completed <> 2 THEN
    RAISE EXCEPTION 'FAIL Scenario C: expected 2 (1 dispatch + 1 call-verified appt, ignoring failed call), got %', v_completed;
  END IF;

  -- -------------------------------------------------------------------------
  -- Scenario D: Deduplication between appointment and dispatch for same attention
  --   D1) Linked via shared calls.id (calls.appointment_id = a.id & dispatch.call_id = c.id)
  --   D2) Same (doctor_id, patient_id) within 10 minutes (<= 30 min window), no shared call_id
  -- Each pair must increment completed_consultations by 1, NEVER 2.
  -- -------------------------------------------------------------------------
  INSERT INTO public.appointments (id, patient_id, doctor_id, start_time, end_time, type, status)
  VALUES (v_appt_dedup_call, v_pat_real_1, v_doc_id, now() - interval '9 days', now() - interval '9 days' + interval '30 minutes', 'telemedicine', 'completed');

  INSERT INTO public.calls (id, room_id, doctor_id, patient_id, appointment_id, status, created_at, accepted_at, ended_at, reason)
  VALUES (v_call_shared, 'room_syn_1270_shared_' || v_suffix, v_doc_id, v_pat_real_1, v_appt_dedup_call, 'ended', now() - interval '9 days' - interval '1 minute', now() - interval '9 days', now() - interval '9 days' + interval '20 minutes', 'consultation_completed');

  INSERT INTO public.pharmacy_dispatch_requests (
    id, patient_id, requested_by_user_id, assigned_doctor_id, call_id,
    patient_dni, patient_phone, patient_name,
    tier_requested, cloudflare_room_id, status, care_country,
    doctor_cf_session_id, patient_cf_session_id,
    matched_at, call_started_at, call_ended_at
  ) VALUES (
    v_disp_dedup_call, v_pat_real_1, v_pat_real_1_uid, v_doc_id, v_call_shared,
    '90012701', '+5491155551270', 'SYNTHETIC REAL PATIENT 1',
    'general', 'room_syn_1270_shared_' || v_suffix, 'completed', 'AR',
    'cf-doc-shared-' || v_suffix, 'cf-pat-shared-' || v_suffix,
    now() - interval '9 days', now() - interval '9 days', now() - interval '9 days' + interval '20 minutes'
  );

  SELECT completed_consultations INTO v_completed
  FROM public.doctor_ranking_metrics
  WHERE doctor_id = v_doc_id;

  IF v_completed <> 3 THEN
    RAISE EXCEPTION 'FAIL Scenario D1: appointment+dispatch sharing call_id duplicated (got %, expected 3)', v_completed;
  END IF;

  -- D2: Same doctor + patient within 10 minutes
  INSERT INTO public.appointments (id, patient_id, doctor_id, start_time, end_time, type, status)
  VALUES (v_appt_dedup_window, v_pat_real_2, v_doc_id, now() - interval '7 days', now() - interval '7 days' + interval '30 minutes', 'telemedicine', 'completed');

  INSERT INTO public.appointment_payments (
    id, appointment_id, patient_id, doctor_id, gross_amount, currency, status, provider
  ) VALUES (
    v_pay_appt_dedup_win, v_appt_dedup_window, v_pat_real_2, v_doc_id, 3800000, 'ARS', 'pending', 'mercadopago'
  );
  UPDATE public.appointment_payments
     SET status = 'approved', provider_payment_id = '9912700002', paid_at = now() - interval '7 days'
   WHERE id = v_pay_appt_dedup_win;

  INSERT INTO public.pharmacy_dispatch_requests (
    id, patient_id, requested_by_user_id, assigned_doctor_id,
    patient_dni, patient_phone, patient_name,
    tier_requested, cloudflare_room_id, status, care_country,
    matched_at, call_started_at, call_ended_at,
    doctor_cf_session_id, patient_cf_session_id
  ) VALUES (
    v_disp_dedup_window, v_pat_real_2, v_pat_real_2_uid, v_doc_id,
    '90012702', '+5491155551271', 'SYNTHETIC REAL PATIENT 2',
    'general', 'room_pharm_syn_1270_win_' || v_suffix, 'completed', 'AR',
    now() - interval '7 days' + interval '10 minutes',
    now() - interval '7 days' + interval '10 minutes',
    now() - interval '7 days' + interval '25 minutes',
    'cf-doc-win-' || v_suffix, 'cf-pat-win-' || v_suffix
  );

  INSERT INTO public.pharmacy_dispatch_payments (
    id, dispatch_request_id, amount_minor, currency, provider, status
  ) VALUES (
    v_pay_disp_dedup_win, v_disp_dedup_window, 3800000, 'ARS', 'mercadopago', 'initializing'
  );
  UPDATE public.pharmacy_dispatch_payments
     SET status = 'pending',
         provider_preference_id = 'SYN-PREF-1270-WIN-' || v_suffix,
         checkout_url = 'https://synthetic.invalid/pay-win/' || v_suffix
   WHERE id = v_pay_disp_dedup_win;
  UPDATE public.pharmacy_dispatch_payments
     SET status = 'approved', provider_payment_id = '9912700003', paid_at = now() - interval '7 days'
   WHERE id = v_pay_disp_dedup_win;

  SELECT completed_consultations INTO v_completed
  FROM public.doctor_ranking_metrics
  WHERE doctor_id = v_doc_id;

  IF v_completed <> 4 THEN
    RAISE EXCEPTION 'FAIL Scenario D2: appointment+dispatch within 30m window duplicated (got %, expected 4)', v_completed;
  END IF;

  -- -------------------------------------------------------------------------
  -- Scenario E: Non-completed statuses (cancelled, no_show, payment_pending,
  -- expired, pending_payment) and soft-deleted appointments must NOT count.
  -- -------------------------------------------------------------------------
  INSERT INTO public.appointments (id, patient_id, doctor_id, start_time, end_time, type, status, deleted_at)
  VALUES
    (v_appt_cancelled, v_pat_real_1, v_doc_id, now() - interval '6 days', now() - interval '6 days' + interval '30 minutes', 'telemedicine', 'cancelled', NULL),
    (v_appt_no_show, v_pat_real_1, v_doc_id, now() - interval '5 days', now() - interval '5 days' + interval '30 minutes', 'telemedicine', 'no_show', NULL),
    (v_appt_pay_pending, v_pat_real_1, v_doc_id, now() + interval '5 days', now() + interval '5 days' + interval '30 minutes', 'telemedicine', 'payment_pending', NULL),
    (v_appt_soft_deleted, v_pat_real_1, v_doc_id, now() - interval '4 days', now() - interval '4 days' + interval '30 minutes', 'telemedicine', 'completed', now());

  INSERT INTO public.calls (id, room_id, doctor_id, patient_id, appointment_id, status, created_at, accepted_at, ended_at, reason)
  VALUES (v_call_soft_del, 'room_syn_1270_del_' || v_suffix, v_doc_id, v_pat_real_1, v_appt_soft_deleted, 'ended', now() - interval '4 days' - interval '1 minute', now() - interval '4 days', now() - interval '4 days' + interval '10 minutes', 'consultation_completed');

  INSERT INTO public.pharmacy_dispatch_requests (
    id, patient_id, requested_by_user_id, assigned_doctor_id,
    patient_dni, patient_phone, patient_name,
    tier_requested, cloudflare_room_id, status, care_country
  ) VALUES
    (v_disp_cancelled, v_pat_real_1, v_pat_real_1_uid, v_doc_id, '90012701', '+5491155551270', 'SYNTHETIC', 'general', 'room_pharm_syn_1270_can_' || v_suffix, 'cancelled', 'AR'),
    (v_disp_expired, v_pat_real_1, v_pat_real_1_uid, v_doc_id, '90012701', '+5491155551270', 'SYNTHETIC', 'general', 'room_pharm_syn_1270_exp_' || v_suffix, 'expired', 'AR'),
    (v_disp_pending_pay, v_pat_real_1, v_pat_real_1_uid, v_doc_id, '90012701', '+5491155551270', 'SYNTHETIC', 'general', 'room_pharm_syn_1270_pp_' || v_suffix, 'pending_payment', 'AR');

  SELECT completed_consultations INTO v_completed
  FROM public.doctor_ranking_metrics
  WHERE doctor_id = v_doc_id;

  IF v_completed <> 4 THEN
    RAISE EXCEPTION 'FAIL Scenario E: non-completed or soft-deleted records counted (got %, expected 4)', v_completed;
  END IF;

  -- -------------------------------------------------------------------------
  -- Scenario F: QA / test data (is_qa flag, +qa@ email, qa_ room prefix)
  -- must NEVER count even if paid and completed with dual sessions.
  -- -------------------------------------------------------------------------
  INSERT INTO public.appointments (id, patient_id, doctor_id, start_time, end_time, type, status)
  VALUES (v_appt_qa_flag, v_pat_qa_flag, v_doc_id, now() - interval '3 days', now() - interval '3 days' + interval '30 minutes', 'telemedicine', 'completed');

  INSERT INTO public.appointment_payments (
    id, appointment_id, patient_id, doctor_id, gross_amount, currency, status, provider
  ) VALUES (
    v_pay_appt_qa_flag, v_appt_qa_flag, v_pat_qa_flag, v_doc_id, 3800000, 'ARS', 'pending', 'mercadopago'
  );
  UPDATE public.appointment_payments
     SET status = 'approved', provider_payment_id = '9912700004', paid_at = now() - interval '3 days'
   WHERE id = v_pay_appt_qa_flag;

  INSERT INTO public.pharmacy_dispatch_requests (
    id, patient_id, requested_by_user_id, assigned_doctor_id,
    patient_dni, patient_phone, patient_name,
    tier_requested, cloudflare_room_id, status, care_country,
    doctor_cf_session_id, patient_cf_session_id,
    call_started_at, call_ended_at
  ) VALUES
    (
      v_disp_qa_flag, v_pat_qa_flag, v_pat_qa_flag_uid, v_doc_id,
      '90012703', '+5491155551272', 'SYNTHETIC QA FLAG',
      'general', 'room_pharm_syn_1270_qaflag_' || v_suffix, 'completed', 'AR',
      'cf-doc-qa1-' || v_suffix, 'cf-pat-qa1-' || v_suffix,
      now() - interval '2 days', now() - interval '2 days' + interval '10 minutes'
    ),
    (
      v_disp_qa_email, v_pat_qa_email, v_pat_qa_email_uid, v_doc_id,
      '90012704', '+5491155551273', 'SYNTHETIC QA EMAIL',
      'general', 'room_pharm_syn_1270_qaemail_' || v_suffix, 'completed', 'AR',
      'cf-doc-qa2-' || v_suffix, 'cf-pat-qa2-' || v_suffix,
      now() - interval '2 days' + interval '2 hours', now() - interval '2 days' + interval '2 hours 10 minutes'
    ),
    (
      v_disp_qa_room, NULL, NULL, v_doc_id,
      '90012705', '+5491155551274', 'SYNTHETIC QA ROOM',
      'general', 'qa_room_1270_' || v_suffix, 'completed', 'AR',
      'cf-doc-qa3-' || v_suffix, 'cf-pat-qa3-' || v_suffix,
      now() - interval '2 days' + interval '4 hours', now() - interval '2 days' + interval '4 hours 10 minutes'
    );

  INSERT INTO public.pharmacy_dispatch_payments (id, dispatch_request_id, amount_minor, currency, provider, status)
  VALUES
    (v_pay_disp_qa_flag, v_disp_qa_flag, 3800000, 'ARS', 'mercadopago', 'initializing'),
    (v_pay_disp_qa_email, v_disp_qa_email, 3800000, 'ARS', 'mercadopago', 'initializing');
  UPDATE public.pharmacy_dispatch_payments
     SET status = 'pending',
         provider_preference_id = 'SYN-PREF-1270-QA1-' || v_suffix,
         checkout_url = 'https://synthetic.invalid/pay-qa1/' || v_suffix
   WHERE id = v_pay_disp_qa_flag;
  UPDATE public.pharmacy_dispatch_payments
     SET status = 'pending',
         provider_preference_id = 'SYN-PREF-1270-QA2-' || v_suffix,
         checkout_url = 'https://synthetic.invalid/pay-qa2/' || v_suffix
   WHERE id = v_pay_disp_qa_email;
  UPDATE public.pharmacy_dispatch_payments
     SET status = 'approved', provider_payment_id = '9912700005', paid_at = now() - interval '2 days'
   WHERE id = v_pay_disp_qa_flag;
  UPDATE public.pharmacy_dispatch_payments
     SET status = 'approved', provider_payment_id = '9912700006', paid_at = now() - interval '2 days'
   WHERE id = v_pay_disp_qa_email;

  SELECT completed_consultations INTO v_completed
  FROM public.doctor_ranking_metrics
  WHERE doctor_id = v_doc_id;

  IF v_completed <> 4 THEN
    RAISE EXCEPTION 'FAIL Scenario F: QA consultations leaked into completed_consultations (got %, expected 4)', v_completed;
  END IF;

  SELECT * INTO v_stats
  FROM app_private.compute_doctor_consultation_stats(v_doc_id);

  IF v_stats.completed_consultations <> 4
     OR v_stats.verified_dispatches <> 3
     OR v_stats.verified_appointments <> 1
     OR v_stats.deduplicated_overlap <> 2
     OR v_stats.excluded_unverified_completed_appointments <> 3
     OR v_stats.excluded_qa_completed <> 4 THEN
    RAISE EXCEPTION 'FAIL Scenario F stats breakdown mismatch: %', row_to_json(v_stats);
  END IF;

  -- -------------------------------------------------------------------------
  -- Scenario G: Backfill preview + recalculate_all_rankings() heals stale cache
  -- -------------------------------------------------------------------------
  UPDATE public.doctor_ranking_metrics
     SET completed_consultations = 99,
         total_consultations = 120
   WHERE doctor_id = v_doc_id;

  SELECT * INTO v_preview
  FROM app_private.preview_doctor_ranking_backfill()
  WHERE doctor_id = v_doc_id;

  IF v_preview.before_completed_consultations <> 99
     OR v_preview.after_completed_consultations <> 4 THEN
    RAISE EXCEPTION 'FAIL Scenario G preview mismatch: before=% after=%',
      v_preview.before_completed_consultations, v_preview.after_completed_consultations;
  END IF;

  PERFORM public.recalculate_all_rankings();

  SELECT completed_consultations INTO v_completed
  FROM public.doctor_ranking_metrics
  WHERE doctor_id = v_doc_id;

  IF v_completed <> 4 THEN
    RAISE EXCEPTION 'FAIL Scenario G: recalculate_all_rankings did not restore completed_consultations=4 (got %)', v_completed;
  END IF;

  PERFORM set_config('request.jwt.claim.role', '', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claims', '', true);

  RAISE NOTICE 'PASS: #1270 doctor ranking dispatch, deduplication, evidence, QA isolation, and backfill contracts verified';
END $regression$;

ROLLBACK;
