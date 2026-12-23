import { describe, expect, it, vi } from 'vitest';
import { availablePharmacyCountries, type PharmacyPricing } from './intake-config';

vi.mock('@/lib/supabase', () => ({ createAstroAdminClient: vi.fn() }));
vi.mock('@/lib/pharmacy/payments/guest-payment-access', () => ({ hasSecureGuestPaymentSecret: vi.fn() }));

const amounts = { consultation_price_minor: 100, doctor_fee_minor: 60, partner_commission_minor: 20 };
const pricing: PharmacyPricing = {
  AR: { ...amounts, currency: 'ARS', require_payment_before_dispatch: false },
  BR: { ...amounts, currency: 'BRL', require_payment_before_dispatch: true },
};

describe('Patient pharmacy availability (#1059)', () => {
  it('honors the existing switches for each tariff', () => {
    expect(availablePharmacyCountries(pricing, false, true)).toEqual([]);
    expect(availablePharmacyCountries(pricing, true, false)).toEqual(['AR']);
    expect(availablePharmacyCountries(pricing, true, true).sort()).toEqual(['AR', 'BR']);
  });

  it('never borrows a tariff or currency from the other country', () => {
    expect(availablePharmacyCountries({}, true, true)).toEqual([]);
    expect(availablePharmacyCountries({ AR: pricing.BR }, true, true)).toEqual([]);
    expect(availablePharmacyCountries({ BR: pricing.BR }, true, true)).toEqual(['BR']);
  });
});
