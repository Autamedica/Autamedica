import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import { ADMIN_ROLES, isAuthed, withAuth, withAuthRole } from '@/lib/api-auth'
import { badRequest, forbidden, internalError, jsonOk, notFound } from '@/lib/api-helpers'
import { createAstroAdminClient } from '@/lib/supabase'
import { attendanceBackendService } from '@/lib/calls/services/attendance.backend'

export const prerender = false

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ADMIN_ROLE_SET = new Set<string>(ADMIN_ROLES)

/**
 * Authorized live/final attendance endpoint for a single appointment:
 * - Admin (`admin`, `platform_admin`, `organization_admin` with MFA): any appointment.
 * - Patient: strictly their own appointment (`appointment.patient_id === patient.id`).
 * - Doctor: strictly their own appointment (`appointment.doctor_id === doctor.id`).
 */
export const GET: APIRoute = async ({ request, locals }) => {
  const auth = await withAuth(request, locals)
  if (!isAuthed(auth)) return auth

  const url = new URL(request.url)
  const rawAppointmentId = url.searchParams.get('appointmentId')?.trim() ?? ''
  const rawRoomId = url.searchParams.get('roomId')?.trim() ?? ''

  if (!rawAppointmentId && !rawRoomId) {
    return badRequest('appointment_id_or_room_id_required')
  }

  if (rawAppointmentId && !UUID_PATTERN.test(rawAppointmentId)) {
    return badRequest('invalid_appointment_id')
  }

  try {
    const admin = createAstroAdminClient(locals.runtime?.env) as unknown as SupabaseClient

    const { data: profile, error: profileError } = await admin
      .from('profiles')
      .select('role, active')
      .eq('user_id', auth.user.id)
      .maybeSingle()

    if (profileError || !profile?.active || !profile.role) {
      return forbidden('account_inactive_or_missing_role')
    }

    const role = String(profile.role)
    const isAdminCaller = ADMIN_ROLE_SET.has(role)

    if (isAdminCaller) {
      const adminAuth = await withAuthRole(request, ADMIN_ROLES, locals)
      if (!isAuthed(adminAuth)) return adminAuth
    } else if (role !== 'patient' && role !== 'doctor') {
      return forbidden('role_not_authorized')
    }

    const appointmentId =
      rawAppointmentId || (await attendanceBackendService.resolveAppointmentIdByRoomId(admin, rawRoomId))

    if (!appointmentId) {
      return notFound('appointment_not_found')
    }

    const record = await attendanceBackendService.getAppointmentAttendance(admin, appointmentId, {
      runtimeEnv: locals.runtime?.env,
    })

    if (!record) {
      return notFound('appointment_not_found')
    }

    if (!isAdminCaller) {
      if (role === 'patient') {
        const { data: patient, error: patientError } = await admin
          .from('patients')
          .select('id')
          .eq('user_id', auth.user.id)
          .maybeSingle()

        if (patientError || !patient?.id || record.appointment.patientId !== patient.id) {
          return forbidden('appointment_access_denied')
        }
      } else if (role === 'doctor') {
        const { data: doctor, error: doctorError } = await admin
          .from('doctors')
          .select('id')
          .eq('user_id', auth.user.id)
          .maybeSingle()

        if (doctorError || !doctor?.id || record.appointment.doctorId !== doctor.id) {
          return forbidden('appointment_access_denied')
        }
      }
    }

    return jsonOk({
      appointmentId: record.appointment.id,
      startTime: record.appointment.startTime,
      endTime: record.appointment.endTime,
      appointmentStatus: record.appointment.status,
      isPaid: record.appointment.isPaid,
      liveState: record.classification.liveState,
      finalState: record.classification.finalState,
      androidLiveState: record.classification.androidLiveState,
      milestonesTriggered: record.classification.milestonesTriggered,
      hooks: record.classification.hooks,
      evidence: record.classification.evidence,
      evaluatedAt: record.classification.evaluatedAt,
    })
  } catch (error) {
    logger.error('[api/calls/attendance] GET failed', error)
    return internalError('attendance_lookup_failed')
  }
}
