import type { APIRoute } from 'astro';
import {
  CANONICAL_PUBLIC_ORIGIN,
  buildSitemapIndexXmlDocument,
} from '@/lib/seo-indexation';
import { fetchChapterHubs, fetchIngredientHubs } from '@/lib/vademecum-hubs';
import { fetchPublicVademecumSitemapEntries } from '@/lib/vademecum-public';
import {
  SITEMAP_SECTIONS,
  getStaticSectionLastmod,
  resolveLatestLastmod,
} from '../sitemap.xml';

export const prerender = false;

export const GET: APIRoute = async ({ site, locals }) => {
  const siteUrl = site ?? new URL(CANONICAL_PUBLIC_ORIGIN);
  const env = locals?.runtime?.env;
  const [dynamicEntries, hubs] = await Promise.all([
    fetchPublicVademecumSitemapEntries(env),
    fetchIngredientHubs(env),
  ]);
  const chapterHubs = await fetchChapterHubs(env);

  const vademecumStaticLastmod = getStaticSectionLastmod('vademecum');
  const vademecumLastmod = resolveLatestLastmod(
    [
      { lastmod: vademecumStaticLastmod },
      ...(chapterHubs ?? []),
      ...(hubs ?? []),
      ...dynamicEntries.interactions,
    ],
    vademecumStaticLastmod,
  );
  const doctorsLastmod = dynamicEntries.doctors.length > 0
    ? resolveLatestLastmod(dynamicEntries.doctors, vademecumStaticLastmod)
    : undefined;

  const sectionLastmods: Record<(typeof SITEMAP_SECTIONS)[number], string | undefined> = {
    pages: getStaticSectionLastmod('pages'),
    blog: getStaticSectionLastmod('blog'),
    vademecum: vademecumLastmod,
    medicos: doctorsLastmod,
  };

  const xml = buildSitemapIndexXmlDocument(
    siteUrl,
    SITEMAP_SECTIONS.map((section) => ({
      path: `/sitemaps/${section}.xml`,
      lastmod: sectionLastmods[section],
    })),
  );

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': hubs && chapterHubs ? 'public, max-age=900, s-maxage=1800, stale-while-revalidate=3600' : 'no-store',
    },
  });
};
