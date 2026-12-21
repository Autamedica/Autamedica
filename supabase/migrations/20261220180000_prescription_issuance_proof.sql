-- #659. Keep WebAuthn evidence private, including after session rotation.
-- No changes to issuance, existing grants, stored documents or historical rows.
BEGIN;

CREATE FUNCTION public.has_prescription_issuance_proof(p_id uuid, p_sha256 text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $proof$
  SELECT auth.role() = 'service_role' AND EXISTS (
    SELECT 1
    FROM public.prescriptions r
    JOIN public.doctors d ON d.id = r.doctor_id AND d.user_id = r.pdf_author_user_id
      AND d.care_country = r.country_code AND d.license_number = r.pdf_author_license
    JOIN app_private.mfa_issuances m ON m.document_id = r.id AND m.user_id = d.user_id
      AND m.scope = 'prescription:' || r.id::text
    JOIN public.prescription_audit_events s ON s.prescription_id = r.id
      AND s.event_type = CASE r.signature_method
        WHEN 'electronic_verified' THEN 'ACT_ELECTRONIC_SIGNATURE'
        WHEN 'ac_external' THEN 'ACT_DIGITAL_SIGNATURE' END
      AND s.user_id = d.user_id AND s.signature_hash = r.pdf_sha256
      AND s.timestamp = r.pdf_integrity_captured_at
      AND s.metadata->>'refeps_id' = d.refeps_id
      AND (s.metadata->>'expires_at')::timestamptz > statement_timestamp()
    WHERE r.id = p_id AND r.pdf_sha256 = p_sha256 AND r.pdf_format_version = '1'
      AND r.status IN ('active','sent') AND r.country_code = 'AR'
      AND public.can_issue_doctor_document('prescription', d.id)
      -- Only mfa_issue_guard can consume the reservation during publication.
      AND m.confirmed_at <= m.reserved_at AND m.reserved_at <= m.issued_at
      AND m.issued_at >= r.pdf_integrity_captured_at
      AND m.issued_at < m.confirmed_at + interval '90 seconds'
      AND NOT EXISTS (
        SELECT 1 FROM public.prescription_audit_events e
        WHERE e.prescription_id = r.id
          AND e.event_type IN ('cancelled','revoked','expired','superseded','ACT_FARMALINK_BAJA')
      )
  );
$proof$;
REVOKE ALL ON FUNCTION public.has_prescription_issuance_proof(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.has_prescription_issuance_proof(uuid,text) TO service_role;

COMMIT;
