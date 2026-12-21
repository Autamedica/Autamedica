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

vi.mock('@/lib/clinical-safety/services/care-episodes.service', () => ({
  careEpisodesService: {
    upsertForPaidAppointment: vi.fn().mockResolvedValue(undefined),
  },
}))

import { createMercadoPagoBrokerHeaders } from '@/lib/payments/mercadopago-broker-signature'
import { POST as brokerPost } from './argentina-broker'
import { POST as argentinaWebhookPost } from './argentina-webhook'
import { POST as verifiedPaymentPost } from './verified-argentina-payment'

const PATIENT_ID = '22222222-2222-4222-8222-222222222222'
const DOCTOR_ID = '33333333-3333-4333-8333-333333333333'
const APPOINTMENT_ID = '44444444-4444-4444-8444-444444444444'
const BROKER_SECRET = 'shared-guest-token-secret-2026'
const MLA_TOKEN = 'mp-test-mla-company-token'
const MLA_WEBHOOK_SECRET = 'mla-webhook-secret-2026'

async function signMercadoPagoWebhook(
  paymentId: string,
  requestId: string,
  ts: string,
  secret: string,
): Promise<string> {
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

function makeAppointmentReconcileSupabaseMock() {
  const upsertedPayloads: Record<string, unknown>[] = []
  const updatedRows: Array<{ table: string; payload: Record<string, unknown> }> = []

  const from = vi.fn((table: string) => ({
    select: () => ({
      eq: () => ({
        maybeSingle: async () => {
          if (table === 'appointments') {
            return {
              data: {
                id: APPOINTMENT_ID,
                patient_id: PATIENT_ID,
                doctor_id: DOCTOR_ID,
                start_time: '2026-12-26T15:00:00Z',
                type: 'telemedicine',
                status: 'payment_pending',
                doctor: {
                  id: DOCTOR_ID,
                  consultation_fee: 2500000,
                  care_country: 'AR',
                  timezone: 'America/Argentina/Buenos_Aires',
                  payout_cbu: null,
                  payout_alias: null,
                },
              },
              error: null,
            }
          }
          if (table === 'appointment_payments') {
            return {
              data: {
                id: 'pay-ar-existing',
                gross_amount: 2500000,
                currency: 'ARS',
                patient_id: PATIENT_ID,
                doctor_id: DOCTOR_ID,
              },
              error: null,
            }
          }
          return { data: null, error: null }
        },
      }),
    }),
    upsert: (payload: Record<string, unknown>) => {
      upsertedPayloads.push(payload)
      return Promise.resolve({ data: null, error: null })
    },
    update: (payload: Record<string, unknown>) => {
      updatedRows.push({ table, payload })
      return {
        eq: async () => ({ error: null }),
      }
    },
  }))

  return { client: { from }, upsertedPayloads, updatedRows }
}

describe('Argentina MLA appointment broker + webhook + verified reconciliation (Issue #1060)', () => {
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

  it('creates an ARS appointment checkout preference on MLA with exact amount and external reference', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/users/me')) {
        return new Response(JSON.stringify({ country_id: 'AR', site_id: 'MLA' }), { status: 200 })
      }
      if (url.endsWith('/checkout/preferences')) {
        return new Response(
          JSON.stringify({
            id: 'mla-apt-pref-1',
            init_point: 'https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=mla-apt-pref-1',
          }),
          { status: 200 },
        )
      }
      return new Response('not found', { status: 404 })
    })
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const rawBody = JSON.stringify({
      action: 'create_appointment_preference',
      appointmentId: APPOINTMENT_ID,
      patientId: PATIENT_ID,
      doctorId: DOCTOR_ID,
      amountMinor: 2500000,
      appointmentType: 'telemedicine',
      returnBaseUrl: 'https://paciente.autamedica.com',
    })
    const env = { GUEST_TOKEN_SECRET: BROKER_SECRET, MERCADOPAGO_ACCESS_TOKEN: MLA_TOKEN }
    const headers = await createMercadoPagoBrokerHeaders(
      'POST',
      '/api/ops/mercadopago/argentina-broker',
      rawBody,
      env,
    )

    const response = await brokerPost({
      request: new Request('https://empresa.autamedica.com/api/ops/mercadopago/argentina-broker', {
        method: 'POST',
        headers,
        body: rawBody,
      }),
      locals: { runtime: { env } },
    } as never)

    expect(response.status).toBe(200)
    const json = (await response.json()) as { success: boolean; data: Record<string, unknown> }
    expect(json).toEqual({
      success: true,
      data: {
        id: 'mla-apt-pref-1',
        init_point: 'https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=mla-apt-pref-1',
        currency: 'ARS',
      },
    })

    const prefCall = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/checkout/preferences'))
    expect(prefCall).toBeDefined()
    const prefBody = JSON.parse(String(prefCall?.[1]?.body)) as {
      items: Array<{ currency_id: string; unit_price: number }>
      external_reference: string
      notification_url: string
      metadata: Record<string, unknown>
    }
    expect(prefBody.items[0]?.currency_id).toBe('ARS')
    expect(prefBody.items[0]?.unit_price).toBe(25000)
    expect(prefBody.external_reference).toBe(`apt:${APPOINTMENT_ID}`)
    expect(prefBody.notification_url).toBe(
      'https://empresa.autamedica.com/api/ops/mercadopago/argentina-webhook',
    )
    expect(prefBody.metadata).toMatchObject({
      payment_type: 'appointment',
      appointment_id: APPOINTMENT_ID,
      patient_id: PATIENT_ID,
      doctor_id: DOCTOR_ID,
      amount_cents: 2500000,
      currency: 'ARS',
      country_code: 'AR',
    })
  })

  it('forwards verified ARS appointment webhook and confirms appointment with identical ARS amount', async () => {
    const db = makeAppointmentReconcileSupabaseMock()
    mockAdminClient.current = db.client

    const env = {
      GUEST_TOKEN_SECRET: BROKER_SECRET,
      MERCADOPAGO_ACCESS_TOKEN: MLA_TOKEN,
      MERCADOPAGO_WEBHOOK_SECRET: MLA_WEBHOOK_SECRET,
    }

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url === 'https://api.mercadopago.com/v1/payments/999123') {
        return new Response(
          JSON.stringify({
            id: 999123,
            status: 'approved',
            transaction_amount: 25000,
            currency_id: 'ARS',
            external_reference: `apt:${APPOINTMENT_ID}`,
            date_approved: '2026-12-21T18:05:00Z',
            metadata: {
              payment_type: 'appointment',
              appointment_id: APPOINTMENT_ID,
              patient_id: PATIENT_ID,
              doctor_id: DOCTOR_ID,
              currency: 'ARS',
            },
          }),
          { status: 200 },
        )
      }
      if (url === 'https://paciente.autamedica.com/api/ops/mercadopago/verified-argentina-payment') {
        return verifiedPaymentPost({
          request: new Request(url, init),
          locals: { runtime: { env: { GUEST_TOKEN_SECRET: BROKER_SECRET } } },
        } as never)
      }
      return new Response('unexpected', { status: 500 })
    }) as unknown as typeof fetch

    const webhookBody = JSON.stringify({ type: 'payment', data: { id: '999123' } })
    const requestId = 'req-mla-apt-999123'
    const ts = String(Math.floor(Date.now() / 1000))
    const xSignature = await signMercadoPagoWebhook('999123', requestId, ts, MLA_WEBHOOK_SECRET)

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
    expect(db.upsertedPayloads[0]).toMatchObject({
      appointment_id: APPOINTMENT_ID,
      gross_amount: 2500000,
      currency: 'ARS',
      status: 'approved',
    })
    expect(db.updatedRows[0]).toMatchObject({
      table: 'appointments',
      payload: expect.objectContaining({ status: 'confirmed' }),
    })
  })
})
