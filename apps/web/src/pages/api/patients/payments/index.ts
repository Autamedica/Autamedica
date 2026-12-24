import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import { internalError, unauthorized } from '@/lib/api-helpers'
import { resolvePatientContext } from '@/lib/patients/api/patient-context'
import { getPatientPaymentsOverview } from '@/lib/patients/services/patient-payments.service'
import { createAstroAdminClient } from '@/lib/supabase'

export const prerender = false

export const GET: APIRoute = async ({ request, locals }) => {
  const context = await resolvePatientContext(request, locals)
  if (!context) return unauthorized()

  try {
    const admin = createAstroAdminClient(locals.runtime?.env) as unknown as SupabaseClient
    const overview = await getPatientPaymentsOverview(admin, context.patientId)
    return new Response(JSON.stringify({ success: true, data: overview }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'private, no-store',
      },
    })
  } catch (error) {
    logger.error('[api/patients/payments] GET failed', {
      patientId: context.patientId,
      reason: error instanceof Error ? error.message : 'unknown',
    })
    return internalError('patient_payments_history_unavailable')
  }
}
