import { validateAndNormalizeDoctorSocialUrl } from './public-social-links';

export const PUBLIC_SITE_ORIGIN = 'https://www.autamedica.com';

export const DOCTOR_UUID_SUFFIX_REGEX =
  /(?:^|-)([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i;

export const RESERVED_DOCTOR_SLUGS = new Set([
  'receta-electronica',
  'prescricao-eletronica',
  'index',
  'directorio',
  'buscar',
  'nuevo',
  'editar',
]);

export type PublicLicense = {
  license_type?: string | null;
  license_number?: string | null;
};

export type PublicProfileViewData = {
  id?: string;
  care_country: 'AR' | 'BR';
  first_name?: string | null;
  last_name?: string | null;
  avatar_url?: string | null;
  specialty?: string | null;
  subspecialty?: string | null;
  bio?: string | null;
  years_experience?: number | null;
  public_profile_accepts_consultations?: boolean | null;
  public_profile_headline?: string | null;
  public_profile_slug?: string | null;
  public_profile_published_at?: string | null;
  public_profile_updated_at?: string | null;
  education?: unknown;
  certifications?: unknown;
  clinical_focus_areas?: unknown;
  professional_experience?: unknown;
  academic_activity?: unknown;
  languages?: unknown;
  uf_brazil?: string | null;
  enrollment_jurisdiction?: string | null;
  rqe_number?: string | null;
  licenses?: unknown;
  same_as?: unknown;
  testimonials?: unknown;
  vademecum_validations?: unknown;
};

export type PublicDoctorPricingRow = {
  country_code?: string | null;
  currency?: string | null;
  consultation_price_minor?: number | null;
};

export type PublicDoctorConsultationOffer = {
  priceMinor: number;
  currency: 'ARS' | 'BRL';
  serviceName: string;
  url: string;
};

export type PublicDoctorAvailabilitySlot = {
  day_of_week: number;
  start_time: string;
  end_time: string;
  slot_duration?: number | null;
  updated_at?: string | null;
};

export type SchemaOpeningHoursSpecification = {
  '@type': 'OpeningHoursSpecification';
  dayOfWeek: string;
  opens: string;
  closes: string;
};

export type PublicDoctorHreflangAlternate = {
  lang: string;
  href: string;
};

// The shortest configured dispatch heartbeat window is 30 s (#1048).
// Only the country RPC determines whether the service has capacity.
const LIVE_PRESENCE_WINDOW_MS = 30_000;

export type PublicDoctorDutyStatusRow = {
  is_on_duty?: boolean | null;
  last_heartbeat_at?: string | null;
};

export type PublicDoctorPresenceRow = {
  last_seen_at?: string | null;
};

export type PublicDoctorLiveStatus = {
  badgeLabel: string;
  expiresAt: number;
};

export function slugifyDoctorSegment(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export function buildPublicPhysicianEntityId(canonicalUrl: string): string {
  const cleanUrl = canonicalUrl.trim().replace(/#.*$/, '');
  return cleanUrl ? `${cleanUrl}#physician` : '';
}

export function hasDoctorProfileUuidHref(href: string): boolean {
  const candidate = href.trim();
  if (!candidate) return false;
  return /(?:^|\/)(?:ar|br)\/medicos\/[^/?#]*[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(?:$|[/?#])/i.test(
    candidate,
  );
}

export function formatValidationPairAnchorLabel(
  entry: Pick<PublicDoctorValidationEntry, 'drug_a_name_es' | 'target_name_es'>,
): string {
  const drugA = entry.drug_a_name_es.replace(/\s+/g, ' ').trim();
  const target = entry.target_name_es.replace(/\s+/g, ' ').trim();
  if (!drugA || !target) return '';
  return `${drugA} + ${target}`;
}

export function hasCompleteDrugPairAnchor(
  anchorText: string,
  expectedPair?: Pick<PublicDoctorValidationEntry, 'drug_a_name_es' | 'target_name_es'>,
): boolean {
  const normalized = anchorText.replace(/\s+/g, ' ').trim();
  if (!normalized) return false;
  const parts = normalized
    .split(/\s*(?:\+|↔)\s*/)
    .map((part) => part.trim())
    .filter((part) => part.length >= 2);
  if (parts.length < 2) return false;

  if (!expectedPair) return true;
  const expectedA = expectedPair.drug_a_name_es.replace(/\s+/g, ' ').trim().toLocaleLowerCase('es-AR');
  const expectedTarget = expectedPair.target_name_es.replace(/\s+/g, ' ').trim().toLocaleLowerCase('es-AR');
  if (!expectedA || !expectedTarget) return false;
  const lowerAnchor = normalized.toLocaleLowerCase('es-AR');
  return lowerAnchor.includes(expectedA) && lowerAnchor.includes(expectedTarget);
}

export function extractLegacyDoctorUuid(rawSlug: string): string | null {
  const match = rawSlug.trim().match(DOCTOR_UUID_SUFFIX_REGEX);
  return match?.[1] ? match[1].toLowerCase() : null;
}

export function isValidCleanDoctorSlug(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 120) return false;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(trimmed)) return false;
  if (RESERVED_DOCTOR_SLUGS.has(trimmed)) return false;
  return !DOCTOR_UUID_SUFFIX_REGEX.test(trimmed);
}

export function buildCleanDoctorBaseSlug(doctor: {
  first_name?: string | null;
  last_name?: string | null;
  full_name?: string | null;
}): string {
  const rawName = (doctor.full_name ?? '').trim()
    || [doctor.first_name, doctor.last_name]
      .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
      .map((part) => part.trim())
      .join(' ');
  let slug = slugifyDoctorSegment(rawName).slice(0, 108).replace(/-+$/g, '');
  if (!slug) slug = 'medico';
  if (RESERVED_DOCTOR_SLUGS.has(slug)) slug = `${slug}-medico`;
  if (DOCTOR_UUID_SUFFIX_REGEX.test(slug)) slug = 'medico';
  return slug;
}

export function buildCleanDoctorProfileHref(doctor: {
  care_country: 'AR' | 'BR';
  public_profile_slug?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  full_name?: string | null;
}): string {
  const slug = isValidCleanDoctorSlug(doctor.public_profile_slug)
    ? doctor.public_profile_slug.trim()
    : buildCleanDoctorBaseSlug(doctor);
  return `/${doctor.care_country.toLowerCase()}/medicos/${slug}`;
}

export function resolveCleanDoctorSlugs<
  T extends {
    id: string;
    care_country: 'AR' | 'BR';
    public_profile_slug?: string | null;
    first_name?: string | null;
    last_name?: string | null;
    full_name?: string | null;
  },
>(doctors: readonly T[]): Array<T & { clean_slug: string; href: string }> {
  const usedByCountry: Record<'AR' | 'BR', Set<string>> = {
    AR: new Set(),
    BR: new Set(),
  };

  for (const doctor of doctors) {
    if (isValidCleanDoctorSlug(doctor.public_profile_slug)) {
      usedByCountry[doctor.care_country].add(doctor.public_profile_slug.trim());
    }
  }

  const assignedByCountry: Record<'AR' | 'BR', Set<string>> = {
    AR: new Set(),
    BR: new Set(),
  };

  return doctors.map((doctor) => {
    const country = doctor.care_country;
    const assigned = assignedByCountry[country];
    const persisted = isValidCleanDoctorSlug(doctor.public_profile_slug)
      ? doctor.public_profile_slug.trim()
      : null;

    let cleanSlug: string;
    if (persisted && !assigned.has(persisted)) {
      cleanSlug = persisted;
    } else {
      const reserved = usedByCountry[country];
      const base = persisted ?? buildCleanDoctorBaseSlug(doctor);
      cleanSlug = base;
      let suffixNum = 1;
      while (assigned.has(cleanSlug) || (!persisted && reserved.has(cleanSlug)) || RESERVED_DOCTOR_SLUGS.has(cleanSlug)) {
        suffixNum += 1;
        const suffix = `-${suffixNum}`;
        const head = base.slice(0, 120 - suffix.length).replace(/-+$/g, '') || 'medico';
        cleanSlug = `${head}${suffix}`;
      }
      reserved.add(cleanSlug);
    }

    assigned.add(cleanSlug);
    return {
      ...doctor,
      clean_slug: cleanSlug,
      href: `/${country.toLowerCase()}/medicos/${cleanSlug}`,
    };
  });
}

export type PublicDoctorValidationEntry = {
  interaction_id: string;
  slug: string;
  drug_a_name_es: string;
  drug_a_monograph_status?: string | null;
  target_type: 'drug' | 'family';
  target_name_es: string;
  target_monograph_status?: string | null;
  severity_tier: string;
  verdict: 'correct' | 'correct_with_nuance' | 'incorrect';
  nuance_comment: string | null;
  validated_at?: string;
  updated_at?: string;
};

export type PublicDoctorValidationsSummary = {
  total_active: number;
  last_validated_at: string | null;
  recent: PublicDoctorValidationEntry[];
};

export type EditorialEntry = {
  title: string;
  institution?: string;
  period?: string;
  detail?: string;
};

const NAME_LOWERCASE_CONNECTORS = new Set([
  'da', 'de', 'do', 'dos', 'das', 'del', 'la', 'las', 'los', 'y', 'e',
]);

const PT_SPECIALTY_MAP: Record<string, string> = {
  'medicina general': 'Clínica Médica',
  'clinica medica': 'Clínica Médica',
  'clínica médica': 'Clínica Médica',
  'pediatria': 'Pediatria',
  'pediatría': 'Pediatria',
  'cardiologia': 'Cardiologia',
  'cardiología': 'Cardiologia',
  'psiquiatria': 'Psiquiatria',
  'psiquiatría': 'Psiquiatria',
  'dermatologia': 'Dermatologia',
  'dermatología': 'Dermatologia',
  'ginecologia': 'Ginecologia',
  'ginecología': 'Ginecologia',
  'traumatologia': 'Ortopedia e Traumatologia',
  'traumatología': 'Ortopedia e Traumatologia',
  'neurologia': 'Neurologia',
  'neurología': 'Neurologia',
  'oftalmologia': 'Oftalmologia',
  'oftalmología': 'Oftalmologia',
};

function objectEntries(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  return value && typeof value === 'object' ? [value] : [];
}

function firstString(record: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
}

function parseDelimitedEditorialString(raw: string): EditorialEntry {
  const trimmed = raw.trim();
  const separator = trimmed.includes(' — ') ? ' — ' : trimmed.includes(' - ') ? ' - ' : null;
  if (!separator) return { title: trimmed };

  const parts = trimmed.split(separator).map((part) => part.trim()).filter(Boolean);
  if (parts.length < 2) return { title: trimmed };
  if (parts.length === 2) {
    return { title: parts[0], institution: parts[1] };
  }
  return {
    title: parts[0],
    institution: parts.slice(1, -1).join(' — '),
    period: parts[parts.length - 1],
  };
}

export function formatDisplayName(firstName?: string | null, lastName?: string | null): string {
  const joined = [firstName, lastName]
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .map((part) => part.trim())
    .join(' ')
    .replace(/\s+/g, ' ');
  if (!joined) return '';

  const hasLowercase = /[a-záéíóúàèìòùâêîôûãõäëïöüçñ]/.test(joined);
  if (hasLowercase) return joined;

  return joined
    .split(' ')
    .map((word, index) => {
      const lower = word.toLocaleLowerCase('es-AR');
      if (index > 0 && NAME_LOWERCASE_CONNECTORS.has(lower)) return lower;
      return lower.charAt(0).toLocaleUpperCase('es-AR') + lower.slice(1);
    })
    .join(' ');
}

export function formatSpecialtyLabel(specialty?: string | null, isPortuguese = false): string {
  const clean = typeof specialty === 'string' ? specialty.trim() : '';
  if (!clean || !isPortuguese) return clean;
  const mapped = PT_SPECIALTY_MAP[clean.toLocaleLowerCase('es-AR')];
  return mapped ?? clean;
}

export function dedupeCertificationsAgainstFocus(
  certifications: EditorialEntry[],
  clinicalFocusAreas: string[],
): EditorialEntry[] {
  if (!certifications.length || !clinicalFocusAreas.length) return certifications;
  const normalizedFocus = new Set(
    clinicalFocusAreas.map((area) => area.trim().toLocaleLowerCase('es-AR')),
  );
  return certifications.filter((entry) => {
    const normalizedTitle = entry.title.trim().toLocaleLowerCase('es-AR');
    return Boolean(entry.institution || entry.period || entry.detail || !normalizedFocus.has(normalizedTitle));
  });
}

export function shouldShowConsultationCta(profile: PublicProfileViewData): boolean {
  return profile.public_profile_accepts_consultations !== false;
}

export function toEditorialEntries(value: unknown): EditorialEntry[] {
  return objectEntries(value).flatMap((item): EditorialEntry[] => {
    if (typeof item === 'string') {
      const title = item.trim();
      return title ? [parseDelimitedEditorialString(title)] : [];
    }
    if (!item || typeof item !== 'object' || Array.isArray(item)) return [];

    const record = item as Record<string, unknown>;
    const title = firstString(record, ['title', 'name', 'degree', 'program', 'position', 'role', 'course']);
    const institution = firstString(record, ['institution', 'university', 'organization', 'hospital', 'employer', 'issuer']);
    const period = firstString(record, ['period', 'year', 'date', 'dates']);
    const detail = firstString(record, ['description', 'detail', 'specialty', 'focus']);
    if (!title && !institution && !detail) return [];
    return [{ title: title || institution || detail, institution: institution || undefined, period: period || undefined, detail: detail || undefined }];
  });
}

export function toStringEntries(value: unknown): string[] {
  return objectEntries(value).flatMap((item): string[] => {
    if (typeof item === 'string' && item.trim()) return [item.trim()];
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      const value = firstString(item as Record<string, unknown>, ['title', 'name', 'label', 'focus', 'description']);
      return value ? [value] : [];
    }
    return [];
  });
}

export function getPublicProfileCredentials(profile: PublicProfileViewData): {
  licenses: string[];
  rqe: string;
  verified: boolean;
} {
  const source = objectEntries(profile.licenses);
  const licenses = source.flatMap((entry): string[] => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return [];
    const row = entry as PublicLicense;
    const type = typeof row.license_type === 'string' ? row.license_type.trim().toUpperCase() : '';
    const number = typeof row.license_number === 'string' ? row.license_number.trim() : '';
    if (!number) return [];
    if (profile.care_country === 'BR' && type === 'CRM') {
      const uf = typeof profile.uf_brazil === 'string' ? profile.uf_brazil.trim().toUpperCase() : '';
      return [uf ? 'CRM/' + uf + ' ' + number : 'CRM ' + number];
    }
    if (profile.care_country === 'AR' && (type === 'MN' || type === 'MP')) {
      return [type + ' ' + number];
    }
    return [];
  });
  return {
    licenses,
    rqe: profile.care_country === 'BR' && typeof profile.rqe_number === 'string'
      ? profile.rqe_number.trim()
      : '',
    verified: licenses.length > 0,
  };
}

export function getVisibleProfileSections(profile: PublicProfileViewData): {
  practice: boolean;
  education: boolean;
  experience: boolean;
  academic: boolean;
  verification: boolean;
} {
  return {
    practice: Boolean(
      (typeof profile.bio === 'string' && profile.bio.trim())
      || toStringEntries(profile.clinical_focus_areas).length,
    ),
    education: toEditorialEntries(profile.education).length > 0
      || toEditorialEntries(profile.certifications).length > 0,
    experience: (typeof profile.years_experience === 'number' && profile.years_experience > 0)
      || toEditorialEntries(profile.professional_experience).length > 0,
    academic: toEditorialEntries(profile.academic_activity).length > 0,
    verification: getPublicProfileCredentials(profile).verified,
  };
}


export type PublicTestimonial = {
  comment: string;
  created_at?: string;
};

export function toVerifiedTestimonials(value: unknown): PublicTestimonial[] {
  return objectEntries(value).flatMap((item): PublicTestimonial[] => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
    const record = item as Record<string, unknown>;
    // The public profile RPC filters for approved reviews of completed visits.
    // Its legacy {comment, created_at} payload has no individual publication consent.
    if (record.public_consent !== true) return [];
    const comment = typeof record.comment === 'string' ? record.comment.trim() : '';
    if (!comment) return [];
    return [{
      comment,
      created_at: typeof record.created_at === 'string' ? record.created_at : undefined,
    }];
  });
}

export function isTestimonialsEnabled(
  country: 'AR' | 'BR',
  flags: Partial<Record<'AR' | 'BR', boolean>>,
): boolean {
  return flags[country] === true;
}

export function shouldShowTestimonials(
  profile: PublicProfileViewData,
  flags: Partial<Record<'AR' | 'BR', boolean>>,
): boolean {
  return getPublicDoctorTestimonials({ profile, testimonialFlags: flags }).length > 0;
}

/** Shared allowlist for the visible comments and the Physician JSON-LD. */
export function getPublicDoctorTestimonials(input: {
  profile: PublicProfileViewData;
  testimonialFlags?: Partial<Record<'AR' | 'BR', boolean>>;
  isFounderCurator?: boolean;
}): PublicTestimonial[] {
  const { profile, testimonialFlags = {}, isFounderCurator } = input;
  if (isFounderCurator || !isTestimonialsEnabled(profile.care_country, testimonialFlags)) return [];
  return toVerifiedTestimonials(profile.testimonials);
}

export function formatPublicReviewDate(iso?: string, isPortuguese = false): string {
  if (typeof iso !== 'string' || !iso.trim()) return '';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleDateString(isPortuguese ? 'pt-BR' : 'es-AR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function liveExpiry(iso: string | null | undefined, nowMs: number): number | null {
  if (typeof iso !== 'string') return null;
  const timestamp = Date.parse(iso);
  const expiresAt = timestamp + LIVE_PRESENCE_WINDOW_MS;
  return timestamp <= nowMs && expiresAt > nowMs ? expiresAt : null;
}

/** Presence describes the doctor. Country capacity never implies an individual booking. */
export function resolvePublicDoctorLiveAvailability(input: {
  careCountry: 'AR' | 'BR';
  acceptsConsultations: boolean;
  isFounderCurator?: boolean;
  dutyStatus?: PublicDoctorDutyStatusRow | null;
  presence?: PublicDoctorPresenceRow | null;
  countryOnDutyCapacity?: unknown;
  nowMs?: number;
}): PublicDoctorLiveStatus[] {
  if (!input.acceptsConsultations || input.isFounderCurator) return [];

  const nowMs = input.nowMs ?? Date.now();
  const isPt = input.careCountry === 'BR';
  const statuses: PublicDoctorLiveStatus[] = [];
  const dutyExpiry = input.dutyStatus?.is_on_duty === true
    ? liveExpiry(input.dutyStatus.last_heartbeat_at, nowMs)
    : null;
  const presenceExpiry = liveExpiry(input.presence?.last_seen_at, nowMs);

  if (dutyExpiry !== null) {
    statuses.push({
      badgeLabel: isPt ? 'Profissional de plantão' : 'Profesional de guardia',
      expiresAt: dutyExpiry,
    });
  } else if (presenceExpiry !== null) {
    statuses.push({
      badgeLabel: isPt ? 'Profissional online' : 'Profesional en línea',
      expiresAt: presenceExpiry,
    });
  }

  const capacity = input.countryOnDutyCapacity;
  if (typeof capacity === 'number' && Number.isInteger(capacity) && capacity > 0) {
    statuses.push({
      badgeLabel: isPt ? 'Plantão ativo no Brasil' : 'Guardia activa en Argentina',
      expiresAt: nowMs + LIVE_PRESENCE_WINDOW_MS,
    });
  }
  return statuses;
}

export function formatJurisdictionLocation(
  profile: Pick<PublicProfileViewData, 'care_country' | 'uf_brazil' | 'enrollment_jurisdiction'>,
  _isPortuguese = false,
): string {
  if (profile.care_country === 'BR') {
    const uf = typeof profile.uf_brazil === 'string' ? profile.uf_brazil.trim().toUpperCase() : '';
    return uf ? `${uf}, Brasil` : 'Brasil';
  }
  const jurisdiction = typeof profile.enrollment_jurisdiction === 'string'
    ? profile.enrollment_jurisdiction.trim()
    : '';
  return jurisdiction ? `${jurisdiction}, Argentina` : 'Argentina';
}

const LANGUAGE_CANONICAL_MAP: Record<string, { es: string; pt: string }> = {
  spanish: { es: 'Español', pt: 'Espanhol' },
  espanol: { es: 'Español', pt: 'Espanhol' },
  espanhol: { es: 'Español', pt: 'Espanhol' },
  es: { es: 'Español', pt: 'Espanhol' },
  'es-ar': { es: 'Español', pt: 'Espanhol' },
  'es-es': { es: 'Español', pt: 'Espanhol' },
  'es-419': { es: 'Español', pt: 'Espanhol' },
  portuguese: { es: 'Portugués', pt: 'Português' },
  portugues: { es: 'Portugués', pt: 'Português' },
  pt: { es: 'Portugués', pt: 'Português' },
  'pt-br': { es: 'Portugués', pt: 'Português' },
  'pt-pt': { es: 'Portugués', pt: 'Português' },
  english: { es: 'Inglés', pt: 'Inglês' },
  ingles: { es: 'Inglés', pt: 'Inglês' },
  en: { es: 'Inglés', pt: 'Inglês' },
  'en-us': { es: 'Inglés', pt: 'Inglês' },
  'en-gb': { es: 'Inglés', pt: 'Inglês' },
  italian: { es: 'Italiano', pt: 'Italiano' },
  italiano: { es: 'Italiano', pt: 'Italiano' },
  it: { es: 'Italiano', pt: 'Italiano' },
  french: { es: 'Francés', pt: 'Francês' },
  frances: { es: 'Francés', pt: 'Francês' },
  fr: { es: 'Francés', pt: 'Francês' },
  german: { es: 'Alemán', pt: 'Alemão' },
  aleman: { es: 'Alemán', pt: 'Alemão' },
  alemao: { es: 'Alemán', pt: 'Alemão' },
  de: { es: 'Alemán', pt: 'Alemão' },
};

function normalizeLookupKey(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

export function normalizeRealLanguages(value: unknown, isPortuguese = false): string[] {
  const entries = toStringEntries(value);
  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of entries) {
    const key = normalizeLookupKey(raw);
    if (!key) continue;
    const mapped = LANGUAGE_CANONICAL_MAP[key];
    const label = mapped ? (isPortuguese ? mapped.pt : mapped.es) : raw.trim();
    const dedupeKey = normalizeLookupKey(label);
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    result.push(label);
  }

  return result;
}

export function formatYearsExperienceBadge(years: number, isPortuguese = false): string {
  const normalized = Number.isFinite(years) ? Math.trunc(years) : 0;
  if (normalized <= 0) return '';
  if (normalized === 1) return isPortuguese ? '1 ano' : '1 año';
  return isPortuguese ? `${normalized} anos` : `${normalized} años`;
}

export function formatYearsExperiencePill(years: number, isPortuguese = false): string {
  const normalized = Number.isFinite(years) ? Math.trunc(years) : 0;
  if (normalized <= 0) return '';
  if (normalized === 1) return isPortuguese ? '1 ano de atuação' : '1 año de trayectoria';
  return isPortuguese ? `${normalized} anos de atuação` : `${normalized} años de trayectoria`;
}

function formatThousandsWithDots(integerValue: number): string {
  return String(Math.trunc(integerValue)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function formatSchemaDecimalPrice(priceMinor: number): string {
  const safeMinor = Math.max(0, Math.trunc(priceMinor));
  const major = Math.floor(safeMinor / 100);
  const cents = safeMinor % 100;
  return cents === 0 ? String(major) : `${major}.${String(cents).padStart(2, '0')}`;
}

export function formatConsultationOfferPrice(
  offer: Pick<PublicDoctorConsultationOffer, 'priceMinor' | 'currency'>,
): string {
  const safeMinor = Math.max(0, Math.trunc(offer.priceMinor));
  const major = Math.floor(safeMinor / 100);
  const cents = safeMinor % 100;
  const formattedMajor = formatThousandsWithDots(major);
  const amount = cents === 0 ? formattedMajor : `${formattedMajor},${String(cents).padStart(2, '0')}`;
  return offer.currency === 'BRL' ? `R$ ${amount}` : `ARS ${amount}`;
}

export function resolvePublicConsultationOffer(input: {
  careCountry: 'AR' | 'BR';
  acceptsConsultations: boolean;
  isFounderCurator?: boolean;
  isPortuguese?: boolean;
  pricingRow?: PublicDoctorPricingRow | null;
}): PublicDoctorConsultationOffer | null {
  if (!input.acceptsConsultations || input.isFounderCurator || !input.pricingRow) {
    return null;
  }

  const expectedCurrency = input.careCountry === 'BR' ? 'BRL' : 'ARS';
  const rowCountry = typeof input.pricingRow.country_code === 'string'
    ? input.pricingRow.country_code.trim().toUpperCase()
    : input.careCountry;
  const rowCurrency = typeof input.pricingRow.currency === 'string'
    ? input.pricingRow.currency.trim().toUpperCase()
    : '';
  const priceMinor = typeof input.pricingRow.consultation_price_minor === 'number'
    ? input.pricingRow.consultation_price_minor
    : Number.NaN;

  if (
    rowCountry !== input.careCountry
    || rowCurrency !== expectedCurrency
    || !Number.isInteger(priceMinor)
    || priceMinor <= 0
  ) {
    return null;
  }

  return {
    priceMinor,
    currency: expectedCurrency,
    serviceName: input.isPortuguese
      ? 'Consulta médica de plantão online'
      : 'Consulta médica de guardia online',
    url: `${PUBLIC_SITE_ORIGIN}/consulta-medica-online`,
  };
}

const SCHEMA_DAYS_BY_INDEX = [
  'https://schema.org/Sunday',
  'https://schema.org/Monday',
  'https://schema.org/Tuesday',
  'https://schema.org/Wednesday',
  'https://schema.org/Thursday',
  'https://schema.org/Friday',
  'https://schema.org/Saturday',
] as const;

const DISPLAY_DAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

const DAY_LABELS_ES: Record<string, string> = {
  'https://schema.org/Monday': 'Lunes',
  'https://schema.org/Tuesday': 'Martes',
  'https://schema.org/Wednesday': 'Miércoles',
  'https://schema.org/Thursday': 'Jueves',
  'https://schema.org/Friday': 'Viernes',
  'https://schema.org/Saturday': 'Sábado',
  'https://schema.org/Sunday': 'Domingo',
};

const DAY_LABELS_PT: Record<string, string> = {
  'https://schema.org/Monday': 'Segunda',
  'https://schema.org/Tuesday': 'Terça',
  'https://schema.org/Wednesday': 'Quarta',
  'https://schema.org/Thursday': 'Quinta',
  'https://schema.org/Friday': 'Sexta',
  'https://schema.org/Saturday': 'Sábado',
  'https://schema.org/Sunday': 'Domingo',
};

function normalizeHourMinute(value: unknown): string {
  if (typeof value !== 'string') return '';
  const match = value.trim().match(/^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/);
  return match ? `${match[1]}:${match[2]}` : '';
}

/**
 * Converts real doctor-saved `doctor_availability` rows into Schema.org
 * `OpeningHoursSpecification` nodes, rejecting the automatic 7-day 00:00-23:59
 * template so unconfigured schedules are never published as real availability.
 */
export function buildRealOpeningHoursSpecification(
  rows: unknown,
): SchemaOpeningHoursSpecification[] {
  if (!Array.isArray(rows) || rows.length === 0) return [];

  const parsed: Array<{ dayIndex: number; opens: string; closes: string }> = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
    const slot = row as Partial<PublicDoctorAvailabilitySlot>;
    const dayIndex = typeof slot.day_of_week === 'number' && Number.isInteger(slot.day_of_week)
      ? slot.day_of_week
      : -1;
    if (dayIndex < 0 || dayIndex > 6) continue;
    const opens = normalizeHourMinute(slot.start_time);
    const closes = normalizeHourMinute(slot.end_time);
    if (!opens || !closes || opens >= closes) continue;
    if (slot.slot_duration != null && (!Number.isFinite(slot.slot_duration) || slot.slot_duration <= 0)) {
      continue;
    }
    parsed.push({ dayIndex, opens, closes });
  }

  if (parsed.length === 0) return [];

  // Mirror clinical-approval.ts: the automatic 7-day 24h template is not a real schedule.
  if (parsed.length >= 7 && parsed.every((slot) => slot.opens === '00:00' && slot.closes === '23:59')) {
    return [];
  }

  const seen = new Set<string>();
  const deduped = parsed
    .filter((slot) => {
      const key = `${slot.dayIndex}|${slot.opens}|${slot.closes}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => (
      a.dayIndex - b.dayIndex
      || a.opens.localeCompare(b.opens)
      || a.closes.localeCompare(b.closes)
    ));

  return deduped.map((slot) => ({
    '@type': 'OpeningHoursSpecification',
    dayOfWeek: SCHEMA_DAYS_BY_INDEX[slot.dayIndex],
    opens: slot.opens,
    closes: slot.closes,
  }));
}

export function formatOpeningHoursSummary(
  specs: readonly SchemaOpeningHoursSpecification[],
  isPortuguese = false,
): Array<{ dayLabel: string; range: string }> {
  if (!specs.length) return [];
  const labels = isPortuguese ? DAY_LABELS_PT : DAY_LABELS_ES;
  const byDay = new Map<string, string[]>();

  for (const spec of specs) {
    const list = byDay.get(spec.dayOfWeek) ?? [];
    list.push(`${spec.opens}–${spec.closes}`);
    byDay.set(spec.dayOfWeek, list);
  }

  const ordered: Array<{ dayLabel: string; range: string }> = [];
  for (const dayIndex of DISPLAY_DAY_ORDER) {
    const schemaDay = SCHEMA_DAYS_BY_INDEX[dayIndex];
    const ranges = byDay.get(schemaDay);
    if (!ranges?.length) continue;
    ordered.push({
      dayLabel: labels[schemaDay] ?? schemaDay,
      range: ranges.join(', '),
    });
  }
  return ordered;
}

const TRACKING_QUERY_PARAMS = new Set([
  'trk',
  'fbclid',
  'gclid',
  'mc_cid',
  'mc_eid',
  'igsh',
  'hl',
  'ref',
]);

function sameAsDedupeKey(url: string): string {
  return url.replace(/\/+$/, '').toLowerCase();
}

function isAllowedSameAsUrl(url: URL): boolean {
  if (url.protocol !== 'https:') return false;
  const host = url.hostname.toLowerCase();
  if (host === 'autamedica.com' || host.endsWith('.autamedica.com')) return false;

  if (
    host === 'linkedin.com'
    || host === 'www.linkedin.com'
    || host === 'm.linkedin.com'
    || host === 'ar.linkedin.com'
    || host === 'br.linkedin.com'
    || host === 'es.linkedin.com'
    || host === 'pt.linkedin.com'
  ) {
    return validateAndNormalizeDoctorSocialUrl('linkedin', url.toString(), {
      requireExplicitHttps: true,
    }).ok;
  }

  if (host === 'orcid.org' || host === 'www.orcid.org') {
    return /^\/\d{4}-\d{4}-\d{4}-\d{3}[\dX]\/?$/i.test(url.pathname);
  }

  if (host === 'lattes.cnpq.br' || host === 'buscatextual.cnpq.br') {
    return url.pathname.length > 1;
  }

  if (
    host === 'scholar.google.com'
    || host === 'scholar.google.com.ar'
    || host === 'scholar.google.com.br'
  ) {
    return url.pathname.startsWith('/citations');
  }

  if (host === 'researchgate.net' || host === 'www.researchgate.net') {
    return /^\/profile\/[^/]+/.test(url.pathname);
  }

  if (host === 'sisa.msal.gov.ar' || host === 'portal.cfm.org.br') {
    return true;
  }

  return false;
}

/**
 * Keeps only verified, consented external profile URLs on allowlisted
 * professional, academic, social, or medical-registry domains. Never invents links.
 */
export function sanitizeVerifiedSameAsUrls(value: unknown): string[] {
  const candidates = toStringEntries(value);
  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of candidates) {
    try {
      const parsed = new URL(raw);
      let normalized: string | null = null;

      if (parsed.protocol === 'https:') {
        const fb = validateAndNormalizeDoctorSocialUrl('facebook', raw, {
          requireExplicitHttps: true,
        });
        if (fb.ok && fb.url) {
          normalized = fb.url;
        } else {
          const ig = validateAndNormalizeDoctorSocialUrl('instagram', raw, {
            requireExplicitHttps: true,
          });
          if (ig.ok && ig.url) {
            normalized = ig.url;
          }
        }
      }

      if (!normalized) {
        if (!isAllowedSameAsUrl(parsed)) continue;
        for (const key of [...parsed.searchParams.keys()]) {
          const lower = key.toLowerCase();
          if (lower.startsWith('utm_') || TRACKING_QUERY_PARAMS.has(lower)) {
            parsed.searchParams.delete(key);
          }
        }
        parsed.hash = '';
        normalized = parsed.toString();
      }

      const key = sameAsDedupeKey(normalized);
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(normalized);
    } catch {
      continue;
    }
  }

  return result;
}

function isCanonicalAutamedicaUrl(value?: string | null): value is string {
  if (typeof value !== 'string' || !value.trim()) return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'https:' && parsed.hostname === 'www.autamedica.com';
  } catch {
    return false;
  }
}

/**
 * Emits `hreflang="pt-BR"` ONLY where real Portuguese content exists (BR
 * profiles or an explicitly verified Portuguese alternate URL). Never emits a
 * broken `pt-BR` alternate on Spanish-only AR physician profiles.
 */
export function buildPublicDoctorHreflangAlternates(input: {
  careCountry: 'AR' | 'BR';
  canonicalUrl: string;
  portugueseAlternateUrl?: string | null;
  spanishAlternateUrl?: string | null;
}): PublicDoctorHreflangAlternate[] {
  if (!isCanonicalAutamedicaUrl(input.canonicalUrl)) return [];

  const canonical = input.canonicalUrl.trim();
  if (input.careCountry === 'BR') {
    const alternates: PublicDoctorHreflangAlternate[] = [
      { lang: 'pt-BR', href: canonical },
    ];
    if (isCanonicalAutamedicaUrl(input.spanishAlternateUrl)) {
      const esHref = input.spanishAlternateUrl.trim();
      alternates.push({ lang: 'es-AR', href: esHref });
      alternates.push({ lang: 'x-default', href: esHref });
    }
    return alternates;
  }

  const alternates: PublicDoctorHreflangAlternate[] = [
    { lang: 'es-AR', href: canonical },
  ];
  if (isCanonicalAutamedicaUrl(input.portugueseAlternateUrl)) {
    alternates.push({ lang: 'pt-BR', href: input.portugueseAlternateUrl.trim() });
    alternates.push({ lang: 'x-default', href: canonical });
  }
  return alternates;
}

export function splitBioParagraphs(bio?: string | null): string[] {
  if (typeof bio !== 'string' || !bio.trim()) return [];
  return bio
    .split(/\r?\n\s*\r?\n|\r?\n/)
    .map((paragraph) => paragraph.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

function truncateAtWordBoundary(text: string, maxLength = 160): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLength) return clean;

  const sliced = clean.slice(0, maxLength - 1);
  const lastSentenceEnd = Math.max(sliced.lastIndexOf('. '), sliced.lastIndexOf('! '), sliced.lastIndexOf('? '));
  if (lastSentenceEnd >= Math.floor(maxLength * 0.6)) {
    return sliced.slice(0, lastSentenceEnd + 1).trim();
  }

  const lastSpace = sliced.lastIndexOf(' ');
  const candidate = (lastSpace > 40 ? sliced.slice(0, lastSpace) : sliced).replace(/[,;:\-·\s]+$/g, '');
  return `${candidate}…`;
}

function joinNaturalList(items: readonly string[], isPortuguese: boolean): string {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  const conjunction = isPortuguese ? ' e ' : ' y ';
  if (items.length === 2) return `${items[0]}${conjunction}${items[1]}`;
  return `${items.slice(0, -1).join(', ')}${conjunction}${items[items.length - 1]}`;
}

/**
 * Builds a cohesive, ENEM-structured meta description grounded strictly in
 * verified profile data, never chopping words mid-token or inventing facts.
 */
export function buildPublicDoctorMetaDescription(input: {
  name: string;
  specialty: string;
  headline?: string;
  bio?: string;
  licenses: string[];
  locationLabel: string;
  acceptsConsultations: boolean;
  isPortuguese: boolean;
  isFounderCurator?: boolean;
  founderCuratorRoleLabel?: string;
  consultationOffer?: PublicDoctorConsultationOffer | null;
}): string {
  const cleanBio = splitBioParagraphs(input.bio).join(' ');
  if (cleanBio) {
    return truncateAtWordBoundary(cleanBio, 160);
  }

  const cleanName = input.name.trim();
  const cleanSpecialty = input.specialty.trim();
  const cleanHeadline = (input.headline ?? '').trim();
  const primaryLicense = !input.isFounderCurator ? (input.licenses[0] ?? '').trim() : '';
  const offerPrice = input.consultationOffer ? formatConsultationOfferPrice(input.consultationOffer) : '';

  if (input.isFounderCurator) {
    const role = input.founderCuratorRoleLabel?.trim()
      || (input.isPortuguese ? 'Curador editorial · Fundador' : 'Curador editorial · Fundador');
    const summary = input.isPortuguese
      ? `${cleanName} atua como ${role} da AutaMedica em ${input.locationLabel}. Conheça sua trajetória institucional e as contribuições editoriais publicadas.`
      : `${cleanName} se desempeña como ${role} de AutaMedica en ${input.locationLabel}. Conocé su trayectoria institucional y sus aportes editoriales publicados.`;
    return truncateAtWordBoundary(summary, 160);
  }

  if (input.isPortuguese) {
    const opening = primaryLicense
      ? `${cleanName} atua em ${cleanSpecialty || cleanHeadline || 'Medicina'} com ${primaryLicense} verificado em ${input.locationLabel}.`
      : `${cleanName} atua em ${cleanSpecialty || cleanHeadline || 'Medicina'} em ${input.locationLabel} com perfil verificado na AutaMedica.`;
    const closing = input.acceptsConsultations
      ? (offerPrice
          ? `Solicite uma consulta no plantão online por ${offerPrice}.`
          : 'Solicite uma consulta por vídeo na AutaMedica.')
      : 'Consulte suas credenciais verificadas e contribuições clínicas na AutaMedica.';
    return truncateAtWordBoundary(`${opening} ${closing}`, 160);
  }

  const opening = primaryLicense
    ? `${cleanName} ejerce en ${cleanSpecialty || cleanHeadline || 'Medicina'} con ${primaryLicense} verificada en ${input.locationLabel}.`
    : `${cleanName} ejerce en ${cleanSpecialty || cleanHeadline || 'Medicina'} en ${input.locationLabel} con perfil verificado en AutaMedica.`;
  const closing = input.acceptsConsultations
    ? (offerPrice
        ? `Solicitá una consulta de guardia online por ${offerPrice}.`
        : 'Solicitá una consulta por videollamada en AutaMedica.')
    : 'Consultá su matrícula verificada y sus contribuciones clínicas en AutaMedica.';
  return truncateAtWordBoundary(`${opening} ${closing}`, 160);
}

/**
 * Generates an ENEM-harmonized public clinical overview strictly from verified
 * fields when a physician has not yet authored a custom bio. Never invents
 * credentials, reviews, availability, languages, or affiliations.
 */
export function buildPublicDoctorEditorialSummary(input: {
  name: string;
  specialty: string;
  subspecialty?: string;
  licenses: string[];
  rqeNumber?: string;
  authorityLabel: string;
  locationLabel: string;
  yearsExperience: number;
  languages: string[];
  clinicalFocusAreas: string[];
  validationsCount: number;
  acceptsConsultations: boolean;
  isPortuguese: boolean;
  isFounderCurator?: boolean;
  founderCuratorRoleLabel?: string;
  consultationOffer?: PublicDoctorConsultationOffer | null;
}): string[] {
  const cleanName = input.name.trim();
  if (!cleanName) return [];

  const cleanSpecialty = input.specialty.trim();
  const cleanSubspecialty = (input.subspecialty ?? '').trim();
  const distinctSubspecialty = cleanSubspecialty
    && cleanSubspecialty.toLocaleLowerCase('es-AR') !== cleanSpecialty.toLocaleLowerCase('es-AR')
    ? cleanSubspecialty
    : '';
  const cleanLicenses = input.isFounderCurator ? [] : uniqueNonEmptyStrings(input.licenses);
  const cleanLanguages = normalizeRealLanguages(input.languages, input.isPortuguese);
  const cleanFocus = uniqueNonEmptyStrings(input.clinicalFocusAreas).slice(0, 4);
  const yearsBadge = formatYearsExperienceBadge(input.yearsExperience, input.isPortuguese);
  const validationsCount = Math.max(0, Math.trunc(input.validationsCount));
  const offerPrice = input.consultationOffer ? formatConsultationOfferPrice(input.consultationOffer) : '';

  if (input.isFounderCurator) {
    const role = input.founderCuratorRoleLabel?.trim()
      || (input.isPortuguese ? 'Curador editorial · Fundador' : 'Curador editorial · Fundador');
    if (input.isPortuguese) {
      return [
        `${cleanName} integra a AutaMedica como ${role} com atuação institucional voltada a ${input.locationLabel}, estruturando padrões claros de qualidade e revisão editorial.`,
        validationsCount > 0
          ? `Como a transparência científica depende de rastreabilidade pública, este perfil reúne ${validationsCount} ${validationsCount === 1 ? 'contribuição publicada' : 'contribuições publicadas'} no Vademécum clínico para consulta aberta.`
          : 'Como a transparência em saúde digital depende de governança clara, este perfil institucional apresenta informações verificadas sobre sua atuação na plataforma.',
      ];
    }
    return [
      `${cleanName} integra AutaMedica como ${role} con alcance institucional en ${input.locationLabel}, impulsando estándares verificables de calidad clínica y revisión editorial.`,
      validationsCount > 0
        ? `Dado que la transparencia científica requiere trazabilidad pública, este perfil reúne ${validationsCount} ${validationsCount === 1 ? 'contribución publicada' : 'contribuciones publicadas'} en el Vademécum clínico para consulta abierta.`
        : 'Dado que la confianza en salud digital se apoya en información comprobable, este perfil institucional reúne los datos verificados de su rol dentro de la plataforma.',
    ];
  }

  if (input.isPortuguese) {
    const specialtyClause = cleanSpecialty
      ? (distinctSubspecialty ? `em ${cleanSpecialty}, com foco complementar em ${distinctSubspecialty}` : `em ${cleanSpecialty}`)
      : 'na prática médica';
    const licenseClause = cleanLicenses.length > 0
      ? ` com registro profissional verificado (${joinNaturalList(cleanLicenses, true)}${input.rqeNumber?.trim() ? ` e RQE ${input.rqeNumber.trim()}` : ''}) junto a ${input.authorityLabel}`
      : '';
    const thesis = `${cleanName} atua ${specialtyClause} em ${input.locationLabel}${licenseClause}.`;

    const signals: string[] = [];
    if (yearsBadge) {
      signals.push(`${yearsBadge} de atuação profissional declarada`);
    }
    if (cleanLanguages.length > 0) {
      signals.push(`atendimento em ${joinNaturalList(cleanLanguages, true)}`);
    }
    if (cleanFocus.length > 0) {
      signals.push(`ênfase clínica em ${joinNaturalList(cleanFocus, true)}`);
    }
    if (validationsCount > 0) {
      signals.push(`${validationsCount} ${validationsCount === 1 ? 'validação clínica publicada' : 'validações clínicas publicadas'} no Vademécum AutaMedica`);
    }

    const development = signals.length > 0
      ? `Para ajudar você a avaliar se o atendimento corresponde ao que procura, o perfil informa ${joinNaturalList(signals, true)}.`
      : '';

    const proposal = input.acceptsConsultations
      ? (offerPrice
          ? `A consulta no plantão online custa ${offerPrice}. Solicite atendimento por vídeo para confirmar a disponibilidade.`
          : 'Como a disponibilidade pode mudar, solicite uma consulta por vídeo para confirmar o atendimento.')
      : 'Consulte as credenciais profissionais neste perfil.';

    return [thesis, development, proposal].filter(Boolean);
  }

  const specialtyClause = cleanSpecialty
    ? (distinctSubspecialty ? `en ${cleanSpecialty}, con orientación en ${distinctSubspecialty}` : `en ${cleanSpecialty}`)
    : 'en práctica médica';
  const licenseClause = cleanLicenses.length > 0
    ? ` con matrícula profesional verificada (${joinNaturalList(cleanLicenses, false)}) ante ${input.authorityLabel}`
    : '';
  const thesis = `${cleanName} ejerce ${specialtyClause} en ${input.locationLabel}${licenseClause}.`;

  const signals: string[] = [];
  if (yearsBadge) {
    signals.push(`${yearsBadge} de trayectoria declarada`);
  }
  if (cleanLanguages.length > 0) {
    signals.push(`atención en ${joinNaturalList(cleanLanguages, false)}`);
  }
  if (cleanFocus.length > 0) {
    signals.push(`enfoque clínico en ${joinNaturalList(cleanFocus, false)}`);
  }
  if (validationsCount > 0) {
    signals.push(`${validationsCount} ${validationsCount === 1 ? 'validación clínica publicada' : 'validaciones clínicas publicadas'} en el Vademécum AutaMedica`);
  }

  const development = signals.length > 0
    ? `Para que puedas evaluar si la atención se ajusta a lo que necesitás, el perfil detalla ${joinNaturalList(signals, false)}.`
    : '';

  const proposal = input.acceptsConsultations
    ? (offerPrice
        ? `La consulta de guardia online cuesta ${offerPrice}. Solicitá una videollamada para confirmar la disponibilidad.`
        : 'Como la disponibilidad puede cambiar, solicitá una videollamada para confirmar la atención.')
    : 'Consultá las credenciales profesionales en esta ficha.';

  return [thesis, development, proposal].filter(Boolean);
}

export function toPublicDoctorValidations(value: unknown): PublicDoctorValidationsSummary {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { total_active: 0, last_validated_at: null, recent: [] };
  }
  const record = value as Record<string, unknown>;
  const rawTotal = typeof record.total_active === 'number' && Number.isFinite(record.total_active)
    ? Math.max(0, Math.trunc(record.total_active))
    : 0;
  const lastValidatedAt = typeof record.last_validated_at === 'string' && record.last_validated_at.trim()
    ? record.last_validated_at
    : null;
  const rawRecent = Array.isArray(record.recent) ? record.recent : [];

  const recent: PublicDoctorValidationEntry[] = rawRecent.flatMap((item): PublicDoctorValidationEntry[] => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
    const row = item as Record<string, unknown>;
    const interactionId = typeof row.interaction_id === 'string' ? row.interaction_id.trim() : '';
    const slug = typeof row.slug === 'string' ? row.slug.trim() : '';
    const drugA = typeof row.drug_a_name_es === 'string' ? row.drug_a_name_es.replace(/\s+/g, ' ').trim() : '';
    const targetName = typeof row.target_name_es === 'string' ? row.target_name_es.replace(/\s+/g, ' ').trim() : '';
    const targetType = row.target_type === 'family' ? 'family' : 'drug';
    const severityTier = typeof row.severity_tier === 'string' ? row.severity_tier.trim() : 'minor';
    const verdict = row.verdict === 'incorrect'
      ? 'incorrect'
      : row.verdict === 'correct_with_nuance'
        ? 'correct_with_nuance'
        : 'correct';
    if (!interactionId || !slug || !drugA || !targetName) return [];
    return [{
      interaction_id: interactionId,
      slug,
      drug_a_name_es: drugA,
      drug_a_monograph_status: typeof row.drug_a_monograph_status === 'string' ? row.drug_a_monograph_status : null,
      target_type: targetType,
      target_name_es: targetName,
      target_monograph_status: typeof row.target_monograph_status === 'string' ? row.target_monograph_status : null,
      severity_tier: severityTier,
      verdict,
      nuance_comment: typeof row.nuance_comment === 'string' && row.nuance_comment.trim()
        ? row.nuance_comment.trim()
        : null,
      validated_at: typeof row.validated_at === 'string' ? row.validated_at : undefined,
      updated_at: typeof row.updated_at === 'string' ? row.updated_at : undefined,
    }];
  });

  return {
    total_active: Math.max(rawTotal, recent.length),
    last_validated_at: lastValidatedAt,
    recent,
  };
}

export interface PublicPhysicianSchemaInput {
  profile: PublicProfileViewData;
  canonicalUrl: string;
  pageTitle: string;
  description: string;
  name: string;
  specialty: string;
  subspecialty?: string;
  headline?: string;
  avatarUrl?: string;
  locationRegion?: string;
  licenses: string[];
  rqeNumber?: string;
  authorityLabel: string;
  acceptsConsultations: boolean;
  isPortuguese: boolean;
  isFounderCurator?: boolean;
  founderCuratorRoleLabel?: string;
  clinicalFocusAreas: string[];
  education: EditorialEntry[];
  languages: string[];
  validations: PublicDoctorValidationsSummary;
  consultationOffer?: PublicDoctorConsultationOffer | null;
  openingHoursSpecification?: SchemaOpeningHoursSpecification[];
  sameAs?: string[];
  testimonialFlags?: Partial<Record<'AR' | 'BR', boolean>>;
}

function uniqueNonEmptyStrings(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of values) {
    const trimmed = typeof raw === 'string' ? raw.trim() : '';
    if (!trimmed) continue;
    const key = trimmed.toLocaleLowerCase('es-AR');
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

function resolveLatestIsoTimestamp(candidates: Array<string | null | undefined>): string | undefined {
  let latestMs = Number.NEGATIVE_INFINITY;
  let latestIso: string | undefined;
  for (const candidate of candidates) {
    if (typeof candidate !== 'string' || !candidate.trim()) continue;
    const ms = Date.parse(candidate);
    if (!Number.isFinite(ms)) continue;
    if (ms > latestMs) {
      latestMs = ms;
      latestIso = new Date(ms).toISOString();
    }
  }
  return latestIso;
}

function resolveLicenseIdentifierMeta(
  license: string,
  isPortuguese: boolean,
): { propertyID: string; name: string } {
  const token = license.split(' ')[0]?.toUpperCase() ?? '';
  if (token.startsWith('CRM')) {
    return {
      propertyID: 'CRM',
      name: isPortuguese ? 'Registro CRM' : 'Matrícula CRM',
    };
  }
  if (token === 'MN') {
    return {
      propertyID: 'MN',
      name: isPortuguese ? 'Matrícula Nacional (Argentina)' : 'Matrícula Nacional',
    };
  }
  if (token === 'MP') {
    return {
      propertyID: 'MP',
      name: isPortuguese ? 'Matrícula Provincial (Argentina)' : 'Matrícula Provincial',
    };
  }
  return {
    propertyID: token || 'LICENSE',
    name: token || (isPortuguese ? 'Registro profissional' : 'Matrícula profesional'),
  };
}

/**
 * Builds the non-type fields of a Schema.org `Physician` node from verified
 * public profile fields, omitting empty/unverified properties.
 */
export function buildPublicPhysicianEntityFields(
  input: PublicPhysicianSchemaInput,
): Record<string, unknown> {
  const cleanName = input.name.trim();
  const cleanSpecialty = input.specialty.trim();
  const cleanSubspecialty = (input.subspecialty ?? '').trim();
  const cleanHeadline = (input.headline ?? '').trim();
  const cleanAvatar = (input.avatarUrl ?? '').trim();
  const cleanRegion = (input.locationRegion ?? '').trim();
  const cleanRqe = (input.rqeNumber ?? '').trim();
  const isFounder = Boolean(input.isFounderCurator);
  const countryName = input.profile.care_country === 'BR' ? 'Brasil' : 'Argentina';

  const medicalSpecialty = !isFounder && cleanSpecialty
    ? (cleanSubspecialty && cleanSubspecialty.toLocaleLowerCase('es-AR') !== cleanSpecialty.toLocaleLowerCase('es-AR')
        ? [cleanSpecialty, cleanSubspecialty]
        : cleanSpecialty)
    : undefined;

  const jobTitle = isFounder
    ? (input.founderCuratorRoleLabel?.trim() || 'Curador editorial · Fundador')
    : (cleanHeadline || undefined);

  const cleanLicenses = isFounder ? [] : uniqueNonEmptyStrings(input.licenses);
  const identifier = [
    ...cleanLicenses.map((license) => {
      const meta = resolveLicenseIdentifierMeta(license, input.isPortuguese);
      return {
        '@type': 'PropertyValue',
        propertyID: meta.propertyID,
        name: meta.name,
        value: license,
      };
    }),
    ...(!isFounder && cleanRqe
      ? [{
          '@type': 'PropertyValue',
          propertyID: 'RQE',
          name: input.isPortuguese
            ? 'Registro de Qualificação de Especialista (RQE)'
            : 'Registro de Especialista (RQE)',
          value: cleanRqe,
        }]
      : []),
  ];

  const hasCredential = [
    ...cleanLicenses.map((license) => ({
      '@type': 'EducationalOccupationalCredential',
      credentialCategory: 'license',
      name: license,
      recognizedBy: {
        '@type': 'Organization',
        name: input.authorityLabel,
      },
    })),
    ...(!isFounder && cleanRqe
      ? [{
          '@type': 'EducationalOccupationalCredential',
          credentialCategory: 'specialty_registration',
          name: `RQE ${cleanRqe}`,
          recognizedBy: {
            '@type': 'Organization',
            name: input.authorityLabel,
          },
        }]
      : []),
  ];

  const knowsAbout = uniqueNonEmptyStrings(input.clinicalFocusAreas);
  const knowsLanguage = normalizeRealLanguages(input.languages, input.isPortuguese);
  const alumniInstitutions = uniqueNonEmptyStrings(
    input.education.map((entry) => entry.institution ?? ''),
  );
  const alumniOf = alumniInstitutions.map((institution) => ({
    '@type': 'EducationalOrganization',
    name: institution,
  }));

  const areaServed = !isFounder
    ? (cleanRegion
        ? [
            { '@type': 'AdministrativeArea', name: cleanRegion },
            { '@type': 'Country', name: countryName },
          ]
        : { '@type': 'Country', name: countryName })
    : undefined;

  const sameAs = sanitizeVerifiedSameAsUrls(input.sameAs ?? input.profile.same_as);
  const openingHoursSpecification = !isFounder && input.acceptsConsultations
    ? (input.openingHoursSpecification ?? []).filter(
        (spec) => Boolean(spec.dayOfWeek && spec.opens && spec.closes),
      )
    : [];

  const availableService = input.acceptsConsultations && !isFounder
    ? {
        '@type': 'Service',
        name: input.isPortuguese ? 'Atendimento médico online' : 'Atención médica online',
        serviceType: 'Telemedicina',
        url: `${PUBLIC_SITE_ORIGIN}/consulta-medica-online`,
        areaServed,
      }
    : undefined;

  const makesOffer = input.acceptsConsultations && !isFounder && input.consultationOffer
    ? {
        '@type': 'Offer',
        name: input.consultationOffer.serviceName,
        url: input.consultationOffer.url,
        priceCurrency: input.consultationOffer.currency,
        price: formatSchemaDecimalPrice(input.consultationOffer.priceMinor),
        itemOffered: {
          '@type': 'Service',
          name: input.isPortuguese ? 'Atendimento médico online' : 'Atención médica online',
          serviceType: 'Telemedicina',
          areaServed,
        },
      }
    : undefined;

  const reviewNodes = getPublicDoctorTestimonials(input).map((entry) => {
    const datePublished = resolveLatestIsoTimestamp([entry.created_at])?.slice(0, 10);
    return {
      '@type': 'Review',
      reviewBody: entry.comment,
      ...(datePublished ? { datePublished } : {}),
    };
  });

  return {
    '@id': buildPublicPhysicianEntityId(input.canonicalUrl),
    name: cleanName,
    url: input.canonicalUrl,
    description: input.description,
    ...(cleanAvatar ? { image: cleanAvatar } : {}),
    ...(medicalSpecialty ? { medicalSpecialty } : {}),
    ...(jobTitle ? { jobTitle } : {}),
    address: {
      '@type': 'PostalAddress',
      addressCountry: input.profile.care_country,
      ...(cleanRegion ? { addressRegion: cleanRegion } : {}),
    },
    ...(areaServed ? { areaServed } : {}),
    ...(identifier.length > 0 ? { identifier } : {}),
    ...(hasCredential.length > 0 ? { hasCredential } : {}),
    ...(knowsAbout.length > 0 ? { knowsAbout } : {}),
    ...(knowsLanguage.length > 0 ? { knowsLanguage } : {}),
    ...(alumniOf.length > 0 ? { alumniOf } : {}),
    ...(sameAs.length > 0 ? { sameAs } : {}),
    ...(openingHoursSpecification.length > 0 ? { openingHoursSpecification } : {}),
    worksFor: {
      '@type': 'Organization',
      name: 'AutaMedica',
      url: PUBLIC_SITE_ORIGIN,
    },
    ...(availableService ? { availableService } : {}),
    ...(makesOffer ? { makesOffer } : {}),
    ...(reviewNodes.length > 0 ? { review: reviewNodes } : {}),
  };
}

/**
 * Builds the Schema.org `@graph` (`ProfilePage`, `Physician`, `BreadcrumbList`)
 * for public physician pages with clean canonical URLs and linked validations.
 */
export function buildPublicPhysicianStructuredData(
  input: PublicPhysicianSchemaInput,
  physicianEntityOverride?: Record<string, unknown>,
): Record<string, unknown> {
  const dateModified = resolveLatestIsoTimestamp([
    input.validations.last_validated_at,
    input.profile.public_profile_updated_at,
    input.profile.public_profile_published_at,
  ]);

  const significantLinks = uniqueNonEmptyStrings(
    input.validations.recent.map(
      (entry) => `${PUBLIC_SITE_ORIGIN}/vademecum/interacciones/${encodeURIComponent(entry.slug)}`,
    ),
  );

  const physicianNode = physicianEntityOverride ?? {
    '@type': 'Physician',
    ...buildPublicPhysicianEntityFields(input),
  };

  const sectionBreadcrumb = input.validations.total_active > 0
    ? {
        name: 'Vademécum',
        item: `${PUBLIC_SITE_ORIGIN}/vademecum/metodologia`,
      }
    : {
        name: input.isPortuguese ? 'Profissionais' : 'Médicos',
        item: `${PUBLIC_SITE_ORIGIN}/doctors`,
      };

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'ProfilePage',
        '@id': `${input.canonicalUrl}#profilepage`,
        url: input.canonicalUrl,
        name: input.pageTitle,
        inLanguage: input.isPortuguese ? 'pt-BR' : 'es-AR',
        mainEntity: {
          '@id': buildPublicPhysicianEntityId(input.canonicalUrl),
        },
        ...(dateModified ? { dateModified } : {}),
        ...(significantLinks.length > 0 ? { significantLink: significantLinks } : {}),
      },
      physicianNode,
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'AutaMedica',
            item: `${PUBLIC_SITE_ORIGIN}/`,
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: sectionBreadcrumb.name,
            item: sectionBreadcrumb.item,
          },
          {
            '@type': 'ListItem',
            position: 3,
            name: input.name.trim(),
            item: input.canonicalUrl,
          },
        ],
      },
    ],
  };
}
