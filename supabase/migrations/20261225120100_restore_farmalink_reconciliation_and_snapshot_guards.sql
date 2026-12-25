-- Ref #1052: Forward-fix restoring ONLY the missing Farmalink reconciliation RPCs,
-- response audit columns, and snapshot immutability triggers from 20261121011500
-- without overwriting newer December definitions:
--   - preserves 20261126130000 claim_farmalink_issue / get_farmalink_recovery
--   - preserves 20261213040000 & 20261219060000 (keeps complete_farmalink_artifact revoked
--     and leaves finalize_prescription_pdf as the single publication boundary).
-- Safe and idempotent on both clean CI replays and production qx.

BEGIN;

CREATE SCHEMA IF NOT EXISTS app_private;

-- 1. Snapshot immutability trigger on public.farmalink_issue_attempts
CREATE OR REPLACE FUNCTION app_private.guard_farmalink_issue_snapshot()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.prescription_id IS DISTINCT FROM OLD.prescription_id
     OR NEW.attempt_id IS DISTINCT FROM OLD.attempt_id
     OR NEW.doctor_user_id IS DISTINCT FROM OLD.doctor_user_id
     OR NEW.request_sha256 IS DISTINCT FROM OLD.request_sha256
     OR NEW.issue_snapshot IS DISTINCT FROM OLD.issue_snapshot THEN
    RAISE EXCEPTION 'farmalink_issue_snapshot_immutable' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION app_private.guard_farmalink_issue_snapshot()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_farmalink_issue_snapshot ON public.farmalink_issue_attempts;
CREATE TRIGGER trg_farmalink_issue_snapshot
BEFORE UPDATE ON public.farmalink_issue_attempts
FOR EACH ROW EXECUTE FUNCTION app_private.guard_farmalink_issue_snapshot();

-- 2. Reconciliation response evidence columns on public.farmalink_operation_events
ALTER TABLE public.farmalink_operation_events
  ADD COLUMN IF NOT EXISTS response_body text
    CHECK (response_body IS NULL OR octet_length(response_body) <= 131072);

ALTER TABLE public.farmalink_operation_events
  ADD COLUMN IF NOT EXISTS response_sha256 text
    CHECK (response_sha256 IS NULL OR response_sha256 ~ '^[0-9a-f]{64}$');

-- 3. Server-only Farmalink reconciliation RPCs
CREATE OR REPLACE FUNCTION public.list_farmalink_pending(
  p_actor_user_id uuid,
  p_limit integer DEFAULT 100
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF current_user <> 'service_role' OR NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE user_id = p_actor_user_id
      AND active IS TRUE
      AND role IN ('admin', 'platform_admin')
  ) THEN
    RAISE EXCEPTION 'farmalink_admin_required' USING ERRCODE = '42501';
  END IF;

  RETURN (
    SELECT coalesce(jsonb_agg(x), '[]'::jsonb)
    FROM (
      SELECT
        prescription_id,
        attempt_id,
        state,
        created_at,
        updated_at,
        (issue_snapshot IS NOT NULL) AS has_snapshot
      FROM public.farmalink_issue_attempts
      WHERE state IN ('reserved', 'unknown')
      ORDER BY created_at
      LIMIT greatest(1, least(coalesce(p_limit, 100), 100))
    ) x
  );
END;
$$;

REVOKE ALL ON FUNCTION public.list_farmalink_pending(uuid, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_farmalink_pending(uuid, integer)
  TO service_role;

CREATE OR REPLACE FUNCTION public.get_farmalink_reconciliation_context(
  p_prescription_id uuid,
  p_actor_user_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  a public.farmalink_issue_attempts%ROWTYPE;
BEGIN
  IF current_user <> 'service_role' OR NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE user_id = p_actor_user_id
      AND active IS TRUE
      AND role IN ('admin', 'platform_admin')
  ) THEN
    RAISE EXCEPTION 'farmalink_admin_required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO a
  FROM public.farmalink_issue_attempts
  WHERE prescription_id = p_prescription_id;

  IF NOT FOUND OR a.state NOT IN ('reserved', 'unknown') OR a.issue_snapshot IS NULL THEN
    RAISE EXCEPTION 'farmalink_not_reconcilable' USING ERRCODE = '55000';
  END IF;

  RETURN jsonb_build_object(
    'attempt_id', a.attempt_id,
    'request_sha256', a.request_sha256,
    'snapshot', a.issue_snapshot
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_farmalink_reconciliation_context(uuid, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_farmalink_reconciliation_context(uuid, uuid)
  TO service_role;

CREATE OR REPLACE FUNCTION public.reconcile_farmalink_issue(
  p_prescription_id uuid,
  p_attempt_id uuid,
  p_actor_user_id uuid,
  p_vendor_id text,
  p_request_sha256 text,
  p_evidence_sha256 text,
  p_response_sha256 text,
  p_provider_reference text,
  p_response_body text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  a public.farmalink_issue_attempts%ROWTYPE;
BEGIN
  IF current_user <> 'service_role' OR NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE user_id = p_actor_user_id
      AND active IS TRUE
      AND role IN ('admin', 'platform_admin')
  ) THEN
    RAISE EXCEPTION 'farmalink_admin_required' USING ERRCODE = '42501';
  END IF;

  IF p_vendor_id IS NULL OR p_vendor_id !~ '^[0-9]{1,32}$'
     OR p_evidence_sha256 IS NULL OR p_evidence_sha256 !~ '^[0-9a-f]{64}$'
     OR p_response_sha256 IS NULL OR p_response_sha256 !~ '^[0-9a-f]{64}$'
     OR p_response_body IS NULL OR octet_length(p_response_body) > 131072
     OR encode(sha256(convert_to(p_response_body, 'UTF8')), 'hex') IS DISTINCT FROM p_response_sha256
     OR p_provider_reference IS NULL OR length(btrim(p_provider_reference)) NOT BETWEEN 3 AND 250 THEN
    RAISE EXCEPTION 'farmalink_invalid_reconciliation_evidence' USING ERRCODE = '22023';
  END IF;

  PERFORM 1
  FROM public.prescriptions
  WHERE id = p_prescription_id AND country_code = 'AR'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'farmalink_not_reconcilable' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO a
  FROM public.farmalink_issue_attempts
  WHERE prescription_id = p_prescription_id
    AND attempt_id = p_attempt_id
    AND request_sha256 = p_request_sha256
  FOR UPDATE;

  IF NOT FOUND OR a.state NOT IN ('reserved', 'unknown') OR a.issue_snapshot IS NULL THEN
    RETURN false;
  END IF;

  -- Only the server's strict consulta comparison can invoke this RPC. No browser execution.
  UPDATE public.farmalink_issue_attempts
  SET state = 'confirmed',
      vendor_id = p_vendor_id,
      response_code = '00',
      updated_at = now()
  WHERE prescription_id = p_prescription_id;

  INSERT INTO public.farmalink_operation_events(
    prescription_id,
    attempt_id,
    actor_user_id,
    action,
    evidence_sha256,
    response_sha256,
    provider_reference,
    response_body
  )
  VALUES (
    p_prescription_id,
    p_attempt_id,
    p_actor_user_id,
    'reconciled',
    p_evidence_sha256,
    p_response_sha256,
    btrim(p_provider_reference),
    p_response_body
  );

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.reconcile_farmalink_issue(uuid, uuid, uuid, text, text, text, text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reconcile_farmalink_issue(uuid, uuid, uuid, text, text, text, text, text, text)
  TO service_role;

-- 4. Strengthened prescription snapshot & artifact identity immutability trigger
CREATE OR REPLACE FUNCTION app_private.guard_farmalink_prescription_snapshot()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  a public.farmalink_issue_attempts%ROWTYPE;
BEGIN
  SELECT * INTO a FROM public.farmalink_issue_attempts WHERE prescription_id = NEW.id;
  IF FOUND AND TG_OP = 'UPDATE' THEN
    IF (NEW.patient_id, NEW.doctor_id, NEW.country_code, NEW.clinical_data)
       IS DISTINCT FROM (OLD.patient_id, OLD.doctor_id, OLD.country_code, OLD.clinical_data) THEN
      RAISE EXCEPTION 'farmalink_snapshot_immutable' USING ERRCODE = '42501';
    END IF;
    IF (NEW.cuir, NEW.vendor_name, NEW.vendor_id, NEW.signed_pdf_url, NEW.qr_code_content, NEW.signature_method)
       IS DISTINCT FROM (OLD.cuir, OLD.vendor_name, OLD.vendor_id, OLD.signed_pdf_url, OLD.qr_code_content, OLD.signature_method) THEN
      IF current_setting('role', true) IS DISTINCT FROM 'service_role'
         OR a.artifact_path IS NOT NULL
         OR a.state <> 'confirmed'
         OR a.response_code IS NULL
         OR a.response_code NOT IN ('00', '0')
         OR NEW.vendor_name IS DISTINCT FROM 'farmalink'
         OR NEW.vendor_id IS DISTINCT FROM a.vendor_id
         OR a.issue_snapshot IS NULL
         OR NEW.cuir IS DISTINCT FROM a.issue_snapshot#>>'{pdfInput,existingCuir}' THEN
        RAISE EXCEPTION 'farmalink_artifact_identity_immutable' USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  IF NEW.vendor_name = 'farmalink' AND NOT EXISTS (
    SELECT 1 FROM public.farmalink_issue_attempts x
    WHERE x.prescription_id = NEW.id
      AND x.state = 'confirmed'
      AND x.vendor_id = NEW.vendor_id
      AND x.response_code IN ('00', '0')
  ) THEN
    RAISE EXCEPTION 'farmalink_unconfirmed_vendor' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION app_private.guard_farmalink_prescription_snapshot()
  FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
