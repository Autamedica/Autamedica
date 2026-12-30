/**
 * Thin adapter consuming #1430 (PR #1505, merged in main) attendance
 * classifications as proven facts without duplicating its state machine.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  attendanceBackendService,
  type AppointmentAttendanceRecord,
} from '@/lib/calls/services/attendance.backend'
import type { AttendanceClassificationFact } from './unattended-appointment-credit-policy'

export interface AttendanceFactRangeQuery {
  fromIso: string
  toIso: string
  now?: Date
  runtimeEnv?: Record<string, unknown> | null
}

export interface AttendanceFactRangeResult {
  providerAvailable: boolean
  providerSource: 'attendance_backend_1430' | 'injected'
  facts: AttendanceClassificationFact[]
}

export interface AttendanceFactProvider {
  loadForRange(
    admin: SupabaseClient,
    query: AttendanceFactRangeQuery,
  ): Promise<AttendanceFactRangeResult>
}

export function mapAttendanceRecordToFact(
  record: AppointmentAttendanceRecord,
): AttendanceClassificationFact {
  const c = record.classification
  return {
    appointmentId: c.appointmentId,
    liveState: c.liveState,
    finalState: c.finalState,
    isPaid: c.isPaid,
    isQa: c.isQa,
    hooks: {
      reviewCandidateForCompensation: c.hooks.reviewCandidateForCompensation,
    },
    evidence: {
      closedAt: c.evidence.closedAt,
      closureReason: c.evidence.closureReason,
      overlapSeconds: c.evidence.overlapSeconds,
      patientWaitSeconds: c.evidence.patientWaitSeconds,
      linkedClinicalActsCount: c.evidence.linkedClinicalActsCount,
      scheduledEndAt: c.evidence.scheduledEndAt,
    },
  }
}

export function createDefaultAttendanceFactProvider(
  listForRange: typeof attendanceBackendService.listAttendanceForRange = attendanceBackendService.listAttendanceForRange,
): AttendanceFactProvider {
  return {
    async loadForRange(
      admin: SupabaseClient,
      query: AttendanceFactRangeQuery,
    ): Promise<AttendanceFactRangeResult> {
      const rangeResult = await listForRange(admin, {
        fromIso: query.fromIso,
        toIso: query.toIso,
        now: query.now,
        runtimeEnv: query.runtimeEnv,
      })

      return {
        providerAvailable: true,
        providerSource: 'attendance_backend_1430',
        facts: rangeResult.items.map(mapAttendanceRecordToFact),
      }
    },
  }
}
