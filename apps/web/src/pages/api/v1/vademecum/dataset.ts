import type { APIRoute } from 'astro';
import {
  PUBLIC_VADEMECUM_API_VERSION,
  PUBLIC_VADEMECUM_CHANGELOG,
  PUBLIC_VADEMECUM_DATASET_CACHE_CONTROL,
  PUBLIC_VADEMECUM_LICENSE,
  buildPublicApiErrorResponse,
  buildPublicApiMethodNotAllowedResponse,
  buildPublicApiOptionsResponse,
  buildPublicDenominatorSummary,
  buildPublicVademecumApiHeaders,
  buildPublicVademecumCitations,
  buildPublicVademecumSourceMeta,
  fetchAllPublishedVademecumInteractions,
  parsePublicDatasetQuery,
  serializeInteractionsToCsv,
} from '@/lib/vademecum-public';

export const prerender = false;

export const GET: APIRoute = async ({ url, locals }) => {
  const parsed = parsePublicDatasetQuery(url.searchParams);
  if (parsed.ok === false) {
    return buildPublicApiErrorResponse(400, parsed.code, parsed.message);
  }

  const dataset = await fetchAllPublishedVademecumInteractions(locals.runtime?.env, {
    severity: parsed.value.severity,
    targetType: parsed.value.targetType,
  });

  if (!dataset) {
    return buildPublicApiErrorResponse(
      503,
      'dataset_unavailable',
      'El dataset público de interacciones no está disponible temporalmente. Reintentá en unos minutos.',
    );
  }

  if (parsed.value.format === 'csv') {
    const csv = serializeInteractionsToCsv(dataset.items);
    return new Response(csv, {
      status: 200,
      headers: buildPublicVademecumApiHeaders(
        PUBLIC_VADEMECUM_DATASET_CACHE_CONTROL,
        'text/csv; charset=utf-8',
        {
          'Content-Disposition': 'attachment; filename="autamedica-vademecum-interactions-v1.csv"',
        },
      ),
    });
  }

  const payload = {
    api_version: PUBLIC_VADEMECUM_API_VERSION,
    dataset_status: 'approved_published_only' as const,
    generated_at: new Date().toISOString(),
    source: buildPublicVademecumSourceMeta(),
    license: PUBLIC_VADEMECUM_LICENSE,
    citations: buildPublicVademecumCitations(dataset.coverage),
    denominator: buildPublicDenominatorSummary(dataset.coverage),
    changelog: PUBLIC_VADEMECUM_CHANGELOG,
    total_items: dataset.items.length,
    items: dataset.items,
  };

  const extraHeaders: Record<string, string> = parsed.value.download
    ? { 'Content-Disposition': 'attachment; filename="autamedica-vademecum-interactions-v1.json"' }
    : {};

  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: buildPublicVademecumApiHeaders(
      PUBLIC_VADEMECUM_DATASET_CACHE_CONTROL,
      'application/json; charset=utf-8',
      extraHeaders,
    ),
  });
};

export const HEAD: APIRoute = async (context) => {
  const response = await GET(context);
  return new Response(null, { status: response.status, headers: response.headers });
};

export const OPTIONS: APIRoute = () => buildPublicApiOptionsResponse();

export const ALL: APIRoute = () => buildPublicApiMethodNotAllowedResponse();
