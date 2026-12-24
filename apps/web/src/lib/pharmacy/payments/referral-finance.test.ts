import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  classifyVerifiedPharmacyPayment,
  reconcilePharmacyProviderPayment,
  resolveApprovedDispatchTargetStatus,
  GENERAL_PHARMACY_BR_PRICE_CENTS,
  JORDAN_REFERRAL_CENTS,
  JORDAN_DOCTOR_FEE_CENTS,
  JORDAN_PRE_COST_MARGIN_CENTS,
  type LocalPharmacyPayment,
  type VerifiedPharmacyProviderPayment,
} from './referral-finance'

const REQUEST = '11111111-1111-4111-8111-111111111111'
const local: LocalPharmacyPayment = {
  id: '22222222-2222-4222-8222-222222222222',
  dispatch_request_id: REQUEST,
  provider_payment_id: null,
  amount_minor: GENERAL_PHARMACY_BR_PRICE_CENTS,
  currency: 'BRL',
  provider: 'mercadopago',
  status: 'pending',
}
const approved: VerifiedPharmacyProviderPayment = {
  id: '123456789012',
  status: 'approved',
  transaction_amount: 79,
  currency_id: 'BRL',
  external_reference: `pharm:${REQUEST}`,
  date_approved: '2026-11-04T12:00:00Z',
  metadata: { payment_type: 'pharmacy_consultation', dispatch_id: REQUEST },
}

describe('Jordan commercial payment proof', () => {
  it('fixes the proposed accounting amount at R$10 and checkout at R$79', () => {
    expect(GENERAL_PHARMACY_BR_PRICE_CENTS).toBe(7900)
    expect(JORDAN_REFERRAL_CENTS).toBe(1000)
    expect(JORDAN_DOCTOR_FEE_CENTS).toBe(4000)
    expect(JORDAN_PRE_COST_MARGIN_CENTS).toBe(2900)
  })
  it('accepts only PSP-approved payments with a date and exact dispatch ID', () => {
    expect(classifyVerifiedPharmacyPayment(local, approved)).toBe('approved')
    expect(classifyVerifiedPharmacyPayment(local, { ...approved, date_approved: null })).toBeNull()
    expect(classifyVerifiedPharmacyPayment(local, { ...approved, status: 'pending' })).toBe('pending')
  })
  it('rejects wrong currency, amount, metadata, reference and provider ID', () => {
    expect(classifyVerifiedPharmacyPayment(local, { ...approved, currency_id: 'ARS' })).toBeNull()
    expect(classifyVerifiedPharmacyPayment(local, { ...approved, transaction_amount: 78 })).toBeNull()
    expect(classifyVerifiedPharmacyPayment(local, { ...approved, external_reference: 'pharm:someone-else' })).toBeNull()
    expect(classifyVerifiedPharmacyPayment(local, { ...approved, metadata: { payment_type: 'pharmacy_consultation', dispatch_id: 'another' } })).toBeNull()
    expect(classifyVerifiedPharmacyPayment({ ...local, provider_payment_id: 'different' }, approved)).toBeNull()
    expect(classifyVerifiedPharmacyPayment(local, { ...approved, id: 'fake-non-numeric-id' })).toBeNull()
  })
  it('accepts a verified Argentina checkout in ARS without applying the Brazil tariff', () => {
    const argentinaLocal = { ...local, amount_minor: 1500000, currency: 'ARS' }
    const argentinaPayment = { ...approved, transaction_amount: 15000, currency_id: 'ARS' }
    expect(classifyVerifiedPharmacyPayment(argentinaLocal, argentinaPayment)).toBe('approved')
    expect(classifyVerifiedPharmacyPayment(argentinaLocal, { ...argentinaPayment, currency_id: 'BRL' })).toBeNull()
    expect(classifyVerifiedPharmacyPayment(argentinaLocal, { ...argentinaPayment, transaction_amount: 79 })).toBeNull()
  })
  it('reconciles a late approved Mercado Pago event after a local failed checkout', async () => {
    let updatePayload: Record<string, unknown> | null = null
    let allowedStatuses: string[] = []
    type ReconcileQuery = {
      select: () => ReconcileQuery
      eq: (_column: string, _value: string) => ReconcileQuery
      maybeSingle: () => Promise<{ data: LocalPharmacyPayment; error: null }>
      update: (payload: Record<string, unknown>) => ReconcileQuery
      in: (_column: string, values: string[]) => Promise<{ error: null }>
    }
    const query = {} as ReconcileQuery
    query.select = () => query
    query.eq = () => query
    query.maybeSingle = async () => ({
      data: { ...local, status: 'failed' },
      error: null,
    })
    query.update = (payload: Record<string, unknown>) => {
      updatePayload = payload
      return query
    }
    query.in = async (_column: string, values: string[]) => {
      allowedStatuses = values
      return { error: null }
    }
    const admin = { from: () => query } as unknown as SupabaseClient

    const result = await reconcilePharmacyProviderPayment(admin, approved)

    expect(result.handled).toBe(true)
    expect(updatePayload).toEqual(expect.objectContaining({ status: 'approved' }))
    expect(allowedStatuses).toContain('failed')
  })
  it('keeps full refunds, partial refunds and chargebacks as distinct states', () => {
    expect(classifyVerifiedPharmacyPayment(local, { ...approved, status: 'refunded', transaction_amount_refunded: 79 })).toBe('refunded')
    expect(classifyVerifiedPharmacyPayment(local, { ...approved, transaction_amount_refunded: 10 })).toBe('partially_refunded')
    expect(classifyVerifiedPharmacyPayment(local, { ...approved, status_detail: 'partially_refunded' })).toBe('partially_refunded')
    expect(classifyVerifiedPharmacyPayment(local, { ...approved, status: 'charged_back' })).toBe('charged_back')
  })
  it('does not award pending, rejected or cancelled payments', () => {
    expect(classifyVerifiedPharmacyPayment(local, { ...approved, status: 'pending' })).toBe('pending')
    expect(classifyVerifiedPharmacyPayment(local, { ...approved, status: 'rejected' })).toBe('rejected')
    expect(classifyVerifiedPharmacyPayment(local, { ...approved, status: 'cancelled' })).toBe('cancelled')
    expect(classifyVerifiedPharmacyPayment(local, { ...approved, status: 'whatever' })).toBeNull()
  })

  it('resolves approved dispatch target status safely without reactivating expired historical requests', () => {
    const nowMs = Date.parse('2026-12-24T06:30:00Z')

    expect(
      resolveApprovedDispatchTargetStatus({
        requestStatus: 'pending_payment',
        paidAt: '2026-12-11T15:00:00Z',
        nowMs,
      }),
    ).toBe('expired')

    expect(
      resolveApprovedDispatchTargetStatus({
        requestStatus: 'pending_payment',
        paidAt: '2026-12-24T06:25:00Z',
        nowMs,
      }),
    ).toBe('searching')

    expect(
      resolveApprovedDispatchTargetStatus({
        requestStatus: 'expired',
        paidAt: '2026-12-11T15:00:00Z',
        nowMs,
      }),
    ).toBeNull()
    expect(
      resolveApprovedDispatchTargetStatus({
        requestStatus: 'completed',
        paidAt: '2026-12-10T15:00:00Z',
        nowMs,
      }),
    ).toBeNull()
  })

  it('reconciles two approved historical ARS payments stuck in pending_payment idempotently and grants 2 consultation credits without live matching', async () => {
    const patientId = '99999999-9999-4999-8999-999999999901'
    const req1 = '11111111-1111-4111-8111-111111111101'
    const req2 = '11111111-1111-4111-8111-111111111102'

    const paymentsByDispatch: Record<string, LocalPharmacyPayment & { paid_at: string | null }> = {
      [req1]: {
        id: '22222222-2222-4222-8222-222222222201',
        dispatch_request_id: req1,
        provider_payment_id: '880000001',
        amount_minor: 3800000,
        currency: 'ARS',
        provider: 'mercadopago',
        status: 'approved',
        paid_at: '2026-12-11T14:00:00Z',
      },
      [req2]: {
        id: '22222222-2222-4222-8222-222222222202',
        dispatch_request_id: req2,
        provider_payment_id: '880000002',
        amount_minor: 3800000,
        currency: 'ARS',
        provider: 'mercadopago',
        status: 'approved',
        paid_at: '2026-12-11T14:10:00Z',
      },
    }

    const requestStateById: Record<
      string,
      {
        id: string
        patient_id: string
        care_country: 'AR'
        status: string
        created_at: string
        payment_started_at: string
      }
    > = {
      [req1]: {
        id: req1,
        patient_id: patientId,
        care_country: 'AR',
        status: 'pending_payment',
        created_at: '2026-12-11T13:58:00Z',
        payment_started_at: '2026-12-11T13:59:00Z',
      },
      [req2]: {
        id: req2,
        patient_id: patientId,
        care_country: 'AR',
        status: 'pending_payment',
        created_at: '2026-12-11T14:08:00Z',
        payment_started_at: '2026-12-11T14:09:00Z',
      },
    }

    const dispatchUpdates: Array<{ id: string; status: string; code?: string }> = []
    const grantedCredits = new Set<string>()
    const creditRpcCalls: Array<Record<string, unknown>> = []

    const admin = {
      rpc: async (fn: string, args: Record<string, unknown>) => {
        if (fn === 'grant_consultation_credit_for_unattended_payment') {
          creditRpcCalls.push(args)
          const key = `${String(args.p_source_domain)}:${String(args.p_source_payment_id)}`
          const isNew = !grantedCredits.has(key)
          grantedCredits.add(key)
          return {
            data: {
              success: true,
              granted: isNew,
              idempotent: !isNew,
              credit_id: `credit-${grantedCredits.size}`,
              available_credits_count: grantedCredits.size,
            },
            error: null,
          }
        }
        return { data: null, error: null }
      },
      from: (table: string) => {
        const filters: Record<string, string> = {}
        let pendingUpdate: Record<string, unknown> | null = null

        const builder = {
          select: () => builder,
          eq: (col: string, val: string) => {
            filters[col] = val
            return builder
          },
          update: (payload: Record<string, unknown>) => {
            pendingUpdate = payload
            return builder
          },
          in: async () => ({ error: null }),
          maybeSingle: async () => {
            if (table === 'pharmacy_dispatch_payments') {
              return { data: paymentsByDispatch[filters.dispatch_request_id] ?? null, error: null }
            }
            if (table === 'pharmacy_dispatch_requests') {
              return { data: requestStateById[filters.id] ?? null, error: null }
            }
            return { data: null, error: null }
          },
          then: (resolve: (value: { error: null }) => unknown) => {
            if (table === 'pharmacy_dispatch_requests' && pendingUpdate) {
              const target = requestStateById[filters.id]
              if (target && (!filters.status || target.status === filters.status)) {
                target.status = String(pendingUpdate.status)
                const activation = pendingUpdate.dispatch_activation_result as
                  | { code?: string }
                  | undefined
                dispatchUpdates.push({
                  id: target.id,
                  status: target.status,
                  code: activation?.code,
                })
              }
            }
            return Promise.resolve({ error: null }).then(resolve)
          },
        }
        return builder
      },
    } as unknown as SupabaseClient

    const mpPayment1: VerifiedPharmacyProviderPayment = {
      id: '880000001',
      status: 'approved',
      transaction_amount: 38000,
      currency_id: 'ARS',
      external_reference: `pharm:${req1}`,
      date_approved: '2026-12-11T14:00:00Z',
      metadata: { payment_type: 'pharmacy_consultation', dispatch_id: req1 },
    }
    const mpPayment2: VerifiedPharmacyProviderPayment = {
      id: '880000002',
      status: 'approved',
      transaction_amount: 38000,
      currency_id: 'ARS',
      external_reference: `pharm:${req2}`,
      date_approved: '2026-12-11T14:10:00Z',
      metadata: { payment_type: 'pharmacy_consultation', dispatch_id: req2 },
    }

    const r1 = await reconcilePharmacyProviderPayment(admin, mpPayment1)
    const r2 = await reconcilePharmacyProviderPayment(admin, mpPayment2)
    // Idempotent replay after reconciliation must not mutate or mint a 3rd credit
    const r1Replay = await reconcilePharmacyProviderPayment(admin, mpPayment1)

    expect(r1).toEqual({ handled: true })
    expect(r2).toEqual({ handled: true })
    expect(r1Replay).toEqual({ handled: true })
    expect(requestStateById[req1].status).toBe('expired')
    expect(requestStateById[req2].status).toBe('expired')
    expect(grantedCredits.size).toBe(2)
    expect(creditRpcCalls).toHaveLength(2)
    expect(dispatchUpdates).toEqual([
      {
        id: req1,
        status: 'expired',
        code: 'HISTORICAL_PAID_DISPATCH_EXPIRED_CREDITED',
      },
      {
        id: req2,
        status: 'expired',
        code: 'HISTORICAL_PAID_DISPATCH_EXPIRED_CREDITED',
      },
    ])
  })
})
