import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { APIRoute } from 'astro'

const state = vi.hoisted(() => ({
  authorizedAdmin: true,
  tables: {} as Record<string, Array<Record<string, unknown>>>,
}))

vi.mock('@/lib/api-auth', () => ({
  ADMIN_ROLES: ['organization_admin', 'platform_admin', 'admin'],
  isAuthed: (val: unknown) => !(val instanceof Response),
  withAuthRole: async () => {
    if (!state.authorizedAdmin) {
      return new Response(JSON.stringify({ success: false, error: { code: 'FORBIDDEN' } }), { status: 403 })
    }
    return {
      user: { id: 'admin-user-1', user_metadata: {} },
      supabase: {},
    }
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
        gte(field: string, value: string) {
          filters.push((row) => String(row[field] ?? '') >= value)
          return query
        },
        lt(field: string, value: string) {
          filters.push((row) => String(row[field] ?? '') < value)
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

async function callAdminAttendance(qs = 'period=7d') {
  return GET({
    request: new Request(`https://admin.autamedica.com/api/admin/attendance?${qs}`),
    locals: { locale: 'es', runtime: { env: {} } },
  } as unknown as Parameters<APIRoute>[0])
}

beforeEach(() => {
  state.authorizedAdmin = true
  const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000)
  const startIso = twoHoursAgo.toISOString()
  const endIso = new Date(twoHoursAgo.getTime() + 30 * 60 * 1000).toISOString()
  const eventAt = new Date(twoHoursAgo.getTime() + 60 * 1000).toISOString()

  state.tables = {
    profiles: [
      { user_id: 'u-pat-real', email: 'patient.real@autamedica.org', is_qa: false, qa_marked_at: null },
      { user_id: 'u-doc-real', email: 'doctor.real@autamedica.org', is_qa: false, qa_marked_at: null },
      { user_id: 'u-pat-qa', email: 'qa+patient@autamedica.test', is_qa: true, qa_marked_at: '2026-12-01T00:00:00Z' },
    ],
    patients: [
      { id: 'pat-real', user_id: 'u-pat-real' },
      { id: 'pat-qa', user_id: 'u-pat-qa' },
    ],
    doctors: [
      { id: 'doc-real', user_id: 'u-doc-real', refeps_id: null, license_number: 'MN-998877' },
    ],
    appointments: [
      {
        id: '00000000-0000-4000-8000-000000000201',
        patient_id: 'pat-real',
        doctor_id: 'doc-real',
        start_time: startIso,
        end_time: endIso,
        duration_minutes: 30,
        status: 'confirmed',
        type: 'telemedicine',
        meeting_url: null,
        created_at: startIso,
        deleted_at: null,
      },
      {
        id: '00000000-0000-4000-8000-000000000202',
        patient_id: 'pat-qa',
        doctor_id: 'doc-real',
        start_time: startIso,
        end_time: endIso,
        duration_minutes: 30,
        status: 'confirmed',
        type: 'telemedicine',
        meeting_url: null,
        created_at: startIso,
        deleted_at: null,
      },
    ],
    calls: [
      {
        id: 'call-real',
        room_id: 'room-real-1',
        status: 'accepted',
        appointment_id: '00000000-0000-4000-8000-000000000201',
        created_at: startIso,
        accepted_at: startIso,
        ended_at: null,
      },
      {
        id: 'call-qa',
        room_id: 'room-qa-1',
        status: 'accepted',
        appointment_id: '00000000-0000-4000-8000-000000000202',
        created_at: startIso,
        accepted_at: startIso,
        ended_at: null,
      },
    ],
    call_events: [
      {
        id: 1,
        call_id: 'call-real',
        at: eventAt,
        type: 'signaling_connected',
        payload: { reporterRole: 'patient' },
      },
      {
        id: 2,
        call_id: 'call-qa',
        at: eventAt,
        type: 'signaling_connected',
        payload: { reporterRole: 'patient' },
      },
    ],
    telemedicine_sessions: [],
    appointment_payments: [
      { appointment_id: '00000000-0000-4000-8000-000000000201', status: 'approved' },
      { appointment_id: '00000000-0000-4000-8000-000000000202', status: 'approved' },
    ],
    prescriptions: [],
    medical_certificates: [],
    medical_records: [],
    medical_orders: [],
  }
})

describe('GET /api/admin/attendance', () => {
  it('blocks non-admin callers with 403 and rejects invalid filters with 400', async () => {
    state.authorizedAdmin = false
    expect((await callAdminAttendance()).status).toBe(403)

    state.authorizedAdmin = true
    expect((await callAdminAttendance('qaScope=invalid')).status).toBe(400)
    expect((await callAdminAttendance('period=decade')).status).toBe(400)
  })

  it('excludes QA accounts from operational denominator and alerts while surfacing paid medico_ausente', async () => {
    const res = await callAdminAttendance('period=7d&qaScope=real_only')
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      success: boolean
      data: {
        denominator: { paidTotal: number; medico_ausente: number; qaExcluded: number; alertsCount: number }
        alerts: Array<{ appointmentId: string; finalState: string; isQa: boolean }>
        items: Array<{ appointmentId: string; isQa: boolean; finalState: string }>
      }
    }

    expect(body.success).toBe(true)
    expect(body.data.denominator.paidTotal).toBe(1)
    expect(body.data.denominator.medico_ausente).toBe(1)
    expect(body.data.denominator.qaExcluded).toBe(1)
    expect(body.data.denominator.alertsCount).toBe(1)
    expect(body.data.items).toHaveLength(1)
    expect(body.data.items[0].appointmentId).toBe('00000000-0000-4000-8000-000000000201')
    expect(body.data.items[0].isQa).toBe(false)
    expect(body.data.alerts).toHaveLength(1)
    expect(body.data.alerts[0].finalState).toBe('medico_ausente')
  })
})
