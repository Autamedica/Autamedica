import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildPublicPhysicianEntityId,
  hasCompleteDrugPairAnchor,
  hasDoctorProfileUuidHref,
  type PublicDoctorValidationEntry,
} from '../doctors/public-profile-view';
import {
  buildDoctorValidationsPageHref,
  normalizeDoctorValidationLibraryEntry,
  organizeDoctorValidationsLibrary,
  type DoctorValidationLibraryEntry,
} from '../doctor-validations-library';
import {
  buildChapterHubHref,
  buildChapterHubIntro,
  buildChaptersIndexIntro,
  buildDoctorValidationsLibraryIntro,
  buildIngredientHubIntro,
  buildVademecumIndexIntro,
  formatChapterLabels,
  isValidChapterId,
  parseChapterSlugToId,
} from '../vademecum-editorial';
import {
  buildHubAuthorityContext,
  buildHubReviewedBySchema,
  enrichIngredientHubPage,
  fetchChapterHubPage,
  fetchChapterHubs,
  fetchHubPage,
  paginateHubItems,
} from '../vademecum-hubs';
import type { PublicVademecumValidatorDirectoryEntry } from '../vademecum-public';

const db = vi.hoisted(() => ({
  from: vi.fn().mockReturnThis(),
  select: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  in: vi.fn().mockReturnThis(),
  order: vi.fn().mockReturnThis(),
  range: vi.fn().mockReturnThis(),
  overrideTypes: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({ createAstroAdminClient: () => db }));
vi.mock('@autamedica/shared', () => ({
  logger: {
    warn: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
  },
}));

const MATHEUS_ID = '3dae4600-fbe4-41f4-8ef9-303719179a43';
const EDUARDO_ID = '080fb7ae-92b4-44d4-8941-a6db65004b9f';
const PRIVATE_DOCTOR_ID = '99999999-9999-4999-8999-999999999999';

const MATHEUS_DIRECTORY: PublicVademecumValidatorDirectoryEntry = {
  doctor_id: MATHEUS_ID,
  public_profile_slug: 'matheus-castro-neves',
  first_name: 'Matheus',
  last_name: 'Castro Neves',
  full_name: 'Matheus Castro Neves',
  avatar_url: 'https://qxjjrpksmwwrmubhvjew.supabase.co/storage/v1/object/public/avatars/matheus.jpg',
  specialty: 'Clínica Médica',
  care_country: 'AR',
  enrollment_jurisdiction: 'CABA',
  licenses: [{ license_type: 'MN', license_number: '210910' }],
  active_validations_count: 9,
  last_validated_at: '2026-12-28T10:00:00.000Z',
};

const EDUARDO_DIRECTORY: PublicVademecumValidatorDirectoryEntry = {
  doctor_id: EDUARDO_ID,
  public_profile_slug: 'eduardo-marques',
  first_name: 'Eduardo',
  last_name: 'Marques',
  full_name: 'Eduardo Marques',
  avatar_url: null,
  specialty: 'Clínica Médica',
  care_country: 'BR',
  uf_brazil: 'RS',
  licenses: [{ license_type: 'CRM', license_number: '006402' }],
  active_validations_count: 4,
  last_validated_at: '2026-12-29T02:35:00.000Z',
};

const FORBIDDEN_MARKETING_AND_SEO_PATTERNS = [
  /\b1\.?029\b/i,
  /más de 1\.?000/i,
  /catálogo más grande/i,
  /posicionamiento garantizado/i,
  /#1 en google/i,
  /primer puesto en google/i,
  /pending_clinical_approval/i,
  /en cola pendiente/i,
];

const CAUSAL_CONNECTOR_PATTERN =
  /\b(dado que|como|debido a que|porque|por eso|en consecuencia|de modo que|assim|portanto)\b/i;

describe('Visibility level 3/6: scaled content hubs linked to verified profiles (#1401)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('produces ENEM-harmonized introductions without drug-count marketing, pending leaks, or ranking promises', () => {
    const samples: string[] = [
      buildVademecumIndexIntro(),
      buildIngredientHubIntro({ name: 'Warfarina', isTrigger: false, validatorsCount: 2, chaptersCount: 2 }).join(' '),
      buildIngredientHubIntro({ name: 'Etanol', isTrigger: true, validatorsCount: 0, chaptersCount: 1 }).join(' '),
      buildChaptersIndexIntro().join(' '),
      buildChapterHubIntro({
        shortLabel: 'Capítulo 42',
        topicTitle: 'Farmacoterapia de la inflamación, fiebre, dolor y gota',
        validatorsCount: 2,
        ingredientsCount: 5,
      }).join(' '),
      buildDoctorValidationsLibraryIntro({
        doctorName: 'Matheus Castro Neves',
        isPortuguese: false,
        isFounderCurator: false,
        chaptersCount: 3,
      }).join(' '),
      buildDoctorValidationsLibraryIntro({
        doctorName: 'Eduardo Marques',
        isPortuguese: true,
        isFounderCurator: true,
        chaptersCount: 2,
      }).join(' '),
      buildDoctorValidationsLibraryIntro({
        doctorName: 'Ana Silva',
        isPortuguese: true,
        isFounderCurator: false,
        chaptersCount: 2,
      }).join(' '),
    ];

    for (const copy of samples) {
      expect(copy.length).toBeGreaterThan(120);
      expect(CAUSAL_CONNECTOR_PATTERN.test(copy), `Missing natural ENEM connector in: ${copy}`).toBe(true);
      for (const forbidden of FORBIDDEN_MARKETING_AND_SEO_PATTERNS) {
        expect(forbidden.test(copy), `Forbidden pattern ${forbidden} matched in: ${copy}`).toBe(false);
      }
    }
  });

  it('normalizes chapter identifiers, slugs, and Goodman & Gilman titles without duplicating prefixes', () => {
    expect(isValidChapterId('CH-42')).toBe(true);
    expect(isValidChapterId('APP-02')).toBe(true);
    expect(isValidChapterId('DRG-ETANOL')).toBe(false);
    expect(parseChapterSlugToId('ch-42')).toBe('CH-42');
    expect(parseChapterSlugToId('app-02')).toBe('APP-02');
    expect(parseChapterSlugToId('../ch-42')).toBeNull();
    expect(buildChapterHubHref('CH-42')).toBe('/vademecum/capitulos/ch-42');

    expect(
      formatChapterLabels(
        'CH-42',
        'CAPÍTULO 42: Farmacoterapia de la inflamación,  fiebre, dolor y gota',
        { chapterNumber: 42, isAppendix: false },
      ),
    ).toEqual({
      shortLabel: 'Capítulo 42',
      topicTitle: 'Farmacoterapia de la inflamación, fiebre, dolor y gota',
      fullTitle: 'Capítulo 42: Farmacoterapia de la inflamación, fiebre, dolor y gota',
    });

    expect(
      formatChapterLabels('APP-02', 'APÉNDICE II: Interacciones farmacológicas', {
        chapterNumber: null,
        isAppendix: true,
      }),
    ).toEqual({
      shortLabel: 'Apéndice II',
      topicTitle: 'Interacciones farmacológicas',
      fullTitle: 'Apéndice II: Interacciones farmacológicas',
    });
  });

  it('filters hub validators strictly to public opt-in verified physicians and preserves Physician @id contract without duplicating #1400 fields', () => {
    const authority = buildHubAuthorityContext(
      [
        {
          interaction_id: 'INT-APP02-016',
          doctor_id: MATHEUS_ID,
          verdict: 'correct_with_nuance',
          updated_at: '2026-12-28T10:00:00.000Z',
        },
        {
          interaction_id: 'INT-APP02-016',
          doctor_id: PRIVATE_DOCTOR_ID,
          verdict: 'correct',
          updated_at: '2026-12-28T11:00:00.000Z',
        },
        {
          interaction_id: 'INT-APP02-022',
          doctor_id: MATHEUS_ID,
          verdict: 'correct',
          updated_at: '2026-12-28T12:00:00.000Z',
        },
        {
          interaction_id: 'INT-APP02-022',
          doctor_id: EDUARDO_ID,
          verdict: 'correct',
          updated_at: '2026-12-29T02:35:00.000Z',
        },
      ],
      [MATHEUS_DIRECTORY, EDUARDO_DIRECTORY],
    );

    // Private doctor must never surface anywhere
    expect(authority.hubValidators.map((v) => v.doctorId)).toEqual([MATHEUS_ID, EDUARDO_ID]);
    expect(authority.validatorsByInteractionId.get('INT-APP02-016')).toHaveLength(1);

    const matheus = authority.hubValidators[0];
    expect(matheus.profileHref).toBe('/ar/medicos/matheus-castro-neves');
    expect(hasDoctorProfileUuidHref(matheus.profileHref)).toBe(false);
    expect(matheus.verifiedLicenseLabel).toBe('MN 210910 · Matrícula verificada');
    expect(matheus.validatedCountInHub).toBe(2);
    expect(matheus.physicianEntityId).toBe(
      buildPublicPhysicianEntityId('https://www.autamedica.com/ar/medicos/matheus-castro-neves'),
    );

    // Founder curator guard must never emit test CRM 006402
    const eduardo = authority.hubValidators[1];
    expect(eduardo.isFounderCurator).toBe(true);
    expect(eduardo.verifiedLicenseLabel).toBe('');
    expect(eduardo.licenses).toEqual([]);
    expect(eduardo.profileHref).toBe('/br/medicos/eduardo-marques');

    const reviewedBy = buildHubReviewedBySchema(authority.hubValidators);
    expect(reviewedBy).toHaveLength(2);
    expect(reviewedBy[0]['@id']).toBe('https://www.autamedica.com/ar/medicos/matheus-castro-neves#physician');
    expect(reviewedBy[0].url).toBe('https://www.autamedica.com/ar/medicos/matheus-castro-neves');

    const forbiddenDuplicatedFields = [
      'hasCredential',
      'makesOffer',
      'openingHoursSpecification',
      'availableService',
      'alumniOf',
      'knowsAbout',
      'knowsLanguage',
      'sameAs',
    ];
    for (const node of reviewedBy) {
      for (const field of forbiddenDuplicatedFields) {
        expect(field in node, `Hub reviewedBy must not duplicate #1400 field ${field}`).toBe(false);
      }
    }
  });

  it('publishes only chapters with approved_published + validated interactions and builds chapter hub pages with full pairs and validators', async () => {
    const ch42Row = {
      id: 'CH-42',
      chapter_number: 42,
      is_appendix: false,
      title: 'CAPÍTULO 42: Farmacoterapia de la inflamación, fiebre, dolor y gota',
      bibliographic_ref: 'Goodman & Gilman 14ª ed., Cap. 42.',
      updated_at: '2026-12-20T00:00:00.000Z',
      interactions: [
        { id: 'INT-CH42-005', updated_at: '2026-12-28T09:00:00.000Z' },
        { id: 'INT-CH42-007', updated_at: '2026-12-28T10:00:00.000Z' },
      ],
    };
    const pendingOnlyChapterRow = {
      id: 'CH-99',
      chapter_number: 99,
      is_appendix: false,
      title: 'CAPÍTULO 99: Solo pendientes',
      bibliographic_ref: 'Goodman & Gilman 14ª ed., Cap. 99.',
      updated_at: '2026-12-20T00:00:00.000Z',
      interactions: [],
    };

    db.overrideTypes.mockResolvedValueOnce({
      data: [pendingOnlyChapterRow, ch42Row],
      count: 2,
    });

    const list = await fetchChapterHubs(null);
    expect(list).toHaveLength(1);
    expect(list?.[0].id).toBe('CH-42');
    expect(list?.[0].href).toBe('/vademecum/capitulos/ch-42');

    // Now test full chapter hub page build
    db.overrideTypes
      // 1) fetchChapterHubs(['CH-42'])
      .mockResolvedValueOnce({ data: [ch42Row], count: 1 })
      // 2) vademecum_drug_interactions for CH-42
      .mockResolvedValueOnce({
        data: [
          {
            id: 'INT-CH42-005',
            source_chapter_id: 'CH-42',
            drug_a_id: 'DRG-ACIDO-ACETILSALICILICO',
            target_type: 'drug',
            target_drug_id: 'DRG-IBUPROFENO',
            target_family_id: null,
            severity_tier: 'major_action_required',
            clinical_consequence: 'Anulación del efecto antiplaquetario cardioprotector.',
            action_now: 'Evitar ibuprofeno previo al AAS.',
            updated_at: '2026-12-28T09:00:00.000Z',
            drug_a: { id: 'DRG-ACIDO-ACETILSALICILICO', inn_es: 'Ácido acetilsalicílico', monograph_status: 'validated_monograph' },
            target_drug: { id: 'DRG-IBUPROFENO', inn_es: 'Ibuprofeno', monograph_status: 'validated_monograph' },
            target_family: null,
          },
          {
            id: 'INT-CH42-007',
            source_chapter_id: 'CH-42',
            drug_a_id: 'DRG-ACIDO-ACETILSALICILICO',
            target_type: 'drug',
            target_drug_id: 'DRG-WARFARINA',
            target_family_id: null,
            severity_tier: 'contraindicated',
            clinical_consequence: 'Riesgo elevado de hemorragia gastrointestinal e intracraneal.',
            action_now: 'Evitar combinación salvo indicación estricta.',
            updated_at: '2026-12-28T10:00:00.000Z',
            drug_a: { id: 'DRG-ACIDO-ACETILSALICILICO', inn_es: 'Ácido acetilsalicílico', monograph_status: 'validated_monograph' },
            target_drug: { id: 'DRG-WARFARINA', inn_es: 'Warfarina', monograph_status: 'validated_monograph' },
            target_family: null,
          },
        ],
        count: 2,
      })
      // 3) vademecum_interaction_validations inside fetchHubAuthorityContext
      .mockResolvedValueOnce({
        data: [
          {
            interaction_id: 'INT-CH42-007',
            doctor_id: MATHEUS_ID,
            verdict: 'correct_with_nuance',
            updated_at: '2026-12-28T12:00:00.000Z',
          },
        ],
      })
      // 4) fetchIngredientHubs for unique ingredients in CH-42
      .mockResolvedValueOnce({
        data: [
          {
            id: 'DRG-WARFARINA',
            inn_es: 'Warfarina',
            monograph_status: 'validated_monograph',
            updated_at: '2026-12-28T10:00:00.000Z',
            as_source: [],
            as_target: [{ id: 'INT-CH42-007', updated_at: '2026-12-28T10:00:00.000Z' }],
          },
        ],
        count: 1,
      });

    db.rpc
      // 1) list_public_vademecum_sitemap_entries
      .mockResolvedValueOnce({
        data: {
          interactions: [
            { slug: 'acido-acetilsalicilico-y-ibuprofeno', lastmod: '2026-12-28T09:00:00.000Z' },
            { slug: 'acido-acetilsalicilico-y-warfarina', lastmod: '2026-12-28T10:00:00.000Z' },
          ],
          doctors: [],
        },
        error: null,
      })
      // 2) list_public_vademecum_validators
      .mockResolvedValueOnce({
        data: [MATHEUS_DIRECTORY],
        error: null,
      });

    const page = await fetchChapterHubPage(null, 'ch-42');
    expect(page).not.toBeNull();
    expect(page).not.toBeUndefined();
    expect(page?.canonical).toBe('https://www.autamedica.com/vademecum/capitulos/ch-42');
    // Contraindicated ordered first
    expect(page?.interactions.map((i) => i.name)).toEqual([
      'Ácido acetilsalicílico + Warfarina',
      'Ácido acetilsalicílico + Ibuprofeno',
    ]);
    for (const item of page?.interactions ?? []) {
      expect(hasCompleteDrugPairAnchor(item.name)).toBe(true);
    }
    expect(page?.interactions[0].validators[0].fullName).toBe('Matheus Castro Neves');
    expect(page?.interactions[0].validators[0].verifiedLicenseLabel).toBe('MN 210910 · Matrícula verificada');
    expect(page?.validators).toHaveLength(1);
    expect(page?.ingredientHubs.map((hub) => hub.href)).toEqual(['/vademecum/principios-activos/warfarina']);
    expect((page?.schema.reviewedBy as Array<Record<string, unknown>>)[0]['@id']).toBe(
      'https://www.autamedica.com/ar/medicos/matheus-castro-neves#physician',
    );

    // Invalid slug -> undefined (404)
    expect(await fetchChapterHubPage(null, '../etc/passwd')).toBeUndefined();
    // Pending-only chapter -> undefined (404)
    db.overrideTypes.mockResolvedValueOnce({ data: [pendingOnlyChapterRow], count: 1 });
    expect(await fetchChapterHubPage(null, 'ch-99')).toBeUndefined();
  });

  it('enriches ingredient hub pages with validators, chapters, ENEM intro, and pagination', async () => {
    const updatedAt = '2026-12-28T10:00:00.000Z';
    db.overrideTypes.mockResolvedValueOnce({
      data: [
        {
          id: 'DRG-METOPROLOL',
          inn_es: 'Metoprolol',
          monograph_status: 'validated_monograph',
          updated_at: updatedAt,
          as_source: [],
          as_target: [{ id: 'INT-CH27-ETANOL-METOPROLOL', updated_at: updatedAt }],
        },
      ],
      count: 1,
    });
    db.rpc.mockResolvedValueOnce({
      data: {
        items: [
          {
            id: 'INT-CH27-ETANOL-METOPROLOL',
            slug: 'etanol-y-metoprolol',
            drug_a_id: 'DRG-ETANOL',
            drug_a_name_es: 'Etanol',
            drug_a_monograph_status: 'interaction_trigger',
            drug_a_priority: 'high',
            target_type: 'drug',
            target_drug_id: 'DRG-METOPROLOL',
            target_drug_name_es: 'Metoprolol',
            target_drug_monograph_status: 'validated_monograph',
            target_family_id: null,
            target_family_name_es: null,
            interaction_type: 'mixed',
            severity_tier: 'moderate_monitor',
            clinical_consequence: 'Hipotensión ortostática y mareos.',
            action_now: 'Evitar consumo de alcohol.',
            total_validations: 1,
            correct_count: 1,
            correct_with_nuance_count: 0,
            incorrect_count: 0,
            last_validated_at: updatedAt,
            updated_at: updatedAt,
          },
        ],
        total: 1,
      },
    });

    const base = await fetchHubPage(null, 'metoprolol');
    expect(base).not.toBeNull();
    expect(base).not.toBeUndefined();
    if (!base) throw new Error('Expected ingredient hub page to resolve');

    const authority = buildHubAuthorityContext(
      [
        {
          interaction_id: 'INT-CH27-ETANOL-METOPROLOL',
          doctor_id: MATHEUS_ID,
          verdict: 'correct',
          updated_at: updatedAt,
        },
      ],
      [MATHEUS_DIRECTORY],
    );

    const enriched = enrichIngredientHubPage(base, {
      authority,
      chapters: [
        {
          id: 'CH-27',
          slug: 'ch-27',
          chapterNumber: 27,
          isAppendix: false,
          rawTitle: 'CAPÍTULO 27: Etanol',
          shortLabel: 'Capítulo 27',
          topicTitle: 'Etanol',
          title: 'Capítulo 27: Etanol',
          href: '/vademecum/capitulos/ch-27',
          bibliographicRef: 'Goodman & Gilman 14e, Cap. 27',
          lastmod: updatedAt,
          interactionIds: new Set(['INT-CH27-ETANOL-METOPROLOL']),
        },
      ],
    });

    expect(enriched.introParagraphs).toHaveLength(3);
    expect(enriched.validators).toHaveLength(1);
    expect(enriched.chapters).toHaveLength(1);
    expect(enriched.interactions[0].name).toBe('Etanol + Metoprolol');
    expect(enriched.interactions[0].validators[0].verifiedLicenseLabel).toBe('MN 210910 · Matrícula verificada');
    expect((enriched.schema as { reviewedBy?: Array<Record<string, unknown>> }).reviewedBy?.[0]['@id']).toBe(
      'https://www.autamedica.com/ar/medicos/matheus-castro-neves#physician',
    );

    const paged = paginateHubItems(Array.from({ length: 45 }, (_, idx) => idx), 2, 20);
    expect(paged.page).toBe(2);
    expect(paged.totalPages).toBe(3);
    expect(paged.items).toHaveLength(20);
    expect(paged.outOfRange).toBe(false);

    const outOfRange = paginateHubItems(Array.from({ length: 45 }, (_, idx) => idx), 99, 20);
    expect(outOfRange.outOfRange).toBe(true);
    expect(outOfRange.page).toBe(1);
  });

  it('groups and paginates doctor profile validations by chapter while preserving complete drug-pair anchors', () => {
    const entries = Array.from({ length: 25 }, (_, index) => {
      const chapterId = index < 10 ? 'CH-30' : index < 18 ? 'CH-42' : 'APP-02';
      const chapterTitle = chapterId === 'CH-30'
        ? 'CAPÍTULO 30: Renina y angiotensina'
        : chapterId === 'CH-42'
          ? 'CAPÍTULO 42: Inflamación, fiebre, dolor y gota'
          : 'APÉNDICE II: Interacciones farmacológicas';
      const raw: PublicDoctorValidationEntry = {
        interaction_id: `INT-${chapterId.replace('-', '')}-${String(index + 1).padStart(3, '0')}`,
        slug: `farmaco-${index + 1}-y-objetivo-${index + 1}`,
        drug_a_name_es: `Fármaco ${index + 1}`,
        target_type: 'drug',
        target_name_es: `Objetivo ${index + 1}`,
        severity_tier: index % 2 === 0 ? 'contraindicated' : 'major_action_required',
        verdict: 'correct',
        nuance_comment: null,
        updated_at: '2026-12-28T10:00:00.000Z',
      };
      return normalizeDoctorValidationLibraryEntry(raw, {
        id: chapterId,
        title: chapterTitle,
        isAppendix: chapterId.startsWith('APP-'),
      });
    }).filter((entry): entry is DoctorValidationLibraryEntry => entry !== null);

    const page1 = organizeDoctorValidationsLibrary(entries, {
      totalActive: 25,
      pageParam: 1,
      pageSize: 10,
    });
    expect(page1.totalActive).toBe(25);
    expect(page1.hasMultipleChapters).toBe(true);
    expect(page1.hasPagination).toBe(true);
    expect(page1.totalPages).toBe(3);
    expect(page1.pageEntries).toHaveLength(10);
    // Chapters ordered numerically before appendices
    expect(page1.chapters.map((c) => c.chapterId)).toEqual(['CH-30', 'CH-42', 'APP-02']);
    expect(page1.chapters.map((c) => c.count)).toEqual([10, 8, 7]);
    expect(page1.chapters[0].href).toBe('/vademecum/capitulos/ch-30');

    for (const entry of page1.pageEntries) {
      expect(hasCompleteDrugPairAnchor(entry.pair_anchor_label, entry)).toBe(true);
    }

    const filteredByChapter = organizeDoctorValidationsLibrary(entries, {
      totalActive: 25,
      chapterParam: 'ch-42',
      pageParam: 1,
      pageSize: 10,
    });
    expect(filteredByChapter.activeChapterId).toBe('CH-42');
    expect(filteredByChapter.filteredTotal).toBe(8);
    expect(filteredByChapter.totalPages).toBe(1);
    expect(filteredByChapter.hasPagination).toBe(false);
    expect(filteredByChapter.pageEntries.every((e) => e.source_chapter_id === 'CH-42')).toBe(true);

    expect(
      buildDoctorValidationsPageHref('/ar/medicos/matheus-castro-neves', {
        chapterSlug: 'ch-42',
        page: 2,
      }),
    ).toBe('/ar/medicos/matheus-castro-neves?capitulo=ch-42&val_pagina=2#vademecum-validations-heading');

    expect(
      buildDoctorValidationsPageHref('/ar/medicos/matheus-castro-neves', {
        chapterSlug: null,
        page: 1,
      }),
    ).toBe('/ar/medicos/matheus-castro-neves#vademecum-validations-heading');
  });

  it('enforces clean template contracts across all #1401 Astro surfaces without UUID leaks or prohibited colors', () => {
    const testDir = path.dirname(fileURLToPath(import.meta.url));
    const webSrc = path.resolve(testDir, '../..');

    const surfaces = [
      'pages/vademecum/index.astro',
      'pages/vademecum/interacciones/[slug].astro',
      'pages/vademecum/principios-activos/[slug].astro',
      'pages/vademecum/capitulos/index.astro',
      'pages/vademecum/capitulos/[slug].astro',
      'components/seo/DoctorValidationsLibrary.astro',
      'pages/[country]/medicos/[doctorSlug].astro',
    ];

    for (const relPath of surfaces) {
      const source = readFileSync(path.join(webSrc, relPath), 'utf8');
      expect(source, `${relPath} must never interpolate doctor_id into /medicos/`).not.toMatch(
        /\/medicos\/[^"'`\s]*(?:doctor_id|profile\.id)/,
      );
      expect(source, `${relPath} must not use forbidden Navy/Emerald/Teal palette classes`).not.toMatch(
        /\b(?:bg|text|border)-(?:navy|emerald|teal)-\d{2,3}\b/i,
      );
    }

    const ingredientHubSource = readFileSync(
      path.join(webSrc, 'pages/vademecum/principios-activos/[slug].astro'),
      'utf8',
    );
    expect(ingredientHubSource).toContain('verifiedLicenseLabel');
    expect(ingredientHubSource).toContain('validator.profileHref');
    expect(ingredientHubSource).toContain('/vademecum/capitulos');
    expect(ingredientHubSource).toContain('page.introParagraphs');

    const chapterHubSource = readFileSync(
      path.join(webSrc, 'pages/vademecum/capitulos/[slug].astro'),
      'utf8',
    );
    expect(chapterHubSource).toContain('verifiedLicenseLabel');
    expect(chapterHubSource).toContain('validator.profileHref');
    expect(chapterHubSource).toContain('page.ingredientHubs');
    expect(chapterHubSource).toContain('page.introParagraphs');

    const interactionDetailSource = readFileSync(
      path.join(webSrc, 'pages/vademecum/interacciones/[slug].astro'),
      'utf8',
    );
    expect(interactionDetailSource).toContain('buildChapterHubHref');
    expect(interactionDetailSource).toContain('chapterLink.href');

    const vademecumIndexSource = readFileSync(
      path.join(webSrc, 'pages/vademecum/index.astro'),
      'utf8',
    );
    expect(vademecumIndexSource).toContain('buildVademecumIndexIntro');
    expect(vademecumIndexSource).toContain('/vademecum/capitulos');
    expect(vademecumIndexSource).toContain('formatValidatorVerifiedLicenseLabel');

    const chaptersIndexSource = readFileSync(
      path.join(webSrc, 'pages/vademecum/capitulos/index.astro'),
      'utf8',
    );
    // Parity script rejects hardcoded robots="...noindex..." literals on sitemap routes
    expect(chaptersIndexSource).not.toMatch(/robots\s*=\s*['"`][^'"`]*noindex/i);

    const doctorProfileSource = readFileSync(
      path.join(webSrc, 'pages/[country]/medicos/[doctorSlug].astro'),
      'utf8',
    );
    expect(doctorProfileSource).toContain('DoctorValidationsLibrary');
    expect(doctorProfileSource).toContain('fetchDoctorValidationsLibraryEntries');
    expect(doctorProfileSource).toContain('organizeDoctorValidationsLibrary');
    expect(doctorProfileSource).toContain("searchParams.get('capitulo')");
    expect(doctorProfileSource).toContain("searchParams.get('val_pagina')");
  });
});
