import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  rpc: vi.fn(),
  admin: vi.fn(),
  resolveDoctor: vi.fn(),
  mirrorLegacyDuty: vi.fn(),
  readCanonicalDuty: vi.fn(),
}))

vi.mock('@autamedica/shared', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

vi.mock('@/lib/api-auth', () => ({
  DOCTOR_ROLES: ['doctor'],
  withAuthRole: mocks.auth,
  isAuthed: (value: unknown) => !(value instanceof Response),
}))

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: mocks.admin,
}))

vi.mock('@/lib/pharmacy/services/pharmacy-on-demand.service', () => ({
  pharmacyOnDemandService: {
    resolveDoctor: mocks.resolveDoctor,
    toggleDoctorOnDuty: mocks.mirrorLegacyDuty,
    getDoctorOnDutyStatus: mocks.readCanonicalDuty,
  },
}))

import { POST } from './toggle'

function makeContext(onDuty: boolean): Parameters<typeof POST>[0] {
  return {
    request: new Request('https://autamedica.test/api/doctors/on-duty/toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ onDuty }),
    }),
    locals: { runtime: { env: {} } },
  } as unknown as Parameters<typeof POST>[0]
}

describe('POST /api/doctors/on-duty/toggle', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.auth.mockImplementation(async () => ({
      user: { id: 'doctor-user' },
      supabase: { rpc: mocks.rpc },
    }))
    mocks.admin.mockReturnValue({})
    mocks.resolveDoctor.mockResolvedValue({ id: 'doctor-row-id' })
    mocks.mirrorLegacyDuty.mockResolvedValue(undefined)
    mocks.readCanonicalDuty.mockResolvedValue({
      onDuty: true,
      since: '2026-11-29T09:00:00.000Z',
      activeSessionId: 'session-1',
      waitingQueueCount: 0,
    })
  })

  it('activates canonical dispatch duty through the caller-scoped RPC before mirroring legacy state', async () => {
    mocks.rpc.mockResolvedValue({
      data: { success: true, doctor_id: 'doctor-row-id', is_on_duty: true, active_tiers: ['general'] },
      error: null,
    })

    const response = await POST(makeContext(true))

    expect(response.status).toBe(200)
    expect(mocks.rpc).toHaveBeenCalledWith('set_doctor_duty_status', {
      p_doctor_id: 'doctor-row-id',
      p_is_on_duty: true,
      p_active_tiers: ['general'],
    })
    expect(mocks.mirrorLegacyDuty).toHaveBeenCalledWith({}, 'doctor-user', true)
    expect(mocks.readCanonicalDuty).toHaveBeenCalledWith({}, 'doctor-user')
    expect((await response.json()).data.onDuty).toBe(true)
  })

  it('turns canonical duty off and only then mirrors the legacy state', async () => {
    mocks.rpc.mockResolvedValue({
      data: { success: true, doctor_id: 'doctor-row-id', is_on_duty: false, active_tiers: ['general'] },
      error: null,
    })
    mocks.readCanonicalDuty.mockResolvedValue({
      onDuty: false, since: null, activeSessionId: null, waitingQueueCount: 0,
    })

    const response = await POST(makeContext(false))

    expect(response.status).toBe(200)
    expect(mocks.rpc).toHaveBeenCalledWith('set_doctor_duty_status', {
      p_doctor_id: 'doctor-row-id',
      p_is_on_duty: false,
      p_active_tiers: ['general'],
    })
    expect(mocks.mirrorLegacyDuty).toHaveBeenCalledWith({}, 'doctor-user', false)
    expect((await response.json()).data.onDuty).toBe(false)
  })

  it('fails closed on canonical RPC rejection and never writes the legacy duty flag', async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { code: '42501' },
    })

    const response = await POST(makeContext(true))

    expect(response.status).toBe(403)
    expect(mocks.mirrorLegacyDuty).not.toHaveBeenCalled()
    expect(mocks.readCanonicalDuty).not.toHaveBeenCalled()
  })

  it('does not report success when the canonical RPC does not confirm the requested state', async () => {
    mocks.rpc.mockResolvedValue({
      data: { success: true, is_on_duty: false },
      error: null,
    })

    const response = await POST(makeContext(true))

    expect(response.status).toBe(500)
    expect(mocks.mirrorLegacyDuty).not.toHaveBeenCalled()
  })
})
