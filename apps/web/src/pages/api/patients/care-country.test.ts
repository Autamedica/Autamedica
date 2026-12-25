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

function call(supabase: ReturnType<typeof makeSupabase>, country: string) {
  return POST({
    request: new Request('https://example.test/api/patients/care-country', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ care_country: country }),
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

    expect(response.status).toBe(409)
  })

  it('rejects an unsupported country with 400', async () => {
    const supabase = makeSupabase({ data: 'XX', error: null })

    const response = await call(supabase, 'XX')

    expect(response.status).toBe(400)
  })
})
