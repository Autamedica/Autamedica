import type { APIRoute } from 'astro'
import { logger } from '@autamedica/shared'
import { createAstroAdminClient } from '@/lib/supabase'
import { badRequest, internalError, jsonFail, jsonOk, serviceUnavailable } from '@/lib/api-helpers'
import { resolveGuestSecret } from '@/lib/runtime-env'
import { issuePharmacySession } from '@/lib/pharmacy/guest-session'
import { CreatePharmacyRequestSchema } from '@/lib/pharmacy/types'
import { PharmacyGuestRateLimited, pharmacyOnDemandService } from '@/lib/pharmacy/services/pharmacy-on-demand.service'

export const POST: APIRoute = async ({ request, locals, cookies }) => {
  try {
    const body = (await request.json().catch(() => null)) as unknown
    const parsed = CreatePharmacyRequestSchema.safeParse(body)

    if (!parsed.success) {
      const firstError = parsed.error.issues[0]?.message || 'Datos de solicitud inválidos'
      return badRequest(firstError)
    }

    const secret = resolveGuestSecret(locals.runtime?.env)
    if (!secret) return serviceUnavailable('guest_session_unavailable')
    const admin = createAstroAdminClient(locals.runtime?.env)
    const result = await pharmacyOnDemandService.createRequest(admin, parsed.data)

    const handle = issuePharmacySession(cookies, result.request.id, secret)
    return jsonOk({ ...result, request: { ...result.request, id: handle } })
  } catch (error) {
    if (error instanceof PharmacyGuestRateLimited) return jsonFail('RATE_LIMITED', 'guest_rate_limited', 429)
    logger.error('[api/pharmacy/on-demand/request] POST error')
    return internalError('Error al crear solicitud de consulta en farmacia')
  }
}
