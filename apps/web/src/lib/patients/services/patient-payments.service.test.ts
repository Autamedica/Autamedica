import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  generatePatientPaymentReceiptPdf,
  getPatientPaymentReceipt,
  getPatientPaymentsOverview,
} from './patient-payments.service'

function makeQueryChain(result: { data: unknown; error: unknown }) {
  const chain: Record<string, unknown> = {
    then(resolve: (value: unknown) => void) {
      resolve(result)
    },
  }
  for (const method of ['select', 'eq', 'in', 'order', 'maybeSingle']) {
    chain[method] = vi.fn(() => chain)
  }
  return chain
}

describe('patient-payments.service — accredited status, fallback inference, ownership & PDF receipts', () => {
  it('shows Consulta acreditada with 2 credits and never exposes approved payments as pending_payment', async () => {
    const patientId = 'patient-ar-two-paid'
    const admin = {
      from: vi.fn((table: string) => {
        if (table === 'patient_consultation_credits') {
          return makeQueryChain({
            data: [
              {
                id: 'credit-1',
                patient_id: patientId,
                care_country: 'AR',
                currency: 'ARS',
                amount_minor: 3800000,
                source_domain: 'pharmacy_dispatch',
                source_payment_id: 'pay-1',
                source_request_id: 'disp-1',
                provider_payment_id: '13000001',
                status: 'available',
                reserved_dispatch_request_id: null,
                reserved_at: null,
                consumed_dispatch_request_id: null,
                consumed_appointment_id: null,
                consumed_at: null,
                created_at: '2026-12-11T15:00:00Z',
                updated_at: '2026-12-11T15:00:00Z',
              },
              {
                id: 'credit-2',
                patient_id: patientId,
                care_country: 'AR',
                currency: 'ARS',
                amount_minor: 3800000,
                source_domain: 'pharmacy_dispatch',
                source_payment_id: 'pay-2',
                source_request_id: 'disp-2',
                provider_payment_id: '13000002',
                status: 'available',
                reserved_dispatch_request_id: null,
                reserved_at: null,
                consumed_dispatch_request_id: null,
                consumed_appointment_id: null,
                consumed_at: null,
                created_at: '2026-12-11T15:05:00Z',
                updated_at: '2026-12-11T15:05:00Z',
              },
            ],
            error: null,
          })
        }
        if (table === 'appointment_payments') {
          return makeQueryChain({ data: [], error: null })
        }
        if (table === 'pharmacy_dispatch_requests') {
          return makeQueryChain({
            data: [
              {
                id: 'disp-1',
                patient_id: patientId,
                care_country: 'AR',
                status: 'pending_payment',
                price_minor: 3800000,
                currency: 'ARS',
                payment_started_at: '2026-12-11T14:55:00Z',
                created_at: '2026-12-11T14:55:00Z',
              },
              {
                id: 'disp-2',
                patient_id: patientId,
                care_country: 'AR',
                status: 'expired',
                price_minor: 3800000,
                currency: 'ARS',
                payment_started_at: '2026-12-11T15:00:00Z',
                created_at: '2026-12-11T15:00:00Z',
              },
            ],
            error: null,
          })
        }
        if (table === 'pharmacy_dispatch_payments') {
          return makeQueryChain({
            data: [
              {
                id: 'pay-1',
                dispatch_request_id: 'disp-1',
                status: 'approved',
                provider: 'mercadopago',
                provider_payment_id: '13000001',
                amount_minor: 3800000,
                currency: 'ARS',
                paid_at: '2026-12-11T14:56:00Z',
                created_at: '2026-12-11T14:55:00Z',
              },
              {
                id: 'pay-2',
                dispatch_request_id: 'disp-2',
                status: 'approved',
                provider: 'mercadopago',
                provider_payment_id: '13000002',
                amount_minor: 3800000,
                currency: 'ARS',
                paid_at: '2026-12-11T15:01:00Z',
                created_at: '2026-12-11T15:00:00Z',
              },
            ],
            error: null,
          })
        }
        return makeQueryChain({ data: [], error: null })
      }),
    } as unknown as SupabaseClient

    const overview = await getPatientPaymentsOverview(admin, patientId, {
      nowMs: Date.parse('2026-12-24T10:00:00Z'),
    })

    expect(overview.summary.availableCount).toBe(2)
    expect(overview.summary.hasAccreditedConsultation).toBe(true)
    expect(overview.summary.accreditedStatusLabel).toBe('Consulta acreditada')
    expect(overview.payments).toHaveLength(2)
    for (const payment of overview.payments) {
      expect(payment.displayStatus).toBe('consulta_acreditada')
      expect(payment.consultationStatus).not.toBe('pending_payment')
      expect(payment.consultationStatus).not.toBe('payment_pending')
    }
  })

  it('infers credits cleanly when patient_consultation_credits table is not yet migrated', async () => {
    const patientId = 'patient-fallback-1'
    const admin = {
      from: vi.fn((table: string) => {
        if (table === 'patient_consultation_credits') {
          return makeQueryChain({
            data: null,
            error: { code: '42P01', message: 'relation "patient_consultation_credits" does not exist' },
          })
        }
        if (table === 'appointment_payments') {
          return makeQueryChain({
            data: [
              {
                id: 'ap-1',
                appointment_id: 'appt-1',
                patient_id: patientId,
                gross_amount: 3800000,
                currency: 'ARS',
                status: 'approved',
                provider: 'mercadopago',
                provider_payment_id: '9001',
                paid_at: '2026-12-10T10:00:00Z',
                created_at: '2026-12-10T09:55:00Z',
              },
            ],
            error: null,
          })
        }
        if (table === 'appointments') {
          return makeQueryChain({
            data: [{ id: 'appt-1', status: 'payment_pending', type: 'telemedicine', start_time: '2026-12-10T11:00:00Z' }],
            error: null,
          })
        }
        if (table === 'pharmacy_dispatch_requests') {
          return makeQueryChain({
            data: [
              {
                id: 'disp-old-1',
                patient_id: patientId,
                care_country: 'AR',
                status: 'pending_payment',
                price_minor: 3800000,
                currency: 'ARS',
                payment_started_at: '2026-12-11T10:00:00Z',
                created_at: '2026-12-11T10:00:00Z',
              },
            ],
            error: null,
          })
        }
        if (table === 'pharmacy_dispatch_payments') {
          return makeQueryChain({
            data: [
              {
                id: 'pp-old-1',
                dispatch_request_id: 'disp-old-1',
                status: 'approved',
                provider: 'mercadopago',
                provider_payment_id: '9002',
                amount_minor: 3800000,
                currency: 'ARS',
                paid_at: '2026-12-11T10:01:00Z',
                created_at: '2026-12-11T10:00:00Z',
              },
            ],
            error: null,
          })
        }
        return makeQueryChain({ data: [], error: null })
      }),
    } as unknown as SupabaseClient

    const overview = await getPatientPaymentsOverview(admin, patientId, {
      nowMs: Date.parse('2026-12-24T10:00:00Z'),
    })

    expect(overview.summary.tableAvailable).toBe(false)
    expect(overview.summary.inferredFromPayments).toBe(true)
    expect(overview.summary.availableCount).toBe(1)
    const apptPayment = overview.payments.find((p) => p.domain === 'appointment')
    expect(apptPayment?.consultationStatus).toBe('confirmed')
    expect(apptPayment?.displayStatus).toBe('pagado')
    const pharmPayment = overview.payments.find((p) => p.domain === 'pharmacy_dispatch')
    expect(pharmPayment?.displayStatus).toBe('consulta_acreditada')
  })

  it('enforces patient ownership isolation on receipt lookup and produces ES/PT PDF without phones or clinical notes', async () => {
    const admin = {
      from: vi.fn((table: string) => {
        if (table === 'patient_consultation_credits') return makeQueryChain({ data: [], error: null })
        if (table === 'appointment_payments') return makeQueryChain({ data: [], error: null })
        if (table === 'pharmacy_dispatch_requests') return makeQueryChain({ data: [], error: null })
        return makeQueryChain({ data: null, error: null })
      }),
    } as unknown as SupabaseClient

    const foreignReceipt = await getPatientPaymentReceipt(admin, {
      patientId: 'patient-a',
      userId: 'user-a',
      domain: 'pharmacy_dispatch',
      paymentId: '11111111-1111-4111-8111-111111111111',
      locale: 'es',
    })
    expect(foreignReceipt).toBeNull()

    const pdfEs = generatePatientPaymentReceiptPdf({
      payment: {
        id: '11111111-1111-4111-8111-111111111111',
        domain: 'pharmacy_dispatch',
        requestId: '22222222-2222-4222-8222-222222222222',
        amountMinor: 3800000,
        currency: 'ARS',
        careCountry: 'AR',
        provider: 'mercadopago',
        providerPaymentId: '13000001',
        paymentStatus: 'approved',
        consultationStatus: 'consulta_acreditada',
        displayStatus: 'consulta_acreditada',
        creditStatus: 'available',
        creditId: 'credit-1',
        paidAt: '2026-12-11T15:00:00Z',
        createdAt: '2026-12-11T14:59:00Z',
        receiptUrl: '/api/patients/payments/pharmacy_dispatch/11111111-1111-4111-8111-111111111111/receipt',
        receiptDownloadUrl: '/api/patients/payments/pharmacy_dispatch/11111111-1111-4111-8111-111111111111/receipt?download=1',
      },
      patientDisplayName: 'Paciente Sintetico',
      locale: 'es',
    })

    const pdfPt = generatePatientPaymentReceiptPdf({
      payment: {
        id: '33333333-3333-4333-8333-333333333333',
        domain: 'pharmacy_dispatch',
        requestId: '44444444-4444-4444-8444-444444444444',
        amountMinor: 7900,
        currency: 'BRL',
        careCountry: 'BR',
        provider: 'mercadopago',
        providerPaymentId: '13000002',
        paymentStatus: 'approved',
        consultationStatus: 'consulta_acreditada',
        displayStatus: 'consulta_acreditada',
        creditStatus: 'available',
        creditId: 'credit-2',
        paidAt: '2026-12-11T15:00:00Z',
        createdAt: '2026-12-11T14:59:00Z',
        receiptUrl: '/api/patients/payments/pharmacy_dispatch/33333333-3333-4333-8333-333333333333/receipt',
        receiptDownloadUrl: '/api/patients/payments/pharmacy_dispatch/33333333-3333-4333-8333-333333333333/receipt?download=1',
      },
      patientDisplayName: 'Paciente Sintetico BR',
      locale: 'pt',
    })

    const esText = new TextDecoder('latin1').decode(pdfEs.buffer)
    const ptText = new TextDecoder('latin1').decode(pdfPt.buffer)

    expect(esText.startsWith('%PDF-')).toBe(true)
    expect(ptText.startsWith('%PDF-')).toBe(true)
    expect(esText).toContain('Consulta acreditada')
    expect(ptText).toContain('Consulta acreditada')
    expect(esText).not.toContain('WhatsApp')
    expect(ptText).not.toContain('WhatsApp')
    expect(esText).not.toContain('Tel')
    expect(ptText).not.toContain('Tel')
  })
})
