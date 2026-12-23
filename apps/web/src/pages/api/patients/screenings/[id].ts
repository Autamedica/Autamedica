import type { APIRoute } from 'astro'
import { jsonOk, badRequest, internalError, notFound, unauthorized } from '@/lib/api-helpers'
import { resolvePrivatePatientContext } from '@/lib/patients/api/patient-context'
import { auditPatientAccess } from '@/lib/patients/api/private-access'
import { createAstroAdminClient } from '@/lib/supabase'
import { preventiveScreeningsService } from '@/lib/patients/services/preventive-screenings.service'

export const PATCH: APIRoute = async ({ request, locals, params }) => {
  const context = await resolvePrivatePatientContext(request, locals)
  if (!context) return unauthorized()

  const body = await request.json().catch(() => null) as {
    action?: string
    completedDate?: string
    resultSummary?: string
    notes?: string
    reason?: string
  } | null
  const action = body?.action

  if (action !== 'complete' && action !== 'cancel' && action !== 'not_applicable') {
    return badRequest('Invalid action. Expected "complete", "not_applicable", or "cancel"')
  }

  const patientScreeningId = params.id?.trim() ?? ''
  if (!patientScreeningId) {
    return badRequest('id is required')
  }

  try {
    const admin = createAstroAdminClient(locals.runtime?.env)
    await auditPatientAccess(admin, context, 'screenings', 'self_update')

    let result: unknown = null
    if (action === 'complete') {
      result = await preventiveScreeningsService.completeScreening(admin, context.patientId, patientScreeningId, {
        completedDate: typeof body?.completedDate === 'string' ? body.completedDate : undefined,
        notes: typeof body?.notes === 'string' ? body.notes.slice(0, 400) : undefined,
        resultSummary: typeof body?.resultSummary === 'string' ? body.resultSummary.slice(0, 500) : undefined,
      })
    } else if (action === 'not_applicable') {
      const reason = typeof body?.reason === 'string' ? body.reason.trim().slice(0, 300) : ''
      if (!reason) return badRequest('reason is required')
      result = await preventiveScreeningsService.markNotApplicable(admin, context.patientId, patientScreeningId, reason)
    } else {
      result = await preventiveScreeningsService.cancelScreening(admin, context.patientId, patientScreeningId)
    }

    if (!result) return notFound('screening_not_found')
    return jsonOk(result)
  } catch {
    return internalError()
  }
}
