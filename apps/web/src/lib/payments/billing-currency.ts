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

export type MercadoPagoMarketExecution =
  | {
      ok: true
      market: 'AR'
      currency: 'ARS'
      boundary: 'argentina_company_broker_mla'
      credentialOwner: 'autamedica-companies'
      secretName: 'GUEST_TOKEN_SECRET'
      brokerBaseUrl: typeof ARGENTINA_MERCADOPAGO_BROKER_BASE_URL
      brokerPath: typeof ARGENTINA_MERCADOPAGO_BROKER_PATH
      brokerUrl: string
    }
  | {
      ok: true
      market: 'BR'
      currency: 'BRL'
      boundary: 'brazil_web_mlb'
      credentialOwner: 'autamedica-web'
      secretName: 'MERCADOPAGO_ACCESS_TOKEN'
      tokenSecretCandidates: readonly ['MERCADOPAGO_ACCESS_TOKEN_BR', 'MERCADOPAGO_ACCESS_TOKEN']
    }
  | {
      ok: false
      error: 'mercadopago_market_unsupported'
    }

export const ARGENTINA_MERCADOPAGO_BROKER_BASE_URL = 'https://empresa.autamedica.com'
export const ARGENTINA_MERCADOPAGO_BROKER_PATH = '/api/ops/mercadopago/argentina-broker'
export const ARGENTINA_MERCADOPAGO_BROKER_URL =
  `${ARGENTINA_MERCADOPAGO_BROKER_BASE_URL}${ARGENTINA_MERCADOPAGO_BROKER_PATH}`
export const BRAZIL_WEB_MERCADOPAGO_SECRET_CANDIDATES = [
  'MERCADOPAGO_ACCESS_TOKEN_BR',
  'MERCADOPAGO_ACCESS_TOKEN',
] as const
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

/**
 * Single source of truth for Mercado Pago market credential and boundary routing
 * across immediate attention (guardia), scheduled appointments (turnos), and wallet top-ups.
 *
 * - AR / ARS: routes through the HMAC-signed `autamedica-companies` broker (`GUEST_TOKEN_SECRET`).
 * - BR / BRL: uses the `autamedica-web` / `autamedica-patients` MLB token (`MERCADOPAGO_ACCESS_TOKEN`).
 * - Any unknown market or currency fails closed with `mercadopago_market_unsupported`.
 */
export function resolveMercadoPagoMarketExecution(
  marketOrCurrency: string | null | undefined,
): MercadoPagoMarketExecution {
  const normalized = marketOrCurrency?.trim().toUpperCase()
  if (normalized === 'AR' || normalized === 'ARS') {
    return {
      ok: true,
      market: 'AR',
      currency: 'ARS',
      boundary: 'argentina_company_broker_mla',
      credentialOwner: 'autamedica-companies',
      secretName: 'GUEST_TOKEN_SECRET',
      brokerBaseUrl: ARGENTINA_MERCADOPAGO_BROKER_BASE_URL,
      brokerPath: ARGENTINA_MERCADOPAGO_BROKER_PATH,
      brokerUrl: ARGENTINA_MERCADOPAGO_BROKER_URL,
    }
  }
  if (normalized === 'BR' || normalized === 'BRL') {
    return {
      ok: true,
      market: 'BR',
      currency: 'BRL',
      boundary: 'brazil_web_mlb',
      credentialOwner: 'autamedica-web',
      secretName: 'MERCADOPAGO_ACCESS_TOKEN',
      tokenSecretCandidates: BRAZIL_WEB_MERCADOPAGO_SECRET_CANDIDATES,
    }
  }
  return { ok: false, error: 'mercadopago_market_unsupported' }
}

export function resolveWalletTopupBoundary(currency: BillingCurrency): WalletTopupExecutionBoundary {
  const execution = resolveMercadoPagoMarketExecution(currency)
  return execution.ok ? execution.boundary : 'argentina_company_broker_mla'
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
