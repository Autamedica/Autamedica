import type { APIRoute } from 'astro'
import { jsonOk, badRequest, internalError, unauthorized } from '@/lib/api-helpers'
import { resolvePrivatePatientContext } from '@/lib/patients/api/patient-context'
import { auditPatientAccess } from '@/lib/patients/api/private-access'
import { createAstroAdminClient } from '@/lib/supabase'
import { preventiveScreeningsService } from '@/lib/patients/services/preventive-screenings.service'

export const GET: APIRoute = async ({ request, locals }) => {
  const context = await resolvePrivatePatientContext(request, locals)
  if (!context) return unauthorized()

  try {
    const admin = createAstroAdminClient(locals.runtime?.env)
    await auditPatientAccess(admin, context, 'screenings', 'self_access')
    const locale = locals.locale === 'pt' ? 'pt' : 'es'
    const data = await preventiveScreeningsService.getOverview(admin, context.patientId, locale)
    return jsonOk(data)
  } catch {
    return internalError()
  }
}

export const POST: APIRoute = async ({ request, locals }) => {
  const context = await resolvePrivatePatientContext(request, locals)
  if (!context) return unauthorized()

  const body = await request.json().catch(() => null) as {
    action?: 'schedule' | 'complete' | 'not_applicable'
    screeningId?: string
    scheduledDate?: string
    completedDate?: string
    resultSummary?: string
    notes?: string
    reason?: string
  } | null
  if (!body?.screeningId || typeof body.screeningId !== 'string') {
    return badRequest('screeningId is required')
  }

  const action = body.action ?? 'schedule'

  try {
    const admin = createAstroAdminClient(locals.runtime?.env)
    await auditPatientAccess(admin, context, 'screenings', 'self_update')

    if (action === 'complete') {
      const result = await preventiveScreeningsService.recordCompletedCatalogScreening(
        admin,
        context.patientId,
        body.screeningId,
        {
          completedDate: typeof body.completedDate === 'string' ? body.completedDate : undefined,
          notes: typeof body.notes === 'string' ? body.notes.slice(0, 400) : undefined,
          resultSummary: typeof body.resultSummary === 'string' ? body.resultSummary.slice(0, 500) : undefined,
        },
      )
      return jsonOk(result, 201)
    }

    if (action === 'not_applicable') {
      const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 300) : ''
      if (!reason) return badRequest('reason is required')
      const result = await preventiveScreeningsService.dismissCatalogScreening(
        admin,
        context.patientId,
        body.screeningId,
        reason,
      )
      return jsonOk(result, 201)
    }

    if (!body.scheduledDate || typeof body.scheduledDate !== 'string') {
      return badRequest('scheduledDate is required')
    }

    const result = await preventiveScreeningsService.scheduleScreening(
      admin,
      context.patientId,
      body.screeningId,
      body.scheduledDate,
      typeof body.notes === 'string' ? body.notes.slice(0, 400) : undefined,
    )
    return jsonOk(result, 201)
  } catch {
    return internalError()
  }
}
