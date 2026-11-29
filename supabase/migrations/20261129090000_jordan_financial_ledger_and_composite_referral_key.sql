BEGIN;

ALTER TABLE public.pharmacy_dispatch_payments
  ADD COLUMN IF NOT EXISTS provider_amount_refunded_minor bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS provider_chargeback_minor bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS provider_fee_minor bigint;

ALTER TABLE public.pharmacy_dispatch_payments
  DROP CONSTRAINT IF EXISTS pharmacy_dispatch_payments_status_check;
ALTER TABLE public.pharmacy_dispatch_payments
  ADD CONSTRAINT pharmacy_dispatch_payments_status_check CHECK (status IN (
    'initializing','pending','approved','partially_refunded','refunded',
    'charged_back','rejected','cancelled','failed'
  ));
ALTER TABLE public.pharmacy_dispatch_payments
  ADD CONSTRAINT pharmacy_dispatch_payments_provider_refunded_minor_check
    CHECK (provider_amount_refunded_minor BETWEEN 0 AND amount_minor),
  ADD CONSTRAINT pharmacy_dispatch_payments_provider_chargeback_minor_check
    CHECK (provider_chargeback_minor BETWEEN 0 AND amount_minor),
  ADD CONSTRAINT pharmacy_dispatch_payments_provider_fee_minor_check
    CHECK (provider_fee_minor IS NULL OR provider_fee_minor>=0);

CREATE OR REPLACE FUNCTION public.guard_pharmacy_dispatch_payment()
RETURNS trigger LANGUAGE plpgsql
SET search_path='pg_catalog','public'
AS $function$
BEGIN
  IF NEW.dispatch_request_id IS DISTINCT FROM OLD.dispatch_request_id
     OR NEW.currency IS DISTINCT FROM OLD.currency
     OR NEW.provider IS DISTINCT FROM OLD.provider
     OR NEW.amount_minor IS DISTINCT FROM OLD.amount_minor
     OR (OLD.provider_preference_id IS NOT NULL AND NEW.provider_preference_id IS DISTINCT FROM OLD.provider_preference_id)
     OR (OLD.provider_payment_id IS NOT NULL AND NEW.provider_payment_id IS DISTINCT FROM OLD.provider_payment_id) THEN
    RAISE EXCEPTION 'pharmacy_payment_identity_immutable' USING ERRCODE='42501';
  END IF;
  IF OLD.status IN ('refunded','charged_back') AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'pharmacy_financial_terminal_state' USING ERRCODE='42501';
  END IF;
  IF OLD.status IN ('approved','partially_refunded')
     AND NEW.status IN ('initializing','pending','failed','rejected','cancelled') THEN
    RAISE EXCEPTION 'pharmacy_approved_payment_cannot_regress' USING ERRCODE='42501';
  END IF;
  NEW.updated_at:=now();
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION app_private.normalize_pharmacy_dispatch_phone(
  p_country text,p_value text
) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=''
AS $function$
  WITH raw AS (
    SELECT pg_catalog.regexp_replace(COALESCE(p_value,''),'[^0-9]','','g') AS digits
  ), normalized AS (
    SELECT CASE
      WHEN p_country IN ('BR','AR')
       AND pg_catalog.left(digits,2)=CASE WHEN p_country='BR' THEN '55' ELSE '54' END
       AND pg_catalog.length(digits) IN (12,13)
      THEN pg_catalog.substr(digits,3)
      ELSE digits
    END AS digits
    FROM raw
  )
  SELECT CASE WHEN digits ~ '^[0-9]{10,11}$' THEN digits ELSE NULL END
  FROM normalized;
$function$;

CREATE OR REPLACE FUNCTION app_private.normalize_pharmacy_dispatch_document(
  p_country text,p_value text
) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=''
AS $function$
  SELECT CASE
    WHEN p_country='BR' AND digits ~ '^[0-9]{11}$' THEN digits
    WHEN p_country='AR' AND digits ~ '^[0-9]{5,10}$' THEN digits
    ELSE NULL
  END
  FROM (
    SELECT pg_catalog.regexp_replace(COALESCE(p_value,''),'[^0-9]','','g') AS digits
  ) normalized;
$function$;

REVOKE ALL ON FUNCTION app_private.normalize_pharmacy_dispatch_phone(text,text)
  FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION app_private.normalize_pharmacy_dispatch_document(text,text)
  FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.sync_pharmacy_referral_commission()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path='pg_catalog','public','app_private'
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
  v_prior_paid boolean:=false;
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

    IF v_partner IS NULL OR v_partner_active IS DISTINCT FROM TRUE THEN RETURN NEW; END IF;

    SELECT currency,consultation_price_minor,partner_commission_minor
      INTO v_currency,v_consultation_minor,v_commission_minor
    FROM public.pharmacy_dispatch_pricing_configs
    WHERE country_code=v_country;

    IF NOT FOUND OR NEW.currency IS DISTINCT FROM v_currency
       OR NEW.amount_minor IS DISTINCT FROM v_consultation_minor
       OR NEW.paid_at IS NULL OR v_commission_minor<=0
       OR NOT (
         (NEW.provider='mercadopago' AND NEW.provider_payment_id IS NOT NULL
          AND length(NEW.provider_payment_id) BETWEEN 1 AND 20
          AND pg_catalog.translate(NEW.provider_payment_id,'0123456789','')='')
         OR (NEW.provider='mercadopago'
             AND left(COALESCE(NEW.provider_payment_id,''),16)='MANUAL_OVERRIDE_'
             AND NULLIF(NEW.metadata->>'manual_override_by','') IS NOT NULL
             AND NULLIF(NEW.metadata->>'manual_override_at','') IS NOT NULL)
       ) THEN RETURN NEW; END IF;

    v_phone:=app_private.normalize_pharmacy_dispatch_phone(v_country,v_phone);
    IF v_phone IS NULL OR v_document IS NULL THEN RETURN NEW; END IF;

    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtext(v_country),
      pg_catalog.hashtext(v_document||':'||v_phone)
    );

    SELECT EXISTS (
      SELECT 1
      FROM public.pharmacy_dispatch_payments pp
      JOIN public.pharmacy_dispatch_requests pr ON pr.id=pp.dispatch_request_id
      WHERE pp.dispatch_request_id<>NEW.dispatch_request_id
        AND pp.status IN ('approved','partially_refunded','refunded','charged_back')
        AND pr.care_country=v_country
        AND app_private.normalize_pharmacy_dispatch_phone(pr.care_country,pr.patient_phone)=v_phone
        AND COALESCE(
          app_private.normalize_pharmacy_dispatch_document(pr.care_country,pr.patient_cpf),
          app_private.normalize_pharmacy_dispatch_document(pr.care_country,pr.patient_dni)
        )=v_document
    ) INTO v_prior_paid;

    IF v_prior_paid THEN RETURN NEW; END IF;

    INSERT INTO public.commercial_referral_commissions(
      dispatch_request_id,dispatch_payment_id,referral_partner_id,
      amount_minor,currency,status,eligible_at,metadata
    ) VALUES (
      NEW.dispatch_request_id,NEW.id,v_partner,v_commission_minor,v_currency,
      'eligible',now(),jsonb_build_object(
        'care_country',v_country,'identity_key_version',1,
        'payment_provenance',CASE
          WHEN left(COALESCE(NEW.provider_payment_id,''),16)='MANUAL_OVERRIDE_'
          THEN 'manual_counter_override' ELSE 'mercadopago' END,
        'manual_override_by',NEW.metadata->>'manual_override_by',
        'manual_override_at',NEW.metadata->>'manual_override_at'
      )
    ) ON CONFLICT(dispatch_request_id) DO NOTHING;

  ELSIF NEW.status IN ('partially_refunded','refunded','charged_back','cancelled','rejected') THEN
    UPDATE public.commercial_referral_commissions
       SET status='reversed',reversed_at=now()
     WHERE dispatch_payment_id=NEW.id AND status IN ('eligible','paid');
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.sync_pharmacy_referral_commission() FROM PUBLIC,anon,authenticated;

CREATE TABLE IF NOT EXISTS public.pharmacy_dispatch_financial_events(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_key text NOT NULL UNIQUE,
  event_type text NOT NULL CHECK(event_type IN (
    'payment_captured','payment_refunded','payment_chargeback','psp_fee',
    'doctor_fee_accrued','doctor_fee_paid',
    'partner_commission_accrued','partner_commission_paid',
    'partner_commission_reversed','partner_commission_recovery'
  )),
  dispatch_request_id uuid REFERENCES public.pharmacy_dispatch_requests(id) ON DELETE RESTRICT,
  dispatch_payment_id uuid REFERENCES public.pharmacy_dispatch_payments(id) ON DELETE RESTRICT,
  currency text NOT NULL CHECK(currency IN ('BRL','ARS')),
  amount_minor bigint NOT NULL CHECK(amount_minor>0),
  evidence_reference text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.pharmacy_dispatch_financial_entries(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.pharmacy_dispatch_financial_events(id) ON DELETE RESTRICT,
  account_code text NOT NULL,
  debit_minor bigint NOT NULL DEFAULT 0 CHECK(debit_minor>=0),
  credit_minor bigint NOT NULL DEFAULT 0 CHECK(credit_minor>=0),
  currency text NOT NULL CHECK(currency IN ('BRL','ARS')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK((debit_minor>0 AND credit_minor=0) OR (credit_minor>0 AND debit_minor=0)),
  UNIQUE(event_id,account_code)
);

CREATE INDEX IF NOT EXISTS idx_pharmacy_financial_events_dispatch
  ON public.pharmacy_dispatch_financial_events(dispatch_request_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pharmacy_financial_events_payment
  ON public.pharmacy_dispatch_financial_events(dispatch_payment_id,created_at DESC);

ALTER TABLE public.pharmacy_dispatch_financial_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pharmacy_dispatch_financial_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.pharmacy_dispatch_financial_events FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON TABLE public.pharmacy_dispatch_financial_entries FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON TABLE public.pharmacy_dispatch_financial_events TO service_role;
GRANT SELECT ON TABLE public.pharmacy_dispatch_financial_entries TO service_role;

CREATE OR REPLACE FUNCTION app_private.post_pharmacy_dispatch_financial_event(
  p_event_key text,p_event_type text,p_request_id uuid,p_payment_id uuid,
  p_currency text,p_amount_minor bigint,p_debit_account text,p_credit_account text,
  p_evidence_reference text DEFAULT NULL,p_metadata jsonb DEFAULT '{}'::jsonb
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE v_event_id uuid;
BEGIN
  IF p_event_key IS NULL OR length(p_event_key)<8
     OR p_event_type IS NULL OR p_currency NOT IN ('BRL','ARS')
     OR p_amount_minor IS NULL OR p_amount_minor<=0
     OR p_debit_account IS NULL OR p_debit_account=''
     OR p_credit_account IS NULL OR p_credit_account=''
     OR p_debit_account=p_credit_account THEN
    RAISE EXCEPTION 'invalid_pharmacy_financial_ledger_event' USING ERRCODE='22023';
  END IF;

  INSERT INTO public.pharmacy_dispatch_financial_events(
    event_key,event_type,dispatch_request_id,dispatch_payment_id,currency,
    amount_minor,evidence_reference,metadata
  ) VALUES (
    p_event_key,p_event_type,p_request_id,p_payment_id,p_currency,p_amount_minor,
    p_evidence_reference,COALESCE(p_metadata,'{}'::jsonb)
  ) ON CONFLICT(event_key) DO NOTHING RETURNING id INTO v_event_id;

  IF v_event_id IS NULL THEN RETURN false; END IF;

  INSERT INTO public.pharmacy_dispatch_financial_entries(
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

COMMIT;
