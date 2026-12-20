import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import { createAstroAdminClient } from '@/lib/supabase'
import { badRequest, internalError, jsonFail, jsonOk, unauthorized } from '@/lib/api-helpers'
import { verifyGuestToken } from '@/lib/calls/lib/guest-token'
import { resolveGuestSecret } from '@/lib/runtime-env'
import { readPharmacySession } from '@/lib/pharmacy/guest-session'
import { PharmacyGuestRateLimited, pharmacyOnDemandService } from '@/lib/pharmacy/services/pharmacy-on-demand.service'

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/**
 * POST /api/pharmacy/on-demand/cancel
 *
 * A consultation handle requires its signed cookie. Gen-2 dispatch instead
 * requires an authenticated owner or a valid, room-bound guest token.
 */
export const POST: APIRoute = async ({ request, locals, cookies }) => {
  try {
    const body = await request.json().catch(() => null)
    const requestId = typeof body?.requestId === 'string' ? body.requestId.trim() : ''
    const guestToken = typeof body?.accessToken === 'string' ? body.accessToken.trim() : ''

    if (!UUID_REGEX.test(requestId)) return badRequest('invalid_request_id')

    const session = readPharmacySession(cookies, requestId, locals.runtime?.env)
    if (session !== undefined) {
      if (!session) return unauthorized('request_not_authorized')
      const admin = createAstroAdminClient(locals.runtime?.env)
      const cancelled = await pharmacyOnDemandService.cancelRequest(admin, session)
      return jsonOk({ cancelled })
    }

    const sessionUser = (locals as { user?: { id: string } }).user ?? locals.session?.user
    if (!sessionUser?.id && !guestToken) return unauthorized('request_not_authorized')

    // dispatch_offers is not yet represented in the generated database types.
    const admin = createAstroAdminClient(locals.runtime?.env) as unknown as SupabaseClient
    const { data: existing, error: readError } = await admin
      .from('pharmacy_dispatch_requests')
      .select('id, cloudflare_room_id, requested_by_user_id, status, search_started_at, created_at')
      .eq('id', requestId)
      .maybeSingle()

    // A missing request and an unauthorized request must not reveal identifiers.
    if (readError || !existing) return unauthorized('request_not_authorized')

    const ownerAuthorized = Boolean(
      sessionUser?.id && existing.requested_by_user_id && sessionUser.id === existing.requested_by_user_id,
    )

    let guestAuthorized = false
    if (!ownerAuthorized && guestToken) {
      const secret = resolveGuestSecret(locals.runtime?.env)
      if (secret) {
        const payload = await verifyGuestToken(guestToken, secret)
        guestAuthorized = existing.requested_by_user_id === null &&
          payload?.callId === existing.id &&
          payload?.roomId === existing.cloudflare_room_id
      }
    }

    if (!ownerAuthorized && !guestAuthorized) return unauthorized('request_not_authorized')

    // A patient can cancel only after the local 15-minute search has elapsed
    // and the current 30-second physician offer is no longer pending.
    const searchStartedAt = new Date(existing.search_started_at ?? existing.created_at).getTime()
    if (!['searching', 'expired'].includes(String(existing.status))
      || !Number.isFinite(searchStartedAt)
      || Date.now() < searchStartedAt + 15 * 60 * 1000) {
      return jsonOk({ cancelled: false, code: 'WAIT_WINDOW_NOT_REACHED' })
    }
    const { data: activeOffer, error: offerError } = await admin
      .from('dispatch_offers')
      .select('id')
      .eq('dispatch_request_id', requestId)
      .eq('status', 'pending')
      .gt('expires_at', new Date().toISOString())
      .maybeSingle()
    if (offerError) return internalError('cancel_failed')
    if (activeOffer) return jsonOk({ cancelled: false, code: 'DOCTOR_OFFER_STILL_ACTIVE' })

    const updateQuery = admin
      .from('pharmacy_dispatch_requests')
      .update({ status: 'cancelled' })
      .eq('id', requestId)
    const scopedUpdate = ownerAuthorized
      ? updateQuery.eq('requested_by_user_id', existing.requested_by_user_id)
      : updateQuery.is('requested_by_user_id', null)
    const { data: updated, error: updateError } = await scopedUpdate
      .in('status', ['searching', 'expired'])
      .select('id')
      .maybeSingle()

    if (updateError) {
      logger.error('[api/pharmacy/on-demand/cancel] update_failed', { code: updateError.code ?? 'UNKNOWN' })
      return internalError('cancel_failed')
    }

    return jsonOk({ cancelled: Boolean(updated?.id) })
  } catch (error) {
    if (error instanceof PharmacyGuestRateLimited) return jsonFail('RATE_LIMITED', 'guest_rate_limited', 429)
    logger.error('[api/pharmacy/on-demand/cancel] unexpected_failure')
    return internalError('cancel_failed')
  }
}
