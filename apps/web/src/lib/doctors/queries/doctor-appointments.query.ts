import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database, UUID } from '@autamedica/types'
import { logger } from '@autamedica/shared'
import type { DoctorAppointmentRecord } from '@/lib/doctors/types/appointments'
import {
  attendanceBackendService,
  type AppointmentAttendanceSummary,
} from '@/lib/calls/services/attendance.backend'

type Db = SupabaseClient<Database>

/**
 * Single source of truth for the doctor's agenda read model.
 *
 * Reads directly from `appointments` (same entity the patient sees),
 * includes `payment_pending` so reserved unpaid slots are visible and explained
 * instead of mysteriously blocking times, and enriches each row with the
 * patient's timezone/country and latest payment summary.
 */
export async function listDoctorAppointmentsView(
  supabase: Db,
  doctorId: string,
): Promise<DoctorAppointmentRecord[]> {
  const { data, error } = await supabase
    .from('appointments')
    .select('*')
    .eq('doctor_id', doctorId)
    .is('deleted_at', null)
    .order('start_time', { ascending: true })

  if (error) {
    logger.error('[doctorAppointments.query] list failed', error)
    throw error
  }

  const rows = (data ?? []) as unknown as DoctorAppointmentRecord[]
  if (rows.length === 0) return rows

  const patientIds = [...new Set(rows.map((r) => r.patient_id).filter((id): id is UUID => Boolean(id)))]
  const appointmentIds = rows.map((r) => r.id)

  const [patientsRes, paymentsRes] = await Promise.all([
    patientIds.length > 0
      ? (supabase as unknown as SupabaseClient)
          .from('patients')
          .select('id, timezone, care_country')
          .in('id', patientIds)
      : Promise.resolve({ data: null, error: null }),
    supabase
      .from('appointment_payments')
      .select('appointment_id, status, gross_amount, currency')
      .in('appointment_id', appointmentIds),
  ])

  if (patientsRes.error) {
    logger.warn('[doctorAppointments.query] patient timezone enrichment degraded', patientsRes.error)
  }
  if (paymentsRes.error) {
    logger.warn('[doctorAppointments.query] payment enrichment degraded', paymentsRes.error)
  }

  const patientMeta = new Map<string, { timezone: string | null; care_country: string | null }>()
  for (const p of (patientsRes.data ?? []) as Array<{ id: string; timezone?: string | null; care_country?: string | null }>) {
    patientMeta.set(p.id, {
      timezone: p.timezone ?? null,
      care_country: p.care_country ?? null,
    })
  }

  const paymentMeta = new Map<string, { status: string; gross_amount: number; currency: string }>()
  for (const pay of (paymentsRes.data ?? []) as Array<{ appointment_id: string; status: string; gross_amount: number; currency: string }>) {
    paymentMeta.set(pay.appointment_id, {
      status: pay.status,
      gross_amount: pay.gross_amount,
      currency: pay.currency,
    })
  }

  const attendanceMeta = new Map<string, AppointmentAttendanceSummary>()
  const telemedIds = rows
    .filter((row) => row.type === 'telemedicine' || Boolean(row.meeting_url))
    .slice(0, 100)
    .map((row) => row.id)

  if (telemedIds.length > 0) {
    try {
      const classified = await attendanceBackendService.listAttendanceForAppointmentIds(
        supabase as unknown as SupabaseClient,
        telemedIds,
      )
      for (const [id, record] of classified.entries()) {
        attendanceMeta.set(id, record.summary)
      }
    } catch (attendanceErr) {
      logger.warn('[doctorAppointments.query] attendance enrichment degraded', attendanceErr)
    }
  }

  return rows.map((row) => {
    const pMeta = row.patient_id ? patientMeta.get(row.patient_id) : undefined
    const payMeta = paymentMeta.get(row.id)
    return {
      ...row,
      patient_timezone: pMeta?.timezone ?? null,
      patient_care_country: pMeta?.care_country ?? null,
      payment_status: payMeta?.status ?? null,
      payment_amount: payMeta?.gross_amount ?? null,
      payment_currency: payMeta?.currency ?? null,
      attendance: attendanceMeta.get(row.id) ?? null,
    }
  })
}
