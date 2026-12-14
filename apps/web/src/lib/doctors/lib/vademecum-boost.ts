/**
 * Shared helpers for transparent, capped vademecum validator recognition (#1094).
 *
 * Rules enforced in SQL and mirrored here for UI/ranking assembly:
 * - Visibility boost is explicitly capped at +10.00 points (0..100 scale).
 * - Dispatch boost is explicitly capped at +1000 bps (+0.1000 / +10pp) and
 *   applies strictly after live presence and all mandatory dispatch gates.
 * - Reverted or abuse-flagged validations contribute 0 boost while remaining
 *   observable as counts for peer review.
 */
import { logger } from '@autamedica/shared'

export const VADEMECUM_DISPATCH_BOOST_MAX_BPS = 1000
export const VADEMECUM_VISIBILITY_BOOST_MAX_POINTS = 10
export const VADEMECUM_BOOST_RECENCY_WINDOW_DAYS = 30
export const VADEMECUM_BOOST_FULL_CAP_WEIGHT_POINTS = 250

export type VademecumValidatorTier = 'none' | 'active' | 'featured' | 'clinical_referent'

export interface DoctorVademecumBoostSummary {
  doctor_id: string
  active_validations_count: number
  critical_validations_count: number
  recent_30d_validations_count: number
  nuance_validations_count: number
  avg_review_duration_ms: number | null
  reverted_count: number
  abuse_flagged_count: number
  visibility_boost: number
  visibility_boost_cap: number
  dispatch_boost: number
  dispatch_boost_cap: number
  last_validated_at: string | null
  validator_tier: VademecumValidatorTier
}

export interface VademecumBoostRpcError {
  code?: string
  message?: string
}

export interface VademecumBoostRpcClient {
  rpc: (
    fn: string,
    args?: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: VademecumBoostRpcError | null }>
}

export interface VademecumBoostPolicy {
  dispatch_boost_max_bps: number
  dispatch_boost_cap: number
  visibility_boost_max_points: number
  recency_window_days: number
  base_weight_per_validation: number
  critical_bonus_weight: number
  recency_bonus_weight: number
  full_cap_weight_points: number
  live_presence_mandatory: boolean
}

export interface VademecumMyValidatorMetrics extends DoctorVademecumBoostSummary {
  has_live_dispatch_presence: boolean
}

export interface VademecumObservabilityTelemetry {
  total_published_interactions: number
  validated_interactions_count: number
  dense_consensus_interactions_count: number
  active_validators_count: number
  avg_review_duration_ms: number | null
  open_abuse_signals_count: number
  peer_reverted_count: number
  peer_disputed_events_count: number
}

export interface VademecumValidatorMetricsData {
  policy: VademecumBoostPolicy
  my_metrics: VademecumMyValidatorMetrics | null
  telemetry: VademecumObservabilityTelemetry
}

export interface DerivedValidatorBadge {
  id: string
  doctor_id: string
  badge: string
  level: string
  description: string | null
  earned_at: string
}

function toFiniteNumber(value: unknown, fallback = 0): number {
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) ? n : fallback
}

function toNonNegativeInt(value: unknown): number {
  return Math.max(0, Math.trunc(toFiniteNumber(value, 0)))
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals
  return Math.round(value * factor) / factor
}

function normalizeValidatorTier(raw: unknown, activeCount: number): VademecumValidatorTier {
  if (raw === 'clinical_referent' || raw === 'featured' || raw === 'active' || raw === 'none') {
    return raw
  }
  if (activeCount >= 10) return 'clinical_referent'
  if (activeCount >= 5) return 'featured'
  if (activeCount >= 1) return 'active'
  return 'none'
}

export function isMissingBoostRpcError(error: VademecumBoostRpcError | null | undefined): boolean {
  if (!error) return false
  const code = error.code ?? ''
  if (code === '42883' || code === 'PGRST202' || code === '42P01' || code === 'PGRST205') {
    return true
  }
  const message = error.message ?? ''
  return /does not exist|Could not find the function/i.test(message)
}

export function computeEffectiveVisibilityScore(
  baseOverallScore: number,
  visibilityBoost: number,
  cap: number = VADEMECUM_VISIBILITY_BOOST_MAX_POINTS,
): number {
  const safeBase = Math.max(0, toFiniteNumber(baseOverallScore, 0))
  const safeCap = Math.max(0, toFiniteNumber(cap, VADEMECUM_VISIBILITY_BOOST_MAX_POINTS))
  const safeBoost = clamp(toFiniteNumber(visibilityBoost, 0), 0, safeCap)
  return roundTo(Math.min(100, safeBase + safeBoost), 2)
}

export function normalizeDoctorBoostRows(raw: unknown): Map<string, DoctorVademecumBoostSummary> {
  const map = new Map<string, DoctorVademecumBoostSummary>()
  if (!Array.isArray(raw)) return map

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const row = item as Record<string, unknown>
    const doctorId = typeof row.doctor_id === 'string' ? row.doctor_id.trim() : ''
    if (!doctorId) continue

    const activeCount = toNonNegativeInt(row.active_validations_count)
    const visibilityCap = Math.max(
      0,
      toFiniteNumber(row.visibility_boost_cap, VADEMECUM_VISIBILITY_BOOST_MAX_POINTS),
    )
    const dispatchCap = Math.max(
      0,
      toFiniteNumber(row.dispatch_boost_cap, VADEMECUM_DISPATCH_BOOST_MAX_BPS / 10000),
    )
    const visibilityBoost = activeCount > 0
      ? roundTo(clamp(toFiniteNumber(row.visibility_boost, 0), 0, visibilityCap), 2)
      : 0
    const dispatchBoost = activeCount > 0
      ? roundTo(clamp(toFiniteNumber(row.dispatch_boost, 0), 0, dispatchCap), 4)
      : 0
    const avgDurationRaw = row.avg_review_duration_ms
    const avgDurationMs =
      avgDurationRaw === null || avgDurationRaw === undefined
        ? null
        : toNonNegativeInt(avgDurationRaw)

    map.set(doctorId, {
      doctor_id: doctorId,
      active_validations_count: activeCount,
      critical_validations_count: toNonNegativeInt(row.critical_validations_count),
      recent_30d_validations_count: toNonNegativeInt(row.recent_30d_validations_count),
      nuance_validations_count: toNonNegativeInt(row.nuance_validations_count),
      avg_review_duration_ms: avgDurationMs,
      reverted_count: toNonNegativeInt(row.reverted_count),
      abuse_flagged_count: toNonNegativeInt(row.abuse_flagged_count),
      visibility_boost: visibilityBoost,
      visibility_boost_cap: visibilityCap,
      dispatch_boost: dispatchBoost,
      dispatch_boost_cap: dispatchCap,
      last_validated_at: typeof row.last_validated_at === 'string' ? row.last_validated_at : null,
      validator_tier: normalizeValidatorTier(row.validator_tier, activeCount),
    })
  }

  return map
}

export async function fetchDoctorsVademecumBoostMap(
  client: VademecumBoostRpcClient | null | undefined,
  doctorIds: string[],
): Promise<Map<string, DoctorVademecumBoostSummary>> {
  const uniqueIds = Array.from(new Set(doctorIds.filter((id) => typeof id === 'string' && id.trim().length > 0)))
  if (uniqueIds.length === 0 || !client || typeof client.rpc !== 'function') {
    return new Map()
  }

  try {
    const { data, error } = await client.rpc('list_doctors_vademecum_visibility_boost', {
      p_doctor_ids: uniqueIds,
    })
    if (error) {
      if (!isMissingBoostRpcError(error)) {
        logger.warn('[vademecum-boost] boost lookup failed; falling back to base scores', error)
      }
      return new Map()
    }
    return normalizeDoctorBoostRows(data)
  } catch (err) {
    logger.warn('[vademecum-boost] unexpected boost lookup failure; falling back to base scores', err)
    return new Map()
  }
}

export function buildVademecumValidatorBadge(
  summary: DoctorVademecumBoostSummary | null | undefined,
): DerivedValidatorBadge | null {
  if (!summary || summary.active_validations_count < 1) {
    return null
  }

  const level =
    summary.active_validations_count >= 10
      ? 'gold'
      : summary.active_validations_count >= 5
        ? 'silver'
        : 'bronze'

  const criticalPart =
    summary.critical_validations_count > 0
      ? ` (${summary.critical_validations_count} críticas)`
      : ''

  return {
    id: `vademecum-validator-${summary.doctor_id}`,
    doctor_id: summary.doctor_id,
    badge: 'vademecum_validator',
    level,
    description: `${summary.active_validations_count} validaciones activas por pares en el vademécum${criticalPart}.`,
    earned_at: summary.last_validated_at ?? new Date(0).toISOString(),
  }
}
