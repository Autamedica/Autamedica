/**
 * GET /api/doctors/prescriptions/ar-presentations?q=<principio|marca>&limit=<1..25>
 *
 * Server-side search over private `public.farmalink_ar_presentations` (Ref #1476).
 * - Requires authenticated doctor role + active doctor profile.
 * - Never exposes `public.farmalink_ar_presentations` to anon/authenticated SQL roles;
 *   queries run server-side via `createAstroAdminClient` (server-side admin client) only after auth passes.
 * - Returns presentation metadata + `codProducto` so the doctor picks a real AR presentation;
 *   `codDroga` stays server-side and is resolved exclusively during issuance.
 */
import type { APIRoute } from 'astro';
import { logger } from '@autamedica/shared';
import { DOCTOR_ROLES, isAuthed, withAuthRole } from '@/lib/api-auth';
import { badRequest, internalError, jsonOk } from '@/lib/api-helpers';
import {
  buildDoctorLinkErrorResponse,
  resolveCurrentDoctor,
} from '@/lib/doctors/api/current-doctor-resolver';
import { captureSentryException } from '@/lib/observability/sentry';
import {
  FARMALINK_AR_SEARCH_MIN_QUERY,
  clampArPresentationSearchLimit,
  sanitizeArPresentationSearchQuery,
  searchFarmalinkArPresentations,
} from '@/lib/prescriptions/farmalink-ar-presentations.service';
import { createAstroAdminClient } from '@/lib/supabase';

export const GET: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, DOCTOR_ROLES, locals);
  if (!isAuthed(auth)) return auth;

  const url = new URL(request.url);
  const rawQuery = url.searchParams.get('q') ?? '';
  const sanitizedQuery = sanitizeArPresentationSearchQuery(rawQuery);
  if (sanitizedQuery.length < FARMALINK_AR_SEARCH_MIN_QUERY) {
    return badRequest('query_too_short', {
      minLength: FARMALINK_AR_SEARCH_MIN_QUERY,
    });
  }

  const limit = clampArPresentationSearchLimit(url.searchParams.get('limit'));

  try {
    const admin = createAstroAdminClient(locals?.runtime?.env);
    const resolved = await resolveCurrentDoctor(admin, auth.user.id, {
      requireActive: true,
      surface: 'api/doctors/prescriptions/ar-presentations',
    });

    if (resolved.ok === false) {
      if (resolved.reason === 'lookup_failed') {
        return internalError('doctor_lookup_failed');
      }
      return buildDoctorLinkErrorResponse(resolved, {
        legacyCode: 'doctor_profile_required',
      });
    }

    const searchResult = await searchFarmalinkArPresentations(admin, sanitizedQuery, limit);
    if (searchResult.ok === false) {
      return internalError('farmalink_ar_presentations_lookup_failed', searchResult.details);
    }

    return jsonOk({ items: searchResult.items });
  } catch (error) {
    const details = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    captureSentryException(error, {
      runtimeEnv: locals?.runtime?.env,
      layer: 'controller',
      surface: 'api/doctors/prescriptions/ar-presentations:GET',
      owner: 'Clinical Core',
      context: { userId: auth.user.id },
      tags: {
        route: '/api/doctors/prescriptions/ar-presentations',
        method: 'GET',
        provider: 'farmalink',
      },
    });
    logger.error('[api/doctors/prescriptions/ar-presentations] GET error', {
      errorName: error instanceof Error ? error.name : 'unknown',
    });
    return internalError('farmalink_ar_presentations_lookup_failed', details);
  }
};
