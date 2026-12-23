import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import { badRequest, internalError, jsonOk, unauthorized } from '@/lib/api-helpers'
import { createAstroAdminClient } from '@/lib/supabase'
import { isProduction } from '@/lib/auth-utils'
import { appointmentPaymentsService } from '@/lib/payments/services/appointment-payments.service'
import { paymentReconciliationService } from '@/lib/payments/reconciliation.service'

export const POST: APIRoute = async ({ request, locals }) => {
  let webhookEventId: string | null = null
  let adminClient: SupabaseClient | null = null

  try {
    const url = new URL(request.url)
    const signature = request.headers.get('x-signature')
    const requestId = request.headers.get('x-request-id')
    const rawBody = await request.text()

    let payload: {
      type?: string
      action?: string
      live_mode?: boolean
      data?: { id?: string }
    }

    try {
      payload = rawBody.trim()
        ? JSON.parse(rawBody) as {
          type?: string
          action?: string
          live_mode?: boolean
          data?: { id?: string }
        }
        : {}
    } catch {
      return badRequest('invalid_json')
    }
    const type = payload.type ?? url.searchParams.get('type') ?? undefined
    const dataId = payload.data?.id != null
      ? String(payload.data.id)
      : url.searchParams.get('data.id') ?? undefined

    if (!dataId || !type) {
      return badRequest('missing_type_or_data_id')
    }

    const isSimulation = dataId === '123456' || payload.data?.id === '123456'

    if (!isSimulation || isProduction()) {
      const isValidSignature = await appointmentPaymentsService.validateWebhookSignature({
        signature,
        requestId,
        dataId,
      })

      if (!isValidSignature) {
        logger.warn('[payments/webhook] Invalid signature')
        return unauthorized('invalid_webhook_signature')
      }
    } else {
      logger.info('[payments/webhook] Bypassing signature check for Mercado Pago simulated test event (data.id: 123456) — non-production only')
    }

    const supabase = createAstroAdminClient(locals.runtime?.env)
    adminClient = supabase as unknown as SupabaseClient

    // Deduplicate and store a PII-minimized webhook receipt before processing.
    const recorded = await paymentReconciliationService.recordWebhookEvent(adminClient, {
      provider: 'mercadopago',
      requestId,
      eventType: type,
      dataId,
      action: payload.action ?? null,
      paymentDomain: 'unknown',
      rawPayload: payload as Record<string, unknown>,
    })
    webhookEventId = recorded.eventId

    if (recorded.isDuplicate && recorded.processingStatus === 'processed') {
      logger.info('[payments/webhook] Duplicate webhook delivery ignored idempotently', {
        eventId: recorded.eventId,
        dataId,
        duplicateCount: recorded.duplicateCount,
      })
      return jsonOk({ received: true, ignored: true, reason: 'duplicate_webhook_event' })
    }

    const result = await appointmentPaymentsService.handleWebhookNotification(
      supabase,
      type,
      dataId,
    )

    if (webhookEventId) {
      const outcome =
        result?.ignored && result.reason?.includes('out_of_order')
          ? 'ignored_out_of_order'
          : result?.ignored && result.reason?.includes('disallowed_regression')
            ? 'ignored_out_of_order'
            : result?.ignored && result.reason?.includes('terminal_state')
              ? 'ignored_out_of_order'
              : result?.ignored && result.reason?.includes('already_in_target_status')
                ? 'ignored_duplicate'
                : 'processed'
      await paymentReconciliationService.completeWebhookEvent(adminClient, webhookEventId, outcome)
    }

    if (result?.ignored) {
      return jsonOk({ received: true, ignored: true, reason: result.reason })
    }

    return jsonOk({ received: true })
  } catch (error) {
    const details = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
    if (webhookEventId && adminClient) {
      await paymentReconciliationService.completeWebhookEvent(adminClient, webhookEventId, 'failed', details)
    }
    logger.error('[payments/webhook] POST error', { error, details })
    return internalError('webhook_processing_failed', { details })
  }
}
