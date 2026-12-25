/**
 * Canonical Argentine Electronic Prescription Identifier (CUIR)
 * Disposición 1/2025 / Ley 27.553 / ReNaPDiS Platform ID 0268 (Ref #1036, #1288).
 *
 * Canonical 41-digit numeric layout:
 *   PPPP (4)  Platform ID (AutaMedica ReNaPDiS: 0268)
 *   RRRR (4)  Repository code (default: 0042)
 *   JJ   (2)  INDEC jurisdiction code (02 = CABA / MN, 06 = PBA, ...)
 *   TT   (2)  Prescription type (01 = medication)
 *   EE   (2)  Expendio type (02 = receta común)
 *   G*25 (25) Collision-resistant numeric group identifier
 *   II   (2)  Item ordinal (01..99)
 *
 * Historical legacy identifiers (`AR-YYYYMMDD-XXXXXXXX`, `AR-MD-...`, `AR-RX-...`)
 * are NEVER generated anymore, and are accepted read-only by `classifyCuirForRead`
 * so historical prescriptions remain verifiable without rewriting existing records.
 */

export const RENAPDIS_PLATFORM_ID = '0268';
export const RENAPDIS_REPOSITORY_DEFAULT = '0042';
export const CUIR_CANONICAL_LENGTH = 41;

const GROUP_ID_MODULUS = BigInt('10000000000000000000000000'); // 10^25

export const INDEC_JURISDICTION_CODES: ReadonlySet<string> = new Set([
  '02', '06', '10', '14', '18', '22', '26', '30',
  '34', '38', '42', '46', '50', '54', '58', '62',
  '66', '70', '74', '78', '82', '86', '90', '94',
]);

const JURISDICTION_MAP: Readonly<Record<string, string>> = {
  MN: '02',
  CABA: '02',
  C: '02',
  '02': '02',
  'CIUDAD AUTONOMA DE BUENOS AIRES': '02',
  'CIUDAD AUTÓNOMA DE BUENOS AIRES': '02',
  B: '06',
  S: '06',
  '06': '06',
  PBA: '06',
  'BUENOS AIRES': '06',
  'PROVINCIA DE BUENOS AIRES': '06',
  CATAMARCA: '10',
  '10': '10',
  CORDOBA: '14',
  CÓRDOBA: '14',
  '14': '14',
  CORRIENTES: '18',
  '18': '18',
  CHACO: '22',
  '22': '22',
  CHUBUT: '26',
  '26': '26',
  'ENTRE RIOS': '30',
  'ENTRE RÍOS': '30',
  '30': '30',
  FORMOSA: '34',
  '34': '34',
  JUJUY: '38',
  '38': '38',
  'LA PAMPA': '42',
  '42': '42',
  'LA RIOJA': '46',
  '46': '46',
  MENDOZA: '50',
  '50': '50',
  MISIONES: '54',
  '54': '54',
  NEUQUEN: '58',
  NEUQUÉN: '58',
  '58': '58',
  'RIO NEGRO': '62',
  'RÍO NEGRO': '62',
  '62': '62',
  SALTA: '66',
  '66': '66',
  'SAN JUAN': '70',
  '70': '70',
  'SAN LUIS': '74',
  '74': '74',
  'SANTA CRUZ': '78',
  '78': '78',
  'SANTA FE': '82',
  '82': '82',
  'SANTIAGO DEL ESTERO': '86',
  '86': '86',
  TUCUMAN: '90',
  TUCUMÁN: '90',
  '90': '90',
  'TIERRA DEL FUEGO': '94',
  '94': '94',
};

const HISTORICAL_AR_LEGACY_REGEX = /^AR-\d{8}-[A-F0-9]{8}$/;
const HISTORICAL_AR_PREFIX_REGEX = /^AR-(?:MD|RX)-[A-Z0-9]{4,8}-[A-Z0-9]{6,12}$/;
const BR_AUTA_REGEX = /^BR-AUTA-[A-Z0-9]+-[A-F0-9]{8}$/;

export interface GenerateCanonicalCuirInput {
  groupSeed: string;
  jurisdiction?: string | null;
  platformId?: string | null;
  repositoryId?: string | null;
  prescriptionType?: string | null;
  expendioType?: string | null;
  itemNumber?: string | null;
}

export interface ParsedCanonicalCuir {
  raw: string;
  platformId: string;
  repositoryId: string;
  jurisdictionCode: string;
  prescriptionType: string;
  expendioType: string;
  groupId: string;
  itemNumber: string;
}

export type CuirReadClassification =
  | { kind: 'canonical_0268'; parsed: ParsedCanonicalCuir }
  | { kind: 'canonical_other_platform'; parsed: ParsedCanonicalCuir }
  | { kind: 'historical_legacy'; format: 'ar_legacy' | 'br_auta' }
  | { kind: 'invalid' };

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function normalizeFixedDigits(value: string | null | undefined, length: number, fallback: string): string {
  const cleaned = String(value ?? '').replace(/\D/g, '');
  if (!cleaned) return fallback;
  return cleaned.slice(0, length).padStart(length, '0');
}

function normalizeNonZeroTwoDigits(value: string | null | undefined, fallback: string): string {
  const normalized = normalizeFixedDigits(value, 2, fallback);
  return normalized === '00' ? fallback : normalized;
}

export function mapJurisdictionCode(value?: string | null): string {
  if (!value) return '02';
  const normalized = value.trim().toUpperCase();
  return JURISDICTION_MAP[normalized] ?? '02';
}

/**
 * Produces a 25-digit numeric group identifier.
 * Pure numeric IDs (10..25 digits) are preserved zero-padded; UUIDs and composite
 * seeds are hashed with SHA-256 (128-bit slice mod 10^25) to avoid collisions from
 * stripping hex letters.
 */
export async function deriveNumericGroupId(seed: string): Promise<string> {
  const trimmed = seed.trim();
  if (/^\d{10,25}$/.test(trimmed)) {
    return trimmed.padStart(25, '0');
  }
  const hashHex = await sha256Hex(trimmed || 'autamedica-cuir-seed');
  const numericValue = BigInt(`0x${hashHex.slice(0, 32)}`) % GROUP_ID_MODULUS;
  return numericValue.toString(10).padStart(25, '0');
}

export async function generateCanonicalCuir(input: GenerateCanonicalCuirInput): Promise<string> {
  const platform = normalizeFixedDigits(input.platformId, 4, RENAPDIS_PLATFORM_ID);
  const repository = normalizeFixedDigits(input.repositoryId, 4, RENAPDIS_REPOSITORY_DEFAULT);
  const jurisdiction = mapJurisdictionCode(input.jurisdiction);
  const prescriptionType = normalizeNonZeroTwoDigits(input.prescriptionType, '01');
  const expendioType = normalizeNonZeroTwoDigits(input.expendioType, '02');
  const groupId = await deriveNumericGroupId(input.groupSeed);
  const itemNumber = normalizeNonZeroTwoDigits(input.itemNumber, '01');

  const cuir = `${platform}${repository}${jurisdiction}${prescriptionType}${expendioType}${groupId}${itemNumber}`;
  if (!isCanonicalCuir(cuir, { requiredPlatformId: platform })) {
    throw new Error(`renapdis_invalid_cuir_format:${cuir}`);
  }
  return cuir;
}

export function parseCanonicalCuir(cuir: string): ParsedCanonicalCuir | null {
  if (typeof cuir !== 'string' || !/^\d{41}$/.test(cuir)) {
    return null;
  }

  const platformId = cuir.slice(0, 4);
  const repositoryId = cuir.slice(4, 8);
  const jurisdictionCode = cuir.slice(8, 10);
  const prescriptionType = cuir.slice(10, 12);
  const expendioType = cuir.slice(12, 14);
  const groupId = cuir.slice(14, 39);
  const itemNumber = cuir.slice(39, 41);

  if (
    !INDEC_JURISDICTION_CODES.has(jurisdictionCode) ||
    prescriptionType === '00' ||
    expendioType === '00' ||
    itemNumber === '00'
  ) {
    return null;
  }

  return {
    raw: cuir,
    platformId,
    repositoryId,
    jurisdictionCode,
    prescriptionType,
    expendioType,
    groupId,
    itemNumber,
  };
}

export function isCanonicalCuir(
  cuir: string,
  options?: { requiredPlatformId?: string | null },
): boolean {
  const parsed = parseCanonicalCuir(cuir);
  if (!parsed) return false;
  const requiredPlatformId =
    options?.requiredPlatformId === undefined
      ? RENAPDIS_PLATFORM_ID
      : options.requiredPlatformId;
  if (requiredPlatformId !== null && parsed.platformId !== requiredPlatformId) {
    return false;
  }
  return true;
}

export function classifyCuirForRead(cuir: string): CuirReadClassification {
  if (typeof cuir !== 'string') return { kind: 'invalid' };
  const trimmed = cuir.trim();
  if (!trimmed || trimmed !== cuir) return { kind: 'invalid' };

  const parsed = parseCanonicalCuir(trimmed);
  if (parsed) {
    if (parsed.platformId === RENAPDIS_PLATFORM_ID) {
      return { kind: 'canonical_0268', parsed };
    }
    return { kind: 'canonical_other_platform', parsed };
  }

  if (HISTORICAL_AR_LEGACY_REGEX.test(trimmed) || HISTORICAL_AR_PREFIX_REGEX.test(trimmed)) {
    return { kind: 'historical_legacy', format: 'ar_legacy' };
  }

  if (BR_AUTA_REGEX.test(trimmed)) {
    return { kind: 'historical_legacy', format: 'br_auta' };
  }

  return { kind: 'invalid' };
}

export function isHistoricalLegacyCuir(cuir: string): boolean {
  return classifyCuirForRead(cuir).kind === 'historical_legacy';
}
