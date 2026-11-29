BEGIN;

-- Provider evidence stored in minor units. Never infer PSP fees from a tariff.
ALTER TABLE public.pharmacy_dispatch_payments
  ADD COLUMN IF NOT EXISTS provider_amount_refunded_minor bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS provider_chargeback_minor bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS provider_fee_minor bigint;

ALTER TABLE public.pharmacy_dispatch_payments
  DROP CONSTRAINT IF EXISTS pharmacy_dispatch_payments_status_check;
ALTER TABLE public.pharmacy_dispatch_payments
  ADD CONSTRAINT pharmacy_dispatch_payments_status_check
  CHECK (status IN (
    'initializing','pending','approved','partially_refunded','refunded',
    'charged_back','rejected','cancelled','failed'
  ));

ALTER TABLE public.pharmacy_dispatch_payments
  DROP CONSTRAINT IF EXISTS pharmacy_dispatch_payments_provider_amount_refunded_minor_check;
ALTER TABLE public.pharmacy_dispatch_payments
  ADD CONSTRAINT pharmacy_dispatch_payments_provider_amount_refunded_minor_check
  CHECK (provider_amount_refunded_minor >= 0
    AND provider_amount_refunded_minor <= amount_minor);

ALTER TABLE public.pharmacy_dispatch_payments
  DROP CONSTRAINT IF EXISTS pharmacy_dispatch_payments_provider_chargeback_minor_check;
ALTER TABLE public.pharmacy_dispatch_payments
  ADD CONSTRAINT pharmacy_dispatch_payments_provider_chargeback_minor_check
  CHECK (provider_chargeback_minor >= 0
    AND provider_chargeback_minor <= amount_minor);

ALTER TABLE public.pharmacy_dispatch_payments
  DROP CONSTRAINT IF EXISTS pharmacy_dispatch_payments_provider_fee_minor_check;
ALTER TABLE public.pharmacy_dispatch_payments
  ADD CONSTRAINT pharmacy_dispatch_payments_provider_fee_minor_check
  CHECK (provider_fee_minor IS NULL OR provider_fee_minor >= 0);

-- Preserve financial terminal states and prevent a PSP readback from regressing
-- an approved sale to an earlier checkout state.
CREATE OR REPLACE FUNCTION public.guard_pharmacy_dispatch_payment()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = 'pg_catalog','public'
AS $function$
BEGIN
  IF NEW.dispatch_request_id IS DISTINCT FROM OLD.dispatch_request_id
    OR NEW.currency IS DISTINCT FROM OLD.currency
    OR NEW.provider IS DISTINCT FROM OLD.provider
    OR NEW.amount_minor IS DISTINCT FROM OLD.amount_minor
    OR (OLD.provider_preference_id IS NOT NULL
        AND NEW.provider_preference_id IS DISTINCT FROM OLD.provider_preference_id)
    OR (OLD.provider_payment_id IS NOT NULL
        AND NEW.provider_payment_id IS DISTINCT FROM OLD.provider_payment_id)
  THEN
    RAISE EXCEPTION 'pharmacy_payment_identity_immutable' USING ERRCODE = '42501';
  END IF;
  IF OLD.status IN ('refunded','charged_back') AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'pharmacy_financial_terminal_state' USING ERRCODE = '42501';
  END IF;
  IF OLD.status IN ('approved','partially_refunded')
     AND NEW.status IN ('initializing','pending','failed','rejected','cancelled') THEN
    RAISE EXCEPTION 'pharmacy_approved_payment_cannot_regress' USING ERRCODE = '42501';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$function$;

-- Country-aware identity normalization. Referral qualification requires BOTH
-- normalized document and phone; a single matching attribute is not a duplicate.
CREATE OR REPLACE FUNCTION app_private.normalize_pharmacy_dispatch_phone(
  p_country text,
  p_value text
) RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $function$
  WITH raw AS (
    SELECT pg_catalog.regexp_replace(COALESCE(p_value,''),'[^0-9]','','g') AS digits
  ), normalized AS (
    SELECT CASE
      WHEN p_country IN ('BR','AR')
       AND pg_catalog.left(digits,2)=CASE WHEN p_country='BR' THEN '55' ELSE '54' END
       AND pg_catalog.length(digits) IN (12,13)
      THEN pg_catalog.substring(digits FROM 3)
      ELSE digits
    END AS digits
    FROM raw
  )
  SELECT CASE WHEN digits ~ '^[0-9]{10,11}$' THEN digits ELSE NULL END
  FROM normalized;
$function$;

CREATE OR REPLACE FUNCTION app_private.normalize_pharmacy_dispatch_document(
  p_country text,
  p_value text
) RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $function$
  SELECT CASE
    WHEN p_country='BR' AND digits ~ '^[0-9]{11}

REVOKE ALL ON FUNCTION app_private.normalize_pharmacy_dispatch_phone(text,text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION app_private.normalize_pharmacy_dispatch_document(text,text)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.sync_pharmacy_referral_commission()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = 'pg_catalog','public','app_private'
AS $function$
DECLARE
  v_partner uuid;
  v_country text;
  v_partner_active boolean;
  v_phone text;
  v_document text;
  v_commission_minor integer;
  v_currency text;
  v_consultation_minor integer;
  v_prior_paid boolean := false;
BEGIN
  IF NEW.status='approved' THEN
    SELECT d.referral_partner_id,d.care_country,d.patient_phone,
           COALESCE(
             app_private.normalize_pharmacy_dispatch_document(d.care_country,d.patient_cpf),
             app_private.normalize_pharmacy_dispatch_document(d.care_country,d.patient_dni)
           ),p.active
    INTO v_partner,v_country,v_phone,v_document,v_partner_active
    FROM public.pharmacy_dispatch_requests d
    LEFT JOIN public.commercial_referral_partners p ON p.id=d.referral_partner_id
    WHERE d.id=NEW.dispatch_request_id;

    IF v_partner IS NULL OR v_partner_active IS DISTINCT FROM TRUE THEN
      RETURN NEW;
    END IF;

    SELECT currency,consultation_price_minor,partner_commission_minor
    INTO v_currency,v_consultation_minor,v_commission_minor
    FROM public.pharmacy_dispatch_pricing_configs
    WHERE country_code=v_country;
    IF NOT FOUND OR NEW.currency IS DISTINCT FROM v_currency
       OR NEW.amount_minor IS DISTINCT FROM v_consultation_minor
       OR NEW.paid_at IS NULL OR v_commission_minor<=0
       OR NOT (
         (NEW.provider='mercadopago' AND NEW.provider_payment_id ~ '^[0-9]{1,20}$')
         OR (left(COALESCE(NEW.provider_payment_id,''),16)='MANUAL_OVERRIDE_'
             AND NULLIF(NEW.metadata->>'manual_override_by','') IS NOT NULL)
       ) THEN
      RETURN NEW;
    END IF;

    v_phone := app_private.normalize_pharmacy_dispatch_phone(v_country,v_phone);
    v_document := app_private.normalize_pharmacy_dispatch_document(v_country,v_document);

    -- Incomplete identity cannot prove first acquisition and earns no commission.
    IF v_phone IS NULL OR v_document IS NULL THEN
      RETURN NEW;
    END IF;

    -- Serialize the complete country + document + phone key. This prevents
    -- concurrent duplicate awards without conflating either field in isolation.
    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtext(v_partner::text || ':' || v_country),
      pg_catalog.hashtext(v_document || ':' || v_phone)
    );

    SELECT EXISTS (
      SELECT 1
      FROM public.pharmacy_dispatch_payments pp
      JOIN public.pharmacy_dispatch_requests pr ON pr.id=pp.dispatch_request_id
      WHERE pp.dispatch_request_id<>NEW.dispatch_request_id
        AND pp.status IN ('approved','partially_refunded','refunded','charged_back')
        AND pr.care_country=v_country
        AND pr.referral_partner_id=v_partner
        AND app_private.normalize_pharmacy_dispatch_phone(pr.care_country,pr.patient_phone)=v_phone
        AND COALESCE(
          app_private.normalize_pharmacy_dispatch_document(pr.care_country,pr.patient_cpf),
          app_private.normalize_pharmacy_dispatch_document(pr.care_country,pr.patient_dni)
        )=v_document
    ) INTO v_prior_paid;

    IF v_prior_paid THEN RETURN NEW; END IF;

    INSERT INTO public.commercial_referral_commissions (
      dispatch_request_id,dispatch_payment_id,referral_partner_id,
      amount_minor,currency,status,eligible_at,metadata
    ) VALUES (
      NEW.dispatch_request_id,NEW.id,v_partner,
      v_commission_minor,v_currency,'eligible',now(),
      jsonb_build_object(
        'care_country',v_country,
        'identity_key_version',1,
        'payment_provenance',CASE
          WHEN left(COALESCE(NEW.provider_payment_id,''),16)='MANUAL_OVERRIDE_'
            THEN 'manual_counter_override' ELSE 'mercadopago' END,
        'manual_override_by',NEW.metadata->>'manual_override_by',
        'manual_override_at',NEW.metadata->>'manual_override_at'
      )
    )
    ON CONFLICT (dispatch_request_id) DO NOTHING;

  ELSIF NEW.status IN ('partially_refunded','refunded','charged_back','cancelled','rejected') THEN
    UPDATE public.commercial_referral_commissions
       SET status='reversed',reversed_at=now()
     WHERE dispatch_payment_id=NEW.id AND status IN ('eligible','paid');
  END IF;
  RETURN NEW;
END;
$function$;

-- Append-only, balanced double-entry ledger. Platform contribution is calculated
-- from revenue less recorded clinical/commercial/PSP costs; it is not net profit.
CREATE TABLE IF NOT EXISTS public.pharmacy_dispatch_financial_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_key text NOT NULL UNIQUE,
  event_type text NOT NULL CHECK (event_type IN (
    'payment_captured','payment_refunded','payment_chargeback','psp_fee',
    'doctor_fee_accrued','doctor_fee_paid',
    'partner_commission_accrued','partner_commission_paid',
    'partner_commission_reversed','partner_commission_recovery'
  )),
  dispatch_request_id uuid REFERENCES public.pharmacy_dispatch_requests(id) ON DELETE RESTRICT,
  dispatch_payment_id uuid REFERENCES public.pharmacy_dispatch_payments(id) ON DELETE RESTRICT,
  currency text NOT NULL CHECK (currency IN ('BRL','ARS')),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  evidence_reference text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.pharmacy_dispatch_financial_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.pharmacy_dispatch_financial_events(id) ON DELETE RESTRICT,
  account_code text NOT NULL,
  debit_minor bigint NOT NULL DEFAULT 0 CHECK (debit_minor >= 0),
  credit_minor bigint NOT NULL DEFAULT 0 CHECK (credit_minor >= 0),
  currency text NOT NULL CHECK (currency IN ('BRL','ARS')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((debit_minor > 0 AND credit_minor = 0) OR
         (credit_minor > 0 AND debit_minor = 0)),
  UNIQUE (event_id,account_code)
);

CREATE INDEX IF NOT EXISTS idx_pharmacy_financial_events_dispatch
  ON public.pharmacy_dispatch_financial_events(dispatch_request_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pharmacy_financial_events_payment
  ON public.pharmacy_dispatch_financial_events(dispatch_payment_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pharmacy_financial_entries_account
  ON public.pharmacy_dispatch_financial_entries(account_code,currency,created_at DESC);

ALTER TABLE public.pharmacy_dispatch_financial_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pharmacy_dispatch_financial_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.pharmacy_dispatch_financial_events FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON TABLE public.pharmacy_dispatch_financial_entries FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON TABLE public.pharmacy_dispatch_financial_events TO service_role;
GRANT SELECT ON TABLE public.pharmacy_dispatch_financial_entries TO service_role;

CREATE OR REPLACE FUNCTION app_private.post_pharmacy_dispatch_financial_event(
  p_event_key text,
  p_event_type text,
  p_dispatch_request_id uuid,
  p_dispatch_payment_id uuid,
  p_currency text,
  p_amount_minor bigint,
  p_debit_account text,
  p_credit_account text,
  p_evidence_reference text DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_event_id uuid;
BEGIN
  IF p_event_key IS NULL OR length(p_event_key)<8
     OR p_event_type IS NULL
     OR p_currency NOT IN ('BRL','ARS')
     OR p_amount_minor IS NULL OR p_amount_minor<=0
     OR p_debit_account IS NULL OR p_debit_account=''
     OR p_credit_account IS NULL OR p_credit_account=''
     OR p_debit_account=p_credit_account THEN
    RAISE EXCEPTION 'invalid_pharmacy_financial_ledger_event' USING ERRCODE='22023';
  END IF;

  INSERT INTO public.pharmacy_dispatch_financial_events (
    event_key,event_type,dispatch_request_id,dispatch_payment_id,currency,
    amount_minor,evidence_reference,metadata
  ) VALUES (
    p_event_key,p_event_type,p_dispatch_request_id,p_dispatch_payment_id,p_currency,
    p_amount_minor,p_evidence_reference,COALESCE(p_metadata,'{}'::jsonb)
  )
  ON CONFLICT (event_key) DO NOTHING
  RETURNING id INTO v_event_id;

  IF v_event_id IS NULL THEN
    RETURN false;
  END IF;

  INSERT INTO public.pharmacy_dispatch_financial_entries (
    event_id,account_code,debit_minor,credit_minor,currency
  ) VALUES
    (v_event_id,p_debit_account,p_amount_minor,0,p_currency),
    (v_event_id,p_credit_account,0,p_amount_minor,p_currency);

  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.post_pharmacy_dispatch_financial_event(
  text,text,uuid,uuid,text,bigint,text,text,text,jsonb
) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION app_private.sync_pharmacy_payment_financial_ledger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_refund_delta bigint := 0;
  v_chargeback_delta bigint := 0;
  v_fee_delta bigint := 0;
BEGIN
  IF NEW.status IN ('approved','partially_refunded','refunded','charged_back')
     AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
    PERFORM app_private.post_pharmacy_dispatch_financial_event(
      'pharmacy-payment:'||NEW.id::text||':captured',
      'payment_captured',NEW.dispatch_request_id,NEW.id,NEW.currency,
      NEW.amount_minor,'mercadopago_receivable','consultation_revenue',
      NEW.provider_payment_id,jsonb_build_object('provider',NEW.provider)
    );
  END IF;

  IF TG_OP='INSERT' THEN
    v_refund_delta := NEW.provider_amount_refunded_minor;
    v_chargeback_delta := NEW.provider_chargeback_minor;
    v_fee_delta := COALESCE(NEW.provider_fee_minor,0);
  ELSE
    v_refund_delta := GREATEST(0,NEW.provider_amount_refunded_minor-OLD.provider_amount_refunded_minor);
    v_chargeback_delta := GREATEST(0,NEW.provider_chargeback_minor-OLD.provider_chargeback_minor);
    v_fee_delta := GREATEST(0,COALESCE(NEW.provider_fee_minor,0)-COALESCE(OLD.provider_fee_minor,0));
  END IF;

  IF v_refund_delta>0 THEN
    PERFORM app_private.post_pharmacy_dispatch_financial_event(
      'pharmacy-payment:'||NEW.id::text||':refund:'||
        (NEW.provider_amount_refunded_minor-v_refund_delta)::text||':'||
        NEW.provider_amount_refunded_minor::text,
      'payment_refunded',NEW.dispatch_request_id,NEW.id,NEW.currency,
      v_refund_delta,'contra_revenue','mercadopago_receivable',
      NEW.provider_payment_id,jsonb_build_object('provider_refunded_total_minor',NEW.provider_amount_refunded_minor)
    );
  END IF;

  IF v_chargeback_delta>0 THEN
    PERFORM app_private.post_pharmacy_dispatch_financial_event(
      'pharmacy-payment:'||NEW.id::text||':chargeback:'||
        (NEW.provider_chargeback_minor-v_chargeback_delta)::text||':'||
        NEW.provider_chargeback_minor::text,
      'payment_chargeback',NEW.dispatch_request_id,NEW.id,NEW.currency,
      v_chargeback_delta,'chargeback_loss','mercadopago_receivable',
      NEW.provider_payment_id,jsonb_build_object('provider_chargeback_total_minor',NEW.provider_chargeback_minor)
    );
  END IF;

  IF v_fee_delta>0 THEN
    PERFORM app_private.post_pharmacy_dispatch_financial_event(
      'pharmacy-payment:'||NEW.id::text||':psp-fee:'||
        (COALESCE(NEW.provider_fee_minor,0)-v_fee_delta)::text||':'||
        COALESCE(NEW.provider_fee_minor,0)::text,
      'psp_fee',NEW.dispatch_request_id,NEW.id,NEW.currency,
      v_fee_delta,'psp_fee_expense','mercadopago_receivable',
      NEW.provider_payment_id,jsonb_build_object('provider_fee_total_minor',NEW.provider_fee_minor)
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
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_amount bigint;
  v_request_id uuid;
  v_currency text;
BEGIN
  IF COALESCE(NEW.metadata->>'source','') <> 'pharmacy_dispatch'
     OR NEW.dispatch_request_id IS NULL THEN
    RETURN NEW;
  END IF;
  v_amount := round(NEW.gross_amount)::bigint;
  v_request_id := NEW.dispatch_request_id;
  v_currency := NEW.currency;
  IF v_amount<=0 OR v_currency NOT IN ('BRL','ARS') THEN
    RETURN NEW;
  END IF;

  IF TG_OP='INSERT' THEN
    PERFORM app_private.post_pharmacy_dispatch_financial_event(
      'pharmacy-doctor-earning:'||NEW.id::text||':accrued',
      'doctor_fee_accrued',v_request_id,NULL,v_currency,v_amount,
      'clinical_service_cost','doctor_payable',NULL,
      jsonb_build_object('doctor_earning_id',NEW.id,'doctor_id',NEW.doctor_id)
    );
  END IF;

  IF NEW.status='paid' AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
    PERFORM app_private.post_pharmacy_dispatch_financial_event(
      'pharmacy-doctor-earning:'||NEW.id::text||':paid',
      'doctor_fee_paid',v_request_id,NULL,v_currency,v_amount,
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
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NEW.status IN ('eligible','paid') AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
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
      NEW.payment_reference,jsonb_build_object('commission_id',NEW.id,'partner_id',NEW.referral_partner_id)
    );
  ELSIF NEW.status='reversed' AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
    IF TG_OP='UPDATE' AND OLD.status='paid' THEN
      PERFORM app_private.post_pharmacy_dispatch_financial_event(
        'pharmacy-partner-commission:'||NEW.id::text||':recovery',
        'partner_commission_recovery',NEW.dispatch_request_id,NEW.dispatch_payment_id,
        NEW.currency,NEW.amount_minor,'partner_recovery_receivable','partner_recovery_income',
        NEW.payment_reference,jsonb_build_object('commission_id',NEW.id,'partner_id',NEW.referral_partner_id)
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

-- Backfill legacy terminal payment rows that predate the new evidence counters.
-- The financial-ledger trigger posts only the provider-confirmed reversal delta.
UPDATE public.pharmacy_dispatch_payments
SET provider_amount_refunded_minor=amount_minor
WHERE status='refunded' AND provider_amount_refunded_minor=0;
UPDATE public.pharmacy_dispatch_payments
SET provider_chargeback_minor=amount_minor
WHERE status='charged_back' AND provider_chargeback_minor=0;

-- Backfill already-known commercial events. event_key uniqueness makes replay safe.
DO $backfill$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT p.id,p.dispatch_request_id,p.amount_minor,p.currency,p.provider_payment_id
    FROM public.pharmacy_dispatch_payments p
    WHERE p.status IN ('approved','partially_refunded','refunded','charged_back')
      AND p.provider_payment_id IS NOT NULL
  LOOP
    PERFORM app_private.post_pharmacy_dispatch_financial_event(
      'pharmacy-payment:'||r.id::text||':captured',
      'payment_captured',r.dispatch_request_id,r.id,r.currency,r.amount_minor,
      'mercadopago_receivable','consultation_revenue',r.provider_payment_id,
      jsonb_build_object('backfill',true)
    );
  END LOOP;

  FOR r IN
    SELECT e.id,e.dispatch_request_id,e.gross_amount,e.currency,e.doctor_id,e.status
    FROM public.doctor_earnings e
    WHERE e.dispatch_request_id IS NOT NULL
      AND COALESCE(e.metadata->>'source','')='pharmacy_dispatch'
  LOOP
    PERFORM app_private.post_pharmacy_dispatch_financial_event(
      'pharmacy-doctor-earning:'||r.id::text||':accrued',
      'doctor_fee_accrued',r.dispatch_request_id,NULL,r.currency,
      round(r.gross_amount)::bigint,'clinical_service_cost','doctor_payable',
      NULL,jsonb_build_object('backfill',true,'doctor_earning_id',r.id,'doctor_id',r.doctor_id)
    );
    IF r.status='paid' THEN
      PERFORM app_private.post_pharmacy_dispatch_financial_event(
        'pharmacy-doctor-earning:'||r.id::text||':paid',
        'doctor_fee_paid',r.dispatch_request_id,NULL,r.currency,
        round(r.gross_amount)::bigint,'doctor_payable','payout_clearing',
        NULL,jsonb_build_object('backfill',true,'doctor_earning_id',r.id,'doctor_id',r.doctor_id)
      );
    END IF;
  END LOOP;

  FOR r IN
    SELECT c.id,c.dispatch_request_id,c.dispatch_payment_id,c.currency,c.amount_minor,
           c.referral_partner_id,c.status,c.payment_reference
    FROM public.commercial_referral_commissions c
  LOOP
    IF r.status IN ('eligible','paid') THEN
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
    END IF;
  END LOOP;
END;
$backfill$;

COMMENT ON TABLE public.pharmacy_dispatch_financial_events IS
  'Append-only financial event journal for pharmacy dispatch payments, doctor fees, referral commissions, PSP refunds, chargebacks and provider fees. Events are idempotent and each event posts balanced debit/credit entries.';
COMMENT ON TABLE public.pharmacy_dispatch_financial_entries IS
  'Balanced minor-unit debit/credit postings. Does not imply bank settlement or net profit.';

COMMIT;
 THEN digits
    WHEN p_country='AR' AND digits ~ '^[0-9]{5,10}

REVOKE ALL ON FUNCTION app_private.normalize_pharmacy_dispatch_phone(text,text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION app_private.normalize_pharmacy_dispatch_document(text)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.sync_pharmacy_referral_commission()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = 'pg_catalog','public','app_private'
AS $function$
DECLARE
  v_partner uuid;
  v_country text;
  v_partner_active boolean;
  v_phone text;
  v_document text;
  v_commission_minor integer;
  v_currency text;
  v_consultation_minor integer;
  v_prior_paid boolean := false;
BEGIN
  IF NEW.status='approved' THEN
    SELECT d.referral_partner_id,d.care_country,d.patient_phone,
           COALESCE(
             app_private.normalize_pharmacy_dispatch_document(d.patient_cpf),
             app_private.normalize_pharmacy_dispatch_document(d.patient_dni)
           ),p.active
    INTO v_partner,v_country,v_phone,v_document,v_partner_active
    FROM public.pharmacy_dispatch_requests d
    LEFT JOIN public.commercial_referral_partners p ON p.id=d.referral_partner_id
    WHERE d.id=NEW.dispatch_request_id;

    IF v_partner IS NULL OR v_partner_active IS DISTINCT FROM TRUE THEN
      RETURN NEW;
    END IF;

    SELECT currency,consultation_price_minor,partner_commission_minor
    INTO v_currency,v_consultation_minor,v_commission_minor
    FROM public.pharmacy_dispatch_pricing_configs
    WHERE country_code=v_country;
    IF NOT FOUND OR NEW.currency IS DISTINCT FROM v_currency
       OR NEW.amount_minor IS DISTINCT FROM v_consultation_minor
       OR NEW.paid_at IS NULL OR v_commission_minor<=0
       OR NOT (
         (NEW.provider='mercadopago' AND NEW.provider_payment_id ~ '^[0-9]{1,20}$')
         OR (left(COALESCE(NEW.provider_payment_id,''),16)='MANUAL_OVERRIDE_'
             AND NULLIF(NEW.metadata->>'manual_override_by','') IS NOT NULL)
       ) THEN
      RETURN NEW;
    END IF;

    v_phone := app_private.normalize_pharmacy_dispatch_phone(v_country,v_phone);
    v_document := app_private.normalize_pharmacy_dispatch_document(v_document);

    -- Incomplete identity cannot prove first acquisition and earns no commission.
    IF v_phone IS NULL OR v_document IS NULL THEN
      RETURN NEW;
    END IF;

    -- Serialize the complete country + document + phone key. This prevents
    -- concurrent duplicate awards without conflating either field in isolation.
    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtext(v_partner::text || ':' || v_country),
      pg_catalog.hashtext(v_document || ':' || v_phone)
    );

    SELECT EXISTS (
      SELECT 1
      FROM public.pharmacy_dispatch_payments pp
      JOIN public.pharmacy_dispatch_requests pr ON pr.id=pp.dispatch_request_id
      WHERE pp.dispatch_request_id<>NEW.dispatch_request_id
        AND pp.status IN ('approved','partially_refunded','refunded','charged_back')
        AND pr.care_country=v_country
        AND pr.referral_partner_id=v_partner
        AND app_private.normalize_pharmacy_dispatch_phone(pr.care_country,pr.patient_phone)=v_phone
        AND COALESCE(
          app_private.normalize_pharmacy_dispatch_document(pr.patient_cpf),
          app_private.normalize_pharmacy_dispatch_document(pr.patient_dni)
        )=v_document
    ) INTO v_prior_paid;

    IF v_prior_paid THEN RETURN NEW; END IF;

    INSERT INTO public.commercial_referral_commissions (
      dispatch_request_id,dispatch_payment_id,referral_partner_id,
      amount_minor,currency,status,eligible_at,metadata
    ) VALUES (
      NEW.dispatch_request_id,NEW.id,v_partner,
      v_commission_minor,v_currency,'eligible',now(),
      jsonb_build_object(
        'care_country',v_country,
        'identity_key_version',1,
        'payment_provenance',CASE
          WHEN left(COALESCE(NEW.provider_payment_id,''),16)='MANUAL_OVERRIDE_'
            THEN 'manual_counter_override' ELSE 'mercadopago' END,
        'manual_override_by',NEW.metadata->>'manual_override_by',
        'manual_override_at',NEW.metadata->>'manual_override_at'
      )
    )
    ON CONFLICT (dispatch_request_id) DO NOTHING;

  ELSIF NEW.status IN ('partially_refunded','refunded','charged_back','cancelled','rejected') THEN
    UPDATE public.commercial_referral_commissions
       SET status='reversed',reversed_at=now()
     WHERE dispatch_payment_id=NEW.id AND status IN ('eligible','paid');
  END IF;
  RETURN NEW;
END;
$function$;

-- Append-only, balanced double-entry ledger. Platform contribution is calculated
-- from revenue less recorded clinical/commercial/PSP costs; it is not net profit.
CREATE TABLE IF NOT EXISTS public.pharmacy_dispatch_financial_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_key text NOT NULL UNIQUE,
  event_type text NOT NULL CHECK (event_type IN (
    'payment_captured','payment_refunded','payment_chargeback','psp_fee',
    'doctor_fee_accrued','doctor_fee_paid',
    'partner_commission_accrued','partner_commission_paid',
    'partner_commission_reversed','partner_commission_recovery'
  )),
  dispatch_request_id uuid REFERENCES public.pharmacy_dispatch_requests(id) ON DELETE RESTRICT,
  dispatch_payment_id uuid REFERENCES public.pharmacy_dispatch_payments(id) ON DELETE RESTRICT,
  currency text NOT NULL CHECK (currency IN ('BRL','ARS')),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  evidence_reference text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.pharmacy_dispatch_financial_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.pharmacy_dispatch_financial_events(id) ON DELETE RESTRICT,
  account_code text NOT NULL,
  debit_minor bigint NOT NULL DEFAULT 0 CHECK (debit_minor >= 0),
  credit_minor bigint NOT NULL DEFAULT 0 CHECK (credit_minor >= 0),
  currency text NOT NULL CHECK (currency IN ('BRL','ARS')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((debit_minor > 0 AND credit_minor = 0) OR
         (credit_minor > 0 AND debit_minor = 0)),
  UNIQUE (event_id,account_code)
);

CREATE INDEX IF NOT EXISTS idx_pharmacy_financial_events_dispatch
  ON public.pharmacy_dispatch_financial_events(dispatch_request_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pharmacy_financial_events_payment
  ON public.pharmacy_dispatch_financial_events(dispatch_payment_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pharmacy_financial_entries_account
  ON public.pharmacy_dispatch_financial_entries(account_code,currency,created_at DESC);

ALTER TABLE public.pharmacy_dispatch_financial_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pharmacy_dispatch_financial_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.pharmacy_dispatch_financial_events FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON TABLE public.pharmacy_dispatch_financial_entries FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON TABLE public.pharmacy_dispatch_financial_events TO service_role;
GRANT SELECT ON TABLE public.pharmacy_dispatch_financial_entries TO service_role;

CREATE OR REPLACE FUNCTION app_private.post_pharmacy_dispatch_financial_event(
  p_event_key text,
  p_event_type text,
  p_dispatch_request_id uuid,
  p_dispatch_payment_id uuid,
  p_currency text,
  p_amount_minor bigint,
  p_debit_account text,
  p_credit_account text,
  p_evidence_reference text DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_event_id uuid;
BEGIN
  IF p_event_key IS NULL OR length(p_event_key)<8
     OR p_event_type IS NULL
     OR p_currency NOT IN ('BRL','ARS')
     OR p_amount_minor IS NULL OR p_amount_minor<=0
     OR p_debit_account IS NULL OR p_debit_account=''
     OR p_credit_account IS NULL OR p_credit_account=''
     OR p_debit_account=p_credit_account THEN
    RAISE EXCEPTION 'invalid_pharmacy_financial_ledger_event' USING ERRCODE='22023';
  END IF;

  INSERT INTO public.pharmacy_dispatch_financial_events (
    event_key,event_type,dispatch_request_id,dispatch_payment_id,currency,
    amount_minor,evidence_reference,metadata
  ) VALUES (
    p_event_key,p_event_type,p_dispatch_request_id,p_dispatch_payment_id,p_currency,
    p_amount_minor,p_evidence_reference,COALESCE(p_metadata,'{}'::jsonb)
  )
  ON CONFLICT (event_key) DO NOTHING
  RETURNING id INTO v_event_id;

  IF v_event_id IS NULL THEN
    RETURN false;
  END IF;

  INSERT INTO public.pharmacy_dispatch_financial_entries (
    event_id,account_code,debit_minor,credit_minor,currency
  ) VALUES
    (v_event_id,p_debit_account,p_amount_minor,0,p_currency),
    (v_event_id,p_credit_account,0,p_amount_minor,p_currency);

  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.post_pharmacy_dispatch_financial_event(
  text,text,uuid,uuid,text,bigint,text,text,text,jsonb
) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION app_private.sync_pharmacy_payment_financial_ledger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_refund_delta bigint := 0;
  v_chargeback_delta bigint := 0;
  v_fee_delta bigint := 0;
BEGIN
  IF NEW.status IN ('approved','partially_refunded','refunded','charged_back')
     AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
    PERFORM app_private.post_pharmacy_dispatch_financial_event(
      'pharmacy-payment:'||NEW.id::text||':captured',
      'payment_captured',NEW.dispatch_request_id,NEW.id,NEW.currency,
      NEW.amount_minor,'mercadopago_receivable','consultation_revenue',
      NEW.provider_payment_id,jsonb_build_object('provider',NEW.provider)
    );
  END IF;

  IF TG_OP='INSERT' THEN
    v_refund_delta := NEW.provider_amount_refunded_minor;
    v_chargeback_delta := NEW.provider_chargeback_minor;
    v_fee_delta := COALESCE(NEW.provider_fee_minor,0);
  ELSE
    v_refund_delta := GREATEST(0,NEW.provider_amount_refunded_minor-OLD.provider_amount_refunded_minor);
    v_chargeback_delta := GREATEST(0,NEW.provider_chargeback_minor-OLD.provider_chargeback_minor);
    v_fee_delta := GREATEST(0,COALESCE(NEW.provider_fee_minor,0)-COALESCE(OLD.provider_fee_minor,0));
  END IF;

  IF v_refund_delta>0 THEN
    PERFORM app_private.post_pharmacy_dispatch_financial_event(
      'pharmacy-payment:'||NEW.id::text||':refund:'||
        (NEW.provider_amount_refunded_minor-v_refund_delta)::text||':'||
        NEW.provider_amount_refunded_minor::text,
      'payment_refunded',NEW.dispatch_request_id,NEW.id,NEW.currency,
      v_refund_delta,'contra_revenue','mercadopago_receivable',
      NEW.provider_payment_id,jsonb_build_object('provider_refunded_total_minor',NEW.provider_amount_refunded_minor)
    );
  END IF;

  IF v_chargeback_delta>0 THEN
    PERFORM app_private.post_pharmacy_dispatch_financial_event(
      'pharmacy-payment:'||NEW.id::text||':chargeback:'||
        (NEW.provider_chargeback_minor-v_chargeback_delta)::text||':'||
        NEW.provider_chargeback_minor::text,
      'payment_chargeback',NEW.dispatch_request_id,NEW.id,NEW.currency,
      v_chargeback_delta,'chargeback_loss','mercadopago_receivable',
      NEW.provider_payment_id,jsonb_build_object('provider_chargeback_total_minor',NEW.provider_chargeback_minor)
    );
  END IF;

  IF v_fee_delta>0 THEN
    PERFORM app_private.post_pharmacy_dispatch_financial_event(
      'pharmacy-payment:'||NEW.id::text||':psp-fee:'||
        (COALESCE(NEW.provider_fee_minor,0)-v_fee_delta)::text||':'||
        COALESCE(NEW.provider_fee_minor,0)::text,
      'psp_fee',NEW.dispatch_request_id,NEW.id,NEW.currency,
      v_fee_delta,'psp_fee_expense','mercadopago_receivable',
      NEW.provider_payment_id,jsonb_build_object('provider_fee_total_minor',NEW.provider_fee_minor)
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
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_amount bigint;
  v_request_id uuid;
  v_currency text;
BEGIN
  IF COALESCE(NEW.metadata->>'source','') <> 'pharmacy_dispatch'
     OR NEW.dispatch_request_id IS NULL THEN
    RETURN NEW;
  END IF;
  v_amount := round(NEW.gross_amount)::bigint;
  v_request_id := NEW.dispatch_request_id;
  v_currency := NEW.currency;
  IF v_amount<=0 OR v_currency NOT IN ('BRL','ARS') THEN
    RETURN NEW;
  END IF;

  IF TG_OP='INSERT' THEN
    PERFORM app_private.post_pharmacy_dispatch_financial_event(
      'pharmacy-doctor-earning:'||NEW.id::text||':accrued',
      'doctor_fee_accrued',v_request_id,NULL,v_currency,v_amount,
      'clinical_service_cost','doctor_payable',NULL,
      jsonb_build_object('doctor_earning_id',NEW.id,'doctor_id',NEW.doctor_id)
    );
  END IF;

  IF NEW.status='paid' AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
    PERFORM app_private.post_pharmacy_dispatch_financial_event(
      'pharmacy-doctor-earning:'||NEW.id::text||':paid',
      'doctor_fee_paid',v_request_id,NULL,v_currency,v_amount,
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
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NEW.status IN ('eligible','paid') AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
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
      NEW.payment_reference,jsonb_build_object('commission_id',NEW.id,'partner_id',NEW.referral_partner_id)
    );
  ELSIF NEW.status='reversed' AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
    IF TG_OP='UPDATE' AND OLD.status='paid' THEN
      PERFORM app_private.post_pharmacy_dispatch_financial_event(
        'pharmacy-partner-commission:'||NEW.id::text||':recovery',
        'partner_commission_recovery',NEW.dispatch_request_id,NEW.dispatch_payment_id,
        NEW.currency,NEW.amount_minor,'partner_recovery_receivable','partner_recovery_income',
        NEW.payment_reference,jsonb_build_object('commission_id',NEW.id,'partner_id',NEW.referral_partner_id)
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

-- Backfill legacy terminal payment rows that predate the new evidence counters.
-- The financial-ledger trigger posts only the provider-confirmed reversal delta.
UPDATE public.pharmacy_dispatch_payments
SET provider_amount_refunded_minor=amount_minor
WHERE status='refunded' AND provider_amount_refunded_minor=0;
UPDATE public.pharmacy_dispatch_payments
SET provider_chargeback_minor=amount_minor
WHERE status='charged_back' AND provider_chargeback_minor=0;

-- Backfill already-known commercial events. event_key uniqueness makes replay safe.
DO $backfill$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT p.id,p.dispatch_request_id,p.amount_minor,p.currency,p.provider_payment_id
    FROM public.pharmacy_dispatch_payments p
    WHERE p.status IN ('approved','partially_refunded','refunded','charged_back')
      AND p.provider_payment_id IS NOT NULL
  LOOP
    PERFORM app_private.post_pharmacy_dispatch_financial_event(
      'pharmacy-payment:'||r.id::text||':captured',
      'payment_captured',r.dispatch_request_id,r.id,r.currency,r.amount_minor,
      'mercadopago_receivable','consultation_revenue',r.provider_payment_id,
      jsonb_build_object('backfill',true)
    );
  END LOOP;

  FOR r IN
    SELECT e.id,e.dispatch_request_id,e.gross_amount,e.currency,e.doctor_id,e.status
    FROM public.doctor_earnings e
    WHERE e.dispatch_request_id IS NOT NULL
      AND COALESCE(e.metadata->>'source','')='pharmacy_dispatch'
  LOOP
    PERFORM app_private.post_pharmacy_dispatch_financial_event(
      'pharmacy-doctor-earning:'||r.id::text||':accrued',
      'doctor_fee_accrued',r.dispatch_request_id,NULL,r.currency,
      round(r.gross_amount)::bigint,'clinical_service_cost','doctor_payable',
      NULL,jsonb_build_object('backfill',true,'doctor_earning_id',r.id,'doctor_id',r.doctor_id)
    );
    IF r.status='paid' THEN
      PERFORM app_private.post_pharmacy_dispatch_financial_event(
        'pharmacy-doctor-earning:'||r.id::text||':paid',
        'doctor_fee_paid',r.dispatch_request_id,NULL,r.currency,
        round(r.gross_amount)::bigint,'doctor_payable','payout_clearing',
        NULL,jsonb_build_object('backfill',true,'doctor_earning_id',r.id,'doctor_id',r.doctor_id)
      );
    END IF;
  END LOOP;

  FOR r IN
    SELECT c.id,c.dispatch_request_id,c.dispatch_payment_id,c.currency,c.amount_minor,
           c.referral_partner_id,c.status,c.payment_reference
    FROM public.commercial_referral_commissions c
  LOOP
    IF r.status IN ('eligible','paid') THEN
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
    END IF;
  END LOOP;
END;
$backfill$;

COMMENT ON TABLE public.pharmacy_dispatch_financial_events IS
  'Append-only financial event journal for pharmacy dispatch payments, doctor fees, referral commissions, PSP refunds, chargebacks and provider fees. Events are idempotent and each event posts balanced debit/credit entries.';
COMMENT ON TABLE public.pharmacy_dispatch_financial_entries IS
  'Balanced minor-unit debit/credit postings. Does not imply bank settlement or net profit.';

COMMIT;
 THEN digits
    ELSE NULL
  END
  FROM (
    SELECT pg_catalog.regexp_replace(COALESCE(p_value,''),'[^0-9]','','g') AS digits
  ) normalized;
$function$;

REVOKE ALL ON FUNCTION app_private.normalize_pharmacy_dispatch_phone(text,text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION app_private.normalize_pharmacy_dispatch_document(text)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.sync_pharmacy_referral_commission()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = 'pg_catalog','public','app_private'
AS $function$
DECLARE
  v_partner uuid;
  v_country text;
  v_partner_active boolean;
  v_phone text;
  v_document text;
  v_commission_minor integer;
  v_currency text;
  v_consultation_minor integer;
  v_prior_paid boolean := false;
BEGIN
  IF NEW.status='approved' THEN
    SELECT d.referral_partner_id,d.care_country,d.patient_phone,
           COALESCE(
             app_private.normalize_pharmacy_dispatch_document(d.patient_cpf),
             app_private.normalize_pharmacy_dispatch_document(d.patient_dni)
           ),p.active
    INTO v_partner,v_country,v_phone,v_document,v_partner_active
    FROM public.pharmacy_dispatch_requests d
    LEFT JOIN public.commercial_referral_partners p ON p.id=d.referral_partner_id
    WHERE d.id=NEW.dispatch_request_id;

    IF v_partner IS NULL OR v_partner_active IS DISTINCT FROM TRUE THEN
      RETURN NEW;
    END IF;

    SELECT currency,consultation_price_minor,partner_commission_minor
    INTO v_currency,v_consultation_minor,v_commission_minor
    FROM public.pharmacy_dispatch_pricing_configs
    WHERE country_code=v_country;
    IF NOT FOUND OR NEW.currency IS DISTINCT FROM v_currency
       OR NEW.amount_minor IS DISTINCT FROM v_consultation_minor
       OR NEW.paid_at IS NULL OR v_commission_minor<=0
       OR NOT (
         (NEW.provider='mercadopago' AND NEW.provider_payment_id ~ '^[0-9]{1,20}$')
         OR (left(COALESCE(NEW.provider_payment_id,''),16)='MANUAL_OVERRIDE_'
             AND NULLIF(NEW.metadata->>'manual_override_by','') IS NOT NULL)
       ) THEN
      RETURN NEW;
    END IF;

    v_phone := app_private.normalize_pharmacy_dispatch_phone(v_country,v_phone);
    v_document := app_private.normalize_pharmacy_dispatch_document(v_document);

    -- Incomplete identity cannot prove first acquisition and earns no commission.
    IF v_phone IS NULL OR v_document IS NULL THEN
      RETURN NEW;
    END IF;

    -- Serialize the complete country + document + phone key. This prevents
    -- concurrent duplicate awards without conflating either field in isolation.
    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtext(v_partner::text || ':' || v_country),
      pg_catalog.hashtext(v_document || ':' || v_phone)
    );

    SELECT EXISTS (
      SELECT 1
      FROM public.pharmacy_dispatch_payments pp
      JOIN public.pharmacy_dispatch_requests pr ON pr.id=pp.dispatch_request_id
      WHERE pp.dispatch_request_id<>NEW.dispatch_request_id
        AND pp.status IN ('approved','partially_refunded','refunded','charged_back')
        AND pr.care_country=v_country
        AND pr.referral_partner_id=v_partner
        AND app_private.normalize_pharmacy_dispatch_phone(pr.care_country,pr.patient_phone)=v_phone
        AND COALESCE(
          app_private.normalize_pharmacy_dispatch_document(pr.patient_cpf),
          app_private.normalize_pharmacy_dispatch_document(pr.patient_dni)
        )=v_document
    ) INTO v_prior_paid;

    IF v_prior_paid THEN RETURN NEW; END IF;

    INSERT INTO public.commercial_referral_commissions (
      dispatch_request_id,dispatch_payment_id,referral_partner_id,
      amount_minor,currency,status,eligible_at,metadata
    ) VALUES (
      NEW.dispatch_request_id,NEW.id,v_partner,
      v_commission_minor,v_currency,'eligible',now(),
      jsonb_build_object(
        'care_country',v_country,
        'identity_key_version',1,
        'payment_provenance',CASE
          WHEN left(COALESCE(NEW.provider_payment_id,''),16)='MANUAL_OVERRIDE_'
            THEN 'manual_counter_override' ELSE 'mercadopago' END,
        'manual_override_by',NEW.metadata->>'manual_override_by',
        'manual_override_at',NEW.metadata->>'manual_override_at'
      )
    )
    ON CONFLICT (dispatch_request_id) DO NOTHING;

  ELSIF NEW.status IN ('partially_refunded','refunded','charged_back','cancelled','rejected') THEN
    UPDATE public.commercial_referral_commissions
       SET status='reversed',reversed_at=now()
     WHERE dispatch_payment_id=NEW.id AND status IN ('eligible','paid');
  END IF;
  RETURN NEW;
END;
$function$;

-- Append-only, balanced double-entry ledger. Platform contribution is calculated
-- from revenue less recorded clinical/commercial/PSP costs; it is not net profit.
CREATE TABLE IF NOT EXISTS public.pharmacy_dispatch_financial_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_key text NOT NULL UNIQUE,
  event_type text NOT NULL CHECK (event_type IN (
    'payment_captured','payment_refunded','payment_chargeback','psp_fee',
    'doctor_fee_accrued','doctor_fee_paid',
    'partner_commission_accrued','partner_commission_paid',
    'partner_commission_reversed','partner_commission_recovery'
  )),
  dispatch_request_id uuid REFERENCES public.pharmacy_dispatch_requests(id) ON DELETE RESTRICT,
  dispatch_payment_id uuid REFERENCES public.pharmacy_dispatch_payments(id) ON DELETE RESTRICT,
  currency text NOT NULL CHECK (currency IN ('BRL','ARS')),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  evidence_reference text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.pharmacy_dispatch_financial_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.pharmacy_dispatch_financial_events(id) ON DELETE RESTRICT,
  account_code text NOT NULL,
  debit_minor bigint NOT NULL DEFAULT 0 CHECK (debit_minor >= 0),
  credit_minor bigint NOT NULL DEFAULT 0 CHECK (credit_minor >= 0),
  currency text NOT NULL CHECK (currency IN ('BRL','ARS')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((debit_minor > 0 AND credit_minor = 0) OR
         (credit_minor > 0 AND debit_minor = 0)),
  UNIQUE (event_id,account_code)
);

CREATE INDEX IF NOT EXISTS idx_pharmacy_financial_events_dispatch
  ON public.pharmacy_dispatch_financial_events(dispatch_request_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pharmacy_financial_events_payment
  ON public.pharmacy_dispatch_financial_events(dispatch_payment_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pharmacy_financial_entries_account
  ON public.pharmacy_dispatch_financial_entries(account_code,currency,created_at DESC);

ALTER TABLE public.pharmacy_dispatch_financial_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pharmacy_dispatch_financial_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.pharmacy_dispatch_financial_events FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON TABLE public.pharmacy_dispatch_financial_entries FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON TABLE public.pharmacy_dispatch_financial_events TO service_role;
GRANT SELECT ON TABLE public.pharmacy_dispatch_financial_entries TO service_role;

CREATE OR REPLACE FUNCTION app_private.post_pharmacy_dispatch_financial_event(
  p_event_key text,
  p_event_type text,
  p_dispatch_request_id uuid,
  p_dispatch_payment_id uuid,
  p_currency text,
  p_amount_minor bigint,
  p_debit_account text,
  p_credit_account text,
  p_evidence_reference text DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_event_id uuid;
BEGIN
  IF p_event_key IS NULL OR length(p_event_key)<8
     OR p_event_type IS NULL
     OR p_currency NOT IN ('BRL','ARS')
     OR p_amount_minor IS NULL OR p_amount_minor<=0
     OR p_debit_account IS NULL OR p_debit_account=''
     OR p_credit_account IS NULL OR p_credit_account=''
     OR p_debit_account=p_credit_account THEN
    RAISE EXCEPTION 'invalid_pharmacy_financial_ledger_event' USING ERRCODE='22023';
  END IF;

  INSERT INTO public.pharmacy_dispatch_financial_events (
    event_key,event_type,dispatch_request_id,dispatch_payment_id,currency,
    amount_minor,evidence_reference,metadata
  ) VALUES (
    p_event_key,p_event_type,p_dispatch_request_id,p_dispatch_payment_id,p_currency,
    p_amount_minor,p_evidence_reference,COALESCE(p_metadata,'{}'::jsonb)
  )
  ON CONFLICT (event_key) DO NOTHING
  RETURNING id INTO v_event_id;

  IF v_event_id IS NULL THEN
    RETURN false;
  END IF;

  INSERT INTO public.pharmacy_dispatch_financial_entries (
    event_id,account_code,debit_minor,credit_minor,currency
  ) VALUES
    (v_event_id,p_debit_account,p_amount_minor,0,p_currency),
    (v_event_id,p_credit_account,0,p_amount_minor,p_currency);

  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION app_private.post_pharmacy_dispatch_financial_event(
  text,text,uuid,uuid,text,bigint,text,text,text,jsonb
) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION app_private.sync_pharmacy_payment_financial_ledger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_refund_delta bigint := 0;
  v_chargeback_delta bigint := 0;
  v_fee_delta bigint := 0;
BEGIN
  IF NEW.status IN ('approved','partially_refunded','refunded','charged_back')
     AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
    PERFORM app_private.post_pharmacy_dispatch_financial_event(
      'pharmacy-payment:'||NEW.id::text||':captured',
      'payment_captured',NEW.dispatch_request_id,NEW.id,NEW.currency,
      NEW.amount_minor,'mercadopago_receivable','consultation_revenue',
      NEW.provider_payment_id,jsonb_build_object('provider',NEW.provider)
    );
  END IF;

  IF TG_OP='INSERT' THEN
    v_refund_delta := NEW.provider_amount_refunded_minor;
    v_chargeback_delta := NEW.provider_chargeback_minor;
    v_fee_delta := COALESCE(NEW.provider_fee_minor,0);
  ELSE
    v_refund_delta := GREATEST(0,NEW.provider_amount_refunded_minor-OLD.provider_amount_refunded_minor);
    v_chargeback_delta := GREATEST(0,NEW.provider_chargeback_minor-OLD.provider_chargeback_minor);
    v_fee_delta := GREATEST(0,COALESCE(NEW.provider_fee_minor,0)-COALESCE(OLD.provider_fee_minor,0));
  END IF;

  IF v_refund_delta>0 THEN
    PERFORM app_private.post_pharmacy_dispatch_financial_event(
      'pharmacy-payment:'||NEW.id::text||':refund:'||
        (NEW.provider_amount_refunded_minor-v_refund_delta)::text||':'||
        NEW.provider_amount_refunded_minor::text,
      'payment_refunded',NEW.dispatch_request_id,NEW.id,NEW.currency,
      v_refund_delta,'contra_revenue','mercadopago_receivable',
      NEW.provider_payment_id,jsonb_build_object('provider_refunded_total_minor',NEW.provider_amount_refunded_minor)
    );
  END IF;

  IF v_chargeback_delta>0 THEN
    PERFORM app_private.post_pharmacy_dispatch_financial_event(
      'pharmacy-payment:'||NEW.id::text||':chargeback:'||
        (NEW.provider_chargeback_minor-v_chargeback_delta)::text||':'||
        NEW.provider_chargeback_minor::text,
      'payment_chargeback',NEW.dispatch_request_id,NEW.id,NEW.currency,
      v_chargeback_delta,'chargeback_loss','mercadopago_receivable',
      NEW.provider_payment_id,jsonb_build_object('provider_chargeback_total_minor',NEW.provider_chargeback_minor)
    );
  END IF;

  IF v_fee_delta>0 THEN
    PERFORM app_private.post_pharmacy_dispatch_financial_event(
      'pharmacy-payment:'||NEW.id::text||':psp-fee:'||
        (COALESCE(NEW.provider_fee_minor,0)-v_fee_delta)::text||':'||
        COALESCE(NEW.provider_fee_minor,0)::text,
      'psp_fee',NEW.dispatch_request_id,NEW.id,NEW.currency,
      v_fee_delta,'psp_fee_expense','mercadopago_receivable',
      NEW.provider_payment_id,jsonb_build_object('provider_fee_total_minor',NEW.provider_fee_minor)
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
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_amount bigint;
  v_request_id uuid;
  v_currency text;
BEGIN
  IF COALESCE(NEW.metadata->>'source','') <> 'pharmacy_dispatch'
     OR NEW.dispatch_request_id IS NULL THEN
    RETURN NEW;
  END IF;
  v_amount := round(NEW.gross_amount)::bigint;
  v_request_id := NEW.dispatch_request_id;
  v_currency := NEW.currency;
  IF v_amount<=0 OR v_currency NOT IN ('BRL','ARS') THEN
    RETURN NEW;
  END IF;

  IF TG_OP='INSERT' THEN
    PERFORM app_private.post_pharmacy_dispatch_financial_event(
      'pharmacy-doctor-earning:'||NEW.id::text||':accrued',
      'doctor_fee_accrued',v_request_id,NULL,v_currency,v_amount,
      'clinical_service_cost','doctor_payable',NULL,
      jsonb_build_object('doctor_earning_id',NEW.id,'doctor_id',NEW.doctor_id)
    );
  END IF;

  IF NEW.status='paid' AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
    PERFORM app_private.post_pharmacy_dispatch_financial_event(
      'pharmacy-doctor-earning:'||NEW.id::text||':paid',
      'doctor_fee_paid',v_request_id,NULL,v_currency,v_amount,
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
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NEW.status IN ('eligible','paid') AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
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
      NEW.payment_reference,jsonb_build_object('commission_id',NEW.id,'partner_id',NEW.referral_partner_id)
    );
  ELSIF NEW.status='reversed' AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
    IF TG_OP='UPDATE' AND OLD.status='paid' THEN
      PERFORM app_private.post_pharmacy_dispatch_financial_event(
        'pharmacy-partner-commission:'||NEW.id::text||':recovery',
        'partner_commission_recovery',NEW.dispatch_request_id,NEW.dispatch_payment_id,
        NEW.currency,NEW.amount_minor,'partner_recovery_receivable','partner_recovery_income',
        NEW.payment_reference,jsonb_build_object('commission_id',NEW.id,'partner_id',NEW.referral_partner_id)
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

-- Backfill legacy terminal payment rows that predate the new evidence counters.
-- The financial-ledger trigger posts only the provider-confirmed reversal delta.
UPDATE public.pharmacy_dispatch_payments
SET provider_amount_refunded_minor=amount_minor
WHERE status='refunded' AND provider_amount_refunded_minor=0;
UPDATE public.pharmacy_dispatch_payments
SET provider_chargeback_minor=amount_minor
WHERE status='charged_back' AND provider_chargeback_minor=0;

-- Backfill already-known commercial events. event_key uniqueness makes replay safe.
DO $backfill$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT p.id,p.dispatch_request_id,p.amount_minor,p.currency,p.provider_payment_id
    FROM public.pharmacy_dispatch_payments p
    WHERE p.status IN ('approved','partially_refunded','refunded','charged_back')
      AND p.provider_payment_id IS NOT NULL
  LOOP
    PERFORM app_private.post_pharmacy_dispatch_financial_event(
      'pharmacy-payment:'||r.id::text||':captured',
      'payment_captured',r.dispatch_request_id,r.id,r.currency,r.amount_minor,
      'mercadopago_receivable','consultation_revenue',r.provider_payment_id,
      jsonb_build_object('backfill',true)
    );
  END LOOP;

  FOR r IN
    SELECT e.id,e.dispatch_request_id,e.gross_amount,e.currency,e.doctor_id,e.status
    FROM public.doctor_earnings e
    WHERE e.dispatch_request_id IS NOT NULL
      AND COALESCE(e.metadata->>'source','')='pharmacy_dispatch'
  LOOP
    PERFORM app_private.post_pharmacy_dispatch_financial_event(
      'pharmacy-doctor-earning:'||r.id::text||':accrued',
      'doctor_fee_accrued',r.dispatch_request_id,NULL,r.currency,
      round(r.gross_amount)::bigint,'clinical_service_cost','doctor_payable',
      NULL,jsonb_build_object('backfill',true,'doctor_earning_id',r.id,'doctor_id',r.doctor_id)
    );
    IF r.status='paid' THEN
      PERFORM app_private.post_pharmacy_dispatch_financial_event(
        'pharmacy-doctor-earning:'||r.id::text||':paid',
        'doctor_fee_paid',r.dispatch_request_id,NULL,r.currency,
        round(r.gross_amount)::bigint,'doctor_payable','payout_clearing',
        NULL,jsonb_build_object('backfill',true,'doctor_earning_id',r.id,'doctor_id',r.doctor_id)
      );
    END IF;
  END LOOP;

  FOR r IN
    SELECT c.id,c.dispatch_request_id,c.dispatch_payment_id,c.currency,c.amount_minor,
           c.referral_partner_id,c.status,c.payment_reference
    FROM public.commercial_referral_commissions c
  LOOP
    IF r.status IN ('eligible','paid') THEN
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
    END IF;
  END LOOP;
END;
$backfill$;

COMMENT ON TABLE public.pharmacy_dispatch_financial_events IS
  'Append-only financial event journal for pharmacy dispatch payments, doctor fees, referral commissions, PSP refunds, chargebacks and provider fees. Events are idempotent and each event posts balanced debit/credit entries.';
COMMENT ON TABLE public.pharmacy_dispatch_financial_entries IS
  'Balanced minor-unit debit/credit postings. Does not imply bank settlement or net profit.';

COMMIT;
