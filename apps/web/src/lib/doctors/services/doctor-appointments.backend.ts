import { domainEvents, logger } from '@autamedica/shared'
import { cancelReminders, scheduleReminders } from '@autamedica/scheduling'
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
  ) {
    const admin = createAstroAdminClient(runtimeEnv)
    const repo = createDoctorAppointmentCommandAdapter(admin, doctorId, doctorId)

    const patch: AppointmentUpdate = {}

    if (payload.start_time) {
      const scheduledDate = new Date(payload.start_time)
      if (Number.isNaN(scheduledDate.getTime())) {
        throw Object.assign(new Error('start_time is invalid'), { code: 'VALIDATION' })
      }
      if (isPastAppointmentStart(scheduledDate.toISOString())) {
        throw Object.assign(new Error('No se puede programar una cita en el pasado'), { code: 'VALIDATION' })
      }
      patch.start_time = toISODateString(payload.start_time)
      const duration = payload.duration_minutes ?? 30
      patch.end_time = toISODateString(computeEndTime(payload.start_time, duration))
    }

    if (payload.duration_minutes !== undefined) {
      patch.duration_minutes = payload.duration_minutes
      if (payload.start_time) {
        patch.end_time = toISODateString(computeEndTime(payload.start_time, payload.duration_minutes))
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

    if (payload.start_time || payload.duration_minutes !== undefined) {
      try {
        await cancelReminders(admin, appointmentId)
        await scheduleReminders(admin, appointmentId, 'whatsapp')
      } catch (error) {
        logger.error('[doctorAppointmentsBackendService] reschedule reminders failed', error)
      }
    }

    return updated
  },
}
