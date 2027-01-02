import { describe, it, expect, vi, beforeEach } from 'vitest'
import { DELETE } from './[id]'

vi.mock('@autamedica/shared', () => {
  const logMock = { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() }
  return { logger: logMock, domainEvents: { emit: vi.fn().mockResolvedValue(undefined) } }
})

vi.mock('@autamedica/auth/server', () => ({
  createServerClientFromRequest: vi.fn(() => ({})),
}))

vi.mock('@autamedica/scheduling', () => ({
  checkConflict: vi.fn(),
  scheduleReminders: vi.fn(),
  cancelReminders: vi.fn().mockResolvedValue(undefined),
  processWaitlist: vi.fn().mockResolvedValue(undefined),
}))

const { repoMock, contextMock } = vi.hoisted(() => ({
  repoMock: {
    findById: vi.fn(),
    cancel: vi.fn(),
  },
  contextMock: { resolve: vi.fn() },
}))

const { restitutionMock } = vi.hoisted(() => ({
  restitutionMock: { fn: vi.fn() },
}))

vi.mock('@/lib/payments/appointment-cancellation-wallet-restitution.service', () => ({
  restituteWalletOnAppointmentCancellation: restitutionMock.fn,
}))

vi.mock('@/lib/supabase', () => ({ createAstroAdminClient: vi.fn(() => ({})) }))
vi.mock('@/lib/patients/api/patient-context', () => ({
  resolvePatientContext: contextMock.resolve,
}))
vi.mock('@/lib/patients/lib/repos/appointments.adapter', () => ({
  createAppointmentAdapter: vi.fn(() => repoMock),
}))

const FUTURE_START = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString()
const SOON_START = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString()
const PAST_START = new Date(Date.now() - 60 * 60 * 1000).toISOString()

function appointment(overrides: Record<string, unknown> = {}) {
  return {
    id: 'apt-1',
    patient_id: 'patient-1',
    doctor_id: 'doctor-1',
    start_time: FUTURE_START,
    end_time: new Date(new Date(FUTURE_START).getTime() + 30 * 60 * 1000).toISOString(),
    status: 'scheduled',
    ...overrides,
  }
}

function call() {
  return DELETE({
    request: new Request('https://example.test/api/patients/appointments/apt-1', { method: 'DELETE' }),
    params: { id: 'apt-1' },
    locals: {},
  } as unknown as Parameters<typeof DELETE>[0])
}

describe('DELETE /api/patients/appointments/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    contextMock.resolve.mockResolvedValue({ patientId: 'patient-1', userId: 'user-1' })
    restitutionMock.fn.mockResolvedValue({
      status: 'not_applicable',
      restoredCents: 0,
      currency: null,
      via: null,
      ledgerId: null,
      paymentCancelled: false,
    })
  })

  it('cancels an allowed appointment with 200', async () => {
    repoMock.findById.mockResolvedValue(appointment())
    repoMock.cancel.mockResolvedValue(appointment({ status: 'cancelled' }))

    const response = await call()
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body.success).toBe(true)
    expect(body.data.status).toBe('cancelled')
    expect(repoMock.cancel).toHaveBeenCalledWith('apt-1', 'patient-1')
  })

  it('still cancels inside the 24h window (the window only affects refunds)', async () => {
    repoMock.findById.mockResolvedValue(appointment({ start_time: SOON_START }))
    repoMock.cancel.mockResolvedValue(appointment({ start_time: SOON_START, status: 'cancelled' }))

    const response = await call()

    expect(response.status).toBe(200)
  })

  it('is idempotent when the appointment is already cancelled', async () => {
    repoMock.findById.mockResolvedValue(appointment({ status: 'cancelled' }))

    const response = await call()
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body.data.status).toBe('cancelled')
    expect(repoMock.cancel).not.toHaveBeenCalled()
  })

  it.each(['completed', 'in_progress', 'no_show'])(
    'answers 409 with a readable reason when the status is %s',
    async (status) => {
      repoMock.findById.mockResolvedValue(appointment({ status }))

      const response = await call()
      const body = await response.json()

      expect(response.status).toBe(409)
      expect(body.error.message).toBe('appointment_not_cancellable')
      expect(repoMock.cancel).not.toHaveBeenCalled()
    },
  )

  it('answers 409 when the appointment already started', async () => {
    repoMock.findById.mockResolvedValue(appointment({ start_time: PAST_START }))

    const response = await call()
    const body = await response.json()

    expect(response.status).toBe(409)
    expect(body.error.message).toBe('appointment_already_started')
    expect(repoMock.cancel).not.toHaveBeenCalled()
  })

  it('answers 409 instead of 500 when the update touches no row', async () => {
    repoMock.findById.mockResolvedValue(appointment())
    repoMock.cancel.mockResolvedValue(null)

    const response = await call()

    expect(response.status).toBe(409)
  })

  it('maps PostgREST "no rows" (PGRST116) to 409', async () => {
    repoMock.findById.mockResolvedValue(appointment())
    repoMock.cancel.mockRejectedValue({ code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' })

    const response = await call()
    const body = await response.json()

    expect(response.status).toBe(409)
    expect(body.error.message).toBe('appointment_not_cancellable')
  })

  it('maps a database rule exception (P0001) to 409 with the technical reason as details', async () => {
    repoMock.findById.mockResolvedValue(appointment())
    repoMock.cancel.mockRejectedValue({ code: 'P0001', message: 'rule_violation' })

    const response = await call()
    const body = await response.json()

    expect(response.status).toBe(409)
    expect(body.error.details.reason).toContain('P0001')
  })

  it('maps a permission denial (42501) to 403', async () => {
    repoMock.findById.mockResolvedValue(appointment())
    repoMock.cancel.mockRejectedValue({ code: '42501', message: 'denied' })

    const response = await call()

    expect(response.status).toBe(403)
  })

  it('returns 404 when the appointment does not belong to the patient', async () => {
    repoMock.findById.mockResolvedValue(null)

    const response = await call()

    expect(response.status).toBe(404)
  })

  it('keeps 500 only for unexpected failures and exposes the details', async () => {
    repoMock.findById.mockResolvedValue(appointment())
    repoMock.cancel.mockRejectedValue(new TypeError('socket closed'))

    const response = await call()
    const body = await response.json()

    expect(response.status).toBe(500)
    expect(body.error.details).toBe('TypeError: socket closed')
  })

  it('includes the wallet restitution result when a paid turn is cancelled (#1570)', async () => {
    repoMock.findById.mockResolvedValue(appointment({ status: 'confirmed' }))
    repoMock.cancel.mockResolvedValue(appointment({ status: 'cancelled' }))
    restitutionMock.fn.mockResolvedValue({
      status: 'restored',
      restoredCents: 600000,
      currency: 'ARS',
      via: 'wallet_credit_grant',
      ledgerId: 'ledger-1',
      paymentCancelled: false,
    })

    const response = await call()
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body.data.walletRestitution).toMatchObject({
      status: 'restored',
      restoredCents: 600000,
      currency: 'ARS',
    })
    expect(restitutionMock.fn).toHaveBeenCalledWith({}, {
      appointmentId: 'apt-1',
      patientId: 'patient-1',
      startTime: FUTURE_START,
    })
  })

  it('still runs restitution on an already-cancelled retry and answers 503 actionable when it fails (#1570)', async () => {
    repoMock.findById.mockResolvedValue(appointment({ status: 'cancelled' }))
    restitutionMock.fn.mockRejectedValue(new Error('wallet_restitution_grant_failed'))

    const response = await call()
    const body = await response.json()

    expect(response.status).toBe(503)
    expect(body.error.message).toBe('appointment_cancelled_wallet_restitution_failed')
    expect(body.error.details).toMatchObject({
      reason: 'wallet_restitution_grant_failed',
      retryable: true,
      support: 'soporte@autamedica.com',
    })
    expect(repoMock.cancel).not.toHaveBeenCalled()
    expect(restitutionMock.fn).toHaveBeenCalledTimes(1)
  })

  it('requires an authenticated patient', async () => {
    contextMock.resolve.mockResolvedValue(null)

    const response = await call()

    expect(response.status).toBe(401)
  })
})
