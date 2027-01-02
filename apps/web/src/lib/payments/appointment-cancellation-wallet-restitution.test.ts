import { describe, expect, it, vi } from 'vitest'
import { restituteWalletOnAppointmentCancellation } from './appointment-cancellation-wallet-restitution.service'

const PATIENT_ID = '11111111-1111-4111-8111-111111111111'
const APPOINTMENT_ID = '33333333-3333-4333-8333-333333333333'
const PAYMENT_ID = '44444444-4444-4444-8444-444444444444'
const RESERVATION_ID = '55555555-5555-4555-8555-555555555555'
const GROSS_CENTS = 600000

const inWindowStart = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString()
const outsideWindowStart = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString()

function createDbMock(options: {
  payment?: Record<string, unknown> | null
  reservation?: Record<string, unknown> | null
}) {
  const rpcCalls: Array<{ fn: string; args: Record<string, unknown> }> = []
  const updates: Array<{ table: string; payload: Record<string, unknown>; id: unknown }> = []

  const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => {
    rpcCalls.push({ fn, args })
    if (fn === 'grant_patient_wallet_credit') {
      return {
        data: [{ success: true, ledger_id: 'restitution-ledger-1', new_available_credit_cents: 500000 }],
        error: null,
      }
    }
    if (fn === 'release_patient_wallet_reservation') {
      return {
        data: { released: true, idempotent: false, restored_cents: 200000, reservation_id: RESERVATION_ID },
        error: null,
      }
    }
    if (fn === 'refund_patient_wallet_reservation') {
      return {
        data: { refunded: true, idempotent: false, ledger_id: 'reservation-refund-ledger-1', restored_cents: 200000 },
        error: null,
      }
    }
    return { data: null, error: null }
  })

  const from = vi.fn((table: string) => {
    const builder: Record<string, unknown> = {}
    builder.select = () => builder
    builder.eq = (_column: string, value: unknown) => {
      builder.__lastEqValue = value
      return builder
    }
    builder.maybeSingle = async () => {
      if (table === 'appointment_payments') return { data: options.payment ?? null, error: null }
      if (table === 'patient_wallet_reservations') return { data: options.reservation ?? null, error: null }
      return { data: null, error: null }
    }
    builder.update = (payload: Record<string, unknown>) => ({
      eq: async (_column: string, value: unknown) => {
        updates.push({ table, payload, id: value })
        return { error: null }
      },
    })
    return builder
  })

  return {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    client: { from, rpc } as any,
    rpcCalls,
    updates,
  }
}

function fullWalletPayment(overrides: Record<string, unknown> = {}) {
  return {
    id: PAYMENT_ID,
    status: 'approved',
    provider: 'autamedica_wallet',
    provider_payment_id: 'wallet_ledger_original',
    gross_amount: GROSS_CENTS,
    wallet_credit_cents: null,
    external_amount_cents: null,
    wallet_reservation_id: null,
    currency: 'ARS',
    patient_id: PATIENT_ID,
    metadata: {},
    ...overrides,
  }
}

describe('restituteWalletOnAppointmentCancellation (Issue #1570)', () => {
  it('(c) full-wallet payment inside the free window restores the exact gross amount once', async () => {
    const db = createDbMock({ payment: fullWalletPayment() })

    const result = await restituteWalletOnAppointmentCancellation(db.client, {
      appointmentId: APPOINTMENT_ID,
      patientId: PATIENT_ID,
      startTime: inWindowStart,
    })

    expect(result.status).toBe('restored')
    expect(result.restoredCents).toBe(GROSS_CENTS)
    expect(result.currency).toBe('ARS')
    expect(result.via).toBe('wallet_credit_grant')
    expect(result.ledgerId).toBe('restitution-ledger-1')

    const grantCalls = db.rpcCalls.filter((c) => c.fn === 'grant_patient_wallet_credit')
    expect(grantCalls).toHaveLength(1)
    expect(grantCalls[0]?.args).toMatchObject({
      p_patient_id: PATIENT_ID,
      p_amount_cents: GROSS_CENTS,
      p_appointment_id: APPOINTMENT_ID,
      p_idempotency_key: `wallet_refund:appointment_cancellation:${APPOINTMENT_ID}`,
    })

    const paymentUpdate = db.updates.find((u) => u.table === 'appointment_payments')
    expect(paymentUpdate?.payload).toMatchObject({
      status: 'refunded',
      refunded_amount_cents: GROSS_CENTS,
    })
  })

  it('(d) a retried cancellation reuses the same restitution ref (no double credit)', async () => {
    const db = createDbMock({ payment: fullWalletPayment() })

    await restituteWalletOnAppointmentCancellation(db.client, {
      appointmentId: APPOINTMENT_ID,
      patientId: PATIENT_ID,
      startTime: inWindowStart,
    })
    await restituteWalletOnAppointmentCancellation(db.client, {
      appointmentId: APPOINTMENT_ID,
      patientId: PATIENT_ID,
      startTime: inWindowStart,
    })

    const refs = db.rpcCalls
      .filter((c) => c.fn === 'grant_patient_wallet_credit')
      .map((c) => c.args.p_idempotency_key)
    expect(refs).toHaveLength(2)
    expect(refs[0]).toBe(refs[1])
    expect(refs[0]).toBe(`wallet_refund:appointment_cancellation:${APPOINTMENT_ID}`)
  })

  it('full-wallet payment outside the free window is not auto-restored', async () => {
    const db = createDbMock({ payment: fullWalletPayment() })

    const result = await restituteWalletOnAppointmentCancellation(db.client, {
      appointmentId: APPOINTMENT_ID,
      patientId: PATIENT_ID,
      startTime: outsideWindowStart,
    })

    expect(result.status).toBe('outside_free_window')
    expect(result.restoredCents).toBe(0)
    expect(db.rpcCalls.filter((c) => c.fn === 'grant_patient_wallet_credit')).toHaveLength(0)
    expect(db.updates).toHaveLength(0)
  })

  it('(c) mixed payment still pending releases the locked wallet leg and cancels the payment', async () => {
    const db = createDbMock({
      payment: fullWalletPayment({
        status: 'pending',
        provider: 'mercadopago',
        provider_payment_id: 'pref_mixed',
        wallet_credit_cents: 200000,
        external_amount_cents: 400000,
        wallet_reservation_id: RESERVATION_ID,
      }),
      reservation: { id: RESERVATION_ID, status: 'reserved', wallet_amount_cents: 200000 },
    })

    const result = await restituteWalletOnAppointmentCancellation(db.client, {
      appointmentId: APPOINTMENT_ID,
      patientId: PATIENT_ID,
      startTime: inWindowStart,
    })

    expect(result.status).toBe('restored')
    expect(result.restoredCents).toBe(200000)
    expect(result.via).toBe('reservation_release')
    expect(result.paymentCancelled).toBe(true)
    expect(
      db.rpcCalls.filter((c) => c.fn === 'release_patient_wallet_reservation'),
    ).toHaveLength(1)
  })

  it('(c) mixed approved payment inside the free window refunds the exact wallet leg', async () => {
    const db = createDbMock({
      payment: fullWalletPayment({
        status: 'approved',
        provider: 'mercadopago',
        provider_payment_id: 'mp_mixed_1',
        wallet_credit_cents: 200000,
        external_amount_cents: 400000,
        wallet_reservation_id: RESERVATION_ID,
      }),
      reservation: { id: RESERVATION_ID, status: 'committed', wallet_amount_cents: 200000 },
    })

    const result = await restituteWalletOnAppointmentCancellation(db.client, {
      appointmentId: APPOINTMENT_ID,
      patientId: PATIENT_ID,
      startTime: inWindowStart,
    })

    expect(result.status).toBe('restored')
    expect(result.restoredCents).toBe(200000)
    expect(result.via).toBe('reservation_refund')
    const refundCalls = db.rpcCalls.filter(
      (c) => c.fn === 'refund_patient_wallet_reservation',
    )
    expect(refundCalls).toHaveLength(1)
    expect(refundCalls[0]?.args).toMatchObject({
      p_reservation_id: RESERVATION_ID,
      p_reason: 'appointment_cancelled_by_patient',
    })
  })

  it('mixed approved payment outside the free window does not refund the wallet leg', async () => {
    const db = createDbMock({
      payment: fullWalletPayment({
        status: 'approved',
        provider: 'mercadopago',
        wallet_credit_cents: 200000,
        external_amount_cents: 400000,
        wallet_reservation_id: RESERVATION_ID,
      }),
      reservation: { id: RESERVATION_ID, status: 'committed', wallet_amount_cents: 200000 },
    })

    const result = await restituteWalletOnAppointmentCancellation(db.client, {
      appointmentId: APPOINTMENT_ID,
      patientId: PATIENT_ID,
      startTime: outsideWindowStart,
    })

    expect(result.status).toBe('outside_free_window')
    expect(db.rpcCalls).toHaveLength(0)
  })

  it('fails closed when the payment belongs to another patient', async () => {
    const db = createDbMock({
      payment: fullWalletPayment({ patient_id: '99999999-9999-4999-8999-999999999999' }),
    })

    await expect(
      restituteWalletOnAppointmentCancellation(db.client, {
        appointmentId: APPOINTMENT_ID,
        patientId: PATIENT_ID,
        startTime: inWindowStart,
      }),
    ).rejects.toThrow('appointment_payment_patient_mismatch')
  })

  it('returns not_applicable when there is no appointment payment row', async () => {
    const db = createDbMock({ payment: null })

    const result = await restituteWalletOnAppointmentCancellation(db.client, {
      appointmentId: APPOINTMENT_ID,
      patientId: PATIENT_ID,
      startTime: inWindowStart,
    })

    expect(result.status).toBe('not_applicable')
    expect(result.restoredCents).toBe(0)
    expect(db.rpcCalls).toHaveLength(0)
  })
})
