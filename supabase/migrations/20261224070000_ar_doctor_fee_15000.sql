-- fix(billing): corregir honorario médico argentino a ARS 15.000
-- Solo actualiza honorario médico y comisión/fee en conflicto; preserva consulta y canal existentes para no romper price_minor/guard_dispatch_payment_market.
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
  'Corregir honorario médico AR a ARS 15.000 manteniendo consulta ARS 38.000 y canal ARS 2.000'
)
ON CONFLICT (country_code) DO UPDATE SET
  doctor_fee_minor = EXCLUDED.doctor_fee_minor,
  partner_commission_minor = EXCLUDED.partner_commission_minor,
  require_payment_before_dispatch = true,
  updated_at = now(),
  change_reason = EXCLUDED.change_reason;
