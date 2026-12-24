-- fix(billing): corregir honorario médico argentino a ARS 15.000
-- Actualiza la tarifa AR en pharmacy_dispatch_pricing_configs: consulta ARS 38.000 (3800000 minor),
-- honorario médico ARS 15.000 (1500000 minor), comisión/canal ARS 2.000 (200000 minor).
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
  'Corregir honorario médico AR a ARS 15.000 con consulta ARS 38.000 y canal ARS 2.000'
)
ON CONFLICT (country_code) DO UPDATE SET
  currency = EXCLUDED.currency,
  consultation_price_minor = EXCLUDED.consultation_price_minor,
  doctor_fee_minor = EXCLUDED.doctor_fee_minor,
  partner_commission_minor = EXCLUDED.partner_commission_minor,
  require_payment_before_dispatch = true,
  updated_at = now(),
  change_reason = EXCLUDED.change_reason;
