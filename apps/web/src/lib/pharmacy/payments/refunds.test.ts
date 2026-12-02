import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { resetRuntimeEnvCache } from '@/lib/runtime-env'
import {
  assertPharmacyDispatchRefundCountrySupported,
  isPharmacyDispatchRefundEligible,
  refundPharmacyDispatchPayment,
} from './refunds'

const TEST_BROKER_SECRET = 'fedcba9876543210'.repeat(4)

const cancelledUnassigned = {
  status: 'cancelled',
  assigned_doctor_id: null,
  call_id: null,
  call_started_at: null,
}

afterEach(() => {
  vi.unstubAllGlobals()
  resetRuntimeEnvCache()
})

describe('pharmacy dispatch refund country governance', () => {
  it('supports both Brazil (MLB/BRL) and Argentina (MLA/ARS via broker)', () => {
    expect(() => assertPharmacyDispatchRefundCountrySupported('BR')).not.toThrow()
    expect(() => assertPharmacyDispatchRefundCountrySupported('AR')).not.toThrow()
  })

  it('rejects countries outside the supported payment rails', () => {
    expect(() => assertPharmacyDispatchRefundCountrySupported('UY'))
      .toThrow('pharmacy_refund_country_unsupported')
  })
})

describe('pharmacy dispatch refund eligibility', () => {
  it('allows only cancelled/expired requests that never had an assignment or call', () => {
    expect(isPharmacyDispatchRefundEligible(cancelledUnassigned)).toBe(true)
    expect(isPharmacyDispatchRefundEligible({ ...cancelledUnassigned, status: 'expired' })).toBe(true)
  })

  it('rejects requests outside the terminal pre-assignment cancellation states', () => {
    for (const status of ['searching', 'matched', 'in_call', 'completed', 'rejected']) {
      expect(isPharmacyDispatchRefundEligible({ ...cancelledUnassigned, status })).toBe(false)
    }
  })

  it('rejects cancellation after a doctor assignment even if the call has not started', () => {
    expect(isPharmacyDispatchRefundEligible({
      ...cancelledUnassigned,
      assigned_doctor_id: '11111111-1111-4111-8111-111111111111',
    })).toBe(false)
  })

  it('rejects cancellation after a call was created or started', () => {
    expect(isPharmacyDispatchRefundEligible({ ...cancelledUnassigned, call_id: 'call-123' })).toBe(false)
    expect(isPharmacyDispatchRefundEligible({
      ...cancelledUnassigned,
      call_started_at: '2026-11-29T12:00:00.000Z',
    })).toBe(false)
  })
})

describe('Argentina MLA broker refund orchestration', () => {
  const dispatchId = '22222222-2222-4222-8222-222222222222'
  const paymentId = '33333333-3333-4333-8333-333333333333'
  const refundId = '44444444-4444-4444-8444-444444444444'
  const attemptId = '55555555-5555-4555-8555-555555555555'
  const actorId = '66666666-6666-4666-8666-666666666666'

  function makeMockAdmin(localCurrency: 'ARS' | 'BRL' = 'ARS') {
    const paymentRow = {
      id: paymentId,
      dispatch_request_id: dispatchId,
      provider: 'mercadopago',
      provider_payment_id: '9876543210',
      amount_minor: 1500000,
      currency: localCurrency,
      status: 'approved',
      paid_at: '2026-12-01T12:00:00.000Z',
      provider_amount_refunded_minor: 0,
      provider_chargeback_minor: 0,
      provider_fee_minor: null,
    }
    let persistedRefund: Record<string, unknown> | null = null
    let persistedAttempt: Record<string, unknown> | null = null

    const admin = {
      from: (table: string) => {
        if (table === 'pharmacy_dispatch_requests') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: dispatchId,
                    care_country: 'AR',
                    status: 'cancelled',
                    assigned_doctor_id: null,
                    call_id: null,
                    call_started_at: null,
                  },
                  error: null,
                }),
              }),
            }),
          }
        }
        if (table === 'pharmacy_dispatch_payments') {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({ data: paymentRow, error: null }),
                }),
                maybeSingle: async () => ({ data: paymentRow, error: null }),
              }),
            }),
            update: (patch: Record<string, unknown>) => ({
              eq: () => ({
                eq: () => ({
                  in: async () => {
                    Object.assign(paymentRow, patch)
                    return { error: null }
                  },
                }),
              }),
            }),
          }
        }
        if (table === 'pharmacy_dispatch_refunds') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: persistedRefund, error: null }),
                single: async () => ({ data: persistedRefund, error: null }),
              }),
            }),
            insert: async (row: Record<string, unknown>) => {
              persistedRefund = { id: refundId, ...row }
              return { error: null }
            },
            update: (patch: Record<string, unknown>) => ({
              eq: async () => {
                if (persistedRefund) Object.assign(persistedRefund, patch)
                return { error: null }
              },
            }),
          }
        }
        if (table === 'pharmacy_dispatch_refund_attempts') {
          return {
            select: () => ({
              eq: () => ({
                order: () => ({
                  limit: () => ({
                    maybeSingle: async () => ({ data: persistedAttempt, error: null }),
                  }),
                }),
                eq: () => ({
                  single: async () => ({ data: persistedAttempt, error: null }),
                }),
              }),
            }),
            insert: async (row: Record<string, unknown>) => {
              persistedAttempt = { id: attemptId, ...row }
              return { error: null }
            },
            update: (patch: Record<string, unknown>) => ({
              eq: async () => {
                if (persistedAttempt) Object.assign(persistedAttempt, patch)
                return { error: null }
              },
            }),
          }
        }
        throw new Error(`unexpected table ${table}`)
      },
    }
    return admin as unknown as SupabaseClient
  }

  it('routes AR lookup, refund execution, and post-refund readback through signed argentina-broker', async () => {
    const brokerCalls: Array<{ url: string; action: string }> = []
    let readCount = 0

    vi.stubGlobal('fetch', vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input)
      const parsed = JSON.parse(String(init?.body ?? '{}')) as { action: string; amountMinor?: number; idempotencyKey?: string }
      brokerCalls.push({ url, action: parsed.action })

      if (parsed.action === 'get_payment') {
        readCount += 1
        const isAfterRefund = readCount > 1
        return new Response(JSON.stringify({
          success: true,
          data: {
            found: true,
            payment: {
              id: '9876543210',
              status: isAfterRefund ? 'refunded' : 'approved',
              status_detail: isAfterRefund ? 'refunded' : 'accredited',
              transaction_amount: 15000,
              transaction_amount_refunded: isAfterRefund ? 15000 : 0,
              currency_id: 'ARS',
              external_reference: `pharm:${dispatchId}`,
              date_approved: '2026-12-01T12:00:00.000Z',
              metadata: { payment_type: 'pharmacy_consultation', dispatch_id: dispatchId },
            },
          },
        }), { status: 200, headers: { 'Content-Type': 'application/json' } })
      }

      if (parsed.action === 'refund_payment') {
        expect(parsed.amountMinor).toBe(1500000)
        expect(parsed.idempotencyKey).toMatch(/^autamedica-pharm-refund-/)
        return new Response(JSON.stringify({
          success: true,
          data: { id: '777001', status: 'approved', status_detail: 'refunded', amount: 15000 },
        }), { status: 200, headers: { 'Content-Type': 'application/json' } })
      }

      throw new Error(`unexpected broker action ${parsed.action}`)
    }))

    const result = await refundPharmacyDispatchPayment(
      makeMockAdmin('ARS'),
      { GUEST_TOKEN_SECRET: TEST_BROKER_SECRET },
      {
        requestId: dispatchId,
        paymentId,
        actorId,
        reason: 'Paciente canceló antes de asignación médica AR',
      },
    )

    expect(result).toEqual({ status: 'approved', refundId: '777001' })
    expect(brokerCalls).toEqual([
      { url: 'https://empresa.autamedica.com/api/ops/mercadopago/argentina-broker', action: 'get_payment' },
      { url: 'https://empresa.autamedica.com/api/ops/mercadopago/argentina-broker', action: 'refund_payment' },
      { url: 'https://empresa.autamedica.com/api/ops/mercadopago/argentina-broker', action: 'get_payment' },
    ])
  })

  it('rejects cross-currency AR request with BRL payment before contacting any provider', async () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)

    await expect(refundPharmacyDispatchPayment(
      makeMockAdmin('BRL'),
      { GUEST_TOKEN_SECRET: TEST_BROKER_SECRET },
      {
        requestId: dispatchId,
        paymentId,
        actorId,
        reason: 'Prueba negativa de moneda cruzada AR/BRL',
      },
    )).rejects.toThrow('pharmacy_refund_currency_unsupported')

    expect(fetchSpy).not.toHaveBeenCalled()
  })
})
