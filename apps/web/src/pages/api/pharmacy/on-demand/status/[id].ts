import type { APIRoute } from 'astro'
import { logger, BASE_URL_BY_ROLE } from '@autamedica/shared'
import { createAstroAdminClient } from '@/lib/supabase'
import { badRequest, internalError, jsonFail, jsonOk, notFound } from '@/lib/api-helpers'
import { readPharmacySession } from '@/lib/pharmacy/guest-session'
import { PharmacyGuestRateLimited, pharmacyOnDemandService } from '@/lib/pharmacy/services/pharmacy-on-demand.service'

export const GET: APIRoute = async ({ request, params, locals, cookies }) => {
  const requestId = params.id?.trim()
  if (!requestId) return badRequest('missing_request_id')

  const session = readPharmacySession(cookies, requestId, locals.runtime?.env)
  if (!session) return notFound('Solicitud no encontrada')

  try {
    const admin = createAstroAdminClient(locals.runtime?.env)
    const siteUrl = (locals.runtime?.env?.PUBLIC_SITE_URL as string) || BASE_URL_BY_ROLE['patient']
    const origin = siteUrl ? new URL(siteUrl).origin : new URL(request.url).origin

    const status = await pharmacyOnDemandService.getRequestStatus(admin, session, origin)

    if (!status) {
      return notFound('Solicitud no encontrada')
    }

    return jsonOk({ ...status, id: requestId })
  } catch (error) {
    if (error instanceof PharmacyGuestRateLimited) return jsonFail('RATE_LIMITED', 'guest_rate_limited', 429)
    logger.error('[api/pharmacy/on-demand/status/[id]] GET error')
    return internalError('Error al consultar estado de la solicitud')
  }
}
