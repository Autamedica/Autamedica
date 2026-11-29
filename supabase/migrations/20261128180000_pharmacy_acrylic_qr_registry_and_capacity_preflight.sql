BEGIN;

-- One opaque 256-bit bearer token per physical acrylic. Only its SHA-256 digest
-- is stored; source_code is a non-secret stable analytics identifier.
CREATE TABLE IF NOT EXISTS public.pharmacy_acrylic_qr_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pharmacy_id uuid NOT NULL REFERENCES public.pharmacies(id) ON DELETE RESTRICT,
  label text NOT NULL CHECK (length(btrim(label)) BETWEEN 2 AND 100),
  source_code text NOT NULL UNIQUE CHECK (source_code ~ '^[0-9A-F]{32}$'),
  token_sha256 text NOT NULL UNIQUE CHECK (token_sha256 ~ '^[0-9a-f]{64}$'),
  active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  CHECK ((active AND revoked_at IS NULL) OR (NOT active AND revoked_at IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS idx_pharmacy_acrylic_qr_pharmacy_active
  ON public.pharmacy_acrylic_qr_codes(pharmacy_id, created_at DESC)
  WHERE active IS TRUE;

ALTER TABLE public.pharmacy_acrylic_qr_codes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pharmacy_acrylic_qr_codes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.pharmacy_acrylic_qr_codes TO service_role;

ALTER TABLE public.pharmacy_dispatch_requests
  ADD COLUMN IF NOT EXISTS pharmacy_acrylic_qr_id uuid
  REFERENCES public.pharmacy_acrylic_qr_codes(id) ON DELETE RESTRICT;

ALTER TABLE public.pharmacy_dispatch_payments
  ADD COLUMN IF NOT EXISTS pharmacy_acrylic_qr_id uuid
  REFERENCES public.pharmacy_acrylic_qr_codes(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_dispatch_requests_acrylic_qr
  ON public.pharmacy_dispatch_requests(pharmacy_acrylic_qr_id)
  WHERE pharmacy_acrylic_qr_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_dispatch_payments_acrylic_qr
  ON public.pharmacy_dispatch_payments(pharmacy_acrylic_qr_id)
  WHERE pharmacy_acrylic_qr_id IS NOT NULL;

CREATE OR REPLACE FUNCTION app_private.guard_dispatch_acrylic_qr_immutable()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
BEGIN
  IF NEW.pharmacy_acrylic_qr_id IS DISTINCT FROM OLD.pharmacy_acrylic_qr_id
     OR NEW.referral_source_code IS DISTINCT FROM OLD.referral_source_code
     OR NEW.pharmacy_id IS DISTINCT FROM OLD.pharmacy_id THEN
    RAISE EXCEPTION 'dispatch_acrylic_qr_attribution_immutable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION app_private.guard_dispatch_acrylic_qr_immutable()
  FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_guard_dispatch_acrylic_qr_immutable ON public.pharmacy_dispatch_requests;
CREATE TRIGGER trg_guard_dispatch_acrylic_qr_immutable
BEFORE UPDATE ON public.pharmacy_dispatch_requests
FOR EACH ROW EXECUTE FUNCTION app_private.guard_dispatch_acrylic_qr_immutable();

CREATE OR REPLACE FUNCTION app_private.sync_dispatch_payment_acrylic_qr()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
  v_qr_id uuid;
  v_source_code text;
BEGIN
  SELECT r.pharmacy_acrylic_qr_id, r.referral_source_code
    INTO v_qr_id, v_source_code
  FROM public.pharmacy_dispatch_requests r
  WHERE r.id = NEW.dispatch_request_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'dispatch_request_not_found_for_payment' USING ERRCODE='23503';
  END IF;
  IF NEW.pharmacy_acrylic_qr_id IS NOT NULL
     AND NEW.pharmacy_acrylic_qr_id IS DISTINCT FROM v_qr_id THEN
    RAISE EXCEPTION 'payment_acrylic_qr_mismatch' USING ERRCODE='23514';
  END IF;
  IF NEW.referral_source_code IS NOT NULL
     AND NEW.referral_source_code IS DISTINCT FROM v_source_code THEN
    RAISE EXCEPTION 'payment_qr_source_mismatch' USING ERRCODE='23514';
  END IF;
  NEW.pharmacy_acrylic_qr_id := v_qr_id;
  NEW.referral_source_code := v_source_code;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION app_private.sync_dispatch_payment_acrylic_qr()
  FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_sync_dispatch_payment_acrylic_qr ON public.pharmacy_dispatch_payments;
CREATE TRIGGER trg_sync_dispatch_payment_acrylic_qr
BEFORE INSERT OR UPDATE OF dispatch_request_id, pharmacy_acrylic_qr_id, referral_source_code
ON public.pharmacy_dispatch_payments
FOR EACH ROW EXECUTE FUNCTION app_private.sync_dispatch_payment_acrylic_qr();

COMMENT ON TABLE public.pharmacy_acrylic_qr_codes IS
  'Server-resolved, revocable opaque QR registry. One row per physical acrylic; never a kiosk/device identity.';
COMMENT ON COLUMN public.pharmacy_dispatch_requests.pharmacy_acrylic_qr_id IS
  'Immutable physical acrylic attribution; NULL for direct access.';
COMMENT ON COLUMN public.pharmacy_dispatch_payments.pharmacy_acrylic_qr_id IS
  'Copied from the originating dispatch request by a database trigger.';

COMMIT;
