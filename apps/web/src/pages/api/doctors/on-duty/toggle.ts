import type { APIRoute } from 'astro'
import { logger } from '@autamedica/shared'
import { withAuthRole, DOCTOR_ROLES, isAuthed } from '@/lib/api-auth'
import { badRequest, forbidden, internalError, jsonOk, notFound } from '@/lib/api-helpers'
import { createAstroAdminClient } from '@/lib/supabase'
import { pharmacyOnDemandService } from '@/lib/pharmacy/services/pharmacy-on-demand.service'
import { ToggleDoctorOnDutySchema } from '@/lib/pharmacy/types'

export const GET: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, DOCTOR_ROLES, locals)
  if (!isAuthed(auth)) return auth

  try {
    const admin = createAstroAdminClient(locals.runtime?.env)
    const status = await pharmacyOnDemandService.getDoctorOnDutyStatus(admin, auth.user.id)

    if (!status) {
      return notFound('Perfil médico no encontrado')
    }

    return jsonOk(status)
  } catch (err) {
    logger.error('[api/doctors/on-duty/toggle] GET error', err)
    return internalError('Error al consultar estado de guardia')
  }
}

export const POST: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, DOCTOR_ROLES, locals)
  if (!isAuthed(auth)) return auth

  try {
    const body = (await request.json().catch(() => null)) as unknown
    const parsed = ToggleDoctorOnDutySchema.safeParse(body)

    if (!parsed.success) {
      return badRequest('Parámetro onDuty requerido (booleano)')
    }

    const admin = createAstroAdminClient(locals.runtime?.env)
    const doctor = await pharmacyOnDemandService.resolveDoctor(admin, auth.user.id)
    if (!doctor) return notFound('Perfil médico no encontrado')

    // The Gen-2 duty row is canonical for dispatch. Never let a legacy
    // doctors.on_duty_pharmacy write activate a doctor after RPC rejection.
    const { data: transition, error: transitionError } = await auth.supabase.rpc(
      'set_doctor_duty_status' as never,
      {
        p_doctor_id: doctor.id,
        p_is_on_duty: parsed.data.onDuty,
        p_active_tiers: ['general'],
      } as never,
    )

    if (transitionError) {
      if (transitionError.code === '42501') {
        return forbidden('doctor_duty_change_not_authorized')
      }
      logger.error('[api/doctors/on-duty/toggle] canonical duty RPC failed', {
        code: transitionError.code ?? 'INTERNAL',
      })
      return internalError('No se pudo actualizar la guardia médica')
    }

    const confirmed = transition as { success?: unknown; is_on_duty?: unknown } | null
    if (confirmed?.success !== true || confirmed.is_on_duty !== parsed.data.onDuty) {
      logger.error('[api/doctors/on-duty/toggle] canonical duty transition not confirmed')
      return internalError('El servidor no confirmó el estado de la guardia médica')
    }

    // Keep legacy dashboards/sessions synchronized only after the canonical
    // server transition succeeded. These legacy values never decide dispatch.
    try {
      await pharmacyOnDemandService.toggleDoctorOnDuty(admin, auth.user.id, parsed.data.onDuty)
    } catch {
      logger.warn('[api/doctors/on-duty/toggle] legacy duty mirror failed after canonical transition')
    }

    const updatedStatus = await pharmacyOnDemandService.getDoctorOnDutyStatus(admin, auth.user.id)
    if (!updatedStatus) return internalError('No se pudo leer el estado actualizado de la guardia')
    return jsonOk(updatedStatus)
  } catch (err) {
    logger.error('[api/doctors/on-duty/toggle] POST error', err)
    return internalError('Error al alternar estado de guardia médica')
  }
}
