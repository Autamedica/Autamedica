import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

const { mockAdminClient } = vi.hoisted(() => ({
  mockAdminClient: { current: null as unknown },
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

vi.mock('@/lib/clinical-safety/services/care-episodes.service', () => ({
  careEpisodesService: {
    upsertForPaidAppointment: vi.fn().mockResolvedValue(undefined),
  },
}))

import { createMercadoPagoBrokerHeaders } from '@/lib/payments/mercadopago-broker-signature'
import { POST as brokerPost } from '@/pages/api/ops/mercadopago/argentina-broker'
import { POST as argentinaWebhookPost } from '@/pages/api/ops/mercadopago/argentina-webhook'

const PATIENT_ID = '22222222-2222-4222-8222-222222222222'
const OTHER_PATIENT_ID = '99999999-9999-4999-8999-999999999999'
const DOCTOR_ID = '33333333-3333-4333-8333-333333333333'
const APPOINTMENT_ID = '44444444-4444-4444-8444-444444444444'
const DISPATCH_ID = '11111111-1111-4111-8111-111111111111'
const PHARMACY_PAYMENT_ROW_ID = '55555555-5555-4555-8555-555555555555'
const BROKER_SECRET = 'shared-guest-token-secret-issue-1334'
const MLA_TOKEN = 'APP_USR-mla-company-secret-token-1334'
const MLB_TOKEN = 'APP_USR-mlb-brazil-wrong-token-1334'
const MLA_ACCOUNT_ID = 771122
const BROKER_URL = 'https://empresa.autamedica.com/api/ops/mercadopago/argentina-broker'
const WEBHOOK_URL = 'https://paciente.autamedica.com/api/ops/mercadopago/argentina-webhook'

interface RecordedWebhookEvent {
  id: string
  provider_event_id: string
  provider_payment_id: string
  event_type: string
  processing_status: string
  duplicate_count: number
  error_detail: string | null
  minimized_payload: Record<string, unknown>
}

interface UnifiedDbOptions {
  walletCareCountry?: 'AR' | 'BR'
  walletCurrency?: 'ARS' | 'BRL' | null
  appointmentAmountMinor?: number
  pharmacyAmountMinor?: number
  recordWebhookError?: { message: string } | null
}

function makeUnifiedPatientDb(options: UnifiedDbOptions = {}) {
  const walletCareCountry = options.walletCareCountry ?? 'AR'
  const walletCurrency = options.walletCurrency === undefined ? 'ARS' : options.walletCurrency
  const appointmentAmountMinor = options.appointmentAmountMinor ?? 2500000
  const pharmacyAmountMinor = options.pharmacyAmountMinor ?? 3800000

  const webhookEvents = new Map<string, RecordedWebhookEvent>()
  const appointmentUpserts: Record<string, unknown>[] = []
  const appointmentUpdates: Array<{ table: string; payload: Record<string, unknown> }> = []
  const walletCreditCalls: Record<string, unknown>[] = []
  const pharmacyUpdates: Record<string, unknown>[] = []

  const pharmacyRow = {
    id: PHARMACY_PAYMENT_ROW_ID,
    dispatch_request_id: DISPATCH_ID,
    provider: 'mercadopago',
    provider_payment_id: null as string | null,
    provider_preference_id: 'pref-ar-1334',
    status: 'pending',
    amount_minor: pharmacyAmountMinor,
    currency: 'ARS',
    paid_at: null as string | null,
    provider_amount_refunded_minor: 0,
    provider_chargeback_minor: 0,
    provider_fee_minor: null as number | null,
    metadata: { payment_type: 'pharmacy_consultation', dispatch_id: DISPATCH_ID },
  }

  const rpc = vi.fn(async (fn: string, args: Record<string, unknown> = {}) => {
    if (fn === 'record_payment_webhook_event') {
      if (options.recordWebhookError) {
        return { data: null, error: options.recordWebhookError }
      }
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
      const created: RecordedWebhookEvent = {
        id: `wh-1334-${webhookEvents.size + 1}`,
        provider_event_id: key,
        provider_payment_id: String(args.p_provider_payment_id ?? ''),
        event_type: String(args.p_event_type ?? ''),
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

    if (fn === 'grant_patient_wallet_credit') {
      walletCreditCalls.push(args)
      return {
        data: [{ success: true, ledger_id: `ledger-${walletCreditCalls.length}`, new_available_credit_cents: args.p_amount_cents }],
        error: null,
      }
    }

    return { data: null, error: null }
  })

  const from = vi.fn((table: string) => {
    if (table === 'pharmacy_dispatch_payments') {
      return {
        select: () => ({
          eq: (_col: string, value: string) => ({
            maybeSingle: async () => ({
              data: value.toLowerCase() === pharmacyRow.dispatch_request_id.toLowerCase()
                ? { ...pharmacyRow }
                : null,
              error: null,
            }),
          }),
        }),
        update: (payload: Record<string, unknown>) => ({
          eq: () => ({
            eq: () => ({
              in: async (_col: string, allowed: string[]) => {
                if (allowed.includes(pharmacyRow.status)) {
                  pharmacyUpdates.push(payload)
                  Object.assign(pharmacyRow, payload)
                }
                return { error: null }
              },
            }),
          }),
        }),
      }
    }

    if (table === 'appointments') {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: {
                id: APPOINTMENT_ID,
                patient_id: PATIENT_ID,
                doctor_id: DOCTOR_ID,
                start_time: '2026-12-27T15:00:00Z',
                type: 'telemedicine',
                status: 'payment_pending',
                doctor: {
                  id: DOCTOR_ID,
                  consultation_fee: appointmentAmountMinor,
                  care_country: 'AR',
                  timezone: 'America/Argentina/Buenos_Aires',
                  payout_cbu: null,
                  payout_alias: null,
                },
              },
              error: null,
            }),
          }),
        }),
        update: (payload: Record<string, unknown>) => {
          appointmentUpdates.push({ table, payload })
          return { eq: async () => ({ error: null }) }
        },
      }
    }

    if (table === 'appointment_payments') {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: {
                id: 'pay-apt-1334',
                status: 'pending',
                gross_amount: appointmentAmountMinor,
                currency: 'ARS',
                patient_id: PATIENT_ID,
                doctor_id: DOCTOR_ID,
                provider_payment_id: null,
                refunded_amount_cents: 0,
              },
              error: null,
            }),
          }),
        }),
        upsert: (payload: Record<string, unknown>) => {
          appointmentUpserts.push(payload)
          return Promise.resolve({ data: null, error: null })
        },
      }
    }

    if (table === 'patients') {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: {
                id: PATIENT_ID,
                care_country: walletCareCountry,
              },
              error: null,
            }),
          }),
        }),
      }
    }

    if (table === 'patient_wallets') {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: walletCurrency ? { currency: walletCurrency } : null,
              error: null,
            }),
          }),
        }),
      }
    }

    return {
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: null, error: null }),
        }),
      }),
    }
  })

  return {
    client: { from, rpc } as unknown as SupabaseClient,
    webhookEvents,
    appointmentUpserts,
    appointmentUpdates,
    walletCreditCalls,
    pharmacyRow,
    pharmacyUpdates,
    rpc,
  }
}

function makePoisonedPatientEnv() {
  const forbiddenSecretRead = vi.fn(() => 'forbidden-patient-mp-secret')
  const env: Record<string, unknown> = { GUEST_TOKEN_SECRET: BROKER_SECRET }
  for (const forbiddenKey of [
    'MERCADOPAGO_ACCESS_TOKEN',
    'MERCADOPAGO_ACCESS_TOKEN_AR',
    'MERCADOPAGO_WEBHOOK_SECRET',
  ]) {
    Object.defineProperty(env, forbiddenKey, {
      enumerable: true,
      get: forbiddenSecretRead,
    })
  }
  return { env, forbiddenSecretRead }
}

describe('MLA webhook on paciente verified via empresa HMAC broker (Issue #1334)', () => {
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    vi.clearAllMocks()
    mockAdminClient.current = null
    delete process.env.MERCADOPAGO_ACCESS_TOKEN
    delete process.env.MERCADOPAGO_ACCESS_TOKEN_AR
    delete process.env.MERCADOPAGO_WEBHOOK_SECRET
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it('rejects verify_webhook_payment on broker without valid HMAC signature and never touches Mercado Pago', async () => {
    const fetchMock = vi.fn()
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const response = await brokerPost({
      request: new Request(BROKER_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-autamedica-broker-timestamp': String(Math.floor(Date.now() / 1000)),
          'x-autamedica-broker-signature': '0'.repeat(64),
        },
        body: JSON.stringify({ action: 'verify_webhook_payment', paymentId: '999001' }),
      }),
      locals: {
        runtime: {
          env: { GUEST_TOKEN_SECRET: BROKER_SECRET, MERCADOPAGO_ACCESS_TOKEN: MLA_TOKEN },
        },
      },
    } as never)

    expect(response.status).toBe(401)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('strips payer PII and never exposes MLA token in verify_webhook_payment evidence', async () => {
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/users/me')) {
        return new Response(
          JSON.stringify({ id: MLA_ACCOUNT_ID, country_id: 'AR', site_id: 'MLA' }),
          { status: 200 },
        )
      }
      if (url.endsWith('/v1/payments/999002')) {
        return new Response(
          JSON.stringify({
            id: 999002,
            collector_id: MLA_ACCOUNT_ID,
            status: 'approved',
            transaction_amount: 25000,
            currency_id: 'ARS',
            external_reference: `apt:${APPOINTMENT_ID}`,
            date_approved: '2026-12-27T01:00:00Z',
            payer: {
              email: 'secreto.paciente@example.com',
              identification: { type: 'DNI', number: '30111222' },
              phone: { number: '1155554444' },
            },
            card: { last_four_digits: '4242', cardholder: { name: 'JUAN PEREZ' } },
            metadata: {
              payment_type: 'appointment',
              appointment_id: APPOINTMENT_ID,
              patient_id: PATIENT_ID,
              doctor_id: DOCTOR_ID,
              secret_note: 'should-not-leak',
            },
          }),
          { status: 200 },
        )
      }
      return new Response('not found', { status: 404 })
    }) as unknown as typeof fetch

    const companyEnv = {
      GUEST_TOKEN_SECRET: BROKER_SECRET,
      MERCADOPAGO_ACCESS_TOKEN: MLA_TOKEN,
    }
    const rawBody = JSON.stringify({ action: 'verify_webhook_payment', paymentId: '999002' })
    const headers = await createMercadoPagoBrokerHeaders(
      'POST',
      '/api/ops/mercadopago/argentina-broker',
      rawBody,
      companyEnv,
    )

    const response = await brokerPost({
      request: new Request(BROKER_URL, { method: 'POST', headers, body: rawBody }),
      locals: { runtime: { env: companyEnv } },
    } as never)

    expect(response.status).toBe(200)
    const rawText = await response.text()
    expect(rawText).not.toContain('secreto.paciente@example.com')
    expect(rawText).not.toContain('30111222')
    expect(rawText).not.toContain('1155554444')
    expect(rawText).not.toContain('JUAN PEREZ')
    expect(rawText).not.toContain('should-not-leak')
    expect(rawText).not.toContain(MLA_TOKEN)

    const parsed = JSON.parse(rawText) as {
      success: boolean
      data: { verified: boolean; domain: string; currency: string; account: { country_id: string; site_id: string }; payment: Record<string, unknown> }
    }
    expect(parsed.data).toMatchObject({
      verified: true,
      domain: 'appointment',
      currency: 'ARS',
      account: { country_id: 'AR', site_id: 'MLA' },
    })
    expect(parsed.data.payment).not.toHaveProperty('payer')
    expect(parsed.data.payment).not.toHaveProperty('card')
  })

  it('rejects MLB token on broker verify_webhook_payment and never reconciles on patient webhook', async () => {
    const db = makeUnifiedPatientDb()
    mockAdminClient.current = db.client
    const { env: patientEnv, forbiddenSecretRead } = makePoisonedPatientEnv()
    const companyEnv = {
      GUEST_TOKEN_SECRET: BROKER_SECRET,
      MERCADOPAGO_ACCESS_TOKEN: MLB_TOKEN,
    }

    const mpPaymentFetch = vi.fn()
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url === BROKER_URL) {
        return brokerPost({
          request: new Request(url, init),
          locals: { runtime: { env: companyEnv } },
        } as never)
      }
      if (url.endsWith('/users/me')) {
        return new Response(
          JSON.stringify({ id: 889900, country_id: 'BR', site_id: 'MLB' }),
          { status: 200 },
        )
      }
      mpPaymentFetch(url)
      return new Response('should not reach payment endpoint', { status: 500 })
    }) as unknown as typeof fetch

    const response = await argentinaWebhookPost({
      request: new Request(WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-request-id': 'req-mlb-rejected-1' },
        body: JSON.stringify({ type: 'payment', data: { id: '999003' } }),
      }),
      locals: { runtime: { env: patientEnv } },
    } as never)

    expect(response.status).toBe(503)
    expect(forbiddenSecretRead).not.toHaveBeenCalled()
    expect(mpPaymentFetch).not.toHaveBeenCalled()
    expect(db.appointmentUpserts).toHaveLength(0)
    expect(db.walletCreditCalls).toHaveLength(0)
    expect(db.pharmacyUpdates).toHaveLength(0)

    const recorded = Array.from(db.webhookEvents.values())
    expect(recorded).toHaveLength(1)
    expect(recorded[0]).toMatchObject({
      provider_payment_id: '999003',
      processing_status: 'failed',
      error_detail: 'argentina_broker_unavailable_http_503: argentina_mercadopago_token_wrong_account',
    })
  })

  it('never reconciles forged signature or spoofed approved payload without MLA evidence', async () => {
    const db = makeUnifiedPatientDb()
    mockAdminClient.current = db.client
    const { env: patientEnv, forbiddenSecretRead } = makePoisonedPatientEnv()
    const companyEnv = {
      GUEST_TOKEN_SECRET: BROKER_SECRET,
      MERCADOPAGO_ACCESS_TOKEN: MLA_TOKEN,
    }

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url === BROKER_URL) {
        return brokerPost({
          request: new Request(url, init),
          locals: { runtime: { env: companyEnv } },
        } as never)
      }
      if (url.endsWith('/users/me')) {
        return new Response(
          JSON.stringify({ id: MLA_ACCOUNT_ID, country_id: 'AR', site_id: 'MLA' }),
          { status: 200 },
        )
      }
      if (url.endsWith('/v1/payments/999004')) {
        return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 })
      }
      if (url.endsWith('/v1/payments/999005')) {
        return new Response(
          JSON.stringify({
            id: 999005,
            collector_id: MLA_ACCOUNT_ID,
            status: 'pending',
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
          }),
          { status: 200 },
        )
      }
      return new Response('unexpected', { status: 500 })
    }) as unknown as typeof fetch

    // Case A: forged signature + non-existent payment id on MLA
    const forgedRes = await argentinaWebhookPost({
      request: new Request(WEBHOOK_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-signature': 'ts=1700000000,v1=forgedsig',
          'x-request-id': 'req-forged-1',
        },
        body: JSON.stringify({
          type: 'payment',
          status: 'approved',
          transaction_amount: 38000,
          email: 'spoof@attacker.invalid',
          data: { id: '999004' },
        }),
      }),
      locals: { runtime: { env: patientEnv } },
    } as never)

    expect(forgedRes.status).toBe(200)
    expect(forbiddenSecretRead).not.toHaveBeenCalled()
    expect(db.pharmacyUpdates).toHaveLength(0)
    expect(db.walletCreditCalls).toHaveLength(0)

    const forgedAudit = Array.from(db.webhookEvents.values())[0]
    expect(forgedAudit).toMatchObject({
      provider_payment_id: '999004',
      processing_status: 'failed',
      error_detail: 'provider_payment_not_found',
    })
    expect(JSON.stringify(forgedAudit?.minimized_payload)).not.toContain('spoof@attacker.invalid')
    expect(JSON.stringify(forgedAudit?.minimized_payload)).not.toContain('forgedsig')

    // Case B: spoofed body claims approved, but authoritative MLA says pending -> never credits
    const spoofedStatusRes = await argentinaWebhookPost({
      request: new Request(WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-request-id': 'req-spoofed-status-1' },
        body: JSON.stringify({
          type: 'payment',
          status: 'approved',
          data: { id: '999005' },
        }),
      }),
      locals: { runtime: { env: patientEnv } },
    } as never)

    expect(spoofedStatusRes.status).toBe(200)
    const spoofedBody = await spoofedStatusRes.json() as { data: { credited?: boolean; reason?: string } }
    expect(spoofedBody.data).toMatchObject({ credited: false, reason: 'payment_not_approved' })
    expect(db.walletCreditCalls).toHaveLength(0)
  })

  it('records non-payment events or invalid ids without calling broker', async () => {
    const db = makeUnifiedPatientDb()
    mockAdminClient.current = db.client
    const fetchMock = vi.fn()
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const response = await argentinaWebhookPost({
      request: new Request(WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-request-id': 'req-non-payment-1' },
        body: JSON.stringify({ type: 'merchant_order', data: { id: 'not-numeric' } }),
      }),
      locals: { runtime: { env: { GUEST_TOKEN_SECRET: BROKER_SECRET } } },
    } as never)

    expect(response.status).toBe(200)
    expect(fetchMock).not.toHaveBeenCalled()
    const recorded = Array.from(db.webhookEvents.values())
    expect(recorded).toHaveLength(1)
    expect(recorded[0]).toMatchObject({
      processing_status: 'ignored_out_of_order',
      error_detail: 'non_payment_event_or_invalid_id',
    })
  })

  it('reconciles approved MLA payments across appointment, wallet_topup and pharmacy_dispatch without reading patient MP secrets', async () => {
    const db = makeUnifiedPatientDb()
    mockAdminClient.current = db.client
    const { env: patientEnv, forbiddenSecretRead } = makePoisonedPatientEnv()
    const companyEnv = {
      GUEST_TOKEN_SECRET: BROKER_SECRET,
      MERCADOPAGO_ACCESS_TOKEN: MLA_TOKEN,
    }

    const mlaPayments: Record<string, Record<string, unknown>> = {
      '910001': {
        id: 910001,
        collector_id: MLA_ACCOUNT_ID,
        status: 'approved',
        transaction_amount: 25000,
        currency_id: 'ARS',
        external_reference: `apt:${APPOINTMENT_ID}`,
        date_approved: '2026-12-27T01:10:00Z',
        metadata: {
          payment_type: 'appointment',
          appointment_id: APPOINTMENT_ID,
          patient_id: PATIENT_ID,
          doctor_id: DOCTOR_ID,
        },
      },
      '910002': {
        id: 910002,
        collector_id: MLA_ACCOUNT_ID,
        status: 'approved',
        transaction_amount: 500,
        currency_id: 'ARS',
        external_reference: `wallet_topup:${PATIENT_ID}`,
        date_approved: '2026-12-27T01:11:00Z',
        metadata: {
          type: 'wallet_topup',
          payment_type: 'wallet_topup',
          patient_id: PATIENT_ID,
          amount_cents: 50000,
          currency: 'ARS',
        },
      },
      '910003': {
        id: 910003,
        collector_id: MLA_ACCOUNT_ID,
        status: 'approved',
        transaction_amount: 38000,
        currency_id: 'ARS',
        external_reference: `pharm:${DISPATCH_ID}`,
        date_approved: '2026-12-27T01:12:00Z',
        metadata: {
          payment_type: 'pharmacy_consultation',
          dispatch_id: DISPATCH_ID,
        },
      },
    }

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url === BROKER_URL) {
        return brokerPost({
          request: new Request(url, init),
          locals: { runtime: { env: companyEnv } },
        } as never)
      }
      if (url.endsWith('/users/me')) {
        return new Response(
          JSON.stringify({ id: MLA_ACCOUNT_ID, country_id: 'AR', site_id: 'MLA' }),
          { status: 200 },
        )
      }
      const match = /\/v1\/payments\/(\d+)$/.exec(url)
      const payment = match ? mlaPayments[match[1]] : null
      if (payment) return new Response(JSON.stringify(payment), { status: 200 })
      return new Response('not found', { status: 404 })
    }) as unknown as typeof fetch

    for (const paymentId of ['910001', '910002', '910003']) {
      const res = await argentinaWebhookPost({
        request: new Request(WEBHOOK_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-request-id': `req-ok-${paymentId}` },
          body: JSON.stringify({ type: 'payment', data: { id: paymentId } }),
        }),
        locals: { runtime: { env: patientEnv } },
      } as never)
      expect(res.status).toBe(200)
    }

    expect(forbiddenSecretRead).not.toHaveBeenCalled()
    expect(db.appointmentUpserts[0]).toMatchObject({
      appointment_id: APPOINTMENT_ID,
      gross_amount: 2500000,
      currency: 'ARS',
      status: 'approved',
    })
    expect(db.appointmentUpdates[0]).toMatchObject({
      table: 'appointments',
      payload: expect.objectContaining({ status: 'confirmed' }),
    })
    expect(db.walletCreditCalls).toEqual([
      {
        p_patient_id: PATIENT_ID,
        p_amount_cents: 50000,
        p_reason: 'Carga de Saldo vía Mercado Pago MLA (Pago ID: 910002)',
        p_idempotency_key: 'wallet_topup:910002',
      },
    ])
    expect(db.pharmacyRow.status).toBe('approved')
    expect(db.pharmacyRow.provider_payment_id).toBe('910003')

    const statuses = Array.from(db.webhookEvents.values()).map((e) => e.processing_status)
    expect(statuses).toEqual(['processed', 'processed', 'processed'])
  })

  it('refuses to credit or confirm on currency, amount, reference or collector mismatches and records failed audit rows', async () => {
    const db = makeUnifiedPatientDb()
    mockAdminClient.current = db.client
    const patientEnv = { GUEST_TOKEN_SECRET: BROKER_SECRET }
    const companyEnv = {
      GUEST_TOKEN_SECRET: BROKER_SECRET,
      MERCADOPAGO_ACCESS_TOKEN: MLA_TOKEN,
    }

    const invalidPayments: Record<string, Record<string, unknown>> = {
      // Non-ARS currency
      '920001': {
        id: 920001,
        collector_id: MLA_ACCOUNT_ID,
        status: 'approved',
        transaction_amount: 500,
        currency_id: 'BRL',
        external_reference: `wallet_topup:${PATIENT_ID}`,
        metadata: { type: 'wallet_topup', patient_id: PATIENT_ID, amount_cents: 50000 },
      },
      // Wallet metadata amount mismatch
      '920002': {
        id: 920002,
        collector_id: MLA_ACCOUNT_ID,
        status: 'approved',
        transaction_amount: 400,
        currency_id: 'ARS',
        external_reference: `wallet_topup:${PATIENT_ID}`,
        metadata: { type: 'wallet_topup', patient_id: PATIENT_ID, amount_cents: 50000 },
      },
      // Wallet external_reference vs metadata patient_id mismatch
      '920003': {
        id: 920003,
        collector_id: MLA_ACCOUNT_ID,
        status: 'approved',
        transaction_amount: 500,
        currency_id: 'ARS',
        external_reference: `wallet_topup:${PATIENT_ID}`,
        metadata: { type: 'wallet_topup', patient_id: OTHER_PATIENT_ID, amount_cents: 50000 },
      },
      // Collector mismatch
      '920004': {
        id: 920004,
        collector_id: 999999,
        status: 'approved',
        transaction_amount: 500,
        currency_id: 'ARS',
        external_reference: `wallet_topup:${PATIENT_ID}`,
        metadata: { type: 'wallet_topup', patient_id: PATIENT_ID, amount_cents: 50000 },
      },
      // Appointment amount mismatch against DB gross_amount (10000 vs 2500000)
      '920005': {
        id: 920005,
        collector_id: MLA_ACCOUNT_ID,
        status: 'approved',
        transaction_amount: 100,
        currency_id: 'ARS',
        external_reference: `apt:${APPOINTMENT_ID}`,
        date_approved: '2026-12-27T01:20:00Z',
        metadata: {
          payment_type: 'appointment',
          appointment_id: APPOINTMENT_ID,
          patient_id: PATIENT_ID,
          doctor_id: DOCTOR_ID,
        },
      },
      // Pharmacy amount mismatch against DB amount_minor (10000 vs 3800000)
      '920006': {
        id: 920006,
        collector_id: MLA_ACCOUNT_ID,
        status: 'approved',
        transaction_amount: 100,
        currency_id: 'ARS',
        external_reference: `pharm:${DISPATCH_ID}`,
        date_approved: '2026-12-27T01:21:00Z',
        metadata: {
          payment_type: 'pharmacy_consultation',
          dispatch_id: DISPATCH_ID,
        },
      },
      // Unrecognized reference domain
      '920007': {
        id: 920007,
        collector_id: MLA_ACCOUNT_ID,
        status: 'approved',
        transaction_amount: 500,
        currency_id: 'ARS',
        external_reference: 'other:12345',
        metadata: {},
      },
    }

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url === BROKER_URL) {
        return brokerPost({
          request: new Request(url, init),
          locals: { runtime: { env: companyEnv } },
        } as never)
      }
      if (url.endsWith('/users/me')) {
        return new Response(
          JSON.stringify({ id: MLA_ACCOUNT_ID, country_id: 'AR', site_id: 'MLA' }),
          { status: 200 },
        )
      }
      const match = /\/v1\/payments\/(\d+)$/.exec(url)
      const payment = match ? invalidPayments[match[1]] : null
      if (payment) return new Response(JSON.stringify(payment), { status: 200 })
      return new Response('not found', { status: 404 })
    }) as unknown as typeof fetch

    for (const paymentId of Object.keys(invalidPayments)) {
      const res = await argentinaWebhookPost({
        request: new Request(WEBHOOK_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-request-id': `req-bad-${paymentId}` },
          body: JSON.stringify({ type: 'payment', data: { id: paymentId } }),
        }),
        locals: { runtime: { env: patientEnv } },
      } as never)
      // Permanent evidence mismatches are acknowledged after recording failed audit trace so MP does not retry forever.
      expect(res.status).toBe(200)
    }

    expect(db.walletCreditCalls).toHaveLength(0)
    expect(db.appointmentUpserts).toHaveLength(0)
    expect(db.appointmentUpdates).toHaveLength(0)
    expect(db.pharmacyRow.status).toBe('pending')
    expect(db.pharmacyUpdates).toHaveLength(0)

    const recorded = Array.from(db.webhookEvents.values())
    expect(recorded).toHaveLength(Object.keys(invalidPayments).length)
    for (const row of recorded) {
      expect(row.processing_status).toBe('failed')
      expect(row.error_detail).toBeTruthy()
    }
  })

  it('handles duplicate deliveries idempotently and retries cleanly after a transient 503 broker outage', async () => {
    const db = makeUnifiedPatientDb()
    mockAdminClient.current = db.client
    const patientEnv = { GUEST_TOKEN_SECRET: BROKER_SECRET }
    const companyEnv = {
      GUEST_TOKEN_SECRET: BROKER_SECRET,
      MERCADOPAGO_ACCESS_TOKEN: MLA_TOKEN,
    }

    let brokerCalls = 0
    let brokerOnline = false

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url === BROKER_URL) {
        brokerCalls += 1
        if (!brokerOnline) {
          throw new Error('ECONNREFUSED')
        }
        return brokerPost({
          request: new Request(url, init),
          locals: { runtime: { env: companyEnv } },
        } as never)
      }
      if (url.endsWith('/users/me')) {
        return new Response(
          JSON.stringify({ id: MLA_ACCOUNT_ID, country_id: 'AR', site_id: 'MLA' }),
          { status: 200 },
        )
      }
      if (url.endsWith('/v1/payments/930001')) {
        return new Response(
          JSON.stringify({
            id: 930001,
            collector_id: MLA_ACCOUNT_ID,
            status: 'approved',
            transaction_amount: 500,
            currency_id: 'ARS',
            external_reference: `wallet_topup:${PATIENT_ID}`,
            date_approved: '2026-12-27T01:30:00Z',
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
      return new Response('not found', { status: 404 })
    }) as unknown as typeof fetch

    const makeReq = () => new Request(WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-request-id': 'req-retry-dup-1' },
      body: JSON.stringify({ type: 'payment', data: { id: '930001' } }),
    })

    // 1) Broker unreachable -> 503 retriable, audit marked failed, no credit
    const first = await argentinaWebhookPost({
      request: makeReq(),
      locals: { runtime: { env: patientEnv } },
    } as never)
    expect(first.status).toBe(503)
    expect(db.walletCreditCalls).toHaveLength(0)
    expect(Array.from(db.webhookEvents.values())[0]?.processing_status).toBe('failed')

    // 2) Retry with same x-request-id once broker recovers -> 200, credits once, marked processed
    brokerOnline = true
    const second = await argentinaWebhookPost({
      request: makeReq(),
      locals: { runtime: { env: patientEnv } },
    } as never)
    expect(second.status).toBe(200)
    expect(db.walletCreditCalls).toHaveLength(1)
    expect(Array.from(db.webhookEvents.values())[0]?.processing_status).toBe('processed')

    // 3) Duplicate delivery after processed -> 200 ignored, skips broker, no duplicate credit
    const third = await argentinaWebhookPost({
      request: makeReq(),
      locals: { runtime: { env: patientEnv } },
    } as never)
    expect(third.status).toBe(200)
    const thirdBody = await third.json() as { data: { ignored?: boolean; reason?: string } }
    expect(thirdBody.data).toMatchObject({ ignored: true, reason: 'duplicate_webhook_event' })
    expect(brokerCalls).toBe(2)
    expect(db.walletCreditCalls).toHaveLength(1)
  })

  it('never returns a silent 200 when audit persistence is unavailable', async () => {
    const fetchMock = vi.fn()
    globalThis.fetch = fetchMock as unknown as typeof fetch

    // Case A: admin client unavailable
    mockAdminClient.current = null
    const noClientRes = await argentinaWebhookPost({
      request: new Request(WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-request-id': 'req-no-audit-1' },
        body: JSON.stringify({ type: 'payment', data: { id: '940001' } }),
      }),
      locals: { runtime: { env: { GUEST_TOKEN_SECRET: BROKER_SECRET } } },
    } as never)
    expect(noClientRes.status).toBe(503)
    expect(fetchMock).not.toHaveBeenCalled()

    // Case B: record_payment_webhook_event RPC fails
    const failingDb = makeUnifiedPatientDb({ recordWebhookError: { message: 'db_down' } })
    mockAdminClient.current = failingDb.client
    const rpcFailRes = await argentinaWebhookPost({
      request: new Request(WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-request-id': 'req-no-audit-2' },
        body: JSON.stringify({ type: 'payment', data: { id: '940002' } }),
      }),
      locals: { runtime: { env: { GUEST_TOKEN_SECRET: BROKER_SECRET } } },
    } as never)
    expect(rpcFailRes.status).toBe(503)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('enforces static contract: all 6 broker notification_url point to paciente, patient receiver reads no MP secrets, and ADR-0004 is aligned', () => {
    const brokerSource = readFileSync(
      path.resolve(__dirname, '../../pages/api/ops/mercadopago/argentina-broker.ts'),
      'utf8',
    )
    const webhookSource = readFileSync(
      path.resolve(__dirname, '../../pages/api/ops/mercadopago/argentina-webhook.ts'),
      'utf8',
    )
    const adrSource = readFileSync(
      path.resolve(__dirname, '../../../../../docs/adr/ADR-0004-mercadopago-mla-mlb-environment-boundary.md'),
      'utf8',
    )

    // All 6 preference/payment creations in argentina-broker.ts must target paciente.autamedica.com
    expect(brokerSource).toContain(
      "const ARGENTINA_WEBHOOK_NOTIFICATION_URL =\n  'https://paciente.autamedica.com/api/ops/mercadopago/argentina-webhook'",
    )
    const notificationUrlUsages = brokerSource.match(/notification_url:\s*ARGENTINA_WEBHOOK_NOTIFICATION_URL/g) ?? []
    expect(notificationUrlUsages).toHaveLength(6)
    expect(brokerSource).not.toContain('https://empresa.autamedica.com/api/ops/mercadopago/argentina-webhook')

    // Patient webhook receiver code must never read Mercado Pago access or webhook secrets directly
    const webhookCodeOnly = webhookSource
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '')
    expect(webhookCodeOnly).not.toContain('MERCADOPAGO_ACCESS_TOKEN')
    expect(webhookCodeOnly).not.toContain('MERCADOPAGO_WEBHOOK_SECRET')
    expect(webhookCodeOnly).toContain('ARGENTINA_MERCADOPAGO_BROKER_URL')
    expect(webhookCodeOnly).toContain("action: 'verify_webhook_payment'")

    // ADR-0004 must document the updated patient-receiver + broker-verification boundary
    expect(adrSource).toContain('https://paciente.autamedica.com/api/ops/mercadopago/argentina-webhook')
    expect(adrSource).toContain('verify_webhook_payment')
    expect(adrSource).toContain('payment_webhook_events')
  })
})
