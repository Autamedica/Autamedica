import type { APIRoute } from 'astro'
import { logger } from '@autamedica/shared'
import { DOCTOR_ROLES, isAuthed, withAuthRole } from '@/lib/api-auth'
import { badRequest, jsonFail, jsonOk } from '@/lib/api-helpers'
import {
  type VademecumRpcClient,
  isValidUuid,
  isValidationFailure,
  mapValidationRpcError,
  recordValidationPeerEvent,
  validatePeerEventPayload,
} from '@/lib/doctors/services/vademecum-validation.service'

export const POST: APIRoute = async ({ params, request, locals }) => {
  const auth = await withAuthRole(request, DOCTOR_ROLES, locals)
  if (!isAuthed(auth)) return auth

  const validationId = String(params.validationId ?? '').trim()
  if (!isValidUuid(validationId)) {
    return badRequest('invalid_validation_id')
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return badRequest('invalid_json_body')
  }

  const parsed = validatePeerEventPayload(body)
  if (isValidationFailure(parsed)) return badRequest(parsed.error)

  try {
    const rpcClient = auth.supabase as unknown as VademecumRpcClient
    const { data, error } = await recordValidationPeerEvent(rpcClient, validationId, parsed.value)
    if (error) {
      const mapped = mapValidationRpcError(error)
      if (mapped.status >= 500) {
        logger.error('[api/doctors/vademecum/validations/events] POST RPC error', {
          rpcCode: error.code ?? null,
          rpcMessage: error.message ?? null,
          mappedCode: mapped.code,
          mappedStatus: mapped.status,
        })
      }
      return jsonFail(mapped.code, mapped.message, mapped.status)
    }
    return jsonOk(data)
  } catch (err) {
    logger.error('[api/doctors/vademecum/validations/events] POST error', err)
    return jsonFail('INTERNAL', 'vademecum_validation_error', 500)
  }
}
