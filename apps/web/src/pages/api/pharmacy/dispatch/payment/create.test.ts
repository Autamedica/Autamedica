import { beforeEach, describe, expect, it, vi } from 'vitest'
import { POST } from './create'

const { supabaseMock, paymentAccessMock } = vi.hoisted(() => ({
  supabaseMock: { from: vi.fn(), rpc: vi.fn() },
  paymentAccessMock: {
    authorize: vi.fn(),
  },
}))

vi.mock('@autamedica/shared', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: vi.fn(() => supabaseMock),
}))

vi.mock('@/lib/payments/mercadopago-broker-signature', () => ({
  createMercadoPagoBrokerHeaders: vi.fn(async () => ({
    'Content-Type': 'application/json',
    'x-autamedica-broker-timestamp': '1794920000',
    'x-autamedica-broker-signature': 'a'.repeat(64),
  })),
}))

vi.mock('@/lib/pharmacy/payments/guest-payment-access', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/pharmacy/payments/guest-payment-access')>(),
  authorizePharmacyPaymentRequest: paymentAccessMock.authorize,
}))

function buildChain(data: unknown, error: unknown = null) {
  const chain: {
    then: (resolve: (value: unknown) => void) => void
    select: ReturnType<typeof vi.fn>
    eq: ReturnType<typeof vi.fn>
    is: ReturnType<typeof vi.fn>
    maybeSingle: ReturnType<typeof vi.fn>
    in: ReturnType<typeof vi.fn>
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
    in: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    single: vi.fn(),
  }
  for (const method of ['select', 'eq', 'is', 'maybeSingle', 'in', 'insert', 'update', 'single'] as const) {
    chain[method].mockReturnValue(chain)
  }
  return chain
}

let mainPaymentInsertChain: ReturnType<typeof buildChain> | null = null
let dispatchSourceReadChain: ReturnType<typeof buildChain> | null = null
let existingPaymentReadChain: ReturnType<typeof buildChain> | null = null

function makeContext(): Parameters<typeof POST>[0] {
  return {
    request: new Request('https://autamedica.test/api/pharmacy/dispatch/payment/create', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ requestId: 'dispatch-1', accessToken: 'signed-test-token' }),
    }),
    locals: {
      runtime: {
        env: {
          ENABLE_JORDAN_PAYMENTS: 'true',
          GUEST_TOKEN_SECRET: 'ab'.repeat(32),
          MERCADOPAGO_ACCESS_TOKEN: 'test-provider-token',
          PUBLIC_APP_URL: 'https://autamedica.test',
        },
      },
    },
  } as unknown as Parameters<typeof POST>[0]
}

describe('API: /api/pharmacy/dispatch/payment/create pay-first', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    supabaseMock.rpc.mockResolvedValue({ data: 1, error: null })
    paymentAccessMock.authorize.mockResolvedValue({
      id: 'dispatch-1',
      care_country: 'BR',
      tier_requested: 'general',
      status: 'searching',
    })
    const paymentInsert = buildChain({ id: 'payment-1' })
    mainPaymentInsertChain = paymentInsert
    dispatchSourceReadChain = buildChain({
      referral_partner_id: 'partner-jordan',
      referral_source_code: 'SANTANA_DO_LIVRAMENTO_01',
      commercial_referral_partners: { code: 'JORDAN', active: true },
    })
    existingPaymentReadChain = buildChain(null)
    const chains = [
      buildChain(null),
      dispatchSourceReadChain,
      buildChain({ country_code: 'BR', currency: 'BRL', consultation_price_minor: 7900, doctor_fee_minor: 4000, partner_commission_minor: 1000, require_payment_before_dispatch: true }),
      buildChain({ doctor_fee_minor: 4000, price_minor: 7900, currency: 'BRL' }),
      existingPaymentReadChain,
      buildChain({ jordan_qr_payments_enabled: true, pharmacy_express_payments_enabled: true, global_pix_mp_payments_enabled: true }),
      buildChain([
        { scope_key: 'BR', commercial_status: 'enabled', financial_status: 'ready' },
        { scope_key: 'EXPRESS', commercial_status: 'enabled', financial_status: 'ready' },
        { scope_key: 'JORDAN', commercial_status: 'enabled', financial_status: 'ready' },
      ]),
      paymentInsert,
      buildChain({ id: 'payment-1' }),
    ]
    supabaseMock.from.mockImplementation(() => {
      const next = chains.shift()
      if (!next) throw new Error('Unexpected Supabase query')
      return next
    })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({
        id: 'preference-1',
        init_point: 'https://www.mercadopago.com.br/checkout/test',
      }),
    }))
  })

  it('stops before payment authorization, writes and provider calls without a signing key', async () => {
    const ctx = makeContext()
    ctx.locals.runtime = { env: {} }
    const response = await POST(ctx)
    expect(response.status).toBe(503)
    expect(await response.json()).toMatchObject({
      error: { message: 'pharmacy_checkout_guest_security_not_configured' },
    })
    expect(paymentAccessMock.authorize).not.toHaveBeenCalled()
    expect(supabaseMock.from).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('creates checkout while a Jordan BR request is still searching', async () => {
    const response = await POST(makeContext())
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body.success).toBe(true)
    expect(body.data.status).toBe('pending')
    expect(body.data.checkoutUrl).toBe('https://www.mercadopago.com.br/checkout/test')
    expect(paymentAccessMock.authorize).toHaveBeenCalledWith(
      supabaseMock,
      'dispatch-1',
      'signed-test-token',
      expect.objectContaining({
        ENABLE_JORDAN_PAYMENTS: 'true',
      }),
    )
    expect(supabaseMock.from).toHaveBeenCalledTimes(9)
    expect(mainPaymentInsertChain?.insert).toHaveBeenCalledWith(expect.objectContaining({
      dispatch_request_id: 'dispatch-1',
      referral_source_code: 'SANTANA_DO_LIVRAMENTO_01',
      metadata: expect.objectContaining({
        referral_source_code: 'SANTANA_DO_LIVRAMENTO_01',
        referral_partner_code: 'JORDAN',
      }),
    }))
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(dispatchSourceReadChain?.select.mock.calls[0]?.[0]).not.toContain('pharmacy_acrylic_qr_id')
    expect(existingPaymentReadChain?.select.mock.calls[0]?.[0]).not.toContain('pharmacy_acrylic_qr_id')
    expect(mainPaymentInsertChain?.insert.mock.calls[0]?.[0]).not.toHaveProperty('pharmacy_acrylic_qr_id')
  })

  it('rejects an ARS checkout for an authorized BR request before contacting the provider', async () => {
    const context = makeContext()
    const body = await context.request.json() as Record<string, unknown>
    const request = new Request(context.request.url, {
      method: 'POST',
      headers: context.request.headers,
      body: JSON.stringify({ ...body, currency: 'ARS' }),
    })
    const response = await POST({ ...context, request })
    expect(response.status).toBe(409)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('does not create checkout after a request has reached a terminal state', async () => {
    paymentAccessMock.authorize.mockResolvedValue({
      id: 'dispatch-1',
      care_country: 'BR',
      tier_requested: 'general',
      status: 'completed',
    })

    const response = await POST(makeContext())
    const body = await response.json()

    expect(response.status).toBe(400)
    expect(body.error.message).toBe('pharmacy_payment_request_not_payable')
    expect(supabaseMock.from).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('fails closed when the server-owned country quote is missing', async () => {
    const chains = [
      buildChain(null),
      buildChain({
        referral_partner_id: 'partner-jordan',
        commercial_referral_partners: { code: 'JORDAN', active: true },
      }),
      buildChain({ country_code: 'BR', currency: 'BRL', consultation_price_minor: 7900, doctor_fee_minor: 4000 }),
      buildChain(null),
    ]
    supabaseMock.from.mockImplementation(() => chains.shift())

    const response = await POST(makeContext())
    const body = await response.json()

    expect(response.status).toBe(503)
    expect(body.error.message).toBe('pharmacy_country_quote_not_verified')
    expect(supabaseMock.from).toHaveBeenCalledTimes(4)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('re-quotes stale AR internal doctor fee (38.000/8.000 -> 38.000/15.000) atomically and starts MLA checkout', async () => {
    paymentAccessMock.authorize.mockResolvedValue({
      id: 'dispatch-1',
      care_country: 'AR',
      tier_requested: 'general',
      status: 'pending_payment',
    })
    const partner = buildChain({
      referral_partner_id: null,
      referral_source_code: null,
      commercial_referral_partners: null,
    })
    const tariff = buildChain({
      country_code: 'AR',
      currency: 'ARS',
      consultation_price_minor: 3800000,
      doctor_fee_minor: 1500000,
      partner_commission_minor: 200000,
      require_payment_before_dispatch: true,
    })
    const staleQuote = buildChain({
      doctor_fee_minor: 800000,
      price_minor: 3800000,
      currency: 'ARS',
    })
    const requoteChain = buildChain({
      doctor_fee_minor: 1500000,
      price_minor: 3800000,
      currency: 'ARS',
    })
    const oldPayment = buildChain(null)
    const switches = buildChain({
      jordan_qr_payments_enabled: true,
      pharmacy_express_payments_enabled: true,
      global_pix_mp_payments_enabled: true,
    })
    const scopes = buildChain([
      { scope_key: 'AR', commercial_status: 'enabled', financial_status: 'ready' },
      { scope_key: 'EXPRESS', commercial_status: 'enabled', financial_status: 'ready' },
    ])
    const insert = buildChain({ id: 'payment-ar-stale-quote' })
    const saved = buildChain({ id: 'payment-ar-stale-quote' })
    const chains = [
      buildChain(null),
      partner,
      tariff,
      staleQuote,
      requoteChain,
      oldPayment,
      switches,
      scopes,
      insert,
      saved,
    ]
    supabaseMock.from.mockImplementation(() => {
      const next = chains.shift()
      if (!next) throw new Error('Unexpected Supabase query')
      return next
    })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: {
          id: 'preference-ar-requoted-1',
          init_point: 'https://www.mercadopago.com.ar/checkout/requoted',
        },
      }),
    }))

    const response = await POST(makeContext())
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body.success).toBe(true)
    expect(body.data).toMatchObject({
      status: 'pending',
      checkoutUrl: 'https://www.mercadopago.com.ar/checkout/requoted',
      amountCents: 3800000,
      currency: 'ARS',
    })
    expect(requoteChain.update).toHaveBeenCalledWith({
      doctor_fee_minor: 1500000,
      doctor_fee_brl: null,
    })
    expect(requoteChain.eq).toHaveBeenCalledWith('id', 'dispatch-1')
    expect(requoteChain.eq).toHaveBeenCalledWith('care_country', 'AR')
    expect(requoteChain.eq).toHaveBeenCalledWith('currency', 'ARS')
    expect(requoteChain.eq).toHaveBeenCalledWith('price_minor', 3800000)
    expect(requoteChain.eq).toHaveBeenCalledWith('status', 'pending_payment')
    expect(requoteChain.eq).toHaveBeenCalledWith('doctor_fee_minor', 800000)
    expect(insert.insert).toHaveBeenCalledWith(expect.objectContaining({
      dispatch_request_id: 'dispatch-1',
      amount_minor: 3800000,
      currency: 'ARS',
      status: 'initializing',
      provider: 'mercadopago',
    }))
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch).toHaveBeenCalledWith(
      'https://empresa.autamedica.com/api/ops/mercadopago/argentina-broker',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          action: 'create_preference',
          dispatchId: 'dispatch-1',
          amountMinor: 3800000,
        }),
      }),
    )
    expect(supabaseMock.from).toHaveBeenCalledTimes(10)
  })

  it('re-quotes stale BR internal doctor fee atomically (including doctor_fee_brl) without changing patient price', async () => {
    paymentAccessMock.authorize.mockResolvedValue({
      id: 'dispatch-1',
      care_country: 'BR',
      tier_requested: 'general',
      status: 'pending_payment',
    })
    const partner = buildChain({
      referral_partner_id: null,
      referral_source_code: null,
      commercial_referral_partners: null,
    })
    const tariff = buildChain({
      country_code: 'BR',
      currency: 'BRL',
      consultation_price_minor: 7900,
      doctor_fee_minor: 4000,
      partner_commission_minor: 1000,
      require_payment_before_dispatch: true,
    })
    const staleQuote = buildChain({
      doctor_fee_minor: 3500,
      price_minor: 7900,
      currency: 'BRL',
    })
    const requoteChain = buildChain({
      doctor_fee_minor: 4000,
      price_minor: 7900,
      currency: 'BRL',
    })
    const oldPayment = buildChain(null)
    const switches = buildChain({
      jordan_qr_payments_enabled: true,
      pharmacy_express_payments_enabled: true,
      global_pix_mp_payments_enabled: true,
    })
    const scopes = buildChain([
      { scope_key: 'BR', commercial_status: 'enabled', financial_status: 'ready' },
      { scope_key: 'EXPRESS', commercial_status: 'enabled', financial_status: 'ready' },
    ])
    const insert = buildChain({ id: 'payment-br-stale-quote' })
    const saved = buildChain({ id: 'payment-br-stale-quote' })
    const chains = [
      buildChain(null),
      partner,
      tariff,
      staleQuote,
      requoteChain,
      oldPayment,
      switches,
      scopes,
      insert,
      saved,
    ]
    supabaseMock.from.mockImplementation(() => {
      const next = chains.shift()
      if (!next) throw new Error('Unexpected Supabase query')
      return next
    })

    const response = await POST(makeContext())
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body.data).toMatchObject({
      status: 'pending',
      checkoutUrl: 'https://www.mercadopago.com.br/checkout/test',
      amountCents: 7900,
      currency: 'BRL',
    })
    expect(requoteChain.update).toHaveBeenCalledWith({
      doctor_fee_minor: 4000,
      doctor_fee_brl: 40,
    })
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(supabaseMock.from).toHaveBeenCalledTimes(10)
  })

  it('blocks currency mismatch between stored quote and active country pricing (ARS quote vs BRL pricing)', async () => {
    const chains = [
      buildChain(null),
      buildChain({
        referral_partner_id: null,
        referral_source_code: null,
        commercial_referral_partners: null,
      }),
      buildChain({
        country_code: 'BR',
        currency: 'BRL',
        consultation_price_minor: 7900,
        doctor_fee_minor: 4000,
        partner_commission_minor: 1000,
        require_payment_before_dispatch: true,
      }),
      buildChain({
        doctor_fee_minor: 800000,
        price_minor: 3800000,
        currency: 'ARS',
      }),
    ]
    supabaseMock.from.mockImplementation(() => {
      const next = chains.shift()
      if (!next) throw new Error('Unexpected Supabase query')
      return next
    })

    const response = await POST(makeContext())
    const body = await response.json()

    expect(response.status).toBe(409)
    expect(body.error.message).toBe('billing_currency_conflict')
    expect(supabaseMock.from).toHaveBeenCalledTimes(4)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('blocks currency mismatch between stored quote and active country pricing (BRL quote vs ARS pricing)', async () => {
    paymentAccessMock.authorize.mockResolvedValue({
      id: 'dispatch-1',
      care_country: 'AR',
      tier_requested: 'general',
      status: 'pending_payment',
    })
    const chains = [
      buildChain(null),
      buildChain({
        referral_partner_id: null,
        referral_source_code: null,
        commercial_referral_partners: null,
      }),
      buildChain({
        country_code: 'AR',
        currency: 'ARS',
        consultation_price_minor: 3800000,
        doctor_fee_minor: 1500000,
        partner_commission_minor: 200000,
        require_payment_before_dispatch: true,
      }),
      buildChain({
        doctor_fee_minor: 4000,
        price_minor: 7900,
        currency: 'BRL',
      }),
    ]
    supabaseMock.from.mockImplementation(() => {
      const next = chains.shift()
      if (!next) throw new Error('Unexpected Supabase query')
      return next
    })

    const response = await POST(makeContext())
    const body = await response.json()

    expect(response.status).toBe(409)
    expect(body.error.message).toBe('billing_currency_conflict')
    expect(supabaseMock.from).toHaveBeenCalledTimes(4)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('refuses silent price change and requires explicit reconfirmation when patient consultation price changed (AR)', async () => {
    paymentAccessMock.authorize.mockResolvedValue({
      id: 'dispatch-1',
      care_country: 'AR',
      tier_requested: 'general',
      status: 'pending_payment',
    })
    const chains = [
      buildChain(null),
      buildChain({
        referral_partner_id: null,
        referral_source_code: null,
        commercial_referral_partners: null,
      }),
      buildChain({
        country_code: 'AR',
        currency: 'ARS',
        consultation_price_minor: 3800000,
        doctor_fee_minor: 1500000,
        partner_commission_minor: 200000,
        require_payment_before_dispatch: true,
      }),
      buildChain({
        doctor_fee_minor: 800000,
        price_minor: 1500000,
        currency: 'ARS',
      }),
    ]
    supabaseMock.from.mockImplementation(() => {
      const next = chains.shift()
      if (!next) throw new Error('Unexpected Supabase query')
      return next
    })

    const response = await POST(makeContext())
    const body = await response.json()

    expect(response.status).toBe(409)
    expect(body.error).toMatchObject({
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
    expect(supabaseMock.from).toHaveBeenCalledTimes(4)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('refuses silent price change and requires explicit reconfirmation when patient consultation price changed (BR)', async () => {
    paymentAccessMock.authorize.mockResolvedValue({
      id: 'dispatch-1',
      care_country: 'BR',
      tier_requested: 'general',
      status: 'pending_payment',
    })
    const chains = [
      buildChain(null),
      buildChain({
        referral_partner_id: null,
        referral_source_code: null,
        commercial_referral_partners: null,
      }),
      buildChain({
        country_code: 'BR',
        currency: 'BRL',
        consultation_price_minor: 7900,
        doctor_fee_minor: 4000,
        partner_commission_minor: 1000,
        require_payment_before_dispatch: true,
      }),
      buildChain({
        doctor_fee_minor: 4000,
        price_minor: 6990,
        currency: 'BRL',
      }),
    ]
    supabaseMock.from.mockImplementation(() => {
      const next = chains.shift()
      if (!next) throw new Error('Unexpected Supabase query')
      return next
    })

    const response = await POST(makeContext())
    const body = await response.json()

    expect(response.status).toBe(409)
    expect(body.error).toMatchObject({
      code: 'CONFLICT',
      message: 'pharmacy_quote_price_changed',
      details: {
        action: 'reconfirm_price',
        requiresReconfirmation: true,
        currency: 'BRL',
        quotedPriceMinor: 6990,
        currentPriceMinor: 7900,
      },
    })
    expect(supabaseMock.from).toHaveBeenCalledTimes(4)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('reuses existing pending checkout idempotently on retry after aligning stale quote without duplicating payment or preference', async () => {
    paymentAccessMock.authorize.mockResolvedValue({
      id: 'dispatch-1',
      care_country: 'AR',
      tier_requested: 'general',
      status: 'pending_payment',
    })
    const requoteChain = buildChain({
      doctor_fee_minor: 1500000,
      price_minor: 3800000,
      currency: 'ARS',
    })
    const chains = [
      buildChain({ id: 'payment-ar-existing', status: 'pending' }),
      buildChain({
        referral_partner_id: null,
        referral_source_code: null,
        commercial_referral_partners: null,
      }),
      buildChain({
        country_code: 'AR',
        currency: 'ARS',
        consultation_price_minor: 3800000,
        doctor_fee_minor: 1500000,
        partner_commission_minor: 200000,
        require_payment_before_dispatch: true,
      }),
      buildChain({
        doctor_fee_minor: 800000,
        price_minor: 3800000,
        currency: 'ARS',
      }),
      requoteChain,
      buildChain({
        id: 'payment-ar-existing',
        status: 'pending',
        checkout_url: 'https://www.mercadopago.com.ar/checkout/existing',
        amount_minor: 3800000,
        currency: 'ARS',
        provider: 'mercadopago',
        provider_preference_id: 'pref-existing',
        provider_payment_id: null,
        referral_source_code: null,
        metadata: {},
      }),
    ]
    supabaseMock.from.mockImplementation(() => {
      const next = chains.shift()
      if (!next) throw new Error('Unexpected Supabase query')
      return next
    })

    const response = await POST(makeContext())
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body.data).toMatchObject({
      status: 'pending',
      checkoutUrl: 'https://www.mercadopago.com.ar/checkout/existing',
      amountCents: 3800000,
      currency: 'ARS',
    })
    expect(requoteChain.update).toHaveBeenCalledWith({
      doctor_fee_minor: 1500000,
      doctor_fee_brl: null,
    })
    expect(supabaseMock.from).toHaveBeenCalledTimes(6)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('does not race with an initializing payment or duplicate preference on concurrent retry', async () => {
    paymentAccessMock.authorize.mockResolvedValue({
      id: 'dispatch-1',
      care_country: 'AR',
      tier_requested: 'general',
      status: 'pending_payment',
    })
    const chains = [
      buildChain({ id: 'payment-ar-init', status: 'initializing' }),
      buildChain({
        referral_partner_id: null,
        referral_source_code: null,
        commercial_referral_partners: null,
      }),
      buildChain({
        country_code: 'AR',
        currency: 'ARS',
        consultation_price_minor: 3800000,
        doctor_fee_minor: 1500000,
        partner_commission_minor: 200000,
        require_payment_before_dispatch: true,
      }),
      buildChain({
        doctor_fee_minor: 800000,
        price_minor: 3800000,
        currency: 'ARS',
      }),
    ]
    supabaseMock.from.mockImplementation(() => {
      const next = chains.shift()
      if (!next) throw new Error('Unexpected Supabase query')
      return next
    })

    const response = await POST(makeContext())
    const body = await response.json()

    expect(response.status).toBe(503)
    expect(body.error.message).toBe('checkout_already_initializing')
    expect(supabaseMock.from).toHaveBeenCalledTimes(4)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('recovers cleanly from a concurrent CAS requote race and returns the sibling pending checkout without duplicating preference', async () => {
    paymentAccessMock.authorize.mockResolvedValue({
      id: 'dispatch-1',
      care_country: 'AR',
      tier_requested: 'general',
      status: 'pending_payment',
    })
    const chains = [
      buildChain(null),
      buildChain({
        referral_partner_id: null,
        referral_source_code: null,
        commercial_referral_partners: null,
      }),
      buildChain({
        country_code: 'AR',
        currency: 'ARS',
        consultation_price_minor: 3800000,
        doctor_fee_minor: 1500000,
        partner_commission_minor: 200000,
        require_payment_before_dispatch: true,
      }),
      buildChain({
        doctor_fee_minor: 800000,
        price_minor: 3800000,
        currency: 'ARS',
      }),
      buildChain(null),
      buildChain({
        doctor_fee_minor: 1500000,
        price_minor: 3800000,
        currency: 'ARS',
        status: 'pending_payment',
      }),
      buildChain({
        id: 'payment-ar-sibling',
        status: 'pending',
        checkout_url: 'https://www.mercadopago.com.ar/checkout/sibling',
        amount_minor: 3800000,
        currency: 'ARS',
        provider: 'mercadopago',
        provider_preference_id: 'pref-sibling',
        provider_payment_id: null,
        referral_source_code: null,
        metadata: {},
      }),
    ]
    supabaseMock.from.mockImplementation(() => {
      const next = chains.shift()
      if (!next) throw new Error('Unexpected Supabase query')
      return next
    })

    const response = await POST(makeContext())
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body.data).toMatchObject({
      status: 'pending',
      checkoutUrl: 'https://www.mercadopago.com.ar/checkout/sibling',
      amountCents: 3800000,
      currency: 'ARS',
    })
    expect(supabaseMock.from).toHaveBeenCalledTimes(7)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('preserves accredited consultation credit path without checkout or pricing calls', async () => {
    paymentAccessMock.authorize.mockResolvedValue({
      id: 'dispatch-1',
      care_country: 'AR',
      tier_requested: 'general',
      status: 'searching',
      payment_funding_source: 'consultation_credit',
      credit_id: 'credit-ar-1',
      patient_id: 'patient-ar-1',
    })
    const chains = [
      buildChain(null),
      buildChain({
        id: 'credit-ar-1',
        patient_id: 'patient-ar-1',
        care_country: 'AR',
        status: 'reserved',
        reserved_dispatch_request_id: 'dispatch-1',
        consumed_dispatch_request_id: null,
      }),
    ]
    supabaseMock.from.mockImplementation(() => {
      const next = chains.shift()
      if (!next) throw new Error('Unexpected Supabase query')
      return next
    })

    const response = await POST(makeContext())
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body.data).toMatchObject({
      status: 'approved',
      fundedByCredit: true,
      fundingSource: 'consultation_credit',
      creditId: 'credit-ar-1',
      checkoutUrl: null,
      amountCents: 0,
      currency: 'ARS',
    })
    expect(supabaseMock.from).toHaveBeenCalledTimes(2)
    expect(fetch).not.toHaveBeenCalled()
  })
  it('routes ARS checkout through the Argentina MLA portal broker', async () => {
    paymentAccessMock.authorize.mockResolvedValue({
      id: 'dispatch-1',
      care_country: 'AR',
      tier_requested: 'general',
      status: 'pending_payment',
    })
    const partner = buildChain({
      referral_partner_id: 'partner-jordan',
      commercial_referral_partners: { code: 'JORDAN', active: true },
    })
    const tariff = buildChain({
      country_code: 'AR', currency: 'ARS', consultation_price_minor: 1500000,
      doctor_fee_minor: 800000, partner_commission_minor: 200000,
      require_payment_before_dispatch: true,
    })
    const quote = buildChain({ doctor_fee_minor: 800000, price_minor: 1500000, currency: 'ARS' })
    const oldPayment = buildChain(null)
    const switches = buildChain({
      jordan_qr_payments_enabled: true,
      pharmacy_express_payments_enabled: true,
      global_pix_mp_payments_enabled: true,
    })
    const scopes = buildChain([
      { scope_key: 'AR', commercial_status: 'enabled', financial_status: 'ready' },
      { scope_key: 'EXPRESS', commercial_status: 'enabled', financial_status: 'ready' },
      { scope_key: 'JORDAN', commercial_status: 'enabled', financial_status: 'ready' },
    ])
    const insert = buildChain({ id: 'payment-ar-mercadopago' })
    const saved = buildChain({ id: 'payment-ar-mercadopago' })
    const chains = [buildChain(null), partner, tariff, quote, oldPayment, switches, scopes, insert, saved]
    supabaseMock.from.mockImplementation(() => {
      const next = chains.shift()
      if (!next) throw new Error('Unexpected Supabase query')
      return next
    })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: {
          id: 'preference-ar-1',
          init_point: 'https://www.mercadopago.com.ar/checkout/test',
        },
      }),
    }))

    const response = await POST(makeContext())
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body.data).toMatchObject({
      status: 'pending',
      checkoutUrl: 'https://www.mercadopago.com.ar/checkout/test',
      amountCents: 1500000,
      currency: 'ARS',
    })
    expect(insert.insert).toHaveBeenCalledWith(expect.objectContaining({
      dispatch_request_id: 'dispatch-1',
      amount_minor: 1500000,
      currency: 'ARS',
      status: 'initializing',
      provider: 'mercadopago',
    }))
    expect(fetch).toHaveBeenCalledWith(
      'https://empresa.autamedica.com/api/ops/mercadopago/argentina-broker',
      expect.objectContaining({ method: 'POST' }),
    )
    expect(supabaseMock.from).toHaveBeenCalledTimes(9)
  })

  it('recovers an old Argentine manual placeholder into a real MLA checkout', async () => {
    paymentAccessMock.authorize.mockResolvedValue({
      id: 'dispatch-1',
      care_country: 'AR',
      tier_requested: 'general',
      status: 'pending_payment',
    })
    const partner = buildChain({
      referral_partner_id: null,
      commercial_referral_partners: null,
    })
    const tariff = buildChain({
      country_code: 'AR', currency: 'ARS', consultation_price_minor: 1500000,
      doctor_fee_minor: 800000, partner_commission_minor: 200000,
      require_payment_before_dispatch: true,
    })
    const quote = buildChain({ doctor_fee_minor: 800000, price_minor: 1500000, currency: 'ARS' })
    const placeholder = buildChain({
      id: 'payment-ar-placeholder',
      status: 'pending',
      checkout_url: null,
      amount_minor: 1500000,
      currency: 'ARS',
      provider: 'manual',
      provider_preference_id: null,
      provider_payment_id: null,
      metadata: { payment_mode: 'manual_pilot', manual_approval_pending: true, country_code: 'AR' },
    })
    const recovered = buildChain({ id: 'payment-ar-placeholder' })
    const saved = buildChain({ id: 'payment-ar-placeholder' })
    const chains = [buildChain(null), partner, tariff, quote, placeholder, recovered, saved]
    supabaseMock.from.mockImplementation(() => {
      const next = chains.shift()
      if (!next) throw new Error('Unexpected Supabase query')
      return next
    })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: {
          id: 'preference-ar-recovered',
          init_point: 'https://www.mercadopago.com.ar/checkout/recovered',
        },
      }),
    }))

    const response = await POST(makeContext())
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body.data).toMatchObject({
      status: 'pending',
      checkoutUrl: 'https://www.mercadopago.com.ar/checkout/recovered',
      currency: 'ARS',
    })
    expect(recovered.update).toHaveBeenCalledWith(expect.objectContaining({
      status: 'initializing',
      provider: 'mercadopago',
      metadata: expect.objectContaining({
        payment_mode: 'mercadopago',
        manual_approval_pending: false,
        recovered_from_manual_placeholder_at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/),
      }),
    }))
    const recoveryPayload = recovered.update.mock.calls[0]?.[0] as {
      provider?: string
      status?: string
      metadata?: Record<string, unknown>
    }
    expect(recoveryPayload).toMatchObject({
      provider: 'mercadopago',
      status: 'initializing',
      metadata: {
        payment_mode: 'mercadopago',
        manual_approval_pending: false,
      },
    })
    expect(typeof recoveryPayload.metadata?.recovered_from_manual_placeholder_at).toBe('string')
    expect(fetch).toHaveBeenCalledWith(
      'https://empresa.autamedica.com/api/ops/mercadopago/argentina-broker',
      expect.objectContaining({ method: 'POST' }),
    )
    expect(supabaseMock.from).toHaveBeenCalledTimes(7)
  })

  it('creates checkout even when country capacity is zero (paid credit, first in queue)', async () => {
    supabaseMock.rpc.mockResolvedValue({ data: 0, error: null })
    const response = await POST(makeContext())
    const body = await response.json()
    expect(response.status).toBe(200)
    expect(body.data.status).toBe('pending')
    expect(supabaseMock.rpc).not.toHaveBeenCalledWith('get_country_on_duty_capacity', expect.anything())
    expect(mainPaymentInsertChain?.insert).toHaveBeenCalled()
    expect(fetch).toHaveBeenCalledTimes(1)
  })

})
