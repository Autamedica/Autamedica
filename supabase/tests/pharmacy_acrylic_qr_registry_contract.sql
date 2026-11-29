-- Contract test: physical acrylic QR tokens are opaque, revocable and server-only.
-- Run only in the disposable migration-replay database.
BEGIN;
DO $qr_contract$
DECLARE
  v_dispatch text := lower(pg_get_functiondef('app_private.guard_dispatch_acrylic_qr_immutable()'::regprocedure));
  v_payment text := lower(pg_get_functiondef('app_private.sync_dispatch_payment_acrylic_qr()'::regprocedure));
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname='pharmacy_acrylic_qr_codes' AND c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'Acrylic QR registry must exist with RLS enabled';
  END IF;

  IF has_table_privilege('anon','public.pharmacy_acrylic_qr_codes','SELECT')
     OR has_table_privilege('authenticated','public.pharmacy_acrylic_qr_codes','SELECT')
     OR has_table_privilege('anon','public.pharmacy_acrylic_qr_codes','INSERT')
     OR has_table_privilege('authenticated','public.pharmacy_acrylic_qr_codes','INSERT') THEN
    RAISE EXCEPTION 'Acrylic QR registry must not be directly accessible to client roles';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='pharmacy_dispatch_requests'
      AND column_name='pharmacy_acrylic_qr_id'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='pharmacy_dispatch_payments'
      AND column_name='pharmacy_acrylic_qr_id'
  ) THEN
    RAISE EXCEPTION 'Request and payment must retain the same acrylic QR identity';
  END IF;

  IF position('pharmacy_acrylic_qr_id' IN v_dispatch)=0
     OR position('referral_source_code' IN v_dispatch)=0
     OR position('immutable' IN v_dispatch)=0 THEN
    RAISE EXCEPTION 'Dispatch QR attribution must be immutable after intake';
  END IF;

  IF position('pharmacy_dispatch_requests' IN v_payment)=0
     OR position('pharmacy_acrylic_qr_id' IN v_payment)=0
     OR position('referral_source_code' IN v_payment)=0
     OR position('mismatch' IN v_payment)=0 THEN
    RAISE EXCEPTION 'Payment QR identity must be copied from its source dispatch';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='public.pharmacy_dispatch_requests'::regclass
      AND tgname='trg_guard_dispatch_acrylic_qr_immutable' AND NOT tgisinternal
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='public.pharmacy_dispatch_payments'::regclass
      AND tgname='trg_sync_dispatch_payment_acrylic_qr' AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'Acrylic QR integrity triggers are missing';
  END IF;
END;
$qr_contract$;
ROLLBACK;
