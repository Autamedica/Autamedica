import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import { createAstroAdminClient } from '@/lib/supabase'
import { verifyMercadoPagoBrokerRequest } from '@/lib/payments/mercadopago-broker-signature'
import {
  ARGENTINA_RECONCILIATION_FAILURE_CODE,
  classifyVerifiedArgentinaPayment,
  reconcileClassifiedArgentinaPayment,
  type VerifiedArgentinaPayment,
} from '@/lib/payments/argentina-verified-payment-reconciliation'
import { badRequest, internalError, jsonOk, unauthorized } from '@/lib/api-helpers'

export const prerender = false

export const POST: APIRoute = async ({ request, locals }) => {
  const rawBody = await request.text()
  if (!await verifyMercadoPagoBrokerRequest(request, rawBody, locals.runtime?.env)) {
    return unauthorized('mercadopago_broker_signature_invalid')
  }

  let body: { payment?: VerifiedArgentinaPayment }
  try {
    body = JSON.parse(rawBody) as typeof body
  } catch {
    return badRequest('invalid_json')
  }

  const classified = classifyVerifiedArgentinaPayment(body.payment)
  if (classified.ok === false) return badRequest(classified.reason)

  try {
    const admin = createAstroAdminClient(locals.runtime?.env) as unknown as SupabaseClient
    const result = await reconcileClassifiedArgentinaPayment(admin, classified)
    // An authenticated MLA payment that does not map to a local record is
    // acknowledged once; transient DB failures still throw/retry.
    return jsonOk({
      received: true,
      handled: result.handled,
      ...(classified.domain === 'wallet_topup' ? { credited: result.credited ?? false } : {}),
      ...(result.reason ? { reason: result.reason } : {}),
    })
  } catch (error) {
    if (classified.domain === 'appointment') {
      logger.error('[verified-argentina-payment] appointment reconciliation failed', {
        appointmentId: classified.appointmentId,
        paymentId: classified.payment.id,
        error: error instanceof Error ? error.message : String(error),
      })
    }
    return internalError(ARGENTINA_RECONCILIATION_FAILURE_CODE[classified.domain])
  }
}
