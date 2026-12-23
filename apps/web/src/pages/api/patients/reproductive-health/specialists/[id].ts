import type { APIRoute } from 'astro'
import { forbidden, jsonOk, internalError, unauthorized, notFound } from '@/lib/api-helpers'
import { resolvePrivatePatientContext } from '@/lib/patients/api/patient-context'
import { auditPatientAccess } from '@/lib/patients/api/private-access'
import { createAstroAdminClient } from '@/lib/supabase'
import { reproductiveHealthService } from '@/lib/patients/services/reproductive-health.service'

export const GET: APIRoute = async ({ request, locals, params }) => {
  const context = await resolvePrivatePatientContext(request, locals)
  if (!context) return unauthorized()

  try {
    const admin = createAstroAdminClient(locals.runtime?.env)
    await auditPatientAccess(admin, context, 'reproductive', 'self_access')
    const specialist = await reproductiveHealthService.getSpecialistById(
      admin,
      params.id ?? '',
      context.careCountry,
    )
    if (!specialist) return notFound('specialist_not_found')
    return jsonOk(specialist)
  } catch {
    return internalError()
  }
}

export const PATCH: APIRoute = async ({ request, locals }) => {
  const context = await resolvePrivatePatientContext(request, locals)
  if (!context) return unauthorized()
  // Patients cannot mutate specialist availability through a patient endpoint.
  return forbidden('specialist_update_forbidden')
}
