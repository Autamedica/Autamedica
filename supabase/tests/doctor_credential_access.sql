-- Disposable CI database only. Every fixture is synthetic and rolled back.
BEGIN;

DO $checks$
DECLARE
  owner_uid uuid := gen_random_uuid();
  peer_uid uuid := gen_random_uuid();
  doctor uuid;
  peer uuid;
  license text := 'CI-' || left(owner_uid::text, 8);
  snapshot jsonb;
  item text;
  rejected_constraint text;
BEGIN
  IF current_setting('autamedica.isolated_test', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'isolated_test must be on';
  END IF;
  IF has_function_privilege('anon', 'public.get_my_doctor_credentials()', 'EXECUTE')
    OR has_function_privilege('anon', 'public.can_issue_doctor_document(text,uuid)', 'EXECUTE')
    OR has_table_privilege('authenticated', 'public.doctor_credential_files', 'SELECT,INSERT,UPDATE,DELETE')
    OR has_table_privilege('anon', 'public.doctor_credential_files', 'SELECT,INSERT,UPDATE,DELETE')
    OR NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'doctor-credential-evidence' AND NOT public)
  THEN RAISE EXCEPTION 'Private credential ACL or bucket contract failed'; END IF;

  INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  SELECT uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    uid::text || '@synthetic.invalid', '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
    '{"role":"doctor"}'::jsonb, now(), now()
  FROM unnest(ARRAY[owner_uid, peer_uid]) AS users(uid);
  UPDATE public.profiles SET role = 'doctor', active = true, sss_validation_status = 'pending_review'
    WHERE user_id IN (owner_uid, peer_uid);
  DELETE FROM public.doctors WHERE user_id = owner_uid;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', owner_uid, 'role', 'authenticated')::text, true);

  SET LOCAL ROLE authenticated;
  snapshot := public.get_my_doctor_credentials();
  IF snapshot->>'code' IS DISTINCT FROM 'DOCTOR_PROFILE_MISSING' OR snapshot ? 'id' THEN
    RAISE EXCEPTION 'Missing physician row must be explicit';
  END IF;
  RESET ROLE;

  INSERT INTO public.doctors (user_id, license_number, license_type, specialty, active)
    VALUES (owner_uid, license, 'MN', 'General', false) RETURNING id INTO doctor;
  INSERT INTO public.doctors (user_id, license_number, license_type, specialty, active)
    VALUES (peer_uid, 'CI-' || left(peer_uid::text, 8), 'MN', 'General', false)
    ON CONFLICT (user_id) DO UPDATE SET active = false RETURNING id INTO peer;
  INSERT INTO public.doctor_credential_files (doctor_id, kind, extension) VALUES
    (doctor, 'identity', 'pdf'), (peer, 'degree', 'png');
  INSERT INTO public.doctor_credential_files
    (doctor_id, kind, extension, review_status, reviewed_by, reviewed_at, correction_reason)
    VALUES (doctor, 'degree', 'jpg', 'rejected', peer_uid, now(), 'Ilegible');

  SET LOCAL ROLE authenticated;
  snapshot := public.get_my_doctor_credentials();
  IF snapshot->>'id' IS DISTINCT FROM doctor::text
    OR snapshot->>'user_id' IS DISTINCT FROM owner_uid::text
    OR snapshot->>'guard_approved' IS DISTINCT FROM 'false'
    OR snapshot->>'care_country' IS DISTINCT FROM 'AR'
    OR jsonb_array_length(snapshot->'credential_files') IS DISTINCT FROM 2
    OR NOT (snapshot->'credential_files' @> '[{"kind":"degree","status":"rejected","correction_reason":"Ilegible"},{"kind":"identity","status":"pending_review"}]')
    OR snapshot::text LIKE '%' || peer_uid::text || '%'
    OR snapshot::text ~ '(reviewed_by|cfm_evidence_path|cfm_review_notes|extension)'
  THEN RAISE EXCEPTION 'Inactive owner must see only their own safe submission metadata'; END IF;
  BEGIN
    UPDATE public.doctor_credential_files SET review_status = 'accepted' WHERE doctor_id = doctor;
    RAISE EXCEPTION 'Doctor changed a review';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RESET ROLE;

  UPDATE public.doctor_credential_files SET review_status = 'accepted', reviewed_by = peer_uid,
    reviewed_at = now(), correction_reason = NULL WHERE doctor_id = doctor;
  IF app_private.is_doctor_dispatch_approved(doctor) THEN
    RAISE EXCEPTION 'Accepting a file must never approve clinical access';
  END IF;

  -- Technical activation and even a previously approved license cannot authorize
  -- the current credential without an active matching row.
  UPDATE public.profiles SET sss_validation_status = 'valid' WHERE user_id = owner_uid;
  UPDATE public.doctors SET active = true WHERE id = doctor;
  INSERT INTO public.doctor_licenses (doctor_id, license_number, license_type, status)
    VALUES (doctor, license || '-old', 'MN', 'active');
  SET LOCAL ROLE authenticated;
  IF public.is_clinically_approved_doctor() OR public.can_issue_doctor_document('certificate', doctor) THEN
    RAISE EXCEPTION 'Prior approval leaked across a license replacement';
  END IF;
  RESET ROLE;

  INSERT INTO public.doctor_licenses (doctor_id, license_number, license_type, status)
    VALUES (doctor, license, 'MN', 'active');
  SET LOCAL ROLE authenticated;
  IF public.get_my_doctor_credentials()->>'guard_approved' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'Verified doctor should have dashboard access';
  END IF;
  FOREACH item IN ARRAY ARRAY['prescription', 'medical_order', 'certificate'] LOOP
    IF public.can_issue_doctor_document(item, doctor) THEN
      RAISE EXCEPTION 'Missing signature/stamp should block %', item;
    END IF;
  END LOOP;
  BEGIN
    INSERT INTO public.appointments (patient_id, doctor_id, start_time, end_time, type, status)
    VALUES (NULL, doctor, now() + interval '1 day', now() + interval '1 day 30 minutes', 'telemedicine', 'confirmed');
    RAISE EXCEPTION 'Guest appointment without saved availability';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RESET ROLE;

  -- Exact full days already fail the database CHECK. A legacy template with
  -- seconds is still 00:00–23:59 at the precision used by the clients.
  BEGIN
    INSERT INTO public.doctor_availability (doctor_id, day_of_week, start_time, end_time, slot_duration, is_active)
      VALUES (doctor, 0, '00:00', '23:59', 30, true);
    RAISE EXCEPTION 'Full-day availability must be rejected';
  EXCEPTION WHEN check_violation THEN
    GET STACKED DIAGNOSTICS rejected_constraint = CONSTRAINT_NAME;
    IF rejected_constraint IS DISTINCT FROM 'chk_no_full_day_availability' THEN RAISE; END IF;
  END;
  INSERT INTO public.doctor_availability (doctor_id, day_of_week, start_time, end_time, slot_duration, is_active)
    SELECT doctor, dow, '00:00:01', '23:59:01', 30, true FROM generate_series(0, 6) AS days(dow);
  SET LOCAL ROLE authenticated;
  BEGIN
    INSERT INTO public.appointments (patient_id, doctor_id, start_time, end_time, type, status)
    VALUES (NULL, doctor, now() + interval '2 days', now() + interval '2 days 30 minutes', 'telemedicine', 'confirmed');
    RAISE EXCEPTION 'Automatic all-week template allowed a guest appointment';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RESET ROLE;

  UPDATE public.doctors SET signature_image_url = 'https://synthetic.invalid/signature',
    stamp_image_url = 'https://synthetic.invalid/stamp', enrollment_jurisdiction = 'CABA',
    refeps_id = 'CI-REFEPS', professional_address = 'Synthetic' WHERE id = doctor;
  UPDATE public.profiles SET sss_last_checked_at = now() WHERE user_id = owner_uid;
  SET LOCAL ROLE authenticated;
  IF public.license_evidence_status() IS DISTINCT FROM 'missing'
    OR public.can_issue_doctor_document('certificate') OR public.can_issue_doctor_document('prescription')
    OR NOT public.can_issue_doctor_document('medical_order') THEN
    RAISE EXCEPTION 'An internal valid flag and timestamp cannot establish official verification';
  END IF;
  RESET ROLE;
  UPDATE public.profiles SET sss_validation_status = 'exempt' WHERE user_id = owner_uid;
  IF public.can_issue_doctor_document('certificate') OR public.can_issue_doctor_document('prescription') THEN
    RAISE EXCEPTION 'Undocumented exemption authorized issuance';
  END IF;
  UPDATE public.profiles SET sss_validation_status = 'valid' WHERE user_id = owner_uid;
  UPDATE public.profiles SET role = 'admin', active = true WHERE user_id = peer_uid;
  UPDATE public.doctors SET professional_address = NULL WHERE id = doctor;
  IF public.record_refeps_check(doctor,'admin','active') OR
     public.record_license_verification(doctor,'admin','active',NULL,NULL,peer_uid,owner_uid,
       'MN',license,'other','CI-REFEPS',clock_timestamp()) THEN
    RAISE EXCEPTION 'Unbound or mismatched positive accepted';
  END IF;
  IF NOT public.record_license_verification(doctor,'admin','active',NULL,NULL,peer_uid,owner_uid,
    'MN',license,'CABA','CI-REFEPS',clock_timestamp()) THEN
    RAISE EXCEPTION 'Bound administrative decision rejected';
  END IF;
  IF NOT EXISTS (
    SELECT FROM app_private.doctor_refeps_checks c JOIN public.audit_logs a ON a.id = c.audit_log_id
    WHERE c.doctor_id = doctor AND c.professional_user_id = owner_uid AND c.license_number = license
      AND c.license_type = 'MN' AND c.jurisdiction = 'CABA' AND c.actor_user_id = peer_uid
      AND c.verification_method = 'directory_and_bus_fhir_practitioner'
      AND a.resource_id = doctor AND a.user_id = peer_uid AND a.metadata->>'refeps_check_id' = c.id::text
  ) THEN RAISE EXCEPTION 'Missing verification audit trail'; END IF;
  BEGIN
    UPDATE app_private.doctor_refeps_checks SET valid_until = now() WHERE doctor_id = doctor;
    RAISE EXCEPTION 'Verification evidence was mutable';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  SET LOCAL ROLE authenticated;
  IF public.can_issue_doctor_document('prescription') OR NOT public.can_issue_doctor_document('certificate') THEN
    RAISE EXCEPTION 'Prescription requirements must be distinguished from certificate requirements';
  END IF;
  RESET ROLE;
  UPDATE public.doctors SET enrollment_jurisdiction = 'other', professional_address = 'Synthetic' WHERE id = doctor;
  IF public.license_evidence_status() IS DISTINCT FROM 'changed'
    OR public.can_issue_doctor_document('prescription') OR public.can_issue_doctor_document('certificate') THEN
    RAISE EXCEPTION 'Verification leaked across jurisdictions';
  END IF;
  UPDATE public.doctors SET enrollment_jurisdiction = 'CABA' WHERE id = doctor;
  SET LOCAL ROLE authenticated;
  FOREACH item IN ARRAY ARRAY['prescription', 'medical_order', 'certificate'] LOOP
    IF NOT public.can_issue_doctor_document(item, doctor) OR public.can_issue_doctor_document(item, peer) THEN
      RAISE EXCEPTION 'Wrong clinical document authorization for %', item;
    END IF;
  END LOOP;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', peer_uid, 'role', 'authenticated')::text, true);
  IF public.can_issue_doctor_document('prescription', doctor) OR public.license_evidence_status(doctor) IS NOT NULL THEN
    RAISE EXCEPTION 'Authenticated user could impersonate or inspect another doctor';
  END IF;
  RESET ROLE;

  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  SET LOCAL ROLE service_role;
  IF NOT public.can_issue_doctor_document('medical_order', doctor)
     OR public.can_issue_doctor_document('medical_order', peer)
     OR public.can_issue_doctor_document('medical_order')
     OR public.can_issue_doctor_document('unknown', doctor) THEN
    RAISE EXCEPTION 'Service issuer failed to check explicit doctor and document kind';
  END IF;
  RESET ROLE;
  -- Ref #1120. Reuse this approved physician without changing any SSS or license decision.
  DECLARE
    rev text;
    counts record;
    initial record;
    reason_code text;
  BEGIN
    IF has_function_privilege('authenticated', 'public.due_refeps_checks()', 'EXECUTE')
      OR has_function_privilege('authenticated','public.record_refeps_check(uuid,text,text,timestamptz,text)','EXECUTE')
      OR has_function_privilege('anon','public.license_evidence_status(uuid)','EXECUTE')
      OR has_function_privilege('authenticated','public.admin_license_verification_monitoring(uuid[])','EXECUTE')
      OR has_function_privilege('authenticated',
        'public.record_license_verification(uuid,text,text,timestamptz,text,uuid,uuid,text,text,text,text,timestamptz)','EXECUTE')
      OR has_table_privilege('anon','app_private.doctor_refeps_checks','SELECT,INSERT,UPDATE,DELETE')
      OR has_table_privilege('service_role','app_private.doctor_refeps_checks','INSERT,UPDATE,DELETE')
      OR NOT (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class
        WHERE oid = 'app_private.doctor_refeps_checks'::regclass)
      OR has_function_privilege('anon','public.refeps_monthly_report(date)','EXECUTE')
      OR has_function_privilege('authenticated','public.admin_refeps_blocks(uuid[])','EXECUTE')
      OR has_table_privilege('authenticated','app_private.doctor_refeps_checks','SELECT,INSERT,UPDATE,DELETE')
    THEN RAISE EXCEPTION 'ReFePS history or checks accessible to clients'; END IF;
    UPDATE app_private.doctor_refeps_checks SET next_check_at = now() - interval '1 minute'
      WHERE doctor_id = doctor;
    SELECT * INTO initial FROM public.refeps_monthly_report();
    SELECT revision INTO STRICT rev FROM app_private.refeps_roster WHERE doctor_id = doctor;
    SET LOCAL ROLE service_role;
    IF NOT public.record_refeps_check(doctor, 'monthly', 'active', now() + interval '3 months', rev)
      OR public.record_refeps_check(doctor, 'monthly', 'suspended', NULL, rev)
      OR NOT public.can_issue_doctor_document('prescription', doctor)
    THEN RAISE EXCEPTION 'Valid doctor blocked or duplicate result accepted'; END IF;
    RESET ROLE;
    IF NOT EXISTS (SELECT 1 FROM app_private.doctor_refeps_checks WHERE doctor_id = doctor
      AND source = 'national_refeps_api' AND result = 'valid' AND valid_until = checked_at + interval '1 month'
      AND origin = 'monthly' AND audit_log_id IS NOT NULL AND next_check_at < valid_until)
    THEN RAISE EXCEPTION 'Missing official source, validity or scheduled refresh'; END IF;

    -- Advance only synthetic due times, retaining every attempt and the previous decision.
    FOREACH reason_code IN ARRAY ARRAY['timeout','suspended','unavailable','revoked','expired'] LOOP
      UPDATE app_private.doctor_refeps_checks SET next_check_at = now() - interval '1 minute'
        WHERE doctor_id = doctor;
      SELECT revision INTO STRICT rev FROM app_private.refeps_roster WHERE doctor_id = doctor;
      IF NOT public.record_refeps_check(doctor,'monthly',reason_code,NULL,rev)
      THEN RAISE EXCEPTION 'Due check was skipped'; END IF;
      IF reason_code IN ('timeout','unavailable') AND NOT EXISTS (
        SELECT 1 FROM app_private.doctor_refeps_checks WHERE doctor_id = doctor AND reason = reason_code
          AND result = 'error' AND next_check_at = checked_at + interval '6 hours'
      ) THEN RAISE EXCEPTION 'Retry not recorded'; END IF;
      FOREACH item IN ARRAY ARRAY['prescription','certificate','medical_order'] LOOP
        IF public.can_issue_doctor_document(item,doctor) IS DISTINCT FROM (reason_code = 'timeout')
        THEN RAISE EXCEPTION 'Wrong issuance decision for % after %', item, reason_code; END IF;
      END LOOP;
      SELECT * INTO counts FROM public.refeps_monthly_report();
      IF counts.reviewed <> initial.reviewed + 1 OR counts.reviewed <> counts.valid + counts.irregular + counts.errors
        OR counts.errors <> initial.errors + (CASE WHEN reason_code IN ('timeout','unavailable') THEN 1 ELSE 0 END)
      THEN RAISE EXCEPTION 'Incorrect monthly denominator'; END IF;
    END LOOP;
    IF NOT EXISTS (SELECT FROM public.admin_license_verification_monitoring(ARRAY[doctor])
      WHERE doctor_id = doctor AND evidence_status = 'irregular' AND last_error_at IS NOT NULL)
    THEN RAISE EXCEPTION 'Missing operator evidence status or failed check'; END IF;
    IF public.admin_refeps_blocks(ARRAY[doctor]) IS DISTINCT FROM ARRAY[doctor]
    THEN RAISE EXCEPTION 'Blocked doctor missing from administrator list'; END IF;
    IF counts.attempts <> initial.attempts + 6 OR counts.irregular <> initial.irregular + 1
      OR (SELECT count(*) FROM public.portal_notifications WHERE user_id = peer_uid AND audience = 'admin'
        AND type = 'refeps_irregular' AND priority = 'urgent' AND context_data->>'doctor_id' = doctor::text) <> 3
    THEN RAISE EXCEPTION 'Lost attempts or missing urgent admin alerts'; END IF;
    PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', owner_uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    IF NOT public.refeps_issue_blocked() OR public.can_issue_doctor_document('certificate')
    THEN RAISE EXCEPTION 'Owner did not receive the ReFePS denial'; END IF;
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', peer_uid, 'role', 'authenticated')::text, true);
    IF public.refeps_issue_blocked(doctor) THEN RAISE EXCEPTION 'ReFePS status leaked'; END IF;
    PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
    IF public.record_license_verification(doctor,'admin','active',NULL,NULL,peer_uid,owner_uid,
      'MN',license,'CABA','CI-REFEPS',now()) THEN
      RAISE EXCEPTION 'Stale approval overrode a newer irregular result';
    END IF;
    PERFORM public.record_license_verification(doctor,'admin','active',now() + interval '1 day',NULL,
      peer_uid,owner_uid,'MN',license,'CABA','CI-REFEPS',clock_timestamp());
    IF NOT public.can_issue_doctor_document('certificate',doctor)
    THEN RAISE EXCEPTION 'Official revalidation did not clear block'; END IF;
    PERFORM public.record_license_verification(doctor,'admin','active',now() - interval '1 minute',NULL,
      peer_uid,owner_uid,'MN',license,'CABA','CI-REFEPS',clock_timestamp());
    IF public.can_issue_doctor_document('prescription',doctor) THEN RAISE EXCEPTION 'Expired license issued'; END IF;
    PERFORM public.record_license_verification(doctor,'admin','active',NULL,NULL,
      peer_uid,owner_uid,'MN',license,'CABA','CI-REFEPS',clock_timestamp());
  END;
  -- End #1120
  UPDATE public.profiles SET role = 'patient' WHERE user_id = owner_uid;
  IF app_private.is_doctor_dispatch_approved(doctor) OR public.can_issue_doctor_document('certificate', doctor)
  THEN RAISE EXCEPTION 'A lingering doctor row cannot override a revoked role'; END IF;
  UPDATE public.profiles SET role = 'doctor', active = false WHERE user_id = owner_uid;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', owner_uid, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.get_my_doctor_credentials();
    RAISE EXCEPTION 'Inactive account was mistaken for missing credentials';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  IF public.can_issue_doctor_document('certificate') THEN RAISE EXCEPTION 'Revoked profile issued'; END IF;
  RESET ROLE;
  RAISE NOTICE 'Doctor credential identity, isolation, approval and issuance contract passed';
END
$checks$;

-- Ref #608. Seven prior AR reviews and ten controls, all synthetic.
SET LOCAL timezone = 'UTC';
SET LOCAL request.jwt.claims = '{"role":"service_role"}';
CREATE TEMP TABLE ci_reviews ON COMMIT DROP AS
SELECT scenario, eligible, gen_random_uuid() AS uid, NULL::uuid AS doc_id
FROM (VALUES
  ('old',true), ('undated',true), ('no_jurisdiction',true), ('overdue',true),
  ('no_refeps',true), ('no_address',true), ('no_stamp',true),
  ('prior_block',false), ('pending',false), ('pending_review',false), ('new',false),
  ('rejected',false), ('exempt',false), ('br',false), ('inactive',false),
  ('disabled',false), ('deleted',false)
) cases(scenario,eligible);

INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
SELECT uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
  uid::text || '@synthetic.invalid', '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
  '{"role":"doctor"}'::jsonb, now(), now() FROM ci_reviews;

UPDATE public.profiles p SET role = 'doctor', active = f.scenario <> 'disabled',
  deleted_at = CASE WHEN f.scenario = 'deleted' THEN now() END,
  sss_validation_status = CASE WHEN f.scenario IN ('pending','pending_review','rejected','exempt') THEN f.scenario
    WHEN f.scenario = 'new' THEN 'pending' ELSE 'valid' END,
  sss_last_checked_at = CASE WHEN f.scenario = 'undated' THEN NULL
    WHEN f.scenario = 'old' THEN now() - interval '2 years'
    WHEN f.scenario = 'overdue' THEN now() - interval '90 days' ELSE now() - interval '2 days' END
FROM ci_reviews f WHERE p.user_id = f.uid;

INSERT INTO public.doctors (user_id, license_number, license_type, specialty, active, uf_brazil, cpf)
SELECT uid, 'CI-' || uid::text, CASE WHEN scenario = 'br' THEN 'CRM' ELSE 'MN' END,
  'General', scenario <> 'inactive', CASE WHEN scenario = 'br' THEN 'RS' END,
  CASE WHEN scenario = 'br' THEN repeat('0',8) || '191' END
FROM ci_reviews
ON CONFLICT (user_id) DO UPDATE SET license_number = excluded.license_number,
  license_type = excluded.license_type, specialty = excluded.specialty, active = excluded.active,
  uf_brazil = excluded.uf_brazil, cpf = excluded.cpf;
UPDATE ci_reviews f SET doc_id = d.id FROM public.doctors d WHERE d.user_id = f.uid;
UPDATE public.doctors d SET
  signature_image_url = 'synthetic-signature', signature_url = NULL, stamp_url = NULL,
  stamp_image_url = CASE WHEN f.scenario <> 'no_stamp' THEN 'synthetic-stamp' END,
  enrollment_jurisdiction = CASE WHEN f.scenario <> 'no_jurisdiction' THEN 'CABA' END,
  refeps_id = CASE WHEN f.scenario <> 'no_refeps' THEN 'CI-REFEPS' END,
  professional_address = CASE WHEN f.scenario <> 'no_address' THEN 'Synthetic' END
FROM ci_reviews f WHERE d.id = f.doc_id AND d.care_country = 'AR';

INSERT INTO public.doctor_licenses (doctor_id, license_number, license_type, status)
SELECT doc_id, 'CI-' || uid::text, 'MN', 'active' FROM ci_reviews WHERE scenario <> 'br';
INSERT INTO public.doctor_licenses (doctor_id, license_number, license_type, status, uf_brazil,
  cfm_validation_status, cfm_evidence_path, cfm_review_notes, cfm_reviewed_by, cfm_reviewed_at, cfm_last_checked_at)
SELECT doc_id, 'CI-' || uid::text, 'CRM', 'active', 'RS', 'valid', 'ci/evidence.pdf',
  'Synthetic CI review', uid, now(), now() FROM ci_reviews WHERE scenario = 'br';

-- Pre-#608 decisions lack bound evidence. A subsequent error must neither
-- conceal a suspension nor outrank a later snapshot with a NULL check date.
INSERT INTO app_private.doctor_refeps_checks
  (doctor_id, origin, result, reason, checked_at, recorded_at, valid_until, next_check_at)
SELECT doc_id, 'admin', CASE WHEN scenario = 'prior_block' THEN 'irregular' ELSE 'valid' END,
  CASE WHEN scenario = 'prior_block' THEN 'suspended' ELSE 'active' END,
  now() - interval '10 days', now() - interval '10 days',
  CASE WHEN scenario <> 'prior_block' THEN now() + interval '10 days' END, now() + interval '5 days'
FROM ci_reviews WHERE scenario IN ('prior_block','old','undated');
INSERT INTO app_private.doctor_refeps_checks
  (doctor_id, origin, result, reason, checked_at, recorded_at, next_check_at)
SELECT doc_id, 'admin', 'error', 'timeout', now() - interval '3 days', now() - interval '3 days',
  now() + interval '2 hours'
FROM ci_reviews WHERE scenario IN ('prior_block','old','undated');

CREATE TEMP TABLE ci_month_before ON COMMIT DROP AS SELECT * FROM public.refeps_monthly_report();
SAVEPOINT real_backfill;
DO $snapshot$
DECLARE
  started timestamptz := clock_timestamp();
  matched integer;
BEGIN
  IF EXISTS (SELECT FROM unnest(ARRAY['anon','authenticated','service_role']) r(name)
    WHERE has_function_privilege(r.name::name,'app_private.backfill_legacy_license_transition()','EXECUTE'))
  THEN RAISE EXCEPTION 'Backfill callable by a client or service'; END IF;
  IF (SELECT count(*) FROM ci_reviews WHERE eligible) <> 7
     OR (SELECT count(*) FROM ci_reviews WHERE NOT eligible) <> 10
     OR EXISTS (SELECT FROM ci_reviews f JOIN app_private.doctor_refeps_checks c ON c.doctor_id = f.doc_id
                WHERE c.origin = 'legacy_transition')
     OR EXISTS (SELECT FROM ci_reviews f JOIN public.audit_logs a ON a.resource_id = f.doc_id
                WHERE a.action = 'doctor_legacy_license_transition')
     OR EXISTS (SELECT FROM ci_reviews WHERE eligible AND (public.can_issue_doctor_document('certificate',doc_id)
                OR public.can_issue_doctor_document('prescription',doc_id)))
  THEN RAISE EXCEPTION 'Expected 0/7 snapshots and 0/10 controls before backfill'; END IF;

  PERFORM app_private.backfill_legacy_license_transition();
  PERFORM app_private.backfill_legacy_license_transition();
  SELECT count(*) INTO matched FROM ci_reviews f
    JOIN public.doctors d ON d.id = f.doc_id JOIN public.profiles p ON p.user_id = f.uid
    JOIN app_private.doctor_refeps_checks c ON c.doctor_id = d.id
    JOIN public.audit_logs a ON a.id = c.audit_log_id AND a.resource_id = d.id
    WHERE f.eligible AND c.origin = 'legacy_transition' AND c.result = 'valid'
      AND c.source = 'legacy_manual_sisa_review' AND c.verification_method = c.source
      AND c.reason = 'legacy_valid_transition' AND c.actor_user_id IS NULL AND c.license_until IS NULL
      AND c.professional_user_id = d.user_id AND c.license_type = d.license_type
      AND c.license_number = d.license_number AND c.jurisdiction IS NOT DISTINCT FROM d.enrollment_jurisdiction
      AND c.refeps_id IS NOT DISTINCT FROM d.refeps_id AND c.checked_at IS NOT DISTINCT FROM p.sss_last_checked_at
      AND c.recorded_at BETWEEN started AND clock_timestamp() AND c.next_check_at = c.recorded_at
      AND c.valid_until = c.recorded_at + interval '30 days'
      AND a.user_id IS NULL AND a.action = 'doctor_legacy_license_transition'
      AND a.metadata @> jsonb_build_object('refeps_check_id', c.id, 'source', c.source,
        'checked_at', c.checked_at, 'recorded_at', c.recorded_at, 'next_check_at', c.next_check_at,
        'valid_until', c.valid_until, 'valid_until_purpose', 'administrative_monthly_recheck_only',
        'eligibility_expires', false);
  IF matched <> 7 OR EXISTS (
    SELECT FROM ci_reviews f WHERE
      (SELECT count(*) FROM app_private.doctor_refeps_checks c
       WHERE c.doctor_id = f.doc_id AND c.origin = 'legacy_transition') <> f.eligible::integer
      OR (SELECT count(*) FROM public.audit_logs a
          WHERE a.resource_id = f.doc_id AND a.action = 'doctor_legacy_license_transition') <> f.eligible::integer
  ) THEN RAISE EXCEPTION 'Expected exactly 7/7 reviews and events and 0/10 controls after two calls, matched %/7', matched;
  END IF;
  RAISE NOTICE 'Manual evidence and audits after two calls: %/7 (before 0/7), controls 0/10', matched;
END;
$snapshot$;
ROLLBACK TO SAVEPOINT real_backfill;

-- now() is fixed at BEGIN. Simulate a committed migration one or 45 days
-- earlier at INSERT time, without editing evidence or disabling protection.
CREATE FUNCTION app_private.ci_review_time() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $fixture$
DECLARE
  scenario_name text;
BEGIN
  SELECT scenario INTO scenario_name FROM pg_temp.ci_reviews WHERE doc_id = NEW.doctor_id;
  IF FOUND THEN
    NEW.recorded_at := now() - CASE WHEN scenario_name = 'overdue' THEN interval '45 days' ELSE interval '1 day' END;
    NEW.next_check_at := NEW.recorded_at;
    NEW.valid_until := NEW.recorded_at + interval '30 days';
  END IF;
  RETURN NEW;
END;
$fixture$;
CREATE TRIGGER ci_review_time BEFORE INSERT ON app_private.doctor_refeps_checks
  FOR EACH ROW WHEN (NEW.origin = 'legacy_transition') EXECUTE FUNCTION app_private.ci_review_time();
SELECT app_private.backfill_legacy_license_transition();
DROP TRIGGER ci_review_time ON app_private.doctor_refeps_checks;
DROP FUNCTION app_private.ci_review_time();

-- A positive lacking the jurisdiction needed for a binding match is inconclusive.
SAVEPOINT unbound;
DO $incomplete$
DECLARE
  target uuid;
  rev text;
BEGIN
  SELECT r.doctor_id, r.revision INTO STRICT target, rev
  FROM app_private.refeps_roster r JOIN ci_reviews f ON f.doc_id = r.doctor_id
  WHERE f.scenario = 'no_jurisdiction';
  PERFORM public.record_refeps_check(target,'monthly','active',NULL,rev);
  IF NOT EXISTS (SELECT FROM app_private.doctor_refeps_checks WHERE doctor_id = target
      AND result = 'error' AND reason = 'invalid_response' AND next_check_at = checked_at + interval '6 hours')
    OR public.license_evidence_status(target) IS DISTINCT FROM 'legacy_transition'
    OR NOT public.can_issue_doctor_document('prescription',target)
    OR NOT public.can_issue_doctor_document('certificate',target)
  THEN RAISE EXCEPTION 'Incomplete match displaced a manual review'; END IF;
END;
$incomplete$;
ROLLBACK TO SAVEPOINT unbound;

-- Exercise the actual trigger predicate without creating clinical documents.
CREATE TEMP TABLE ci_issuance (doctor_id uuid, status text) ON COMMIT DROP;
CREATE TRIGGER ci_guard BEFORE INSERT ON ci_issuance
  FOR EACH ROW EXECUTE FUNCTION app_private.enforce_refeps_issuance();

DO $eligibility$
DECLARE
  f record;
  certs integer;
  prescriptions integer;
  monitor record;
  target uuid;
  rev text;
  baseline record;
  counts record;
BEGIN
  SELECT * INTO STRICT baseline FROM ci_month_before;
  SELECT * INTO STRICT counts FROM public.refeps_monthly_report();
  IF counts.reviewed <> baseline.reviewed OR counts.valid <> baseline.valid
    OR counts.irregular <> baseline.irregular OR counts.errors <> baseline.errors
    OR counts.attempts <> baseline.attempts
  THEN RAISE EXCEPTION 'Manual reviews changed monthly totals'; END IF;

  -- An internal approval granted after the snapshot cannot create evidence.
  UPDATE public.profiles SET sss_validation_status = 'valid'
    WHERE user_id = (SELECT uid FROM ci_reviews WHERE scenario = 'new');
  SELECT count(*) FILTER (WHERE public.can_issue_doctor_document('certificate',doc_id)),
    count(*) FILTER (WHERE public.can_issue_doctor_document('prescription',doc_id))
    INTO certs, prescriptions FROM ci_reviews WHERE eligible;
  IF certs <> 6 OR prescriptions <> 4 THEN
    RAISE EXCEPTION 'Prior gates expected 6/7 certificates and 4/7 prescriptions, got %/7 and %/7', certs, prescriptions;
  END IF;

  FOR f IN SELECT * FROM ci_reviews LOOP
    IF f.scenario = 'br' THEN
      IF public.license_evidence_status(f.doc_id) IS DISTINCT FROM 'br'
        OR NOT public.can_issue_doctor_document('prescription',f.doc_id)
        OR NOT public.can_issue_doctor_document('certificate',f.doc_id)
        OR EXISTS (SELECT FROM public.admin_license_verification_monitoring(ARRAY[f.doc_id]))
      THEN RAISE EXCEPTION 'BR flow changed'; END IF;
      CONTINUE;
    END IF;
    IF NOT f.eligible THEN
      IF public.license_evidence_status(f.doc_id) IS DISTINCT FROM
          (CASE WHEN f.scenario = 'prior_block' THEN 'irregular' ELSE 'missing' END)
        OR public.can_issue_doctor_document('prescription',f.doc_id)
        OR public.can_issue_doctor_document('certificate',f.doc_id)
      THEN RAISE EXCEPTION 'Unexpected approval for %', f.scenario; END IF;
      CONTINUE;
    END IF;
    SELECT * INTO STRICT monitor FROM public.admin_license_verification_monitoring(ARRAY[f.doc_id]);
    IF public.license_evidence_status(f.doc_id) IS DISTINCT FROM 'legacy_transition'
      OR monitor.evidence_status IS DISTINCT FROM 'legacy_transition'
      OR monitor.source IS DISTINCT FROM 'legacy_manual_sisa_review'
      OR monitor.credential_changed OR monitor.next_check_at IS DISTINCT FROM monitor.recorded_at
      OR monitor.next_check_at > now()
      OR monitor.recheck_status IS DISTINCT FROM (CASE WHEN f.scenario = 'overdue' THEN 'overdue' ELSE 'due' END)
      OR (f.scenario = 'overdue' AND monitor.valid_until >= now())
      OR (f.scenario = 'old' AND monitor.checked_at IS DISTINCT FROM now() - interval '2 years')
      OR (f.scenario = 'undated' AND (monitor.checked_at IS NOT NULL OR NOT ('checked_at' = ANY(monitor.missing_fields))))
      OR (f.scenario = 'no_jurisdiction' AND NOT ('jurisdiction' = ANY(monitor.missing_fields)))
      OR (f.scenario = 'no_refeps' AND NOT ('refeps_id' = ANY(monitor.missing_fields)))
      OR (f.scenario = 'no_address' AND NOT ('professional_address' = ANY(monitor.missing_fields)))
      OR (f.scenario = 'no_stamp' AND NOT ('stamp' = ANY(monitor.missing_fields)))
      OR public.can_issue_doctor_document('certificate',f.doc_id) IS DISTINCT FROM (f.scenario <> 'no_stamp')
      OR public.can_issue_doctor_document('prescription',f.doc_id) IS DISTINCT FROM
        (f.scenario NOT IN ('no_refeps','no_address','no_stamp'))
      OR monitor.can_issue_prescription IS DISTINCT FROM public.can_issue_doctor_document('prescription',f.doc_id)
    THEN RAISE EXCEPTION 'Incorrect manual decision, schedule or existing gate for %', f.scenario; END IF;
  END LOOP;
  RAISE NOTICE 'Legacy eligibility: %/7 certificates, %/7 prescriptions, 0/9 AR controls, 1/1 BR unchanged', certs, prescriptions;

  SELECT doc_id INTO STRICT target FROM ci_reviews WHERE scenario = 'overdue';
  INSERT INTO ci_issuance VALUES (target,'signed');
  BEGIN
    UPDATE app_private.doctor_refeps_checks SET checked_at = now() WHERE doctor_id = target;
    RAISE EXCEPTION 'Mutable manual review';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    DELETE FROM app_private.doctor_refeps_checks WHERE doctor_id = target;
    RAISE EXCEPTION 'Deleted manual review';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO app_private.doctor_refeps_checks (doctor_id,origin,result,reason,next_check_at)
      VALUES (target,'monthly','error','timeout',now());
    RAISE EXCEPTION 'Official check with no date accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO app_private.doctor_refeps_checks (doctor_id,origin,result,reason,checked_at,next_check_at,verification_method)
      VALUES (target,'admin','error','timeout',now(),now(),'legacy_manual_sisa_review');
    RAISE EXCEPTION 'Official check with manual method accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO app_private.doctor_refeps_checks (doctor_id,origin,result,reason,checked_at,next_check_at,source)
      VALUES (target,'monthly','error','timeout',now(),now(),'legacy_manual_sisa_review');
    RAISE EXCEPTION 'Manual source accepted as official';
  EXCEPTION WHEN check_violation THEN NULL; END;

  SELECT doc_id INTO STRICT target FROM ci_reviews WHERE scenario = 'no_stamp';
  UPDATE public.doctors SET stamp_image_url = 'synthetic-stamp', signature_image_url = NULL WHERE id = target;
  IF public.can_issue_doctor_document('prescription',target) OR public.can_issue_doctor_document('certificate',target)
  THEN RAISE EXCEPTION 'Manual decision bypassed signature'; END IF;

  FOR f IN SELECT * FROM ci_reviews WHERE scenario IN ('no_jurisdiction','no_refeps') LOOP
    UPDATE app_private.doctor_refeps_checks SET next_check_at = now() + interval '3 days'
      WHERE doctor_id = f.doc_id AND origin = 'legacy_transition';
    BEGIN
      UPDATE app_private.doctor_refeps_checks SET next_check_at = recorded_at WHERE doctor_id = f.doc_id;
      RAISE EXCEPTION 'Manual schedule moved backwards';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    UPDATE public.doctors SET enrollment_jurisdiction = 'CABA', refeps_id = 'CI-REFEPS' WHERE id = f.doc_id;
    IF NOT EXISTS (SELECT FROM public.admin_license_verification_monitoring(ARRAY[f.doc_id])
      WHERE evidence_status = 'legacy_transition' AND credential_changed AND recheck_status = 'due'
        AND next_check_at <= now() AND cardinality(missing_fields) = 0)
      OR NOT public.can_issue_doctor_document('certificate',f.doc_id)
      OR NOT public.can_issue_doctor_document('prescription',f.doc_id)
    THEN RAISE EXCEPTION 'Completed field lost eligibility or recheck alert for %', f.scenario; END IF;
  END LOOP;

  SELECT doc_id INTO STRICT target FROM ci_reviews WHERE scenario = 'undated';
  SELECT revision INTO STRICT rev FROM app_private.refeps_roster WHERE doctor_id = target;
  IF NOT public.record_refeps_check(target,'monthly','timeout',NULL,rev)
  THEN RAISE EXCEPTION 'Missing technical retry'; END IF;
  IF NOT EXISTS (SELECT FROM public.admin_license_verification_monitoring(ARRAY[target])
      WHERE evidence_status = 'legacy_transition' AND checked_at IS NULL AND last_error_at IS NOT NULL
        AND next_check_at = last_error_at + interval '6 hours' AND recheck_status = 'due')
    OR NOT public.can_issue_doctor_document('certificate',target)
    OR NOT public.can_issue_doctor_document('prescription',target)
  THEN RAISE EXCEPTION 'Technical failure replaced the manual decision'; END IF;

  FOR f IN SELECT * FROM ci_reviews WHERE scenario IN ('old','new') LOOP
    SELECT revision INTO STRICT rev FROM app_private.refeps_roster WHERE doctor_id = f.doc_id;
    IF NOT public.record_refeps_check(f.doc_id,'monthly','active',NULL,rev)
    THEN RAISE EXCEPTION 'Official check not recorded for %', f.scenario; END IF;
    IF public.license_evidence_status(f.doc_id) IS DISTINCT FROM 'verified'
      OR NOT public.can_issue_doctor_document('certificate',f.doc_id)
      OR NOT public.can_issue_doctor_document('prescription',f.doc_id)
      OR NOT EXISTS (SELECT FROM public.admin_license_verification_monitoring(ARRAY[f.doc_id])
        WHERE source = 'national_refeps_api' AND recheck_status IS NULL)
    THEN RAISE EXCEPTION 'Official decision did not establish eligibility for %', f.scenario; END IF;
    UPDATE public.doctors SET enrollment_jurisdiction = 'other' WHERE id = f.doc_id;
    IF public.license_evidence_status(f.doc_id) IS DISTINCT FROM 'changed'
      OR public.can_issue_doctor_document('certificate',f.doc_id)
    THEN RAISE EXCEPTION 'Official credential mismatch fell back to legacy'; END IF;
  END LOOP;
  SELECT * INTO STRICT counts FROM public.refeps_monthly_report();
  IF counts.reviewed <> baseline.reviewed + 3 OR counts.valid <> baseline.valid + 2
     OR counts.errors <> baseline.errors + 1 OR counts.attempts <> baseline.attempts + 3
  THEN RAISE EXCEPTION 'Expected 2/3 official positives, 1/3 errors, no manual reviews'; END IF;

  -- A later suspension wins even when the earlier manual check had no date.
  UPDATE app_private.doctor_refeps_checks SET next_check_at = now() WHERE doctor_id = target AND result = 'error';
  SELECT revision INTO STRICT rev FROM app_private.refeps_roster WHERE doctor_id = target;
  IF NOT public.record_refeps_check(target,'monthly','suspended',NULL,rev)
  THEN RAISE EXCEPTION 'Official suspension not recorded'; END IF;
  PERFORM app_private.backfill_legacy_license_transition();
  IF public.license_evidence_status(target) IS DISTINCT FROM 'irregular'
     OR public.can_issue_doctor_document('prescription',target) OR public.can_issue_doctor_document('certificate',target)
     OR EXISTS (SELECT FROM ci_reviews f2 JOIN app_private.doctor_refeps_checks c ON c.doctor_id = f2.doc_id
                WHERE NOT f2.eligible AND c.origin = 'legacy_transition')
  THEN RAISE EXCEPTION 'Backfill overrode a conclusive decision'; END IF;
  BEGIN
    INSERT INTO ci_issuance VALUES (target,'signed');
    RAISE EXCEPTION 'Final trigger ignored suspension';
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM <> 'REFEPS_LICENSE_IRREGULAR' THEN RAISE; END IF;
  END;
  SELECT * INTO STRICT counts FROM public.refeps_monthly_report();
  IF counts.reviewed <> baseline.reviewed + 3 OR counts.valid <> baseline.valid + 2
     OR counts.irregular <> baseline.irregular + 1 OR counts.errors <> baseline.errors
     OR counts.attempts <> baseline.attempts + 4
  THEN RAISE EXCEPTION 'Expected 3 official reviews in 4 attempts, 0/7 manual reviews counted'; END IF;
END;
$eligibility$;

ROLLBACK;
