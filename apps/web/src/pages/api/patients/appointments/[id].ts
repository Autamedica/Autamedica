import type { APIRoute } from 'astro'
import { createServerClientFromRequest } from '@autamedica/auth/server'
import { domainEvents, logger } from '@autamedica/shared'
import { checkConflict } from '@autamedica/scheduling'
import { resolvePatientContext } from '@/lib/patients/api/patient-context'
import { createAstroAdminClient } from '@/lib/supabase'
import { appointmentsUseCase } from '@/lib/patients/usecases/appointments.usecase'
import { createAppointmentAdapter } from '@/lib/patients/lib/repos/appointments.adapter'
import { computeEndTime } from '@/lib/patients/api/appointment-utils'
import { jsonOk, jsonFail, unauthorized, forbidden, badRequest, notFound, internalError, conflict } from '@/lib/api-helpers'
import { restituteWalletOnAppointmentCancellation } from '@/lib/payments/appointment-cancellation-wallet-restitution.service'
import { UpdatePatientAppointmentSchema } from '@/lib/zod/appointments'

// PostgREST "no rows" (PGRST116) plus Postgres rule violations raised by triggers/constraints.
const CANCEL_RULE_DB_CODES = new Set(['PGRST116', 'P0001', '22023', '23514', '23505', '23P01', '40001', '55000'])

export const GET: APIRoute = async ({ request, params, locals }) => {
  const context = await resolvePatientContext(request, locals)
  if (!context) return unauthorized()
  if (!params.id) return badRequest('Missing appointment id')

  try {
    const supabase = createServerClientFromRequest(request)
    const deps = { appointmentsRepo: createAppointmentAdapter(supabase), dbClient: supabase }
    const data = await appointmentsUseCase.getById(deps, params.id, context.patientId)
    if (!data) return notFound('Appointment not found')
    return jsonOk(data)
  } catch (err) {
    logger.error('[appointments/[id]/GET]', err)
    return internalError()
  }
}

export const PATCH: APIRoute = async ({ request, params, locals }) => {
  const context = await resolvePatientContext(request, locals)
  if (!context) return unauthorized()
  if (!params.id) return badRequest('Missing appointment id')

  const raw = await request.json().catch(() => ({}))
  const validation = UpdatePatientAppointmentSchema.safeParse(raw)
  if (!validation.success) {
    const firstIssue = validation.error.issues[0]
    const message = !firstIssue
      ? 'invalid_input'
      : firstIssue.path.length > 0
        ? `${firstIssue.path.join('.')}: ${firstIssue.message}`
        : firstIssue.message
    return badRequest(message)
  }

  const body = validation.data

  try {
    const supabase = createServerClientFromRequest(request)
    const deps = { appointmentsRepo: createAppointmentAdapter(supabase), dbClient: supabase }

    let existingBeforeUpdate: Awaited<ReturnType<typeof appointmentsUseCase.getById>> = null

    if (body.start_time) {
      const requestedStart = new Date(body.start_time)
      if (Number.isNaN(requestedStart.getTime())) return conflict('start_time is invalid')
      if (requestedStart.getTime() <= Date.now()) return conflict('No se puede programar una cita en el pasado')

      const existing = await appointmentsUseCase.getById(deps, params.id, context.patientId)
      if (!existing) return notFound('Appointment not found')
      if (!existing.doctor_id) return badRequest('Cannot reschedule: no doctor assigned')
      existingBeforeUpdate = existing

      const duration = body.duration_minutes ?? existing.duration_minutes ?? 30
      const endTime = computeEndTime(body.start_time, duration)
      const admin = createAstroAdminClient(locals.runtime?.env)
      const hasConflict = await checkConflict(admin, existing.doctor_id, body.start_time, endTime, params.id)
      if (hasConflict) return conflict('Doctor has a conflicting appointment at the requested time')
    }

    const updated = await appointmentsUseCase.update(deps, params.id, context.patientId, body)

    if (
      body.start_time &&
      existingBeforeUpdate?.doctor_id &&
      new Date(body.start_time).toISOString() !== new Date(existingBeforeUpdate.start_time).toISOString()
    ) {
      try {
        await domainEvents.emit('appointment.rescheduled', {
          appointmentId: updated.id,
          doctorId: existingBeforeUpdate.doctor_id,
          patientId: context.patientId,
          previousStartTime: existingBeforeUpdate.start_time,
          newStartTime: updated.start_time,
          rescheduledBy: 'patient',
          actorUserId: context.userId,
        })
      } catch (eventError) {
        logger.error('[appointments/[id]/PATCH] reschedule event publish failed', eventError)
      }
    }

    return jsonOk(updated)
  } catch (err) {
    const typed = err as { code?: string; message?: string }
    if (typed.code === 'INVALID_TRANSITION') return badRequest(typed.message ?? 'Invalid status transition')
    if (typed.code === 'NOT_FOUND') return notFound('Appointment not found')
    if (typed.code === 'VALIDATION') return conflict(typed.message ?? 'Invalid appointment date')
    if (typed.code === '23P01' || (typed.code === 'P0001' && String(typed.message ?? '').includes('SCHEDULING_CONFLICT'))) {
      return conflict('Doctor has a conflicting appointment at the requested time')
    }
    logger.error('[appointments/[id]/PATCH]', err)
    return internalError()
  }
}

export const DELETE: APIRoute = async ({ request, params, locals }) => {
  const context = await resolvePatientContext(request, locals)
  if (!context) return unauthorized()
  if (!params.id) return badRequest('Missing appointment id')

  try {
    const supabase = createServerClientFromRequest(request)
    const deps = { appointmentsRepo: createAppointmentAdapter(supabase), dbClient: supabase }
    const cancelled = await appointmentsUseCase.cancel(deps, params.id, context.patientId)
    if (!cancelled) return notFound('Appointment not found')

    try {
      await domainEvents.emit('appointment.cancelled', {
        appointmentId: cancelled.id,
        cancelledBy: 'patient',
        actorUserId: context.userId,
      })
    } catch (eventError) {
      logger.error('[appointments/[id]/DELETE] cancellation event publish failed', eventError)
    }

    // Issue #1570: a wallet-paid turn must return the exact balance inside
    // the free-cancellation window. This also runs when the appointment was
    // already cancelled (idempotent usecase above), so retrying this DELETE
    // finishes a restitution that failed after the cancellation itself.
    // Every restitution path is idempotent at the ledger/reservation level.
    try {
      const admin = createAstroAdminClient(locals.runtime?.env)
      const walletRestitution = await restituteWalletOnAppointmentCancellation(admin, {
        appointmentId: cancelled.id,
        patientId: context.patientId,
        startTime: cancelled.start_time ?? null,
      })
      return jsonOk({ ...cancelled, walletRestitution })
    } catch (restitutionError) {
      logger.error('[appointments/[id]/DELETE] wallet restitution failed', restitutionError)
      return jsonFail(
        'SERVICE_UNAVAILABLE',
        'appointment_cancelled_wallet_restitution_failed',
        503,
        {
          reason: restitutionError instanceof Error ? restitutionError.message : 'wallet_restitution_failed',
          retryable: true,
          support: 'soporte@autamedica.com',
        },
      )
    }
  } catch (err) {
    const typed = err as { code?: string; message?: string }
    // Expected business rules answer with a readable 4xx, never a 500.
    if (typed.code === 'INVALID_TRANSITION') return conflict(typed.message ?? 'appointment_not_cancellable')
    if (typed.code === 'NOT_FOUND') return notFound('Appointment not found')
    if (typed.code === '42501') return forbidden('appointment_cancellation_forbidden')
    if (typed.code && CANCEL_RULE_DB_CODES.has(typed.code)) {
      logger.warn('[appointments/[id]/DELETE] cancellation rejected by database rule', { code: typed.code, message: typed.message })
      return jsonFail('CONFLICT', 'appointment_not_cancellable', 409, { reason: `${typed.code}: ${typed.message ?? ''}` })
    }
    logger.error('[appointments/[id]/DELETE]', err)
    const details = err instanceof Error ? `${err.name}: ${err.message}` : typed.message ?? String(err)
    return internalError('appointment_cancel_failed', details)
  }
}
