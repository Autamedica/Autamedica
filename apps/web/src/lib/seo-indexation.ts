export interface SeoHreflangAlternate {
  lang: string;
  href: string;
}

function escapeXmlValue(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export const CANONICAL_PUBLIC_ORIGIN = 'https://www.autamedica.com';
export const NOINDEX_DIRECTIVE = 'noindex, nofollow, noarchive';
export const NOINDEX_FOLLOW_DIRECTIVE = 'noindex, follow';
export const DEFAULT_INDEX_ROBOTS =
  'index, follow, max-video-preview:-1, max-image-preview:large, max-snippet:-1';

export function resolveFilteredHubRobots(hasActiveFilters: boolean): string {
  return hasActiveFilters ? NOINDEX_FOLLOW_DIRECTIVE : DEFAULT_INDEX_ROBOTS;
}

const CANONICAL_PORTAL_HOSTS = new Set([
  'doctor.autamedica.com',
  'doctors.autamedica.com',
  'paciente.autamedica.com',
  'patients.autamedica.com',
  'empresa.autamedica.com',
  'companies.autamedica.com',
  'farmacia.autamedica.com',
  'pharmacy.autamedica.com',
]);

const NOINDEX_SHOWCASE_PREFIXES = ['/showcase', '/design-system'] as const;

export function normalizeSeoPathname(pathname: string): string {
  const lowered = pathname.toLowerCase();
  if (lowered.length > 1 && lowered.endsWith('/')) {
    return lowered.slice(0, -1);
  }
  return lowered || '/';
}

export function isPagesDevHostname(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase();
  return normalized === 'pages.dev' || normalized.endsWith('.pages.dev');
}

export function isNoindexShowcasePath(pathname: string): boolean {
  const normalized = normalizeSeoPathname(pathname);
  return NOINDEX_SHOWCASE_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`),
  );
}

export function shouldForceNoindex(hostname: string, pathname: string): boolean {
  return isPagesDevHostname(hostname) || isNoindexShowcasePath(pathname);
}

export function isCanonicalPortalHostname(hostname: string): boolean {
  return CANONICAL_PORTAL_HOSTS.has(hostname.trim().toLowerCase());
}

export function resolveCanonicalBaseUrl(requestUrl: URL, siteUrl?: URL): URL {
  const publicSite = siteUrl ?? new URL(CANONICAL_PUBLIC_ORIGIN);
  if (isPagesDevHostname(requestUrl.hostname)) {
    return publicSite;
  }
  if (isCanonicalPortalHostname(requestUrl.hostname)) {
    return new URL(requestUrl.origin);
  }
  return publicSite;
}

export function resolveCanonicalUrl(
  requestUrl: URL,
  canonical?: string,
  siteUrl?: URL,
): string {
  const publicSite = siteUrl ?? new URL(CANONICAL_PUBLIC_ORIGIN);
  const canonicalBase = resolveCanonicalBaseUrl(requestUrl, publicSite);
  const resolved = canonical
    ? new URL(canonical, canonicalBase)
    : new URL(requestUrl.pathname, canonicalBase);

  const resolvedHost = resolved.hostname.toLowerCase();
  if (isPagesDevHostname(resolvedHost) || resolvedHost === 'autamedica.com') {
    resolved.protocol = publicSite.protocol;
    resolved.hostname = publicSite.hostname;
    resolved.port = publicSite.port;
  }

  return resolved.toString();
}

export function buildCanonicalHostLinkHeader(
  requestUrl: URL,
  siteUrl?: URL,
): string {
  const canonicalHref = resolveCanonicalUrl(requestUrl, undefined, siteUrl);
  return `<${canonicalHref}>; rel="canonical"`;
}

export interface VademecumIndexSeoInput {
  page: number;
  totalPages: number;
  hasResult: boolean;
  hasActiveFilters: boolean;
  baseAlternates: readonly SeoHreflangAlternate[];
  siteOrigin?: string;
}

export interface VademecumIndexSeoResult {
  canonicalUrl: string;
  title: string;
  description: string;
  robots: string;
  hreflangAlternates: SeoHreflangAlternate[];
  prevUrl?: string;
  nextUrl?: string;
  collectionName: string;
}

export function resolveVademecumIndexSeo({
  page,
  totalPages,
  hasResult,
  hasActiveFilters,
  baseAlternates,
  siteOrigin = CANONICAL_PUBLIC_ORIGIN,
}: VademecumIndexSeoInput): VademecumIndexSeoResult {
  const safePage = Number.isFinite(page) && page >= 1 ? Math.floor(page) : 1;
  const safeTotalPages = Number.isFinite(totalPages) && totalPages >= 1 ? Math.floor(totalPages) : 1;
  const baseUrl = `${siteOrigin}/vademecum`;
  const baseTitle = 'Vademécum de Interacciones Medicamentosas | AutaMedica';
  const baseDescription =
    'Consultá interacciones medicamentosas publicadas (fármaco↔fármaco, familia terapéutica y disparadores como alcohol o jugo de toronja) con revisión abierta entre médicos verificados.';

  const isOutOfRange = hasResult && safePage > safeTotalPages;
  const isCleanPagination = !hasActiveFilters && !isOutOfRange && safePage > 1;

  if (hasActiveFilters || isOutOfRange) {
    const title = safePage > 1
      ? `Vademécum de Interacciones Medicamentosas — Página ${safePage} | AutaMedica`
      : baseTitle;
    return {
      canonicalUrl: baseUrl,
      title,
      description: baseDescription,
      robots: 'noindex, follow',
      hreflangAlternates: [],
      collectionName: safePage > 1
        ? `Vademécum clínico de interacciones medicamentosas — Página ${safePage} | AutaMedica`
        : 'Vademécum clínico de interacciones medicamentosas | AutaMedica',
    };
  }

  if (isCleanPagination) {
    const pageSuffix = hasResult ? `Página ${safePage} de ${safeTotalPages}` : `Página ${safePage}`;
    const prevUrl = safePage === 2 ? baseUrl : `${baseUrl}?pagina=${safePage - 1}`;
    const nextUrl = hasResult && safePage < safeTotalPages
      ? `${baseUrl}?pagina=${safePage + 1}`
      : undefined;

    return {
      canonicalUrl: `${baseUrl}?pagina=${safePage}`,
      title: `Vademécum de Interacciones Medicamentosas — ${pageSuffix} | AutaMedica`,
      description: `${pageSuffix} del vademécum público de interacciones medicamentosas revisadas entre médicos verificados (Goodman & Gilman 14ª ed.).`,
      robots: DEFAULT_INDEX_ROBOTS,
      hreflangAlternates: [],
      prevUrl,
      nextUrl,
      collectionName: `Vademécum clínico de interacciones medicamentosas — ${pageSuffix} | AutaMedica`,
    };
  }

  return {
    canonicalUrl: baseUrl,
    title: baseTitle,
    description: baseDescription,
    robots: DEFAULT_INDEX_ROBOTS,
    hreflangAlternates: [...baseAlternates],
    nextUrl: hasResult && safeTotalPages > 1 ? `${baseUrl}?pagina=2` : undefined,
    collectionName: 'Vademécum clínico de interacciones medicamentosas | AutaMedica',
  };
}

export interface SitemapIndexEntry {
  path: string;
  lastmod?: string;
}

export function buildSitemapIndexXmlDocument(
  base: URL,
  entries: readonly SitemapIndexEntry[],
): string {
  const baseUrl = base.toString().replace(/\/$/, '');
  const sitemaps = entries.map(({ path, lastmod }) => {
    const loc = `${baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
    const parsed = lastmod ? new Date(lastmod) : null;
    const validLastmod = parsed && !Number.isNaN(parsed.getTime()) ? parsed.toISOString() : null;
    return [
      '  <sitemap>',
      `    <loc>${escapeXmlValue(loc)}</loc>`,
      ...(validLastmod ? [`    <lastmod>${escapeXmlValue(validLastmod)}</lastmod>`] : []),
      '  </sitemap>',
    ].join('\n');
  }).join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    sitemaps,
    '</sitemapindex>',
  ].join('\n');
}
