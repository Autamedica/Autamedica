import { describe, expect, it } from 'vitest'
import {
  buildAcrylicQrPrintDocument,
  buildPharmacyQrSolicitudUrl,
  escapeHtml,
  formatMinorAmount,
  maskSensitiveIdentifier,
  PAYOUT_COUNTRY_CONFIG,
} from './jordan-qr-helpers'
import { parsePharmacyQrAttribution } from '@/lib/pharmacy/qr-attribution'

const VALID_TOKEN = 'a'.repeat(64)

describe('jordan-qr-helpers', () => {
  it('builds canonical Jordan BR and AR QR URLs parsed cleanly by parsePharmacyQrAttribution', () => {
    const brUrl = buildPharmacyQrSolicitudUrl({
      token: VALID_TOKEN.toUpperCase(),
      careCountry: 'BR',
      partnerCode: 'jordan',
    })
    const parsedBr = new URL(brUrl)
    expect(parsedBr.origin + parsedBr.pathname).toBe('https://paciente.autamedica.com/farmacia/solicitar')
    expect(parsedBr.searchParams.get('careCountry')).toBe('BR')
    expect(parsePharmacyQrAttribution(parsedBr.searchParams)).toEqual({
      referralCode: 'JORDAN',
      qrToken: VALID_TOKEN,
    })

    const arDirectUrl = buildPharmacyQrSolicitudUrl({
      token: VALID_TOKEN,
      careCountry: 'AR',
      partnerCode: null,
    })
    const parsedAr = new URL(arDirectUrl)
    expect(parsedAr.searchParams.get('careCountry')).toBe('AR')
    expect(parsedAr.searchParams.get('ref')).toBeNull()
    expect(parsePharmacyQrAttribution(parsedAr.searchParams)).toEqual({
      referralCode: null,
      qrToken: VALID_TOKEN,
    })
  })

  it('rejects malformed tokens, invalid countries, and malformed partner codes', () => {
    expect(() =>
      buildPharmacyQrSolicitudUrl({ token: 'short', careCountry: 'BR' }),
    ).toThrow('invalid_qr_token_format')
    expect(() =>
      buildPharmacyQrSolicitudUrl({ token: VALID_TOKEN, careCountry: 'UY' as 'BR' }),
    ).toThrow('invalid_care_country')
    expect(() =>
      buildPharmacyQrSolicitudUrl({ token: VALID_TOKEN, careCountry: 'BR', partnerCode: 'bad code!' }),
    ).toThrow('invalid_partner_code')
  })

  it('masks sensitive identifiers consistently without revealing prefixes', () => {
    expect(maskSensitiveIdentifier(null)).toBe('—')
    expect(maskSensitiveIdentifier('  ')).toBe('—')
    expect(maskSensitiveIdentifier('123')).toBe('••••')
    expect(maskSensitiveIdentifier('1234', 4)).toBe('••••')
    expect(maskSensitiveIdentifier('0000003100012345678901', 4)).toBe('••••8901')
  })

  it('exposes exact DB-constrained currency and payout rails for AR and BR', () => {
    expect(PAYOUT_COUNTRY_CONFIG.BR.currency).toBe('BRL')
    expect(PAYOUT_COUNTRY_CONFIG.BR.rails.map((r) => r.value)).toEqual(['pix', 'bank_transfer'])
    expect(PAYOUT_COUNTRY_CONFIG.AR.currency).toBe('ARS')
    expect(PAYOUT_COUNTRY_CONFIG.AR.rails.map((r) => r.value)).toEqual(['cbu', 'alias', 'bank_transfer'])
  })

  it('formats minor units for BRL and ARS cleanly', () => {
    expect(formatMinorAmount(7900, 'BRL')).toContain('79,00')
    expect(formatMinorAmount(3800000, 'ARS')).toContain('38.000')
    expect(formatMinorAmount(null, 'BRL')).toBe('—')
  })

  it('escapes HTML metadata inside printable acrylic stand documents', () => {
    const html = buildAcrylicQrPrintDocument({
      pharmacyName: 'Farmacia <Script>',
      label: 'Caja "1" & \'A\'',
      careCountry: 'BR',
      partnerCode: 'JORDAN',
      url: `https://paciente.autamedica.com/farmacia/solicitar?qr=${VALID_TOKEN}&ref=JORDAN&careCountry=BR`,
      svgMarkup: '<svg viewBox="0 0 10 10"><rect /></svg>',
    })
    expect(escapeHtml('<script>')).toBe('&lt;script&gt;')
    expect(html).toContain('Farmacia &lt;Script&gt;')
    expect(html).toContain('Caja &quot;1&quot; &amp; &#39;A&#39;')
    expect(html).toContain('<svg viewBox="0 0 10 10"><rect /></svg>')
    expect(html).not.toContain('Farmacia <Script>')
  })
})
