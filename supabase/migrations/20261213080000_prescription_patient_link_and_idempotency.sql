-- Issue #1065: Enforce doctor-patient link and idempotency on prescriptions
-- 1) Add idempotency_key column + length check + per-doctor unique partial index on public.prescriptions.
-- 2) Auto-create/reactivate active public.doctor_patient links on prescription insert and backfill non-cancelled gaps.
-- 3) Guard legacy medical_records rows with type = 'prescription' against NULL patient_id.

BEGIN;

ALTER TABLE public.prescriptions
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_prescriptions_idempotency_key_len'
      AND conrelid = 'public.prescriptions'::regclass
  ) THEN
    ALTER TABLE public.prescriptions
      ADD CONSTRAINT chk_prescriptions_idempotency_key_len
      CHECK (
        idempotency_key IS NULL
        OR (length(trim(idempotency_key)) BETWEEN 8 AND 128)
      );
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS ux_prescriptions_doctor_idempotency_key
  ON public.prescriptions (doctor_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE OR REPLACE FUNCTION app_private.ensure_prescription_doctor_patient_link()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.doctor_id IS NOT NULL AND NEW.patient_id IS NOT NULL THEN
    INSERT INTO public.doctor_patient (doctor_id, patient_id, status, ended_at)
    VALUES (NEW.doctor_id, NEW.patient_id, 'active', NULL)
    ON CONFLICT (doctor_id, patient_id) DO UPDATE
      SET status = 'active',
          ended_at = NULL;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION app_private.ensure_prescription_doctor_patient_link() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.ensure_prescription_doctor_patient_link() TO service_role;

DROP TRIGGER IF EXISTS trg_prescriptions_ensure_doctor_patient ON public.prescriptions;
CREATE TRIGGER trg_prescriptions_ensure_doctor_patient
  AFTER INSERT ON public.prescriptions
  FOR EACH ROW
  EXECUTE FUNCTION app_private.ensure_prescription_doctor_patient_link();

CREATE OR REPLACE FUNCTION app_private.guard_medical_record_prescription_patient()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.type = 'prescription' AND NEW.patient_id IS NULL THEN
    RAISE EXCEPTION 'prescription_patient_required' USING ERRCODE = '23502';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION app_private.guard_medical_record_prescription_patient() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.guard_medical_record_prescription_patient() TO service_role;

DROP TRIGGER IF EXISTS trg_medical_records_require_prescription_patient ON public.medical_records;
DROP TRIGGER IF EXISTS aaa_medical_records_require_prescription_patient ON public.medical_records;
CREATE TRIGGER aaa_medical_records_require_prescription_patient
  BEFORE INSERT OR UPDATE ON public.medical_records
  FOR EACH ROW
  WHEN (NEW.type = 'prescription')
  EXECUTE FUNCTION app_private.guard_medical_record_prescription_patient();

-- Safe backfill: reactivate or establish missing active doctor_patient links
-- strictly from existing non-cancelled prescriptions whose doctor & patient still satisfy
-- active clinical status and matching non-NULL care_country (skipping legacy/inactive pairs
-- so trg_country_pair / assert_care_country_pair remain strictly enforced).
INSERT INTO public.doctor_patient (doctor_id, patient_id, status, ended_at)
SELECT DISTINCT p.doctor_id, p.patient_id, 'active', NULL::timestamptz
FROM public.prescriptions p
JOIN public.doctors d ON d.id = p.doctor_id
JOIN public.patients pt ON pt.id = p.patient_id
WHERE p.doctor_id IS NOT NULL
  AND p.patient_id IS NOT NULL
  AND p.status <> 'cancelled'
  AND d.active IS TRUE
  AND pt.active IS TRUE
  AND d.care_country IS NOT NULL
  AND pt.care_country = d.care_country
ON CONFLICT (doctor_id, patient_id) DO UPDATE
  SET status = 'active',
      ended_at = NULL
  WHERE public.doctor_patient.status <> 'active'
     OR public.doctor_patient.ended_at IS NOT NULL;

COMMIT;
