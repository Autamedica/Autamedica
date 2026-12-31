/**
 * Server-side RENAPER identity resolution, privacy masking, zero-PII audit
 * logging, and persistence for doctor-created eventual patients in Argentina.
 *
 * Privacy invariants:
 * - Full RENAPER payloads, full residential street/number/unit, raw CUIL, and
 *   official photo bytes MUST NEVER be returned to client UIs or written to logs.
 * - Full address and structured address are persisted server-side on `patients`
 *   only for backend clinical documents / PDFs when applicable.
 * - UI previews expose only large official full name, masked DNI, sex, birth
 *   date, masked CUIL, masked city/province location, and PUCO coverage name.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { logger } from '@autamedica/shared';
import {
  type OfficialIdentityResult,
  type RenaperPersonResult,
  type RenaperSexId,
} from '@/lib/interoperability/non-fhir.service';
import {
  isOfficialPhotoAvailable,
  maskOfficialAddress,
} from '@/lib/patients/services/renaper-display-privacy';
import { returnedRenaperDocumentMatches } from '@/lib/patients/services/renaper-identity-scope';
import {
  persistOfficialIdentityResult,
  type PatientIdentityStatus,
} from '@/lib/patients/services/patient-identity.service';

export const DOCTOR_EVENTUAL_RENAPER_RATE_LIMIT = {
  maxRequests: 20,
  windowMs: 15 * 60 * 1000,
} as const;

export const RENAPER_IDENTITY_SOURCE = 'msal_bus_renaper' as const;

export interface RenaperStructuredAddress {
  street: string | null;
  number: string | null;
  floor: string | null;
  apartment: string | null;
  postal_code: string | null;
  neighborhood: string | null;
  city: string | null;
  municipality: string | null;
  province: string | null;
  country: string | null;
  formatted: string;
}

export interface SanitizedEventualRenaperPreview {
  matched: true;
  fallbackToManual: false;
  identityStatus: 'verified_renaper' | 'pending';
  source: typeof RENAPER_IDENTITY_SOURCE;
  checkedAt: string;
  officialFullName: string;
  maskedDni: string;
  sex: 'F' | 'M' | 'X';
  gender: 'female' | 'male' | 'other';
  birthDate: string | null;
  maskedCuil: string | null;
  hasCuil: boolean;
  maskedAddress: string | null;
  hasAddress: boolean;
  coverageName: string | null;
  photoAvailable: boolean;
}

export interface EventualRenaperFallbackPreview {
  matched: false;
  fallbackToManual: true;
  identityStatus: 'unverified' | 'mismatch';
  source: typeof RENAPER_IDENTITY_SOURCE;
  checkedAt: string;
  reason: 'not_found' | 'service_unavailable' | 'document_mismatch';
}

export type EventualRenaperLookupResponse =
  | SanitizedEventualRenaperPreview
  | EventualRenaperFallbackPreview;

export type EventualRenaperAuditOutcome =
  | 'matched'
  | 'not_found'
  | 'mismatch'
  | 'unavailable'
  | 'rate_limited'
  | 'manual_registered'
  | 'verified_registered';

export interface EventualRenaperAuditInput {
  actorUserId: string;
  actorDoctorId: string;
  action: 'doctor_eventual_renaper_lookup' | 'doctor_eventual_patient_registered';
  patientId?: string | null;
  careCountry: string;
  dni: string;
  sexCode?: 'F' | 'M' | 'X' | null;
  outcome: EventualRenaperAuditOutcome;
  identityStatus: PatientIdentityStatus | 'unverified';
  identitySource?: string | null;
  hasAddress: boolean;
  hasCuil: boolean;
  reused?: boolean;
  reason?: string;
}

function cleanText(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().replace(/\s+/g, ' ');
  if (!trimmed || trimmed === '0') return null;
  return trimmed;
}

export function normalizeGenderAndRenaperSex(raw: unknown): {
  gender: 'female' | 'male' | 'other' | null;
  sexId: RenaperSexId | null;
  sexCode: 'F' | 'M' | 'X' | null;
} {
  if (raw === 1 || raw === '1') {
    return { gender: 'female', sexId: 1, sexCode: 'F' };
  }
  if (raw === 2 || raw === '2') {
    return { gender: 'male', sexId: 2, sexCode: 'M' };
  }
  if (raw === 3 || raw === '3') {
    return { gender: 'other', sexId: 3, sexCode: 'X' };
  }
  const val = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (val === 'f' || val === 'female' || val === 'femenino' || val === 'feminino') {
    return { gender: 'female', sexId: 1, sexCode: 'F' };
  }
  if (val === 'm' || val === 'male' || val === 'masculino') {
    return { gender: 'male', sexId: 2, sexCode: 'M' };
  }
  if (
    val === 'x' ||
    val === 'other' ||
    val === 'otro' ||
    val === 'outro' ||
    val === 'no_binario' ||
    val === 'no binario'
  ) {
    return { gender: 'other', sexId: 3, sexCode: 'X' };
  }
  return { gender: null, sexId: null, sexCode: null };
}

export function normalizeRenaperBirthDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const input = value.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input);
  const local = /^(\d{2})[/-](\d{2})[/-](\d{4})$/.exec(input);
  const year = iso ? Number(iso[1]) : local ? Number(local[3]) : NaN;
  const month = iso ? Number(iso[2]) : local ? Number(local[2]) : NaN;
  const day = iso ? Number(iso[3]) : local ? Number(local[1]) : NaN;
  if (![year, month, day].every(Number.isInteger)) return null;
  if (year < 1900) return null;
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day ||
    parsed.getTime() > Date.now()
  ) {
    return null;
  }
  return parsed.toISOString().slice(0, 10);
}

export function maskDniForPreview(dni: string | null | undefined): string {
  const digits = String(dni ?? '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length <= 3) return '*'.repeat(digits.length);
  const visible = digits.length >= 7 ? 3 : 2;
  return `${'*'.repeat(digits.length - visible)}${digits.slice(-visible)}`;
}

export function maskCuilForPreview(cuil: string | null | undefined): string | null {
  const digits = String(cuil ?? '').replace(/\D/g, '');
  if (digits.length !== 11) return null;
  return `${digits.slice(0, 2)}-******-${digits.slice(-1)}`;
}

/**
 * Builds the full structured address for server-side persistence and legal PDFs.
 * MUST NEVER be returned raw to client UIs or written into logs/audit.
 */
export function buildStructuredRenaperAddress(
  person: RenaperPersonResult,
): RenaperStructuredAddress | null {
  const street = cleanText(person.calle);
  const number = cleanText(person.numero);
  const floor = cleanText(person.piso);
  const apartment = cleanText(person.departamento);
  const postalCode = cleanText(person.cpostal);
  const neighborhood = cleanText(person.barrio);
  const city = cleanText(person.ciudad);
  const municipality = cleanText(person.municipio);
  const province = cleanText(person.provincia);
  const country = cleanText(person.pais);

  const streetLine = [street, number].filter(Boolean).join(' ').trim();
  const unitLine = [
    floor ? `Piso ${floor}` : null,
    apartment ? `Depto ${apartment}` : null,
  ]
    .filter(Boolean)
    .join(', ');
  const locality = city || municipality;
  const locationParts = [
    locality,
    municipality && locality && municipality.toLowerCase() !== locality.toLowerCase()
      ? municipality
      : null,
    province,
  ].filter(Boolean);
  const formatted = [streetLine, unitLine, locationParts.join(', '), country]
    .filter(Boolean)
    .join(', ')
    .trim();

  if (!formatted) return null;

  return {
    street,
    number,
    floor,
    apartment,
    postal_code: postalCode,
    neighborhood,
    city,
    municipality,
    province,
    country,
    formatted,
  };
}

function sanitizeLocalityToken(value: string | null | undefined): string | null {
  const cleaned = cleanText(value);
  if (!cleaned) return null;
  // Defensively strip any digits so street numbers or postal codes never leak.
  const withoutDigits = cleaned.replace(/\d+/g, '').replace(/\s+/g, ' ').trim();
  return withoutDigits || null;
}

/**
 * Returns a privacy-safe masked address preview showing ONLY generalized
 * city/province (never street name, house number, floor, apartment, barrio,
 * or postal code). Falls back to `maskOfficialAddress` if only a free-text
 * address string is available.
 */
export function maskRenaperLocationPreview(input: {
  ciudad?: string | null;
  municipio?: string | null;
  provincia?: string | null;
  calle?: string | null;
  numero?: string | null;
  address?: string | null;
}): string | null {
  const city = sanitizeLocalityToken(input.ciudad) ?? sanitizeLocalityToken(input.municipio);
  const province = sanitizeLocalityToken(input.provincia);
  const localityParts: string[] = [];
  if (city) {
    localityParts.push(city);
  }
  if (province) {
    const normalizedProvince = province.toLowerCase();
    const normalizedCity = city?.toLowerCase();
    if (normalizedProvince !== normalizedCity) {
      localityParts.push(province);
    }
  }

  if (localityParts.length > 0) {
    return `*** · ${localityParts.join(', ')}`;
  }

  if (input.address) {
    const masked = maskOfficialAddress(input.address);
    return masked || null;
  }

  if (cleanText(input.calle) || cleanText(input.numero)) {
    return '*** (domicilio protegido)';
  }

  return null;
}

export function buildSanitizedEventualRenaperPreview(
  result: OfficialIdentityResult,
  requestedDni: string,
  requestedSexCode: 'F' | 'M' | 'X',
  checkedAt = new Date().toISOString(),
): EventualRenaperLookupResponse {
  const person = result.person;
  if (!returnedRenaperDocumentMatches(requestedDni, person.numeroDocumento)) {
    return {
      matched: false,
      fallbackToManual: true,
      identityStatus: 'mismatch',
      source: RENAPER_IDENTITY_SOURCE,
      checkedAt,
      reason: 'document_mismatch',
    };
  }

  const officialFullName = [cleanText(person.nombres), cleanText(person.apellido)]
    .filter(Boolean)
    .join(' ')
    .trim();

  if (!officialFullName) {
    return {
      matched: false,
      fallbackToManual: true,
      identityStatus: 'unverified',
      source: RENAPER_IDENTITY_SOURCE,
      checkedAt,
      reason: 'not_found',
    };
  }

  const resolvedSex = normalizeGenderAndRenaperSex(person.sexo);
  const effectiveSexCode = resolvedSex.sexCode ?? requestedSexCode;
  const effectiveGender =
    resolvedSex.gender ??
    (effectiveSexCode === 'F' ? 'female' : effectiveSexCode === 'M' ? 'male' : 'other');
  const rawCuilDigits = String(person.cuil ?? '').replace(/\D/g, '');
  const hasValidCuil = rawCuilDigits.length === 11;
  const birthDate = normalizeRenaperBirthDate(person.fechaNacimiento);
  const structuredAddress = buildStructuredRenaperAddress(person);
  const maskedAddress = maskRenaperLocationPreview(person);
  const coverageName = cleanText(result.coverages?.[0]?.cobertura);

  return {
    matched: true,
    fallbackToManual: false,
    identityStatus: hasValidCuil && effectiveSexCode ? 'verified_renaper' : 'pending',
    source: RENAPER_IDENTITY_SOURCE,
    checkedAt,
    officialFullName,
    maskedDni: maskDniForPreview(person.numeroDocumento ?? requestedDni),
    sex: effectiveSexCode,
    gender: effectiveGender,
    birthDate,
    maskedCuil: hasValidCuil ? maskCuilForPreview(rawCuilDigits) : null,
    hasCuil: hasValidCuil,
    maskedAddress,
    hasAddress: Boolean(structuredAddress),
    coverageName,
    photoAvailable: isOfficialPhotoAvailable(person.foto),
  };
}

/**
 * Produces strictly zero-PII audit metadata:
 * NEVER contains full address, street, house number, raw CUIL, raw DNI,
 * birth date, or official photo bytes.
 */
export function redactRenaperAuditMetadata(
  input: EventualRenaperAuditInput,
): Record<string, string | boolean | null> {
  return {
    actor_doctor_id: input.actorDoctorId,
    actor_role: 'doctor',
    care_country: input.careCountry,
    dni_masked: maskDniForPreview(input.dni),
    sex_code: input.sexCode ?? null,
    outcome: input.outcome,
    identity_status: input.identityStatus,
    identity_source: input.identitySource ?? null,
    has_address: input.hasAddress,
    has_cuil: input.hasCuil,
    ...(typeof input.reused === 'boolean' ? { reused: input.reused } : {}),
    ...(input.reason ? { reason: input.reason } : {}),
  };
}

export async function recordEventualRenaperAudit(
  admin: SupabaseClient,
  input: EventualRenaperAuditInput,
): Promise<boolean> {
  const metadata = redactRenaperAuditMetadata(input);
  logger.info(`[eventual-renaper] ${input.action}`, metadata);

  try {
    const tableRef = admin.from('audit_logs') as unknown as {
      insert?: (payload: Record<string, unknown>) => Promise<{ error: unknown }>;
    };
    if (typeof tableRef?.insert !== 'function') return false;
    const { error } = await tableRef.insert({
      user_id: input.actorUserId,
      action: input.action,
      resource_type: 'patient_identity_lookup',
      resource_id: input.patientId ?? null,
      metadata,
    });
    if (error) {
      logger.warn('[eventual-renaper] audit_logs insert failed', {
        action: input.action,
        actor_doctor_id: input.actorDoctorId,
        outcome: input.outcome,
      });
      return false;
    }
    return true;
  } catch {
    logger.warn('[eventual-renaper] audit_logs insert threw', {
      action: input.action,
      actor_doctor_id: input.actorDoctorId,
      outcome: input.outcome,
    });
    return false;
  }
}

export async function persistEventualPatientOfficialIdentity(input: {
  admin: SupabaseClient;
  patientId: string;
  userId?: string | null;
  dni: string;
  result: OfficialIdentityResult;
  declaredName?: string | null;
}): Promise<{
  identityStatus: PatientIdentityStatus;
  officialFullName: string | null;
  birthDate: string | null;
  gender: 'female' | 'male' | 'other' | null;
  maskedCuil: string | null;
  maskedAddress: string | null;
  hasAddress: boolean;
  hasCuil: boolean;
  coverageName: string | null;
}> {
  const persisted = await persistOfficialIdentityResult({
    supabase: input.admin,
    result: input.result,
    dni: input.dni,
    patientId: input.patientId,
    userId: input.userId ?? null,
    declaredName: input.declaredName ?? null,
    syncProfileName: Boolean(input.userId),
  });

  const structuredAddress = buildStructuredRenaperAddress(input.result.person);
  if (structuredAddress) {
    const patientsTable = input.admin.from('patients') as unknown as {
      update?: (values: Record<string, unknown>) => {
        eq: (column: string, value: string) => Promise<{ error: { code?: string; message?: string } | null }>;
      };
    };
    if (typeof patientsTable?.update === 'function') {
      const { error: addrErr } = await patientsTable
        .update({
          address: structuredAddress.formatted,
          official_address: structuredAddress,
        })
        .eq('id', input.patientId);

      // Compatibility before migration 20261231010000_eventual_patient_renaper_identity.sql is applied:
      // if `official_address` does not exist yet (SQLSTATE 42703), still persist `address`.
      if (addrErr) {
        const msg = String(addrErr.message ?? '');
        if (addrErr.code === '42703' || msg.includes('official_address')) {
          await patientsTable
            .update({ address: structuredAddress.formatted })
            .eq('id', input.patientId);
        }
      }
    }
  }

  const normalizedGender =
    persisted.gender === 'F'
      ? 'female'
      : persisted.gender === 'M'
        ? 'male'
        : persisted.gender === 'X'
          ? 'other'
          : null;

  return {
    identityStatus: persisted.identityStatus,
    officialFullName: persisted.officialFullName,
    birthDate: persisted.birthDate,
    gender: normalizedGender,
    maskedCuil: maskCuilForPreview(persisted.cuil),
    maskedAddress: maskRenaperLocationPreview(input.result.person),
    hasAddress: Boolean(structuredAddress),
    hasCuil: Boolean(persisted.cuil),
    coverageName: persisted.pucoCoverageName,
  };
}
