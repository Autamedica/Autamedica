BEGIN;

-- Set legacy full-refund evidence before installing the ledger trigger;
-- this does not fire the commission trigger (which is UPDATE OF status only).
UPDATE public.pharmacy_dispatch_payments
   SET provider_amount_refunded_minor=amount_minor
 WHERE status='refunded' AND provider_amount_refunded_minor=0;

CREATE OR REPLACE FUNCTION app_private.sync_pharmacy_payment_financial_ledger()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE
  v_refund_delta bigint:=0;
  v_chargeback_delta bigint:=0;
  v_fee_delta bigint:=0;
BEGIN
  IF NEW.status IN ('approved','partially_refunded','refunded','charged_back') THEN
    PERFORM app_private.post_pharmacy_dispatch_financial_event(
      'pharmacy-payment:'||NEW.id::text||':captured','payment_captured',
      NEW.dispatch_request_id,NEW.id,NEW.currency,NEW.amount_minor,
      'mercadopago_receivable','consultation_revenue',NEW.provider_payment_id,
      jsonb_build_object('provider',NEW.provider)
    );
  END IF;

  IF TG_OP='INSERT' THEN
    v_refund_delta:=NEW.provider_amount_refunded_minor;
    v_chargeback_delta:=NEW.provider_chargeback_minor;
    v_fee_delta:=COALESCE(NEW.provider_fee_minor,0);
  ELSE
    v_refund_delta:=GREATEST(0,NEW.provider_amount_refunded_minor-OLD.provider_amount_refunded_minor);
    v_chargeback_delta:=GREATEST(0,NEW.provider_chargeback_minor-OLD.provider_chargeback_minor);
    v_fee_delta:=GREATEST(0,COALESCE(NEW.provider_fee_minor,0)-COALESCE(OLD.provider_fee_minor,0));
  END IF;

  IF v_refund_delta>0 THEN
    PERFORM app_private.post_pharmacy_dispatch_financial_event(
      'pharmacy-payment:'||NEW.id::text||':refund:'||
      (NEW.provider_amount_refunded_minor-v_refund_delta)::text||':'||
      NEW.provider_amount_refunded_minor::text,
      'payment_refunded',NEW.dispatch_request_id,NEW.id,NEW.currency,v_refund_delta,
      'contra_revenue','mercadopago_receivable',NEW.provider_payment_id,
      jsonb_build_object('provider_refunded_total_minor',NEW.provider_amount_refunded_minor)
    );
  END IF;

  IF v_chargeback_delta>0 THEN
    PERFORM app_private.post_pharmacy_dispatch_financial_event(
      'pharmacy-payment:'||NEW.id::text||':chargeback:'||
      (NEW.provider_chargeback_minor-v_chargeback_delta)::text||':'||
      NEW.provider_chargeback_minor::text,
      'payment_chargeback',NEW.dispatch_request_id,NEW.id,NEW.currency,v_chargeback_delta,
      'chargeback_loss','mercadopago_receivable',NEW.provider_payment_id,
      jsonb_build_object('provider_chargeback_total_minor',NEW.provider_chargeback_minor)
    );
  END IF;

  IF v_fee_delta>0 THEN
    PERFORM app_private.post_pharmacy_dispatch_financial_event(
      'pharmacy-payment:'||NEW.id::text||':psp-fee:'||
      (COALESCE(NEW.provider_fee_minor,0)-v_fee_delta)::text||':'||
      COALESCE(NEW.provider_fee_minor,0)::text,
      'psp_fee',NEW.dispatch_request_id,NEW.id,NEW.currency,v_fee_delta,
      'psp_fee_expense','mercadopago_receivable',NEW.provider_payment_id,
      jsonb_build_object('provider_fee_total_minor',NEW.provider_fee_minor)
    );
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.sync_pharmacy_payment_financial_ledger()
  FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS trg_sync_pharmacy_payment_financial_ledger
  ON public.pharmacy_dispatch_payments;
CREATE TRIGGER trg_sync_pharmacy_payment_financial_ledger
AFTER INSERT OR UPDATE OF status,provider_amount_refunded_minor,
  provider_chargeback_minor,provider_fee_minor
ON public.pharmacy_dispatch_payments
FOR EACH ROW EXECUTE FUNCTION app_private.sync_pharmacy_payment_financial_ledger();

CREATE OR REPLACE FUNCTION app_private.sync_pharmacy_doctor_earning_ledger()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE v_amount bigint;
BEGIN
  IF COALESCE(NEW.metadata->>'source','')<>'pharmacy_dispatch'
     OR NEW.dispatch_request_id IS NULL THEN RETURN NEW; END IF;
  -- gross_amount is already stored in minor units by record_pharmacy_dispatch_doctor_earning().
  v_amount:=round(NEW.gross_amount)::bigint;
  IF v_amount<=0 OR NEW.currency NOT IN ('BRL','ARS') THEN RETURN NEW; END IF;

  IF TG_OP='INSERT' THEN
    PERFORM app_private.post_pharmacy_dispatch_financial_event(
      'pharmacy-doctor-earning:'||NEW.id::text||':accrued',
      'doctor_fee_accrued',NEW.dispatch_request_id,NULL,NEW.currency,v_amount,
      'clinical_service_cost','doctor_payable',NULL,
      jsonb_build_object('doctor_earning_id',NEW.id,'doctor_id',NEW.doctor_id)
    );
  END IF;
  IF NEW.status='paid' AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
    PERFORM app_private.post_pharmacy_dispatch_financial_event(
      'pharmacy-doctor-earning:'||NEW.id::text||':paid',
      'doctor_fee_paid',NEW.dispatch_request_id,NULL,NEW.currency,v_amount,
      'doctor_payable','payout_clearing',NULL,
      jsonb_build_object('doctor_earning_id',NEW.id,'doctor_id',NEW.doctor_id)
    );
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.sync_pharmacy_doctor_earning_ledger()
  FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS trg_sync_pharmacy_doctor_earning_ledger ON public.doctor_earnings;
CREATE TRIGGER trg_sync_pharmacy_doctor_earning_ledger
AFTER INSERT OR UPDATE OF status ON public.doctor_earnings
FOR EACH ROW EXECUTE FUNCTION app_private.sync_pharmacy_doctor_earning_ledger();

CREATE OR REPLACE FUNCTION app_private.sync_pharmacy_partner_commission_ledger()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
BEGIN
  IF NEW.status IN ('eligible','paid')
     AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
    PERFORM app_private.post_pharmacy_dispatch_financial_event(
      'pharmacy-partner-commission:'||NEW.id::text||':accrued',
      'partner_commission_accrued',NEW.dispatch_request_id,NEW.dispatch_payment_id,
      NEW.currency,NEW.amount_minor,'partner_commission_expense','partner_payable',
      NULL,jsonb_build_object('commission_id',NEW.id,'partner_id',NEW.referral_partner_id)
    );
  END IF;
  IF NEW.status='paid' AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
    PERFORM app_private.post_pharmacy_dispatch_financial_event(
      'pharmacy-partner-commission:'||NEW.id::text||':paid',
      'partner_commission_paid',NEW.dispatch_request_id,NEW.dispatch_payment_id,
      NEW.currency,NEW.amount_minor,'partner_payable','payout_clearing',
      NULL,jsonb_build_object('commission_id',NEW.id,'partner_id',NEW.referral_partner_id)
    );
  ELSIF NEW.status='reversed' AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
    IF TG_OP='UPDATE' AND OLD.status='paid' THEN
      PERFORM app_private.post_pharmacy_dispatch_financial_event(
        'pharmacy-partner-commission:'||NEW.id::text||':recovery',
        'partner_commission_recovery',NEW.dispatch_request_id,NEW.dispatch_payment_id,
        NEW.currency,NEW.amount_minor,'partner_recovery_receivable','partner_recovery_income',
        NULL,jsonb_build_object('commission_id',NEW.id,'partner_id',NEW.referral_partner_id)
      );
    ELSE
      PERFORM app_private.post_pharmacy_dispatch_financial_event(
        'pharmacy-partner-commission:'||NEW.id::text||':reversed',
        'partner_commission_reversed',NEW.dispatch_request_id,NEW.dispatch_payment_id,
        NEW.currency,NEW.amount_minor,'partner_payable','partner_commission_expense',
        NULL,jsonb_build_object('commission_id',NEW.id,'partner_id',NEW.referral_partner_id)
      );
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.sync_pharmacy_partner_commission_ledger()
  FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS trg_sync_pharmacy_partner_commission_ledger
  ON public.commercial_referral_commissions;
CREATE TRIGGER trg_sync_pharmacy_partner_commission_ledger
AFTER INSERT OR UPDATE OF status ON public.commercial_referral_commissions
FOR EACH ROW EXECUTE FUNCTION app_private.sync_pharmacy_partner_commission_ledger();

-- Idempotent backfill. Re-running a source row cannot duplicate its event key.
DO $backfill$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT id,dispatch_request_id,amount_minor,currency,provider_payment_id,status,
           provider_amount_refunded_minor,provider_chargeback_minor,provider_fee_minor
    FROM public.pharmacy_dispatch_payments
    WHERE status IN ('approved','partially_refunded','refunded','charged_back')
  LOOP
    PERFORM app_private.post_pharmacy_dispatch_financial_event(
      'pharmacy-payment:'||r.id::text||':captured','payment_captured',
      r.dispatch_request_id,r.id,r.currency,r.amount_minor,
      'mercadopago_receivable','consultation_revenue',r.provider_payment_id,
      jsonb_build_object('backfill',true)
    );
    IF r.provider_amount_refunded_minor>0 THEN
      PERFORM app_private.post_pharmacy_dispatch_financial_event(
        'pharmacy-payment:'||r.id::text||':refund:backfill',
        'payment_refunded',r.dispatch_request_id,r.id,r.currency,
        r.provider_amount_refunded_minor,'contra_revenue','mercadopago_receivable',
        r.provider_payment_id,jsonb_build_object('backfill',true)
      );
    END IF;
    IF r.provider_chargeback_minor>0 THEN
      PERFORM app_private.post_pharmacy_dispatch_financial_event(
        'pharmacy-payment:'||r.id::text||':chargeback:backfill',
        'payment_chargeback',r.dispatch_request_id,r.id,r.currency,
        r.provider_chargeback_minor,'chargeback_loss','mercadopago_receivable',
        r.provider_payment_id,jsonb_build_object('backfill',true)
      );
    END IF;
    IF r.provider_fee_minor>0 THEN
      PERFORM app_private.post_pharmacy_dispatch_financial_event(
        'pharmacy-payment:'||r.id::text||':psp-fee:backfill',
        'psp_fee',r.dispatch_request_id,r.id,r.currency,r.provider_fee_minor,
        'psp_fee_expense','mercadopago_receivable',r.provider_payment_id,
        jsonb_build_object('backfill',true)
      );
    END IF;
  END LOOP;

  FOR r IN
    SELECT id,dispatch_request_id,gross_amount,currency,doctor_id,status
    FROM public.doctor_earnings
    WHERE dispatch_request_id IS NOT NULL
      AND COALESCE(metadata->>'source','')='pharmacy_dispatch'
  LOOP
    PERFORM app_private.post_pharmacy_dispatch_financial_event(
      'pharmacy-doctor-earning:'||r.id::text||':accrued','doctor_fee_accrued',
      r.dispatch_request_id,NULL,r.currency,round(r.gross_amount)::bigint,
      'clinical_service_cost','doctor_payable',NULL,
      jsonb_build_object('backfill',true,'doctor_earning_id',r.id,'doctor_id',r.doctor_id)
    );
    IF r.status='paid' THEN
      PERFORM app_private.post_pharmacy_dispatch_financial_event(
        'pharmacy-doctor-earning:'||r.id::text||':paid','doctor_fee_paid',
        r.dispatch_request_id,NULL,r.currency,round(r.gross_amount)::bigint,
        'doctor_payable','payout_clearing',NULL,
        jsonb_build_object('backfill',true,'doctor_earning_id',r.id,'doctor_id',r.doctor_id)
      );
    END IF;
  END LOOP;

  FOR r IN
    SELECT id,dispatch_request_id,dispatch_payment_id,currency,amount_minor,
           referral_partner_id,status,paid_at,payment_reference
    FROM public.commercial_referral_commissions
  LOOP
    IF r.status IN ('eligible','paid','reversed') THEN
      PERFORM app_private.post_pharmacy_dispatch_financial_event(
        'pharmacy-partner-commission:'||r.id::text||':accrued',
        'partner_commission_accrued',r.dispatch_request_id,r.dispatch_payment_id,
        r.currency,r.amount_minor,'partner_commission_expense','partner_payable',
        NULL,jsonb_build_object('backfill',true,'commission_id',r.id,'partner_id',r.referral_partner_id)
      );
    END IF;
    IF r.status='paid' THEN
      PERFORM app_private.post_pharmacy_dispatch_financial_event(
        'pharmacy-partner-commission:'||r.id::text||':paid',
        'partner_commission_paid',r.dispatch_request_id,r.dispatch_payment_id,
        r.currency,r.amount_minor,'partner_payable','payout_clearing',
        r.payment_reference,jsonb_build_object('backfill',true,'commission_id',r.id)
      );
    ELSIF r.status='reversed' AND r.paid_at IS NOT NULL THEN
      PERFORM app_private.post_pharmacy_dispatch_financial_event(
        'pharmacy-partner-commission:'||r.id::text||':recovery',
        'partner_commission_recovery',r.dispatch_request_id,r.dispatch_payment_id,
        r.currency,r.amount_minor,'partner_recovery_receivable','partner_recovery_income',
        r.payment_reference,jsonb_build_object('backfill',true,'commission_id',r.id)
      );
    ELSIF r.status='reversed' THEN
      PERFORM app_private.post_pharmacy_dispatch_financial_event(
        'pharmacy-partner-commission:'||r.id::text||':reversed',
        'partner_commission_reversed',r.dispatch_request_id,r.dispatch_payment_id,
        r.currency,r.amount_minor,'partner_payable','partner_commission_expense',
        NULL,jsonb_build_object('backfill',true,'commission_id',r.id)
      );
    END IF;
  END LOOP;
END;
$backfill$;

COMMENT ON TABLE public.pharmacy_dispatch_financial_events IS
  'Idempotent append-only financial event journal for pharmacy dispatch.';
COMMENT ON TABLE public.pharmacy_dispatch_financial_entries IS
  'Balanced debit/credit postings in currency minor units; local paid status is not bank-settlement proof.';

COMMIT;
