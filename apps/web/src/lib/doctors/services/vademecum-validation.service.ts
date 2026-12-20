/**
 * Service: peer-verified vademecum interaction validation (#1092).
 *
 * All writes execute under the caller's authenticated Supabase client so RLS
 * and SQL identity checks remain authoritative. Never bypasses with elevated admin privileges.
 */

import type { VademecumValidatorMetricsData } from '../lib/vademecum-boost'

export const TOP_FEATURED_VALIDATORS = 20

export const VALIDATION_VERDICTS = ['correct', 'correct_with_nuance', 'incorrect'] as const
export type ValidationVerdict = (typeof VALIDATION_VERDICTS)[number]

export const SEVERITY_TIERS = [
  'contraindicated',
  'major_action_required',
  'moderate_monitor',
  'minor',
] as const
export type InteractionSeverityTier = (typeof SEVERITY_TIERS)[number]

export const TARGET_TYPES = ['drug', 'family'] as const
export type InteractionTargetType = (typeof TARGET_TYPES)[number]

export const PEER_EVENT_TYPES = [
  'peer_dispute',
  'peer_revert',
  'peer_restore',
  'abuse_flag',
  'abuse_clear',
  'editor_revert',
  'editor_restore',
] as const
export type PeerEventType = (typeof PEER_EVENT_TYPES)[number]

export const VALIDATION_STATUSES = ['active', 'reverted_by_peer', 'hidden_abuse'] as const
export type ValidationStatus = (typeof VALIDATION_STATUSES)[number]

export interface VademecumRpcError {
  code?: string
  message?: string
}

export interface VademecumRpcClient {
  rpc: (
    fn: string,
    args?: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: VademecumRpcError | null }>
}

export interface MyValidationSummary {
  id: string
  verdict: ValidationVerdict
  nuance_comment: string | null
  status: ValidationStatus
  abuse_flag_active: boolean
  abuse_signal_reason?: string | null
  revision_number: number
  created_at?: string
  updated_at: string
}

export interface VademecumQueueItem {
  id: string
  source_chapter_id: string
  source_pages: string
  drug_a_id: string
  drug_a_name_es: string
  drug_a_priority: string
  target_type: InteractionTargetType
  target_drug_id: string | null
  target_drug_name_es: string | null
  target_family_id: string | null
  target_family_name_es: string | null
  interaction_type: string
  severity_tier: InteractionSeverityTier
  clinical_consequence: string
  action_now: string
  bibliographic_ref: string
  total_validations: number
  correct_count: number
  correct_with_nuance_count: number
  incorrect_count: number
  featured_count: number
  featured_validators_limit: number
  featured_slots_remaining: number
  last_validated_at: string | null
  my_validation: MyValidationSummary | null
}

export interface VademecumQueueResponse {
  items: VademecumQueueItem[]
  total: number
  limit: number
  offset: number
  featured_validators_limit: number
  caller_is_verified_doctor: boolean
  is_admin: boolean
}

export interface VademecumCoverageSummary {
  total_published_interactions: number
  validated_interactions_count: number
  interactions_with_disagreement_count: number
  total_active_validations: number
  active_validators_count: number
  featured_validators_limit: number
  last_activity_at: string | null
  by_severity: Record<string, { total: number; validated: number }>
}

export interface VademecumInteractionInfo {
  id: string
  source_chapter_id: string
  source_pages: string
  source_section: string
  drug_a_id: string
  drug_a_name_es: string
  drug_a_monograph_status: string
  drug_a_priority: string
  target_type: InteractionTargetType
  target_drug_id: string | null
  target_drug_name_es: string | null
  target_drug_monograph_status: string | null
  target_family_id: string | null
  target_family_name_es: string | null
  interaction_type: string
  severity_tier: InteractionSeverityTier
  clinical_consequence: string
  onset_window: string
  action_now: string
  monitoring_required: string
  patient_risk_modifiers: string[]
  mechanism: string
  aucr_or_magnitude: string | null
  evidence_level: string
  bibliographic_ref: string
}

export interface VademecumConsensusMetrics {
  total_validations: number
  correct_count: number
  correct_with_nuance_count: number
  incorrect_count: number
  last_validated_at: string | null
  featured_validators_limit: number
  featured_count: number
  featured_slots_remaining: number
}

export interface FeaturedValidatorEntry {
  doctor_id: string
  full_name: string
  avatar_url?: string | null
  specialty: string | null
  care_country: string | null
  uf_brazil: string | null
  enrollment_jurisdiction: string | null
  licenses: Array<{ license_type: string; license_number: string }>
  verdict: ValidationVerdict
  nuance_comment: string | null
  created_at: string
  updated_at: string
  active_validations_total: number
}

export interface PeerValidationEntry {
  id: string
  interaction_id: string
  doctor_id: string
  doctor_name: string
  specialty: string | null
  care_country: string | null
  public_profile_enabled: boolean
  verdict: ValidationVerdict
  nuance_comment: string | null
  review_duration_ms: number | null
  seconds_since_prev_validation: number | null
  revision_number: number
  status: ValidationStatus
  abuse_flag_active: boolean
  abuse_signal_reason: string | null
  created_at: string
  updated_at: string
  is_mine: boolean
}

export interface PeerEventEntry {
  id: string
  validation_id: string
  actor_doctor_id: string | null
  actor_name: string
  event_type: string
  reason: string
  metadata: Record<string, unknown>
  created_at: string
}

export interface ValidationHistoryEntry {
  id: string
  validation_id: string
  doctor_id: string
  actor_doctor_id: string | null
  action: string
  previous_verdict: ValidationVerdict | null
  new_verdict: ValidationVerdict | null
  previous_nuance_comment: string | null
  new_nuance_comment: string | null
  reason: string | null
  revision_number: number
  created_at: string
}

export interface VademecumConsensusDetail {
  interaction: VademecumInteractionInfo
  consensus: VademecumConsensusMetrics
  featured_validators: FeaturedValidatorEntry[]
  my_validation: MyValidationSummary | null
  all_peer_validations: PeerValidationEntry[]
  peer_events: PeerEventEntry[]
  history: ValidationHistoryEntry[]
  is_admin: boolean
}

export interface UpsertValidationResult {
  validation: MyValidationSummary & {
    interaction_id: string
    doctor_id: string
    review_duration_ms: number | null
    seconds_since_prev_validation: number | null
  }
  consensus: VademecumConsensusMetrics
  featured_validators: FeaturedValidatorEntry[]
  abuse_flagged: boolean
}

export interface PeerEventResult {
  event_id: string
  validation_id: string
  interaction_id: string
  event_type: PeerEventType
  history_action: string
  state_changed: boolean
  status: ValidationStatus
  abuse_flag_active: boolean
  quorum_count: number
  quorum_required: number
}

export interface ValidatedQueueParams {
  severity: InteractionSeverityTier | null
  targetType: InteractionTargetType | null
  onlyUnvalidatedByMe: boolean
  search: string | null
  limit: number
  offset: number
}

export interface ValidatedUpsertPayload {
  verdict: ValidationVerdict
  nuanceComment: string | null
  reviewDurationMs: number | null
}

export interface ValidatedPeerEventPayload {
  eventType: PeerEventType
  reason: string
}

export type ValidationCheckResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string }

export function isValidationFailure<T>(
  result: ValidationCheckResult<T>,
): result is { ok: false; error: string } {
  return !result.ok
}

export interface MappedRpcError {
  status: number
  code:
    | 'UNAUTHENTICATED'
    | 'FORBIDDEN'
    | 'NOT_FOUND'
    | 'VALIDATION'
    | 'CONFLICT'
    | 'SERVICE_UNAVAILABLE'
    | 'INTERNAL'
  message: string
}

const INTERACTION_ID_RE = /^INT-[A-Z0-9_-]{3,80}$/
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const MAX_NUANCE_LENGTH = 2000
const MIN_PEER_REASON_LENGTH = 10
const MAX_PEER_REASON_LENGTH = 2000
const MAX_REVIEW_DURATION_MS = 3_600_000

export function isValidInteractionId(value: string): boolean {
  return INTERACTION_ID_RE.test(value.trim())
}

export function isValidUuid(value: string): boolean {
  return UUID_RE.test(value.trim())
}

export function parseQueueParams(searchParams: URLSearchParams): ValidationCheckResult<ValidatedQueueParams> {
  const rawSeverity = searchParams.get('severity')?.trim() ?? ''
  let severity: InteractionSeverityTier | null = null
  if (rawSeverity) {
    if (!SEVERITY_TIERS.includes(rawSeverity as InteractionSeverityTier)) {
      return { ok: false, error: 'invalid_severity_filter' }
    }
    severity = rawSeverity as InteractionSeverityTier
  }

  const rawTargetType = searchParams.get('targetType')?.trim() ?? ''
  let targetType: InteractionTargetType | null = null
  if (rawTargetType) {
    if (!TARGET_TYPES.includes(rawTargetType as InteractionTargetType)) {
      return { ok: false, error: 'invalid_target_type_filter' }
    }
    targetType = rawTargetType as InteractionTargetType
  }

  const rawOnlyUnvalidated = searchParams.get('onlyUnvalidated')?.trim().toLowerCase() ?? ''
  const onlyUnvalidatedByMe = rawOnlyUnvalidated === 'true' || rawOnlyUnvalidated === '1'

  const rawSearch = searchParams.get('search')?.trim() ?? ''
  const search = rawSearch ? rawSearch.slice(0, 120) : null

  const rawLimit = searchParams.get('limit')
  const parsedLimit = rawLimit ? Number.parseInt(rawLimit, 10) : 25
  if (!Number.isFinite(parsedLimit) || parsedLimit < 1 || parsedLimit > 100) {
    return { ok: false, error: 'invalid_limit' }
  }

  const rawOffset = searchParams.get('offset')
  const parsedOffset = rawOffset ? Number.parseInt(rawOffset, 10) : 0
  if (!Number.isFinite(parsedOffset) || parsedOffset < 0) {
    return { ok: false, error: 'invalid_offset' }
  }

  return {
    ok: true,
    value: {
      severity,
      targetType,
      onlyUnvalidatedByMe,
      search,
      limit: parsedLimit,
      offset: parsedOffset,
    },
  }
}

export function validateValidationPayload(raw: unknown): ValidationCheckResult<ValidatedUpsertPayload> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'invalid_payload' }
  }
  const obj = raw as Record<string, unknown>
  const rawVerdict = typeof obj.verdict === 'string' ? obj.verdict.trim() : ''
  if (!VALIDATION_VERDICTS.includes(rawVerdict as ValidationVerdict)) {
    return { ok: false, error: 'invalid_verdict' }
  }

  let nuanceComment: string | null = null
  if (obj.nuanceComment !== undefined && obj.nuanceComment !== null) {
    if (typeof obj.nuanceComment !== 'string') {
      return { ok: false, error: 'invalid_nuance_comment' }
    }
    const trimmed = obj.nuanceComment.trim()
    if (trimmed.length > MAX_NUANCE_LENGTH) {
      return { ok: false, error: 'nuance_comment_too_long' }
    }
    nuanceComment = trimmed || null
  }

  let reviewDurationMs: number | null = null
  if (obj.reviewDurationMs !== undefined && obj.reviewDurationMs !== null) {
    if (
      typeof obj.reviewDurationMs !== 'number'
      || !Number.isFinite(obj.reviewDurationMs)
      || !Number.isInteger(obj.reviewDurationMs)
      || obj.reviewDurationMs < 0
      || obj.reviewDurationMs > MAX_REVIEW_DURATION_MS
    ) {
      return { ok: false, error: 'invalid_review_duration_ms' }
    }
    reviewDurationMs = obj.reviewDurationMs
  }

  return {
    ok: true,
    value: {
      verdict: rawVerdict as ValidationVerdict,
      nuanceComment,
      reviewDurationMs,
    },
  }
}

export function validatePeerEventPayload(raw: unknown): ValidationCheckResult<ValidatedPeerEventPayload> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'invalid_payload' }
  }
  const obj = raw as Record<string, unknown>
  const rawEventType = typeof obj.eventType === 'string' ? obj.eventType.trim() : ''
  if (!PEER_EVENT_TYPES.includes(rawEventType as PeerEventType)) {
    return { ok: false, error: 'invalid_peer_event_type' }
  }

  const rawReason = typeof obj.reason === 'string' ? obj.reason.trim() : ''
  if (rawReason.length < MIN_PEER_REASON_LENGTH || rawReason.length > MAX_PEER_REASON_LENGTH) {
    return { ok: false, error: 'peer_event_reason_invalid_length' }
  }

  return {
    ok: true,
    value: {
      eventType: rawEventType as PeerEventType,
      reason: rawReason,
    },
  }
}

const MISSING_VALIDATION_SCHEMA_CODES = new Set([
  '42883',
  'PGRST202',
  '42P01',
  'PGRST205',
  '42703',
  'PGRST204',
])

const MISSING_VALIDATION_SCHEMA_RE =
  /could not find the function|could not find the table|schema cache|relation .* does not exist|function .* does not exist/i

export function isMissingValidationSchemaError(
  error: VademecumRpcError | null | undefined,
): boolean {
  if (!error) return false
  const code = error.code ?? ''
  if (MISSING_VALIDATION_SCHEMA_CODES.has(code)) {
    return true
  }
  const message = error.message ?? ''
  return MISSING_VALIDATION_SCHEMA_RE.test(message)
}

export function mapValidationRpcError(error: VademecumRpcError): MappedRpcError {
  if (isMissingValidationSchemaError(error)) {
    return { status: 503, code: 'SERVICE_UNAVAILABLE', message: 'vademecum_validation_unavailable' }
  }

  const code = error.code ?? ''
  const msg = error.message ?? ''

  if (code === '42501' || msg.includes('doctor_verification_required')) {
    if (msg.includes('validation_locked_pending_peer_review')) {
      return { status: 403, code: 'FORBIDDEN', message: 'validation_locked_pending_peer_review' }
    }
    if (msg.includes('cannot_moderate_own_validation')) {
      return { status: 403, code: 'FORBIDDEN', message: 'cannot_moderate_own_validation' }
    }
    if (msg.includes('admin_editor_role_required')) {
      return { status: 403, code: 'FORBIDDEN', message: 'admin_editor_role_required' }
    }
    return { status: 403, code: 'FORBIDDEN', message: 'doctor_verification_required' }
  }

  if (code === 'P0002' || msg.includes('not_found')) {
    return {
      status: 404,
      code: 'NOT_FOUND',
      message: msg.includes('validation_not_found') ? 'validation_not_found' : 'interaction_not_found',
    }
  }

  if (code === '23505') {
    return { status: 409, code: 'CONFLICT', message: 'validation_conflict' }
  }

  if (code === '22023') {
    const safeTokens = [
      'interaction_id_required',
      'interaction_not_published',
      'invalid_verdict',
      'nuance_comment_too_long',
      'invalid_review_duration_ms',
      'validation_id_required',
      'invalid_peer_event_type',
      'peer_event_reason_invalid_length',
      'invalid_severity_filter',
      'invalid_target_type_filter',
    ]
    const matched = safeTokens.find((token) => msg.includes(token)) ?? 'invalid_request'
    return { status: 400, code: 'VALIDATION', message: matched }
  }

  return { status: 500, code: 'INTERNAL', message: 'vademecum_validation_error' }
}

export async function getValidationQueueAndCoverage(
  client: VademecumRpcClient,
  params: ValidatedQueueParams,
): Promise<{
  queue: VademecumQueueResponse | null
  coverage: VademecumCoverageSummary | null
  error: VademecumRpcError | null
}> {
  const [queueRes, coverageRes] = await Promise.all([
    client.rpc('get_vademecum_validation_queue', {
      p_severity: params.severity,
      p_target_type: params.targetType,
      p_only_unvalidated_by_me: params.onlyUnvalidatedByMe,
      p_search: params.search,
      p_limit: params.limit,
      p_offset: params.offset,
    }),
    client.rpc('get_vademecum_validation_coverage'),
  ])

  if (queueRes.error) {
    return { queue: null, coverage: null, error: queueRes.error }
  }
  if (coverageRes.error) {
    return { queue: null, coverage: null, error: coverageRes.error }
  }

  return {
    queue: queueRes.data as VademecumQueueResponse,
    coverage: coverageRes.data as VademecumCoverageSummary,
    error: null,
  }
}

export async function getInteractionConsensusDetail(
  client: VademecumRpcClient,
  interactionId: string,
): Promise<{ data: VademecumConsensusDetail | null; error: VademecumRpcError | null }> {
  const res = await client.rpc('get_vademecum_interaction_consensus', {
    p_interaction_id: interactionId,
    p_public_only: false,
  })
  if (res.error) return { data: null, error: res.error }
  return { data: res.data as VademecumConsensusDetail, error: null }
}

export async function upsertInteractionValidation(
  client: VademecumRpcClient,
  interactionId: string,
  payload: ValidatedUpsertPayload,
): Promise<{ data: UpsertValidationResult | null; error: VademecumRpcError | null }> {
  const res = await client.rpc('upsert_vademecum_interaction_validation', {
    p_interaction_id: interactionId,
    p_verdict: payload.verdict,
    p_nuance_comment: payload.nuanceComment,
    p_review_duration_ms: payload.reviewDurationMs,
  })
  if (res.error) return { data: null, error: res.error }
  return { data: res.data as UpsertValidationResult, error: null }
}

export async function recordValidationPeerEvent(
  client: VademecumRpcClient,
  validationId: string,
  payload: ValidatedPeerEventPayload,
): Promise<{ data: PeerEventResult | null; error: VademecumRpcError | null }> {
  const res = await client.rpc('record_vademecum_validation_peer_event', {
    p_validation_id: validationId,
    p_event_type: payload.eventType,
    p_reason: payload.reason,
  })
  if (res.error) return { data: null, error: res.error }
  return { data: res.data as PeerEventResult, error: null }
}

export async function getValidatorMetrics(
  client: VademecumRpcClient,
): Promise<{ metrics: VademecumValidatorMetricsData | null; error: VademecumRpcError | null }> {
  const res = await client.rpc('get_vademecum_validator_metrics')
  if (res.error) return { metrics: null, error: res.error }
  return { metrics: (res.data as VademecumValidatorMetricsData | null) ?? null, error: null }
}
