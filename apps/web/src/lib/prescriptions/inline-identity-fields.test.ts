import { describe, expect, it } from 'vitest';
import {
  INLINE_IDENTITY_FIELD_CATALOG,
  resolveInlineIdentityFieldsFromError,
  validateInlineIdentityFieldValue,
} from './inline-identity-fields';

describe('inline identity completion field resolution (#1530)', () => {
  it('resolves doctor professional address inline instead of dead-ending to Profile', () => {
    const fields = resolveInlineIdentityFieldsFromError('missing_professional_address');
    expect(fields.map((f) => f.key)).toEqual(['doctor.professional_address']);
  });

  it('resolves patient identification and BR CPF errors inline', () => {
    expect(resolveInlineIdentityFieldsFromError('missing_patient_identification').map((f) => f.key)).toEqual([
      'patient.dni',
    ]);
    expect(resolveInlineIdentityFieldsFromError('br_patient_cpf_required').map((f) => f.key)).toEqual([
      'patient.cpf',
    ]);
    expect(resolveInlineIdentityFieldsFromError('br_doctor_cpf_required').map((f) => f.key)).toEqual([
      'doctor.cpf',
    ]);
  });

  it('maps Farmalink missingFields for both patient and prescriber into inline inputs', () => {
    const fields = resolveInlineIdentityFieldsFromError('farmalink_mapping_failed', {
      missingFields: ['affiliate.birthDate', 'affiliate.cuil', 'prescriber.documentNumber'],
    });
    expect(fields.map((f) => f.key)).toEqual([
      'patient.birth_date',
      'patient.cuil',
      'doctor.dni',
    ]);
  });

  it('extracts Farmalink missing identity fields from scalar detail text when missingFields is absent', () => {
    const fields = resolveInlineIdentityFieldsFromError('farmalink_mapping_failed', {
      detail: 'Falta fecha de nacimiento del médico prescriptor (prescriber.birthDate)',
    });
    expect(fields.map((f) => f.key)).toEqual(['doctor.birth_date']);
  });

  it('never treats missing_patient_address as an inline blocking requirement', () => {
    expect(resolveInlineIdentityFieldsFromError('missing_patient_address')).toEqual([]);
  });

  it('does not offer inline text inputs for visual signature assets or ambiguous provider failures', () => {
    expect(resolveInlineIdentityFieldsFromError('missing_doctor_signature')).toEqual([]);
    expect(resolveInlineIdentityFieldsFromError('farmalink_pending_reconciliation')).toEqual([]);
  });

  it('validates and normalizes DNI, CUIL, birth_date, professional_address, and REFEPS values', () => {
    expect(validateInlineIdentityFieldValue(INLINE_IDENTITY_FIELD_CATALOG['patient.dni'], '30.123.456')).toEqual({
      ok: true,
      normalized: '30123456',
    });
    expect(validateInlineIdentityFieldValue(INLINE_IDENTITY_FIELD_CATALOG['patient.dni'], '12345').ok).toBe(false);

    expect(
      validateInlineIdentityFieldValue(INLINE_IDENTITY_FIELD_CATALOG['patient.cuil'], '27-30123456-8'),
    ).toEqual({
      ok: true,
      normalized: '27301234568',
    });
    expect(validateInlineIdentityFieldValue(INLINE_IDENTITY_FIELD_CATALOG['patient.cuil'], '273012').ok).toBe(false);

    expect(
      validateInlineIdentityFieldValue(INLINE_IDENTITY_FIELD_CATALOG['patient.birth_date'], '1990-06-14'),
    ).toEqual({
      ok: true,
      normalized: '1990-06-14',
    });
    expect(
      validateInlineIdentityFieldValue(INLINE_IDENTITY_FIELD_CATALOG['patient.birth_date'], '2099-01-01').ok,
    ).toBe(false);

    expect(
      validateInlineIdentityFieldValue(
        INLINE_IDENTITY_FIELD_CATALOG['doctor.professional_address'],
        '  Av. Santa Fe 1500, CABA  ',
      ),
    ).toEqual({
      ok: true,
      normalized: 'Av. Santa Fe 1500, CABA',
    });
    expect(
      validateInlineIdentityFieldValue(INLINE_IDENTITY_FIELD_CATALOG['doctor.professional_address'], 'abc').ok,
    ).toBe(false);

    expect(
      validateInlineIdentityFieldValue(INLINE_IDENTITY_FIELD_CATALOG['doctor.refeps_id'], 'DEMO-REFEPS-123456').ok,
    ).toBe(false);
    expect(
      validateInlineIdentityFieldValue(INLINE_IDENTITY_FIELD_CATALOG['doctor.refeps_id'], '54122333444'),
    ).toEqual({
      ok: true,
      normalized: '54122333444',
    });
  });
});
