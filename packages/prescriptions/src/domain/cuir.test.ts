import { describe, expect, it } from 'vitest';
import {
  CUIR_CANONICAL_LENGTH,
  RENAPDIS_PLATFORM_ID,
  classifyCuirForRead,
  deriveNumericGroupId,
  generateCanonicalCuir,
  isCanonicalCuir,
  isHistoricalLegacyCuir,
  mapJurisdictionCode,
  parseCanonicalCuir,
} from './cuir';
import { RctaVendorAdapter } from '../infrastructure/adapters/RctaVendor';
import type { PrescriptionDraft } from './models';
import type { SupabaseClient } from '@supabase/supabase-js';

describe('Canonical ReNaPDiS 0268 CUIR domain contract (#1036 / #1288)', () => {
  it('generates a 41-digit numeric CUIR carrying AutaMedica platform ID 0268 and valid INDEC jurisdiction', async () => {
    const cuir = await generateCanonicalCuir({
      groupSeed: 'bdbfd64b-4280-41b6-bb8c-630b09a0b9a5',
      jurisdiction: 'BUENOS AIRES',
      expendioType: '02',
    });

    expect(cuir).toHaveLength(CUIR_CANONICAL_LENGTH);
    expect(cuir).toMatch(/^\d{41}$/);
    expect(cuir.startsWith(RENAPDIS_PLATFORM_ID)).toBe(true);
    expect(isCanonicalCuir(cuir)).toBe(true);

    const parsed = parseCanonicalCuir(cuir);
    expect(parsed).toEqual({
      raw: cuir,
      platformId: '0268',
      repositoryId: '0042',
      jurisdictionCode: '06',
      prescriptionType: '01',
      expendioType: '02',
      groupId: expect.stringMatching(/^\d{25}$/),
      itemNumber: '01',
    });
  });

  it('produces zero collisions across 500 distinct UUIDs including UUIDs sharing identical decimal digits', async () => {
    const generated = new Set<string>();
    // Two UUIDs with the exact same decimal digits (differing only in hex letters a-f)
    const sameDigitsA = await deriveNumericGroupId('11111111-2222-4333-a444-555555555555');
    const sameDigitsB = await deriveNumericGroupId('11111111-2222-4333-b444-555555555555');
    expect(sameDigitsA).not.toBe(sameDigitsB);

    for (let i = 0; i < 500; i += 1) {
      const cuir = await generateCanonicalCuir({
        groupSeed: crypto.randomUUID(),
        jurisdiction: 'CABA',
      });
      expect(isCanonicalCuir(cuir)).toBe(true);
      generated.add(cuir);
    }
    expect(generated.size).toBe(500);
  });

  it('rejects altered, truncated, non-0268 platform, invalid province, and invented codes', async () => {
    const valid = await generateCanonicalCuir({
      groupSeed: '00000000-0000-4000-8000-000000000001',
      jurisdiction: 'Córdoba',
    });
    expect(isCanonicalCuir(valid)).toBe(true);
    expect(mapJurisdictionCode('Córdoba')).toBe('14');

    // Wrong platform ID (9999 instead of 0268)
    const wrongPlatform = `9999${valid.slice(4)}`;
    expect(isCanonicalCuir(wrongPlatform)).toBe(false);
    expect(classifyCuirForRead(wrongPlatform).kind).toBe('canonical_other_platform');

    // Invalid INDEC province code (99)
    const badProvince = `${valid.slice(0, 8)}99${valid.slice(10)}`;
    expect(isCanonicalCuir(badProvince)).toBe(false);
    expect(classifyCuirForRead(badProvince).kind).toBe('invalid');

    // Zero item ordinal (00)
    const badItem = `${valid.slice(0, 39)}00`;
    expect(isCanonicalCuir(badItem)).toBe(false);

    // Altered length / letters / whitespace / invented code
    expect(isCanonicalCuir(valid.slice(0, 40))).toBe(false);
    expect(isCanonicalCuir(`${valid}1`)).toBe(false);
    expect(isCanonicalCuir(` ${valid}`)).toBe(false);
    expect(isCanonicalCuir('0'.repeat(41))).toBe(false);
    expect(classifyCuirForRead('INVENTED-CUIR-999').kind).toBe('invalid');
  });

  it('classifies historical legacy AR and BR codes as read-only verifiable without generating them', () => {
    const legacyRcta = 'AR-20250408-A1B2C3D4';
    const legacyMobile = 'AR-MD-1A2B-C3D4E5';
    const brCode = 'BR-AUTA-EXAMPLE-00000000';

    expect(isCanonicalCuir(legacyRcta)).toBe(false);
    expect(isHistoricalLegacyCuir(legacyRcta)).toBe(true);
    expect(classifyCuirForRead(legacyRcta)).toEqual({
      kind: 'historical_legacy',
      format: 'ar_legacy',
    });

    expect(isHistoricalLegacyCuir(legacyMobile)).toBe(true);
    expect(classifyCuirForRead(legacyMobile)).toEqual({
      kind: 'historical_legacy',
      format: 'ar_legacy',
    });

    expect(classifyCuirForRead(brCode)).toEqual({
      kind: 'historical_legacy',
      format: 'br_auta',
    });

    // Certificates and medical orders must NOT be misclassified as prescriptions
    expect(classifyCuirForRead('AR-CERT-19A8B2-0123456789ABCDEF').kind).toBe('invalid');
    expect(classifyCuirForRead('O-VALID123').kind).toBe('invalid');
  });

  it('RctaVendorAdapter emits only the unified 41-digit 0268 CUIR format (no second legacy format)', async () => {
    const adapter = new RctaVendorAdapter({} as SupabaseClient);
    const draft = {
      patient: {
        patientId: 'pat-1' as never,
        cuil: '20301234567',
        dni: '30123456' as never,
        fullName: 'Paciente Test',
      },
      prescriber: {
        doctorId: 'doc-1' as never,
        matriculaNumber: '123456',
        matriculaType: 'MN',
        matriculaProvince: 'CABA',
        fullName: 'Dr. Test',
      },
      organizationId: 'org-1' as never,
      type: 'medication',
      items: [
        {
          genericName: 'Amoxicilina',
          dosage: '500mg',
          presentation: 'Comprimidos',
          quantity: 1,
          instructions: 'Cada 8 horas',
        },
      ],
    } satisfies PrescriptionDraft;

    const result = await adapter.submit(draft);
    expect(isCanonicalCuir(result.cuir)).toBe(true);
    expect(result.cuir.startsWith('0268')).toBe(true);
    expect(result.qrCodeContent).toBe(`https://www.autamedica.com/verify/${result.cuir}`);
  });
});
