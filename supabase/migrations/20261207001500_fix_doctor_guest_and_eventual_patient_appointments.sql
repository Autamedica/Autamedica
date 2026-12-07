-- Fix Defeito Novo 9 (P1): Allow clinically approved doctors to create
-- appointments for express guests (patient_id IS NULL) and eventual/pharmacy
-- patients (patients.user_id IS NULL) while preserving strict country isolation
-- and clinical approval gates.
--
-- Root causes fixed:
--   1. app_private.guard_clinical_care_country() called assert_care_country_pair()
--      unconditionally on public.appointments, rejecting patient_id IS NULL with
--      42501 care_country_mismatch_or_unset.
--   2. appointments_insert_authorized evaluated doctor_has_patient_access(p.user_id),
--      returning FALSE whenever an eventual/pharmacy patient has user_id IS NULL,
--      and did not scope doctor inserts to doctor_id = get_my_doctor_id().

BEGIN;

CREATE OR REPLACE FUNCTION app_private.guard_clinical_care_country()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_country text;
  v_new jsonb := to_jsonb(NEW);
  v_old jsonb;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    v_old := to_jsonb(OLD);
    -- Preserve historical reads, cancellations, delivery/audit updates and metadata.
    -- Check reassignment, rescheduling, starting/resuming care and document issuance.
    IF NEW.patient_id IS NOT DISTINCT FROM OLD.patient_id
       AND NEW.doctor_id IS NOT DISTINCT FROM OLD.doctor_id
       AND v_new->>'country_code' IS NOT DISTINCT FROM v_old->>'country_code' THEN
      IF TG_TABLE_NAME = 'appointments' THEN
        IF NEW.start_time IS NOT DISTINCT FROM OLD.start_time
           AND NEW.end_time IS NOT DISTINCT FROM OLD.end_time
           AND NOT (NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('confirmed', 'in_progress'))
        THEN
          RETURN NEW;
        END IF;
      ELSIF TG_TABLE_NAME = 'calls' THEN
        IF v_new->>'status' IS NOT DISTINCT FROM v_old->>'status'
           OR v_new->>'status' IN ('ended', 'declined', 'canceled')
        THEN
          RETURN NEW;
        END IF;
      ELSIF TG_TABLE_NAME = 'patient_care_team' THEN
        IF NOT (NEW.active IS TRUE AND OLD.active IS DISTINCT FROM true) THEN
          RETURN NEW;
        END IF;
      ELSIF v_new->>'status' IS NOT DISTINCT FROM v_old->>'status'
         OR v_new->>'status' IN ('cancelled', 'revoked', 'expired') THEN
        RETURN NEW;
      END IF;
    END IF;
  END IF;

  -- Doctor-scheduled express guest appointments have no patient row yet.
  -- Still require an active doctor with an explicit care_country configured.
  IF TG_TABLE_NAME = 'appointments' AND NEW.patient_id IS NULL THEN
    SELECT d.care_country
      INTO v_country
    FROM public.doctors d
    WHERE d.id = NEW.doctor_id
      AND d.active IS TRUE;
    IF v_country IS NULL THEN
      RAISE EXCEPTION 'care_country_mismatch_or_unset' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  v_country := app_private.assert_care_country_pair(NEW.patient_id, NEW.doctor_id);
  IF TG_TABLE_NAME IN ('prescriptions', 'medical_certificates')
     AND v_new->>'country_code' IS DISTINCT FROM v_country THEN
    RAISE EXCEPTION 'care_country_document_mismatch' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION app_private.guard_clinical_care_country()
  FROM PUBLIC, anon, authenticated, service_role;

DROP POLICY IF EXISTS "appointments_insert_authorized" ON public.appointments;
CREATE POLICY "appointments_insert_authorized" ON public.appointments
  FOR INSERT
  TO authenticated
  WITH CHECK (
    ((NOT public.is_doctor()) OR public.is_clinically_approved_doctor())
    AND (
      (public.is_patient() AND patient_id = public.get_my_patient_id())
      OR (
        public.is_clinically_approved_doctor()
        AND doctor_id = public.get_my_doctor_id()
        AND (
          patient_id IS NULL
          OR public.doctor_has_patient_access_by_id(patient_id)
        )
      )
      OR public.is_system_admin()
    )
  );

COMMENT ON POLICY "appointments_insert_authorized" ON public.appointments
  IS 'Allows authenticated patients to book for themselves and clinically approved doctors to schedule for express guests (patient_id IS NULL) or authorized registered/eventual patients on their own schedule.';

COMMIT;
