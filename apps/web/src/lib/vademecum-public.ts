import { logger } from '@autamedica/shared';
import { createAstroAdminClient } from '@/lib/supabase';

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
  id: string;
  care_country: 'AR' | 'BR';
  first_name?: string | null;
  last_name?: string | null;
  full_name?: string | null;
}): string {
  const rawName = (doctor.full_name ?? '').trim()
    || [doctor.first_name, doctor.last_name]
      .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
      .join(' ')
      .trim();
  const slug = slugifyPublicSegment(rawName) || 'medico';
  return `/${doctor.care_country.toLowerCase()}/medicos/${slug}-${doctor.id}`;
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
 * Only emit hreflang alternates when curated, approved Portuguese copy actually exists.
 * Never advertise hreflang="pt-BR" pointing to Spanish-only text.
 */
export function buildVademecumHreflangAlternates(
  canonicalUrl: string,
  hasCuratedPtTranslation: boolean,
): Array<{ lang: string; href: string }> {
  if (!hasCuratedPtTranslation) return [];
  try {
    const parsed = new URL(canonicalUrl);
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'www.autamedica.com') return [];
    return [{ lang: 'es', href: canonicalUrl }];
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

export function getFounderCuratorRoleLabel(_isPortuguese = false): string {
  return 'Curador editorial · Fundador';
}

function buildValidatorReviewedByEntry(validator: {
  doctor_id: string;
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
  return {
    '@type': 'Person',
    name: validator.full_name,
    url: `${SITE_ORIGIN}${buildDoctorProfileHref({
      id: validator.doctor_id,
      care_country: validator.care_country,
      first_name: validator.first_name,
      last_name: validator.last_name,
      full_name: validator.full_name,
    })}`,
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
