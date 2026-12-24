import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import { getRuntimeEnvValue, primeRuntimeEnv } from '@/lib/runtime-env'
import { createAstroAdminClient } from '@/lib/supabase'
import { createMercadoPagoBrokerHeaders } from '@/lib/payments/mercadopago-broker-signature'
import { paymentReconciliationService } from '@/lib/payments/reconciliation.service'
import { badRequest, jsonOk, serviceUnavailable, unauthorized } from '@/lib/api-helpers'

export const prerender = false

const API = 'https://api.mercadopago.com'
const PATIENT_RECONCILIATION_URL = 'https://paciente.autamedica.com/api/ops/mercadopago/verified-argentina-payment'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const PHARMACY_REF = /^pharm:([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i
const PAYMENT_ID = /^\d{1,20}$/

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false
  let mismatch = 0
  for (let index = 0; index < left.length; index += 1) {
    mismatch |= left.charCodeAt(index) ^ right.charCodeAt(index)
  }
  return mismatch === 0
}

async function hmacHex(secret: string, message: string): Promise<string> {
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  )
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(message))
  return Array.from(new Uint8Array(signature), (value) => value.toString(16).padStart(2, '0')).join('')
}

function parseSignature(value: string): { timestamp: string | null; signature: string | null } {
  return value.split(',').reduce((result, part) => {
    const [key, ...valueParts] = part.split('=')
    const entry = valueParts.join('=').trim()
    if (key?.trim() === 'ts') result.timestamp = entry
    if (key?.trim() === 'v1') result.signature = entry
    return result
  }, { timestamp: null, signature: null } as { timestamp: string | null; signature: string | null })
}

function tryCreateAuditAdminClient(runtimeEnv?: Record<string, unknown> | null): SupabaseClient | null {
  try {
    const client = createAstroAdminClient(runtimeEnv) as unknown as SupabaseClient | null
    if (!client || typeof (client as unknown as { rpc?: unknown }).rpc !== 'function') {
      return null
    }
    return client
  } catch {
    return null
  }
}

async function safeRecordWebhookEvent(
  admin: SupabaseClient | null,
  input: {
    requestId: string | null
    eventType: string
    dataId: string
    action?: string | null
    paymentDomain?: 'appointment' | 'pharmacy_dispatch' | 'wallet_topup' | 'subscription' | 'unknown'
    providerStatus?: string | null
    rawPayload?: Record<string, unknown> | null
  },
) {
  if (!admin) return null
  try {
    return await paymentReconciliationService.recordWebhookEvent(admin, {
      provider: 'mercadopago',
      requestId: input.requestId,
      eventType: input.eventType,
      dataId: input.dataId,
      action: input.action ?? null,
      paymentDomain: input.paymentDomain ?? 'unknown',
      providerStatus: input.providerStatus ?? null,
      rawPayload: input.rawPayload ?? null,
    })
  } catch (error) {
    logger.warn('[argentina-webhook] Could not persist webhook receipt', {
      dataId: input.dataId,
      reason: error instanceof Error ? error.message : 'unknown',
    })
    return null
  }
}

async function safeCompleteWebhookEvent(
  admin: SupabaseClient | null,
  eventId: string | null,
  status: 'processed' | 'ignored_duplicate' | 'ignored_out_of_order' | 'failed',
  errorDetail?: string | null,
): Promise<void> {
  if (!admin || !eventId) return
  try {
    await paymentReconciliationService.completeWebhookEvent(admin, eventId, status, errorDetail ?? null)
  } catch (error) {
    logger.warn('[argentina-webhook] Could not finalize webhook receipt', {
      eventId,
      status,
      reason: error instanceof Error ? error.message : 'unknown',
    })
  }
}

/** Argentina-only Mercado Pago webhook; account identity is checked against the MLA credential. */
export const POST: APIRoute = async ({ request, locals }) => {
  primeRuntimeEnv(locals.runtime?.env)
  const rawBody = await request.text()
  let payload: { type?: string; action?: string; live_mode?: boolean; data?: { id?: string | number } }
  try {
    payload = rawBody.trim() ? JSON.parse(rawBody) as typeof payload : {}
  } catch {
    return badRequest('invalid_json')
  }

  const url = new URL(request.url)
  const type = typeof payload.type === 'string'
    ? payload.type.trim()
    : (url.searchParams.get('type')?.trim() ?? '')
  const paymentId = payload.data?.id != null
    ? String(payload.data.id).trim()
    : (url.searchParams.get('data.id')?.trim() ?? '')
  const requestId = request.headers.get('x-request-id')?.trim() || null
  const minimizedMeta = {
    type: type || 'unknown',
    action: typeof payload.action === 'string' ? payload.action : null,
    live_mode: typeof payload.live_mode === 'boolean' ? payload.live_mode : null,
  }
  const admin = tryCreateAuditAdminClient(locals.runtime?.env)

  if (type !== 'payment' || !PAYMENT_ID.test(paymentId)) {
    const recorded = await safeRecordWebhookEvent(admin, {
      requestId,
      eventType: type || 'unknown',
      dataId: paymentId || 'missing',
      action: typeof payload.action === 'string' ? payload.action : null,
      paymentDomain: 'unknown',
      rawPayload: minimizedMeta,
    })
    await safeCompleteWebhookEvent(
      admin,
      recorded?.eventId ?? null,
      'ignored_out_of_order',
      'non_payment_event_or_invalid_id',
    )
    return jsonOk({ received: true, ignored: true, reason: 'non_payment_event_or_invalid_id' })
  }

  const signature = request.headers.get('x-signature') ?? ''
  const parts = parseSignature(signature)
  const webhookSecret = (locals.runtime?.env?.MERCADOPAGO_WEBHOOK_SECRET as string | undefined)
    ?? getRuntimeEnvValue('MERCADOPAGO_WEBHOOK_SECRET')

  let signatureValid = false
  if (webhookSecret && requestId && parts.timestamp && parts.signature) {
    const manifest = 'id:' + paymentId + ';request-id:' + requestId + ';ts:' + parts.timestamp + ';'
    const expected = await hmacHex(webhookSecret, manifest)
    signatureValid = constantTimeEqual(expected, parts.signature.toLowerCase())
  }

  if (!signatureValid) {
    // Persist a PII-free, secret-free audit trace for invalid signatures without reconciling.
    const recorded = await safeRecordWebhookEvent(admin, {
      requestId,
      eventType: type,
      dataId: paymentId,
      action: typeof payload.action === 'string' ? payload.action : null,
      paymentDomain: 'unknown',
      rawPayload: minimizedMeta,
    })
    await safeCompleteWebhookEvent(
      admin,
      recorded?.eventId ?? null,
      'failed',
      'invalid_webhook_signature',
    )
    logger.warn('[argentina-webhook] Rejected invalid webhook signature', {
      paymentId,
      requestIdPresent: Boolean(requestId),
    })
    return unauthorized('mercadopago_webhook_signature_invalid')
  }

  const recorded = await safeRecordWebhookEvent(admin, {
    requestId,
    eventType: type,
    dataId: paymentId,
    action: typeof payload.action === 'string' ? payload.action : null,
    paymentDomain: 'unknown',
    rawPayload: minimizedMeta,
  })
  const webhookEventId = recorded?.eventId ?? null

  if (recorded?.isDuplicate && recorded.processingStatus === 'processed') {
    logger.info('[argentina-webhook] Duplicate webhook delivery ignored idempotently', {
      eventId: recorded.eventId,
      paymentId,
      duplicateCount: recorded.duplicateCount,
    })
    return jsonOk({ received: true, ignored: true, reason: 'duplicate_webhook_event' })
  }

  const token = (locals.runtime?.env?.MERCADOPAGO_ACCESS_TOKEN as string | undefined)
    ?? getRuntimeEnvValue('MERCADOPAGO_ACCESS_TOKEN')
  if (!token) {
    await safeCompleteWebhookEvent(admin, webhookEventId, 'failed', 'argentina_mercadopago_access_not_configured')
    return serviceUnavailable('argentina_mercadopago_access_not_configured')
  }

  try {
    const response = await fetch(API + '/v1/payments/' + encodeURIComponent(paymentId), {
      headers: { Authorization: 'Bearer ' + token },
      signal: AbortSignal.timeout(12000),
    })
    if (!response.ok) {
      if (response.status === 404) {
        await safeCompleteWebhookEvent(admin, webhookEventId, 'failed', 'provider_payment_not_found')
        logger.warn('[argentina-webhook] Provider payment not found on MLA', { paymentId })
        return jsonOk({ received: true, ignored: true, reason: 'provider_payment_not_found' })
      }
      const detail = `argentina_provider_payment_unavailable_http_${response.status}`
      await safeCompleteWebhookEvent(admin, webhookEventId, 'failed', detail)
      logger.error('[argentina-webhook] MLA payment lookup transient failure', {
        paymentId,
        httpStatus: response.status,
      })
      return serviceUnavailable('argentina_provider_payment_unavailable')
    }

    const payment = await response.json() as {
      id?: string | number
      status?: string
      status_detail?: string
      transaction_amount?: number
      transaction_amount_refunded?: number
      fee_details?: Array<{ amount?: number | null; type?: string | null }> | null
      currency_id?: string
      external_reference?: string
      date_approved?: string
      metadata?: Record<string, unknown>
    }
    if (String(payment.id ?? '') !== paymentId || payment.currency_id !== 'ARS') {
      const reason = String(payment.id ?? '') !== paymentId
        ? 'provider_payment_id_mismatch'
        : `non_ars_currency_${String(payment.currency_id ?? 'unknown')}`
      await safeCompleteWebhookEvent(admin, webhookEventId, 'failed', reason)
      logger.warn('[argentina-webhook] Ignored payment due to id/currency mismatch', {
        paymentId,
        currencyId: payment.currency_id ?? 'unknown',
        reason,
      })
      return jsonOk({ received: true, ignored: true, reason })
    }

    const isWalletTopup =
      payment.metadata?.type === 'wallet_topup' ||
      payment.metadata?.payment_type === 'wallet_topup' ||
      (typeof payment.external_reference === 'string' && payment.external_reference.startsWith('wallet_topup:'))
    const isAppointmentPayment =
      payment.metadata?.payment_type === 'appointment' ||
      (typeof payment.external_reference === 'string' && payment.external_reference.startsWith('apt:'))

    let safePayment: Record<string, unknown> | null = null
    if (isWalletTopup) {
      const patientId = typeof payment.metadata?.patient_id === 'string'
        ? payment.metadata.patient_id.trim()
        : ''
      const walletReferenceMatch = /^wallet_topup:([0-9a-f-]{36})$/i.exec(payment.external_reference ?? '')
      const amountCents = typeof payment.transaction_amount === 'number' && Number.isFinite(payment.transaction_amount)
        ? Math.round(payment.transaction_amount * 100)
        : 0
      const metadataAmountCents = Number(payment.metadata?.amount_cents)
      if (
        !UUID.test(patientId) ||
        walletReferenceMatch?.[1]?.toLowerCase() !== patientId.toLowerCase() ||
        !Number.isSafeInteger(amountCents) ||
        amountCents <= 0 ||
        !Number.isSafeInteger(metadataAmountCents) ||
        metadataAmountCents !== amountCents
      ) {
        await safeCompleteWebhookEvent(admin, webhookEventId, 'failed', 'wallet_topup_evidence_invalid')
        logger.warn('[argentina-webhook] Wallet topup evidence invalid', { paymentId })
        return jsonOk({ received: true, ignored: true, reason: 'wallet_topup_evidence_invalid' })
      }

      safePayment = {
        id: String(payment.id),
        status: payment.status ?? 'pending',
        status_detail: payment.status_detail ?? null,
        transaction_amount: payment.transaction_amount ?? 0,
        transaction_amount_refunded: payment.transaction_amount_refunded ?? 0,
        currency_id: 'ARS',
        external_reference: 'wallet_topup:' + patientId,
        date_approved: payment.date_approved ?? null,
        metadata: {
          type: 'wallet_topup',
          payment_type: 'wallet_topup',
          patient_id: patientId,
          amount_cents: amountCents,
          currency: 'ARS',
          country_code: 'AR',
        },
      }
    } else if (isAppointmentPayment) {
      const appointmentId = typeof payment.metadata?.appointment_id === 'string'
        ? payment.metadata.appointment_id.trim()
        : ''
      const referenceMatch = /^apt:([0-9a-f-]{36})$/i.exec(payment.external_reference ?? '')
      if (
        !UUID.test(appointmentId) ||
        referenceMatch?.[1]?.toLowerCase() !== appointmentId.toLowerCase()
      ) {
        await safeCompleteWebhookEvent(admin, webhookEventId, 'failed', 'appointment_evidence_invalid')
        logger.warn('[argentina-webhook] Appointment payment evidence invalid', { paymentId })
        return jsonOk({ received: true, ignored: true, reason: 'appointment_evidence_invalid' })
      }

      safePayment = {
        id: String(payment.id),
        status: payment.status ?? 'pending',
        status_detail: payment.status_detail ?? null,
        transaction_amount: payment.transaction_amount ?? 0,
        transaction_amount_refunded: payment.transaction_amount_refunded ?? 0,
        currency_id: 'ARS',
        external_reference: 'apt:' + appointmentId,
        date_approved: payment.date_approved ?? null,
        metadata: {
          payment_type: 'appointment',
          appointment_id: appointmentId,
          patient_id: typeof payment.metadata?.patient_id === 'string' ? payment.metadata.patient_id : null,
          doctor_id: typeof payment.metadata?.doctor_id === 'string' ? payment.metadata.doctor_id : null,
          currency: 'ARS',
          country_code: 'AR',
        },
      }
    } else {
      const ref = typeof payment.external_reference === 'string' ? payment.external_reference.trim() : ''
      const referenceMatch = PHARMACY_REF.exec(ref)
      const metaPaymentType = typeof payment.metadata?.payment_type === 'string'
        ? payment.metadata.payment_type.trim()
        : ''
      const metaDispatchId = typeof payment.metadata?.dispatch_id === 'string'
        ? payment.metadata.dispatch_id.trim()
        : ''

      if (!referenceMatch) {
        const reason = metaPaymentType === 'pharmacy_consultation' || metaDispatchId
          ? 'pharmacy_external_reference_missing_or_invalid'
          : 'unrecognized_argentina_payment_domain'
        await safeCompleteWebhookEvent(admin, webhookEventId, 'failed', reason)
        logger.warn('[argentina-webhook] Could not map payment to pharmacy dispatch', {
          paymentId,
          status: payment.status ?? 'unknown',
          reason,
        })
        return jsonOk({ received: true, ignored: true, reason })
      }

      const dispatchId = referenceMatch[1].toLowerCase()
      if (
        (metaPaymentType && metaPaymentType !== 'pharmacy_consultation') ||
        (metaDispatchId && metaDispatchId.toLowerCase() !== dispatchId)
      ) {
        await safeCompleteWebhookEvent(admin, webhookEventId, 'failed', 'pharmacy_metadata_external_reference_conflict')
        logger.warn('[argentina-webhook] Conflicting pharmacy metadata and external_reference', {
          paymentId,
          status: payment.status ?? 'unknown',
        })
        return jsonOk({ received: true, ignored: true, reason: 'pharmacy_metadata_external_reference_conflict' })
      }

      safePayment = {
        id: String(payment.id),
        status: payment.status ?? 'pending',
        status_detail: payment.status_detail ?? null,
        transaction_amount: payment.transaction_amount ?? 0,
        transaction_amount_refunded: payment.transaction_amount_refunded ?? 0,
        ...(Array.isArray(payment.fee_details) ? { fee_details: payment.fee_details } : {}),
        currency_id: 'ARS',
        external_reference: 'pharm:' + dispatchId,
        date_approved: payment.date_approved ?? null,
        metadata: { payment_type: 'pharmacy_consultation', dispatch_id: dispatchId },
      }
    }

    const forwardBody = JSON.stringify({ payment: safePayment })
    const pathname = '/api/ops/mercadopago/verified-argentina-payment'
    const headers = await createMercadoPagoBrokerHeaders('POST', pathname, forwardBody, locals.runtime?.env)
    const forwarded = await fetch(PATIENT_RECONCILIATION_URL, {
      method: 'POST',
      headers,
      body: forwardBody,
      signal: AbortSignal.timeout(12000),
    })

    if (!forwarded.ok) {
      const isPermanentRejection = [400, 404, 422].includes(forwarded.status)
      const detail = isPermanentRejection
        ? `forward_permanent_http_${forwarded.status}`
        : `forward_transient_http_${forwarded.status}`
      await safeCompleteWebhookEvent(admin, webhookEventId, 'failed', detail)
      if (isPermanentRejection) {
        logger.warn('[argentina-webhook] Reconciliation rejected payment evidence', {
          paymentId,
          httpStatus: forwarded.status,
        })
        return jsonOk({ received: true, ignored: true, reason: 'reconciliation_rejected_evidence' })
      }
      logger.error('[argentina-webhook] Patient reconciliation unavailable; returning 503 for MP retry', {
        paymentId,
        httpStatus: forwarded.status,
      })
      return serviceUnavailable('patient_payment_reconciliation_unavailable')
    }

    const forwardPayload = await forwarded.json().catch(() => null) as {
      data?: { handled?: boolean; reason?: string }
    } | null
    if (forwardPayload?.data?.handled === false) {
      const reason = forwardPayload.data.reason ?? 'reconciliation_unhandled'
      await safeCompleteWebhookEvent(admin, webhookEventId, 'failed', reason)
      logger.warn('[argentina-webhook] Reconciliation did not apply payment', { paymentId, reason })
      return jsonOk({ received: true, handled: false, reason })
    }

    await safeCompleteWebhookEvent(admin, webhookEventId, 'processed')
    return jsonOk({ received: true, handled: true })
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'argentina_mercadopago_webhook_processing_failed'
    await safeCompleteWebhookEvent(admin, webhookEventId, 'failed', detail)
    logger.error('[argentina-webhook] Transient webhook processing error; returning 503 for MP retry', {
      paymentId,
      reason: detail,
    })
    return serviceUnavailable('argentina_mercadopago_webhook_processing_failed')
  }
}
