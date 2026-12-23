-- Rollback-only isolated contract & integration test for Issue #1049:
-- End-to-end payment, attribution, settlement, and append-only ledger reconciliation.
-- Requires SET autamedica.isolated_test = 'on'. Zero real patient/doctor data.
BEGIN;

DO $guard$
BEGIN
  IF current_setting('autamedica.isolated_test', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'isolated_test must be on';
  END IF;
END $guard$;

-- ---------------------------------------------------------------------------
-- 1. Schema, privilege, and anon-denial contract assertions
-- ---------------------------------------------------------------------------
DO $acl_contract$
DECLARE
  v_tables text[] := ARRAY[
    'payment_webhook_events',
    'payment_attributions',
    'payment_settlements',
    'payment_ledger_entries',
    'payment_reconciliation_runs'
  ];
  v_table text;
  v_oid oid;
BEGIN
  FOREACH v_table IN ARRAY v_tables LOOP
    v_oid := to_regclass('public.' || v_table);
    IF v_oid IS NULL THEN
      RAISE EXCEPTION 'missing_reconciliation_table:%', v_table;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_class c WHERE c.oid = v_oid AND c.relrowsecurity IS TRUE
    ) THEN
      RAISE EXCEPTION 'rls_not_enabled:%', v_table;
    END IF;
    IF has_table_privilege('anon', v_oid, 'SELECT')
       OR has_table_privilege('anon', v_oid, 'INSERT')
       OR has_table_privilege('anon', v_oid, 'UPDATE')
       OR has_table_privilege('anon', v_oid, 'DELETE') THEN
      RAISE EXCEPTION 'anon_privilege_exposed:%', v_table;
    END IF;
    IF has_table_privilege('authenticated', v_oid, 'INSERT')
       OR has_table_privilege('authenticated', v_oid, 'UPDATE')
       OR has_table_privilege('authenticated', v_oid, 'DELETE') THEN
      RAISE EXCEPTION 'authenticated_write_exposed:%', v_table;
    END IF;
  END LOOP;

  -- Webhook events and reconciliation runs must not even allow authenticated SELECT.
  IF has_table_privilege('authenticated', 'public.payment_webhook_events', 'SELECT')
     OR has_table_privilege('authenticated', 'public.payment_reconciliation_runs', 'SELECT') THEN
    RAISE EXCEPTION 'internal_reconciliation_table_select_exposed_to_authenticated';
  END IF;

  -- Ledger must not grant UPDATE/DELETE even to service_role.
  IF has_table_privilege('service_role', 'public.payment_ledger_entries', 'UPDATE')
     OR has_table_privilege('service_role', 'public.payment_ledger_entries', 'DELETE') THEN
    RAISE EXCEPTION 'service_role_ledger_mutation_privilege_present';
  END IF;

  -- All 5 controlled RPCs must deny anon and authenticated.
  IF has_function_privilege('anon', 'public.record_payment_webhook_event(text,text,text,text,text,text,jsonb)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.record_payment_webhook_event(text,text,text,text,text,text,jsonb)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.complete_payment_webhook_event(uuid,text,text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.complete_payment_webhook_event(uuid,text,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.execute_payment_settlement_step(uuid,text,text,uuid,text,text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.execute_payment_settlement_step(uuid,text,text,uuid,text,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.correct_payment_attribution(uuid,uuid,text,text,uuid,text,text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.correct_payment_attribution(uuid,uuid,text,text,uuid,text,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.get_payment_reconciliation_report(integer)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.get_payment_reconciliation_report(integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'reconciliation_rpc_exposed_to_client';
  END IF;
END $acl_contract$;

-- ---------------------------------------------------------------------------
-- 2. End-to-end synthetic fixtures (AR + BR, zero real PII)
-- ---------------------------------------------------------------------------
DO $setup$
DECLARE
  v_suffix text := replace(gen_random_uuid()::text, '-', '');
  v_admin_uid uuid := gen_random_uuid();
  v_pat_ar_uid uuid := gen_random_uuid();
  v_pat_br_uid uuid := gen_random_uuid();
  v_doc_ar_uid uuid := gen_random_uuid();
  v_doc_br_uid uuid := gen_random_uuid();
  v_pat_ar uuid := gen_random_uuid();
  v_pat_br uuid := gen_random_uuid();
  v_doc_ar uuid := gen_random_uuid();
  v_doc_br uuid := gen_random_uuid();
  v_appt_ar uuid := gen_random_uuid();
  v_appt_br_paid uuid := gen_random_uuid();
  v_appt_br_refund uuid := gen_random_uuid();
  v_pay_ar uuid := gen_random_uuid();
  v_pay_br_paid uuid := gen_random_uuid();
  v_pay_br_refund uuid := gen_random_uuid();
  v_wh1 jsonb;
  v_wh2 jsonb;
  v_attr_id uuid;
  v_settlement_ar_id uuid;
  v_step jsonb;
  v_corr jsonb;
  v_report jsonb;
  v_count integer;
  v_ar_totals jsonb;
  v_br_totals jsonb;
BEGIN
  INSERT INTO auth.users (id, email) VALUES
    (v_admin_uid, 'reconcil-admin-' || v_suffix || '@synthetic.invalid'),
    (v_pat_ar_uid, 'reconcil-pat-ar-' || v_suffix || '@synthetic.invalid'),
    (v_pat_br_uid, 'reconcil-pat-br-' || v_suffix || '@synthetic.invalid'),
    (v_doc_ar_uid, 'reconcil-doc-ar-' || v_suffix || '@synthetic.invalid'),
    (v_doc_br_uid, 'reconcil-doc-br-' || v_suffix || '@synthetic.invalid');

  UPDATE public.profiles SET role = 'platform_admin', active = true WHERE user_id = v_admin_uid;
  UPDATE public.profiles SET role = 'patient', active = true WHERE user_id IN (v_pat_ar_uid, v_pat_br_uid);
  UPDATE public.profiles SET role = 'doctor', active = true, sss_validation_status = 'valid'
   WHERE user_id IN (v_doc_ar_uid, v_doc_br_uid);

  INSERT INTO public.patients (id, user_id, active)
  VALUES (v_pat_ar, v_pat_ar_uid, true),
         (v_pat_br, v_pat_br_uid, true)
  ON CONFLICT (user_id) DO NOTHING;

  UPDATE public.patients SET care_country = 'AR', active = true
   WHERE user_id = v_pat_ar_uid
  RETURNING id INTO v_pat_ar;

  UPDATE public.patients SET care_country = 'BR', active = true
   WHERE user_id = v_pat_br_uid
  RETURNING id INTO v_pat_br;

  -- doctors.care_country is GENERATED ALWAYS from (license_type, license_number, uf_brazil).
  INSERT INTO public.doctors (id, user_id, license_number, license_type, uf_brazil, specialty, consultation_fee, active)
  VALUES (v_doc_ar, v_doc_ar_uid, 'SYN-AR-' || v_suffix, 'MN', NULL, 'General', 2500000, true)
  ON CONFLICT (user_id) DO UPDATE
    SET license_number = EXCLUDED.license_number,
        license_type = EXCLUDED.license_type,
        uf_brazil = EXCLUDED.uf_brazil,
        specialty = EXCLUDED.specialty,
        consultation_fee = EXCLUDED.consultation_fee,
        active = true
  RETURNING id INTO v_doc_ar;

  INSERT INTO public.doctors (id, user_id, license_number, license_type, uf_brazil, specialty, consultation_fee, active)
  VALUES (v_doc_br, v_doc_br_uid, 'SYN-BR-' || v_suffix, 'CRM', 'RS', 'General', 15000, true)
  ON CONFLICT (user_id) DO UPDATE
    SET license_number = EXCLUDED.license_number,
        license_type = EXCLUDED.license_type,
        uf_brazil = EXCLUDED.uf_brazil,
        specialty = EXCLUDED.specialty,
        consultation_fee = EXCLUDED.consultation_fee,
        active = true
  RETURNING id INTO v_doc_br;

  INSERT INTO public.doctor_licenses (doctor_id, license_type, license_number, province, status)
  VALUES (v_doc_ar, 'MN', 'SYN-AR-' || v_suffix, 'CABA', 'active');

  INSERT INTO public.doctor_licenses (
    doctor_id, license_type, license_number, uf_brazil, status,
    cfm_validation_status, cfm_evidence_path, cfm_review_notes,
    cfm_reviewed_by, cfm_reviewed_at, cfm_last_checked_at
  ) VALUES (
    v_doc_br, 'CRM', 'SYN-BR-' || v_suffix, 'RS', 'active',
    'valid', 'ci/' || v_doc_br::text || '/evidence.pdf', 'Synthetic CI review',
    v_admin_uid, now(), now()
  );

  INSERT INTO public.appointments (id, patient_id, doctor_id, start_time, end_time, type, status)
  VALUES
    (v_appt_ar, v_pat_ar, v_doc_ar, now() + interval '2 days', now() + interval '2 days 30 minutes', 'telemedicine', 'payment_pending'),
    (v_appt_br_paid, v_pat_br, v_doc_br, now() + interval '3 days', now() + interval '3 days 30 minutes', 'telemedicine', 'payment_pending'),
    (v_appt_br_refund, v_pat_br, v_doc_br, now() + interval '4 days', now() + interval '4 days 30 minutes', 'telemedicine', 'payment_pending');

  -- AC1: Webhook deduplication + PII stripping
  v_wh1 := public.record_payment_webhook_event(
    'mercadopago', 'evt-1049-' || v_suffix, '991049001', 'payment', 'appointment', 'approved',
    jsonb_build_object('status', 'approved', 'card', '4111', 'email', 'strip@synthetic.invalid')
  );
  IF (v_wh1->>'is_duplicate')::boolean IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'first_webhook_unexpectedly_duplicate';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.payment_webhook_events
    WHERE id = (v_wh1->>'event_id')::uuid
      AND (minimized_payload ? 'card' OR minimized_payload ? 'email')
  ) THEN
    RAISE EXCEPTION 'webhook_pii_not_stripped';
  END IF;

  v_wh2 := public.record_payment_webhook_event(
    'mercadopago', 'evt-1049-' || v_suffix, '991049001', 'payment', 'appointment', 'approved',
    jsonb_build_object('status', 'approved')
  );
  IF (v_wh2->>'is_duplicate')::boolean IS DISTINCT FROM true
     OR (v_wh2->>'duplicate_count')::integer <> 1 THEN
    RAISE EXCEPTION 'duplicate_webhook_not_counted:%', v_wh2;
  END IF;

  -- AC2: Confirmed payments generate 1 attribution, 1 settlement, and balanced append-only ledger entries.
  INSERT INTO public.appointment_payments (
    id, appointment_id, patient_id, doctor_id, gross_amount, currency,
    status, provider, provider_payment_id, paid_at, metadata
  ) VALUES
    (v_pay_ar, v_appt_ar, v_pat_ar, v_doc_ar, 2500000, 'ARS', 'pending', 'mercadopago', NULL, NULL,
     '{"origin_type":"campaign","campaign_code":"AR-SYN-01"}'::jsonb),
    (v_pay_br_paid, v_appt_br_paid, v_pat_br, v_doc_br, 15000, 'BRL', 'pending', 'mercadopago', NULL, NULL,
     '{"origin_type":"direct"}'::jsonb),
    (v_pay_br_refund, v_appt_br_refund, v_pat_br, v_doc_br, 10000, 'BRL', 'pending', 'mercadopago', NULL, NULL,
     '{"origin_type":"direct"}'::jsonb);

  -- Confirm AR and both BR payments.
  UPDATE public.appointment_payments
     SET status = 'approved', provider_payment_id = '991049001', paid_at = now()
   WHERE id = v_pay_ar;

  UPDATE public.appointment_payments
     SET status = 'approved', provider_payment_id = '991049002', paid_at = now()
   WHERE id = v_pay_br_paid;

  UPDATE public.appointment_payments
     SET status = 'approved', provider_payment_id = '991049003', paid_at = now()
   WHERE id = v_pay_br_refund;

  -- AC1: Out-of-order regression from approved -> pending MUST fail in DB state machine.
  BEGIN
    UPDATE public.appointment_payments SET status = 'pending' WHERE id = v_pay_ar;
    RAISE EXCEPTION 'out_of_order_regression_not_blocked';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL; -- Expected ERRCODE 42501
  END;

  -- Verify exact 1:1 attribution, settlement, and ledger gross entry on AR payment.
  SELECT count(*) INTO v_count FROM public.payment_attributions
   WHERE payment_domain = 'appointment' AND payment_id = v_pay_ar AND status = 'active';
  IF v_count <> 1 THEN RAISE EXCEPTION 'expected_1_attribution_got_%', v_count; END IF;

  SELECT count(*) INTO v_count FROM public.payment_settlements
   WHERE payment_domain = 'appointment' AND payment_id = v_pay_ar;
  IF v_count <> 1 THEN RAISE EXCEPTION 'expected_1_settlement_got_%', v_count; END IF;

  SELECT id INTO v_attr_id FROM public.payment_attributions
   WHERE payment_domain = 'appointment' AND payment_id = v_pay_ar AND status = 'active';

  -- Direct mutation of locked attribution must fail.
  BEGIN
    UPDATE public.payment_attributions SET origin_type = 'direct' WHERE id = v_attr_id;
    RAISE EXCEPTION 'locked_attribution_direct_update_allowed';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- Audited correction must supersede old, append new, and log audit.
  v_corr := public.correct_payment_attribution(
    v_attr_id, v_admin_uid, 'Corrected campaign code after audit review', 'campaign',
    NULL, 'SRC-CORRECTED', 'AR-SYN-02'
  );
  IF (v_corr->>'success')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'audited_attribution_correction_failed';
  END IF;
  SELECT count(*) INTO v_count FROM public.payment_attributions
   WHERE payment_domain = 'appointment' AND payment_id = v_pay_ar AND status = 'active';
  IF v_count <> 1 THEN RAISE EXCEPTION 'expected_1_active_attribution_after_correction'; END IF;

  -- Direct mutation/delete of append-only ledger must fail.
  BEGIN
    UPDATE public.payment_ledger_entries SET amount_cents = 1
     WHERE payment_domain = 'appointment' AND payment_id = v_pay_ar;
    RAISE EXCEPTION 'ledger_update_was_not_blocked';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
  BEGIN
    DELETE FROM public.payment_ledger_entries
     WHERE payment_domain = 'appointment' AND payment_id = v_pay_ar;
    RAISE EXCEPTION 'ledger_delete_was_not_blocked';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- AC2: Refund posts compensating entries referencing original entry IDs and marks terminal.
  UPDATE public.appointment_payments
     SET status = 'refunded', refunded_amount_cents = 10000
   WHERE id = v_pay_br_refund;

  SELECT count(*) INTO v_count FROM public.payment_ledger_entries
   WHERE payment_domain = 'appointment' AND payment_id = v_pay_br_refund
     AND entry_type = 'refund_gross' AND compensates_entry_id IS NOT NULL;
  IF v_count <> 1 THEN RAISE EXCEPTION 'missing_compensating_refund_entry'; END IF;

  -- Terminal refunded payment cannot regress to approved.
  BEGIN
    UPDATE public.appointment_payments SET status = 'approved' WHERE id = v_pay_br_refund;
    RAISE EXCEPTION 'terminal_refund_regression_not_blocked';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- AC5: Mid-settlement failure is resumable without paying twice.
  SELECT id INTO v_settlement_ar_id FROM public.payment_settlements
   WHERE payment_domain = 'appointment' AND payment_id = v_pay_ar;

  v_step := public.execute_payment_settlement_step(
    v_settlement_ar_id, 'begin', 'payout-key-' || v_suffix, v_admin_uid
  );
  IF v_step->>'status' <> 'processing' OR (v_step->>'attempt_count')::integer <> 1 THEN
    RAISE EXCEPTION 'settlement_begin_failed:%', v_step;
  END IF;

  v_step := public.execute_payment_settlement_step(
    v_settlement_ar_id, 'fail', 'payout-key-' || v_suffix, v_admin_uid, NULL, 'bank_gateway_timeout'
  );
  IF v_step->>'status' <> 'failed' THEN
    RAISE EXCEPTION 'settlement_fail_failed:%', v_step;
  END IF;

  -- Zero payout ledger entries while failed.
  SELECT count(*) INTO v_count FROM public.payment_ledger_entries
   WHERE settlement_id = v_settlement_ar_id AND entry_type = 'settlement_payout';
  IF v_count <> 0 THEN RAISE EXCEPTION 'unexpected_payout_entry_after_failure'; END IF;

  -- Resume after failure with same idempotency key and complete.
  v_step := public.execute_payment_settlement_step(
    v_settlement_ar_id, 'begin', 'payout-key-' || v_suffix, v_admin_uid
  );
  IF v_step->>'status' <> 'processing' OR (v_step->>'attempt_count')::integer <> 2
     OR (v_step->>'resumed')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'settlement_resume_failed:%', v_step;
  END IF;

  v_step := public.execute_payment_settlement_step(
    v_settlement_ar_id, 'complete', 'payout-key-' || v_suffix, v_admin_uid, 'BANK-SYN-001'
  );
  IF v_step->>'status' <> 'settled' THEN
    RAISE EXCEPTION 'settlement_complete_failed:%', v_step;
  END IF;

  -- Idempotent replay with same reference returns idempotent=true and STILL 1 ledger payout.
  v_step := public.execute_payment_settlement_step(
    v_settlement_ar_id, 'complete', 'payout-key-' || v_suffix, v_admin_uid, 'BANK-SYN-001'
  );
  IF (v_step->>'idempotent')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'settlement_complete_replay_not_idempotent';
  END IF;

  SELECT count(*) INTO v_count FROM public.payment_ledger_entries
   WHERE settlement_id = v_settlement_ar_id AND entry_type = 'settlement_payout';
  IF v_count <> 1 THEN RAISE EXCEPTION 'double_payout_ledger_entry_detected:%', v_count; END IF;

  -- Attempting another begin or different payout reference on settled payout MUST fail.
  BEGIN
    PERFORM public.execute_payment_settlement_step(
      v_settlement_ar_id, 'begin', 'payout-key-2-' || v_suffix, v_admin_uid
    );
    RAISE EXCEPTION 'double_payout_begin_not_blocked';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
  BEGIN
    PERFORM public.execute_payment_settlement_step(
      v_settlement_ar_id, 'complete', 'payout-key-2-' || v_suffix, v_admin_uid, 'BANK-SYN-002'
    );
    RAISE EXCEPTION 'double_payout_different_ref_not_blocked';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- AC3: Multi-currency qx report balances (gross - fees - refunds - chargebacks = net).
  v_report := public.get_payment_reconciliation_report(72);
  IF (v_report->>'confirmed_without_attribution')::integer <> 0
     OR (v_report->>'confirmed_without_settlement')::integer <> 0
     OR (v_report->>'unexplained_divergences_count')::integer <> 0
     OR (v_report->>'duplicates_prevented')::integer < 1 THEN
    RAISE EXCEPTION 'qx_reconciliation_report_diverged:%', v_report;
  END IF;

  v_ar_totals := v_report->'totals_by_currency'->'ARS';
  v_br_totals := v_report->'totals_by_currency'->'BRL';
  IF (v_ar_totals->>'appointment_reconciliation_delta_cents')::bigint <> 0
     OR (v_br_totals->>'appointment_reconciliation_delta_cents')::bigint <> 0 THEN
    RAISE EXCEPTION 'currency_ledger_delta_nonzero: ARS=% BRL=%', v_ar_totals, v_br_totals;
  END IF;
  IF (v_ar_totals->>'gross_cents')::bigint
       - (v_ar_totals->>'total_fees_cents')::bigint
       - (v_ar_totals->>'refunded_cents')::bigint
       - (v_ar_totals->>'chargeback_cents')::bigint
     <> (v_ar_totals->>'net_cents')::bigint THEN
    RAISE EXCEPTION 'ars_net_formula_mismatch:%', v_ar_totals;
  END IF;
  IF (v_br_totals->>'gross_cents')::bigint
       - (v_br_totals->>'total_fees_cents')::bigint
       - (v_br_totals->>'refunded_cents')::bigint
       - (v_br_totals->>'chargeback_cents')::bigint
     <> (v_br_totals->>'net_cents')::bigint THEN
    RAISE EXCEPTION 'brl_net_formula_mismatch:%', v_br_totals;
  END IF;

  PERFORM set_config('test.reconcil_pat_ar_uid', v_pat_ar_uid::text, true);
  PERFORM set_config('test.reconcil_doc_ar_uid', v_doc_ar_uid::text, true);
  PERFORM set_config('test.reconcil_pay_ar', v_pay_ar::text, true);
  PERFORM set_config('test.reconcil_pay_br', v_pay_br_paid::text, true);
END $setup$;

-- ---------------------------------------------------------------------------
-- 3. AC4: RLS isolation for anon, patient (payer), and doctor (beneficiary)
-- ---------------------------------------------------------------------------
SET LOCAL ROLE anon;
DO $anon_rls$
DECLARE v_seen boolean := false;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  BEGIN
    SELECT EXISTS(SELECT 1 FROM public.payment_settlements) INTO v_seen;
    RAISE EXCEPTION 'anon_read_payment_settlements_succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    SELECT EXISTS(SELECT 1 FROM public.payment_attributions) INTO v_seen;
    RAISE EXCEPTION 'anon_read_payment_attributions_succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    SELECT EXISTS(SELECT 1 FROM public.payment_ledger_entries) INTO v_seen;
    RAISE EXCEPTION 'anon_read_payment_ledger_succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $anon_rls$;
RESET ROLE;

SET LOCAL ROLE authenticated;
DO $patient_rls$
DECLARE
  v_pat_ar_uid uuid := current_setting('test.reconcil_pat_ar_uid')::uuid;
  v_pay_ar uuid := current_setting('test.reconcil_pay_ar')::uuid;
  v_pay_br uuid := current_setting('test.reconcil_pay_br')::uuid;
  v_own_count integer;
  v_other_count integer;
BEGIN
  PERFORM set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', v_pat_ar_uid)::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claim.sub', v_pat_ar_uid::text, true);

  SELECT count(*) INTO v_own_count FROM public.appointment_payments WHERE id = v_pay_ar;
  SELECT count(*) INTO v_other_count FROM public.appointment_payments WHERE id = v_pay_br;
  IF v_own_count <> 1 OR v_other_count <> 0 THEN
    RAISE EXCEPTION 'patient_payment_rls_violation: own=% other=%', v_own_count, v_other_count;
  END IF;

  SELECT count(*) INTO v_own_count FROM public.payment_attributions WHERE payment_id = v_pay_ar;
  SELECT count(*) INTO v_other_count FROM public.payment_attributions WHERE payment_id = v_pay_br;
  IF v_own_count < 1 OR v_other_count <> 0 THEN
    RAISE EXCEPTION 'patient_attribution_rls_violation: own=% other=%', v_own_count, v_other_count;
  END IF;

  -- Patient must NOT see doctor settlements.
  SELECT count(*) INTO v_other_count FROM public.payment_settlements WHERE payment_id IN (v_pay_ar, v_pay_br);
  IF v_other_count <> 0 THEN
    RAISE EXCEPTION 'patient_saw_doctor_settlements:%', v_other_count;
  END IF;

  -- Patient cannot write ledger.
  BEGIN
    INSERT INTO public.payment_ledger_entries (
      idempotency_key, payment_domain, payment_id, entry_type, direction, amount_cents, currency
    ) VALUES ('forged-key-12345', 'appointment', v_pay_ar, 'payment_gross', 'credit', 100, 'ARS');
    RAISE EXCEPTION 'patient_inserted_ledger_entry';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $patient_rls$;

DO $doctor_rls$
DECLARE
  v_doc_ar_uid uuid := current_setting('test.reconcil_doc_ar_uid')::uuid;
  v_pay_ar uuid := current_setting('test.reconcil_pay_ar')::uuid;
  v_pay_br uuid := current_setting('test.reconcil_pay_br')::uuid;
  v_own_count integer;
  v_other_count integer;
BEGIN
  PERFORM set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', v_doc_ar_uid)::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claim.sub', v_doc_ar_uid::text, true);

  SELECT count(*) INTO v_own_count FROM public.payment_settlements WHERE payment_id = v_pay_ar;
  SELECT count(*) INTO v_other_count FROM public.payment_settlements WHERE payment_id = v_pay_br;
  IF v_own_count <> 1 OR v_other_count <> 0 THEN
    RAISE EXCEPTION 'doctor_settlement_rls_violation: own=% other=%', v_own_count, v_other_count;
  END IF;

  SELECT count(*) INTO v_own_count FROM public.payment_ledger_entries WHERE payment_id = v_pay_ar;
  SELECT count(*) INTO v_other_count FROM public.payment_ledger_entries WHERE payment_id = v_pay_br;
  IF v_own_count < 3 OR v_other_count <> 0 THEN
    RAISE EXCEPTION 'doctor_ledger_rls_violation: own=% other=%', v_own_count, v_other_count;
  END IF;
END $doctor_rls$;
RESET ROLE;

SELECT 'PASS: payment reconciliation, attribution, resumable settlement, ledger, and RLS contracts' AS result;

ROLLBACK;
