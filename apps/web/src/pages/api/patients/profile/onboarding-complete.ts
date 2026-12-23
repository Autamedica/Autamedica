import type { APIRoute } from 'astro'
import { getUserIdFromRequest } from '@/lib/patients/api/auth'
import { createAstroAdminClient } from '@/lib/supabase'
import { logger } from '@autamedica/shared'
import { profileService } from '@/lib/patients/services/profile.service'
import { conflict, jsonOk, unauthorized, internalError } from '@/lib/api-helpers'
import { isCareCountry } from '@/lib/patients/care-country'
import { normalizeIsoBaseCountry } from '@/lib/admin/country-qa-governance'

export const POST: APIRoute = async ({ request, locals }) => {
  const userId = await getUserIdFromRequest(request)
  if (!userId) return unauthorized()

  try {
    const admin = createAstroAdminClient(locals.runtime?.env)
    const [{ data: patient }, { data: profile }] = await Promise.all([
      admin.from('patients').select('care_country').eq('user_id', userId).maybeSingle(),
      admin.from('profiles').select('residence_country_code').eq('user_id', userId).maybeSingle(),
    ])

    const hasValidBaseCountry =
      isCareCountry(patient?.care_country) ||
      Boolean(normalizeIsoBaseCountry(profile?.residence_country_code))

    if (!hasValidBaseCountry) {
      return conflict('base_country_required')
    }

    await profileService.completeOnboarding(admin, admin, userId)
    return jsonOk(null)
  } catch (err) {
    logger.error('[profile/onboarding-complete/POST]', err)
    return internalError()
  }
}
