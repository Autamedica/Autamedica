import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { GET as getSitemap } from '../../pages/sitemap.xml';
import * as vademecumPublic from '../vademecum-public';
import {
  CURATED_PT_VADEMECUM_INTERACTIONS,
  PT_VADEMECUM_CATEGORIES,
  PT_VADEMECUM_CHANGELOG,
  buildPtCitableDataStructuredData,
  buildPtInteractionHref,
  buildPtInteractionStructuredData,
  buildPtMethodologyStructuredData,
  buildSitemapXmlDocument,
  buildVademecumDynamicSitemapEntries,
  buildVademecumHubHreflangAlternates,
  buildVademecumInteractionHreflangAlternates,
  formatSeverityMetaPt,
  formatTargetKindLabelPt,
  formatValidatorLocationPt,
  formatVerdictLabelPt,
  getCuratedPtInteractionByEsSlug,
  getCuratedPtInteractionByPtSlug,
  getCuratedPtInteractionBySlugOrId,
  getCuratedRelatedPtInteractions,
  hasCuratedPtInteraction,
  listCuratedPtInteractions,
} from '../vademecum-pt-br';

describe('vademecum PT-BR curated catalog & hreflang (#1367)', () => {
  it('maintains a unique, clinically curated PT-BR catalog with zero thin stubs or Spanish leakage', () => {
    expect(CURATED_PT_VADEMECUM_INTERACTIONS.length).toBe(33);
    expect(PT_VADEMECUM_CATEGORIES.length).toBe(5);
    expect(PT_VADEMECUM_CHANGELOG[0].version).toBe('1.1.0');

    const ids = new Set<string>();
    const esSlugs = new Set<string>();
    const ptSlugs = new Set<string>();

    for (const entry of CURATED_PT_VADEMECUM_INTERACTIONS) {
      expect(ids.has(entry.interactionId), `duplicate interactionId ${entry.interactionId}`).toBe(false);
      expect(esSlugs.has(entry.esSlug), `duplicate esSlug ${entry.esSlug}`).toBe(false);
      expect(ptSlugs.has(entry.ptSlug), `duplicate ptSlug ${entry.ptSlug}`).toBe(false);
      ids.add(entry.interactionId);
      esSlugs.add(entry.esSlug);
      ptSlugs.add(entry.ptSlug);

      expect(entry.ptSlug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      expect(entry.questionTitlePt.length).toBeGreaterThanOrEqual(20);
      expect(entry.shortAnswerPt.length).toBeGreaterThanOrEqual(40);
      expect(entry.clinicalConsequencePt.length).toBeGreaterThanOrEqual(40);
      expect(entry.actionNowPt.length).toBeGreaterThanOrEqual(40);
      expect(entry.monitoringRequiredPt.length).toBeGreaterThanOrEqual(20);
      expect(entry.mechanismPt.length).toBeGreaterThanOrEqual(30);
      expect(entry.bibliographicRefPt).toContain('Goodman & Gilman');
      expect(entry.patientRiskModifiersPt.length).toBeGreaterThan(0);

      const combinedCopy = [
        entry.questionTitlePt,
        entry.shortAnswerPt,
        entry.clinicalConsequencePt,
        entry.actionNowPt,
        entry.monitoringRequiredPt,
        entry.mechanismPt,
      ].join(' ');
      expect(combinedCopy).not.toContain('¿');
      expect(combinedCopy).not.toMatch(/receita v[aá]lida na Argentina|Res\.?\s*2214/i);
    }
  });

  it('resolves curated PT entries by ptSlug, esSlug, or ID and returns null for uncurated interactions', () => {
    const byPt = getCuratedPtInteractionByPtSlug('etanol-e-metoprolol');
    expect(byPt?.interactionId).toBe('INT-CH27-ETANOL-METOPROLOL');
    expect(getCuratedPtInteractionByEsSlug('etanol-y-metoprolol')?.ptSlug).toBe('etanol-e-metoprolol');
    expect(getCuratedPtInteractionByEsSlug('etanol-y-metoprolol', 'INT-OTHER')).toBeNull();
    expect(getCuratedPtInteractionBySlugOrId('INT-CH27-ETANOL-METOPROLOL')?.ptSlug).toBe('etanol-e-metoprolol');
    expect(getCuratedPtInteractionBySlugOrId('etanol-y-metoprolol')?.ptSlug).toBe('etanol-e-metoprolol');
    expect(hasCuratedPtInteraction('etanol-y-metoprolol')).toBe(true);
    expect(hasCuratedPtInteraction('aciclovir-y-probenecid')).toBe(false);
    expect(getCuratedPtInteractionBySlugOrId('aciclovir-y-probenecid')).toBeNull();
    expect(buildPtInteractionHref('etanol-e-metoprolol')).toBe('/br/vademecum/interacoes/etanol-e-metoprolol');
  });

  it('filters curated PT interactions by search term, severity, target type, and category', () => {
    const alcoholMatches = listCuratedPtInteractions({ search: 'álcool' });
    expect(alcoholMatches.length).toBeGreaterThanOrEqual(4);
    expect(alcoholMatches.some((item) => item.ptSlug === 'etanol-e-metoprolol')).toBe(true);
    expect(alcoholMatches.some((item) => item.ptSlug === 'paracetamol-e-alcool')).toBe(true);

    const contraindicated = listCuratedPtInteractions({ severity: 'contraindicated' });
    expect(contraindicated.length).toBeGreaterThanOrEqual(15);
    expect(contraindicated.every((item) => item.severityTier === 'contraindicated')).toBe(true);

    const familyMatches = listCuratedPtInteractions({ targetType: 'family' });
    expect(familyMatches.length).toBeGreaterThanOrEqual(5);
    expect(familyMatches.every((item) => item.targetType === 'family')).toBe(true);

    const statins = listCuratedPtInteractions({ category: 'estatinas-e-colesterol' });
    expect(statins.length).toBe(4);

    const etanolEntry = getCuratedPtInteractionByPtSlug('etanol-e-metoprolol');
    expect(etanolEntry).not.toBeNull();
    if (!etanolEntry) throw new Error('Expected curated etanol-e-metoprolol entry');
    const related = getCuratedRelatedPtInteractions(etanolEntry, ['morfina-y-etanol', 'aciclovir-y-probenecid'], 4);
    expect(related.map((item) => item.ptSlug)).toEqual([
      'morfina-e-alcool',
      'paracetamol-e-alcool',
      'metformina-e-alcool',
    ]);
  });

  it('emits reciprocal es-AR, pt-BR, and x-default hreflang ONLY for curated pairs', () => {
    expect(buildVademecumHubHreflangAlternates('index')).toEqual([
      { lang: 'es-AR', href: 'https://www.autamedica.com/vademecum' },
      { lang: 'pt-BR', href: 'https://www.autamedica.com/br/vademecum' },
      { lang: 'x-default', href: 'https://www.autamedica.com/vademecum' },
    ]);

    expect(buildVademecumHubHreflangAlternates('methodology')).toEqual([
      { lang: 'es-AR', href: 'https://www.autamedica.com/vademecum/metodologia' },
      { lang: 'pt-BR', href: 'https://www.autamedica.com/br/vademecum/metodologia' },
      { lang: 'x-default', href: 'https://www.autamedica.com/vademecum/metodologia' },
    ]);

    expect(buildVademecumHubHreflangAlternates('data')).toEqual([
      { lang: 'es-AR', href: 'https://www.autamedica.com/vademecum/datos' },
      { lang: 'pt-BR', href: 'https://www.autamedica.com/br/vademecum/dados' },
      { lang: 'x-default', href: 'https://www.autamedica.com/vademecum/datos' },
    ]);

    expect(buildVademecumInteractionHreflangAlternates('etanol-y-metoprolol')).toEqual([
      { lang: 'es-AR', href: 'https://www.autamedica.com/vademecum/interacciones/etanol-y-metoprolol' },
      { lang: 'pt-BR', href: 'https://www.autamedica.com/br/vademecum/interacoes/etanol-e-metoprolol' },
      { lang: 'x-default', href: 'https://www.autamedica.com/vademecum/interacciones/etanol-y-metoprolol' },
    ]);

    expect(buildVademecumInteractionHreflangAlternates('aciclovir-y-probenecid')).toEqual([]);
    expect(vademecumPublic.buildVademecumHreflangAlternates('https://www.autamedica.com/vademecum', 'https://evil.example/br')).toEqual([]);
    expect(vademecumPublic.buildVademecumHreflangAlternates('https://www.autamedica.com/vademecum', null)).toEqual([]);
  });

  it('renders sitemap.xml with xhtml namespace and reciprocal hreflang strictly for curated pairs', () => {
    const dynamicEntries = buildVademecumDynamicSitemapEntries([
      { slug: 'etanol-y-metoprolol', lastmod: '2026-12-28T00:00:00.000Z' },
      { slug: 'aciclovir-y-probenecid', lastmod: '2026-12-28T00:00:00.000Z' },
    ]);

    expect(dynamicEntries).toHaveLength(3);
    expect(dynamicEntries.map((entry) => entry.urlPath)).toEqual([
      '/vademecum/interacciones/etanol-y-metoprolol',
      '/br/vademecum/interacoes/etanol-e-metoprolol',
      '/vademecum/interacciones/aciclovir-y-probenecid',
    ]);

    const xml = buildSitemapXmlDocument(
      new URL('https://www.autamedica.com'),
      [
        {
          urlPath: '/vademecum',
          priority: '0.90',
          changefreq: 'daily',
          lastmod: '2026-12-28T00:00:00.000Z',
          alternates: buildVademecumHubHreflangAlternates('index'),
        },
        {
          urlPath: '/br/vademecum',
          priority: '0.90',
          changefreq: 'daily',
          lastmod: '2026-12-28T00:00:00.000Z',
          alternates: buildVademecumHubHreflangAlternates('index'),
        },
        ...dynamicEntries,
      ],
      '2026-12-28T00:00:00.000Z',
    );

    expect(xml).toContain('xmlns:xhtml="http://www.w3.org/1999/xhtml"');
    expect(xml).toContain('<loc>https://www.autamedica.com/br/vademecum</loc>');
    expect(xml).toContain('<loc>https://www.autamedica.com/br/vademecum/interacoes/etanol-e-metoprolol</loc>');
    expect(xml).toContain('<xhtml:link rel="alternate" hreflang="es-AR" href="https://www.autamedica.com/vademecum/interacciones/etanol-y-metoprolol" />');
    expect(xml).toContain('<xhtml:link rel="alternate" hreflang="pt-BR" href="https://www.autamedica.com/br/vademecum/interacoes/etanol-e-metoprolol" />');
    expect(xml).toContain('<xhtml:link rel="alternate" hreflang="x-default" href="https://www.autamedica.com/vademecum/interacciones/etanol-y-metoprolol" />');

    const uncuratedBlockMatch = xml.match(
      /<url>\s*<loc>https:\/\/www\.autamedica\.com\/vademecum\/interacciones\/aciclovir-y-probenecid<\/loc>[\s\S]*?<\/url>/,
    );
    expect(uncuratedBlockMatch).not.toBeNull();
    expect(uncuratedBlockMatch?.[0]).not.toContain('hreflang="pt-BR"');
  });

  it('includes the same three alternates on both URLs of every published ES/PT pair in the sitemap response', async () => {
    const site = new URL('https://www.autamedica.com');
    const lastmod = '2026-12-28T00:00:00.000Z';
    const entries = vi.spyOn(vademecumPublic, 'fetchPublicVademecumSitemapEntries').mockResolvedValue({
      doctors: [],
      interactions: CURATED_PT_VADEMECUM_INTERACTIONS.map(({ esSlug }) => ({ slug: esSlug, lastmod })),
    });
    try {
      const response = await getSitemap({ site, locals: {} } as Parameters<typeof getSitemap>[0]);
      const xml = await response.text();
      const blocks: string[] = xml.match(/<url>[\s\S]*?<\/url>/g) ?? [];
      const pairs = [
        ['/vademecum', '/br/vademecum'],
        ['/vademecum/metodologia', '/br/vademecum/metodologia'],
        ['/vademecum/datos', '/br/vademecum/dados'],
        ...CURATED_PT_VADEMECUM_INTERACTIONS.map(({ esSlug, ptSlug }) => [
          `/vademecum/interacciones/${esSlug}`,
          `/br/vademecum/interacoes/${ptSlug}`,
        ]),
      ];
      for (const [es, pt] of pairs) {
        for (const urlPath of [es, pt]) {
          const loc = `<loc>${site.origin}${urlPath}</loc>`;
          const matches = blocks.filter((block) => block.includes(loc));
          expect(matches, loc).toHaveLength(1);
          expect(matches[0].match(/<xhtml:link /g)).toHaveLength(3);
          expect(matches[0]).toContain(`hreflang="es-AR" href="${site.origin}${es}"`);
          expect(matches[0]).toContain(`hreflang="pt-BR" href="${site.origin}${pt}"`);
          expect(matches[0]).toContain(`hreflang="x-default" href="${site.origin}${es}"`);
        }
      }
    } finally {
      entries.mockRestore();
    }
  });

  it('builds pt-BR structured data with founder curator guard and without aggregateRating', () => {
    const curated = getCuratedPtInteractionByPtSlug('etanol-e-metoprolol');
    expect(curated).not.toBeNull();
    if (!curated) throw new Error('Expected curated etanol-e-metoprolol entry');
    const detail: vademecumPublic.PublicVademecumDetail = {
      canonical_slug: 'etanol-y-metoprolol',
      has_curated_pt_translation: true,
      interaction: {
        id: curated.interactionId,
        source_chapter_id: 'CH-27',
        source_chapter_title: 'CAPÍTULO 27: Etanol',
        source_pages: 'pp. 961-983',
        source_section: 'Etanol',
        drug_a_id: 'DRG-ETANOL',
        drug_a_name_es: 'Etanol',
        drug_a_monograph_status: 'interaction_trigger',
        drug_a_dcb_pt: 'Álcool etílico',
        target_type: 'drug',
        target_drug_id: 'DRG-METOPROLOL',
        target_drug_name_es: 'Metoprolol',
        target_drug_monograph_status: 'validated_monograph',
        target_drug_dcb_pt: 'Metoprolol',
        target_family_id: null,
        target_family_name_es: null,
        interaction_type: 'mixed',
        severity_tier: 'moderate_monitor',
        clinical_consequence: 'ES text',
        onset_window: 'hours',
        action_now: 'ES action',
        monitoring_required: 'ES monitoring',
        patient_risk_modifiers: [],
        mechanism: 'ES mechanism',
        aucr_or_magnitude: null,
        evidence_level: 'clinical',
        bibliographic_ref: 'Goodman & Gilman 14e',
        updated_at: '2026-12-13T16:30:14Z',
      },
      consensus: {
        total_validations: 1,
        correct_count: 1,
        correct_with_nuance_count: 0,
        incorrect_count: 0,
        last_validated_at: '2026-12-26T12:00:00Z',
        featured_validators_limit: 20,
        featured_count: 1,
        featured_slots_remaining: 19,
      },
      featured_validators: [
        {
          doctor_id: '080fb7ae-92b4-44d4-8941-a6db65004b9f',
          first_name: 'Eduardo',
          last_name: 'Marques',
          full_name: 'Eduardo Marques',
          specialty: 'Clínica Médica',
          care_country: 'BR',
          uf_brazil: 'RS',
          licenses: [{ license_type: 'CRM', license_number: '006402' }],
          verdict: 'correct',
          nuance_comment: null,
          created_at: '2026-12-26T10:00:00Z',
          updated_at: '2026-12-26T12:00:00Z',
          active_validations_total: 5,
        },
      ],
      disagreement_notes: [],
      related_interactions: [],
    };

    const interactionLd = JSON.stringify(
      buildPtInteractionStructuredData(
        curated,
        detail,
        'https://www.autamedica.com/br/vademecum/interacoes/etanol-e-metoprolol',
      ),
    );
    expect(interactionLd).toContain('"inLanguage":"pt-BR"');
    expect(interactionLd).toContain('Curador editorial · Fundador');
    expect(interactionLd).not.toContain('006402');
    expect(interactionLd).not.toContain('aggregateRating');
    expect(interactionLd).not.toContain('MedicalOrganization');
    expect(interactionLd).not.toContain('ES text');

    const methodologyLd = JSON.stringify(
      buildPtMethodologyStructuredData(null, [], 'https://www.autamedica.com/br/vademecum/metodologia'),
    );
    expect(methodologyLd).toContain('"inLanguage":"pt-BR"');
    expect(methodologyLd).toContain('MedicalWebPage');

    const dataLd = JSON.stringify(
      buildPtCitableDataStructuredData(null, 'https://www.autamedica.com/br/vademecum/dados'),
    );
    expect(dataLd).toContain('"inLanguage":"pt-BR"');
    expect(dataLd).toContain('"@type":"Dataset"');
    expect(dataLd).toContain('"@type":"WebAPI"');

    expect(formatSeverityMetaPt('major_action_required').shortLabel).toBe('Maior');
    expect(formatTargetKindLabelPt({ targetType: 'drug', isTrigger: true })).toBe('Alimento / Substância ↔ Medicamento');
    expect(formatVerdictLabelPt('correct_with_nuance')).toBe('Correta com ressalva');
    expect(formatValidatorLocationPt({ care_country: 'BR', uf_brazil: 'sp' })).toBe('SP, Brasil');
  });

  it('wires canonical, hreflang, localeOverride="pt", and reciprocal links across ES/PT pages and sitemap.xml.ts', () => {
    const testDir = path.dirname(fileURLToPath(import.meta.url));
    const webSrc = path.resolve(testDir, '../..');
    const layout = readFileSync(path.join(webSrc, 'layouts/Layout.astro'), 'utf8');
    const head = layout.match(/<head>([\s\S]*?)<\/head>/)?.[1];
    expect(head).toMatch(/<SeoMeta\s[^>]*hreflangAlternates=\{hreflangAlternates\}/);
    const seo = readFileSync(path.join(webSrc, 'components/seo/SeoMeta.astro'), 'utf8');
    expect(seo).toContain('<link rel="canonical" href={canonicalUrl}');
    expect(seo).toContain('<link rel="alternate" hreflang={lang} href={href}');

    const ptPages = [
      'pages/br/vademecum/index.astro',
      'pages/br/vademecum/metodologia.astro',
      'pages/br/vademecum/dados.astro',
      'pages/br/vademecum/interacoes/[slug].astro',
    ];
    for (const relPath of ptPages) {
      const source = readFileSync(path.join(webSrc, relPath), 'utf8');
      expect(source, `${relPath} must set localeOverride="pt"`).toContain('localeOverride="pt"');
      expect(source, `${relPath} must pass canonical`).toContain('canonical={canonicalUrl}');
      expect(source, `${relPath} must pass hreflangAlternates`).toContain('hreflangAlternates={hreflangAlternates}');
      expect(source, `${relPath} must not promise Argentine prescriptions`).not.toMatch(
        /receita v[aá]lida na Argentina|Res\.?\s*2214/i,
      );
    }

    const esPages = [
      'pages/vademecum/index.astro',
      'pages/vademecum/metodologia.astro',
      'pages/vademecum/datos.astro',
      'pages/vademecum/interacciones/[slug].astro',
    ];
    for (const relPath of esPages) {
      const source = readFileSync(path.join(webSrc, relPath), 'utf8');
      expect(source).toContain('localeOverride="es"');
      expect(source).toContain('canonical={canonicalUrl}');
      expect(source, `${relPath} must pass hreflangAlternates`).toContain('hreflangAlternates={hreflangAlternates}');
    }

    const sitemapSource = readFileSync(path.join(webSrc, 'pages/sitemap.xml.ts'), 'utf8');
    expect(sitemapSource).toContain("path: '/br/vademecum'");
    expect(sitemapSource).toContain("path: '/br/vademecum/metodologia'");
    expect(sitemapSource).toContain("path: '/br/vademecum/dados'");
    expect(sitemapSource).toContain('buildVademecumDynamicSitemapEntries');
    expect(sitemapSource).toContain('buildSitemapXmlDocument');
  });
});
