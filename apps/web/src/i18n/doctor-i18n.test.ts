import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { es, getI18n, pt } from './index';
import {
  COUNTRY_DRUG_CATALOGS,
  VADEMECUM_CATALOG_META,
  buildVademecumReference,
  formatSaleConditionLabel,
  searchCountryDrugMatches,
} from '../components/doctors/medical/drug-selector-fuzzy';
import {
  DOCTOR_HELP_ARTICLES,
  DOCTOR_HELP_ARTICLE_BY_ID,
  DOCTOR_HELP_CATALOG_META,
  DOCTOR_SECTION_HELP_MAP,
  getContextualHelpArticles,
  getFaqHrefForSection,
  searchDoctorHelpArticles,
  type DoctorPortalSection,
} from '../lib/doctors/help-catalog';

const TEST_DIR = dirname(fileURLToPath(import.meta.url));
const WEB_SRC_DIR = resolve(TEST_DIR, '..');

type PathSegment = string | number;

function collectLeafSegments(
  value: unknown,
  segments: readonly PathSegment[] = [],
): PathSegment[][] {
  if (typeof value === 'string') return [[...segments]];
  if (Array.isArray(value)) {
    return value.flatMap((item, index) =>
      collectLeafSegments(item, [...segments, index]),
    );
  }
  if (typeof value === 'object' && value !== null) {
    return Object.entries(value as Record<string, unknown>).flatMap(
      ([key, nested]) => collectLeafSegments(nested, [...segments, key]),
    );
  }
  return [];
}

function getValueAtSegments(
  root: unknown,
  segments: readonly PathSegment[],
): unknown {
  let current: unknown = root;
  for (const segment of segments) {
    if (current === null || typeof current !== 'object') return undefined;
    current = (current as Record<PathSegment, unknown>)[segment];
  }
  return current;
}

describe('Doctor portal i18n PT/ES parity (Ref #1067)', () => {
  it('maintains 100% key parity between es.doctorPortal and pt.doctorPortal with non-empty strings', () => {
    const esSegments = collectLeafSegments(es.doctorPortal);
    const ptSegments = collectLeafSegments(pt.doctorPortal);
    const serialize = (segments: readonly PathSegment[]) => JSON.stringify(segments);

    const esKeys = esSegments.map(serialize).sort();
    const ptKeys = ptSegments.map(serialize).sort();
    const ptKeySet = new Set(ptKeys);
    const esKeySet = new Set(esKeys);

    expect(esKeys.length).toBeGreaterThan(120);
    const missingInPt = esKeys.filter((key) => !ptKeySet.has(key));
    const extraInPt = ptKeys.filter((key) => !esKeySet.has(key));

    expect(missingInPt).toEqual([]);
    expect(extraInPt).toEqual([]);

    for (const segments of esSegments) {
      const esVal = getValueAtSegments(es.doctorPortal, segments);
      const ptVal = getValueAtSegments(pt.doctorPortal, segments);
      expect(typeof esVal).toBe('string');
      expect(typeof ptVal).toBe('string');
      expect((esVal as string).trim().length).toBeGreaterThan(0);
      expect((ptVal as string).trim().length).toBeGreaterThan(0);
    }
  });

  it('provides clean PT/ES glossary translations without cross-language leakage', () => {
    const esPortal = getI18n('es').dict.doctorPortal;
    const ptPortal = getI18n('pt').dict.doctorPortal;

    expect(esPortal.nav.prescriptions).toContain('Recetas');
    expect(ptPortal.nav.prescriptions).toContain('Receitas');
    expect(esPortal.nav.faq).toBe('Ayuda');
    expect(ptPortal.nav.faq).toBe('Ajuda');
    expect(esPortal.statuses.draft).toBe('Borrador');
    expect(ptPortal.statuses.draft).toBe('Rascunho');
    expect(esPortal.documentTypes.certificate).toContain('Certificado');
    expect(ptPortal.documentTypes.certificate).toContain('Atestado');
    expect(ptPortal.vademecum.freeTextBadge).toContain('exceção');
    expect(esPortal.vademecum.freeTextBadge).toContain('excepción');

    const ptSerialized = JSON.stringify(ptPortal);
    expect(ptSerialized).not.toContain('Borrador');
    expect(ptSerialized).not.toContain('Reintentá');
    expect(ptSerialized).not.toContain('Completá');
  });
});

describe('Country-scoped vademecum search & provenance (Ref #1067)', () => {
  it('exposes catalog provenance with source, version, effectiveDate, and Eduardo Marques curation without pending/approver labels', () => {
    for (const country of ['AR', 'BR'] as const) {
      const meta = VADEMECUM_CATALOG_META[country];
      expect(meta.country).toBe(country);
      expect(meta.version).toContain(country);
      expect(meta.effectiveDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(meta.source.trim().length).toBeGreaterThan(5);
      expect(meta.curator).toBe('Eduardo Marques');
      expect(JSON.stringify(meta).toLowerCase()).not.toContain('pendiente');
      expect(JSON.stringify(meta).toLowerCase()).not.toContain('aprobador');
    }
    expect(COUNTRY_DRUG_CATALOGS.AR.length).toBe(28);
    expect(COUNTRY_DRUG_CATALOGS.BR.length).toBe(28);
  });

  it('isolates local commercial brands strictly by country without mixing AR and BR', () => {
    // AR local brands resolve in AR and never leak into BR
    expect(searchCountryDrugMatches('tafirol', 'AR')[0]).toMatchObject({
      entry: { country: 'AR', activeIngredient: 'Paracetamol' },
      matchKind: 'brand',
      matchedBrand: 'Tafirol',
    });
    expect(searchCountryDrugMatches('tafirol', 'BR')).toEqual([]);

    expect(searchCountryDrugMatches('losacor', 'AR')[0]).toMatchObject({
      entry: { country: 'AR', activeIngredient: 'Losartán' },
      matchKind: 'brand',
      matchedBrand: 'Losacor',
    });
    expect(searchCountryDrugMatches('losacor', 'BR')).toEqual([]);

    // BR local brands resolve in BR and never leak into AR
    expect(searchCountryDrugMatches('tylenol', 'BR')[0]).toMatchObject({
      entry: { country: 'BR', activeIngredient: 'Paracetamol' },
      matchKind: 'brand',
      matchedBrand: 'Tylenol',
    });
    expect(searchCountryDrugMatches('tylenol', 'AR')).toEqual([]);

    expect(searchCountryDrugMatches('clavulin', 'BR')[0]).toMatchObject({
      entry: { country: 'BR', activeIngredient: 'Amoxicilina + Clavulanato de Potássio' },
      matchKind: 'brand',
      matchedBrand: 'Clavulin',
    });
    expect(searchCountryDrugMatches('clavulin', 'AR')).toEqual([]);

    expect(searchCountryDrugMatches('glifage', 'BR')[0]).toMatchObject({
      entry: { country: 'BR', activeIngredient: 'Cloridrato de Metformina' },
      matchKind: 'brand',
      matchedBrand: 'Glifage',
    });
    expect(searchCountryDrugMatches('glifage', 'AR')).toEqual([]);
  });

  it('matches accent-insensitive generic names, synonyms, and controlled medications with country sale conditions', () => {
    // Accent-insensitive & synonym search
    expect(searchCountryDrugMatches('LOSARTAN', 'AR')[0]?.entry.activeIngredient).toBe('Losartán');
    expect(searchCountryDrugMatches('losartana', 'BR')[0]?.entry.activeIngredient).toBe('Losartana Potássica');
    expect(searchCountryDrugMatches('metamizol', 'AR')[0]?.entry.activeIngredient).toBe('Dipirona');
    expect(searchCountryDrugMatches('metamizol', 'BR')[0]?.entry.activeIngredient).toBe('Dipirona Monoidratada');

    // Controlled drug signaling in both AR and BR
    const clonaAr = searchCountryDrugMatches('rivotril', 'AR')[0];
    expect(clonaAr?.entry.isControlled).toBe(true);
    expect(clonaAr?.entry.saleCondition).toBe('controlled_psychotropic');
    expect(formatSaleConditionLabel('controlled_psychotropic', 'AR', 'es')).toContain('Lista IV');

    const clonaBr = searchCountryDrugMatches('rivotril', 'BR')[0];
    expect(clonaBr?.entry.isControlled).toBe(true);
    expect(clonaBr?.entry.saleCondition).toBe('controlled_psychotropic');
    expect(formatSaleConditionLabel('controlled_psychotropic', 'BR', 'pt')).toContain('Lista B1');

    const sertralinaBr = searchCountryDrugMatches('sertralina', 'BR')[0];
    expect(sertralinaBr?.entry.isControlled).toBe(true);
    expect(sertralinaBr?.entry.saleCondition).toBe('controlled_special');
    expect(formatSaleConditionLabel('controlled_special', 'BR', 'pt')).toContain('Lista C1');
  });

  it('builds structured vademecum references for catalog items and flags free-text entries as explicit exceptions', () => {
    const amoxEntry = searchCountryDrugMatches('amoxicilina', 'AR')[0]!.entry;
    const catalogRef = buildVademecumReference(
      {
        id: 'chip-1',
        name: amoxEntry.activeIngredient,
        dosage: amoxEntry.defaultDosage,
        frequency: 'Cada 8 horas',
        duration: '7 días',
        instructions: '',
        catalogItemId: amoxEntry.catalogId,
        catalogCountry: 'AR',
        catalogVersion: VADEMECUM_CATALOG_META.AR.version,
        saleCondition: amoxEntry.saleCondition,
        presentation: amoxEntry.presentations[0],
        atcCode: amoxEntry.atcCode,
        isCustomEntry: false,
      },
      'AR',
    );
    expect(catalogRef).toMatchObject({
      catalog_item_id: amoxEntry.catalogId,
      country: 'AR',
      catalog_version: VADEMECUM_CATALOG_META.AR.version,
      sale_condition: 'rx_archived',
      atc_code: 'J01CA04',
      free_text_exception: false,
    });

    const freeTextRef = buildVademecumReference(
      {
        id: 'chip-2',
        name: 'Fórmula Magistral Especial',
        dosage: '100 mg',
        frequency: 'Cada 12 horas',
        duration: '14 días',
        instructions: '',
        isCustomEntry: true,
      },
      'BR',
    );
    expect(freeTextRef).toMatchObject({
      catalog_item_id: null,
      country: 'BR',
      catalog_version: VADEMECUM_CATALOG_META.BR.version,
      free_text_exception: true,
    });
  });
});

describe('Doctor help catalog integrity & contextual links (Ref #1067)', () => {
  it('ensures every help article has complete PT/ES copy, review metadata, jurisdictions, and valid doctor routes', () => {
    expect(DOCTOR_HELP_CATALOG_META.lastReviewedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(DOCTOR_HELP_ARTICLES.length).toBeGreaterThanOrEqual(18);

    const ids = new Set<string>();
    const coveredCategories = new Set<string>();

    for (const article of DOCTOR_HELP_ARTICLES) {
      expect(ids.has(article.id)).toBe(false);
      ids.add(article.id);
      coveredCategories.add(article.category);

      expect(article.jurisdictions.length).toBeGreaterThan(0);
      expect(article.lastReviewedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(article.owner.trim().length).toBeGreaterThan(3);
      expect(article.productVersion.trim().length).toBeGreaterThan(3);

      expect(article.question.es.trim().length).toBeGreaterThan(10);
      expect(article.question.pt.trim().length).toBeGreaterThan(10);
      expect(article.summary.es.trim().length).toBeGreaterThan(20);
      expect(article.summary.pt.trim().length).toBeGreaterThan(20);
      expect(article.steps.es.length).toBeGreaterThan(0);
      expect(article.steps.pt.length).toBeGreaterThan(0);
      expect(article.relatedHref.startsWith('/doctors/')).toBe(true);
      expect(article.relatedLabel.es.trim().length).toBeGreaterThan(3);
      expect(article.relatedLabel.pt.trim().length).toBeGreaterThan(3);
    }

    for (const requiredCategory of [
      'patients',
      'prescriptions',
      'certificates',
      'vademecum',
      'calls',
      'agenda',
      'billing',
      'verification',
    ]) {
      expect(coveredCategories.has(requiredCategory)).toBe(true);
    }
  });

  it('resolves every portal section contextual help link to existing articles without broken IDs', () => {
    const sections = Object.keys(DOCTOR_SECTION_HELP_MAP) as DoctorPortalSection[];
    for (const section of sections) {
      const mapping = DOCTOR_SECTION_HELP_MAP[section];
      expect(DOCTOR_HELP_ARTICLE_BY_ID[mapping.defaultArticleId]).toBeDefined();
      for (const articleId of mapping.articleIds) {
        expect(DOCTOR_HELP_ARTICLE_BY_ID[articleId]).toBeDefined();
      }
      const href = getFaqHrefForSection(section);
      expect(href.startsWith('/doctors/faq')).toBe(true);
      const contextual = getContextualHelpArticles(section, 'BR');
      expect(contextual.length).toBeGreaterThan(0);
    }
  });

  it('finds help articles by accent-insensitive PT/ES queries and human-mapped error codes', () => {
    expect(searchDoctorHelpArticles({ query: 'vademecum' }).some((a) => a.id === 'vademecum-catalogo')).toBe(true);
    expect(searchDoctorHelpArticles({ query: 'atestado' }).some((a) => a.id === 'certificados-medicos')).toBe(true);
    expect(searchDoctorHelpArticles({ query: 'doctor_verification_required' })[0]?.id).toBe('vademecum-catalogo');
    expect(searchDoctorHelpArticles({ query: 'br_requires_memed_provider' })[0]?.id).toBe('emitir-receta');
    expect(searchDoctorHelpArticles({ query: 'external_patient_cpf_required' })[0]?.id).toBe('atender-externo');
  });
});

describe('Doctor portal locale wiring, contextual drawer, and sky/white branding (Ref #1067)', () => {
  const doctorIslandRoutes = [
    'pages/doctors/dashboard.astro',
    'pages/doctors/patients.astro',
    'pages/doctors/patients/[patientId].astro',
    'pages/doctors/agenda.astro',
    'pages/doctors/appointments.astro',
    'pages/doctors/consultations.astro',
    'pages/doctors/prescriptions.astro',
    'pages/doctors/medical-orders.astro',
    'pages/doctors/vademecum.astro',
    'pages/doctors/community.astro',
    'pages/doctors/accounting.astro',
    'pages/doctors/subscription.astro',
    'pages/doctors/perfil.astro',
    'pages/doctors/clarifications.astro',
    'pages/doctors/faq.astro',
    'pages/doctors/pricing.astro',
  ];

  it('passes Astro.locals.locale into every doctor portal island route', () => {
    for (const relPath of doctorIslandRoutes) {
      const source = readFileSync(resolve(WEB_SRC_DIR, relPath), 'utf8');
      expect(source).toContain('Astro.locals.locale');
      expect(source).toContain('locale={locale}');
    }
  });

  it('wires LanguageSwitcher and DoctorContextualHelpDrawer into DoctorsPortalFrame with white + sky branding', () => {
    const frameSource = readFileSync(
      resolve(WEB_SRC_DIR, 'components/doctors/DoctorsPortalFrame.tsx'),
      'utf8',
    );
    expect(frameSource).toContain('LanguageSwitcher');
    expect(frameSource).toContain('DoctorContextualHelpDrawer');
    expect(frameSource).toContain('getFaqHrefForSection');

    for (const relPath of [
      'components/doctors/DoctorsPortalFrame.tsx',
      'components/doctors/DoctorContextualHelpDrawer.tsx',
      'components/doctors/DoctorFAQPage.tsx',
      'components/doctors/medical/DrugSelectorBuilder.tsx',
      'components/doctors/VademecumValidationPage.tsx',
      'pages/doctors/certificates/return.astro',
    ]) {
      const source = readFileSync(resolve(WEB_SRC_DIR, relPath), 'utf8');
      expect(source).not.toMatch(/\b(bg|text|border|from|via|to|ring)-(cyan|amber|navy|teal|indigo|violet|yellow)-/);
    }
  });
});
