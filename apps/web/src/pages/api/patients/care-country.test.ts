import { describe, it, expect, vi, beforeEach } from 'vitest'
import { POST } from './care-country'

const { contextMock } = vi.hoisted(() => ({ contextMock: { resolve: vi.fn() } }))

vi.mock('@/lib/patients/api/patient-context', () => ({
  resolvePatientContext: contextMock.resolve,
}))
vi.mock('@/lib/supabase', () => ({
  createAstroBearerClient: vi.fn(),
  createAstroServerClientFromRequest: vi.fn(),
}))

function makeSupabase(rpcResult: { data: unknown; error: unknown }) {
  const eq = vi.fn().mockResolvedValue({ error: null })
  const update = vi.fn(() => ({ eq }))
  return {
    rpc: vi.fn().mockResolvedValue(rpcResult),
    from: vi.fn(() => ({ update })),
  }
}

function call(
  supabase: ReturnType<typeof makeSupabase>,
  country: string,
  extraBody: Record<string, unknown> = {},
) {
  return POST({
    request: new Request('https://example.test/api/patients/care-country', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ care_country: country, ...extraBody }),
    }),
    locals: { supabase },
  } as unknown as Parameters<typeof POST>[0])
}

describe('POST /api/patients/care-country (profile normal flow)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    contextMock.resolve.mockResolvedValue({
      patientId: 'patient-1',
      userId: 'user-1',
      careCountry: 'AR',
      timezone: null,
    })
  })

  it('changes the care country with 200 and never rate limits in normal use', async () => {
    for (const country of ['BR', 'BR', 'BR']) {
      const supabase = makeSupabase({ data: country, error: null })

      const response = await call(supabase, country)
      const body = await response.json()

      expect(response.status).toBe(200)
      expect(body.data.care_country).toBe(country)
      expect(body.data.currency).toBe('BRL')
    }
  })

  it('answers 409 when a visit is active so the portal can explain why', async () => {
    const supabase = makeSupabase({ data: null, error: { code: '55000', message: 'care_country_visit_active' } })

    const response = await call(supabase, 'BR')
    const body = await response.json()

    expect(response.status).toBe(409)
    expect(body.error.message).toBe('care_country_visit_active')
    expect(body.error.details).toEqual({
      reason: 'guardia_in_progress',
      rpc_code: 'care_country_visit_active',
      can_cancel_pending_dispatch: false,
    })
  })

  it('answers 409 with cancel action metadata for a pending_payment guardia dispatch', async () => {
    const supabase = makeSupabase({
      data: null,
      error: { code: '55000', message: 'care_country_dispatch_pending_payment' },
    })

    const response = await call(supabase, 'BR')
    const body = await response.json()

    expect(response.status).toBe(409)
    expect(body.error.message).toBe('care_country_dispatch_pending_payment')
    expect(body.error.details).toEqual({
      reason: 'dispatch_pending_payment',
      rpc_code: 'care_country_dispatch_pending_payment',
      can_cancel_pending_dispatch: true,
    })
  })

  it('answers 409 with specific reason for a future appointment pending payment', async () => {
    const supabase = makeSupabase({
      data: null,
      error: { code: '55000', message: 'care_country_appointment_payment_pending' },
    })

    const response = await call(supabase, 'BR')
    const body = await response.json()

    expect(response.status).toBe(409)
    expect(body.error.details).toEqual({
      reason: 'appointment_payment_pending',
      rpc_code: 'care_country_appointment_payment_pending',
      can_cancel_pending_dispatch: false,
    })
  })

  it('answers 409 with specific reason for an appointment in progress', async () => {
    const supabase = makeSupabase({
      data: null,
      error: { code: '55000', message: 'care_country_appointment_in_progress' },
    })

    const response = await call(supabase, 'BR')
    const body = await response.json()

    expect(response.status).toBe(409)
    expect(body.error.details).toEqual({
      reason: 'appointment_in_progress',
      rpc_code: 'care_country_appointment_in_progress',
      can_cancel_pending_dispatch: false,
    })
  })

  it('cancels unpaid pending_payment dispatches before switching when explicitly requested', async () => {
    const supabase = makeSupabase({ data: 'BR', error: null })
    supabase.rpc
      .mockResolvedValueOnce({ data: 1, error: null })
      .mockResolvedValueOnce({ data: 'BR', error: null })

    const response = await call(supabase, 'BR', { cancel_pending_payment_dispatch: true })
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body.data.care_country).toBe('BR')
    expect(body.data.currency).toBe('BRL')
    expect(supabase.rpc).toHaveBeenNthCalledWith(1, 'cancel_my_pending_payment_dispatches')
    expect(supabase.rpc).toHaveBeenNthCalledWith(2, 'set_my_care_country', {
      p_country: 'BR',
      p_expected_country: 'AR',
    })
  })

  it('aborts switch with 500 when cancelling pending_payment dispatches fails', async () => {
    const supabase = makeSupabase({ data: 'BR', error: null })
    supabase.rpc.mockResolvedValueOnce({ data: null, error: { code: '500', message: 'db_error' } })

    const response = await call(supabase, 'BR', { cancel_pending_payment_dispatch: true })

    expect(response.status).toBe(500)
    expect(supabase.rpc).toHaveBeenCalledTimes(1)
    expect(supabase.rpc).toHaveBeenCalledWith('cancel_my_pending_payment_dispatches')
  })

  it('rejects an unsupported country with 400', async () => {
    const supabase = makeSupabase({ data: 'XX', error: null })

    const response = await call(supabase, 'XX')

    expect(response.status).toBe(400)
  })
})
