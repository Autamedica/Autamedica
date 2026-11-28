import { describe, expect, it } from 'vitest';
import { isPureMemedAtestado, supportsPatientPdfDownload } from './index';

describe('patient prescription PDF visibility', () => {
  it.each([
    ['ac_external', 'AR', true, 'active'],
    ['electronic_simple', 'AR', true, 'active'],
    ['electronic_simple', 'BR', false, 'active'],
    ['ac_external', 'BR', true, 'active'],
    ['electronic_simple', null, false, 'active'],
    ['ac_external', 'AR', false, 'draft'],
  ] as const)('applies country and issuance policy (%s, %s)', (signature_method, country_code, expected, status) => {
    expect(supportsPatientPdfDownload({ status, signature_method, country_code })).toBe(expected);
  });
});

describe('isPureMemedAtestado', () => {
  it('filters pure Memed atestados even when memed-event sets generic medication_name', () => {
    expect(
      isPureMemedAtestado({
        document_type: 'atestado',
        has_atestado: true,
        medications: [],
        medication_name: 'Atestado médico Memed',
      }),
    ).toBe(true);
  });

  it('filters pure Memed atestados when medications only contain custom atestado items', () => {
    expect(
      isPureMemedAtestado({
        document_type: 'atestado',
        has_atestado: true,
        medications: [{ tipo: 'custom', custom_categoria: 'atestado', nome: 'Atestado de 2 dias' }],
        medication_name: 'Atestado médico Memed',
      }),
    ).toBe(true);
  });

  it('keeps mixed Memed documents that include both medications and an atestado', () => {
    expect(
      isPureMemedAtestado({
        document_type: 'prescription',
        has_atestado: true,
        medications: [{ nome: 'Dipirona 500mg' }],
        medication_name: 'Dipirona 500mg',
      }),
    ).toBe(false);
  });

  it('filters legacy pure atestados without medications array when medication_name is generic or absent', () => {
    expect(isPureMemedAtestado({ has_atestado: true, medication_name: 'Atestado médico' })).toBe(true);
    expect(isPureMemedAtestado({ document_type: 'atestado' })).toBe(true);
    expect(isPureMemedAtestado({ has_atestado: true, medication_name: 'Amoxicilina 500mg' })).toBe(false);
  });

  it('keeps standard prescriptions without atestado flags', () => {
    expect(
      isPureMemedAtestado({
        document_type: 'prescription',
        has_atestado: false,
        medications: [{ nome: 'Losartana 50mg' }],
        medication_name: 'Losartana 50mg',
      }),
    ).toBe(false);
  });
});
