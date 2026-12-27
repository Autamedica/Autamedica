import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import { primeRuntimeEnv } from '@/lib/runtime-env'
import { createAstroAdminClient } from '@/lib/supabase'
import { createMercadoPagoBrokerHeaders } from '@/lib/payments/mercadopago-broker-signature'
import {
  ARGENTINA_MERCADOPAGO_BROKER_PATH,
  ARGENTINA_MERCADOPAGO_BROKER_URL,
} from '@/lib/payments/billing-currency'
import {
  paymentReconciliationService,
  type WebhookEventRecordResult,
} from '@/lib/payments/reconciliation.service'
import {
  classifyVerifiedArgentinaPayment,
  isPermanentArgentinaReconciliationError,
  reconcileClassifiedArgentinaPayment,
  type VerifiedArgentinaPayment,
} from '@/lib/payments/argentina-verified-payment-reconciliation'
import { badRequest, jsonOk, serviceUnavailable } from '@/lib/api-helpers'

export const prerender = false

/**
 * Argentina (MLA) Mercado Pago notification receiver, hosted on
 * paciente.autamedica.com (ADR-0004).
 *
 * The notification payload is untrusted: only `type=payment` plus a numeric
 * id is accepted, a minimized receipt is persisted before any processing, and
 * the payment is verified authoritatively against MLA through the HMAC broker
 * on empresa.autamedica.com (`verify_webhook_payment`). This route never reads
 * Mercado Pago credentials, so the patient portal MLB token cannot be used for
 * Argentine payments.
 */

const PAYMENT_ID = /^\d{1,20}$/
const SAFE_EVENT_TOKEN = /^[a-z][a-z0-9_.-]{0,63}$/i
const SAFE_REQUEST_ID = /^[a-z0-9][a-z0-9_.:-]{3,127}$/i
const BROKER_TIMEOUT_MS = 12000

type ProcessingStatus = 'processed' | 'ignored_duplicate' | 'ignored_out_of_order' | 'failed'

interface BrokerVerificationData {
  found?: boolean
  verified?: boolean
  reason?: string
  domain?: string
  currency?: string
  account?: { country_id?: string; site_id?: string }
  payment?: VerifiedArgentinaPayment
}

function errorDetails(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error)
}

function safeEventToken(value: unknown): string | null {
  return typeof value === 'string' && SAFE_EVENT_TOKEN.test(value.trim()) ? value.trim() : null
}

function createAuditAdminClient(
  runtimeEnv?: Record<string, unknown> | null,
): { client: SupabaseClient | null; detail: string | null } {
  try {
    const client = createAstroAdminClient(runtimeEnv) as unknown as SupabaseClient | null
    if (!client || typeof (client as unknown as { rpc?: unknown }).rpc !== 'function') {
      return { client: null, detail: 'admin_client_unavailable' }
    }
    return { client, detail: null }
  } catch (error) {
    return { client: null, detail: errorDetails(error) }
  }
}

async function completeWebhookEvent(
  admin: SupabaseClient,
  eventId: string,
  status: ProcessingStatus,
  errorDetail?: string | null,
): Promise<void> {
  try {
    await paymentReconciliationService.completeWebhookEvent(admin, eventId, status, errorDetail ?? null)
  } catch (error) {
    logger.error('[argentina-webhook] Could not finalize webhook receipt', {
      eventId,
      status,
      details: errorDetails(error),
    })
  }
}

export const POST: APIRoute = async ({ request, locals }) => {
  const runtimeEnv = locals.runtime?.env
  primeRuntimeEnv(runtimeEnv)

  const rawBody = await request.text()
  let payload: { type?: unknown; action?: unknown; live_mode?: unknown; data?: { id?: unknown } | null }
  try {
    payload = rawBody.trim() ? JSON.parse(rawBody) as typeof payload : {}
  } catch {
    return badRequest('invalid_json')
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) payload = {}

  const url = new URL(request.url)
  const rawType = typeof payload.type === 'string'
    ? payload.type.trim()
    : (url.searchParams.get('type')?.trim() ?? '')
  const payloadData = payload.data && typeof payload.data === 'object' ? payload.data : null
  const rawPaymentId = payloadData?.id != null
    ? String(payloadData.id).trim()
    : (url.searchParams.get('data.id')?.trim() ?? '')
  const eventType = safeEventToken(rawType) ?? 'unknown'
  const action = safeEventToken(payload.action)
  const isPaymentEvent = eventType === 'payment' && PAYMENT_ID.test(rawPaymentId)
  const dataId = PAYMENT_ID.test(rawPaymentId) ? rawPaymentId : (rawPaymentId ? 'invalid' : 'missing')
  const rawRequestId = request.headers.get('x-request-id')?.trim() ?? ''
  const requestId = SAFE_REQUEST_ID.test(rawRequestId) ? rawRequestId : null

  // 1) Persist a minimized, PII-free receipt before doing anything else.
  const audit = createAuditAdminClient(runtimeEnv)
  if (!audit.client) {
    logger.error('[argentina-webhook] Audit client unavailable; returning 503 for MP retry', {
      dataId,
      details: audit.detail,
    })
    return serviceUnavailable('argentina_webhook_audit_unavailable')
  }
  const admin = audit.client

  let recorded: WebhookEventRecordResult
  try {
    recorded = await paymentReconciliationService.recordWebhookEvent(admin, {
      provider: 'mercadopago',
      requestId,
      eventType,
      dataId,
      action,
      paymentDomain: 'unknown',
      rawPayload: {
        type: eventType,
        action,
        live_mode: typeof payload.live_mode === 'boolean' ? payload.live_mode : null,
      },
    })
  } catch (error) {
    logger.error('[argentina-webhook] Could not persist webhook receipt; returning 503 for MP retry', {
      dataId,
      details: errorDetails(error),
    })
    return serviceUnavailable('argentina_webhook_audit_unavailable')
  }
  const eventId = recorded.eventId
  if (!eventId) {
    logger.error('[argentina-webhook] Webhook receipt returned no event id; returning 503 for MP retry', { dataId })
    return serviceUnavailable('argentina_webhook_audit_unavailable')
  }

  if (!isPaymentEvent) {
    await completeWebhookEvent(admin, eventId, 'ignored_out_of_order', 'non_payment_event_or_invalid_id')
    return jsonOk({ received: true, ignored: true, reason: 'non_payment_event_or_invalid_id' })
  }
  const paymentId = rawPaymentId

  if (recorded.isDuplicate && recorded.processingStatus === 'processed') {
    logger.info('[argentina-webhook] Duplicate webhook delivery ignored idempotently', {
      eventId,
      paymentId,
      duplicateCount: recorded.duplicateCount,
    })
    return jsonOk({ received: true, ignored: true, reason: 'duplicate_webhook_event' })
  }

  // 2) Authoritative verification against MLA through the company broker.
  let brokerResponse: Response
  try {
    const brokerBody = JSON.stringify({ action: 'verify_webhook_payment', paymentId })
    const headers = await createMercadoPagoBrokerHeaders(
      'POST',
      ARGENTINA_MERCADOPAGO_BROKER_PATH,
      brokerBody,
      runtimeEnv,
    )
    brokerResponse = await fetch(ARGENTINA_MERCADOPAGO_BROKER_URL, {
      method: 'POST',
      headers,
      body: brokerBody,
      signal: AbortSignal.timeout(BROKER_TIMEOUT_MS),
    })
  } catch (error) {
    const detail = `argentina_broker_unreachable: ${errorDetails(error)}`
    await completeWebhookEvent(admin, eventId, 'failed', detail)
    logger.error('[argentina-webhook] MLA broker unreachable; returning 503 for MP retry', { paymentId, details: detail })
    return serviceUnavailable('argentina_broker_unavailable')
  }

  if (!brokerResponse.ok) {
    const brokerError = await brokerResponse.json().catch(() => null) as { error?: { message?: unknown } } | null
    const brokerMessage = typeof brokerError?.error?.message === 'string' ? brokerError.error.message : 'unknown'
    if (brokerResponse.status === 400) {
      const detail = `argentina_broker_rejected_http_400: ${brokerMessage}`
      await completeWebhookEvent(admin, eventId, 'failed', detail)
      logger.warn('[argentina-webhook] MLA broker rejected verification request', { paymentId, details: detail })
      return jsonOk({ received: true, ignored: true, reason: 'argentina_broker_rejected_request' })
    }
    const detail = `argentina_broker_unavailable_http_${brokerResponse.status}: ${brokerMessage}`
    await completeWebhookEvent(admin, eventId, 'failed', detail)
    logger.error('[argentina-webhook] MLA broker unavailable; returning 503 for MP retry', { paymentId, details: detail })
    return serviceUnavailable('argentina_broker_unavailable')
  }

  const brokerPayload = await brokerResponse.json().catch(() => null) as { data?: BrokerVerificationData } | null
  const verification = brokerPayload?.data
  const hasValidVerificationShape = Boolean(verification) && typeof verification?.found === 'boolean'
  if (!verification || !hasValidVerificationShape) {
    await completeWebhookEvent(admin, eventId, 'failed', 'argentina_broker_response_invalid')
    logger.error('[argentina-webhook] MLA broker returned an unexpected body; returning 503 for MP retry', { paymentId })
    return serviceUnavailable('argentina_broker_response_invalid')
  }

  if (!verification.found || verification.verified !== true) {
    const reason = verification.found
      ? `mla_evidence_invalid: ${verification.reason ?? 'unknown'}`
      : (verification.reason ?? 'provider_payment_not_found')
    await completeWebhookEvent(admin, eventId, 'failed', reason)
    logger.warn('[argentina-webhook] MLA did not provide reconcilable evidence', { paymentId, reason })
    return jsonOk({ received: true, ignored: true, reason })
  }

  // Defense in depth: the broker evidence must confirm AR/MLA account, match
  // the notified id and ARS currency, and satisfy local domain rules.
  const evidence = verification.payment
  const evidenceMatches =
    verification.currency === 'ARS' &&
    verification.account?.country_id === 'AR' &&
    verification.account?.site_id === 'MLA' &&
    evidence?.currency_id === 'ARS' &&
    String(evidence?.id ?? '') === paymentId
  const classified = evidenceMatches
    ? classifyVerifiedArgentinaPayment(evidence)
    : { ok: false as const, reason: 'mla_evidence_inconsistent' }
  if (classified.ok === false || classified.domain !== verification.domain) {
    const reason = classified.ok === false ? classified.reason : 'mla_evidence_domain_mismatch'
    await completeWebhookEvent(admin, eventId, 'failed', reason)
    logger.warn('[argentina-webhook] MLA evidence failed local validation', { paymentId, reason })
    return jsonOk({ received: true, ignored: true, reason })
  }

  // 3) Reconcile only with MLA evidence and the existing domain rules.
  try {
    const result = await reconcileClassifiedArgentinaPayment(admin, classified)
    if (!result.handled) {
      const reason = result.reason ?? 'reconciliation_unhandled'
      await completeWebhookEvent(admin, eventId, 'failed', reason)
      logger.warn('[argentina-webhook] Reconciliation did not apply MLA payment', {
        paymentId,
        domain: classified.domain,
        reason,
      })
      return jsonOk({ received: true, handled: false, domain: classified.domain, reason })
    }
    await completeWebhookEvent(admin, eventId, 'processed')
    return jsonOk({
      received: true,
      handled: true,
      domain: classified.domain,
      ...(typeof result.credited === 'boolean' ? { credited: result.credited } : {}),
      ...(result.reason ? { reason: result.reason } : {}),
    })
  } catch (error) {
    const details = errorDetails(error)
    if (isPermanentArgentinaReconciliationError(error)) {
      const reason = `reconciliation_rejected_evidence: ${details}`
      await completeWebhookEvent(admin, eventId, 'failed', reason)
      logger.warn('[argentina-webhook] Reconciliation rejected MLA evidence permanently', {
        paymentId,
        domain: classified.domain,
        details,
      })
      return jsonOk({ received: true, handled: false, domain: classified.domain, reason: 'reconciliation_rejected_evidence' })
    }
    const detail = `reconciliation_transient: ${details}`
    await completeWebhookEvent(admin, eventId, 'failed', detail)
    logger.error('[argentina-webhook] Transient reconciliation failure; returning 503 for MP retry', {
      paymentId,
      domain: classified.domain,
      details,
    })
    return serviceUnavailable('argentina_payment_reconciliation_unavailable')
  }
}
