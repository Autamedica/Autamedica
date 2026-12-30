-- #1518. finalize_prescription_pdf records the signed original and its issued
-- event in one transaction. Keep the separate Farmalink recovery grant.
BEGIN;

CREATE OR REPLACE FUNCTION app_private.mfa_issue_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  issuer uuid;
  grant_id uuid;
  kind text;
BEGIN
  IF TG_OP='UPDATE' AND OLD.status IS NOT DISTINCT FROM NEW.status
    AND OLD.doctor_id=NEW.doctor_id AND OLD.id=NEW.id THEN RETURN NEW; END IF;
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'MFA_REQUIRED' USING ERRCODE = '42501';
  END IF;
  -- Only an initial prescription can skip the grant. The server writes
  -- this event in the same transaction, before activating the original.
  IF TG_TABLE_SCHEMA = 'public' AND TG_TABLE_NAME = 'prescriptions' THEN
    IF EXISTS (
      SELECT 1 FROM public.prescription_audit_events i
      WHERE i.prescription_id = NEW.id AND i.event_type = 'issued'
        AND i.user_id = NEW.pdf_author_user_id AND i.signature_hash = NEW.pdf_sha256
        AND i.timestamp = NEW.pdf_integrity_captured_at AND i.metadata->>'operation' = 'initial'
    ) THEN RETURN NEW; END IF;
  END IF;
  kind := TG_ARGV[0];
  grant_id := (nullif(current_setting('request.headers',true),'')::jsonb->>'x-issuer-grant')::uuid;
  SELECT user_id INTO issuer FROM public.doctors WHERE id=NEW.doctor_id;
  PERFORM 1 FROM app_private.mfa_accounts WHERE user_id=issuer AND NOT revoked FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'MFA_REQUIRED' USING ERRCODE = '42501'; END IF;
  UPDATE app_private.mfa_issuances i SET issued_at=clock_timestamp()
    WHERE reservation_id=grant_id AND user_id=issuer AND issued_at IS NULL
      AND document_id=NEW.id AND split_part(scope,':',1)=ANY(string_to_array(kind,','))
      AND confirmed_at > clock_timestamp()-interval '90 seconds'
      AND app_private.mfa_valid(issuer,i.session_id)
      AND credential_id=(SELECT passkey->>'id' FROM app_private.mfa_accounts WHERE user_id=issuer);
  IF NOT FOUND THEN RAISE EXCEPTION 'MFA_REQUIRED' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION app_private.mfa_issue_guard() FROM PUBLIC, anon, authenticated, service_role;

-- guard_prescription_original still enforces service-only publication,
-- immutable PDF evidence and matching signature and issuance events.
DROP TRIGGER mfa_prescription ON public.prescriptions;
CREATE TRIGGER mfa_prescription_recovery AFTER INSERT OR UPDATE ON public.prescriptions
  FOR EACH ROW WHEN (NEW.status::text IN ('active','signed','sent'))
  EXECUTE FUNCTION app_private.mfa_issue_guard('recovery');

-- Remove only the obsolete Android draft binding from the shared ceremony.
-- Match the entire branch so a changed RPC cannot be partially rewritten.
DO $remove_binding$
DECLARE
  definition text := pg_get_functiondef('public.mfa_action(uuid,uuid,text,jsonb)'::regprocedure);
  binding text := $branch$    IF p_action='bind_draft' THEN
      -- The mobile gateway creates the UUID for the exact request body
      -- confirmed by the user. Rotate the proof without extending its age.
      IF target IS NULL OR scope_name !~ '^edge_prescription:[0-9a-f]{64}$' THEN RETURN denied; END IF;
      UPDATE app_private.mfa_sessions SET issue_scope='prescription:'||target,
        issue_proof=gen_random_uuid() WHERE session_id=p_session RETURNING issue_proof INTO token;
      RETURN jsonb_build_object('proof',token);
    END IF;
$branch$;
BEGIN
  IF strpos(definition, binding) = 0 THEN
    RAISE EXCEPTION 'Unexpected draft binding in mfa_action';
  END IF;
  definition := replace(definition, binding, '');
  definition := replace(definition, $old$p_action IN ('bind_draft','reserve')$old$, $new$p_action = 'reserve'$new$);
  IF strpos(definition, 'bind_draft') > 0 THEN
    RAISE EXCEPTION 'Unexpected draft action in mfa_action';
  END IF;
  EXECUTE definition;
END;
$remove_binding$;

-- Public verification still requires the original, attributable signature,
-- current credentials, valid dates and a matching publication event.
CREATE OR REPLACE FUNCTION public.has_prescription_issuance_proof(p_id uuid, p_sha256 text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $proof$
  SELECT auth.role() = 'service_role' AND EXISTS (
    SELECT 1
    FROM public.prescriptions r
    JOIN public.doctors d ON d.id = r.doctor_id AND d.user_id = r.pdf_author_user_id
      AND d.care_country = r.country_code AND d.license_number = r.pdf_author_license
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
      AND EXISTS (
        SELECT 1 FROM public.prescription_audit_events i
        WHERE i.prescription_id = r.id AND i.event_type = 'issued'
          AND i.user_id = d.user_id AND i.signature_hash = r.pdf_sha256
          AND i.timestamp = r.pdf_integrity_captured_at AND i.metadata->>'operation' = 'initial'
      )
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
