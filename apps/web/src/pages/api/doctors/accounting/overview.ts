/**
 * GET /api/doctors/accounting/overview?year=2026
 * Annual overview with regime comparison (monotributo vs RI)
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
      surface: 'api/doctors/accounting/overview',
    });
    if (resolved.ok === false) return buildDoctorLinkErrorResponse(resolved);
    const doctorId = resolved.doctorId;

    const url = new URL(request.url);
    const year = parseInt(url.searchParams.get('year') ?? String(new Date().getFullYear()), 10);
    if (!Number.isInteger(year) || year < 2020 || year > 2030) {
      return badRequest('invalid_period');
    }

    const overview = await accountingService.getAnnualOverview(supabase, doctorId, year);
    return jsonOk(overview);
  } catch (err) {
    logger.error('[accounting/overview] GET error', err);
    return internalError();
  }
};
