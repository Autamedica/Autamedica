-- Contract & behavioral test: AR/BR refund parity and verified Jordan partner
-- payout destinations in Day 7 reconciliation. Disposable local Supabase ONLY.
BEGIN;

DO $ar_refunds_and_partner_payout$
DECLARE
  v_partner uuid;
  v_platform_admin uuid := gen_random_uuid();
  v_regular_admin uuid := gen_random_uuid();
  v_req_ar uuid := gen_random_uuid();
  v_pay_ar uuid := gen_random_uuid();
  v_req_br uuid := gen_random_uuid();
  v_pay_br uuid := gen_random_uuid();
  v_comm_br uuid;
  v_batch_id uuid;
  v_mov_unconfigured uuid;
  v_mov_mismatch uuid;
  v_mov_match uuid;
  v_res jsonb;
  v_status text;
  v_sqlstate text;
BEGIN
  -- 1. ACL & RLS on partner payout destination registry
  IF NOT EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'commercial_referral_partner_payout_destinations'
      AND c.relrowsecurity IS TRUE
  ) THEN
    RAISE EXCEPTION 'partner_payout_destinations_rls_missing';
  END IF;

  IF has_table_privilege('anon', 'public.commercial_referral_partner_payout_destinations', 'SELECT')
     OR has_table_privilege('authenticated', 'public.commercial_referral_partner_payout_destinations', 'SELECT')
     OR has_table_privilege('anon', 'public.commercial_referral_partner_payout_destinations', 'INSERT')
     OR has_table_privilege('authenticated', 'public.commercial_referral_partner_payout_destinations', 'INSERT') THEN
    RAISE EXCEPTION 'partner_payout_destinations_must_remain_private';
  END IF;

  IF has_function_privilege(
       'anon',
       'public.upsert_commercial_partner_payout_destination(text,text,text,text,text,text,text,text,text,uuid)',
       'EXECUTE'
     )
     OR has_function_privilege(
       'authenticated',
       'public.upsert_commercial_partner_payout_destination(text,text,text,text,text,text,text,text,text,uuid)',
       'EXECUTE'
     ) THEN
    RAISE EXCEPTION 'partner_payout_rpc_must_be_service_role_only';
  END IF;

  -- Seed synthetic actors (rolled back at end)
  INSERT INTO auth.users (id, instance_id, aud, role, email, created_at, updated_at)
  VALUES
    (v_platform_admin, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'ci-platform-admin-' || v_platform_admin || '@example.invalid', now(), now()),
    (v_regular_admin, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'ci-regular-admin-' || v_regular_admin || '@example.invalid', now(), now());

  INSERT INTO public.profiles (user_id, role, active)
  VALUES
    (v_platform_admin, 'platform_admin', true),
    (v_regular_admin, 'admin', true)
  ON CONFLICT (user_id) DO UPDATE SET role = EXCLUDED.role, active = EXCLUDED.active;

  SELECT id INTO STRICT v_partner
  FROM public.commercial_referral_partners
  WHERE code = 'JORDAN' AND active;

  -- 2. Verify AR refund currency parity (ARS succeeds; cross-currency BRL fails closed)
  INSERT INTO public.pharmacy_dispatch_requests
    (id, patient_phone, patient_dni, patient_name, tier_requested, cloudflare_room_id, status, care_country, referral_partner_id)
  VALUES
    (v_req_ar, '+54 9 11 5555-1001', '34567891', 'SYNTHETIC AR REFUND', 'general', 'ci-ar-ref-' || v_req_ar, 'cancelled', 'AR', v_partner);

  INSERT INTO public.pharmacy_dispatch_payments
    (id, dispatch_request_id, amount_minor, currency, provider, status)
  VALUES
    (v_pay_ar, v_req_ar, 1500000, 'ARS', 'mercadopago', 'initializing');

  UPDATE public.pharmacy_dispatch_payments
  SET status = 'pending',
      provider_preference_id = 'CI-AR-PREF-' || v_pay_ar,
      checkout_url = 'https://example.invalid/ar/' || v_pay_ar
  WHERE id = v_pay_ar;

  UPDATE public.pharmacy_dispatch_payments
  SET status = 'approved', provider_payment_id = '8800001001', paid_at = now()
  WHERE id = v_pay_ar;

  BEGIN
    INSERT INTO public.pharmacy_dispatch_refunds
      (dispatch_request_id, dispatch_payment_id, provider, idempotency_key, amount_minor, currency, reason, requested_by)
    VALUES
      (v_req_ar, v_pay_ar, 'mercadopago', 'ci-ar-cross-curr-' || replace(v_pay_ar::text, '-', ''), 1500000, 'BRL', 'Cross currency rejection test', v_platform_admin);
    RAISE EXCEPTION 'Cross-currency AR/BRL refund must be rejected';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE;
    IF v_sqlstate <> '23514' THEN RAISE; END IF;
  END;

  INSERT INTO public.pharmacy_dispatch_refunds
    (dispatch_request_id, dispatch_payment_id, provider, idempotency_key, amount_minor, currency, reason, requested_by)
  VALUES
    (v_req_ar, v_pay_ar, 'mercadopago', 'ci-ar-valid-ref-' || replace(v_pay_ar::text, '-', ''), 1500000, 'ARS', 'Valid AR pre-assignment cancellation refund', v_platform_admin);

  -- 3. Non-platform_admin must be rejected from registering partner payout destinations
  BEGIN
    PERFORM public.upsert_commercial_partner_payout_destination(
      'JORDAN', 'BR', 'BRL', 'pix', 'financeiro@jordan.example', 'Jordan LTDA', '12345678000195',
      'signed_payout_mandate', 'MANDATE-CI-001', v_regular_admin
    );
    RAISE EXCEPTION 'Non-platform_admin must not register partner payout destinations';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE;
    IF v_sqlstate <> '42501' THEN RAISE; END IF;
  END;

  -- 4. Commission reconciliation transitions fail-closed -> observed (unconfigured) -> observed (mismatch) -> settled (verified match)
  INSERT INTO public.pharmacy_dispatch_requests
    (id, patient_phone, patient_cpf, patient_name, tier_requested, cloudflare_room_id, status, care_country, referral_partner_id)
  VALUES
    (v_req_br, '+55 11 98111-2233', '52998224725', 'SYNTHETIC BR COMMISSION', 'general', 'ci-br-comm-' || v_req_br, 'completed', 'BR', v_partner);

  INSERT INTO public.pharmacy_dispatch_payments
    (id, dispatch_request_id, amount_minor, currency, provider, status)
  VALUES
    (v_pay_br, v_req_br, 7900, 'BRL', 'mercadopago', 'initializing');

  UPDATE public.pharmacy_dispatch_payments
  SET status = 'pending',
      provider_preference_id = 'CI-BR-PREF-' || v_pay_br,
      checkout_url = 'https://example.invalid/br/' || v_pay_br
  WHERE id = v_pay_br;

  UPDATE public.pharmacy_dispatch_payments
  SET status = 'approved', provider_payment_id = '8800002002', paid_at = now()
  WHERE id = v_pay_br;

  SELECT id INTO STRICT v_comm_br
  FROM public.commercial_referral_commissions
  WHERE dispatch_request_id = v_req_br AND status = 'eligible';

  v_res := public.create_jordan_reconciliation_batch(
    'BR', 'bank_statement', 'bank', 'BANK', 'BR-BANK-ACC-01', 'BRL',
    repeat('a', 64), v_platform_admin, 'STMT-CI-BR-001',
    now() - interval '1 day', now(), 'private/bank/stmt-ci-br-001.csv', '{}'::jsonb
  );
  v_batch_id := (v_res->>'batch_id')::uuid;

  PERFORM public.verify_jordan_reconciliation_batch_source(
    v_batch_id, 'signed_bank_statement', 'BANK-ATTEST-CI-001', v_platform_admin
  );

  -- 4a. Before destination registration -> observed / partner_payout_destination_not_configured
  v_mov_unconfigured := (public.ingest_jordan_reconciliation_movement(
    v_batch_id, 'BANK-TX-UNCONFIG-1', 'bank_transfer', 'out', 1000, 'BRL',
    NULL, 'JORDAN-PAYOUT-1', now(), jsonb_build_object('beneficiary_reference', 'financeiro@jordan.example')
  )->>'movement_id')::uuid;

  v_res := public.allocate_jordan_reconciliation_movement(
    v_mov_unconfigured, 'commission', v_comm_br, 1000, v_platform_admin
  );
  IF (v_res->>'identity_verified')::boolean IS TRUE
     OR v_res->>'observation_code' IS DISTINCT FROM 'partner_payout_destination_not_configured' THEN
    RAISE EXCEPTION 'Unconfigured partner destination must fail closed: %', v_res;
  END IF;

  -- 4b. Register verified Pix destination as platform_admin
  v_res := public.upsert_commercial_partner_payout_destination(
    'JORDAN', 'BR', 'BRL', 'pix', 'financeiro@jordan.example', 'Jordan LTDA', '12345678000195',
    'signed_payout_mandate', 'MANDATE-CI-001', v_platform_admin
  );
  IF (v_res->>'verified')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION 'Partner payout destination upsert failed: %', v_res;
  END IF;

  -- 4c. Wrong beneficiary_reference -> observed / partner_beneficiary_reference_mismatch
  v_mov_mismatch := (public.ingest_jordan_reconciliation_movement(
    v_batch_id, 'BANK-TX-MISMATCH-1', 'bank_transfer', 'out', 1000, 'BRL',
    NULL, 'JORDAN-PAYOUT-2', now(), jsonb_build_object('beneficiary_reference', 'wrong@other.example')
  )->>'movement_id')::uuid;

  v_res := public.allocate_jordan_reconciliation_movement(
    v_mov_mismatch, 'commission', v_comm_br, 1000, v_platform_admin
  );
  IF (v_res->>'identity_verified')::boolean IS TRUE
     OR v_res->>'observation_code' IS DISTINCT FROM 'partner_beneficiary_reference_mismatch' THEN
    RAISE EXCEPTION 'Mismatched partner beneficiary must fail closed: %', v_res;
  END IF;

  -- 4d. Fresh eligible commission allocated with matching verified Pix key -> settled!
  v_req_br := gen_random_uuid();
  v_pay_br := gen_random_uuid();
  INSERT INTO public.pharmacy_dispatch_requests
    (id, patient_phone, patient_cpf, patient_name, tier_requested, cloudflare_room_id, status, care_country, referral_partner_id)
  VALUES
    (v_req_br, '+55 11 98222-3344', '39053344705', 'SYNTHETIC BR COMMISSION SETTLED', 'general', 'ci-br-comm2-' || v_req_br, 'completed', 'BR', v_partner);

  INSERT INTO public.pharmacy_dispatch_payments
    (id, dispatch_request_id, amount_minor, currency, provider, status)
  VALUES
    (v_pay_br, v_req_br, 7900, 'BRL', 'mercadopago', 'initializing');

  UPDATE public.pharmacy_dispatch_payments
  SET status = 'pending',
      provider_preference_id = 'CI-BR-PREF-' || v_pay_br,
      checkout_url = 'https://example.invalid/br/' || v_pay_br
  WHERE id = v_pay_br;

  UPDATE public.pharmacy_dispatch_payments
  SET status = 'approved', provider_payment_id = '8800002003', paid_at = now()
  WHERE id = v_pay_br;

  SELECT id INTO STRICT v_comm_br
  FROM public.commercial_referral_commissions
  WHERE dispatch_request_id = v_req_br AND status = 'eligible';

  v_mov_match := (public.ingest_jordan_reconciliation_movement(
    v_batch_id, 'BANK-TX-MATCH-1', 'bank_transfer', 'out', 1000, 'BRL',
    NULL, 'JORDAN-PAYOUT-3', now(), jsonb_build_object('beneficiary_reference', '  FINANCEIRO@JORDAN.EXAMPLE ')
  )->>'movement_id')::uuid;

  v_res := public.allocate_jordan_reconciliation_movement(
    v_mov_match, 'commission', v_comm_br, 1000, v_platform_admin
  );
  IF (v_res->>'identity_verified')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION 'Matching verified partner destination should verify identity: %', v_res;
  END IF;

  SELECT reconciliation_status INTO STRICT v_status
  FROM public.jordan_reconciliation_status
  WHERE allocation_id = (v_res->>'allocation_id')::uuid;

  IF v_status IS DISTINCT FROM 'settled' THEN
    RAISE EXCEPTION 'Expected settled status for verified Jordan commission transfer, got %', v_status;
  END IF;
END;
$ar_refunds_and_partner_payout$;

ROLLBACK;
SELECT 'PASS: AR/BR refund parity + verified Jordan partner payout destination reconciliation' AS contract_result;
