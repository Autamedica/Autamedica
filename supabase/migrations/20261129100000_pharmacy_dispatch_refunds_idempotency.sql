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
  currency text NOT NULL CONSTRAINT pharmacy_dispatch_refunds_brazil_only_ck CHECK (currency = 'BRL'),
  status text NOT NULL DEFAULT 'processing'
    CHECK (status IN ('processing','pending','approved','rejected','failed','partially_refunded','chargeback')),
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

-- A payment may require another explicitly numbered attempt only after a
-- provider rejection/failure. Each attempt has its own immutable idempotency key.
CREATE TABLE IF NOT EXISTS public.pharmacy_dispatch_refund_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  refund_id uuid NOT NULL REFERENCES public.pharmacy_dispatch_refunds(id) ON DELETE RESTRICT,
  attempt_no integer NOT NULL CHECK (attempt_no > 0),
  idempotency_key text NOT NULL UNIQUE CHECK (length(idempotency_key) BETWEEN 16 AND 96),
  provider_refund_id text UNIQUE,
  status text NOT NULL DEFAULT 'processing'
    CHECK (status IN ('processing','pending','approved','rejected','failed')),
  provider_status_detail text,
  provider_response jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  UNIQUE (refund_id, attempt_no)
);

ALTER TABLE public.pharmacy_dispatch_refund_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.pharmacy_dispatch_refund_attempts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.pharmacy_dispatch_refund_attempts TO service_role;

CREATE INDEX IF NOT EXISTS idx_pharmacy_dispatch_refund_attempts_latest
  ON public.pharmacy_dispatch_refund_attempts(refund_id, attempt_no DESC);

ALTER TABLE public.pharmacy_dispatch_refunds ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.pharmacy_dispatch_refunds FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.pharmacy_dispatch_refunds TO service_role;

CREATE OR REPLACE FUNCTION public.enforce_br_pharmacy_dispatch_refund()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_request public.pharmacy_dispatch_requests%ROWTYPE;
  v_payment public.pharmacy_dispatch_payments%ROWTYPE;
BEGIN
  SELECT * INTO v_request
  FROM public.pharmacy_dispatch_requests
  WHERE id = NEW.dispatch_request_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'pharmacy_refund_request_not_found' USING ERRCODE='23503';
  END IF;

  SELECT * INTO v_payment
  FROM public.pharmacy_dispatch_payments
  WHERE id = NEW.dispatch_payment_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'pharmacy_refund_payment_not_found' USING ERRCODE='23503';
  END IF;

  IF v_request.care_country IS DISTINCT FROM 'BR'
     OR NEW.currency IS DISTINCT FROM 'BRL'
     OR v_payment.currency IS DISTINCT FROM 'BRL'
     OR v_payment.dispatch_request_id IS DISTINCT FROM v_request.id
     OR v_payment.provider IS DISTINCT FROM 'mercadopago'
     OR v_payment.provider_payment_id IS NULL
     OR length(v_payment.provider_payment_id) NOT BETWEEN 1 AND 20
     OR v_payment.provider_payment_id ~ '[^0-9]'
     OR v_payment.status NOT IN ('approved','partially_refunded')
     OR NEW.amount_minor > v_payment.amount_minor THEN
    RAISE EXCEPTION 'pharmacy_refund_requires_verified_brazil_payment'
      USING ERRCODE='23514';
  END IF;

  IF v_request.status::text NOT IN ('cancelled','expired')
     OR v_request.assigned_doctor_id IS NOT NULL
     OR v_request.call_id IS NOT NULL
     OR v_request.call_started_at IS NOT NULL THEN
    RAISE EXCEPTION 'pharmacy_refund_requires_pre_assignment_cancellation'
      USING ERRCODE='23514';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.enforce_br_pharmacy_dispatch_refund()
  FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_enforce_br_pharmacy_dispatch_refund
  ON public.pharmacy_dispatch_refunds;
CREATE TRIGGER trg_enforce_br_pharmacy_dispatch_refund
BEFORE INSERT ON public.pharmacy_dispatch_refunds
FOR EACH ROW EXECUTE FUNCTION public.enforce_br_pharmacy_dispatch_refund();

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

-- Patient cancellation of a paid, still-unassigned request must enter the same
-- human refund workflow. Cancellation itself never calls Mercado Pago.
CREATE UNIQUE INDEX IF NOT EXISTS admin_approval_cancelled_paid_dispatch_request_key
  ON public.admin_approval_decisions ((payload->>'dispatch_request_id'))
  WHERE payload->>'action_type' = 'cancelled_paid_dispatch';

CREATE OR REPLACE FUNCTION public.queue_cancelled_paid_dispatch_refund_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_payment public.pharmacy_dispatch_payments%ROWTYPE;
BEGIN
  IF NEW.care_country IS DISTINCT FROM 'BR'
     OR NEW.status::text <> 'cancelled'
     OR OLD.status::text NOT IN ('searching','expired')
     OR NEW.assigned_doctor_id IS NOT NULL
     OR NEW.call_id IS NOT NULL
     OR NEW.call_started_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_payment
  FROM public.pharmacy_dispatch_payments p
  WHERE p.dispatch_request_id = NEW.id
    AND p.status = 'approved'
    AND p.provider = 'mercadopago'
    AND p.provider_payment_id IS NOT NULL
    AND p.provider_payment_id ~ '^[0-9]{1,20}$'
    AND p.paid_at IS NOT NULL
  ORDER BY p.paid_at DESC NULLS LAST, p.created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN RETURN NEW; END IF;

  -- An existing expiry decision already owns this paid request.
  IF EXISTS (
    SELECT 1 FROM public.admin_approval_decisions d
    WHERE d.payload->>'dispatch_request_id' = NEW.id::text
      AND d.payload->>'action_type' = 'expired_paid_dispatch'
      AND d.status = 'PENDING_HUMAN_APPROVAL'
  ) THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.admin_approval_decisions
    (domain, status, proposed_by, summary, risk_reason, impact_scope, payload)
  VALUES
    ('money', 'PENDING_HUMAN_APPROVAL', 'system',
     'Solicitud pagada cancelada antes de la asignación',
     'Solo se admite cancelación previa a asignación/llamada; debe resolverse el pago con evidencia del PSP',
     'Farmacia Express; revisión administrativa y posible reembolso',
     jsonb_build_object(
       'action_type', 'cancelled_paid_dispatch',
       'dispatch_request_id', NEW.id,
       'payment_id', v_payment.id,
       'mp_payment_id', v_payment.provider_payment_id,
       'amount_minor', v_payment.amount_minor,
       'currency', v_payment.currency,
       'care_country', NEW.care_country
     ))
  ON CONFLICT ((payload->>'dispatch_request_id'))
    WHERE payload->>'action_type' = 'cancelled_paid_dispatch'
  DO NOTHING;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.queue_cancelled_paid_dispatch_refund_review()
  FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_queue_cancelled_paid_dispatch_refund_review
  ON public.pharmacy_dispatch_requests;
CREATE TRIGGER trg_queue_cancelled_paid_dispatch_refund_review
AFTER UPDATE OF status ON public.pharmacy_dispatch_requests
FOR EACH ROW
WHEN (NEW.status::text = 'cancelled')
EXECUTE FUNCTION public.queue_cancelled_paid_dispatch_refund_review();

-- Also catch the race where payment approval arrives AFTER patient cancellation.
CREATE OR REPLACE FUNCTION public.queue_late_paid_cancelled_dispatch_refund_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_request public.pharmacy_dispatch_requests%ROWTYPE;
BEGIN
  IF NEW.status <> 'approved'
     OR (TG_OP = 'UPDATE' AND OLD.status = NEW.status)
     OR NEW.provider <> 'mercadopago'
     OR NEW.provider_payment_id IS NULL
     OR NEW.provider_payment_id !~ '^[0-9]{1,20}$'
     OR NEW.paid_at IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_request
  FROM public.pharmacy_dispatch_requests r
  WHERE r.id = NEW.dispatch_request_id
    AND r.care_country = 'BR'
    AND r.status::text = 'cancelled'
    AND r.assigned_doctor_id IS NULL
    AND r.call_id IS NULL
    AND r.call_started_at IS NULL;
  IF NOT FOUND THEN RETURN NEW; END IF;

  INSERT INTO public.admin_approval_decisions
    (domain, status, proposed_by, summary, risk_reason, impact_scope, payload)
  VALUES
    ('money', 'PENDING_HUMAN_APPROVAL', 'system',
     'Pago confirmado después de cancelar la solicitud',
     'El proveedor confirmó un cobro para una solicitud ya cancelada; requiere revisión financiera',
     'Farmacia Express; revisión administrativa y posible reembolso',
     jsonb_build_object(
       'action_type', 'cancelled_paid_dispatch',
       'dispatch_request_id', v_request.id,
       'payment_id', NEW.id,
       'mp_payment_id', NEW.provider_payment_id,
       'amount_minor', NEW.amount_minor,
       'currency', NEW.currency,
       'care_country', v_request.care_country,
       'late_payment_after_cancellation', true
     ))
  ON CONFLICT ((payload->>'dispatch_request_id'))
    WHERE payload->>'action_type' = 'cancelled_paid_dispatch'
  DO NOTHING;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.queue_late_paid_cancelled_dispatch_refund_review()
  FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_queue_late_paid_cancelled_dispatch_refund_review
  ON public.pharmacy_dispatch_payments;
CREATE TRIGGER trg_queue_late_paid_cancelled_dispatch_refund_review
AFTER INSERT OR UPDATE OF status ON public.pharmacy_dispatch_payments
FOR EACH ROW
WHEN (NEW.status = 'approved')
EXECUTE FUNCTION public.queue_late_paid_cancelled_dispatch_refund_review();

COMMENT ON TABLE public.pharmacy_dispatch_refunds IS
  'Idempotent refund workflow per pharmacy payment. Partial refunds and chargebacks remain distinct from a fully confirmed refund.';
COMMENT ON TABLE public.pharmacy_dispatch_refund_attempts IS
  'Immutable-key provider attempts. A new key is created only after a terminal provider rejection/failure.';

COMMIT;
