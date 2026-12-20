import type { APIRoute } from 'astro'
import { logger } from '@autamedica/shared'
import { createAstroAdminClient } from '@/lib/supabase'
import { badRequest, internalError, jsonOk } from '@/lib/api-helpers'
import { CreatePharmacyRequestSchema } from '@/lib/pharmacy/types'
import { pharmacyOnDemandService } from '@/lib/pharmacy/services/pharmacy-on-demand.service'

export const POST: APIRoute = async ({ request, locals, cookies }) => {
  try {
    const body = (await request.json().catch(() => null)) as unknown
    const parsed = CreatePharmacyRequestSchema.safeParse(body)

    if (!parsed.success) {
      const firstError = parsed.error.issues[0]?.message || 'Datos de solicitud inválidos'
      return badRequest(firstError)
    }

    const admin = createAstroAdminClient(locals.runtime?.env)
    const result = await pharmacyOnDemandService.createRequest(admin, parsed.data)

    // Keep the guest credential out of the status URL and access logs.
    const handle = crypto.randomUUID()
    cookies.set(`pharmacy_session_${handle}`, result.request.id, {
      path: `/api/pharmacy/on-demand/status/${handle}`,
      httpOnly: true,
      secure: true,
      sameSite: 'strict',
    })
    return jsonOk({ ...result, request: { ...result.request, id: handle } })
  } catch {
    logger.error('[api/pharmacy/on-demand/request] POST error')
    return internalError('Error al crear solicitud de consulta en farmacia')
  }
}
