import type { APIRoute } from 'astro';
import { CANONICAL_PUBLIC_ORIGIN } from '@/lib/seo-indexation';
import { buildSitemapXmlDocument } from '@/lib/vademecum-pt-br';
import {
  buildSectionSitemapEntries,
  isSitemapSection,
  resolveLatestLastmod,
} from '../sitemap.xml';

export const prerender = false;

export const GET: APIRoute = async ({ params, site, locals }) => {
  const section = String(params.section ?? '').trim().toLowerCase();
  if (!isSitemapSection(section)) {
    return new Response('Not Found', {
      status: 404,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }

  const siteUrl = site ?? new URL(CANONICAL_PUBLIC_ORIGIN);
  const { entries, cacheable } = await buildSectionSitemapEntries(
    section,
    locals?.runtime?.env,
  );
  const fallbackLastmod = resolveLatestLastmod(entries);

  return new Response(buildSitemapXmlDocument(siteUrl, entries, fallbackLastmod), {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': cacheable
        ? 'public, max-age=900, s-maxage=1800, stale-while-revalidate=3600'
        : 'no-store',
    },
  });
};
