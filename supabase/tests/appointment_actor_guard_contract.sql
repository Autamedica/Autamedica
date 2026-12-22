-- Contract check after the complete disposable schema replay.
DO $contract$
DECLARE v_oid oid := to_regprocedure('public.enforce_appointment_participant_updates()');
DECLARE v_definition text;
BEGIN
  IF v_oid IS NULL THEN RAISE EXCEPTION 'Appointment actor function absent'; END IF;
  SELECT pg_get_functiondef(v_oid) INTO v_definition;
  IF (SELECT prosecdef FROM pg_proc WHERE oid=v_oid)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.appointments'::regclass) THEN
    RAISE EXCEPTION 'Actor guard requires SECURITY INVOKER and appointment RLS';
  END IF;
  IF position('NEW.doctor_id IS DISTINCT FROM OLD.doctor_id' IN v_definition)=0
    OR position('NEW.patient_id IS DISTINCT FROM OLD.patient_id' IN v_definition)=0
    OR position('NEW.start_time IS DISTINCT FROM OLD.start_time' IN v_definition)=0
    OR position('public.get_my_doctor_id()' IN v_definition)=0
    OR position('public.get_my_patient_id()' IN v_definition)=0
    OR position('appointment_patient_transition_not_allowed' IN v_definition)=0
  THEN RAISE EXCEPTION 'Actor authorization or immutability guard absent'; END IF;
  IF NOT EXISTS(
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='public.appointments'::regclass
      AND tgname='trg_appointment_actor_guard'
      AND tgfoid=v_oid AND tgtype=19 -- ROW | BEFORE | UPDATE
      AND NOT tgisinternal AND tgenabled IN ('O','A')
  ) THEN RAISE EXCEPTION 'Actor guard trigger absent/inactive'; END IF;

  -- update_call_status accepts either participant. The old definer trigger
  -- completed clinical appointments on hangup and was removed in 20260416235904.
  IF EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='public.calls'::regclass AND tgenabled IN ('O','A')
      AND tgfoid=to_regprocedure('public.sync_call_to_appointment()')
  ) THEN RAISE EXCEPTION 'Review actor authorization before restoring call-driven completion'; END IF;
END $contract$;

-- Server-side evidence the payment-exemption provenance guard is present.
DO $provenance$
DECLARE v_oid oid := to_regprocedure('public.enforce_appointment_metadata_immutable()');
DECLARE v_def text;
BEGIN
  IF v_oid IS NULL THEN RAISE EXCEPTION 'Appointment metadata guard missing'; END IF;
  SELECT pg_get_functiondef(v_oid) INTO v_def;
  IF EXISTS(SELECT 1 FROM pg_proc WHERE oid=v_oid AND prosecdef)
   OR position('NEW.created_by IS DISTINCT FROM OLD.created_by' IN v_def)=0
   OR position('NEW.created_by IS DISTINCT FROM auth.uid()' IN v_def)=0
  THEN RAISE EXCEPTION 'Appointment payment provenance validation absent'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='public.appointments'::regclass
      AND tgname='trg_appointment_metadata_immutable'
      AND (tgtype & 4) <> 0 AND (tgtype & 16) <> 0
      AND tgenabled <> 'D'
  ) THEN RAISE EXCEPTION 'Appointment metadata INSERT/UPDATE trigger missing'; END IF;
END $provenance$;
