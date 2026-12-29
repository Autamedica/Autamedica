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
  testimonials?: unknown;
  vademecum_validations?: unknown;
};

export function slugifyDoctorSegment(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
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
  return isTestimonialsEnabled(profile.care_country, flags)
    && toVerifiedTestimonials(profile.testimonials).length > 0;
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
    const drugA = typeof row.drug_a_name_es === 'string' ? row.drug_a_name_es.trim() : '';
    const targetName = typeof row.target_name_es === 'string' ? row.target_name_es.trim() : '';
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
    ...cleanLicenses.map((license) => ({
      '@type': 'PropertyValue',
      name: license.split(' ')[0],
      value: license,
    })),
    ...(!isFounder && cleanRqe
      ? [{ '@type': 'PropertyValue', name: 'RQE', value: cleanRqe }]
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
  const knowsLanguage = uniqueNonEmptyStrings(input.languages);
  const alumniInstitutions = uniqueNonEmptyStrings(
    input.education.map((entry) => entry.institution ?? ''),
  );
  const alumniOf = alumniInstitutions.map((institution) => ({
    '@type': 'EducationalOrganization',
    name: institution,
  }));

  const availableService = input.acceptsConsultations && !isFounder
    ? {
        '@type': 'Service',
        name: input.isPortuguese ? 'Atendimento médico online' : 'Atención médica online',
        url: `${PUBLIC_SITE_ORIGIN}/consulta-medica-online`,
        areaServed: {
          '@type': 'Country',
          name: input.profile.care_country === 'BR' ? 'Brasil' : 'Argentina',
        },
      }
    : undefined;

  return {
    '@id': `${input.canonicalUrl}#physician`,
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
    ...(identifier.length > 0 ? { identifier } : {}),
    ...(hasCredential.length > 0 ? { hasCredential } : {}),
    ...(knowsAbout.length > 0 ? { knowsAbout } : {}),
    ...(knowsLanguage.length > 0 ? { knowsLanguage } : {}),
    ...(alumniOf.length > 0 ? { alumniOf } : {}),
    worksFor: {
      '@type': 'Organization',
      name: 'AutaMedica',
      url: PUBLIC_SITE_ORIGIN,
    },
    ...(availableService ? { availableService } : {}),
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
          '@id': `${input.canonicalUrl}#physician`,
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
