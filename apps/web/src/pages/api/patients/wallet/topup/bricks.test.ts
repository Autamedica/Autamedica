import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { mockPatientContext, mockAdminClient, reconcileWalletMock } = vi.hoisted(() => ({
  mockPatientContext: { current: null as { patientId: string; userId: string; careCountry?: string | null } | null },
  mockAdminClient: { current: null as unknown },
  reconcileWalletMock: vi.fn(),
}))

vi.mock('@autamedica/shared', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

vi.mock('@/lib/observability/sentry', () => ({
  captureSentryException: vi.fn(),
}))

vi.mock('@/lib/patients/api/patient-context', () => ({
  resolvePatientContext: vi.fn(async () => mockPatientContext.current),
}))

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: () => mockAdminClient.current,
}))

vi.mock('@/lib/payments/mercadopago-broker-signature', () => ({
  createMercadoPagoBrokerHeaders: vi.fn(async () => ({
    'Content-Type': 'application/json',
    'x-autamedica-broker-timestamp': '1794920000',
    'x-autamedica-broker-signature': 'c'.repeat(64),
  })),
}))

vi.mock('@/lib/payments/operational-switches', () => ({
  getOperationalPaymentSwitches: vi.fn(async () => ({
    global_pix_mp_payments_enabled: true,
    pharmacy_express_payments_enabled: true,
    jordan_qr_payments_enabled: true,
  })),
}))

vi.mock('@/lib/payments/wallet-topup-reconciliation', () => ({
  reconcileWalletTopupPayment: reconcileWalletMock,
}))

import { POST } from './bricks'

const PATIENT_ID = '33333333-3333-4333-8333-333333333333'
const USER_ID = '44444444-4444-4444-8444-444444444444'

function makeSupabaseMock(options: { careCountry: 'AR' | 'BR'; walletCurrency: 'ARS' | 'BRL' }) {
  return {
    from: vi.fn((table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => {
            if (table === 'patients') {
              return { data: { id: PATIENT_ID, care_country: options.careCountry }, error: null }
            }
            if (table === 'patient_wallets') {
              return { data: { currency: options.walletCurrency }, error: null }
            }
            if (table === 'profiles') {
              return { data: { email: 'paciente.ar@example.com' }, error: null }
            }
            return { data: null, error: null }
          },
        }),
      }),
    })),
  }
}

function makeContext(overrideBody?: Record<string, unknown>): Parameters<typeof POST>[0] {
  return {
    request: new Request('https://www.autamedica.com/api/patients/wallet/topup/bricks', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        amount: 5000,
        currency: 'ARS',
        idempotencyKey: 'brk_wlt_500000_abcdef123456',
        formData: {
          token: 'tok_ar_wallet_1',
          payment_method_id: 'visa',
          installments: 1,
        },
        ...overrideBody,
      }),
    }),
    locals: {
      runtime: {
        env: {
          GUEST_TOKEN_SECRET: 'ab'.repeat(32),
        },
      },
    },
  } as unknown as Parameters<typeof POST>[0]
}

describe('POST /api/patients/wallet/topup/bricks', () => {
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    vi.clearAllMocks()
    mockPatientContext.current = { patientId: PATIENT_ID, userId: USER_ID, careCountry: 'AR' }
    reconcileWalletMock.mockResolvedValue({ handled: true, credited: true })
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it('processes AR wallet topup Bricks payment through Argentina MLA broker and reconciles credit', async () => {
    mockAdminClient.current = makeSupabaseMock({ careCountry: 'AR', walletCurrency: 'ARS' })
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            found: true,
            payment: {
              id: '555444333',
              status: 'approved',
              transaction_amount: 5000,
              currency_id: 'ARS',
              external_reference: `wallet_topup:${PATIENT_ID}`,
              metadata: {
                type: 'wallet_topup',
                payment_type: 'wallet_topup',
                patient_id: PATIENT_ID,
                amount_cents: 500000,
                currency: 'ARS',
              },
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const response = await POST(makeContext())
    const json = await response.json() as { success: boolean; data: { status: string; amountCents: number; credited: boolean } }

    expect(response.status).toBe(200)
    expect(json.success).toBe(true)
    expect(json.data).toMatchObject({ status: 'approved', amountCents: 500000, credited: true })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(reconcileWalletMock).toHaveBeenCalledTimes(1)
  })

  it('rejects Brazil BRL wallet topup Bricks request with 409 without calling broker', async () => {
    mockPatientContext.current = { patientId: PATIENT_ID, userId: USER_ID, careCountry: 'BR' }
    mockAdminClient.current = makeSupabaseMock({ careCountry: 'BR', walletCurrency: 'BRL' })
    const fetchMock = vi.fn()
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const response = await POST(makeContext({ currency: 'BRL', amount: 50 }))
    expect(response.status).toBe(409)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects malformed idempotency key with 400 before calling broker', async () => {
    mockAdminClient.current = makeSupabaseMock({ careCountry: 'AR', walletCurrency: 'ARS' })
    const fetchMock = vi.fn()
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const response = await POST(makeContext({ idempotencyKey: 'short' }))
    expect(response.status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
