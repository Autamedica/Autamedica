-- Ref #1063: Fix doctor signup link collision and manual CFM activation parity.
-- 1. `handle_new_user()` previously inserted literal `'PENDING'` into `doctors.license_number`,
--    which collides with `doctors_license_number_key` UNIQUE on the 2nd+ concurrent unverified
--    doctor signup and gets silently dropped by `ON CONFLICT DO NOTHING`, leaving a doctor
--    `profiles` row without a matching `doctors` row. Use unique `'PENDING-' || NEW.id::text`
--    with `ON CONFLICT (user_id) DO NOTHING`, keeping `active = false` (quarantine preserved).
-- 2. Reconcile any existing active doctor `profiles` rows missing a `doctors` row using
--    provisional `active = false` records (never grants clinical approval).
-- 3. Keep `admin_review_cfm_license` synchronized with `doctors.active = true` when a
--    documented CFM review approves a non-pending CRM license (`p_cfm_status = 'valid'` and
--    `p_license_status = 'active'`), so approved BR physicians are not left trapped in
--    `doctor_verification_pending`.

BEGIN;

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  role_raw   text;
  role_value public.user_role;
  cols_sql   text := 'user_id, email, role, first_name, last_name';
  values_sql text;
BEGIN
  role_raw := COALESCE(
    NEW.raw_user_meta_data ->> 'role',
    NEW.raw_user_meta_data ->> 'user_role',
    'patient'
  );

  role_value := CASE role_raw
    WHEN 'doctor'     THEN 'doctor'::public.user_role
    WHEN 'pharmacist' THEN 'pharmacist'::public.user_role
    WHEN 'company'    THEN 'company_admin'::public.user_role
    WHEN 'admin'      THEN 'platform_admin'::public.user_role
    ELSE 'patient'::public.user_role
  END;

  values_sql := format(
    '%L, %L, %L, %L, %L',
    NEW.id,
    COALESCE(NEW.email, NEW.raw_user_meta_data ->> 'email'),
    role_value,
    COALESCE(NEW.raw_user_meta_data ->> 'first_name', ''),
    COALESCE(NEW.raw_user_meta_data ->> 'last_name', '')
  );

  IF NEW.raw_user_meta_data ? 'phone' THEN
    cols_sql   := cols_sql || ', phone';
    values_sql := values_sql || format(', %L', NULLIF(NEW.raw_user_meta_data ->> 'phone', ''));
  END IF;

  EXECUTE format(
    'INSERT INTO public.profiles (%s) VALUES (%s) ON CONFLICT (user_id) DO NOTHING',
    cols_sql, values_sql
  );

  CASE role_value
    WHEN 'doctor' THEN
      INSERT INTO public.doctors (user_id, license_number, specialty, active)
      VALUES (NEW.id, 'PENDING-' || NEW.id::text, 'General', false)
      ON CONFLICT (user_id) DO NOTHING;

    WHEN 'patient' THEN
      INSERT INTO public.patients (user_id)
      VALUES (NEW.id)
      ON CONFLICT DO NOTHING;

    WHEN 'pharmacist' THEN
      INSERT INTO public.pharmacists (user_id)
      VALUES (NEW.id)
      ON CONFLICT DO NOTHING;

    WHEN 'company_admin' THEN
      NULL;

    WHEN 'platform_admin' THEN
      NULL;

    ELSE
      INSERT INTO public.patients (user_id)
      VALUES (NEW.id)
      ON CONFLICT DO NOTHING;
  END CASE;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.ensure_role_specific_record()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.role IS NOT DISTINCT FROM NEW.role THEN
    RETURN NEW;
  END IF;

  IF NEW.role = 'patient' THEN
    INSERT INTO public.patients (user_id, active)
    VALUES (NEW.user_id, true)
    ON CONFLICT (user_id) DO NOTHING;

  ELSIF NEW.role = 'doctor' THEN
    INSERT INTO public.doctors (user_id, license_number, specialty, active, languages)
    VALUES (
      NEW.user_id,
      'PENDING-' || NEW.user_id::text,
      'General',
      false,
      '["Spanish"]'::jsonb
    )
    ON CONFLICT (user_id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$function$;

-- Reconcile existing active doctor profiles that lack a doctors row.
-- Provisional rows remain inactive (active = false) and never grant clinical access.
INSERT INTO public.doctors (user_id, license_number, specialty, active)
SELECT
  p.user_id,
  'PENDING-' || p.user_id::text,
  'General',
  false
FROM public.profiles p
LEFT JOIN public.doctors d ON d.user_id = p.user_id
WHERE p.role = 'doctor'
  AND p.active IS TRUE
  AND p.deleted_at IS NULL
  AND d.id IS NULL
ON CONFLICT (user_id) DO NOTHING;

-- Synchronize doctors.active = true when an admin approves a Brazilian CRM license
-- with mandatory evidence and notes, matching app_private.is_doctor_dispatch_approved().
CREATE OR REPLACE FUNCTION public.admin_review_cfm_license(
  p_license_id uuid,
  p_cfm_status text,
  p_license_status text,
  p_reason text,
  p_evidence_path text,
  p_actor_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog','public'
AS $function$
DECLARE
  v_license public.doctor_licenses%ROWTYPE;
  v_now timestamptz := now();
  v_activated_rows integer := 0;
  v_doctor_activated boolean := false;
BEGIN
  IF p_actor_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE user_id = p_actor_id
      AND active IS TRUE
      AND role IN ('admin', 'platform_admin', 'organization_admin')
  ) THEN
    RAISE EXCEPTION 'active_admin_required' USING ERRCODE = '42501';
  END IF;

  IF p_license_id IS NULL
     OR p_cfm_status NOT IN ('valid', 'pending')
     OR p_license_status NOT IN ('active', 'inactive')
     OR p_reason IS NULL
     OR length(btrim(p_reason)) < 10
     OR length(p_reason) > 2000
  THEN
    RAISE EXCEPTION 'invalid_cfm_review_payload' USING ERRCODE = '22023';
  END IF;

  IF p_cfm_status = 'valid'
     AND (p_license_status <> 'active' OR NULLIF(btrim(p_evidence_path), '') IS NULL)
  THEN
    RAISE EXCEPTION 'cfm_approval_requires_evidence' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_license
  FROM public.doctor_licenses
  WHERE id = p_license_id
    AND license_type = 'CRM'
    AND NULLIF(btrim(uf_brazil), '') IS NOT NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'brazil_crm_license_not_found' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.doctor_licenses
  SET
    cfm_validation_status = p_cfm_status,
    cfm_last_checked_at = v_now,
    cfm_review_notes = btrim(p_reason),
    cfm_reviewed_by = p_actor_id,
    cfm_reviewed_at = v_now,
    status = p_license_status,
    cfm_evidence_path = COALESCE(NULLIF(btrim(p_evidence_path), ''), cfm_evidence_path)
  WHERE id = p_license_id
  RETURNING * INTO v_license;

  IF p_cfm_status = 'valid' AND p_license_status = 'active' THEN
    UPDATE public.doctors d
    SET active = true,
        updated_at = v_now
    WHERE d.id = v_license.doctor_id
      AND d.active IS DISTINCT FROM true
      AND d.license_type = 'CRM'
      AND d.uf_brazil = v_license.uf_brazil
      AND NULLIF(btrim(d.license_number), '') IS NOT NULL
      AND upper(btrim(d.license_number)) !~ '^PENDING(-|$)'
      AND NULLIF(regexp_replace(v_license.license_number, '[^0-9]', '', 'g'), '') =
          regexp_replace(d.license_number, '[^0-9]', '', 'g');
    GET DIAGNOSTICS v_activated_rows = ROW_COUNT;
    v_doctor_activated := v_activated_rows > 0;
  END IF;

  INSERT INTO public.audit_logs (user_id, action, resource_type, resource_id, metadata)
  VALUES (
    p_actor_id,
    'admin_cfm_license_reviewed',
    'doctor_licenses',
    p_license_id,
    jsonb_build_object(
      'doctor_id', v_license.doctor_id,
      'license_number', v_license.license_number,
      'cfm_status', p_cfm_status,
      'license_status', p_license_status,
      'evidence_path', v_license.cfm_evidence_path,
      'approved_by', p_actor_id,
      'reason', btrim(p_reason),
      'doctor_activated', v_doctor_activated,
      'timestamp', v_now
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'license_id', p_license_id,
    'cfm_status', p_cfm_status,
    'license_status', p_license_status,
    'approved_by', p_actor_id,
    'doctor_activated', v_doctor_activated,
    'timestamp', v_now
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.handle_new_user() TO service_role;
REVOKE EXECUTE ON FUNCTION public.ensure_role_specific_record() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_role_specific_record() TO service_role;
REVOKE ALL ON FUNCTION public.admin_review_cfm_license(uuid, text, text, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_review_cfm_license(uuid, text, text, text, text, uuid) TO service_role;

COMMIT;
