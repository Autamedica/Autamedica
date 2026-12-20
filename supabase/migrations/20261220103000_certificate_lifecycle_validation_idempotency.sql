-- #1066: Certificate lifecycle (cancelled/superseded with reason, author, timestamp),
-- idempotency, timezone, coherence constraints, and zero-PII public verification events.
-- Prepared only: DO NOT apply to production (qx) without Eduardo's explicit approval.
-- Preserves #1179 MFA/passkey triggers, #1047 doctor_patient visibility, and ReFePS gates.

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- 1) Additive lifecycle, timezone, and idempotency columns on public.medical_certificates.
ALTER TABLE public.medical_certificates
  ADD COLUMN IF NOT EXISTS timezone text NOT NULL DEFAULT 'America/Argentina/Buenos_Aires',
  ADD COLUMN IF NOT EXISTS idempotency_key text,
  ADD COLUMN IF NOT EXISTS revoked_by uuid REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS revocation_reason text,
  ADD COLUMN IF NOT EXISTS superseded_by_id uuid REFERENCES public.medical_certificates(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS supersedes_id uuid REFERENCES public.medical_certificates(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.medical_certificates.timezone IS
  'IANA timezone associated with the leave period dates (e.g. America/Argentina/Buenos_Aires, America/Sao_Paulo).';
COMMENT ON COLUMN public.medical_certificates.idempotency_key IS
  'Optional client-generated idempotency key preventing duplicate drafts on double-click or retry.';
COMMENT ON COLUMN public.medical_certificates.revoked_by IS
  'Authenticated user who cancelled or superseded the certificate.';
COMMENT ON COLUMN public.medical_certificates.revocation_reason IS
  'Recorded clinical or administrative reason for cancellation or substitution.';
COMMENT ON COLUMN public.medical_certificates.superseded_by_id IS
  'Reference to the replacement certificate when status is superseded.';
COMMENT ON COLUMN public.medical_certificates.supersedes_id IS
  'Reference to the previous certificate replaced by this document.';

-- 2) Extend status check to include 'superseded' while preserving all existing statuses.
ALTER TABLE public.medical_certificates
  DROP CONSTRAINT IF EXISTS medical_certificates_status_check;

ALTER TABLE public.medical_certificates
  ADD CONSTRAINT medical_certificates_status_check
  CHECK (status IN ('draft', 'signed', 'cancelled', 'superseded', 'expired'));

-- 3) Idempotency uniqueness per issuing doctor (nullable for historical records).
CREATE UNIQUE INDEX IF NOT EXISTS medical_certificates_doctor_idempotency_key_idx
  ON public.medical_certificates (doctor_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS medical_certificates_superseded_by_idx
  ON public.medical_certificates (superseded_by_id)
  WHERE superseded_by_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS medical_certificates_supersedes_idx
  ON public.medical_certificates (supersedes_id)
  WHERE supersedes_id IS NOT NULL;

-- 4) Period and revocation coherence constraints (NOT VALID preserves historical rows).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.medical_certificates'::regclass
      AND conname = 'medical_certificates_days_range_chk'
  ) THEN
    ALTER TABLE public.medical_certificates
      ADD CONSTRAINT medical_certificates_days_range_chk
      CHECK (days_of_rest BETWEEN 0 AND 365) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.medical_certificates'::regclass
      AND conname = 'medical_certificates_period_coherence_chk'
  ) THEN
    ALTER TABLE public.medical_certificates
      ADD CONSTRAINT medical_certificates_period_coherence_chk
      CHECK (
        (rest_hours > 0 AND days_of_rest = 0 AND end_date IS NULL)
        OR (rest_hours = 0 AND days_of_rest = 0 AND end_date IS NULL)
        OR (rest_hours = 0 AND days_of_rest > 0 AND end_date = start_date + days_of_rest - 1)
      ) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.medical_certificates'::regclass
      AND conname = 'medical_certificates_revocation_reason_chk'
  ) THEN
    ALTER TABLE public.medical_certificates
      ADD CONSTRAINT medical_certificates_revocation_reason_chk
      CHECK (
        status NOT IN ('cancelled', 'superseded')
        OR (
          revoked_at IS NOT NULL
          AND revoked_by IS NOT NULL
          AND NULLIF(btrim(revocation_reason), '') IS NOT NULL
          AND char_length(btrim(revocation_reason)) BETWEEN 5 AND 500
        )
      ) NOT VALID;
  END IF;
END $$;

-- 5) Zero-PII audit table for public QR/code validations (anti-enumeration observability).
CREATE TABLE IF NOT EXISTS public.medical_certificate_verification_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  certificate_id uuid REFERENCES public.medical_certificates(id) ON DELETE SET NULL,
  reference_sha256 text NOT NULL CHECK (reference_sha256 ~ '^[a-f0-9]{64}$'),
  outcome text NOT NULL CHECK (outcome IN ('valid', 'revoked', 'superseded', 'invalid', 'rate_limited')),
  status_returned text,
  source text NOT NULL DEFAULT 'public_qr' CHECK (source IN ('public_qr', 'public_api', 'document_hash')),
  checked_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cert_verification_events_cert_id
  ON public.medical_certificate_verification_events (certificate_id, checked_at DESC)
  WHERE certificate_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_cert_verification_events_checked_at
  ON public.medical_certificate_verification_events (checked_at DESC);

ALTER TABLE public.medical_certificate_verification_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medical_certificate_verification_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.medical_certificate_verification_events FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON public.medical_certificate_verification_events TO service_role;

-- 6) Allow audited signed -> cancelled / superseded ONLY with reason, author, and timestamp,
--    while keeping signed -> draft and any mutation to clinical/evidence columns strictly forbidden.
CREATE OR REPLACE FUNCTION public.guard_certificate_electronic_evidence()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_immutable_changed boolean;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status = 'signed' THEN
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      IF NEW.status NOT IN ('cancelled', 'superseded') THEN
        RAISE EXCEPTION 'issued_certificate_status_immutable';
      END IF;

      IF NEW.revoked_at IS NULL
         OR NEW.revoked_by IS NULL
         OR NULLIF(btrim(NEW.revocation_reason), '') IS NULL
         OR char_length(btrim(NEW.revocation_reason)) < 5 THEN
        RAISE EXCEPTION 'revocation_evidence_required';
      END IF;

      v_immutable_changed := (
        to_jsonb(NEW) - ARRAY['status', 'updated_at', 'revoked_at', 'revoked_by', 'revocation_reason', 'superseded_by_id']
      ) IS DISTINCT FROM (
        to_jsonb(OLD) - ARRAY['status', 'updated_at', 'revoked_at', 'revoked_by', 'revocation_reason', 'superseded_by_id']
      );
      IF v_immutable_changed THEN
        RAISE EXCEPTION 'issued_certificate_immutable';
      END IF;
    ELSE
      IF (to_jsonb(NEW) - 'updated_at') IS DISTINCT FROM
         (to_jsonb(OLD) - 'updated_at') THEN
        RAISE EXCEPTION 'issued_certificate_immutable';
      END IF;
    END IF;
  END IF;

  IF NEW.status = 'signed' AND NEW.signature_method = 'electronic_verified' THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.medical_certificate_electronic_issuances e
      WHERE e.certificate_id = NEW.id
        AND e.pdf_hash = NEW.signature_hash
        AND e.pdf_path = NEW.signed_pdf_url
        AND e.confirmed_at = NEW.signature_verified_at
    ) THEN
      RAISE EXCEPTION 'certificate_confirmation_evidence_missing';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_certificate_electronic_evidence()
  FROM PUBLIC, anon, authenticated;

-- 7) Controlled server-side RPC for cancelling or superseding a certificate with audit evidence.
CREATE OR REPLACE FUNCTION public.revoke_medical_certificate(
  p_certificate_id uuid,
  p_actor_user_id uuid,
  p_reason text,
  p_target_status text DEFAULT 'cancelled',
  p_superseded_by_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_cert public.medical_certificates%ROWTYPE;
  v_doctor public.doctors%ROWTYPE;
  v_replacement public.medical_certificates%ROWTYPE;
  v_clean_reason text := NULLIF(btrim(coalesce(p_reason, '')), '');
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' OR p_actor_user_id IS NULL THEN
    RAISE EXCEPTION 'service_role_required' USING ERRCODE = '42501';
  END IF;

  IF p_target_status NOT IN ('cancelled', 'superseded') THEN
    RAISE EXCEPTION 'invalid_revocation_status' USING ERRCODE = '22023';
  END IF;

  IF v_clean_reason IS NULL OR char_length(v_clean_reason) < 5 OR char_length(v_clean_reason) > 500 THEN
    RAISE EXCEPTION 'revocation_reason_invalid' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_cert FROM public.medical_certificates WHERE id = p_certificate_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'certificate_missing' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_doctor FROM public.doctors WHERE id = v_cert.doctor_id FOR SHARE;
  IF NOT FOUND OR v_doctor.user_id IS DISTINCT FROM p_actor_user_id THEN
    RAISE EXCEPTION 'certificate_not_owned' USING ERRCODE = '42501';
  END IF;

  -- Idempotent replay when already transitioned to the exact same revocation state.
  IF v_cert.status = p_target_status AND v_cert.revoked_at IS NOT NULL THEN
    RETURN to_jsonb(v_cert);
  END IF;

  IF v_cert.status NOT IN ('draft', 'signed') THEN
    RAISE EXCEPTION 'certificate_cannot_be_revoked' USING ERRCODE = '55000';
  END IF;

  IF p_target_status = 'superseded' THEN
    IF p_superseded_by_id IS NULL OR p_superseded_by_id = p_certificate_id THEN
      RAISE EXCEPTION 'replacement_certificate_required' USING ERRCODE = '22023';
    END IF;
    SELECT * INTO v_replacement FROM public.medical_certificates WHERE id = p_superseded_by_id FOR SHARE;
    IF NOT FOUND
       OR v_replacement.doctor_id IS DISTINCT FROM v_cert.doctor_id
       OR v_replacement.patient_id IS DISTINCT FROM v_cert.patient_id THEN
      RAISE EXCEPTION 'replacement_certificate_mismatch' USING ERRCODE = '22023';
    END IF;
  END IF;

  UPDATE public.medical_certificates
     SET status = p_target_status,
         revoked_at = now(),
         revoked_by = p_actor_user_id,
         revocation_reason = v_clean_reason,
         superseded_by_id = CASE WHEN p_target_status = 'superseded' THEN p_superseded_by_id ELSE NULL END,
         updated_at = now()
   WHERE id = v_cert.id
   RETURNING * INTO v_cert;

  IF p_target_status = 'superseded' AND p_superseded_by_id IS NOT NULL THEN
    UPDATE public.medical_certificates
       SET supersedes_id = v_cert.id,
           updated_at = now()
     WHERE id = p_superseded_by_id
       AND status = 'draft'
       AND supersedes_id IS NULL;
  END IF;

  RETURN to_jsonb(v_cert);
END;
$$;

REVOKE ALL ON FUNCTION public.revoke_medical_certificate(uuid, uuid, text, text, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_medical_certificate(uuid, uuid, text, text, uuid)
  TO service_role;

COMMIT;
