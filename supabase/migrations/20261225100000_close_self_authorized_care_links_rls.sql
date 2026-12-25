-- Issue #547: Close self-authorized doctor-patient care links across RLS,
-- SECURITY DEFINER RPCs, access-root tables, and medical_records UPDATE.
--
-- Root causes remediated:
-- 1. public.doctor_patient INSERT/UPDATE/DELETE/SELECT lacked clinical approval
--    and verified-encounter checks, allowing any doctor (even pending/unlinked)
--    to link or reassign arbitrary patient_id values and satisfy
--    doctor_has_patient_access_by_id().
-- 2. public.patient_care_team UPDATE lacked row-invariant enforcement freezing
--    (doctor_id, patient_id) and preventing self-reactivation of inactive rows.
-- 3. public.add_to_care_team(uuid,uuid,text,text) had zero application client
--    callers, retained authenticated EXECUTE, and used a legacy license check
--    without MFA in its admin branch.
-- 4. public.pharmacy_dispatch_requests client INSERT did not reject caller-set
--    assigned_doctor_id/previous_doctor_id/status, and doctor_has_patient_access_by_id()
--    still matched unverified patient_dni strings without dispatch status gating.
-- 5. public.prescriptions client INSERT lacked a patient-access check, allowing
--    draft inserts to fire trg_prescriptions_ensure_doctor_patient and mint an
--    active doctor_patient link for an arbitrary patient.
-- 6. public.medical_records UPDATE policies (medical_records_update_authorized
--    and medical_records_soft_delete) lacked explicit WITH CHECK and trigger
--    guards freezing patient_id; medical_records_select_scoped lacked pct.active.
--
-- Preserves all verified workflows: appointment-backed and server-assigned
-- dispatch links, trusted service_role routes, patient self-read, and legacy
-- read-only grants.

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- ============================================================================
-- 1. Verified clinical encounter predicate for care-link self-assignment
-- ============================================================================
CREATE OR REPLACE FUNCTION public.can_self_assign_care_team(
  p_doctor_id uuid,
  p_patient_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT (SELECT auth.uid()) IS NOT NULL
    AND p_doctor_id IS NOT NULL
    AND p_patient_id IS NOT NULL
    AND app_private.is_doctor_dispatch_approved(p_doctor_id)
    AND EXISTS (
      SELECT 1
      FROM public.doctors d
      JOIN public.patients p
        ON p.id = p_patient_id
       AND p.active IS TRUE
      WHERE d.id = p_doctor_id
        AND d.user_id = (SELECT auth.uid())
        AND d.active IS TRUE
        AND d.care_country IS NOT NULL
        AND p.care_country = d.care_country
        AND (
          EXISTS (
            SELECT 1
            FROM public.appointments a
            WHERE a.doctor_id = d.id
              AND a.patient_id = p.id
              AND a.deleted_at IS NULL
              AND a.status::text IN ('scheduled', 'confirmed', 'in_progress', 'completed')
          )
          OR EXISTS (
            SELECT 1
            FROM public.pharmacy_dispatch_requests r
            WHERE r.assigned_doctor_id = d.id
              AND r.patient_id = p.id
              AND r.status IN (
                'matched'::public.dispatch_request_status,
                'in_call'::public.dispatch_request_status,
                'transferring'::public.dispatch_request_status,
                'transferred'::public.dispatch_request_status,
                'completed'::public.dispatch_request_status
              )
          )
        )
    );
$function$;

REVOKE ALL ON FUNCTION public.can_self_assign_care_team(uuid, uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_self_assign_care_team(uuid, uuid)
  TO authenticated, service_role;

-- ============================================================================
-- 2. public.patient_care_team: scoped RLS + participant/reactivation invariants
-- ============================================================================
CREATE OR REPLACE FUNCTION app_private.guard_patient_care_team_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $guard$
BEGIN
  IF NEW.patient_id IS DISTINCT FROM OLD.patient_id
     OR NEW.doctor_id IS DISTINCT FROM OLD.doctor_id THEN
    IF NOT (
      current_user IN ('postgres', 'service_role')
      AND pg_catalog.current_setting('role', true) NOT IN ('anon', 'authenticated')
    ) THEN
      RAISE EXCEPTION 'care_team_participants_immutable' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF OLD.active IS DISTINCT FROM true
     AND NEW.active IS TRUE
     AND current_user NOT IN ('postgres', 'service_role')
     AND NOT public.is_system_admin() THEN
    RAISE EXCEPTION 'care_team_reactivation_denied' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$guard$;

REVOKE ALL ON FUNCTION app_private.guard_patient_care_team_update()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.guard_patient_care_team_update()
  TO service_role;

DROP TRIGGER IF EXISTS trg_guard_patient_care_team_update ON public.patient_care_team;
CREATE TRIGGER trg_guard_patient_care_team_update
  BEFORE UPDATE ON public.patient_care_team
  FOR EACH ROW
  EXECUTE FUNCTION app_private.guard_patient_care_team_update();

DROP POLICY IF EXISTS "patient_care_team_insert_scoped" ON public.patient_care_team;
CREATE POLICY "patient_care_team_insert_scoped"
  ON public.patient_care_team
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (
      (SELECT public.is_system_admin())
      OR public.can_self_assign_care_team(doctor_id, patient_id)
    )
    AND (
      NOT public.is_doctor()
      OR (SELECT public.is_system_admin())
      OR (SELECT public.is_clinically_approved_doctor())
    )
  );

DROP POLICY IF EXISTS "patient_care_team_update_scoped" ON public.patient_care_team;
CREATE POLICY "patient_care_team_update_scoped"
  ON public.patient_care_team
  FOR UPDATE
  TO authenticated
  USING (
    (
      (SELECT public.is_system_admin())
      OR public.can_self_assign_care_team(doctor_id, patient_id)
    )
    AND (
      NOT public.is_doctor()
      OR (SELECT public.is_system_admin())
      OR (SELECT public.is_clinically_approved_doctor())
    )
  )
  WITH CHECK (
    (
      (SELECT public.is_system_admin())
      OR public.can_self_assign_care_team(doctor_id, patient_id)
    )
    AND (
      NOT public.is_doctor()
      OR (SELECT public.is_system_admin())
      OR (SELECT public.is_clinically_approved_doctor())
    )
  );

-- ============================================================================
-- 3. public.doctor_patient: close self-authorized INSERT/UPDATE/DELETE + invariants
-- ============================================================================
CREATE OR REPLACE FUNCTION app_private.guard_doctor_patient_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $guard$
BEGIN
  IF NEW.patient_id IS DISTINCT FROM OLD.patient_id
     OR NEW.doctor_id IS DISTINCT FROM OLD.doctor_id THEN
    IF NOT (
      current_user IN ('postgres', 'service_role')
      AND pg_catalog.current_setting('role', true) NOT IN ('anon', 'authenticated')
    ) THEN
      RAISE EXCEPTION 'doctor_patient_participants_immutable' USING ERRCODE = '42501';
    END IF;
  END IF;

  -- Revoked links (status='inactive' / ended_at IS NOT NULL) cannot be
  -- self-reactivated directly by clients; legitimate reactivation occurs via
  -- SECURITY DEFINER triggers on new appointments/prescriptions, service_role,
  -- or an MFA-verified system admin.
  IF (OLD.status IS DISTINCT FROM 'active' OR OLD.ended_at IS NOT NULL)
     AND (NEW.status = 'active' OR NEW.ended_at IS NULL)
     AND current_user NOT IN ('postgres', 'service_role')
     AND NOT public.is_system_admin() THEN
    RAISE EXCEPTION 'doctor_patient_reactivation_denied' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$guard$;

REVOKE ALL ON FUNCTION app_private.guard_doctor_patient_update()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.guard_doctor_patient_update()
  TO service_role;

-- Runs alphabetically after trg_doctor_patient_lifecycle so normalized
-- status/ended_at values are always checked.
DROP TRIGGER IF EXISTS trg_guard_doctor_patient_update ON public.doctor_patient;
CREATE TRIGGER trg_guard_doctor_patient_update
  BEFORE UPDATE ON public.doctor_patient
  FOR EACH ROW
  EXECUTE FUNCTION app_private.guard_doctor_patient_update();

DROP POLICY IF EXISTS "doctor_patient_select_scoped" ON public.doctor_patient;
CREATE POLICY "doctor_patient_select_scoped"
  ON public.doctor_patient
  FOR SELECT
  TO authenticated
  USING (
    (
      (SELECT public.is_system_admin())
      OR (
        EXISTS (
          SELECT 1
          FROM public.doctors d
          WHERE d.id = doctor_patient.doctor_id
            AND d.user_id = (SELECT auth.uid())
        )
        AND (SELECT public.is_clinically_authorized_doctor_read_for_patient(doctor_patient.patient_id))
      )
      OR EXISTS (
        SELECT 1
        FROM public.patients p
        WHERE p.id = doctor_patient.patient_id
          AND p.user_id = (SELECT auth.uid())
      )
    )
    AND (
      NOT public.is_doctor()
      OR (SELECT public.is_system_admin())
      OR (SELECT public.is_clinically_authorized_doctor_read_for_patient(doctor_patient.patient_id))
    )
  );

DROP POLICY IF EXISTS "doctor_patient_insert_scoped" ON public.doctor_patient;
CREATE POLICY "doctor_patient_insert_scoped"
  ON public.doctor_patient
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (
      (SELECT public.is_system_admin())
      OR public.can_self_assign_care_team(doctor_id, patient_id)
    )
    AND (
      NOT public.is_doctor()
      OR (SELECT public.is_system_admin())
      OR (SELECT public.is_clinically_approved_doctor())
    )
  );

DROP POLICY IF EXISTS "doctor_patient_update_scoped" ON public.doctor_patient;
CREATE POLICY "doctor_patient_update_scoped"
  ON public.doctor_patient
  FOR UPDATE
  TO authenticated
  USING (
    (
      (SELECT public.is_system_admin())
      OR public.can_self_assign_care_team(doctor_id, patient_id)
    )
    AND (
      NOT public.is_doctor()
      OR (SELECT public.is_system_admin())
      OR (SELECT public.is_clinically_approved_doctor())
    )
  )
  WITH CHECK (
    (
      (SELECT public.is_system_admin())
      OR public.can_self_assign_care_team(doctor_id, patient_id)
    )
    AND (
      NOT public.is_doctor()
      OR (SELECT public.is_system_admin())
      OR (SELECT public.is_clinically_approved_doctor())
    )
  );

DROP POLICY IF EXISTS "doctor_patient_delete_scoped" ON public.doctor_patient;
CREATE POLICY "doctor_patient_delete_scoped"
  ON public.doctor_patient
  FOR DELETE
  TO authenticated
  USING (
    (SELECT public.is_system_admin())
    AND (
      NOT public.is_doctor()
      OR (SELECT public.is_system_admin())
      OR (SELECT public.is_clinically_approved_doctor())
    )
  );

-- ============================================================================
-- 4. Care-team SECURITY DEFINER RPCs: narrow grants and enforce official approval
-- ============================================================================
CREATE OR REPLACE FUNCTION public.add_to_care_team(
  p_doctor_id uuid,
  p_patient_id uuid,
  p_role text DEFAULT 'primary_doctor',
  p_notes text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $assign$
DECLARE
  v_assignment_id uuid;
  v_role text;
  v_pair_eligible boolean;
BEGIN
  IF p_doctor_id IS NULL OR p_patient_id IS NULL THEN
    RAISE EXCEPTION 'care_team_access_denied' USING ERRCODE = '42501';
  END IF;

  v_pair_eligible :=
    app_private.is_doctor_dispatch_approved(p_doctor_id)
    AND EXISTS (
      SELECT 1
      FROM public.doctors d
      JOIN public.patients p
        ON p.id = p_patient_id
       AND p.active IS TRUE
      WHERE d.id = p_doctor_id
        AND d.active IS TRUE
        AND d.care_country IS NOT NULL
        AND p.care_country = d.care_country
    );

  IF NOT (
    (COALESCE(auth.role(), '') = 'service_role' AND v_pair_eligible)
    OR public.can_self_assign_care_team(p_doctor_id, p_patient_id)
    OR (
      public.is_system_admin()
      AND COALESCE(public.mfa_admin_access(), false)
      AND v_pair_eligible
    )
  ) THEN
    RAISE EXCEPTION 'care_team_access_denied' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_catalog.nullif(pg_catalog.btrim(COALESCE(p_notes, '')), '');

  v_role := CASE COALESCE(p_role, 'primary')
    WHEN 'primary_doctor' THEN 'primary'
    WHEN 'primary' THEN 'primary'
    WHEN 'specialist' THEN 'specialist'
    WHEN 'consultant' THEN 'consultant'
    ELSE 'consultant'
  END;

  INSERT INTO public.patient_care_team (doctor_id, patient_id, role, assigned_date, active)
  VALUES (p_doctor_id, p_patient_id, v_role, CURRENT_DATE, true)
  ON CONFLICT (patient_id, doctor_id)
  DO UPDATE SET
    role = EXCLUDED.role,
    assigned_date = CURRENT_DATE,
    active = true,
    updated_at = pg_catalog.now()
  RETURNING id INTO v_assignment_id;

  RETURN v_assignment_id;
END;
$assign$;

-- Zero application client callers exist; revoke client EXECUTE completely
-- while retaining service_role access and in-function authorization guards.
REVOKE ALL ON FUNCTION public.add_to_care_team(uuid, uuid, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.add_to_care_team(uuid, uuid, text, text)
  TO service_role;

CREATE OR REPLACE FUNCTION public.remove_from_care_team(
  p_doctor_id uuid,
  p_patient_id uuid,
  p_role text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $remove$
DECLARE
  v_updated_count integer;
BEGIN
  IF NOT (
    COALESCE(auth.role(), '') = 'service_role'
    OR (
      COALESCE(public.is_system_admin(), false)
      AND COALESCE(public.mfa_admin_access(), false)
    )
    OR COALESCE(public.can_self_assign_care_team(p_doctor_id, p_patient_id), false)
  ) THEN
    RAISE EXCEPTION 'care_team_removal_access_denied' USING ERRCODE = '42501';
  END IF;

  IF p_role IS NULL THEN
    UPDATE public.patient_care_team
       SET active = false, updated_at = pg_catalog.now()
     WHERE doctor_id = p_doctor_id
       AND patient_id = p_patient_id;
  ELSE
    UPDATE public.patient_care_team
       SET active = false, updated_at = pg_catalog.now()
     WHERE doctor_id = p_doctor_id
       AND patient_id = p_patient_id
       AND role = p_role;
  END IF;

  GET DIAGNOSTICS v_updated_count = ROW_COUNT;
  RETURN v_updated_count > 0;
END;
$remove$;

REVOKE ALL ON FUNCTION public.remove_from_care_team(uuid, uuid, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_from_care_team(uuid, uuid, text)
  TO authenticated, service_role;

-- ============================================================================
-- 5. Close self-writable access roots feeding doctor_has_patient_access_by_id()
-- ============================================================================
CREATE OR REPLACE FUNCTION public.doctor_has_patient_access_by_id(p_patient_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_doctor_id uuid;
  v_doctor_country text;
  v_patient_user_id uuid;
  v_patient_country text;
BEGIN
  IF p_patient_id IS NULL OR NOT public.is_clinically_approved_doctor() THEN
    RETURN false;
  END IF;

  SELECT d.id, d.care_country
    INTO v_doctor_id, v_doctor_country
  FROM public.doctors d
  WHERE d.user_id = (SELECT auth.uid())
    AND d.active IS TRUE
  LIMIT 1;

  SELECT p.user_id, p.care_country
    INTO v_patient_user_id, v_patient_country
  FROM public.patients p
  WHERE p.id = p_patient_id
    AND p.active IS TRUE
  LIMIT 1;

  IF v_doctor_id IS NULL OR NOT FOUND THEN
    RETURN false;
  END IF;

  IF v_doctor_country IS NOT NULL
     AND v_patient_country IS NOT NULL
     AND v_doctor_country <> v_patient_country THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1 FROM public.patient_care_team pct
    WHERE pct.doctor_id = v_doctor_id
      AND pct.patient_id = p_patient_id
      AND pct.active IS TRUE
    UNION ALL
    SELECT 1 FROM public.doctor_patient dp
    WHERE dp.doctor_id = v_doctor_id
      AND dp.patient_id = p_patient_id
      AND dp.status = 'active'
      AND dp.ended_at IS NULL
    UNION ALL
    SELECT 1 FROM public.appointments a
    WHERE a.doctor_id = v_doctor_id
      AND a.patient_id = p_patient_id
      AND a.deleted_at IS NULL
      AND a.status::text <> 'cancelled'
    UNION ALL
    SELECT 1 FROM public.pharmacy_dispatch_requests r
    WHERE (r.assigned_doctor_id = v_doctor_id OR r.previous_doctor_id = v_doctor_id)
      AND r.status IN (
        'matched'::public.dispatch_request_status,
        'in_call'::public.dispatch_request_status,
        'transferring'::public.dispatch_request_status,
        'transferred'::public.dispatch_request_status,
        'completed'::public.dispatch_request_status
      )
      AND (
        r.patient_id = p_patient_id
        OR (
          r.patient_id IS NULL
          AND v_patient_user_id IS NOT NULL
          AND r.requested_by_user_id = v_patient_user_id
        )
      )
    UNION ALL
    SELECT 1 FROM public.patient_private_identities ppi
    WHERE ppi.doctor_id = v_doctor_id
      AND ppi.patient_id = p_patient_id
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.doctor_has_patient_access_by_id(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.doctor_has_patient_access_by_id(uuid)
  TO authenticated, service_role;

-- Prevent direct authenticated clients from forging assigned_doctor_id,
-- previous_doctor_id, or post-assignment status on pharmacy_dispatch_requests INSERT.
CREATE OR REPLACE FUNCTION public.assign_dispatch_patient_id()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_patient_id uuid;
  v_country text;
BEGIN
  IF pg_catalog.current_setting('role', true) IN ('anon', 'authenticated') THEN
    IF NEW.assigned_doctor_id IS NOT NULL OR NEW.previous_doctor_id IS NOT NULL THEN
      RAISE EXCEPTION 'dispatch_doctor_assignment_forbidden' USING ERRCODE = '42501';
    END IF;
    IF NEW.status IS NOT NULL
       AND NEW.status::text NOT IN ('pending_payment', 'searching') THEN
      RAISE EXCEPTION 'dispatch_initial_status_invalid' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NEW.requested_by_user_id IS NOT NULL
    AND COALESCE(auth.jwt() ->> 'role', '') <> 'service_role'
    AND (
      auth.uid() IS NULL
      OR auth.uid() IS DISTINCT FROM NEW.requested_by_user_id
    )
  THEN
    RAISE EXCEPTION 'dispatch_request_identity_denied' USING ERRCODE = '42501';
  END IF;

  IF NEW.requested_by_user_id IS NOT NULL THEN
    SELECT p.id, p.care_country
      INTO v_patient_id, v_country
    FROM public.patients p
    WHERE p.user_id = NEW.requested_by_user_id
      AND p.active IS TRUE
    LIMIT 1;

    IF v_patient_id IS NULL OR v_country IS NULL THEN
      RAISE EXCEPTION 'care_country_or_patient_profile_required' USING ERRCODE = '42501';
    END IF;
    IF NEW.care_country IS NOT NULL AND NEW.care_country IS DISTINCT FROM v_country THEN
      RAISE EXCEPTION 'care_country_dispatch_mismatch' USING ERRCODE = '42501';
    END IF;
    NEW.care_country := v_country;
    NEW.patient_id := v_patient_id;
  ELSE
    IF NEW.care_country NOT IN ('AR', 'BR') OR NEW.care_country IS NULL THEN
      RAISE EXCEPTION 'care_country_required' USING ERRCODE = '42501';
    END IF;

    INSERT INTO public.patients (user_id, dni, cpf, care_country, active, timezone)
    VALUES (
      NULL, NULL, NULL, NEW.care_country, TRUE,
      CASE WHEN NEW.care_country = 'BR'
        THEN 'America/Sao_Paulo'
        ELSE 'America/Argentina/Buenos_Aires' END
    )
    RETURNING id INTO v_patient_id;

    NEW.patient_id := v_patient_id;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.assign_dispatch_patient_id()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.assign_dispatch_patient_id()
  TO service_role;

DROP POLICY IF EXISTS "pharmacy_dispatch_requests_insert_kiosk_or_owner"
  ON public.pharmacy_dispatch_requests;
CREATE POLICY "pharmacy_dispatch_requests_insert_kiosk_or_owner"
  ON public.pharmacy_dispatch_requests
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND requested_by_user_id = (SELECT auth.uid())
    AND assigned_doctor_id IS NULL
    AND previous_doctor_id IS NULL
    AND status IN (
      'pending_payment'::public.dispatch_request_status,
      'searching'::public.dispatch_request_status
    )
    AND (
      NOT public.is_doctor()
      OR (SELECT public.is_system_admin())
      OR (SELECT public.is_clinically_approved_doctor())
    )
  );

-- Prevent direct authenticated draft prescription inserts from bypassing
-- doctor_patient authorization via trg_prescriptions_ensure_doctor_patient.
CREATE OR REPLACE FUNCTION app_private.guard_prescriptions_participants_immutable()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $guard$
BEGIN
  IF current_user IN ('postgres', 'service_role')
     AND pg_catalog.current_setting('role', true) NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;

  IF NEW.patient_id IS DISTINCT FROM OLD.patient_id
     OR NEW.doctor_id IS DISTINCT FROM OLD.doctor_id THEN
    RAISE EXCEPTION 'prescription_participants_immutable' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$guard$;

REVOKE ALL ON FUNCTION app_private.guard_prescriptions_participants_immutable()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.guard_prescriptions_participants_immutable()
  TO service_role;

DROP TRIGGER IF EXISTS trg_guard_prescriptions_participants_immutable ON public.prescriptions;
CREATE TRIGGER trg_guard_prescriptions_participants_immutable
  BEFORE UPDATE ON public.prescriptions
  FOR EACH ROW
  EXECUTE FUNCTION app_private.guard_prescriptions_participants_immutable();

DROP POLICY IF EXISTS "prescriptions_require_patient_access_insert" ON public.prescriptions;
CREATE POLICY "prescriptions_require_patient_access_insert"
  ON public.prescriptions
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (
      (SELECT public.is_system_admin())
      OR (
        (SELECT public.is_clinically_approved_doctor())
        AND public.doctor_has_patient_access_by_id(patient_id)
      )
    )
    AND (
      NOT public.is_doctor()
      OR (SELECT public.is_system_admin())
      OR (SELECT public.is_clinically_approved_doctor())
    )
  );

DROP POLICY IF EXISTS "prescriptions_require_patient_access_update" ON public.prescriptions;
CREATE POLICY "prescriptions_require_patient_access_update"
  ON public.prescriptions
  AS RESTRICTIVE
  FOR UPDATE
  TO authenticated
  USING (
    (
      (SELECT public.is_system_admin())
      OR (
        (SELECT public.is_clinically_approved_doctor())
        AND public.doctor_has_patient_access_by_id(patient_id)
      )
    )
    AND (
      NOT public.is_doctor()
      OR (SELECT public.is_system_admin())
      OR (SELECT public.is_clinically_approved_doctor())
    )
  )
  WITH CHECK (
    (
      (SELECT public.is_system_admin())
      OR (
        (SELECT public.is_clinically_approved_doctor())
        AND public.doctor_has_patient_access_by_id(patient_id)
      )
    )
    AND (
      NOT public.is_doctor()
      OR (SELECT public.is_system_admin())
      OR (SELECT public.is_clinically_approved_doctor())
    )
  );

-- ============================================================================
-- 6. public.medical_records: explicit UPDATE WITH CHECK + freeze patient_id
-- ============================================================================
CREATE OR REPLACE FUNCTION app_private.medical_record_matches_owner_and_patient(
  p_record_id uuid,
  p_patient_id uuid,
  p_doctor_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $fn$
  SELECT EXISTS (
    SELECT 1
    FROM public.medical_records mr
    JOIN public.doctors d ON d.id = mr.doctor_id
    WHERE mr.id = p_record_id
      AND mr.patient_id IS NOT DISTINCT FROM p_patient_id
      AND mr.doctor_id IS NOT DISTINCT FROM p_doctor_id
      AND d.user_id = (SELECT auth.uid())
  );
$fn$;

REVOKE ALL ON FUNCTION app_private.medical_record_matches_owner_and_patient(uuid, uuid, uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app_private.medical_record_matches_owner_and_patient(uuid, uuid, uuid)
  TO authenticated, service_role;

CREATE OR REPLACE FUNCTION app_private.guard_medical_records_participants_immutable()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $guard$
BEGIN
  IF current_user IN ('postgres', 'service_role')
     AND pg_catalog.current_setting('role', true) NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;

  IF NEW.patient_id IS DISTINCT FROM OLD.patient_id THEN
    RAISE EXCEPTION 'medical_record_patient_immutable' USING ERRCODE = '42501';
  END IF;

  IF NEW.doctor_id IS DISTINCT FROM OLD.doctor_id
     AND NOT public.is_system_admin() THEN
    RAISE EXCEPTION 'medical_record_doctor_immutable' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$guard$;

REVOKE ALL ON FUNCTION app_private.guard_medical_records_participants_immutable()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.guard_medical_records_participants_immutable()
  TO service_role;

DROP TRIGGER IF EXISTS trg_guard_medical_records_participants_immutable ON public.medical_records;
CREATE TRIGGER trg_guard_medical_records_participants_immutable
  BEFORE UPDATE ON public.medical_records
  FOR EACH ROW
  EXECUTE FUNCTION app_private.guard_medical_records_participants_immutable();

ALTER POLICY "medical_records_update_authorized" ON public.medical_records
  TO authenticated
  USING (
    (
      EXISTS (
        SELECT 1
        FROM public.doctors d
        WHERE d.id = medical_records.doctor_id
          AND d.user_id = (SELECT auth.uid())
          AND (SELECT public.is_clinically_approved_doctor())
      )
      OR (SELECT public.is_system_admin())
    )
    AND (
      NOT public.is_doctor()
      OR (SELECT public.is_system_admin())
      OR (SELECT public.is_clinically_approved_doctor())
    )
  )
  WITH CHECK (
    (
      (
        EXISTS (
          SELECT 1
          FROM public.doctors d
          WHERE d.id = medical_records.doctor_id
            AND d.user_id = (SELECT auth.uid())
            AND (SELECT public.is_clinically_approved_doctor())
        )
        AND public.doctor_has_patient_access_by_id(medical_records.patient_id)
        AND app_private.medical_record_matches_owner_and_patient(
          medical_records.id,
          medical_records.patient_id,
          medical_records.doctor_id
        )
      )
      OR (SELECT public.is_system_admin())
    )
    AND (
      NOT public.is_doctor()
      OR (SELECT public.is_system_admin())
      OR (SELECT public.is_clinically_approved_doctor())
    )
  );

ALTER POLICY "medical_records_soft_delete" ON public.medical_records
  TO authenticated
  USING (
    (deleted_at IS NULL)
    AND (
      EXISTS (
        SELECT 1
        FROM public.doctors d
        WHERE d.id = medical_records.doctor_id
          AND d.user_id = (SELECT auth.uid())
          AND (SELECT public.is_clinically_approved_doctor())
      )
      OR (SELECT public.is_system_admin())
    )
    AND (
      NOT public.is_doctor()
      OR (SELECT public.is_system_admin())
      OR (SELECT public.is_clinically_approved_doctor())
    )
  )
  WITH CHECK (
    (deleted_at IS NOT NULL)
    AND (
      (
        EXISTS (
          SELECT 1
          FROM public.doctors d
          WHERE d.id = medical_records.doctor_id
            AND d.user_id = (SELECT auth.uid())
            AND (SELECT public.is_clinically_approved_doctor())
        )
        AND app_private.medical_record_matches_owner_and_patient(
          medical_records.id,
          medical_records.patient_id,
          medical_records.doctor_id
        )
      )
      OR (SELECT public.is_system_admin())
    )
    AND (
      NOT public.is_doctor()
      OR (SELECT public.is_system_admin())
      OR (SELECT public.is_clinically_approved_doctor())
    )
  );

ALTER POLICY "medical_records_select_scoped" ON public.medical_records
  TO authenticated
  USING (
    (deleted_at IS NULL)
    AND (
      EXISTS (
        SELECT 1 FROM public.doctors d
        WHERE d.id = medical_records.doctor_id
          AND d.user_id = (SELECT auth.uid())
          AND (SELECT public.is_clinically_authorized_doctor_read_for_patient(medical_records.patient_id))
      )
      OR EXISTS (
        SELECT 1 FROM public.patient_care_team pct
        JOIN public.doctors d ON d.id = pct.doctor_id
        WHERE pct.patient_id = medical_records.patient_id
          AND pct.active IS TRUE
          AND d.user_id = (SELECT auth.uid())
          AND (SELECT public.is_clinically_authorized_doctor_read_for_patient(medical_records.patient_id))
      )
      OR EXISTS (
        SELECT 1 FROM public.patients p
        WHERE p.id = medical_records.patient_id
          AND p.user_id = (SELECT auth.uid())
      )
      OR public.doctor_has_patient_access_by_id(medical_records.patient_id)
      OR public.has_clinical_legacy_patient_read_grant(medical_records.patient_id)
      OR (SELECT public.is_system_admin())
    )
    AND (
      NOT public.is_doctor()
      OR (SELECT public.is_system_admin())
      OR (SELECT public.is_clinically_authorized_doctor_read_for_patient(medical_records.patient_id))
    )
  );

NOTIFY pgrst, 'reload schema';

COMMIT;
