-- Align Argentina pharmacy dispatch doctor fee to ARS 15.000 (1500000 minor units).
-- Preserves patient consultation price (ARS 38.000) and channel commission (ARS 2.000).
-- Does not touch BR pricing or historical earnings/ledger rows.
BEGIN;

INSERT INTO public.pharmacy_dispatch_pricing_configs (
  country_code,
  currency,
  consultation_price_minor,
  doctor_fee_minor,
  partner_commission_minor,
  require_payment_before_dispatch,
  updated_at,
  change_reason
) VALUES (
  'AR',
  'ARS',
  3800000,
  1500000,
  200000,
  true,
  now(),
  'Correccion honorario medico AR a ARS 15.000; consulta paciente ARS 38.000 y canal ARS 2.000 sin cambios'
)
ON CONFLICT (country_code) DO UPDATE SET
  currency = EXCLUDED.currency,
  consultation_price_minor = EXCLUDED.consultation_price_minor,
  doctor_fee_minor = EXCLUDED.doctor_fee_minor,
  partner_commission_minor = EXCLUDED.partner_commission_minor,
  require_payment_before_dispatch = EXCLUDED.require_payment_before_dispatch,
  updated_at = now(),
  change_reason = EXCLUDED.change_reason
WHERE public.pharmacy_dispatch_pricing_configs.country_code = 'AR';

COMMIT;
