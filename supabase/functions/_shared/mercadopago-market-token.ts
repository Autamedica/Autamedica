import type { BillingCurrency } from './billing-currency.ts'
import { isWellFormedGuestSigningSecret } from './guest-dispatch-access.ts'

/**
 * Unified Mercado Pago market execution & credential resolution (ADR-0004).
 *
 * Production credential ownership:
 * - Argentina (ARS / MLA): lives exclusively in `autamedica-companies`
 *   (`https://empresa.autamedica.com`) and is accessed via the HMAC-signed
 *   broker endpoint `POST https://empresa.autamedica.com/api/ops/mercadopago/argentina-broker`
 *   using the shared `GUEST_TOKEN_SECRET` key (same path used by immediate
 *   attention / guardia, web appointments, and wallet top-ups).
 * - Brazil (BRL / MLB): owned by `autamedica-web` / `autamedica-patients`
 *   and Edge `MERCADOPAGO_ACCESS_TOKEN_BR`.
 *
 * Never falls back to a generic token across markets and never silently routes
 * an unknown market to AR or BR.
 */

export const ARGENTINA_MERCADOPAGO_BROKER_BASE_URL = 'https://empresa.autamedica.com'
export const ARGENTINA_MERCADOPAGO_BROKER_PATH = '/api/ops/mercadopago/argentina-broker'
export const ARGENTINA_MERCADOPAGO_BROKER_URL =
  `${ARGENTINA_MERCADOPAGO_BROKER_BASE_URL}${ARGENTINA_MERCADOPAGO_BROKER_PATH}`
export const DEFAULT_PATIENT_RETURN_ORIGIN = 'https://paciente.autamedica.com'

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
      secretName: 'MERCADOPAGO_ACCESS_TOKEN_BR'
    }
  | {
      ok: false
      error: 'mercadopago_market_unsupported'
    }

export type ArgentinaBrokerPreferencePayload =
  | {
      action: 'create_appointment_preference'
      appointmentId: string
      patientId: string
      doctorId: string
      amountMinor: number
      appointmentType?: string
      returnBaseUrl?: string
    }
  | {
      action: 'create_wallet_topup_preference'
      patientId: string
      amountMinor: number
      payerEmail: string
      returnBaseUrl?: string
    }

export type ArgentinaBrokerPreferenceResult =
  | {
      ok: true
      id: string
      init_point: string
      currency: 'ARS'
    }
  | {
      ok: false
      code:
        | 'mercadopago_broker_signing_secret_missing'
        | 'argentina_broker_unavailable'
        | 'argentina_broker_response_invalid'
      httpStatus?: number
      brokerErrorCode?: string | null
    }

const encoder = new TextEncoder()

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(message))
  return Array.from(new Uint8Array(signature), (value) => value.toString(16).padStart(2, '0')).join('')
}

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
      secretName: 'MERCADOPAGO_ACCESS_TOKEN_BR',
    }
  }
  return { ok: false, error: 'mercadopago_market_unsupported' }
}

/**
 * Signs an outbound request to `empresa.autamedica.com/api/ops/mercadopago/argentina-broker`
 * using the exact manifest verified by `apps/web/src/lib/payments/mercadopago-broker-signature.ts`.
 */
export async function createMercadoPagoBrokerHeaders(
  method: string,
  pathname: string,
  rawBody: string,
  getSecret: (name: string) => string | undefined = (name) => Deno.env.get(name),
): Promise<Record<string, string>> {
  const secret = getSecret('GUEST_TOKEN_SECRET')
  if (!isWellFormedGuestSigningSecret(secret)) {
    throw new Error('mercadopago_broker_signing_secret_missing')
  }
  const timestamp = Math.floor(Date.now() / 1000).toString()
  const manifest = [method.toUpperCase(), pathname, timestamp, rawBody].join('\n')
  const signature = await hmacHex(secret, manifest)
  return {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    'x-autamedica-broker-timestamp': timestamp,
    'x-autamedica-broker-signature': signature,
  }
}

async function readSafeBrokerErrorCode(response: Response): Promise<string | null> {
  try {
    const parsed = await response.json() as { error?: unknown; code?: unknown }
    const candidate = typeof parsed.error === 'string'
      ? parsed.error
      : typeof parsed.code === 'string'
        ? parsed.code
        : null
    if (!candidate) return null
    const trimmed = candidate.trim()
    return /^[a-z0-9_:-]{2,80}$/i.test(trimmed) ? trimmed : null
  } catch {
    return null
  }
}

/**
 * Creates an ARS Checkout Pro preference via the `autamedica-companies` MLA broker.
 * Shared across scheduled appointments (`create_appointment_preference`) and
 * wallet top-ups (`create_wallet_topup_preference`).
 */
export async function createArgentinaBrokerPreference(
  payload: ArgentinaBrokerPreferencePayload,
  getSecret: (name: string) => string | undefined = (name) => Deno.env.get(name),
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<ArgentinaBrokerPreferenceResult> {
  const brokerBody = JSON.stringify({
    ...payload,
    returnBaseUrl: payload.returnBaseUrl ?? DEFAULT_PATIENT_RETURN_ORIGIN,
  })

  let brokerHeaders: Record<string, string>
  try {
    brokerHeaders = await createMercadoPagoBrokerHeaders(
      'POST',
      ARGENTINA_MERCADOPAGO_BROKER_PATH,
      brokerBody,
      getSecret,
    )
  } catch {
    return {
      ok: false,
      code: 'mercadopago_broker_signing_secret_missing',
    }
  }

  let brokerResponse: Response
  try {
    brokerResponse = await fetchImpl(ARGENTINA_MERCADOPAGO_BROKER_URL, {
      method: 'POST',
      headers: brokerHeaders,
      body: brokerBody,
      signal: AbortSignal.timeout(18000),
    })
  } catch {
    return {
      ok: false,
      code: 'argentina_broker_unavailable',
      brokerErrorCode: 'network_error',
    }
  }

  if (!brokerResponse.ok) {
    const brokerErrorCode = await readSafeBrokerErrorCode(brokerResponse)
    return {
      ok: false,
      code: 'argentina_broker_unavailable',
      httpStatus: brokerResponse.status,
      brokerErrorCode,
    }
  }

  const brokerResult = await brokerResponse.json().catch(() => null) as {
    success?: boolean
    data?: { id?: string; init_point?: string; currency?: string }
  } | null

  const id = typeof brokerResult?.data?.id === 'string' ? brokerResult.data.id.trim() : ''
  const initPoint = typeof brokerResult?.data?.init_point === 'string'
    ? brokerResult.data.init_point.trim()
    : ''

  if (
    brokerResult?.success !== true ||
    brokerResult.data?.currency !== 'ARS' ||
    !id ||
    !initPoint.startsWith('https://')
  ) {
    return {
      ok: false,
      code: 'argentina_broker_response_invalid',
    }
  }

  return {
    ok: true,
    id,
    init_point: initPoint,
    currency: 'ARS',
  }
}

/**
 * Direct market-specific token lookup for Edge runtimes that talk directly
 * to Mercado Pago (e.g., Brazil MLB checkout or legacy webhook verification).
 *
 * Strictly fail-closed: never falls back to a generic `MERCADOPAGO_ACCESS_TOKEN`.
 * For Argentina checkout creation, callers MUST use `resolveMercadoPagoMarketExecution`
 * + `createArgentinaBrokerPreference` (`autamedica-companies` broker).
 */
export function getMercadoPagoMarketToken(
  currency: BillingCurrency,
  getSecret: (name: string) => string | undefined = (name) => Deno.env.get(name),
): string | null {
  const name = currency === 'BRL' ? 'MERCADOPAGO_ACCESS_TOKEN_BR' : 'MERCADOPAGO_ACCESS_TOKEN_AR'
  return getSecret(name)?.trim() || null
}
