import {
  formatCurrencyFromCents,
  normalizeCurrencyCode,
} from '@/i18n/patient-localization'
import type { Locale } from '@/i18n/index'

export const CENTS_PER_MAJOR_UNIT = 100

export function centsToMajorUnit(amountCents: number): number {
  return amountCents / CENTS_PER_MAJOR_UNIT
}

export function majorUnitToCents(amount: number): number {
  return Math.round(amount * CENTS_PER_MAJOR_UNIT)
}

export function formatMoneyFromCents(
  amountCents: number | null | undefined,
  currency: string | null | undefined,
  locale: Locale = 'es',
  options?: {
    allowZero?: boolean
    alwaysIncludeCode?: boolean
    fallbackUnpriced?: string
    fallbackNoCurrency?: string
  },
): string {
  return formatCurrencyFromCents(amountCents, currency, locale, options)
}

export function formatArsFromCents(
  amountCents: number | null | undefined,
  locale: Locale = 'es',
): string {
  if (!amountCents || amountCents <= 0) return 'Valor a confirmar'

  return formatCurrencyFromCents(amountCents, 'ARS', locale)
}

export function formatBrlFromCents(
  amountCents: number | null | undefined,
  locale: Locale = 'pt',
): string {
  if (amountCents == null || amountCents <= 0) {
    return locale === 'pt' ? 'R$ 0,00' : formatCurrencyFromCents(0, 'BRL', locale, { allowZero: true })
  }

  return formatCurrencyFromCents(amountCents, 'BRL', locale)
}

export function isSupportedBillingCurrency(value: string | null | undefined): value is 'ARS' | 'BRL' {
  const code = normalizeCurrencyCode(value)
  return code === 'ARS' || code === 'BRL'
}
