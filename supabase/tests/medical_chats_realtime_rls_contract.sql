-- Disposable local DB ONLY (QA2 C22 regression contract).
-- Verifies that:
--   1. `public.medical_chats` and `public.medical_messages` are published in
--      `supabase_realtime` so Realtime `postgres_changes` subscriptions succeed.
--   2. RLS is enabled and `anon` has zero table privileges on both tables.
--   3. Only the chat's patient and the chat's assigned clinically-approved specialist
--      doctor can read/write rows; unrelated patients, unrelated approved doctors, and
--      unapproved (pending) doctors are blocked (0 rows / 42501).
--   4. Inserting a `medical_messages` row updates `medical_chats.last_message_at` via
--      the hardened `SECURITY DEFINER` trigger `update_chat_last_message()`, emitting
--      a live `UPDATE` WAL event on `public.medical_chats`.
-- All fixtures roll back cleanly.

BEGIN;

DO $guard$
BEGIN
  IF current_setting('autamedica.isolated_test', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'isolated_test must be on';
  END IF;
END $guard$;

-- 1. Metadata contract: publication membership, RLS, ACLs, and trigger permissions.
DO $metadata$
DECLARE
  v_fn regprocedure := 'public.update_chat_last_message()'::regprocedure;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'medical_chats'
  ) THEN
    RAISE EXCEPTION 'FAIL: public.medical_chats is missing from supabase_realtime publication';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'medical_messages'
  ) THEN
    RAISE EXCEPTION 'FAIL: public.medical_messages is missing from supabase_realtime publication';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'medical_chats'
      AND c.relrowsecurity IS TRUE
  ) OR NOT EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'medical_messages'
      AND c.relrowsecurity IS TRUE
  ) THEN
    RAISE EXCEPTION 'FAIL: RLS must remain enabled on medical_chats and medical_messages';
  END IF;

  IF has_table_privilege('anon', 'public.medical_chats', 'SELECT')
     OR has_table_privilege('anon', 'public.medical_chats', 'INSERT')
     OR has_table_privilege('anon', 'public.medical_chats', 'UPDATE')
     OR has_table_privilege('anon', 'public.medical_chats', 'DELETE')
     OR has_table_privilege('anon', 'public.medical_messages', 'SELECT')
     OR has_table_privilege('anon', 'public.medical_messages', 'INSERT')
     OR has_table_privilege('anon', 'public.medical_messages', 'UPDATE')
     OR has_table_privilege('anon', 'public.medical_messages', 'DELETE') THEN
    RAISE EXCEPTION 'FAIL: anon unexpectedly retains privileges on medical_chats/medical_messages';
  END IF;

  IF NOT has_table_privilege('authenticated', 'public.medical_chats', 'SELECT')
     OR NOT has_table_privilege('authenticated', 'public.medical_messages', 'SELECT') THEN
    RAISE EXCEPTION 'FAIL: authenticated must retain SELECT for RLS-scoped Realtime delivery';
  END IF;

  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = v_fn)
     OR has_function_privilege('anon', v_fn, 'EXECUTE')
     OR has_function_privilege('authenticated', v_fn, 'EXECUTE')
     OR NOT has_function_privilege('service_role', v_fn, 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: update_chat_last_message trigger security contract violated';
  END IF;
END $metadata$;

-- 2. Synthetic participant fixtures (5 isolated users, rolled back at end).
DO $setup$
DECLARE
  v_pat_a_uid uuid := gen_random_uuid();
  v_pat_b_uid uuid := gen_random_uuid();
  v_doc_a_uid uuid := gen_random_uuid();
  v_doc_b_uid uuid := gen_random_uuid();
  v_doc_pending_uid uuid := gen_random_uuid();
  v_pat_a_id uuid;
  v_pat_b_id uuid;
  v_doc_a_id uuid := gen_random_uuid();
  v_doc_b_id uuid := gen_random_uuid();
  v_doc_pending_id uuid := gen_random_uuid();
  v_spec_a_id uuid := gen_random_uuid();
  v_spec_b_id uuid := gen_random_uuid();
  v_spec_pending_id uuid := gen_random_uuid();
  v_chat_a_id uuid := gen_random_uuid();
  v_chat_pending_id uuid := gen_random_uuid();
  v_initial_ts timestamptz := now() - interval '10 minutes';
  v_suffix text := replace(gen_random_uuid()::text, '-', '');
BEGIN
  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) VALUES
    (v_pat_a_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'c22-pat-a-' || v_suffix || '@synthetic.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"patient"}'::jsonb, now(), now()),
    (v_pat_b_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'c22-pat-b-' || v_suffix || '@synthetic.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"patient"}'::jsonb, now(), now()),
    (v_doc_a_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'c22-doc-a-' || v_suffix || '@synthetic.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now()),
    (v_doc_b_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'c22-doc-b-' || v_suffix || '@synthetic.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now()),
    (v_doc_pending_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'c22-doc-p-' || v_suffix || '@synthetic.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"role":"doctor"}'::jsonb, now(), now());

  UPDATE public.profiles SET role = 'patient', active = true
   WHERE user_id IN (v_pat_a_uid, v_pat_b_uid);
  UPDATE public.profiles SET role = 'doctor', active = true, sss_validation_status = 'valid'
   WHERE user_id IN (v_doc_a_uid, v_doc_b_uid);
  UPDATE public.profiles SET role = 'doctor', active = true, sss_validation_status = 'pending_review'
   WHERE user_id = v_doc_pending_uid;

  SELECT id INTO v_pat_a_id FROM public.patients WHERE user_id = v_pat_a_uid LIMIT 1;
  IF v_pat_a_id IS NULL THEN
    v_pat_a_id := gen_random_uuid();
    INSERT INTO public.patients (id, user_id, care_country, active)
    VALUES (v_pat_a_id, v_pat_a_uid, 'AR', true);
  ELSE
    UPDATE public.patients SET care_country = 'AR', active = true WHERE id = v_pat_a_id;
  END IF;

  SELECT id INTO v_pat_b_id FROM public.patients WHERE user_id = v_pat_b_uid LIMIT 1;
  IF v_pat_b_id IS NULL THEN
    v_pat_b_id := gen_random_uuid();
    INSERT INTO public.patients (id, user_id, care_country, active)
    VALUES (v_pat_b_id, v_pat_b_uid, 'AR', true);
  ELSE
    UPDATE public.patients SET care_country = 'AR', active = true WHERE id = v_pat_b_id;
  END IF;

  INSERT INTO public.doctors (id, user_id, license_number, license_type, specialty, active)
  VALUES (v_doc_a_id, v_doc_a_uid, 'MN-C22A-' || left(v_suffix, 8), 'MN', 'Clínica Médica', true)
  ON CONFLICT (user_id) DO UPDATE
    SET license_number = EXCLUDED.license_number,
        license_type = EXCLUDED.license_type,
        specialty = EXCLUDED.specialty,
        active = true
  RETURNING id INTO v_doc_a_id;

  INSERT INTO public.doctors (id, user_id, license_number, license_type, specialty, active)
  VALUES (v_doc_b_id, v_doc_b_uid, 'MN-C22B-' || left(v_suffix, 8), 'MN', 'Clínica Médica', true)
  ON CONFLICT (user_id) DO UPDATE
    SET license_number = EXCLUDED.license_number,
        license_type = EXCLUDED.license_type,
        specialty = EXCLUDED.specialty,
        active = true
  RETURNING id INTO v_doc_b_id;

  INSERT INTO public.doctors (id, user_id, license_number, license_type, specialty, active)
  VALUES (v_doc_pending_id, v_doc_pending_uid, 'MN-C22P-' || left(v_suffix, 8), 'MN', 'Clínica Médica', true)
  ON CONFLICT (user_id) DO UPDATE
    SET license_number = EXCLUDED.license_number,
        license_type = EXCLUDED.license_type,
        specialty = EXCLUDED.specialty,
        active = true
  RETURNING id INTO v_doc_pending_id;

  INSERT INTO public.doctor_licenses (doctor_id, license_number, license_type, status)
  VALUES
    (v_doc_a_id, 'MN-C22A-' || left(v_suffix, 8), 'MN', 'active'),
    (v_doc_b_id, 'MN-C22B-' || left(v_suffix, 8), 'MN', 'active');

  INSERT INTO public.reproductive_health_specialists (id, doctor_id, specialty, years_of_experience, bio)
  VALUES
    (v_spec_a_id, v_doc_a_id, 'general_medicine', 5, 'Synthetic approved specialist A'),
    (v_spec_b_id, v_doc_b_id, 'general_medicine', 5, 'Synthetic approved specialist B'),
    (v_spec_pending_id, v_doc_pending_id, 'general_medicine', 2, 'Synthetic pending specialist');

  INSERT INTO public.medical_chats (id, patient_id, specialist_id, subject, status, last_message_at)
  VALUES
    (v_chat_a_id, v_pat_a_id, v_spec_a_id, 'Consulta QA2 C22', 'active', v_initial_ts),
    (v_chat_pending_id, v_pat_a_id, v_spec_pending_id, 'Consulta Pending C22', 'active', v_initial_ts);

  PERFORM set_config('test.c22.pat_a_uid', v_pat_a_uid::text, true);
  PERFORM set_config('test.c22.pat_b_uid', v_pat_b_uid::text, true);
  PERFORM set_config('test.c22.doc_a_uid', v_doc_a_uid::text, true);
  PERFORM set_config('test.c22.doc_b_uid', v_doc_b_uid::text, true);
  PERFORM set_config('test.c22.doc_pending_uid', v_doc_pending_uid::text, true);
  PERFORM set_config('test.c22.chat_a_id', v_chat_a_id::text, true);
  PERFORM set_config('test.c22.chat_pending_id', v_chat_pending_id::text, true);
  PERFORM set_config('test.c22.initial_ts', v_initial_ts::text, true);
END $setup$;

-- 3. Authenticated participant scoping + live trigger update checks.
SET LOCAL ROLE authenticated;

DO $checks$
DECLARE
  v_pat_a_uid uuid := current_setting('test.c22.pat_a_uid')::uuid;
  v_pat_b_uid uuid := current_setting('test.c22.pat_b_uid')::uuid;
  v_doc_a_uid uuid := current_setting('test.c22.doc_a_uid')::uuid;
  v_doc_b_uid uuid := current_setting('test.c22.doc_b_uid')::uuid;
  v_doc_pending_uid uuid := current_setting('test.c22.doc_pending_uid')::uuid;
  v_chat_a_id uuid := current_setting('test.c22.chat_a_id')::uuid;
  v_chat_pending_id uuid := current_setting('test.c22.chat_pending_id')::uuid;
  v_initial_ts timestamptz := current_setting('test.c22.initial_ts')::timestamptz;
  v_count integer;
  v_last_after_pat timestamptz;
  v_last_after_doc timestamptz;
  v_rejected boolean;
BEGIN
  -- 3a. Patient A sees own chats, inserts a message, and triggers last_message_at update.
  PERFORM set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', v_pat_a_uid)::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_pat_a_uid::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  SELECT count(*) INTO v_count
  FROM public.medical_chats
  WHERE id IN (v_chat_a_id, v_chat_pending_id);
  IF v_count <> 2 THEN
    RAISE EXCEPTION 'FAIL: Patient A expected 2 own chats, saw %', v_count;
  END IF;

  INSERT INTO public.medical_messages (chat_id, author_type, author_id, content, created_at)
  VALUES (v_chat_a_id, 'patient', v_pat_a_uid, 'Mensaje paciente C22', now());

  SELECT last_message_at INTO v_last_after_pat
  FROM public.medical_chats
  WHERE id = v_chat_a_id;
  IF v_last_after_pat IS NULL OR v_last_after_pat <= v_initial_ts THEN
    RAISE EXCEPTION 'FAIL: update_chat_last_message trigger did not advance last_message_at on patient insert';
  END IF;

  -- 3b. Patient B (unrelated) sees 0 chats and 0 messages, and cannot insert into Chat A.
  PERFORM set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', v_pat_b_uid)::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_pat_b_uid::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  SELECT count(*) INTO v_count FROM public.medical_chats WHERE id IN (v_chat_a_id, v_chat_pending_id);
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: Cross-patient leak on medical_chats (% rows)', v_count;
  END IF;

  SELECT count(*) INTO v_count FROM public.medical_messages WHERE chat_id = v_chat_a_id;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: Cross-patient leak on medical_messages (% rows)', v_count;
  END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.medical_messages (chat_id, author_type, author_id, content)
    VALUES (v_chat_a_id, 'patient', v_pat_b_uid, 'Unauthorized cross-patient message');
  EXCEPTION WHEN insufficient_privilege THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: Patient B inserted message into Patient A chat';
  END IF;

  -- 3c. Approved Doctor A sees ONLY Chat A, reads Patient A message, and replies.
  PERFORM set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', v_doc_a_uid)::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_doc_a_uid::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  SELECT count(*) INTO v_count FROM public.medical_chats WHERE id IN (v_chat_a_id, v_chat_pending_id);
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: Approved Doctor A expected 1 assigned chat, saw %', v_count;
  END IF;

  SELECT count(*) INTO v_count FROM public.medical_messages WHERE chat_id = v_chat_a_id;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: Approved Doctor A expected 1 message in Chat A, saw %', v_count;
  END IF;

  INSERT INTO public.medical_messages (chat_id, author_type, author_id, content, created_at)
  VALUES (v_chat_a_id, 'doctor', v_doc_a_uid, 'Respuesta médico C22', now() + interval '1 minute');

  SELECT last_message_at INTO v_last_after_doc
  FROM public.medical_chats
  WHERE id = v_chat_a_id;
  IF v_last_after_doc IS NULL OR v_last_after_doc <= v_last_after_pat THEN
    RAISE EXCEPTION 'FAIL: update_chat_last_message trigger did not advance last_message_at on doctor reply';
  END IF;

  -- 3d. Approved Doctor B (unrelated) sees 0 rows and cannot insert into Chat A.
  PERFORM set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', v_doc_b_uid)::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_doc_b_uid::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  SELECT count(*) INTO v_count FROM public.medical_chats WHERE id IN (v_chat_a_id, v_chat_pending_id);
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: Cross-doctor leak on medical_chats (% rows)', v_count;
  END IF;

  SELECT count(*) INTO v_count FROM public.medical_messages WHERE chat_id = v_chat_a_id;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: Cross-doctor leak on medical_messages (% rows)', v_count;
  END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.medical_messages (chat_id, author_type, author_id, content)
    VALUES (v_chat_a_id, 'doctor', v_doc_b_uid, 'Unauthorized cross-doctor reply');
  EXCEPTION WHEN insufficient_privilege THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: Unassigned Approved Doctor B inserted message into Chat A';
  END IF;

  -- 3e. Pending (unapproved) Doctor C sees 0 rows even on assigned chat and cannot insert.
  PERFORM set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', v_doc_pending_uid)::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_doc_pending_uid::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  SELECT count(*) INTO v_count FROM public.medical_chats WHERE id IN (v_chat_a_id, v_chat_pending_id);
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: Unapproved pending doctor read medical_chats (% rows)', v_count;
  END IF;

  v_rejected := false;
  BEGIN
    INSERT INTO public.medical_messages (chat_id, author_type, author_id, content)
    VALUES (v_chat_pending_id, 'doctor', v_doc_pending_uid, 'Unapproved doctor message');
  EXCEPTION WHEN insufficient_privilege THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'FAIL: Unapproved pending doctor inserted into medical_messages';
  END IF;
END $checks$;

RESET ROLE;

-- 4. Anonymous role is strictly denied on both tables.
SET LOCAL ROLE anon;

DO $anon_checks$
DECLARE
  v_denied_chats boolean := false;
  v_denied_messages boolean := false;
  v_dummy integer;
BEGIN
  BEGIN
    SELECT count(*) INTO v_dummy FROM public.medical_chats;
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied_chats := true;
  END;

  BEGIN
    SELECT count(*) INTO v_dummy FROM public.medical_messages;
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied_messages := true;
  END;

  IF NOT v_denied_chats OR NOT v_denied_messages THEN
    RAISE EXCEPTION 'FAIL: anon was not denied on medical_chats/medical_messages';
  END IF;
END $anon_checks$;

RESET ROLE;

SELECT 'PASS: medical_chats and medical_messages Realtime publication, participant RLS, and trigger verified' AS result;

ROLLBACK;
