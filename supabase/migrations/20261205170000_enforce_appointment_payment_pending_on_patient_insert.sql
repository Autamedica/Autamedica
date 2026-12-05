-- Enforce server-authoritative initial appointment status for direct
-- authenticated patient inserts into public.appointments.
-- Prevents bypassing payment_pending for paid doctors or treating an
-- unconfigured (NULL) consultation_fee as free.
-- Preserves doctor-created appointments, system admins, and service_role flows.

BEGIN;

CREATE OR REPLACE FUNCTION public.enforce_patient_appointment_payment_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $guard$
DECLARE
  v_caller_doctor_id uuid;
  v_fee numeric;
  v_doctor_active boolean;
BEGIN
  -- Scoped strictly to direct authenticated Data API writes.
  -- Migrations (postgres) and trusted backend gateways (service_role) are unaffected.
  IF COALESCE(pg_catalog.current_setting('role', true), '') <> 'authenticated'
     AND COALESCE(auth.role(), '') <> 'authenticated'
  THEN
    RETURN NEW;
  END IF;

  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'appointment_user_identity_required'
      USING ERRCODE = '42501';
  END IF;

  IF public.is_system_admin() THEN
    RETURN NEW;
  END IF;

  -- Active doctors creating appointments on their own schedule are unaffected.
  SELECT d.id
    INTO v_caller_doctor_id
  FROM public.doctors d
  WHERE d.user_id = auth.uid()
    AND d.active IS TRUE
  LIMIT 1;

  IF v_caller_doctor_id IS NOT NULL AND NEW.doctor_id = v_caller_doctor_id THEN
    RETURN NEW;
  END IF;

  IF NEW.doctor_id IS NULL THEN
    RAISE EXCEPTION 'appointment_doctor_required'
      USING ERRCODE = '42501';
  END IF;

  SELECT d.consultation_fee, d.active
    INTO v_fee, v_doctor_active
  FROM public.doctors d
  WHERE d.id = NEW.doctor_id;

  IF NOT FOUND OR v_doctor_active IS NOT TRUE THEN
    RAISE EXCEPTION 'appointment_doctor_unavailable'
      USING ERRCODE = '42501';
  END IF;

  -- Fail closed: an unconfigured or negative fee is never treated as a free booking.
  IF v_fee IS NULL OR v_fee < 0 THEN
    RAISE EXCEPTION 'doctor_consultation_fee_unconfigured'
      USING ERRCODE = '42501';
  END IF;

  IF v_fee > 0 THEN
    IF NEW.status IS DISTINCT FROM 'payment_pending' THEN
      RAISE EXCEPTION 'appointment_payment_required_for_paid_doctor'
        USING ERRCODE = '42501';
    END IF;
  ELSE
    -- Explicit zero-fee doctor: patient may only create 'scheduled' (never 'confirmed' or terminal states).
    IF NEW.status IS DISTINCT FROM 'scheduled' THEN
      RAISE EXCEPTION 'appointment_patient_initial_status_not_allowed'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$guard$;

REVOKE ALL ON FUNCTION public.enforce_patient_appointment_payment_status()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enforce_patient_appointment_payment_status()
  TO service_role;

DROP TRIGGER IF EXISTS a_enforce_patient_appointment_payment_status ON public.appointments;
CREATE TRIGGER a_enforce_patient_appointment_payment_status
  BEFORE INSERT ON public.appointments
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_patient_appointment_payment_status();

DO $verify$
DECLARE
  v_oid oid := to_regprocedure('public.enforce_patient_appointment_payment_status()');
BEGIN
  IF v_oid IS NULL THEN
    RAISE EXCEPTION 'Patient appointment payment status guard function missing';
  END IF;
  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = v_oid) THEN
    RAISE EXCEPTION 'Patient appointment payment status guard must be SECURITY DEFINER';
  END IF;
  IF has_function_privilege('anon', v_oid, 'EXECUTE')
     OR has_function_privilege('authenticated', v_oid, 'EXECUTE')
     OR NOT has_function_privilege('service_role', v_oid, 'EXECUTE')
  THEN
    RAISE EXCEPTION 'Patient appointment payment status guard ACL must be service_role only';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.appointments'::regclass
      AND tgname = 'a_enforce_patient_appointment_payment_status'
      AND NOT tgisinternal
      AND tgenabled <> 'D'
  ) THEN
    RAISE EXCEPTION 'Patient appointment payment status guard trigger missing or disabled';
  END IF;
END;
$verify$;

COMMIT;
