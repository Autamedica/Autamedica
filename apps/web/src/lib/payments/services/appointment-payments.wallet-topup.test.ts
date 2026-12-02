import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { mockReadGuestSecret } = vi.hoisted(() => ({
  mockReadGuestSecret: vi.fn<(env?: Record<string, unknown> | null) => string | null>(),
}))

vi.mock('@/lib/runtime-env', () => ({
  getRuntimeEnvValue: (key: string) => process.env[key],
  primeRuntimeEnv: vi.fn(),
  resolveGuestSecret: (env?: Record<string, unknown> | null) =>
    typeof env?.GUEST_TOKEN_SECRET === 'string'
      ? env.GUEST_TOKEN_SECRET
      : mockReadGuestSecret(env),
}))

import { appointmentPaymentsService } from './appointment-payments.service'

const PATIENT_ID = '11111111-1111-4111-8111-111111111111'
const BROKER_SECRET = 'broker-hmac-shared-secret-2026'

function createWalletDbMock(options: {
  patient?: { id: string; cpf: string | null; dni: string | null; care_country: string | null } | null
  wallet?: { currency: string | null } | null
  rpcError?: unknown
}) {
  const rpc = vi.fn().mockResolvedValue({
    data: [{ success: true, ledger_id: 'ledger-1', new_available_credit_cents: 10000 }],
    error: options.rpcError ?? null,
  })

  const from = vi.fn((table: string) => ({
    select: () => ({
      eq: () => ({
        maybeSingle: async () => {
          if (table === 'patients') {
            return { data: options.patient ?? null, error: null }
          }
          if (table === 'patient_wallets') {
            return { data: options.wallet ?? null, error: null }
          }
          return { data: null, error: null }
        },
      }),
    }),
  }))

  return {
    client: { from, rpc } as unknown as Parameters<typeof appointmentPaymentsService.createWalletTopupPreference>[0],
    from,
    rpc,
  }
}

describe('appointmentPaymentsService wallet topup MLA/MLB boundary', () => {
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    vi.clearAllMocks()
    mockReadGuestSecret.mockReturnValue(null)
    delete process.env.MERCADOPAGO_ACCESS_TOKEN
    delete process.env.MERCADOPAGO_ACCESS_TOKEN_AR
    delete process.env.MERCADOPAGO_ACCESS_TOKEN_BR
    delete process.env.MERCADOPAGO_WEBHOOK_SECRET
    delete process.env.PUBLIC_APP_URL
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it('routes ARS wallet topup creation strictly through empresa.autamedica.com broker without reading any Web MP token', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            id: 'pref-ar-123',
            init_point: 'https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=pref-ar-123',
            currency: 'ARS',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const forbiddenTokenRead = vi.fn(() => 'should-never-be-read')
    const poisonedWebEnv: Record<string, unknown> = {
      GUEST_TOKEN_SECRET: BROKER_SECRET,
    }
    Object.defineProperty(poisonedWebEnv, 'MERCADOPAGO_ACCESS_TOKEN', {
      enumerable: true,
      get: forbiddenTokenRead,
    })
    Object.defineProperty(poisonedWebEnv, 'MERCADOPAGO_ACCESS_TOKEN_AR', {
      enumerable: true,
      get: forbiddenTokenRead,
    })

    const db = createWalletDbMock({})
    const result = await appointmentPaymentsService.createWalletTopupPreference(
      db.client,
      PATIENT_ID,
      25000,
      'paciente.ar@example.com',
      'ARS',
      poisonedWebEnv,
      { returnBaseUrl: 'https://paciente.autamedica.com' },
    )

    expect(result).toEqual({
      preferenceId: 'pref-ar-123',
      checkoutUrl: 'https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=pref-ar-123',
    })
    expect(forbiddenTokenRead).not.toHaveBeenCalled()
    expect(fetchMock).toHaveBeenCalledTimes(1)

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://empresa.autamedica.com/api/ops/mercadopago/argentina-broker')
    expect(init.method).toBe('POST')

    const headers = init.headers as Record<string, string>
    expect(headers['x-autamedica-broker-signature']).toMatch(/^[0-9a-f]{64}$/)
    expect(headers['x-autamedica-broker-timestamp']).toMatch(/^\d{10}$/)
    expect(headers.Authorization).toBeUndefined()

    const payload = JSON.parse(String(init.body)) as Record<string, unknown>
    expect(payload).toEqual({
      action: 'create_wallet_topup_preference',
      patientId: PATIENT_ID,
      amountMinor: 25000,
      payerEmail: 'paciente.ar@example.com',
      returnBaseUrl: 'https://paciente.autamedica.com',
    })
  })

  it('routes ARS wallet topup payment queries strictly through empresa.autamedica.com broker', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            found: true,
            payment: {
              id: '987654321',
              status: 'approved',
              transaction_amount: 250,
              currency_id: 'ARS',
              external_reference: `wallet_topup:${PATIENT_ID}`,
              metadata: {
                type: 'wallet_topup',
                patient_id: PATIENT_ID,
                amount_cents: 25000,
                currency: 'ARS',
              },
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const result = await appointmentPaymentsService.lookupArgentinaWalletTopupPayment(
      { patientId: PATIENT_ID, paymentId: '987654321' },
      { GUEST_TOKEN_SECRET: BROKER_SECRET },
    )

    expect(result.found).toBe(true)
    expect(result.payment?.currency_id).toBe('ARS')

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://empresa.autamedica.com/api/ops/mercadopago/argentina-broker')
    expect(JSON.parse(String(init.body))).toEqual({
      action: 'get_wallet_topup_payment',
      patientId: PATIENT_ID,
      paymentId: '987654321',
    })
  })

  it('uses Web/Patients MERCADOPAGO_ACCESS_TOKEN (MLB) directly for BRL without requiring _BR suffix or calling company broker', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          id: 'pref-br-456',
          init_point: 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=pref-br-456',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const db = createWalletDbMock({})
    const result = await appointmentPaymentsService.createWalletTopupPreference(
      db.client,
      PATIENT_ID,
      15000,
      'paciente.br@example.com',
      'BRL',
      {
        MERCADOPAGO_ACCESS_TOKEN: 'APP_USR-mlb-prod-token',
        MERCADOPAGO_WEBHOOK_SECRET: 'mlb-webhook-secret',
        PUBLIC_APP_URL: 'https://paciente.autamedica.com',
      },
      { returnBaseUrl: 'https://www.autamedica.com' },
    )

    expect(result).toEqual({
      preferenceId: 'pref-br-456',
      checkoutUrl: 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=pref-br-456',
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://api.mercadopago.com/checkout/preferences')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer APP_USR-mlb-prod-token')

    const body = JSON.parse(String(init.body)) as {
      items: Array<{ currency_id: string; unit_price: number }>
      external_reference: string
      notification_url: string
      metadata: Record<string, unknown>
    }
    expect(body.items[0].currency_id).toBe('BRL')
    expect(body.items[0].unit_price).toBe(150)
    expect(body.external_reference).toBe(`wallet_topup:${PATIENT_ID}`)
    expect(body.notification_url).toBe('https://paciente.autamedica.com/api/payments/mercadopago/webhook')
    expect(body.metadata.currency).toBe('BRL')
    expect(body.metadata.type).toBe('wallet_topup')
  })

  it('fails closed with mercadopago_br_token_missing when MLB token is absent on Web', async () => {
    const db = createWalletDbMock({})
    await expect(
      appointmentPaymentsService.createWalletTopupPreference(
        db.client,
        PATIENT_ID,
        10000,
        'paciente.br@example.com',
        'BRL',
        {
          MERCADOPAGO_WEBHOOK_SECRET: 'mlb-webhook-secret',
          PUBLIC_APP_URL: 'https://paciente.autamedica.com',
        },
      ),
    ).rejects.toThrow('mercadopago_br_token_missing')
  })

  it('credits approved BRL wallet topup in Web MLB webhook and rejects ARS payments or mismatched wallets', async () => {
    process.env.MERCADOPAGO_ACCESS_TOKEN = 'APP_USR-mlb-prod-token'

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          id: 555001,
          status: 'approved',
          transaction_amount: 120,
          currency_id: 'BRL',
          external_reference: `wallet_topup:${PATIENT_ID}`,
          metadata: {
            type: 'wallet_topup',
            patient_id: PATIENT_ID,
            amount_cents: 12000,
            currency: 'BRL',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    ) as unknown as typeof fetch

    const brDb = createWalletDbMock({
      patient: { id: PATIENT_ID, cpf: '12345678901', dni: null, care_country: 'BR' },
      wallet: { currency: 'BRL' },
    })
    const okResult = await appointmentPaymentsService.handleWebhookNotification(
      brDb.client,
      'payment',
      '555001',
    )
    expect(okResult).toEqual({ handled: true, ignored: false, reason: undefined })
    expect(brDb.rpc).toHaveBeenCalledWith('grant_patient_wallet_credit', {
      p_patient_id: PATIENT_ID,
      p_amount_cents: 12000,
      p_reason: 'Adição de saldo via Mercado Pago MLB (Pago ID: 555001)',
      p_idempotency_key: 'wallet_topup:555001',
    })

    // ARS payment delivered to Web MLB webhook must be rejected (never credited).
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          id: 555002,
          status: 'approved',
          transaction_amount: 120,
          currency_id: 'ARS',
          external_reference: `wallet_topup:${PATIENT_ID}`,
          metadata: {
            type: 'wallet_topup',
            patient_id: PATIENT_ID,
            amount_cents: 12000,
            currency: 'ARS',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    ) as unknown as typeof fetch

    const arDb = createWalletDbMock({
      patient: { id: PATIENT_ID, cpf: null, dni: '35123456', care_country: 'AR' },
      wallet: { currency: 'ARS' },
    })
    const rejectedResult = await appointmentPaymentsService.handleWebhookNotification(
      arDb.client,
      'payment',
      '555002',
    )
    expect(rejectedResult).toEqual({
      handled: false,
      ignored: true,
      reason: 'payment_currency_mismatch',
    })
    expect(arDb.rpc).not.toHaveBeenCalled()
  })

  it('enforces CI source contract: Web patient payment files never read MERCADOPAGO_ACCESS_TOKEN_AR', () => {
    const guardedFiles = [
      path.resolve(__dirname, '../billing-currency.ts'),
      path.resolve(__dirname, './appointment-payments.service.ts'),
      path.resolve(__dirname, '../../../pages/api/patients/wallet/topup.ts'),
    ]

    for (const filePath of guardedFiles) {
      const source = readFileSync(filePath, 'utf8')
      const codeOnly = source
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/[^\n]*/g, '')
      expect(codeOnly, `${path.basename(filePath)} must not reference MERCADOPAGO_ACCESS_TOKEN_AR in code`).not.toContain(
        'MERCADOPAGO_ACCESS_TOKEN_AR',
      )
    }
  })
})
