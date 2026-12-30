import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import {
  classifyAccountQa,
  isUndefinedColumnError,
  matchesQaScope,
  normalizeQaScope,
  type QaScopeFilter,
} from '@/lib/admin/country-qa-governance'
import {
  attendanceBackendService,
  type AttendanceAppointmentRow,
} from '@/lib/calls/services/attendance.backend'
import {
  summarizeAttendanceDenominator,
  type AttendanceClassification,
  type AttendanceDenominatorSummary,
} from '@/lib/calls/lib/attendance-classifier'
import { resolveAttendancePolicy, type AttendancePolicyConfig } from '@/lib/calls/lib/attendance-policy'

const TEST_ROOM_PATTERN = /(^|[-_])(test|instrumented|smoke|e2e)([-_]|$)/i
const CHUNK_SIZE = 100

type ProfileQaRow = {
  user_id: string
  email?: string | null
  is_qa?: boolean | null
  qa_marked_at?: string | null
}

type PatientQaRow = {
  id: string
  user_id: string | null
}

type DoctorQaRow = {
  id: string
  user_id: string | null
  refeps_id?: string | null
  license_number?: string | null
}

export interface AdminAttendanceItem {
  appointmentId: string
  appointmentRef: string
  startTime: string
  endTime: string | null
  durationMinutes: number | null
  appointmentStatus: string
  appointmentType: string | null
  paymentStatus: string | null
  isPaid: boolean
  isQa: boolean
  liveState: AttendanceClassification['liveState']
  finalState: AttendanceClassification['finalState']
  androidLiveState: AttendanceClassification['androidLiveState']
  milestonesTriggered: AttendanceClassification['milestonesTriggered']
  hooks: AttendanceClassification['hooks']
  evidence: AttendanceClassification['evidence']
}

export interface AdminAttendanceReport {
  range: {
    from: string
    to: string
    period: string
    timeZone: string
  }
  qaScope: QaScopeFilter
  policy: AttendancePolicyConfig
  denominator: AttendanceDenominatorSummary
  alerts: AdminAttendanceItem[]
  items: AdminAttendanceItem[]
  generatedAt: string
}

function chunkIds(ids: readonly string[]): string[][] {
  const unique = [...new Set(ids.filter((id) => Boolean(id)))]
  const chunks: string[][] = []
  for (let i = 0; i < unique.length; i += CHUNK_SIZE) {
    chunks.push(unique.slice(i, i + CHUNK_SIZE))
  }
  return chunks
}

async function readProfilesByUserIdsCompat(
  admin: SupabaseClient,
  userIds: readonly string[],
): Promise<Map<string, ProfileQaRow>> {
  const map = new Map<string, ProfileQaRow>()
  for (const chunk of chunkIds(userIds)) {
    const res = await admin
      .from('profiles')
      .select('user_id, email, is_qa, qa_marked_at')
      .in('user_id', chunk)

    if (res.error) {
      if (isUndefinedColumnError(res.error)) {
        const fallback = await admin
          .from('profiles')
          .select('user_id, email')
          .in('user_id', chunk)
        if (fallback.error) {
          logger.warn('[attendance-admin] profiles fallback lookup failed', fallback.error)
          continue
        }
        for (const row of (fallback.data ?? []) as ProfileQaRow[]) {
          map.set(row.user_id, row)
        }
        continue
      }
      logger.warn('[attendance-admin] profiles lookup failed', res.error)
      continue
    }

    for (const row of (res.data ?? []) as ProfileQaRow[]) {
      map.set(row.user_id, row)
    }
  }
  return map
}

/**
 * Resolves QA patient & doctor IDs using the canonical admin QA governance criterion
 * (`classifyAccountQa` from `country-qa-governance.ts`, matching `executive-kpis.ts`).
 */
async function resolveQaAccountSets(
  admin: SupabaseClient,
  appointments: readonly AttendanceAppointmentRow[],
  nowMs: number,
): Promise<{ qaPatientIds: Set<string>; qaDoctorIds: Set<string> }> {
  const patientIds = appointments
    .map((a) => a.patient_id)
    .filter((id): id is string => Boolean(id))
  const doctorIds = appointments
    .map((a) => a.doctor_id)
    .filter((id): id is string => Boolean(id))

  const patientRows: PatientQaRow[] = []
  for (const chunk of chunkIds(patientIds)) {
    const { data, error } = await admin
      .from('patients')
      .select('id, user_id')
      .in('id', chunk)
    if (error) {
      logger.warn('[attendance-admin] patients QA lookup degraded', error)
      break
    }
    if (Array.isArray(data)) patientRows.push(...(data as PatientQaRow[]))
  }

  const doctorRows: DoctorQaRow[] = []
  for (const chunk of chunkIds(doctorIds)) {
    const { data, error } = await admin
      .from('doctors')
      .select('id, user_id, refeps_id, license_number')
      .in('id', chunk)
    if (error) {
      logger.warn('[attendance-admin] doctors QA lookup degraded', error)
      break
    }
    if (Array.isArray(data)) doctorRows.push(...(data as DoctorQaRow[]))
  }

  const userIds = [
    ...patientRows.map((p) => p.user_id).filter((id): id is string => Boolean(id)),
    ...doctorRows.map((d) => d.user_id).filter((id): id is string => Boolean(id)),
  ]
  const profileByUserId = await readProfilesByUserIdsCompat(admin, userIds)

  const qaPatientIds = new Set<string>()
  for (const pat of patientRows) {
    const prof = pat.user_id ? profileByUserId.get(pat.user_id) : undefined
    if (
      classifyAccountQa(
        {
          isQaFlag: prof?.is_qa,
          qaMarkedAt: prof?.qa_marked_at,
          email: prof?.email,
        },
        nowMs,
      ).isQa
    ) {
      qaPatientIds.add(pat.id)
    }
  }

  const qaDoctorIds = new Set<string>()
  for (const doc of doctorRows) {
    const prof = doc.user_id ? profileByUserId.get(doc.user_id) : undefined
    if (
      classifyAccountQa(
        {
          isQaFlag: prof?.is_qa,
          qaMarkedAt: prof?.qa_marked_at,
          email: prof?.email,
          refepsId: doc.refeps_id,
          licenseNumber: doc.license_number,
        },
        nowMs,
      ).isQa
    ) {
      qaDoctorIds.add(doc.id)
    }
  }

  return { qaPatientIds, qaDoctorIds }
}

function toAdminAttendanceItem(record: {
  appointment: {
    id: string
    startTime: string
    endTime: string | null
    durationMinutes: number | null
    status: string
    type: string | null
    paymentStatus: string | null
    isPaid: boolean
    isQa: boolean
  }
  classification: AttendanceClassification
}): AdminAttendanceItem {
  return {
    appointmentId: record.appointment.id,
    appointmentRef: `${record.appointment.id.slice(0, 8)}...`,
    startTime: record.appointment.startTime,
    endTime: record.appointment.endTime,
    durationMinutes: record.appointment.durationMinutes,
    appointmentStatus: record.appointment.status,
    appointmentType: record.appointment.type,
    paymentStatus: record.appointment.paymentStatus,
    isPaid: record.appointment.isPaid,
    isQa: record.appointment.isQa,
    liveState: record.classification.liveState,
    finalState: record.classification.finalState,
    androidLiveState: record.classification.androidLiveState,
    milestonesTriggered: record.classification.milestonesTriggered,
    hooks: record.classification.hooks,
    evidence: record.classification.evidence,
  }
}

export const attendanceAdminService = {
  async getAdminAttendanceReport(
    admin: SupabaseClient,
    params: {
      fromIso: string
      toIso: string
      period: string
      timeZone: string
      qaScope?: string | null
      now?: Date
      runtimeEnv?: Record<string, unknown> | null
      limit?: number
    },
  ): Promise<AdminAttendanceReport> {
    const now = params.now ?? new Date()
    const qaScope = normalizeQaScope(params.qaScope)
    const policy = resolveAttendancePolicy(params.runtimeEnv)
    const limit = Math.min(Math.max(params.limit ?? 300, 1), 1000)

    const { data, error } = await admin
      .from('appointments')
      .select('id, patient_id, doctor_id, start_time, end_time, duration_minutes, status, type, meeting_url, created_at, deleted_at')
      .is('deleted_at', null)
      .gte('start_time', params.fromIso)
      .lt('start_time', params.toIso)
      .order('start_time', { ascending: false })
      .limit(limit)

    if (error) throw error

    const rows = (data ?? []) as AttendanceAppointmentRow[]
    const { qaPatientIds, qaDoctorIds } = await resolveQaAccountSets(admin, rows, now.getTime())

    const evaluated = await attendanceBackendService.classifyAppointmentRows(admin, rows, {
      now,
      runtimeEnv: params.runtimeEnv,
      policy,
      isAppointmentQa: ({ appointment, roomIds }) =>
        Boolean(
          (appointment.patient_id && qaPatientIds.has(appointment.patient_id)) ||
          (appointment.doctor_id && qaDoctorIds.has(appointment.doctor_id)) ||
          roomIds.some((roomId) => TEST_ROOM_PATTERN.test(roomId)),
        ),
    })

    const allAdminItems = evaluated.items.map(toAdminAttendanceItem)
    const visibleItems = allAdminItems.filter((item) => matchesQaScope(item.isQa, qaScope))

    // Operational denominator ALWAYS excludes QA accounts (even when viewing qaScope=all).
    const denominator = summarizeAttendanceDenominator(
      evaluated.items.map((item) => item.classification),
    )

    // Alerts highlight non-QA paid medico_ausente / sin_match or live patient waiting >= T+10min.
    const alerts = allAdminItems.filter((item) => !item.isQa && item.hooks.shouldAlertAdmin)

    return {
      range: {
        from: params.fromIso,
        to: params.toIso,
        period: params.period,
        timeZone: params.timeZone,
      },
      qaScope,
      policy: evaluated.policy,
      denominator,
      alerts,
      items: visibleItems,
      generatedAt: evaluated.evaluatedAt,
    }
  },
}
