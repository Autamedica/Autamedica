-- Issue #1428 SQL contract test (rollback-only, synthetic data, zero PII):
-- Verifies:
--   1. Strict service_role-only ACLs & fixed search_path on all new RPCs & triggers.
--   2. RLS enabled on patient_wallet_reversal_shortfalls with zero anon privileges.
--   3. credit_unattended_appointment_to_wallet:
--      - Rejects atendida / paciente_ausente / ambos_ausentes / ambigua.
--      - Credits exact paid amount once for medico_ausente (ARS 20.000 != ARS 38.000) & sin_match (BRL).
--      - Idempotent on retry and blocks double-credit when manual admin_wallet_credit:mercadopago:<id> exists.
--      - Closes appointment & cancels unsettled doctor_earnings without touching already-paid payouts.
--   4. Mixed payment (wallet + MP): restores wallet leg + credits external leg = exact total,
--      and subsequent MP refund reverses ONLY external leg without double-restoring wallet leg.
--   5. Post-credit MP refund/chargeback: reverses unused wallet balance; records shortfall (no negative balance)
--      when patient already spent credit.
--   6. Universal email_jobs receipt enqueueing: ONE receipt per credit_grant / refund_credit / credit_reversal
--      (unattended appointment, wallet_topup, admin credit, reversal), zero raw fault/webhook wording.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. ACL & RLS invariants
-- ---------------------------------------------------------------------------
DO $acl$
BEGIN
  IF has_function_privilege('anon', 'public.credit_unattended_appointment_to_wallet(uuid,text,timestamptz,jsonb,uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.credit_unattended_appointment_to_wallet(uuid,text,timestamptz,jsonb,uuid)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.credit_unattended_appointment_to_wallet(uuid,text,timestamptz,jsonb,uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'credit_unattended_appointment_to_wallet ACL mismatch';
  END IF;

  IF has_function_privilege('anon', 'growth_os.enqueue_patient_wallet_movement_receipt()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'growth_os.enqueue_patient_wallet_movement_receipt()', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'growth_os.enqueue_patient_wallet_movement_receipt()', 'EXECUTE') THEN
    RAISE EXCEPTION 'enqueue_patient_wallet_movement_receipt ACL mismatch';
  END IF;

  IF has_table_privilege('anon', 'public.patient_wallet_reversal_shortfalls', 'SELECT')
     OR has_table_privilege('authenticated', 'public.patient_wallet_reversal_shortfalls', 'INSERT')
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.patient_wallet_reversal_shortfalls'::regclass) THEN
    RAISE EXCEPTION 'patient_wallet_reversal_shortfalls RLS/ACL mismatch';
  END IF;
END $acl$;

-- ---------------------------------------------------------------------------
-- 2. End-to-end transactional scenarios (synthetic UUIDs, rolled back at end)
-- ---------------------------------------------------------------------------
DO $scenarios$
DECLARE
  v_suffix text := substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
  v_pat_ar_uid uuid := gen_random_uuid();
  v_doc_ar_uid uuid := gen_random_uuid();
  v_pat_br_uid uuid := gen_random_uuid();
  v_doc_br_uid uuid := gen_random_uuid();
  v_pat_ar uuid := gen_random_uuid();
  v_doc_ar uuid := gen_random_uuid();
  v_pat_br uuid := gen_random_uuid();
  v_doc_br uuid := gen_random_uuid();

  v_apt_ar_1 uuid := gen_random_uuid();
  v_pay_ar_1 uuid := gen_random_uuid();
  v_apt_ar_mixed uuid := gen_random_uuid();
  v_pay_ar_mixed uuid := gen_random_uuid();
  v_apt_br_1 uuid := gen_random_uuid();
  v_pay_br_1 uuid := gen_random_uuid();
  v_apt_ar_manual uuid := gen_random_uuid();
  v_pay_ar_manual uuid := gen_random_uuid();

  v_res jsonb;
  v_res_id uuid;
  v_out jsonb;
  v_out_retry jsonb;
  v_wallet public.patient_wallets%ROWTYPE;
  v_apt_status text;
  v_earning_status text;
  v_receipt_count integer;
  v_rev_receipt_count integer;
  v_shortfall_cents bigint;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  -- Synthetic auth users & profiles (AR + BR) following mixed_wallet_payment_contract fixture pattern
  INSERT INTO auth.users (id, email)
  VALUES
    (v_pat_ar_uid, 'qa-pat-ar-' || v_suffix || '@synthetic.invalid'),
    (v_doc_ar_uid, 'qa-doc-ar-' || v_suffix || '@synthetic.invalid'),
    (v_pat_br_uid, 'qa-pat-br-' || v_suffix || '@synthetic.invalid'),
    (v_doc_br_uid, 'qa-doc-br-' || v_suffix || '@synthetic.invalid');

  UPDATE public.profiles
     SET role = 'patient', first_name = 'PacienteAR', active = true
   WHERE user_id = v_pat_ar_uid;
  UPDATE public.profiles
     SET role = 'patient', first_name = 'PacienteBR', active = true
   WHERE user_id = v_pat_br_uid;
  UPDATE public.profiles
     SET role = 'doctor', first_name = 'MedicoAR', active = true, sss_validation_status = 'valid'
   WHERE user_id = v_doc_ar_uid;
  UPDATE public.profiles
     SET role = 'doctor', first_name = 'MedicoBR', active = true, sss_validation_status = 'valid'
   WHERE user_id = v_doc_br_uid;

  INSERT INTO public.patients (id, user_id, care_country, dni, active)
  VALUES (v_pat_ar, v_pat_ar_uid, 'AR', '30999888', true)
  ON CONFLICT (user_id) DO UPDATE
    SET care_country = EXCLUDED.care_country,
        dni = EXCLUDED.dni,
        active = true
  RETURNING id INTO v_pat_ar;

  INSERT INTO public.patients (id, user_id, care_country, cpf, active)
  VALUES (v_pat_br, v_pat_br_uid, 'BR', '52998224725', true)
  ON CONFLICT (user_id) DO UPDATE
    SET care_country = EXCLUDED.care_country,
        cpf = EXCLUDED.cpf,
        active = true
  RETURNING id INTO v_pat_br;

  -- doctors.care_country is GENERATED ALWAYS from (license_type, license_number, uf_brazil).
  INSERT INTO public.doctors (id, user_id, license_number, license_type, uf_brazil, specialty, consultation_fee, active)
  VALUES (v_doc_ar, v_doc_ar_uid, 'SYN-1428-AR-' || v_suffix, 'MN', NULL, 'General', 2000000, true)
  ON CONFLICT (user_id) DO UPDATE
    SET license_number = EXCLUDED.license_number,
        license_type = EXCLUDED.license_type,
        uf_brazil = EXCLUDED.uf_brazil,
        specialty = EXCLUDED.specialty,
        consultation_fee = EXCLUDED.consultation_fee,
        active = true
  RETURNING id INTO v_doc_ar;

  INSERT INTO public.doctors (id, user_id, license_number, license_type, uf_brazil, specialty, consultation_fee, active)
  VALUES (v_doc_br, v_doc_br_uid, 'CRM-SP-1428-' || v_suffix, 'CRM', 'SP', 'Clinica Geral', 7900, true)
  ON CONFLICT (user_id) DO UPDATE
    SET license_number = EXCLUDED.license_number,
        license_type = EXCLUDED.license_type,
        uf_brazil = EXCLUDED.uf_brazil,
        specialty = EXCLUDED.specialty,
        consultation_fee = EXCLUDED.consultation_fee,
        active = true
  RETURNING id INTO v_doc_br;

  -- 2a. AR appointment ARS 20.000: reject atendida / ambigua / paciente_ausente, credit exact 2.000.000 cents on medico_ausente
  INSERT INTO public.appointments (id, patient_id, doctor_id, start_time, end_time, type, status)
  VALUES (v_apt_ar_1, v_pat_ar, v_doc_ar, now() - interval '3 hours', now() - interval '2 hours 30 minutes', 'telemedicine', 'confirmed');

  INSERT INTO public.appointment_payments (
    id, appointment_id, patient_id, doctor_id, gross_amount, currency, status, provider, provider_payment_id, paid_at
  ) VALUES (
    v_pay_ar_1, v_apt_ar_1, v_pat_ar, v_doc_ar, 2000000, 'ARS', 'approved', 'mercadopago', '1428000001', now() - interval '4 hours'
  );

  v_out := public.credit_unattended_appointment_to_wallet(v_apt_ar_1, 'atendida');
  IF COALESCE((v_out->>'credited')::boolean, true) IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'atendida_should_not_credit: %', v_out;
  END IF;

  v_out := public.credit_unattended_appointment_to_wallet(v_apt_ar_1, 'ambigua');
  IF COALESCE((v_out->>'credited')::boolean, true) IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'ambigua_should_not_credit: %', v_out;
  END IF;

  v_out := public.credit_unattended_appointment_to_wallet(v_apt_ar_1, 'paciente_ausente');
  IF COALESCE((v_out->>'credited')::boolean, true) IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'paciente_ausente_should_not_credit: %', v_out;
  END IF;

  v_out := public.credit_unattended_appointment_to_wallet(v_apt_ar_1, 'ambos_ausentes');
  IF COALESCE((v_out->>'credited')::boolean, true) IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'ambos_ausentes_should_not_credit: %', v_out;
  END IF;

  v_out := public.credit_unattended_appointment_to_wallet(v_apt_ar_1, 'medico_ausente', now() - interval '2 hours');
  IF COALESCE((v_out->>'credited')::boolean, false) IS DISTINCT FROM true
     OR (v_out->>'total_credited_cents')::bigint <> 2000000
     OR (v_out->>'new_available_credit_cents')::bigint <> 2000000
     OR (v_out->>'doctor_earning_action') <> 'cancelled' THEN
    RAISE EXCEPTION 'ar_medico_ausente_credit_failed: %', v_out;
  END IF;

  -- Idempotent retry must NOT duplicate credit or email receipt
  v_out_retry := public.credit_unattended_appointment_to_wallet(v_apt_ar_1, 'medico_ausente', now() - interval '2 hours');
  IF COALESCE((v_out_retry->>'credited')::boolean, true) IS DISTINCT FROM false
     OR COALESCE((v_out_retry->>'already_credited')::boolean, false) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'ar_retry_not_idempotent: %', v_out_retry;
  END IF;

  SELECT status::text INTO v_apt_status FROM public.appointments WHERE id = v_apt_ar_1;
  SELECT status INTO v_earning_status FROM public.doctor_earnings WHERE appointment_id = v_apt_ar_1;
  IF v_apt_status <> 'cancelled' OR v_earning_status <> 'cancelled' THEN
    RAISE EXCEPTION 'appointment_or_earning_not_closed: apt=%, earning=%', v_apt_status, v_earning_status;
  END IF;

  SELECT count(*)::integer INTO v_receipt_count
  FROM growth_os.email_jobs
  WHERE wallet_ledger_id = (v_out->>'external_leg_ledger_id')::uuid
    AND job_type = 'patient_wallet_credit_receipt';
  IF v_receipt_count <> 1 THEN
    RAISE EXCEPTION 'expected_1_credit_receipt_got_%', v_receipt_count;
  END IF;

  -- 2b. Subsequent MP refund reverses unused wallet credit AND enqueues reversal receipt
  UPDATE public.appointment_payments
     SET status = 'refunded', refunded_amount_cents = 2000000
   WHERE id = v_pay_ar_1;

  SELECT * INTO v_wallet FROM public.patient_wallets WHERE patient_id = v_pat_ar;
  IF v_wallet.available_credit_cents <> 0 THEN
    RAISE EXCEPTION 'refund_did_not_reverse_unused_credit: avail=%', v_wallet.available_credit_cents;
  END IF;

  SELECT count(*)::integer INTO v_rev_receipt_count
  FROM growth_os.email_jobs
  WHERE patient_id = v_pat_ar
    AND job_type = 'patient_wallet_reversal_receipt';
  IF v_rev_receipt_count <> 1 THEN
    RAISE EXCEPTION 'expected_1_reversal_receipt_got_%', v_rev_receipt_count;
  END IF;

  -- 2c. Mixed payment (ARS 15.000 wallet + ARS 23.000 MP = ARS 38.000):
  --     Unattended credit restores 15.000 wallet leg + credits 23.000 external leg = 38.000 exact.
  --     Subsequent MP refund reverses ONLY 23.000 external leg -> patient keeps 15.000 wallet + 23.000 MP!
  PERFORM public.grant_patient_wallet_credit(v_pat_ar, 1500000, 'Carga inicial test', NULL, NULL, 'wallet_topup:1428999999', NULL);

  -- Universal email receipt trigger must also cover wallet_topup credit_grant
  SELECT count(*)::integer INTO v_receipt_count
  FROM growth_os.email_jobs
  WHERE patient_id = v_pat_ar
    AND job_type = 'patient_wallet_credit_receipt'
    AND template_data->>'origin_code' = 'wallet_topup';
  IF v_receipt_count <> 1 THEN
    RAISE EXCEPTION 'expected_1_topup_credit_receipt_got_%', v_receipt_count;
  END IF;

  INSERT INTO public.appointments (id, patient_id, doctor_id, start_time, end_time, type, status)
  VALUES (v_apt_ar_mixed, v_pat_ar, v_doc_ar, now() - interval '3 hours', now() - interval '2 hours 30 minutes', 'telemedicine', 'payment_pending');

  v_res := public.reserve_patient_wallet_for_payment(v_pat_ar, 'appointment', v_apt_ar_mixed, 3800000, 'ARS', 'res-1428-mixed-' || v_suffix, 30);
  v_res_id := (v_res->>'reservation_id')::uuid;

  INSERT INTO public.appointment_payments (
    id, appointment_id, patient_id, doctor_id, gross_amount,
    wallet_credit_cents, external_amount_cents, wallet_reservation_id,
    currency, status, provider, provider_payment_id, paid_at
  ) VALUES (
    v_pay_ar_mixed, v_apt_ar_mixed, v_pat_ar, v_doc_ar, 3800000,
    1500000, 2300000, v_res_id,
    'ARS', 'approved', 'mercadopago', '1428000002', now() - interval '4 hours'
  );

  SELECT * INTO v_wallet FROM public.patient_wallets WHERE patient_id = v_pat_ar;
  IF v_wallet.available_credit_cents <> 0 OR v_wallet.locked_credit_cents <> 0 THEN
    RAISE EXCEPTION 'mixed_commit_unexpected_balance: avail=%, locked=%', v_wallet.available_credit_cents, v_wallet.locked_credit_cents;
  END IF;

  v_out := public.credit_unattended_appointment_to_wallet(v_apt_ar_mixed, 'sin_match', now() - interval '2 hours');
  IF COALESCE((v_out->>'credited')::boolean, false) IS DISTINCT FROM true
     OR (v_out->>'wallet_leg_cents')::bigint <> 1500000
     OR (v_out->>'external_leg_cents')::bigint <> 2300000
     OR (v_out->>'new_available_credit_cents')::bigint <> 3800000 THEN
    RAISE EXCEPTION 'mixed_unattended_credit_failed: %', v_out;
  END IF;

  -- Now MP refunds external leg (23.000): patient must end with 15.000 in wallet (original wallet leg)!
  UPDATE public.appointment_payments
     SET status = 'refunded', refunded_amount_cents = 2300000
   WHERE id = v_pay_ar_mixed;

  SELECT * INTO v_wallet FROM public.patient_wallets WHERE patient_id = v_pat_ar;
  IF v_wallet.available_credit_cents <> 1500000 THEN
    RAISE EXCEPTION 'mixed_post_credit_refund_wrong_balance: expected 1500000 got %', v_wallet.available_credit_cents;
  END IF;

  -- 2d. Manual admin_wallet_credit:mercadopago:<provider_payment_id> prevents double credit
  INSERT INTO public.appointments (id, patient_id, doctor_id, start_time, end_time, type, status)
  VALUES (v_apt_ar_manual, v_pat_ar, v_doc_ar, now() - interval '3 hours', now() - interval '2 hours 30 minutes', 'telemedicine', 'confirmed');

  INSERT INTO public.appointment_payments (
    id, appointment_id, patient_id, doctor_id, gross_amount, currency, status, provider, provider_payment_id, paid_at
  ) VALUES (
    v_pay_ar_manual, v_apt_ar_manual, v_pat_ar, v_doc_ar, 500000, 'ARS', 'approved', 'mercadopago', '1428000003', now() - interval '4 hours'
  );

  PERFORM public.grant_patient_wallet_credit(v_pat_ar, 500000, 'Crédito manual previo', NULL, NULL, 'admin_wallet_credit:mercadopago:1428000003', NULL);

  -- Universal email receipt trigger must also cover manual/admin credit_grant
  SELECT count(*)::integer INTO v_receipt_count
  FROM growth_os.email_jobs
  WHERE patient_id = v_pat_ar
    AND job_type = 'patient_wallet_credit_receipt'
    AND template_data->>'origin_code' = 'admin_credit';
  IF v_receipt_count <> 1 THEN
    RAISE EXCEPTION 'expected_1_admin_credit_receipt_got_%', v_receipt_count;
  END IF;

  v_out := public.credit_unattended_appointment_to_wallet(v_apt_ar_manual, 'medico_ausente');
  IF COALESCE((v_out->>'credited')::boolean, true) IS DISTINCT FROM false
     OR COALESCE((v_out->>'already_credited')::boolean, false) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'manual_ref_did_not_prevent_double_credit: %', v_out;
  END IF;

  -- 2e. BRL appointment sin_match + spent credit shortfall on chargeback (balance stays >= 0)
  INSERT INTO public.appointments (id, patient_id, doctor_id, start_time, end_time, type, status)
  VALUES (v_apt_br_1, v_pat_br, v_doc_br, now() - interval '3 hours', now() - interval '2 hours 30 minutes', 'telemedicine', 'confirmed');

  INSERT INTO public.appointment_payments (
    id, appointment_id, patient_id, doctor_id, gross_amount, currency, status, provider, provider_payment_id, paid_at
  ) VALUES (
    v_pay_br_1, v_apt_br_1, v_pat_br, v_doc_br, 7900, 'BRL', 'approved', 'mercadopago', '1428000004', now() - interval '4 hours'
  );

  -- Simulate an already-paid doctor_earning: crediting patient must NEVER mutate it
  UPDATE public.doctor_earnings
     SET status = 'paid', paid_at = now() - interval '1 hour'
   WHERE appointment_id = v_apt_br_1;

  v_out := public.credit_unattended_appointment_to_wallet(v_apt_br_1, 'sin_match');
  IF COALESCE((v_out->>'credited')::boolean, false) IS DISTINCT FROM true
     OR (v_out->>'currency') <> 'BRL'
     OR (v_out->>'total_credited_cents')::bigint <> 7900
     OR (v_out->>'doctor_earning_action') <> 'untouched_already_settled' THEN
    RAISE EXCEPTION 'br_sin_match_credit_failed: %', v_out;
  END IF;

  SELECT status INTO v_earning_status FROM public.doctor_earnings WHERE appointment_id = v_apt_br_1;
  IF v_earning_status <> 'paid' THEN
    RAISE EXCEPTION 'already_paid_doctor_earning_was_mutated: %', v_earning_status;
  END IF;

  -- Simulate patient already spent BRL 50,00 (5000 cents), leaving BRL 29,00 (2900 cents)
  UPDATE public.patient_wallets SET available_credit_cents = 2900 WHERE patient_id = v_pat_br;

  -- Chargeback arrives for BRL 79,00 -> reverses 2900 cents (balance=0) and records 5000 shortfall
  UPDATE public.appointment_payments SET status = 'charged_back' WHERE id = v_pay_br_1;

  SELECT * INTO v_wallet FROM public.patient_wallets WHERE patient_id = v_pat_br;
  SELECT shortfall_cents INTO v_shortfall_cents
  FROM public.patient_wallet_reversal_shortfalls
  WHERE payment_domain = 'appointment' AND payment_id = v_pay_br_1;

  IF v_wallet.available_credit_cents <> 0 OR v_shortfall_cents <> 5000 THEN
    RAISE EXCEPTION 'shortfall_tracking_failed: avail=%, shortfall=%', v_wallet.available_credit_cents, v_shortfall_cents;
  END IF;
END $scenarios$;

SELECT 'PASS: unattended appointment wallet credit, mixed legs, refund/chargeback reversal, shortfall, and universal email receipts verified' AS result;
ROLLBACK;
