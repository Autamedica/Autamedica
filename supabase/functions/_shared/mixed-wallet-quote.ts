import type { BillingCurrency } from './billing-currency.ts'

export type MixedPaymentMode = 'external_only' | 'mixed' | 'wallet_full'

export const MIN_EXTERNAL_PAYMENT_CENTS_BY_CURRENCY: Readonly<Record<BillingCurrency, number>> = {
  ARS: 100,
  BRL: 100,
}

export interface MixedPaymentQuoteInput {
  totalAmountCents: number
  availableCreditCents: number
  currency: BillingCurrency
  walletCurrency?: string | null
  minExternalAmountCents?: number
}

export type MixedPaymentQuoteResult =
  | {
      ok: true
      mode: MixedPaymentMode
      currency: BillingCurrency
      totalAmountCents: number
      walletAvailableCents: number
      walletAppliedCents: number
      externalAmountCents: number
      remainingWalletCents: number
      cappedForExternalMinimum: boolean
    }
  | {
      ok: false
      error:
        | 'invalid_total_amount'
        | 'invalid_wallet_balance'
        | 'billing_currency_unsupported'
        | 'billing_currency_conflict'
    }

export function computeMixedPaymentQuote(
  input: MixedPaymentQuoteInput,
): MixedPaymentQuoteResult {
  const { totalAmountCents, availableCreditCents, currency } = input

  if (currency !== 'ARS' && currency !== 'BRL') {
    return { ok: false, error: 'billing_currency_unsupported' }
  }

  if (!Number.isSafeInteger(totalAmountCents) || totalAmountCents <= 0) {
    return { ok: false, error: 'invalid_total_amount' }
  }

  if (!Number.isSafeInteger(availableCreditCents) || availableCreditCents < 0) {
    return { ok: false, error: 'invalid_wallet_balance' }
  }

  const normalizedWalletCurrency = input.walletCurrency?.trim().toUpperCase() || null
  if (normalizedWalletCurrency && normalizedWalletCurrency !== currency) {
    return { ok: false, error: 'billing_currency_conflict' }
  }

  if (availableCreditCents === 0) {
    return {
      ok: true,
      mode: 'external_only',
      currency,
      totalAmountCents,
      walletAvailableCents: 0,
      walletAppliedCents: 0,
      externalAmountCents: totalAmountCents,
      remainingWalletCents: 0,
      cappedForExternalMinimum: false,
    }
  }

  if (availableCreditCents >= totalAmountCents) {
    return {
      ok: true,
      mode: 'wallet_full',
      currency,
      totalAmountCents,
      walletAvailableCents: availableCreditCents,
      walletAppliedCents: totalAmountCents,
      externalAmountCents: 0,
      remainingWalletCents: availableCreditCents - totalAmountCents,
      cappedForExternalMinimum: false,
    }
  }

  const minExternal =
    typeof input.minExternalAmountCents === 'number' &&
    Number.isSafeInteger(input.minExternalAmountCents) &&
    input.minExternalAmountCents > 0
      ? input.minExternalAmountCents
      : MIN_EXTERNAL_PAYMENT_CENTS_BY_CURRENCY[currency]

  const rawExternal = totalAmountCents - availableCreditCents
  if (rawExternal < minExternal) {
    if (totalAmountCents > minExternal) {
      const walletAppliedCents = totalAmountCents - minExternal
      return {
        ok: true,
        mode: 'mixed',
        currency,
        totalAmountCents,
        walletAvailableCents: availableCreditCents,
        walletAppliedCents,
        externalAmountCents: minExternal,
        remainingWalletCents: availableCreditCents - walletAppliedCents,
        cappedForExternalMinimum: true,
      }
    }

    return {
      ok: true,
      mode: 'external_only',
      currency,
      totalAmountCents,
      walletAvailableCents: availableCreditCents,
      walletAppliedCents: 0,
      externalAmountCents: totalAmountCents,
      remainingWalletCents: availableCreditCents,
      cappedForExternalMinimum: true,
    }
  }

  return {
    ok: true,
    mode: 'mixed',
    currency,
    totalAmountCents,
    walletAvailableCents: availableCreditCents,
    walletAppliedCents: availableCreditCents,
    externalAmountCents: rawExternal,
    remainingWalletCents: 0,
    cappedForExternalMinimum: false,
  }
}
