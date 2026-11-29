BEGIN;

DO $$
DECLARE
  v_events oid := to_regclass('public.pharmacy_dispatch_payment_events');
  v_ledger oid := to_regclass('public.pharmacy_dispatch_financial_ledger');
  v_apply regprocedure := to_regprocedure(
    'public.apply_jordan_payment_evidence(uuid,text,text,text,integer,text,text,text,text,text,text,text,timestamptz,text,text,text,text,integer,integer)'
  );
  v_settle regprocedure := to_regprocedure(
    'public.record_jordan_commission_payout_reference(uuid,text,uuid)'
  );
  v_doctor_settle regprocedure := to_regprocedure(
    'public.record_jordan_doctor_payout_reference(uuid,text,uuid)'
  );
  v_match regprocedure := to_regprocedure('public.match_dispatch_doctors(uuid)');
  v_dispatch_approval_trigger regprocedure := to_regprocedure('public.dispatch_jordan_after_payment_approval()');
  v_apply_def text;
  v_settle_def text;
  v_doctor_settle_def text;
  v_match_def text;
  v_dispatch_trigger_def text;
  v_commission_def text;
  v_payment_constraint text;
  v_event_check text;
  v_ledger_status_check text;
BEGIN
  IF v_events IS NULL OR v_ledger IS NULL THEN
    RAISE EXCEPTION 'jordan_financial_ledger_tables_missing';
  END IF;

  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = v_events)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = v_ledger) THEN
    RAISE EXCEPTION 'jordan_financial_ledger_rls_disabled';
  END IF;

  IF has_table_privilege('anon', v_events, 'SELECT')
     OR has_table_privilege('authenticated', v_events, 'SELECT')
     OR has_table_privilege('anon', v_ledger, 'SELECT')
     OR has_table_privilege('authenticated', v_ledger, 'SELECT') THEN
    RAISE EXCEPTION 'jordan_financial_ledger_exposed_to_client_roles';
  END IF;

  IF NOT has_table_privilege('service_role', v_events, 'INSERT')
     OR NOT has_table_privilege('service_role', v_events, 'SELECT')
     OR NOT has_table_privilege('service_role', v_ledger, 'INSERT')
     OR NOT has_table_privilege('service_role', v_ledger, 'SELECT') THEN
    RAISE EXCEPTION 'jordan_financial_ledger_service_role_grants_missing';
  END IF;

  IF has_table_privilege('service_role', v_events, 'UPDATE')
     OR has_table_privilege('service_role', v_events, 'DELETE')
     OR has_table_privilege('service_role', v_ledger, 'UPDATE')
     OR has_table_privilege('service_role', v_ledger, 'DELETE') THEN
    RAISE EXCEPTION 'jordan_financial_ledger_mutation_grants_present';
  END IF;

  SELECT string_agg(pg_get_constraintdef(oid), ' ')
    INTO v_event_check
  FROM pg_constraint
  WHERE conrelid = v_events AND contype = 'c';
  IF v_event_check IS NULL OR position('payout_reference_reported' IN v_event_check) = 0 THEN
    RAISE EXCEPTION 'jordan_payout_reference_event_type_missing';
  END IF;

  SELECT string_agg(pg_get_constraintdef(oid), ' ')
    INTO v_ledger_status_check
  FROM pg_constraint
  WHERE conrelid = v_ledger AND contype = 'c';
  IF v_ledger_status_check IS NULL
     OR position('pending_reconciliation' IN v_ledger_status_check) = 0 THEN
    RAISE EXCEPTION 'jordan_payout_pending_reconciliation_state_missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = v_events AND tgname = 'trg_pharmacy_payment_events_immutable'
      AND NOT tgisinternal
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = v_ledger AND tgname = 'trg_pharmacy_financial_ledger_immutable'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'jordan_financial_ledger_append_only_triggers_missing';
  END IF;

  IF v_apply IS NULL THEN
    RAISE EXCEPTION 'jordan_provider_evidence_rpc_missing';
  END IF;
  IF NOT has_function_privilege('service_role', v_apply, 'EXECUTE')
     OR has_function_privilege('anon', v_apply, 'EXECUTE')
     OR has_function_privilege('authenticated', v_apply, 'EXECUTE') THEN
    RAISE EXCEPTION 'jordan_provider_evidence_rpc_acl_invalid';
  END IF;
  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = v_apply) THEN
    RAISE EXCEPTION 'jordan_provider_evidence_rpc_must_be_security_definer';
  END IF;

  IF v_settle IS NULL
     OR NOT has_function_privilege('service_role', v_settle, 'EXECUTE')
     OR has_function_privilege('anon', v_settle, 'EXECUTE')
     OR has_function_privilege('authenticated', v_settle, 'EXECUTE')
     OR NOT (SELECT prosecdef FROM pg_proc WHERE oid = v_settle) THEN
    RAISE EXCEPTION 'jordan_commission_settlement_rpc_acl_invalid';
  END IF;
  v_settle_def := pg_get_functiondef(v_settle);
  IF position('commercial_commission_payout_reported' IN v_settle_def) = 0
     OR position('pending_reconciliation' IN v_settle_def) = 0
     OR position('manual_reference_is_not_settlement_evidence' IN v_settle_def) = 0
     OR position('SET status = ''paid''' IN v_settle_def) > 0
     OR position('UPDATE public.commercial_referral_commissions' IN v_settle_def) > 0
     OR position('pharmacy_dispatch_financial_ledger' IN v_settle_def) = 0 THEN
    RAISE EXCEPTION 'jordan_commission_reference_must_not_mark_paid';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.pharmacy_dispatch_financial_ledger'::regclass
      AND pg_get_constraintdef(oid) LIKE '%commercial_commission_payout_reported%'
      AND pg_get_constraintdef(oid) LIKE '%doctor_fee_payout_reported%'
      AND pg_get_constraintdef(oid) LIKE '%commercial_commission_settled%'
      AND pg_get_constraintdef(oid) LIKE '%doctor_fee_settled%'
      AND pg_get_constraintdef(oid) LIKE '%provider_processing_fee%'
  ) THEN
    RAISE EXCEPTION 'jordan_settlement_entry_types_missing';
  END IF;

  IF v_doctor_settle IS NULL
     OR NOT has_function_privilege('service_role', v_doctor_settle, 'EXECUTE')
     OR has_function_privilege('anon', v_doctor_settle, 'EXECUTE')
     OR has_function_privilege('authenticated', v_doctor_settle, 'EXECUTE')
     OR NOT (SELECT prosecdef FROM pg_proc WHERE oid = v_doctor_settle) THEN
    RAISE EXCEPTION 'jordan_doctor_settlement_rpc_acl_invalid';
  END IF;
  v_doctor_settle_def := pg_get_functiondef(v_doctor_settle);
  IF position('doctor_fee_payout_reported' IN v_doctor_settle_def) = 0
     OR position('pending_reconciliation' IN v_doctor_settle_def) = 0
     OR position('manual_reference_is_not_settlement_evidence' IN v_doctor_settle_def) = 0
     OR position('UPDATE public.doctor_earnings' IN v_doctor_settle_def) > 0
     OR position('pharmacy_dispatch_financial_ledger' IN v_doctor_settle_def) = 0 THEN
    RAISE EXCEPTION 'jordan_doctor_reference_must_not_mark_paid';
  END IF;

  v_apply_def := pg_get_functiondef(v_apply);
  IF position('INSERT INTO public.commercial_referral_commissions' IN v_apply_def) = 0
     OR position('INSERT INTO public.commercial_referral_commissions' IN v_apply_def)
        > position('UPDATE public.pharmacy_dispatch_payments' IN v_apply_def)
     OR position('financial_allocation_exceeds_payment' IN v_apply_def)
        > position('UPDATE public.pharmacy_dispatch_payments' IN v_apply_def) THEN
    RAISE EXCEPTION 'jordan_financial_allocation_must_precede_payment_approval';
  END IF;

  IF v_match IS NULL THEN RAISE EXCEPTION 'jordan_dispatch_match_wrapper_missing'; END IF;
  v_match_def := pg_get_functiondef(v_match);
  IF position('review_required IS FALSE' IN v_match_def) = 0
     OR position('pharmacy_dispatch_pricing_configs' IN v_match_def) = 0
     OR position('7900' IN v_match_def) > 0 THEN
    RAISE EXCEPTION 'jordan_dispatch_match_financial_review_guard_missing';
  END IF;

  IF v_dispatch_approval_trigger IS NULL THEN
    RAISE EXCEPTION 'jordan_dispatch_payment_approval_trigger_missing';
  END IF;
  v_dispatch_trigger_def := pg_get_functiondef(v_dispatch_approval_trigger);
  IF position('NEW.review_required IS TRUE' IN v_dispatch_trigger_def) = 0 THEN
    RAISE EXCEPTION 'jordan_dispatch_approval_trigger_review_guard_missing';
  END IF;

  IF position('pharm:' IN v_apply_def) = 0
     OR position('MLB' IN v_apply_def) = 0
     OR position('provider_payment_attached_to_another_request' IN v_apply_def) = 0
     OR position('multiple_provider_payments_for_request' IN v_apply_def) = 0
     OR position('payment_approved_after_request_terminal_state' IN v_apply_def) = 0
     OR position('FOR UPDATE' IN v_apply_def) = 0
     OR position('under_review' IN v_apply_def) = 0
     OR position('7900' IN v_apply_def) > 0 THEN
    RAISE EXCEPTION 'jordan_provider_evidence_rpc_contract_incomplete';
  END IF;

  SELECT pg_get_functiondef('public.sync_pharmacy_referral_commission()'::regprocedure)
    INTO v_commission_def;
  IF position('pharmacy_acrylic_qr_codes' IN v_commission_def) = 0
     OR position('v_cpf' IN v_commission_def) = 0
     OR position('v_phone' IN v_commission_def) = 0
     OR position('END = v_phone' IN v_commission_def) = 0
     OR position('OR (v_cpf' IN v_commission_def) > 0 THEN
    RAISE EXCEPTION 'jordan_commission_qr_or_composite_identity_guard_missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.pharmacy_dispatch_payments'::regclass
      AND tgname = 'trg_guard_jordan_provider_approved_payment'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'jordan_manual_approval_provider_guard_missing';
  END IF;

  SELECT pg_get_constraintdef(oid) INTO v_payment_constraint
  FROM pg_constraint
  WHERE conrelid = 'public.pharmacy_dispatch_payments'::regclass
    AND conname = 'pharmacy_dispatch_payments_status_check';
  IF v_payment_constraint IS NULL OR position('under_review' IN v_payment_constraint) = 0 THEN
    RAISE EXCEPTION 'jordan_payment_under_review_state_missing';
  END IF;
END;
$$;

ROLLBACK;
