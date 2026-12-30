import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { APIRoute } from 'astro'

const APT_ID = '00000000-0000-4000-8000-000000000101'
const OTHER_APT_ID = '00000000-0000-4000-8000-000000000102'

const state = vi.hoisted(() => ({
  authUserId: 'user-patient-1' as string | null,
  adminMfaOk: true,
  tables: {} as Record<string, Array<Record<string, unknown>>>,
}))

vi.mock('@/lib/api-auth', () => ({
  ADMIN_ROLES: ['organization_admin', 'platform_admin', 'admin'],
  isAuthed: (val: unknown) => !(val instanceof Response),
  withAuth: async () => {
    if (!state.authUserId) {
      return new Response(JSON.stringify({ success: false, error: { code: 'UNAUTHENTICATED' } }), { status: 401 })
    }
    return { user: { id: state.authUserId }, supabase: {} }
  },
  withAuthRole: async () => {
    if (!state.authUserId) {
      return new Response(JSON.stringify({ success: false, error: { code: 'UNAUTHENTICATED' } }), { status: 401 })
    }
    if (!state.adminMfaOk) {
      return new Response(JSON.stringify({ success: false, error: { code: 'FORBIDDEN' } }), { status: 403 })
    }
    return { user: { id: state.authUserId }, supabase: {} }
  },
}))

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: () => ({
    from(table: string) {
      const filters: Array<(row: Record<string, unknown>) => boolean> = []
      let maxRows: number | null = null
      const query = {
        select(_cols: string) {
          return query
        },
        eq(field: string, value: unknown) {
          filters.push((row) => row[field] === value)
          return query
        },
        in(field: string, values: unknown[]) {
          filters.push((row) => values.includes(row[field]))
          return query
        },
        is(field: string, value: unknown) {
          filters.push((row) => (row[field] ?? null) === value)
          return query
        },
        not(field: string, op: string, value: unknown) {
          if (op === 'is' && value === null) {
            filters.push((row) => row[field] !== null && row[field] !== undefined)
          }
          return query
        },
        order(_field: string) {
          return query
        },
        limit(count: number) {
          maxRows = count
          return query
        },
        async maybeSingle() {
          const rows = (state.tables[table] ?? []).filter((row) => filters.every((fn) => fn(row)))
          return { data: rows[0] ?? null, error: null }
        },
        then(resolve: (result: unknown) => unknown) {
          const rows = (state.tables[table] ?? []).filter((row) => filters.every((fn) => fn(row)))
          const sliced = maxRows !== null ? rows.slice(0, maxRows) : rows
          return Promise.resolve({ data: sliced, error: null }).then(resolve)
        },
      }
      return query
    },
  }),
}))

import { GET } from './attendance'

async function callEndpoint(queryString: string) {
  return GET({
    request: new Request(`https://app.autamedica.com/api/calls/attendance?${queryString}`),
    locals: { runtime: { env: {} } },
  } as unknown as Parameters<APIRoute>[0])
}

beforeEach(() => {
  state.authUserId = 'user-patient-1'
  state.adminMfaOk = true
  const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000)
  const startIso = twoHoursAgo.toISOString()
  const endIso = new Date(twoHoursAgo.getTime() + 30 * 60 * 1000).toISOString()
  const createdIso = new Date(twoHoursAgo.getTime() - 60 * 1000).toISOString()
  const eventIso = new Date(twoHoursAgo.getTime() + 60 * 1000).toISOString()

  state.tables = {
    profiles: [
      { user_id: 'user-patient-1', role: 'patient', active: true },
      { user_id: 'user-patient-2', role: 'patient', active: true },
      { user_id: 'user-doctor-1', role: 'doctor', active: true },
      { user_id: 'user-doctor-2', role: 'doctor', active: true },
      { user_id: 'user-admin-1', role: 'platform_admin', active: true },
    ],
    patients: [
      { id: 'pat-1', user_id: 'user-patient-1' },
      { id: 'pat-2', user_id: 'user-patient-2' },
    ],
    doctors: [
      { id: 'doc-1', user_id: 'user-doctor-1' },
      { id: 'doc-2', user_id: 'user-doctor-2' },
    ],
    appointments: [
      {
        id: APT_ID,
        patient_id: 'pat-1',
        doctor_id: 'doc-1',
        start_time: startIso,
        end_time: endIso,
        duration_minutes: 30,
        status: 'confirmed',
        type: 'telemedicine',
        meeting_url: null,
        created_at: createdIso,
        deleted_at: null,
      },
      {
        id: OTHER_APT_ID,
        patient_id: 'pat-2',
        doctor_id: 'doc-2',
        start_time: startIso,
        end_time: endIso,
        duration_minutes: 30,
        status: 'confirmed',
        type: 'telemedicine',
        meeting_url: null,
        created_at: createdIso,
        deleted_at: null,
      },
    ],
    calls: [
      {
        id: 'call-101',
        room_id: 'room-101',
        status: 'accepted',
        appointment_id: APT_ID,
        created_at: createdIso,
        accepted_at: startIso,
        ended_at: null,
      },
    ],
    call_events: [
      {
        id: 1,
        call_id: 'call-101',
        at: eventIso,
        type: 'signaling_connected',
        payload: { reporterRole: 'patient' },
      },
    ],
    telemedicine_sessions: [],
    appointment_payments: [{ appointment_id: APT_ID, status: 'approved' }],
    prescriptions: [],
    medical_certificates: [],
    medical_records: [],
    medical_orders: [],
  }
})

describe('GET /api/calls/attendance authorization and classification', () => {
  it('returns 401 for unauthenticated callers and 400 for missing/invalid params', async () => {
    state.authUserId = null
    expect((await callEndpoint(`appointmentId=${APT_ID}`)).status).toBe(401)

    state.authUserId = 'user-patient-1'
    expect((await callEndpoint('')).status).toBe(400)
    expect((await callEndpoint('appointmentId=not-a-uuid')).status).toBe(400)
  })

  it('allows patient to read own appointment attendance and blocks other patients with 403', async () => {
    state.authUserId = 'user-patient-1'
    const ownRes = await callEndpoint(`appointmentId=${APT_ID}`)
    expect(ownRes.status).toBe(200)
    const ownBody = (await ownRes.json()) as { success: boolean; data: { finalState: string; isPaid: boolean } }
    expect(ownBody.success).toBe(true)
    expect(ownBody.data.finalState).toBe('medico_ausente')
    expect(ownBody.data.isPaid).toBe(true)

    const otherRes = await callEndpoint(`appointmentId=${OTHER_APT_ID}`)
    expect(otherRes.status).toBe(403)
  })

  it('allows doctor to read own appointment attendance and blocks other doctors with 403', async () => {
    state.authUserId = 'user-doctor-1'
    expect((await callEndpoint(`appointmentId=${APT_ID}`)).status).toBe(200)
    expect((await callEndpoint(`appointmentId=${OTHER_APT_ID}`)).status).toBe(403)
  })

  it('allows admin to read any appointment and supports roomId lookup with ownership checks', async () => {
    state.authUserId = 'user-admin-1'
    expect((await callEndpoint(`appointmentId=${OTHER_APT_ID}`)).status).toBe(200)

    state.authUserId = 'user-patient-1'
    expect((await callEndpoint('roomId=room-101')).status).toBe(200)

    state.authUserId = 'user-patient-2'
    expect((await callEndpoint('roomId=room-101')).status).toBe(403)
  })
})
