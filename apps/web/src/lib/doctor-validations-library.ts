import { logger } from '@autamedica/shared';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createAstroAdminClient } from '@/lib/supabase';
import {
  formatValidationPairAnchorLabel,
  type PublicDoctorValidationEntry,
  type PublicDoctorValidationsSummary,
} from '@/lib/doctors/public-profile-view';
import {
  buildChapterHubHref,
  buildChapterHubSlug,
  formatChapterLabels,
  isValidChapterId,
  parseChapterSlugToId,
} from '@/lib/vademecum-editorial';
import { resolveCanonicalInteractionSlug } from '@/lib/vademecum-hubs';
import { fetchPublicVademecumSitemapEntries } from '@/lib/vademecum-public';

type RuntimeEnv = Record<string, unknown> | null | undefined;

export const DEFAULT_PROFILE_VALIDATIONS_PAGE_SIZE = 10;
const FALLBACK_CHAPTER_ID = 'OTHER';

export interface DoctorValidationLibraryEntry extends PublicDoctorValidationEntry {
  source_chapter_id: string | null;
  source_chapter_slug: string | null;
  source_chapter_short_label: string;
  source_chapter_title: string;
  source_chapter_href: string | null;
  pair_anchor_label: string;
}

export interface DoctorValidationChapterGroup {
  chapterId: string;
  chapterSlug: string | null;
  shortLabel: string;
  title: string;
  href: string | null;
  count: number;
  entries: DoctorValidationLibraryEntry[];
}

export interface OrganizedDoctorValidationsLibrary {
  totalActive: number;
  lastValidatedAt: string | null;
  chapters: DoctorValidationChapterGroup[];
  activeChapterId: string | null;
  activeChapterGroup: DoctorValidationChapterGroup | null;
  page: number;
  pageSize: number;
  totalPages: number;
  filteredTotal: number;
  pageEntries: DoctorValidationLibraryEntry[];
  hasPagination: boolean;
  hasMultipleChapters: boolean;
}

interface DoctorValidationDbRow {
  interaction_id: string;
  verdict: 'correct' | 'correct_with_nuance' | 'incorrect';
  nuance_comment: string | null;
  created_at: string;
  updated_at: string;
  interaction: {
    id: string;
    source_chapter_id: string;
    target_type: 'drug' | 'family';
    severity_tier: string;
    publication_status: string;
    validation_status: string;
    chapter: { id: string; chapter_number: number | null; is_appendix: boolean; title: string }
      | Array<{ id: string; chapter_number: number | null; is_appendix: boolean; title: string }>
      | null;
    drug_a: { inn_es: string; monograph_status: string | null }
      | Array<{ inn_es: string; monograph_status: string | null }>
      | null;
    target_drug: { inn_es: string; monograph_status: string | null }
      | Array<{ inn_es: string; monograph_status: string | null }>
      | null;
    target_family: { name_es: string } | Array<{ name_es: string }> | null;
  } | Array<{
    id: string;
    source_chapter_id: string;
    target_type: 'drug' | 'family';
    severity_tier: string;
    publication_status: string;
    validation_status: string;
    chapter: { id: string; chapter_number: number | null; is_appendix: boolean; title: string }
      | Array<{ id: string; chapter_number: number | null; is_appendix: boolean; title: string }>
      | null;
    drug_a: { inn_es: string; monograph_status: string | null }
      | Array<{ inn_es: string; monograph_status: string | null }>
      | null;
    target_drug: { inn_es: string; monograph_status: string | null }
      | Array<{ inn_es: string; monograph_status: string | null }>
      | null;
    target_family: { name_es: string } | Array<{ name_es: string }> | null;
  }> | null;
}

function unwrapSingle<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function inferChapterIdFromInteractionId(interactionId: string): string | null {
  const match = interactionId.trim().toUpperCase().match(/^INT-(CH|APP)(\d+)-/);
  if (!match) return null;
  const candidate = `${match[1]}-${match[2].padStart(2, '0')}`;
  return isValidChapterId(candidate) ? candidate : null;
}

export function normalizeDoctorValidationLibraryEntry(
  entry: PublicDoctorValidationEntry,
  chapterMeta?: {
    id?: string | null;
    chapterNumber?: number | null;
    isAppendix?: boolean;
    title?: string | null;
  },
): DoctorValidationLibraryEntry | null {
  const pairLabel = formatValidationPairAnchorLabel(entry);
  if (!pairLabel || !entry.slug.trim() || !entry.interaction_id.trim()) return null;

  const rawChapterId = chapterMeta?.id && isValidChapterId(chapterMeta.id)
    ? chapterMeta.id.trim().toUpperCase()
    : inferChapterIdFromInteractionId(entry.interaction_id);

  if (rawChapterId) {
    const formatted = formatChapterLabels(rawChapterId, chapterMeta?.title ?? '', {
      chapterNumber: chapterMeta?.chapterNumber,
      isAppendix: chapterMeta?.isAppendix,
    });
    return {
      ...entry,
      source_chapter_id: rawChapterId,
      source_chapter_slug: buildChapterHubSlug(rawChapterId),
      source_chapter_short_label: formatted.shortLabel,
      source_chapter_title: formatted.fullTitle,
      source_chapter_href: buildChapterHubHref(rawChapterId),
      pair_anchor_label: pairLabel,
    };
  }

  return {
    ...entry,
    source_chapter_id: null,
    source_chapter_slug: null,
    source_chapter_short_label: 'Vademécum',
    source_chapter_title: 'Otras interacciones publicadas',
    source_chapter_href: null,
    pair_anchor_label: pairLabel,
  };
}

function compareChapterGroupOrder(a: DoctorValidationChapterGroup, b: DoctorValidationChapterGroup): number {
  if (a.chapterId === FALLBACK_CHAPTER_ID && b.chapterId !== FALLBACK_CHAPTER_ID) return 1;
  if (b.chapterId === FALLBACK_CHAPTER_ID && a.chapterId !== FALLBACK_CHAPTER_ID) return -1;

  const aIsApp = a.chapterId.startsWith('APP-');
  const bIsApp = b.chapterId.startsWith('APP-');
  if (aIsApp !== bIsApp) return aIsApp ? 1 : -1;

  const aNum = Number.parseInt(a.chapterId.replace(/^\D+/, ''), 10);
  const bNum = Number.parseInt(b.chapterId.replace(/^\D+/, ''), 10);
  if (Number.isFinite(aNum) && Number.isFinite(bNum) && aNum !== bNum) {
    return aNum - bNum;
  }
  return a.chapterId.localeCompare(b.chapterId);
}

/**
 * Pure organizer for a physician's public validation library:
 * groups published validations by chapter and paginates deterministically
 * so growing profiles stay scannable without diluting into an infinite list.
 */
export function organizeDoctorValidationsLibrary(
  entries: readonly DoctorValidationLibraryEntry[],
  options: {
    totalActive?: number;
    lastValidatedAt?: string | null;
    chapterParam?: string | null;
    pageParam?: string | number | null;
    pageSize?: number;
  } = {},
): OrganizedDoctorValidationsLibrary {
  const safePageSize = Number.isInteger(options.pageSize) && (options.pageSize ?? 0) > 0
    ? Number(options.pageSize)
    : DEFAULT_PROFILE_VALIDATIONS_PAGE_SIZE;

  const dedupedEntries: DoctorValidationLibraryEntry[] = [];
  const seenInteractionIds = new Set<string>();
  for (const entry of entries) {
    if (!entry.interaction_id || !entry.slug || !entry.pair_anchor_label) continue;
    if (seenInteractionIds.has(entry.interaction_id)) continue;
    seenInteractionIds.add(entry.interaction_id);
    dedupedEntries.push(entry);
  }

  const groupMap = new Map<string, DoctorValidationChapterGroup>();
  for (const entry of dedupedEntries) {
    const groupKey = entry.source_chapter_id ?? FALLBACK_CHAPTER_ID;
    const existing = groupMap.get(groupKey);
    if (existing) {
      existing.entries.push(entry);
      existing.count = existing.entries.length;
    } else {
      groupMap.set(groupKey, {
        chapterId: groupKey,
        chapterSlug: entry.source_chapter_slug,
        shortLabel: entry.source_chapter_short_label,
        title: entry.source_chapter_title,
        href: entry.source_chapter_href,
        count: 1,
        entries: [entry],
      });
    }
  }

  const chapters = [...groupMap.values()].sort(compareChapterGroupOrder);
  const requestedChapterId = typeof options.chapterParam === 'string' && options.chapterParam.trim()
    ? parseChapterSlugToId(options.chapterParam)
    : null;
  const activeChapterGroup = requestedChapterId
    ? (chapters.find((group) => group.chapterId === requestedChapterId) ?? null)
    : null;
  const activeChapterId = activeChapterGroup ? activeChapterGroup.chapterId : null;

  const scopedEntries = activeChapterGroup ? activeChapterGroup.entries : dedupedEntries;
  const filteredTotal = scopedEntries.length;
  const totalPages = Math.max(1, Math.ceil(filteredTotal / safePageSize));

  const parsedPage = typeof options.pageParam === 'number'
    ? options.pageParam
    : Number.parseInt(String(options.pageParam ?? '1'), 10);
  const clampedPage = Number.isFinite(parsedPage) && parsedPage >= 1
    ? Math.min(totalPages, Math.floor(parsedPage))
    : 1;
  const offset = (clampedPage - 1) * safePageSize;

  return {
    totalActive: Math.max(options.totalActive ?? 0, dedupedEntries.length),
    lastValidatedAt: options.lastValidatedAt ?? dedupedEntries[0]?.updated_at ?? null,
    chapters,
    activeChapterId,
    activeChapterGroup,
    page: clampedPage,
    pageSize: safePageSize,
    totalPages,
    filteredTotal,
    pageEntries: scopedEntries.slice(offset, offset + safePageSize),
    hasPagination: totalPages > 1,
    hasMultipleChapters: chapters.length > 1,
  };
}

export function buildDoctorValidationsPageHref(
  baseProfilePath: string,
  params: { chapterSlug?: string | null; page?: number | null },
): string {
  const cleanBase = baseProfilePath.split(/[?#]/)[0] || '/';
  const search = new URLSearchParams();
  if (params.chapterSlug?.trim()) {
    search.set('capitulo', params.chapterSlug.trim().toLowerCase());
  }
  if (typeof params.page === 'number' && Number.isFinite(params.page) && params.page > 1) {
    search.set('val_pagina', String(Math.floor(params.page)));
  }
  const qs = search.toString();
  const baseWithQuery = qs ? `${cleanBase}?${qs}` : cleanBase;
  return `${baseWithQuery}#vademecum-validations-heading`;
}

export function buildFallbackLibraryEntries(
  summary: PublicDoctorValidationsSummary,
): DoctorValidationLibraryEntry[] {
  return summary.recent.flatMap((entry) => {
    const normalized = normalizeDoctorValidationLibraryEntry(entry);
    return normalized ? [normalized] : [];
  });
}

/**
 * Loads the physician's complete library of active validations on
 * `approved_published` + `validated` interactions with chapter metadata,
 * overcoming the 50-item cap on `recent` while falling back safely on read error.
 */
export async function fetchDoctorValidationsLibraryEntries(
  env: RuntimeEnv,
  doctorId: string,
  fallbackSummary: PublicDoctorValidationsSummary,
): Promise<DoctorValidationLibraryEntry[]> {
  if (!doctorId.trim() || fallbackSummary.total_active === 0) {
    return buildFallbackLibraryEntries(fallbackSummary);
  }

  try {
    const client: SupabaseClient = createAstroAdminClient(env);
    const rows: DoctorValidationDbRow[] = [];
    let offset = 0;
    let total: number;
    do {
      const { data, count, error } = await client
        .from('vademecum_interaction_validations')
        .select(`
          interaction_id, verdict, nuance_comment, created_at, updated_at,
          interaction:vademecum_drug_interactions!interaction_id(
            id, source_chapter_id, target_type, severity_tier, publication_status, validation_status,
            chapter:vademecum_chapters!source_chapter_id(id, chapter_number, is_appendix, title),
            drug_a:vademecum_active_ingredients!drug_a_id(inn_es, monograph_status),
            target_drug:vademecum_active_ingredients!target_drug_id(inn_es, monograph_status),
            target_family:vademecum_drug_families!target_family_id(name_es)
          )
        `, { count: 'exact' })
        .eq('doctor_id', doctorId)
        .eq('status', 'active')
        .eq('abuse_flag_active', false)
        .order('updated_at', { ascending: false })
        .order('interaction_id', { ascending: true })
        .range(offset, offset + 499)
        .overrideTypes<DoctorValidationDbRow[], { merge: false }>();
      if (error) throw error;
      if (!data || count === null || (!data.length && offset < count)) {
        return buildFallbackLibraryEntries(fallbackSummary);
      }
      total = count;
      rows.push(...data);
      offset += data.length;
    } while (offset < total);

    const sitemapEntries = await fetchPublicVademecumSitemapEntries(env);
    const knownSlugs = new Set(sitemapEntries.interactions.map((entry) => entry.slug));
    const fallbackSlugById = new Map(
      fallbackSummary.recent.map((entry) => [entry.interaction_id, entry.slug]),
    );

    const libraryEntries: DoctorValidationLibraryEntry[] = [];
    for (const row of rows) {
      const interaction = unwrapSingle(row.interaction);
      if (!interaction) continue;
      if (
        interaction.publication_status !== 'approved_published'
        || interaction.validation_status !== 'validated'
      ) {
        continue;
      }

      const drugA = unwrapSingle(interaction.drug_a);
      const targetDrug = unwrapSingle(interaction.target_drug);
      const targetFamily = unwrapSingle(interaction.target_family);
      const chapter = unwrapSingle(interaction.chapter);
      const drugAName = drugA?.inn_es?.trim() ?? '';
      const targetName = interaction.target_type === 'family'
        ? (targetFamily?.name_es?.trim() ?? '')
        : (targetDrug?.inn_es?.trim() ?? '');
      if (!drugAName || !targetName) continue;

      const resolvedSlug = fallbackSlugById.get(row.interaction_id)
        ?? resolveCanonicalInteractionSlug(
          { id: row.interaction_id, drugAName, targetName },
          knownSlugs,
        );

      const normalized = normalizeDoctorValidationLibraryEntry(
        {
          interaction_id: row.interaction_id,
          slug: resolvedSlug,
          drug_a_name_es: drugAName,
          drug_a_monograph_status: drugA?.monograph_status ?? null,
          target_type: interaction.target_type,
          target_name_es: targetName,
          target_monograph_status: targetDrug?.monograph_status ?? null,
          severity_tier: interaction.severity_tier,
          verdict: row.verdict,
          nuance_comment: row.nuance_comment?.trim() || null,
          validated_at: row.created_at,
          updated_at: row.updated_at,
        },
        chapter
          ? {
              id: chapter.id,
              chapterNumber: chapter.chapter_number,
              isAppendix: chapter.is_appendix,
              title: chapter.title,
            }
          : { id: interaction.source_chapter_id },
      );

      if (normalized) libraryEntries.push(normalized);
    }

    return libraryEntries.length > 0
      ? libraryEntries
      : buildFallbackLibraryEntries(fallbackSummary);
  } catch (error) {
    logger.error('[doctor-validations-library] Could not load full validation library', {
      doctorId,
      error,
    });
    return buildFallbackLibraryEntries(fallbackSummary);
  }
}
