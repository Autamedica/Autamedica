import {
  RENAPDIS_PLATFORM_ID,
  isCanonicalCuir,
  isHistoricalLegacyCuir,
  parseCanonicalCuir,
} from '@autamedica/prescriptions';

/**
 * Contract for CUIR values returned by Farmalink (`altaRecetaElectRs.recElectronica.cuir`
 * and `consultaRecetaElectRs.*.cuir`) alongside AutaMedica's internal ReNaPDiS 0268 CUIR.
 *
 * - AutaMedica's internal CUIR (`prescriptions.cuir`) remains the canonical 41-digit
 *   ReNaPDiS 0268 identifier used for immutable DB archive guards and `/verify/:cuir`.
 * - Farmalink production may return an external CUIR whose format differs from
 *   AutaMedica's internal 0268 format (e.g. another platform prefix, different digit
 *   length, or hyphenated/alphanumeric switch token).
 * - External Farmalink CUIRs are strictly validated before printing or persisting,
 *   failing closed with an actionable error instead of emitting an incomplete PDF.
 */

export const FARMALINK_CUIR_MIN_LENGTH = 8;
export const FARMALINK_CUIR_MAX_LENGTH = 64;

const FARMALINK_CUIR_TOKEN_RE = /^[A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)*$/;
const ALL_ZEROS_RE = /^0+(?:[-_]0+)*$/;

export type FarmalinkCuirKind =
  | 'canonical_0268'
  | 'canonical_other_platform'
  | 'farmalink_external';

export type FarmalinkCuirInvalidReason =
  | 'empty'
  | 'invalid_length'
  | 'invalid_characters'
  | 'missing_digits'
  | 'all_zeros'
  | 'matches_receipt_number'
  | 'historical_legacy_format';

export type FarmalinkCuirValidationResult =
  | { valid: true; normalized: string; kind: FarmalinkCuirKind; reason?: undefined }
  | { valid: false; reason: FarmalinkCuirInvalidReason; normalized?: undefined; kind?: undefined };

export function validateFarmalinkReturnedCuir(
  rawCuir: string | null | undefined,
  options?: { receiptNumber?: string | null },
): FarmalinkCuirValidationResult {
  if (typeof rawCuir !== 'string') {
    return { valid: false, reason: 'empty' };
  }

  const trimmed = rawCuir.trim();
  if (!trimmed) {
    return { valid: false, reason: 'empty' };
  }

  if (trimmed !== rawCuir) {
    return { valid: false, reason: 'invalid_characters' };
  }

  if (trimmed.length < FARMALINK_CUIR_MIN_LENGTH || trimmed.length > FARMALINK_CUIR_MAX_LENGTH) {
    return { valid: false, reason: 'invalid_length' };
  }

  if (!FARMALINK_CUIR_TOKEN_RE.test(trimmed)) {
    return { valid: false, reason: 'invalid_characters' };
  }

  const receiptNumber = options?.receiptNumber?.trim();
  if (receiptNumber && trimmed === receiptNumber) {
    return { valid: false, reason: 'matches_receipt_number' };
  }

  if (isHistoricalLegacyCuir(trimmed)) {
    return { valid: false, reason: 'historical_legacy_format' };
  }

  if (!/\d/.test(trimmed)) {
    return { valid: false, reason: 'missing_digits' };
  }

  if (ALL_ZEROS_RE.test(trimmed)) {
    return { valid: false, reason: 'all_zeros' };
  }

  if (isCanonicalCuir(trimmed, { requiredPlatformId: RENAPDIS_PLATFORM_ID })) {
    return { valid: true, normalized: trimmed, kind: 'canonical_0268' };
  }

  if (parseCanonicalCuir(trimmed) !== null) {
    return { valid: true, normalized: trimmed, kind: 'canonical_other_platform' };
  }

  return { valid: true, normalized: trimmed, kind: 'farmalink_external' };
}

const REASON_DESCRIPTIONS: Readonly<Record<FarmalinkCuirInvalidReason, string>> = {
  empty: 'el CUIR devuelto por Farmalink está vacío',
  invalid_length: `el CUIR devuelto por Farmalink debe tener entre ${FARMALINK_CUIR_MIN_LENGTH} y ${FARMALINK_CUIR_MAX_LENGTH} caracteres`,
  invalid_characters: 'el CUIR devuelto por Farmalink contiene caracteres o espacios no permitidos',
  missing_digits: 'el CUIR devuelto por Farmalink debe incluir dígitos verificables',
  all_zeros: 'el CUIR devuelto por Farmalink no puede estar compuesto únicamente por ceros',
  matches_receipt_number: 'el CUIR devuelto por Farmalink no puede coincidir con el número de receta Farmalink',
  historical_legacy_format: 'el CUIR devuelto por Farmalink no puede usar un formato histórico interno',
};

export function describeFarmalinkCuirError(reason: FarmalinkCuirInvalidReason): string {
  return REASON_DESCRIPTIONS[reason];
}

export function extractFarmalinkCuirInvalidReason(error: unknown): FarmalinkCuirInvalidReason | null {
  if (!(error instanceof Error)) return null;
  const prefix = 'farmalink_cuir_format_invalid:';
  if (!error.message.startsWith(prefix)) return null;
  const candidate = error.message.slice(prefix.length) as FarmalinkCuirInvalidReason;
  return Object.prototype.hasOwnProperty.call(REASON_DESCRIPTIONS, candidate) ? candidate : null;
}
