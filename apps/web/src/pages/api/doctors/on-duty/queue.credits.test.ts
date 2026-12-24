import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockWithAuthRole = vi.fn()
const mockCreateAstroAdminClient = vi.fn()

vi.mock('@/lib/api-auth', () => ({
  DOCTOR_ROLES: ['doctor'],
  withAuthRole: (...args: unknown[]) => mockWithAuthRole(...args),
  isAuthed: (val: unknown) => Boolean(val && typeof val === 'object' && 'user' in val),
}))

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: (...args: unknown[]) => mockCreateAstroAdminClient(...args),
}))

vi.mock('@autamedica/shared', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

import { GET } from './queue'

describe('GET /api/doctors/on-duty/queue — consultation credits visibility', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockWithAuthRole.mockResolvedValue({
      user: { id: 'user-doc-ar' },
      role: 'doctor',
    })
  })

  it('exposes consulta_acreditada with available/reserved counts distinct from pagado and pago_pendiente', async () => {
    const futureExpiry = new Date(Date.now() + 60_000).toISOString()

    const mockAdmin = {
      rpc: vi.fn(async (fn: string) => {
        if (fn === 'admin_is_dispatch_doctor_approved') {
          return { data: true, error: null }
        }
        return { data: null, error: null }
      }),
      from: vi.fn((table: string) => {
        if (table === 'doctors') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: 'doc-ar-1', care_country: 'AR', active: true },
                  error: null,
                }),
              }),
            }),
          }
        }
        if (table === 'doctor_duty_status') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { is_on_duty: true },
                  error: null,
                }),
              }),
            }),
          }
        }
        if (table === 'dispatch_offers') {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  gt: () => ({
                    limit: async () => ({
                      data: [
                        { id: 'offer-credited', dispatch_request_id: 'req-credited', expires_at: futureExpiry },
                        { id: 'offer-paid', dispatch_request_id: 'req-paid', expires_at: futureExpiry },
                      ],
                      error: null,
                    }),
                  }),
                }),
              }),
            }),
          }
        }
        if (table === 'pharmacy_dispatch_requests') {
          return {
            select: () => ({
              in: () => ({
                eq: () => ({
                  eq: () => ({
                    order: async () => ({
                      data: [
                        {
                          id: 'req-credited',
                          pharmacy_id: null,
                          patient_id: 'pat-two-credits',
                          patient_dni: '30000001',
                          patient_cpf: null,
                          patient_name: 'Paciente Con Credito',
                          patient_phone: '',
                          tier_requested: 'general',
                          symptom_summary: 'Control',
                          status: 'searching',
                          created_at: new Date(Date.now() - 120_000).toISOString(),
                          care_country: 'AR',
                          payment_funding_source: 'consultation_credit',
                          credit_id: 'credit-1',
                        },
                        {
                          id: 'req-paid',
                          pharmacy_id: null,
                          patient_id: 'pat-direct-paid',
                          patient_dni: '30000002',
                          patient_cpf: null,
                          patient_name: 'Paciente Pago Directo',
                          patient_phone: '',
                          tier_requested: 'general',
                          symptom_summary: 'Consulta general',
                          status: 'searching',
                          created_at: new Date(Date.now() - 60_000).toISOString(),
                          care_country: 'AR',
                          payment_funding_source: 'direct_payment',
                          credit_id: null,
                        },
                      ],
                      error: null,
                    }),
                  }),
                }),
              }),
            }),
          }
        }
        if (table === 'patient_consultation_credits') {
          return {
            select: () => ({
              in: () => ({
                in: async () => ({
                  data: [
                    { patient_id: 'pat-two-credits', status: 'reserved' },
                    { patient_id: 'pat-two-credits', status: 'available' },
                  ],
                  error: null,
                }),
              }),
            }),
          }
        }
        if (table === 'pharmacy_dispatch_payments') {
          return {
            select: () => ({
              in: async () => ({
                data: [
                  { dispatch_request_id: 'req-paid', status: 'approved' },
                ],
                error: null,
              }),
            }),
          }
        }
        throw new Error(`Unexpected table ${table}`)
      }),
    }

    mockCreateAstroAdminClient.mockReturnValue(mockAdmin)

    const response = await GET({
      request: new Request('https://www.autamedica.com/api/doctors/on-duty/queue'),
      locals: { runtime: { env: {} } },
    } as never)

    expect(response.status).toBe(200)
    const body = (await response.json()) as {
      success: boolean
      data: {
        count: number
        queue: Array<{
          id: string
          billingStatus: string
          fundedByCredit: boolean
          availableCreditsCount: number
          reservedCreditsCount: number
        }>
      }
    }

    expect(body.success).toBe(true)
    expect(body.data.count).toBe(2)

    const creditedItem = body.data.queue.find((q) => q.id === 'req-credited')
    const directPaidItem = body.data.queue.find((q) => q.id === 'req-paid')

    expect(creditedItem).toMatchObject({
      billingStatus: 'consulta_acreditada',
      fundedByCredit: true,
      availableCreditsCount: 1,
      reservedCreditsCount: 1,
    })

    expect(directPaidItem).toMatchObject({
      billingStatus: 'pagado',
      fundedByCredit: false,
      availableCreditsCount: 0,
      reservedCreditsCount: 0,
    })
  })
})
