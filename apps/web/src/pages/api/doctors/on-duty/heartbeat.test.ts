import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  admin: vi.fn(),
  resolveDoctor: vi.fn(),
  dutyRead: vi.fn(),
}))

vi.mock('@autamedica/shared', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

vi.mock('@/lib/api-auth', () => ({
  DOCTOR_ROLES: ['doctor'],
  withAuthRole: vi.fn(async () => ({
    user: { id: 'doctor-user' },
    supabase: { rpc: mocks.rpc },
  })),
  isAuthed: (value: unknown) => !(value instanceof Response),
}))

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: mocks.admin,
}))

vi.mock('@/lib/pharmacy/services/pharmacy-on-demand.service', () => ({
  pharmacyOnDemandService: { resolveDoctor: mocks.resolveDoctor },
}))

import { POST } from './heartbeat'

function makeContext(): Parameters<typeof POST>[0] {
  return {
    request: new Request('https://autamedica.test/api/doctors/on-duty/heartbeat', { method: 'POST' }),
    locals: { runtime: { env: {} } },
  } as unknown as Parameters<typeof POST>[0]
}

describe('POST /api/doctors/on-duty/heartbeat', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.admin.mockReturnValue({
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({ maybeSingle: mocks.dutyRead })),
        })),
      })),
    })
    mocks.dutyRead.mockResolvedValue({ data: { is_on_duty: true }, error: null })
    mocks.resolveDoctor.mockResolvedValue({ id: 'doctor-row-id' })
  })

  it('reports a refreshed heartbeat only when the canonical duty RPC updates the row', async () => {
    mocks.rpc.mockResolvedValue({
      data: { success: true, timestamp: '2026-11-29T10:00:00.000Z', updated_rows: 1 },
      error: null,
    })

    const response = await POST(makeContext())
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      success: true,
      data: { timestamp: '2026-11-29T10:00:00.000Z', refreshed: true },
    })
    expect(mocks.rpc).toHaveBeenCalledWith('doctor_heartbeat', { p_doctor_id: 'doctor-row-id' })
  })

  it('does not call the heartbeat RPC for a doctor whose canonical guard is off', async () => {
    mocks.dutyRead.mockResolvedValue({ data: { is_on_duty: false }, error: null })

    const response = await POST(makeContext())
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      success: true,
      data: { refreshed: false },
    })
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('treats a physician who is not on duty as a safe no-op, not a refreshed heartbeat', async () => {
    mocks.rpc.mockResolvedValue({
      data: { success: false, code: 'DOCTOR_NOT_ON_DUTY', updated_rows: 0 },
      error: null,
    })

    const response = await POST(makeContext())
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      success: true,
      data: { refreshed: false },
    })
  })

  it('marks older RPC success without updated row evidence as unverified', async () => {
    mocks.rpc.mockResolvedValue({
      data: { success: true, timestamp: '2026-11-29T10:00:00.000Z' },
      error: null,
    })

    const response = await POST(makeContext())
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      success: true,
      data: { timestamp: '2026-11-29T10:00:00.000Z', refreshed: null },
    })
  })

  it('does not report success when the RPC returns an unexpected failure result', async () => {
    mocks.rpc.mockResolvedValue({
      data: { success: false, code: 'DOCTOR_PENDING_CLINICAL_APPROVAL' },
      error: null,
    })

    const response = await POST(makeContext())
    expect(response.status).toBe(500)
    expect((await response.json()).error.message).toBe('Error al registrar latido de guardia médica')
  })
})
