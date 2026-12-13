export interface SssLicenseRecord {
  numero_documento?: string | number;
  certificado_numero?: string | number;
  profesion?: string;
}

export type SssLookupOutcome =
  | { status: 'matched'; record: SssLicenseRecord }
  | { status: 'mismatch' }
  | { status: 'not_found' };

export function normalizeDigits(value: unknown): string {
  return String(value ?? '').replace(/\D/g, '');
}

export function normalizeText(value: unknown): string {
  return String(value ?? '').trim();
}

export function normalizeMatricula(value: unknown): string {
  return normalizeText(value).replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

export function isPlaceholderLicense(value: unknown): boolean {
  const trimmed = normalizeText(value);
  return trimmed === '' || /^PENDING(-|$)/i.test(trimmed);
}

export function extractMatriculaCore(value: unknown): {
  prefix: 'MN' | 'MP' | null;
  core: string;
  canonical: string;
} {
  const canonical = normalizeMatricula(value);
  if (!canonical) {
    return { prefix: null, core: '', canonical: '' };
  }

  let prefix: 'MN' | 'MP' | null = null;
  let rest = canonical;
  if (canonical.startsWith('MN') || canonical.startsWith('MP')) {
    prefix = canonical.slice(0, 2) as 'MN' | 'MP';
    rest = canonical.slice(2);
  }

  const normalizedNumeric = /^\d+$/.test(rest)
    ? rest.replace(/^0+/, '') || '0'
    : rest;

  return {
    prefix,
    core: normalizedNumeric,
    canonical: `${prefix ?? ''}${normalizedNumeric}`,
  };
}

export function matriculasMatch(profileMatricula: unknown, candidateMatricula: unknown): boolean {
  const a = extractMatriculaCore(profileMatricula);
  const b = extractMatriculaCore(candidateMatricula);
  if (!a.core || !b.core) return false;
  if (a.canonical === b.canonical) return true;
  if (a.prefix && b.prefix && a.prefix !== b.prefix) return false;
  return a.core.length >= 3 && a.core === b.core;
}

export function classifySssLookup(
  records: SssLicenseRecord[],
  dni: string,
  matricula: string,
): SssLookupOutcome {
  const normalizedDni = normalizeDigits(dni);
  if (!normalizedDni || !normalizeMatricula(matricula)) {
    return { status: 'not_found' };
  }

  const dniMatches = records.filter(
    (record) => normalizeDigits(record.numero_documento) === normalizedDni,
  );
  if (dniMatches.length === 0) {
    return { status: 'not_found' };
  }

  const matched = dniMatches.find((record) =>
    matriculasMatch(matricula, record.certificado_numero),
  );
  if (matched) {
    return { status: 'matched', record: matched };
  }

  return { status: 'mismatch' };
}

export function resolveArLicenseType(
  licenseType: unknown,
  jurisdiction: unknown,
): 'MN' | 'MP' {
  const normalizedType = normalizeText(licenseType).toUpperCase();
  if (normalizedType === 'MN' || normalizedType === 'MP') {
    return normalizedType;
  }
  return normalizeText(jurisdiction).toUpperCase() === 'CABA' ? 'MN' : 'MP';
}

export function isArgentinaDoctorTarget(doctor: {
  care_country?: string | null;
  license_type?: string | null;
}): boolean {
  const country = normalizeText(doctor.care_country).toUpperCase();
  const licenseType = normalizeText(doctor.license_type).toUpperCase();
  if (country === 'BR' || licenseType === 'CRM') return false;
  return country === 'AR' || licenseType === 'MN' || licenseType === 'MP';
}
