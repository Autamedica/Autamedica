import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import {
  classifyAppointmentAttendance,
  summarizeAttendanceDenominator,
  type AttendanceCallEventInput,
  type AttendanceCallInput,
  type AttendanceClassification,
  type AttendanceClinicalActInput,
  type AttendanceDenominatorSummary,
  type AttendanceTelemedicineSessionInput,
} from '../lib/attendance-classifier'
import { resolveAttendancePolicy, type AttendancePolicyConfig } from '../lib/attendance-policy'

export interface AttendanceAppointmentRow {
  id: string
  patient_id: string | null
  doctor_id: string | null
  start_time: string
  end_time: string | null
  duration_minutes: number | null
  status: string | null
  type: string | null
  meeting_url: string | null
  created_at: string | null
  deleted_at: string | null
}

export interface AppointmentAttendanceSummary {
  liveState: AttendanceClassification['liveState']
  finalState: AttendanceClassification['finalState']
  androidLiveState: AttendanceClassification['androidLiveState']
  overlapSeconds: number
  patientWaitSeconds: number | null
  closedAt: string | null
  closureReason: AttendanceClassification['evidence']['closureReason']
  shouldRealertDoctor: boolean
  shouldAlertAdmin: boolean
  showPatientWaitOptions: boolean
}

export interface AppointmentAttendanceRecord {
  appointment: {
    id: string
    patientId: string | null
    doctorId: string | null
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
  summary: AppointmentAttendanceSummary
}

export interface AttendanceRangeResult {
  items: AppointmentAttendanceRecord[]
  denominator: AttendanceDenominatorSummary
  policy: AttendancePolicyConfig
  evaluatedAt: string
}

export interface AttendanceQaPredicateInput {
  appointment: AttendanceAppointmentRow
  roomIds: string[]
}

export interface AttendanceQueryOptions {
  now?: Date
  runtimeEnv?: Record<string, unknown> | null
  policy?: Partial<AttendancePolicyConfig>
  isAppointmentQa?: (input: AttendanceQaPredicateInput) => boolean
}

const CHUNK_SIZE = 100
const APPROVED_PAYMENT_STATUSES = new Set(['approved', 'paid', 'succeeded'])

export function extractMeetingIdentifier(meetingUrl: string | null | undefined): string | null {
  const trimmed = meetingUrl?.trim() ?? ''
  if (!trimmed) return null
  const lastSegment = trimmed.split('/').pop() ?? ''
  const withoutQuery = lastSegment.split('?')[0] ?? ''
  const clean = withoutQuery.split('#')[0]?.trim() ?? ''
  return clean.length > 0 ? clean : null
}

function chunkValues<T>(values: readonly T[], size = CHUNK_SIZE): T[][] {
  if (values.length === 0) return []
  const chunks: T[][] = []
  for (let i = 0; i < values.length; i += size) {
    chunks.push(values.slice(i, i + size))
  }
  return chunks
}

async function queryInChunks<TRow>(
  ids: readonly string[],
  fetchChunk: (chunk: string[]) => PromiseLike<{ data: unknown[] | null; error: { message?: string; code?: string } | null }>,
  label: string,
  tolerateError = false,
): Promise<TRow[]> {
  const uniqueIds = [...new Set(ids.filter((id) => typeof id === 'string' && id.trim().length > 0))]
  if (uniqueIds.length === 0) return []

  const results: TRow[] = []
  for (const chunk of chunkValues(uniqueIds)) {
    const { data, error } = await fetchChunk(chunk)
    if (error) {
      if (tolerateError) {
        logger.warn(`[attendance.backend] optional query ${label} degraded`, error)
        return results
      }
      throw error
    }
    if (Array.isArray(data)) {
      results.push(...(data as TRow[]))
    }
  }
  return results
}

type RawCallRow = {
  id: string
  room_id: string | null
  status: string
  appointment_id: string | null
  created_at: string
  accepted_at: string | null
  ended_at: string | null
}

type RawCallEventRow = {
  id: number
  call_id: string
  at: string
  type: string
  payload: Record<string, unknown> | null
}

type RawSessionRow = {
  id: string
  appointment_id: string | null
  room_id: string | null
  status: string
  started_at: string | null
  ended_at: string | null
  duration_seconds: number | null
}

type RawPaymentRow = {
  appointment_id: string
  status: string
}

type RawClinicalDocRow = {
  appointment_id: string | null
  status?: string | null
  created_at?: string | null
  deleted_at?: string | null
}

export function toAttendanceSummary(classification: AttendanceClassification): AppointmentAttendanceSummary {
  return {
    liveState: classification.liveState,
    finalState: classification.finalState,
    androidLiveState: classification.androidLiveState,
    overlapSeconds: classification.evidence.overlapSeconds,
    patientWaitSeconds: classification.evidence.patientWaitSeconds,
    closedAt: classification.evidence.closedAt,
    closureReason: classification.evidence.closureReason,
    shouldRealertDoctor: classification.hooks.shouldRealertDoctor,
    shouldAlertAdmin: classification.hooks.shouldAlertAdmin,
    showPatientWaitOptions: classification.hooks.showPatientWaitOptions,
  }
}

async function classifyAppointmentRows(
  admin: SupabaseClient,
  appointments: readonly AttendanceAppointmentRow[],
  options: AttendanceQueryOptions = {},
): Promise<AttendanceRangeResult> {
  const now = options.now ?? new Date()
  const policy = resolveAttendancePolicy(options.runtimeEnv, options.policy)
  const evaluatedAt = now.toISOString()

  if (appointments.length === 0) {
    return {
      items: [],
      denominator: summarizeAttendanceDenominator([]),
      policy,
      evaluatedAt,
    }
  }

  const appointmentIds = appointments.map((row) => row.id)
  const roomIdsFromUrls = appointments
    .map((row) => extractMeetingIdentifier(row.meeting_url))
    .filter((id): id is string => Boolean(id))

  const [
    callsByAppointment,
    callsByRoom,
    sessionsByAppointment,
    sessionsByRoom,
    payments,
    prescriptions,
    certificates,
    medicalRecords,
    medicalOrders,
  ] = await Promise.all([
    queryInChunks<RawCallRow>(
      appointmentIds,
      (chunk) =>
        admin
          .from('calls')
          .select('id, room_id, status, appointment_id, created_at, accepted_at, ended_at')
          .in('appointment_id', chunk),
      'calls_by_appointment',
    ),
    queryInChunks<RawCallRow>(
      roomIdsFromUrls,
      (chunk) =>
        admin
          .from('calls')
          .select('id, room_id, status, appointment_id, created_at, accepted_at, ended_at')
          .in('room_id', chunk),
      'calls_by_room',
      true,
    ),
    queryInChunks<RawSessionRow>(
      appointmentIds,
      (chunk) =>
        admin
          .from('telemedicine_sessions')
          .select('id, appointment_id, room_id, status, started_at, ended_at, duration_seconds')
          .in('appointment_id', chunk),
      'sessions_by_appointment',
      true,
    ),
    queryInChunks<RawSessionRow>(
      roomIdsFromUrls,
      (chunk) =>
        admin
          .from('telemedicine_sessions')
          .select('id, appointment_id, room_id, status, started_at, ended_at, duration_seconds')
          .in('room_id', chunk),
      'sessions_by_room',
      true,
    ),
    queryInChunks<RawPaymentRow>(
      appointmentIds,
      (chunk) =>
        admin
          .from('appointment_payments')
          .select('appointment_id, status')
          .in('appointment_id', chunk),
      'appointment_payments',
      true,
    ),
    queryInChunks<RawClinicalDocRow>(
      appointmentIds,
      (chunk) =>
        admin
          .from('prescriptions')
          .select('appointment_id, status, created_at')
          .in('appointment_id', chunk),
      'prescriptions',
      true,
    ),
    queryInChunks<RawClinicalDocRow>(
      appointmentIds,
      (chunk) =>
        admin
          .from('medical_certificates')
          .select('appointment_id, status, created_at')
          .in('appointment_id', chunk),
      'medical_certificates',
      true,
    ),
    queryInChunks<RawClinicalDocRow>(
      appointmentIds,
      (chunk) =>
        admin
          .from('medical_records')
          .select('appointment_id, created_at, deleted_at')
          .in('appointment_id', chunk),
      'medical_records',
      true,
    ),
    queryInChunks<RawClinicalDocRow>(
      appointmentIds,
      (chunk) =>
        admin
          .from('medical_orders')
          .select('appointment_id, status, created_at')
          .in('appointment_id', chunk),
      'medical_orders',
      true,
    ),
  ])

  const callById = new Map<string, RawCallRow>()
  for (const call of [...callsByAppointment, ...callsByRoom]) {
    callById.set(call.id, call)
  }
  const allCalls = [...callById.values()]
  const allCallIds = allCalls.map((call) => call.id)

  const rawCallEvents = await queryInChunks<RawCallEventRow>(
    allCallIds,
    (chunk) =>
      admin
        .from('call_events')
        .select('id, call_id, at, type, payload')
        .in('call_id', chunk)
        .order('at', { ascending: true }),
    'call_events',
  )

  const eventsByCallId = new Map<string, AttendanceCallEventInput[]>()
  for (const ev of rawCallEvents) {
    const list = eventsByCallId.get(ev.call_id) ?? []
    list.push({
      id: ev.id,
      callId: ev.call_id,
      at: ev.at,
      type: ev.type,
      payload: ev.payload,
    })
    eventsByCallId.set(ev.call_id, list)
  }

  const callsByAppointmentId = new Map<string, RawCallRow[]>()
  const callsByRoomId = new Map<string, RawCallRow[]>()
  for (const call of allCalls) {
    if (call.appointment_id) {
      const list = callsByAppointmentId.get(call.appointment_id) ?? []
      list.push(call)
      callsByAppointmentId.set(call.appointment_id, list)
    }
    if (call.room_id) {
      const list = callsByRoomId.get(call.room_id) ?? []
      list.push(call)
      callsByRoomId.set(call.room_id, list)
    }
  }

  const sessionById = new Map<string, RawSessionRow>()
  for (const session of [...sessionsByAppointment, ...sessionsByRoom]) {
    sessionById.set(session.id, session)
  }
  const sessionsByAppointmentId = new Map<string, RawSessionRow[]>()
  const sessionsByRoomId = new Map<string, RawSessionRow[]>()
  for (const session of sessionById.values()) {
    if (session.appointment_id) {
      const list = sessionsByAppointmentId.get(session.appointment_id) ?? []
      list.push(session)
      sessionsByAppointmentId.set(session.appointment_id, list)
    }
    if (session.room_id) {
      const list = sessionsByRoomId.get(session.room_id) ?? []
      list.push(session)
      sessionsByRoomId.set(session.room_id, list)
    }
  }

  const paymentStatusByAppointment = new Map<string, string>()
  for (const pay of payments) {
    const existing = paymentStatusByAppointment.get(pay.appointment_id)
    const normalized = pay.status.trim().toLowerCase()
    if (!existing || APPROVED_PAYMENT_STATUSES.has(normalized)) {
      paymentStatusByAppointment.set(pay.appointment_id, normalized)
    }
  }

  const actsByAppointment = new Map<string, AttendanceClinicalActInput[]>()
  const addAct = (appointmentId: string | null, act: AttendanceClinicalActInput) => {
    if (!appointmentId) return
    const list = actsByAppointment.get(appointmentId) ?? []
    list.push(act)
    actsByAppointment.set(appointmentId, list)
  }

  for (const row of prescriptions) {
    addAct(row.appointment_id, { kind: 'prescription', status: row.status, createdAt: row.created_at })
  }
  for (const row of certificates) {
    addAct(row.appointment_id, { kind: 'medical_certificate', status: row.status, createdAt: row.created_at })
  }
  for (const row of medicalRecords) {
    addAct(row.appointment_id, {
      kind: 'medical_record',
      createdAt: row.created_at,
      deletedAt: row.deleted_at,
    })
  }
  for (const row of medicalOrders) {
    addAct(row.appointment_id, { kind: 'medical_order', status: row.status, createdAt: row.created_at })
  }

  const items: AppointmentAttendanceRecord[] = appointments.map((row) => {
    const meetingRoomId = extractMeetingIdentifier(row.meeting_url)
    const linkedCallMap = new Map<string, RawCallRow>()
    for (const c of callsByAppointmentId.get(row.id) ?? []) linkedCallMap.set(c.id, c)
    if (meetingRoomId) {
      for (const c of callsByRoomId.get(meetingRoomId) ?? []) linkedCallMap.set(c.id, c)
    }
    const linkedCalls = [...linkedCallMap.values()]

    const linkedCallInputs: AttendanceCallInput[] = linkedCalls.map((c) => ({
      id: c.id,
      roomId: c.room_id,
      status: c.status,
      appointmentId: c.appointment_id,
      createdAt: c.created_at,
      acceptedAt: c.accepted_at,
      endedAt: c.ended_at,
    }))

    const linkedEvents: AttendanceCallEventInput[] = linkedCalls.flatMap(
      (c) => eventsByCallId.get(c.id) ?? [],
    )

    const linkedSessionMap = new Map<string, RawSessionRow>()
    for (const s of sessionsByAppointmentId.get(row.id) ?? []) linkedSessionMap.set(s.id, s)
    if (meetingRoomId) {
      for (const s of sessionsByRoomId.get(meetingRoomId) ?? []) linkedSessionMap.set(s.id, s)
    }
    const linkedSessionInputs: AttendanceTelemedicineSessionInput[] = [...linkedSessionMap.values()].map(
      (s) => ({
        id: s.id,
        appointmentId: s.appointment_id,
        roomId: s.room_id,
        status: s.status,
        startedAt: s.started_at,
        endedAt: s.ended_at,
        durationSeconds: s.duration_seconds,
      }),
    )

    const roomIds = [
      ...new Set(
        [
          meetingRoomId,
          ...linkedCalls.map((c) => c.room_id),
          ...linkedSessionInputs.map((s) => s.roomId),
        ].filter((id): id is string => Boolean(id)),
      ),
    ]

    const paymentStatus = paymentStatusByAppointment.get(row.id) ?? null
    const isPaid = paymentStatus !== null && APPROVED_PAYMENT_STATUSES.has(paymentStatus)
    const isQa = options.isAppointmentQa ? options.isAppointmentQa({ appointment: row, roomIds }) : false

    const classification = classifyAppointmentAttendance({
      appointment: {
        id: row.id,
        startTime: row.start_time,
        endTime: row.end_time,
        durationMinutes: row.duration_minutes,
        status: row.status,
        type: row.type,
        meetingUrl: row.meeting_url,
        isPaid,
        isQa,
      },
      calls: linkedCallInputs,
      callEvents: linkedEvents,
      telemedicineSessions: linkedSessionInputs,
      clinicalActs: actsByAppointment.get(row.id) ?? [],
      now,
      policy,
    })

    return {
      appointment: {
        id: row.id,
        patientId: row.patient_id,
        doctorId: row.doctor_id,
        startTime: row.start_time,
        endTime: row.end_time,
        durationMinutes: row.duration_minutes,
        status: row.status ?? 'scheduled',
        type: row.type,
        paymentStatus,
        isPaid,
        isQa,
      },
      classification,
      summary: toAttendanceSummary(classification),
    }
  })

  return {
    items,
    denominator: summarizeAttendanceDenominator(items.map((item) => item.classification)),
    policy,
    evaluatedAt,
  }
}

export const attendanceBackendService = {
  async resolveAppointmentIdByRoomId(admin: SupabaseClient, roomId: string): Promise<string | null> {
    const trimmed = roomId.trim()
    if (!trimmed) return null

    const { data: callData, error: callError } = await admin
      .from('calls')
      .select('appointment_id')
      .eq('room_id', trimmed)
      .not('appointment_id', 'is', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (callError) {
      logger.warn('[attendance.backend] resolveAppointmentIdByRoomId calls lookup failed', callError)
    } else if (callData?.appointment_id) {
      return String(callData.appointment_id)
    }

    const { data: sessionData, error: sessionError } = await admin
      .from('telemedicine_sessions')
      .select('appointment_id')
      .eq('room_id', trimmed)
      .not('appointment_id', 'is', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (sessionError) {
      logger.warn('[attendance.backend] resolveAppointmentIdByRoomId session lookup failed', sessionError)
      return null
    }

    return sessionData?.appointment_id ? String(sessionData.appointment_id) : null
  },

  async getAppointmentAttendance(
    admin: SupabaseClient,
    appointmentId: string,
    options: AttendanceQueryOptions = {},
  ): Promise<AppointmentAttendanceRecord | null> {
    const { data, error } = await admin
      .from('appointments')
      .select('id, patient_id, doctor_id, start_time, end_time, duration_minutes, status, type, meeting_url, created_at, deleted_at')
      .eq('id', appointmentId)
      .is('deleted_at', null)
      .maybeSingle()

    if (error) throw error
    if (!data) return null

    const result = await classifyAppointmentRows(
      admin,
      [data as AttendanceAppointmentRow],
      options,
    )
    return result.items[0] ?? null
  },

  async listAttendanceForAppointmentIds(
    admin: SupabaseClient,
    appointmentIds: readonly string[],
    options: AttendanceQueryOptions = {},
  ): Promise<Map<string, AppointmentAttendanceRecord>> {
    const rows = await queryInChunks<AttendanceAppointmentRow>(
      appointmentIds,
      (chunk) =>
        admin
          .from('appointments')
          .select('id, patient_id, doctor_id, start_time, end_time, duration_minutes, status, type, meeting_url, created_at, deleted_at')
          .in('id', chunk)
          .is('deleted_at', null),
      'appointments_by_ids',
    )

    const result = await classifyAppointmentRows(admin, rows, options)
    return new Map(result.items.map((item) => [item.appointment.id, item]))
  },

  async listAttendanceForRange(
    admin: SupabaseClient,
    params: AttendanceQueryOptions & {
      fromIso: string
      toIso: string
      doctorId?: string
      patientId?: string
      limit?: number
    },
  ): Promise<AttendanceRangeResult> {
    const limit = Math.min(Math.max(params.limit ?? 500, 1), 1000)

    let query = admin
      .from('appointments')
      .select('id, patient_id, doctor_id, start_time, end_time, duration_minutes, status, type, meeting_url, created_at, deleted_at')
      .is('deleted_at', null)
      .gte('start_time', params.fromIso)
      .lt('start_time', params.toIso)
      .order('start_time', { ascending: false })
      .limit(limit)

    if (params.doctorId) {
      query = query.eq('doctor_id', params.doctorId)
    }
    if (params.patientId) {
      query = query.eq('patient_id', params.patientId)
    }

    const { data, error } = await query
    if (error) throw error

    return classifyAppointmentRows(
      admin,
      (data ?? []) as AttendanceAppointmentRow[],
      params,
    )
  },

  classifyAppointmentRows,
}
