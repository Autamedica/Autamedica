-- #598. RLS selects the row. Authorize changes against its original participants.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '20s';

CREATE OR REPLACE FUNCTION public.enforce_appointment_participant_updates()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $guard$
DECLARE
  rescheduling boolean := NEW.start_time IS DISTINCT FROM OLD.start_time
                       OR NEW.end_time IS DISTINCT FROM OLD.end_time
                       OR NEW.duration_minutes IS DISTINCT FROM OLD.duration_minutes;
BEGIN
  -- Keep service writes and database-owned jobs, including the payment RPCs.
  -- SET ROLE survives SECURITY DEFINER, so a client cannot gain this exemption
  -- through a function owned by postgres.
  IF current_user IN ('postgres', 'service_role')
     AND current_setting('role') NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;
  IF current_user <> 'authenticated' OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'appointment_user_identity_required' USING ERRCODE = '42501';
  END IF;
  IF public.is_system_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.doctor_id IS DISTINCT FROM OLD.doctor_id
     OR NEW.patient_id IS DISTINCT FROM OLD.patient_id THEN
    RAISE EXCEPTION 'appointment_participants_immutable_for_direct_clients'
      USING ERRCODE = '42501';
  END IF;

  -- Leave notes, meeting URLs and other unrelated edits to their existing guards.
  IF NOT rescheduling AND NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  IF OLD.patient_id = public.get_my_patient_id() THEN
    IF OLD.status IN ('payment_pending', 'scheduled', 'confirmed') THEN
      IF NOT rescheduling AND NEW.status = 'cancelled' THEN
        RETURN NEW;
      END IF;
      -- Patient PATCH and Android rescheduleAppointment keep the same doctor
      -- and status. A time change cannot double as a clinical transition.
      IF NEW.status = OLD.status AND OLD.doctor_id IS NOT NULL
         AND (NEW.start_time IS DISTINCT FROM OLD.start_time
              OR NEW.duration_minutes IS DISTINCT FROM OLD.duration_minutes)
         AND isfinite(NEW.start_time) AND NEW.start_time > statement_timestamp()
         AND isfinite(NEW.end_time) AND NEW.end_time > NEW.start_time
         AND (NEW.duration_minutes IS NOT DISTINCT FROM OLD.duration_minutes
              OR NEW.duration_minutes BETWEEN 5 AND 480)
         -- Android uses the recorded duration (45 min if absent). The web
         -- adapter defaults to 30 min when PATCH supplies only start_time.
         AND (NEW.end_time = NEW.start_time + make_interval(mins => coalesce(NEW.duration_minutes,45))
              OR (NEW.duration_minutes IS NOT DISTINCT FROM OLD.duration_minutes
                  AND NEW.end_time = NEW.start_time + interval '30 minutes')) THEN
        RETURN NEW;
      END IF;
    END IF;
    RAISE EXCEPTION 'appointment_patient_transition_not_allowed' USING ERRCODE = '42501';
  END IF;

  IF OLD.doctor_id = public.get_my_doctor_id() AND public.is_clinically_approved_doctor() THEN
    -- The Android agenda excludes pending payments. Doctor rescheduling and
    -- payment confirmation use the backend. SOAP completes only after start.
    IF NOT rescheduling AND (
      (OLD.status = 'scheduled' AND NEW.status IN ('confirmed', 'in_progress', 'cancelled', 'no_show'))
      OR (OLD.status = 'confirmed' AND NEW.status IN ('in_progress', 'cancelled', 'no_show'))
      OR (OLD.status = 'in_progress' AND NEW.status = 'completed')
    ) THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'appointment_doctor_transition_not_allowed' USING ERRCODE = '42501';
  END IF;

  RAISE EXCEPTION 'appointment_actor_not_authorized' USING ERRCODE = '42501';
END;
$guard$;

CREATE OR REPLACE TRIGGER trg_appointment_actor_guard
  BEFORE UPDATE ON public.appointments
  FOR EACH ROW EXECUTE FUNCTION public.enforce_appointment_participant_updates();

COMMIT;
