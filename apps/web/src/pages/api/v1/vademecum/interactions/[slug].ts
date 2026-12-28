import type { APIRoute } from 'astro';
import {
  PUBLIC_VADEMECUM_API_CACHE_CONTROL,
  buildPublicApiErrorResponse,
  buildPublicApiMethodNotAllowedResponse,
  buildPublicApiOptionsResponse,
  buildPublicVademecumApiHeaders,
  fetchPublicVademecumDetail,
  serializePublicApiInteractionDetail,
} from '@/lib/vademecum-public';

export const prerender = false;

export const GET: APIRoute = async ({ params, locals }) => {
  const rawSlug = String(params.slug ?? '').trim();
  if (!rawSlug || rawSlug.length > 220) {
    return buildPublicApiErrorResponse(
      400,
      'invalid_slug',
      'Debe indicarse un slug o identificador de interacción válido (1 a 220 caracteres).',
    );
  }

  const detail = await fetchPublicVademecumDetail(locals.runtime?.env, rawSlug);
  if (!detail) {
    return buildPublicApiErrorResponse(
      404,
      'interaction_not_found',
      'Interacción no encontrada o aún no publicada en el catálogo público.',
    );
  }

  const payload = serializePublicApiInteractionDetail(detail);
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
