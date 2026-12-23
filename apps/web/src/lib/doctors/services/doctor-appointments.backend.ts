import { domainEvents, logger } from '@autamedica/shared'
import { cancelReminders, checkConflict, scheduleReminders } from '@autamedica/scheduling'
import { toISODateString } from '@autamedica/types'
import type { AppointmentUpdate } from '@autamedica/types'
import { createAstroAdminClient } from '@/lib/supabase'
import { createPatientRepositoryAdapter } from '@/lib/doctors/lib/repos/patients'
import { createDoctorAppointmentCommandAdapter } from '@/lib/doctors/lib/repos/doctor-appointments'
import { listDoctorAppointmentsView } from '@/lib/doctors/queries/doctor-appointments.query'
import { ScheduleDoctorAppointmentUseCase } from '@/lib/doctors/usecases/ScheduleDoctorAppointmentUseCase'
import { isPastAppointmentStart } from '@/lib/appointments/time'
import { computeEndTime } from '@/lib/patients/api/appointment-utils'
import type { CreateDoctorAppointmentInput, UpdateDoctorAppointmentInput } from '@/lib/doctors/types/appointments'

interface DoctorScheduleContext {
  doctorId: string
  userId: string
}

export const doctorAppointmentsBackendService = {
  async listForDoctor(
    doctorId: string,
    runtimeEnv?: Record<string, unknown> | null,
  ) {
    const admin = createAstroAdminClient(runtimeEnv)
    return listDoctorAppointmentsView(admin, doctorId)
  },

  async createForDoctor(
    context: DoctorScheduleContext,
    payload: CreateDoctorAppointmentInput,
    runtimeEnv?: Record<string, unknown> | null,
  ) {
    const admin = createAstroAdminClient(runtimeEnv)
    const duration = payload.duration_minutes ?? 30
    const startDate = new Date(payload.start_time)
    if (!Number.isNaN(startDate.getTime())) {
      const startIso = startDate.toISOString()
      const endIso = computeEndTime(startIso, duration)
      const hasConflict = await checkConflict(admin, context.doctorId, startIso, endIso)
      if (hasConflict) {
        throw Object.assign(new Error('SCHEDULING_CONFLICT'), { code: 'CONFLICT' })
      }
    }

    const useCase = new ScheduleDoctorAppointmentUseCase({
      appointmentRepo: createDoctorAppointmentCommandAdapter(admin, context.doctorId, context.userId),
      patientRepo: createPatientRepositoryAdapter(admin),
      eventBus: domainEvents,
    })

    return useCase.execute({ doctorId: context.doctorId, actorUserId: context.userId }, payload)
  },

  async updateForDoctor(
    appointmentId: string,
    doctorId: string,
    payload: UpdateDoctorAppointmentInput,
    runtimeEnv?: Record<string, unknown> | null,
    actorUserId?: string,
  ) {
    const admin = createAstroAdminClient(runtimeEnv)
    const repo = createDoctorAppointmentCommandAdapter(admin, doctorId, actorUserId ?? doctorId)

    const { data: existing, error: existingError } = await admin
      .from('appointments')
      .select('id, patient_id, start_time, duration_minutes, status')
      .eq('id', appointmentId)
      .eq('doctor_id', doctorId)
      .maybeSingle()

    if (existingError) {
      throw existingError
    }
    if (!existing) {
      throw Object.assign(new Error('Appointment not found'), { code: 'PGRST116' })
    }

    const patch: AppointmentUpdate = {}
    const effectiveDuration = payload.duration_minutes ?? existing.duration_minutes ?? 30
    const effectiveStart = payload.start_time ?? existing.start_time

    if (payload.start_time) {
      const scheduledDate = new Date(payload.start_time)
      if (Number.isNaN(scheduledDate.getTime())) {
        throw Object.assign(new Error('start_time is invalid'), { code: 'VALIDATION' })
      }
      if (isPastAppointmentStart(scheduledDate.toISOString())) {
        throw Object.assign(new Error('No se puede programar una cita en el pasado'), { code: 'VALIDATION' })
      }
      patch.start_time = toISODateString(scheduledDate.toISOString())
      patch.end_time = toISODateString(computeEndTime(scheduledDate.toISOString(), effectiveDuration))
    }

    if (payload.duration_minutes !== undefined) {
      patch.duration_minutes = payload.duration_minutes
      patch.end_time = toISODateString(computeEndTime(effectiveStart, payload.duration_minutes))
    }

    if (payload.start_time || payload.duration_minutes !== undefined) {
      const checkStartIso = new Date(effectiveStart).toISOString()
      const checkEndIso = computeEndTime(checkStartIso, effectiveDuration)
      const hasConflict = await checkConflict(
        admin,
        doctorId,
        checkStartIso,
        checkEndIso,
        appointmentId,
      )
      if (hasConflict) {
        throw Object.assign(new Error('SCHEDULING_CONFLICT'), { code: 'CONFLICT' })
      }
    }

    if (payload.type !== undefined) {
      patch.type = payload.type
    }

    if (payload.notes !== undefined) {
      patch.notes = payload.notes
    }

    if (payload.location !== undefined) {
      patch.location = payload.location
    }

    const updated = await repo.update(appointmentId, patch)

    const startTimeChanged = Boolean(
      payload.start_time &&
      new Date(payload.start_time).toISOString() !== new Date(existing.start_time).toISOString(),
    )

    if (payload.start_time || payload.duration_minutes !== undefined) {
      try {
        await cancelReminders(admin, appointmentId)
        await scheduleReminders(admin, appointmentId, 'whatsapp')
      } catch (error) {
        logger.error('[doctorAppointmentsBackendService] reschedule reminders failed', error)
      }
    }

    if (startTimeChanged) {
      try {
        await domainEvents.emit('appointment.rescheduled', {
          appointmentId,
          doctorId,
          patientId: existing.patient_id ?? null,
          previousStartTime: existing.start_time,
          newStartTime: updated.start_time,
          rescheduledBy: 'doctor',
          actorUserId: actorUserId ?? null,
        })
      } catch (error) {
        logger.error('[doctorAppointmentsBackendService] reschedule notification event failed', error)
      }
    }

    return updated
  },
}
