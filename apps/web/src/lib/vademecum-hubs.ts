import { logger } from '@autamedica/shared';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createAstroAdminClient } from '@/lib/supabase';
import {
  buildPublicPhysicianEntityId,
  formatValidationPairAnchorLabel,
} from '@/lib/doctors/public-profile-view';
import {
  buildChapterHubHref,
  buildChapterHubIntro,
  buildChapterHubSlug,
  buildIngredientHubIntro,
  formatChapterLabels,
  isValidChapterId,
  parseChapterSlugToId,
} from '@/lib/vademecum-editorial';
import {
  SITE_ORIGIN,
  buildDoctorProfileHref,
  buildInteractionHref,
  fetchAllPublishedVademecumInteractions,
  fetchPublicVademecumSitemapEntries,
  fetchPublicVademecumValidators,
  formatValidatorLicenses,
  formatValidatorLocation,
  formatValidatorVerifiedLicenseLabel,
  getFounderCuratorRoleLabel,
  isFounderCuratorPresentation,
  sanitizePublicAvatarUrl,
  slugifyPublicSegment,
  type PublicInteractionSeverity,
  type PublicVademecumApiListItem,
  type PublicVademecumDetail,
  type PublicVademecumValidatorDirectoryEntry,
} from '@/lib/vademecum-public';

type RuntimeEnv = Record<string, unknown> | null | undefined;
type InteractionRef = { id: string; updated_at: string };
type InteractionEndpoints = Pick<PublicVademecumDetail['interaction'],
  'id' | 'drug_a_id' | 'target_type' | 'target_drug_id'>;

export const DEFAULT_HUB_PAGE_SIZE = 20;

interface PublishedIngredient {
  id: string;
  inn_es: string;
  monograph_status: 'validated_monograph' | 'interaction_trigger';
  updated_at: string;
  as_source: InteractionRef[];
  as_target: InteractionRef[];
}

interface PublishedChapterRow {
  id: string;
  chapter_number: number | null;
  is_appendix: boolean;
  title: string;
  bibliographic_ref: string;
  updated_at: string;
  interactions: InteractionRef[];
}

interface ChapterInteractionDbRow {
  id: string;
  source_chapter_id: string;
  drug_a_id: string;
  target_type: 'drug' | 'family';
  target_drug_id: string | null;
  target_family_id: string | null;
  severity_tier: PublicInteractionSeverity;
  clinical_consequence: string;
  action_now: string;
  updated_at: string;
  drug_a: { id: string; inn_es: string; monograph_status: string } | Array<{ id: string; inn_es: string; monograph_status: string }> | null;
  target_drug: { id: string; inn_es: string; monograph_status: string } | Array<{ id: string; inn_es: string; monograph_status: string }> | null;
  target_family: { id: string; name_es: string } | Array<{ id: string; name_es: string }> | null;
}

interface InteractionValidationRow {
  interaction_id: string;
  doctor_id: string;
  verdict: 'correct' | 'correct_with_nuance' | 'incorrect';
  updated_at: string;
}

interface InteractionChapterRefRow {
  id: string;
  source_chapter_id: string;
}

export interface HubValidatorSummary {
  doctorId: string;
  fullName: string;
  profileHref: string;
  profileUrl: string;
  physicianEntityId: string;
  avatarUrl: string;
  specialty: string | null;
  location: string;
  isFounderCurator: boolean;
  roleLabel: string;
  verifiedLicenseLabel: string;
  licenses: string[];
  validatedCountInHub: number;
}

export interface HubInteractionValidatorRef {
  doctorId: string;
  fullName: string;
  profileHref: string;
  isFounderCurator: boolean;
  roleLabel: string;
  verifiedLicenseLabel: string;
  verdict: 'correct' | 'correct_with_nuance' | 'incorrect';
}

export interface HubAuthorityContext {
  validatorsByInteractionId: Map<string, HubInteractionValidatorRef[]>;
  hubValidators: HubValidatorSummary[];
}

export interface ChapterHub {
  id: string;
  slug: string;
  chapterNumber: number | null;
  isAppendix: boolean;
  rawTitle: string;
  shortLabel: string;
  topicTitle: string;
  title: string;
  href: string;
  bibliographicRef: string;
  lastmod: string;
  interactionIds: Set<string>;
}

export interface ChapterHubInteractionItem {
  id: string;
  slug: string;
  name: string;
  drugAName: string;
  targetName: string;
  url: string;
  href: string;
  severity: PublicInteractionSeverity;
  consequence: string;
  actionNow: string;
  validators: HubInteractionValidatorRef[];
}

export interface ChapterHubPageData extends ChapterHub {
  heading: string;
  pageTitle: string;
  description: string;
  canonical: string;
  introParagraphs: string[];
  interactions: ChapterHubInteractionItem[];
  validators: HubValidatorSummary[];
  ingredientHubs: IngredientHub[];
  schema: Record<string, unknown>;
}

export interface PaginatedSlice<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  outOfRange: boolean;
}

const SEVERITY_ORDER: Record<string, number> = {
  contraindicated: 1,
  major_action_required: 2,
  moderate_monitor: 3,
  minor: 4,
};

function unwrapEmbeddedRow<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

// The stable DRG id keeps URLs distinct even when two names normalize alike.
function buildIngredientHub(ingredient: PublishedIngredient) {
  const interactions = [...ingredient.as_source, ...ingredient.as_target];
  if (!interactions.length || !/^DRG-[A-Z0-9]+(?:-[A-Z0-9]+)*$/.test(ingredient.id)) return null;

  const slug = ingredient.id.slice(4).toLowerCase();
  const lastmod = interactions.reduce(
    (latest, row) => Math.max(latest, Date.parse(row.updated_at)),
    Date.parse(ingredient.updated_at),
  );
  return {
    id: ingredient.id,
    name: ingredient.inn_es,
    isTrigger: ingredient.monograph_status === 'interaction_trigger',
    href: `/vademecum/principios-activos/${slug}`,
    lastmod: new Date(lastmod).toISOString(),
    interactionIds: new Set(interactions.map(({ id }) => id)),
  };
}

export type IngredientHub = NonNullable<ReturnType<typeof buildIngredientHub>>;

function buildChapterHub(row: PublishedChapterRow): ChapterHub | null {
  if (!row || !isValidChapterId(row.id) || typeof row.title !== 'string') return null;
  const interactions = Array.isArray(row.interactions) ? row.interactions : [];
  if (interactions.length === 0) return null;

  const labels = formatChapterLabels(row.id, row.title, {
    chapterNumber: row.chapter_number,
    isAppendix: row.is_appendix,
  });
  const baseMs = Date.parse(row.updated_at);
  const lastmodMs = interactions.reduce(
    (latest, item) => {
      const parsed = Date.parse(item.updated_at);
      return Number.isFinite(parsed) ? Math.max(latest, parsed) : latest;
    },
    Number.isFinite(baseMs) ? baseMs : Date.parse('2026-12-29T00:00:00.000Z'),
  );

  return {
    id: row.id,
    slug: buildChapterHubSlug(row.id),
    chapterNumber: typeof row.chapter_number === 'number' ? row.chapter_number : null,
    isAppendix: Boolean(row.is_appendix),
    rawTitle: row.title,
    shortLabel: labels.shortLabel,
    topicTitle: labels.topicTitle,
    title: labels.fullTitle,
    href: buildChapterHubHref(row.id),
    bibliographicRef: typeof row.bibliographic_ref === 'string' ? row.bibliographic_ref.trim() : '',
    lastmod: new Date(lastmodMs).toISOString(),
    interactionIds: new Set(interactions.map(({ id }) => id)),
  };
}

// Read just the two explicit FK relationships. A family is never expanded into
// ingredients, and a published ingredient without published pairs has no hub.
export async function fetchIngredientHubs(env: RuntimeEnv, ids?: string[]): Promise<IngredientHub[] | null> {
  if (ids?.length === 0) return [];
  try {
    const client: SupabaseClient = createAstroAdminClient(env);
    const hubs: IngredientHub[] = [];
    let offset = 0;
    let total: number;
    do {
      const query = client.from('vademecum_active_ingredients')
        .select(`
          id, inn_es, monograph_status, updated_at,
          as_source:vademecum_drug_interactions!drug_a_id(id, updated_at),
          as_target:vademecum_drug_interactions!target_drug_id(id, updated_at)
        `, { count: 'exact' })
        .eq('publication_status', 'approved_published')
        .eq('validation_status', 'validated')
        .in('monograph_status', ['validated_monograph', 'interaction_trigger'])
        .eq('as_source.publication_status', 'approved_published')
        .eq('as_source.validation_status', 'validated')
        .eq('as_target.publication_status', 'approved_published')
        .eq('as_target.validation_status', 'validated');
      const scoped = ids ? query.in('id', ids) : query;
      const { data, count, error } = await scoped
        .order('id')
        .range(offset, offset + 499)
        .overrideTypes<PublishedIngredient[], { merge: false }>();
      if (error) throw error;
      if (!data || count === null || (!data.length && offset < count)) return null;
      total = count;
      for (const row of data) {
        const hub = buildIngredientHub(row);
        if (hub) hubs.push(hub);
      }
      offset += data.length;
    } while (offset < total);
    return hubs;
  } catch (error) {
    logger.error('[vademecum-hubs] Could not read published ingredients', { error });
    return null;
  }
}

export async function fetchInteractionHubs(env: RuntimeEnv, interaction: InteractionEndpoints) {
  const ids = [interaction.drug_a_id];
  if (interaction.target_type === 'drug' && interaction.target_drug_id) ids.push(interaction.target_drug_id);
  const hubs = await fetchIngredientHubs(env, ids);
  return hubs?.filter(hub => hub.interactionIds.has(interaction.id)) ?? null;
}

/**
 * Reads chapters that have at least one `approved_published` + `validated`
 * interaction. Chapters with only pending/unapproved rows are never returned.
 */
export async function fetchChapterHubs(
  env: RuntimeEnv,
  ids?: string[],
): Promise<ChapterHub[] | null> {
  if (ids?.length === 0) return [];
  try {
    const client: SupabaseClient = createAstroAdminClient(env);
    const hubs: ChapterHub[] = [];
    let offset = 0;
    let total: number;
    do {
      const query = client.from('vademecum_chapters')
        .select(`
          id, chapter_number, is_appendix, title, bibliographic_ref, updated_at,
          interactions:vademecum_drug_interactions!source_chapter_id(id, updated_at)
        `, { count: 'exact' })
        .eq('interactions.publication_status', 'approved_published')
        .eq('interactions.validation_status', 'validated');
      const scoped = ids ? query.in('id', ids) : query;
      const { data, count, error } = await scoped
        .order('id')
        .range(offset, offset + 499)
        .overrideTypes<PublishedChapterRow[], { merge: false }>();
      if (error) throw error;
      if (!data || count === null || (!data.length && offset < count)) return null;
      total = count;
      for (const row of data) {
        const hub = buildChapterHub(row);
        if (hub) hubs.push(hub);
      }
      offset += data.length;
    } while (offset < total);

    hubs.sort((a, b) => {
      if (a.isAppendix !== b.isAppendix) return a.isAppendix ? 1 : -1;
      if (a.chapterNumber !== null && b.chapterNumber !== null && a.chapterNumber !== b.chapterNumber) {
        return a.chapterNumber - b.chapterNumber;
      }
      return a.id.localeCompare(b.id);
    });
    return hubs;
  } catch (error) {
    logger.error('[vademecum-hubs] Could not read published chapters', { error });
    return null;
  }
}

export function paginateHubItems<T>(
  items: readonly T[],
  rawPage: number,
  pageSize = DEFAULT_HUB_PAGE_SIZE,
): PaginatedSlice<T> {
  const safePageSize = Number.isInteger(pageSize) && pageSize > 0 ? pageSize : DEFAULT_HUB_PAGE_SIZE;
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safePageSize));
  const safePage = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const outOfRange = safePage > totalPages;
  const effectivePage = outOfRange ? 1 : safePage;
  const start = (effectivePage - 1) * safePageSize;

  return {
    items: items.slice(start, start + safePageSize),
    page: effectivePage,
    pageSize: safePageSize,
    totalItems,
    totalPages,
    outOfRange,
  };
}

export function buildHubReviewedBySchema(
  validators: readonly HubValidatorSummary[],
): Array<Record<string, unknown>> {
  return validators
    .filter((validator) => Boolean(validator.fullName.trim() && validator.physicianEntityId))
    .map((validator) => ({
      '@type': 'Physician',
      '@id': validator.physicianEntityId,
      name: validator.fullName,
      url: validator.profileUrl,
      ...(validator.avatarUrl ? { image: validator.avatarUrl } : {}),
      ...(validator.isFounderCurator
        ? { jobTitle: validator.roleLabel }
        : validator.specialty
          ? { jobTitle: validator.specialty }
          : {}),
      ...(validator.licenses.length > 0
        ? {
            identifier: validator.licenses.map((license) => ({
              '@type': 'PropertyValue',
              name: license.split(' ')[0],
              value: license,
            })),
          }
        : {}),
    }));
}

/**
 * Pure assembler that intersects raw active validation rows strictly against
 * public opt-in verified validators returned by `list_public_vademecum_validators`.
 * Private, opted-out, QA, or unverified doctors are never surfaced.
 */
export function buildHubAuthorityContext(
  validationRows: readonly InteractionValidationRow[],
  publicValidators: readonly PublicVademecumValidatorDirectoryEntry[],
): HubAuthorityContext {
  const validatorByDoctorId = new Map<string, PublicVademecumValidatorDirectoryEntry>();
  for (const validator of publicValidators) {
    if (validator.doctor_id && validator.full_name?.trim()) {
      validatorByDoctorId.set(validator.doctor_id, validator);
    }
  }

  const validatorsByInteractionId = new Map<string, HubInteractionValidatorRef[]>();
  const interactionIdsByDoctor = new Map<string, Set<string>>();

  for (const row of validationRows) {
    const publicValidator = validatorByDoctorId.get(row.doctor_id);
    if (!publicValidator) continue;

    const isFounderCurator = isFounderCuratorPresentation(publicValidator);
    const verifiedLicenseLabel = isFounderCurator
      ? ''
      : formatValidatorVerifiedLicenseLabel(publicValidator, false);
    const roleLabel = isFounderCurator ? getFounderCuratorRoleLabel(false) : (publicValidator.specialty ?? '');
    const profileHref = buildDoctorProfileHref({
      id: publicValidator.doctor_id,
      care_country: publicValidator.care_country,
      public_profile_slug: publicValidator.public_profile_slug,
      first_name: publicValidator.first_name,
      last_name: publicValidator.last_name,
      full_name: publicValidator.full_name,
    });

    const list = validatorsByInteractionId.get(row.interaction_id) ?? [];
    if (!list.some((existing) => existing.doctorId === publicValidator.doctor_id)) {
      list.push({
        doctorId: publicValidator.doctor_id,
        fullName: publicValidator.full_name,
        profileHref,
        isFounderCurator,
        roleLabel,
        verifiedLicenseLabel,
        verdict: row.verdict,
      });
      validatorsByInteractionId.set(row.interaction_id, list);
    }

    const seenSet = interactionIdsByDoctor.get(publicValidator.doctor_id) ?? new Set<string>();
    seenSet.add(row.interaction_id);
    interactionIdsByDoctor.set(publicValidator.doctor_id, seenSet);
  }

  const hubValidators: HubValidatorSummary[] = [];
  for (const [doctorId, reviewedSet] of interactionIdsByDoctor.entries()) {
    const publicValidator = validatorByDoctorId.get(doctorId);
    if (!publicValidator) continue;

    const isFounderCurator = isFounderCuratorPresentation(publicValidator);
    const licenses = isFounderCurator ? [] : formatValidatorLicenses(publicValidator);
    const verifiedLicenseLabel = isFounderCurator
      ? ''
      : formatValidatorVerifiedLicenseLabel(publicValidator, false);
    const profileHref = buildDoctorProfileHref({
      id: publicValidator.doctor_id,
      care_country: publicValidator.care_country,
      public_profile_slug: publicValidator.public_profile_slug,
      first_name: publicValidator.first_name,
      last_name: publicValidator.last_name,
      full_name: publicValidator.full_name,
    });
    const profileUrl = `${SITE_ORIGIN}${profileHref}`;

    hubValidators.push({
      doctorId: publicValidator.doctor_id,
      fullName: publicValidator.full_name,
      profileHref,
      profileUrl,
      physicianEntityId: buildPublicPhysicianEntityId(profileUrl),
      avatarUrl: sanitizePublicAvatarUrl(publicValidator.avatar_url),
      specialty: isFounderCurator ? null : publicValidator.specialty,
      location: formatValidatorLocation(publicValidator),
      isFounderCurator,
      roleLabel: isFounderCurator ? getFounderCuratorRoleLabel(false) : (publicValidator.specialty ?? ''),
      verifiedLicenseLabel,
      licenses,
      validatedCountInHub: reviewedSet.size,
    });
  }

  hubValidators.sort((a, b) => (
    b.validatedCountInHub - a.validatedCountInHub
    || a.fullName.localeCompare(b.fullName, 'es-AR')
  ));

  return {
    validatorsByInteractionId,
    hubValidators,
  };
}

/**
 * Loads public verified validators for a set of published interaction IDs,
 * strictly respecting public opt-in, QA exclusion, and license verification.
 */
export async function fetchHubAuthorityContext(
  env: RuntimeEnv,
  interactionIds: readonly string[],
  prefetchedPublicValidators?: readonly PublicVademecumValidatorDirectoryEntry[],
): Promise<HubAuthorityContext> {
  const uniqueIds = [...new Set(interactionIds.filter(Boolean))];
  if (uniqueIds.length === 0) {
    return {
      validatorsByInteractionId: new Map(),
      hubValidators: [],
    };
  }

  try {
    const client: SupabaseClient = createAstroAdminClient(env);
    const publicValidatorsPromise = prefetchedPublicValidators
      ? Promise.resolve(prefetchedPublicValidators)
      : fetchPublicVademecumValidators(env, 200);

    const validationRows: InteractionValidationRow[] = [];
    const CHUNK_SIZE = 200;
    for (let index = 0; index < uniqueIds.length; index += CHUNK_SIZE) {
      const chunk = uniqueIds.slice(index, index + CHUNK_SIZE);
      const { data, error } = await client
        .from('vademecum_interaction_validations')
        .select('interaction_id, doctor_id, verdict, updated_at')
        .in('interaction_id', chunk)
        .eq('status', 'active')
        .eq('abuse_flag_active', false)
        .overrideTypes<InteractionValidationRow[], { merge: false }>();
      if (error) throw error;
      if (Array.isArray(data)) {
        validationRows.push(...data);
      }
    }

    const publicValidators = await publicValidatorsPromise;
    return buildHubAuthorityContext(validationRows, publicValidators);
  } catch (error) {
    logger.error('[vademecum-hubs] Could not load hub validators', { error });
    return {
      validatorsByInteractionId: new Map(),
      hubValidators: [],
    };
  }
}

/**
 * Resolves the published chapter hubs associated with a set of published
 * interaction IDs (used on ingredient hubs to connect Ingredient -> Chapter).
 */
export async function fetchChaptersForInteractions(
  env: RuntimeEnv,
  interactionIds: readonly string[],
): Promise<ChapterHub[]> {
  const uniqueIds = [...new Set(interactionIds.filter(Boolean))];
  if (uniqueIds.length === 0) return [];

  try {
    const client: SupabaseClient = createAstroAdminClient(env);
    const chapterIds = new Set<string>();
    const CHUNK_SIZE = 200;
    for (let index = 0; index < uniqueIds.length; index += CHUNK_SIZE) {
      const chunk = uniqueIds.slice(index, index + CHUNK_SIZE);
      const { data, error } = await client
        .from('vademecum_drug_interactions')
        .select('id, source_chapter_id')
        .in('id', chunk)
        .eq('publication_status', 'approved_published')
        .eq('validation_status', 'validated')
        .overrideTypes<InteractionChapterRefRow[], { merge: false }>();
      if (error) throw error;
      for (const row of data ?? []) {
        if (isValidChapterId(row.source_chapter_id)) {
          chapterIds.add(row.source_chapter_id);
        }
      }
    }
    if (chapterIds.size === 0) return [];
    const hubs = await fetchChapterHubs(env, [...chapterIds]);
    return hubs ?? [];
  } catch (error) {
    logger.error('[vademecum-hubs] Could not load related chapter hubs', { error });
    return [];
  }
}

export function resolveCanonicalInteractionSlug(
  input: { id: string; drugAName: string; targetName: string },
  knownSitemapSlugs: ReadonlySet<string>,
): string {
  const baseSlug = `${slugifyPublicSegment(input.drugAName)}-y-${slugifyPublicSegment(input.targetName)}`;
  const collisionSlug = `${baseSlug}-${input.id.toLowerCase()}`;
  if (knownSitemapSlugs.has(collisionSlug)) return collisionSlug;
  if (knownSitemapSlugs.has(baseSlug)) return baseSlug;
  return baseSlug;
}

function buildHubPage(hub: IngredientHub, items: PublicVademecumApiListItem[]) {
  // Public search also matches free text. Only include the published IDs from
  // the two relationships, preserving RPC severity order and canonical URLs.
  const remaining = new Set(hub.interactionIds);
  const matches = items.filter(item => {
    const isEndpoint = item.drug_a.id === hub.id || (item.target.type === 'drug' && item.target.id === hub.id);
    return isEndpoint && item.target.name_es && remaining.delete(item.id);
  });
  if (remaining.size) return null;
  const interactions = matches.map(item => ({
    id: item.id,
    name: formatValidationPairAnchorLabel({
      drug_a_name_es: item.drug_a.name_es,
      target_name_es: item.target.name_es ?? '',
    }) || `${item.drug_a.name_es} + ${item.target.name_es}`,
    url: item.url,
    severity: item.severity_tier,
    consequence: item.clinical_consequence,
  }));
  const canonical = `${SITE_ORIGIN}${hub.href}`;
  const heading = `Interacciones de ${hub.name}`;
  const title = `${heading} | Vademécum AutaMedica`;
  const description = `Consultá las interacciones publicadas de ${hub.name}, su gravedad clínica y sus validadores médicos verificados en el vademécum de AutaMedica.`;
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'MedicalWebPage',
    name: title,
    description,
    url: canonical,
    inLanguage: 'es-AR',
    dateModified: hub.lastmod,
    // Drug is a Product subclass in schema.org; Google then demands
    // offers/review/aggregateRating (Search Console #1549). This page is a
    // clinical reference service, not a product for sale.
    about: { '@type': 'MedicalEntity', name: hub.name },
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: interactions.length,
      itemListElement: interactions.map(({ name, url }, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name,
        url,
      })),
    },
  };
  return { ...hub, heading, title, description, canonical, schema, interactions };
}

export type IngredientHubPage = NonNullable<ReturnType<typeof buildHubPage>>;

export function enrichIngredientHubPage(
  page: IngredientHubPage,
  enrichment: {
    authority: HubAuthorityContext;
    chapters: readonly ChapterHub[];
  },
) {
  const reviewedBy = buildHubReviewedBySchema(enrichment.authority.hubValidators);
  const introParagraphs = buildIngredientHubIntro({
    name: page.name,
    isTrigger: page.isTrigger,
    validatorsCount: enrichment.authority.hubValidators.length,
    chaptersCount: enrichment.chapters.length,
  });

  return {
    ...page,
    introParagraphs,
    chapters: [...enrichment.chapters],
    validators: enrichment.authority.hubValidators,
    interactions: page.interactions.map((item) => ({
      ...item,
      validators: enrichment.authority.validatorsByInteractionId.get(item.id) ?? [],
    })),
    schema: {
      ...page.schema,
      ...(reviewedBy.length > 0 ? { reviewedBy } : {}),
    },
  };
}

// An absent ingredient is a 404. Incomplete reads must not become cached 404s.
export async function fetchHubPage(env: RuntimeEnv, slug: string) {
  if (slug.length > 120 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return undefined;
  const hubs = await fetchIngredientHubs(env, [`DRG-${slug.toUpperCase()}`]);
  if (!hubs) return null;
  const [hub] = hubs;
  if (!hub) return undefined;
  const result = await fetchAllPublishedVademecumInteractions(env, { search: hub.name });
  return result ? buildHubPage(hub, result.items) : null;
}

/**
 * Loads a single published chapter hub page with its published interactions,
 * full drug-pair anchor titles, public verified validators, and ingredient hubs.
 * Returns `undefined` for missing/pending-only chapters (404) and `null` on read error (503).
 */
export async function fetchChapterHubPage(
  env: RuntimeEnv,
  slug: string,
): Promise<ChapterHubPageData | null | undefined> {
  const chapterId = parseChapterSlugToId(slug);
  if (!chapterId) return undefined;

  const chapters = await fetchChapterHubs(env, [chapterId]);
  if (!chapters) return null;
  const [chapter] = chapters;
  if (!chapter) return undefined;

  try {
    const client: SupabaseClient = createAstroAdminClient(env);
    const rows: ChapterInteractionDbRow[] = [];
    let offset = 0;
    let total: number;
    do {
      const { data, count, error } = await client
        .from('vademecum_drug_interactions')
        .select(`
          id, source_chapter_id, drug_a_id, target_type, target_drug_id, target_family_id,
          severity_tier, clinical_consequence, action_now, updated_at,
          drug_a:vademecum_active_ingredients!drug_a_id(id, inn_es, monograph_status),
          target_drug:vademecum_active_ingredients!target_drug_id(id, inn_es, monograph_status),
          target_family:vademecum_drug_families!target_family_id(id, name_es)
        `, { count: 'exact' })
        .eq('source_chapter_id', chapter.id)
        .eq('publication_status', 'approved_published')
        .eq('validation_status', 'validated')
        .order('id')
        .range(offset, offset + 499)
        .overrideTypes<ChapterInteractionDbRow[], { merge: false }>();
      if (error) throw error;
      if (!data || count === null || (!data.length && offset < count)) return null;
      total = count;
      rows.push(...data);
      offset += data.length;
    } while (offset < total);

    if (rows.length === 0) return undefined;

    const ingredientIds = new Set<string>();
    const interactionIds: string[] = [];
    for (const row of rows) {
      interactionIds.push(row.id);
      if (row.drug_a_id) ingredientIds.add(row.drug_a_id);
      if (row.target_type === 'drug' && row.target_drug_id) ingredientIds.add(row.target_drug_id);
    }

    const [sitemapEntries, authority, ingredientHubsResult] = await Promise.all([
      fetchPublicVademecumSitemapEntries(env),
      fetchHubAuthorityContext(env, interactionIds),
      fetchIngredientHubs(env, [...ingredientIds]),
    ]);

    const knownSlugs = new Set(sitemapEntries.interactions.map((entry) => entry.slug));
    const interactions: ChapterHubInteractionItem[] = [];
    for (const row of rows) {
      const drugA = unwrapEmbeddedRow(row.drug_a);
      const targetDrug = unwrapEmbeddedRow(row.target_drug);
      const targetFamily = unwrapEmbeddedRow(row.target_family);
      const drugAName = drugA?.inn_es?.trim() ?? '';
      const targetName = row.target_type === 'family'
        ? (targetFamily?.name_es?.trim() ?? '')
        : (targetDrug?.inn_es?.trim() ?? '');
      if (!drugAName || !targetName) continue;

      const resolvedSlug = resolveCanonicalInteractionSlug(
        { id: row.id, drugAName, targetName },
        knownSlugs,
      );
      const href = buildInteractionHref(resolvedSlug);
      const pairLabel = formatValidationPairAnchorLabel({
        drug_a_name_es: drugAName,
        target_name_es: targetName,
      });

      interactions.push({
        id: row.id,
        slug: resolvedSlug,
        name: pairLabel,
        drugAName,
        targetName,
        href,
        url: `${SITE_ORIGIN}${href}`,
        severity: row.severity_tier,
        consequence: row.clinical_consequence,
        actionNow: row.action_now,
        validators: authority.validatorsByInteractionId.get(row.id) ?? [],
      });
    }

    if (interactions.length === 0) return undefined;

    interactions.sort((a, b) => (
      (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9)
      || b.validators.length - a.validators.length
      || a.id.localeCompare(b.id)
    ));

    const chapterInteractionSet = new Set(interactions.map((item) => item.id));
    const ingredientHubs = (ingredientHubsResult ?? [])
      .filter((hub) => [...hub.interactionIds].some((id) => chapterInteractionSet.has(id)))
      .sort((a, b) => a.name.localeCompare(b.name, 'es-AR'));

    const canonical = `${SITE_ORIGIN}${chapter.href}`;
    const heading = `Interacciones del ${chapter.shortLabel}: ${chapter.topicTitle}`;
    const pageTitle = `${chapter.shortLabel}: ${chapter.topicTitle} | Vademécum AutaMedica`;
    const description = `Consultá las interacciones medicamentosas publicadas del ${chapter.shortLabel} (${chapter.topicTitle}), sus principios activos y los médicos verificados que las validaron en AutaMedica.`.slice(0, 160);
    const introParagraphs = buildChapterHubIntro({
      shortLabel: chapter.shortLabel,
      topicTitle: chapter.topicTitle,
      validatorsCount: authority.hubValidators.length,
      ingredientsCount: ingredientHubs.length,
    });
    const reviewedBy = buildHubReviewedBySchema(authority.hubValidators);

    const schema: Record<string, unknown> = {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: pageTitle,
      description,
      url: canonical,
      inLanguage: 'es-AR',
      dateModified: chapter.lastmod,
      ...(chapter.bibliographicRef ? { citation: chapter.bibliographicRef } : {}),
      ...(reviewedBy.length > 0 ? { reviewedBy } : {}),
      publisher: {
        '@type': 'Organization',
        name: 'AutaMedica',
        url: SITE_ORIGIN,
      },
      mainEntity: {
        '@type': 'ItemList',
        numberOfItems: interactions.length,
        itemListElement: interactions.map(({ name, url }, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name,
          url,
        })),
      },
    };

    return {
      ...chapter,
      heading,
      pageTitle,
      description,
      canonical,
      introParagraphs,
      interactions,
      validators: authority.hubValidators,
      ingredientHubs,
      schema,
    };
  } catch (error) {
    logger.error('[vademecum-hubs] Could not load chapter hub page', { slug, error });
    return null;
  }
}
