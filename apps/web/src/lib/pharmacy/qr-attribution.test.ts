import { describe, expect, it } from 'vitest';
import { parsePharmacyQrAttribution } from './qr-attribution';

describe('parsePharmacyQrAttribution', () => {
  it('normalizes partner code and preserves an opaque 256-bit QR token', () => {
    const token = 'a'.repeat(64);
    const params = new URL(`https://www.autamedica.com/farmacia/solicitar?careCountry=BR&ref=jordan&qr=${token}`).searchParams;
    expect(parsePharmacyQrAttribution(params)).toEqual({ referralCode: 'JORDAN', qrToken: token });
  });

  it('preserves malformed QR credentials so the server rejects them instead of treating them as direct access', () => {
    const params = new URL('https://www.autamedica.com/farmacia/solicitar?ref=JORDAN&qr=bad%20source').searchParams;
    expect(parsePharmacyQrAttribution(params)).toEqual({ referralCode: 'JORDAN', qrToken: 'bad source' });
  });

  it('passes legacy human-readable source labels to the API for rejection', () => {
    const params = new URL('https://www.autamedica.com/farmacia/solicitar?ref=%3Cscript%3E&qr_source=POINT_01').searchParams;
    expect(parsePharmacyQrAttribution(params)).toEqual({ referralCode: null, qrToken: 'POINT_01' });
  });
});
