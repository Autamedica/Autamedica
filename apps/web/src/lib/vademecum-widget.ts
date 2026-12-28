import {
  PUBLIC_VADEMECUM_API_BASE_PATH,
  PUBLIC_VADEMECUM_CORPUS_SNAPSHOT,
  PUBLIC_VADEMECUM_LICENSE,
  SITE_ORIGIN,
  buildInteractionHref,
  type PublicInteractionSeverity,
  type PublicVademecumCoverage,
} from '@/lib/vademecum-public';

export type WidgetLocale = 'es' | 'pt';
export type WidgetEmbedMode = 'script' | 'iframe';

export const WIDGET_VERSION = '1.0.0';
export const WIDGET_EMBED_PAGE_PATH = '/vademecum/embeber';
export const WIDGET_IFRAME_PATH = '/vademecum/widget';
export const WIDGET_SCRIPT_PATH = '/vademecum/widget.js';
export const WIDGET_LOGO_PATH = '/logo_bioceramic.jpg';
export const WIDGET_RESIZE_MESSAGE_TYPE = 'autamedica:vademecum-widget:resize';

export const WIDGET_DEFAULT_LIMIT = 8;
export const WIDGET_MIN_LIMIT = 3;
export const WIDGET_MAX_LIMIT = 15;
export const WIDGET_MAX_QUERY_LENGTH = 100;
export const WIDGET_DEFAULT_HEIGHT = 560;
export const WIDGET_MIN_HEIGHT = 320;
export const WIDGET_MAX_HEIGHT = 1400;

export const WIDGET_IFRAME_SANDBOX =
  'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms';

export const WIDGET_IFRAME_CACHE_CONTROL =
  'public, max-age=300, s-maxage=900, stale-while-revalidate=3600';

export const WIDGET_SCRIPT_CACHE_CONTROL =
  'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400';

export const WIDGET_QUICK_EXAMPLES: readonly string[] = [
  'Ibuprofeno',
  'Warfarina',
  'Etanol',
  'Metoprolol',
] as const;

const VALID_SEVERITIES = new Set<string>([
  'contraindicated',
  'major_action_required',
  'moderate_monitor',
  'minor',
]);

const VALID_TARGET_TYPES = new Set<string>(['drug', 'family']);

export interface WidgetQueryParams {
  locale: WidgetLocale;
  search: string;
  severity: PublicInteractionSeverity | '';
  targetType: 'drug' | 'family' | '';
  limit: number;
  sourceHost: string;
  widgetId: string;
}

export interface WidgetCopy {
  htmlLang: 'es-AR' | 'pt-BR';
  pageTitle: string;
  brandSubtitle: string;
  publishedBadge: (count: number) => string;
  publishedFallbackBadge: string;
  searchLabel: string;
  searchPlaceholder: string;
  severityLabel: string;
  allSeverities: string;
  searchButton: string;
  clearButton: string;
  quickExamplesLabel: string;
  privacyBadge: string;
  loadingText: string;
  resultsCount: (shown: number, total: number) => string;
  emptyTitle: string;
  emptyHint: string;
  rateLimitError: string;
  unavailableError: string;
  networkError: string;
  consequenceLabel: string;
  actionLabel: string;
  ingredientAttributionLabel: string;
  viewFullSheetLabel: string;
  validationsLabel: (count: number) => string;
  openReviewLabel: string;
  disagreementLabel: (count: number) => string;
  curatedLanguageNote: string | null;
  disclaimerPrefix: string;
  disclaimerBody: string;
  poweredByLabel: string;
  openDataLabel: string;
  embedCtaLabel: string;
  severityLabels: Record<PublicInteractionSeverity, { label: string; shortLabel: string }>;
  kindLabels: {
    trigger: string;
    family: string;
    drug: string;
  };
}

const ES_COPY: WidgetCopy = {
  htmlLang: 'es-AR',
  pageTitle: 'Verificador de interacciones medicamentosas | AutaMedica',
  brandSubtitle: 'Verificador de interacciones',
  publishedBadge: (count: number) => `${count} publicadas`,
  publishedFallbackBadge: 'Catálogo publicado',
  searchLabel: 'Buscar fármaco, principio activo, familia o disparador',
  searchPlaceholder: 'Ej.: ibuprofeno, warfarina, etanol, AINEs...',
  severityLabel: 'Severidad clínica',
  allSeverities: 'Todas las severidades',
  searchButton: 'Consultar',
  clearButton: 'Limpiar',
  quickExamplesLabel: 'Consultas rápidas:',
  privacyBadge: 'Solo interacciones publicadas · Sin datos de pacientes · Sin cookies',
  loadingText: 'Consultando interacciones publicadas...',
  resultsCount: (shown: number, total: number) =>
    `Mostrando ${shown} de ${total} interacciones publicadas.`,
  emptyTitle: 'No encontramos interacciones publicadas con ese criterio.',
  emptyHint: 'Probá con un principio activo (ej. ibuprofeno, warfarina, metoprolol) o limpiá el filtro de severidad.',
  rateLimitError: 'Se alcanzó el límite temporal de consultas (60/min). Esperá un momento antes de reintentar.',
  unavailableError: 'El catálogo público de interacciones no está disponible temporalmente. Reintentá en unos minutos.',
  networkError: 'No pudimos completar la consulta en este momento. Verificá tu conexión e intentá nuevamente.',
  consequenceLabel: 'Consecuencia clínica',
  actionLabel: 'Conducta recomendada',
  ingredientAttributionLabel: 'Principios:',
  viewFullSheetLabel: 'Ver ficha completa →',
  validationsLabel: (count: number) =>
    `Validada por ${count} ${count === 1 ? 'médico' : 'médicos'}`,
  openReviewLabel: 'Abierta a revisión entre pares',
  disagreementLabel: (count: number) => `${count} con desacuerdo`,
  curatedLanguageNote: null,
  disclaimerPrefix: 'Referencia farmacológica:',
  disclaimerBody:
    'fuente Goodman & Gilman (14ª ed.) y revisión abierta entre médicos verificados. No reemplaza la evaluación médica individual.',
  poweredByLabel: 'Vademécum Clínico AutaMedica',
  openDataLabel: 'Datos abiertos (CC BY 4.0)',
  embedCtaLabel: 'Embebé este checker gratis',
  severityLabels: {
    contraindicated: { label: 'Interacción contraindicada', shortLabel: 'Contraindicada' },
    major_action_required: { label: 'Mayor · requiere acción', shortLabel: 'Mayor' },
    moderate_monitor: { label: 'Moderada · monitorear', shortLabel: 'Moderada' },
    minor: { label: 'Menor · seguimiento', shortLabel: 'Menor' },
  },
  kindLabels: {
    trigger: 'Alimento / Sustancia ↔ Fármaco',
    family: 'Fármaco ↔ Familia terapéutica',
    drug: 'Fármaco ↔ Fármaco',
  },
};

const PT_COPY: WidgetCopy = {
  htmlLang: 'pt-BR',
  pageTitle: 'Verificador de interações medicamentosas | AutaMedica',
  brandSubtitle: 'Verificador de interações',
  publishedBadge: (count: number) => `${count} publicadas`,
  publishedFallbackBadge: 'Catálogo publicado',
  searchLabel: 'Buscar fármaco, princípio ativo, classe ou substância',
  searchPlaceholder: 'Ex.: ibuprofeno, warfarina, etanol, AINEs...',
  severityLabel: 'Gravidade clínica',
  allSeverities: 'Todas as gravidades',
  searchButton: 'Consultar',
  clearButton: 'Limpar',
  quickExamplesLabel: 'Consultas rápidas:',
  privacyBadge: 'Apenas interações publicadas · Sem dados de pacientes · Sem cookies',
  loadingText: 'Consultando interações publicadas...',
  resultsCount: (shown: number, total: number) =>
    `Exibindo ${shown} de ${total} interações publicadas.`,
  emptyTitle: 'Não encontramos interações publicadas para esse filtro.',
  emptyHint: 'Tente buscar por um princípio ativo (ex.: ibuprofeno, warfarina, metoprolol) ou limpe o filtro de gravidade.',
  rateLimitError: 'Limite temporário de consultas atingido (60/min). Aguarde um instante e tente novamente.',
  unavailableError: 'O catálogo público de interações está temporariamente indisponível. Tente novamente em alguns minutos.',
  networkError: 'Não foi possível concluir a consulta agora. Verifique sua conexão e tente novamente.',
  consequenceLabel: 'Consequência clínica',
  actionLabel: 'Conduta recomendada',
  ingredientAttributionLabel: 'Princípios:',
  viewFullSheetLabel: 'Ver ficha completa →',
  validationsLabel: (count: number) =>
    `Validada por ${count} ${count === 1 ? 'médico' : 'médicos'}`,
  openReviewLabel: 'Aberta à revisão por pares',
  disagreementLabel: (count: number) => `${count} com divergência`,
  curatedLanguageNote:
    'Interface em português. As fichas clínicas curadas atualmente estão publicadas em espanhol (Goodman & Gilman 14ª ed.).',
  disclaimerPrefix: 'Referência farmacológica:',
  disclaimerBody:
    'fonte Goodman & Gilman (14ª ed.) e revisão aberta entre médicos verificados. Não substitui avaliação clínica individual.',
  poweredByLabel: 'Vademecum Clínico AutaMedica',
  openDataLabel: 'Dados abertos (CC BY 4.0)',
  embedCtaLabel: 'Incorpore este verificador grátis',
  severityLabels: {
    contraindicated: { label: 'Interação contraindicada', shortLabel: 'Contraindicada' },
    major_action_required: { label: 'Maior · requer ação', shortLabel: 'Maior' },
    moderate_monitor: { label: 'Moderada · monitorar', shortLabel: 'Moderada' },
    minor: { label: 'Menor · acompanhamento', shortLabel: 'Menor' },
  },
  kindLabels: {
    trigger: 'Alimento / Substância ↔ Fármaco',
    family: 'Fármaco ↔ Família terapêutica',
    drug: 'Fármaco ↔ Fármaco',
  },
};

export function normalizeWidgetLocale(raw: string | null | undefined): WidgetLocale {
  const value = (raw ?? '').trim().toLowerCase();
  if (value === 'pt' || value === 'pt-br' || value === 'pt_br' || value.startsWith('pt-')) {
    return 'pt';
  }
  return 'es';
}

export function getWidgetCopy(locale: WidgetLocale): WidgetCopy {
  return locale === 'pt' ? PT_COPY : ES_COPY;
}

/**
 * Extracts only a sanitized ASCII hostname (zero path, query, credentials, port, or IP literals)
 * for non-invasive install-origin measurement.
 */
export function normalizeEmbedOriginHost(raw: string | null | undefined): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return 'direct';

  let candidate = trimmed;
  if (/^https?:\/\//i.test(candidate)) {
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return 'direct';
      candidate = parsed.hostname;
    } catch {
      return 'direct';
    }
  } else {
    candidate = candidate.split(/[/?#@\s]/)[0] ?? '';
    candidate = candidate.replace(/:\d+$/, '');
  }

  const host = candidate.toLowerCase().replace(/^www\./, '').slice(0, 120);
  if (!host) return 'direct';

  if (host === 'localhost' || host === '127.0.0.1' || host === '::1') {
    return 'localhost';
  }

  // Reject raw IPv4/IPv6 addresses so we never store client/host IPs.
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(':')) {
    return 'direct';
  }

  // Accept valid hostnames (domain.tld) or short institutional slugs (a-z0-9-).
  if (/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/.test(host)) {
    return host;
  }

  return 'direct';
}

/**
 * Resolves install-origin host prioritizing browser-verified Referer header over optional
 * `source` query param (never reads cookies, user-agent, IP, or full paths).
 */
export function resolveWidgetEmbedHost(
  refererHeader: string | null | undefined,
  explicitSource: string | null | undefined,
): string {
  const fromReferer = normalizeEmbedOriginHost(refererHeader);
  if (fromReferer !== 'direct') return fromReferer;
  return normalizeEmbedOriginHost(explicitSource);
}

/**
 * Converts a normalized host into a `utm_content` token compatible with AutaMedica's
 * `GrowthAttribution.astro` safeUtm regex (`/^[a-z0-9][a-z0-9_-]{0,63}$/i`).
 */
export function toSafeWidgetUtmContent(embedHost: string | null | undefined): string {
  const host = normalizeEmbedOriginHost(embedHost);
  const normalized = host
    .replaceAll('.', '_')
    .replace(/[^a-z0-9_-]/gi, '')
    .replace(/^[^a-z0-9]+/i, '')
    .slice(0, 64);
  return normalized || 'direct';
}

export function sanitizeWidgetId(raw: string | null | undefined): string {
  const value = (raw ?? '').trim();
  if (/^[a-zA-Z0-9_-]{1,48}$/.test(value)) {
    return value;
  }
  return '';
}

export function parseWidgetQueryParams(
  searchParams: URLSearchParams,
  options: {
    refererHeader?: string | null;
    acceptLanguageHeader?: string | null;
  } = {},
): WidgetQueryParams {
  const rawLang = searchParams.get('lang');
  const locale: WidgetLocale = rawLang
    ? normalizeWidgetLocale(rawLang)
    : (options.acceptLanguageHeader?.toLowerCase().includes('pt') ? 'pt' : 'es');

  const search = (searchParams.get('q') ?? '').trim().slice(0, WIDGET_MAX_QUERY_LENGTH);

  const rawSeverity = (searchParams.get('severity') ?? '').trim();
  const severity: PublicInteractionSeverity | '' = VALID_SEVERITIES.has(rawSeverity)
    ? (rawSeverity as PublicInteractionSeverity)
    : '';

  const rawTargetType = (searchParams.get('target_type') ?? '').trim();
  const targetType: 'drug' | 'family' | '' = VALID_TARGET_TYPES.has(rawTargetType)
    ? (rawTargetType as 'drug' | 'family')
    : '';

  const rawLimit = Number.parseInt((searchParams.get('limit') ?? '').trim(), 10);
  const limit = Number.isInteger(rawLimit)
    ? Math.min(WIDGET_MAX_LIMIT, Math.max(WIDGET_MIN_LIMIT, rawLimit))
    : WIDGET_DEFAULT_LIMIT;

  const sourceHost = resolveWidgetEmbedHost(
    options.refererHeader,
    searchParams.get('source'),
  );

  const widgetId = sanitizeWidgetId(searchParams.get('wid'));

  return {
    locale,
    search,
    severity,
    targetType,
    limit,
    sourceHost,
    widgetId,
  };
}

export function buildWidgetAttributionUrl(
  targetPath: string,
  options: {
    embedHost?: string | null;
    extraParams?: Record<string, string | null | undefined>;
  } = {},
): string {
  const safePath = targetPath.startsWith('/') ? targetPath : `/${targetPath}`;
  const url = new URL(safePath, SITE_ORIGIN);
  if (options.extraParams) {
    for (const [key, value] of Object.entries(options.extraParams)) {
      if (typeof value === 'string' && value.trim()) {
        url.searchParams.set(key, value.trim());
      }
    }
  }
  url.searchParams.set('utm_source', 'vademecum_widget');
  url.searchParams.set('utm_medium', 'embed');
  url.searchParams.set('utm_campaign', 'interactions_checker');
  url.searchParams.set('utm_content', toSafeWidgetUtmContent(options.embedHost));
  return url.toString();
}

export function buildWidgetInteractionUrl(slug: string, embedHost?: string | null): string {
  return buildWidgetAttributionUrl(buildInteractionHref(slug), { embedHost });
}

export function buildWidgetIngredientUrl(
  ingredientName: string,
  options: {
    targetType?: 'drug' | 'family';
    embedHost?: string | null;
  } = {},
): string {
  return buildWidgetAttributionUrl('/vademecum', {
    embedHost: options.embedHost,
    extraParams: {
      q: ingredientName.trim().slice(0, WIDGET_MAX_QUERY_LENGTH),
      tipo: options.targetType === 'family' ? 'family' : null,
    },
  });
}

export function escapeHtmlAttribute(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

export interface WidgetSnippetConfig {
  locale?: WidgetLocale;
  source?: string;
  query?: string;
  severity?: PublicInteractionSeverity | '';
  limit?: number;
  height?: number;
}

export function buildWidgetIframeUrl(
  config: WidgetSnippetConfig = {},
  origin: string = SITE_ORIGIN,
): string {
  const locale = normalizeWidgetLocale(config.locale);
  const url = new URL(WIDGET_IFRAME_PATH, origin);
  url.searchParams.set('lang', locale);

  const safeQuery = (config.query ?? '').trim().slice(0, WIDGET_MAX_QUERY_LENGTH);
  if (safeQuery) url.searchParams.set('q', safeQuery);

  if (config.severity && VALID_SEVERITIES.has(config.severity)) {
    url.searchParams.set('severity', config.severity);
  }

  const limit = Number.isInteger(config.limit)
    ? Math.min(WIDGET_MAX_LIMIT, Math.max(WIDGET_MIN_LIMIT, Number(config.limit)))
    : WIDGET_DEFAULT_LIMIT;
  if (limit !== WIDGET_DEFAULT_LIMIT) {
    url.searchParams.set('limit', String(limit));
  }

  const host = normalizeEmbedOriginHost(config.source);
  if (host !== 'direct') {
    url.searchParams.set('source', host);
  }

  return url.toString();
}

export function buildWidgetScriptSnippet(config: WidgetSnippetConfig = {}): string {
  const locale = normalizeWidgetLocale(config.locale);
  const attrs: string[] = [
    'data-autamedica-widget="interactions"',
    `data-lang="${locale}"`,
  ];

  const safeQuery = (config.query ?? '').trim().slice(0, WIDGET_MAX_QUERY_LENGTH);
  if (safeQuery) attrs.push(`data-query="${escapeHtmlAttribute(safeQuery)}"`);

  if (config.severity && VALID_SEVERITIES.has(config.severity)) {
    attrs.push(`data-severity="${config.severity}"`);
  }

  const limit = Number.isInteger(config.limit)
    ? Math.min(WIDGET_MAX_LIMIT, Math.max(WIDGET_MIN_LIMIT, Number(config.limit)))
    : WIDGET_DEFAULT_LIMIT;
  if (limit !== WIDGET_DEFAULT_LIMIT) {
    attrs.push(`data-limit="${limit}"`);
  }

  const host = normalizeEmbedOriginHost(config.source);
  if (host !== 'direct') {
    attrs.push(`data-source="${escapeHtmlAttribute(host)}"`);
  }

  const fallbackHref = buildWidgetAttributionUrl('/vademecum', {
    embedHost: host === 'direct' ? 'noscript' : host,
  });
  const fallbackLabel = locale === 'pt'
    ? 'Verificador de interações medicamentosas · AutaMedica'
    : 'Verificador de interacciones medicamentosas · AutaMedica';

  return [
    `<div ${attrs.join(' ')}></div>`,
    `<script src="${SITE_ORIGIN}${WIDGET_SCRIPT_PATH}" async defer></script>`,
    `<noscript><a href="${escapeHtmlAttribute(fallbackHref)}" target="_blank" rel="noopener noreferrer">${fallbackLabel}</a></noscript>`,
  ].join('\n');
}

export function buildWidgetIframeSnippet(config: WidgetSnippetConfig = {}): string {
  const locale = normalizeWidgetLocale(config.locale);
  const src = buildWidgetIframeUrl(config, SITE_ORIGIN);
  const height = Number.isInteger(config.height)
    ? Math.min(WIDGET_MAX_HEIGHT, Math.max(WIDGET_MIN_HEIGHT, Number(config.height)))
    : WIDGET_DEFAULT_HEIGHT;
  const title = locale === 'pt'
    ? 'Verificador de interações medicamentosas · AutaMedica'
    : 'Verificador de interacciones medicamentosas · AutaMedica';
  const host = normalizeEmbedOriginHost(config.source);
  const attributionHref = buildWidgetAttributionUrl('/vademecum', { embedHost: host });
  const attributionText = locale === 'pt'
    ? 'Fonte: Vademecum Clínico AutaMedica (interações publicadas)'
    : 'Fuente: Vademécum Clínico AutaMedica (interacciones publicadas)';

  return [
    `<iframe`,
    `  src="${escapeHtmlAttribute(src)}"`,
    `  title="${escapeHtmlAttribute(title)}"`,
    `  width="100%"`,
    `  height="${height}"`,
    `  loading="lazy"`,
    `  referrerpolicy="strict-origin-when-cross-origin"`,
    `  sandbox="${WIDGET_IFRAME_SANDBOX}"`,
    `  style="width:100%;max-width:760px;min-height:${WIDGET_MIN_HEIGHT}px;border:1px solid #bae6fd;border-radius:16px;background:#ffffff;display:block;"`,
    `></iframe>`,
    `<p style="margin:6px 0 0;font-family:system-ui,-apple-system,sans-serif;font-size:12px;color:#475569;">`,
    `  <a href="${escapeHtmlAttribute(attributionHref)}" target="_blank" rel="noopener noreferrer" style="color:#0369a1;font-weight:600;text-decoration:underline;">${attributionText}</a>`,
    `</p>`,
  ].join('\n');
}

export function buildWidgetLoaderScript(origin: string = SITE_ORIGIN): string {
  const safeOrigin = origin.replace(/\/$/, '');
  return `/* AutaMedica Drug Interactions Widget Loader v${WIDGET_VERSION} — Read-only, zero cookies, zero tracking */
(function () {
  'use strict';
  var WIDGET_ORIGIN = ${JSON.stringify(safeOrigin)};
  var WIDGET_PATH = ${JSON.stringify(WIDGET_IFRAME_PATH)};
  var MSG_TYPE = ${JSON.stringify(WIDGET_RESIZE_MESSAGE_TYPE)};
  var SANDBOX = ${JSON.stringify(WIDGET_IFRAME_SANDBOX)};
  var VALID_SEVERITIES = {
    contraindicated: true,
    major_action_required: true,
    moderate_monitor: true,
    minor: true
  };
  var iframesById = {};
  var listenerAttached = false;
  var counter = 0;

  function normalizeLang(raw) {
    var val = String(raw || '').trim().toLowerCase();
    return val === 'pt' || val === 'pt-br' || val === 'pt_br' || val.indexOf('pt-') === 0 ? 'pt' : 'es';
  }

  function sanitizeHost(raw) {
    var val = String(raw || '').trim().toLowerCase().replace(/^https?:\\/\\//, '').split(/[/?#@\\s]/)[0].replace(/:\\d+$/, '').replace(/^www\\./, '');
    if (!val || /^\\d{1,3}(?:\\.\\d{1,3}){3}$/.test(val) || val.indexOf(':') !== -1) return '';
    return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/.test(val) ? val.slice(0, 120) : '';
  }

  function clampInt(raw, min, max, fallback) {
    var n = parseInt(String(raw || ''), 10);
    if (!isFinite(n)) return fallback;
    if (n < min) return min;
    if (n > max) return max;
    return n;
  }

  function onMessage(event) {
    if (event.origin !== WIDGET_ORIGIN) return;
    var data = event.data;
    if (!data || typeof data !== 'object' || data.type !== MSG_TYPE) return;
    var widgetId = typeof data.widgetId === 'string' ? data.widgetId : '';
    var iframe = widgetId ? iframesById[widgetId] : null;
    if (!iframe || event.source !== iframe.contentWindow) return;
    var nextHeight = clampInt(data.height, ${WIDGET_MIN_HEIGHT}, ${WIDGET_MAX_HEIGHT}, 0);
    if (nextHeight > 0) {
      iframe.style.height = nextHeight + 'px';
    }
  }

  function mountContainer(container) {
    if (!container || container.getAttribute('data-autamedica-mounted') === '1') return;
    container.setAttribute('data-autamedica-mounted', '1');

    counter += 1;
    var widgetId = 'amw_' + counter + '_' + Math.random().toString(36).slice(2, 8);
    var lang = normalizeLang(container.getAttribute('data-lang'));
    var query = String(container.getAttribute('data-query') || '').trim().slice(0, ${WIDGET_MAX_QUERY_LENGTH});
    var severity = String(container.getAttribute('data-severity') || '').trim();
    var limit = clampInt(container.getAttribute('data-limit'), ${WIDGET_MIN_LIMIT}, ${WIDGET_MAX_LIMIT}, ${WIDGET_DEFAULT_LIMIT});
    var height = clampInt(container.getAttribute('data-height'), ${WIDGET_MIN_HEIGHT}, ${WIDGET_MAX_HEIGHT}, ${WIDGET_DEFAULT_HEIGHT});
    var declaredSource = sanitizeHost(container.getAttribute('data-source'));
    var hostSource = declaredSource || sanitizeHost(window.location && window.location.hostname);

    var params = ['lang=' + encodeURIComponent(lang), 'wid=' + encodeURIComponent(widgetId)];
    if (query) params.push('q=' + encodeURIComponent(query));
    if (VALID_SEVERITIES[severity]) params.push('severity=' + encodeURIComponent(severity));
    if (limit !== ${WIDGET_DEFAULT_LIMIT}) params.push('limit=' + encodeURIComponent(String(limit)));
    if (hostSource) params.push('source=' + encodeURIComponent(hostSource));

    var iframe = document.createElement('iframe');
    iframe.src = WIDGET_ORIGIN + WIDGET_PATH + '?' + params.join('&');
    iframe.title = lang === 'pt'
      ? 'Verificador de intera\\u00e7\\u00f5es medicamentosas \\u00b7 AutaMedica'
      : 'Verificador de interacciones medicamentosas \\u00b7 AutaMedica';
    iframe.width = '100%';
    iframe.height = String(height);
    iframe.loading = 'lazy';
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    iframe.setAttribute('sandbox', SANDBOX);
    iframe.style.width = '100%';
    iframe.style.maxWidth = '760px';
    iframe.style.minHeight = '${WIDGET_MIN_HEIGHT}px';
    iframe.style.height = height + 'px';
    iframe.style.border = '1px solid #bae6fd';
    iframe.style.borderRadius = '16px';
    iframe.style.background = '#ffffff';
    iframe.style.display = 'block';

    iframesById[widgetId] = iframe;
    container.textContent = '';
    container.appendChild(iframe);

    if (!listenerAttached) {
      window.addEventListener('message', onMessage, false);
      listenerAttached = true;
    }
  }

  function init() {
    var nodes = document.querySelectorAll('[data-autamedica-widget="interactions"]');
    for (var i = 0; i < nodes.length; i += 1) {
      mountContainer(nodes[i]);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
`;
}

export function buildWidgetEmbedPageStructuredData(
  coverage: PublicVademecumCoverage | null,
  canonicalUrl: string,
): Record<string, unknown> {
  const publishedCount = coverage?.total_published_interactions
    ?? PUBLIC_VADEMECUM_CORPUS_SNAPSHOT.published_interactions_baseline;
  const dateModified = coverage?.last_activity_at
    ?? `${PUBLIC_VADEMECUM_CORPUS_SNAPSHOT.snapshot_date}T00:00:00Z`;

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebApplication',
        name: 'Widget embebible de interacciones medicamentosas | AutaMedica',
        applicationCategory: 'HealthApplication',
        operatingSystem: 'Web',
        isAccessibleForFree: true,
        inLanguage: ['es', 'pt'],
        url: canonicalUrl,
        softwareVersion: WIDGET_VERSION,
        license: PUBLIC_VADEMECUM_LICENSE.url,
        description: `Checker gratuito y seguro para embeber en sitios de clínicas, facultades, blogs médicos y farmacias. Consulta únicamente las ${publishedCount} interacciones medicamentosas publicadas del Vademécum Clínico AutaMedica sin claves ni datos de pacientes.`,
        provider: {
          '@type': 'Organization',
          name: 'AutaMedica',
          url: SITE_ORIGIN,
        },
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
        },
      },
      {
        '@type': 'MedicalWebPage',
        name: 'Embebé el checker de interacciones medicamentosas | AutaMedica',
        url: canonicalUrl,
        inLanguage: 'es',
        dateModified,
        citation: PUBLIC_VADEMECUM_CORPUS_SNAPSHOT.primary_reference,
        publisher: {
          '@type': 'Organization',
          name: 'AutaMedica',
          url: SITE_ORIGIN,
        },
      },
    ],
  };
}

export function buildWidgetScriptHeaders(): Headers {
  return new Headers({
    'Content-Type': 'application/javascript; charset=utf-8',
    'Cache-Control': WIDGET_SCRIPT_CACHE_CONTROL,
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'X-Content-Type-Options': 'nosniff',
    'X-Robots-Tag': 'noindex',
    'X-Widget-Version': WIDGET_VERSION,
  });
}

export const WIDGET_API_INTERACTIONS_PATH = `${PUBLIC_VADEMECUM_API_BASE_PATH}/interactions`;
