import type { APIRoute } from 'astro'
import { logger } from '@autamedica/shared'
import { DOCTOR_ROLES, isAuthed, withAuthRole } from '@/lib/api-auth'
import { jsonFail, jsonOk } from '@/lib/api-helpers'
import { isMissingBoostRpcError } from '@/lib/doctors/lib/vademecum-boost'
import {
  type VademecumRpcClient,
  getValidatorMetrics,
  mapValidationRpcError,
} from '@/lib/doctors/services/vademecum-validation.service'

export const GET: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, DOCTOR_ROLES, locals)
  if (!isAuthed(auth)) return auth

  try {
    const rpcClient = auth.supabase as unknown as VademecumRpcClient
    const { metrics, error } = await getValidatorMetrics(rpcClient)
    if (error) {
      if (isMissingBoostRpcError(error)) {
        logger.warn('[api/doctors/vademecum/metrics] RPC unavailable', {
          rpcCode: error.code ?? null,
          rpcMessage: error.message ?? null,
        })
        return jsonOk({ metrics: null, available: false })
      }
      const mapped = mapValidationRpcError(error)
      if (mapped.status >= 500) {
        logger.error('[api/doctors/vademecum/metrics] GET RPC error', {
          rpcCode: error.code ?? null,
          rpcMessage: error.message ?? null,
          mappedCode: mapped.code,
          mappedStatus: mapped.status,
        })
      }
      return jsonFail(mapped.code, mapped.message, mapped.status)
    }
    return jsonOk({ metrics, available: true })
  } catch (err) {
    logger.error('[api/doctors/vademecum/metrics] GET error', err)
    return jsonFail('INTERNAL', 'vademecum_validation_error', 500)
  }
}
