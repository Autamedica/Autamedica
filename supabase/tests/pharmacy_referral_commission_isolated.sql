-- Disposable local Supabase only. No real patients, payments or partner payouts.
-- Proves first Jordan acquisition by normalized country + document + phone composite identity.
BEGIN;
DO $guard$
BEGIN
  IF current_setting('autamedica.isolated_test',true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'pharmacy referral smoke only runs in isolated_test';
  END IF;
END $guard$;

DO $test$
DECLARE
  partner uuid;
  dispatch_first uuid := '00000000-0000-4000-8000-00000000b101';
  dispatch_phone_repeat uuid := '00000000-0000-4000-8000-00000000b102';
  dispatch_cpf_repeat uuid := '00000000-0000-4000-8000-00000000b103';
  dispatch_direct uuid := '00000000-0000-4000-8000-00000000b104';
  dispatch_ar uuid := '00000000-0000-4000-8000-00000000b105';
  dispatch_ar_repeat uuid := '00000000-0000-4000-8000-00000000b106';
  dispatch_ar_direct uuid := '00000000-0000-4000-8000-00000000b107';
  dispatch_manual uuid := '00000000-0000-4000-8000-00000000b108';
  payment_first uuid := '00000000-0000-4000-8000-00000000b201';
  payment_phone_repeat uuid := '00000000-0000-4000-8000-00000000b202';
  payment_cpf_repeat uuid := '00000000-0000-4000-8000-00000000b203';
  payment_direct uuid := '00000000-0000-4000-8000-00000000b204';
  payment_ar uuid := '00000000-0000-4000-8000-00000000b205';
  payment_ar_repeat uuid := '00000000-0000-4000-8000-00000000b206';
  payment_ar_direct uuid := '00000000-0000-4000-8000-00000000b207';
  payment_manual uuid := '00000000-0000-4000-8000-00000000b208';
  err text;
BEGIN
  SELECT id INTO STRICT partner FROM public.commercial_referral_partners
  WHERE code='JORDAN' AND active;

  IF has_table_privilege('anon','public.commercial_referral_commissions','SELECT')
     OR has_table_privilege('authenticated','public.commercial_referral_commissions','SELECT')
     OR has_table_privilege('anon','public.pharmacy_dispatch_payments','INSERT')
  THEN RAISE EXCEPTION 'commercial ledgers exposed to client roles'; END IF;

  INSERT INTO public.pharmacy_dispatch_requests
    (id,patient_phone,patient_cpf,patient_name,tier_requested,
     cloudflare_room_id,status,care_country,referral_partner_id)
  VALUES
    (dispatch_first, '+55 (11) 1111-1111','12345678909','SYNTHETIC ONLY','general',
     'cf-room-referral-test-first','searching','BR',partner),
    (dispatch_phone_repeat, '551111111111','98765432100','SYNTHETIC ONLY','general',
     'cf-room-referral-test-phone-repeat','searching','BR',partner),
    (dispatch_cpf_repeat, '+55 (11) 2222-2222','123.456.789-09','SYNTHETIC ONLY','general',
     'cf-room-referral-test-cpf-repeat','searching','BR',partner),
    (dispatch_direct, '+55 (11) 3333-3333','32165498700','SYNTHETIC ONLY','general',
     'cf-room-referral-test-direct','searching','BR',NULL),
    (dispatch_manual, '+55 (11) 4444-4444','98765432100','SYNTHETIC AUDITED MANUAL','general',
     'cf-room-referral-test-manual','searching','BR',partner);

  INSERT INTO public.pharmacy_dispatch_payments
    (id,dispatch_request_id,amount_minor,currency,status)
  VALUES
    (payment_first,dispatch_first,7900,'BRL','initializing'),
    (payment_manual,dispatch_manual,7900,'BRL','initializing');

  IF EXISTS (SELECT 1 FROM public.commercial_referral_commissions WHERE dispatch_request_id=dispatch_first)
  THEN RAISE EXCEPTION 'unpaid pharmacy request created commission'; END IF;

  UPDATE public.pharmacy_dispatch_payments SET
    status='pending',provider_preference_id='TEST-CHECKOUT-FIRST',
    checkout_url='https://example.invalid/test/checkout-first'
  WHERE id=payment_first;
  IF EXISTS (SELECT 1 FROM public.commercial_referral_commissions WHERE dispatch_request_id=dispatch_first)
  THEN RAISE EXCEPTION 'pending payment created commission'; END IF;

  UPDATE public.pharmacy_dispatch_payments SET
    status='approved',provider_payment_id='111111111111',paid_at=now()
  WHERE id=payment_first;
  IF (SELECT count(*) FROM public.commercial_referral_commissions
      WHERE dispatch_request_id=dispatch_first AND status='eligible' AND amount_minor=1000)<>1
  THEN RAISE EXCEPTION 'first Jordan paid contact did not create exactly one R$10 commission'; END IF;

  INSERT INTO public.pharmacy_dispatch_payments
    (id,dispatch_request_id,amount_minor,currency,status,provider_payment_id,paid_at)
  VALUES (payment_phone_repeat,dispatch_phone_repeat,7900,'BRL','approved','222222222222',now());
  IF (SELECT count(*) FROM public.commercial_referral_commissions
      WHERE dispatch_request_id=dispatch_phone_repeat AND amount_minor=1000
        AND currency='BRL' AND status='eligible')<>1
  THEN RAISE EXCEPTION 'phone-only match with a different CPF must remain a distinct first acquisition'; END IF;

  INSERT INTO public.pharmacy_dispatch_payments
    (id,dispatch_request_id,amount_minor,currency,status,provider_payment_id,paid_at)
  VALUES (payment_cpf_repeat,dispatch_cpf_repeat,7900,'BRL','approved','333333333333',now());
  IF (SELECT count(*) FROM public.commercial_referral_commissions
      WHERE dispatch_request_id=dispatch_cpf_repeat AND amount_minor=1000
        AND currency='BRL' AND status='eligible')<>1
  THEN RAISE EXCEPTION 'CPF-only match with a different phone must remain a distinct first acquisition'; END IF;

  -- Direct BR payment is still R$79 but never creates a Jordan commission.
  INSERT INTO public.pharmacy_dispatch_payments
    (id,dispatch_request_id,amount_minor,currency,status,provider_payment_id,paid_at)
  VALUES (payment_direct,dispatch_direct,7900,'BRL','approved','444444444444',now());
  IF EXISTS (SELECT 1 FROM public.commercial_referral_commissions WHERE dispatch_request_id=dispatch_direct)
  THEN RAISE EXCEPTION 'unattributed consultation was credited to Jordan'; END IF;

  -- An audited manual override is set while payment is initializing;
  -- replacing the PSP identity after approval remains forbidden.
  UPDATE public.pharmacy_dispatch_payments SET
    provider_payment_id='MANUAL_OVERRIDE_00000000-0000-4000-8000-00000000a001',
    metadata=jsonb_build_object(
      'manual_override_by','00000000-0000-4000-8000-00000000a002',
      'manual_override_at',now(),
      'manual_override_reason','Synthetic payment approval fallback',
      'manual_override_evidence_reference','CI-MANUAL-OVERRIDE-01'
    )
  WHERE id=payment_manual;
  UPDATE public.pharmacy_dispatch_payments SET status='approved',paid_at=now()
  WHERE id=payment_manual;
  IF NOT EXISTS (
    SELECT 1 FROM public.pharmacy_dispatch_payments
    WHERE id=payment_manual AND provider_payment_id LIKE 'MANUAL_OVERRIDE_%'
      AND metadata->>'manual_override_by' IS NOT NULL
  ) OR NOT EXISTS (
    SELECT 1 FROM public.commercial_referral_commissions
    WHERE dispatch_request_id=dispatch_manual AND amount_minor=1000
      AND currency='BRL' AND status='eligible'
  ) THEN RAISE EXCEPTION 'audited MANUAL_OVERRIDE was not accepted before approval'; END IF;

  -- A repeated webhook cannot duplicate the first commission.
  UPDATE public.pharmacy_dispatch_payments SET status='approved' WHERE id=payment_first;
  IF (SELECT count(*) FROM public.commercial_referral_commissions WHERE dispatch_request_id=dispatch_first)<>1
  THEN RAISE EXCEPTION 'duplicate commercial commission'; END IF;

  UPDATE public.commercial_referral_commissions
  SET status='paid', payment_reference='CI-TRANSFER-REF', paid_at=now()
  WHERE dispatch_request_id=dispatch_first AND status='eligible';
  UPDATE public.pharmacy_dispatch_payments
  SET status='refunded',paid_at=NULL,provider_amount_refunded_minor=7900
  WHERE id=payment_first;
  IF (SELECT status FROM public.commercial_referral_commissions WHERE dispatch_request_id=dispatch_first)<>'reversed'
  THEN RAISE EXCEPTION 'refund failed to reverse commission'; END IF;

  BEGIN
    UPDATE public.pharmacy_dispatch_payments SET status='approved',paid_at=now() WHERE id=payment_first;
    RAISE EXCEPTION 'refunded payment was reopened';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS err=MESSAGE_TEXT;
    IF err='refunded payment was reopened' THEN RAISE; END IF;
    IF err<>'pharmacy_financial_terminal_state' THEN
      RAISE EXCEPTION 'unexpected refund guard: %',err;
    END IF;
  END;

  -- First AR Jordan acquisition uses the ARS tariff and earns ARS 2.000.
  INSERT INTO public.pharmacy_dispatch_requests
    (id,patient_phone,patient_dni,patient_name,tier_requested,
     cloudflare_room_id,status,care_country,referral_partner_id)
  VALUES (dispatch_ar,'54911000000','38123456','SYNTHETIC ONLY','general',
          'cf-room-referral-test-ar','searching','AR',partner);
  IF NOT EXISTS (
    SELECT 1 FROM public.pharmacy_dispatch_requests
    WHERE id=dispatch_ar AND currency='ARS' AND price_minor=3800000
      AND doctor_fee_minor=1500000 AND price_brl IS NULL
  ) THEN RAISE EXCEPTION 'Argentina quote must use the ARS tariff'; END IF;
  INSERT INTO public.pharmacy_dispatch_payments
    (id,dispatch_request_id,amount_minor,currency,status,provider_payment_id,paid_at)
  VALUES (payment_ar,dispatch_ar,3800000,'ARS','approved','555555555555',now());
  IF NOT EXISTS (
    SELECT 1 FROM public.commercial_referral_commissions
    WHERE dispatch_request_id=dispatch_ar AND amount_minor=200000
      AND currency='ARS' AND status='eligible'
  ) THEN RAISE EXCEPTION 'First AR Jordan acquisition did not create exactly one ARS 2.000 commission'; END IF;

  -- Same AR phone with a different DNI is a distinct composite identity and earns its first commission.
  INSERT INTO public.pharmacy_dispatch_requests
    (id,patient_phone,patient_dni,patient_name,tier_requested,
     cloudflare_room_id,status,care_country,referral_partner_id)
  VALUES (dispatch_ar_repeat,'54911000000','38123457','SYNTHETIC ONLY','general',
          'cf-room-referral-test-ar-repeat','searching','AR',partner);
  INSERT INTO public.pharmacy_dispatch_payments
    (id,dispatch_request_id,amount_minor,currency,status,provider_payment_id,paid_at)
  VALUES (payment_ar_repeat,dispatch_ar_repeat,3800000,'ARS','approved','666666666666',now());
  IF NOT EXISTS (
    SELECT 1 FROM public.commercial_referral_commissions
    WHERE dispatch_request_id=dispatch_ar_repeat AND amount_minor=200000
      AND currency='ARS' AND status='eligible'
  ) THEN RAISE EXCEPTION 'same AR phone with a different DNI must remain a distinct first acquisition'; END IF;

  -- A direct Argentina pharmacy payment never earns a Jordan commission.
  INSERT INTO public.pharmacy_dispatch_requests
    (id,patient_phone,patient_dni,patient_name,tier_requested,
     cloudflare_room_id,status,care_country,referral_partner_id)
  VALUES (dispatch_ar_direct,'54911000001','38123458','SYNTHETIC ONLY','general',
          'cf-room-referral-test-ar-direct','searching','AR',NULL);
  INSERT INTO public.pharmacy_dispatch_payments
    (id,dispatch_request_id,amount_minor,currency,status,provider_payment_id,paid_at)
  VALUES (payment_ar_direct,dispatch_ar_direct,3800000,'ARS','approved','777777777777',now());
  IF EXISTS (SELECT 1 FROM public.commercial_referral_commissions WHERE dispatch_request_id=dispatch_ar_direct)
  THEN RAISE EXCEPTION 'unattributed AR consultation was credited to Jordan'; END IF;
END $test$;
ROLLBACK;
SELECT 'PASS: composite identity by country+document+phone; partial-field matches distinct; direct consultations excluded; manual override audited; refunds reverse commission' AS smoke_result;
