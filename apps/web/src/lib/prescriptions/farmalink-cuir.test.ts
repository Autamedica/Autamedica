import { describe, expect, it } from 'vitest';
import {
  FARMALINK_CUIR_MAX_LENGTH,
  describeFarmalinkCuirError,
  extractFarmalinkCuirInvalidReason,
  validateFarmalinkReturnedCuir,
} from './farmalink-cuir';

describe('validateFarmalinkReturnedCuir (#1540)', () => {
  it('accepts canonical 0268, non-0268 canonical 41-digit, and external Farmalink CUIR formats (anonymized fixtures)', () => {
    expect(
      validateFarmalinkReturnedCuir('02680042020102000000000000000000000010101', {
        receiptNumber: '9600000421228',
      }),
    ).toEqual({
      valid: true,
      normalized: '02680042020102000000000000000000000010101',
      kind: 'canonical_0268',
    });

    expect(
      validateFarmalinkReturnedCuir('01820001020102000000000000000000000010101', {
        receiptNumber: '9600000421228',
      }),
    ).toEqual({
      valid: true,
      normalized: '01820001020102000000000000000000000010101',
      kind: 'canonical_other_platform',
    });

    for (const externalFixture of [
      '0182-2026-00009600000421228',
      'FL018200009600000421228',
      '0182000000009600000421228',
      '550e8400-e29b-41d4-a716-446655440000',
      'FL_2026_0000123456',
    ]) {
      expect(
        validateFarmalinkReturnedCuir(externalFixture, { receiptNumber: '9600000421228' }),
      ).toEqual({
        valid: true,
        normalized: externalFixture,
        kind: 'farmalink_external',
      });
    }
  });

  it('rejects empty, malformed, too short/long, zero-only, legacy, and receipt-colliding CUIRs with explicit reasons', () => {
    expect(validateFarmalinkReturnedCuir('')).toEqual({ valid: false, reason: 'empty' });
    expect(validateFarmalinkReturnedCuir('   ')).toEqual({ valid: false, reason: 'empty' });
    expect(validateFarmalinkReturnedCuir(undefined)).toEqual({ valid: false, reason: 'empty' });

    expect(validateFarmalinkReturnedCuir('1234567')).toEqual({
      valid: false,
      reason: 'invalid_length',
    });
    expect(validateFarmalinkReturnedCuir('1'.repeat(FARMALINK_CUIR_MAX_LENGTH + 1))).toEqual({
      valid: false,
      reason: 'invalid_length',
    });

    for (const badChars of [
      ' 018200009600000421228',
      '0182 2026 00009600000421228',
      '0182-2026\n00009600000421228',
      '0182/2026/00009600000421228',
      '0182--2026-00009600000421228',
      '-0182-2026-00009600000421228',
      '<script>12345678</script>',
    ]) {
      expect(validateFarmalinkReturnedCuir(badChars)).toEqual({
        valid: false,
        reason: 'invalid_characters',
      });
    }

    expect(validateFarmalinkReturnedCuir('INVALID-CUIR')).toEqual({
      valid: false,
      reason: 'missing_digits',
    });
    expect(validateFarmalinkReturnedCuir('0'.repeat(41))).toEqual({
      valid: false,
      reason: 'all_zeros',
    });
    expect(validateFarmalinkReturnedCuir('0000-0000')).toEqual({
      valid: false,
      reason: 'all_zeros',
    });
    expect(
      validateFarmalinkReturnedCuir('9600000421228', { receiptNumber: '9600000421228' }),
    ).toEqual({
      valid: false,
      reason: 'matches_receipt_number',
    });
    expect(validateFarmalinkReturnedCuir('AR-20250401-A1B2C3D4')).toEqual({
      valid: false,
      reason: 'historical_legacy_format',
    });
  });

  it('extracts typed invalid reason from thrown errors and describes it without echoing raw values', () => {
    const reason = extractFarmalinkCuirInvalidReason(
      new Error('farmalink_cuir_format_invalid:invalid_characters'),
    );
    expect(reason).toBe('invalid_characters');
    expect(describeFarmalinkCuirError(reason!)).toContain('caracteres');
    expect(extractFarmalinkCuirInvalidReason(new Error('other_error'))).toBeNull();
  });
});
