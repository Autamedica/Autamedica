/**
 * Authoritative billing currency & Cloudflare environment boundary resolution for AR/BR.
 *
 * Production Cloudflare Pages credential ownership (ADR-0004):
 * - Brazil (BRL / MLB): owned by `autamedica-web` / `autamedica-patients` (`MERCADOPAGO_ACCESS_TOKEN`).
 * - Argentina (ARS / MLA): owned exclusively by `autamedica-companies` (`empresa.autamedica.com`)
 *   and accessed from the patient/web runtime ONLY through the HMAC-signed broker endpoint
 *   `POST https://empresa.autamedica.com/api/ops/mercadopago/argentina-broker`.
 *
 * Never converts or assumes 1 ARS equals 1 BRL, never falls back to ARS,
 * and never reads an Argentine Mercado Pago token from the Web/Patient runtime.
 */

export type BillingCurrency = 'ARS' | 'BRL'

export type WalletTopupExecutionBoundary =
  | 'brazil_web_mlb'
  | 'argentina_company_broker_mla'

export const ARGENTINA_MERCADOPAGO_BROKER_BASE_URL = 'https://empresa.autamedica.com'
export const ARGENTINA_MERCADOPAGO_BROKER_PATH = '/api/ops/mercadopago/argentina-broker'
export const ALLOWED_WALLET_TOPUP_RETURN_ORIGINS = new Set<string>([
  'https://paciente.autamedica.com',
  'https://www.autamedica.com',
])
export const DEFAULT_WALLET_TOPUP_RETURN_ORIGIN = 'https://paciente.autamedica.com'

export interface WalletCurrencyEvidence {
  patientCpf?: string | null
  patientDni?: string | null
  patientCareCountry?: string | null
  walletCurrency?: string | null
}

export type BillingCurrencyResolution =
  | { ok: true; currency: BillingCurrency }
  | {
      ok: false
      error: 'billing_currency_unresolved' | 'billing_currency_conflict' | 'billing_currency_unsupported'
    }

export function resolveBillingCurrency(evidence: WalletCurrencyEvidence): BillingCurrencyResolution {
  const country = evidence.patientCareCountry?.trim().toUpperCase()
  const wallet = evidence.walletCurrency?.trim().toUpperCase()
  if (wallet && wallet !== 'ARS' && wallet !== 'BRL') return { ok: false, error: 'billing_currency_unsupported' }
  if (!country) return { ok: false, error: 'billing_currency_unresolved' }
  if (country !== 'AR' && country !== 'BR') return { ok: false, error: 'billing_currency_unsupported' }
  // A historic ledger can only fund care in its original denomination.
  const currency = country === 'BR' ? 'BRL' : 'ARS'
  if (wallet && wallet !== currency) return { ok: false, error: 'billing_currency_conflict' }
  return { ok: true, currency }
}

export function resolveWalletTopupBoundary(currency: BillingCurrency): WalletTopupExecutionBoundary {
  return currency === 'BRL' ? 'brazil_web_mlb' : 'argentina_company_broker_mla'
}

export function normalizeWalletTopupReturnOrigin(candidate?: string | null): string {
  if (!candidate) return DEFAULT_WALLET_TOPUP_RETURN_ORIGIN
  try {
    const origin = new URL(candidate).origin
    return ALLOWED_WALLET_TOPUP_RETURN_ORIGINS.has(origin)
      ? origin
      : DEFAULT_WALLET_TOPUP_RETURN_ORIGIN
  } catch {
    return DEFAULT_WALLET_TOPUP_RETURN_ORIGIN
  }
}

/**
 * Resolves the Brazilian (MLB) Mercado Pago access token owned by `autamedica-web`
 * / `autamedica-patients`. Never reads Argentine (`_AR`) credentials.
 */
export function getBrazilWebMercadoPagoToken(
  getSecret: (name: string) => string | undefined,
): string | null {
  const regionalBr = getSecret('MERCADOPAGO_ACCESS_TOKEN_BR')?.trim()
  if (regionalBr) return regionalBr

  return getSecret('MERCADOPAGO_ACCESS_TOKEN')?.trim() || null
}

/**
 * Web/Patient runtime Mercado Pago credential resolver.
 *
 * - `BRL`: resolves the MLB token from the Web/Patient environment (`MERCADOPAGO_ACCESS_TOKEN_BR`
 *   when explicitly present, otherwise the production `MERCADOPAGO_ACCESS_TOKEN` MLB secret).
 * - `ARS`: always returns `null` without touching `getSecret`. Argentine MLA credentials live
 *   exclusively in `autamedica-companies` (`empresa.autamedica.com`) and must be accessed via
 *   the signed broker (`ARGENTINA_MERCADOPAGO_BROKER_PATH`).
 */
export function getMercadoPagoMarketToken(
  currency: BillingCurrency,
  getSecret: (name: string) => string | undefined,
): string | null {
  if (currency !== 'BRL') {
    return null
  }
  return getBrazilWebMercadoPagoToken(getSecret)
}
