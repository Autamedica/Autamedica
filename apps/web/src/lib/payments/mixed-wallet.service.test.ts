import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { mixedWalletService } from './mixed-wallet.service'
import {
  classifyVerifiedPharmacyPayment,
  resolveExpectedExternalMinor,
} from '@/lib/pharmacy/payments/referral-finance'
import { checkJordanMediaAccess } from '@/lib/pharmacy/payments/jordan-media-access'

const DISPATCH_ID = '11111111-1111-4111-8111-111111111111'
const PATIENT_ID = '22222222-2222-4222-8222-222222222222'
const RES_ID = '33333333-3333-4333-8333-333333333333'

describe('mixedWalletService & pharmacy mixed reconciliation', () => {
  it('quotes mixed ARS 20.000 wallet + ARS 18.000 MP on ARS 38.000 guardia', async () => {
    const rpc = vi.fn(async (fn: string) => {
      if (fn === 'quote_patient_mixed_payment') {
        return {
          data: {
            ok: true,
            mode: 'mixed',
            currency: 'ARS',
            total_amount_cents: 3_800_000,
            wallet_available_cents: 2_000_000,
            wallet_locked_cents: 0,
            wallet_applied_cents: 2_000_000,
            external_amount_cents: 1_800_000,
            remaining_wallet_cents: 0,
            reservation_id: null,
            reservation_status: null,
          },
          error: null,
        }
      }
      return { data: null, error: null }
    })

    const quote = await mixedWalletService.quotePayment({ rpc } as unknown as SupabaseClient, {
      patientId: PATIENT_ID,
      totalAmountCents: 3_800_000,
      currency: 'ARS',
      paymentDomain: 'pharmacy_dispatch',
      targetId: DISPATCH_ID,
    })

    expect(quote.ok).toBe(true)
    expect(quote.mode).toBe('mixed')
    expect(quote.walletAppliedCents).toBe(2_000_000)
    expect(quote.externalAmountCents).toBe(1_800_000)
    expect(quote.schemaAvailable).toBe(true)
  })

  it('throws billing_currency_conflict when reserve RPC rejects cross-currency wallet', async () => {
    const rpc = vi.fn(async () => ({
      data: null,
      error: { message: 'billing_currency_conflict' },
    }))

    await expect(
      mixedWalletService.reserveForPayment({ rpc } as unknown as SupabaseClient, {
        patientId: PATIENT_ID,
        paymentDomain: 'pharmacy_dispatch',
        targetId: DISPATCH_ID,
        totalAmountCents: 7900,
        currency: 'BRL',
      }),
    ).rejects.toThrow('billing_currency_conflict')
  })

  it('degrades gracefully when mixed wallet RPC is not yet installed (42883)', async () => {
    const rpc = vi.fn(async () => ({
      data: null,
      error: { code: '42883', message: 'function does not exist' },
    }))

    const quote = await mixedWalletService.quotePayment({ rpc } as unknown as SupabaseClient, {
      patientId: PATIENT_ID,
      totalAmountCents: 3_800_000,
      currency: 'ARS',
    })

    expect(quote.ok).toBe(true)
    expect(quote.mode).toBe('external_only')
    expect(quote.externalAmountCents).toBe(3_800_000)
    expect(quote.schemaAvailable).toBe(false)
  })

  it('handles idempotent commit, release, and refund RPC responses', async () => {
    const rpc = vi.fn(async (fn: string) => {
      if (fn === 'commit_patient_wallet_reservation') {
        return {
          data: {
            committed: true,
            idempotent: true,
            reservation_id: RES_ID,
            ledger_id: 'ledger-1',
            wallet_amount_cents: 2_000_000,
            available_credit_cents: 0,
            locked_credit_cents: 0,
          },
          error: null,
        }
      }
      if (fn === 'release_patient_wallet_reservation') {
        return {
          data: {
            released: true,
            idempotent: false,
            reservation_id: RES_ID,
            restored_cents: 2_000_000,
            available_credit_cents: 2_000_000,
            locked_credit_cents: 0,
          },
          error: null,
        }
      }
      if (fn === 'refund_patient_wallet_reservation') {
        return {
          data: {
            refunded: true,
            idempotent: false,
            reservation_id: RES_ID,
            ledger_id: 'ledger-refund-1',
            restored_cents: 2_000_000,
            available_credit_cents: 2_000_000,
          },
          error: null,
        }
      }
      return { data: null, error: null }
    })

    const client = { rpc } as unknown as SupabaseClient
    const committed = await mixedWalletService.commitReservation(client, {
      reservationId: RES_ID,
      providerPaymentId: '987654321',
    })
    expect(committed.committed).toBe(true)
    expect(committed.idempotent).toBe(true)

    const released = await mixedWalletService.releaseReservation(client, RES_ID, 'rejected')
    expect(released.released).toBe(true)
    expect(released.restoredCents).toBe(2_000_000)

    const refunded = await mixedWalletService.refundReservation(client, {
      reservationId: RES_ID,
      reason: 'chargeback_48h',
      providerPaymentId: '987654321',
    })
    expect(refunded.refunded).toBe(true)
    expect(refunded.restoredCents).toBe(2_000_000)
  })

  it('classifies verified mixed pharmacy payment matching ONLY the external MP difference (ARS 18.000 of ARS 38.000)', () => {
    const localMixed = {
      id: 'pay-mixed-1',
      dispatch_request_id: DISPATCH_ID,
      provider_payment_id: null,
      amount_minor: 3_800_000,
      wallet_credit_cents: 2_000_000,
      external_amount_minor: 1_800_000,
      currency: 'ARS',
      status: 'pending',
      provider: 'mercadopago',
    }

    expect(resolveExpectedExternalMinor(localMixed)).toBe(1_800_000)

    // Matching external difference (ARS 18.000) -> approved
    expect(
      classifyVerifiedPharmacyPayment(localMixed, {
        id: '123456789',
        status: 'approved',
        transaction_amount: 18_000,
        currency_id: 'ARS',
        external_reference: `pharm:${DISPATCH_ID}`,
        date_approved: '2026-12-27T01:00:00Z',
        metadata: { payment_type: 'pharmacy_consultation', dispatch_id: DISPATCH_ID },
      }),
    ).toBe('approved')

    // Wrong amount (ARS 38.000 full instead of ARS 18.000 difference) -> rejected
    expect(
      classifyVerifiedPharmacyPayment(localMixed, {
        id: '123456789',
        status: 'approved',
        transaction_amount: 38_000,
        currency_id: 'ARS',
        external_reference: `pharm:${DISPATCH_ID}`,
        date_approved: '2026-12-27T01:00:00Z',
        metadata: { payment_type: 'pharmacy_consultation', dispatch_id: DISPATCH_ID },
      }),
    ).toBeNull()

    // Full refund of the external leg (ARS 18.000) -> refunded
    expect(
      classifyVerifiedPharmacyPayment(localMixed, {
        id: '123456789',
        status: 'refunded',
        transaction_amount: 18_000,
        transaction_amount_refunded: 18_000,
        currency_id: 'ARS',
        external_reference: `pharm:${DISPATCH_ID}`,
        metadata: { payment_type: 'pharmacy_consultation', dispatch_id: DISPATCH_ID },
      }),
    ).toBe('refunded')
  })

  it('allows media access for 100% wallet-paid guardia consultations (autamedica_wallet)', async () => {
    const chain = (data: unknown) => {
      const node: Record<string, unknown> = {}
      for (const method of ['select', 'eq', 'order', 'limit', 'maybeSingle']) {
        node[method] = method === 'maybeSingle'
          ? async () => ({ data, error: null })
          : () => node
      }
      return node
    }

    const admin = {
      from: vi.fn((table: string) => {
        if (table === 'pharmacy_dispatch_requests') {
          return chain({
            id: DISPATCH_ID,
            care_country: 'AR',
            tier_requested: 'general',
            referral_partner_id: null,
            payment_funding_source: 'patient_wallet',
            credit_id: null,
          })
        }
        if (table === 'pharmacy_dispatch_pricing_configs') {
          return chain({
            currency: 'ARS',
            consultation_price_minor: 3_800_000,
            require_payment_before_dispatch: true,
          })
        }
        if (table === 'pharmacy_dispatch_payments') {
          return chain({
            status: 'approved',
            provider: 'autamedica_wallet',
            provider_payment_id: 'wallet_44444444-4444-4444-8444-444444444444',
            paid_at: '2026-12-27T01:00:00Z',
            amount_minor: 3_800_000,
            currency: 'ARS',
            metadata: { wallet_credit_cents: 3_800_000, external_amount_minor: 0 },
          })
        }
        return chain(null)
      }),
    } as unknown as SupabaseClient

    const decision = await checkJordanMediaAccess(admin, 'cf-room-wallet-1')
    expect(decision).toBe('allowed')
  })
})
