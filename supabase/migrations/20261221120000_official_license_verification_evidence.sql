-- Ref #608. Record prior manual reviews separately from official checks.
-- Preserve the original check time, including an unknown date.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL timezone = 'UTC';

-- #1120 left these three CHECKs unnamed. Resolve the actual names by their
-- exact column sets in the replay catalog. Abort on missing/ambiguous checks.
DO $constraints$
DECLARE
  columns_key text;
  check_name name;
BEGIN
  FOREACH columns_key IN ARRAY ARRAY['origin', 'source', 'license_until,reason,result,valid_until'] LOOP
    SELECT c.conname INTO STRICT check_name
    FROM pg_catalog.pg_constraint c
    WHERE c.conrelid = 'app_private.doctor_refeps_checks'::regclass AND c.contype = 'c'
      AND (SELECT string_agg(a.attname, ',' ORDER BY a.attname)
           FROM pg_catalog.pg_attribute a
           WHERE a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)) = columns_key;
    EXECUTE format('ALTER TABLE app_private.doctor_refeps_checks DROP CONSTRAINT %I', check_name);
  END LOOP;
END;
$constraints$;

ALTER TABLE app_private.doctor_refeps_checks
  ADD COLUMN recorded_at timestamptz,
  ALTER COLUMN checked_at DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS professional_user_id uuid,
  ADD COLUMN IF NOT EXISTS license_type text CHECK (license_type IN ('MN','MP')),
  ADD COLUMN IF NOT EXISTS license_number text,
  ADD COLUMN IF NOT EXISTS jurisdiction text,
  ADD COLUMN IF NOT EXISTS refeps_id text,
  ADD COLUMN IF NOT EXISTS verification_method text CHECK (verification_method IN (
    'bus_fhir_practitioner', 'directory_and_bus_fhir_practitioner', 'legacy_manual_sisa_review'
  )),
  ADD COLUMN IF NOT EXISTS actor_user_id uuid,
  ADD COLUMN IF NOT EXISTS audit_log_id uuid;

UPDATE app_private.doctor_refeps_checks SET recorded_at = checked_at;
ALTER TABLE app_private.doctor_refeps_checks
  ALTER COLUMN recorded_at SET NOT NULL,
  ALTER COLUMN recorded_at SET DEFAULT clock_timestamp(),
  ADD CONSTRAINT refeps_origin CHECK (origin IN ('monthly','admin','legacy_transition')),
  ADD CONSTRAINT refeps_source CHECK (source IN ('national_refeps_api','legacy_manual_sisa_review')),
  ADD CONSTRAINT refeps_checked_at CHECK (checked_at IS NOT NULL OR origin = 'legacy_transition'),
  ADD CONSTRAINT refeps_decision CHECK (
    (origin = 'legacy_transition' AND source = 'legacy_manual_sisa_review'
      AND verification_method IS NOT DISTINCT FROM 'legacy_manual_sisa_review'
      AND result = 'valid' AND reason = 'legacy_valid_transition'
      AND actor_user_id IS NULL AND license_until IS NULL AND audit_log_id IS NOT NULL
      AND next_check_at >= recorded_at AND valid_until IS NOT NULL
      AND valid_until = recorded_at + interval '30 days')
    OR (origin IN ('monthly','admin') AND source = 'national_refeps_api'
      AND verification_method IS DISTINCT FROM 'legacy_manual_sisa_review' AND (
        (result = 'valid' AND reason = 'active' AND valid_until IS NOT NULL)
        OR (result = 'irregular' AND reason IN ('suspended','revoked','expired','not_found') AND valid_until IS NULL)
        OR (result = 'error' AND reason IN ('timeout','unavailable','identity','configuration','invalid_response')
            AND valid_until IS NULL AND license_until IS NULL)
      ))
  );
CREATE UNIQUE INDEX doctor_refeps_one_legacy ON app_private.doctor_refeps_checks (doctor_id)
  WHERE origin = 'legacy_transition';
DROP INDEX app_private.doctor_refeps_latest;
CREATE INDEX doctor_refeps_latest ON app_private.doctor_refeps_checks (doctor_id, recorded_at DESC, id DESC);

-- Keep the event identifier independently of audit_logs retention. Both
-- writes are atomic. Only the service can read history, never a browser.
CREATE UNIQUE INDEX IF NOT EXISTS doctor_refeps_audit_event
  ON app_private.doctor_refeps_checks (audit_log_id) WHERE audit_log_id IS NOT NULL;
ALTER TABLE app_private.doctor_refeps_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_private.doctor_refeps_checks FORCE ROW LEVEL SECURITY;
REVOKE ALL ON app_private.doctor_refeps_checks FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON app_private.doctor_refeps_checks TO service_role;
DROP POLICY IF EXISTS refeps_server_read ON app_private.doctor_refeps_checks;
CREATE POLICY refeps_server_read ON app_private.doctor_refeps_checks
  FOR SELECT TO service_role USING (true);

CREATE OR REPLACE FUNCTION app_private.protect_refeps_evidence()
RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $immutable$
BEGIN
  -- Enforce initial equality on insert so a scheduler can later advance it.
  IF TG_OP = 'INSERT' THEN
    IF NEW.origin = 'legacy_transition' AND NEW.next_check_at IS DISTINCT FROM NEW.recorded_at THEN
      RAISE EXCEPTION 'LEGACY_RECHECK_DUE_ON_RECORD' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND (OLD.origin <> 'legacy_transition' OR NEW.next_check_at >= OLD.next_check_at)
      AND (to_jsonb(OLD) - 'next_check_at') = (to_jsonb(NEW) - 'next_check_at') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'REFEPS_EVIDENCE_IMMUTABLE' USING ERRCODE = '42501';
END;
$immutable$;
REVOKE ALL ON FUNCTION app_private.protect_refeps_evidence() FROM PUBLIC, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS protect_refeps_evidence ON app_private.doctor_refeps_checks;
CREATE TRIGGER protect_refeps_evidence BEFORE INSERT OR UPDATE OR DELETE ON app_private.doctor_refeps_checks
  FOR EACH ROW EXECUTE FUNCTION app_private.protect_refeps_evidence();

-- Only the migration owner can take this snapshot. An earlier official block
-- (including an actual license end) must survive. Never supersede a new #608
-- official decision if the owner repeats the backfill.
CREATE FUNCTION app_private.backfill_legacy_license_transition()
RETURNS void LANGUAGE sql SET search_path = '' SET timezone = 'UTC'
AS $backfill$
  WITH candidates AS MATERIALIZED (
    SELECT d.id, d.user_id, d.license_type, d.license_number, d.enrollment_jurisdiction, d.refeps_id,
      p.sss_last_checked_at, clock_timestamp() AS recorded_at
    FROM public.doctors d JOIN public.profiles p ON p.user_id = d.user_id
    LEFT JOIN LATERAL (
      SELECT c.result, c.license_until, c.verification_method
      FROM app_private.doctor_refeps_checks c
      WHERE c.doctor_id = d.id AND c.source = 'national_refeps_api' AND c.result <> 'error'
      ORDER BY c.recorded_at DESC, c.id DESC LIMIT 1
    ) prior ON true
    WHERE d.care_country = 'AR' AND d.active AND p.active AND p.deleted_at IS NULL
      AND p.sss_validation_status = 'valid' AND prior.result IS DISTINCT FROM 'irregular'
      AND (prior.license_until IS NULL OR prior.license_until > now())
      AND prior.verification_method IS NULL
  ), inserted AS (
    INSERT INTO app_private.doctor_refeps_checks (
      doctor_id, professional_user_id, license_type, license_number, jurisdiction, refeps_id,
      checked_at, recorded_at, next_check_at, valid_until, license_until, actor_user_id,
      origin, source, verification_method, result, reason, audit_log_id
    )
    SELECT id, user_id, license_type, license_number, enrollment_jurisdiction, refeps_id,
      sss_last_checked_at, recorded_at, recorded_at, recorded_at + interval '30 days', NULL, NULL,
      'legacy_transition', 'legacy_manual_sisa_review', 'legacy_manual_sisa_review',
      'valid', 'legacy_valid_transition', gen_random_uuid()
    FROM candidates
    ON CONFLICT (doctor_id) WHERE origin = 'legacy_transition' DO NOTHING
    RETURNING *
  )
  INSERT INTO public.audit_logs (id, user_id, action, resource_type, resource_id, metadata)
  SELECT audit_log_id, NULL, 'doctor_legacy_license_transition', 'doctor', doctor_id,
    jsonb_build_object('refeps_check_id', id, 'origin', origin, 'source', source,
      'verification_method', verification_method, 'checked_at', checked_at, 'recorded_at', recorded_at,
      'next_check_at', next_check_at, 'valid_until', valid_until,
      'valid_until_purpose', 'administrative_monthly_recheck_only', 'eligibility_expires', false)
  FROM inserted;
$backfill$;
REVOKE ALL ON FUNCTION app_private.backfill_legacy_license_transition()
  FROM PUBLIC, anon, authenticated, service_role;
SELECT app_private.backfill_legacy_license_transition();

-- The roster follows the last attempt (including a scheduled retry). The
-- blocking decision below follows only the last conclusive result.
CREATE OR REPLACE VIEW app_private.refeps_roster AS
SELECT d.id AS doctor_id, d.license_number, d.license_type, d.enrollment_jurisdiction,
       d.refeps_id, p.first_name, p.last_name,
       CASE WHEN last_check.origin = 'legacy_transition' AND (
         last_check.professional_user_id IS DISTINCT FROM d.user_id
         OR last_check.license_type IS DISTINCT FROM d.license_type
         OR last_check.license_number IS DISTINCT FROM d.license_number
         OR last_check.jurisdiction IS DISTINCT FROM d.enrollment_jurisdiction
         OR last_check.refeps_id IS DISTINCT FROM d.refeps_id
       ) THEN last_check.recorded_at ELSE last_check.next_check_at END AS next_check_at,
       concat_ws('/', d.xmin::text, p.xmin::text, last_check.id) AS revision
FROM public.doctors d JOIN public.profiles p ON p.user_id = d.user_id
LEFT JOIN LATERAL (
  SELECT c.* FROM app_private.doctor_refeps_checks c
  WHERE c.doctor_id = d.id ORDER BY c.recorded_at DESC, c.id DESC LIMIT 1
) last_check ON true
WHERE d.care_country = 'AR' AND d.license_type IN ('MN','MP') AND d.active
  AND p.active AND p.deleted_at IS NULL
  AND p.role::text IN ('doctor','admin','platform_admin','organization_admin');

CREATE OR REPLACE FUNCTION app_private.refeps_blocked(p_doctor_id uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = ''
AS $block$
  SELECT coalesce((
    SELECT c.result = 'irregular' OR c.license_until <= now()
    FROM app_private.doctor_refeps_checks c
    WHERE c.doctor_id = p_doctor_id AND c.result <> 'error'
    ORDER BY c.recorded_at DESC, c.id DESC LIMIT 1
  ), false);
$block$;

CREATE OR REPLACE FUNCTION public.refeps_monthly_report(p_month date DEFAULT current_date)
RETURNS TABLE (reviewed bigint, valid bigint, irregular bigint, errors bigint, attempts bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' SET timezone = 'UTC'
AS $report$
  WITH ranked AS (
    SELECT c.result, row_number() OVER (PARTITION BY c.doctor_id ORDER BY c.recorded_at DESC, c.id DESC) AS n
    FROM app_private.doctor_refeps_checks c
    WHERE c.origin = 'monthly' AND c.source = 'national_refeps_api'
      AND c.checked_at >= date_trunc('month', p_month::timestamp)
      AND c.checked_at < date_trunc('month', p_month::timestamp) + interval '1 month'
  )
  SELECT count(*) FILTER (WHERE n = 1),
    count(*) FILTER (WHERE n = 1 AND result = 'valid'),
    count(*) FILTER (WHERE n = 1 AND result = 'irregular'),
    count(*) FILTER (WHERE n = 1 AND result = 'error'), count(*) FROM ranked;
$report$;

-- Trusted server input only. The scheduled job supplies the roster revision.
-- The live check can target unsaved form values, so persist the actual query
-- and compare a positive response to the locked credential before accepting it.
CREATE OR REPLACE FUNCTION public.record_license_verification(
  p_doctor_id uuid, p_origin text, p_reason text, p_license_until timestamptz DEFAULT NULL,
  p_revision text DEFAULT NULL, p_actor_user_id uuid DEFAULT NULL, p_user_id uuid DEFAULT NULL,
  p_license_type text DEFAULT NULL, p_license_number text DEFAULT NULL,
  p_jurisdiction text DEFAULT NULL, p_refeps_id text DEFAULT NULL, p_started_at timestamptz DEFAULT NULL
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $record$
DECLARE
  doc public.doctors%ROWTYPE;
  checked timestamptz;
  outcome text;
  reason_code text := p_reason;
  check_id uuid := gen_random_uuid();
  event_id uuid;
  method text;
  expires timestamptz;
BEGIN
  SELECT * INTO doc FROM public.doctors d
    WHERE d.id = p_doctor_id AND d.care_country = 'AR' FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;

  IF p_origin = 'monthly' THEN
    IF NOT EXISTS (
      SELECT 1 FROM app_private.refeps_roster r
      WHERE r.doctor_id = p_doctor_id AND r.revision = p_revision
        AND (r.next_check_at IS NULL OR r.next_check_at <= now())
    ) THEN RETURN false; END IF;
    p_actor_user_id := NULL;
    p_license_type := doc.license_type;
    p_license_number := doc.license_number;
    p_jurisdiction := doc.enrollment_jurisdiction;
    p_refeps_id := doc.refeps_id;
  ELSIF p_origin = 'admin' THEN
    IF p_user_id IS DISTINCT FROM doc.user_id OR NOT EXISTS (
      SELECT 1 FROM public.profiles a WHERE a.user_id = p_actor_user_id
        AND a.active AND a.deleted_at IS NULL AND a.role::text IN ('admin','platform_admin','organization_admin')
    ) THEN RETURN false; END IF;
    IF p_reason = 'active' AND (
      p_license_type IS DISTINCT FROM doc.license_type
      OR p_license_number IS DISTINCT FROM doc.license_number
      OR p_jurisdiction IS DISTINCT FROM doc.enrollment_jurisdiction
      OR p_refeps_id IS DISTINCT FROM doc.refeps_id
      OR p_started_at IS NULL OR p_started_at > clock_timestamp()
      OR EXISTS (SELECT 1 FROM app_private.doctor_refeps_checks c
        WHERE c.doctor_id = doc.id AND c.recorded_at >= p_started_at AND c.result <> 'error')
    ) THEN RETURN false; END IF;
  ELSE
    RETURN false;
  END IF;

  checked := clock_timestamp();
  method := CASE WHEN p_origin = 'monthly' AND btrim(p_refeps_id) ~ '^[0-9]{12}$'
    THEN 'bus_fhir_practitioner' ELSE 'directory_and_bus_fhir_practitioner' END;
  IF reason_code = 'active' AND p_license_until <= checked THEN reason_code := 'expired'; END IF;
  -- An unbound positive cannot establish official evidence. In particular a
  -- monthly lookup without jurisdiction must leave the manual decision intact.
  IF reason_code = 'active' AND (nullif(btrim(p_jurisdiction),'') IS NULL
      OR p_license_type IS NULL OR nullif(btrim(p_license_number),'') IS NULL
      OR btrim(p_license_number) ~* '^PENDING')
    AND (SELECT c.origin FROM app_private.doctor_refeps_checks c
         WHERE c.doctor_id = doc.id AND c.result <> 'error'
         ORDER BY c.recorded_at DESC, c.id DESC LIMIT 1) = 'legacy_transition' THEN
    reason_code := 'invalid_response';
    p_license_until := NULL;
  END IF;
  outcome := CASE WHEN reason_code = 'active' THEN 'valid'
    WHEN reason_code IN ('suspended','revoked','expired','not_found') THEN 'irregular' ELSE 'error' END;
  IF outcome = 'valid' THEN
    expires := least(checked + interval '1 month', p_license_until);
  END IF;

  -- No names, identifiers from patient records, tokens or provider payloads.
  -- The constrained reason/result pair in the ledger also guards this event.
  INSERT INTO public.audit_logs (user_id, action, resource_type, resource_id, metadata)
  VALUES (p_actor_user_id, 'doctor_official_license_verification', 'doctor', doc.id,
    jsonb_build_object('refeps_check_id', check_id, 'origin', p_origin,
      'source', 'national_refeps_api', 'verification_method', method,
      'checked_at', checked, 'valid_until', expires, 'result', outcome, 'reason', reason_code))
  RETURNING id INTO event_id;

  INSERT INTO app_private.doctor_refeps_checks
    (id, doctor_id, checked_at, origin, source, result, reason, valid_until, license_until, next_check_at,
     professional_user_id, license_type, license_number, jurisdiction, refeps_id,
     verification_method, actor_user_id, audit_log_id)
  VALUES (check_id, doc.id, checked, p_origin, 'national_refeps_api', outcome, reason_code,
    expires, p_license_until,
    CASE WHEN outcome = 'error' THEN checked + interval '6 hours'
         WHEN outcome = 'valid' THEN least(checked + interval '27 days', p_license_until)
         ELSE checked + interval '27 days' END,
    doc.user_id, p_license_type, p_license_number, p_jurisdiction, p_refeps_id,
    method, p_actor_user_id, event_id);

  IF outcome = 'irregular' THEN
    INSERT INTO public.portal_notifications
      (user_id, audience, category, type, title, body, action_url, action_label, priority, dedupe_key, context_data)
    SELECT p.user_id, 'admin', 'system', 'refeps_irregular', 'ReFePS · Matrícula no habilitada',
      'Revisá la habilitación profesional. La emisión está bloqueada.',
      '/admin/doctors', 'Revisar matrícula', 'urgent', 'refeps:' || check_id,
      jsonb_build_object('doctor_id', p_doctor_id, 'reason', reason_code)
    FROM public.profiles p WHERE p.role::text IN ('admin','platform_admin')
      AND p.active AND p.deleted_at IS NULL;
  END IF;
  RETURN reason_code = p_reason;
END;
$record$;

REVOKE ALL ON FUNCTION public.record_license_verification(uuid,text,text,timestamptz,text,uuid,uuid,text,text,text,text,timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_license_verification(uuid,text,text,timestamptz,text,uuid,uuid,text,text,text,text,timestamptz)
  TO service_role;

-- Keep the #1120 batch signature. An old admin caller without the checked
-- credential must fail, even when a different credential is now on file.
CREATE OR REPLACE FUNCTION public.record_refeps_check(
  p_doctor_id uuid, p_origin text, p_reason text,
  p_license_until timestamptz DEFAULT NULL, p_revision text DEFAULT NULL
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $batch$
BEGIN
  IF p_origin IS DISTINCT FROM 'monthly' THEN RETURN false; END IF;
  RETURN public.record_license_verification(p_doctor_id, p_origin, p_reason, p_license_until, p_revision);
END;
$batch$;
REVOKE ALL ON FUNCTION public.record_refeps_check(uuid,text,text,timestamptz,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_refeps_check(uuid,text,text,timestamptz,text) TO service_role;

-- Only a later conclusive decision can replace a prior manual review.
-- Credential matching and expiry remain mandatory for official evidence.
CREATE OR REPLACE VIEW app_private.ar_license_evidence AS
SELECT d.id AS doctor_id,
  CASE
    WHEN app_private.refeps_blocked(d.id) OR c.result = 'irregular' THEN 'irregular'
    WHEN c.origin = 'legacy_transition' AND c.recorded_at <= now() THEN 'legacy_transition'
    WHEN c.result IS DISTINCT FROM 'valid' OR c.source IS DISTINCT FROM 'national_refeps_api'
      OR c.verification_method IS NULL OR c.audit_log_id IS NULL OR c.checked_at > clock_timestamp()
      OR (c.origin = 'admin' AND c.actor_user_id IS NULL)
      OR nullif(btrim(c.license_number),'') IS NULL OR btrim(c.license_number) ~* '^PENDING'
      OR c.license_type IS NULL OR nullif(btrim(c.jurisdiction),'') IS NULL THEN 'missing'
    WHEN c.credential_changed THEN 'changed'
    WHEN c.valid_until IS NULL OR c.valid_until <= clock_timestamp()
      OR c.checked_at + interval '1 month' <= clock_timestamp()
      OR c.license_until <= clock_timestamp() THEN 'expired'
    ELSE 'verified'
  END AS evidence_status,
  c.valid_until, c.source, c.checked_at, c.recorded_at, c.next_check_at, c.credential_changed,
  array_remove(ARRAY[
    CASE WHEN nullif(btrim(d.license_type),'') IS NULL THEN 'license_type' END,
    CASE WHEN nullif(btrim(d.license_number),'') IS NULL THEN 'license_number' END,
    CASE WHEN nullif(btrim(d.enrollment_jurisdiction),'') IS NULL THEN 'jurisdiction' END,
    CASE WHEN nullif(btrim(d.refeps_id),'') IS NULL THEN 'refeps_id' END,
    CASE WHEN nullif(btrim(d.professional_address),'') IS NULL THEN 'professional_address' END,
    CASE WHEN coalesce(nullif(btrim(d.signature_image_url),''), nullif(btrim(d.signature_url),'')) IS NULL THEN 'signature' END,
    CASE WHEN coalesce(nullif(btrim(d.stamp_image_url),''), nullif(btrim(d.stamp_url),'')) IS NULL THEN 'stamp' END,
    CASE WHEN c.checked_at IS NULL THEN 'checked_at' END
  ], NULL) AS missing_fields
FROM public.doctors d
LEFT JOIN LATERAL (
  SELECT h.*, (h.professional_user_id IS DISTINCT FROM d.user_id
      OR h.license_type IS DISTINCT FROM d.license_type
      OR h.license_number IS DISTINCT FROM d.license_number
      OR h.jurisdiction IS DISTINCT FROM d.enrollment_jurisdiction
      OR h.refeps_id IS DISTINCT FROM d.refeps_id) AS credential_changed
  FROM app_private.doctor_refeps_checks h
  WHERE h.doctor_id = d.id AND h.result <> 'error'
  ORDER BY h.recorded_at DESC, h.id DESC LIMIT 1
) c ON true
WHERE d.care_country = 'AR';
REVOKE ALL ON app_private.ar_license_evidence FROM PUBLIC, anon, authenticated, service_role;

-- Only an owner or trusted server can request a verdict. Never expose history.
CREATE OR REPLACE FUNCTION public.license_evidence_status(p_doctor_id uuid DEFAULT NULL)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $status$
  SELECT CASE WHEN d.care_country = 'BR' THEN 'br' ELSE e.evidence_status END
  FROM public.doctors d LEFT JOIN app_private.ar_license_evidence e ON e.doctor_id = d.id
  WHERE (auth.role() = 'authenticated' AND d.user_id = auth.uid()
           AND (p_doctor_id IS NULL OR d.id = p_doctor_id))
     OR (auth.role() = 'service_role' AND d.id = p_doctor_id);
$status$;
REVOKE ALL ON FUNCTION public.license_evidence_status(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.license_evidence_status(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_license_verification_monitoring(p_doctor_ids uuid[])
RETURNS TABLE (
  doctor_id uuid, evidence_status text, valid_until timestamptz, last_error_at timestamptz,
  source text, checked_at timestamptz, recorded_at timestamptz, next_check_at timestamptz,
  credential_changed boolean, missing_fields text[], recheck_status text, can_issue_prescription boolean
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $monitor$
  SELECT e.doctor_id, e.evidence_status, e.valid_until,
    (SELECT max(c.checked_at) FROM app_private.doctor_refeps_checks c
      WHERE c.doctor_id = e.doctor_id AND c.result = 'error'),
    e.source, e.checked_at, e.recorded_at, coalesce(r.next_check_at, e.next_check_at),
    coalesce(e.credential_changed, false), e.missing_fields,
    CASE WHEN e.evidence_status = 'legacy_transition' THEN
      CASE WHEN e.valid_until <= now() THEN 'overdue'
           WHEN e.credential_changed OR e.next_check_at <= now() THEN 'due'
           ELSE 'scheduled' END
    END,
    public.can_issue_doctor_document('prescription', e.doctor_id)
  FROM app_private.ar_license_evidence e
  LEFT JOIN app_private.refeps_roster r ON r.doctor_id = e.doctor_id
  WHERE e.doctor_id = ANY(p_doctor_ids);
$monitor$;
REVOKE ALL ON FUNCTION public.admin_license_verification_monitoring(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_license_verification_monitoring(uuid[]) TO service_role;

-- Preserve all #1118/#1120 predicates, including the existing order and BR gates.
CREATE OR REPLACE FUNCTION public.can_issue_doctor_document(p_kind text, p_doctor_id uuid DEFAULT NULL)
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
      OR (d.care_country = 'AR' AND NOT app_private.refeps_blocked(d.id)
        AND (p_kind = 'medical_order' OR public.license_evidence_status(d.id) IN ('verified','legacy_transition'))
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

REVOKE ALL ON FUNCTION public.can_issue_doctor_document(text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_issue_doctor_document(text,uuid) TO authenticated, service_role;

-- Also enforce the predicate when server writes bypass RLS. The row lock
-- serializes with record_license_verification. Check before reserving a
-- Farmalink alta as well as on the final signed/active transition.
CREATE OR REPLACE FUNCTION app_private.enforce_refeps_issuance()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $guard$
DECLARE
  issuer uuid;
BEGIN
  IF TG_TABLE_NAME = 'farmalink_issue_attempts' THEN
    SELECT p.doctor_id INTO STRICT issuer FROM public.prescriptions p WHERE p.id = NEW.prescription_id;
  ELSE
    IF TG_OP = 'UPDATE' AND OLD.status::text IN ('active','signed','sent') THEN RETURN NEW; END IF;
    issuer := NEW.doctor_id;
  END IF;
  PERFORM 1 FROM public.doctors d WHERE d.id = issuer AND d.care_country = 'AR' FOR SHARE;
  IF NOT FOUND THEN RETURN NEW; END IF;
  IF app_private.refeps_blocked(issuer) THEN
    RAISE EXCEPTION 'REFEPS_LICENSE_IRREGULAR' USING ERRCODE = '42501';
  END IF;
  IF TG_TABLE_NAME <> 'medical_orders' AND NOT EXISTS (
    SELECT 1 FROM app_private.ar_license_evidence e
    WHERE e.doctor_id = issuer AND e.evidence_status IN ('verified','legacy_transition')
  ) THEN
    RAISE EXCEPTION 'OFFICIAL_LICENSE_VERIFICATION_REQUIRED' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$guard$;
REVOKE ALL ON FUNCTION app_private.enforce_refeps_issuance() FROM PUBLIC, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS enforce_refeps_farmalink_claim ON public.farmalink_issue_attempts;
CREATE TRIGGER enforce_refeps_farmalink_claim BEFORE INSERT ON public.farmalink_issue_attempts
  FOR EACH ROW EXECUTE FUNCTION app_private.enforce_refeps_issuance();

NOTIFY pgrst, 'reload schema';
COMMIT;
