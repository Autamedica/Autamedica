import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

const { mockAdminClient, mockAuthorizePayment } = vi.hoisted(() => ({
  mockAdminClient: { current: null as unknown },
  mockAuthorizePayment: vi.fn(),
}))

vi.mock('@autamedica/shared', () => {
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), child: vi.fn() }
  logger.child.mockReturnValue(logger)
  return { logger }
})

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

vi.mock('@/lib/pharmacy/payments/guest-payment-access', () => ({
  authorizePharmacyPaymentRequest: mockAuthorizePayment,
  hasSecureGuestPaymentSecret: () => true,
}))

import { POST as brokerPost } from './argentina-broker'
import { POST as argentinaWebhookPost } from './argentina-webhook'
import { POST as verifiedPaymentPost } from './verified-argentina-payment'
import { POST as paymentStatusPost } from '@/pages/api/pharmacy/dispatch/payment/status'
import {
  classifyVerifiedPharmacyPayment,
  reconcilePharmacyProviderPayment,
  type LocalPharmacyPayment,
  type VerifiedPharmacyProviderPayment,
} from '@/lib/pharmacy/payments/referral-finance'

const DISPATCH_ID = '11111111-1111-4111-8111-111111111111'
const PAYMENT_ROW_ID = '22222222-2222-4222-8222-222222222222'
const BROKER_SECRET = 'ab'.repeat(32)
const MLA_TOKEN = 'APP_USR-mla-pharmacy-test-token'
const MLA_WEBHOOK_SECRET = 'mla-webhook-secret-1227-test'
const CONSULTATION_ARS_MINOR = 3800000
const WEBHOOK_ENDPOINT = 'http://localhost/api/ops/mercadopago/argentina-webhook'
const STATUS_ENDPOINT = 'http://localhost/api/pharmacy/dispatch/payment/status'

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

interface StoredPaymentRow {
  id: string
  dispatch_request_id: string
  provider: string
  provider_payment_id: string | null
  provider_preference_id: string | null
  status: string
  amount_minor: number
  currency: string
  paid_at: string | null
  provider_amount_refunded_minor: number
  provider_chargeback_minor: number
  provider_fee_minor: number | null
  metadata: Record<string, unknown>
}

interface RecordedWebhookRow {
  id: string
  provider_event_id: string
  provider_payment_id: string
  processing_status: string
  duplicate_count: number
  error_detail: string | null
  minimized_payload: Record<string, unknown>
}

function makePharmacyReconcileDb(initial?: Partial<StoredPaymentRow>) {
  const row: StoredPaymentRow = {
    id: PAYMENT_ROW_ID,
    dispatch_request_id: DISPATCH_ID,
    provider: 'mercadopago',
    provider_payment_id: null,
    provider_preference_id: 'pref-ar-1227',
    status: 'pending',
    amount_minor: CONSULTATION_ARS_MINOR,
    currency: 'ARS',
    paid_at: null,
    provider_amount_refunded_minor: 0,
    provider_chargeback_minor: 0,
    provider_fee_minor: null,
    metadata: { payment_type: 'pharmacy_consultation', dispatch_id: DISPATCH_ID },
    ...initial,
  }

  const webhookEvents = new Map<string, RecordedWebhookRow>()
  const updates: Array<Record<string, unknown>> = []

  const rpc = vi.fn(async (fn: string, args: Record<string, unknown> = {}) => {
    if (fn === 'record_payment_webhook_event') {
      const key = String(args.p_provider_event_id)
      const existing = webhookEvents.get(key)
      if (existing) {
        existing.duplicate_count += 1
        return {
          data: {
            event_id: existing.id,
            is_duplicate: true,
            duplicate_count: existing.duplicate_count,
            processing_status: existing.processing_status,
          },
          error: null,
        }
      }
      const created: RecordedWebhookRow = {
        id: `wh-evt-${webhookEvents.size + 1}`,
        provider_event_id: key,
        provider_payment_id: String(args.p_provider_payment_id ?? ''),
        processing_status: 'received',
        duplicate_count: 0,
        error_detail: null,
        minimized_payload: (args.p_minimized_payload ?? {}) as Record<string, unknown>,
      }
      webhookEvents.set(key, created)
      return {
        data: {
          event_id: created.id,
          is_duplicate: false,
          duplicate_count: 0,
          processing_status: created.processing_status,
        },
        error: null,
      }
    }
    if (fn === 'complete_payment_webhook_event') {
      const eventId = String(args.p_event_id)
      for (const entry of webhookEvents.values()) {
        if (entry.id === eventId) {
          entry.processing_status = String(args.p_processing_status)
          entry.error_detail = args.p_error_detail == null ? null : String(args.p_error_detail)
        }
      }
      return { data: { success: true }, error: null }
    }
    return { data: null, error: null }
  })

  const from = vi.fn((table: string) => {
    if (table !== 'pharmacy_dispatch_payments') {
      return {
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
      }
    }
    return {
      select: () => ({
        eq: (_col: string, value: string) => ({
          maybeSingle: async () => ({
            data: value.toLowerCase() === row.dispatch_request_id.toLowerCase() ? { ...row } : null,
            error: null,
          }),
        }),
      }),
      update: (payload: Record<string, unknown>) => ({
        eq: () => ({
          eq: () => ({
            in: async (_col: string, allowed: string[]) => {
              if (allowed.includes(row.status)) {
                updates.push(payload)
                Object.assign(row, payload)
              }
              return { error: null }
            },
          }),
        }),
      }),
    }
  })

  return {
    client: { from, rpc } as unknown as SupabaseClient,
    row,
    updates,
    webhookEvents,
    rpc,
  }
}

describe('Argentina MLA pharmacy webhook & backup reconciliation (Issue #1227)', () => {
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    vi.clearAllMocks()
    mockAdminClient.current = null
    mockAuthorizePayment.mockReset()
    delete process.env.MERCADOPAGO_ACCESS_TOKEN
    delete process.env.MERCADOPAGO_WEBHOOK_SECRET
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it('reconciles an approved AR pharmacy webhook (ARS 38.000) and records processed audit trace', async () => {
    const db = makePharmacyReconcileDb()
    mockAdminClient.current = db.client

    const env = {
      GUEST_TOKEN_SECRET: BROKER_SECRET,
      MERCADOPAGO_ACCESS_TOKEN: MLA_TOKEN,
      MERCADOPAGO_WEBHOOK_SECRET: MLA_WEBHOOK_SECRET,
    }

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/v1/payments/138000101')) {
        return new Response(
          JSON.stringify({
            id: 138000101,
            status: 'approved',
            transaction_amount: 38000,
            currency_id: 'ARS',
            external_reference: `pharm:${DISPATCH_ID}`,
            date_approved: '2026-12-11T14:20:00Z',
            metadata: {
              payment_type: 'pharmacy_consultation',
              dispatch_id: DISPATCH_ID,
            },
          }),
          { status: 200 },
        )
      }
      if (url.endsWith('/api/ops/mercadopago/verified-argentina-payment')) {
        return verifiedPaymentPost({
          request: new Request(url, init),
          locals: { runtime: { env: { GUEST_TOKEN_SECRET: BROKER_SECRET } } },
        } as never)
      }
      return new Response('unexpected', { status: 500 })
    }) as unknown as typeof fetch

    const requestId = 'req-ar-pharm-approved-1'
    const ts = String(Math.floor(Date.now() / 1000))
    const xSignature = await signMercadoPagoWebhook('138000101', requestId, ts, MLA_WEBHOOK_SECRET)

    const response = await argentinaWebhookPost({
      request: new Request(WEBHOOK_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-signature': xSignature,
          'x-request-id': requestId,
        },
        body: JSON.stringify({ type: 'payment', action: 'payment.updated', data: { id: 138000101 } }),
      }),
      locals: { runtime: { env } },
    } as never)

    expect(response.status).toBe(200)
    expect(db.row.status).toBe('approved')
    expect(db.row.provider_payment_id).toBe('138000101')
    expect(db.row.paid_at).toBe('2026-12-11T14:20:00Z')
    expect(db.updates).toHaveLength(1)

    const recorded = Array.from(db.webhookEvents.values())
    expect(recorded).toHaveLength(1)
    expect(recorded[0]).toMatchObject({
      provider_payment_id: '138000101',
      processing_status: 'processed',
      error_detail: null,
    })
  })

  it('records invalid webhook signature without secrets/PII and never reconciles', async () => {
    const db = makePharmacyReconcileDb()
    mockAdminClient.current = db.client
    const fetchMock = vi.fn()
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const env = {
      GUEST_TOKEN_SECRET: BROKER_SECRET,
      MERCADOPAGO_ACCESS_TOKEN: MLA_TOKEN,
      MERCADOPAGO_WEBHOOK_SECRET: MLA_WEBHOOK_SECRET,
    }

    const response = await argentinaWebhookPost({
      request: new Request(WEBHOOK_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-signature': 'ts=1700000000,v1=deadbeef',
          'x-request-id': 'req-invalid-sig-1',
        },
        body: JSON.stringify({
          type: 'payment',
          data: { id: '138000102' },
          email: 'patient@invalid.test',
        }),
      }),
      locals: { runtime: { env } },
    } as never)

    expect(response.status).toBe(401)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(db.row.status).toBe('pending')
    expect(db.updates).toHaveLength(0)

    const recorded = Array.from(db.webhookEvents.values())
    expect(recorded).toHaveLength(1)
    expect(recorded[0]).toMatchObject({
      provider_payment_id: '138000102',
      processing_status: 'failed',
      error_detail: 'invalid_webhook_signature',
    })
    expect(JSON.stringify(recorded[0]?.minimized_payload)).not.toContain(MLA_WEBHOOK_SECRET)
    expect(JSON.stringify(recorded[0]?.minimized_payload)).not.toContain('deadbeef')
    expect(recorded[0]?.minimized_payload).not.toHaveProperty('email')
  })

  it('reconciles approved AR pharmacy payment when metadata is absent but external_reference pharm:<id> is valid', async () => {
    const db = makePharmacyReconcileDb()
    mockAdminClient.current = db.client

    const env = {
      GUEST_TOKEN_SECRET: BROKER_SECRET,
      MERCADOPAGO_ACCESS_TOKEN: MLA_TOKEN,
      MERCADOPAGO_WEBHOOK_SECRET: MLA_WEBHOOK_SECRET,
    }

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/v1/payments/138000103')) {
        return new Response(
          JSON.stringify({
            id: 138000103,
            status: 'approved',
            transaction_amount: 38000,
            currency_id: 'ARS',
            external_reference: `pharm:${DISPATCH_ID}`,
            date_approved: '2026-12-11T15:00:00Z',
            metadata: {},
          }),
          { status: 200 },
        )
      }
      if (url.endsWith('/api/ops/mercadopago/verified-argentina-payment')) {
        return verifiedPaymentPost({
          request: new Request(url, init),
          locals: { runtime: { env: { GUEST_TOKEN_SECRET: BROKER_SECRET } } },
        } as never)
      }
      return new Response('unexpected', { status: 500 })
    }) as unknown as typeof fetch

    const requestId = 'req-ar-no-metadata-1'
    const ts = String(Math.floor(Date.now() / 1000))
    const xSignature = await signMercadoPagoWebhook('138000103', requestId, ts, MLA_WEBHOOK_SECRET)

    const response = await argentinaWebhookPost({
      request: new Request(WEBHOOK_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-signature': xSignature,
          'x-request-id': requestId,
        },
        body: JSON.stringify({ type: 'payment', data: { id: '138000103' } }),
      }),
      locals: { runtime: { env } },
    } as never)

    expect(response.status).toBe(200)
    expect(db.row.status).toBe('approved')
    expect(db.row.provider_payment_id).toBe('138000103')

    const recorded = Array.from(db.webhookEvents.values())
    expect(recorded[0]?.processing_status).toBe('processed')
  })

  it('returns 503 retriable and records failed trace when forwarding to patient portal is down', async () => {
    const db = makePharmacyReconcileDb()
    mockAdminClient.current = db.client

    const env = {
      GUEST_TOKEN_SECRET: BROKER_SECRET,
      MERCADOPAGO_ACCESS_TOKEN: MLA_TOKEN,
      MERCADOPAGO_WEBHOOK_SECRET: MLA_WEBHOOK_SECRET,
    }

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/v1/payments/138000104')) {
        return new Response(
          JSON.stringify({
            id: 138000104,
            status: 'approved',
            transaction_amount: 38000,
            currency_id: 'ARS',
            external_reference: `pharm:${DISPATCH_ID}`,
            date_approved: '2026-12-11T15:10:00Z',
            metadata: { payment_type: 'pharmacy_consultation', dispatch_id: DISPATCH_ID },
          }),
          { status: 200 },
        )
      }
      if (url.endsWith('/api/ops/mercadopago/verified-argentina-payment')) {
        return new Response('upstream unavailable', { status: 503 })
      }
      return new Response('unexpected', { status: 500 })
    }) as unknown as typeof fetch

    const requestId = 'req-ar-forward-down-1'
    const ts = String(Math.floor(Date.now() / 1000))
    const xSignature = await signMercadoPagoWebhook('138000104', requestId, ts, MLA_WEBHOOK_SECRET)

    const response = await argentinaWebhookPost({
      request: new Request(WEBHOOK_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-signature': xSignature,
          'x-request-id': requestId,
        },
        body: JSON.stringify({ type: 'payment', data: { id: '138000104' } }),
      }),
      locals: { runtime: { env } },
    } as never)

    expect(response.status).toBe(503)
    expect(db.row.status).toBe('pending')

    const recorded = Array.from(db.webhookEvents.values())
    expect(recorded[0]).toMatchObject({
      provider_payment_id: '138000104',
      processing_status: 'failed',
      error_detail: 'forward_transient_http_503',
    })
  })

  it('reconciles approved AR payment during status polling/return even when webhook never arrived', async () => {
    const db = makePharmacyReconcileDb({
      status: 'pending',
      provider_payment_id: null,
      provider_preference_id: 'pref-ar-missed-wh',
    })
    mockAdminClient.current = db.client
    mockAuthorizePayment.mockResolvedValue({
      id: DISPATCH_ID,
      cloudflare_room_id: 'room-ar-1',
      care_country: 'AR',
      tier_requested: 'general',
      status: 'pending_payment',
    })

    const env = {
      GUEST_TOKEN_SECRET: BROKER_SECRET,
      MERCADOPAGO_ACCESS_TOKEN: MLA_TOKEN,
    }

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/api/ops/mercadopago/argentina-broker')) {
        return brokerPost({
          request: new Request(url, init),
          locals: { runtime: { env } },
        } as never)
      }
      if (url.endsWith('/users/me')) {
        return new Response(JSON.stringify({ country_id: 'AR', site_id: 'MLA' }), { status: 200 })
      }
      if (url.includes('/v1/payments/search?')) {
        return new Response(
          JSON.stringify({
            results: [
              {
                id: 138000106,
                status: 'pending',
                transaction_amount: 38000,
                currency_id: 'ARS',
                external_reference: `pharm:${DISPATCH_ID}`,
                date_approved: null,
                metadata: {},
              },
              {
                id: 138000105,
                status: 'approved',
                transaction_amount: 38000,
                currency_id: 'ARS',
                external_reference: `pharm:${DISPATCH_ID}`,
                date_approved: '2026-12-11T16:00:00Z',
                metadata: null,
              },
            ],
          }),
          { status: 200 },
        )
      }
      return new Response('not found', { status: 404 })
    }) as unknown as typeof fetch

    const statusRes = await paymentStatusPost({
      request: new Request(STATUS_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId: DISPATCH_ID, accessToken: 'signed-guest-token' }),
      }),
      locals: { runtime: { env: { GUEST_TOKEN_SECRET: BROKER_SECRET } } },
    } as never)

    expect(statusRes.status).toBe(200)
    const body = await statusRes.json() as { data: { status: string; amountCents: number; currency: string } }
    expect(body.data).toMatchObject({
      status: 'approved',
      amountCents: CONSULTATION_ARS_MINOR,
      currency: 'ARS',
    })
    expect(db.row.status).toBe('approved')
    expect(db.row.provider_payment_id).toBe('138000105')
  })

  it('handles duplicate webhook deliveries and repeated reconciliation idempotently without duplicating writes', async () => {
    const db = makePharmacyReconcileDb()
    mockAdminClient.current = db.client

    const env = {
      GUEST_TOKEN_SECRET: BROKER_SECRET,
      MERCADOPAGO_ACCESS_TOKEN: MLA_TOKEN,
      MERCADOPAGO_WEBHOOK_SECRET: MLA_WEBHOOK_SECRET,
    }

    let mpLookupCalls = 0
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/v1/payments/138000107')) {
        mpLookupCalls += 1
        return new Response(
          JSON.stringify({
            id: 138000107,
            status: 'approved',
            transaction_amount: 38000,
            currency_id: 'ARS',
            external_reference: `pharm:${DISPATCH_ID}`,
            date_approved: '2026-12-11T16:30:00Z',
            metadata: { payment_type: 'pharmacy_consultation', dispatch_id: DISPATCH_ID },
          }),
          { status: 200 },
        )
      }
      if (url.endsWith('/api/ops/mercadopago/verified-argentina-payment')) {
        return verifiedPaymentPost({
          request: new Request(url, init),
          locals: { runtime: { env: { GUEST_TOKEN_SECRET: BROKER_SECRET } } },
        } as never)
      }
      return new Response('unexpected', { status: 500 })
    }) as unknown as typeof fetch

    const requestId = 'req-ar-duplicate-1'
    const ts = String(Math.floor(Date.now() / 1000))
    const xSignature = await signMercadoPagoWebhook('138000107', requestId, ts, MLA_WEBHOOK_SECRET)
    const makeWebhookRequest = () => new Request(WEBHOOK_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-signature': xSignature,
        'x-request-id': requestId,
      },
      body: JSON.stringify({ type: 'payment', data: { id: '138000107' } }),
    })

    const first = await argentinaWebhookPost({ request: makeWebhookRequest(), locals: { runtime: { env } } } as never)
    const second = await argentinaWebhookPost({ request: makeWebhookRequest(), locals: { runtime: { env } } } as never)

    expect(first.status).toBe(200)
    expect(second.status).toBe(200)
    const secondBody = await second.json() as { data: { ignored?: boolean; reason?: string } }
    expect(secondBody.data).toMatchObject({ ignored: true, reason: 'duplicate_webhook_event' })
    expect(mpLookupCalls).toBe(1)
    expect(db.updates).toHaveLength(1)

    const directAgain = await reconcilePharmacyProviderPayment(db.client, {
      id: '138000107',
      status: 'approved',
      transaction_amount: 38000,
      currency_id: 'ARS',
      external_reference: `pharm:${DISPATCH_ID}`,
      date_approved: '2026-12-11T16:30:00Z',
      metadata: null,
    })
    expect(directAgain).toEqual({ handled: true })
    expect(db.updates).toHaveLength(1)
  })

  it('keeps rejected, cancelled and refunded payments from approving or releasing dispatch', async () => {
    const localBase: LocalPharmacyPayment = {
      id: PAYMENT_ROW_ID,
      dispatch_request_id: DISPATCH_ID,
      provider_payment_id: null,
      amount_minor: CONSULTATION_ARS_MINOR,
      currency: 'ARS',
      status: 'pending',
      provider: 'mercadopago',
    }
    const basePayment: VerifiedPharmacyProviderPayment = {
      id: '138000108',
      status: 'rejected',
      transaction_amount: 38000,
      currency_id: 'ARS',
      external_reference: `pharm:${DISPATCH_ID}`,
      date_approved: null,
      metadata: null,
    }

    expect(classifyVerifiedPharmacyPayment(localBase, { ...basePayment, status: 'rejected' })).toBe('rejected')
    expect(classifyVerifiedPharmacyPayment(localBase, { ...basePayment, status: 'cancelled' })).toBe('cancelled')
    expect(classifyVerifiedPharmacyPayment(localBase, {
      ...basePayment,
      status: 'refunded',
      transaction_amount_refunded: 38000,
    })).toBe('refunded')

    const dbRejected = makePharmacyReconcileDb()
    await reconcilePharmacyProviderPayment(dbRejected.client, { ...basePayment, status: 'rejected' })
    expect(dbRejected.row.status).toBe('rejected')
    expect(dbRejected.row.paid_at).toBeNull()

    const dbCancelled = makePharmacyReconcileDb()
    await reconcilePharmacyProviderPayment(dbCancelled.client, { ...basePayment, status: 'cancelled' })
    expect(dbCancelled.row.status).toBe('cancelled')
    expect(dbCancelled.row.paid_at).toBeNull()

    const dbApproved = makePharmacyReconcileDb({
      status: 'approved',
      provider_payment_id: '138000108',
      paid_at: '2026-12-11T17:00:00Z',
    })
    await reconcilePharmacyProviderPayment(dbApproved.client, { ...basePayment, status: 'cancelled' })
    expect(dbApproved.row.status).toBe('approved')
    expect(dbApproved.updates).toHaveLength(0)

    await reconcilePharmacyProviderPayment(dbApproved.client, {
      ...basePayment,
      status: 'refunded',
      transaction_amount_refunded: 38000,
    })
    expect(dbApproved.row.status).toBe('refunded')
    expect(dbApproved.row.provider_amount_refunded_minor).toBe(CONSULTATION_ARS_MINOR)
  })
})
