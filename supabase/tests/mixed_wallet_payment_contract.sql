-- Rollback-only isolated contract & integration test for Issue #1335:
-- Mixed wallet + Mercado Pago payment engine, atomic holds, concurrency safety,
-- idempotent commit/release/refund, exact-value consultation credit conversion,
-- and cross-currency rejection (AR/ARS & BR/BRL).
-- Requires SET autamedica.isolated_test = 'on'. Zero real patient/doctor data.
BEGIN;

DO $guard$
BEGIN
  IF current_setting('autamedica.isolated_test', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'isolated_test must be on';
  END IF;
END $guard$;

-- ---------------------------------------------------------------------------
-- 1. Schema, RLS, and privilege contract assertions
-- ---------------------------------------------------------------------------
DO $acl$
DECLARE
  v_oid oid;
BEGIN
  FOREACH v_oid IN ARRAY ARRAY[
    'public.patient_wallet_reservations'::regclass,
    'public.consultation_credit_wallet_migrations'::regclass
  ] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_class c WHERE c.oid = v_oid AND c.relrowsecurity IS TRUE) THEN
      RAISE EXCEPTION 'rls_not_enabled:%', v_oid::regclass;
    END IF;
    IF has_table_privilege('anon', v_oid, 'SELECT')
       OR has_table_privilege('anon', v_oid, 'INSERT')
       OR has_table_privilege('anon', v_oid, 'UPDATE')
       OR has_table_privilege('anon', v_oid, 'DELETE') THEN
      RAISE EXCEPTION 'anon_privilege_exposed:%', v_oid::regclass;
    END IF;
    IF has_table_privilege('authenticated', v_oid, 'INSERT')
       OR has_table_privilege('authenticated', v_oid, 'UPDATE')
       OR has_table_privilege('authenticated', v_oid, 'DELETE') THEN
      RAISE EXCEPTION 'authenticated_write_exposed:%', v_oid::regclass;
    END IF;
  END LOOP;

  IF has_table_privilege('authenticated', 'public.consultation_credit_wallet_migrations', 'SELECT') THEN
    RAISE EXCEPTION 'migration_audit_table_exposed_to_authenticated';
  END IF;

  IF has_function_privilege('anon', 'public.reserve_patient_wallet_for_payment(uuid,text,uuid,bigint,text,text,integer)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.reserve_patient_wallet_for_payment(uuid,text,uuid,bigint,text,text,integer)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.commit_patient_wallet_reservation(uuid,text,uuid,uuid,text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.commit_patient_wallet_reservation(uuid,text,uuid,uuid,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.release_patient_wallet_reservation(uuid,text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.release_patient_wallet_reservation(uuid,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.refund_patient_wallet_reservation(uuid,text,text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.refund_patient_wallet_reservation(uuid,text,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.pay_pharmacy_dispatch_with_patient_wallet(uuid,uuid,text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.pay_pharmacy_dispatch_with_patient_wallet(uuid,uuid,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.convert_consultation_credits_to_wallet(uuid,boolean)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.convert_consultation_credits_to_wallet(uuid,boolean)', 'EXECUTE')
     OR has_function_privilege('anon', 'app_private.lock_patient_wallet_for_credit(uuid,text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'app_private.lock_patient_wallet_for_credit(uuid,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'mixed_wallet_rpc_exposed_to_client';
  END IF;
END $acl$;

-- ---------------------------------------------------------------------------
-- 2. End-to-end synthetic scenarios (AR/ARS & BR/BRL)
-- ---------------------------------------------------------------------------
DO $scenarios$
DECLARE
  v_suffix text := replace(gen_random_uuid()::text, '-', '');
  v_pat_ar_uid uuid := gen_random_uuid();
  v_pat_br_uid uuid := gen_random_uuid();
  v_doc_ar_uid uuid := gen_random_uuid();
  v_pat_ar uuid := gen_random_uuid();
  v_pat_br uuid := gen_random_uuid();
  v_doc_ar uuid := gen_random_uuid();
  v_dispatch_1 uuid := gen_random_uuid();
  v_dispatch_2 uuid := gen_random_uuid();
  v_dispatch_full uuid := gen_random_uuid();
  v_dispatch_credit_guard uuid := gen_random_uuid();
  v_unattended uuid := gen_random_uuid();
  v_unattended_payment uuid := gen_random_uuid();
  v_appt_mixed uuid := gen_random_uuid();
  v_quote jsonb;
  v_res_1 jsonb;
  v_res_1_replay jsonb;
  v_res_2 jsonb;
  v_res_id uuid;
  v_commit jsonb;
  v_commit_replay jsonb;
  v_release jsonb;
  v_refund jsonb;
  v_refund_replay jsonb;
  v_full_pay record;
  v_wallet public.patient_wallets%ROWTYPE;
  v_ledger_count integer;
  v_source text;
  v_credit_20k uuid := gen_random_uuid();
  v_credit_br uuid := gen_random_uuid();
  v_conflict_ar public.patient_consultation_credits%ROWTYPE;
  v_conflict_br public.patient_consultation_credits%ROWTYPE;
  v_skipped public.patient_consultation_credits%ROWTYPE;
  v_reserve_credit jsonb;
  v_dry_run jsonb;
  v_conv jsonb;
  v_rb jsonb;
  v_mobile_confirm record;
  v_cross_rejected boolean := false;
BEGIN
  -- Ensure deterministic AR pricing = ARS 38.000 (3800000 minor) / BR = BRL 79 (7900 minor)
  UPDATE public.pharmacy_dispatch_pricing_configs
     SET consultation_price_minor = 3800000, doctor_fee_minor = 1500000
   WHERE country_code = 'AR';
  UPDATE public.pharmacy_dispatch_pricing_configs
     SET consultation_price_minor = 7900, doctor_fee_minor = 5000
   WHERE country_code = 'BR';

  INSERT INTO auth.users (id, email) VALUES
    (v_pat_ar_uid, 'mixed-pat-ar-' || v_suffix || '@synthetic.invalid'),
    (v_pat_br_uid, 'mixed-pat-br-' || v_suffix || '@synthetic.invalid'),
    (v_doc_ar_uid, 'mixed-doc-ar-' || v_suffix || '@synthetic.invalid');

  UPDATE public.profiles SET role = 'patient', active = true WHERE user_id IN (v_pat_ar_uid, v_pat_br_uid);
  UPDATE public.profiles SET role = 'doctor', active = true, sss_validation_status = 'valid' WHERE user_id = v_doc_ar_uid;

  INSERT INTO public.patients (id, user_id, care_country, dni, active)
  VALUES (v_pat_ar, v_pat_ar_uid, 'AR', '30111222', true)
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
  VALUES (v_doc_ar, v_doc_ar_uid, 'SYN-MIX-AR-' || v_suffix, 'MN', NULL, 'General', 3800000, true)
  ON CONFLICT (user_id) DO UPDATE
    SET license_number = EXCLUDED.license_number,
        license_type = EXCLUDED.license_type,
        uf_brazil = EXCLUDED.uf_brazil,
        specialty = EXCLUDED.specialty,
        consultation_fee = EXCLUDED.consultation_fee,
        active = true
  RETURNING id INTO v_doc_ar;

  -- 2a. Top-up credit attribution metadata fix (mercadopago_topup vs admin_credit)
  PERFORM public.grant_patient_wallet_credit(
    v_pat_ar, 2000000, 'Carga MP MLA', NULL, NULL, 'wallet_topup:999888777', NULL
  );
  SELECT metadata->>'source' INTO v_source
  FROM public.patient_wallet_ledger
  WHERE ref = 'wallet_topup:999888777';
  IF v_source IS DISTINCT FROM 'mercadopago_topup' THEN
    RAISE EXCEPTION 'expected mercadopago_topup source, got %', v_source;
  END IF;

  -- 2b. Authoritative quote: ARS 20.000 wallet + ARS 38.000 guardia -> ARS 20.000 wallet + ARS 18.000 MP
  v_quote := public.quote_patient_mixed_payment(v_pat_ar, 3800000, 'ARS', 'pharmacy_dispatch', v_dispatch_1);
  IF COALESCE((v_quote->>'mode'), '') <> 'mixed'
     OR (v_quote->>'wallet_applied_cents')::bigint <> 2000000
     OR (v_quote->>'external_amount_cents')::bigint <> 1800000 THEN
    RAISE EXCEPTION 'mixed_quote_mismatch: %', v_quote;
  END IF;

  -- 2c. Edge case: saldo = total - 1 centavo (total 2000001 with 2000000 balance) -> MP min 100 cents enforced, 99 cents preserved!
  v_quote := public.quote_patient_mixed_payment(v_pat_ar, 2000001, 'ARS', NULL, NULL);
  IF (v_quote->>'wallet_applied_cents')::bigint <> 1999901
     OR (v_quote->>'external_amount_cents')::bigint <> 100
     OR (v_quote->>'remaining_wallet_cents')::bigint <> 99 THEN
    RAISE EXCEPTION 'mp_minimum_edge_case_failed: %', v_quote;
  END IF;

  -- 2d. Edge case: saldo = total (2000000 == 2000000) -> wallet_full, external = 0
  v_quote := public.quote_patient_mixed_payment(v_pat_ar, 2000000, 'ARS', NULL, NULL);
  IF COALESCE((v_quote->>'mode'), '') <> 'wallet_full'
     OR (v_quote->>'external_amount_cents')::bigint <> 0 THEN
    RAISE EXCEPTION 'exact_full_wallet_quote_failed: %', v_quote;
  END IF;

  -- 2e. Cross-currency rejection (ARS wallet on BRL payment)
  v_quote := public.quote_patient_mixed_payment(v_pat_ar, 7900, 'BRL', NULL, NULL);
  IF COALESCE((v_quote->>'ok')::boolean, true) IS NOT FALSE
     OR v_quote->>'error' <> 'billing_currency_conflict' THEN
    RAISE EXCEPTION 'cross_currency_quote_not_rejected: %', v_quote;
  END IF;

  BEGIN
    PERFORM public.reserve_patient_wallet_for_payment(v_pat_ar, 'pharmacy_dispatch', v_dispatch_1, 7900, 'BRL', 'cross-curr-1', 30);
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%billing_currency_conflict%' THEN
      v_cross_rejected := true;
    END IF;
  END;
  IF NOT v_cross_rejected THEN
    RAISE EXCEPTION 'cross_currency_reservation_not_rejected';
  END IF;

  -- 2f. Atomic reservation + concurrency (second concurrent attempt cannot consume same ARS 20.000)
  v_res_1 := public.reserve_patient_wallet_for_payment(
    v_pat_ar, 'pharmacy_dispatch', v_dispatch_1, 3800000, 'ARS', 'res-guardia-1', 30
  );
  v_res_id := (v_res_1->>'reservation_id')::uuid;
  IF v_res_id IS NULL
     OR (v_res_1->>'wallet_applied_cents')::bigint <> 2000000
     OR (v_res_1->>'external_amount_cents')::bigint <> 1800000
     OR (v_res_1->>'available_credit_cents')::bigint <> 0
     OR (v_res_1->>'locked_credit_cents')::bigint <> 2000000 THEN
    RAISE EXCEPTION 'reservation_1_invalid: %', v_res_1;
  END IF;

  -- Idempotent replay on same target returns same reservation
  v_res_1_replay := public.reserve_patient_wallet_for_payment(
    v_pat_ar, 'pharmacy_dispatch', v_dispatch_1, 3800000, 'ARS', 'res-guardia-1-retry', 30
  );
  IF (v_res_1_replay->>'reservation_id')::uuid <> v_res_id
     OR COALESCE((v_res_1_replay->>'idempotent')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'reservation_idempotent_replay_failed: %', v_res_1_replay;
  END IF;

  -- Second concurrent checkout for another dispatch sees available = 0 -> external_only (no double spend!)
  v_res_2 := public.reserve_patient_wallet_for_payment(
    v_pat_ar, 'pharmacy_dispatch', v_dispatch_2, 3800000, 'ARS', 'res-guardia-2', 30
  );
  IF COALESCE(v_res_2->>'mode', '') <> 'external_only'
     OR (v_res_2->>'wallet_applied_cents')::bigint <> 0
     OR (v_res_2->>'external_amount_cents')::bigint <> 3800000 THEN
    RAISE EXCEPTION 'concurrent_double_spend_not_prevented: %', v_res_2;
  END IF;

  -- 2g. Rejection/abandonment releases reservation with zero orphan ledger rows
  v_release := public.release_patient_wallet_reservation(v_res_id, 'mp_rejected_test');
  IF COALESCE((v_release->>'released')::boolean, false) IS NOT TRUE
     OR (v_release->>'available_credit_cents')::bigint <> 2000000
     OR (v_release->>'locked_credit_cents')::bigint <> 0 THEN
    RAISE EXCEPTION 'release_failed: %', v_release;
  END IF;

  SELECT count(*) INTO v_ledger_count
  FROM public.patient_wallet_ledger
  WHERE reservation_id = v_res_id;
  IF v_ledger_count <> 0 THEN
    RAISE EXCEPTION 'orphan_ledger_row_created_on_release: %', v_ledger_count;
  END IF;

  -- 2h. Re-reserve after release, commit on approved MP payment, verify idempotent replay + refund
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  INSERT INTO public.pharmacy_dispatch_requests (
    id, patient_id, requested_by_user_id, care_country, patient_dni, patient_phone,
    patient_name, tier_requested, cloudflare_room_id, status, price_minor, doctor_fee_minor, currency
  ) VALUES (
    v_dispatch_1, v_pat_ar, v_pat_ar_uid, 'AR', '30111222', '1155550000',
    'Paciente Sintetico AR', 'general', 'cf-room-mixed-1-' || v_suffix, 'pending_payment', 3800000, 1500000, 'ARS'
  );

  v_res_1 := public.reserve_patient_wallet_for_payment(
    v_pat_ar, 'pharmacy_dispatch', v_dispatch_1, 3800000, 'ARS', 'res-guardia-1-attempt-2', 30
  );
  v_res_id := (v_res_1->>'reservation_id')::uuid;

  v_commit := public.commit_patient_wallet_reservation(v_res_id, '1234567890', NULL, NULL, 'Pago mixto test');
  IF COALESCE((v_commit->>'committed')::boolean, false) IS NOT TRUE
     OR (v_commit->>'available_credit_cents')::bigint <> 0
     OR (v_commit->>'locked_credit_cents')::bigint <> 0 THEN
    RAISE EXCEPTION 'commit_failed: %', v_commit;
  END IF;

  -- Duplicate commit is idempotent (exactly 1 debit ledger row)
  v_commit_replay := public.commit_patient_wallet_reservation(v_res_id, '1234567890', NULL, NULL, 'Pago mixto test');
  IF COALESCE((v_commit_replay->>'idempotent')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'commit_idempotent_replay_failed: %', v_commit_replay;
  END IF;
  SELECT count(*) INTO v_ledger_count
  FROM public.patient_wallet_ledger
  WHERE reservation_id = v_res_id AND kind = 'dispatch_payment';
  IF v_ledger_count <> 1 THEN
    RAISE EXCEPTION 'expected_single_debit_ledger_got_%', v_ledger_count;
  END IF;

  -- Refund/chargeback restores ONLY wallet leg (2000000), idempotently
  v_refund := public.refund_patient_wallet_reservation(v_res_id, 'mp_refunded_48h', '1234567890');
  IF COALESCE((v_refund->>'refunded')::boolean, false) IS NOT TRUE
     OR (v_refund->>'restored_cents')::bigint <> 2000000
     OR (v_refund->>'available_credit_cents')::bigint <> 2000000 THEN
    RAISE EXCEPTION 'refund_failed: %', v_refund;
  END IF;

  v_refund_replay := public.refund_patient_wallet_reservation(v_res_id, 'mp_refunded_48h', '1234567890');
  IF COALESCE((v_refund_replay->>'idempotent')::boolean, false) IS NOT TRUE
     OR (v_refund_replay->>'restored_cents')::bigint <> 0 THEN
    RAISE EXCEPTION 'refund_not_idempotent: %', v_refund_replay;
  END IF;

  -- 2i. Full wallet guardia payment (ARS 45.000 wallet >= ARS 38.000 guardia -> surplus ARS 7.000)
  PERFORM public.grant_patient_wallet_credit(
    v_pat_ar, 2500000, 'Carga adicional', NULL, NULL, 'wallet_topup:999888778', NULL
  );
  INSERT INTO public.pharmacy_dispatch_requests (
    id, patient_id, requested_by_user_id, care_country, patient_dni, patient_phone,
    patient_name, tier_requested, cloudflare_room_id, status, price_minor, doctor_fee_minor, currency
  ) VALUES (
    v_dispatch_full, v_pat_ar, v_pat_ar_uid, 'AR', '30111222', '1155550000',
    'Paciente Sintetico AR', 'general', 'cf-room-full-wallet-' || v_suffix, 'pending_payment', 3800000, 1500000, 'ARS'
  );

  SELECT * INTO v_full_pay
  FROM public.pay_pharmacy_dispatch_with_patient_wallet(v_dispatch_full, v_pat_ar, 'full-wallet-dispatch-' || v_suffix);
  IF v_full_pay.success IS NOT TRUE OR v_full_pay.new_available_credit_cents <> 700000 THEN
    RAISE EXCEPTION 'full_wallet_dispatch_failed: success=%, remaining=%', v_full_pay.success, v_full_pay.new_available_credit_cents;
  END IF;
  IF NOT app_private.has_verified_dispatch_credit(v_dispatch_full) THEN
    RAISE EXCEPTION 'full_wallet_dispatch_not_verified_for_matcher';
  END IF;

  -- 2j. Legacy consultation_credits guard: ARS 20.000 credit CANNOT reserve ARS 38.000 guardia;
  --     it converts by exact amount_minor (2000000) into patient_wallets!
  INSERT INTO public.patient_consultation_credits (
    id, patient_id, care_country, currency, amount_minor,
    source_domain, source_payment_id, status
  ) VALUES
    (v_credit_20k, v_pat_ar, 'AR', 'ARS', 2000000, 'pharmacy_dispatch', gen_random_uuid(), 'available'),
    (v_credit_br, v_pat_br, 'BR', 'BRL', 7900, 'pharmacy_dispatch', gen_random_uuid(), 'available');

  -- Dry-run reports exact before counts & sums without mutating
  v_dry_run := public.convert_consultation_credits_to_wallet(v_pat_br, true);
  IF (v_dry_run->>'before_available_count')::integer <> 1
     OR (v_dry_run->'before_available_sum_by_currency'->>'BRL')::bigint <> 7900 THEN
    RAISE EXCEPTION 'credit_conversion_dry_run_failed: %', v_dry_run;
  END IF;

  -- #1338. Process a conflict first in each batch. AR already has a wallet.
  -- BR must skip the historical ARS credit before opening its BRL wallet.
  INSERT INTO public.patient_consultation_credits (
    patient_id, care_country, currency, amount_minor, source_domain, source_payment_id, created_at
  ) VALUES (
    v_pat_ar, 'BR', 'BRL', 7891, 'appointment', gen_random_uuid(), now() - interval '1 day'
  ) RETURNING * INTO v_conflict_ar;
  INSERT INTO public.patient_consultation_credits (
    patient_id, care_country, currency, amount_minor, source_domain, source_payment_id, created_at
  ) VALUES (
    v_pat_br, 'AR', 'ARS', 123457, 'appointment', gen_random_uuid(), now() - interval '1 day'
  ) RETURNING * INTO v_conflict_br;

  -- Reserve guard on AR 20k credit vs AR 38k guardia -> converts to wallet, does NOT grant free 38k consult!
  INSERT INTO public.pharmacy_dispatch_requests (
    id, patient_id, requested_by_user_id, care_country, patient_dni, patient_phone,
    patient_name, tier_requested, cloudflare_room_id, status, price_minor, doctor_fee_minor, currency
  ) VALUES (
    v_dispatch_credit_guard, v_pat_ar, v_pat_ar_uid, 'AR', '30111222', '1155550000',
    'Paciente Sintetico AR', 'general', 'cf-room-credit-guard-' || v_suffix, 'pending_payment', 3800000, 1500000, 'ARS'
  );
  v_reserve_credit := public.reserve_patient_consultation_credit(v_pat_ar, v_dispatch_credit_guard, 'AR');
  IF COALESCE((v_reserve_credit->>'reserved')::boolean, true) IS NOT FALSE
     OR v_reserve_credit->>'code' <> 'CREDIT_CONVERTED_TO_WALLET_PARTIAL' THEN
    RAISE EXCEPTION 'undervalued_credit_was_not_blocked_and_converted: %', v_reserve_credit;
  END IF;

  -- Wallet now holds 700000 + 2000000 = 2700000 ARS exact!
  SELECT * INTO v_wallet FROM public.patient_wallets WHERE patient_id = v_pat_ar;
  IF v_wallet.available_credit_cents IS DISTINCT FROM 2700000
     OR v_wallet.currency IS DISTINCT FROM 'ARS' THEN
    RAISE EXCEPTION 'expected_2700000_after_exact_credit_conversion_got_%', v_wallet.available_credit_cents;
  END IF;

  -- Full conversion + reversible rollback on BR credit
  v_conv := public.convert_consultation_credits_to_wallet(v_pat_br, false);
  IF (v_conv @> '{"converted_count":1, "skipped_currency_conflict":1, "exact_conservation_brl":true,
                  "converted_sum_by_currency":{"ARS":0,"BRL":7900}}') IS NOT TRUE THEN
    RAISE EXCEPTION 'br_credit_conversion_failed: %', v_conv;
  END IF;

  -- Both wallets now exist. A replay must preserve every skipped credit field
  -- and cannot post a second credit or reverse an unposted one.
  FOREACH v_skipped IN ARRAY ARRAY[v_conflict_ar, v_conflict_br] LOOP
    SELECT * INTO STRICT v_wallet FROM public.patient_wallets WHERE patient_id = v_skipped.patient_id;
    v_conv := public.convert_consultation_credits_to_wallet(v_skipped.patient_id, false);
    IF (v_conv @> '{"converted_count":0, "skipped_currency_conflict":1, "after_available_count":1,
                    "converted_sum_by_currency":{"ARS":0,"BRL":0}}') IS NOT TRUE THEN
      RAISE EXCEPTION 'currency_conflict_replay_failed: %', v_conv;
    END IF;

    v_rb := public.rollback_consultation_credit_wallet_conversion(v_skipped.id);
    IF (v_rb @> '{"rolled_back":false,"code":"MIGRATION_NOT_FOUND"}') IS NOT TRUE
       OR NOT EXISTS (
         SELECT 1 FROM public.patient_consultation_credits c
         JOIN public.consultation_credit_wallet_migrations m ON m.credit_id = c.id
         WHERE c.id = v_skipped.id AND c IS NOT DISTINCT FROM v_skipped
           AND c.status = 'available' AND c.converted_to_wallet_ledger_id IS NULL
           AND m.currency = c.currency AND m.amount_minor = c.amount_minor
           AND m.wallet_ledger_id IS NULL AND m.migrated_at IS NULL
       ) THEN
      RAISE EXCEPTION 'skipped_credit_changed_or_not_audited';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.patient_wallets w
      WHERE w.id = v_wallet.id AND w IS NOT DISTINCT FROM v_wallet
    ) OR EXISTS (
      SELECT 1 FROM public.patient_wallet_ledger
      WHERE ref = 'consultation_credit_convert:' || v_skipped.id::text
    ) OR (
      SELECT count(*) FROM public.patient_wallet_ledger
      WHERE patient_id = v_skipped.patient_id AND metadata->>'source' = 'consultation_credit_migration'
    ) <> 1 THEN
      RAISE EXCEPTION 'currency_conflict_changed_wallet_or_ledger';
    END IF;
  END LOOP;

  v_rb := public.rollback_consultation_credit_wallet_conversion(v_credit_br);
  IF COALESCE((v_rb->>'rolled_back')::boolean, false) IS NOT TRUE
     OR (v_rb->>'new_available_credit_cents')::bigint <> 0 THEN
    RAISE EXCEPTION 'br_credit_rollback_failed: %', v_rb;
  END IF;

  -- 2k. Mobile appointment mixed confirmation (ARS 27.000 wallet + ARS 11.000 MP = ARS 38.000 total)
  INSERT INTO public.appointments (
    id, patient_id, doctor_id, start_time, end_time, type, status
  ) VALUES (
    v_appt_mixed, v_pat_ar, v_doc_ar, now() + interval '2 days', now() + interval '2 days 30 minutes', 'telemedicine', 'payment_pending'
  );

  v_res_1 := public.reserve_patient_wallet_for_payment(
    v_pat_ar, 'appointment', v_appt_mixed, 3800000, 'ARS', 'res-appt-mixed-' || v_suffix, 30
  );
  v_res_id := (v_res_1->>'reservation_id')::uuid;
  IF (v_res_1->>'wallet_applied_cents')::bigint <> 2700000
     OR (v_res_1->>'external_amount_cents')::bigint <> 1100000 THEN
    RAISE EXCEPTION 'appt_mixed_reserve_failed: %', v_res_1;
  END IF;

  INSERT INTO public.appointment_payments (
    appointment_id, patient_id, doctor_id, gross_amount,
    wallet_credit_cents, external_amount_cents, wallet_reservation_id,
    currency, status, provider, idempotency_key
  ) VALUES (
    v_appt_mixed, v_pat_ar, v_doc_ar, 3800000,
    2700000, 1100000, v_res_id,
    'ARS', 'pending', 'mercadopago', 'appointment_payment:' || v_appt_mixed::text
  );

  SELECT * INTO v_mobile_confirm
  FROM public.confirm_mobile_appointment_payment(
    v_appt_mixed, v_pat_ar, v_doc_ar, 1100000, 'ARS', '7766554433', now()
  );
  IF v_mobile_confirm.appointment_payment_id IS NULL OR v_mobile_confirm.already_approved IS NOT FALSE THEN
    RAISE EXCEPTION 'mobile_mixed_confirmation_failed';
  END IF;

  SELECT * INTO v_wallet FROM public.patient_wallets WHERE patient_id = v_pat_ar;
  IF v_wallet.available_credit_cents <> 0 OR v_wallet.locked_credit_cents <> 0 THEN
    RAISE EXCEPTION 'wallet_not_zeroed_after_mixed_appt_commit: avail=%, locked=%', v_wallet.available_credit_cents, v_wallet.locked_credit_cents;
  END IF;

  -- 2l. An unattended AR dispatch with a pre-existing BRL wallet must
  -- preserve the ARS payment as a legacy credit, even after a return to BR.
  PERFORM set_config('request.jwt.claims', jsonb_build_object('role','authenticated','sub',v_pat_br_uid)::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claim.sub', v_pat_br_uid::text, true);
  PERFORM public.set_my_care_country('AR', 'BR');

  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);
  INSERT INTO public.pharmacy_dispatch_requests (
    id, patient_id, requested_by_user_id, care_country, patient_phone,
    patient_name, tier_requested, cloudflare_room_id, status, currency
  ) VALUES (
    v_unattended, v_pat_br, v_pat_br_uid, 'AR', '0000000000',
    'SYNTHETIC', 'general', 'cf-unattended-' || v_suffix, 'pending_payment', 'ARS'
  );
  INSERT INTO public.pharmacy_dispatch_payments (
    id, dispatch_request_id, amount_minor, currency, provider, provider_payment_id, status, paid_at
  )
  SELECT v_unattended_payment, id, price_minor, currency, 'mercadopago', '9913380001', 'approved', now()
  FROM public.pharmacy_dispatch_requests WHERE id = v_unattended;
  UPDATE public.pharmacy_dispatch_requests SET status = 'expired' WHERE id = v_unattended;

  PERFORM set_config('request.jwt.claims', jsonb_build_object('role','authenticated','sub',v_pat_br_uid)::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claim.sub', v_pat_br_uid::text, true);
  PERFORM public.set_my_care_country('BR', 'AR');
  UPDATE public.pharmacy_dispatch_requests SET status = 'cancelled' WHERE id = v_unattended;

  IF NOT EXISTS (
    SELECT 1 FROM public.patient_consultation_credits c
    JOIN public.pharmacy_dispatch_payments p ON p.id = c.source_payment_id
    WHERE p.id = v_unattended_payment AND c.source_domain = 'pharmacy_dispatch'
      AND c.patient_id = v_pat_br AND c.status = 'available'
      AND c.currency = 'ARS' AND c.amount_minor = p.amount_minor
  ) OR EXISTS (
    SELECT 1 FROM public.patient_wallet_ledger
    WHERE ref = 'unattended_dispatch_wallet_credit:' || v_unattended_payment::text
  ) OR NOT EXISTS (
    SELECT 1 FROM public.patient_wallets
    WHERE patient_id = v_pat_br AND currency = 'BRL' AND available_credit_cents = 0
  ) THEN
    RAISE EXCEPTION 'unattended_dispatch_currency_conflict_failed';
  END IF;
END $scenarios$;

SELECT 'PASS: mixed wallet payment engine, concurrency lock, idempotent commit/release/refund, and exact credit conversion verified' AS result;
ROLLBACK;
