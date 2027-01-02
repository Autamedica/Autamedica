import { beforeEach, describe, expect, it, vi } from 'vitest'
import { POST } from './bricks'

const { supabaseMock, paymentAccessMock, reconcileMock } = vi.hoisted(() => ({
  supabaseMock: { from: vi.fn(), rpc: vi.fn() },
  paymentAccessMock: { authorize: vi.fn() },
  reconcileMock: vi.fn(),
}))

vi.mock('@autamedica/shared', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

vi.mock('@/lib/observability/sentry', () => ({
  captureSentryException: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: vi.fn(() => supabaseMock),
}))

vi.mock('@/lib/payments/mercadopago-broker-signature', () => ({
  createMercadoPagoBrokerHeaders: vi.fn(async () => ({
    'Content-Type': 'application/json',
    'x-autamedica-broker-timestamp': '1794920000',
    'x-autamedica-broker-signature': 'b'.repeat(64),
  })),
}))

vi.mock('@/lib/pharmacy/payments/guest-payment-access', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/pharmacy/payments/guest-payment-access')>(),
  authorizePharmacyPaymentRequest: paymentAccessMock.authorize,
}))

vi.mock('@/lib/pharmacy/payments/referral-finance', () => ({
  reconcilePharmacyProviderPayment: reconcileMock,
}))

function buildChain(data: unknown, error: unknown = null) {
  const chain: {
    then: (resolve: (value: unknown) => void) => void
    select: ReturnType<typeof vi.fn>
    eq: ReturnType<typeof vi.fn>
    is: ReturnType<typeof vi.fn>
    maybeSingle: ReturnType<typeof vi.fn>
    insert: ReturnType<typeof vi.fn>
    update: ReturnType<typeof vi.fn>
    single: ReturnType<typeof vi.fn>
  } = {
    then(resolve) {
      resolve({ data, error })
    },
    select: vi.fn(),
    eq: vi.fn(),
    is: vi.fn(),
    maybeSingle: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    single: vi.fn(),
  }
  for (const method of ['select', 'eq', 'is', 'maybeSingle', 'insert', 'update', 'single'] as const) {
    chain[method].mockReturnValue(chain)
  }
  return chain
}

const DISPATCH_ID = '11111111-1111-4111-8111-111111111111'

function makeContext(overrideBody?: Record<string, unknown>): Parameters<typeof POST>[0] {
  return {
    request: new Request('https://autamedica.test/api/pharmacy/dispatch/payment/bricks', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        requestId: DISPATCH_ID,
        accessToken: 'signed-test-token',
        currency: 'ARS',
        idempotencyKey: 'bricks_dispatch_1234567890',
        formData: {
          token: 'card-token-ar-1',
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

describe('API: /api/pharmacy/dispatch/payment/bricks', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    paymentAccessMock.authorize.mockResolvedValue({
      id: DISPATCH_ID,
      care_country: 'AR',
      tier_requested: 'general',
      status: 'pending_payment',
    })
    reconcileMock.mockResolvedValue({ handled: true })
  })

  it('creates approved ARS Bricks payment idempotently and reconciles through shared ledger helper', async () => {
    const chains = [
      buildChain({
        country_code: 'AR',
        currency: 'ARS',
        consultation_price_minor: 3800000,
        doctor_fee_minor: 1500000,
        partner_commission_minor: 200000,
        require_payment_before_dispatch: true,
      }),
      buildChain({ doctor_fee_minor: 1500000, price_minor: 3800000, currency: 'ARS' }),
      buildChain(null),
      buildChain({ id: 'pay-bricks-1' }),
      buildChain({ status: 'approved', provider_payment_id: '987654321' }),
    ]
    supabaseMock.from.mockImplementation(() => chains.shift())
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: {
          found: true,
          payment: {
            id: '987654321',
            status: 'approved',
            transaction_amount: 38000,
            currency_id: 'ARS',
            external_reference: `pharm:${DISPATCH_ID}`,
            date_approved: '2026-12-24T06:00:00Z',
            metadata: { payment_type: 'pharmacy_consultation', dispatch_id: DISPATCH_ID },
          },
        },
      }),
    }))

    const response = await POST(makeContext())
    const json = await response.json() as { success: boolean; data: { status: string; paymentId: string } }

    expect(response.status).toBe(200)
    expect(json.success).toBe(true)
    expect(json.data).toMatchObject({ status: 'approved', paymentId: '987654321' })
    expect(reconcileMock).toHaveBeenCalledTimes(1)
  })

  it.each([1800000, 1900000])('checks confirmed external cents against reservation %i and releases failures', async external => {
    paymentAccessMock.authorize.mockResolvedValue({
      id: DISPATCH_ID, care_country: 'AR', tier_requested: 'general', status: 'pending_payment',
      patient_id: 'wallet', requested_by_user_id: 'owner',
    })
    const chains = [
      buildChain({ country_code: 'AR', currency: 'ARS', consultation_price_minor: 3800000, doctor_fee_minor: 1500000 }),
      buildChain({ currency: 'ARS', price_minor: 3800000, doctor_fee_minor: 1500000 }),
      buildChain(null), buildChain({ id: 'payment' }), buildChain({ status: 'rejected' }),
    ]
    supabaseMock.from.mockImplementation(() => chains.shift())
    supabaseMock.rpc
      .mockResolvedValueOnce({ data: { ok: true, mode: 'mixed', wallet_applied_cents: 2000000, external_amount_cents: 1800000 } })
      .mockResolvedValueOnce({ data: {
        ok: true, mode: 'mixed', wallet_applied_cents: 3800000 - external, external_amount_cents: external,
        reservation_id: 'hold', reservation_status: 'reserved',
      } })
      .mockResolvedValueOnce({ data: { released: true } })
    const broker = vi.fn().mockResolvedValue({
      ok: true, json: async () => ({ success: true, data: { payment: { id: '1', status: 'rejected' } } }),
    })
    vi.stubGlobal('fetch', broker)

    const response = await POST(makeContext({ expectedExternalAmountCents: 1800000 }))
    if (external === 1800000) {
      expect(response.status).toBe(200)
      expect(JSON.parse(broker.mock.calls[0]?.[1].body).amountMinor).toBe(1800000)
      expect((await response.json()).data).toMatchObject({ status: 'rejected', walletReleased: true })
    } else {
      expect(response.status).toBe(409)
      expect(broker).not.toHaveBeenCalled()
    }
    expect(supabaseMock.rpc).toHaveBeenCalledWith('release_patient_wallet_reservation',
      expect.objectContaining({ p_reservation_id: 'hold' }))
  })

  it('replays idempotently on duplicate submit with same idempotencyKey', async () => {
    const chains = [
      buildChain({
        country_code: 'AR',
        currency: 'ARS',
        consultation_price_minor: 3800000,
        doctor_fee_minor: 1500000,
        partner_commission_minor: 200000,
        require_payment_before_dispatch: true,
      }),
      buildChain({ doctor_fee_minor: 1500000, price_minor: 3800000, currency: 'ARS' }),
      buildChain({
        id: 'pay-bricks-1',
        status: 'pending',
        amount_minor: 3800000,
        currency: 'ARS',
        provider: 'mercadopago',
        provider_payment_id: '987654321',
        metadata: { bricks_idempotency_key: 'bricks_dispatch_1234567890' },
      }),
    ]
    supabaseMock.from.mockImplementation(() => chains.shift())
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const response = await POST(makeContext())
    const json = await response.json() as { success: boolean; data: { idempotentReplay?: boolean } }

    expect(response.status).toBe(200)
    expect(json.data.idempotentReplay).toBe(true)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects mismatched currency without calling broker', async () => {
    const chains = [
      buildChain({
        country_code: 'AR',
        currency: 'ARS',
        consultation_price_minor: 3800000,
        doctor_fee_minor: 1500000,
        partner_commission_minor: 200000,
        require_payment_before_dispatch: true,
      }),
      buildChain({ doctor_fee_minor: 1500000, price_minor: 3800000, currency: 'ARS' }),
    ]
    supabaseMock.from.mockImplementation(() => chains.shift())
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const response = await POST(makeContext({ currency: 'BRL' }))
    expect(response.status).toBe(409)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('re-quotes stale AR internal doctor fee (38.000/8.000 -> 38.000/15.000) before processing Bricks payment', async () => {
    const requoteChain = buildChain({ doctor_fee_minor: 1500000, price_minor: 3800000, currency: 'ARS' })
    const chains = [
      buildChain({
        country_code: 'AR',
        currency: 'ARS',
        consultation_price_minor: 3800000,
        doctor_fee_minor: 1500000,
        partner_commission_minor: 200000,
        require_payment_before_dispatch: true,
      }),
      buildChain({ doctor_fee_minor: 800000, price_minor: 3800000, currency: 'ARS' }),
      requoteChain,
      buildChain(null),
      buildChain({ id: 'pay-bricks-stale-1' }),
      buildChain({ status: 'approved', provider_payment_id: '987654321' }),
    ]
    supabaseMock.from.mockImplementation(() => chains.shift())
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: {
          found: true,
          payment: {
            id: '987654321',
            status: 'approved',
            transaction_amount: 38000,
            currency_id: 'ARS',
            external_reference: `pharm:${DISPATCH_ID}`,
            date_approved: '2026-12-25T07:00:00Z',
            metadata: { payment_type: 'pharmacy_consultation', dispatch_id: DISPATCH_ID },
          },
        },
      }),
    }))

    const response = await POST(makeContext())
    const json = await response.json() as { success: boolean; data: { status: string; amountCents: number; currency: string } }

    expect(response.status).toBe(200)
    expect(json.success).toBe(true)
    expect(json.data).toMatchObject({ status: 'approved', amountCents: 3800000, currency: 'ARS' })
    expect(requoteChain.update).toHaveBeenCalledWith({
      doctor_fee_minor: 1500000,
      doctor_fee_brl: null,
    })
    expect(reconcileMock).toHaveBeenCalledTimes(1)
  })

  it('blocks stored quote currency mismatch (BRL quote vs ARS pricing) without calling broker', async () => {
    const chains = [
      buildChain({
        country_code: 'AR',
        currency: 'ARS',
        consultation_price_minor: 3800000,
        doctor_fee_minor: 1500000,
        partner_commission_minor: 200000,
        require_payment_before_dispatch: true,
      }),
      buildChain({ doctor_fee_minor: 4000, price_minor: 7900, currency: 'BRL' }),
    ]
    supabaseMock.from.mockImplementation(() => chains.shift())
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const response = await POST(makeContext())
    const json = await response.json() as { error: { message: string } }

    expect(response.status).toBe(409)
    expect(json.error.message).toBe('billing_currency_conflict')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('refuses silent price change on Bricks when patient consultation price changed', async () => {
    const chains = [
      buildChain({
        country_code: 'AR',
        currency: 'ARS',
        consultation_price_minor: 3800000,
        doctor_fee_minor: 1500000,
        partner_commission_minor: 200000,
        require_payment_before_dispatch: true,
      }),
      buildChain({ doctor_fee_minor: 800000, price_minor: 1500000, currency: 'ARS' }),
    ]
    supabaseMock.from.mockImplementation(() => chains.shift())
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const response = await POST(makeContext())
    const json = await response.json() as {
      error: {
        code: string
        message: string
        details: {
          action: string
          requiresReconfirmation: boolean
          currency: string
          quotedPriceMinor: number
          currentPriceMinor: number
        }
      }
    }

    expect(response.status).toBe(409)
    expect(json.error).toMatchObject({
      code: 'CONFLICT',
      message: 'pharmacy_quote_price_changed',
      details: {
        action: 'reconfirm_price',
        requiresReconfirmation: true,
        currency: 'ARS',
        quotedPriceMinor: 1500000,
        currentPriceMinor: 3800000,
      },
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
