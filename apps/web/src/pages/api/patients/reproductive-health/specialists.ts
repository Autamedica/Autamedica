import type { APIRoute } from 'astro'
import { jsonOk, internalError, unauthorized } from '@/lib/api-helpers'
import { resolvePrivatePatientContext } from '@/lib/patients/api/patient-context'
import { auditPatientAccess } from '@/lib/patients/api/private-access'
import { createAstroAdminClient } from '@/lib/supabase'
import { reproductiveHealthService } from '@/lib/patients/services/reproductive-health.service'
import type { ReproductiveHealthSpecialtyType } from '@autamedica/types'

export const GET: APIRoute = async ({ request, locals }) => {
  const context = await resolvePrivatePatientContext(request, locals)
  if (!context) return unauthorized()

  const url = new URL(request.url)
  const rawSpecialty = url.searchParams.get('specialty') ?? undefined
  const filters = {
    specialty: rawSpecialty as ReproductiveHealthSpecialtyType | undefined,
    availableOnly: url.searchParams.get('availableOnly') === 'true',
    certifiedIveIle: url.searchParams.get('certifiedOnly') === 'true',
    careCountry: context.careCountry,
  }

  try {
    const admin = createAstroAdminClient(locals.runtime?.env)
    await auditPatientAccess(admin, context, 'reproductive', 'self_access')
    const data = await reproductiveHealthService.listSpecialists(admin, filters)
    return jsonOk(data)
  } catch {
    return internalError()
  }
}
