-- #1121. No backfill. Effective date = creation of this private archive in each environment.
BEGIN;

-- qx skipped 20261121011500. Restore only the prerequisites for originals.
ALTER TABLE public.farmalink_issue_attempts ADD COLUMN IF NOT EXISTS issue_snapshot jsonb;
ALTER TABLE public.farmalink_issue_attempts ADD COLUMN IF NOT EXISTS artifact_path text;
ALTER TABLE public.farmalink_issue_attempts ADD COLUMN IF NOT EXISTS artifact_sha256 text;
COMMENT ON COLUMN public.farmalink_issue_attempts.issue_snapshot IS
 'Protected clinical/PDF snapshot. Service role only. Contains personal health information; never log or return in pending lists.';

CREATE TABLE IF NOT EXISTS public.farmalink_operation_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 prescription_id uuid NOT NULL REFERENCES public.prescriptions(id) ON DELETE RESTRICT,
 attempt_id uuid NOT NULL REFERENCES public.farmalink_issue_attempts(attempt_id) ON DELETE RESTRICT,
 actor_user_id uuid NOT NULL,
 action text NOT NULL CHECK (action IN ('reconciled','artifact_committed','artifact_superseded')),
 evidence_sha256 text NOT NULL CHECK (evidence_sha256 ~ '^[0-9a-f]{64}$'),
 provider_reference text,
 artifact_path text,
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.farmalink_operation_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.farmalink_operation_events FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.farmalink_operation_events TO service_role;

CREATE OR REPLACE FUNCTION app_private.guard_farmalink_operation_event()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN RAISE EXCEPTION 'farmalink_audit_immutable' USING ERRCODE='42501'; END;
$$;
REVOKE ALL ON FUNCTION app_private.guard_farmalink_operation_event() FROM PUBLIC,anon,authenticated,service_role;
DROP TRIGGER IF EXISTS trg_farmalink_operation_immutable ON public.farmalink_operation_events;
CREATE TRIGGER trg_farmalink_operation_immutable BEFORE UPDATE OR DELETE ON public.farmalink_operation_events
FOR EACH ROW EXECUTE FUNCTION app_private.guard_farmalink_operation_event();

INSERT INTO storage.buckets (id, name, public, allowed_mime_types, file_size_limit)
VALUES ('prescription-originals', 'prescription-originals', false, ARRAY['application/pdf'], 26214400)
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'prescription-originals'
    AND name = id AND public IS FALSE AND created_at IS NOT NULL) THEN
    RAISE EXCEPTION 'prescription_archive_invalid';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION app_private.reject_prescription_archive_change()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'prescription_archive_immutable' USING ERRCODE = '42501';
END $$;
REVOKE ALL ON FUNCTION app_private.reject_prescription_archive_change() FROM PUBLIC, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS protect_prescription_bucket ON storage.buckets;
CREATE TRIGGER protect_prescription_bucket BEFORE UPDATE OF id, name, public, created_at OR DELETE ON storage.buckets
FOR EACH ROW WHEN (OLD.id = 'prescription-originals')
EXECUTE FUNCTION app_private.reject_prescription_archive_change();
DROP TRIGGER IF EXISTS protect_farmalink_original ON public.farmalink_issue_attempts;
CREATE TRIGGER protect_farmalink_original BEFORE UPDATE OR DELETE ON public.farmalink_issue_attempts
FOR EACH ROW WHEN (OLD.artifact_path IS NOT NULL)
EXECUTE FUNCTION app_private.reject_prescription_archive_change();

-- Even the owner must go through the authenticated, hash-checking download proxy.
DROP POLICY IF EXISTS prescription_originals_private ON storage.objects;
CREATE POLICY prescription_originals_private ON storage.objects AS RESTRICTIVE
  FOR ALL TO anon, authenticated
  USING (bucket_id <> 'prescription-originals'
    AND NOT (bucket_id = 'medical-documents' AND name LIKE 'prescriptions/%'))
  WITH CHECK (bucket_id <> 'prescription-originals'
    AND NOT (bucket_id = 'medical-documents' AND name LIKE 'prescriptions/%'));

CREATE OR REPLACE FUNCTION app_private.protect_prescription_object()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF OLD.bucket_id = 'prescription-originals'
     OR (OLD.bucket_id = 'medical-documents' AND OLD.name LIKE 'prescriptions/%') THEN
    IF TG_OP = 'DELETE' OR (to_jsonb(NEW) - ARRAY['last_accessed_at','updated_at','path_tokens','level'])
        IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['last_accessed_at','updated_at','path_tokens','level']) THEN
      RAISE EXCEPTION 'prescription_object_immutable' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION app_private.protect_prescription_object() FROM PUBLIC, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS protect_prescription_object ON storage.objects;
CREATE TRIGGER protect_prescription_object BEFORE UPDATE OR DELETE ON storage.objects
FOR EACH ROW EXECUTE FUNCTION app_private.protect_prescription_object();

-- Legacy drafts inherited electronic_simple even before they had a PDF.
ALTER TABLE public.prescriptions
  ALTER COLUMN signature_method DROP DEFAULT,
  ADD COLUMN IF NOT EXISTS pdf_format_version text,
  ADD COLUMN IF NOT EXISTS pdf_integrity_effective_at timestamptz,
  ADD COLUMN IF NOT EXISTS pdf_issued_at timestamptz,
  ADD COLUMN IF NOT EXISTS pdf_author_user_id uuid,
  ADD COLUMN IF NOT EXISTS pdf_author_license text,
  ADD COLUMN IF NOT EXISTS pdf_dispatch_id uuid,
  ADD COLUMN IF NOT EXISTS supersedes_prescription_id uuid REFERENCES public.prescriptions(id) ON DELETE RESTRICT;

CREATE UNIQUE INDEX IF NOT EXISTS prescription_one_successor
  ON public.prescriptions(supersedes_prescription_id)
  WHERE supersedes_prescription_id IS NOT NULL AND pdf_format_version IS NOT NULL;

-- The existing append-only trigger prevents UPDATE and DELETE. A client could
-- previously append a forged signature, cancellation or 'issued' event.
REVOKE INSERT ON public.prescription_audit_events FROM PUBLIC, anon;
DROP POLICY IF EXISTS prescription_evidence_server_only ON public.prescription_audit_events;
CREATE POLICY prescription_evidence_server_only ON public.prescription_audit_events AS RESTRICTIVE
  FOR INSERT TO authenticated WITH CHECK (
    (NOT public.is_doctor() OR public.is_clinically_approved_doctor())
    AND signature_hash IS NULL AND event_type NOT IN
      ('ACT_DIGITAL_SIGNATURE','ACT_ELECTRONIC_SIGNATURE','issued','cancelled','superseded',
       'ACT_FARMALINK_ALTA','ACT_FARMALINK_BAJA')
  );

CREATE OR REPLACE FUNCTION app_private.guard_prescription_original()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF TG_OP <> 'INSERT' AND (OLD.status <> 'draft' OR OLD.cuir IS NOT NULL
      OR OLD.signed_pdf_url IS NOT NULL
      OR OLD.pdf_sha256 IS NOT NULL OR OLD.pdf_storage_path IS NOT NULL) THEN
    -- Only the lifecycle projection can change. Protect future columns by default.
    IF TG_OP = 'DELETE' OR current_user IN ('anon','authenticated')
       OR (to_jsonb(NEW) - ARRAY['status','updated_at'])
           IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['status','updated_at'])
       OR OLD.status NOT IN ('active','sent','signed','dispensed_partial')
       OR NEW.status NOT IN ('cancelled','expired','dispensed_partial','dispensed_total') THEN
      RAISE EXCEPTION 'prescription_original_immutable' USING ERRCODE = '42501';
    END IF;
    IF NEW.status = 'cancelled' AND NOT EXISTS (
      SELECT 1 FROM public.prescription_audit_events e JOIN public.doctors d ON d.user_id = e.user_id
      WHERE e.prescription_id = OLD.id AND e.event_type = 'cancelled' AND d.id = OLD.doctor_id
        AND e.timestamp = transaction_timestamp() AND e.signature_hash IS NOT DISTINCT FROM OLD.pdf_sha256
    ) THEN
      RAISE EXCEPTION 'prescription_cancellation_event_required' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;

  IF NEW.supersedes_prescription_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.prescriptions prior
    WHERE prior.id = NEW.supersedes_prescription_id AND prior.status = 'cancelled'
      AND prior.cuir IS NOT NULL AND prior.doctor_id = NEW.doctor_id
      AND prior.patient_id = NEW.patient_id AND prior.country_code = NEW.country_code
  ) THEN
    RAISE EXCEPTION 'prescription_predecessor_invalid' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'UPDATE' AND (NEW.id, NEW.created_at, NEW.supersedes_prescription_id,
        NEW.doctor_id, NEW.patient_id, NEW.country_code, NEW.prescription_model_br)
      IS DISTINCT FROM (OLD.id, OLD.created_at, OLD.supersedes_prescription_id,
        OLD.doctor_id, OLD.patient_id, OLD.country_code, OLD.prescription_model_br) THEN
    RAISE EXCEPTION 'prescription_identity_immutable' USING ERRCODE = '42501';
  END IF;

  IF NEW.status IN ('draft','cancelled','expired') THEN
    IF (NEW.signature_method IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.signature_method IS DISTINCT FROM OLD.signature_method))
      OR num_nonnulls(NEW.cuir, NEW.signed_pdf_url, NEW.pdf_sha256, NEW.pdf_storage_path,
        NEW.pdf_byte_length, NEW.pdf_format_version, NEW.pdf_author_user_id, NEW.pdf_author_license,
        NEW.pdf_issued_at, NEW.pdf_integrity_captured_at, NEW.pdf_integrity_effective_at, NEW.pdf_dispatch_id) > 0 THEN
      RAISE EXCEPTION 'prescription_draft_cannot_be_signed' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP <> 'UPDATE' OR current_user <> 'service_role' OR NEW.status <> 'active'
    OR NEW.pdf_format_version IS DISTINCT FROM '1'
    OR NEW.pdf_integrity_captured_at IS DISTINCT FROM transaction_timestamp()
    OR NEW.pdf_integrity_effective_at IS NULL OR NEW.pdf_integrity_captured_at < NEW.pdf_integrity_effective_at
    OR NEW.pdf_issued_at IS NULL OR NEW.pdf_byte_length IS NULL OR NEW.pdf_author_license IS NULL
    OR NOT EXISTS (
      SELECT 1 FROM public.prescription_audit_events i
      JOIN public.prescription_audit_events s ON s.prescription_id = i.prescription_id
      WHERE i.prescription_id = NEW.id AND i.event_type = 'issued'
        AND s.event_type IN ('ACT_DIGITAL_SIGNATURE', 'ACT_ELECTRONIC_SIGNATURE')
        AND s.user_id = NEW.pdf_author_user_id AND i.user_id = NEW.pdf_author_user_id
        AND i.timestamp = transaction_timestamp() AND s.timestamp = transaction_timestamp()
        AND s.signature_hash = NEW.pdf_sha256 AND i.signature_hash = NEW.pdf_sha256
        AND i.metadata->>'pdfPath' = NEW.pdf_storage_path AND i.metadata->>'cuir' = NEW.cuir
    ) THEN
    RAISE EXCEPTION 'prescription_finalization_required' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION app_private.guard_prescription_original() FROM PUBLIC, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS guard_prescription_original ON public.prescriptions;
CREATE TRIGGER guard_prescription_original BEFORE INSERT OR UPDATE OR DELETE ON public.prescriptions
FOR EACH ROW EXECUTE FUNCTION app_private.guard_prescription_original();

-- One publication transaction for direct issuance and both Farmalink paths.
REVOKE EXECUTE ON FUNCTION public.complete_farmalink_artifact(uuid,uuid,uuid,text,text,text,text,text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.finalize_prescription_pdf(
  p_id uuid, p_actor uuid, p_clinical_data jsonb, p_order jsonb, p_artifact jsonb
) RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  rx public.prescriptions%ROWTYPE;
  a public.farmalink_issue_attempts%ROWTYPE;
  v_path text := p_artifact->>'path';
  v_hash text := p_artifact->>'hash';
  v_length bigint := (p_artifact->>'byteLength')::bigint;
  v_cuir text := p_artifact->>'cuir';
  v_vendor text := p_artifact->>'vendorName';
  v_method text := p_artifact->>'signatureMethod';
  v_issued timestamptz := (p_artifact->>'issuedAt')::timestamptz;
  v_expires timestamptz := (p_artifact->>'expiresAt')::timestamptz;
  v_license text;
  v_effective timestamptz;
  v_dispatch uuid;
  v_metadata jsonb;
BEGIN
  IF current_user <> 'service_role' OR p_actor IS NULL THEN
    RAISE EXCEPTION 'prescription_forbidden' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO rx FROM public.prescriptions WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR rx.status <> 'draft' OR rx.cuir IS NOT NULL OR rx.vendor_name = 'memed'
    OR rx.clinical_data IS DISTINCT FROM p_clinical_data
    OR rx.patient_id::text IS DISTINCT FROM p_artifact->>'patientId'
    OR rx.doctor_id::text IS DISTINCT FROM p_artifact->>'doctorId'
    OR rx.country_code IS DISTINCT FROM p_artifact->>'country' THEN
    RAISE EXCEPTION 'prescription_draft_changed' USING ERRCODE = '55000';
  END IF;
  SELECT d.license_number INTO v_license FROM public.doctors d
  JOIN public.patients pt ON pt.id = rx.patient_id
  WHERE d.id = rx.doctor_id AND d.user_id = p_actor AND d.active AND pt.active
    AND pt.care_country = rx.country_code AND d.care_country = rx.country_code
    AND public.can_issue_doctor_document('prescription', d.id)
  FOR SHARE OF d, pt;
  IF NOT FOUND OR nullif(btrim(v_license),'') IS NULL OR v_license IS DISTINCT FROM p_artifact->>'license' THEN
    RAISE EXCEPTION 'prescription_author_mismatch' USING ERRCODE = '42501';
  END IF;

  IF v_path IS NULL OR v_path !~ ('^' || rx.country_code || '/' || rx.id::text ||
       '/[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}[.]pdf$')
    OR v_hash IS NULL OR v_hash !~ '^[0-9a-f]{64}$' OR v_length IS NULL OR v_length < 5
    OR coalesce(p_artifact#>>'{signature,signature_image_sha256}', '') !~ '^[0-9a-f]{64}$'
    OR coalesce(p_artifact#>>'{signature,stamp_image_sha256}', '') !~ '^[0-9a-f]{64}$'
    OR v_issued IS NULL OR v_expires IS NULL OR v_expires <= v_issued OR v_expires <= now()
    OR v_method IS NULL OR v_vendor IS NULL OR v_cuir IS NULL OR rx.country_code NOT IN ('AR','BR')
    OR (rx.country_code = 'BR' AND (coalesce(rx.prescription_model_br,'simples') <> 'simples' OR v_vendor <> 'autamedica_br_pades' OR v_method <> 'ac_external'
       OR v_cuir !~ '^BR-AUTA-[A-Z0-9]+-[A-F0-9]{8}$' OR (p_order->>'is_controlled_substance')::boolean))
    OR (rx.country_code = 'AR' AND (v_vendor NOT IN ('farmalink','autamedica_renapdis')
       OR v_cuir !~ '^[0-9]{41}$'))
    OR (p_artifact#>>'{signature,method}') IS DISTINCT FROM (CASE v_method
      WHEN 'electronic_verified' THEN 'ELECTRONIC_ATTRIBUTABLE'
      WHEN 'electronic_simple' THEN 'PAdES_GOVERNANCE_POLICY'
      WHEN 'ac_external' THEN 'PAdES_AC_EXTERNAL' ELSE 'invalid' END) THEN
    RAISE EXCEPTION 'prescription_evidence_invalid' USING ERRCODE = '22023';
  END IF;
  SELECT b.created_at INTO v_effective FROM storage.buckets b JOIN storage.objects o ON o.bucket_id = b.id
  WHERE b.id = 'prescription-originals' AND b.public IS FALSE AND o.name = v_path
    AND o.metadata->>'mimetype' = 'application/pdf' AND (o.metadata->>'size')::bigint = v_length;
  IF NOT FOUND THEN RAISE EXCEPTION 'prescription_object_missing' USING ERRCODE = '22023'; END IF;

  SELECT * INTO a FROM public.farmalink_issue_attempts WHERE prescription_id = p_id FOR UPDATE;
  IF v_vendor = 'farmalink' THEN
    IF a.attempt_id IS NULL OR a.attempt_id::text IS DISTINCT FROM p_artifact->>'attemptId'
      OR a.doctor_user_id IS DISTINCT FROM p_actor OR a.artifact_path IS NOT NULL
      OR a.state <> 'confirmed' OR coalesce(a.response_code,'') NOT IN ('00','0')
      OR a.vendor_id IS NULL OR a.vendor_id !~ '^[0-9]{1,32}$'
      OR a.vendor_id IS DISTINCT FROM p_artifact->>'vendorId'
      OR a.issue_snapshot->'clinicalData' IS DISTINCT FROM rx.clinical_data
      OR a.issue_snapshot#>>'{pdfInput,existingCuir}' IS DISTINCT FROM v_cuir
      OR (a.issue_snapshot#>>'{pdfInput,issuedAt}')::timestamptz IS DISTINCT FROM v_issued
      OR (a.issue_snapshot#>>'{pdfInput,expiresAt}')::timestamptz IS DISTINCT FROM v_expires
      OR a.issue_snapshot->>'signatureSha256' IS DISTINCT FROM p_artifact#>>'{signature,signature_image_sha256}'
      OR a.issue_snapshot->>'stampSha256' IS DISTINCT FROM p_artifact#>>'{signature,stamp_image_sha256}'
      OR a.issue_snapshot->'dispensationOrder' IS DISTINCT FROM p_order
      OR coalesce(p_artifact->>'operation','') NOT IN ('initial','recovery') THEN
      RAISE EXCEPTION 'farmalink_recovery_forbidden' USING ERRCODE = '42501';
    END IF;
  ELSIF a.attempt_id IS NOT NULL OR v_cuir IS DISTINCT FROM p_artifact->>'vendorId' THEN
    RAISE EXCEPTION 'prescription_provider_conflict' USING ERRCODE = '42501';
  END IF;

  -- A guest session can only access a draft created in its own consultation.
  SELECT (array_agg(q.id))[1] INTO v_dispatch FROM public.pharmacy_dispatch_requests q
  WHERE q.patient_id = rx.patient_id AND q.assigned_doctor_id = rx.doctor_id
    AND q.care_country = rx.country_code AND q.status IN ('in_call','completed')
    AND rx.created_at >= coalesce(q.call_started_at, q.created_at)
    AND (rx.created_at <= q.call_ended_at OR (q.status = 'in_call' AND q.call_ended_at IS NULL))
  HAVING count(*) = 1;

  v_metadata := jsonb_build_object(
    'provider', v_vendor, 'vendor_id', p_artifact->>'vendorId', 'attempt_id', a.attempt_id,
    'operation', p_artifact->>'operation', 'cuir', v_cuir, 'pdfPath', v_path, 'signature_hash', v_hash,
    'signature_method', v_method, 'license_number', v_license, 'doctor_id', rx.doctor_id,
    'pdf_format_version', '1', 'byte_length', v_length, 'effective_at', v_effective,
    'issued_at', v_issued, 'expires_at', v_expires, 'rcta_registration_id', p_artifact->>'registrationId',
    'supersedes', rx.supersedes_prescription_id, 'country', rx.country_code
  );
  INSERT INTO public.prescription_audit_events(prescription_id,event_type,user_id,signature_hash,metadata)
  VALUES (p_id, CASE WHEN v_method = 'electronic_verified' THEN 'ACT_ELECTRONIC_SIGNATURE'
                    ELSE 'ACT_DIGITAL_SIGNATURE' END, p_actor, v_hash,
          (p_artifact->'signature') || v_metadata || jsonb_build_object('document_hash', v_hash)),
         (p_id,'issued',p_actor,v_hash,v_metadata);

  UPDATE public.prescriptions SET
    status = 'active', cuir = v_cuir, vendor_name = v_vendor, vendor_id = p_artifact->>'vendorId',
    qr_code_content = 'https://www.autamedica.com/verify/' || v_cuir,
    signed_pdf_url = 'https://www.autamedica.com/api/doctors/prescriptions/' || p_id || '/pdf',
    rcta_registration_id = p_artifact->>'registrationId', signature_method = v_method,
    pdf_storage_path = v_path, pdf_sha256 = v_hash, pdf_byte_length = v_length,
    pdf_integrity_captured_at = transaction_timestamp(), pdf_integrity_effective_at = v_effective,
    pdf_format_version = '1', pdf_author_user_id = p_actor, pdf_author_license = v_license,
    pdf_issued_at = v_issued, pdf_dispatch_id = v_dispatch,
    drug_category = p_order->>'drug_category', controlled_substance_list = p_order->>'controlled_substance_list',
    is_controlled_substance = (p_order->>'is_controlled_substance')::boolean
  WHERE id = p_id;

  INSERT INTO public.dispensation_orders(
    prescription_id, patient_id, doctor_id, prescription_type, medication, formulation,
    quantity_units, duration_days, dispense_window_start, dispense_window_end,
    clinical_semaphore, semaphore_reasons, requires_clarification, internal_notes
  )
  SELECT p_id, rx.patient_id, rx.doctor_id, o.prescription_type, o.medication, o.formulation,
    o.quantity_units, o.duration_days, o.dispense_window_start, o.dispense_window_end,
    o.clinical_semaphore, o.semaphore_reasons, false, o.internal_notes
  FROM jsonb_populate_record(NULL::public.dispensation_orders, p_order) o;

  IF v_vendor = 'farmalink' THEN
    UPDATE public.farmalink_issue_attempts SET artifact_path = v_path, artifact_sha256 = v_hash, updated_at = now()
    WHERE prescription_id = p_id;
    INSERT INTO public.farmalink_operation_events(prescription_id,attempt_id,actor_user_id,action,evidence_sha256,artifact_path)
    VALUES (p_id,a.attempt_id,p_actor,'artifact_committed',v_hash,v_path);
    INSERT INTO public.prescription_audit_events(prescription_id,event_type,user_id,signature_hash,metadata)
    VALUES (p_id,'ACT_FARMALINK_ALTA',p_actor,v_hash,v_metadata || jsonb_build_object('response_code',a.response_code));
  END IF;
  IF rx.supersedes_prescription_id IS NOT NULL THEN
    INSERT INTO public.prescription_audit_events(prescription_id,event_type,user_id,metadata)
    VALUES (rx.supersedes_prescription_id,'superseded',p_actor,jsonb_build_object('successor',p_id));
  END IF;
  RETURN v_path;
END $$;

REVOKE ALL ON FUNCTION public.finalize_prescription_pdf(uuid,uuid,jsonb,jsonb,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_prescription_pdf(uuid,uuid,jsonb,jsonb,jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.cancel_prescription_original(p_id uuid, p_actor uuid, p_reason text)
RETURNS public.prescriptions LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE rx public.prescriptions%ROWTYPE;
BEGIN
  IF current_user <> 'service_role' OR p_actor IS NULL OR length(coalesce(btrim(p_reason),'')) NOT BETWEEN 1 AND 1000 THEN
    RAISE EXCEPTION 'prescription_cancellation_forbidden' USING ERRCODE = '42501';
  END IF;
  SELECT p.* INTO rx FROM public.prescriptions p
    JOIN public.doctors d ON d.id = p.doctor_id AND d.user_id = p_actor AND d.active
    JOIN public.patients pt ON pt.id = p.patient_id AND pt.care_country = p.country_code
    WHERE p.id = p_id AND d.care_country = p.country_code AND p.status IN ('draft','signed','active','sent','dispensed_partial')
  FOR UPDATE OF p;
  IF NOT FOUND OR rx.vendor_name = 'memed'
    OR (rx.vendor_name = 'farmalink' AND NOT EXISTS (
      SELECT 1 FROM public.prescription_audit_events e WHERE e.prescription_id = rx.id
        AND e.event_type = 'ACT_FARMALINK_BAJA' AND e.user_id = p_actor
        AND e.metadata->>'vendor_id' = rx.vendor_id AND e.metadata->>'response_code' IN ('00','0')
    )) THEN RAISE EXCEPTION 'prescription_cancellation_forbidden' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.prescription_audit_events(prescription_id,event_type,user_id,signature_hash,metadata)
  VALUES (p_id,'cancelled',p_actor,rx.pdf_sha256,jsonb_build_object(
    'reason', btrim(p_reason), 'vendor_name', rx.vendor_name, 'vendor_id', rx.vendor_id
  ));
  UPDATE public.dispensation_orders SET status = 'cancelled'
    WHERE prescription_id = p_id AND status NOT IN ('cancelled','expired','dispensed') AND care_country = rx.country_code;
  UPDATE public.prescriptions SET status = 'cancelled' WHERE id = p_id RETURNING * INTO rx;
  RETURN rx;
END $$;
REVOKE ALL ON FUNCTION public.cancel_prescription_original(uuid,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_prescription_original(uuid,uuid,text) TO service_role;

COMMIT;
