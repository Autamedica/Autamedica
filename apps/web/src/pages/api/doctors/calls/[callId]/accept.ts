import type { APIRoute } from 'astro'
import { logger } from '@autamedica/shared'
import { withAuthRole, DOCTOR_ROLES, isAuthed } from '@/lib/api-auth'
import { badRequest, conflict, forbidden, internalError, jsonOk, notFound } from '@/lib/api-helpers'

import { createAstroAdminClient } from '@/lib/supabase'
import { acceptCallService } from '@/lib/calls/services/accept-call.service'

export const POST: APIRoute = async ({ params, request, locals }) => {
  const auth = await withAuthRole(request, DOCTOR_ROLES)
  if (!isAuthed(auth)) return auth

  const callId = params.callId?.trim()
  if (!callId) return badRequest('call_id_required')

  try {
    const admin = createAstroAdminClient(locals.runtime?.env)
    const result = await acceptCallService.accept(admin, auth.supabase, {
      doctorUserId: auth.user.id,
      callId,
    })

    if (result.kind === 'not_found') return notFound(result.message)
    if (result.kind === 'forbidden') return forbidden(result.message)
    if (result.kind === 'conflict') return conflict(result.message)

    return jsonOk(result.data)
  } catch (error) {
    logger.error('[doctors/calls/[callId]/accept] POST error', error)
    return internalError()
  }
}
