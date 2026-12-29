import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { GET as getRobots } from '../../pages/robots.txt';
import { GET as getSitemap, ROUTES } from '../../pages/sitemap.xml';
import { GET as getSitemapIndex } from '../../pages/sitemaps/index.xml';
import { GET as getSectionSitemap } from '../../pages/sitemaps/[section].xml';
import * as vademecumHubs from '../vademecum-hubs';
import * as vademecumPublic from '../vademecum-public';
import { buildVademecumHubHreflangAlternates } from '../vademecum-pt-br';
import {
  CANONICAL_PUBLIC_ORIGIN,
  DEFAULT_INDEX_ROBOTS,
  NOINDEX_DIRECTIVE,
  NOINDEX_FOLLOW_DIRECTIVE,
  buildCanonicalHostLinkHeader,
  buildSitemapIndexXmlDocument,
  isNoindexShowcasePath,
  isPagesDevHostname,
  resolveCanonicalUrl,
  resolveFilteredHubRobots,
  resolveVademecumIndexSeo,
  shouldForceNoindex,
} from '../seo-indexation';

const testDir = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(testDir, '../../..');
const webSrc = path.resolve(testDir, '../..');

describe('SEO P0 indexation controls (#1365)', () => {
  it('identifies pages.dev preview hosts and showcase/design-system paths as noindex', () => {
    expect(isPagesDevHostname('2b81e6df.autamedica-web.pages.dev')).toBe(true);
    expect(isPagesDevHostname('autamedica-web.pages.dev')).toBe(true);
    expect(isPagesDevHostname('www.autamedica.com')).toBe(false);
    expect(isPagesDevHostname('127.0.0.1')).toBe(false);
    expect(isPagesDevHostname('localhost')).toBe(false);

    expect(isNoindexShowcasePath('/showcase')).toBe(true);
    expect(isNoindexShowcasePath('/showcase/')).toBe(true);
    expect(isNoindexShowcasePath('/showcase/landing-hero.jpg')).toBe(true);
    expect(isNoindexShowcasePath('/design-system')).toBe(true);
    expect(isNoindexShowcasePath('/design-system/')).toBe(true);
    expect(isNoindexShowcasePath('/vademecum')).toBe(false);
    expect(isNoindexShowcasePath('/patients')).toBe(false);

    expect(shouldForceNoindex('2b81e6df.autamedica-web.pages.dev', '/vademecum')).toBe(true);
    expect(shouldForceNoindex('www.autamedica.com', '/showcase/')).toBe(true);
    expect(shouldForceNoindex('www.autamedica.com', '/vademecum')).toBe(false);
    expect(shouldForceNoindex('127.0.0.1', '/patients')).toBe(false);
  });

  it('always resolves canonical host to www.autamedica.com on pages.dev, bare domain, and localhost while preserving portal hosts', () => {
    const previewUrl = new URL('https://2b81e6df.autamedica-web.pages.dev/consulta-medica-online');
    expect(resolveCanonicalUrl(previewUrl)).toBe('https://www.autamedica.com/consulta-medica-online');
    expect(
      resolveCanonicalUrl(previewUrl, 'https://2b81e6df.autamedica-web.pages.dev/vademecum'),
    ).toBe('https://www.autamedica.com/vademecum');
    expect(buildCanonicalHostLinkHeader(previewUrl)).toBe(
      '<https://www.autamedica.com/consulta-medica-online>; rel="canonical"',
    );

    const bareUrl = new URL('https://autamedica.com/nosotros');
    expect(resolveCanonicalUrl(bareUrl)).toBe('https://www.autamedica.com/nosotros');

    const lighthouseUrl = new URL('http://127.0.0.1:8788/patients');
    expect(resolveCanonicalUrl(lighthouseUrl, 'https://www.autamedica.com/patients')).toBe(
      'https://www.autamedica.com/patients',
    );

    const doctorPortalUrl = new URL('https://doctor.autamedica.com/');
    expect(resolveCanonicalUrl(doctorPortalUrl, 'https://doctors.autamedica.com/')).toBe(
      'https://doctors.autamedica.com/',
    );
  });

  it('generates unique title, description, self-canonical, and prev/next for paginated vademecum and noindex for filtered or out-of-range states', () => {
    const baseAlternates = buildVademecumHubHreflangAlternates('index');

    const page1 = resolveVademecumIndexSeo({
      page: 1,
      totalPages: 17,
      hasResult: true,
      hasActiveFilters: false,
      baseAlternates,
    });
    expect(page1.canonicalUrl).toBe(`${CANONICAL_PUBLIC_ORIGIN}/vademecum`);
    expect(page1.robots).toBe(DEFAULT_INDEX_ROBOTS);
    expect(page1.hreflangAlternates).toEqual(baseAlternates);
    expect(page1.prevUrl).toBeUndefined();
    expect(page1.nextUrl).toBe(`${CANONICAL_PUBLIC_ORIGIN}/vademecum?pagina=2`);

    const page2 = resolveVademecumIndexSeo({
      page: 2,
      totalPages: 17,
      hasResult: true,
      hasActiveFilters: false,
      baseAlternates,
    });
    expect(page2.canonicalUrl).toBe(`${CANONICAL_PUBLIC_ORIGIN}/vademecum?pagina=2`);
    expect(page2.title).not.toBe(page1.title);
    expect(page2.title).toContain('Página 2 de 17');
    expect(page2.description).not.toBe(page1.description);
    expect(page2.description).toContain('Página 2 de 17');
    expect(page2.hreflangAlternates).toEqual([]);
    expect(page2.robots).toBe(DEFAULT_INDEX_ROBOTS);
    expect(page2.prevUrl).toBe(`${CANONICAL_PUBLIC_ORIGIN}/vademecum`);
    expect(page2.nextUrl).toBe(`${CANONICAL_PUBLIC_ORIGIN}/vademecum?pagina=3`);

    const lastPage = resolveVademecumIndexSeo({
      page: 17,
      totalPages: 17,
      hasResult: true,
      hasActiveFilters: false,
      baseAlternates,
    });
    expect(lastPage.canonicalUrl).toBe(`${CANONICAL_PUBLIC_ORIGIN}/vademecum?pagina=17`);
    expect(lastPage.prevUrl).toBe(`${CANONICAL_PUBLIC_ORIGIN}/vademecum?pagina=16`);
    expect(lastPage.nextUrl).toBeUndefined();

    const filtered = resolveVademecumIndexSeo({
      page: 1,
      totalPages: 3,
      hasResult: true,
      hasActiveFilters: true,
      baseAlternates,
    });
    expect(filtered.canonicalUrl).toBe(`${CANONICAL_PUBLIC_ORIGIN}/vademecum`);
    expect(filtered.robots).toBe(NOINDEX_FOLLOW_DIRECTIVE);
    expect(filtered.hreflangAlternates).toEqual([]);

    const outOfRange = resolveVademecumIndexSeo({
      page: 99,
      totalPages: 17,
      hasResult: true,
      hasActiveFilters: false,
      baseAlternates,
    });
    expect(outOfRange.canonicalUrl).toBe(`${CANONICAL_PUBLIC_ORIGIN}/vademecum`);
    expect(outOfRange.robots).toBe(NOINDEX_FOLLOW_DIRECTIVE);
    expect(outOfRange.hreflangAlternates).toEqual([]);

    expect(resolveFilteredHubRobots(false)).toBe(DEFAULT_INDEX_ROBOTS);
    expect(resolveFilteredHubRobots(true)).toBe(NOINDEX_FOLLOW_DIRECTIVE);
  });

  it('serves robots.txt allowing exact public portal landings on www while stripping sitemap and adding X-Robots-Tag on pages.dev', async () => {
    const prodRes = await getRobots({
      site: new URL(CANONICAL_PUBLIC_ORIGIN),
      url: new URL('https://www.autamedica.com/robots.txt'),
    } as Parameters<typeof getRobots>[0]);
    const prodText = await prodRes.text();
    expect(prodText).toContain('Allow: /patients$');
    expect(prodText).toContain('Allow: /doctors$');
    expect(prodText).toContain('Allow: /companies$');
    expect(prodText).toContain('Disallow: /patients/');
    expect(prodText).toContain('Disallow: /doctors/');
    expect(prodText).toContain('Disallow: /companies/');
    expect(prodText).toContain('Sitemap: https://www.autamedica.com/sitemap.xml');
    expect(prodText).toContain('Sitemap: https://www.autamedica.com/sitemaps/index.xml');
    expect(prodRes.headers.get('X-Robots-Tag')).toBeNull();

    const previewRes = await getRobots({
      site: new URL(CANONICAL_PUBLIC_ORIGIN),
      url: new URL('https://2b81e6df.autamedica-web.pages.dev/robots.txt'),
    } as Parameters<typeof getRobots>[0]);
    const previewText = await previewRes.text();
    expect(previewText).toContain('Allow: /');
    expect(previewText).not.toContain('Sitemap:');
    expect(previewRes.headers.get('X-Robots-Tag')).toBe(NOINDEX_DIRECTIVE);
  });

  it('eliminates fake 2026-02-22 lastmod dates, includes /brasileiro-na-argentina, and exposes section sitemaps and sitemap index', async () => {
    expect(ROUTES.some((route) => route.path === '/brasileiro-na-argentina')).toBe(true);
    expect(ROUTES.every((route) => !route.lastmod.startsWith('2026-02-22'))).toBe(true);
    expect(ROUTES.every((route) => !Number.isNaN(Date.parse(route.lastmod)))).toBe(true);

    const mockLastmod = '2026-12-28T12:00:00.000Z';
    const entriesSpy = vi
      .spyOn(vademecumPublic, 'fetchPublicVademecumSitemapEntries')
      .mockResolvedValue({
        interactions: [{ slug: 'etanol-y-metoprolol', lastmod: mockLastmod }],
        doctors: [
          {
            id: '11111111-1111-4111-8111-111111111111',
            care_country: 'AR',
            first_name: 'Ana',
            last_name: 'Gomez',
            lastmod: mockLastmod,
          },
        ],
      });
    const hubsSpy = vi.spyOn(vademecumHubs, 'fetchIngredientHubs').mockResolvedValue([
      {
        id: 'DRG-ETANOL',
        name: 'Etanol',
        isTrigger: true,
        href: '/vademecum/principios-activos/etanol',
        lastmod: mockLastmod,
        interactionIds: new Set(['INT-CH27-ETANOL-METOPROLOL']),
      },
    ]);

    try {
      const site = new URL(CANONICAL_PUBLIC_ORIGIN);
      const mainRes = await getSitemap({ site, locals: {} } as Parameters<typeof getSitemap>[0]);
      const mainXml = await mainRes.text();
      expect(mainXml).not.toContain('2026-02-22');
      expect(mainXml).toContain('<loc>https://www.autamedica.com/brasileiro-na-argentina</loc>');
      expect(mainXml).not.toContain('/showcase');
      expect(mainXml).not.toContain('/design-system');

      const indexRes = await getSitemapIndex({
        site,
        locals: {},
      } as Parameters<typeof getSitemapIndex>[0]);
      const indexXml = await indexRes.text();
      expect(indexXml).toContain('<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
      expect(indexXml).toContain('<loc>https://www.autamedica.com/sitemaps/pages.xml</loc>');
      expect(indexXml).toContain('<loc>https://www.autamedica.com/sitemaps/blog.xml</loc>');
      expect(indexXml).toContain('<loc>https://www.autamedica.com/sitemaps/vademecum.xml</loc>');
      expect(indexXml).toContain('<loc>https://www.autamedica.com/sitemaps/medicos.xml</loc>');
      expect(indexXml).not.toContain('2026-02-22');

      const pagesRes = await getSectionSitemap({
        params: { section: 'pages' },
        site,
        locals: {},
      } as unknown as Parameters<typeof getSectionSitemap>[0]);
      const pagesXml = await pagesRes.text();
      expect(pagesXml).toContain('<loc>https://www.autamedica.com/brasileiro-na-argentina</loc>');
      expect(pagesXml).not.toContain('<loc>https://www.autamedica.com/blog</loc>');

      const blogRes = await getSectionSitemap({
        params: { section: 'blog' },
        site,
        locals: {},
      } as unknown as Parameters<typeof getSectionSitemap>[0]);
      const blogXml = await blogRes.text();
      expect(blogXml).toContain('<loc>https://www.autamedica.com/blog</loc>');
      expect(blogXml).not.toContain('<loc>https://www.autamedica.com/patients</loc>');

      const vdmRes = await getSectionSitemap({
        params: { section: 'vademecum' },
        site,
        locals: {},
      } as unknown as Parameters<typeof getSectionSitemap>[0]);
      const vdmXml = await vdmRes.text();
      expect(vdmXml).toContain('<loc>https://www.autamedica.com/vademecum</loc>');
      expect(vdmXml).toContain('<loc>https://www.autamedica.com/vademecum/principios-activos/etanol</loc>');
      expect(vdmXml).toContain('<loc>https://www.autamedica.com/br/vademecum/interacoes/etanol-e-metoprolol</loc>');

      const medicosRes = await getSectionSitemap({
        params: { section: 'medicos' },
        site,
        locals: {},
      } as unknown as Parameters<typeof getSectionSitemap>[0]);
      const medicosXml = await medicosRes.text();
      expect(medicosXml).toContain('<loc>https://www.autamedica.com/ar/medicos/ana-gomez</loc>');
      expect(medicosXml).not.toContain('11111111-1111-4111-8111-111111111111');

      const invalidRes = await getSectionSitemap({
        params: { section: 'unknown' },
        site,
        locals: {},
      } as unknown as Parameters<typeof getSectionSitemap>[0]);
      expect(invalidRes.status).toBe(404);
    } finally {
      entriesSpy.mockRestore();
      hubsSpy.mockRestore();
    }
  });

  it('builds valid sitemapindex XML and enforces real head/header contracts across showcase, design-system, brasileiro-na-argentina, and public assets', () => {
    const xml = buildSitemapIndexXmlDocument(new URL(CANONICAL_PUBLIC_ORIGIN), [
      { path: '/sitemaps/pages.xml', lastmod: '2026-12-23T14:43:54.000Z' },
    ]);
    expect(xml).toContain('<loc>https://www.autamedica.com/sitemaps/pages.xml</loc>');
    expect(xml).toContain('<lastmod>2026-12-23T14:43:54.000Z</lastmod>');

    expect(existsSync(path.join(webRoot, 'public/robots.txt'))).toBe(false);

    const headersFile = readFileSync(path.join(webRoot, 'public/_headers'), 'utf8');
    expect(headersFile).toContain('/showcase\n  X-Robots-Tag: noindex, nofollow, noarchive');
    expect(headersFile).toContain('/design-system\n  X-Robots-Tag: noindex, nofollow, noarchive');

    const showcase = readFileSync(path.join(webSrc, 'pages/showcase.astro'), 'utf8');
    expect(showcase).toContain("Astro.response.headers.set('X-Robots-Tag', NOINDEX_DIRECTIVE)");
    expect(showcase).toContain('<meta name="robots" content={NOINDEX_DIRECTIVE} />');
    expect(showcase).toContain('<link rel="canonical" href={`${CANONICAL_PUBLIC_ORIGIN}/showcase`} />');

    const designSystem = readFileSync(path.join(webSrc, 'pages/design-system.astro'), 'utf8');
    expect(designSystem).toContain('<meta name="robots" content={NOINDEX_DIRECTIVE} />');
    expect(designSystem).toContain('<link rel="canonical" href={`${CANONICAL_PUBLIC_ORIGIN}/design-system`} />');

    const brArPage = readFileSync(path.join(webSrc, 'pages/brasileiro-na-argentina.astro'), 'utf8');
    expect(brArPage).toContain('localeOverride="pt"');

    const seoMeta = readFileSync(path.join(webSrc, 'components/seo/SeoMeta.astro'), 'utf8');
    expect(seoMeta).toContain('resolveCanonicalUrl(Astro.url, canonical, siteUrl)');
    expect(seoMeta).toContain('shouldForceNoindex(Astro.url.hostname, Astro.url.pathname)');
    expect(seoMeta).toContain('<link rel="prev" href={validPrevUrl} />');
    expect(seoMeta).toContain('<link rel="next" href={validNextUrl} />');
  });
});
