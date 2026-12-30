/**
 * Configurable policy for live/final appointment attendance classification
 * and maximum patient/doctor wait windows (Issue #1430).
 *
 * Defaults represent an operational proposal that can be tuned via runtime
 * environment variables without code changes or database migrations.
 */

export interface AttendancePolicyConfig {
  /** Minimum verified simultaneous overlap (seconds) required to classify as `atendida`. */
  minOverlapSeconds: number
  /** Tolerated arrival window after scheduled `start_time` (minutes). */
  arrivalToleranceMinutes: number
  /** Patient wait threshold (minutes) that enables the doctor re-alert hook (#1429). */
  patientRealertMinutes: number
  /** Patient wait threshold (minutes) that raises the admin alert and patient wait options. */
  patientAdminAlertMinutes: number
  /** Maximum patient wait (minutes) from max(start, firstPatientPresence) before closing wait. */
  patientMaxWaitMinutes: number
  /** Symmetrical doctor wait window (minutes) from `start_time` before closing `paciente_ausente`. */
  doctorMaxWaitMinutes: number
  /** Gap (seconds) between consecutive events of the same role that splits intervals. */
  sessionGapSplitSeconds: number
  /** Recency threshold (seconds) to consider an open presence interval live without a new event. */
  livePresenceStaleSeconds: number
}

export const DEFAULT_ATTENDANCE_POLICY: Readonly<AttendancePolicyConfig> = Object.freeze({
  minOverlapSeconds: 60,
  arrivalToleranceMinutes: 15,
  patientRealertMinutes: 5,
  patientAdminAlertMinutes: 10,
  patientMaxWaitMinutes: 15,
  doctorMaxWaitMinutes: 15,
  sessionGapSplitSeconds: 180,
  livePresenceStaleSeconds: 120,
})

type RuntimeEnv = Record<string, unknown> | null | undefined

function readPositiveIntEnv(
  runtimeEnv: RuntimeEnv,
  key: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const runtimeRaw = runtimeEnv?.[key]
  const metaEnv = (import.meta as { env?: Record<string, unknown> }).env
  const raw = runtimeRaw ?? metaEnv?.[key]
  if (raw === undefined || raw === null || raw === '') {
    return fallback
  }
  const parsed = Number(raw)
  if (!Number.isFinite(parsed)) {
    return fallback
  }
  const rounded = Math.trunc(parsed)
  if (rounded < min || rounded > max) {
    return fallback
  }
  return rounded
}

/**
 * Resolves the effective attendance policy by merging optional environment
 * overrides and explicit caller overrides over `DEFAULT_ATTENDANCE_POLICY`.
 * Guarantees monotonic wait milestones: `patientRealertMinutes <= patientAdminAlertMinutes <= patientMaxWaitMinutes`.
 */
export function resolveAttendancePolicy(
  runtimeEnv?: RuntimeEnv,
  overrides?: Partial<AttendancePolicyConfig>,
): AttendancePolicyConfig {
  const minOverlapSeconds =
    overrides?.minOverlapSeconds ??
    readPositiveIntEnv(runtimeEnv, 'ATTENDANCE_MIN_OVERLAP_SECONDS', DEFAULT_ATTENDANCE_POLICY.minOverlapSeconds, 1, 3600)

  const arrivalToleranceMinutes =
    overrides?.arrivalToleranceMinutes ??
    readPositiveIntEnv(
      runtimeEnv,
      'ATTENDANCE_ARRIVAL_TOLERANCE_MINUTES',
      DEFAULT_ATTENDANCE_POLICY.arrivalToleranceMinutes,
      1,
      120,
    )

  const patientMaxWaitMinutes =
    overrides?.patientMaxWaitMinutes ??
    readPositiveIntEnv(
      runtimeEnv,
      'ATTENDANCE_PATIENT_MAX_WAIT_MINUTES',
      DEFAULT_ATTENDANCE_POLICY.patientMaxWaitMinutes,
      1,
      120,
    )

  const rawAdminAlert =
    overrides?.patientAdminAlertMinutes ??
    readPositiveIntEnv(
      runtimeEnv,
      'ATTENDANCE_PATIENT_ADMIN_ALERT_MINUTES',
      DEFAULT_ATTENDANCE_POLICY.patientAdminAlertMinutes,
      1,
      120,
    )
  const patientAdminAlertMinutes = Math.min(rawAdminAlert, patientMaxWaitMinutes)

  const rawRealert =
    overrides?.patientRealertMinutes ??
    readPositiveIntEnv(
      runtimeEnv,
      'ATTENDANCE_PATIENT_REALERT_MINUTES',
      DEFAULT_ATTENDANCE_POLICY.patientRealertMinutes,
      1,
      120,
    )
  const patientRealertMinutes = Math.min(rawRealert, patientAdminAlertMinutes)

  const doctorMaxWaitMinutes =
    overrides?.doctorMaxWaitMinutes ??
    readPositiveIntEnv(
      runtimeEnv,
      'ATTENDANCE_DOCTOR_MAX_WAIT_MINUTES',
      DEFAULT_ATTENDANCE_POLICY.doctorMaxWaitMinutes,
      1,
      120,
    )

  const sessionGapSplitSeconds =
    overrides?.sessionGapSplitSeconds ??
    readPositiveIntEnv(
      runtimeEnv,
      'ATTENDANCE_SESSION_GAP_SPLIT_SECONDS',
      DEFAULT_ATTENDANCE_POLICY.sessionGapSplitSeconds,
      15,
      1800,
    )

  const livePresenceStaleSeconds =
    overrides?.livePresenceStaleSeconds ??
    readPositiveIntEnv(
      runtimeEnv,
      'ATTENDANCE_LIVE_PRESENCE_STALE_SECONDS',
      DEFAULT_ATTENDANCE_POLICY.livePresenceStaleSeconds,
      15,
      900,
    )

  return {
    minOverlapSeconds,
    arrivalToleranceMinutes,
    patientRealertMinutes,
    patientAdminAlertMinutes,
    patientMaxWaitMinutes,
    doctorMaxWaitMinutes,
    sessionGapSplitSeconds,
    livePresenceStaleSeconds,
  }
}
