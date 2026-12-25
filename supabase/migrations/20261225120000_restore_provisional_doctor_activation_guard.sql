-- Ref #1052: Forward-fix restoring ONLY public.guard_provisional_doctor_activation()
-- and its BEFORE INSERT/UPDATE trigger on public.doctors from 20261120234500,
-- without overwriting public.handle_new_user() or public.ensure_role_specific_record()
-- (updated in 20261222010000_fix_doctor_signup_link_and_cfm_activation.sql for #1063).
-- Safe and idempotent on both clean CI replays and production qx.

BEGIN;

CREATE OR REPLACE FUNCTION public.guard_provisional_doctor_activation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $guard$
BEGIN
  -- Pending credentials cannot activate a clinical professional account.
  -- Do not retroactively mutate existing doctors in this migration.
  IF NEW.active IS TRUE
     AND pg_catalog.upper(pg_catalog.btrim(NEW.license_number))
         OPERATOR(pg_catalog.~) '^PENDING(-|$)'
  THEN
    NEW.active := false;
  END IF;

  -- End users must never approve themselves or edit authoritative license numbers.
  IF current_user IN ('anon', 'authenticated')
     AND TG_OP = 'UPDATE'
     AND (
       NEW.active IS DISTINCT FROM OLD.active
       OR NEW.license_number IS DISTINCT FROM OLD.license_number
     )
  THEN
    RAISE EXCEPTION 'Doctor activation and license verification require trusted provisioning'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$guard$;

DROP TRIGGER IF EXISTS guard_provisional_doctor_activation ON public.doctors;
CREATE TRIGGER guard_provisional_doctor_activation
BEFORE INSERT OR UPDATE OF active, license_number ON public.doctors
FOR EACH ROW EXECUTE FUNCTION public.guard_provisional_doctor_activation();

REVOKE ALL ON FUNCTION public.guard_provisional_doctor_activation()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guard_provisional_doctor_activation()
  TO service_role;

COMMIT;
