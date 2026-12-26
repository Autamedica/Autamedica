import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { mockPatientContext, mockAdminClient, reconcileAppointmentMock } = vi.hoisted(() => ({
  mockPatientContext: { current: null as { patientId: string; userId: string; careCountry?: string | null } | null },
  mockAdminClient: { current: null as unknown },
  reconcileAppointmentMock: vi.fn(),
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
    'x-autamedica-broker-signature': 'a'.repeat(64),
  })),
}))

vi.mock('@/lib/payments/operational-switches', () => ({
  getOperationalPaymentSwitches: vi.fn(async () => ({
    global_pix_mp_payments_enabled: true,
    pharmacy_express_payments_enabled: true,
    jordan_qr_payments_enabled: true,
  })),
}))

vi.mock('@/lib/payments/services/appointment-payments.service', () => ({
  appointmentPaymentsService: {
    reconcileVerifiedAppointmentPayment: reconcileAppointmentMock,
  },
}))

import { POST } from './bricks'

const PATIENT_ID = '22222222-2222-4222-8222-222222222222'
const USER_ID = '33333333-3333-4333-8333-333333333333'
const DOCTOR_ID = '44444444-4444-4444-8444-444444444444'
const APPOINTMENT_ID = '55555555-5555-4555-8555-555555555555'

function makeSupabaseMock(options: {
  careCountry?: 'AR' | 'BR'
  doctorCareCountry?: 'AR' | 'BR'
  doctorFee?: number
  walletBalanceCents?: number
  existingPaymentStatus?: string | null
  latestStatus?: string
}) {
  let paymentLookups = 0
  return {
    from: vi.fn((table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => {
            if (table === 'appointments') {
              return {
                data: {
                  id: APPOINTMENT_ID,
                  patient_id: PATIENT_ID,
                  doctor_id: DOCTOR_ID,
                  type: 'telemedicine',
                  status: 'payment_pending',
                  doctor: {
                    id: DOCTOR_ID,
                    consultation_fee: options.doctorFee ?? 1500000,
                    care_country: options.doctorCareCountry ?? options.careCountry ?? 'AR',
                  },
                },
                error: null,
              }
            }
            if (table === 'patients') {
              return { data: { id: PATIENT_ID, care_country: options.careCountry ?? 'AR' }, error: null }
            }
            if (table === 'profiles') {
              return { data: { email: 'paciente.ar@example.com' }, error: null }
            }
            if (table === 'appointment_payments') {
              paymentLookups += 1
              if (paymentLookups === 1) {
                return {
                  data: options.existingPaymentStatus
                    ? {
                        id: 'pay-existing',
                        status: options.existingPaymentStatus,
                        gross_amount: options.doctorFee ?? 1500000,
                        currency: 'ARS',
                        provider_payment_id: 'mp-existing-1',
                      }
                    : null,
                  error: null,
                }
              }
              return {
                data: { status: options.latestStatus ?? 'approved', provider_payment_id: '987654321' },
                error: null,
              }
            }
            return { data: null, error: null }
          },
        }),
      }),
    })),
    rpc: vi.fn(async (fn: string) => {
      if (fn === 'patient_wallet_get_balance') {
        return {
          data: [{ available_credit_cents: options.walletBalanceCents ?? 0, currency: 'ARS' }],
          error: null,
        }
      }
      if (fn === 'pay_appointment_with_patient_wallet') {
        return {
          data: [{ success: true, appointment_payment_id: 'wallet-pay-1', amount_cents: 1500000 }],
          error: null,
        }
      }
      return { data: null, error: null }
    }),
  }
}

function makeContext(overrideBody?: Record<string, unknown>): Parameters<typeof POST>[0] {
  return {
    params: { id: APPOINTMENT_ID },
    request: new Request(`https://www.autamedica.com/api/patients/appointments/${APPOINTMENT_ID}/payment/bricks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        currency: 'ARS',
        idempotencyKey: 'brk_apt_55555555_abcdef123456',
        formData: {
          token: 'tok_ar_apt_1',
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

describe('POST /api/patients/appointments/[id]/payment/bricks', () => {
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    vi.clearAllMocks()
    mockPatientContext.current = { patientId: PATIENT_ID, userId: USER_ID, careCountry: 'AR' }
    reconcileAppointmentMock.mockResolvedValue({ handled: true })
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it('processes AR appointment Bricks payment using server-authoritative doctor fee and reconciles', async () => {
    mockAdminClient.current = makeSupabaseMock({ careCountry: 'AR', doctorFee: 1500000, walletBalanceCents: 0 })
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            found: true,
            payment: {
              id: '987654321',
              status: 'approved',
              transaction_amount: 15000,
              currency_id: 'ARS',
              external_reference: `apt:${APPOINTMENT_ID}`,
              metadata: { payment_type: 'appointment', appointment_id: APPOINTMENT_ID },
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const response = await POST(makeContext())
    const json = await response.json() as { success: boolean; data: { status: string; amountCents: number; currency: string } }

    expect(response.status).toBe(200)
    expect(json.success).toBe(true)
    expect(json.data).toMatchObject({ status: 'approved', amountCents: 1500000, currency: 'ARS' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(reconcileAppointmentMock).toHaveBeenCalledTimes(1)
  })

  it('settles from patient wallet credit without calling Mercado Pago broker when balance covers fee', async () => {
    mockAdminClient.current = makeSupabaseMock({ careCountry: 'AR', doctorFee: 1500000, walletBalanceCents: 2000000 })
    const fetchMock = vi.fn()
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const response = await POST(makeContext())
    const json = await response.json() as { success: boolean; data: { fundedByCredit: boolean; status: string } }

    expect(response.status).toBe(200)
    expect(json.data).toMatchObject({ status: 'approved', fundedByCredit: true })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects Brazil BRL appointments without calling broker', async () => {
    mockPatientContext.current = { patientId: PATIENT_ID, userId: USER_ID, careCountry: 'BR' }
    mockAdminClient.current = makeSupabaseMock({ careCountry: 'BR', doctorFee: 7900 })
    const fetchMock = vi.fn()
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const response = await POST(makeContext({ currency: 'BRL' }))
    expect(response.status).toBe(409)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects cross-country patient and doctor mismatch without calling broker', async () => {
    mockPatientContext.current = { patientId: PATIENT_ID, userId: USER_ID, careCountry: 'AR' }
    mockAdminClient.current = makeSupabaseMock({
      careCountry: 'AR',
      doctorCareCountry: 'BR',
      doctorFee: 1500000,
    })
    const fetchMock = vi.fn()
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const response = await POST(makeContext())
    const json = await response.json() as { success: boolean; error: { message: string } }

    expect(response.status).toBe(409)
    expect(json.success).toBe(false)
    expect(json.error.message).toBe('care_country_mismatch_or_unset')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
