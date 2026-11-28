ALTER TABLE public.medical_certificates
  ADD COLUMN IF NOT EXISTS memed_prescription_id TEXT,
  ADD COLUMN IF NOT EXISTS memed_issuance_status TEXT,
  ADD COLUMN IF NOT EXISTS memed_provider_reported_signed BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS memed_delivery_eligible BOOLEAN NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS medical_certificates_memed_prescription_id_unique
  ON public.medical_certificates (memed_prescription_id)
  WHERE memed_prescription_id IS NOT NULL;

ALTER TABLE public.medical_certificates
  DROP CONSTRAINT IF EXISTS medical_certificates_memed_issuance_status_check;
ALTER TABLE public.medical_certificates
  ADD CONSTRAINT medical_certificates_memed_issuance_status_check
  CHECK (memed_issuance_status IS NULL OR memed_issuance_status IN (
    'recorded_pending_signature_and_delivery', 'provider_signed', 'patient_delivery_enabled'
  ));

ALTER TABLE public.medical_orders
  ADD COLUMN IF NOT EXISTS memed_prescription_id TEXT,
  ADD COLUMN IF NOT EXISTS memed_issuance_status TEXT,
  ADD COLUMN IF NOT EXISTS memed_provider_reported_signed BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS memed_delivery_eligible BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS memed_digital_link_url TEXT,
  ADD COLUMN IF NOT EXISTS memed_unlock_code TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS medical_orders_memed_prescription_id_unique
  ON public.medical_orders (memed_prescription_id)
  WHERE memed_prescription_id IS NOT NULL;

ALTER TABLE public.medical_orders
  DROP CONSTRAINT IF EXISTS medical_orders_memed_issuance_status_check;
ALTER TABLE public.medical_orders
  ADD CONSTRAINT medical_orders_memed_issuance_status_check
  CHECK (memed_issuance_status IS NULL OR memed_issuance_status IN (
    'recorded_pending_signature_and_delivery', 'provider_signed', 'patient_delivery_enabled'
  ));

-- Some production projects predate the diagnostic_studies migration. Keep this
-- provider reconciliation migration deployable there by creating the same
-- patient-facing study table when absent.
CREATE TABLE IF NOT EXISTS public.diagnostic_studies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id UUID NOT NULL REFERENCES public.doctors(id) ON DELETE RESTRICT,
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  appointment_id UUID REFERENCES public.appointments(id) ON DELETE SET NULL,
  medical_order_id UUID REFERENCES public.medical_orders(id) ON DELETE SET NULL,
  study_type TEXT NOT NULL DEFAULT 'other',
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested', 'pending', 'performed', 'available', 'cancelled')),
  diagnosis TEXT,
  notes TEXT,
  result_summary TEXT,
  result_storage_path TEXT,
  cuir TEXT UNIQUE,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  performed_at TIMESTAMPTZ,
  available_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_diagnostic_studies_patient_created
  ON public.diagnostic_studies(patient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_diagnostic_studies_doctor_created
  ON public.diagnostic_studies(doctor_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_diagnostic_studies_order
  ON public.diagnostic_studies(medical_order_id);

ALTER TABLE public.diagnostic_studies ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Patients can view their own diagnostic studies" ON public.diagnostic_studies;
CREATE POLICY "Patients can view their own diagnostic studies"
  ON public.diagnostic_studies FOR SELECT
  USING (patient_id IN (SELECT id FROM public.patients WHERE user_id = auth.uid()));

DROP POLICY IF EXISTS "Doctors can view their diagnostic studies" ON public.diagnostic_studies;
CREATE POLICY "Doctors can view their diagnostic studies"
  ON public.diagnostic_studies FOR SELECT
  USING (doctor_id IN (SELECT id FROM public.doctors WHERE user_id = auth.uid()));

DROP POLICY IF EXISTS "Doctors can create their diagnostic studies" ON public.diagnostic_studies;
CREATE POLICY "Doctors can create their diagnostic studies"
  ON public.diagnostic_studies FOR INSERT
  WITH CHECK (doctor_id IN (SELECT id FROM public.doctors WHERE user_id = auth.uid()));

DROP POLICY IF EXISTS "Doctors can update their diagnostic studies" ON public.diagnostic_studies;
CREATE POLICY "Doctors can update their diagnostic studies"
  ON public.diagnostic_studies FOR UPDATE
  USING (doctor_id IN (SELECT id FROM public.doctors WHERE user_id = auth.uid()))
  WITH CHECK (doctor_id IN (SELECT id FROM public.doctors WHERE user_id = auth.uid()));

ALTER TABLE public.diagnostic_studies ADD COLUMN IF NOT EXISTS memed_item_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS diagnostic_studies_memed_order_item_unique
  ON public.diagnostic_studies (medical_order_id, memed_item_key)
  WHERE memed_item_key IS NOT NULL;
