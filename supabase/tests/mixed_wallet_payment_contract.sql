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
     OR has_function_privilege('authenticated', 'public.convert_consultation_credits_to_wallet(uuid,boolean)', 'EXECUTE') THEN
    RAISE EXCEPTION 'mixed_wallet_rpc_exposed_to_client';
  END IF;
END $acl$;

-- ---------------------------------------------------------------------------
-- 1b. Issue #1339 contract: credit conversion with currency conflict
--     (existing ARS wallet + BRL credit, and existing BRL wallet + ARS credit)
--     must skip without raising 42501 billing_currency_conflict, preserve the
--     conflicting credit as available/intact, and keep guard_new_wallet_market active.
-- ---------------------------------------------------------------------------
DO $currency_conflict_conversion$
DECLARE
  v_suffix text := replace(gen_random_uuid()::text, '-', '');
  v_pat_ars_uid uuid := gen_random_uuid();
  v_pat_brl_uid uuid := gen_random_uuid();
  v_pat_guard_uid uuid := gen_random_uuid();
  v_pat_ars uuid := gen_random_uuid();
  v_pat_brl uuid := gen_random_uuid();
  v_pat_guard uuid := gen_random_uuid();
  v_credit_brl_on_ars uuid := gen_random_uuid();
  v_credit_ars_on_brl uuid := gen_random_uuid();
  v_credit_ars_matching uuid := gen_random_uuid();
  v_credit_brl_no_wallet uuid := gen_random_uuid();
  v_wallet public.patient_wallets%ROWTYPE;
  v_credit public.patient_consultation_credits%ROWTYPE;
  v_conv_ars jsonb;
  v_conv_brl jsonb;
  v_conv_all jsonb;
  v_conv_guard jsonb;
  v_ledger_before_ars integer;
  v_ledger_after_ars integer;
  v_ledger_before_brl integer;
  v_ledger_after_brl integer;
  v_guard_rejected boolean := false;
BEGIN
  -- guard_new_wallet_market must remain active and unweakened
  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger t
    WHERE t.tgrelid = 'public.patient_wallets'::regclass
      AND t.tgname = 'trg_new_wallet_market'
      AND t.tgenabled <> 'D'
  ) THEN
    RAISE EXCEPTION 'trg_new_wallet_market_missing_or_disabled';
  END IF;

  INSERT INTO auth.users (id, email) VALUES
    (v_pat_ars_uid, 'conv-conflict-ars-' || v_suffix || '@synthetic.invalid'),
    (v_pat_brl_uid, 'conv-conflict-brl-' || v_suffix || '@synthetic.invalid'),
    (v_pat_guard_uid, 'conv-conflict-guard-' || v_suffix || '@synthetic.invalid');

  UPDATE public.profiles
     SET role = 'patient', active = true
   WHERE user_id IN (v_pat_ars_uid, v_pat_brl_uid, v_pat_guard_uid);

  INSERT INTO public.patients (id, user_id, care_country, dni, active)
  VALUES (v_pat_ars, v_pat_ars_uid, 'AR', '30111223', true)
  ON CONFLICT (user_id) DO UPDATE
    SET care_country = EXCLUDED.care_country,
        dni = EXCLUDED.dni,
        active = true
  RETURNING id INTO v_pat_ars;

  INSERT INTO public.patients (id, user_id, care_country, cpf, active)
  VALUES (v_pat_brl, v_pat_brl_uid, 'BR', '11144477735', true)
  ON CONFLICT (user_id) DO UPDATE
    SET care_country = EXCLUDED.care_country,
        cpf = EXCLUDED.cpf,
        active = true
  RETURNING id INTO v_pat_brl;

  INSERT INTO public.patients (id, user_id, care_country, dni, active)
  VALUES (v_pat_guard, v_pat_guard_uid, 'AR', '30111224', true)
  ON CONFLICT (user_id) DO UPDATE
    SET care_country = EXCLUDED.care_country,
        dni = EXCLUDED.dni,
        active = true
  RETURNING id INTO v_pat_guard;

  -- Direct mismatched INSERT into patient_wallets must still fail with 42501 billing_currency_conflict
  BEGIN
    INSERT INTO public.patient_wallets (patient_id, currency)
    VALUES (v_pat_guard, 'BRL');
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM LIKE '%billing_currency_conflict%' THEN
      v_guard_rejected := true;
    END IF;
  END;
  IF NOT v_guard_rejected THEN
    RAISE EXCEPTION 'guard_new_wallet_market_did_not_reject_mismatched_insert';
  END IF;

  -- Seed existing ARS wallet (1500000 ARS) and existing BRL wallet (4200 BRL)
  PERFORM public.grant_patient_wallet_credit(
    v_pat_ars, 1500000, 'Saldo inicial ARS conflicto', NULL, NULL, 'currency_conflict_init_ars:' || v_suffix, NULL
  );
  PERFORM public.grant_patient_wallet_credit(
    v_pat_brl, 4200, 'Saldo inicial BRL conflicto', NULL, NULL, 'currency_conflict_init_brl:' || v_suffix, NULL
  );

  -- Case A: Existing ARS wallet + available BRL credit
  INSERT INTO public.patient_consultation_credits (
    id, patient_id, care_country, currency, amount_minor,
    source_domain, source_payment_id, status
  ) VALUES (
    v_credit_brl_on_ars, v_pat_ars, 'BR', 'BRL', 7900,
    'pharmacy_dispatch', gen_random_uuid(), 'available'
  );

  SELECT count(*) INTO v_ledger_before_ars
  FROM public.patient_wallet_ledger
  WHERE patient_id = v_pat_ars;

  v_conv_ars := public.convert_consultation_credits_to_wallet(v_pat_ars, false);

  IF (v_conv_ars->>'converted_count')::integer <> 0
     OR (v_conv_ars->>'skipped_currency_conflict')::integer <> 1
     OR (v_conv_ars->>'after_available_count')::integer <> 1
     OR COALESCE((v_conv_ars->>'exact_conservation_ars')::boolean, false) IS NOT TRUE
     OR COALESCE((v_conv_ars->>'exact_conservation_brl')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'ars_wallet_brl_credit_conversion_result_invalid: %', v_conv_ars;
  END IF;

  SELECT * INTO v_credit
  FROM public.patient_consultation_credits
  WHERE id = v_credit_brl_on_ars;

  IF v_credit.status IS DISTINCT FROM 'available'
     OR v_credit.currency IS DISTINCT FROM 'BRL'
     OR v_credit.care_country IS DISTINCT FROM 'BR'
     OR v_credit.amount_minor <> 7900
     OR v_credit.converted_to_wallet_ledger_id IS NOT NULL THEN
    RAISE EXCEPTION 'ars_wallet_brl_credit_mutated: status=%, currency=%, amount=%, ledger=%',
      v_credit.status, v_credit.currency, v_credit.amount_minor, v_credit.converted_to_wallet_ledger_id;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.consultation_credit_wallet_migrations
    WHERE credit_id = v_credit_brl_on_ars
  ) THEN
    RAISE EXCEPTION 'ars_wallet_brl_credit_unexpected_migration_row';
  END IF;

  SELECT * INTO v_wallet
  FROM public.patient_wallets
  WHERE patient_id = v_pat_ars;

  SELECT count(*) INTO v_ledger_after_ars
  FROM public.patient_wallet_ledger
  WHERE patient_id = v_pat_ars;

  IF v_wallet.currency IS DISTINCT FROM 'ARS'
     OR v_wallet.available_credit_cents <> 1500000
     OR v_wallet.locked_credit_cents <> 0
     OR v_ledger_after_ars <> v_ledger_before_ars THEN
    RAISE EXCEPTION 'ars_wallet_mutated_by_brl_credit: currency=%, avail=%, locked=%, ledger_before=%, ledger_after=%',
      v_wallet.currency, v_wallet.available_credit_cents, v_wallet.locked_credit_cents,
      v_ledger_before_ars, v_ledger_after_ars;
  END IF;

  -- Case B: Existing BRL wallet + available ARS credit
  INSERT INTO public.patient_consultation_credits (
    id, patient_id, care_country, currency, amount_minor,
    source_domain, source_payment_id, status
  ) VALUES (
    v_credit_ars_on_brl, v_pat_brl, 'AR', 'ARS', 3800000,
    'pharmacy_dispatch', gen_random_uuid(), 'available'
  );

  SELECT count(*) INTO v_ledger_before_brl
  FROM public.patient_wallet_ledger
  WHERE patient_id = v_pat_brl;

  v_conv_brl := public.convert_consultation_credits_to_wallet(v_pat_brl, false);

  IF (v_conv_brl->>'converted_count')::integer <> 0
     OR (v_conv_brl->>'skipped_currency_conflict')::integer <> 1
     OR (v_conv_brl->>'after_available_count')::integer <> 1
     OR COALESCE((v_conv_brl->>'exact_conservation_ars')::boolean, false) IS NOT TRUE
     OR COALESCE((v_conv_brl->>'exact_conservation_brl')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'brl_wallet_ars_credit_conversion_result_invalid: %', v_conv_brl;
  END IF;

  SELECT * INTO v_credit
  FROM public.patient_consultation_credits
  WHERE id = v_credit_ars_on_brl;

  IF v_credit.status IS DISTINCT FROM 'available'
     OR v_credit.currency IS DISTINCT FROM 'ARS'
     OR v_credit.care_country IS DISTINCT FROM 'AR'
     OR v_credit.amount_minor <> 3800000
     OR v_credit.converted_to_wallet_ledger_id IS NOT NULL THEN
    RAISE EXCEPTION 'brl_wallet_ars_credit_mutated: status=%, currency=%, amount=%, ledger=%',
      v_credit.status, v_credit.currency, v_credit.amount_minor, v_credit.converted_to_wallet_ledger_id;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.consultation_credit_wallet_migrations
    WHERE credit_id = v_credit_ars_on_brl
  ) THEN
    RAISE EXCEPTION 'brl_wallet_ars_credit_unexpected_migration_row';
  END IF;

  SELECT * INTO v_wallet
  FROM public.patient_wallets
  WHERE patient_id = v_pat_brl;

  SELECT count(*) INTO v_ledger_after_brl
  FROM public.patient_wallet_ledger
  WHERE patient_id = v_pat_brl;

  IF v_wallet.currency IS DISTINCT FROM 'BRL'
     OR v_wallet.available_credit_cents <> 4200
     OR v_wallet.locked_credit_cents <> 0
     OR v_ledger_after_brl <> v_ledger_before_brl THEN
    RAISE EXCEPTION 'brl_wallet_mutated_by_ars_credit: currency=%, avail=%, locked=%, ledger_before=%, ledger_after=%',
      v_wallet.currency, v_wallet.available_credit_cents, v_wallet.locked_credit_cents,
      v_ledger_before_brl, v_ledger_after_brl;
  END IF;

  -- Case C: Global migration run (NULL patient_id) converts matching ARS credit while
  --         skipping both conflicting credits and preserving exact balances & conservation.
  INSERT INTO public.patient_consultation_credits (
    id, patient_id, care_country, currency, amount_minor,
    source_domain, source_payment_id, status
  ) VALUES (
    v_credit_ars_matching, v_pat_ars, 'AR', 'ARS', 500000,
    'pharmacy_dispatch', gen_random_uuid(), 'available'
  );

  v_conv_all := public.convert_consultation_credits_to_wallet(NULL, false);

  IF (v_conv_all->>'converted_count')::integer <> 1
     OR (v_conv_all->>'skipped_currency_conflict')::integer <> 2
     OR (v_conv_all->>'after_available_count')::integer <> 2
     OR COALESCE((v_conv_all->>'exact_conservation_ars')::boolean, false) IS NOT TRUE
     OR COALESCE((v_conv_all->>'exact_conservation_brl')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'global_conversion_with_conflicts_invalid: %', v_conv_all;
  END IF;

  SELECT * INTO v_credit FROM public.patient_consultation_credits WHERE id = v_credit_ars_matching;
  IF v_credit.status IS DISTINCT FROM 'converted_to_wallet' OR v_credit.converted_to_wallet_ledger_id IS NULL THEN
    RAISE EXCEPTION 'matching_ars_credit_not_converted: status=%', v_credit.status;
  END IF;

  SELECT * INTO v_wallet FROM public.patient_wallets WHERE patient_id = v_pat_ars;
  IF v_wallet.currency IS DISTINCT FROM 'ARS' OR v_wallet.available_credit_cents <> 2000000 THEN
    RAISE EXCEPTION 'ars_wallet_after_matching_conversion_invalid: currency=%, avail=%',
      v_wallet.currency, v_wallet.available_credit_cents;
  END IF;

  SELECT * INTO v_credit FROM public.patient_consultation_credits WHERE id = v_credit_brl_on_ars;
  IF v_credit.status IS DISTINCT FROM 'available' OR v_credit.converted_to_wallet_ledger_id IS NOT NULL THEN
    RAISE EXCEPTION 'brl_conflict_credit_mutated_during_global_run';
  END IF;

  SELECT * INTO v_credit FROM public.patient_consultation_credits WHERE id = v_credit_ars_on_brl;
  IF v_credit.status IS DISTINCT FROM 'available' OR v_credit.converted_to_wallet_ledger_id IS NOT NULL THEN
    RAISE EXCEPTION 'ars_conflict_credit_mutated_during_global_run';
  END IF;

  SELECT * INTO v_wallet FROM public.patient_wallets WHERE patient_id = v_pat_brl;
  IF v_wallet.currency IS DISTINCT FROM 'BRL' OR v_wallet.available_credit_cents <> 4200 THEN
    RAISE EXCEPTION 'brl_wallet_mutated_during_global_run: currency=%, avail=%',
      v_wallet.currency, v_wallet.available_credit_cents;
  END IF;

  -- Case D: Patient without wallet yet whose market (AR) differs from credit (BRL)
  --         also skips cleanly without raising 42501 or creating a mismatched wallet.
  INSERT INTO public.patient_consultation_credits (
    id, patient_id, care_country, currency, amount_minor,
    source_domain, source_payment_id, status
  ) VALUES (
    v_credit_brl_no_wallet, v_pat_guard, 'BR', 'BRL', 7900,
    'pharmacy_dispatch', gen_random_uuid(), 'available'
  );

  v_conv_guard := public.convert_consultation_credits_to_wallet(v_pat_guard, false);

  IF (v_conv_guard->>'converted_count')::integer <> 0
     OR (v_conv_guard->>'skipped_currency_conflict')::integer <> 1
     OR (v_conv_guard->>'after_available_count')::integer <> 1 THEN
    RAISE EXCEPTION 'no_wallet_market_conflict_conversion_invalid: %', v_conv_guard;
  END IF;

  IF EXISTS (SELECT 1 FROM public.patient_wallets WHERE patient_id = v_pat_guard) THEN
    RAISE EXCEPTION 'unexpected_wallet_created_for_mismatched_market';
  END IF;

  SELECT * INTO v_credit FROM public.patient_consultation_credits WHERE id = v_credit_brl_no_wallet;
  IF v_credit.status IS DISTINCT FROM 'available' OR v_credit.converted_to_wallet_ledger_id IS NOT NULL THEN
    RAISE EXCEPTION 'no_wallet_conflict_credit_mutated';
  END IF;
END $currency_conflict_conversion$;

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
  IF v_wallet.available_credit_cents <> 2700000 THEN
    RAISE EXCEPTION 'expected_2700000_after_exact_credit_conversion_got_%', v_wallet.available_credit_cents;
  END IF;

  -- Full conversion + reversible rollback on BR credit
  v_conv := public.convert_consultation_credits_to_wallet(v_pat_br, false);
  IF (v_conv->>'converted_count')::integer <> 1
     OR COALESCE((v_conv->>'exact_conservation_brl')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'br_credit_conversion_failed: %', v_conv;
  END IF;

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
END $scenarios$;

SELECT 'PASS: mixed wallet payment engine, concurrency lock, idempotent commit/release/refund, and exact credit conversion verified' AS result;
ROLLBACK;
