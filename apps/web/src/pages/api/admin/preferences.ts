import type { APIRoute } from 'astro';
import { logger } from '@autamedica/shared';
import { LOCALE_COOKIE } from '@/i18n/index';
import { isValidIanaTimeZone } from '@/i18n/patient-localization';
import { resolveAdminRole } from '@/lib/admin/auth';
import { extractAdminAuditContext } from '@/lib/admin/audit-context';
import {
  ADMIN_COUNTRY_COOKIE,
  ADMIN_TIMEZONE_COOKIE,
  normalizeAdminCountry,
  normalizeAdminLocale,
  resolveAdminOperatorPreferences,
  type AdminOperatorPreferences,
} from '@/lib/admin/operator-context';
import {
  badRequest,
  forbidden,
  internalError,
  jsonOk,
  unauthorized,
} from '@/lib/api-helpers';
import { createAstroAdminClient } from '@/lib/supabase';

export const prerender = false;

const COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

function cookieAttributes(request: Request): string {
  const url = new URL(request.url);
  const secure = url.protocol === 'https:' ? '; Secure' : '';
  const hostname = url.hostname;
  const domain =
    hostname === 'autamedica.com' || hostname.endsWith('.autamedica.com')
      ? '; Domain=.autamedica.com'
      : '';
  return `; Path=/; Max-Age=${COOKIE_MAX_AGE}; SameSite=Lax${domain}${secure}`;
}

function attachPreferenceCookies(
  response: Response,
  request: Request,
  prefs: AdminOperatorPreferences,
): Response {
  const attrs = cookieAttributes(request);
  response.headers.append('Set-Cookie', `${LOCALE_COOKIE}=${encodeURIComponent(prefs.locale)}${attrs}`);
  response.headers.append('Set-Cookie', `${ADMIN_TIMEZONE_COOKIE}=${encodeURIComponent(prefs.timeZone)}${attrs}`);
  response.headers.append('Set-Cookie', `${ADMIN_COUNTRY_COOKIE}=${encodeURIComponent(prefs.defaultCountry)}${attrs}`);
  return response;
}

export const GET: APIRoute = async ({ request, locals }) => {
  const session = locals.session;
  if (!session?.user) return unauthorized('unauthorized');

  const role = await resolveAdminRole(session, locals.supabase);
  if (!role) return forbidden('forbidden');

  const prefs = resolveAdminOperatorPreferences({
    fallbackLocale: locals.locale,
    cookieHeader: request.headers.get('cookie'),
    savedMetadata: (session.user.user_metadata ?? null) as Record<string, unknown> | null,
  });

  return jsonOk(prefs);
};

async function handleSave(context: Parameters<APIRoute>[0]): Promise<Response> {
  const { request, locals } = context;
  const session = locals.session;
  if (!session?.user) return unauthorized('unauthorized');

  const role = await resolveAdminRole(session, locals.supabase);
  if (!role) return forbidden('forbidden');

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== 'object') {
    return badRequest('invalid_filters');
  }

  const current = resolveAdminOperatorPreferences({
    fallbackLocale: locals.locale,
    cookieHeader: request.headers.get('cookie'),
    savedMetadata: (session.user.user_metadata ?? null) as Record<string, unknown> | null,
  });

  let nextLocale = current.locale;
  if (body.locale !== undefined) {
    const parsed = normalizeAdminLocale(body.locale);
    if (!parsed) return badRequest('invalid_locale');
    nextLocale = parsed;
  }

  let nextTimeZone = current.timeZone;
  const rawTz = body.timeZone ?? body.timezone;
  if (rawTz !== undefined) {
    if (typeof rawTz !== 'string' || !isValidIanaTimeZone(rawTz)) {
      return badRequest('invalid_timezone');
    }
    nextTimeZone = rawTz.trim();
  }

  let nextCountry = current.defaultCountry;
  const rawCountry = body.defaultCountry ?? body.default_country;
  if (rawCountry !== undefined) {
    const parsedCountry = normalizeAdminCountry(rawCountry);
    if (!parsedCountry) return badRequest('invalid_country');
    nextCountry = parsedCountry;
  }

  const updatedAt = new Date().toISOString();
  const nextPrefs: AdminOperatorPreferences = {
    locale: nextLocale,
    timeZone: nextTimeZone,
    defaultCountry: nextCountry,
    updatedAt,
  };

  try {
    const admin = createAstroAdminClient(locals.runtime?.env);
    const existingMetadata =
      session.user.user_metadata && typeof session.user.user_metadata === 'object'
        ? (session.user.user_metadata as Record<string, unknown>)
        : {};

    const { error: updateError } = await admin.auth.admin.updateUserById(session.user.id, {
      user_metadata: {
        ...existingMetadata,
        admin_preferences: nextPrefs,
      },
    });

    if (updateError) {
      const details = `${updateError.name ?? 'AuthError'}: ${updateError.message}`;
      logger.error('[api/admin/preferences] Failed to persist admin preferences', {
        userId: session.user.id,
        details,
      });
      return internalError('admin_preferences_save_failed', details);
    }

    const auditCtx = extractAdminAuditContext(request, locals, role);
    const { error: auditError } = await (admin as unknown as {
      from: (table: string) => {
        insert: (row: Record<string, unknown>) => Promise<{ error: { message: string } | null }>;
      };
    })
      .from('audit_logs')
      .insert({
        user_id: session.user.id,
        action: 'admin_operator_preferences_updated',
        resource_type: 'admin_operator_preferences',
        resource_id: session.user.id,
        metadata: {
          ...auditCtx,
          previous: current,
          next: nextPrefs,
        },
      });

    if (auditError) {
      logger.warn('[api/admin/preferences] Audit log insert failed', {
        userId: session.user.id,
        message: auditError.message,
      });
    }

    const response = jsonOk(nextPrefs);
    return attachPreferenceCookies(response, request, nextPrefs);
  } catch (error) {
    const details = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    logger.error('[api/admin/preferences] Unexpected error saving preferences', { error: details });
    return internalError('admin_preferences_save_failed', details);
  }
}

export const PUT: APIRoute = handleSave;
export const PATCH: APIRoute = handleSave;
