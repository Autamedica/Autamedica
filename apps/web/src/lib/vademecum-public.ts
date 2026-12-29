import { logger } from '@autamedica/shared';
import { createAstroAdminClient } from '@/lib/supabase';
import {
  buildCleanDoctorProfileHref,
  buildPublicPhysicianEntityId,
  formatValidationPairAnchorLabel,
  hasCompleteDrugPairAnchor,
  hasDoctorProfileUuidHref,
  resolveCleanDoctorSlugs,
  type PublicDoctorValidationsSummary,
} from '@/lib/doctors/public-profile-view';

export { buildPublicPhysicianEntityId, resolveCleanDoctorSlugs };

export const SITE_ORIGIN = 'https://www.autamedica.com';
export const PUBLIC_SEO_CACHE_CONTROL = 'public, max-age=300, s-maxage=900, stale-while-revalidate=3600';
export const NO_STORE_CACHE_CONTROL = 'no-store';
export const DEFAULT_TOP_FEATURED_VALIDATORS = 20;

export type PublicInteractionSeverity =
  | 'contraindicated'
  | 'major_action_required'
  | 'moderate_monitor'
  | 'minor';

export interface PublicVademecumCoverage {
  total_published_interactions: number;
  validated_interactions_count: number;
  interactions_with_disagreement_count: number;
  total_active_validations: number;
  active_validators_count: number;
  featured_validators_limit: number;
  last_activity_at: string | null;
  by_severity: Record<string, { total: number; validated: number }>;
  by_target_type?: {
    drug: number;
    family: number;
    trigger_involved: number;
  };
}

export interface PublicListFeaturedValidator {
  doctor_id: string;
  public_profile_slug?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  full_name: string;
  care_country: 'AR' | 'BR';
}

export interface PublicVademecumListItem {
  id: string;
  slug: string;
  drug_a_id: string;
  drug_a_name_es: string;
  drug_a_monograph_status: string;
  drug_a_priority: string;
  target_type: 'drug' | 'family';
  target_drug_id: string | null;
  target_drug_name_es: string | null;
  target_drug_monograph_status: string | null;
  target_family_id: string | null;
  target_family_name_es: string | null;
  interaction_type: string;
  severity_tier: PublicInteractionSeverity;
  clinical_consequence: string;
  action_now: string;
  total_validations: number;
  correct_count: number;
  correct_with_nuance_count: number;
  incorrect_count: number;
  last_validated_at: string | null;
  updated_at: string;
  featured_validator?: PublicListFeaturedValidator | null;
}

export interface PublicVademecumListResponse {
  items: PublicVademecumListItem[];
  total: number;
  limit: number;
  offset: number;
  featured_validators_limit: number;
  coverage: PublicVademecumCoverage;
}

export interface PublicValidatorLicense {
  license_type?: string | null;
  license_number?: string | null;
}

export interface PublicFeaturedValidator {
  doctor_id: string;
  public_profile_slug?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  full_name: string;
  avatar_url?: string | null;
  specialty: string | null;
  care_country: 'AR' | 'BR';
  uf_brazil?: string | null;
  enrollment_jurisdiction?: string | null;
  rqe_number?: string | null;
  licenses: PublicValidatorLicense[];
  verdict: 'correct' | 'correct_with_nuance' | 'incorrect';
  nuance_comment: string | null;
  created_at: string;
  updated_at: string;
  active_validations_total: number;
}

export interface PublicVademecumValidatorDirectoryEntry {
  doctor_id: string;
  public_profile_slug?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  full_name: string;
  avatar_url?: string | null;
  specialty: string | null;
  care_country: 'AR' | 'BR';
  uf_brazil?: string | null;
  enrollment_jurisdiction?: string | null;
  licenses: PublicValidatorLicense[];
  active_validations_count: number;
  last_validated_at: string | null;
}

export interface PublicDisagreementNote {
  verdict: 'correct_with_nuance' | 'incorrect';
  nuance_comment: string;
  updated_at: string;
  is_public_validator: boolean;
  doctor_id: string | null;
  public_profile_slug?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  full_name: string | null;
  specialty: string | null;
  care_country: 'AR' | 'BR' | null;
  uf_brazil?: string | null;
  enrollment_jurisdiction?: string | null;
  licenses: PublicValidatorLicense[];
}

export interface PublicRelatedInteraction {
  id: string;
  slug: string;
  drug_a_name_es: string;
  drug_a_monograph_status: string;
  target_type: 'drug' | 'family';
  target_name_es: string;
  target_monograph_status: string | null;
  severity_tier: PublicInteractionSeverity;
  total_validations: number;
}

export interface PublicVademecumDetail {
  canonical_slug: string;
  has_curated_pt_translation: boolean;
  interaction: {
    id: string;
    source_chapter_id: string;
    source_chapter_title: string;
    source_pages: string;
    source_section: string;
    drug_a_id: string;
    drug_a_name_es: string;
    drug_a_monograph_status: string;
    drug_a_dcb_pt: string | null;
    target_type: 'drug' | 'family';
    target_drug_id: string | null;
    target_drug_name_es: string | null;
    target_drug_monograph_status: string | null;
    target_drug_dcb_pt: string | null;
    target_family_id: string | null;
    target_family_name_es: string | null;
    interaction_type: string;
    severity_tier: PublicInteractionSeverity;
    clinical_consequence: string;
    onset_window: string;
    action_now: string;
    monitoring_required: string;
    patient_risk_modifiers: string[];
    mechanism: string;
    aucr_or_magnitude: string | null;
    evidence_level: string;
    bibliographic_ref: string;
    updated_at: string;
  };
  consensus: {
    total_validations: number;
    correct_count: number;
    correct_with_nuance_count: number;
    incorrect_count: number;
    last_validated_at: string | null;
    featured_validators_limit: number;
    featured_count: number;
    featured_slots_remaining: number;
  };
  featured_validators: PublicFeaturedValidator[];
  disagreement_notes: PublicDisagreementNote[];
  related_interactions: PublicRelatedInteraction[];
}

export interface PublicSitemapInteractionEntry {
  slug: string;
  lastmod: string;
}

export interface PublicSitemapDoctorEntry {
  id: string;
  public_profile_slug?: string | null;
  care_country: 'AR' | 'BR';
  first_name?: string | null;
  last_name?: string | null;
  lastmod: string;
}

export interface PublicSitemapEntries {
  interactions: PublicSitemapInteractionEntry[];
  doctors: PublicSitemapDoctorEntry[];
}

export interface InteractionLabelInput {
  drug_a_id?: string | null;
  drug_a_name_es: string;
  drug_a_monograph_status?: string | null;
  target_type: 'drug' | 'family';
  target_drug_id?: string | null;
  target_drug_name_es?: string | null;
  target_drug_monograph_status?: string | null;
  target_family_name_es?: string | null;
  target_name_es?: string | null;
}

interface ServerRpcClient {
  rpc: (
    name: string,
    args?: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: unknown }>;
}

const VALID_SEVERITIES = new Set<string>([
  'contraindicated',
  'major_action_required',
  'moderate_monitor',
  'minor',
]);

const VALID_TARGET_TYPES = new Set<string>(['drug', 'family']);

export function slugifyPublicSegment(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export function buildDoctorProfileHref(doctor: {
  id?: string;
  care_country: 'AR' | 'BR';
  public_profile_slug?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  full_name?: string | null;
}): string {
  return buildCleanDoctorProfileHref(doctor);
}

export function sanitizePublicAvatarUrl(value: unknown): string {
  const candidate = typeof value === 'string' ? value.trim() : '';
  if (!candidate) return '';
  try {
    const url = new URL(candidate);
    const supabaseAvatar = url.hostname.endsWith('.supabase.co')
      && url.pathname.startsWith('/storage/v1/object/public/avatars/');
    const googleAvatar = url.hostname === 'lh3.googleusercontent.com';
    return url.protocol === 'https:' && (supabaseAvatar || googleAvatar) ? url.toString() : '';
  } catch {
    return '';
  }
}

export function computeValidatorInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AM';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function buildInteractionHref(slug: string): string {
  return `/vademecum/interacciones/${encodeURIComponent(slug)}`;
}

function resolveTargetLabel(input: InteractionLabelInput): string {
  if (input.target_name_es?.trim()) return input.target_name_es.trim();
  if (input.target_type === 'family') {
    return input.target_family_name_es?.trim() || 'esta familia farmacológica';
  }
  return input.target_drug_name_es?.trim() || 'este medicamento';
}

function isTriggerSubstance(id?: string | null, status?: string | null): boolean {
  return status === 'interaction_trigger'
    || id === 'DRG-ETANOL'
    || id === 'DRG-JUGO-TORONJA';
}

export function isTriggerInteraction(input: InteractionLabelInput): boolean {
  return isTriggerSubstance(input.drug_a_id, input.drug_a_monograph_status)
    || isTriggerSubstance(input.target_drug_id, input.target_drug_monograph_status);
}

export function formatTargetKindLabel(input: InteractionLabelInput): string {
  if (isTriggerInteraction(input)) return 'Alimento / Sustancia ↔ Fármaco';
  if (input.target_type === 'family') return 'Fármaco ↔ Familia terapéutica';
  return 'Fármaco ↔ Fármaco';
}

export function buildInteractionQuestionTitle(input: InteractionLabelInput): string {
  const drugA = input.drug_a_name_es.trim();
  const target = resolveTargetLabel(input);
  const aIsTrigger = isTriggerSubstance(input.drug_a_id, input.drug_a_monograph_status);
  const bIsTrigger = isTriggerSubstance(input.target_drug_id, input.target_drug_monograph_status);

  if (aIsTrigger) {
    return `¿Puedo tomar ${drugA.toLowerCase()} si uso ${target.toLowerCase()}?`;
  }
  if (bIsTrigger) {
    return `¿Puedo tomar ${target.toLowerCase()} si tomo ${drugA.toLowerCase()}?`;
  }
  if (input.target_type === 'family') {
    return `¿Puedo combinar ${drugA.toLowerCase()} con ${target.toLowerCase()}?`;
  }
  return `¿Puedo tomar ${drugA.toLowerCase()} con ${target.toLowerCase()}?`;
}

export function buildInteractionShortAnswer(input: {
  severity_tier: string;
  action_now: string;
  clinical_consequence: string;
}): string {
  const action = input.action_now.trim();
  if (input.severity_tier === 'contraindicated') {
    return `No se recomienda combinarlos: es una interacción contraindicada. ${action}`;
  }
  if (input.severity_tier === 'major_action_required') {
    return `Precaución importante: requiere conducta médica activa antes o durante su uso conjunto. ${action}`;
  }
  if (input.severity_tier === 'moderate_monitor') {
    return `Requiere monitoreo clínico y criterio médico individualizado. ${action}`;
  }
  return `Interacción de severidad menor; conviene confirmarla con el profesional tratante. ${action}`;
}

export function formatSeverityMeta(tier: string): {
  label: string;
  shortLabel: string;
  badgeClass: string;
  borderClass: string;
} {
  if (tier === 'contraindicated') {
    return {
      label: 'Interacción contraindicada',
      shortLabel: 'Contraindicada',
      badgeClass: 'border-[var(--au-icon-danger,#e5002b)] bg-[var(--au-icon-danger,#e5002b)] text-white',
      borderClass: 'border-[var(--au-danger-border)] bg-[var(--au-danger-surface)]',
    };
  }
  if (tier === 'major_action_required') {
    return {
      label: 'Mayor · requiere acción',
      shortLabel: 'Mayor',
      badgeClass: 'border-[var(--au-icon-danger,#e5002b)] bg-[var(--au-danger-surface)] text-[var(--au-danger-text)]',
      borderClass: 'border-[var(--au-danger-border)] bg-[var(--au-danger-surface)]',
    };
  }
  if (tier === 'moderate_monitor') {
    return {
      label: 'Moderada · monitorear',
      shortLabel: 'Moderada',
      badgeClass: 'border-[var(--au-sky-border)] bg-[var(--au-sky-subtle)] text-[var(--au-accent-text)]',
      borderClass: 'border-[var(--au-sky-border)] bg-[var(--au-sky-subtle)]',
    };
  }
  return {
    label: 'Menor · seguimiento',
    shortLabel: 'Menor',
    badgeClass: 'border-[var(--au-border-strong)] bg-[var(--au-disabled-surface)] text-[var(--au-text-secondary)]',
    borderClass: 'border-[var(--au-border-strong)] bg-[var(--au-surface)]',
  };
}

export function formatVerdictLabel(verdict: string): string {
  if (verdict === 'correct') return 'Correcta';
  if (verdict === 'correct_with_nuance') return 'Correcta con matiz';
  if (verdict === 'incorrect') return 'Incorrecta';
  return 'Revisada';
}

export function formatValidatorLocation(validator: {
  care_country: string;
  uf_brazil?: string | null;
  enrollment_jurisdiction?: string | null;
}): string {
  if (validator.care_country === 'BR') {
    const uf = typeof validator.uf_brazil === 'string' ? validator.uf_brazil.trim().toUpperCase() : '';
    return uf ? `${uf}, Brasil` : 'Brasil';
  }
  const jur = typeof validator.enrollment_jurisdiction === 'string'
    ? validator.enrollment_jurisdiction.trim()
    : '';
  return jur ? `${jur}, Argentina` : 'Argentina';
}

export function formatValidatorLicenses(validator: {
  care_country: string;
  uf_brazil?: string | null;
  licenses?: PublicValidatorLicense[] | null;
}): string[] {
  const rows = Array.isArray(validator.licenses) ? validator.licenses : [];
  return rows.flatMap((entry) => {
    const type = typeof entry?.license_type === 'string' ? entry.license_type.trim().toUpperCase() : '';
    const number = typeof entry?.license_number === 'string' ? entry.license_number.trim() : '';
    if (!number) return [];
    if (validator.care_country === 'BR' && type === 'CRM') {
      const uf = typeof validator.uf_brazil === 'string' ? validator.uf_brazil.trim().toUpperCase() : '';
      return [uf ? `CRM/${uf} ${number}` : `CRM ${number}`];
    }
    if (validator.care_country === 'AR' && (type === 'MN' || type === 'MP')) {
      return [`${type} ${number}`];
    }
    return [];
  });
}

/**
 * Only emit reciprocal hreflang alternates (es-AR, pt-BR, x-default) when a
 * curated, approved Portuguese URL actually exists on www.autamedica.com.
 * Never advertise hreflang="pt-BR" pointing to Spanish-only text.
 */
export function buildVademecumHreflangAlternates(
  esCanonicalUrl: string,
  ptCanonicalUrlOrFlag: string | boolean | null | undefined,
): Array<{ lang: string; href: string }> {
  if (!ptCanonicalUrlOrFlag || typeof ptCanonicalUrlOrFlag !== 'string') return [];
  try {
    const esParsed = new URL(esCanonicalUrl);
    const ptParsed = new URL(ptCanonicalUrlOrFlag);
    if (esParsed.protocol !== 'https:' || esParsed.hostname !== 'www.autamedica.com') return [];
    if (ptParsed.protocol !== 'https:' || ptParsed.hostname !== 'www.autamedica.com') return [];
    return [
      { lang: 'es-AR', href: esCanonicalUrl },
      { lang: 'pt-BR', href: ptCanonicalUrlOrFlag },
      { lang: 'x-default', href: esCanonicalUrl },
    ];
  } catch {
    return [];
  }
}

const FOUNDER_CURATOR_DOCTOR_ID = '080fb7ae-92b4-44d4-8941-a6db65004b9f';
const FOUNDER_CURATOR_TEST_CRM_DIGITS = '006402';

/**
 * Pure presentation guard for the founder/curator profile on public vademecum
 * surfaces so it renders as editorial curator/founder without claiming an
 * active clinical license (e.g. test CRM 006402), without altering DB/RPC data.
 */
export function isFounderCuratorPresentation(validator: {
  doctor_id?: string | null;
  full_name?: string | null;
  licenses?: PublicValidatorLicense[] | null;
}): boolean {
  if (validator.doctor_id === FOUNDER_CURATOR_DOCTOR_ID) return true;
  const normalizedName = (validator.full_name ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (!normalizedName.includes('eduardo') || !normalizedName.includes('marques')) {
    return false;
  }
  const rows = Array.isArray(validator.licenses) ? validator.licenses : [];
  return rows.some((entry) => {
    const type = typeof entry?.license_type === 'string' ? entry.license_type.trim().toUpperCase() : '';
    const digits = typeof entry?.license_number === 'string'
      ? entry.license_number.replace(/[^0-9]/g, '')
      : '';
    return type === 'CRM' && digits === FOUNDER_CURATOR_TEST_CRM_DIGITS;
  });
}

export function formatValidatorVerifiedLicenseLabel(
  validator: {
    doctor_id?: string | null;
    full_name?: string | null;
    care_country: string;
    uf_brazil?: string | null;
    licenses?: PublicValidatorLicense[] | null;
  },
  isPortuguese = false,
): string {
  if (isFounderCuratorPresentation(validator)) return '';
  const licenses = formatValidatorLicenses(validator);
  if (licenses.length > 0) {
    return isPortuguese
      ? `${licenses.join(' · ')} · Registro verificado`
      : `${licenses.join(' · ')} · Matrícula verificada`;
  }
  return isPortuguese ? 'Registro verificado' : 'Matrícula verificada';
}

export function getFounderCuratorRoleLabel(_isPortuguese = false): string {
  return 'Curador editorial · Fundador';
}

function buildValidatorReviewedByEntry(validator: {
  doctor_id: string;
  public_profile_slug?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  full_name: string;
  avatar_url?: string | null;
  specialty: string | null;
  care_country: 'AR' | 'BR';
  uf_brazil?: string | null;
  licenses?: PublicValidatorLicense[] | null;
}): Record<string, unknown> {
  const isFounderCurator = isFounderCuratorPresentation(validator);
  const formattedLicenses = isFounderCurator ? [] : formatValidatorLicenses(validator);
  const safeAvatar = sanitizePublicAvatarUrl(validator.avatar_url);
  const jobTitle = isFounderCurator
    ? getFounderCuratorRoleLabel(false)
    : validator.specialty;
  const profileUrl = `${SITE_ORIGIN}${buildDoctorProfileHref({
    id: validator.doctor_id,
    care_country: validator.care_country,
    public_profile_slug: validator.public_profile_slug,
    first_name: validator.first_name,
    last_name: validator.last_name,
    full_name: validator.full_name,
  })}`;
  return {
    '@type': 'Physician',
    '@id': buildPublicPhysicianEntityId(profileUrl),
    name: validator.full_name,
    url: profileUrl,
    ...(safeAvatar ? { image: safeAvatar } : {}),
    ...(jobTitle ? { jobTitle } : {}),
    ...(formattedLicenses.length > 0
      ? {
          identifier: formattedLicenses.map((license) => ({
            '@type': 'PropertyValue',
            name: license.split(' ')[0],
            value: license,
          })),
        }
      : {}),
  };
}

export interface ReciprocalDoctorProfileAuditInput {
  id: string;
  care_country: 'AR' | 'BR';
  public_profile_slug?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  full_name?: string | null;
  validations: PublicDoctorValidationsSummary;
}

export interface ReciprocalPerDoctorAuditSummary {
  doctorHref: string;
  physicianEntityId: string;
  fullName: string;
  validationsTotal: number;
  interactionToProfileOk: number;
  profileToInteractionOk: number;
  anchorsWithPairOk: number;
  reviewedByIdOk: number;
  uuidHrefs: number;
}

export interface ReciprocalValidationAuditReport {
  total_public_validations: number;
  interaction_to_profile_clean_links: number;
  profile_to_interaction_clean_links: number;
  uuid_profile_hrefs: string[];
  profile_anchors_without_pair: string[];
  interaction_links_without_verified_license: string[];
  missing_interaction_to_profile: string[];
  missing_profile_to_interaction: string[];
  per_doctor: ReciprocalPerDoctorAuditSummary[];
  passed: boolean;
}

export function auditValidationProfileReciprocity(input: {
  interactions: readonly PublicVademecumDetail[];
  doctorProfiles: readonly ReciprocalDoctorProfileAuditInput[];
}): ReciprocalValidationAuditReport {
  const uuidProfileHrefs: string[] = [];
  const profileAnchorsWithoutPair: string[] = [];
  const interactionLinksWithoutVerifiedLicense: string[] = [];
  const missingInteractionToProfile: string[] = [];
  const missingProfileToInteraction: string[] = [];

  const profileByHref = new Map<string, ReciprocalDoctorProfileAuditInput>();
  const profileByDoctorId = new Map<string, { href: string; profile: ReciprocalDoctorProfileAuditInput }>();

  for (const profile of input.doctorProfiles) {
    const href = buildDoctorProfileHref({
      id: profile.id,
      care_country: profile.care_country,
      public_profile_slug: profile.public_profile_slug,
      first_name: profile.first_name,
      last_name: profile.last_name,
      full_name: profile.full_name,
    });
    if (hasDoctorProfileUuidHref(href)) {
      uuidProfileHrefs.push(`profile:${profile.id}:${href}`);
    }
    profileByHref.set(href, profile);
    profileByDoctorId.set(profile.id, { href, profile });
  }

  const perDoctorMap = new Map<string, ReciprocalPerDoctorAuditSummary>();
  const ensureDoctorStats = (
    doctorHref: string,
    fullName: string,
  ): ReciprocalPerDoctorAuditSummary => {
    const existing = perDoctorMap.get(doctorHref);
    if (existing) return existing;
    const created: ReciprocalPerDoctorAuditSummary = {
      doctorHref,
      physicianEntityId: buildPublicPhysicianEntityId(`${SITE_ORIGIN}${doctorHref}`),
      fullName,
      validationsTotal: 0,
      interactionToProfileOk: 0,
      profileToInteractionOk: 0,
      anchorsWithPairOk: 0,
      reviewedByIdOk: 0,
      uuidHrefs: 0,
    };
    perDoctorMap.set(doctorHref, created);
    return created;
  };

  let totalPublicValidations = 0;
  let interactionToProfileCleanLinks = 0;
  let profileToInteractionCleanLinks = 0;

  for (const detail of input.interactions) {
    const interactionHref = buildInteractionHref(detail.canonical_slug);
    const canonicalUrl = `${SITE_ORIGIN}${interactionHref}`;
    const structuredData = buildInteractionStructuredData(detail, canonicalUrl) as {
      '@graph'?: Array<Record<string, unknown>>;
    };
    const medicalWebPage = structuredData['@graph']?.find(
      (node) => node['@type'] === 'MedicalWebPage',
    );
    const reviewedByList = Array.isArray(medicalWebPage?.reviewedBy)
      ? (medicalWebPage.reviewedBy as Array<Record<string, unknown>>)
      : [];

    for (const validator of detail.featured_validators) {
      totalPublicValidations += 1;
      const validatorHref = buildDoctorProfileHref({
        id: validator.doctor_id,
        care_country: validator.care_country,
        public_profile_slug: validator.public_profile_slug,
        first_name: validator.first_name,
        last_name: validator.last_name,
        full_name: validator.full_name,
      });
      const stats = ensureDoctorStats(validatorHref, validator.full_name);
      stats.validationsTotal += 1;

      const expectedProfileUrl = `${SITE_ORIGIN}${validatorHref}`;
      const expectedEntityId = buildPublicPhysicianEntityId(expectedProfileUrl);

      const hasUuid = hasDoctorProfileUuidHref(validatorHref);
      if (hasUuid) {
        stats.uuidHrefs += 1;
        uuidProfileHrefs.push(`interaction:${detail.canonical_slug}:${validatorHref}`);
      }

      const matchingReviewNode = reviewedByList.find(
        (node) => node['@id'] === expectedEntityId && node.url === expectedProfileUrl,
      );
      if (matchingReviewNode) {
        stats.reviewedByIdOk += 1;
      }

      if (!hasUuid && validator.full_name.trim().length > 0 && Boolean(matchingReviewNode)) {
        interactionToProfileCleanLinks += 1;
        stats.interactionToProfileOk += 1;
      } else {
        missingInteractionToProfile.push(`${detail.canonical_slug}->${validatorHref}`);
      }

      if (!isFounderCuratorPresentation(validator)) {
        const verifiedLabel = formatValidatorVerifiedLicenseLabel(validator, false);
        const formattedLicenses = formatValidatorLicenses(validator);
        if (!verifiedLabel || formattedLicenses.length === 0) {
          interactionLinksWithoutVerifiedLicense.push(`${detail.canonical_slug}:${validator.full_name}`);
        }
      }

      const matchedProfile = profileByHref.get(validatorHref)
        ?? profileByDoctorId.get(validator.doctor_id)?.profile;
      const reciprocalEntry = matchedProfile?.validations.recent.find(
        (entry) => entry.slug === detail.canonical_slug,
      );

      if (!reciprocalEntry) {
        missingProfileToInteraction.push(`${validatorHref}->${detail.canonical_slug}`);
      } else {
        profileToInteractionCleanLinks += 1;
        stats.profileToInteractionOk += 1;
        const pairAnchor = formatValidationPairAnchorLabel(reciprocalEntry);
        if (hasCompleteDrugPairAnchor(pairAnchor, reciprocalEntry)) {
          stats.anchorsWithPairOk += 1;
        } else {
          profileAnchorsWithoutPair.push(`${validatorHref}:${reciprocalEntry.slug}:${pairAnchor}`);
        }
      }
    }
  }

  for (const profile of input.doctorProfiles) {
    const profileHref = buildDoctorProfileHref({
      id: profile.id,
      care_country: profile.care_country,
      public_profile_slug: profile.public_profile_slug,
      first_name: profile.first_name,
      last_name: profile.last_name,
      full_name: profile.full_name,
    });
    for (const entry of profile.validations.recent) {
      const pairAnchor = formatValidationPairAnchorLabel(entry);
      if (!hasCompleteDrugPairAnchor(pairAnchor, entry)) {
        const key = `${profileHref}:${entry.slug}:${pairAnchor}`;
        if (!profileAnchorsWithoutPair.includes(key)) {
          profileAnchorsWithoutPair.push(key);
        }
      }
    }
  }

  const passed = totalPublicValidations > 0
    && interactionToProfileCleanLinks === totalPublicValidations
    && profileToInteractionCleanLinks === totalPublicValidations
    && uuidProfileHrefs.length === 0
    && profileAnchorsWithoutPair.length === 0
    && interactionLinksWithoutVerifiedLicense.length === 0
    && missingInteractionToProfile.length === 0
    && missingProfileToInteraction.length === 0;

  return {
    total_public_validations: totalPublicValidations,
    interaction_to_profile_clean_links: interactionToProfileCleanLinks,
    profile_to_interaction_clean_links: profileToInteractionCleanLinks,
    uuid_profile_hrefs: uuidProfileHrefs,
    profile_anchors_without_pair: profileAnchorsWithoutPair,
    interaction_links_without_verified_license: interactionLinksWithoutVerifiedLicense,
    missing_interaction_to_profile: missingInteractionToProfile,
    missing_profile_to_interaction: missingProfileToInteraction,
    per_doctor: [...perDoctorMap.values()],
    passed,
  };
}

export function buildMethodologyStructuredData(
  coverage: PublicVademecumCoverage | null,
  publicValidators: PublicVademecumValidatorDirectoryEntry[],
  canonicalUrl: string,
): Record<string, unknown> {
  const reviewedBy = publicValidators
    .filter((validator) => Boolean(validator.full_name?.trim()))
    .map((validator) => buildValidatorReviewedByEntry(validator));

  return {
    '@context': 'https://schema.org',
    '@type': 'MedicalWebPage',
    name: 'Metodología del Vademécum Clínico AutaMedica',
    url: canonicalUrl,
    inLanguage: 'es',
    dateModified: coverage?.last_activity_at ?? '2026-12-14T00:00:00Z',
    description: 'Cómo se curan, publican y validan las interacciones medicamentosas en AutaMedica con revisión abierta entre médicos verificados y desacuerdo visible.',
    ...(reviewedBy.length > 0 ? { reviewedBy } : {}),
    publisher: {
      '@type': 'Organization',
      name: 'AutaMedica',
      url: SITE_ORIGIN,
    },
  };
}

export function buildInteractionStructuredData(
  detail: PublicVademecumDetail,
  canonicalUrl: string,
): Record<string, unknown> {
  const question = buildInteractionQuestionTitle(detail.interaction);
  const shortAnswer = buildInteractionShortAnswer(detail.interaction);
  const reviewedBy = detail.featured_validators
    .slice(0, detail.consensus.featured_validators_limit)
    .map((validator) => buildValidatorReviewedByEntry(validator));

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'MedicalWebPage',
        name: question,
        url: canonicalUrl,
        description: `${shortAnswer} ${detail.interaction.clinical_consequence}`.slice(0, 300),
        inLanguage: 'es',
        dateModified: detail.consensus.last_validated_at ?? detail.interaction.updated_at,
        citation: detail.interaction.bibliographic_ref,
        ...(reviewedBy.length > 0 ? { reviewedBy } : {}),
        about: {
          '@type': 'DrugStrength',
          name: detail.interaction.drug_a_name_es,
        },
        publisher: {
          '@type': 'Organization',
          name: 'AutaMedica',
          url: SITE_ORIGIN,
        },
      },
      {
        '@type': 'FAQPage',
        inLanguage: 'es',
        mainEntity: [
          {
            '@type': 'Question',
            name: question,
            acceptedAnswer: {
              '@type': 'Answer',
              text: `${shortAnswer} Consecuencia clínica: ${detail.interaction.clinical_consequence}`,
            },
          },
          {
            '@type': 'Question',
            name: '¿Qué hacer y qué controles se recomiendan?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: `${detail.interaction.action_now} Monitoreo recomendado: ${detail.interaction.monitoring_required}`,
            },
          },
        ],
      },
    ],
  };
}

export function formatIsoDateEs(iso: string | null | undefined): string {
  if (!iso) return 'Sin actividad registrada aún';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return 'Sin actividad registrada aún';
  return parsed.toLocaleDateString('es-AR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function getServerRpcClient(runtimeEnv?: Record<string, unknown> | null): ServerRpcClient {
  return createAstroAdminClient(runtimeEnv) as unknown as ServerRpcClient;
}

export async function fetchPublicVademecumList(
  runtimeEnv: Record<string, unknown> | null | undefined,
  params: {
    severity?: string | null;
    targetType?: string | null;
    search?: string | null;
    limit?: number;
    offset?: number;
  } = {},
): Promise<PublicVademecumListResponse | null> {
  const safeSeverity = params.severity && VALID_SEVERITIES.has(params.severity) ? params.severity : null;
  const safeTargetType = params.targetType && VALID_TARGET_TYPES.has(params.targetType) ? params.targetType : null;
  const safeSearch = params.search?.trim().slice(0, 120) || null;
  const safeLimit = Number.isInteger(params.limit) ? Math.min(100, Math.max(1, Number(params.limit))) : 30;
  const safeOffset = Number.isInteger(params.offset) ? Math.max(0, Number(params.offset)) : 0;

  try {
    const client = getServerRpcClient(runtimeEnv);
    const { data, error } = await client.rpc('list_public_vademecum_interactions', {
      p_severity: safeSeverity,
      p_target_type: safeTargetType,
      p_search: safeSearch,
      p_limit: safeLimit,
      p_offset: safeOffset,
    });
    if (error) {
      logger.error('[vademecum-public] list_public_vademecum_interactions failed', { error });
      return null;
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    return data as PublicVademecumListResponse;
  } catch (err) {
    logger.error('[vademecum-public] list_public_vademecum_interactions threw', { error: err });
    return null;
  }
}

export async function fetchPublicVademecumDetail(
  runtimeEnv: Record<string, unknown> | null | undefined,
  slugOrId: string,
): Promise<PublicVademecumDetail | null> {
  const key = slugOrId.trim();
  if (!key || key.length > 220) return null;

  try {
    const client = getServerRpcClient(runtimeEnv);
    const { data, error } = await client.rpc('get_public_vademecum_interaction', {
      p_slug_or_id: key,
    });
    if (error) {
      logger.error('[vademecum-public] get_public_vademecum_interaction failed', { key, error });
      return null;
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    return data as PublicVademecumDetail;
  } catch (err) {
    logger.error('[vademecum-public] get_public_vademecum_interaction threw', { key, error: err });
    return null;
  }
}

export async function fetchPublicVademecumSitemapEntries(
  runtimeEnv: Record<string, unknown> | null | undefined,
): Promise<PublicSitemapEntries> {
  try {
    const client = getServerRpcClient(runtimeEnv);
    const { data, error } = await client.rpc('list_public_vademecum_sitemap_entries');
    if (error) {
      logger.error('[vademecum-public] list_public_vademecum_sitemap_entries failed', { error });
      return { interactions: [], doctors: [] };
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return { interactions: [], doctors: [] };
    }
    const payload = data as Partial<PublicSitemapEntries>;
    return {
      interactions: Array.isArray(payload.interactions) ? payload.interactions : [],
      doctors: Array.isArray(payload.doctors) ? payload.doctors : [],
    };
  } catch (err) {
    logger.error('[vademecum-public] list_public_vademecum_sitemap_entries threw', { error: err });
    return { interactions: [], doctors: [] };
  }
}

export async function fetchPublicVademecumValidators(
  runtimeEnv: Record<string, unknown> | null | undefined,
  limit = 100,
): Promise<PublicVademecumValidatorDirectoryEntry[]> {
  const safeLimit = Number.isInteger(limit) ? Math.min(200, Math.max(1, limit)) : 100;
  try {
    const client = getServerRpcClient(runtimeEnv);
    const { data, error } = await client.rpc('list_public_vademecum_validators', {
      p_limit: safeLimit,
    });
    if (error) {
      logger.error('[vademecum-public] list_public_vademecum_validators failed', { error });
      return [];
    }
    if (!Array.isArray(data)) return [];
    return data as PublicVademecumValidatorDirectoryEntry[];
  } catch (err) {
    logger.error('[vademecum-public] list_public_vademecum_validators threw', { error: err });
    return [];
  }
}

// ---------------------------------------------------------------------------
// Public Read-Only API v1, Citable Data, OpenAPI 3.1, Citations & Changelog
// ---------------------------------------------------------------------------

export const PUBLIC_VADEMECUM_API_VERSION = '1.0.0';
export const PUBLIC_VADEMECUM_API_BASE_PATH = '/api/v1/vademecum';
export const PUBLIC_VADEMECUM_API_CACHE_CONTROL = 'public, max-age=300, s-maxage=900, stale-while-revalidate=3600';
export const PUBLIC_VADEMECUM_DATASET_CACHE_CONTROL = 'public, max-age=600, s-maxage=1800, stale-while-revalidate=3600';
export const PUBLIC_VADEMECUM_OPENAPI_CACHE_CONTROL = 'public, max-age=1800, s-maxage=3600, stale-while-revalidate=86400';

const MAX_DATASET_PAGES = 20;
const DATASET_PAGE_SIZE = 100;

export const PUBLIC_VADEMECUM_LICENSE = {
  spdx: 'CC-BY-4.0',
  name: 'Creative Commons Attribution 4.0 International (CC BY 4.0)',
  scope: 'Estructura editorial, metadatos citables, agregados de consenso y esquema API de AutaMedica. Los textos farmacológicos de referencia reconocen expresamente a Goodman & Gilman: Las bases farmacológicas de la terapéutica (14ª ed., McGraw Hill, ©2023) como fuente bibliográfica primaria.',
  url: 'https://creativecommons.org/licenses/by/4.0/',
  attribution_required: true,
  medical_disclaimer: 'Material informativo de referencia farmacológica. No constituye indicación médica individual ni reemplaza la evaluación profesional presencial o por videoconsulta.',
} as const;

/**
 * Verified repository corpus snapshot reconciled against data/clinical-vademecum/
 * and supabase/migrations/ (HEAD c7759abc2, 2026-12-28). Live published counts
 * always come from Supabase at request time via list_public_vademecum_interactions.
 */
export const PUBLIC_VADEMECUM_CORPUS_SNAPSHOT = {
  snapshot_date: '2026-12-28',
  verified_commit: 'c7759abc2',
  primary_reference: 'Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed. (McGraw Hill, ©2023)',
  published_interactions_baseline: 489,
  loaded_interactions_total: 636,
  pending_interactions_excluded: 147,
  published_active_ingredients: 299,
  published_prescribable_ingredients: 297,
  published_trigger_substances: 2,
  loaded_active_ingredients_total: 432,
  pending_active_ingredients_excluded: 133,
  published_families: 107,
  loaded_families_total: 123,
  completed_book_units: 8,
  total_book_units: 78,
  completed_guardia_wave1_units: 7,
  total_guardia_wave1_units: 25,
  completed_pages: 286,
  total_book_pages: 2982,
  prior_reference_date: '2026-12-27',
  prior_reference_published_interactions: 489,
  prior_reference_loaded_interactions: 524,
  prior_reference_pending_interactions: 35,
} as const;

export interface PublicVademecumChangelogEntry {
  version: string;
  date: string;
  title: string;
  summary: string;
  published_interactions: number;
  loaded_interactions: number;
}

export const PUBLIC_VADEMECUM_CHANGELOG: readonly PublicVademecumChangelogEntry[] = [
  {
    version: '1.0.0',
    date: '2026-12-28',
    title: 'API pública read-only v1, OpenAPI 3.1 y dataset descargable',
    summary: 'Se habilita la API pública de solo lectura (/api/v1/vademecum/*) exclusiva para registros approved_published, especificación OpenAPI 3.1 estable, descarga completa JSON/CSV y página de datos citables (/vademecum/datos). El corpus cargado en repositorio sube a 636 interacciones tras completar CH-14 (+72) y CH-18 (+40) en pending_clinical_approval, manteniendo 489 publicadas hasta aprobación editorial.',
    published_interactions: 489,
    loaded_interactions: 636,
  },
  {
    version: '0.9.0',
    date: '2026-12-27',
    title: 'Corte de denominador verificado y rediseño de superficies públicas',
    summary: 'Corte de referencia documentado sobre 489 interacciones publicadas y 524 cargadas (35 pendientes) con 299 principios activos publicados sobre 336 cargados (6 de 78 unidades completadas de Goodman & Gilman 14ª ed.).',
    published_interactions: 489,
    loaded_interactions: 524,
  },
  {
    version: '0.8.0',
    date: '2026-12-20',
    title: 'Directorio público de médicos validadores verificados',
    summary: 'Exposición voluntaria de médicos validadores verificados con matrícula activa AR/BR en /vademecum/metodologia y fichas de interacciones, manteniendo estrictamente anónimos los votos de profesionales con perfil privado.',
    published_interactions: 489,
    loaded_interactions: 524,
  },
  {
    version: '0.7.0',
    date: '2026-12-14',
    title: 'Publicación del catálogo SEO de interacciones con desacuerdo visible',
    summary: 'Lanzamiento de /vademecum, /vademecum/metodologia y fichas canónicas /vademecum/interacciones/[slug] con 489 interacciones approved_published (incluida etanol ↔ metoprolol) y consenso abierto entre pares.',
    published_interactions: 489,
    loaded_interactions: 524,
  },
] as const;

export interface PublicVademecumCitations {
  es: string;
  pt: string;
  en: string;
  bibtex: string;
}

export interface PublicVademecumApiListItem {
  id: string;
  slug: string;
  url: string;
  drug_a: {
    id: string;
    name_es: string;
    monograph_status: string;
    priority: string;
  };
  target: {
    type: 'drug' | 'family';
    id: string | null;
    name_es: string | null;
    monograph_status: string | null;
  };
  interaction_type: string;
  severity_tier: PublicInteractionSeverity;
  clinical_consequence: string;
  action_now: string;
  consensus: {
    total_validations: number;
    correct_count: number;
    correct_with_nuance_count: number;
    incorrect_count: number;
    last_validated_at: string | null;
  };
  updated_at: string;
}

export interface PublicVademecumApiValidator {
  full_name: string;
  role_or_specialty: string | null;
  care_country: 'AR' | 'BR';
  location: string;
  licenses: string[];
  profile_url: string;
  verdict: 'correct' | 'correct_with_nuance' | 'incorrect';
  nuance_comment: string | null;
  updated_at: string;
}

export interface PublicVademecumApiDisagreementNote {
  verdict: 'correct_with_nuance' | 'incorrect';
  nuance_comment: string;
  updated_at: string;
  attribution_mode: 'public_validator' | 'anonymous_verified_physician';
  validator_name: string | null;
  validator_role_or_specialty: string | null;
  validator_licenses: string[];
  validator_profile_url: string | null;
}

export interface PublicVademecumApiDetailPayload {
  api_version: string;
  dataset_status: 'approved_published_only';
  generated_at: string;
  canonical_slug: string;
  canonical_url: string;
  license: typeof PUBLIC_VADEMECUM_LICENSE;
  interaction: {
    id: string;
    source_chapter_id: string;
    source_chapter_title: string;
    source_pages: string;
    source_section: string;
    drug_a_id: string;
    drug_a_name_es: string;
    drug_a_monograph_status: string;
    drug_a_dcb_pt: string | null;
    target_type: 'drug' | 'family';
    target_drug_id: string | null;
    target_drug_name_es: string | null;
    target_drug_monograph_status: string | null;
    target_drug_dcb_pt: string | null;
    target_family_id: string | null;
    target_family_name_es: string | null;
    interaction_type: string;
    severity_tier: PublicInteractionSeverity;
    clinical_consequence: string;
    onset_window: string;
    action_now: string;
    monitoring_required: string;
    patient_risk_modifiers: string[];
    mechanism: string;
    aucr_or_magnitude: string | null;
    evidence_level: string;
    bibliographic_ref: string;
    updated_at: string;
  };
  consensus: {
    total_validations: number;
    correct_count: number;
    correct_with_nuance_count: number;
    incorrect_count: number;
    last_validated_at: string | null;
    featured_validators_limit: number;
  };
  public_validators: PublicVademecumApiValidator[];
  disagreement_notes: PublicVademecumApiDisagreementNote[];
  related_interactions: Array<{
    id: string;
    slug: string;
    url: string;
    drug_a_name_es: string;
    target_type: 'drug' | 'family';
    target_name_es: string;
    severity_tier: PublicInteractionSeverity;
    total_validations: number;
  }>;
}

export interface PublicVademecumDenominatorSummary {
  published_interactions_live: number | null;
  validated_interactions_live: number | null;
  interactions_with_disagreement_live: number | null;
  total_active_validations_live: number | null;
  active_validators_live: number | null;
  last_activity_at: string | null;
  by_severity_published: Record<string, { total: number; validated: number }>;
  by_target_type_published: {
    drug: number;
    family: number;
    trigger_involved: number;
  } | null;
  repository_corpus_snapshot: typeof PUBLIC_VADEMECUM_CORPUS_SNAPSHOT;
}

export function buildPublicVademecumSourceMeta() {
  return {
    publisher: 'AutaMedica',
    primary_reference: PUBLIC_VADEMECUM_CORPUS_SNAPSHOT.primary_reference,
    index_url: `${SITE_ORIGIN}/vademecum`,
    methodology_url: `${SITE_ORIGIN}/vademecum/metodologia`,
    citable_data_url: `${SITE_ORIGIN}/vademecum/datos`,
    openapi_url: `${SITE_ORIGIN}${PUBLIC_VADEMECUM_API_BASE_PATH}/openapi.json`,
    dataset_json_url: `${SITE_ORIGIN}${PUBLIC_VADEMECUM_API_BASE_PATH}/dataset?format=json`,
    dataset_csv_url: `${SITE_ORIGIN}${PUBLIC_VADEMECUM_API_BASE_PATH}/dataset?format=csv`,
  };
}

export function buildPublicDenominatorSummary(
  coverage: PublicVademecumCoverage | null,
): PublicVademecumDenominatorSummary {
  return {
    published_interactions_live: coverage ? coverage.total_published_interactions : null,
    validated_interactions_live: coverage ? coverage.validated_interactions_count : null,
    interactions_with_disagreement_live: coverage ? coverage.interactions_with_disagreement_count : null,
    total_active_validations_live: coverage ? coverage.total_active_validations : null,
    active_validators_live: coverage ? coverage.active_validators_count : null,
    last_activity_at: coverage?.last_activity_at ?? null,
    by_severity_published: coverage?.by_severity ?? {},
    by_target_type_published: coverage?.by_target_type ?? null,
    repository_corpus_snapshot: PUBLIC_VADEMECUM_CORPUS_SNAPSHOT,
  };
}

export function buildPublicVademecumCitations(
  coverage: PublicVademecumCoverage | null = null,
): PublicVademecumCitations {
  const publishedCount = coverage?.total_published_interactions
    ?? PUBLIC_VADEMECUM_CORPUS_SNAPSHOT.published_interactions_baseline;
  const loadedCount = PUBLIC_VADEMECUM_CORPUS_SNAPSHOT.loaded_interactions_total;
  const snapshotDate = PUBLIC_VADEMECUM_CORPUS_SNAPSHOT.snapshot_date;
  const canonicalUrl = `${SITE_ORIGIN}/vademecum/datos`;

  return {
    es: `AutaMedica (${snapshotDate}). Vademécum Clínico de Interacciones Medicamentosas — Dataset público y API v${PUBLIC_VADEMECUM_API_VERSION} (${publishedCount} interacciones publicadas sobre ${loadedCount} cargadas en corpus; fuente primaria: Goodman & Gilman, 14ª ed.). Disponible en: ${canonicalUrl}. Licencia CC BY 4.0.`,
    pt: `AutaMedica (${snapshotDate}). Vademecum Clínico de Interações Medicamentosas — Conjunto de dados público e API v${PUBLIC_VADEMECUM_API_VERSION} (${publishedCount} interações publicadas de ${loadedCount} carregadas no corpus; fonte primária: Goodman & Gilman, 14ª ed.). Disponível em: ${canonicalUrl}. Licença CC BY 4.0.`,
    en: `AutaMedica (${snapshotDate}). Clinical Drug Interactions Vademecum — Public Read-Only Dataset and API v${PUBLIC_VADEMECUM_API_VERSION} (${publishedCount} published interactions out of ${loadedCount} loaded in corpus; primary bibliographic source: Goodman & Gilman, 14th ed.). Available at: ${canonicalUrl}. Licensed under CC BY 4.0.`,
    bibtex: [
      `@dataset{autamedica_vademecum_interactions_2026,`,
      `  author       = {{AutaMedica}},`,
      `  title        = {{Vadem{\\'e}cum Cl{\\'i}nico de Interacciones Medicamentosas: Dataset P{\\'u}blico y API v${PUBLIC_VADEMECUM_API_VERSION}}},`,
      `  year         = {2026},`,
      `  month        = dec,`,
      `  version      = {${PUBLIC_VADEMECUM_API_VERSION}},`,
      `  note         = {${publishedCount} interacciones aprobadas y publicadas sobre ${loadedCount} cargadas al ${snapshotDate}; fuente primaria: Goodman \\& Gilman 14a ed.},`,
      `  url          = {${canonicalUrl}},`,
      `  license      = {CC-BY-4.0}`,
      `}`,
    ].join('\n'),
  };
}

export function buildPublicVademecumApiHeaders(
  cacheControl: string,
  contentType = 'application/json; charset=utf-8',
  extraHeaders: Record<string, string> = {},
): Headers {
  const headers = new Headers({
    'Content-Type': contentType,
    'Cache-Control': cacheControl,
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Accept, Content-Type',
    'X-API-Version': PUBLIC_VADEMECUM_API_VERSION,
    'X-Robots-Tag': 'noindex',
    ...extraHeaders,
  });
  return headers;
}

export function buildPublicApiOptionsResponse(): Response {
  return new Response(null, {
    status: 204,
    headers: buildPublicVademecumApiHeaders('public, max-age=86400', 'text/plain; charset=utf-8'),
  });
}

export function buildPublicApiMethodNotAllowedResponse(): Response {
  return new Response(
    JSON.stringify({
      error: {
        code: 'method_not_allowed',
        message: 'Esta API pública es estrictamente de solo lectura (GET, HEAD, OPTIONS).',
      },
    }),
    {
      status: 405,
      headers: buildPublicVademecumApiHeaders(NO_STORE_CACHE_CONTROL, 'application/json; charset=utf-8', {
        Allow: 'GET, HEAD, OPTIONS',
      }),
    },
  );
}

export function buildPublicApiErrorResponse(
  status: number,
  code: string,
  message: string,
  details?: Record<string, unknown>,
): Response {
  return new Response(
    JSON.stringify({
      error: {
        code,
        message,
        ...(details ? { details } : {}),
      },
    }),
    {
      status,
      headers: buildPublicVademecumApiHeaders(NO_STORE_CACHE_CONTROL),
    },
  );
}

export function parsePublicInteractionListQuery(searchParams: URLSearchParams):
  | {
      ok: true;
      value: {
        severity: PublicInteractionSeverity | null;
        targetType: 'drug' | 'family' | null;
        search: string | null;
        limit: number;
        offset: number;
      };
    }
  | { ok: false; code: string; message: string } {
  const rawSeverity = searchParams.get('severity')?.trim() ?? '';
  if (rawSeverity && !VALID_SEVERITIES.has(rawSeverity)) {
    return {
      ok: false,
      code: 'invalid_severity',
      message: 'Parámetro severity inválido. Valores permitidos: contraindicated, major_action_required, moderate_monitor, minor.',
    };
  }

  const rawTargetType = searchParams.get('target_type')?.trim() ?? '';
  if (rawTargetType && !VALID_TARGET_TYPES.has(rawTargetType)) {
    return {
      ok: false,
      code: 'invalid_target_type',
      message: 'Parámetro target_type inválido. Valores permitidos: drug, family.',
    };
  }

  const rawLimit = searchParams.get('limit')?.trim() ?? '';
  let limit = 30;
  if (rawLimit !== '') {
    if (!/^\d+$/.test(rawLimit)) {
      return { ok: false, code: 'invalid_limit', message: 'Parámetro limit debe ser un entero entre 1 y 100.' };
    }
    const parsedLimit = Number.parseInt(rawLimit, 10);
    if (parsedLimit < 1 || parsedLimit > 100) {
      return { ok: false, code: 'invalid_limit', message: 'Parámetro limit debe estar entre 1 y 100.' };
    }
    limit = parsedLimit;
  }

  const rawOffset = searchParams.get('offset')?.trim() ?? '';
  let offset = 0;
  if (rawOffset !== '') {
    if (!/^\d+$/.test(rawOffset)) {
      return { ok: false, code: 'invalid_offset', message: 'Parámetro offset debe ser un entero mayor o igual a 0.' };
    }
    offset = Number.parseInt(rawOffset, 10);
  }

  const rawQuery = searchParams.get('q')?.trim() ?? '';
  const search = rawQuery ? rawQuery.slice(0, 120) : null;

  return {
    ok: true,
    value: {
      severity: rawSeverity ? (rawSeverity as PublicInteractionSeverity) : null,
      targetType: rawTargetType ? (rawTargetType as 'drug' | 'family') : null,
      search,
      limit,
      offset,
    },
  };
}

export function parsePublicDatasetQuery(searchParams: URLSearchParams):
  | {
      ok: true;
      value: {
        format: 'json' | 'csv';
        severity: PublicInteractionSeverity | null;
        targetType: 'drug' | 'family' | null;
        download: boolean;
      };
    }
  | { ok: false; code: string; message: string } {
  const rawFormat = (searchParams.get('format')?.trim().toLowerCase() ?? 'json') || 'json';
  if (rawFormat !== 'json' && rawFormat !== 'csv') {
    return {
      ok: false,
      code: 'invalid_format',
      message: 'Parámetro format inválido. Valores permitidos: json, csv.',
    };
  }

  const rawSeverity = searchParams.get('severity')?.trim() ?? '';
  if (rawSeverity && !VALID_SEVERITIES.has(rawSeverity)) {
    return {
      ok: false,
      code: 'invalid_severity',
      message: 'Parámetro severity inválido. Valores permitidos: contraindicated, major_action_required, moderate_monitor, minor.',
    };
  }

  const rawTargetType = searchParams.get('target_type')?.trim() ?? '';
  if (rawTargetType && !VALID_TARGET_TYPES.has(rawTargetType)) {
    return {
      ok: false,
      code: 'invalid_target_type',
      message: 'Parámetro target_type inválido. Valores permitidos: drug, family.',
    };
  }

  const rawDownload = searchParams.get('download')?.trim().toLowerCase() ?? '';
  const download = rawFormat === 'csv' || rawDownload === '1' || rawDownload === 'true';

  return {
    ok: true,
    value: {
      format: rawFormat,
      severity: rawSeverity ? (rawSeverity as PublicInteractionSeverity) : null,
      targetType: rawTargetType ? (rawTargetType as 'drug' | 'family') : null,
      download,
    },
  };
}

export function serializePublicApiInteractionListItem(
  item: PublicVademecumListItem,
): PublicVademecumApiListItem {
  const targetId = item.target_type === 'family' ? item.target_family_id : item.target_drug_id;
  const targetName = item.target_type === 'family' ? item.target_family_name_es : item.target_drug_name_es;
  const targetStatus = item.target_type === 'family' ? null : item.target_drug_monograph_status;

  return {
    id: item.id,
    slug: item.slug,
    url: `${SITE_ORIGIN}${buildInteractionHref(item.slug)}`,
    drug_a: {
      id: item.drug_a_id,
      name_es: item.drug_a_name_es,
      monograph_status: item.drug_a_monograph_status,
      priority: item.drug_a_priority,
    },
    target: {
      type: item.target_type,
      id: targetId,
      name_es: targetName,
      monograph_status: targetStatus,
    },
    interaction_type: item.interaction_type,
    severity_tier: item.severity_tier,
    clinical_consequence: item.clinical_consequence,
    action_now: item.action_now,
    consensus: {
      total_validations: item.total_validations,
      correct_count: item.correct_count,
      correct_with_nuance_count: item.correct_with_nuance_count,
      incorrect_count: item.incorrect_count,
      last_validated_at: item.last_validated_at,
    },
    updated_at: item.updated_at,
  };
}

export function serializePublicApiInteractionDetail(
  detail: PublicVademecumDetail,
  generatedAt: string = new Date().toISOString(),
): PublicVademecumApiDetailPayload {
  const canonicalUrl = `${SITE_ORIGIN}${buildInteractionHref(detail.canonical_slug)}`;

  const publicValidators: PublicVademecumApiValidator[] = detail.featured_validators.map((validator) => {
    const isFounderCurator = isFounderCuratorPresentation(validator);
    return {
      full_name: validator.full_name,
      role_or_specialty: isFounderCurator ? getFounderCuratorRoleLabel(false) : validator.specialty,
      care_country: validator.care_country,
      location: formatValidatorLocation(validator),
      licenses: isFounderCurator ? [] : formatValidatorLicenses(validator),
      profile_url: `${SITE_ORIGIN}${buildDoctorProfileHref({
        id: validator.doctor_id,
        care_country: validator.care_country,
        public_profile_slug: validator.public_profile_slug,
        first_name: validator.first_name,
        last_name: validator.last_name,
        full_name: validator.full_name,
      })}`,
      verdict: validator.verdict,
      nuance_comment: validator.nuance_comment,
      updated_at: validator.updated_at,
    };
  });

  const disagreementNotes: PublicVademecumApiDisagreementNote[] = detail.disagreement_notes.map((note) => {
    if (!note.is_public_validator || !note.doctor_id || !note.care_country || !note.full_name) {
      return {
        verdict: note.verdict,
        nuance_comment: note.nuance_comment,
        updated_at: note.updated_at,
        attribution_mode: 'anonymous_verified_physician',
        validator_name: null,
        validator_role_or_specialty: null,
        validator_licenses: [],
        validator_profile_url: null,
      };
    }

    const isFounderCurator = isFounderCuratorPresentation({
      doctor_id: note.doctor_id,
      full_name: note.full_name,
      licenses: note.licenses,
    });

    return {
      verdict: note.verdict,
      nuance_comment: note.nuance_comment,
      updated_at: note.updated_at,
      attribution_mode: 'public_validator',
      validator_name: note.full_name,
      validator_role_or_specialty: isFounderCurator ? getFounderCuratorRoleLabel(false) : note.specialty,
      validator_licenses: isFounderCurator
        ? []
        : formatValidatorLicenses({
            care_country: note.care_country,
            uf_brazil: note.uf_brazil,
            licenses: note.licenses,
          }),
      validator_profile_url: `${SITE_ORIGIN}${buildDoctorProfileHref({
        id: note.doctor_id,
        care_country: note.care_country,
        public_profile_slug: note.public_profile_slug,
        first_name: note.first_name,
        last_name: note.last_name,
        full_name: note.full_name,
      })}`,
    };
  });

  return {
    api_version: PUBLIC_VADEMECUM_API_VERSION,
    dataset_status: 'approved_published_only',
    generated_at: generatedAt,
    canonical_slug: detail.canonical_slug,
    canonical_url: canonicalUrl,
    license: PUBLIC_VADEMECUM_LICENSE,
    interaction: {
      id: detail.interaction.id,
      source_chapter_id: detail.interaction.source_chapter_id,
      source_chapter_title: detail.interaction.source_chapter_title,
      source_pages: detail.interaction.source_pages,
      source_section: detail.interaction.source_section,
      drug_a_id: detail.interaction.drug_a_id,
      drug_a_name_es: detail.interaction.drug_a_name_es,
      drug_a_monograph_status: detail.interaction.drug_a_monograph_status,
      drug_a_dcb_pt: detail.interaction.drug_a_dcb_pt,
      target_type: detail.interaction.target_type,
      target_drug_id: detail.interaction.target_drug_id,
      target_drug_name_es: detail.interaction.target_drug_name_es,
      target_drug_monograph_status: detail.interaction.target_drug_monograph_status,
      target_drug_dcb_pt: detail.interaction.target_drug_dcb_pt,
      target_family_id: detail.interaction.target_family_id,
      target_family_name_es: detail.interaction.target_family_name_es,
      interaction_type: detail.interaction.interaction_type,
      severity_tier: detail.interaction.severity_tier,
      clinical_consequence: detail.interaction.clinical_consequence,
      onset_window: detail.interaction.onset_window,
      action_now: detail.interaction.action_now,
      monitoring_required: detail.interaction.monitoring_required,
      patient_risk_modifiers: detail.interaction.patient_risk_modifiers,
      mechanism: detail.interaction.mechanism,
      aucr_or_magnitude: detail.interaction.aucr_or_magnitude,
      evidence_level: detail.interaction.evidence_level,
      bibliographic_ref: detail.interaction.bibliographic_ref,
      updated_at: detail.interaction.updated_at,
    },
    consensus: {
      total_validations: detail.consensus.total_validations,
      correct_count: detail.consensus.correct_count,
      correct_with_nuance_count: detail.consensus.correct_with_nuance_count,
      incorrect_count: detail.consensus.incorrect_count,
      last_validated_at: detail.consensus.last_validated_at,
      featured_validators_limit: detail.consensus.featured_validators_limit,
    },
    public_validators: publicValidators,
    disagreement_notes: disagreementNotes,
    related_interactions: detail.related_interactions.map((rel) => ({
      id: rel.id,
      slug: rel.slug,
      url: `${SITE_ORIGIN}${buildInteractionHref(rel.slug)}`,
      drug_a_name_es: rel.drug_a_name_es,
      target_type: rel.target_type,
      target_name_es: rel.target_name_es,
      severity_tier: rel.severity_tier,
      total_validations: rel.total_validations,
    })),
  };
}

export function escapeCsvField(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const text = String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

export const PUBLIC_DATASET_CSV_HEADERS = [
  'id',
  'slug',
  'url',
  'drug_a_id',
  'drug_a_name_es',
  'drug_a_monograph_status',
  'drug_a_priority',
  'target_type',
  'target_id',
  'target_name_es',
  'interaction_type',
  'severity_tier',
  'clinical_consequence',
  'action_now',
  'total_validations',
  'correct_count',
  'correct_with_nuance_count',
  'incorrect_count',
  'last_validated_at',
  'updated_at',
] as const;

export function serializeInteractionsToCsv(items: PublicVademecumApiListItem[]): string {
  const lines = [PUBLIC_DATASET_CSV_HEADERS.join(',')];
  for (const item of items) {
    lines.push([
      item.id,
      item.slug,
      item.url,
      item.drug_a.id,
      item.drug_a.name_es,
      item.drug_a.monograph_status,
      item.drug_a.priority,
      item.target.type,
      item.target.id,
      item.target.name_es,
      item.interaction_type,
      item.severity_tier,
      item.clinical_consequence,
      item.action_now,
      item.consensus.total_validations,
      item.consensus.correct_count,
      item.consensus.correct_with_nuance_count,
      item.consensus.incorrect_count,
      item.consensus.last_validated_at,
      item.updated_at,
    ].map(escapeCsvField).join(','));
  }
  return `${lines.join('\r\n')}\r\n`;
}

export async function fetchAllPublishedVademecumInteractions(
  runtimeEnv: Record<string, unknown> | null | undefined,
  filters: {
    severity?: PublicInteractionSeverity | null;
    targetType?: 'drug' | 'family' | null;
    search?: string;
  } = {},
): Promise<{ items: PublicVademecumApiListItem[]; total: number; coverage: PublicVademecumCoverage } | null> {
  const firstPage = await fetchPublicVademecumList(runtimeEnv, {
    ...filters,
    limit: DATASET_PAGE_SIZE,
    offset: 0,
  });

  if (!firstPage) return null;

  const collected: PublicVademecumApiListItem[] = firstPage.items.map(serializePublicApiInteractionListItem);
  const total = firstPage.total;

  if (total <= collected.length) {
    return { items: collected, total, coverage: firstPage.coverage };
  }

  const totalPages = Math.min(MAX_DATASET_PAGES, Math.ceil(total / DATASET_PAGE_SIZE));
  for (let page = 1; page < totalPages; page += 1) {
    const nextPage = await fetchPublicVademecumList(runtimeEnv, {
      ...filters,
      limit: DATASET_PAGE_SIZE,
      offset: page * DATASET_PAGE_SIZE,
    });
    if (!nextPage) {
      logger.error('[vademecum-public] fetchAllPublishedVademecumInteractions aborted on incomplete page', {
        page,
        totalPages,
      });
      return null;
    }
    for (const item of nextPage.items) {
      collected.push(serializePublicApiInteractionListItem(item));
    }
  }

  return {
    items: collected,
    total,
    coverage: firstPage.coverage,
  };
}

export function buildPublicVademecumOpenApiSpec(): Record<string, unknown> {
  return {
    openapi: '3.1.0',
    info: {
      title: 'AutaMedica Public Drug Interactions API',
      version: PUBLIC_VADEMECUM_API_VERSION,
      summary: 'Read-only public API and downloadable dataset of approved published drug interactions.',
      description: [
        'API pública de solo lectura del Vademécum Clínico de AutaMedica.',
        'Expone únicamente interacciones medicamentosas en estado approved_published (nunca borradores ni registros pending_clinical_approval), sin requerir claves ni exponer endpoints internos, pacientes ni médicos privados.',
        `Fuente bibliográfica primaria: ${PUBLIC_VADEMECUM_CORPUS_SNAPSHOT.primary_reference}.`,
        'La atribución de médicos validadores en el detalle de cada interacción se limita estrictamente a profesionales verificados que activaron su perfil público; cualquier validación con perfil privado permanece anónima.',
      ].join(' '),
      contact: {
        name: 'AutaMedica Vademécum Clínico',
        url: `${SITE_ORIGIN}/vademecum/datos`,
      },
      license: {
        name: PUBLIC_VADEMECUM_LICENSE.name,
        identifier: PUBLIC_VADEMECUM_LICENSE.spdx,
        url: PUBLIC_VADEMECUM_LICENSE.url,
      },
    },
    servers: [
      {
        url: SITE_ORIGIN,
        description: 'Producción pública (read-only)',
      },
    ],
    externalDocs: {
      description: 'Metodología, denominador verificado, citas ES/PT/EN y changelog',
      url: `${SITE_ORIGIN}/vademecum/datos`,
    },
    tags: [
      {
        name: 'Interactions',
        description: 'Consulta paginada y detalle clínico de interacciones medicamentosas publicadas.',
      },
      {
        name: 'Dataset',
        description: 'Exportación completa descargable en JSON y CSV solo de interacciones publicadas.',
      },
      {
        name: 'Specification',
        description: 'Documento OpenAPI 3.1.0 estable de la superficie pública read-only.',
      },
    ],
    paths: {
      '/api/v1/vademecum/interactions': {
        get: {
          tags: ['Interactions'],
          operationId: 'listPublishedInteractions',
          summary: 'Listar interacciones medicamentosas publicadas',
          description: 'Devuelve interacciones medicamentosas en estado approved_published con paginación, filtros por severidad/tipo, búsqueda de texto y el sello de denominador en vivo.',
          parameters: [
            {
              name: 'severity',
              in: 'query',
              required: false,
              description: 'Filtrar por nivel de severidad clínica.',
              schema: { $ref: '#/components/schemas/SeverityTier' },
            },
            {
              name: 'target_type',
              in: 'query',
              required: false,
              description: 'Filtrar por tipo de contraparte (fármaco/disparador o familia terapéutica).',
              schema: { type: 'string', enum: ['drug', 'family'] },
            },
            {
              name: 'q',
              in: 'query',
              required: false,
              description: 'Búsqueda por principio activo (ES/EN/PT), familia o consecuencia clínica (máx. 120 caracteres).',
              schema: { type: 'string', maxLength: 120 },
            },
            {
              name: 'limit',
              in: 'query',
              required: false,
              description: 'Cantidad de resultados por página (1 a 100).',
              schema: { type: 'integer', minimum: 1, maximum: 100, default: 30 },
            },
            {
              name: 'offset',
              in: 'query',
              required: false,
              description: 'Desplazamiento inicial para paginación (>= 0).',
              schema: { type: 'integer', minimum: 0, default: 0 },
            },
          ],
          responses: {
            '200': {
              description: 'Listado paginado de interacciones publicadas.',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/InteractionListResponse' },
                },
              },
            },
            '400': {
              description: 'Parámetros de consulta inválidos.',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
            '429': {
              description: 'Límite de tasa excedido (60 solicitudes por minuto por IP).',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
            '503': {
              description: 'Catálogo público temporalmente no disponible.',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
          },
        },
      },
      '/api/v1/vademecum/interactions/{slug}': {
        get: {
          tags: ['Interactions'],
          operationId: 'getPublishedInteraction',
          summary: 'Obtener detalle de una interacción publicada',
          description: 'Devuelve la ficha clínica publicada por slug canónico, slug inverso o ID de interacción, junto con el consenso agregado y notas clínicas (atribución nominal solo para validadores con perfil público activo).',
          parameters: [
            {
              name: 'slug',
              in: 'path',
              required: true,
              description: 'Slug canónico (ej. etanol-y-metoprolol) o ID de interacción publicada (ej. INT-CH27-ETANOL-METOPROLOL).',
              schema: { type: 'string', minLength: 1, maxLength: 220 },
              example: 'etanol-y-metoprolol',
            },
          ],
          responses: {
            '200': {
              description: 'Detalle completo de la interacción publicada.',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/InteractionDetailResponse' },
                },
              },
            },
            '404': {
              description: 'Interacción no encontrada o no publicada.',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
            '429': {
              description: 'Límite de tasa excedido.',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
          },
        },
      },
      '/api/v1/vademecum/dataset': {
        get: {
          tags: ['Dataset'],
          operationId: 'downloadPublishedInteractionsDataset',
          summary: 'Descargar dataset completo de interacciones publicadas (JSON o CSV)',
          description: 'Exporta todas las interacciones en estado approved_published en formato JSON (con metadatos de denominador, citas ES/PT/EN, licencia CC BY 4.0 y changelog) o CSV RFC 4180.',
          parameters: [
            {
              name: 'format',
              in: 'query',
              required: false,
              description: 'Formato de exportación del dataset.',
              schema: { type: 'string', enum: ['json', 'csv'], default: 'json' },
            },
            {
              name: 'severity',
              in: 'query',
              required: false,
              description: 'Filtro opcional por severidad.',
              schema: { $ref: '#/components/schemas/SeverityTier' },
            },
            {
              name: 'target_type',
              in: 'query',
              required: false,
              description: 'Filtro opcional por tipo de contraparte.',
              schema: { type: 'string', enum: ['drug', 'family'] },
            },
            {
              name: 'download',
              in: 'query',
              required: false,
              description: 'Si es 1 o true, añade Content-Disposition: attachment también para JSON.',
              schema: { type: 'string', enum: ['1', 'true'] },
            },
          ],
          responses: {
            '200': {
              description: 'Dataset completo de interacciones publicadas.',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/DatasetJsonResponse' },
                },
                'text/csv': {
                  schema: { type: 'string' },
                },
              },
            },
            '400': {
              description: 'Parámetros inválidos.',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
            '429': {
              description: 'Límite de tasa excedido.',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
            '503': {
              description: 'Dataset temporalmente no disponible.',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
          },
        },
      },
      '/api/v1/vademecum/openapi.json': {
        get: {
          tags: ['Specification'],
          operationId: 'getPublicOpenApiSpecification',
          summary: 'Obtener especificación OpenAPI 3.1.0',
          description: 'Devuelve este documento OpenAPI 3.1.0 estable de la API pública de interacciones medicamentosas.',
          responses: {
            '200': {
              description: 'Documento OpenAPI 3.1.0.',
              content: {
                'application/json': {
                  schema: { type: 'object' },
                },
              },
            },
          },
        },
      },
    },
    components: {
      schemas: {
        SeverityTier: {
          type: 'string',
          enum: ['contraindicated', 'major_action_required', 'moderate_monitor', 'minor'],
        },
        LicenseMetadata: {
          type: 'object',
          required: ['spdx', 'name', 'url', 'attribution_required', 'medical_disclaimer'],
          properties: {
            spdx: { type: 'string', example: 'CC-BY-4.0' },
            name: { type: 'string' },
            scope: { type: 'string' },
            url: { type: 'string', format: 'uri' },
            attribution_required: { type: 'boolean' },
            medical_disclaimer: { type: 'string' },
          },
        },
        ConsensusSummary: {
          type: 'object',
          required: ['total_validations', 'correct_count', 'correct_with_nuance_count', 'incorrect_count'],
          properties: {
            total_validations: { type: 'integer', minimum: 0 },
            correct_count: { type: 'integer', minimum: 0 },
            correct_with_nuance_count: { type: 'integer', minimum: 0 },
            incorrect_count: { type: 'integer', minimum: 0 },
            last_validated_at: { type: ['string', 'null'], format: 'date-time' },
          },
        },
        InteractionListItem: {
          type: 'object',
          required: ['id', 'slug', 'url', 'drug_a', 'target', 'interaction_type', 'severity_tier', 'clinical_consequence', 'action_now', 'consensus', 'updated_at'],
          properties: {
            id: { type: 'string', example: 'INT-CH27-ETANOL-METOPROLOL' },
            slug: { type: 'string', example: 'etanol-y-metoprolol' },
            url: { type: 'string', format: 'uri' },
            drug_a: {
              type: 'object',
              required: ['id', 'name_es', 'monograph_status', 'priority'],
              properties: {
                id: { type: 'string' },
                name_es: { type: 'string' },
                monograph_status: { type: 'string' },
                priority: { type: 'string' },
              },
            },
            target: {
              type: 'object',
              required: ['type', 'id', 'name_es', 'monograph_status'],
              properties: {
                type: { type: 'string', enum: ['drug', 'family'] },
                id: { type: ['string', 'null'] },
                name_es: { type: ['string', 'null'] },
                monograph_status: { type: ['string', 'null'] },
              },
            },
            interaction_type: { type: 'string' },
            severity_tier: { $ref: '#/components/schemas/SeverityTier' },
            clinical_consequence: { type: 'string' },
            action_now: { type: 'string' },
            consensus: { $ref: '#/components/schemas/ConsensusSummary' },
            updated_at: { type: 'string', format: 'date-time' },
          },
        },
        DenominatorSummary: {
          type: 'object',
          required: ['published_interactions_live', 'repository_corpus_snapshot'],
          properties: {
            published_interactions_live: { type: ['integer', 'null'] },
            validated_interactions_live: { type: ['integer', 'null'] },
            interactions_with_disagreement_live: { type: ['integer', 'null'] },
            total_active_validations_live: { type: ['integer', 'null'] },
            active_validators_live: { type: ['integer', 'null'] },
            last_activity_at: { type: ['string', 'null'], format: 'date-time' },
            by_severity_published: { type: 'object' },
            by_target_type_published: { type: ['object', 'null'] },
            repository_corpus_snapshot: {
              type: 'object',
              properties: {
                snapshot_date: { type: 'string', format: 'date' },
                verified_commit: { type: 'string' },
                published_interactions_baseline: { type: 'integer' },
                loaded_interactions_total: { type: 'integer' },
                pending_interactions_excluded: { type: 'integer' },
                published_active_ingredients: { type: 'integer' },
                loaded_active_ingredients_total: { type: 'integer' },
                completed_book_units: { type: 'integer' },
                total_book_units: { type: 'integer' },
              },
            },
          },
        },
        InteractionListResponse: {
          type: 'object',
          required: ['api_version', 'dataset_status', 'generated_at', 'source', 'license', 'denominator', 'pagination', 'items'],
          properties: {
            api_version: { type: 'string', example: PUBLIC_VADEMECUM_API_VERSION },
            dataset_status: { type: 'string', enum: ['approved_published_only'] },
            generated_at: { type: 'string', format: 'date-time' },
            source: { type: 'object' },
            license: { $ref: '#/components/schemas/LicenseMetadata' },
            denominator: { $ref: '#/components/schemas/DenominatorSummary' },
            pagination: {
              type: 'object',
              required: ['total', 'limit', 'offset', 'has_more'],
              properties: {
                total: { type: 'integer', minimum: 0 },
                limit: { type: 'integer', minimum: 1, maximum: 100 },
                offset: { type: 'integer', minimum: 0 },
                has_more: { type: 'boolean' },
              },
            },
            items: {
              type: 'array',
              items: { $ref: '#/components/schemas/InteractionListItem' },
            },
          },
        },
        InteractionDetailResponse: {
          type: 'object',
          required: ['api_version', 'dataset_status', 'generated_at', 'canonical_slug', 'canonical_url', 'license', 'interaction', 'consensus', 'public_validators', 'disagreement_notes', 'related_interactions'],
          properties: {
            api_version: { type: 'string', example: PUBLIC_VADEMECUM_API_VERSION },
            dataset_status: { type: 'string', enum: ['approved_published_only'] },
            generated_at: { type: 'string', format: 'date-time' },
            canonical_slug: { type: 'string' },
            canonical_url: { type: 'string', format: 'uri' },
            license: { $ref: '#/components/schemas/LicenseMetadata' },
            interaction: { type: 'object' },
            consensus: { $ref: '#/components/schemas/ConsensusSummary' },
            public_validators: { type: 'array', items: { type: 'object' } },
            disagreement_notes: { type: 'array', items: { type: 'object' } },
            related_interactions: { type: 'array', items: { type: 'object' } },
          },
        },
        DatasetJsonResponse: {
          type: 'object',
          required: ['api_version', 'dataset_status', 'generated_at', 'source', 'license', 'citations', 'denominator', 'changelog', 'total_items', 'items'],
          properties: {
            api_version: { type: 'string', example: PUBLIC_VADEMECUM_API_VERSION },
            dataset_status: { type: 'string', enum: ['approved_published_only'] },
            generated_at: { type: 'string', format: 'date-time' },
            source: { type: 'object' },
            license: { $ref: '#/components/schemas/LicenseMetadata' },
            citations: {
              type: 'object',
              required: ['es', 'pt', 'en', 'bibtex'],
              properties: {
                es: { type: 'string' },
                pt: { type: 'string' },
                en: { type: 'string' },
                bibtex: { type: 'string' },
              },
            },
            denominator: { $ref: '#/components/schemas/DenominatorSummary' },
            changelog: { type: 'array', items: { type: 'object' } },
            total_items: { type: 'integer', minimum: 0 },
            items: {
              type: 'array',
              items: { $ref: '#/components/schemas/InteractionListItem' },
            },
          },
        },
        ErrorResponse: {
          type: 'object',
          required: ['error'],
          properties: {
            error: {
              type: 'object',
              required: ['code', 'message'],
              properties: {
                code: { type: 'string' },
                message: { type: 'string' },
                details: { type: 'object' },
              },
            },
          },
        },
      },
    },
  };
}

export function buildCitableDataStructuredData(
  coverage: PublicVademecumCoverage | null,
  canonicalUrl: string,
): Record<string, unknown> {
  const publishedCount = coverage?.total_published_interactions
    ?? PUBLIC_VADEMECUM_CORPUS_SNAPSHOT.published_interactions_baseline;
  const loadedCount = PUBLIC_VADEMECUM_CORPUS_SNAPSHOT.loaded_interactions_total;
  const dateModified = coverage?.last_activity_at ?? `${PUBLIC_VADEMECUM_CORPUS_SNAPSHOT.snapshot_date}T00:00:00Z`;

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Dataset',
        name: 'Vademécum Clínico de Interacciones Medicamentosas — Dataset Público AutaMedica',
        alternateName: 'AutaMedica Public Drug Interactions Dataset',
        description: `Conjunto de datos abiertos y citables de ${publishedCount} interacciones medicamentosas aprobadas y publicadas (sobre ${loadedCount} cargadas en el corpus al ${PUBLIC_VADEMECUM_CORPUS_SNAPSHOT.snapshot_date}), estructurado desde Goodman & Gilman (14ª ed.) con revisión abierta entre médicos verificados.`,
        url: canonicalUrl,
        version: PUBLIC_VADEMECUM_API_VERSION,
        inLanguage: 'es',
        datePublished: '2026-12-14',
        dateModified,
        isAccessibleForFree: true,
        license: PUBLIC_VADEMECUM_LICENSE.url,
        citation: PUBLIC_VADEMECUM_CORPUS_SNAPSHOT.primary_reference,
        keywords: [
          'interacciones medicamentosas',
          'vademécum clínico',
          'farmacología',
          'drug interactions dataset',
          'Goodman & Gilman',
          'OpenAPI',
        ],
        variableMeasured: [
          'severity_tier',
          'interaction_type',
          'clinical_consequence',
          'action_now',
          'peer_validation_consensus',
        ],
        creator: {
          '@type': 'Organization',
          name: 'AutaMedica',
          url: SITE_ORIGIN,
        },
        publisher: {
          '@type': 'Organization',
          name: 'AutaMedica',
          url: SITE_ORIGIN,
        },
        distribution: [
          {
            '@type': 'DataDownload',
            encodingFormat: 'application/json',
            contentUrl: `${SITE_ORIGIN}${PUBLIC_VADEMECUM_API_BASE_PATH}/dataset?format=json`,
          },
          {
            '@type': 'DataDownload',
            encodingFormat: 'text/csv',
            contentUrl: `${SITE_ORIGIN}${PUBLIC_VADEMECUM_API_BASE_PATH}/dataset?format=csv`,
          },
        ],
      },
      {
        '@type': 'WebAPI',
        name: 'AutaMedica Public Drug Interactions API v1',
        description: 'API REST pública de solo lectura para consultar interacciones medicamentosas aprobadas y publicadas.',
        url: `${SITE_ORIGIN}${PUBLIC_VADEMECUM_API_BASE_PATH}/interactions`,
        documentation: `${SITE_ORIGIN}${PUBLIC_VADEMECUM_API_BASE_PATH}/openapi.json`,
        provider: {
          '@type': 'Organization',
          name: 'AutaMedica',
          url: SITE_ORIGIN,
        },
      },
      {
        '@type': 'MedicalWebPage',
        name: 'Datos citables y API pública de interacciones medicamentosas | AutaMedica',
        url: canonicalUrl,
        inLanguage: 'es',
        dateModified,
        publisher: {
          '@type': 'Organization',
          name: 'AutaMedica',
          url: SITE_ORIGIN,
        },
      },
    ],
  };
}
