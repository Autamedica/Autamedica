BEGIN;
DO $ledger$
DECLARE
  v_commission text := lower(pg_get_functiondef('public.sync_pharmacy_referral_commission()'::regprocedure));
  v_query text;
  v_start integer;
  v_end integer;
BEGIN
  IF app_private.normalize_pharmacy_dispatch_phone('BR','+55 (11) 99999-0000') <> '11999990000'
     OR app_private.normalize_pharmacy_dispatch_phone('AR','+54 11 5555-9999') <> '1155559999' THEN
    RAISE EXCEPTION 'Country-aware phone normalization contract failed';
  END IF;
  IF app_private.normalize_pharmacy_dispatch_document('BR','529.982.247-25') <> '52998224725'
     OR app_private.normalize_pharmacy_dispatch_document('BR','1234567890') IS NOT NULL
     OR app_private.normalize_pharmacy_dispatch_document('AR','12.345.678') <> '12345678'
     OR app_private.normalize_pharmacy_dispatch_document('AR','12345678901') IS NOT NULL THEN
    RAISE EXCEPTION 'Country-specific CPF/DNI normalization contract failed';
  END IF;

  IF position('new.provider_payment_id is not null' IN v_commission)=0 THEN
    RAISE EXCEPTION 'Referral commission must require an explicit non-null PSP payment ID or audited manual override';
  END IF;

  IF position('v_phone is null or v_document is null' IN v_commission)=0
     OR position('normalize_pharmacy_dispatch_phone' IN v_commission)=0
     OR position('normalize_pharmacy_dispatch_document' IN v_commission)=0 THEN
    RAISE EXCEPTION 'Referral commission must require both normalized identity fields';
  END IF;

  v_start := position('select exists (' IN v_commission);
  v_end := position('into v_prior_paid' IN v_commission);
  IF v_start=0 OR v_end<=v_start THEN
    RAISE EXCEPTION 'Composite first-acquisition query not found';
  END IF;
  v_query := substring(v_commission FROM v_start FOR v_end-v_start);
  IF position('normalize_pharmacy_dispatch_phone' IN v_query)=0
     OR position('normalize_pharmacy_dispatch_document' IN v_query)=0
     OR position(' or ' IN v_query)>0
     OR position('pr.referral_partner_id' IN v_query)>0 THEN
    RAISE EXCEPTION 'First-acquisition dedup must compare the complete document AND phone pair';
  END IF;

  IF to_regclass('public.pharmacy_dispatch_financial_events') IS NULL
     OR to_regclass('public.pharmacy_dispatch_financial_entries') IS NULL THEN
    RAISE EXCEPTION 'Double-entry pharmacy financial ledger tables are missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='public.pharmacy_dispatch_payments'::regclass
      AND tgname='trg_sync_pharmacy_payment_financial_ledger' AND NOT tgisinternal
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='public.doctor_earnings'::regclass
      AND tgname='trg_sync_pharmacy_doctor_earning_ledger' AND NOT tgisinternal
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='public.commercial_referral_commissions'::regclass
      AND tgname='trg_sync_pharmacy_partner_commission_ledger' AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'One or more financial ledger source triggers are missing';
  END IF;

  IF has_table_privilege('anon','public.pharmacy_dispatch_financial_events','SELECT')
     OR has_table_privilege('authenticated','public.pharmacy_dispatch_financial_events','SELECT')
     OR has_table_privilege('anon','public.pharmacy_dispatch_financial_entries','SELECT')
     OR has_table_privilege('authenticated','public.pharmacy_dispatch_financial_entries','SELECT') THEN
    RAISE EXCEPTION 'Financial ledger must not be exposed to client roles';
  END IF;

  IF EXISTS (
    SELECT e.id
    FROM public.pharmacy_dispatch_financial_events e
    LEFT JOIN public.pharmacy_dispatch_financial_entries l ON l.event_id=e.id
    GROUP BY e.id
    HAVING count(l.id)<>2
       OR COALESCE(sum(l.debit_minor),0)<>COALESCE(sum(l.credit_minor),0)
  ) THEN
    RAISE EXCEPTION 'Existing financial journal contains an unbalanced event';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.pharmacy_dispatch_payments'::regclass
      AND conname='pharmacy_dispatch_payments_status_check'
      AND pg_get_constraintdef(oid) LIKE '%partially_refunded%'
      AND pg_get_constraintdef(oid) LIKE '%charged_back%'
  ) THEN
    RAISE EXCEPTION 'Partial refund and chargeback financial states are not supported locally';
  END IF;
END;
$ledger$;
ROLLBACK;
