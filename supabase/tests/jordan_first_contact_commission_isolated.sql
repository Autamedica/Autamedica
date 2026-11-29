-- Disposable local Supabase ONLY; synthetic requests and payments roll back.
BEGIN;
DO $guard$
BEGIN
  IF current_setting('autamedica.isolated_test',true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'jordan_first_contact_requires_isolated_test';
  END IF;
END $guard$;

DO $test$
DECLARE
  v_partner uuid;
  v_first uuid := gen_random_uuid();
  v_same_phone uuid := gen_random_uuid();
  v_same_document uuid := gen_random_uuid();
  v_same_pair uuid := gen_random_uuid();
  v_payment uuid := gen_random_uuid();
  v_payment_phone uuid := gen_random_uuid();
  v_payment_document uuid := gen_random_uuid();
  v_payment_pair uuid := gen_random_uuid();
  v_no_provider uuid := gen_random_uuid();
  v_payment_no_provider uuid := gen_random_uuid();
  v_sqlstate text;
BEGIN
  SELECT id INTO STRICT v_partner FROM public.commercial_referral_partners
  WHERE code='JORDAN' AND active;

  INSERT INTO public.pharmacy_dispatch_requests
    (id,patient_phone,patient_cpf,patient_name,tier_requested,cloudflare_room_id,status,care_country,referral_partner_id)
  VALUES
    (v_first,'+55 (11) 98765-4321','12345678909','SYNTHETIC FIRST','general','ci-jordan-first-'||v_first,'cancelled','BR',v_partner),
    (v_same_phone,'5511987654321','98765432100','SYNTHETIC SAME PHONE DIFFERENT CPF','general','ci-jordan-phone-'||v_same_phone,'cancelled','BR',v_partner),
    (v_same_document,'+55 (11) 99999-1111','123.456.789-09','SYNTHETIC SAME CPF DIFFERENT PHONE','general','ci-jordan-document-'||v_same_document,'cancelled','BR',v_partner),
    (v_same_pair,'+55 (11) 98765-4321','123.456.789-09','SYNTHETIC EXACT PAIR REPEAT','general','ci-jordan-pair-'||v_same_pair,'cancelled','BR',v_partner),
    (v_no_provider,'+55 (11) 98888-2222','32165498700','SYNTHETIC APPROVED WITHOUT PSP ID','general','ci-jordan-no-provider-'||v_no_provider,'cancelled','BR',v_partner);

  INSERT INTO public.pharmacy_dispatch_payments
    (id,dispatch_request_id,amount_minor,currency,provider,status)
  VALUES
    (v_payment,v_first,7900,'BRL','mercadopago','initializing'),
    (v_payment_phone,v_same_phone,7900,'BRL','mercadopago','initializing'),
    (v_payment_document,v_same_document,7900,'BRL','mercadopago','initializing'),
    (v_payment_pair,v_same_pair,7900,'BRL','mercadopago','initializing'),
    (v_payment_no_provider,v_no_provider,7900,'BRL','mercadopago','initializing');

  UPDATE public.pharmacy_dispatch_payments
  SET status='pending',
      provider_preference_id='CI-JORDAN-'||id::text,
      checkout_url='https://example.invalid/ci/'||id::text
  WHERE id IN (v_payment,v_payment_phone,v_payment_document,v_payment_pair,v_payment_no_provider);

  UPDATE public.pharmacy_dispatch_payments
  SET status='approved',provider_payment_id='9100000001',paid_at=now()
  WHERE id=v_payment;
  UPDATE public.pharmacy_dispatch_payments
  SET status='approved',provider_payment_id='9100000002',paid_at=now()
  WHERE id=v_payment_phone;
  UPDATE public.pharmacy_dispatch_payments
  SET status='approved',provider_payment_id='9100000003',paid_at=now()
  WHERE id=v_payment_document;
  UPDATE public.pharmacy_dispatch_payments
  SET status='approved',provider_payment_id='9100000004',paid_at=now()
  WHERE id=v_payment_pair;
  -- SQL NULL must not satisfy the PSP-evidence predicate for commission accrual.
  BEGIN
    UPDATE public.pharmacy_dispatch_payments
    SET status='approved',paid_at=now()
    WHERE id=v_payment_no_provider;
    RAISE EXCEPTION 'Approved payment without a provider payment ID must be rejected';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE;
    IF v_sqlstate <> '23514' THEN RAISE; END IF;
  END;
  IF (SELECT status FROM public.pharmacy_dispatch_payments WHERE id=v_payment_no_provider) <> 'pending' THEN
    RAISE EXCEPTION 'Payment without provider proof must remain pending';
  END IF;
  IF EXISTS (SELECT 1 FROM public.commercial_referral_commissions WHERE dispatch_request_id=v_no_provider) THEN
    RAISE EXCEPTION 'Payment without provider proof must not accrue a referral commission';
  END IF;

  IF (SELECT count(*) FROM public.commercial_referral_commissions
      WHERE dispatch_request_id=v_first AND amount_minor=1000 AND status='eligible')<>1 THEN
    RAISE EXCEPTION 'First Jordan composite identity must receive exactly R$10';
  END IF;

  IF (SELECT count(*) FROM public.commercial_referral_commissions
      WHERE dispatch_request_id IN (v_same_phone,v_same_document)
        AND amount_minor=1000 AND status='eligible')<>2 THEN
    RAISE EXCEPTION 'A phone-only or CPF-only match must not suppress a distinct composite identity';
  END IF;

  IF EXISTS (SELECT 1 FROM public.commercial_referral_commissions WHERE dispatch_request_id=v_same_pair) THEN
    RAISE EXCEPTION 'Exact country + phone + CPF repeat must receive R$0';
  END IF;

  UPDATE public.pharmacy_dispatch_payments
  SET status='refunded',paid_at=NULL,provider_amount_refunded_minor=7900
  WHERE id=v_payment;
  IF (SELECT status FROM public.commercial_referral_commissions
      WHERE dispatch_request_id=v_first)<>'reversed' THEN
    RAISE EXCEPTION 'Refund must reverse the first-acquisition commission';
  END IF;
END $test$;
ROLLBACK;
SELECT 'PASS: composite first acquisition; single-field matches distinct; exact pair repeat gets R$0; refund reverses' AS smoke_result;
