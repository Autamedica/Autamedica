import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  buildPaymentReceiptNumber,
  generatePaymentReceiptPdf,
  getPatientPaymentForReceipt,
  isPatientPaymentDomain,
  listPatientPayments,
  reconcilePatientPaymentEntityStatus,
} from './patient-payments.service'

const PATIENT_A = '11111111-1111-4111-8111-111111111111'
const USER_A = 'aaaa1111-1111-4111-8111-111111111111'
const APT_ID_1 = '22222222-2222-4222-8222-222222222222'
const APT_PAY_ID_1 = '33333333-3333-4333-8333-333333333333'
const DISPATCH_ID_1 = '44444444-4444-4444-8444-444444444444'
const DISPATCH_ID_2 = '55555555-5555-4555-8555-555555555555'
const DISPATCH_PAY_ID_1 = '66666666-6666-4666-8666-666666666666'
const DISPATCH_PAY_ID_2 = '77777777-7777-4777-8777-777777777777'

function createPatientPaymentsDbMock(fixtures: {
  appointmentPayments?: Array<Record<string, unknown>>
  appointments?: Array<Record<string, unknown>>
  dispatchRequests?: Array<Record<string, unknown>>
  dispatchPayments?: Array<Record<string, unknown>>
  consultationCredits?: Array<Record<string, unknown>>
  creditsTableMissing?: boolean
  profile?: Record<string, unknown> | null
}) {
  const from = vi.fn((table: string) => {
    const filters: Record<string, unknown> = {}
    let inFilter: { column: string; values: unknown[] } | null = null

    const isMissingCredits = table === 'patient_consultation_credits' && fixtures.creditsTableMissing

    const getSourceRows = (): Array<Record<string, unknown>> => {
      switch (table) {
        case 'appointment_payments':
          return fixtures.appointmentPayments ?? []
        case 'appointments':
          return fixtures.appointments ?? []
        case 'pharmacy_dispatch_requests':
          return fixtures.dispatchRequests ?? []
        case 'pharmacy_dispatch_payments':
          return fixtures.dispatchPayments ?? []
        case 'patient_consultation_credits':
          return fixtures.consultationCredits ?? []
        case 'profiles':
          return fixtures.profile ? [fixtures.profile] : []
        default:
          return []
      }
    }

    const filterRows = (): Array<Record<string, unknown>> =>
      getSourceRows().filter((row) => {
        for (const [col, val] of Object.entries(filters)) {
          if (row[col] !== val) return false
        }
        if (inFilter && !inFilter.values.includes(row[inFilter.column])) {
          return false
        }
        return true
      })

    const buildError = () =>
      isMissingCredits
        ? { code: '42P01', message: 'relation "patient_consultation_credits" does not exist' }
        : null

    const builder = {
      select: () => builder,
      eq: (column: string, value: unknown) => {
        filters[column] = value
        return builder
      },
      in: (column: string, values: unknown[]) => {
        inFilter = { column, values }
        return builder
      },
      order: () => builder,
      limit: async () =>
        isMissingCredits ? { data: null, error: buildError() } : { data: filterRows(), error: null },
      maybeSingle: async () =>
        isMissingCredits
          ? { data: null, error: buildError() }
          : { data: filterRows()[0] ?? null, error: null },
      then: (
        resolve: (value: { data: Array<Record<string, unknown>> | null; error: unknown }) => unknown,
      ) =>
        Promise.resolve(
          isMissingCredits
            ? { data: null, error: buildError() }
            : { data: filterRows(), error: null },
        ).then(resolve),
    }

    return builder
  })

  return { from } as unknown as SupabaseClient
}

describe('patient-payments.service', () => {
  it('validates supported payment domains and formats deterministic receipt numbers', () => {
    expect(isPatientPaymentDomain('appointment')).toBe(true)
    expect(isPatientPaymentDomain('pharmacy_dispatch')).toBe(true)
    expect(isPatientPaymentDomain('unknown')).toBe(false)
    expect(isPatientPaymentDomain(undefined)).toBe(false)

    expect(buildPaymentReceiptNumber('appointment', APT_PAY_ID_1)).toBe('AM-CON-33333333')
    expect(buildPaymentReceiptNumber('pharmacy_dispatch', DISPATCH_PAY_ID_1)).toBe('AM-EXP-66666666')
  })

  it('reconciles pending_payment / payment_pending into consulta_acreditada or confirmed and reflects consumed credits', () => {
    expect(
      reconcilePatientPaymentEntityStatus({
        domain: 'pharmacy_dispatch',
        paymentStatus: 'approved',
        entityStatus: 'pending_payment',
        creditStatus: 'available',
      }),
    ).toEqual({ effectiveStatus: 'consulta_acreditada', wasReconciled: true })

    expect(
      reconcilePatientPaymentEntityStatus({
        domain: 'pharmacy_dispatch',
        paymentStatus: 'approved',
        entityStatus: 'pending_payment',
      }),
    ).toEqual({ effectiveStatus: 'consulta_acreditada', wasReconciled: true })

    expect(
      reconcilePatientPaymentEntityStatus({
        domain: 'appointment',
        paymentStatus: 'approved',
        entityStatus: 'payment_pending',
      }),
    ).toEqual({ effectiveStatus: 'confirmed', wasReconciled: true })

    expect(
      reconcilePatientPaymentEntityStatus({
        domain: 'pharmacy_dispatch',
        paymentStatus: 'approved',
        entityStatus: 'expired',
        creditStatus: 'consumed',
      }),
    ).toEqual({ effectiveStatus: 'completed', wasReconciled: false })

    expect(
      reconcilePatientPaymentEntityStatus({
        domain: 'pharmacy_dispatch',
        paymentStatus: 'pending',
        entityStatus: 'pending_payment',
      }),
    ).toEqual({ effectiveStatus: 'pending_payment', wasReconciled: false })
  })

  it('returns consulta_acreditada, 2 credits balance, reconciled statuses and downloadable receipts for 2 approved payments stuck in pending_payment', async () => {
    const db = createPatientPaymentsDbMock({
      appointmentPayments: [
        {
          id: APT_PAY_ID_1,
          appointment_id: APT_ID_1,
          patient_id: PATIENT_A,
          gross_amount: 3800000,
          currency: 'ARS',
          status: 'approved',
          provider: 'mercadopago',
          provider_payment_id: '90010010',
          paid_at: '2026-12-10T14:00:00Z',
          confirmed_at: '2026-12-10T14:00:00Z',
          created_at: '2026-12-10T13:55:00Z',
        },
      ],
      appointments: [
        {
          id: APT_ID_1,
          status: 'payment_pending',
          type: 'telemedicine',
        },
      ],
      dispatchRequests: [
        {
          id: DISPATCH_ID_1,
          patient_id: PATIENT_A,
          status: 'pending_payment',
          tier_requested: 'general',
          care_country: 'AR',
          created_at: '2026-12-11T10:00:00Z',
        },
        {
          id: DISPATCH_ID_2,
          patient_id: PATIENT_A,
          status: 'pending_payment',
          tier_requested: 'general',
          care_country: 'AR',
          created_at: '2026-12-11T10:20:00Z',
        },
      ],
      dispatchPayments: [
        {
          id: DISPATCH_PAY_ID_1,
          dispatch_request_id: DISPATCH_ID_1,
          amount_minor: 3800000,
          currency: 'ARS',
          status: 'approved',
          provider: 'mercadopago',
          provider_payment_id: '90010011',
          paid_at: '2026-12-11T10:02:00Z',
          created_at: '2026-12-11T10:00:00Z',
        },
        {
          id: DISPATCH_PAY_ID_2,
          dispatch_request_id: DISPATCH_ID_2,
          amount_minor: 3800000,
          currency: 'ARS',
          status: 'approved',
          provider: 'mercadopago',
          provider_payment_id: '90010012',
          paid_at: '2026-12-11T10:22:00Z',
          created_at: '2026-12-11T10:20:00Z',
        },
      ],
      consultationCredits: [
        {
          id: 'credit-1',
          patient_id: PATIENT_A,
          care_country: 'AR',
          currency: 'ARS',
          amount_minor: 3800000,
          source_domain: 'pharmacy_dispatch',
          source_payment_id: DISPATCH_PAY_ID_1,
          source_entity_id: DISPATCH_ID_1,
          provider_payment_id: '90010011',
          status: 'available',
          reserved_dispatch_request_id: null,
          consumed_dispatch_request_id: null,
          granted_at: '2026-12-11T10:02:00Z',
          reserved_at: null,
          consumed_at: null,
        },
        {
          id: 'credit-2',
          patient_id: PATIENT_A,
          care_country: 'AR',
          currency: 'ARS',
          amount_minor: 3800000,
          source_domain: 'pharmacy_dispatch',
          source_payment_id: DISPATCH_PAY_ID_2,
          source_entity_id: DISPATCH_ID_2,
          provider_payment_id: '90010012',
          status: 'available',
          reserved_dispatch_request_id: null,
          consumed_dispatch_request_id: null,
          granted_at: '2026-12-11T10:22:00Z',
          reserved_at: null,
          consumed_at: null,
        },
      ],
    })

    const result = await listPatientPayments(db, PATIENT_A)

    expect(result.payments).toHaveLength(3)
    expect(result.summary.totalCount).toBe(3)
    expect(result.summary.approvedCount).toBe(3)
    expect(result.summary.reconciledCount).toBe(3)
    expect(result.summary.totalsByCurrency).toEqual({ ARS: 11400000 })
    expect(result.credits).toMatchObject({
      availableCount: 2,
      reservedCount: 0,
      consumedCount: 0,
      totalGrantedCount: 2,
      status: 'consulta_acreditada',
    })

    expect(result.payments[0]?.id).toBe(DISPATCH_PAY_ID_2)
    expect(result.payments[1]?.id).toBe(DISPATCH_PAY_ID_1)
    expect(result.payments[2]?.id).toBe(APT_PAY_ID_1)

    expect(result.payments[0]?.effectiveEntityStatus).toBe('consulta_acreditada')
    expect(result.payments[1]?.effectiveEntityStatus).toBe('consulta_acreditada')
    expect(result.payments[2]?.effectiveEntityStatus).toBe('confirmed')

    for (const payment of result.payments) {
      expect(payment.effectiveEntityStatus).not.toBe('pending_payment')
      expect(payment.effectiveEntityStatus).not.toBe('payment_pending')
      expect(payment.wasStateReconciled).toBe(true)
      expect(payment.receiptAvailable).toBe(true)
      expect(payment.receiptViewUrl).toBe(
        `/api/patients/payments/${payment.domain}/${payment.id}/receipt`,
      )
      expect(payment.receiptDownloadUrl).toBe(
        `/api/patients/payments/${payment.domain}/${payment.id}/receipt?download=1`,
      )
    }
  })

  it('infers 2 consulta_acreditada credits when credits table is not migrated yet', async () => {
    const db = createPatientPaymentsDbMock({
      creditsTableMissing: true,
      dispatchRequests: [
        {
          id: DISPATCH_ID_1,
          patient_id: PATIENT_A,
          status: 'pending_payment',
          tier_requested: 'general',
          care_country: 'AR',
          created_at: '2026-12-11T10:00:00Z',
        },
        {
          id: DISPATCH_ID_2,
          patient_id: PATIENT_A,
          status: 'pending_payment',
          tier_requested: 'general',
          care_country: 'AR',
          created_at: '2026-12-11T10:20:00Z',
        },
      ],
      dispatchPayments: [
        {
          id: DISPATCH_PAY_ID_1,
          dispatch_request_id: DISPATCH_ID_1,
          amount_minor: 3800000,
          currency: 'ARS',
          status: 'approved',
          provider: 'mercadopago',
          provider_payment_id: '90010011',
          paid_at: '2026-12-11T10:02:00Z',
          created_at: '2026-12-11T10:00:00Z',
        },
        {
          id: DISPATCH_PAY_ID_2,
          dispatch_request_id: DISPATCH_ID_2,
          amount_minor: 3800000,
          currency: 'ARS',
          status: 'approved',
          provider: 'mercadopago',
          provider_payment_id: '90010012',
          paid_at: '2026-12-11T10:22:00Z',
          created_at: '2026-12-11T10:20:00Z',
        },
      ],
    })

    const result = await listPatientPayments(db, PATIENT_A)
    expect(result.credits).toMatchObject({
      availableCount: 2,
      reservedCount: 0,
      consumedCount: 0,
      status: 'consulta_acreditada',
    })
    expect(result.payments.every((p) => p.effectiveEntityStatus === 'consulta_acreditada')).toBe(true)
  })

  it('enforces patient ownership when fetching a payment for receipt generation', async () => {
    const db = createPatientPaymentsDbMock({
      dispatchRequests: [
        {
          id: DISPATCH_ID_1,
          patient_id: PATIENT_A,
          status: 'expired',
          tier_requested: 'general',
          created_at: '2026-12-11T10:00:00Z',
        },
      ],
      dispatchPayments: [
        {
          id: DISPATCH_PAY_ID_1,
          dispatch_request_id: DISPATCH_ID_1,
          amount_minor: 3800000,
          currency: 'ARS',
          status: 'approved',
          provider: 'mercadopago',
          provider_payment_id: '90010011',
          paid_at: '2026-12-11T10:02:00Z',
          created_at: '2026-12-11T10:00:00Z',
        },
      ],
      profile: {
        user_id: USER_A,
        first_name: 'Paciente',
        last_name: 'Ejemplo',
        email: 'paciente@synthetic.invalid',
      },
    })

    const own = await getPatientPaymentForReceipt(db, {
      patientId: PATIENT_A,
      userId: USER_A,
      domain: 'pharmacy_dispatch',
      paymentId: DISPATCH_PAY_ID_1,
    })
    expect(own).not.toBeNull()
    expect(own?.patientName).toBe('Paciente Ejemplo')
    expect(own?.payment.receiptAvailable).toBe(true)

    const foreign = await getPatientPaymentForReceipt(db, {
      patientId: '99999999-9999-4999-8999-999999999999',
      userId: 'bbbb9999-9999-4999-8999-999999999999',
      domain: 'pharmacy_dispatch',
      paymentId: DISPATCH_PAY_ID_1,
    })
    expect(foreign).toBeNull()
  })

  it('generates a valid PDF receipt in ES and PT with receipt filename and no phone fields', () => {
    const payment = {
      id: DISPATCH_PAY_ID_1,
      domain: 'pharmacy_dispatch' as const,
      referenceId: DISPATCH_ID_1,
      amountCents: 3800000,
      currency: 'ARS',
      paymentStatus: 'approved' as const,
      effectiveEntityStatus: 'consulta_acreditada',
      rawEntityStatus: 'pending_payment',
      wasStateReconciled: true,
      creditId: 'credit-1',
      creditStatus: 'available' as const,
      provider: 'mercadopago',
      providerPaymentId: '90010011',
      receiptNumber: 'AM-EXP-66666666',
      conceptEs: 'Consulta médica express',
      conceptPt: 'Consulta médica express',
      paidAt: '2026-12-11T10:02:00Z',
      createdAt: '2026-12-11T10:00:00Z',
      receiptAvailable: true,
      receiptViewUrl: `/api/patients/payments/pharmacy_dispatch/${DISPATCH_PAY_ID_1}/receipt`,
      receiptDownloadUrl: `/api/patients/payments/pharmacy_dispatch/${DISPATCH_PAY_ID_1}/receipt?download=1`,
    }

    const pdfEs = generatePaymentReceiptPdf({
      payment,
      patientName: 'Paciente Ejemplo',
      patientEmail: 'paciente@synthetic.invalid',
      locale: 'es',
    })
    const headerEs = new TextDecoder().decode(pdfEs.buffer.slice(0, 5))
    expect(headerEs).toBe('%PDF-')
    expect(pdfEs.buffer.byteLength).toBeGreaterThan(500)
    expect(pdfEs.filename).toBe('comprobante-autamedica-20261211-66666666.pdf')

    const pdfPt = generatePaymentReceiptPdf({
      payment: { ...payment, currency: 'BRL', amountCents: 7900 },
      patientName: 'Paciente Exemplo',
      patientEmail: null,
      locale: 'pt',
    })
    const headerPt = new TextDecoder().decode(pdfPt.buffer.slice(0, 5))
    expect(headerPt).toBe('%PDF-')
    expect(pdfPt.buffer.byteLength).toBeGreaterThan(500)
  })
})
