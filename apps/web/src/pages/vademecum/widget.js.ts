import type { APIRoute } from 'astro';
import { logger } from '@autamedica/shared';
import { NO_STORE_CACHE_CONTROL, SITE_ORIGIN } from '@/lib/vademecum-public';
import {
  buildWidgetLoaderScript,
  buildWidgetScriptHeaders,
  resolveWidgetEmbedHost,
} from '@/lib/vademecum-widget';

export const prerender = false;

function resolveScriptOrigin(requestUrl: URL): string {
  if (
    requestUrl.hostname === 'localhost' ||
    requestUrl.hostname === '127.0.0.1' ||
    requestUrl.hostname === 'www.autamedica.com' ||
    requestUrl.hostname.endsWith('.autamedica.com') ||
    requestUrl.hostname.endsWith('.pages.dev')
  ) {
    return requestUrl.origin;
  }
  return SITE_ORIGIN;
}

export const GET: APIRoute = ({ request, url }) => {
  const embedHost = resolveWidgetEmbedHost(
    request.headers.get('referer'),
    url.searchParams.get('source'),
  );
  logger.info('[vademecum-widget] loader_script', {
    embed_host: embedHost,
    mode: 'script',
  });

  const scriptBody = buildWidgetLoaderScript(resolveScriptOrigin(url));
  return new Response(scriptBody, {
    status: 200,
    headers: buildWidgetScriptHeaders(),
  });
};

export const HEAD: APIRoute = () =>
  new Response(null, {
    status: 200,
    headers: buildWidgetScriptHeaders(),
  });

export const ALL: APIRoute = () =>
  new Response('Method Not Allowed', {
    status: 405,
    headers: {
      Allow: 'GET, HEAD',
      'Cache-Control': NO_STORE_CACHE_CONTROL,
      'Content-Type': 'text/plain; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
    },
  });
