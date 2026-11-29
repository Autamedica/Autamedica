import type { APIRoute } from 'astro'
import { withAuthRole, isAuthed } from '@/lib/api-auth'
import { badRequest, internalError, jsonOk } from '@/lib/api-helpers'
import { createAstroAdminClient } from '@/lib/supabase'
import { refundPharmacyDispatchPayment } from '@/lib/pharmacy/payments/refunds'

export const prerender = false

export const POST: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, ['admin', 'platform_admin'], locals)
  if (!isAuthed(auth)) return auth

  const body = await request.json().catch(() => null) as {
    requestId?: string
    paymentId?: string
    reason?: string
  } | null
  if (!body?.requestId || !body.paymentId || typeof body.reason !== 'string') {
    return badRequest('pharmacy_refund_request_payment_and_reason_required')
  }

  try {
    const admin = createAstroAdminClient(locals.runtime?.env) as any
    const result = await refundPharmacyDispatchPayment(admin, locals.runtime?.env, {
      requestId: body.requestId,
      paymentId: body.paymentId,
      actorId: auth.user.id,
      reason: body.reason,
    })
    return jsonOk(result)
  } catch (error) {
    if (error instanceof Error
      && error.message === 'pharmacy_refund_argentina_requires_separate_authorization') {
      return badRequest(error.message)
    }
    return internalError(error instanceof Error ? error.message : 'pharmacy_refund_failed')
  }
}
