import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import { createAstroAdminClient } from '@/lib/supabase'
import { badRequest, conflict, forbidden, internalError, jsonOk, notFound, serviceUnavailable, unauthorized } from '@/lib/api-helpers'
import { withAuth, isAuthed } from '@/lib/api-auth'
import { callSessionBackendService } from '@/lib/calls/services/call-session.backend'
import { verifyGuestToken } from '@/lib/calls/lib/guest-token'
import { resolveGuestSecret } from '@/lib/runtime-env'
import { checkJordanMediaAccess } from '@/lib/pharmacy/payments/jordan-media-access'
import { verifyGuestDispatchAccess } from '@/lib/calls/lib/guest-dispatch-access'



function extractBearerToken(request: Request): string | null {
  const header = request.headers.get('authorization')
  if (!header?.startsWith('Bearer ')) return null
  return header.slice(7)
}

export const GET: APIRoute = async ({ request, params, locals }) => {
  const roomId = params.roomId?.trim()
  if (!roomId) return badRequest('missing_room_id')

  try {
    const bearerToken = extractBearerToken(request)

    // Guest path: verify JWT token instead of Supabase session
    if (bearerToken) {
      const secret = resolveGuestSecret(locals.runtime?.env)
      if (!secret) {
        logger.error('[calls/bootstrap/GET] GUEST_TOKEN_SECRET missing or invalid')
        return serviceUnavailable('guest_token_not_configured')
      }

      const guest = await verifyGuestToken(bearerToken, secret)
      if (!guest) return unauthorized()

      if (guest.roomId !== roomId) return forbidden('call_access_denied')
      const admin = createAstroAdminClient(locals.runtime?.env)
      const dispatchAccess = await verifyGuestDispatchAccess(admin, guest)
      if (dispatchAccess.kind === 'forbidden') return forbidden('call_access_denied')
      if (dispatchAccess.kind === 'conflict') return conflict(dispatchAccess.message)
      const runtimeEnv = locals.runtime?.env as Record<string, unknown> | undefined
      const result = await callSessionBackendService.getGuestBootstrap(
        admin, roomId, guest, bearerToken, dispatchAccess.dispatchRequestId, runtimeEnv,
      )

      if (result.kind === 'not_found') return notFound('call_not_found')
      if (result.kind === 'conflict') return conflict(result.message)
      if (result.kind === 'forbidden') return forbidden('call_access_denied')
      if (await checkJordanMediaAccess(admin as unknown as SupabaseClient, roomId) !== 'allowed') {
        return conflict('brazil_pharmacy_payment_required')
      }

      return jsonOk(result.data)
    }

    // Authenticated path: standard Supabase session
    const auth = await withAuth(request, locals)
    if (!isAuthed(auth)) return auth

    const admin = createAstroAdminClient(locals.runtime?.env)
    const result = await callSessionBackendService.getBootstrap(admin, roomId, auth.user.id)

    if (result.kind === 'not_found') return notFound('call_not_found')
    if (result.kind === 'conflict') return conflict(result.message)
    if (result.kind === 'forbidden') return forbidden('call_access_denied')
    if (await checkJordanMediaAccess(admin as unknown as SupabaseClient, roomId) !== 'allowed') {
      return conflict('jordan_payment_required')
    }

    return jsonOk(result.data)
  } catch (err) {
    logger.error('[calls/bootstrap/GET]', err)
    return internalError()
  }
}
