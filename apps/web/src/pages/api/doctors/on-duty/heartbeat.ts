import type { APIRoute } from 'astro'
import { logger } from '@autamedica/shared'
import { withAuthRole, DOCTOR_ROLES, isAuthed } from '@/lib/api-auth'
import { forbidden, internalError, jsonOk } from '@/lib/api-helpers'
import { createAstroAdminClient } from '@/lib/supabase'
import { pharmacyOnDemandService } from '@/lib/pharmacy/services/pharmacy-on-demand.service'

export const POST: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, DOCTOR_ROLES, locals)
  if (!isAuthed(auth)) return auth

  try {
    const admin = createAstroAdminClient(locals.runtime?.env)
    const doctor = await pharmacyOnDemandService.resolveDoctor(admin, auth.user.id)

    if (!doctor) {
      return forbidden('Perfil médico no encontrado')
    }

    const doctorId = doctor.id

    // Never retry a rejected user-scoped heartbeat with service-role.
    // The fallback previously bypassed caller authorization decisions.
    const { data, error } = await auth.supabase.rpc('doctor_heartbeat' as never, {
      p_doctor_id: doctorId,
    } as never)

    if (error) {
      logger.error('[api/doctors/on-duty/heartbeat] RPC error', error)
      return internalError('Error al registrar latido de guardia médica')
    }

    const result = data as { success?: unknown; code?: unknown; timestamp?: unknown } | null
    if (result?.success !== true && result?.code !== 'DOCTOR_NOT_ON_DUTY') {
      logger.error('[api/doctors/on-duty/heartbeat] unexpected RPC result', {
        code: typeof result?.code === 'string' ? result.code : 'UNKNOWN',
      })
      return internalError('Error al registrar latido de guardia médica')
    }

    const timestamp = typeof result.timestamp === 'string'
      ? result.timestamp
      : new Date().toISOString()
    // Older production RPC definitions return success without a row count.
    // Treat that response as accepted but unverified, never as a confirmed refresh.
    const refreshed = result.code === 'DOCTOR_NOT_ON_DUTY'
      ? false
      : typeof result.updated_rows === 'number'
        ? result.updated_rows > 0
        : null

    return jsonOk({ timestamp, refreshed })
  } catch (err) {
    logger.error('[api/doctors/on-duty/heartbeat] POST error', err)
    return internalError('Error al procesar latido de guardia médica')
  }
}
