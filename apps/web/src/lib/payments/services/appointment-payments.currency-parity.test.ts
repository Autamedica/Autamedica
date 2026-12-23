import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { mockReadGuestSecret, mockSwitches } = vi.hoisted(() => ({
  mockReadGuestSecret: vi.fn<(env?: Record<string, unknown> | null) => string | null>(),
  mockSwitches: vi.fn(),
}))

vi.mock('@/lib/runtime-env', () => ({
  getRuntimeEnvValue: (key: string) => process.env[key],
  primeRuntimeEnv: vi.fn(),
  resolveGuestSecret: (env?: Record<string, unknown> | null) =>
    typeof env?.GUEST_TOKEN_SECRET === 'string'
      ? env.GUEST_TOKEN_SECRET
      : mockReadGuestSecret(env),
}))

vi.mock('@/lib/payments/operational-switches', () => ({
  getOperationalPaymentSwitches: mockSwitches,
}))

vi.mock('@/lib/clinical-safety/services/care-episodes.service', () => ({
  careEpisodesService: {
    upsertForPaidAppointment: vi.fn().mockResolvedValue(undefined),
  },
}))

import { appointmentPaymentsService } from './appointment-payments.service'

const PATIENT_ID = '11111111-1111-4111-8111-111111111111'
const DOCTOR_ID = '22222222-2222-4222-8222-222222222222'
const APPOINTMENT_ID = '33333333-3333-4333-8333-333333333333'
const BROKER_SECRET = 'broker-hmac-shared-secret-2026'

function createAppointmentPaymentDbMock(options: {
  patientCareCountry: 'AR' | 'BR' | null
  doctorCareCountry: 'AR' | 'BR' | null
  doctorFeeCents: number
  walletCurrency?: string | null
  walletAvailableCents?: number
  existingPayment?: {
    id: string
    status: string
    checkout_url: string | null
    provider_preference_id: string | null
    gross_amount: number
    currency: string
    patient_id: string
    doctor_id: string
  } | null
}) {
  const upsertedPayloads: Record<string, unknown>[] = []
  const updatedPayloads: Array<{ table: string; payload: Record<string, unknown> }> = []

  const rpc = vi.fn().mockResolvedValue({
    data: [
      {
        available_credit_cents: options.walletAvailableCents ?? 0,
        currency: options.walletCurrency ?? null,
      },
    ],
    error: null,
  })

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
                start_time: '2026-12-25T15:00:00Z',
                type: 'telemedicine',
                status: 'payment_pending',
                doctor: {
                  id: DOCTOR_ID,
                  consultation_fee: options.doctorFeeCents,
                  care_country: options.doctorCareCountry,
                  timezone:
                    options.doctorCareCountry === 'BR'
                      ? 'America/Sao_Paulo'
                      : 'America/Argentina/Buenos_Aires',
                  payout_cbu: null,
                  payout_alias: null,
                },
              },
              error: null,
            }
          }
          if (table === 'patients') {
            return {
              data: { id: PATIENT_ID, care_country: options.patientCareCountry },
              error: null,
            }
          }
          if (table === 'patient_wallets') {
            return {
              data: options.walletCurrency ? { currency: options.walletCurrency } : null,
              error: null,
            }
          }
          if (table === 'appointment_payments') {
            return {
              data: options.existingPayment ?? null,
              error: null,
            }
          }
          return { data: null, error: null }
        },
      }),
    }),
    update: (payload: Record<string, unknown>) => {
      updatedPayloads.push({ table, payload })
      return {
        eq: async () => ({ error: null }),
      }
    },
    upsert: (payload: Record<string, unknown>) => {
      upsertedPayloads.push(payload)
      const selectResult = {
        select: () => ({
          single: async () => ({
            data: {
              id: 'payment-row-1',
              gross_amount: payload.gross_amount,
              currency: payload.currency,
              checkout_url: payload.checkout_url,
              provider_preference_id: payload.provider_preference_id,
            },
            error: null,
          }),
        }),
        then: (resolve: (value: { data: null; error: null }) => unknown) =>
          Promise.resolve({ data: null, error: null }).then(resolve),
      }
      return selectResult
    },
  }))

  return {
    client: { from, rpc } as unknown as Parameters<
      typeof appointmentPaymentsService.createCheckoutPreference
    >[0],
    upsertedPayloads,
    updatedPayloads,
  }
}

describe('appointmentPaymentsService AR/BR currency parity (Issue #1060)', () => {
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    vi.clearAllMocks()
    mockReadGuestSecret.mockReturnValue(null)
    mockSwitches.mockResolvedValue({ global_pix_mp_payments_enabled: true })
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it('routes AR appointment checkout through empresa.autamedica.com broker in ARS without reading Web MP tokens', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            id: 'pref-apt-ar-1',
            init_point: 'https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=pref-apt-ar-1',
            currency: 'ARS',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const db = createAppointmentPaymentDbMock({
      patientCareCountry: 'AR',
      doctorCareCountry: 'AR',
      doctorFeeCents: 2500000, // $ 25.000 ARS
      walletCurrency: 'ARS',
      walletAvailableCents: 0,
    })

    const result = await appointmentPaymentsService.createCheckoutPreference(db.client, {
      appointmentId: APPOINTMENT_ID,
      patientId: PATIENT_ID,
      runtimeEnv: { GUEST_TOKEN_SECRET: BROKER_SECRET },
      returnBaseUrl: 'https://paciente.autamedica.com',
    })

    expect(result.currency).toBe('ARS')
    expect(result.amount).toBe(2500000)
    expect(result.preferenceId).toBe('pref-apt-ar-1')
    expect(db.upsertedPayloads[0]?.currency).toBe('ARS')

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://empresa.autamedica.com/api/ops/mercadopago/argentina-broker')
    expect(JSON.parse(String(init.body))).toEqual({
      action: 'create_appointment_preference',
      appointmentId: APPOINTMENT_ID,
      patientId: PATIENT_ID,
      doctorId: DOCTOR_ID,
      amountMinor: 2500000,
      appointmentType: 'telemedicine',
      returnBaseUrl: 'https://paciente.autamedica.com',
    })
  })

  it('routes BR appointment checkout directly to Web MLB MercadoPago in BRL', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          id: 'pref-apt-br-1',
          init_point: 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=pref-apt-br-1',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const db = createAppointmentPaymentDbMock({
      patientCareCountry: 'BR',
      doctorCareCountry: 'BR',
      doctorFeeCents: 15000, // R$ 150,00
      walletCurrency: 'BRL',
      walletAvailableCents: 0,
    })

    const result = await appointmentPaymentsService.createCheckoutPreference(db.client, {
      appointmentId: APPOINTMENT_ID,
      patientId: PATIENT_ID,
      runtimeEnv: {
        MERCADOPAGO_ACCESS_TOKEN: 'mp-test-mlb-token',
        MERCADOPAGO_WEBHOOK_SECRET: 'mlb-secret',
        PUBLIC_APP_URL: 'https://paciente.autamedica.com',
      },
    })

    expect(result.currency).toBe('BRL')
    expect(result.amount).toBe(15000)
    expect(db.upsertedPayloads[0]?.currency).toBe('BRL')

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://api.mercadopago.com/checkout/preferences')
    const body = JSON.parse(String(init.body)) as {
      items: Array<{ currency_id: string; unit_price: number }>
      metadata: Record<string, unknown>
    }
    expect(body.items[0]?.currency_id).toBe('BRL')
    expect(body.items[0]?.unit_price).toBe(150)
    expect(body.metadata.currency).toBe('BRL')
  })

  it('fails closed without silent conversion when patient and doctor care countries differ', async () => {
    const db = createAppointmentPaymentDbMock({
      patientCareCountry: 'BR',
      doctorCareCountry: 'AR',
      doctorFeeCents: 2500000,
    })

    await expect(
      appointmentPaymentsService.createCheckoutPreference(db.client, {
        appointmentId: APPOINTMENT_ID,
        patientId: PATIENT_ID,
      }),
    ).rejects.toThrow('care_country_mismatch_or_unset')
  })

  it('fails closed when an existing appointment_payments row conflicts with the resolved market currency', async () => {
    const db = createAppointmentPaymentDbMock({
      patientCareCountry: 'AR',
      doctorCareCountry: 'AR',
      doctorFeeCents: 2500000,
      existingPayment: {
        id: 'existing-pay-1',
        status: 'pending',
        checkout_url: 'https://example.com',
        provider_preference_id: 'pref-old',
        gross_amount: 2500000,
        currency: 'BRL',
        patient_id: PATIENT_ID,
        doctor_id: DOCTOR_ID,
      },
    })

    await expect(
      appointmentPaymentsService.createCheckoutPreference(db.client, {
        appointmentId: APPOINTMENT_ID,
        patientId: PATIENT_ID,
      }),
    ).rejects.toThrow('billing_currency_conflict')
  })

  it('maintains identical amount and currency from checkout offer through approved reconciliation for AR and BR', async () => {
    const arDb = createAppointmentPaymentDbMock({
      patientCareCountry: 'AR',
      doctorCareCountry: 'AR',
      doctorFeeCents: 2500000, // $ 25.000 ARS
      existingPayment: {
        id: 'pay-ar-1',
        status: 'pending',
        checkout_url: 'https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=pref-ar',
        provider_preference_id: 'pref-ar',
        gross_amount: 2500000,
        currency: 'ARS',
        patient_id: PATIENT_ID,
        doctor_id: DOCTOR_ID,
      },
    })

    const arReconcile = await appointmentPaymentsService.reconcileVerifiedAppointmentPayment(
      arDb.client,
      {
        id: '9001001',
        status: 'approved',
        transaction_amount: 25000,
        currency_id: 'ARS',
        external_reference: `apt:${APPOINTMENT_ID}`,
        date_approved: '2026-12-21T18:00:00Z',
        metadata: { payment_type: 'appointment', appointment_id: APPOINTMENT_ID, currency: 'ARS' },
      },
      { expectedCurrency: 'ARS' },
    )

    expect(arReconcile).toEqual({ handled: true })
    expect(arDb.upsertedPayloads[0]).toMatchObject({
      appointment_id: APPOINTMENT_ID,
      gross_amount: 2500000,
      currency: 'ARS',
      status: 'approved',
    })
    expect(arDb.updatedPayloads[0]).toMatchObject({
      table: 'appointments',
      payload: expect.objectContaining({ status: 'confirmed' }),
    })

    const brDb = createAppointmentPaymentDbMock({
      patientCareCountry: 'BR',
      doctorCareCountry: 'BR',
      doctorFeeCents: 15000, // R$ 150,00
      existingPayment: {
        id: 'pay-br-1',
        status: 'pending',
        checkout_url: 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=pref-br',
        provider_preference_id: 'pref-br',
        gross_amount: 15000,
        currency: 'BRL',
        patient_id: PATIENT_ID,
        doctor_id: DOCTOR_ID,
      },
    })

    const brReconcile = await appointmentPaymentsService.reconcileVerifiedAppointmentPayment(
      brDb.client,
      {
        id: '9001002',
        status: 'approved',
        transaction_amount: 150,
        currency_id: 'BRL',
        external_reference: `apt:${APPOINTMENT_ID}`,
        date_approved: '2026-12-21T18:00:00Z',
        metadata: { payment_type: 'appointment', appointment_id: APPOINTMENT_ID, currency: 'BRL' },
      },
      { expectedCurrency: 'BRL' },
    )

    expect(brReconcile).toEqual({ handled: true })
    expect(brDb.upsertedPayloads[0]).toMatchObject({
      appointment_id: APPOINTMENT_ID,
      gross_amount: 15000,
      currency: 'BRL',
      status: 'approved',
    })
  })

  it('rejects reconciled payments whose charged amount or currency diverges from the offer', async () => {
    const amountMismatchDb = createAppointmentPaymentDbMock({
      patientCareCountry: 'AR',
      doctorCareCountry: 'AR',
      doctorFeeCents: 2500000,
      existingPayment: {
        id: 'pay-ar-mismatch',
        status: 'pending',
        checkout_url: 'https://example.com',
        provider_preference_id: 'pref-ar',
        gross_amount: 2500000,
        currency: 'ARS',
        patient_id: PATIENT_ID,
        doctor_id: DOCTOR_ID,
      },
    })

    await expect(
      appointmentPaymentsService.reconcileVerifiedAppointmentPayment(
        amountMismatchDb.client,
        {
          id: '9001003',
          status: 'approved',
          transaction_amount: 20000, // tampered / wrong amount
          currency_id: 'ARS',
          external_reference: `apt:${APPOINTMENT_ID}`,
          metadata: { payment_type: 'appointment', appointment_id: APPOINTMENT_ID },
        },
        { expectedCurrency: 'ARS' },
      ),
    ).rejects.toThrow('payment_amount_mismatch')

    const currencyMismatchResult = await appointmentPaymentsService.reconcileVerifiedAppointmentPayment(
      amountMismatchDb.client,
      {
        id: '9001004',
        status: 'approved',
        transaction_amount: 25000,
        currency_id: 'BRL',
        external_reference: `apt:${APPOINTMENT_ID}`,
        metadata: { payment_type: 'appointment', appointment_id: APPOINTMENT_ID },
      },
      { expectedCurrency: 'ARS' },
    )
    expect(currencyMismatchResult).toEqual({
      handled: false,
      ignored: true,
      reason: 'payment_currency_mismatch',
    })
  })

  it('fails closed when createCheckoutPreference offer expectations diverge and passes when exact', async () => {
    const db = createAppointmentPaymentDbMock({
      patientCareCountry: 'AR',
      doctorCareCountry: 'AR',
      doctorFeeCents: 2500000,
      walletCurrency: 'ARS',
      walletAvailableCents: 0,
    })

    await expect(
      appointmentPaymentsService.createCheckoutPreference(db.client, {
        appointmentId: APPOINTMENT_ID,
        patientId: PATIENT_ID,
        expectedCurrency: 'BRL',
        expectedAmountCents: 2500000,
      }),
    ).rejects.toThrow('payment_offer_currency_mismatch')

    await expect(
      appointmentPaymentsService.createCheckoutPreference(db.client, {
        appointmentId: APPOINTMENT_ID,
        patientId: PATIENT_ID,
        expectedCurrency: 'ARS',
        expectedAmountCents: 1990000,
      }),
    ).rejects.toThrow('payment_offer_amount_mismatch')

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            id: 'pref-exact-ar',
            init_point: 'https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=pref-exact-ar',
            currency: 'ARS',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const exact = await appointmentPaymentsService.createCheckoutPreference(db.client, {
      appointmentId: APPOINTMENT_ID,
      patientId: PATIENT_ID,
      expectedCurrency: 'ARS',
      expectedAmountCents: 2500000,
      runtimeEnv: { GUEST_TOKEN_SECRET: BROKER_SECRET },
      returnBaseUrl: 'https://paciente.autamedica.com',
    })

    expect(exact.currency).toBe('ARS')
    expect(exact.amount).toBe(2500000)
    expect(exact.preferenceId).toBe('pref-exact-ar')
  })
})
