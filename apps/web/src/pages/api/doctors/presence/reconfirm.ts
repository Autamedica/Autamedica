import type { APIRoute } from 'astro';
import { logger } from '@autamedica/shared';
import { DOCTOR_ROLES, isAuthed, withAuthRole } from '@/lib/api-auth';
import { forbidden, internalError, jsonOk } from '@/lib/api-helpers';
import { resolveDoctorContextOrResponse } from '@/lib/doctors/api/doctor-context';
import { recordExplicitDoctorAgendaReconfirmation } from '@/lib/doctors/services/doctor-agenda-presence.service';
import { createAstroAdminClient } from '@/lib/supabase';

export const prerender = false;

/**
 * 1-click doctor agenda reconfirmation (Ref #1429 / #1500 parity).
 * Refreshes `doctor_presence.last_seen_at` (and `agenda_reconfirmed_at` when migrated)
 * so a doctor whose agenda was paused after 14 days of inactivity immediately resumes
 * offering their existing untouched availability slots.
 */
export const POST: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, DOCTOR_ROLES, locals);
  if (!isAuthed(auth)) return auth;

  const context = await resolveDoctorContextOrResponse(request, locals, {
    requireActive: true,
    surface: 'api/doctors/presence/reconfirm',
  });
  if (context instanceof Response) return context;

  try {
    // Call canonical heartbeat RPC first to keep session presence consistent.
    const { error: rpcError } = await auth.supabase.rpc('heartbeat_my_doctor_presence' as never);
    if (rpcError && rpcError.code === '42501') {
      return forbidden('Se requiere un perfil médico activo');
    }

    const admin = createAstroAdminClient(locals.runtime?.env);
    const result = await recordExplicitDoctorAgendaReconfirmation(admin, {
      doctorId: context.doctorId,
      userId: auth.user.id,
    });

    return jsonOk({
      reconfirmed: true,
      last_seen_at: result.reconfirmedAt,
      agenda_reconfirmed_at: result.reconfirmedAt,
      has_recent_presence: true,
      agenda_paused: false,
    });
  } catch (err) {
    logger.error('[api/doctors/presence/reconfirm] POST error', {
      error: err instanceof Error ? err.message : 'reconfirm_failed',
    });
    return internalError('No se pudo reconfirmar la disponibilidad de agenda');
  }
};
