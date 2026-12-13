import { describe, expect, it } from 'vitest';
import {
  getCountryLabel,
  getCountrySelectOptions,
  ISO_COUNTRIES,
  validateStrictIsoCountryCode,
} from './country-identity';

describe('country-identity ISO catalog and strict validation', () => {
  it('includes the full 249-code ISO 3166-1 alpha-2 catalog and preserves AR/BR care countries', () => {
    expect(ISO_COUNTRIES).toHaveLength(249);
    expect(validateStrictIsoCountryCode('AR')).toEqual({ ok: true, value: 'AR' });
    expect(validateStrictIsoCountryCode('BR')).toEqual({ ok: true, value: 'BR' });
    expect(validateStrictIsoCountryCode(' UY ')).toEqual({ ok: true, value: 'UY' });
    expect(validateStrictIsoCountryCode('CL')).toEqual({ ok: true, value: 'CL' });
    expect(validateStrictIsoCountryCode('IN')).toEqual({ ok: true, value: 'IN' });
    expect(validateStrictIsoCountryCode('NG')).toEqual({ ok: true, value: 'NG' });
    expect(validateStrictIsoCountryCode('RU')).toEqual({ ok: true, value: 'RU' });
    expect(validateStrictIsoCountryCode(null)).toEqual({ ok: true, value: null });
    expect(validateStrictIsoCountryCode('')).toEqual({ ok: true, value: null });

    const ar = ISO_COUNTRIES.find((c) => c.code === 'AR');
    const uy = ISO_COUNTRIES.find((c) => c.code === 'UY');
    expect(ar?.isCareCountry).toBe(true);
    expect(uy?.isCareCountry).toBe(false);
  });

  it('rejects lowercase codes, free-text names, and unsupported ISO codes', () => {
    expect(validateStrictIsoCountryCode('ar').ok).toBe(false);
    expect(validateStrictIsoCountryCode('br', 'pt').ok).toBe(false);
    expect(validateStrictIsoCountryCode('Argentina').ok).toBe(false);
    expect(validateStrictIsoCountryCode('Brasil', 'pt').ok).toBe(false);
    expect(validateStrictIsoCountryCode('XX').ok).toBe(false);
    expect(validateStrictIsoCountryCode('123').ok).toBe(false);
    expect(validateStrictIsoCountryCode(54).ok).toBe(false);
  });

  it('builds localized ES/PT selector options with ISO codes in values', () => {
    const esOptions = getCountrySelectOptions('es');
    const ptOptions = getCountrySelectOptions('pt');

    expect(esOptions[0]).toEqual({ value: '', label: 'Seleccionar país (ISO)' });
    expect(ptOptions[0]).toEqual({ value: '', label: 'Selecionar país (ISO)' });
    expect(esOptions.find((o) => o.value === 'UY')?.label).toBe('Uruguay (UY)');
    expect(ptOptions.find((o) => o.value === 'UY')?.label).toBe('Uruguai (UY)');
    expect(getCountryLabel('ES', 'es')).toBe('España');
    expect(getCountryLabel('ES', 'pt')).toBe('Espanha');
  });
});
