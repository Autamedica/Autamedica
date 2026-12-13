-- Prepared only. Tested in CI Database & RLS; do not apply directly to production without release approval.
-- Enables attributable AR electronic signatures ('electronic_verified') on prescriptions
-- (ReNaPDiS / Farmalink fallback) and adds PDF integrity + signature audit columns on medical_orders.

BEGIN;

-- 1) Allow 'electronic_verified' alongside 'ac_external' and 'electronic_simple' on prescriptions.signature_method.
DO $$
DECLARE
  v_constraint record;
BEGIN
  FOR v_constraint IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.prescriptions'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%signature_method%'
  LOOP
    EXECUTE format('ALTER TABLE public.prescriptions DROP CONSTRAINT IF EXISTS %I', v_constraint.conname);
  END LOOP;
END $$;

ALTER TABLE public.prescriptions
  ADD CONSTRAINT prescriptions_signature_method_check
  CHECK (signature_method IS NULL OR signature_method IN ('ac_external', 'electronic_simple', 'electronic_verified'));

-- 2) Allow 'electronic_verified' inside complete_farmalink_artifact (preserving SECURITY INVOKER & search_path).
CREATE OR REPLACE FUNCTION public.complete_farmalink_artifact(
  p_prescription_id uuid,
  p_attempt_id uuid,
  p_actor_user_id uuid,
  p_artifact_path text,
  p_artifact_sha256 text,
  p_signature_method text,
  p_signed_pdf_url text,
  p_operation text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  a public.farmalink_issue_attempts%ROWTYPE;
  p public.prescriptions%ROWTYPE;
  v_cuir text;
  v_pdf jsonb;
  v_action text;
  v_fields public.prescriptions%ROWTYPE;
BEGIN
  IF current_user <> 'service_role' OR p_actor_user_id IS NULL THEN
    RAISE EXCEPTION 'farmalink_server_role_required' USING ERRCODE='42501';
  END IF;

  SELECT * INTO p FROM public.prescriptions WHERE id = p_prescription_id FOR UPDATE;
  SELECT x.* INTO a FROM public.farmalink_issue_attempts x
  JOIN public.doctors d ON d.id = p.doctor_id
  JOIN public.profiles pr ON pr.user_id = d.user_id
  JOIN public.patients pt ON pt.id = p.patient_id
  WHERE x.prescription_id = p.id
    AND x.attempt_id = p_attempt_id
    AND x.doctor_user_id = p_actor_user_id
    AND d.user_id = p_actor_user_id
    AND d.care_country = 'AR'
    AND d.active IS TRUE
    AND p.country_code = 'AR'
    AND pr.active IS TRUE
    AND pr.role = 'doctor'
    AND pr.sss_validation_status = 'valid'
    AND pt.active IS TRUE
    AND pt.care_country = 'AR'
  FOR UPDATE OF x;

  IF NOT FOUND OR a.state <> 'confirmed' OR a.vendor_id IS NULL OR a.vendor_id !~ '^[0-9]{1,32}$'
     OR a.issue_snapshot IS NULL OR a.response_code IS NULL OR a.response_code NOT IN ('00','0') THEN
    RAISE EXCEPTION 'farmalink_recovery_forbidden' USING ERRCODE='42501';
  END IF;

  IF p.status NOT IN ('draft','active','sent') OR (a.artifact_path IS NULL AND p.status NOT IN ('draft','active')) THEN
    RAISE EXCEPTION 'farmalink_recovery_lifecycle_blocked' USING ERRCODE='55000';
  END IF;

  v_pdf := a.issue_snapshot->'pdfInput';
  v_cuir := v_pdf->>'existingCuir';
  v_fields := jsonb_populate_record(NULL::public.prescriptions, a.issue_snapshot->'dispensationOrder');

  IF p_signed_pdf_url IS NULL OR p_signed_pdf_url NOT LIKE 'https://%'
     OR p_artifact_sha256 IS NULL OR p_artifact_sha256 !~ '^[0-9a-f]{64}$'
     OR p_signature_method IS NULL OR p_signature_method NOT IN ('electronic_simple','ac_external','electronic_verified')
     OR p_operation IS NULL OR p_operation NOT IN ('initial','recovery')
     OR p_artifact_path IS NULL OR p_artifact_path NOT LIKE 'prescriptions/' || v_cuir || '/%'
     OR p_artifact_path LIKE '%..%' THEN
    RAISE EXCEPTION 'farmalink_invalid_artifact' USING ERRCODE='22023';
  END IF;

  IF p.cuir IS NOT NULL AND p.cuir IS DISTINCT FROM v_cuir THEN
    RAISE EXCEPTION 'farmalink_cuir_conflict' USING ERRCODE='23505';
  END IF;

  IF a.artifact_path IS NULL AND (v_pdf->>'expiresAt')::timestamptz < now() THEN
    RAISE EXCEPTION 'farmalink_recovery_expired' USING ERRCODE='55000';
  END IF;

  IF a.artifact_path IS NOT NULL THEN
    v_action := 'artifact_superseded';
  ELSE
    UPDATE public.prescriptions SET
      cuir = v_cuir,
      status = 'active',
      vendor_name = 'farmalink',
      vendor_id = a.vendor_id,
      qr_code_content = 'https://www.autamedica.com/verify/' || v_cuir,
      signature_method = p_signature_method,
      signed_pdf_url = p_signed_pdf_url,
      pdf_sha256 = COALESCE(p_artifact_sha256, pdf_sha256),
      pdf_storage_path = COALESCE(p_artifact_path, pdf_storage_path),
      drug_category = v_fields.drug_category,
      is_controlled_substance = v_fields.is_controlled_substance,
      controlled_substance_list = v_fields.controlled_substance_list
    WHERE id = p.id;

    INSERT INTO public.dispensation_orders(
      prescription_id, patient_id, doctor_id, prescription_type, medication, formulation,
      quantity_units, duration_days, dispense_window_start, dispense_window_end,
      clinical_semaphore, semaphore_reasons, requires_clarification, internal_notes
    )
    SELECT p.id, p.patient_id, p.doctor_id, o.prescription_type, o.medication, o.formulation,
      o.quantity_units, o.duration_days, o.dispense_window_start, o.dispense_window_end,
      o.clinical_semaphore, o.semaphore_reasons, false, o.internal_notes
    FROM jsonb_populate_record(NULL::public.dispensation_orders, a.issue_snapshot->'dispensationOrder') o
    WHERE NOT EXISTS(SELECT 1 FROM public.dispensation_orders WHERE prescription_id = p.id);

    UPDATE public.farmalink_issue_attempts
    SET artifact_path = p_artifact_path, artifact_sha256 = p_artifact_sha256, updated_at = now()
    WHERE prescription_id = p.id;

    INSERT INTO public.prescription_audit_events(prescription_id, event_type, user_id, signature_hash, metadata)
    VALUES(p.id, 'issued', p_actor_user_id, p_artifact_sha256, jsonb_build_object(
      'provider', 'farmalink',
      'vendor_id', a.vendor_id,
      'attempt_id', a.attempt_id,
      'operation', p_operation,
      'cuir', v_cuir,
      'pdfPath', p_artifact_path,
      'signature_hash', p_artifact_sha256,
      'issued_at', v_pdf->>'issuedAt',
      'expires_at', v_pdf->>'expiresAt',
      'signature_method', p_signature_method
    ));

    a.artifact_path := p_artifact_path;
    v_action := 'artifact_committed';
  END IF;

  INSERT INTO public.farmalink_operation_events(prescription_id, attempt_id, actor_user_id, action, evidence_sha256, artifact_path)
  VALUES(p.id, a.attempt_id, p_actor_user_id, v_action, p_artifact_sha256, p_artifact_path);

  RETURN jsonb_build_object(
    'artifact_path', a.artifact_path,
    'cuir', v_cuir,
    'vendor_id', a.vendor_id,
    'issued_at', v_pdf->>'issuedAt',
    'expires_at', v_pdf->>'expiresAt'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.complete_farmalink_artifact(uuid,uuid,uuid,text,text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_farmalink_artifact(uuid,uuid,uuid,text,text,text,text,text) TO service_role;

-- 3) Add PDF storage path, SHA-256 integrity, and attributable signature audit columns on medical_orders.
ALTER TABLE public.medical_orders
  ADD COLUMN IF NOT EXISTS pdf_storage_path text,
  ADD COLUMN IF NOT EXISTS pdf_sha256 text,
  ADD COLUMN IF NOT EXISTS signature_method text,
  ADD COLUMN IF NOT EXISTS signature_verified_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.medical_orders'::regclass
      AND conname = 'medical_orders_pdf_sha256_check'
  ) THEN
    ALTER TABLE public.medical_orders
      ADD CONSTRAINT medical_orders_pdf_sha256_check
      CHECK (pdf_sha256 IS NULL OR pdf_sha256 ~ '^[a-f0-9]{64}$');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.medical_orders'::regclass
      AND conname = 'medical_orders_signature_method_check'
  ) THEN
    ALTER TABLE public.medical_orders
      ADD CONSTRAINT medical_orders_signature_method_check
      CHECK (signature_method IS NULL OR signature_method IN ('ac_external', 'electronic_simple', 'electronic_verified'));
  END IF;
END $$;

-- 4) Ensure patients view only non-draft prescriptions & medical orders using initplan auth.uid(),
-- while preserving the global dual-role doctor gate required by clinical_approval_rls_contract.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'prescriptions'
      AND policyname = 'Patients can view their own prescriptions'
  ) THEN
    ALTER POLICY "Patients can view their own prescriptions"
      ON public.prescriptions
      USING (
        patient_id IN (SELECT id FROM public.patients WHERE user_id = (SELECT auth.uid()))
        AND status <> 'draft'
        AND (
          NOT public.is_doctor()
          OR public.is_system_admin()
          OR (SELECT public.is_clinically_authorized_doctor_read_for_patient(prescriptions.patient_id))
        )
      );
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'medical_orders'
      AND policyname = 'Patients can view their own medical orders'
  ) THEN
    ALTER POLICY "Patients can view their own medical orders"
      ON public.medical_orders
      USING (
        patient_id IN (SELECT id FROM public.patients WHERE user_id = (SELECT auth.uid()))
        AND status <> 'draft'
        AND (
          NOT public.is_doctor()
          OR public.is_system_admin()
          OR (SELECT public.is_clinically_authorized_doctor_read_for_patient(medical_orders.patient_id))
        )
      );
  END IF;
END $$;

COMMIT;
