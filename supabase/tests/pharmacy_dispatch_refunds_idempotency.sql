-- Contract test: refund operations are private, immutable and idempotent by payment/key.
-- Run only in the disposable migration-replay database.
BEGIN;
DO $refund_contract$
DECLARE
  v_guard text := lower(pg_get_functiondef('public.guard_pharmacy_dispatch_refund()'::regprocedure));
  v_cancel_guard text := lower(pg_get_functiondef('public.queue_cancelled_paid_dispatch_refund_review()'::regprocedure));
  v_late_guard text := lower(pg_get_functiondef('public.queue_late_paid_cancelled_dispatch_refund_review()'::regprocedure));
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname='pharmacy_dispatch_refunds' AND c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'Refund table must exist with RLS enabled';
  END IF;

  IF has_table_privilege('anon','public.pharmacy_dispatch_refunds','SELECT')
     OR has_table_privilege('authenticated','public.pharmacy_dispatch_refunds','SELECT')
     OR has_table_privilege('anon','public.pharmacy_dispatch_refunds','INSERT')
     OR has_table_privilege('authenticated','public.pharmacy_dispatch_refunds','INSERT') THEN
    RAISE EXCEPTION 'Refund table must not be directly accessible to client roles';
  END IF;

  IF position('idempotency_key' IN v_guard)=0
     OR position('dispatch_payment_id' IN v_guard)=0
     OR position('pharmacy_refund_identity_immutable' IN v_guard)=0
     OR position('pharmacy_refund_approved_terminal' IN v_guard)=0 THEN
    RAISE EXCEPTION 'Refund guard must protect identity and terminal provider-confirmed success';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.pharmacy_dispatch_refunds'::regclass
      AND conname='pharmacy_dispatch_refunds_supported_currency_ck'
  ) THEN
    RAISE EXCEPTION 'D6 refund table must restrict currency to supported AR/BR rails (ARS/BRL)';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='public.pharmacy_dispatch_refunds'::regclass
      AND tgname='trg_enforce_br_pharmacy_dispatch_refund' AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'D6 payment and pre-assignment insert guard is missing';
  END IF;

  IF position('v_request.care_country = ''br''' IN
       lower(pg_get_functiondef('public.enforce_br_pharmacy_dispatch_refund()'::regprocedure)))=0
     OR position('v_request.care_country = ''ar''' IN
       lower(pg_get_functiondef('public.enforce_br_pharmacy_dispatch_refund()'::regprocedure)))=0
     OR position('v_payment.provider_payment_id' IN
       lower(pg_get_functiondef('public.enforce_br_pharmacy_dispatch_refund()'::regprocedure)))=0
     OR position('v_request.assigned_doctor_id' IN
       lower(pg_get_functiondef('public.enforce_br_pharmacy_dispatch_refund()'::regprocedure)))=0
     OR position('v_request.call_id' IN
       lower(pg_get_functiondef('public.enforce_br_pharmacy_dispatch_refund()'::regprocedure)))=0 THEN
    RAISE EXCEPTION 'D6 DB guard must bind refund to verified AR/BR country-currency payment and pre-assignment request';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname='public' AND tablename='pharmacy_dispatch_refunds'
      AND indexdef ILIKE '%UNIQUE%dispatch_payment_id%'
  ) THEN
    RAISE EXCEPTION 'Only one idempotent full-refund operation is allowed per payment';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname='public' AND tablename='pharmacy_dispatch_refunds'
      AND indexdef ILIKE '%UNIQUE%idempotency_key%'
  ) THEN
    RAISE EXCEPTION 'Refund provider idempotency key must be unique';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='public.pharmacy_dispatch_refunds'::regclass
      AND tgname='trg_guard_pharmacy_dispatch_refund' AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'Refund immutability trigger is missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='public.pharmacy_dispatch_requests'::regclass
      AND tgname='trg_queue_cancelled_paid_dispatch_refund_review' AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'Paid cancellation must enqueue the administrative refund review';
  END IF;

  IF position('new.care_country not in (''br'', ''ar'')' IN v_cancel_guard)=0
     OR position('r.care_country in (''br'', ''ar'')' IN v_late_guard)=0 THEN
    RAISE EXCEPTION 'D6 refund approval triggers must enqueue supported BR/MLB and AR/MLA requests only';
  END IF;

  IF position('old.status' IN v_cancel_guard)=0
     OR position('searching' IN v_cancel_guard)=0
     OR position('expired' IN v_cancel_guard)=0
     OR position('assigned_doctor_id' IN v_cancel_guard)=0
     OR position('call_id' IN v_cancel_guard)=0
     OR position('call_started_at' IN v_cancel_guard)=0 THEN
    RAISE EXCEPTION 'Cancellation refund review must exclude assigned or called requests and non-patient lifecycle transitions';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc
    WHERE oid='public.queue_cancelled_paid_dispatch_refund_review()'::regprocedure
  ) THEN
    RAISE EXCEPTION 'Paid cancellation refund review trigger function is missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='public.pharmacy_dispatch_payments'::regclass
      AND tgname='trg_queue_late_paid_cancelled_dispatch_refund_review' AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'Late provider approval after cancellation must enqueue refund review';
  END IF;
  IF position('assigned_doctor_id' IN v_late_guard)=0
     OR position('call_id' IN v_late_guard)=0
     OR position('call_started_at' IN v_late_guard)=0 THEN
    RAISE EXCEPTION 'Late-payment refund review must exclude requests already assigned or called';
  END IF;

  IF to_regclass('public.pharmacy_dispatch_refund_attempts') IS NULL
     OR NOT EXISTS (
       SELECT 1 FROM pg_indexes
       WHERE schemaname='public' AND tablename='pharmacy_dispatch_refund_attempts'
         AND indexdef ILIKE '%UNIQUE%refund_id%attempt_no%'
     ) THEN
    RAISE EXCEPTION 'Retryable refund-attempt ledger with ordered unique attempts is missing';
  END IF;
  IF has_table_privilege('anon','public.pharmacy_dispatch_refund_attempts','SELECT')
     OR has_table_privilege('authenticated','public.pharmacy_dispatch_refund_attempts','SELECT') THEN
    RAISE EXCEPTION 'Refund attempts must not be exposed to client roles';
  END IF;
END;
$refund_contract$;
ROLLBACK;
