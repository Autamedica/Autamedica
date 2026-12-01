-- Day 7 reconciliation contract. Run only against disposable local Supabase.
DO $$
DECLARE
  v_tables text[] := ARRAY[
    'jordan_reconciliation_batches',
    'jordan_reconciliation_movements',
    'jordan_reconciliation_allocations',
    'jordan_reconciliation_source_verifications'
  ];
  v_table text;
  v_oid oid;
  v_allocate_definition text;
  v_view_definition text;
BEGIN
  FOREACH v_table IN ARRAY v_tables LOOP
    v_oid := to_regclass('public.' || v_table);
    IF v_oid IS NULL THEN
      RAISE EXCEPTION 'missing_day7_table:%', v_table;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_class c
      WHERE c.oid = v_oid AND c.relrowsecurity IS TRUE
    ) THEN
      RAISE EXCEPTION 'day7_rls_not_enabled:%', v_table;
    END IF;
    IF has_table_privilege('anon', v_oid, 'SELECT')
       OR has_table_privilege('authenticated', v_oid, 'SELECT')
       OR has_table_privilege('anon', v_oid, 'INSERT')
       OR has_table_privilege('authenticated', v_oid, 'INSERT') THEN
      RAISE EXCEPTION 'day7_client_table_privilege_exposed:%', v_table;
    END IF;
    IF NOT has_table_privilege('service_role', v_oid, 'SELECT')
       OR NOT has_table_privilege('service_role', v_oid, 'INSERT') THEN
      RAISE EXCEPTION 'day7_service_role_privilege_missing:%', v_table;
    END IF;
  END LOOP;

  IF to_regclass('public.jordan_reconciliation_status') IS NULL THEN
    RAISE EXCEPTION 'missing_day7_reconciliation_status_view';
  END IF;

  IF has_function_privilege('anon',
       'public.create_jordan_reconciliation_batch(text,text,text,text,text,text,text,uuid,text,timestamp with time zone,timestamp with time zone,text,jsonb)',
       'EXECUTE')
     OR has_function_privilege('authenticated',
       'public.create_jordan_reconciliation_batch(text,text,text,text,text,text,text,uuid,text,timestamp with time zone,timestamp with time zone,text,jsonb)',
       'EXECUTE') THEN
    RAISE EXCEPTION 'day7_batch_rpc_exposed_to_client';
  END IF;

  IF has_function_privilege('anon',
       'public.ingest_jordan_reconciliation_movement(uuid,text,text,text,bigint,text,text,text,timestamp with time zone,jsonb)',
       'EXECUTE')
     OR has_function_privilege('authenticated',
       'public.ingest_jordan_reconciliation_movement(uuid,text,text,text,bigint,text,text,text,timestamp with time zone,jsonb)',
       'EXECUTE') THEN
    RAISE EXCEPTION 'day7_movement_rpc_exposed_to_client';
  END IF;

  IF has_function_privilege('anon',
       'public.allocate_jordan_reconciliation_movement(uuid,text,uuid,bigint,uuid)',
       'EXECUTE')
     OR has_function_privilege('authenticated',
       'public.allocate_jordan_reconciliation_movement(uuid,text,uuid,bigint,uuid)',
       'EXECUTE') THEN
    RAISE EXCEPTION 'day7_allocation_rpc_exposed_to_client';
  END IF;

  IF has_function_privilege('anon',
       'public.verify_jordan_reconciliation_batch_source(uuid,text,text,uuid)',
       'EXECUTE')
     OR has_function_privilege('authenticated',
       'public.verify_jordan_reconciliation_batch_source(uuid,text,text,uuid)',
       'EXECUTE') THEN
    RAISE EXCEPTION 'day7_source_verification_rpc_exposed_to_client';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trg_jordan_reconciliation_batches_immutable'
      AND NOT tgisinternal
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trg_jordan_reconciliation_movements_immutable'
      AND NOT tgisinternal
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trg_jordan_reconciliation_allocations_immutable'
      AND NOT tgisinternal
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trg_jordan_reconciliation_source_verifications_immutable'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'day7_append_only_trigger_missing';
  END IF;

  SELECT lower(pg_get_functiondef(
    'public.allocate_jordan_reconciliation_movement(uuid,text,uuid,bigint,uuid)'::regprocedure
  )) INTO v_allocate_definition;

  IF position('from public.pharmacy_dispatch_refunds' IN v_allocate_definition) = 0
     OR position('provider_refund_id' IN v_allocate_definition) = 0 THEN
    RAISE EXCEPTION 'day7_refund_must_link_to_day6_refund_entity';
  END IF;
  IF position('v_movement.movement_type = ''refund''' IN v_allocate_definition) = 0
     OR position('v_movement.movement_type in (''refund'',''chargeback'')' IN v_allocate_definition) > 0 THEN
    RAISE EXCEPTION 'day7_chargeback_must_not_be_treated_as_refund';
  END IF;
  IF position('v_payment.status in (''approved'',''partially_refunded'',''refunded'',''charged_back'')' IN v_allocate_definition) = 0 THEN
    RAISE EXCEPTION 'day7_original_collection_must_remain_reconcilable_after_refund_or_chargeback';
  END IF;

  IF position('provider_verified_at' IN v_allocate_definition) > 0
     OR position('provider_seller_id' IN v_allocate_definition) > 0
     OR position('review_required' IN v_allocate_definition) > 0 THEN
    RAISE EXCEPTION 'day7_must_use_canonical_day5_payment_schema';
  END IF;

  IF position('beneficiary_reference' IN v_allocate_definition) = 0
     OR position('payout_pix_key' IN v_allocate_definition) = 0
     OR position('partner_payout_destination_not_configured' IN v_allocate_definition) = 0 THEN
    RAISE EXCEPTION 'day7_payout_beneficiary_identity_must_fail_closed';
  END IF;

  SELECT lower(pg_get_viewdef('public.jordan_reconciliation_status'::regclass))
    INTO v_view_definition;
  IF position('all_sources_verified' IN v_view_definition) = 0
     OR position('jordan_reconciliation_source_verifications' IN v_view_definition) = 0 THEN
    RAISE EXCEPTION 'day7_requires_source_attestation_for_every_allocation';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.jordan_reconciliation_batches'::regclass
      AND conname = 'jordan_reconciliation_country_rail_ck'
  ) THEN
    RAISE EXCEPTION 'day7_country_currency_provider_isolation_missing';
  END IF;
END;
$$;
