-- Issue #547 regression test: self-authorized doctor-patient care links via RLS,
-- SECURITY DEFINER RPCs, access-root tables, and medical_records UPDATE.
--
-- Runs ONLY against an isolated disposable database with synthetic Auth users
-- (fresh gen_random_uuid() identities, zero real IDs) and rolls every write back.
-- Covers:
-- (a) unassigned approved doctor cannot link/access arbitrary patient via
--     patient_care_team, doctor_patient, add_to_care_team, appointments,
--     pharmacy_dispatch_requests, or draft prescriptions
-- (b) UPDATE reassignment of patient_id/doctor_id denied on patient_care_team,
--     doctor_patient, medical_records (normal and soft-delete), plus revoked-link
--     self-reactivation denied
-- (c) valid assignment via authorized workflows (patient-booked appointment,
--     server-assigned dispatch, service_role add_to_care_team) works
-- (d) pending/PENDING doctor denied across care-link tables, RPC, and records
-- (e) patient own read on patient_care_team, doctor_patient, medical_records retained
-- (f) anon and PUBLIC have no EXECUTE on add_to_care_team (and authenticated revoked)

BEGIN;

DO $guard$
BEGIN
  IF current_setting('autamedica.isolated_test', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'care_links_self_authorization_regression must only run on isolated test databases';
  END IF;
END $guard$;

DO $regression$
DECLARE
  v_suffix text := replace(gen_random_uuid()::text, '-', '');

  u_doc_approved uuid := gen_random_uuid();
  u_doc_peer uuid := gen_random_uuid();
  u_doc_pending uuid := gen_random_uuid();
  u_pat_appt uuid := gen_random_uuid();
  u_pat_dispatch uuid := gen_random_uuid();
  u_pat_arbitrary uuid := gen_random_uuid();

  v_doc_approved uuid;
  v_doc_peer uuid;
  v_doc_pending uuid;
  v_pat_appt uuid;
  v_pat_dispatch uuid;
  v_pat_arbitrary uuid;

  v_appt_id uuid;
  v_dispatch_id uuid;
  v_guest_spoof_dispatch_id uuid;
  v_linked_record_id uuid;
  v_arbitrary_record_id uuid := gen_random_uuid();
  v_pending_appt_id uuid;
  v_care_team_id uuid;

  v_denied boolean;
  v_count bigint;
  v_updated_title text;
BEGIN
  -- --------------------------------------------------------------------------
  -- (f) Function ACL contracts: anon, PUBLIC, and authenticated have no EXECUTE
  --     on add_to_care_team; service_role retains EXECUTE; anon blocked on all
  --     care-link helpers.
  -- --------------------------------------------------------------------------
  IF has_function_privilege('anon', 'public.add_to_care_team(uuid,uuid,text,text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.add_to_care_team(uuid,uuid,text,text)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.add_to_care_team(uuid,uuid,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL (f): add_to_care_team EXECUTE privileges must be service_role-only';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
    WHERE p.oid = 'public.add_to_care_team(uuid,uuid,text,text)'::regprocedure
      AND a.grantee = 0
      AND a.privilege_type = 'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'FAIL (f): PUBLIC still has EXECUTE on add_to_care_team';
  END IF;

  IF has_function_privilege('anon', 'public.can_self_assign_care_team(uuid,uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.doctor_has_patient_access(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.doctor_has_patient_access_by_id(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.remove_from_care_team(uuid,uuid,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL (f): anon retains EXECUTE on care-link authorization helper';
  END IF;

  -- Verify anon execution failure at runtime too.
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  PERFORM set_config('request.jwt.claim.role', 'anon', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);
  SET LOCAL ROLE anon;

  v_denied := false;
  BEGIN
    PERFORM public.add_to_care_team(gen_random_uuid(), gen_random_uuid(), 'primary', NULL);
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL (f): anon executed add_to_care_team';
  END IF;

  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM set_config('request.jwt.claim.role', '', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  -- --------------------------------------------------------------------------
  -- Setup synthetic Auth users, clinicians, and patients (zero real IDs)
  -- --------------------------------------------------------------------------
  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) VALUES
    (u_doc_approved, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'sec547-doc-approved-' || v_suffix || '@synthetic.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now()),
    (u_doc_peer, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'sec547-doc-peer-' || v_suffix || '@synthetic.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now()),
    (u_doc_pending, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'sec547-doc-pending-' || v_suffix || '@synthetic.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now()),
    (u_pat_appt, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'sec547-pat-appt-' || v_suffix || '@synthetic.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"patient"}'::jsonb, now(), now()),
    (u_pat_dispatch, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'sec547-pat-dispatch-' || v_suffix || '@synthetic.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"patient"}'::jsonb, now(), now()),
    (u_pat_arbitrary, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'sec547-pat-arbitrary-' || v_suffix || '@synthetic.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"patient"}'::jsonb, now(), now());

  UPDATE public.profiles
     SET role = 'doctor', active = true, deleted_at = NULL, sss_validation_status = 'valid'
   WHERE user_id IN (u_doc_approved, u_doc_peer);

  UPDATE public.profiles
     SET role = 'doctor', active = true, deleted_at = NULL, sss_validation_status = 'pending_review'
   WHERE user_id = u_doc_pending;

  UPDATE public.profiles
     SET role = 'patient', active = true, deleted_at = NULL
   WHERE user_id IN (u_pat_appt, u_pat_dispatch, u_pat_arbitrary);

  -- Approved doctor A: clinically approved AR physician with full prescribing credentials
  -- and consultation_fee = 0 so a synthetic patient can book a 'scheduled' appointment.
  INSERT INTO public.doctors (
    user_id, license_type, license_number, specialty, active, consultation_fee,
    signature_image_url, stamp_image_url, professional_address, refeps_id
  ) VALUES (
    u_doc_approved, 'MN', '547A-' || left(v_suffix, 6), 'Clínica Médica', true, 0,
    'https://invalid.example/sig-a.png', 'https://invalid.example/stamp-a.png',
    'Av. Sintética 100, CABA', 'REFEPS-547-' || left(v_suffix, 6)
  )
  ON CONFLICT (user_id) DO UPDATE SET
    license_type = EXCLUDED.license_type,
    license_number = EXCLUDED.license_number,
    specialty = EXCLUDED.specialty,
    active = true,
    consultation_fee = 0,
    signature_image_url = EXCLUDED.signature_image_url,
    stamp_image_url = EXCLUDED.stamp_image_url,
    professional_address = EXCLUDED.professional_address,
    refeps_id = EXCLUDED.refeps_id
  RETURNING id INTO v_doc_approved;

  INSERT INTO public.doctors (user_id, license_type, license_number, specialty, active, consultation_fee)
  VALUES (u_doc_peer, 'MN', '547B-' || left(v_suffix, 6), 'Cardiología', true, 0)
  ON CONFLICT (user_id) DO UPDATE SET
    license_type = EXCLUDED.license_type,
    license_number = EXCLUDED.license_number,
    specialty = EXCLUDED.specialty,
    active = true,
    consultation_fee = 0
  RETURNING id INTO v_doc_peer;

  -- Pending / provisional doctor: active row with PENDING license and unapproved profile.
  INSERT INTO public.doctors (user_id, license_type, license_number, specialty, active, consultation_fee)
  VALUES (u_doc_pending, 'MN', 'PENDING-' || left(v_suffix, 6), 'Clínica Médica', true, 0)
  ON CONFLICT (user_id) DO UPDATE SET
    license_type = EXCLUDED.license_type,
    license_number = EXCLUDED.license_number,
    specialty = EXCLUDED.specialty,
    active = true,
    consultation_fee = 0
  RETURNING id INTO v_doc_pending;

  INSERT INTO public.doctor_licenses (doctor_id, license_number, license_type, status)
  VALUES
    (v_doc_approved, '547A-' || left(v_suffix, 6), 'MN', 'active'),
    (v_doc_peer, '547B-' || left(v_suffix, 6), 'MN', 'active')
  ON CONFLICT DO NOTHING;

  -- Synthetic patients (same care_country = 'AR') plus dual-role patient row for
  -- u_doc_approved so we can verify self-inserted dispatch spoofing is blocked.
  INSERT INTO public.patients (user_id, care_country, dni, active)
  VALUES (u_doc_approved, 'AR', '49547000', true)
  ON CONFLICT (user_id) DO UPDATE SET care_country = 'AR', dni = '49547000', active = true;

  INSERT INTO public.patients (user_id, care_country, dni, active)
  VALUES (u_pat_appt, 'AR', '49547001', true)
  ON CONFLICT (user_id) DO UPDATE SET care_country = 'AR', dni = '49547001', active = true
  RETURNING id INTO v_pat_appt;

  INSERT INTO public.patients (user_id, care_country, dni, active)
  VALUES (u_pat_dispatch, 'AR', '49547002', true)
  ON CONFLICT (user_id) DO UPDATE SET care_country = 'AR', dni = '49547002', active = true
  RETURNING id INTO v_pat_dispatch;

  INSERT INTO public.patients (user_id, care_country, dni, active)
  VALUES (u_pat_arbitrary, 'AR', '49547999', true)
  ON CONFLICT (user_id) DO UPDATE SET care_country = 'AR', dni = '49547999', active = true
  RETURNING id INTO v_pat_arbitrary;

  -- Seed a medical record on v_pat_arbitrary owned by v_doc_peer (unrelated to v_doc_approved).
  INSERT INTO public.doctor_patient (doctor_id, patient_id, status, ended_at)
  VALUES (v_doc_peer, v_pat_arbitrary, 'active', NULL)
  ON CONFLICT (doctor_id, patient_id) DO UPDATE SET status = 'active', ended_at = NULL;

  INSERT INTO public.medical_records (id, patient_id, doctor_id, type, title, content)
  VALUES (v_arbitrary_record_id, v_pat_arbitrary, v_doc_peer, 'consultation',
          'Synthetic Arbitrary Patient Record', '{"notes":"confidential"}'::jsonb);

  -- Also seed a server-assigned guest dispatch carrying v_pat_arbitrary's DNI string
  -- (49547999) with an isolated guest patient_id; DNI collision MUST NOT grant
  -- v_doc_approved access to v_pat_arbitrary's chart.
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);
  SET LOCAL ROLE service_role;

  INSERT INTO public.pharmacy_dispatch_requests (
    requested_by_user_id, assigned_doctor_id, patient_dni, patient_phone, patient_name,
    tier_requested, care_country, cloudflare_room_id, status
  ) VALUES (
    NULL, v_doc_approved, '49547999', '+5491100005479', 'Synthetic Guest Same DNI',
    'general', 'AR', 'ci-547-guest-dni-' || v_suffix, 'in_call'
  ) RETURNING id INTO v_guest_spoof_dispatch_id;

  -- Legitimate server-assigned dispatch for v_pat_dispatch -> v_doc_approved.
  INSERT INTO public.pharmacy_dispatch_requests (
    requested_by_user_id, assigned_doctor_id, patient_dni, patient_phone, patient_name,
    tier_requested, care_country, cloudflare_room_id, status
  ) VALUES (
    u_pat_dispatch, v_doc_approved, '49547002', '+5491100005472', 'Synthetic Dispatch Patient',
    'general', 'AR', 'ci-547-dispatch-' || v_suffix, 'in_call'
  ) RETURNING id INTO v_dispatch_id;

  RESET ROLE;

  -- --------------------------------------------------------------------------
  -- (c.1) Authorized patient-booked appointment flow auto-links doctor_patient
  -- --------------------------------------------------------------------------
  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('role', 'authenticated', 'sub', u_pat_appt)::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claim.sub', u_pat_appt::text, true);
  SET LOCAL ROLE authenticated;

  INSERT INTO public.appointments (patient_id, doctor_id, start_time, end_time, type, status)
  VALUES (
    v_pat_appt, v_doc_approved,
    now() + interval '3 days', now() + interval '3 days 30 minutes',
    'telemedicine', 'scheduled'
  ) RETURNING id INTO v_appt_id;

  IF v_appt_id IS NULL THEN
    RAISE EXCEPTION 'FAIL (c): patient could not book legitimate appointment';
  END IF;

  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM set_config('request.jwt.claim.role', '', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  -- Verify appointment trigger established the active doctor_patient link.
  IF NOT EXISTS (
    SELECT 1 FROM public.doctor_patient
    WHERE doctor_id = v_doc_approved
      AND patient_id = v_pat_appt
      AND status = 'active'
      AND ended_at IS NULL
  ) THEN
    RAISE EXCEPTION 'FAIL (c): appointment trigger did not create active doctor_patient link';
  END IF;

  -- --------------------------------------------------------------------------
  -- (a) Unassigned approved doctor CANNOT link or access arbitrary patient
  -- --------------------------------------------------------------------------
  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('role', 'authenticated', 'sub', u_doc_approved)::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claim.sub', u_doc_approved::text, true);
  SET LOCAL ROLE authenticated;

  IF public.doctor_has_patient_access(u_pat_arbitrary)
     OR public.doctor_has_patient_access_by_id(v_pat_arbitrary) THEN
    RAISE EXCEPTION 'FAIL (a): unassigned doctor gained access (including via guest DNI match)';
  END IF;

  SELECT count(*) INTO v_count FROM public.medical_records WHERE id = v_arbitrary_record_id;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL (a): unassigned doctor read arbitrary patient medical record';
  END IF;

  -- Self-linking arbitrary patient via patient_care_team must fail.
  v_denied := false;
  BEGIN
    INSERT INTO public.patient_care_team (doctor_id, patient_id, role, active)
    VALUES (v_doc_approved, v_pat_arbitrary, 'primary', true);
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL (a): approved doctor self-inserted patient_care_team for arbitrary patient';
  END IF;

  -- Adding another doctor to an arbitrary or own patient must fail.
  v_denied := false;
  BEGIN
    INSERT INTO public.patient_care_team (doctor_id, patient_id, role, active)
    VALUES (v_doc_peer, v_pat_appt, 'consultant', true);
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL (a): approved doctor added another doctor to patient_care_team';
  END IF;

  -- Self-linking arbitrary patient via doctor_patient must fail.
  v_denied := false;
  BEGIN
    INSERT INTO public.doctor_patient (doctor_id, patient_id)
    VALUES (v_doc_approved, v_pat_arbitrary);
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL (a): approved doctor self-inserted doctor_patient for arbitrary patient';
  END IF;

  -- Calling add_to_care_team RPC as authenticated doctor must fail.
  v_denied := false;
  BEGIN
    PERFORM public.add_to_care_team(v_doc_approved, v_pat_arbitrary, 'primary', NULL);
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL (a): approved doctor executed add_to_care_team RPC';
  END IF;

  -- Self-creating appointment for arbitrary patient must fail.
  v_denied := false;
  BEGIN
    INSERT INTO public.appointments (doctor_id, patient_id, start_time, end_time, type, status)
    VALUES (
      v_doc_approved, v_pat_arbitrary,
      now() + interval '4 days', now() + interval '4 days 30 minutes',
      'telemedicine', 'confirmed'
    );
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL (a): approved doctor self-created appointment for arbitrary patient';
  END IF;

  -- Self-inserting pharmacy_dispatch_requests with assigned_doctor_id / in_call must fail.
  v_denied := false;
  BEGIN
    INSERT INTO public.pharmacy_dispatch_requests (
      requested_by_user_id, assigned_doctor_id, patient_dni, patient_phone, patient_name,
      tier_requested, care_country, cloudflare_room_id, status
    ) VALUES (
      u_doc_approved, v_doc_approved, '49547999', '+5491100005470', 'Forged Self Dispatch',
      'general', 'AR', 'ci-547-forged-' || v_suffix, 'in_call'
    );
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL (a): doctor self-inserted assigned pharmacy_dispatch_requests row';
  END IF;

  -- Draft prescription insert for arbitrary patient (trying to trigger doctor_patient) must fail.
  v_denied := false;
  BEGIN
    INSERT INTO public.prescriptions (
      doctor_id, patient_id, country_code, status, vendor_name, clinical_data
    ) VALUES (
      v_doc_approved, v_pat_arbitrary, 'AR', 'draft', 'pending',
      '{"medication_name":"Synthetic","items":[{"generic_name":"Synthetic"}]}'::jsonb
    );
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL (a): approved doctor inserted draft prescription for arbitrary patient';
  END IF;

  -- Confirm arbitrary patient still completely inaccessible after all probes.
  IF public.doctor_has_patient_access_by_id(v_pat_arbitrary) THEN
    RAISE EXCEPTION 'FAIL (a): arbitrary patient became accessible after probes';
  END IF;

  -- --------------------------------------------------------------------------
  -- (c.2) Valid assignment via authorized appointment & dispatch workflows works
  -- --------------------------------------------------------------------------
  IF NOT public.doctor_has_patient_access(u_pat_appt)
     OR NOT public.doctor_has_patient_access_by_id(v_pat_appt)
     OR NOT public.doctor_has_patient_access_by_id(v_pat_dispatch) THEN
    RAISE EXCEPTION 'FAIL (c): approved doctor lost access to authorized appointment/dispatch patient';
  END IF;

  -- Verified appointment allows care-team registration (Android SOAP flow).
  INSERT INTO public.patient_care_team (doctor_id, patient_id, role, active)
  VALUES (v_doc_approved, v_pat_appt, 'consultant', true);

  -- Verified dispatch allows care-team and doctor_patient upsert (Android Guardia SOAP flow).
  INSERT INTO public.doctor_patient (doctor_id, patient_id)
  VALUES (v_doc_approved, v_pat_dispatch);

  INSERT INTO public.patient_care_team (doctor_id, patient_id, role, active)
  VALUES (v_doc_approved, v_pat_dispatch, 'consultant', true);

  -- Legitimate medical_record creation & in-place UPDATE (preserving patient_id) works.
  INSERT INTO public.medical_records (patient_id, doctor_id, appointment_id, type, title, content)
  VALUES (v_pat_appt, v_doc_approved, v_appt_id, 'consultation',
          'Initial SOAP', '{"subjective":"initial"}'::jsonb)
  RETURNING id INTO v_linked_record_id;

  UPDATE public.medical_records
     SET title = 'Updated SOAP', content = '{"subjective":"updated"}'::jsonb
   WHERE id = v_linked_record_id
  RETURNING title INTO v_updated_title;

  IF v_updated_title IS DISTINCT FROM 'Updated SOAP' THEN
    RAISE EXCEPTION 'FAIL (c): legitimate in-place medical_records UPDATE failed';
  END IF;

  -- --------------------------------------------------------------------------
  -- (b) Reassignment UPDATE denied across care links and medical_records
  -- --------------------------------------------------------------------------
  -- Move patient_care_team.patient_id to arbitrary patient -> denied.
  v_denied := false;
  BEGIN
    UPDATE public.patient_care_team
       SET patient_id = v_pat_arbitrary
     WHERE doctor_id = v_doc_approved AND patient_id = v_pat_appt;
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL (b): patient_care_team UPDATE moved patient_id to arbitrary patient';
  END IF;

  -- Move patient_care_team.patient_id even to another linked patient -> denied (row invariant).
  v_denied := false;
  BEGIN
    UPDATE public.patient_care_team
       SET patient_id = v_pat_dispatch
     WHERE doctor_id = v_doc_approved AND patient_id = v_pat_appt;
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL (b): patient_care_team UPDATE mutated patient_id between linked patients';
  END IF;

  -- Move patient_care_team.doctor_id to peer doctor -> denied.
  v_denied := false;
  BEGIN
    UPDATE public.patient_care_team
       SET doctor_id = v_doc_peer
     WHERE doctor_id = v_doc_approved AND patient_id = v_pat_appt;
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL (b): patient_care_team UPDATE mutated doctor_id';
  END IF;

  -- Move doctor_patient.patient_id to arbitrary patient -> denied.
  v_denied := false;
  BEGIN
    UPDATE public.doctor_patient
       SET patient_id = v_pat_arbitrary
     WHERE doctor_id = v_doc_approved AND patient_id = v_pat_appt;
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL (b): doctor_patient UPDATE moved patient_id to arbitrary patient';
  END IF;

  -- Move doctor_patient.patient_id even to another linked patient -> denied.
  v_denied := false;
  BEGIN
    UPDATE public.doctor_patient
       SET patient_id = v_pat_dispatch
     WHERE doctor_id = v_doc_approved AND patient_id = v_pat_appt;
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL (b): doctor_patient UPDATE mutated patient_id between linked patients';
  END IF;

  -- Move doctor_patient.doctor_id to peer doctor -> denied.
  v_denied := false;
  BEGIN
    UPDATE public.doctor_patient
       SET doctor_id = v_doc_peer
     WHERE doctor_id = v_doc_approved AND patient_id = v_pat_appt;
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL (b): doctor_patient UPDATE mutated doctor_id';
  END IF;

  -- Move medical_records.patient_id to arbitrary patient -> denied.
  v_denied := false;
  BEGIN
    UPDATE public.medical_records
       SET patient_id = v_pat_arbitrary
     WHERE id = v_linked_record_id;
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL (b): medical_records UPDATE moved patient_id to arbitrary patient';
  END IF;

  -- Move medical_records.patient_id even to another linked patient -> denied.
  v_denied := false;
  BEGIN
    UPDATE public.medical_records
       SET patient_id = v_pat_dispatch
     WHERE id = v_linked_record_id;
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL (b): medical_records UPDATE moved patient_id between linked patients';
  END IF;

  -- Move medical_records.patient_id while setting deleted_at (soft-delete policy) -> denied.
  v_denied := false;
  BEGIN
    UPDATE public.medical_records
       SET patient_id = v_pat_arbitrary, deleted_at = now()
     WHERE id = v_linked_record_id;
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL (b): medical_records soft-delete UPDATE moved patient_id';
  END IF;

  -- Move medical_records.doctor_id to peer doctor -> denied.
  v_denied := false;
  BEGIN
    UPDATE public.medical_records
       SET doctor_id = v_doc_peer
     WHERE id = v_linked_record_id;
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL (b): medical_records UPDATE mutated doctor_id';
  END IF;

  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM set_config('request.jwt.claim.role', '', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  -- Revoke doctor_patient and deactivate patient_care_team for v_pat_dispatch;
  -- direct doctor client must NOT be able to self-reactivate either row.
  UPDATE public.doctor_patient
     SET status = 'inactive'
   WHERE doctor_id = v_doc_approved AND patient_id = v_pat_dispatch;

  UPDATE public.patient_care_team
     SET active = false
   WHERE doctor_id = v_doc_approved AND patient_id = v_pat_dispatch;

  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('role', 'authenticated', 'sub', u_doc_approved)::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claim.sub', u_doc_approved::text, true);
  SET LOCAL ROLE authenticated;

  v_denied := false;
  BEGIN
    UPDATE public.doctor_patient
       SET status = 'active'
     WHERE doctor_id = v_doc_approved AND patient_id = v_pat_dispatch;
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL (b): doctor self-reactivated revoked doctor_patient row';
  END IF;

  v_denied := false;
  BEGIN
    UPDATE public.patient_care_team
       SET active = true
     WHERE doctor_id = v_doc_approved AND patient_id = v_pat_dispatch;
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL (b): doctor self-reactivated inactive patient_care_team row';
  END IF;

  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM set_config('request.jwt.claim.role', '', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  -- --------------------------------------------------------------------------
  -- (c.3) Trusted service_role add_to_care_team works for approved doctors and
  --       still rejects PENDING/unapproved doctors.
  -- --------------------------------------------------------------------------
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);
  SET LOCAL ROLE service_role;

  v_care_team_id := public.add_to_care_team(v_doc_approved, v_pat_appt, 'primary', 'verified server assignment');
  IF v_care_team_id IS NULL THEN
    RAISE EXCEPTION 'FAIL (c): service_role add_to_care_team did not return assignment id';
  END IF;

  v_denied := false;
  BEGIN
    PERFORM public.add_to_care_team(v_doc_pending, v_pat_appt, 'primary', 'must fail');
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL (d): service_role add_to_care_team accepted PENDING unapproved doctor';
  END IF;

  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM set_config('request.jwt.claim.role', '', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  -- Verify an inactive patient_care_team row does NOT expose medical_records
  -- via medical_records_select_scoped.
  INSERT INTO public.patient_care_team (doctor_id, patient_id, role, active)
  VALUES (v_doc_approved, v_pat_arbitrary, 'consultant', false)
  ON CONFLICT (patient_id, doctor_id) DO UPDATE SET active = false;

  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('role', 'authenticated', 'sub', u_doc_approved)::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claim.sub', u_doc_approved::text, true);
  SET LOCAL ROLE authenticated;

  SELECT count(*) INTO v_count FROM public.medical_records WHERE id = v_arbitrary_record_id;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL (b): inactive patient_care_team row leaked medical_records';
  END IF;

  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM set_config('request.jwt.claim.role', '', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  -- --------------------------------------------------------------------------
  -- (d) PENDING / unapproved doctor denied across tables, RPC, and clinical reads
  -- --------------------------------------------------------------------------
  -- A PENDING license yields care_country = NULL, so appointments must reject it.
  v_denied := false;
  BEGIN
    INSERT INTO public.appointments (patient_id, doctor_id, start_time, end_time, type, status)
    VALUES (
      v_pat_arbitrary, v_doc_pending,
      now() + interval '5 days', now() + interval '5 days 30 minutes',
      'telemedicine', 'scheduled'
    ) RETURNING id INTO v_pending_appt_id;
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL (d): PENDING doctor with NULL care_country accepted in appointments';
  END IF;

  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('role', 'authenticated', 'sub', u_doc_pending)::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claim.sub', u_doc_pending::text, true);
  SET LOCAL ROLE authenticated;

  IF public.is_clinically_approved_doctor()
     OR public.can_self_assign_care_team(v_doc_pending, v_pat_arbitrary)
     OR public.doctor_has_patient_access_by_id(v_pat_arbitrary) THEN
    RAISE EXCEPTION 'FAIL (d): PENDING doctor passed clinical access or self-assignment predicate';
  END IF;

  v_denied := false;
  BEGIN
    INSERT INTO public.patient_care_team (doctor_id, patient_id, role, active)
    VALUES (v_doc_pending, v_pat_arbitrary, 'primary', true);
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL (d): PENDING doctor inserted into patient_care_team';
  END IF;

  v_denied := false;
  BEGIN
    INSERT INTO public.doctor_patient (doctor_id, patient_id)
    VALUES (v_doc_pending, v_pat_appt);
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL (d): PENDING doctor inserted into doctor_patient';
  END IF;

  v_denied := false;
  BEGIN
    PERFORM public.add_to_care_team(v_doc_pending, v_pat_arbitrary, 'primary', NULL);
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL (d): PENDING doctor executed add_to_care_team';
  END IF;

  -- Without a legacy read grant, PENDING doctor cannot read doctor_patient or records.
  SELECT count(*) INTO v_count FROM public.doctor_patient WHERE doctor_id = v_doc_pending;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL (d): PENDING doctor read doctor_patient without legacy grant';
  END IF;

  SELECT count(*) INTO v_count FROM public.medical_records WHERE id = v_arbitrary_record_id;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL (d): PENDING doctor read medical_records';
  END IF;

  RESET ROLE;

  -- --------------------------------------------------------------------------
  -- (e) Patient own read retained (and other patients remain isolated)
  -- --------------------------------------------------------------------------
  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('role', 'authenticated', 'sub', u_pat_appt)::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claim.sub', u_pat_appt::text, true);
  SET LOCAL ROLE authenticated;

  SELECT count(*) INTO v_count
  FROM public.patient_care_team
  WHERE patient_id = v_pat_appt AND doctor_id = v_doc_approved;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL (e): patient cannot read own patient_care_team row (got %)', v_count;
  END IF;

  SELECT count(*) INTO v_count
  FROM public.doctor_patient
  WHERE patient_id = v_pat_appt AND doctor_id = v_doc_approved;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL (e): patient cannot read own doctor_patient row (got %)', v_count;
  END IF;

  SELECT count(*) INTO v_count
  FROM public.medical_records
  WHERE id = v_linked_record_id;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL (e): patient cannot read own medical_records row (got %)', v_count;
  END IF;

  SELECT count(*) INTO v_count
  FROM public.doctor_patient
  WHERE patient_id = v_pat_arbitrary;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL (e): patient read another patient doctor_patient link';
  END IF;

  SELECT count(*) INTO v_count
  FROM public.medical_records
  WHERE id = v_arbitrary_record_id;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL (e): patient read another patient medical_records row';
  END IF;

  RESET ROLE;

  RAISE NOTICE 'PASS: #547 care-link RLS, RPC, access-root, and medical_records UPDATE invariants verified';
END $regression$;

ROLLBACK;
