/**
 * GET/PUT /api/doctors/accounting/profile
 * Doctor fiscal profile (tax regime, CUIT, category)
 */
import type { APIRoute } from 'astro';
import { logger } from '@autamedica/shared';
import { withAuthRole, DOCTOR_ROLES, isAuthed } from '@/lib/api-auth';
import { jsonOk, badRequest, internalError } from '@/lib/api-helpers';
import { accountingService } from '@/lib/doctors/services/accounting.service';
import { createAstroAdminClient } from '@/lib/supabase';
import {
  buildDoctorLinkErrorResponse,
  resolveCurrentDoctor,
} from '@/lib/doctors/api/current-doctor-resolver';

export const GET: APIRoute = async ({ request, locals }) => {
  try {
    const auth = await withAuthRole(request, DOCTOR_ROLES, locals);
    if (!isAuthed(auth)) return auth;
    const { supabase } = auth;

    const admin = createAstroAdminClient(locals.runtime?.env);
    const resolved = await resolveCurrentDoctor(admin, auth.user.id, {
      surface: 'api/doctors/accounting/profile',
    });
    if (resolved.ok === false) return buildDoctorLinkErrorResponse(resolved);
    const doctorId = resolved.doctorId;

    const profile = await accountingService.getFiscalProfile(supabase, doctorId);
    return jsonOk({ profile });
  } catch (err) {
    logger.error('[accounting/profile] GET error', err);
    return internalError();
  }
};

export const PUT: APIRoute = async ({ request, locals }) => {
  try {
    const auth = await withAuthRole(request, DOCTOR_ROLES, locals);
    if (!isAuthed(auth)) return auth;
    const { supabase } = auth;

    const admin = createAstroAdminClient(locals.runtime?.env);
    const resolved = await resolveCurrentDoctor(admin, auth.user.id, {
      surface: 'api/doctors/accounting/profile',
    });
    if (resolved.ok === false) return buildDoctorLinkErrorResponse(resolved);
    const doctorId = resolved.doctorId;

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return badRequest('invalid_body');
    }
    const profile = await accountingService.saveFiscalProfile(supabase, doctorId, body);
    return jsonOk({ profile });
  } catch (err) {
    logger.error('[accounting/profile] PUT error', err);
    return internalError();
  }
};
