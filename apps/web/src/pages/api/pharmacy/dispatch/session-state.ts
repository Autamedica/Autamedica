import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import { conflict, internalError } from '@/lib/api-helpers'
import { resolvePatientContext } from '@/lib/patients/api/patient-context'
import { getPharmacyIntakeConfig } from '@/lib/pharmacy/intake-config'
import { resolveAuthenticatedPharmacyCreditState } from '@/lib/pharmacy/patient-credit-recognition'
import { createAstroAdminClient } from '@/lib/supabase'

export const prerender = false

function jsonPrivateOk(data: unknown): Response {
  return new Response(JSON.stringify({ success: true, data }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'private, no-store',
    },
  })
}

/**
 * GET /api/pharmacy/dispatch/session-state
 *
 * Single server-side source of truth for an authenticated patient opening the
 * web guardia/farmacia intake: resolves wallet balance, consultation credits,
 * active paid/pending dispatch request, and saved profile identity without
 * asking for manual DNI + WhatsApp lookup.
 *
 * Unauthenticated visitors receive `{ authenticated: false }` with zero PII.
 */
export const GET: APIRoute = async ({ request, locals }) => {
  const context = await resolvePatientContext(request, locals)
  if (!context) {
    return jsonPrivateOk({ authenticated: false })
  }
  if (!context.careCountry) {
    return conflict('care_country_required')
  }

  try {
    const { pricingByCountry } = await getPharmacyIntakeConfig(locals.runtime?.env)
    const admin = createAstroAdminClient(locals.runtime?.env) as unknown as SupabaseClient
    const state = await resolveAuthenticatedPharmacyCreditState(admin, {
      context,
      careCountry: context.careCountry,
      pricing: pricingByCountry[context.careCountry],
      runtimeEnv: locals.runtime?.env,
    })
    return jsonPrivateOk(state)
  } catch (error) {
    logger.error('[api/pharmacy/dispatch/session-state] GET failed', {
      reason: error instanceof Error ? error.message : 'unknown',
    })
    return internalError('pharmacy_session_state_unavailable')
  }
}
