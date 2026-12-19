/**
 * Authoritative billing currency selection for AutaMedica's AR and BR markets.
 *
 * Amounts are already expressed in the chosen currency's minor units.
 * This helper NEVER converts or assumes that 1 ARS equals 1 BRL.
 * Do not supply country hints originating solely from a client request,
 * device locale, phone number or unrestricted user metadata.
 */
export type BillingCurrency = 'ARS' | 'BRL'

interface CurrencyEvidence {
  patientCpf?: string | null
  patientDni?: string | null
  doctorCareCountry?: string | null
  walletCurrency?: string | null
  patientCareCountry?: string | null
}

export type BillingCurrencyResolution =
  | { ok: true; currency: BillingCurrency }
  | { ok: false; error: 'billing_currency_unresolved' | 'billing_currency_conflict' | 'billing_currency_unsupported' }

export function resolveBillingCurrency(evidence: CurrencyEvidence): BillingCurrencyResolution {
  const country = evidence.patientCareCountry?.trim().toUpperCase()
  const wallet = evidence.walletCurrency?.trim().toUpperCase()
  if (wallet && wallet !== 'ARS' && wallet !== 'BRL') return { ok: false, error: 'billing_currency_unsupported' }
  if (!country) return { ok: false, error: 'billing_currency_unresolved' }
  if (country !== 'AR' && country !== 'BR') return { ok: false, error: 'billing_currency_unsupported' }
  if ('doctorCareCountry' in evidence && evidence.doctorCareCountry !== country) {
    return { ok: false, error: 'billing_currency_conflict' }
  }
  // A historic ledger can only fund care in its original denomination.
  const currency = country === 'BR' ? 'BRL' : 'ARS'
  if (wallet && wallet !== currency) return { ok: false, error: 'billing_currency_conflict' }
  return { ok: true, currency }
}
