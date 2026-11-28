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

ALTER TABLE public.diagnostic_studies ADD COLUMN IF NOT EXISTS memed_item_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS diagnostic_studies_memed_order_item_unique
  ON public.diagnostic_studies (medical_order_id, memed_item_key)
  WHERE memed_item_key IS NOT NULL;
