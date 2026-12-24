import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import { internalError, jsonOk, unauthorized } from '@/lib/api-helpers'
import { resolvePatientContext } from '@/lib/patients/api/patient-context'
import { listPatientPayments } from '@/lib/patients/services/patient-payments.service'
import { createAstroAdminClient } from '@/lib/supabase'

export const prerender = false

export const GET: APIRoute = async ({ request, locals }) => {
  const context = await resolvePatientContext(request, locals)
  if (!context) return unauthorized()

  try {
    const admin = createAstroAdminClient(locals.runtime?.env) as unknown as SupabaseClient
    const history = await listPatientPayments(admin, context.patientId)
    return jsonOk(history)
  } catch (error) {
    logger.error('[patients/payments] GET error', {
      patientId: context.patientId,
      error: error instanceof Error ? error.message : String(error),
    })
    return internalError('failed_to_load_patient_payments')
  }
}
