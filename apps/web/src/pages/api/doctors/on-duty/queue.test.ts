import { describe, it, expect, vi, beforeEach } from 'vitest'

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

describe('GET /api/doctors/on-duty/queue (QA2 Defeito Novo 1)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockWithAuthRole.mockResolvedValue({
      user: { id: 'user-doc-br' },
      role: 'doctor',
    })
  })

  it('advances expired/orphaned offers and returns the refreshed offer when initial poll is empty', async () => {
    let offerReadCount = 0
    const rpcCalls: string[] = []
    const futureExpiry = new Date(Date.now() + 30_000).toISOString()

    const mockAdmin = {
      rpc: vi.fn(async (fn: string) => {
        rpcCalls.push(fn)
        if (fn === 'admin_is_dispatch_doctor_approved') {
          return { data: true, error: null }
        }
        if (fn === 'advance_expired_dispatch_offers') {
          return { data: null, error: null }
        }
        return { data: null, error: null }
      }),
      from: vi.fn((table: string) => {
        if (table === 'doctors') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: 'doc-br-1', care_country: 'BR', active: true },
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
                    limit: async () => {
                      offerReadCount += 1
                      if (offerReadCount === 1) {
                        return { data: [], error: null }
                      }
                      return {
                        data: [
                          {
                            id: 'offer-reissued-1',
                            dispatch_request_id: 'req-paid-br-1',
                            expires_at: futureExpiry,
                          },
                        ],
                        error: null,
                      }
                    },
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
                          id: 'req-paid-br-1',
                          pharmacy_id: null,
                          patient_dni: null,
                          patient_cpf: '73928461591',
                          patient_name: 'Paciente QA BR',
                          patient_phone: '+5511999990001',
                          tier_requested: 'general',
                          symptom_summary: 'Dor de cabeça',
                          status: 'searching',
                          created_at: new Date(Date.now() - 60_000).toISOString(),
                          care_country: 'BR',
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
      data: { count: number; careCountry: string; queue: Array<{ id: string; offerId: string }> }
    }
    expect(body.success).toBe(true)
    expect(body.data.count).toBe(1)
    expect(body.data.careCountry).toBe('BR')
    expect(body.data.queue[0]?.id).toBe('req-paid-br-1')
    expect(body.data.queue[0]?.offerId).toBe('offer-reissued-1')
    expect(rpcCalls).toContain('advance_expired_dispatch_offers')
    expect(offerReadCount).toBe(2)
  })
})
