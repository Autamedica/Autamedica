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

  it('distinguishes consulta_acreditada with available/reserved counts from pagado and returns queueSummary', async () => {
    const futureExpiry = new Date(Date.now() + 30_000).toISOString()

    const mockAdmin = {
      rpc: vi.fn(async (fn: string) => {
        if (fn === 'admin_is_dispatch_doctor_approved') return { data: true, error: null }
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
                        { id: 'offer-1', dispatch_request_id: 'req-credit-1', expires_at: futureExpiry },
                        { id: 'offer-2', dispatch_request_id: 'req-paid-1', expires_at: futureExpiry },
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
                          id: 'req-credit-1',
                          pharmacy_id: null,
                          patient_id: 'pat-credit-1',
                          patient_dni: '38111222',
                          patient_cpf: null,
                          patient_name: 'Paciente Acreditado',
                          patient_phone: 'redacted',
                          tier_requested: 'general',
                          symptom_summary: 'Consulta general',
                          status: 'searching',
                          payment_funding_source: 'consultation_credit',
                          credit_id: 'credit-reserved-1',
                          created_at: new Date(Date.now() - 60_000).toISOString(),
                          care_country: 'AR',
                        },
                        {
                          id: 'req-paid-1',
                          pharmacy_id: null,
                          patient_id: 'pat-paid-1',
                          patient_dni: '38333444',
                          patient_cpf: null,
                          patient_name: 'Paciente Pago Directo',
                          patient_phone: 'redacted',
                          tier_requested: 'general',
                          symptom_summary: 'Control',
                          status: 'searching',
                          payment_funding_source: 'direct_payment',
                          credit_id: null,
                          created_at: new Date(Date.now() - 30_000).toISOString(),
                          care_country: 'AR',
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
        if (table === 'pharmacy_dispatch_payments') {
          return {
            select: () => ({
              in: async () => ({
                data: [{ dispatch_request_id: 'req-paid-1', status: 'approved' }],
                error: null,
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
                    { patient_id: 'pat-credit-1', status: 'reserved' },
                    { patient_id: 'pat-credit-1', status: 'available' },
                  ],
                  error: null,
                }),
              }),
            }),
          }
        }
        throw new Error(`Unexpected table ${table}`)
      }),
    }

    mockCreateAstroAdminClient.mockReturnValue(mockAdmin)

    const response = await GET({
      request: new Request('http://localhost/api/doctors/on-duty/queue'),
      locals: { runtime: { env: {} } },
    } as never)

    expect(response.status).toBe(200)
    const body = (await response.json()) as {
      success: boolean
      data: {
        count: number
        queueSummary: {
          total: number
          accreditedCount: number
          paidCount: number
          pendingPaymentCount: number
        }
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
    expect(body.data.queueSummary).toEqual({
      total: 2,
      accreditedCount: 1,
      paidCount: 1,
      pendingPaymentCount: 0,
    })

    const accredited = body.data.queue.find((item) => item.id === 'req-credit-1')
    expect(accredited).toMatchObject({
      billingStatus: 'consulta_acreditada',
      fundedByCredit: true,
      availableCreditsCount: 1,
      reservedCreditsCount: 1,
    })

    const directPaid = body.data.queue.find((item) => item.id === 'req-paid-1')
    expect(directPaid).toMatchObject({
      billingStatus: 'pagado',
      fundedByCredit: false,
      availableCreditsCount: 0,
      reservedCreditsCount: 0,
    })
  })
})
