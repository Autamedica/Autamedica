import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { mockPatientContext, mockAdminClient } = vi.hoisted(() => ({
  mockPatientContext: { current: null as { patientId: string; userId: string; careCountry?: string | null } | null },
  mockAdminClient: { current: null as unknown },
}))

vi.mock('@/lib/patients/api/patient-context', () => ({
  resolvePatientContext: vi.fn(async () => mockPatientContext.current),
}))

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: () => mockAdminClient.current,
}))

vi.mock('@/lib/runtime-env', () => ({
  getRuntimeEnvValue: (key: string) => process.env[key],
  primeRuntimeEnv: vi.fn(),
  resolveGuestSecret: (env?: Record<string, unknown> | null) =>
    typeof env?.GUEST_TOKEN_SECRET === 'string' ? env.GUEST_TOKEN_SECRET : null,
}))

import { POST } from './topup'

const PATIENT_ID = '33333333-3333-4333-8333-333333333333'
const USER_ID = '44444444-4444-4444-8444-444444444444'

function makeTopupSupabaseMock(options: {
  cpf?: string | null
  dni?: string | null
  careCountry?: string | null
  walletCurrency?: string | null
  email?: string | null
}) {
  return {
    from: vi.fn((table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => {
            if (table === 'patients') {
              return {
                data: {
                  id: PATIENT_ID,
                  cpf: options.cpf ?? null,
                  dni: options.dni ?? null,
                  care_country: options.careCountry ?? null,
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
            if (table === 'profiles') {
              return {
                data: options.email ? { email: options.email } : null,
                error: null,
              }
            }
            return { data: null, error: null }
          },
        }),
      }),
    })),
  }
}

describe('POST /api/patients/wallet/topup', () => {
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    vi.clearAllMocks()
    mockPatientContext.current = { patientId: PATIENT_ID, userId: USER_ID, careCountry: null }
    delete process.env.MERCADOPAGO_ACCESS_TOKEN
    delete process.env.MERCADOPAGO_ACCESS_TOKEN_AR
    delete process.env.MERCADOPAGO_ACCESS_TOKEN_BR
    delete process.env.MERCADOPAGO_WEBHOOK_SECRET
    delete process.env.PUBLIC_APP_URL
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it('routes an Argentine patient topup through empresa.autamedica.com/api/ops/mercadopago/argentina-broker', async () => {
    mockAdminClient.current = makeTopupSupabaseMock({
      dni: '32123456',
      careCountry: 'AR',
      walletCurrency: 'ARS',
      email: 'ar.patient@example.com',
    })

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            id: 'mla-pref-900',
            init_point: 'https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=mla-pref-900',
            currency: 'ARS',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const response = await POST({
      request: new Request('https://paciente.autamedica.com/api/patients/wallet/topup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: 300 }),
      }),
      locals: {
        runtime: {
          env: {
            GUEST_TOKEN_SECRET: 'broker-signing-secret-2026',
            // Even with MLB token present in Web/Patients, AR topup must NOT use it.
            MERCADOPAGO_ACCESS_TOKEN: 'APP_USR-mlb-token-must-not-be-used-for-ar',
          },
        },
      },
    } as never)

    expect(response.status).toBe(200)
    const body = await response.json() as { success: boolean; data: Record<string, unknown> }
    expect(body).toEqual({
      success: true,
      data: {
        preferenceId: 'mla-pref-900',
        checkoutUrl: 'https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=mla-pref-900',
        amountCents: 30000,
        currency: 'ARS',
      },
    })

    const [calledUrl] = fetchMock.mock.calls[0] as [string]
    expect(calledUrl).toBe('https://empresa.autamedica.com/api/ops/mercadopago/argentina-broker')
  })

  it('uses Web MLB MERCADOPAGO_ACCESS_TOKEN directly for a Brazilian patient topup', async () => {
    mockAdminClient.current = makeTopupSupabaseMock({
      cpf: '12345678901',
      careCountry: 'BR',
      walletCurrency: 'BRL',
      email: 'br.patient@example.com',
    })

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          id: 'mlb-pref-901',
          init_point: 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=mlb-pref-901',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const response = await POST({
      request: new Request('https://www.autamedica.com/api/patients/wallet/topup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: 150 }),
      }),
      locals: {
        runtime: {
          env: {
            MERCADOPAGO_ACCESS_TOKEN: 'APP_USR-mlb-web-token',
            MERCADOPAGO_WEBHOOK_SECRET: 'mlb-webhook-secret',
            PUBLIC_APP_URL: 'https://www.autamedica.com',
          },
        },
      },
    } as never)

    expect(response.status).toBe(200)
    const body = await response.json() as { success: boolean; data: Record<string, unknown> }
    expect(body).toEqual({
      success: true,
      data: {
        preferenceId: 'mlb-pref-901',
        checkoutUrl: 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=mlb-pref-901',
        amountCents: 15000,
        currency: 'BRL',
      },
    })

    const [calledUrl, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(calledUrl).toBe('https://api.mercadopago.com/checkout/preferences')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer APP_USR-mlb-web-token')
  })

  it('returns 503 when Argentina company broker is unavailable', async () => {
    mockAdminClient.current = makeTopupSupabaseMock({
      dni: '32123456',
      careCountry: 'AR',
      walletCurrency: 'ARS',
      email: 'ar.patient@example.com',
    })

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: false }), { status: 503 }),
    ) as unknown as typeof fetch

    const response = await POST({
      request: new Request('https://paciente.autamedica.com/api/patients/wallet/topup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: 100 }),
      }),
      locals: {
        runtime: {
          env: { GUEST_TOKEN_SECRET: 'broker-signing-secret-2026' },
        },
      },
    } as never)

    expect(response.status).toBe(503)
    const body = await response.json() as { success: boolean; error: string }
    expect(body).toEqual({
      success: false,
      error: 'argentina_wallet_topup_broker_unavailable',
    })
  })

  it('rejects a topup into a wallet denominated in another country', async () => {
    mockAdminClient.current = makeTopupSupabaseMock({
      careCountry: 'AR',
      walletCurrency: 'BRL',
      email: 'conflict@example.com',
    })

    const response = await POST({
      request: new Request('https://paciente.autamedica.com/api/patients/wallet/topup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: 100 }),
      }),
      locals: { runtime: { env: {} } },
    } as never)

    expect(response.status).toBe(409)
    const body = await response.json() as { success: boolean; error: string }
    expect(body).toEqual({
      success: false,
      error: 'billing_currency_conflict',
    })
  })
})
