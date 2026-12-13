-- Enforce private certificate storage visibility and active doctor_patient linkage (#1047).
-- Preserves dual-role clinical approval gates and initplan auth expressions.

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- 1) Ensure medical-documents bucket exists and stays strictly private (never public).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'medical-documents',
  'medical-documents',
  false,
  20971520,
  ARRAY['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = false;

-- 2) Add explicit lifecycle columns and active-pair uniqueness to public.doctor_patient.
ALTER TABLE public.doctor_patient
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS ended_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.doctor_patient'::regclass
      AND conname = 'doctor_patient_status_check'
  ) THEN
    ALTER TABLE public.doctor_patient
      ADD CONSTRAINT doctor_patient_status_check
      CHECK (status IN ('active', 'inactive'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.doctor_patient'::regclass
      AND conname = 'doctor_patient_lifecycle_check'
  ) THEN
    ALTER TABLE public.doctor_patient
      ADD CONSTRAINT doctor_patient_lifecycle_check
      CHECK (
        (status = 'active' AND ended_at IS NULL)
        OR (status = 'inactive' AND ended_at IS NOT NULL)
      );
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_doctor_patient_active_pair
  ON public.doctor_patient (doctor_id, patient_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_doctor_patient_patient_active
  ON public.doctor_patient (patient_id, doctor_id)
  WHERE status = 'active';

CREATE OR REPLACE FUNCTION app_private.sync_doctor_patient_lifecycle()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.created_at IS NULL THEN
    NEW.created_at := COALESCE(NEW.assigned_at, now());
  END IF;

  IF NEW.status IS NULL THEN
    NEW.status := 'active';
  END IF;

  IF NEW.status = 'active' THEN
    NEW.ended_at := NULL;
  ELSIF NEW.status = 'inactive' AND NEW.ended_at IS NULL THEN
    NEW.ended_at := now();
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION app_private.sync_doctor_patient_lifecycle() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.sync_doctor_patient_lifecycle() TO service_role;

DROP TRIGGER IF EXISTS trg_doctor_patient_lifecycle ON public.doctor_patient;
CREATE TRIGGER trg_doctor_patient_lifecycle
  BEFORE INSERT OR UPDATE ON public.doctor_patient
  FOR EACH ROW
  EXECUTE FUNCTION app_private.sync_doctor_patient_lifecycle();

DROP POLICY IF EXISTS "doctor_patient_update_scoped" ON public.doctor_patient;
CREATE POLICY "doctor_patient_update_scoped"
  ON public.doctor_patient
  FOR UPDATE
  TO authenticated
  USING (
    public.is_system_admin()
    OR EXISTS (
      SELECT 1
      FROM public.doctors d
      WHERE d.id = doctor_patient.doctor_id
        AND d.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    public.is_system_admin()
    OR EXISTS (
      SELECT 1
      FROM public.doctors d
      WHERE d.id = doctor_patient.doctor_id
        AND d.user_id = (SELECT auth.uid())
    )
  );

-- 3) Add bucket/revocation/expiry metadata to public.medical_certificates without mutating signed rows.
ALTER TABLE public.medical_certificates
  ADD COLUMN IF NOT EXISTS storage_bucket text NOT NULL DEFAULT 'medical-documents',
  ADD COLUMN IF NOT EXISTS revoked_at timestamptz,
  ADD COLUMN IF NOT EXISTS expires_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.medical_certificates'::regclass
      AND conname = 'medical_certificates_storage_bucket_check'
  ) THEN
    ALTER TABLE public.medical_certificates
      ADD CONSTRAINT medical_certificates_storage_bucket_check
      CHECK (storage_bucket = 'medical-documents');
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_medical_certificates_signed_pdf_url
  ON public.medical_certificates (signed_pdf_url)
  WHERE signed_pdf_url IS NOT NULL;

-- 4) Centralized authorization helpers for active doctor_patient links and private certificate storage objects.
CREATE OR REPLACE FUNCTION public.doctor_has_active_doctor_patient_link(
  p_doctor_id uuid,
  p_patient_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.doctor_patient dp
    JOIN public.doctors d ON d.id = dp.doctor_id
    WHERE dp.doctor_id = p_doctor_id
      AND dp.patient_id = p_patient_id
      AND dp.status = 'active'
      AND dp.ended_at IS NULL
      AND d.active IS TRUE
  );
$$;

REVOKE ALL ON FUNCTION public.doctor_has_active_doctor_patient_link(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.doctor_has_active_doctor_patient_link(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.can_read_certificate_storage_object(
  p_bucket_id text,
  p_object_name text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.medical_certificates mc
    JOIN public.patients pat ON pat.id = mc.patient_id
    WHERE (SELECT auth.uid()) IS NOT NULL
      AND p_bucket_id = 'medical-documents'
      AND p_object_name LIKE 'certificates/%'
      AND p_object_name NOT LIKE '%..%'
      AND mc.storage_bucket = 'medical-documents'
      AND mc.signed_pdf_url = p_object_name
      AND mc.status = 'signed'
      AND mc.revoked_at IS NULL
      AND (mc.expires_at IS NULL OR mc.expires_at > now())
      AND mc.signature_verified_at IS NOT NULL
      AND mc.signature_hash IS NOT NULL
      AND mc.signature_method IN ('ac_external', 'electronic_verified')
      AND (
        (
          pat.user_id = (SELECT auth.uid())
          AND (
            NOT public.is_doctor()
            OR public.is_system_admin()
            OR (SELECT public.is_clinically_authorized_doctor_read_for_patient(mc.patient_id))
          )
        )
        OR EXISTS (
          SELECT 1
          FROM public.doctors d
          JOIN public.doctor_patient dp
            ON dp.doctor_id = d.id
           AND dp.patient_id = mc.patient_id
          WHERE d.user_id = (SELECT auth.uid())
            AND d.active IS TRUE
            AND dp.status = 'active'
            AND dp.ended_at IS NULL
            AND (SELECT public.is_clinically_authorized_doctor_read_for_patient(mc.patient_id))
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.can_read_certificate_storage_object(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_read_certificate_storage_object(text, text) TO authenticated, service_role;

-- 5) Enforce patient ownership + active doctor_patient visibility on public.medical_certificates
--    while keeping the global dual-role doctor approval gate required by clinical_approval_rls_contract.
DROP POLICY IF EXISTS "Patients can view their own certificates" ON public.medical_certificates;
CREATE POLICY "Patients can view their own certificates"
  ON public.medical_certificates
  FOR SELECT
  TO authenticated
  USING (
    patient_id IN (SELECT p.id FROM public.patients p WHERE p.user_id = (SELECT auth.uid()))
    AND status = 'signed'
    AND signed_pdf_url IS NOT NULL
    AND signature_verified_at IS NOT NULL
    AND signature_hash IS NOT NULL
    AND signature_method IN ('ac_external', 'electronic_verified')
    AND revoked_at IS NULL
    AND (
      NOT public.is_doctor()
      OR public.is_system_admin()
      OR (SELECT public.is_clinically_authorized_doctor_read_for_patient(medical_certificates.patient_id))
    )
  );

DROP POLICY IF EXISTS "Doctors can view their own certificates" ON public.medical_certificates;
DROP POLICY IF EXISTS "Doctors can view linked patient certificates" ON public.medical_certificates;
CREATE POLICY "Doctors can view linked patient certificates"
  ON public.medical_certificates
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.doctors d
      JOIN public.doctor_patient dp
        ON dp.doctor_id = d.id
       AND dp.patient_id = medical_certificates.patient_id
      WHERE d.user_id = (SELECT auth.uid())
        AND d.active IS TRUE
        AND dp.status = 'active'
        AND dp.ended_at IS NULL
    )
    AND (
      medical_certificates.status = 'signed'
      OR EXISTS (
        SELECT 1
        FROM public.doctors d2
        WHERE d2.id = medical_certificates.doctor_id
          AND d2.user_id = (SELECT auth.uid())
          AND d2.active IS TRUE
      )
    )
    AND medical_certificates.revoked_at IS NULL
    AND (medical_certificates.expires_at IS NULL OR medical_certificates.expires_at > now())
    AND (SELECT public.is_clinically_authorized_doctor_read_for_patient(medical_certificates.patient_id))
    AND (
      NOT public.is_doctor()
      OR public.is_system_admin()
      OR (SELECT public.is_clinically_authorized_doctor_read_for_patient(medical_certificates.patient_id))
    )
  );

-- 6) Keep issue_electronic_medical_certificate aligned with active doctor_patient links.
CREATE OR REPLACE FUNCTION public.issue_electronic_medical_certificate(
  p_certificate_id uuid, p_actor_user_id uuid,
  p_expected_certificate jsonb, p_expected_doctor jsonb, p_expected_profile jsonb,
  p_expected_patient jsonb, p_expected_patient_profile jsonb,
  p_snapshot_hash text, p_pdf_hash text, p_signature_hash text, p_stamp_hash text,
  p_confirmed_at timestamptz
)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  c public.medical_certificates%ROWTYPE;
  d public.doctors%ROWTYPE;
  pr public.profiles%ROWTYPE;
  pat public.patients%ROWTYPE;
  pp public.profiles%ROWTYPE;
  pi public.patient_private_identities%ROWTYPE;
  v_patient_full_name text;
  v_patient_dni text;
  v_expected_patient_compare jsonb;
  v_expected_profile_compare jsonb;
  path text;
BEGIN
  SELECT * INTO c FROM public.medical_certificates WHERE id = p_certificate_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'certificate_missing'; END IF;
  SELECT * INTO d FROM public.doctors WHERE id = c.doctor_id FOR SHARE;
  IF NOT FOUND OR d.user_id IS DISTINCT FROM p_actor_user_id THEN RAISE EXCEPTION 'certificate_not_owned'; END IF;
  IF c.status = 'signed' AND EXISTS (
    SELECT 1 FROM public.medical_certificate_electronic_issuances e
    WHERE e.certificate_id = c.id AND e.actor_user_id = p_actor_user_id
  ) THEN RETURN to_jsonb(c); END IF;
  IF c.status <> 'draft' OR c.country_code <> 'AR' OR d.license_type NOT IN ('MN','MP') OR d.active IS NOT TRUE THEN
    RAISE EXCEPTION 'certificate_not_eligible';
  END IF;
  SELECT * INTO pr FROM public.profiles WHERE user_id = p_actor_user_id FOR SHARE;
  IF NOT FOUND OR pr.role::text <> 'doctor' OR pr.active IS NOT TRUE OR pr.deleted_at IS NOT NULL
     OR COALESCE(pr.sss_validation_status, '') NOT IN ('valid', 'exempt') THEN
    RAISE EXCEPTION 'certificate_doctor_not_validated';
  END IF;
  SELECT * INTO pat FROM public.patients WHERE id = c.patient_id FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'certificate_patient_missing'; END IF;

  IF pat.user_id IS NOT NULL THEN
    SELECT * INTO pp FROM public.profiles WHERE user_id = pat.user_id FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'certificate_identity_or_assets_incomplete';
    END IF;
    v_patient_full_name := btrim(concat_ws(' ', pp.first_name, pp.last_name));
    v_patient_dni := btrim(coalesce(pat.dni, ''));
    v_expected_patient_compare := to_jsonb(pat);
    v_expected_profile_compare := to_jsonb(pp);
  ELSE
    SELECT * INTO pi FROM public.patient_private_identities
      WHERE patient_id = pat.id AND doctor_id = d.id FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'certificate_identity_or_assets_incomplete';
    END IF;
    v_patient_full_name := btrim(coalesce(pi.full_name, ''));
    v_patient_dni := btrim(coalesce(pat.dni, pi.document_number, ''));
    v_expected_patient_compare := to_jsonb(pat) || jsonb_build_object('dni', v_patient_dni);
    v_expected_profile_compare := jsonb_build_object('user_id', null, 'first_name', pi.full_name, 'last_name', '');
  END IF;

  IF nullif(v_patient_full_name, '') IS NULL
     OR nullif(v_patient_dni, '') IS NULL
     OR nullif(btrim(d.license_number), '') IS NULL
     OR nullif(btrim(concat_ws(' ', pr.first_name, pr.last_name)), '') IS NULL
     OR coalesce(nullif(d.signature_image_url, ''), nullif(d.signature_url, '')) IS NULL
     OR coalesce(nullif(d.stamp_image_url, ''), nullif(d.stamp_url, '')) IS NULL THEN
    RAISE EXCEPTION 'certificate_identity_or_assets_incomplete';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.patient_care_team t WHERE t.doctor_id = d.id AND t.patient_id = pat.id AND t.active)
     AND NOT EXISTS (SELECT 1 FROM public.appointments a WHERE a.doctor_id = d.id AND a.patient_id = pat.id)
     AND NOT EXISTS (
       SELECT 1 FROM public.doctor_patient dp
       WHERE dp.doctor_id = d.id AND dp.patient_id = pat.id
         AND dp.status = 'active' AND dp.ended_at IS NULL
     )
     AND NOT EXISTS (
       SELECT 1 FROM public.pharmacy_dispatch_requests pdr
       WHERE pdr.assigned_doctor_id = d.id AND pdr.patient_id = pat.id
         AND pdr.status IN ('matched', 'in_call', 'transferring', 'transferred', 'completed')
     ) THEN
    RAISE EXCEPTION 'certificate_patient_access_denied';
  END IF;
  IF c.appointment_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.appointments a WHERE a.id = c.appointment_id AND a.doctor_id = d.id AND a.patient_id = pat.id
  ) THEN RAISE EXCEPTION 'certificate_appointment_mismatch'; END IF;
  IF EXISTS (SELECT 1 FROM public.medical_certificate_signature_requests r WHERE r.certificate_id = c.id
    AND r.status IN ('pending','awaiting_doctor_authorization','processing') AND r.expires_at > now()) THEN
    RAISE EXCEPTION 'certificate_remote_signing_in_progress';
  END IF;
  IF p_expected_certificate IS DISTINCT FROM to_jsonb(c)
     OR p_expected_doctor IS NULL OR NOT (to_jsonb(d) @> p_expected_doctor)
     OR p_expected_profile IS NULL OR NOT (to_jsonb(pr) @> p_expected_profile)
     OR p_expected_patient IS NULL OR NOT (v_expected_patient_compare @> p_expected_patient)
     OR p_expected_patient_profile IS NULL OR NOT (v_expected_profile_compare @> p_expected_patient_profile) THEN
    RAISE EXCEPTION 'certificate_snapshot_changed';
  END IF;
  IF c.days_of_rest < 0 OR c.days_of_rest > 365 OR (c.days_of_rest > 0 AND (
    c.end_date IS DISTINCT FROM c.start_date + c.days_of_rest - 1 OR nullif(btrim(c.diagnosis),'') IS NULL
  )) THEN RAISE EXCEPTION 'certificate_period_invalid'; END IF;
  IF coalesce(p_snapshot_hash,'') !~ '^[a-f0-9]{64}$' OR coalesce(p_pdf_hash,'') !~ '^[a-f0-9]{64}$'
     OR coalesce(p_signature_hash,'') !~ '^[a-f0-9]{64}$' OR coalesce(p_stamp_hash,'') !~ '^[a-f0-9]{64}$'
     OR p_confirmed_at IS NULL OR p_confirmed_at < now() - interval '5 minutes'
     OR p_confirmed_at > now() + interval '1 minute' THEN RAISE EXCEPTION 'certificate_evidence_invalid'; END IF;
  path := 'certificates/electronic/' || c.id::text || '/' || p_pdf_hash || '.pdf';
  IF NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'medical-documents' AND name = path) THEN
    RAISE EXCEPTION 'certificate_pdf_missing';
  END IF;
  INSERT INTO public.medical_certificate_electronic_issuances (
    certificate_id,actor_user_id,confirmed_at,snapshot_hash,pdf_hash,signature_image_hash,stamp_image_hash,pdf_path,doctor_identity
  ) VALUES (c.id,p_actor_user_id,p_confirmed_at,p_snapshot_hash,p_pdf_hash,p_signature_hash,p_stamp_hash,path,
    jsonb_build_object('name',concat_ws(' ',pr.first_name,pr.last_name),'license',d.license_number,'license_type',d.license_type));
  UPDATE public.medical_certificates SET status = 'signed', signature_method = 'electronic_verified',
    signature_hash = p_pdf_hash, signed_pdf_url = path, signature_verified_at = p_confirmed_at, updated_at = now()
    WHERE id = c.id RETURNING * INTO c;
  RETURN to_jsonb(c);
END;
$$;
REVOKE ALL ON FUNCTION public.issue_electronic_medical_certificate(uuid,uuid,jsonb,jsonb,jsonb,jsonb,jsonb,text,text,text,text,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.issue_electronic_medical_certificate(uuid,uuid,jsonb,jsonb,jsonb,jsonb,jsonb,text,text,text,text,timestamptz) TO service_role;

-- 7) Harden storage.objects policies for medical-documents/certificates/%.
DROP POLICY IF EXISTS certificate_electronic_no_client_update ON storage.objects;
DROP POLICY IF EXISTS certificate_electronic_no_client_delete ON storage.objects;
DROP POLICY IF EXISTS certificate_electronic_no_client_insert ON storage.objects;
DROP POLICY IF EXISTS certificate_electronic_private_download ON storage.objects;
DROP POLICY IF EXISTS certificate_objects_no_client_update ON storage.objects;
DROP POLICY IF EXISTS certificate_objects_no_client_delete ON storage.objects;
DROP POLICY IF EXISTS certificate_objects_no_client_insert ON storage.objects;
DROP POLICY IF EXISTS certificate_objects_patient_or_linked_doctor_select ON storage.objects;
DROP POLICY IF EXISTS certificate_objects_restrictive_read_guard ON storage.objects;

CREATE POLICY certificate_objects_no_client_update ON storage.objects AS RESTRICTIVE
  FOR UPDATE TO authenticated
  USING (bucket_id <> 'medical-documents' OR name NOT LIKE 'certificates/%')
  WITH CHECK (bucket_id <> 'medical-documents' OR name NOT LIKE 'certificates/%');

CREATE POLICY certificate_objects_no_client_delete ON storage.objects AS RESTRICTIVE
  FOR DELETE TO authenticated
  USING (bucket_id <> 'medical-documents' OR name NOT LIKE 'certificates/%');

CREATE POLICY certificate_objects_no_client_insert ON storage.objects AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id <> 'medical-documents' OR name NOT LIKE 'certificates/%');

CREATE POLICY certificate_objects_patient_or_linked_doctor_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'medical-documents'
    AND name LIKE 'certificates/%'
    AND public.can_read_certificate_storage_object(bucket_id, name)
  );

CREATE POLICY certificate_objects_restrictive_read_guard ON storage.objects AS RESTRICTIVE
  FOR SELECT TO authenticated
  USING (
    bucket_id <> 'medical-documents'
    OR name NOT LIKE 'certificates/%'
    OR public.can_read_certificate_storage_object(bucket_id, name)
  );

-- 8) Read-only zero-PII orphan reconciliation helper for storage vs medical_certificates metadata.
CREATE OR REPLACE FUNCTION app_private.certificate_storage_reconciliation()
RETURNS TABLE (
  bucket_certificate_objects bigint,
  certificate_metadata_rows bigint,
  orphan_storage_objects bigint,
  orphan_metadata_rows bigint,
  active_doctor_patient_links bigint
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT
    (SELECT count(*) FROM storage.objects o
     WHERE o.bucket_id = 'medical-documents' AND o.name LIKE 'certificates/%') AS bucket_certificate_objects,
    (SELECT count(*) FROM public.medical_certificates mc
     WHERE mc.status = 'signed' AND mc.signed_pdf_url IS NOT NULL) AS certificate_metadata_rows,
    (SELECT count(*) FROM storage.objects o
     WHERE o.bucket_id = 'medical-documents' AND o.name LIKE 'certificates/%'
       AND NOT EXISTS (
         SELECT 1 FROM public.medical_certificates mc WHERE mc.signed_pdf_url = o.name
       )) AS orphan_storage_objects,
    (SELECT count(*) FROM public.medical_certificates mc
     WHERE mc.status = 'signed' AND mc.signed_pdf_url IS NOT NULL
       AND NOT EXISTS (
         SELECT 1 FROM storage.objects o
         WHERE o.bucket_id = 'medical-documents' AND o.name = mc.signed_pdf_url
       )) AS orphan_metadata_rows,
    (SELECT count(*) FROM public.doctor_patient dp
     WHERE dp.status = 'active' AND dp.ended_at IS NULL) AS active_doctor_patient_links;
$$;

REVOKE ALL ON FUNCTION app_private.certificate_storage_reconciliation() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.certificate_storage_reconciliation() TO service_role;

-- 9) Ensure doctor_has_patient_access_by_id enforces active, non-ended doctor_patient links.
CREATE OR REPLACE FUNCTION public.doctor_has_patient_access_by_id(p_patient_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_doctor_id uuid;
  v_doctor_country text;
  v_patient_user_id uuid;
  v_patient_dni text;
  v_patient_country text;
BEGIN
  IF p_patient_id IS NULL OR NOT public.is_clinically_approved_doctor() THEN
    RETURN false;
  END IF;

  SELECT d.id, d.care_country
    INTO v_doctor_id, v_doctor_country
  FROM public.doctors d
  WHERE d.user_id = (SELECT auth.uid())
    AND d.active IS TRUE
  LIMIT 1;

  SELECT p.user_id, p.dni, p.care_country
    INTO v_patient_user_id, v_patient_dni, v_patient_country
  FROM public.patients p
  WHERE p.id = p_patient_id
    AND p.active IS TRUE
  LIMIT 1;

  IF v_doctor_id IS NULL OR NOT FOUND THEN
    RETURN false;
  END IF;

  IF v_doctor_country IS NOT NULL
     AND v_patient_country IS NOT NULL
     AND v_doctor_country <> v_patient_country THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1 FROM public.patient_care_team pct
    WHERE pct.doctor_id = v_doctor_id
      AND pct.patient_id = p_patient_id
      AND pct.active IS TRUE
    UNION ALL
    SELECT 1 FROM public.doctor_patient dp
    WHERE dp.doctor_id = v_doctor_id
      AND dp.patient_id = p_patient_id
      AND dp.status = 'active'
      AND dp.ended_at IS NULL
    UNION ALL
    SELECT 1 FROM public.appointments a
    WHERE a.doctor_id = v_doctor_id
      AND a.patient_id = p_patient_id
      AND a.deleted_at IS NULL
    UNION ALL
    SELECT 1 FROM public.pharmacy_dispatch_requests r
    WHERE (r.assigned_doctor_id = v_doctor_id OR r.previous_doctor_id = v_doctor_id)
      AND (
        r.patient_id = p_patient_id
        OR (v_patient_user_id IS NOT NULL AND r.requested_by_user_id = v_patient_user_id)
        OR (v_patient_dni IS NOT NULL AND r.patient_dni = v_patient_dni)
      )
    UNION ALL
    SELECT 1 FROM public.patient_private_identities ppi
    WHERE ppi.doctor_id = v_doctor_id
      AND ppi.patient_id = p_patient_id
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.doctor_has_patient_access_by_id(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.doctor_has_patient_access_by_id(uuid)
  TO authenticated, service_role;

-- 10) Reactivate an ended doctor_patient link when a new non-deleted appointment is created.
CREATE OR REPLACE FUNCTION public.ensure_doctor_patient_relationship()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.patient_id IS NOT NULL AND NEW.doctor_id IS NOT NULL AND NEW.deleted_at IS NULL THEN
    INSERT INTO public.doctor_patient (doctor_id, patient_id, status, ended_at)
    VALUES (NEW.doctor_id, NEW.patient_id, 'active', NULL)
    ON CONFLICT (doctor_id, patient_id) DO UPDATE
      SET status = 'active',
          ended_at = NULL;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_doctor_patient_relationship() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_doctor_patient_relationship() TO service_role;

COMMIT;
