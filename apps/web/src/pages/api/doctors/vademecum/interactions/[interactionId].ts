import type { APIRoute } from 'astro'
import { logger } from '@autamedica/shared'
import { DOCTOR_ROLES, isAuthed, withAuthRole } from '@/lib/api-auth'
import { badRequest, jsonFail, jsonOk } from '@/lib/api-helpers'
import {
  type VademecumRpcClient,
  getInteractionConsensusDetail,
  isValidInteractionId,
  isValidationFailure,
  mapValidationRpcError,
  upsertInteractionValidation,
  validateValidationPayload,
} from '@/lib/doctors/services/vademecum-validation.service'

export const GET: APIRoute = async ({ params, request, locals }) => {
  const auth = await withAuthRole(request, DOCTOR_ROLES, locals)
  if (!isAuthed(auth)) return auth

  const interactionId = String(params.interactionId ?? '').trim()
  if (!isValidInteractionId(interactionId)) {
    return badRequest('invalid_interaction_id')
  }

  try {
    const rpcClient = auth.supabase as unknown as VademecumRpcClient
    const { data, error } = await getInteractionConsensusDetail(rpcClient, interactionId)
    if (error) {
      const mapped = mapValidationRpcError(error)
      return jsonFail(mapped.code, mapped.message, mapped.status)
    }
    return jsonOk(data)
  } catch (err) {
    logger.error('[api/doctors/vademecum/interactions] GET error', err)
    return jsonFail('INTERNAL', 'vademecum_validation_error', 500)
  }
}

export const POST: APIRoute = async ({ params, request, locals }) => {
  const auth = await withAuthRole(request, DOCTOR_ROLES, locals)
  if (!isAuthed(auth)) return auth

  const interactionId = String(params.interactionId ?? '').trim()
  if (!isValidInteractionId(interactionId)) {
    return badRequest('invalid_interaction_id')
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return badRequest('invalid_json_body')
  }

  const parsed = validateValidationPayload(body)
  if (isValidationFailure(parsed)) return badRequest(parsed.error)

  try {
    const rpcClient = auth.supabase as unknown as VademecumRpcClient
    const { data, error } = await upsertInteractionValidation(rpcClient, interactionId, parsed.value)
    if (error) {
      const mapped = mapValidationRpcError(error)
      return jsonFail(mapped.code, mapped.message, mapped.status)
    }
    return jsonOk(data)
  } catch (err) {
    logger.error('[api/doctors/vademecum/interactions] POST error', err)
    return jsonFail('INTERNAL', 'vademecum_validation_error', 500)
  }
}
