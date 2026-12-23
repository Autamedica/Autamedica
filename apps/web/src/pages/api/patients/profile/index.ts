import type { APIRoute } from 'astro'
import { resolvePrivatePatientContext } from '@/lib/patients/api/patient-context'
import { auditPatientAccess } from '@/lib/patients/api/private-access'
import { createAstroAdminClient } from '@/lib/supabase'
import { logger } from '@autamedica/shared'
import { profileService } from '@/lib/patients/services/profile.service'
import { jsonOk, unauthorized, badRequest, internalError } from '@/lib/api-helpers'

export const PATCH: APIRoute = async ({ request, locals }) => {
  const context = await resolvePrivatePatientContext(request, locals)
  if (!context) return unauthorized()

  const body = await request.json().catch(() => ({})) as {
    profile?: Record<string, unknown>
    patient?: Record<string, unknown>
  }

  try {
    const db = createAstroAdminClient(locals.runtime?.env)
    await auditPatientAccess(db, context, 'profile', 'self_update')
    const result = await profileService.update(db, context.userId, {
      profile: body.profile,
      patient: body.patient,
    })
    return jsonOk(result)
  } catch (e) {
    if (e instanceof Error && (e as NodeJS.ErrnoException & { code?: string }).code === 'PROFILE_UPDATE_FAILED') {
      return badRequest('profile_update_failed')
    }
    logger.error('[profile/PATCH] update failed')
    return internalError()
  }
}
