import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { mockAdminClient } = vi.hoisted(() => ({
  mockAdminClient: { current: null as unknown },
}))

vi.mock('@/lib/runtime-env', () => ({
  getRuntimeEnvValue: (key: string) => process.env[key],
  primeRuntimeEnv: vi.fn(),
  resolveGuestSecret: (env?: Record<string, unknown> | null) =>
    typeof env?.GUEST_TOKEN_SECRET === 'string' ? env.GUEST_TOKEN_SECRET : null,
}))

vi.mock('@/lib/observability/sentry', () => ({
  captureSentryException: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: () => mockAdminClient.current,
}))

import { createMercadoPagoBrokerHeaders } from '@/lib/payments/mercadopago-broker-signature'
import { POST as brokerPost } from './argentina-broker'
import { POST as argentinaWebhookPost } from './argentina-webhook'
import { POST as verifiedPaymentPost } from './verified-argentina-payment'

const PATIENT_ID = '22222222-2222-4222-8222-222222222222'
const BROKER_SECRET = 'shared-guest-token-secret-2026'
const MLA_TOKEN = 'APP_USR-mla-company-token'
const MLA_WEBHOOK_SECRET = 'mla-webhook-secret-2026'

async function signMercadoPagoWebhook(paymentId: string, requestId: string, ts: string, secret: string): Promise<string> {
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const manifest = `id:${paymentId};request-id:${requestId};ts:${ts};`
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(manifest))
  const hex = Array.from(new Uint8Array(signature), (b) => b.toString(16).padStart(2, '0')).join('')
  return `ts=${ts},v1=${hex}`
}

function makeSupabaseWalletMock(options: {
  careCountry: 'AR' | 'BR'
  walletCurrency: 'ARS' | 'BRL' | null
}) {
  const rpc = vi.fn().mockResolvedValue({
    data: [{ success: true, ledger_id: 'ledger-ar-1', new_available_credit_cents: 50000 }],
    error: null,
  })
  const from = vi.fn((table: string) => ({
    select: () => ({
      eq: () => ({
        maybeSingle: async () => {
          if (table === 'patients') {
            return {
              data: {
                id: PATIENT_ID,
                cpf: options.careCountry === 'BR' ? '12345678901' : null,
                dni: options.careCountry === 'AR' ? '30111222' : null,
                care_country: options.careCountry,
              },
              error: null,
            }
          }
          if (table === 'patient_wallets') {
            return {
              data: options.walletCurrency ? { currency: options.walletCurrency } : null,
              error: null,
            }
          }
          return { data: null, error: null }
        },
      }),
    }),
  }))

  return { client: { from, rpc }, from, rpc }
}

describe('Argentina MLA wallet topup broker + webhook + verified reconciliation', () => {
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    vi.clearAllMocks()
    mockAdminClient.current = null
    delete process.env.MERCADOPAGO_ACCESS_TOKEN
    delete process.env.MERCADOPAGO_WEBHOOK_SECRET
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it('creates an ARS wallet topup preference on MLA account after verifying /users/me AR/MLA', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/users/me')) {
        return new Response(JSON.stringify({ country_id: 'AR', site_id: 'MLA' }), { status: 200 })
      }
      if (url.endsWith('/checkout/preferences')) {
        return new Response(
          JSON.stringify({
            id: 'mla-pref-1',
            init_point: 'https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=mla-pref-1',
          }),
          { status: 200 },
        )
      }
      return new Response('not found', { status: 404 })
    })
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const rawBody = JSON.stringify({
      action: 'create_wallet_topup_preference',
      patientId: PATIENT_ID,
      amountMinor: 50000,
      payerEmail: 'paciente.ar@example.com',
      returnBaseUrl: 'https://www.autamedica.com',
    })
    const env = { GUEST_TOKEN_SECRET: BROKER_SECRET, MERCADOPAGO_ACCESS_TOKEN: MLA_TOKEN }
    const headers = await createMercadoPagoBrokerHeaders(
      'POST',
      '/api/ops/mercadopago/argentina-broker',
      rawBody,
      env,
    )
    const request = new Request('https://empresa.autamedica.com/api/ops/mercadopago/argentina-broker', {
      method: 'POST',
      headers,
      body: rawBody,
    })

    const response = await brokerPost({
      request,
      locals: { runtime: { env } },
    } as never)

    expect(response.status).toBe(200)
    const json = await response.json() as { success: boolean; data: Record<string, unknown> }
    expect(json).toEqual({
      success: true,
      data: {
        id: 'mla-pref-1',
        init_point: 'https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=mla-pref-1',
        currency: 'ARS',
      },
    })

    const prefCall = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/checkout/preferences'))
    expect(prefCall).toBeDefined()
    const prefBody = JSON.parse(String(prefCall?.[1]?.body)) as {
      items: Array<{ currency_id: string; unit_price: number }>
      external_reference: string
      notification_url: string
      back_urls: Record<string, string>
      metadata: Record<string, unknown>
    }
    expect(prefBody.items[0].currency_id).toBe('ARS')
    expect(prefBody.items[0].unit_price).toBe(500)
    expect(prefBody.external_reference).toBe(`wallet_topup:${PATIENT_ID}`)
    expect(prefBody.notification_url).toBe('https://empresa.autamedica.com/api/ops/mercadopago/argentina-webhook')
    expect(prefBody.back_urls.success).toBe('https://www.autamedica.com/patients/appointments?payment=success&type=wallet_topup')
    expect(prefBody.metadata).toMatchObject({
      type: 'wallet_topup',
      payment_type: 'wallet_topup',
      patient_id: PATIENT_ID,
      amount_cents: 50000,
      currency: 'ARS',
      country_code: 'AR',
    })
  })

  it('rejects broker wallet topup if company secret resolves to MLB instead of MLA', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ country_id: 'BR', site_id: 'MLB' }), { status: 200 }),
    ) as unknown as typeof fetch

    const rawBody = JSON.stringify({
      action: 'create_wallet_topup_preference',
      patientId: PATIENT_ID,
      amountMinor: 50000,
      payerEmail: 'paciente.ar@example.com',
    })
    const env = { GUEST_TOKEN_SECRET: BROKER_SECRET, MERCADOPAGO_ACCESS_TOKEN: 'wrong-mlb-token' }
    const headers = await createMercadoPagoBrokerHeaders(
      'POST',
      '/api/ops/mercadopago/argentina-broker',
      rawBody,
      env,
    )
    const request = new Request('https://empresa.autamedica.com/api/ops/mercadopago/argentina-broker', {
      method: 'POST',
      headers,
      body: rawBody,
    })

    const response = await brokerPost({
      request,
      locals: { runtime: { env } },
    } as never)

    expect(response.status).toBe(503)
    const body = await response.json() as { error?: { message?: string } }
    expect(body.error?.message).toBe('argentina_mercadopago_token_wrong_account')
  })

  it('supports get_wallet_topup_payment and search_wallet_topup_payment via MLA broker', async () => {
    const validPayment = {
      id: 888001,
      status: 'approved',
      transaction_amount: 500,
      currency_id: 'ARS',
      external_reference: `wallet_topup:${PATIENT_ID}`,
      date_approved: '2026-12-02T22:00:00Z',
      metadata: {
        type: 'wallet_topup',
        patient_id: PATIENT_ID,
        amount_cents: 50000,
        currency: 'ARS',
      },
    }

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/users/me')) {
        return new Response(JSON.stringify({ country_id: 'AR', site_id: 'MLA' }), { status: 200 })
      }
      if (url.includes('/v1/payments/888001')) {
        return new Response(JSON.stringify(validPayment), { status: 200 })
      }
      if (url.includes('/v1/payments/search')) {
        return new Response(JSON.stringify({ results: [validPayment] }), { status: 200 })
      }
      return new Response('not found', { status: 404 })
    }) as unknown as typeof fetch

    const env = { GUEST_TOKEN_SECRET: BROKER_SECRET, MERCADOPAGO_ACCESS_TOKEN: MLA_TOKEN }

    const getBody = JSON.stringify({
      action: 'get_wallet_topup_payment',
      patientId: PATIENT_ID,
      paymentId: '888001',
    })
    const getHeaders = await createMercadoPagoBrokerHeaders(
      'POST',
      '/api/ops/mercadopago/argentina-broker',
      getBody,
      env,
    )
    const getRes = await brokerPost({
      request: new Request('https://empresa.autamedica.com/api/ops/mercadopago/argentina-broker', {
        method: 'POST',
        headers: getHeaders,
        body: getBody,
      }),
      locals: { runtime: { env } },
    } as never)

    expect(getRes.status).toBe(200)
    const getJson = await getRes.json() as { success: boolean; data: { found: boolean; payment?: { id: string } } }
    expect(getJson.data.found).toBe(true)
    expect(getJson.data.payment?.id).toBe('888001')

    const searchBody = JSON.stringify({
      action: 'search_wallet_topup_payment',
      patientId: PATIENT_ID,
    })
    const searchHeaders = await createMercadoPagoBrokerHeaders(
      'POST',
      '/api/ops/mercadopago/argentina-broker',
      searchBody,
      env,
    )
    const searchRes = await brokerPost({
      request: new Request('https://empresa.autamedica.com/api/ops/mercadopago/argentina-broker', {
        method: 'POST',
        headers: searchHeaders,
        body: searchBody,
      }),
      locals: { runtime: { env } },
    } as never)

    expect(searchRes.status).toBe(200)
    const searchJson = await searchRes.json() as { success: boolean; data: { found: boolean; payments: unknown[] } }
    expect(searchJson.data.found).toBe(true)
    expect(searchJson.data.payments).toHaveLength(1)
  })

  it('forwards verified ARS wallet_topup from argentina-webhook and credits patient wallet via verified-argentina-payment', async () => {
    const db = makeSupabaseWalletMock({ careCountry: 'AR', walletCurrency: 'ARS' })
    mockAdminClient.current = db.client

    const env = {
      GUEST_TOKEN_SECRET: BROKER_SECRET,
      MERCADOPAGO_ACCESS_TOKEN: MLA_TOKEN,
      MERCADOPAGO_WEBHOOK_SECRET: MLA_WEBHOOK_SECRET,
    }

    let forwardedRequest: Request | null = null
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url === 'https://api.mercadopago.com/v1/payments/777123') {
        return new Response(
          JSON.stringify({
            id: 777123,
            status: 'approved',
            transaction_amount: 500,
            currency_id: 'ARS',
            external_reference: `wallet_topup:${PATIENT_ID}`,
            date_approved: '2026-12-02T22:10:00Z',
            metadata: {
              type: 'wallet_topup',
              payment_type: 'wallet_topup',
              patient_id: PATIENT_ID,
              amount_cents: 50000,
              currency: 'ARS',
            },
          }),
          { status: 200 },
        )
      }
      if (url === 'https://paciente.autamedica.com/api/ops/mercadopago/verified-argentina-payment') {
        forwardedRequest = new Request(url, init)
        return verifiedPaymentPost({
          request: forwardedRequest,
          locals: { runtime: { env: { GUEST_TOKEN_SECRET: BROKER_SECRET } } },
        } as never)
      }
      return new Response('unexpected', { status: 500 })
    }) as unknown as typeof fetch

    const webhookBody = JSON.stringify({ type: 'payment', data: { id: '777123' } })
    const requestId = 'req-mla-777123'
    const ts = String(Math.floor(Date.now() / 1000))
    const xSignature = await signMercadoPagoWebhook('777123', requestId, ts, MLA_WEBHOOK_SECRET)

    const webhookRes = await argentinaWebhookPost({
      request: new Request('https://empresa.autamedica.com/api/ops/mercadopago/argentina-webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-signature': xSignature,
          'x-request-id': requestId,
        },
        body: webhookBody,
      }),
      locals: { runtime: { env } },
    } as never)

    expect(webhookRes.status).toBe(200)
    expect(forwardedRequest).not.toBeNull()
    expect(db.rpc).toHaveBeenCalledWith('grant_patient_wallet_credit', {
      p_patient_id: PATIENT_ID,
      p_amount_cents: 50000,
      p_reason: 'Carga de Saldo vía Mercado Pago MLA (Pago ID: 777123)',
      p_idempotency_key: 'wallet_topup:777123',
    })
  })

  it('refuses to credit a BRL wallet when an ARS payment reaches verified-argentina-payment', async () => {
    const db = makeSupabaseWalletMock({ careCountry: 'BR', walletCurrency: 'BRL' })
    mockAdminClient.current = db.client

    const env = { GUEST_TOKEN_SECRET: BROKER_SECRET }
    const rawBody = JSON.stringify({
      payment: {
        id: '777999',
        status: 'approved',
        transaction_amount: 500,
        currency_id: 'ARS',
        external_reference: `wallet_topup:${PATIENT_ID}`,
        metadata: {
          type: 'wallet_topup',
          payment_type: 'wallet_topup',
          patient_id: PATIENT_ID,
          amount_cents: 50000,
          currency: 'ARS',
        },
      },
    })
    const headers = await createMercadoPagoBrokerHeaders(
      'POST',
      '/api/ops/mercadopago/verified-argentina-payment',
      rawBody,
      env,
    )

    const response = await verifiedPaymentPost({
      request: new Request('https://paciente.autamedica.com/api/ops/mercadopago/verified-argentina-payment', {
        method: 'POST',
        headers,
        body: rawBody,
      }),
      locals: { runtime: { env } },
    } as never)

    expect(response.status).toBe(200)
    const json = await response.json() as { data: { handled: boolean; credited: boolean; reason?: string } }
    expect(json.data).toEqual({
      received: true,
      handled: false,
      credited: false,
      reason: 'wallet_currency_mismatch',
    })
    expect(db.rpc).not.toHaveBeenCalled()
  })
})
