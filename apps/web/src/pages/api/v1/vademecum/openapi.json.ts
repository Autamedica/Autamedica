import type { APIRoute } from 'astro';
import {
  PUBLIC_VADEMECUM_OPENAPI_CACHE_CONTROL,
  buildPublicApiMethodNotAllowedResponse,
  buildPublicApiOptionsResponse,
  buildPublicVademecumApiHeaders,
  buildPublicVademecumOpenApiSpec,
} from '@/lib/vademecum-public';

export const prerender = false;

export const GET: APIRoute = () => {
  const spec = buildPublicVademecumOpenApiSpec();
  return new Response(JSON.stringify(spec, null, 2), {
    status: 200,
    headers: buildPublicVademecumApiHeaders(
      PUBLIC_VADEMECUM_OPENAPI_CACHE_CONTROL,
      'application/json; charset=utf-8',
    ),
  });
};

export const HEAD: APIRoute = () => new Response(null, {
  status: 200,
  headers: buildPublicVademecumApiHeaders(
    PUBLIC_VADEMECUM_OPENAPI_CACHE_CONTROL,
    'application/json; charset=utf-8',
  ),
});

export const OPTIONS: APIRoute = () => buildPublicApiOptionsResponse();

export const ALL: APIRoute = () => buildPublicApiMethodNotAllowedResponse();
