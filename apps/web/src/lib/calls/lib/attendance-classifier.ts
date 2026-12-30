import {
  DEFAULT_ATTENDANCE_POLICY,
  resolveAttendancePolicy,
  type AttendancePolicyConfig,
} from './attendance-policy'

export type AttendanceRole = 'patient' | 'doctor'

export type AttendanceLiveState =
  | 'esperando_medico'
  | 'esperando_paciente'
  | 'en_atencion'
  | 'sin_presencia'

export type AttendanceFinalState =
  | 'atendida'
  | 'medico_ausente'
  | 'paciente_ausente'
  | 'ambos_ausentes'
  | 'sin_match'
  | 'ambigua'

/** Aligned 1:1 with Android #1500 `LiveAttendanceState` enum. */
export type AndroidLiveAttendanceState =
  | 'WAITING_DOCTOR'
  | 'IN_ATTENDANCE'
  | 'READY_WAITING'
  | 'NONE'

export type AttendanceWaitMilestone =
  | 'doctor_realert_t5'
  | 'admin_alert_t10'
  | 'patient_options_t10'
  | 'wait_closed_t15'

export type AttendanceClinicalActKind =
  | 'prescription'
  | 'medical_certificate'
  | 'medical_record'
  | 'medical_order'

export type AttendanceClosureReason =
  | 'overlap_threshold_met'
  | 'clinical_act_linked'
  | 'patient_wait_timeout_doctor_absent'
  | 'doctor_wait_timeout_patient_absent'
  | 'window_closed_no_presence'
  | 'both_entered_without_overlap'
  | 'partial_overlap_below_threshold'
  | 'unattributed_presence_events'
  | 'unattributed_session_activity'
  | 'completed_without_sufficient_evidence'
  | 'no_show_without_presence_evidence'
  | 'invalid_schedule'
  | 'appointment_cancelled'

export interface AttendanceAppointmentInput {
  id: string
  startTime: string
  endTime?: string | null
  durationMinutes?: number | null
  status?: string | null
  type?: string | null
  meetingUrl?: string | null
  isPaid?: boolean
  isQa?: boolean
}

export interface AttendanceCallInput {
  id: string
  roomId?: string | null
  status: string
  appointmentId?: string | null
  createdAt: string
  acceptedAt?: string | null
  endedAt?: string | null
}

export interface AttendanceCallEventInput {
  id?: string | number | null
  callId: string
  at: string
  type: string
  payload?: Record<string, unknown> | null
}

export interface AttendanceTelemedicineSessionInput {
  id: string
  appointmentId?: string | null
  roomId?: string | null
  status: string
  startedAt?: string | null
  endedAt?: string | null
  durationSeconds?: number | null
}

export interface AttendanceClinicalActInput {
  kind: AttendanceClinicalActKind
  status?: string | null
  createdAt?: string | null
  deletedAt?: string | null
}

export interface PresenceInterval {
  role: AttendanceRole
  startAt: string
  endAt: string
  startMs: number
  endMs: number
  open: boolean
  callId: string
  hadMediaConnection: boolean
}

export interface RolePresenceSummary {
  patientIntervals: PresenceInterval[]
  doctorIntervals: PresenceInterval[]
  firstPatientPresenceAt: string | null
  lastPatientPresenceAt: string | null
  firstDoctorPresenceAt: string | null
  lastDoctorPresenceAt: string | null
  firstPatientPresenceMs: number | null
  lastPatientPresenceMs: number | null
  firstDoctorPresenceMs: number | null
  lastDoctorPresenceMs: number | null
  overlapSeconds: number
  firstOverlapAt: string | null
  lastOverlapAt: string | null
  firstOverlapMs: number | null
  lastOverlapMs: number | null
  patientCurrentlyOpen: boolean
  doctorCurrentlyOpen: boolean
  patientExplicitlyExited: boolean
  unattributedPresenceEvents: number
  totalConsideredEvents: number
}

export interface AttendanceEvidence {
  firstPatientPresenceAt: string | null
  lastPatientPresenceAt: string | null
  firstDoctorPresenceAt: string | null
  lastDoctorPresenceAt: string | null
  patientArrivedWithinTolerance: boolean | null
  doctorArrivedWithinTolerance: boolean | null
  overlapSeconds: number
  patientWaitSeconds: number | null
  patientWaitClockStartedAt: string | null
  closureReason: AttendanceClosureReason | null
  closedAt: string | null
  linkedClinicalActsCount: number
  linkedClinicalActKinds: AttendanceClinicalActKind[]
  unattributedPresenceEvents: number
  unattributedSessionActivity: boolean
  thresholdsUsed: AttendancePolicyConfig
  scheduledStartAt: string | null
  scheduledEndAt: string | null
  arrivalDeadlineAt: string | null
  patientIntervalsCount: number
  doctorIntervalsCount: number
}

export interface AttendanceActionHooks {
  /** Consumable by #1429: true once patient waited >= T+5min without doctor match (no external send here). */
  shouldRealertDoctor: boolean
  doctorRealertEligibleAt: string | null
  /** True once patient wait >= T+10min or paid appointment closed as medico_ausente/sin_match. */
  shouldAlertAdmin: boolean
  adminAlertReason: 'patient_waiting_over_threshold' | 'paid_medico_ausente' | 'paid_sin_match' | null
  /** True once patient wait >= T+10min (or closed at T+15min): show sober keep-waiting / leave options. */
  showPatientWaitOptions: boolean
  /** Consumable by #1428: factual review indicator only (never issues credit/refund here). */
  reviewCandidateForCompensation: boolean
}

export interface AttendanceClassification {
  appointmentId: string
  liveState: AttendanceLiveState | null
  finalState: AttendanceFinalState | null
  androidLiveState: AndroidLiveAttendanceState
  milestonesTriggered: AttendanceWaitMilestone[]
  hooks: AttendanceActionHooks
  evidence: AttendanceEvidence
  isPaid: boolean
  isQa: boolean
  evaluatedAt: string
}

export interface ClassifyAppointmentAttendanceInput {
  appointment: AttendanceAppointmentInput
  calls?: readonly AttendanceCallInput[]
  callEvents?: readonly AttendanceCallEventInput[]
  telemedicineSessions?: readonly AttendanceTelemedicineSessionInput[]
  clinicalActs?: readonly AttendanceClinicalActInput[]
  now?: Date | string | number
  policy?: Partial<AttendancePolicyConfig>
}

export interface AttendanceDenominatorSummary {
  paidTotal: number
  atendida: number
  medico_ausente: number
  paciente_ausente: number
  ambos_ausentes: number
  sin_match: number
  ambigua: number
  liveTotal: number
  qaExcluded: number
  unpaidExcluded: number
  cancelledExcluded: number
  alertsCount: number
}

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS
const CLOCK_SKEW_MS = 60_000
const MAX_IMPLICIT_CALL_DURATION_MS = 4 * HOUR_MS
const EARLY_LIVE_WINDOW_MS = 45 * MINUTE_MS

const TERMINAL_CALL_STATUSES = new Set(['ended', 'canceled', 'declined', 'failed'])
const WAITING_CALL_STATUSES = new Set(['requested', 'ringing', 'accepted', 'connecting'])

const PRESENCE_ENTRY_EVENT_TYPES = new Set([
  'media_acquired',
  'signaling_connected',
  'ice_state_change',
  'peer_connected',
  'first_remote_media',
  'join_succeeded',
  'user_joined',
  'participant_joined',
  'call_connected',
  'quality_report',
  'call_quality_summary',
])

const MEDIA_CONNECTION_EVENT_TYPES = new Set([
  'peer_connected',
  'first_remote_media',
  'quality_report',
  'call_quality_summary',
])

/**
 * Mid-call telemetry/media progression events emitted by an already-active session.
 * These continue an open presence segment even when telemetry intervals exceed
 * `sessionGapSplitSeconds`, whereas fresh entry events after a gap start a new segment.
 */
const CONTINUATION_PRESENCE_EVENT_TYPES = new Set([
  'ice_state_change',
  'peer_connected',
  'first_remote_media',
  'quality_report',
  'call_quality_summary',
])

const PRESENCE_EXIT_EVENT_TYPES = new Set([
  'user_left',
  'participant_left',
  'call_ended',
  'call_disconnected',
])

const VALID_PRESCRIPTION_STATUSES = new Set([
  'signed',
  'sent',
  'dispensed_total',
  'dispensed_partial',
  'issued',
  'completed',
])

const VALID_CERTIFICATE_STATUSES = new Set([
  'signed',
  'issued',
  'sent',
  'active',
  'completed',
])

const INVALID_ORDER_STATUSES = new Set(['draft', 'cancelled', 'canceled', 'revoked'])

function parseTimestampMs(value: Date | string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null
  if (value instanceof Date) {
    const t = value.getTime()
    return Number.isFinite(t) ? t : null
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null
  }
  const trimmed = value.trim()
  if (!trimmed) return null
  const parsed = Date.parse(trimmed)
  return Number.isFinite(parsed) ? parsed : null
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

export function normalizeAttendanceRole(raw: unknown): AttendanceRole | null {
  if (typeof raw !== 'string') return null
  const normalized = raw.trim().toLowerCase()
  if (normalized === 'patient' || normalized === 'guest' || normalized === 'paciente') {
    return 'patient'
  }
  if (normalized === 'doctor' || normalized === 'physician' || normalized === 'medico' || normalized === 'médico') {
    return 'doctor'
  }
  return null
}

export function extractRoleFromCallEventPayload(payload: Record<string, unknown> | null | undefined): AttendanceRole | null {
  const top = asRecord(payload)
  if (!top) return null
  const nested = asRecord(top.payload)
  const candidates: unknown[] = [
    top.reporterRole,
    top.userType,
    top.role,
    nested?.reporterRole,
    nested?.userType,
    nested?.role,
  ]
  for (const candidate of candidates) {
    const role = normalizeAttendanceRole(candidate)
    if (role) return role
  }
  return null
}

type EventKind = 'presence' | 'exit' | 'ignore'

function classifyCallEventKind(type: string, payload: Record<string, unknown> | null | undefined): EventKind {
  const normalizedType = type.trim().toLowerCase()
  if (PRESENCE_EXIT_EVENT_TYPES.has(normalizedType)) {
    return 'exit'
  }
  if (PRESENCE_ENTRY_EVENT_TYPES.has(normalizedType)) {
    return 'presence'
  }
  if (normalizedType === 'debug_log') {
    const top = asRecord(payload)
    const source = typeof top?.source === 'string' ? top.source : ''
    const message = typeof top?.message === 'string' ? top.message : ''
    // CallService debug logs represent RPC creation/status updates, not room presence.
    if (source === 'CallService') return 'ignore'
    if (/desmontando componente de videollamada/i.test(message)) {
      return 'exit'
    }
    if (source === 'UnifiedVideoCall') {
      return 'presence'
    }
    return 'ignore'
  }
  return 'ignore'
}

function mergeTimeRanges(ranges: Array<{ startMs: number; endMs: number }>): Array<{ startMs: number; endMs: number }> {
  if (ranges.length === 0) return []
  const sorted = [...ranges].sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs)
  const merged: Array<{ startMs: number; endMs: number }> = [sorted[0]]
  for (let i = 1; i < sorted.length; i += 1) {
    const current = sorted[i]
    const last = merged[merged.length - 1]
    if (current.startMs <= last.endMs) {
      last.endMs = Math.max(last.endMs, current.endMs)
    } else {
      merged.push({ ...current })
    }
  }
  return merged
}

function computeOverlapBetweenIntervals(
  left: readonly PresenceInterval[],
  right: readonly PresenceInterval[],
): { overlapSeconds: number; firstOverlapMs: number | null; lastOverlapMs: number | null } {
  if (left.length === 0 || right.length === 0) {
    return { overlapSeconds: 0, firstOverlapMs: null, lastOverlapMs: null }
  }

  const mergedLeft = mergeTimeRanges(left.map((item) => ({ startMs: item.startMs, endMs: item.endMs })))
  const mergedRight = mergeTimeRanges(right.map((item) => ({ startMs: item.startMs, endMs: item.endMs })))

  let totalOverlapMs = 0
  let firstOverlapMs: number | null = null
  let lastOverlapMs: number | null = null
  let i = 0
  let j = 0

  while (i < mergedLeft.length && j < mergedRight.length) {
    const a = mergedLeft[i]
    const b = mergedRight[j]
    const start = Math.max(a.startMs, b.startMs)
    const end = Math.min(a.endMs, b.endMs)
    if (end > start) {
      totalOverlapMs += end - start
      if (firstOverlapMs === null || start < firstOverlapMs) firstOverlapMs = start
      if (lastOverlapMs === null || end > lastOverlapMs) lastOverlapMs = end
    }
    if (a.endMs < b.endMs) {
      i += 1
    } else {
      j += 1
    }
  }

  return {
    overlapSeconds: Math.floor(totalOverlapMs / 1000),
    firstOverlapMs,
    lastOverlapMs,
  }
}

export function isVerifiedClinicalAct(act: AttendanceClinicalActInput): boolean {
  if (act.deletedAt) return false
  const status = act.status?.trim().toLowerCase() ?? ''
  switch (act.kind) {
    case 'prescription':
      return VALID_PRESCRIPTION_STATUSES.has(status)
    case 'medical_certificate':
      return VALID_CERTIFICATE_STATUSES.has(status)
    case 'medical_record':
      return true
    case 'medical_order':
      return status.length === 0 || !INVALID_ORDER_STATUSES.has(status)
    default:
      return false
  }
}

export function mapLiveStateToAndroid(
  liveState: AttendanceLiveState | null,
  withinJoinableWindow: boolean,
): AndroidLiveAttendanceState {
  switch (liveState) {
    case 'esperando_medico':
      return 'WAITING_DOCTOR'
    case 'en_atencion':
      return 'IN_ATTENDANCE'
    case 'esperando_paciente':
    case 'sin_presencia':
      return withinJoinableWindow ? 'READY_WAITING' : 'NONE'
    default:
      return 'NONE'
  }
}

interface NormalizedRoleEvent {
  callId: string
  atMs: number
  type: string
  kind: 'presence' | 'exit'
  role: AttendanceRole | null
  isMedia: boolean
  isContinuation: boolean
}

/**
 * Pure, idempotent builder of role-attributed presence intervals from `calls` and `call_events`.
 * Deduplicates repeated events and handles late/out-of-order delivery deterministically.
 */
export function buildRolePresenceIntervals(input: {
  calls: readonly AttendanceCallInput[]
  callEvents: readonly AttendanceCallEventInput[]
  scheduledStartMs: number
  scheduledEndMs: number
  nowMs: number
  policy: AttendancePolicyConfig
}): RolePresenceSummary {
  const { calls, callEvents, scheduledStartMs, scheduledEndMs, nowMs, policy } = input
  const callById = new Map<string, AttendanceCallInput>()
  for (const call of calls) {
    callById.set(call.id, call)
  }

  const minAllowedMs = scheduledStartMs - DAY_MS
  const maxAllowedMs = nowMs + CLOCK_SKEW_MS
  const dedupedMap = new Map<string, NormalizedRoleEvent>()

  for (const rawEvent of callEvents) {
    const kind = classifyCallEventKind(rawEvent.type, rawEvent.payload)
    if (kind === 'ignore') continue

    const atMs = parseTimestampMs(rawEvent.at)
    if (atMs === null || atMs < minAllowedMs || atMs > maxAllowedMs) continue

    const role = extractRoleFromCallEventPayload(rawEvent.payload)
    const normalizedType = rawEvent.type.trim().toLowerCase()
    const dedupKey = `${rawEvent.callId}|${normalizedType}|${atMs}|${role ?? 'unknown'}`

    if (!dedupedMap.has(dedupKey)) {
      dedupedMap.set(dedupKey, {
        callId: rawEvent.callId,
        atMs,
        type: normalizedType,
        kind,
        role,
        isMedia: MEDIA_CONNECTION_EVENT_TYPES.has(normalizedType),
        isContinuation: CONTINUATION_PRESENCE_EVENT_TYPES.has(normalizedType),
      })
    }
  }

  const sortedEvents = [...dedupedMap.values()].sort(
    (a, b) =>
      a.atMs - b.atMs ||
      (a.kind === 'exit' ? 1 : 0) - (b.kind === 'exit' ? 1 : 0) ||
      a.callId.localeCompare(b.callId) ||
      a.type.localeCompare(b.type),
  )

  let unattributedPresenceEvents = 0
  const eventsByCallRole = new Map<string, NormalizedRoleEvent[]>()
  const rolesWithMediaByCall = new Map<string, Set<AttendanceRole>>()

  for (const ev of sortedEvents) {
    if (!ev.role) {
      unattributedPresenceEvents += 1
      continue
    }
    const key = `${ev.callId}|${ev.role}`
    const list = eventsByCallRole.get(key) ?? []
    list.push(ev)
    eventsByCallRole.set(key, list)

    if (ev.isMedia) {
      const roleSet = rolesWithMediaByCall.get(ev.callId) ?? new Set<AttendanceRole>()
      roleSet.add(ev.role)
      rolesWithMediaByCall.set(ev.callId, roleSet)
    }
  }

  const gapSplitMs = policy.sessionGapSplitSeconds * 1000
  const staleMs = policy.livePresenceStaleSeconds * 1000

  type DraftSegment = {
    callId: string
    role: AttendanceRole
    startMs: number
    endMs: number
    explicitExit: boolean
    hadMediaConnection: boolean
    isLatestForCallRole: boolean
  }

  const draftSegments: DraftSegment[] = []

  for (const [key, list] of eventsByCallRole.entries()) {
    const [callId, role] = key.split('|') as [string, AttendanceRole]
    let active: DraftSegment | null = null

    for (const ev of list) {
      if (ev.kind === 'presence') {
        if (!active) {
          active = {
            callId,
            role,
            startMs: ev.atMs,
            endMs: ev.atMs,
            explicitExit: false,
            hadMediaConnection: ev.isMedia,
            isLatestForCallRole: false,
          }
        } else if (
          ev.atMs - active.endMs <= gapSplitMs ||
          (ev.isContinuation && ev.atMs - active.startMs <= MAX_IMPLICIT_CALL_DURATION_MS)
        ) {
          active.endMs = Math.max(active.endMs, ev.atMs)
          active.hadMediaConnection = active.hadMediaConnection || ev.isMedia
        } else {
          active.isLatestForCallRole = false
          draftSegments.push(active)
          active = {
            callId,
            role,
            startMs: ev.atMs,
            endMs: ev.atMs,
            explicitExit: false,
            hadMediaConnection: ev.isMedia,
            isLatestForCallRole: false,
          }
        }
      } else if (ev.kind === 'exit') {
        if (active && ev.atMs >= active.startMs) {
          active.endMs = Math.max(active.endMs, ev.atMs)
          active.explicitExit = true
          active.isLatestForCallRole = false
          draftSegments.push(active)
          active = null
        }
      }
    }

    if (active) {
      active.isLatestForCallRole = true
      draftSegments.push(active)
    }
  }

  // First pass: check whether both roles have an unexited latest segment on the same active call.
  const openRolesByCall = new Map<string, Set<AttendanceRole>>()
  for (const seg of draftSegments) {
    if (seg.explicitExit || !seg.isLatestForCallRole) continue
    const call = callById.get(seg.callId)
    const callStatus = call?.status.trim().toLowerCase() ?? ''
    if (TERMINAL_CALL_STATUSES.has(callStatus)) continue
    const set = openRolesByCall.get(seg.callId) ?? new Set<AttendanceRole>()
    set.add(seg.role)
    openRolesByCall.set(seg.callId, set)
  }

  // Compute earliest patient presence to bound open patient wait liveness cleanly.
  let earliestPatientMs: number | null = null
  for (const seg of draftSegments) {
    if (seg.role === 'patient' && (earliestPatientMs === null || seg.startMs < earliestPatientMs)) {
      earliestPatientMs = seg.startMs
    }
  }
  const patientWaitDeadlineMs =
    earliestPatientMs !== null
      ? Math.max(scheduledStartMs, earliestPatientMs) + policy.patientMaxWaitMinutes * MINUTE_MS
      : scheduledStartMs + policy.patientMaxWaitMinutes * MINUTE_MS
  const doctorWaitDeadlineMs = scheduledStartMs + policy.doctorMaxWaitMinutes * MINUTE_MS

  const patientIntervals: PresenceInterval[] = []
  const doctorIntervals: PresenceInterval[] = []
  let patientCurrentlyOpen = false
  let doctorCurrentlyOpen = false
  let lastPatientSegmentEndMs = -1
  let patientExplicitlyExited = false

  for (const seg of draftSegments) {
    if (seg.role === 'patient' && seg.endMs >= lastPatientSegmentEndMs) {
      lastPatientSegmentEndMs = seg.endMs
      patientExplicitlyExited = seg.explicitExit
    }
    const call = callById.get(seg.callId)
    const callStatus = call?.status.trim().toLowerCase() ?? ''
    const callIsTerminal = TERMINAL_CALL_STATUSES.has(callStatus)
    const callEndedMs = parseTimestampMs(call?.endedAt)
    const mediaRolesOnCall = rolesWithMediaByCall.get(seg.callId)
    const bothRolesHadMedia = Boolean(mediaRolesOnCall?.has('patient') && mediaRolesOnCall?.has('doctor'))
    const openRolesOnCall = openRolesByCall.get(seg.callId)
    const bothRolesOpenOnCall = Boolean(openRolesOnCall?.has('patient') && openRolesOnCall?.has('doctor'))

    let effectiveEndMs = seg.endMs
    let isOpen = false

    if (!seg.explicitExit && seg.isLatestForCallRole) {
      if (
        callIsTerminal &&
        callEndedMs !== null &&
        callEndedMs >= seg.endMs &&
        callEndedMs <= maxAllowedMs &&
        callEndedMs - seg.startMs <= MAX_IMPLICIT_CALL_DURATION_MS &&
        bothRolesHadMedia
      ) {
        // Both roles established media on a cleanly ended call; extend to verified call end.
        effectiveEndMs = callEndedMs
      } else if (!callIsTerminal && nowMs >= seg.endMs) {
        const withinStaleWindow = nowMs - seg.endMs <= staleMs
        const withinMutualLiveCall =
          bothRolesOpenOnCall &&
          bothRolesHadMedia &&
          nowMs - seg.startMs <= MAX_IMPLICIT_CALL_DURATION_MS &&
          (withinStaleWindow || nowMs <= scheduledEndMs)

        if (withinMutualLiveCall) {
          isOpen = true
          effectiveEndMs = nowMs
        } else if (withinStaleWindow) {
          isOpen = true
          effectiveEndMs = Math.max(seg.endMs, nowMs)
        } else if (seg.role === 'patient' && !bothRolesOpenOnCall && nowMs < patientWaitDeadlineMs) {
          // Patient waiting alone in an open room before T+15 does not emit periodic quality_reports.
          isOpen = true
        } else if (seg.role === 'doctor' && !bothRolesOpenOnCall && nowMs < doctorWaitDeadlineMs) {
          // Doctor waiting alone in an open room before arrival tolerance expires.
          isOpen = true
        }
      }
    }

    const interval: PresenceInterval = {
      role: seg.role,
      startAt: new Date(seg.startMs).toISOString(),
      endAt: new Date(effectiveEndMs).toISOString(),
      startMs: seg.startMs,
      endMs: effectiveEndMs,
      open: isOpen,
      callId: seg.callId,
      hadMediaConnection: seg.hadMediaConnection,
    }

    if (seg.role === 'patient') {
      patientIntervals.push(interval)
      if (isOpen) patientCurrentlyOpen = true
    } else {
      doctorIntervals.push(interval)
      if (isOpen) doctorCurrentlyOpen = true
    }
  }

  patientIntervals.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs)
  doctorIntervals.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs)

  const firstPatientPresenceMs = patientIntervals.length > 0 ? patientIntervals[0].startMs : null
  const lastPatientPresenceMs =
    patientIntervals.length > 0 ? Math.max(...patientIntervals.map((item) => item.endMs)) : null
  const firstDoctorPresenceMs = doctorIntervals.length > 0 ? doctorIntervals[0].startMs : null
  const lastDoctorPresenceMs =
    doctorIntervals.length > 0 ? Math.max(...doctorIntervals.map((item) => item.endMs)) : null

  const { overlapSeconds, firstOverlapMs, lastOverlapMs } = computeOverlapBetweenIntervals(
    patientIntervals,
    doctorIntervals,
  )

  return {
    patientIntervals,
    doctorIntervals,
    firstPatientPresenceAt: firstPatientPresenceMs !== null ? new Date(firstPatientPresenceMs).toISOString() : null,
    lastPatientPresenceAt: lastPatientPresenceMs !== null ? new Date(lastPatientPresenceMs).toISOString() : null,
    firstDoctorPresenceAt: firstDoctorPresenceMs !== null ? new Date(firstDoctorPresenceMs).toISOString() : null,
    lastDoctorPresenceAt: lastDoctorPresenceMs !== null ? new Date(lastDoctorPresenceMs).toISOString() : null,
    firstPatientPresenceMs,
    lastPatientPresenceMs,
    firstDoctorPresenceMs,
    lastDoctorPresenceMs,
    overlapSeconds,
    firstOverlapAt: firstOverlapMs !== null ? new Date(firstOverlapMs).toISOString() : null,
    lastOverlapAt: lastOverlapMs !== null ? new Date(lastOverlapMs).toISOString() : null,
    firstOverlapMs,
    lastOverlapMs,
    patientCurrentlyOpen,
    doctorCurrentlyOpen,
    patientExplicitlyExited,
    unattributedPresenceEvents,
    totalConsideredEvents: sortedEvents.length,
  }
}

function buildHooksAndMilestones(params: {
  liveState: AttendanceLiveState | null
  finalState: AttendanceFinalState | null
  isPaid: boolean
  patientWaitSeconds: number | null
  patientWaitClockStartMs: number | null
  policy: AttendancePolicyConfig
}): { milestones: AttendanceWaitMilestone[]; hooks: AttendanceActionHooks } {
  const { liveState, finalState, isPaid, patientWaitSeconds, patientWaitClockStartMs, policy } = params
  const milestones: AttendanceWaitMilestone[] = []

  const realertThresholdSec = policy.patientRealertMinutes * 60
  const adminAlertThresholdSec = policy.patientAdminAlertMinutes * 60
  const maxWaitThresholdSec = policy.patientMaxWaitMinutes * 60

  const isWaitingForDoctor = liveState === 'esperando_medico'
  const closedAsDoctorAbsentOrNoMatch = finalState === 'medico_ausente' || finalState === 'sin_match'

  if (patientWaitSeconds !== null && (isWaitingForDoctor || closedAsDoctorAbsentOrNoMatch)) {
    if (patientWaitSeconds >= realertThresholdSec || finalState === 'medico_ausente') {
      milestones.push('doctor_realert_t5')
    }
    if (patientWaitSeconds >= adminAlertThresholdSec || finalState === 'medico_ausente') {
      milestones.push('admin_alert_t10', 'patient_options_t10')
    }
    if (patientWaitSeconds >= maxWaitThresholdSec || closedAsDoctorAbsentOrNoMatch) {
      milestones.push('wait_closed_t15')
    }
  }

  const shouldRealertDoctor = isWaitingForDoctor && milestones.includes('doctor_realert_t5')
  const doctorRealertEligibleAt =
    patientWaitClockStartMs !== null && milestones.includes('doctor_realert_t5')
      ? new Date(patientWaitClockStartMs + realertThresholdSec * 1000).toISOString()
      : null

  let shouldAlertAdmin = false
  let adminAlertReason: AttendanceActionHooks['adminAlertReason'] = null

  if (isPaid && finalState === 'medico_ausente') {
    shouldAlertAdmin = true
    adminAlertReason = 'paid_medico_ausente'
  } else if (isPaid && finalState === 'sin_match') {
    shouldAlertAdmin = true
    adminAlertReason = 'paid_sin_match'
  } else if (isWaitingForDoctor && milestones.includes('admin_alert_t10')) {
    shouldAlertAdmin = true
    adminAlertReason = 'patient_waiting_over_threshold'
  }

  const showPatientWaitOptions =
    (isWaitingForDoctor && milestones.includes('patient_options_t10')) ||
    closedAsDoctorAbsentOrNoMatch

  const reviewCandidateForCompensation =
    isPaid && (finalState === 'medico_ausente' || finalState === 'sin_match')

  return {
    milestones,
    hooks: {
      shouldRealertDoctor,
      doctorRealertEligibleAt,
      shouldAlertAdmin,
      adminAlertReason,
      showPatientWaitOptions,
      reviewCandidateForCompensation,
    },
  }
}

/**
 * Pure, deterministic, recalculable attendance classifier for a single appointment.
 *
 * Core invariants:
 * - Never classifies as `atendida` without verified overlap >= `minOverlapSeconds` OR a linked clinical act.
 * - `appointments.status === 'completed'` without evidence is always `ambigua`.
 * - Unattributed events or contradictory manual labels (`no_show` without presence evidence) resolve to `ambigua`.
 * - Live states align 1:1 with Android #1500 (`WAITING_DOCTOR` / `IN_ATTENDANCE` / `READY_WAITING` / `NONE`).
 */
export function classifyAppointmentAttendance(
  input: ClassifyAppointmentAttendanceInput,
): AttendanceClassification {
  const policy = resolveAttendancePolicy(undefined, input.policy ?? DEFAULT_ATTENDANCE_POLICY)
  const nowMs = parseTimestampMs(input.now) ?? Date.now()
  const evaluatedAt = new Date(nowMs).toISOString()
  const appointment = input.appointment
  const calls = input.calls ?? []
  const callEvents = input.callEvents ?? []
  const sessions = input.telemedicineSessions ?? []
  const rawActs = input.clinicalActs ?? []

  const verifiedActs = rawActs.filter(isVerifiedClinicalAct)
  const verifiedActKinds = [...new Set(verifiedActs.map((act) => act.kind))]
  const hasClinicalAct = verifiedActs.length > 0
  const isPaid = Boolean(appointment.isPaid)
  const isQa = Boolean(appointment.isQa)
  const appointmentStatus = appointment.status?.trim().toLowerCase() ?? 'scheduled'

  const startMs = parseTimestampMs(appointment.startTime)
  if (startMs === null) {
    return {
      appointmentId: appointment.id,
      liveState: null,
      finalState: 'ambigua',
      androidLiveState: 'NONE',
      milestonesTriggered: [],
      hooks: {
        shouldRealertDoctor: false,
        doctorRealertEligibleAt: null,
        shouldAlertAdmin: false,
        adminAlertReason: null,
        showPatientWaitOptions: false,
        reviewCandidateForCompensation: false,
      },
      evidence: {
        firstPatientPresenceAt: null,
        lastPatientPresenceAt: null,
        firstDoctorPresenceAt: null,
        lastDoctorPresenceAt: null,
        patientArrivedWithinTolerance: null,
        doctorArrivedWithinTolerance: null,
        overlapSeconds: 0,
        patientWaitSeconds: null,
        patientWaitClockStartedAt: null,
        closureReason: 'invalid_schedule',
        closedAt: evaluatedAt,
        linkedClinicalActsCount: verifiedActs.length,
        linkedClinicalActKinds: verifiedActKinds,
        unattributedPresenceEvents: 0,
        unattributedSessionActivity: false,
        thresholdsUsed: policy,
        scheduledStartAt: null,
        scheduledEndAt: null,
        arrivalDeadlineAt: null,
        patientIntervalsCount: 0,
        doctorIntervalsCount: 0,
      },
      isPaid,
      isQa,
      evaluatedAt,
    }
  }

  const durationMinutes =
    typeof appointment.durationMinutes === 'number' && appointment.durationMinutes > 0
      ? appointment.durationMinutes
      : 30
  const scheduledEndMs = parseTimestampMs(appointment.endTime) ?? startMs + durationMinutes * MINUTE_MS
  const arrivalDeadlineMs = startMs + policy.arrivalToleranceMinutes * MINUTE_MS
  const doctorWaitDeadlineMs = startMs + policy.doctorMaxWaitMinutes * MINUTE_MS
  const bothAbsentCloseMs = Math.max(scheduledEndMs, arrivalDeadlineMs)

  const presence = buildRolePresenceIntervals({
    calls,
    callEvents,
    scheduledStartMs: startMs,
    scheduledEndMs,
    nowMs,
    policy,
  })

  const hasPatient = presence.firstPatientPresenceMs !== null
  const hasDoctor = presence.firstDoctorPresenceMs !== null

  const patientArrivedWithinTolerance =
    presence.firstPatientPresenceMs !== null ? presence.firstPatientPresenceMs <= arrivalDeadlineMs : null
  const doctorArrivedWithinTolerance =
    presence.firstDoctorPresenceMs !== null ? presence.firstDoctorPresenceMs <= arrivalDeadlineMs : null

  const patientWaitClockStartMs =
    presence.firstPatientPresenceMs !== null ? Math.max(startMs, presence.firstPatientPresenceMs) : null
  const patientWaitTimeoutMs =
    patientWaitClockStartMs !== null ? patientWaitClockStartMs + policy.patientMaxWaitMinutes * MINUTE_MS : null

  const allCallsTerminal =
    calls.length > 0 && calls.every((call) => TERMINAL_CALL_STATUSES.has(call.status.trim().toLowerCase()))
  const hasConnectedCall = calls.some((call) => call.status.trim().toLowerCase() === 'connected')
  const hasEndedCall = calls.some((call) => call.status.trim().toLowerCase() === 'ended')
  const hasWaitingCall = calls.some((call) => WAITING_CALL_STATUSES.has(call.status.trim().toLowerCase()))
  const hasInProgressSession = sessions.some((s) => s.status.trim().toLowerCase() === 'in_progress')
  const hasCompletedSession = sessions.some((s) => s.status.trim().toLowerCase() === 'completed')
  const hasWaitingSession = sessions.some((s) => s.status.trim().toLowerCase() === 'waiting')

  const unattributedSessionActivity =
    !hasPatient &&
    !hasDoctor &&
    (hasConnectedCall || hasEndedCall || hasInProgressSession || hasCompletedSession || appointmentStatus === 'in_progress')

  const withinJoinableWindow = nowMs >= startMs - EARLY_LIVE_WINDOW_MS && nowMs < bothAbsentCloseMs
  const bothCurrentlyOpen = presence.patientCurrentlyOpen && presence.doctorCurrentlyOpen

  // Compute factual patient wait seconds (stops at overlap start or latest presence/timeout).
  const computePatientWaitSeconds = (
    resolvedFinalState: AttendanceFinalState | null,
    resolvedClosedAtMs: number | null,
  ): number | null => {
    if (patientWaitClockStartMs === null) return null
    if (presence.firstOverlapMs !== null) {
      return Math.max(0, Math.floor((presence.firstOverlapMs - patientWaitClockStartMs) / 1000))
    }
    if (resolvedClosedAtMs !== null) {
      if (presence.patientExplicitlyExited && presence.lastPatientPresenceMs !== null) {
        return Math.max(0, Math.floor((Math.min(presence.lastPatientPresenceMs, nowMs) - patientWaitClockStartMs) / 1000))
      }
      if (resolvedFinalState === 'medico_ausente') {
        const observedEndMs = Math.max(presence.lastPatientPresenceMs ?? resolvedClosedAtMs, resolvedClosedAtMs)
        return Math.max(0, Math.floor((Math.min(observedEndMs, nowMs) - patientWaitClockStartMs) / 1000))
      }
      const fallbackEndMs =
        presence.lastPatientPresenceMs !== null && presence.lastPatientPresenceMs > patientWaitClockStartMs
          ? presence.lastPatientPresenceMs
          : Math.min(resolvedClosedAtMs, patientWaitTimeoutMs ?? resolvedClosedAtMs)
      return Math.max(0, Math.floor((Math.min(fallbackEndMs, nowMs) - patientWaitClockStartMs) / 1000))
    }
    return Math.max(0, Math.floor((nowMs - patientWaitClockStartMs) / 1000))
  }

  let liveState: AttendanceLiveState | null = null
  let finalState: AttendanceFinalState | null = null
  let closureReason: AttendanceClosureReason | null = null
  let closedAtMs: number | null = null

  // 1. Cancelled appointments with no actual care evidence stay neutral (not absent/ambiguous).
  if (
    appointmentStatus === 'cancelled' &&
    !hasClinicalAct &&
    presence.overlapSeconds < policy.minOverlapSeconds
  ) {
    closureReason = 'appointment_cancelled'
    closedAtMs = null
  }
  // 2. Verified active consultation currently underway (live en_atencion).
  else if (bothCurrentlyOpen && !allCallsTerminal && appointmentStatus !== 'completed') {
    liveState = 'en_atencion'
  }
  // 3. Verified clinical act proves attendance even without call_events (e.g. Android or fallback channel).
  else if (hasClinicalAct) {
    finalState = 'atendida'
    closureReason = 'clinical_act_linked'
    const actTimes = verifiedActs
      .map((act) => parseTimestampMs(act.createdAt))
      .filter((t): t is number => t !== null)
    closedAtMs =
      presence.lastOverlapMs ??
      (actTimes.length > 0 ? Math.max(...actTimes) : Math.min(nowMs, scheduledEndMs))
  }
  // 4. Verified simultaneous overlap >= minOverlapSeconds proves attendance.
  else if (presence.overlapSeconds >= policy.minOverlapSeconds) {
    finalState = 'atendida'
    closureReason = 'overlap_threshold_met'
    closedAtMs = presence.lastOverlapMs ?? Math.min(nowMs, scheduledEndMs)
  }
  // 5. Both patient and doctor have verified presence intervals, but overlap < minOverlapSeconds.
  else if (hasPatient && hasDoctor) {
    if (presence.overlapSeconds > 0) {
      // Brief overlap below 60s threshold: stay live if someone is still actively open inside window;
      // once closed/ended, never mark `atendida` or `ausente` -> `ambigua` for review.
      const stillOpenInWindow =
        (presence.patientCurrentlyOpen && patientWaitTimeoutMs !== null && nowMs < patientWaitTimeoutMs) ||
        (presence.doctorCurrentlyOpen && nowMs < doctorWaitDeadlineMs)
      if (stillOpenInWindow && !allCallsTerminal && appointmentStatus !== 'completed') {
        liveState = presence.patientCurrentlyOpen ? 'esperando_medico' : 'esperando_paciente'
      } else {
        finalState = 'ambigua'
        closureReason = 'partial_overlap_below_threshold'
        closedAtMs = Math.min(
          nowMs,
          Math.max(presence.lastOverlapMs ?? startMs, presence.lastPatientPresenceMs ?? startMs, presence.lastDoctorPresenceMs ?? startMs),
        )
      }
    } else {
      // Zero overlap between patient and doctor intervals.
      if (
        presence.patientCurrentlyOpen &&
        patientWaitTimeoutMs !== null &&
        nowMs < patientWaitTimeoutMs &&
        !allCallsTerminal &&
        appointmentStatus !== 'completed'
      ) {
        liveState = 'esperando_medico'
      } else if (
        presence.doctorCurrentlyOpen &&
        nowMs < doctorWaitDeadlineMs &&
        !allCallsTerminal &&
        appointmentStatus !== 'completed'
      ) {
        liveState = 'esperando_paciente'
      } else {
        finalState = 'sin_match'
        closureReason = 'both_entered_without_overlap'
        const latestActivityMs = Math.max(
          presence.lastPatientPresenceMs ?? startMs,
          presence.lastDoctorPresenceMs ?? startMs,
        )
        closedAtMs =
          patientWaitTimeoutMs !== null && nowMs >= patientWaitTimeoutMs
            ? Math.min(nowMs, Math.max(patientWaitTimeoutMs, latestActivityMs))
            : Math.min(nowMs, latestActivityMs)
      }
    }
  }
  // 6. Only patient has verified presence (doctor never entered).
  else if (hasPatient && !hasDoctor) {
    if (appointmentStatus === 'completed') {
      finalState = 'ambigua'
      closureReason = 'completed_without_sufficient_evidence'
      closedAtMs = Math.min(nowMs, Math.max(presence.lastPatientPresenceMs ?? startMs, scheduledEndMs))
    } else if (patientWaitTimeoutMs !== null && nowMs < patientWaitTimeoutMs) {
      liveState = 'esperando_medico'
    } else if (presence.unattributedPresenceEvents > 0) {
      finalState = 'ambigua'
      closureReason = 'unattributed_presence_events'
      closedAtMs = patientWaitTimeoutMs ?? Math.min(nowMs, scheduledEndMs)
    } else {
      finalState = 'medico_ausente'
      closureReason = 'patient_wait_timeout_doctor_absent'
      closedAtMs = patientWaitTimeoutMs ?? Math.min(nowMs, scheduledEndMs)
    }
  }
  // 7. Only doctor has verified presence (patient never entered).
  else if (hasDoctor && !hasPatient) {
    if (appointmentStatus === 'completed') {
      finalState = 'ambigua'
      closureReason = 'completed_without_sufficient_evidence'
      closedAtMs = Math.min(nowMs, Math.max(presence.lastDoctorPresenceMs ?? startMs, scheduledEndMs))
    } else if (nowMs < doctorWaitDeadlineMs) {
      liveState = 'esperando_paciente'
    } else if (presence.unattributedPresenceEvents > 0) {
      finalState = 'ambigua'
      closureReason = 'unattributed_presence_events'
      closedAtMs = doctorWaitDeadlineMs
    } else {
      finalState = 'paciente_ausente'
      closureReason = 'doctor_wait_timeout_patient_absent'
      closedAtMs = doctorWaitDeadlineMs
    }
  }
  // 8. Neither role has verified role-attributed presence.
  else {
    if (appointmentStatus === 'completed') {
      finalState = 'ambigua'
      closureReason = 'completed_without_sufficient_evidence'
      closedAtMs = Math.min(nowMs, scheduledEndMs)
    } else if (appointmentStatus === 'no_show') {
      finalState = 'ambigua'
      closureReason = 'no_show_without_presence_evidence'
      closedAtMs = Math.min(nowMs, bothAbsentCloseMs)
    } else if (presence.unattributedPresenceEvents > 0) {
      if (nowMs >= bothAbsentCloseMs || allCallsTerminal) {
        finalState = 'ambigua'
        closureReason = 'unattributed_presence_events'
        closedAtMs = Math.min(nowMs, bothAbsentCloseMs)
      } else {
        liveState = 'sin_presencia'
      }
    } else if (unattributedSessionActivity) {
      if (nowMs >= bothAbsentCloseMs || allCallsTerminal || hasEndedCall || hasCompletedSession) {
        finalState = 'ambigua'
        closureReason = 'unattributed_session_activity'
        closedAtMs = Math.min(nowMs, bothAbsentCloseMs)
      } else {
        // Live hint aligned with Android #1500 before window closes.
        liveState = hasConnectedCall || hasInProgressSession || appointmentStatus === 'in_progress'
          ? 'en_atencion'
          : 'esperando_medico'
      }
    } else if (nowMs < bothAbsentCloseMs) {
      if (withinJoinableWindow && (hasWaitingSession || hasWaitingCall)) {
        liveState = 'esperando_medico'
      } else {
        liveState = 'sin_presencia'
      }
    } else {
      finalState = 'ambos_ausentes'
      closureReason = 'window_closed_no_presence'
      closedAtMs = bothAbsentCloseMs
    }
  }

  const patientWaitSeconds = computePatientWaitSeconds(finalState, closedAtMs)
  const { milestones, hooks } = buildHooksAndMilestones({
    liveState,
    finalState,
    isPaid,
    patientWaitSeconds,
    patientWaitClockStartMs,
    policy,
  })

  return {
    appointmentId: appointment.id,
    liveState,
    finalState,
    androidLiveState: mapLiveStateToAndroid(liveState, withinJoinableWindow),
    milestonesTriggered: milestones,
    hooks,
    evidence: {
      firstPatientPresenceAt: presence.firstPatientPresenceAt,
      lastPatientPresenceAt: presence.lastPatientPresenceAt,
      firstDoctorPresenceAt: presence.firstDoctorPresenceAt,
      lastDoctorPresenceAt: presence.lastDoctorPresenceAt,
      patientArrivedWithinTolerance,
      doctorArrivedWithinTolerance,
      overlapSeconds: presence.overlapSeconds,
      patientWaitSeconds,
      patientWaitClockStartedAt:
        patientWaitClockStartMs !== null ? new Date(patientWaitClockStartMs).toISOString() : null,
      closureReason,
      closedAt: closedAtMs !== null ? new Date(closedAtMs).toISOString() : null,
      linkedClinicalActsCount: verifiedActs.length,
      linkedClinicalActKinds: verifiedActKinds,
      unattributedPresenceEvents: presence.unattributedPresenceEvents,
      unattributedSessionActivity,
      thresholdsUsed: policy,
      scheduledStartAt: new Date(startMs).toISOString(),
      scheduledEndAt: new Date(scheduledEndMs).toISOString(),
      arrivalDeadlineAt: new Date(arrivalDeadlineMs).toISOString(),
      patientIntervalsCount: presence.patientIntervals.length,
      doctorIntervalsCount: presence.doctorIntervals.length,
    },
    isPaid,
    isQa,
    evaluatedAt,
  }
}

/**
 * Computes the operational day/range denominator over PAID, non-QA, non-cancelled appointments.
 * QA/seeded accounts are strictly excluded from all operational buckets and reported separately.
 */
export function summarizeAttendanceDenominator(
  classifications: readonly AttendanceClassification[],
): AttendanceDenominatorSummary {
  const summary: AttendanceDenominatorSummary = {
    paidTotal: 0,
    atendida: 0,
    medico_ausente: 0,
    paciente_ausente: 0,
    ambos_ausentes: 0,
    sin_match: 0,
    ambigua: 0,
    liveTotal: 0,
    qaExcluded: 0,
    unpaidExcluded: 0,
    cancelledExcluded: 0,
    alertsCount: 0,
  }

  for (const item of classifications) {
    if (item.isQa) {
      summary.qaExcluded += 1
      continue
    }
    if (item.evidence.closureReason === 'appointment_cancelled') {
      summary.cancelledExcluded += 1
      continue
    }
    if (!item.isPaid) {
      summary.unpaidExcluded += 1
      continue
    }

    summary.paidTotal += 1
    if (item.hooks.shouldAlertAdmin) {
      summary.alertsCount += 1
    }

    if (item.finalState) {
      summary[item.finalState] += 1
    } else if (item.liveState) {
      summary.liveTotal += 1
    }
  }

  return summary
}
