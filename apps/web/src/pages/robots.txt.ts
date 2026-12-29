import type { APIRoute } from 'astro';
import {
  CANONICAL_PUBLIC_ORIGIN,
  NOINDEX_DIRECTIVE,
  isPagesDevHostname,
} from '@/lib/seo-indexation';

export const prerender = false;

export const GET: APIRoute = ({ site, url }) => {
  const siteUrl = site ?? new URL(CANONICAL_PUBLIC_ORIGIN);
  const baseUrl = siteUrl.toString().replace(/\/$/, '');
  const isPreviewHost = url ? isPagesDevHostname(url.hostname) : false;

  // Keep crawling allowed on *.pages.dev so search engines can observe
  // X-Robots-Tag + meta noindex + canonical host and drop preview URLs,
  // while omitting Sitemap directives from preview hosts.
  const lines = isPreviewHost
    ? [
        'User-agent: *',
        'Allow: /',
        'Disallow: /auth/',
        'Disallow: /admin/',
        'Disallow: /api/',
        'Disallow: /patients/',
        'Disallow: /doctors/',
        'Disallow: /companies/',
      ]
    : [
        'User-agent: *',
        'Allow: /',
        'Allow: /patients$',
        'Allow: /doctors$',
        'Allow: /companies$',
        'Disallow: /auth/',
        'Disallow: /admin/',
        'Disallow: /api/',
        'Disallow: /patients/',
        'Disallow: /doctors/',
        'Disallow: /companies/',
        '',
        `Sitemap: ${baseUrl}/sitemap.xml`,
        `Sitemap: ${baseUrl}/sitemaps/index.xml`,
      ];

  const headers: Record<string, string> = {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'public, max-age=3600',
    Vary: 'Host',
  };

  if (isPreviewHost) {
    headers['X-Robots-Tag'] = NOINDEX_DIRECTIVE;
  }

  return new Response(lines.join('\n'), { headers });
};
