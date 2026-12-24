import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  consultationCreditsService,
  resolveDispatchFundingDecision,
  resolveDoctorQueueBillingState,
  summarizeConsultationCredits,
} from './consultation-credits.service'

describe('consultationCreditsService — single-source credit ledger', () => {
  it('grants credits idempotently: 2 approved unattended payments produce 2 credits without duplicating on replay', async () => {
    const ledger = new Map<string, { id: string; status: 'available' | 'reserved' | 'consumed' }>()
    let seq = 0

    const admin = {
      rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
        if (fn === 'grant_consultation_credit_for_unattended_payment') {
          const key = `${args.p_source_domain}:${args.p_source_payment_id}`
          const existing = ledger.get(key)
          if (existing) {
            return {
              data: { granted: false, already_exists: true, credit_id: existing.id, status: existing.status },
              error: null,
            }
          }
          seq += 1
          const id = `credit-${seq}`
          ledger.set(key, { id, status: 'available' })
          return { data: { granted: true, already_exists: false, credit_id: id, status: 'available' }, error: null }
        }
        return { data: null, error: null }
      }),
    } as unknown as SupabaseClient

    const g1 = await consultationCreditsService.grantForUnattendedPayment(admin, {
      patientId: 'patient-ar-1',
      careCountry: 'AR',
      currency: 'ARS',
      amountMinor: 3800000,
      sourceDomain: 'pharmacy_dispatch',
      sourcePaymentId: 'pay-2026-12-11-a',
      providerPaymentId: '1000001',
    })
    const g2 = await consultationCreditsService.grantForUnattendedPayment(admin, {
      patientId: 'patient-ar-1',
      careCountry: 'AR',
      currency: 'ARS',
      amountMinor: 3800000,
      sourceDomain: 'pharmacy_dispatch',
      sourcePaymentId: 'pay-2026-12-11-b',
      providerPaymentId: '1000002',
    })
    const g1Replay = await consultationCreditsService.grantForUnattendedPayment(admin, {
      patientId: 'patient-ar-1',
      careCountry: 'AR',
      currency: 'ARS',
      amountMinor: 3800000,
      sourceDomain: 'pharmacy_dispatch',
      sourcePaymentId: 'pay-2026-12-11-a',
      providerPaymentId: '1000001',
    })

    expect(g1).toMatchObject({ granted: true, alreadyExists: false, creditId: 'credit-1' })
    expect(g2).toMatchObject({ granted: true, alreadyExists: false, creditId: 'credit-2' })
    expect(g1Replay).toMatchObject({ granted: false, alreadyExists: true, creditId: 'credit-1' })
    expect(ledger.size).toBe(2)
  })

  it('routes directly to searching with consultation_credit when balance >= 1, and falls back to pending_payment at 0', () => {
    expect(
      resolveDispatchFundingDecision({ requirePaymentBeforeDispatch: true, availableCreditsCount: 2 }),
    ).toEqual({
      fundingSource: 'consultation_credit',
      initialStatus: 'searching',
      shouldReserveCredit: true,
    })

    expect(
      resolveDispatchFundingDecision({ requirePaymentBeforeDispatch: true, availableCreditsCount: 0 }),
    ).toEqual({
      fundingSource: 'direct_payment',
      initialStatus: 'pending_payment',
      shouldReserveCredit: false,
    })
  })

  it('executes full lifecycle: 2 -> reserve -> release -> consume #1 -> consume #2 -> 0 falls back to payment, with idempotent consume replay', async () => {
    const credits: Array<{
      id: string
      status: 'available' | 'reserved' | 'consumed'
      reservedDispatch: string | null
      consumedDispatch: string | null
    }> = [
      { id: 'c1', status: 'available', reservedDispatch: null, consumedDispatch: null },
      { id: 'c2', status: 'available', reservedDispatch: null, consumedDispatch: null },
    ]

    const admin = {
      rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
        if (fn === 'reserve_patient_consultation_credit') {
          const dispatchId = String(args.p_dispatch_request_id)
          const avail = credits.find((c) => c.status === 'available')
          if (!avail) return { data: { reserved: false, code: 'NO_AVAILABLE_CREDIT' }, error: null }
          avail.status = 'reserved'
          avail.reservedDispatch = dispatchId
          return { data: { reserved: true, credit_id: avail.id, dispatch_request_id: dispatchId }, error: null }
        }
        if (fn === 'release_patient_consultation_credit') {
          const dispatchId = String(args.p_dispatch_request_id)
          const reserved = credits.find((c) => c.status === 'reserved' && c.reservedDispatch === dispatchId)
          if (!reserved) return { data: { released: false, code: 'NO_RESERVED_CREDIT' }, error: null }
          reserved.status = 'available'
          reserved.reservedDispatch = null
          return { data: { released: true, credit_id: reserved.id }, error: null }
        }
        if (fn === 'consume_patient_consultation_credit') {
          const dispatchId = String(args.p_dispatch_request_id)
          const already = credits.find((c) => c.status === 'consumed' && c.consumedDispatch === dispatchId)
          if (already) return { data: { consumed: true, idempotent: true, credit_id: already.id }, error: null }
          const reserved = credits.find((c) => c.status === 'reserved' && c.reservedDispatch === dispatchId)
          if (!reserved) return { data: { consumed: false, code: 'NO_RESERVED_CREDIT' }, error: null }
          reserved.status = 'consumed'
          reserved.consumedDispatch = dispatchId
          return { data: { consumed: true, idempotent: false, credit_id: reserved.id }, error: null }
        }
        return { data: null, error: null }
      }),
    } as unknown as SupabaseClient

    // Reserve and release (failed connection / cancel preserves credit)
    const r0 = await consultationCreditsService.reserveForDispatch(admin, {
      patientId: 'p1',
      dispatchRequestId: 'disp-0',
      careCountry: 'AR',
    })
    expect(r0).toMatchObject({ reserved: true, creditId: 'c1' })
    const rel0 = await consultationCreditsService.releaseForDispatch(admin, 'disp-0')
    expect(rel0).toEqual({ released: true, creditId: 'c1' })

    // Reserve & consume #1 + idempotent replay
    const r1 = await consultationCreditsService.reserveForDispatch(admin, {
      patientId: 'p1',
      dispatchRequestId: 'disp-1',
      careCountry: 'AR',
    })
    expect(r1).toMatchObject({ reserved: true, creditId: 'c1' })
    const cons1 = await consultationCreditsService.consumeForDispatch(admin, 'disp-1')
    expect(cons1).toEqual({ consumed: true, idempotent: false, creditId: 'c1' })
    const cons1Replay = await consultationCreditsService.consumeForDispatch(admin, 'disp-1')
    expect(cons1Replay).toEqual({ consumed: true, idempotent: true, creditId: 'c1' })

    // Reserve & consume #2
    const r2 = await consultationCreditsService.reserveForDispatch(admin, {
      patientId: 'p1',
      dispatchRequestId: 'disp-2',
      careCountry: 'AR',
    })
    expect(r2).toMatchObject({ reserved: true, creditId: 'c2' })
    const cons2 = await consultationCreditsService.consumeForDispatch(admin, 'disp-2')
    expect(cons2).toEqual({ consumed: true, idempotent: false, creditId: 'c2' })

    // Balance is now 0 -> next request fails closed to payment
    const r3 = await consultationCreditsService.reserveForDispatch(admin, {
      patientId: 'p1',
      dispatchRequestId: 'disp-3',
      careCountry: 'AR',
    })
    expect(r3).toMatchObject({ reserved: false, code: 'NO_AVAILABLE_CREDIT' })
  })

  it('distinguishes Consulta acreditada from Pago confirmado and Pago pendiente for doctors', () => {
    expect(
      resolveDoctorQueueBillingState({
        paymentFundingSource: 'consultation_credit',
        creditId: 'credit-1',
        availableCreditsCount: 1,
        reservedCreditsCount: 1,
      }),
    ).toEqual({
      billingStatus: 'consulta_acreditada',
      fundedByCredit: true,
      availableCreditsCount: 1,
      reservedCreditsCount: 1,
    })

    expect(
      resolveDoctorQueueBillingState({
        paymentFundingSource: 'direct_payment',
        paymentStatus: 'approved',
      }),
    ).toEqual({
      billingStatus: 'pagado',
      fundedByCredit: false,
      availableCreditsCount: 0,
      reservedCreditsCount: 0,
    })

    expect(
      resolveDoctorQueueBillingState({
        paymentFundingSource: 'direct_payment',
        paymentStatus: 'pending',
      }),
    ).toEqual({
      billingStatus: 'pago_pendiente',
      fundedByCredit: false,
      availableCreditsCount: 0,
      reservedCreditsCount: 0,
    })
  })

  it('degrades gracefully when patient_consultation_credits table is not yet migrated', async () => {
    const admin = {
      from: () => ({
        select: () => ({
          eq: () => ({
            order: async () => ({
              data: null,
              error: { code: '42P01', message: 'relation "patient_consultation_credits" does not exist' },
            }),
          }),
        }),
      }),
    } as unknown as SupabaseClient

    const summary = await consultationCreditsService.getPatientCreditSummary(admin, 'patient-1')
    expect(summary.tableAvailable).toBe(false)
    expect(summary.availableCount).toBe(0)
    expect(summary.hasAccreditedConsultation).toBe(false)

    const computed = summarizeConsultationCredits('patient-1', [
      { status: 'available', care_country: 'AR' },
      { status: 'reserved', care_country: 'AR' },
      { status: 'consumed', care_country: 'BR' },
    ])
    expect(computed.availableCount).toBe(1)
    expect(computed.reservedCount).toBe(1)
    expect(computed.consumedCount).toBe(1)
    expect(computed.availableByCountry).toEqual({ AR: 1, BR: 0 })
    expect(computed.hasAccreditedConsultation).toBe(true)
  })

  it('validates reserved credit and reconciles old request only without PSP payment', async () => {
    const admin = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: {
                id: 'credit-1', patient_id: 'patient-1', care_country: 'AR',
                status: 'reserved', reserved_dispatch_request_id: 'dispatch-1',
                consumed_dispatch_request_id: null,
              },
              error: null,
            }),
          }),
        }),
      }),
      rpc: vi.fn(async () => ({ data: { reserved: true, credit_id: 'credit-2' }, error: null })),
    } as unknown as SupabaseClient

    await expect(consultationCreditsService.validateDispatchCredit(admin, {
      id: 'dispatch-1', patient_id: 'patient-1', care_country: 'AR',
      payment_funding_source: 'consultation_credit', credit_id: 'credit-1',
    })).resolves.toEqual({ fundedByCredit: true, creditId: 'credit-1' })

    await expect(consultationCreditsService.reconcileDispatchCredit(admin, {
      id: 'dispatch-old', patient_id: 'patient-1', care_country: 'AR',
      status: 'pending_payment', authenticatedOwner: true,
    }, false)).resolves.toMatchObject({ fundedByCredit: true, creditId: 'credit-2' })

    await expect(consultationCreditsService.reconcileDispatchCredit(admin, {
      id: 'dispatch-psp', patient_id: 'patient-1', care_country: 'AR',
      status: 'pending_payment', authenticatedOwner: true,
    }, true)).resolves.toMatchObject({ fundedByCredit: false })

    await expect(consultationCreditsService.reconcileDispatchCredit(admin, {
      id: 'dispatch-guest', patient_id: 'patient-1', care_country: 'AR',
      status: 'pending_payment', authenticatedOwner: false,
    }, false)).resolves.toMatchObject({ fundedByCredit: false })
  })
})
