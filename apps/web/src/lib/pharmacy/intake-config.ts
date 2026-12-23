import type { SupabaseClient } from '@supabase/supabase-js';
import { getServerEnvOrDefault } from '@autamedica/shared';
import { CURRENCY_BY_COUNTRY, type CareCountryCode } from '@/i18n/patient-localization';
import { getOperationalPaymentSwitches } from '@/lib/payments/operational-switches';
import { hasSecureGuestPaymentSecret } from '@/lib/pharmacy/payments/guest-payment-access';
import { createAstroAdminClient } from '@/lib/supabase';

interface PharmacyTariff {
  currency: 'ARS' | 'BRL';
  consultation_price_minor: number;
  doctor_fee_minor: number;
  partner_commission_minor: number;
  require_payment_before_dispatch: boolean;
}

export type PharmacyPricing = Partial<Record<CareCountryCode, PharmacyTariff>>;

/** Mirror the existing dispatch checks for the dashboard and intake. Never
 * select another market's tariff when a country is unavailable. */
export function availablePharmacyCountries(
  pricing: PharmacyPricing,
  pharmacyPaymentsEnabled: boolean,
  prepaidCheckoutEnabled: boolean,
): CareCountryCode[] {
  if (!pharmacyPaymentsEnabled) return [];
  return (Object.keys(CURRENCY_BY_COUNTRY) as CareCountryCode[]).filter((country) => {
    const tariff = pricing[country];
    return tariff?.currency === CURRENCY_BY_COUNTRY[country] &&
      (!tariff.require_payment_before_dispatch || prepaidCheckoutEnabled);
  });
}

/** Server only. The dashboard receives just the list of available countries. */
export async function getPharmacyIntakeConfig(env?: Record<string, unknown>) {
  let pricingByCountry: PharmacyPricing = {};
  let pharmacyPaymentsEnabled = false;
  let jordanPaymentsEnabled = false;
  let prepaidCheckoutEnabled = false;
  try {
    const admin = createAstroAdminClient(env) as unknown as SupabaseClient;
    const [switches, { data }] = await Promise.all([
      getOperationalPaymentSwitches(admin).catch(() => null),
      admin.from('pharmacy_dispatch_pricing_configs')
        .select('country_code,currency,consultation_price_minor,doctor_fee_minor,partner_commission_minor,require_payment_before_dispatch')
        .returns<Array<PharmacyTariff & { country_code: string }>>(),
    ]);
    for (const row of data ?? []) {
      const country = row.country_code;
      if (country === 'AR' || country === 'BR') pricingByCountry[country] = row;
    }
    pharmacyPaymentsEnabled = switches?.pharmacy_express_payments_enabled === true;
    const secureCheckout = hasSecureGuestPaymentSecret(env);
    jordanPaymentsEnabled = pharmacyPaymentsEnabled && switches?.jordan_qr_payments_enabled === true && secureCheckout;
    prepaidCheckoutEnabled = switches?.global_pix_mp_payments_enabled === true && secureCheckout;
  } catch {
    // Recovery stays accessible when new requests cannot be offered.
  }

  // Playwright sets this flag on the Astro dev server only.
  if (import.meta.env.DEV && getServerEnvOrDefault('AUTAMEDICA_E2E_PHARMACY_DISPATCH', '') === 'true') {
    pharmacyPaymentsEnabled = true;
    pricingByCountry = {
      AR: { currency: 'ARS', consultation_price_minor: 1500000, doctor_fee_minor: 800000, partner_commission_minor: 200000, require_payment_before_dispatch: false },
      BR: { currency: 'BRL', consultation_price_minor: 7900, doctor_fee_minor: 4000, partner_commission_minor: 1000, require_payment_before_dispatch: false },
    };
  }
  return {
    pharmacyPaymentsEnabled,
    jordanPaymentsEnabled,
    pricingByCountry,
    availableCountries: availablePharmacyCountries(pricingByCountry, pharmacyPaymentsEnabled, prepaidCheckoutEnabled),
  };
}
