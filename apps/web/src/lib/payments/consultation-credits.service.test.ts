import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  buildConsultationCreditIdempotencyKey,
  consumeConsultationCreditOnCompletion,
  decideImmediateCareFunding,
  getAvailableConsultationCreditsCount,
  grantConsultationCreditForUnattendedPayment,
  loadPatientConsultationCredits,
  releaseConsultationCreditForDispatch,
  reserveConsultationCreditForDispatch,
  resolveDoctorQueueBillingState,
  summarizePatientConsultationCredits,
  type PatientConsultationCreditItem,
} from './consultation-credits.service'

const PATIENT_ID = '11111111-1111-4111-8111-111111111111'
const PAY_1 = '22222222-2222-4222-8222-222222222201'
const PAY_2 = '22222222-2222-4222-8222-222222222202'
const REQ_1 = '33333333-3333-4333-8333-333333333301'
const REQ_2 = '33333333-3333-4333-8333-333333333302'
const DISPATCH_LIVE_1 = '44444444-4444-4444-8444-444444444401'
const DISPATCH_LIVE_2 = '44444444-4444-4444-8444-444444444402'

/**
 * In-memory stateful Supabase mock modelling UNIQUE (source_domain, source_payment_id)
 * and atomic reserve -> consume / release transitions (2 credits -> 1 -> 0).
 */
function createStatefulCreditsDbMock() {
  const rows: Array<{
    id: string
    patient_id: string
    care_country: 'AR' | 'BR'
    currency: 'ARS' | 'BRL'
    amount_minor: number
    source_domain: 'pharmacy_dispatch' | 'appointment'
    source_payment_id: string
    source_entity_id: string
    provider_payment_id: string | null
    idempotency_key: string
    status: 'available' | 'reserved' | 'consumed' | 'revoked'
    reserved_dispatch_request_id: string | null
    consumed_dispatch_request_id: string | null
    granted_at: string
    reserved_at: string | null
    consumed_at: string | null
  }> = []

  const availableCount = (patientId: string, careCountry?: 'AR' | 'BR') =>
    rows.filter(
      (r) =>
        r.patient_id === patientId &&
        r.status === 'available' &&
        (!careCountry || r.care_country === careCountry),
    ).length

  const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => {
    if (fn === 'grant_consultation_credit_for_unattended_payment') {
      const sourceDomain = args.p_source_domain as 'pharmacy_dispatch' | 'appointment'
      const sourcePaymentId = String(args.p_source_payment_id)
      const existing = rows.find(
        (r) => r.source_domain === sourceDomain && r.source_payment_id === sourcePaymentId,
      )
      if (existing) {
        return {
          data: {
            success: true,
            granted: false,
            idempotent: true,
            credit_id: existing.id,
            available_credits_count: availableCount(String(args.p_patient_id)),
          },
          error: null,
        }
      }
      const created = {
        id: `credit-${rows.length + 1}`,
        patient_id: String(args.p_patient_id),
        care_country: args.p_care_country as 'AR' | 'BR',
        currency: args.p_currency as 'ARS' | 'BRL',
        amount_minor: Number(args.p_amount_minor),
        source_domain: sourceDomain,
        source_payment_id: sourcePaymentId,
        source_entity_id: String(args.p_source_entity_id),
        provider_payment_id:
          typeof args.p_provider_payment_id === 'string' ? args.p_provider_payment_id : null,
        idempotency_key: buildConsultationCreditIdempotencyKey(sourceDomain, sourcePaymentId),
        status: 'available' as const,
        reserved_dispatch_request_id: null,
        consumed_dispatch_request_id: null,
        granted_at: `2026-12-11T10:0${rows.length}:00Z`,
        reserved_at: null,
        consumed_at: null,
      }
      rows.push(created)
      return {
        data: {
          success: true,
          granted: true,
          idempotent: false,
          credit_id: created.id,
          available_credits_count: availableCount(created.patient_id),
        },
        error: null,
      }
    }

    if (fn === 'reserve_patient_consultation_credit') {
      const patientId = String(args.p_patient_id)
      const careCountry = args.p_care_country as 'AR' | 'BR'
      const dispatchId = String(args.p_dispatch_request_id)
      const existing = rows.find(
        (r) =>
          (r.reserved_dispatch_request_id === dispatchId && r.status === 'reserved') ||
          (r.consumed_dispatch_request_id === dispatchId && r.status === 'consumed'),
      )
      if (existing) {
        return {
          data: {
            reserved: true,
            idempotent: true,
            credit_id: existing.id,
            status: existing.status,
            remaining_available_credits: availableCount(patientId, careCountry),
          },
          error: null,
        }
      }
      const next = rows.find(
        (r) =>
          r.patient_id === patientId && r.care_country === careCountry && r.status === 'available',
      )
      if (!next) {
        return {
          data: {
            reserved: false,
            idempotent: false,
            credit_id: null,
            remaining_available_credits: 0,
          },
          error: null,
        }
      }
      next.status = 'reserved'
      next.reserved_dispatch_request_id = dispatchId
      next.reserved_at = '2026-12-24T07:00:00Z'
      return {
        data: {
          reserved: true,
          idempotent: false,
          credit_id: next.id,
          status: next.status,
          remaining_available_credits: availableCount(patientId, careCountry),
        },
        error: null,
      }
    }

    if (fn === 'consume_patient_consultation_credit') {
      const dispatchId = String(args.p_dispatch_request_id)
      const alreadyConsumed = rows.find(
        (r) => r.consumed_dispatch_request_id === dispatchId && r.status === 'consumed',
      )
      if (alreadyConsumed) {
        return {
          data: {
            success: true,
            consumed: true,
            idempotent: true,
            credit_id: alreadyConsumed.id,
            remaining_available_credits: availableCount(
              alreadyConsumed.patient_id,
              alreadyConsumed.care_country,
            ),
          },
          error: null,
        }
      }
      const reserved = rows.find(
        (r) => r.reserved_dispatch_request_id === dispatchId && r.status === 'reserved',
      )
      if (!reserved) {
        return {
          data: {
            success: true,
            consumed: false,
            idempotent: true,
            credit_id: null,
            remaining_available_credits: null,
          },
          error: null,
        }
      }
      reserved.status = 'consumed'
      reserved.consumed_dispatch_request_id = dispatchId
      reserved.consumed_at = '2026-12-24T07:15:00Z'
      return {
        data: {
          success: true,
          consumed: true,
          idempotent: false,
          credit_id: reserved.id,
          remaining_available_credits: availableCount(reserved.patient_id, reserved.care_country),
        },
        error: null,
      }
    }

    if (fn === 'release_patient_consultation_credit') {
      const dispatchId = String(args.p_dispatch_request_id)
      const reserved = rows.find(
        (r) => r.reserved_dispatch_request_id === dispatchId && r.status === 'reserved',
      )
      if (!reserved) {
        return { data: { success: true, released: false, credit_id: null }, error: null }
      }
      reserved.status = 'available'
      reserved.reserved_dispatch_request_id = null
      reserved.reserved_at = null
      return {
        data: {
          success: true,
          released: true,
          credit_id: reserved.id,
          available_credits_count: availableCount(reserved.patient_id, reserved.care_country),
        },
        error: null,
      }
    }

    return { data: null, error: null }
  })

  const from = vi.fn(() => {
    const filters: Record<string, unknown> = {}
    const filterRows = () =>
      rows.filter((r) =>
        Object.entries(filters).every(([k, v]) => r[k as keyof typeof r] === v),
      )

    const builder = {
      select: () => builder,
      eq: (col: string, val: unknown) => {
        filters[col] = val
        return builder
      },
      order: () => builder,
      limit: async () => ({ data: filterRows(), error: null }),
      then: (resolve: (value: { data: typeof rows; error: null }) => unknown) =>
        Promise.resolve({ data: filterRows(), error: null }).then(resolve),
    }
    return builder
  })

  return { client: { rpc, from } as unknown as SupabaseClient, rows, rpc }
}

describe('consultation-credits.service', () => {
  it('generates deterministic idempotency keys per source domain and payment ID', () => {
    expect(buildConsultationCreditIdempotencyKey('pharmacy_dispatch', PAY_1)).toBe(
      `consultation_credit:pharmacy_dispatch:${PAY_1}`,
    )
    expect(buildConsultationCreditIdempotencyKey('appointment', PAY_2)).toBe(
      `consultation_credit:appointment:${PAY_2}`,
    )
  })

  it('grants 2 credits for 2 approved unattended payments without duplicating on replay', async () => {
    const db = createStatefulCreditsDbMock()

    const g1 = await grantConsultationCreditForUnattendedPayment(db.client, {
      patientId: PATIENT_ID,
      careCountry: 'AR',
      currency: 'ARS',
      amountMinor: 3800000,
      sourceDomain: 'pharmacy_dispatch',
      sourcePaymentId: PAY_1,
      sourceEntityId: REQ_1,
      providerPaymentId: '880000001',
    })
    const g2 = await grantConsultationCreditForUnattendedPayment(db.client, {
      patientId: PATIENT_ID,
      careCountry: 'AR',
      currency: 'ARS',
      amountMinor: 3800000,
      sourceDomain: 'pharmacy_dispatch',
      sourcePaymentId: PAY_2,
      sourceEntityId: REQ_2,
      providerPaymentId: '880000002',
    })
    const g1Replay = await grantConsultationCreditForUnattendedPayment(db.client, {
      patientId: PATIENT_ID,
      careCountry: 'AR',
      currency: 'ARS',
      amountMinor: 3800000,
      sourceDomain: 'pharmacy_dispatch',
      sourcePaymentId: PAY_1,
      sourceEntityId: REQ_1,
      providerPaymentId: '880000001',
    })

    expect(g1).toMatchObject({ success: true, granted: true, idempotent: false, availableCreditsCount: 1 })
    expect(g2).toMatchObject({ success: true, granted: true, idempotent: false, availableCreditsCount: 2 })
    expect(g1Replay).toMatchObject({
      success: true,
      granted: false,
      idempotent: true,
      creditId: g1.creditId,
      availableCreditsCount: 2,
    })
    expect(db.rows).toHaveLength(2)
  })

  it('routes directly to searching when credit > 0 and back to pending_payment when balance is 0', () => {
    expect(
      decideImmediateCareFunding({ requirePaymentBeforeDispatch: true, availableCreditsCount: 2 }),
    ).toEqual({
      mode: 'consultation_credit',
      initialRequestStatus: 'searching',
      requiresPayment: false,
    })

    expect(
      decideImmediateCareFunding({ requirePaymentBeforeDispatch: true, availableCreditsCount: 1 }),
    ).toEqual({
      mode: 'consultation_credit',
      initialRequestStatus: 'searching',
      requiresPayment: false,
    })

    expect(
      decideImmediateCareFunding({ requirePaymentBeforeDispatch: true, availableCreditsCount: 0 }),
    ).toEqual({
      mode: 'direct_payment',
      initialRequestStatus: 'pending_payment',
      requiresPayment: true,
    })

    expect(
      decideImmediateCareFunding({ requirePaymentBeforeDispatch: false, availableCreditsCount: 0 }),
    ).toEqual({
      mode: 'direct_free',
      initialRequestStatus: 'searching',
      requiresPayment: false,
    })
  })

  it('runs the full lifecycle: 2 credits -> reserve/release -> consume #1 -> consume #2 -> zero returns to payment', async () => {
    const db = createStatefulCreditsDbMock()

    await grantConsultationCreditForUnattendedPayment(db.client, {
      patientId: PATIENT_ID,
      careCountry: 'AR',
      currency: 'ARS',
      amountMinor: 3800000,
      sourceDomain: 'pharmacy_dispatch',
      sourcePaymentId: PAY_1,
      sourceEntityId: REQ_1,
    })
    await grantConsultationCreditForUnattendedPayment(db.client, {
      patientId: PATIENT_ID,
      careCountry: 'AR',
      currency: 'ARS',
      amountMinor: 3800000,
      sourceDomain: 'pharmacy_dispatch',
      sourcePaymentId: PAY_2,
      sourceEntityId: REQ_2,
    })

    expect(await getAvailableConsultationCreditsCount(db.client, PATIENT_ID, 'AR')).toBe(2)

    // First consultation reserved, then failed connection releases credit intact.
    const r1 = await reserveConsultationCreditForDispatch(db.client, {
      patientId: PATIENT_ID,
      careCountry: 'AR',
      dispatchRequestId: DISPATCH_LIVE_1,
    })
    expect(r1).toMatchObject({ reserved: true, idempotent: false, remainingCreditsCount: 1 })

    // Idempotent reserve replay must not reserve the second credit.
    const r1Replay = await reserveConsultationCreditForDispatch(db.client, {
      patientId: PATIENT_ID,
      careCountry: 'AR',
      dispatchRequestId: DISPATCH_LIVE_1,
    })
    expect(r1Replay).toMatchObject({
      reserved: true,
      idempotent: true,
      creditId: r1.creditId,
      remainingCreditsCount: 1,
    })

    const released = await releaseConsultationCreditForDispatch(db.client, DISPATCH_LIVE_1)
    expect(released).toMatchObject({
      success: true,
      released: true,
      creditId: r1.creditId,
      availableCreditsCount: 2,
    })

    // Re-reserve and complete consultation #1 (consumes 1 credit idempotently).
    const r1Again = await reserveConsultationCreditForDispatch(db.client, {
      patientId: PATIENT_ID,
      careCountry: 'AR',
      dispatchRequestId: DISPATCH_LIVE_1,
    })
    expect(r1Again).toMatchObject({ reserved: true, remainingCreditsCount: 1 })

    const c1 = await consumeConsultationCreditOnCompletion(db.client, DISPATCH_LIVE_1)
    expect(c1).toMatchObject({
      success: true,
      consumed: true,
      idempotent: false,
      remainingCreditsCount: 1,
    })

    const c1Replay = await consumeConsultationCreditOnCompletion(db.client, DISPATCH_LIVE_1)
    expect(c1Replay).toMatchObject({
      success: true,
      consumed: true,
      idempotent: true,
      creditId: c1.creditId,
      remainingCreditsCount: 1,
    })

    // Second consultation consumes the final credit -> remaining balance 0.
    const r2 = await reserveConsultationCreditForDispatch(db.client, {
      patientId: PATIENT_ID,
      careCountry: 'AR',
      dispatchRequestId: DISPATCH_LIVE_2,
    })
    expect(r2).toMatchObject({ reserved: true, remainingCreditsCount: 0 })

    const c2 = await consumeConsultationCreditOnCompletion(db.client, DISPATCH_LIVE_2)
    expect(c2).toMatchObject({
      success: true,
      consumed: true,
      idempotent: false,
      remainingCreditsCount: 0,
    })

    // Third attempt with 0 credits cannot reserve and must fall back to direct_payment.
    const remaining = await getAvailableConsultationCreditsCount(db.client, PATIENT_ID, 'AR')
    expect(remaining).toBe(0)
    expect(
      decideImmediateCareFunding({
        requirePaymentBeforeDispatch: true,
        availableCreditsCount: remaining,
      }),
    ).toEqual({
      mode: 'direct_payment',
      initialRequestStatus: 'pending_payment',
      requiresPayment: true,
    })

    const loaded = await loadPatientConsultationCredits(db.client, PATIENT_ID)
    expect(loaded.source).toBe('database')
    expect(loaded.summary).toMatchObject({
      availableCount: 0,
      reservedCount: 0,
      consumedCount: 2,
      totalGrantedCount: 2,
      status: 'sin_creditos',
    })
  })

  it('distinguishes consulta_acreditada from pagado and pago_pendiente for doctors', () => {
    expect(
      resolveDoctorQueueBillingState({
        paymentFundingSource: 'consultation_credit',
        creditId: 'credit-1',
        availableCreditsCount: 1,
        reservedCreditsCount: 1,
        requestStatus: 'searching',
      }),
    ).toMatchObject({
      billingStatus: 'consulta_acreditada',
      fundedByCredit: true,
      availableCreditsCount: 1,
      reservedCreditsCount: 1,
      labelEs: 'Consulta acreditada',
      labelPt: 'Consulta creditada',
    })

    expect(
      resolveDoctorQueueBillingState({
        paymentFundingSource: 'direct_payment',
        paymentStatus: 'approved',
        requestStatus: 'searching',
      }),
    ).toMatchObject({
      billingStatus: 'pagado',
      fundedByCredit: false,
      availableCreditsCount: 0,
      reservedCreditsCount: 0,
    })

    expect(
      resolveDoctorQueueBillingState({
        paymentFundingSource: 'direct_payment',
        paymentStatus: 'pending',
        requestStatus: 'pending_payment',
      }),
    ).toMatchObject({
      billingStatus: 'pago_pendiente',
      fundedByCredit: false,
      availableCreditsCount: 0,
      reservedCreditsCount: 0,
    })
  })

  it('summarizes patient credit status accurately and degrades cleanly when relation is missing', async () => {
    const items: PatientConsultationCreditItem[] = [
      {
        id: 'c-1',
        careCountry: 'AR',
        currency: 'ARS',
        amountMinor: 3800000,
        sourceDomain: 'pharmacy_dispatch',
        sourcePaymentId: PAY_1,
        sourceEntityId: REQ_1,
        providerPaymentId: '880000001',
        status: 'available',
        reservedDispatchRequestId: null,
        consumedDispatchRequestId: null,
        grantedAt: '2026-12-11T10:00:00Z',
        reservedAt: null,
        consumedAt: null,
      },
      {
        id: 'c-2',
        careCountry: 'AR',
        currency: 'ARS',
        amountMinor: 3800000,
        sourceDomain: 'pharmacy_dispatch',
        sourcePaymentId: PAY_2,
        sourceEntityId: REQ_2,
        providerPaymentId: '880000002',
        status: 'consumed',
        reservedDispatchRequestId: null,
        consumedDispatchRequestId: DISPATCH_LIVE_1,
        grantedAt: '2026-12-11T10:10:00Z',
        reservedAt: '2026-12-20T10:00:00Z',
        consumedAt: '2026-12-20T10:20:00Z',
      },
    ]

    expect(summarizePatientConsultationCredits(items)).toMatchObject({
      availableCount: 1,
      reservedCount: 0,
      consumedCount: 1,
      totalGrantedCount: 2,
      status: 'consulta_acreditada',
    })

    const missingRelationDb = {
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              eq: async () => ({
                data: null,
                error: { code: '42P01', message: 'relation "patient_consultation_credits" does not exist' },
              }),
            }),
            order: () => ({
              limit: async () => ({
                data: null,
                error: { code: '42P01', message: 'relation "patient_consultation_credits" does not exist' },
              }),
            }),
          }),
        }),
      }),
      rpc: async () => ({
        data: null,
        error: { code: '42883', message: 'function does not exist' },
      }),
    } as unknown as SupabaseClient

    expect(await getAvailableConsultationCreditsCount(missingRelationDb, PATIENT_ID, 'AR')).toBe(0)
    expect(await loadPatientConsultationCredits(missingRelationDb, PATIENT_ID)).toMatchObject({
      source: 'unavailable',
      summary: { availableCount: 0, status: 'sin_creditos' },
    })
  })
})
