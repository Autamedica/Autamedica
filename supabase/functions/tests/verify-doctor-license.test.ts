import { assertEquals } from 'jsr:@std/assert@1';
import {
  classifySssLookup,
  isArgentinaDoctorTarget,
  isPlaceholderLicense,
  matriculasMatch,
  normalizeDigits,
  normalizeMatricula,
  resolveArLicenseType,
} from '../_shared/doctor-license-verification.ts';

Deno.test('normalizes DNI and matricula including optional MN/MP prefix and leading zeros', () => {
  assertEquals(normalizeDigits('30.123.456'), '30123456');
  assertEquals(normalizeMatricula(' mn-0142589 '), 'MN0142589');
  assertEquals(matriculasMatch('142589', 'MN 0142589'), true);
  assertEquals(matriculasMatch('MN 142589', '142589'), true);
  assertEquals(matriculasMatch('MP-142589', 'MN 142589'), false);
  assertEquals(isPlaceholderLicense('PENDING-1047d101'), true);
  assertEquals(isPlaceholderLicense('142589'), false);
});

Deno.test('classifies matched, mismatch, and not_found SSS lookup results deterministically', () => {
  const records = [
    { numero_documento: '30123456', certificado_numero: 'MN 142589', profesion: 'Medicina' },
  ];

  assertEquals(classifySssLookup(records, '30.123.456', '0142589').status, 'matched');
  assertEquals(classifySssLookup(records, '30123456', '999999').status, 'mismatch');
  assertEquals(classifySssLookup(records, '99888777', '142589').status, 'not_found');
});

Deno.test('resolves AR MN/MP license type and excludes Brazil CRM doctors', () => {
  assertEquals(resolveArLicenseType(null, 'CABA'), 'MN');
  assertEquals(resolveArLicenseType(null, 'Buenos Aires'), 'MP');
  assertEquals(resolveArLicenseType('MN', 'Córdoba'), 'MN');
  assertEquals(isArgentinaDoctorTarget({ care_country: 'AR', license_type: 'MN' }), true);
  assertEquals(isArgentinaDoctorTarget({ care_country: 'AR', license_type: null }), true);
  assertEquals(isArgentinaDoctorTarget({ care_country: null, license_type: 'MP' }), true);
  assertEquals(isArgentinaDoctorTarget({ care_country: 'BR', license_type: 'CRM' }), false);
  assertEquals(isArgentinaDoctorTarget({ care_country: null, license_type: 'MSP' }), false);
  assertEquals(isArgentinaDoctorTarget({ care_country: 'UY', license_type: null }), false);
});
