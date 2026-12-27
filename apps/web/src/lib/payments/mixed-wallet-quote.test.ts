import { describe, expect, it } from 'vitest'
import {
  computeMixedPaymentQuote,
  MIN_EXTERNAL_PAYMENT_CENTS_BY_CURRENCY,
} from './mixed-wallet-quote'

describe('computeMixedPaymentQuote', () => {
  it('applies ARS 20.000 wallet credit first and leaves ARS 18.000 for Mercado Pago on an ARS 38.000 guardia', () => {
    const result = computeMixedPaymentQuote({
      totalAmountCents: 3_800_000,
      availableCreditCents: 2_000_000,
      currency: 'ARS',
      walletCurrency: 'ARS',
    })

    expect(result).toEqual({
      ok: true,
      mode: 'mixed',
      currency: 'ARS',
      totalAmountCents: 3_800_000,
      walletAvailableCents: 2_000_000,
      walletAppliedCents: 2_000_000,
      externalAmountCents: 1_800_000,
      remainingWalletCents: 0,
      cappedForExternalMinimum: false,
    })
  })

  it('applies BRL 30.00 wallet credit first and leaves BRL 49.00 for Mercado Pago on a BRL 79.00 guardia', () => {
    const result = computeMixedPaymentQuote({
      totalAmountCents: 7900,
      availableCreditCents: 3000,
      currency: 'BRL',
      walletCurrency: 'BRL',
    })

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.mode).toBe('mixed')
      expect(result.walletAppliedCents).toBe(3000)
      expect(result.externalAmountCents).toBe(4900)
      expect(result.remainingWalletCents).toBe(0)
    }
  })

  it('covers 100% without external charge when wallet equals total (saldo = total)', () => {
    const result = computeMixedPaymentQuote({
      totalAmountCents: 3_800_000,
      availableCreditCents: 3_800_000,
      currency: 'ARS',
      walletCurrency: 'ARS',
    })

    expect(result).toEqual({
      ok: true,
      mode: 'wallet_full',
      currency: 'ARS',
      totalAmountCents: 3_800_000,
      walletAvailableCents: 3_800_000,
      walletAppliedCents: 3_800_000,
      externalAmountCents: 0,
      remainingWalletCents: 0,
      cappedForExternalMinimum: false,
    })
  })

  it('leaves exact surplus in wallet when wallet exceeds total (saldo > total)', () => {
    const result = computeMixedPaymentQuote({
      totalAmountCents: 3_800_000,
      availableCreditCents: 4_500_000,
      currency: 'ARS',
      walletCurrency: 'ARS',
    })

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.mode).toBe('wallet_full')
      expect(result.walletAppliedCents).toBe(3_800_000)
      expect(result.externalAmountCents).toBe(0)
      expect(result.remainingWalletCents).toBe(700_000)
    }
  })

  it('preserves full external charge flow when wallet balance is 0', () => {
    const result = computeMixedPaymentQuote({
      totalAmountCents: 3_800_000,
      availableCreditCents: 0,
      currency: 'ARS',
      walletCurrency: 'ARS',
    })

    expect(result).toEqual({
      ok: true,
      mode: 'external_only',
      currency: 'ARS',
      totalAmountCents: 3_800_000,
      walletAvailableCents: 0,
      walletAppliedCents: 0,
      externalAmountCents: 3_800_000,
      remainingWalletCents: 0,
      cappedForExternalMinimum: false,
    })
  })

  it('handles edge case saldo = total - 1 centavo by enforcing Mercado Pago minimum external charge and preserving remaining cents', () => {
    const result = computeMixedPaymentQuote({
      totalAmountCents: 3_800_000,
      availableCreditCents: 3_799_999,
      currency: 'ARS',
      walletCurrency: 'ARS',
    })

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.mode).toBe('mixed')
      expect(result.externalAmountCents).toBe(MIN_EXTERNAL_PAYMENT_CENTS_BY_CURRENCY.ARS)
      expect(result.walletAppliedCents).toBe(3_799_900)
      expect(result.remainingWalletCents).toBe(99)
      expect(result.walletAppliedCents + result.externalAmountCents).toBe(3_800_000)
      expect(result.cappedForExternalMinimum).toBe(true)
    }
  })

  it('falls back to external_only when total is at or below Mercado Pago minimum', () => {
    const result = computeMixedPaymentQuote({
      totalAmountCents: 80,
      availableCreditCents: 40,
      currency: 'BRL',
      walletCurrency: 'BRL',
    })

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.mode).toBe('external_only')
      expect(result.walletAppliedCents).toBe(0)
      expect(result.externalAmountCents).toBe(80)
      expect(result.remainingWalletCents).toBe(40)
      expect(result.cappedForExternalMinimum).toBe(true)
    }
  })

  it('rejects cross-currency combinations (ARS wallet on BRL or BRL wallet on ARS)', () => {
    expect(computeMixedPaymentQuote({
      totalAmountCents: 7900,
      availableCreditCents: 2_000_000,
      currency: 'BRL',
      walletCurrency: 'ARS',
    })).toEqual({ ok: false, error: 'billing_currency_conflict' })

    expect(computeMixedPaymentQuote({
      totalAmountCents: 3_800_000,
      availableCreditCents: 5000,
      currency: 'ARS',
      walletCurrency: 'BRL',
    })).toEqual({ ok: false, error: 'billing_currency_conflict' })
  })

  it('rejects non-positive totals and negative wallet balances', () => {
    expect(computeMixedPaymentQuote({
      totalAmountCents: 0,
      availableCreditCents: 1000,
      currency: 'ARS',
    })).toEqual({ ok: false, error: 'invalid_total_amount' })

    expect(computeMixedPaymentQuote({
      totalAmountCents: 3_800_000,
      availableCreditCents: -1,
      currency: 'ARS',
    })).toEqual({ ok: false, error: 'invalid_wallet_balance' })
  })
})
