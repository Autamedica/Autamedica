-- #1118. No doctor, license, approval, or existing storage object is backfilled.
BEGIN;

-- Public education/certifications are directory content. Identity documents and
-- degree files live in the existing private evidence bucket. Only the trusted
-- upload and review endpoints can address an object or change its review.
CREATE TABLE public.doctor_credential_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id uuid NOT NULL REFERENCES public.doctors(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('identity', 'degree')),
  extension text NOT NULL CHECK (extension IN ('pdf', 'jpg', 'png')),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  review_status text NOT NULL DEFAULT 'pending_review'
    CHECK (review_status IN ('pending_review', 'accepted', 'rejected')),
  reviewed_at timestamptz,
  reviewed_by uuid,
  correction_reason text,
  UNIQUE (doctor_id, kind),
  CHECK (
    (review_status = 'pending_review' AND reviewed_at IS NULL AND reviewed_by IS NULL)
    OR (review_status <> 'pending_review' AND reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL)
  ),
  CHECK (
    (review_status = 'rejected' AND coalesce(length(btrim(correction_reason)), 0) BETWEEN 1 AND 500)
    OR (review_status <> 'rejected' AND correction_reason IS NULL)
  )
);

ALTER TABLE public.doctor_credential_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.doctor_credential_files FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.doctor_credential_files FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.doctor_credential_files TO service_role;

-- Keep admin-only CFM evidence separate from physician uploads, even if broader
-- owner policies are added to storage later.
CREATE POLICY doctor_credential_evidence_server_only ON storage.objects AS RESTRICTIVE
  FOR ALL TO anon, authenticated
  USING (bucket_id <> 'doctor-credential-evidence')
  WITH CHECK (bucket_id <> 'doctor-credential-evidence');

-- A previously validated license belonging to this doctor must not authorize
-- a replacement credential. Preserve AR valid/exempt and all CFM evidence checks.
CREATE OR REPLACE FUNCTION app_private.is_doctor_dispatch_approved(p_doctor_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $eligibility$
  SELECT EXISTS (
    SELECT 1
    FROM public.doctors d
    JOIN public.profiles p ON p.user_id = d.user_id
    JOIN public.doctor_licenses l ON l.doctor_id = d.id
    WHERE d.id = p_doctor_id AND d.active IS TRUE
      AND p.active IS TRUE AND p.deleted_at IS NULL
      -- Match the API's existing DOCTOR_ROLES. A dual-role administrator
      -- still needs a matching doctor record, license and verification.
      AND p.role::text IN ('doctor', 'organization_admin', 'platform_admin', 'admin')
      AND NULLIF(btrim(d.license_number), '') IS NOT NULL
      AND upper(btrim(d.license_number)) !~ '^PENDING'
      AND l.status = 'active' AND l.license_type = d.license_type
      AND (
        (d.care_country = 'AR' AND d.license_type IN ('MN', 'MP')
          AND btrim(l.license_number) = btrim(d.license_number)
          AND p.sss_validation_status IN ('valid', 'exempt'))
        OR
        (d.care_country = 'BR' AND d.license_type = 'CRM'
          AND l.uf_brazil = d.uf_brazil
          AND NULLIF(regexp_replace(l.license_number, '[^0-9]', '', 'g'), '') =
              regexp_replace(d.license_number, '[^0-9]', '', 'g')
          AND l.cfm_validation_status = 'valid'
          AND NULLIF(btrim(l.cfm_evidence_path), '') IS NOT NULL
          AND char_length(btrim(coalesce(l.cfm_review_notes, ''))) >= 10
          AND l.cfm_reviewed_by IS NOT NULL
          AND l.cfm_reviewed_at IS NOT NULL
          AND l.cfm_last_checked_at IS NOT NULL)
      )
  );
$eligibility$;

-- The authenticated API and the privileged issuers use the same predicate.
-- Only a service client can ask about a different doctor. Do not require new
-- file uploads retroactively for a previously verified license.
CREATE FUNCTION public.can_issue_doctor_document(p_kind text, p_doctor_id uuid DEFAULT NULL)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $can_issue$
  SELECT EXISTS (
    SELECT 1 FROM public.doctors d
    WHERE (
      (auth.role() = 'authenticated' AND d.user_id = auth.uid()
        AND (p_doctor_id IS NULL OR d.id = p_doctor_id))
      OR (auth.role() = 'service_role' AND d.id = p_doctor_id)
    )
    AND p_kind IN ('prescription', 'certificate', 'medical_order')
    AND app_private.is_doctor_dispatch_approved(d.id)
    AND nullif(btrim(d.specialty), '') IS NOT NULL
    AND (
      (d.care_country = 'BR' AND app_private.is_valid_brazilian_cpf(d.cpf))
      OR (d.care_country = 'AR'
        AND coalesce(nullif(btrim(d.signature_image_url), ''), nullif(btrim(d.signature_url), '')) IS NOT NULL
        AND coalesce(nullif(btrim(d.stamp_image_url), ''), nullif(btrim(d.stamp_url), '')) IS NOT NULL
        AND (p_kind <> 'prescription' OR (
          nullif(btrim(d.professional_address), '') IS NOT NULL
          AND nullif(btrim(d.refeps_id), '') IS NOT NULL
          AND btrim(d.refeps_id) !~* '^demo'
        )))
    )
  );
$can_issue$;

REVOKE ALL ON FUNCTION public.can_issue_doctor_document(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_issue_doctor_document(text, uuid) TO authenticated, service_role;

-- Restrictive policies only narrow existing doctor writes. They do not grant
-- patient access, override care-country checks, or affect pharmacy updates.
CREATE POLICY doctor_prescription_credentials ON public.prescriptions AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (
    (NOT public.is_doctor() OR public.is_clinically_approved_doctor())
    AND public.can_issue_doctor_document('prescription', doctor_id)
  );
CREATE POLICY doctor_certificate_credentials ON public.medical_certificates AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (
    (NOT public.is_doctor() OR public.is_clinically_approved_doctor())
    AND public.can_issue_doctor_document('certificate', doctor_id)
  );
CREATE POLICY doctor_order_credentials ON public.medical_orders AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (
    (NOT public.is_doctor() OR public.is_clinically_approved_doctor())
    AND public.can_issue_doctor_document('medical_order', doctor_id)
  );

CREATE POLICY doctor_prescription_issuance ON public.prescriptions AS RESTRICTIVE
  FOR UPDATE TO authenticated USING (true)
  WITH CHECK (NOT public.is_doctor() OR (
    public.is_clinically_approved_doctor() AND (
      status::text IN ('cancelled', 'expired') OR public.can_issue_doctor_document('prescription', doctor_id)
    )
  ));
CREATE POLICY doctor_certificate_issuance ON public.medical_certificates AS RESTRICTIVE
  FOR UPDATE TO authenticated USING (true)
  WITH CHECK (NOT public.is_doctor() OR (
    public.is_clinically_approved_doctor() AND (
      status::text IN ('cancelled', 'expired') OR public.can_issue_doctor_document('certificate', doctor_id)
    )
  ));
CREATE POLICY doctor_order_issuance ON public.medical_orders AS RESTRICTIVE
  FOR UPDATE TO authenticated USING (true)
  WITH CHECK (NOT public.is_doctor() OR (
    public.is_clinically_approved_doctor() AND (
      status::text IN ('cancelled', 'expired') OR public.can_issue_doctor_document('medical_order', doctor_id)
    )
  ));

-- Express guests have no patient association. The existing owner and clinical
-- approval policy still applies, plus at least one saved, usable weekly slot.
CREATE POLICY doctor_guest_availability ON public.appointments AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (
    (NOT public.is_doctor() OR public.is_clinically_approved_doctor())
    AND (patient_id IS NOT NULL OR coalesce((
      SELECT bool_or(a.day_of_week BETWEEN 0 AND 6 AND a.end_time > a.start_time AND a.slot_duration > 0)
        AND NOT (count(*) >= 7 AND bool_and(a.start_time < time '00:01' AND a.end_time >= time '23:59'))
      FROM public.doctor_availability a
      WHERE a.doctor_id = appointments.doctor_id AND a.is_active IS TRUE
    ), false))
  );

-- No caller-supplied ID. Resolve even an inactive/provisional doctor's OWN
-- record without the directory SELECT policies. An empty RLS result from a
-- client query is never treated as evidence that onboarding is required.
CREATE FUNCTION public.get_my_doctor_credentials()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $snapshot$
DECLARE
  actor uuid := auth.uid();
  p public.profiles%ROWTYPE;
  d public.doctors%ROWTYPE;
  l public.doctor_licenses%ROWTYPE;
  approval jsonb;
  verification text;
  files jsonb;
BEGIN
  IF actor IS NULL OR auth.role() IS DISTINCT FROM 'authenticated' THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO STRICT p FROM public.profiles WHERE user_id = actor;
  IF p.role IS DISTINCT FROM 'doctor' OR p.active IS NOT TRUE OR p.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'doctor_identity_unavailable' USING ERRCODE = '42501';
  END IF;
  approval := public.get_my_guard_approval();
  IF approval->>'code' = 'DOCTOR_PROFILE_MISSING' THEN
    RETURN jsonb_build_object('code', 'DOCTOR_PROFILE_MISSING', 'user_id', actor);
  END IF;
  SELECT * INTO STRICT d FROM public.doctors WHERE user_id = actor;
  IF approval->>'doctor_id' IS DISTINCT FROM d.id::text
     OR approval->>'care_country' IS DISTINCT FROM d.care_country
     OR jsonb_typeof(approval->'approved') IS DISTINCT FROM 'boolean' THEN
    RAISE EXCEPTION 'inconsistent_doctor_approval' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO l FROM public.doctor_licenses dl
    WHERE dl.doctor_id = d.id AND dl.license_type = d.license_type
      AND ((d.care_country = 'AR' AND btrim(dl.license_number) = btrim(d.license_number))
        OR (d.care_country = 'BR' AND dl.uf_brazil = d.uf_brazil
          AND NULLIF(regexp_replace(dl.license_number, '[^0-9]', '', 'g'), '') =
              regexp_replace(d.license_number, '[^0-9]', '', 'g')))
    ORDER BY (dl.status = 'active') DESC, dl.updated_at DESC, dl.id LIMIT 1;
  verification := CASE
    WHEN d.care_country = 'AR' AND p.sss_validation_status = 'rejected' THEN 'rejected'
    WHEN l.status = 'suspended' THEN 'suspended'
    WHEN d.care_country = 'BR' THEN coalesce(l.cfm_validation_status, 'pending')
    ELSE coalesce(p.sss_validation_status, 'pending')
  END;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'kind', f.kind, 'status', f.review_status, 'submitted_at', f.submitted_at,
    'reviewed_at', f.reviewed_at, 'correction_reason', f.correction_reason
  ) ORDER BY f.kind), '[]'::jsonb) INTO files
  FROM public.doctor_credential_files f WHERE f.doctor_id = d.id;

  -- Never return the evidence path, reviewer identity, internal notes, audit
  -- metadata, payout details, or another user's personal information.
  RETURN jsonb_build_object(
    'code', approval->>'code', 'id', d.id, 'user_id', d.user_id,
    'active', d.active IS TRUE, 'guard_approved', approval->'approved',
    'verification_status', verification, 'sss_validation_status', p.sss_validation_status,
    'last_checked_at', CASE WHEN d.care_country = 'BR' THEN l.cfm_last_checked_at ELSE p.sss_last_checked_at END,
    'credential_submitted_at', l.created_at, 'credential_files', files,
    'license_number', d.license_number, 'license_type', d.license_type,
    'care_country', d.care_country, 'uf_brazil', d.uf_brazil,
    'specialty', d.specialty, 'subspecialty', d.subspecialty,
    'years_experience', d.years_experience, 'bio', d.bio, 'consultation_fee', d.consultation_fee,
    'rqe_number', d.rqe_number, 'cpf', d.cpf, 'refeps_id', d.refeps_id,
    'enrollment_entity', d.enrollment_entity, 'enrollment_jurisdiction', d.enrollment_jurisdiction,
    'professional_address', d.professional_address,
    'signature_image_url', coalesce(nullif(btrim(d.signature_image_url), ''), d.signature_url),
    'stamp_image_url', coalesce(nullif(btrim(d.stamp_image_url), ''), d.stamp_url)
  );
END;
$snapshot$;

REVOKE ALL ON FUNCTION public.get_my_doctor_credentials() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_doctor_credentials() TO authenticated;

COMMIT;
