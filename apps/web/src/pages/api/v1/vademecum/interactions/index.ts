import type { APIRoute } from 'astro';
import {
  PUBLIC_VADEMECUM_API_CACHE_CONTROL,
  PUBLIC_VADEMECUM_API_VERSION,
  PUBLIC_VADEMECUM_LICENSE,
  buildPublicApiErrorResponse,
  buildPublicApiMethodNotAllowedResponse,
  buildPublicApiOptionsResponse,
  buildPublicDenominatorSummary,
  buildPublicVademecumApiHeaders,
  buildPublicVademecumSourceMeta,
  fetchPublicVademecumList,
  parsePublicInteractionListQuery,
  serializePublicApiInteractionListItem,
} from '@/lib/vademecum-public';

export const prerender = false;

export const GET: APIRoute = async ({ url, locals }) => {
  const parsed = parsePublicInteractionListQuery(url.searchParams);
  if (parsed.ok === false) {
    return buildPublicApiErrorResponse(400, parsed.code, parsed.message);
  }

  const result = await fetchPublicVademecumList(locals.runtime?.env, parsed.value);
  if (!result) {
    return buildPublicApiErrorResponse(
      503,
      'catalog_unavailable',
      'El catálogo público de interacciones no está disponible temporalmente. Reintentá en unos minutos.',
    );
  }

  const items = result.items.map(serializePublicApiInteractionListItem);
  const payload = {
    api_version: PUBLIC_VADEMECUM_API_VERSION,
    dataset_status: 'approved_published_only' as const,
    generated_at: new Date().toISOString(),
    source: buildPublicVademecumSourceMeta(),
    license: PUBLIC_VADEMECUM_LICENSE,
    denominator: buildPublicDenominatorSummary(result.coverage),
    pagination: {
      total: result.total,
      limit: result.limit,
      offset: result.offset,
      has_more: result.offset + items.length < result.total,
    },
    items,
  };

  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: buildPublicVademecumApiHeaders(PUBLIC_VADEMECUM_API_CACHE_CONTROL),
  });
};

export const HEAD: APIRoute = async (context) => {
  const response = await GET(context);
  return new Response(null, { status: response.status, headers: response.headers });
};

export const OPTIONS: APIRoute = () => buildPublicApiOptionsResponse();

export const ALL: APIRoute = () => buildPublicApiMethodNotAllowedResponse();
