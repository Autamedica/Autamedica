import type { APIRoute } from 'astro'
import { logger } from '@autamedica/shared'
import { DOCTOR_ROLES, isAuthed, withAuthRole } from '@/lib/api-auth'
import { badRequest, jsonFail, jsonOk } from '@/lib/api-helpers'
import {
  type VademecumRpcClient,
  getValidationQueueAndCoverage,
  isValidationFailure,
  mapValidationRpcError,
  parseQueueParams,
} from '@/lib/doctors/services/vademecum-validation.service'

export const GET: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, DOCTOR_ROLES, locals)
  if (!isAuthed(auth)) return auth

  const url = new URL(request.url)
  const parsed = parseQueueParams(url.searchParams)
  if (isValidationFailure(parsed)) return badRequest(parsed.error)

  try {
    const rpcClient = auth.supabase as unknown as VademecumRpcClient
    const { queue, coverage, error } = await getValidationQueueAndCoverage(rpcClient, parsed.value)
    if (error) {
      const mapped = mapValidationRpcError(error)
      if (mapped.status >= 500) {
        logger.error('[api/doctors/vademecum/queue] GET RPC error', {
          rpcCode: error.code ?? null,
          rpcMessage: error.message ?? null,
          mappedCode: mapped.code,
          mappedStatus: mapped.status,
        })
      }
      return jsonFail(mapped.code, mapped.message, mapped.status)
    }
    return jsonOk({ queue, coverage })
  } catch (err) {
    logger.error('[api/doctors/vademecum/queue] GET error', err)
    return jsonFail('INTERNAL', 'vademecum_validation_error', 500)
  }
}
