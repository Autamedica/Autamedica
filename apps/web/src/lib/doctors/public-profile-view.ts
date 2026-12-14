export type PublicLicense = {
  license_type?: string | null;
  license_number?: string | null;
};

export type PublicProfileViewData = {
  care_country: 'AR' | 'BR';
  bio?: string | null;
  years_experience?: number | null;
  public_profile_accepts_consultations?: boolean | null;
  public_profile_headline?: string | null;
  education?: unknown;
  certifications?: unknown;
  clinical_focus_areas?: unknown;
  professional_experience?: unknown;
  academic_activity?: unknown;
  uf_brazil?: string | null;
  enrollment_jurisdiction?: string | null;
  rqe_number?: string | null;
  licenses?: unknown;
  testimonials?: unknown;
  vademecum_validations?: unknown;
};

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
