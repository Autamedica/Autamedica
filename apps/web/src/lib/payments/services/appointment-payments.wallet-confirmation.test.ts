import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockSwitches } = vi.hoisted(() => ({
  mockSwitches: vi.fn(),
}))

vi.mock('@/lib/runtime-env', () => ({
  getRuntimeEnvValue: (key: string) => process.env[key],
  primeRuntimeEnv: vi.fn(),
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
const FEE_CENTS = 600000 // ARS 6.000, same shape as the QA evidence in #1570

function createDbMock(options: {
  walletAvailableCents: number
  existingPayment?: Record<string, unknown> | null
}) {
  const rpcCalls: Array<{ fn: string; args: Record<string, unknown> }> = []
  const upsertedPayloads: Record<string, unknown>[] = []

  const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => {
    rpcCalls.push({ fn, args })
    if (fn === 'patient_wallet_get_balance') {
      return {
        data: [{ available_credit_cents: options.walletAvailableCents, currency: 'ARS' }],
        error: null,
      }
    }
    if (fn === 'pay_appointment_with_patient_wallet') {
      return {
        data: [
          {
            success: true,
            message: 'paid_with_patient_wallet',
            appointment_payment_id: 'wallet-payment-1',
            ledger_id: 'wallet-ledger-1',
            amount_cents: FEE_CENTS,
            new_available_credit_cents: options.walletAvailableCents - FEE_CENTS,
          },
        ],
        error: null,
      }
    }
    return { data: [], error: null }
  })

  const rowFor = (table: string) => {
    if (table === 'appointments') {
      return {
        id: APPOINTMENT_ID,
        patient_id: PATIENT_ID,
        doctor_id: DOCTOR_ID,
        start_time: '2027-01-04T12:00:00Z',
        type: 'telemedicine',
        status: 'payment_pending',
        doctor: {
          id: DOCTOR_ID,
          consultation_fee: FEE_CENTS,
          care_country: 'AR',
          timezone: 'America/Argentina/Buenos_Aires',
          payout_cbu: null,
          payout_alias: null,
        },
      }
    }
    if (table === 'patients') return { id: PATIENT_ID, care_country: 'AR' }
    if (table === 'patient_wallets') return { currency: 'ARS' }
    if (table === 'appointment_payments') return options.existingPayment ?? null
    return null
  }

  const from = vi.fn((table: string) => {
    const builder: Record<string, unknown> = {}
    builder.select = () => builder
    builder.eq = () => builder
    builder.maybeSingle = async () => ({ data: rowFor(table), error: null })
    builder.update = () => ({ eq: async () => ({ error: null }) })
    builder.upsert = (payload: Record<string, unknown>) => {
      upsertedPayloads.push(payload)
      return {
        select: () => ({
          single: async () => ({ data: { id: 'payment-row-1' }, error: null }),
        }),
      }
    }
    return builder
  })

  return {
    client: { from, rpc } as unknown as Parameters<
      typeof appointmentPaymentsService.createCheckoutPreference
    >[0],
    rpcCalls,
    upsertedPayloads,
  }
}

describe('appointmentPaymentsService wallet confirmation gate (Issue #1570)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockSwitches.mockResolvedValue({ global_pix_mp_payments_enabled: true })
  })

  it('(a) without explicit confirmation it reports confirmation_required and debits nothing', async () => {
    const db = createDbMock({ walletAvailableCents: 1000000 })

    const result = await appointmentPaymentsService.createCheckoutPreference(db.client, {
      appointmentId: APPOINTMENT_ID,
      patientId: PATIENT_ID,
    })

    expect(result.status).toBe('confirmation_required')
    expect(result.paymentSource).toBe('patient_wallet')
    expect(result.totalAmountCents).toBe(FEE_CENTS)
    expect(result.walletAvailableCents).toBe(1000000)
    expect(result.walletBalanceAfterCents).toBe(1000000 - FEE_CENTS)
    expect(result.walletAppliedCents).toBe(0)
    expect(result.checkoutUrl).toBeNull()
    expect(
      db.rpcCalls.filter((c) => c.fn === 'pay_appointment_with_patient_wallet'),
    ).toHaveLength(0)
    expect(db.upsertedPayloads).toHaveLength(0)
  })

  it('(a) an explicit confirmWalletDebit=false is also refused', async () => {
    const db = createDbMock({ walletAvailableCents: 1000000 })

    const result = await appointmentPaymentsService.createCheckoutPreference(db.client, {
      appointmentId: APPOINTMENT_ID,
      patientId: PATIENT_ID,
      confirmWalletDebit: false,
    })

    expect(result.status).toBe('confirmation_required')
    expect(
      db.rpcCalls.filter((c) => c.fn === 'pay_appointment_with_patient_wallet'),
    ).toHaveLength(0)
  })

  it('(b) with explicit confirmation it debits exactly once with the stable idempotency key', async () => {
    const db = createDbMock({ walletAvailableCents: 1000000 })

    const result = await appointmentPaymentsService.createCheckoutPreference(db.client, {
      appointmentId: APPOINTMENT_ID,
      patientId: PATIENT_ID,
      confirmWalletDebit: true,
    })

    expect(result.status).toBe('covered_by_credit')
    expect(result.paymentSource).toBe('patient_wallet')
    expect(result.amount).toBe(FEE_CENTS)
    expect(result.remainingCreditCents).toBe(1000000 - FEE_CENTS)
    const payCalls = db.rpcCalls.filter(
      (c) => c.fn === 'pay_appointment_with_patient_wallet',
    )
    expect(payCalls).toHaveLength(1)
    expect(payCalls[0]?.args).toEqual({
      p_appointment_id: APPOINTMENT_ID,
      p_patient_id: PATIENT_ID,
      p_idempotency_key: `patient_wallet_payment:${APPOINTMENT_ID}`,
    })
  })

  it('(d) a confirmed retry over an already-approved wallet payment never debits again', async () => {
    const db = createDbMock({
      walletAvailableCents: 1000000,
      existingPayment: {
        id: 'wallet-payment-1',
        status: 'approved',
        checkout_url: null,
        provider_preference_id: null,
        gross_amount: FEE_CENTS,
        wallet_credit_cents: null,
        external_amount_cents: null,
        wallet_reservation_id: null,
        currency: 'ARS',
        patient_id: PATIENT_ID,
        doctor_id: DOCTOR_ID,
      },
    })

    const result = await appointmentPaymentsService.createCheckoutPreference(db.client, {
      appointmentId: APPOINTMENT_ID,
      patientId: PATIENT_ID,
      confirmWalletDebit: true,
    })

    expect(result.status).toBe('covered_by_credit')
    expect(result.appointmentPaymentId).toBe('wallet-payment-1')
    expect(
      db.rpcCalls.filter((c) => c.fn === 'pay_appointment_with_patient_wallet'),
    ).toHaveLength(0)
  })
})
