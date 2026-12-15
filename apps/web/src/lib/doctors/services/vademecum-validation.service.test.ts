import { describe, expect, it } from 'vitest'
import {
  TOP_FEATURED_VALIDATORS,
  isMissingValidationSchemaError,
  isValidInteractionId,
  isValidUuid,
  isValidationFailure,
  mapValidationRpcError,
  parseQueueParams,
  validatePeerEventPayload,
  validateValidationPayload,
} from './vademecum-validation.service'

describe('vademecum-validation.service (#1092)', () => {
  it('keeps TOP_FEATURED_VALIDATORS configurable constant at 20', () => {
    expect(TOP_FEATURED_VALIDATORS).toBe(20)
  })

  it('validates interaction ids and uuids strictly', () => {
    expect(isValidInteractionId('INT-CH27-ETANOL-METOPROLOL')).toBe(true)
    expect(isValidInteractionId('INT-APP02-001')).toBe(true)
    expect(isValidInteractionId('DRG-IBUPROFENO')).toBe(false)
    expect(isValidInteractionId('INT-1; DROP TABLE x')).toBe(false)

    expect(isValidUuid('550e8400-e29b-41d4-a716-446655440000')).toBe(true)
    expect(isValidUuid('not-a-uuid')).toBe(false)
  })

  it('parses queue query params with defaults and rejects invalid filters', () => {
    const valid = parseQueueParams(
      new URLSearchParams('severity=contraindicated&targetType=family&onlyUnvalidated=true&limit=10&offset=20&search=warfarina'),
    )
    expect(valid).toEqual({
      ok: true,
      value: {
        severity: 'contraindicated',
        targetType: 'family',
        onlyUnvalidatedByMe: true,
        search: 'warfarina',
        limit: 10,
        offset: 20,
      },
    })

    expect(isValidationFailure({ ok: false, error: 'x' })).toBe(true)
    expect(isValidationFailure({ ok: true, value: 1 })).toBe(false)

    expect(parseQueueParams(new URLSearchParams('severity=critical')).ok).toBe(false)
    expect(parseQueueParams(new URLSearchParams('targetType=other')).ok).toBe(false)
    expect(parseQueueParams(new URLSearchParams('limit=101')).ok).toBe(false)
    expect(parseQueueParams(new URLSearchParams('offset=-1')).ok).toBe(false)
  })

  it('validates verdict payload, normalizes whitespace nuance, and checks duration bounds', () => {
    expect(
      validateValidationPayload({
        verdict: 'correct_with_nuance',
        nuanceComment: '   Monitorear PA al inicio.   ',
        reviewDurationMs: 12500,
      }),
    ).toEqual({
      ok: true,
      value: {
        verdict: 'correct_with_nuance',
        nuanceComment: 'Monitorear PA al inicio.',
        reviewDurationMs: 12500,
      },
    })

    expect(
      validateValidationPayload({
        verdict: 'correct',
        nuanceComment: '   ',
      }),
    ).toEqual({
      ok: true,
      value: {
        verdict: 'correct',
        nuanceComment: null,
        reviewDurationMs: null,
      },
    })

    expect(validateValidationPayload({ verdict: 'pending_approval' }).ok).toBe(false)
    expect(validateValidationPayload({ verdict: 'correct', nuanceComment: 'a'.repeat(2001) }).ok).toBe(false)
    expect(validateValidationPayload({ verdict: 'correct', reviewDurationMs: -1 }).ok).toBe(false)
    expect(validateValidationPayload({ verdict: 'correct', reviewDurationMs: 12.5 }).ok).toBe(false)
    expect(validateValidationPayload({ verdict: 'correct', reviewDurationMs: 3_600_001 }).ok).toBe(false)
  })

  it('validates peer moderation event payloads with mandatory reason length 10..2000', () => {
    expect(
      validatePeerEventPayload({
        eventType: 'peer_revert',
        reason: 'Discrepancia clínica verificada con Goodman & Gilman 14e.',
      }),
    ).toEqual({
      ok: true,
      value: {
        eventType: 'peer_revert',
        reason: 'Discrepancia clínica verificada con Goodman & Gilman 14e.',
      },
    })

    expect(validatePeerEventPayload({ eventType: 'peer_revert', reason: 'corto' }).ok).toBe(false)
    expect(validatePeerEventPayload({ eventType: 'delete_forever', reason: 'Motivo suficientemente largo.' }).ok).toBe(false)
    expect(validatePeerEventPayload({ eventType: 'editor_revert', reason: 'x'.repeat(2001) }).ok).toBe(false)
  })

  it('maps SQLSTATE errors to safe API error envelopes without leaking internals', () => {
    expect(mapValidationRpcError({ code: '42501', message: 'doctor_verification_required' })).toEqual({
      status: 403,
      code: 'FORBIDDEN',
      message: 'doctor_verification_required',
    })
    expect(mapValidationRpcError({ code: '42501', message: 'validation_locked_pending_peer_review' })).toEqual({
      status: 403,
      code: 'FORBIDDEN',
      message: 'validation_locked_pending_peer_review',
    })
    expect(mapValidationRpcError({ code: '42501', message: 'cannot_moderate_own_validation' })).toEqual({
      status: 403,
      code: 'FORBIDDEN',
      message: 'cannot_moderate_own_validation',
    })
    expect(mapValidationRpcError({ code: '42501', message: 'admin_editor_role_required' })).toEqual({
      status: 403,
      code: 'FORBIDDEN',
      message: 'admin_editor_role_required',
    })
    expect(mapValidationRpcError({ code: '22023', message: 'ERROR: interaction_not_published' })).toEqual({
      status: 400,
      code: 'VALIDATION',
      message: 'interaction_not_published',
    })
    expect(mapValidationRpcError({ code: 'P0002', message: 'validation_not_found' })).toEqual({
      status: 404,
      code: 'NOT_FOUND',
      message: 'validation_not_found',
    })
    expect(mapValidationRpcError({ code: '23505', message: 'duplicate key' })).toEqual({
      status: 409,
      code: 'CONFLICT',
      message: 'validation_conflict',
    })
    expect(mapValidationRpcError({ code: 'XX000', message: 'sensitive db trace' })).toEqual({
      status: 500,
      code: 'INTERNAL',
      message: 'vademecum_validation_error',
    })
  })

  it('detects missing schema/RPC errors and maps them to 503 SERVICE_UNAVAILABLE (#1104)', () => {
    expect(isMissingValidationSchemaError({ code: 'PGRST202', message: 'Could not find the function' })).toBe(true)
    expect(isMissingValidationSchemaError({ code: '42883', message: 'function does not exist' })).toBe(true)
    expect(isMissingValidationSchemaError({ code: '42P01', message: 'relation does not exist' })).toBe(true)
    expect(isMissingValidationSchemaError({ code: 'PGRST205', message: 'Could not find the table' })).toBe(true)
    expect(isMissingValidationSchemaError({ code: '42703', message: 'column does not exist' })).toBe(true)
    expect(isMissingValidationSchemaError({ code: 'PGRST204', message: 'schema cache' })).toBe(true)
    expect(
      isMissingValidationSchemaError({
        message: 'Could not find the function public.get_vademecum_validation_queue in the schema cache',
      }),
    ).toBe(true)

    expect(isMissingValidationSchemaError({ code: '42501', message: 'doctor_verification_required' })).toBe(false)
    expect(isMissingValidationSchemaError({ code: '22023', message: 'invalid_verdict' })).toBe(false)
    expect(isMissingValidationSchemaError({ code: 'XX000', message: 'internal failure' })).toBe(false)
    expect(isMissingValidationSchemaError(null)).toBe(false)
    expect(isMissingValidationSchemaError(undefined)).toBe(false)

    expect(
      mapValidationRpcError({
        code: 'PGRST202',
        message: 'Could not find the function public.get_vademecum_validation_queue in the schema cache',
      }),
    ).toEqual({
      status: 503,
      code: 'SERVICE_UNAVAILABLE',
      message: 'vademecum_validation_unavailable',
    })
    expect(
      mapValidationRpcError({
        code: '42P01',
        message: 'relation "public.vademecum_interaction_validations" does not exist',
      }),
    ).toEqual({
      status: 503,
      code: 'SERVICE_UNAVAILABLE',
      message: 'vademecum_validation_unavailable',
    })
  })
})
