import { describe, expect, it } from 'vitest';
import { isPureMemedAtestado, mapCore, supportsPatientPdfDownload } from './index';

describe('patient prescription PDF visibility', () => {
  it.each([
    ['ac_external', 'AR', true, 'active'],
    ['electronic_simple', 'AR', true, 'active'],
    ['electronic_verified', 'AR', true, 'active'],
    ['electronic_verified', 'AR', true, 'sent'],
    ['electronic_simple', 'BR', false, 'active'],
    ['electronic_verified', 'BR', false, 'active'],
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

describe('mapCore', () => {
  it('falls back to generic_name when commercial_name is an empty string', () => {
    const dto = mapCore(
      {
        id: '11111111-1111-4111-8111-111111111111',
        status: 'active',
        cuir: 'CUIR-AR-1',
        signed_pdf_url: null,
        qr_code_content: null,
        clinical_data: {
          items: [{ commercial_name: '', generic_name: 'Enalapril 10mg', dosage: '10mg' }],
        },
        doctor_id: '22222222-2222-4222-8222-222222222222',
        country_code: 'AR',
        signature_method: 'electronic_simple',
        created_at: '2026-11-28T10:00:00Z',
      },
      'Dr. Test',
    );
    expect(dto.medicationName).toBe('Enalapril 10mg');
    expect(dto.dosage).toBe('10mg');
  });
});
