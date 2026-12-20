import { describe, expect, it } from 'vitest'
import { ApiError } from '@/lib/api-client'
import {
  formatHistoryActionLabel,
  formatSeverityBadge,
  formatValidationStatusLabel,
  formatVerdictLabel,
  getVademecumValidationCopy,
  resolveVademecumLocale,
  resolveVademecumValidationUiError,
  type VademecumUiLocale,
} from './vademecum-validation-ui'

const FORBIDDEN_RAW_TOKENS = [
  'vademecum_validation_error',
  'vademecum_validation_unavailable',
  'raw_internal_token_xyz',
  'PGRST202',
  'Failed to fetch',
  'TypeError',
]

describe('vademecum-validation-ui (#1104)', () => {
  it('resolves supported locales strictly to es or pt', () => {
    expect(resolveVademecumLocale('es')).toBe('es')
    expect(resolveVademecumLocale('es-AR')).toBe('es')
    expect(resolveVademecumLocale('pt')).toBe('pt')
    expect(resolveVademecumLocale('pt-BR')).toBe('pt')
    expect(resolveVademecumLocale('  PT-br  ')).toBe('pt')
    expect(resolveVademecumLocale(undefined)).toBe('es')
    expect(resolveVademecumLocale(null)).toBe('es')
    expect(resolveVademecumLocale('')).toBe('es')
  })

  it.each(['es', 'pt'] as const)(
    'maps all expected and unexpected errors without leaking raw codes in %s',
    (locale: VademecumUiLocale) => {
      const unavailable = resolveVademecumValidationUiError(
        new ApiError('vademecum_validation_unavailable', 503, 'SERVICE_UNAVAILABLE'),
        locale,
      )
      expect(unavailable.kind).toBe('service_unavailable')
      expect(unavailable.shouldReport).toBe(true)

      const internal500 = resolveVademecumValidationUiError(
        new ApiError('vademecum_validation_error', 500, 'INTERNAL'),
        locale,
      )
      expect(internal500.kind).toBe('error')
      expect(internal500.shouldReport).toBe(true)

      const unknownApiError = resolveVademecumValidationUiError(
        new ApiError('raw_internal_token_xyz', 500, 'INTERNAL'),
        locale,
      )
      expect(unknownApiError.kind).toBe('error')
      expect(unknownApiError.shouldReport).toBe(true)

      const unverified = resolveVademecumValidationUiError(
        new ApiError('doctor_verification_required', 403, 'FORBIDDEN'),
        locale,
      )
      expect(unverified.kind).toBe('verification_required')
      expect(unverified.shouldReport).toBe(false)

      const unauthenticated = resolveVademecumValidationUiError(
        new ApiError('unauthorized', 401, 'UNAUTHENTICATED'),
        locale,
      )
      expect(unauthenticated.kind).toBe('unauthenticated')
      expect(unauthenticated.shouldReport).toBe(false)

      const fourXxErrors = [
        new ApiError('validation_locked_pending_peer_review', 403, 'FORBIDDEN'),
        new ApiError('cannot_moderate_own_validation', 403, 'FORBIDDEN'),
        new ApiError('admin_editor_role_required', 403, 'FORBIDDEN'),
        new ApiError('other_forbidden_token', 403, 'FORBIDDEN'),
        new ApiError('validation_not_found', 404, 'NOT_FOUND'),
        new ApiError('interaction_not_found', 404, 'NOT_FOUND'),
        new ApiError('validation_conflict', 409, 'CONFLICT'),
        new ApiError('interaction_not_published', 400, 'VALIDATION'),
        new ApiError('invalid_verdict', 400, 'VALIDATION'),
        new ApiError('nuance_comment_too_long', 400, 'VALIDATION'),
        new ApiError('invalid_review_duration_ms', 400, 'VALIDATION'),
        new ApiError('peer_event_reason_invalid_length', 400, 'VALIDATION'),
        new ApiError('invalid_peer_event_type', 400, 'VALIDATION'),
        new ApiError('invalid_severity_filter', 400, 'VALIDATION'),
        new ApiError('invalid_target_type_filter', 400, 'VALIDATION'),
        new ApiError('invalid_interaction_id', 400, 'VALIDATION'),
        new ApiError('invalid_validation_id', 400, 'VALIDATION'),
        new ApiError('invalid_request', 400, 'VALIDATION'),
      ]

      for (const apiErr of fourXxErrors) {
        const res = resolveVademecumValidationUiError(apiErr, locale)
        expect(res.kind).toBe('error')
        expect(res.shouldReport).toBe(false)
        expect(res.message).not.toContain(apiErr.message)
        expect(res.message.length).toBeGreaterThan(15)
      }

      const networkErr = resolveVademecumValidationUiError(
        new Error('TypeError: Failed to fetch'),
        locale,
      )
      expect(networkErr.kind).toBe('error')
      expect(networkErr.shouldReport).toBe(true)

      for (const result of [unavailable, internal500, unknownApiError, unverified, unauthenticated, networkErr]) {
        for (const forbidden of FORBIDDEN_RAW_TOKENS) {
          expect(result.message).not.toContain(forbidden)
        }
        expect(result.message.length).toBeGreaterThan(15)
      }
    },
  )

  it('formats status, history actions, verdicts, and severities as human localized labels without snake_case', () => {
    const statuses = ['active', 'reverted_by_peer', 'hidden_abuse', 'unknown_status']
    const actions = [
      'created',
      'updated',
      'peer_disputed',
      'peer_reverted',
      'peer_restored',
      'abuse_flagged',
      'abuse_cleared',
      'editor_reverted',
      'editor_restored',
      'unknown_action',
    ]

    for (const locale of ['es', 'pt'] as const) {
      for (const status of statuses) {
        const label = formatValidationStatusLabel(status, locale)
        expect(label).not.toContain('_')
        expect(label.length).toBeGreaterThan(3)
      }
      for (const action of actions) {
        const label = formatHistoryActionLabel(action, locale)
        expect(label).not.toContain('_')
        expect(label.length).toBeGreaterThan(3)
      }
      expect(formatVerdictLabel('correct_with_nuance', locale)).not.toContain('_')
      expect(formatSeverityBadge('major_action_required', locale).label).not.toContain('_')
    }

    expect(formatValidationStatusLabel('active', 'pt')).toBe('Ativa')
    expect(formatValidationStatusLabel('active', 'es')).toBe('Activa')
    expect(formatHistoryActionLabel('peer_disputed', 'pt')).toBe('Contestada por pares')
    expect(formatHistoryActionLabel('peer_disputed', 'es')).toBe('Disputada por pares')
  })

  it('keeps ES and PT copy completely unmixed and free of raw error codes', () => {
    const esSerialized = JSON.stringify(getVademecumValidationCopy('es'))
    const ptSerialized = JSON.stringify(getVademecumValidationCopy('pt'))

    for (const forbidden of FORBIDDEN_RAW_TOKENS) {
      expect(esSerialized).not.toContain(forbidden)
      expect(ptSerialized).not.toContain(forbidden)
    }

    // Spanish-only idioms must not leak into PT
    expect(ptSerialized).not.toContain('Validada por vos')
    expect(ptSerialized).not.toContain('podés')
    expect(ptSerialized).not.toContain('reintentá')
    expect(ptSerialized).not.toContain('guardia')
    expect(ptSerialized).not.toContain('Fármaco y familia')
    expect(ptSerialized).not.toContain('Matrícula verificada requerida')

    // Portuguese-only idioms must not leak into ES
    expect(esSerialized).not.toContain('Validada por você')
    expect(esSerialized).not.toContain('você')
    expect(esSerialized).not.toContain('plantão')
    expect(esSerialized).not.toContain('classe terapêutica')
    expect(esSerialized).not.toContain('ressalva')
    expect(esSerialized).not.toContain('Tentar novamente')

    const esDrawer = getVademecumValidationCopy('es').drawer
    expect(esDrawer.publicAttributionNotice).toContain('nombre')
    expect(esDrawer.publicAttributionNotice).toContain('matrícula')
    expect(esDrawer.publicAttributionNotice).toContain('foto')
    expect(esDrawer.publicAttributionProfileLink).toContain('perfil')

    const ptDrawer = getVademecumValidationCopy('pt').drawer
    expect(ptDrawer.publicAttributionNotice).toContain('nome')
    expect(ptDrawer.publicAttributionNotice).toContain('CRM')
    expect(ptDrawer.publicAttributionNotice).toContain('foto')
    expect(ptDrawer.publicAttributionProfileLink).toContain('perfil')
  })
})
