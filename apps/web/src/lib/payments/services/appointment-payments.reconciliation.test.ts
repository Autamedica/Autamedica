import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/clinical-safety/services/care-episodes.service', () => ({
  careEpisodesService: {
    upsertForPaidAppointment: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('@/lib/payments/operational-switches', () => ({
  getOperationalPaymentSwitches: vi.fn().mockResolvedValue({ global_pix_mp_payments_enabled: true }),
}))

import { appointmentPaymentsService } from './appointment-payments.service'

const PATIENT_ID = '11111111-1111-4111-8111-111111111111'
const DOCTOR_ID = '22222222-2222-4222-8222-222222222222'
const APPOINTMENT_ID = '33333333-3333-4333-8333-333333333333'

describe('appointmentPaymentsService pending_payment reconciliation repair', () => {
  it('repairs an appointment stuck in payment_pending on idempotent replay of an approved payment', async () => {
    const updatedPayloads: Array<{ table: string; payload: Record<string, unknown> }> = []

    const client = {
      from: (table: string) => ({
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
                      consultation_fee: 3800000,
                      care_country: 'AR',
                      timezone: 'America/Argentina/Buenos_Aires',
                      payout_cbu: null,
                      payout_alias: null,
                    },
                  },
                  error: null,
                }
              }
              if (table === 'appointment_payments') {
                return {
                  data: {
                    id: 'pay-ar-approved-1',
                    status: 'approved',
                    checkout_url: null,
                    provider_preference_id: 'pref-ar-1',
                    gross_amount: 3800000,
                    currency: 'ARS',
                    patient_id: PATIENT_ID,
                    doctor_id: DOCTOR_ID,
                    provider_payment_id: '9001099',
                    refunded_amount_cents: 0,
                  },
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
      }),
    } as unknown as Parameters<
      typeof appointmentPaymentsService.reconcileVerifiedAppointmentPayment
    >[0]

    const repaired = await appointmentPaymentsService.reconcileVerifiedAppointmentPayment(
      client,
      {
        id: '9001099',
        status: 'approved',
        transaction_amount: 38000,
        currency_id: 'ARS',
        external_reference: `apt:${APPOINTMENT_ID}`,
        date_approved: '2026-12-11T15:00:00Z',
        metadata: { payment_type: 'appointment', appointment_id: APPOINTMENT_ID, currency: 'ARS' },
      },
      { expectedCurrency: 'ARS' },
    )

    expect(repaired).toEqual({
      handled: true,
      ignored: false,
      reason: 'repaired_appointment_pending_payment',
    })
    expect(updatedPayloads).toContainEqual({
      table: 'appointments',
      payload: expect.objectContaining({ status: 'confirmed' }),
    })
  })
})
