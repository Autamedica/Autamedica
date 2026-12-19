-- Ref #1120. No backfill, scheduler registration or changes to clinical approvals.
BEGIN;

-- Independent of manual SSS decisions. A retry must never replace the last
-- definitive decision. No registry payload, name, license, DNI or patient data.
CREATE TABLE app_private.doctor_refeps_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id uuid NOT NULL,
  checked_at timestamptz NOT NULL,
  origin text NOT NULL CHECK (origin IN ('monthly','admin')),
  source text NOT NULL DEFAULT 'national_refeps_api' CHECK (source = 'national_refeps_api'),
  result text NOT NULL CHECK (result IN ('valid','irregular','error')),
  reason text NOT NULL,
  valid_until timestamptz,
  license_until timestamptz,
  next_check_at timestamptz NOT NULL,
  CHECK (
    (result = 'valid' AND reason = 'active' AND valid_until IS NOT NULL)
    OR (result = 'irregular' AND reason IN ('suspended','revoked','expired','not_found') AND valid_until IS NULL)
    OR (result = 'error' AND reason IN ('timeout','unavailable','identity','configuration','invalid_response')
        AND valid_until IS NULL AND license_until IS NULL)
  )
);
CREATE INDEX doctor_refeps_latest ON app_private.doctor_refeps_checks (doctor_id, checked_at DESC);
CREATE INDEX doctor_refeps_reporting ON app_private.doctor_refeps_checks (checked_at) WHERE origin = 'monthly';
ALTER TABLE app_private.doctor_refeps_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_private.doctor_refeps_checks FORCE ROW LEVEL SECURITY;
REVOKE ALL ON app_private.doctor_refeps_checks FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON app_private.doctor_refeps_checks TO service_role;
CREATE POLICY refeps_server_read ON app_private.doctor_refeps_checks FOR SELECT TO service_role USING (true);

-- Scan the active AR roster, including dual-role issuers and doctors blocked
-- in a previous cycle. Never filter on the outcome we need to re-evaluate.
CREATE VIEW app_private.refeps_roster AS
SELECT d.id AS doctor_id, d.license_number, d.license_type, d.enrollment_jurisdiction,
       d.refeps_id, p.first_name, p.last_name, last_check.next_check_at,
       concat_ws('/', d.xmin::text, p.xmin::text, last_check.id) AS revision
FROM public.doctors d JOIN public.profiles p ON p.user_id = d.user_id
LEFT JOIN LATERAL (
  SELECT c.id, c.next_check_at FROM app_private.doctor_refeps_checks c
  WHERE c.doctor_id = d.id ORDER BY c.checked_at DESC LIMIT 1
) last_check ON true
WHERE d.care_country = 'AR' AND d.license_type IN ('MN','MP') AND d.active
  AND p.active AND p.deleted_at IS NULL
  AND p.role::text IN ('doctor','admin','platform_admin','organization_admin');
REVOKE ALL ON app_private.refeps_roster FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.due_refeps_checks()
RETURNS TABLE (
  doctor_id uuid, license_number text, license_type text, enrollment_jurisdiction text,
  refeps_id text, first_name text, last_name text, next_check_at timestamptz, revision text
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $due$
  SELECT r.doctor_id, r.license_number::text, r.license_type::text, r.enrollment_jurisdiction::text,
    r.refeps_id::text, r.first_name::text, r.last_name::text, r.next_check_at, r.revision
  FROM app_private.refeps_roster r
  WHERE r.next_check_at IS NULL OR r.next_check_at <= now()
  ORDER BY r.next_check_at NULLS FIRST, r.doctor_id LIMIT 5;
$due$;

-- Serialize completion, not the network call. Reject stale or duplicate
-- scheduled responses after a credential edit or another completed check.
CREATE FUNCTION public.record_refeps_check(
  p_doctor_id uuid, p_origin text, p_reason text,
  p_license_until timestamptz DEFAULT NULL, p_revision text DEFAULT NULL
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $record$
DECLARE
  checked timestamptz;
  outcome text;
  check_id uuid;
  reason_code text := p_reason;
BEGIN
  PERFORM 1 FROM public.doctors d WHERE d.id = p_doctor_id AND d.care_country = 'AR' FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF p_origin = 'monthly' AND NOT EXISTS (
    SELECT 1 FROM app_private.refeps_roster r
    WHERE r.doctor_id = p_doctor_id AND r.revision = p_revision
      AND (r.next_check_at IS NULL OR r.next_check_at <= now())
  ) THEN RETURN false; END IF;

  checked := clock_timestamp();
  IF reason_code = 'active' AND p_license_until <= checked THEN reason_code := 'expired'; END IF;
  outcome := CASE WHEN reason_code = 'active' THEN 'valid'
    WHEN reason_code IN ('suspended','revoked','expired','not_found') THEN 'irregular' ELSE 'error' END;
  INSERT INTO app_private.doctor_refeps_checks
    (doctor_id, checked_at, origin, result, reason, valid_until, license_until, next_check_at)
  VALUES (p_doctor_id, checked, p_origin, outcome, reason_code,
    CASE WHEN outcome = 'valid' THEN least(checked + interval '1 month', p_license_until) END,
    p_license_until,
    CASE WHEN outcome = 'error' THEN checked + interval '6 hours'
         WHEN outcome = 'valid' THEN least(checked + interval '27 days', p_license_until)
         ELSE checked + interval '27 days' END)
  RETURNING id INTO check_id;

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
  RETURN true;
END;
$record$;

-- Last scheduled attempt per doctor, including errors even if a prior valid
-- decision still permits issuance. Retries do not inflate the denominator.
CREATE FUNCTION public.refeps_monthly_report(p_month date DEFAULT current_date)
RETURNS TABLE (reviewed bigint, valid bigint, irregular bigint, errors bigint, attempts bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' SET timezone = 'UTC'
AS $report$
  WITH ranked AS (
    SELECT c.result, row_number() OVER (PARTITION BY c.doctor_id ORDER BY c.checked_at DESC) AS n
    FROM app_private.doctor_refeps_checks c
    WHERE c.origin = 'monthly' AND c.checked_at >= date_trunc('month', p_month::timestamp)
      AND c.checked_at < date_trunc('month', p_month::timestamp) + interval '1 month'
  )
  SELECT count(*) FILTER (WHERE n = 1),
    count(*) FILTER (WHERE n = 1 AND result = 'valid'),
    count(*) FILTER (WHERE n = 1 AND result = 'irregular'),
    count(*) FILTER (WHERE n = 1 AND result = 'error'), count(*) FROM ranked;
$report$;

REVOKE ALL ON FUNCTION public.due_refeps_checks(), public.record_refeps_check(uuid,text,text,timestamptz,text),
  public.refeps_monthly_report(date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.due_refeps_checks(), public.record_refeps_check(uuid,text,text,timestamptz,text),
  public.refeps_monthly_report(date) TO service_role;

-- An overdue registry refresh is not evidence that the license expired.
-- Only a definitive irregular decision or the official license end blocks.
CREATE FUNCTION app_private.refeps_blocked(p_doctor_id uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = ''
AS $block$
  SELECT coalesce((
    SELECT c.result = 'irregular' OR c.license_until <= now()
    FROM app_private.doctor_refeps_checks c
    WHERE c.doctor_id = p_doctor_id AND c.result <> 'error'
    ORDER BY c.checked_at DESC LIMIT 1
  ), false);
$block$;
REVOKE ALL ON FUNCTION app_private.refeps_blocked(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- The caller can only see their own denial, never a professional's history.
CREATE FUNCTION public.refeps_issue_blocked(p_doctor_id uuid DEFAULT NULL)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $reason$
  SELECT EXISTS (
    SELECT 1 FROM public.doctors d WHERE d.care_country = 'AR'
      AND ((auth.role() = 'authenticated' AND d.user_id = auth.uid() AND (p_doctor_id IS NULL OR d.id = p_doctor_id))
        OR (auth.role() = 'service_role' AND d.id = p_doctor_id))
      AND app_private.refeps_blocked(d.id)
  );
$reason$;
REVOKE ALL ON FUNCTION public.refeps_issue_blocked(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refeps_issue_blocked(uuid) TO authenticated, service_role;

-- Batch lookup for the existing administrative doctor list. Do not expose
-- the history or an unrestricted lookup RPC to browser clients.
CREATE FUNCTION public.admin_refeps_blocks(p_doctor_ids uuid[])
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $list$
  SELECT ARRAY(
    SELECT d.id FROM public.doctors d
    WHERE d.id = ANY(p_doctor_ids) AND d.care_country = 'AR' AND app_private.refeps_blocked(d.id)
  );
$list$;
REVOKE ALL ON FUNCTION public.admin_refeps_blocks(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_refeps_blocks(uuid[]) TO service_role;

-- Keep every check and the grants from 20261218170000. Narrow only AR issuance.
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

-- Service-role writes bypass RLS. Recheck at the final transition, including
-- an in-flight issuance that started before a suspension. Leave downloads,
-- cancellations, already issued artifacts and BR untouched.
CREATE FUNCTION app_private.enforce_refeps_issuance()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $guard$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status::text <> 'draft' THEN RETURN NEW; END IF;
  PERFORM 1 FROM public.doctors d WHERE d.id = NEW.doctor_id AND d.care_country = 'AR' FOR SHARE;
  IF FOUND AND app_private.refeps_blocked(NEW.doctor_id) THEN
    RAISE EXCEPTION 'REFEPS_LICENSE_IRREGULAR' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$guard$;
REVOKE ALL ON FUNCTION app_private.enforce_refeps_issuance() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER enforce_refeps_certificate BEFORE INSERT OR UPDATE OF status ON public.medical_certificates
  FOR EACH ROW WHEN (NEW.status::text = 'signed') EXECUTE FUNCTION app_private.enforce_refeps_issuance();
CREATE TRIGGER enforce_refeps_order BEFORE INSERT OR UPDATE OF status ON public.medical_orders
  FOR EACH ROW WHEN (NEW.status::text = 'signed') EXECUTE FUNCTION app_private.enforce_refeps_issuance();
CREATE TRIGGER enforce_refeps_prescription BEFORE INSERT OR UPDATE OF status ON public.prescriptions
  FOR EACH ROW WHEN (NEW.status::text IN ('active','signed','sent')) EXECUTE FUNCTION app_private.enforce_refeps_issuance();
COMMIT;
