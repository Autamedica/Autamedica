import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const {
  mockPatientContext,
  mockAdminClient,
  reconcileAppointmentMock,
  reserveForPaymentMock,
  releaseReservationMock,
} = vi.hoisted(() => ({
  mockPatientContext: { current: null as { patientId: string; userId: string; careCountry?: string | null } | null },
  mockAdminClient: { current: null as unknown },
  reconcileAppointmentMock: vi.fn(),
  reserveForPaymentMock: vi.fn(),
  releaseReservationMock: vi.fn(),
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

vi.mock('@/lib/payments/mixed-wallet.service', () => ({
  mixedWalletService: {
    reserveForPayment: reserveForPaymentMock,
    releaseReservation: releaseReservationMock,
  },
}))

import { POST } from './bricks'

const PATIENT_ID = '22222222-2222-4222-8222-222222222222'
const USER_ID = '33333333-3333-4333-8333-333333333333'
const DOCTOR_ID = '44444444-4444-4444-8444-444444444444'
const APPOINTMENT_ID = '55555555-5555-4555-8555-555555555555'
const RESERVATION_ID = '66666666-6666-4666-8666-666666666666'

function makeAdminMock(options: {
  doctorFee?: number
  walletBalanceCents?: number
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
                    consultation_fee: options.doctorFee ?? 3_800_000,
                    care_country: 'AR',
                  },
                },
                error: null,
              }
            }
            if (table === 'patients') {
              return { data: { id: PATIENT_ID, care_country: 'AR' }, error: null }
            }
            if (table === 'profiles') {
              return { data: { email: 'paciente.mixed@example.com' }, error: null }
            }
            if (table === 'appointment_payments') {
              paymentLookups += 1
              if (paymentLookups === 1) return { data: null, error: null }
              return {
                data: { status: options.latestStatus ?? 'approved', provider_payment_id: '777888999' },
                error: null,
              }
            }
            return { data: null, error: null }
          },
        }),
      }),
      upsert: vi.fn(async () => ({ data: null, error: null })),
    })),
    rpc: vi.fn(async (fn: string) => {
      if (fn === 'patient_wallet_get_balance') {
        return {
          data: [{ available_credit_cents: options.walletBalanceCents ?? 2_000_000, currency: 'ARS' }],
          error: null,
        }
      }
      return { data: null, error: null }
    }),
  }
}

describe('POST /api/patients/appointments/[id]/payment/bricks (mixed wallet)', () => {
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    vi.clearAllMocks()
    mockPatientContext.current = { patientId: PATIENT_ID, userId: USER_ID, careCountry: 'AR' }
    reconcileAppointmentMock.mockResolvedValue({ handled: true })
    reserveForPaymentMock.mockResolvedValue({
      ok: true,
      mode: 'mixed',
      idempotent: false,
      reservationId: RESERVATION_ID,
      reservationStatus: 'reserved',
      currency: 'ARS',
      totalAmountCents: 3_800_000,
      walletAppliedCents: 2_000_000,
      externalAmountCents: 1_800_000,
      availableCreditCents: 0,
      lockedCreditCents: 2_000_000,
      expiresAt: '2026-12-27T04:00:00Z',
      schemaAvailable: true,
    })
    releaseReservationMock.mockResolvedValue({
      released: true,
      idempotent: false,
      reservationId: RESERVATION_ID,
      restoredCents: 2_000_000,
      availableCreditCents: 2_000_000,
      lockedCreditCents: 0,
    })
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it('charges Argentina Bricks broker ONLY the ARS 18.000 difference when ARS 20.000 is reserved from wallet', async () => {
    mockAdminClient.current = makeAdminMock({
      doctorFee: 3_800_000,
      walletBalanceCents: 2_000_000,
      latestStatus: 'approved',
    })

    let sentBrokerBody: Record<string, unknown> | null = null
    globalThis.fetch = vi.fn(async (_url, init) => {
      sentBrokerBody = JSON.parse(String(init?.body)) as Record<string, unknown>
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            found: true,
            payment: {
              id: '777888999',
              status: 'approved',
              transaction_amount: 18_000,
              currency_id: 'ARS',
              external_reference: `apt:${APPOINTMENT_ID}`,
              date_approved: '2026-12-27T03:00:00Z',
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    })

    const res = await POST({
      params: { id: APPOINTMENT_ID },
      request: new Request(`https://paciente.autamedica.com/api/patients/appointments/${APPOINTMENT_ID}/payment/bricks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currency: 'ARS',
          idempotencyKey: 'brk_apt_mixed_00000001',
          formData: { token: 'tok_visa_123', payment_method_id: 'visa', installments: 1 },
        }),
      }),
      locals: { runtime: { env: {} } },
    } as never)

    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.data.status).toBe('approved')
    expect(body.data.totalAmountCents).toBe(3_800_000)
    expect(body.data.walletAppliedCents).toBe(2_000_000)
    expect(body.data.externalAmountCents).toBe(1_800_000)
    expect(body.data.amountCents).toBe(1_800_000)
    expect(sentBrokerBody?.amountMinor).toBe(1_800_000)
    expect(releaseReservationMock).not.toHaveBeenCalled()
  })

  it('immediately releases wallet reservation when Mercado Pago rejects the external difference', async () => {
    mockAdminClient.current = makeAdminMock({
      doctorFee: 3_800_000,
      walletBalanceCents: 2_000_000,
      latestStatus: 'rejected',
    })

    globalThis.fetch = vi.fn(async () => new Response(
      JSON.stringify({
        success: true,
        data: {
          found: true,
          payment: {
            id: '777888998',
            status: 'rejected',
            transaction_amount: 18_000,
            currency_id: 'ARS',
            external_reference: `apt:${APPOINTMENT_ID}`,
          },
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    ))

    const res = await POST({
      params: { id: APPOINTMENT_ID },
      request: new Request(`https://paciente.autamedica.com/api/patients/appointments/${APPOINTMENT_ID}/payment/bricks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currency: 'ARS',
          idempotencyKey: 'brk_apt_mixed_reject01',
          formData: { token: 'tok_visa_rej', payment_method_id: 'visa', installments: 1 },
        }),
      }),
      locals: { runtime: { env: {} } },
    } as never)

    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.data.status).toBe('rejected')
    expect(body.data.walletReleased).toBe(true)
    expect(releaseReservationMock).toHaveBeenCalledWith(
      expect.anything(),
      RESERVATION_ID,
      'appointment_bricks_rejected',
    )
  })
})
