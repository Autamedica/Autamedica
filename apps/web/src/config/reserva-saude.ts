import { formatCurrencyFromCents } from '@/i18n/patient-localization'
import type { Locale } from '@/i18n/index'

/**
 * Shared business constants for the Brazil Health Reserve experience.
 * Keep presentation values aligned across patient and public web components.
 */
export const RESERVA_SAUDE = {
  monthlyPriceCents: 4_990,
  currency: 'BRL',
  monthlyCredits: 22,
  maxCapCredits: 600,
} as const

export function formatReservaMonthlyPrice(locale: Locale = 'pt'): string {
  return formatCurrencyFromCents(
    RESERVA_SAUDE.monthlyPriceCents,
    RESERVA_SAUDE.currency,
    locale,
  )
}
