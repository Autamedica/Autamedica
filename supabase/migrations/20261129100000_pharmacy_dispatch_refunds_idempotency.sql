BEGIN;

-- One full provider-refund operation per pharmacy dispatch payment.
-- The stable idempotency key is persisted BEFORE contacting Mercado Pago so a
-- retry after a timeout reuses the same provider operation.
CREATE TABLE IF NOT EXISTS public.pharmacy_dispatch_refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dispatch_request_id uuid NOT NULL
    REFERENCES public.pharmacy_dispatch_requests(id) ON DELETE RESTRICT,
  dispatch_payment_id uuid NOT NULL UNIQUE
    REFERENCES public.pharmacy_dispatch_payments(id) ON DELETE RESTRICT,
  provider text NOT NULL CHECK (provider = 'mercadopago'),
  provider_refund_id text UNIQUE,
  idempotency_key text NOT NULL UNIQUE
    CHECK (length(idempotency_key) BETWEEN 16 AND 64),
  amount_minor integer NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL CHECK (currency IN ('BRL','ARS')),
  status text NOT NULL DEFAULT 'processing'
    CHECK (status IN ('processing','pending','approved','rejected','failed')),
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 8 AND 500),
  requested_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  provider_status_detail text,
  provider_response jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_pharmacy_dispatch_refunds_status
  ON public.pharmacy_dispatch_refunds(status, created_at DESC);

ALTER TABLE public.pharmacy_dispatch_refunds ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.pharmacy_dispatch_refunds FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.pharmacy_dispatch_refunds TO service_role;

CREATE OR REPLACE FUNCTION public.guard_pharmacy_dispatch_refund()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NEW.dispatch_request_id IS DISTINCT FROM OLD.dispatch_request_id
     OR NEW.dispatch_payment_id IS DISTINCT FROM OLD.dispatch_payment_id
     OR NEW.provider IS DISTINCT FROM OLD.provider
     OR NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key
     OR NEW.amount_minor IS DISTINCT FROM OLD.amount_minor
     OR NEW.currency IS DISTINCT FROM OLD.currency THEN
    RAISE EXCEPTION 'pharmacy_refund_identity_immutable' USING ERRCODE='42501';
  END IF;
  IF OLD.status = 'approved' AND NEW.status <> 'approved' THEN
    RAISE EXCEPTION 'pharmacy_refund_approved_terminal' USING ERRCODE='42501';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.guard_pharmacy_dispatch_refund()
  FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_guard_pharmacy_dispatch_refund
  ON public.pharmacy_dispatch_refunds;
CREATE TRIGGER trg_guard_pharmacy_dispatch_refund
BEFORE UPDATE ON public.pharmacy_dispatch_refunds
FOR EACH ROW EXECUTE FUNCTION public.guard_pharmacy_dispatch_refund();

COMMENT ON TABLE public.pharmacy_dispatch_refunds IS
  'Idempotent provider refund attempts for pharmacy dispatch payments. A local row is not proof of provider refund; approved requires provider evidence.';

COMMIT;
