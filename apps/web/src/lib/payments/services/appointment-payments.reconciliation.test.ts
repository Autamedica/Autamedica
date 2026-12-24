import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@autamedica/types'
import { appointmentPaymentsService } from './appointment-payments.service'

describe('appointmentPaymentsService — idempotent replay pending repair', () => {
  it('repairs appointments.status from payment_pending to confirmed on idempotent approved replay', async () => {
    const appointmentUpdates: Array<Record<string, unknown>> = []

    const supabase = {
      from: vi.fn((table: string) => {
        if (table === 'appointments') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: 'appt-stuck-1',
                    patient_id: 'pat-1',
                    doctor_id: 'doc-1',
                    start_time: '2026-12-24T12:00:00Z',
                    type: 'telemedicine',
                    status: 'payment_pending',
                    doctor: {
                      id: 'doc-1',
                      consultation_fee: 3800000,
                      care_country: 'AR',
                      timezone: 'America/Argentina/Buenos_Aires',
                      payout_cbu: null,
                      payout_alias: null,
                    },
                  },
                  error: null,
                }),
              }),
            }),
            update: (payload: Record<string, unknown>) => {
              appointmentUpdates.push(payload)
              return {
                eq: async () => ({ error: null }),
              }
            },
          }
        }
        if (table === 'appointment_payments') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: 'ap-approved-1',
                    status: 'approved',
                    gross_amount: 3800000,
                    currency: 'ARS',
                    patient_id: 'pat-1',
                    doctor_id: 'doc-1',
                    provider_payment_id: '991234567',
                    refunded_amount_cents: 0,
                  },
                  error: null,
                }),
              }),
            }),
          }
        }
        throw new Error(`Unexpected table ${table}`)
      }),
    } as unknown as SupabaseClient<Database>

    const result = await appointmentPaymentsService.reconcileVerifiedAppointmentPayment(
      supabase,
      {
        id: '991234567',
        status: 'approved',
        transaction_amount: 38000,
        currency_id: 'ARS',
        external_reference: 'apt:appt-stuck-1',
        date_approved: '2026-12-11T15:00:00Z',
        metadata: { payment_type: 'appointment', appointment_id: 'appt-stuck-1' },
      },
      { expectedCurrency: 'ARS' },
    )

    expect(result).toEqual({
      handled: true,
      ignored: false,
      reason: 'repaired_appointment_payment_pending',
    })
    expect(appointmentUpdates).toHaveLength(1)
    expect(appointmentUpdates[0]).toMatchObject({ status: 'confirmed' })
  })
})
