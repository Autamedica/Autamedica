/**
 * Aggregate waiting-queue digest helper for doctors (no per-payment email spam).
 *
 * Strictly scoped to one `(careCountry, currency)` pair, contains zero phone
 * numbers or patient PII, and aligns guard-window freshness with the canonical
 * `app_private.dispatch_heartbeat_window()` rule (default 120s, clamped 30..300s).
 */

export interface WaitingQueueAggregateRow {
  id: string
  careCountry: 'AR' | 'BR'
  currency: 'ARS' | 'BRL'
  status: string
  amountMinor: number
  fundedByCredit: boolean
  paymentApproved: boolean
  createdAt: string
  searchStartedAt?: string | null
}

export interface DoctorQueueAggregateDigest {
  careCountry: 'AR' | 'BR'
  currency: 'ARS' | 'BRL'
  waitingCount: number
  creditedWaitingCount: number
  paidWaitingCount: number
  totalAccumulatedMinor: number
  oldestWaitingAt: string | null
  bucketStartIso: string
  dedupeKeyPrefix: string
  summaryEs: string
  summaryPt: string
}

export interface DoctorDigestRecipientCandidate {
  userId: string
  careCountry: 'AR' | 'BR'
  active: boolean
  clinicallyApproved: boolean
  isOnDuty: boolean
  lastHeartbeatAt: string | null
  paidQueueEmailOptIn: boolean
  emailSuppressed: boolean
}

export interface DoctorQueueDigestDecision {
  shouldSend: boolean
  reason:
    | 'eligible'
    | 'below_min_waiting_count'
    | 'below_min_accumulated_amount'
    | 'cooldown_active'
    | 'already_sent_for_bucket'
    | 'no_eligible_recipients'
  eligibleDoctorUserIds: string[]
  dedupeKeys: string[]
}

const DEFAULT_GUARD_WINDOW_SECONDS = 120
const MIN_GUARD_WINDOW_SECONDS = 30
const MAX_GUARD_WINDOW_SECONDS = 300
const DEFAULT_DIGEST_COOLDOWN_MINUTES = 30
const DEFAULT_MAX_WAITING_AGE_MINUTES = 24 * 60

function isWithinActiveGuardWindow(input: {
  isOnDuty: boolean
  lastHeartbeatAt: string | null | undefined
  windowSeconds?: number | null
  nowMs: number
}): boolean {
  if (!input.isOnDuty || !input.lastHeartbeatAt) return false
  const hbMs = Date.parse(input.lastHeartbeatAt)
  if (!Number.isFinite(hbMs)) return false
  const raw =
    typeof input.windowSeconds === 'number' && Number.isFinite(input.windowSeconds)
      ? Math.trunc(input.windowSeconds)
      : DEFAULT_GUARD_WINDOW_SECONDS
  const windowSeconds = Math.max(MIN_GUARD_WINDOW_SECONDS, Math.min(raw, MAX_GUARD_WINDOW_SECONDS))
  const ageSeconds = Math.max(0, Math.floor((input.nowMs - hbMs) / 1000))
  return ageSeconds <= windowSeconds
}

export function formatAggregateMinorAmount(
  amountMinor: number,
  currency: 'ARS' | 'BRL',
  locale: 'es' | 'pt',
): string {
  const safeMinor = Math.max(0, Math.round(Number.isFinite(amountMinor) ? amountMinor : 0))
  return new Intl.NumberFormat(locale === 'pt' ? 'pt-BR' : 'es-AR', {
    style: 'currency',
    currency,
    currencyDisplay: 'code',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safeMinor / 100)
}

export function buildDoctorQueueAggregateDigest(input: {
  careCountry: 'AR' | 'BR'
  rows: readonly WaitingQueueAggregateRow[]
  bucketMinutes?: number
  maxAgeMinutes?: number
  nowMs?: number
}): DoctorQueueAggregateDigest {
  const currency: 'ARS' | 'BRL' = input.careCountry === 'BR' ? 'BRL' : 'ARS'
  const nowMs =
    typeof input.nowMs === 'number' && Number.isFinite(input.nowMs) ? input.nowMs : Date.now()
  const bucketMinutes = Math.max(5, Math.min(Math.trunc(input.bucketMinutes ?? 30), 240))
  const maxAgeMinutes = Math.max(15, Math.trunc(input.maxAgeMinutes ?? DEFAULT_MAX_WAITING_AGE_MINUTES))
  const cutoffMs = nowMs - maxAgeMinutes * 60 * 1000

  let waitingCount = 0
  let creditedWaitingCount = 0
  let paidWaitingCount = 0
  let totalAccumulatedMinor = 0
  let oldestMs = Number.POSITIVE_INFINITY
  let oldestWaitingAt: string | null = null

  for (const row of input.rows) {
    if (row.careCountry !== input.careCountry) continue
    if (row.currency !== currency) continue
    if (row.status !== 'searching') continue
    if (!row.fundedByCredit && !row.paymentApproved) continue

    const refIso = row.searchStartedAt ?? row.createdAt
    const refMs = Date.parse(refIso)
    if (!Number.isFinite(refMs) || refMs < cutoffMs) continue

    const safeAmountMinor = Math.max(
      0,
      Math.round(Number.isFinite(row.amountMinor) ? row.amountMinor : 0),
    )
    waitingCount += 1
    totalAccumulatedMinor += safeAmountMinor

    if (row.fundedByCredit) creditedWaitingCount += 1
    else paidWaitingCount += 1

    if (refMs < oldestMs) {
      oldestMs = refMs
      oldestWaitingAt = refIso
    }
  }

  const bucketMs = bucketMinutes * 60 * 1000
  const bucketStartIso = new Date(Math.floor(nowMs / bucketMs) * bucketMs).toISOString()
  const dedupeKeyPrefix = `doctor_queue_digest:${input.careCountry}:${currency}:${bucketStartIso}`
  const countryLabel = input.careCountry === 'BR' ? 'Brasil' : 'Argentina'
  const totalEs = formatAggregateMinorAmount(totalAccumulatedMinor, currency, 'es')
  const totalPt = formatAggregateMinorAmount(totalAccumulatedMinor, currency, 'pt')

  const summaryEs =
    waitingCount === 0
      ? `No hay consultas esperando en ${countryLabel}.`
      : waitingCount === 1
        ? `Hay 1 consulta esperando en ${countryLabel} por un total acumulado de ${totalEs}.`
        : `Hay ${waitingCount} consultas esperando en ${countryLabel} por un total acumulado de ${totalEs}.`

  const summaryPt =
    waitingCount === 0
      ? `Não há consultas aguardando no ${countryLabel}.`
      : waitingCount === 1
        ? `Há 1 consulta aguardando no ${countryLabel} com valor acumulado de ${totalPt}.`
        : `Há ${waitingCount} consultas aguardando no ${countryLabel} com valor acumulado de ${totalPt}.`

  return {
    careCountry: input.careCountry,
    currency,
    waitingCount,
    creditedWaitingCount,
    paidWaitingCount,
    totalAccumulatedMinor,
    oldestWaitingAt,
    bucketStartIso,
    dedupeKeyPrefix,
    summaryEs,
    summaryPt,
  }
}

export function shouldSendDoctorQueueDigest(input: {
  digest: DoctorQueueAggregateDigest
  recipients: readonly DoctorDigestRecipientCandidate[]
  minWaitingCount?: number
  minAccumulatedMinor?: number
  cooldownMinutes?: number
  lastSentAtIso?: string | null
  existingDedupeKeys?: ReadonlySet<string>
  guardWindowSeconds?: number
  nowMs?: number
}): DoctorQueueDigestDecision {
  const nowMs =
    typeof input.nowMs === 'number' && Number.isFinite(input.nowMs) ? input.nowMs : Date.now()
  const minWaitingCount = Math.max(1, Math.trunc(input.minWaitingCount ?? 1))
  const minAccumulatedMinor = Math.max(0, Math.trunc(input.minAccumulatedMinor ?? 0))
  const cooldownMinutes = Math.max(
    1,
    Math.trunc(input.cooldownMinutes ?? DEFAULT_DIGEST_COOLDOWN_MINUTES),
  )

  if (input.digest.waitingCount < minWaitingCount) {
    return {
      shouldSend: false,
      reason: 'below_min_waiting_count',
      eligibleDoctorUserIds: [],
      dedupeKeys: [],
    }
  }

  if (input.digest.totalAccumulatedMinor < minAccumulatedMinor) {
    return {
      shouldSend: false,
      reason: 'below_min_accumulated_amount',
      eligibleDoctorUserIds: [],
      dedupeKeys: [],
    }
  }

  if (input.lastSentAtIso) {
    const lastMs = Date.parse(input.lastSentAtIso)
    if (Number.isFinite(lastMs) && nowMs - lastMs < cooldownMinutes * 60 * 1000) {
      return {
        shouldSend: false,
        reason: 'cooldown_active',
        eligibleDoctorUserIds: [],
        dedupeKeys: [],
      }
    }
  }

  const eligibleDoctorUserIds: string[] = []
  const dedupeKeys: string[] = []
  const existing = input.existingDedupeKeys ?? new Set<string>()
  let seenAnyCandidate = false
  let allAlreadySent = true

  for (const doctor of input.recipients) {
    if (!doctor.active || !doctor.clinicallyApproved) continue
    if (doctor.careCountry !== input.digest.careCountry) continue
    if (doctor.emailSuppressed) continue

    const withinGuard = isWithinActiveGuardWindow({
      isOnDuty: doctor.isOnDuty,
      lastHeartbeatAt: doctor.lastHeartbeatAt,
      windowSeconds: input.guardWindowSeconds,
      nowMs,
    })

    if (!withinGuard && !doctor.paidQueueEmailOptIn) continue

    seenAnyCandidate = true
    const key = `${input.digest.dedupeKeyPrefix}:${doctor.userId}`
    if (existing.has(key)) continue

    allAlreadySent = false
    if (!eligibleDoctorUserIds.includes(doctor.userId)) {
      eligibleDoctorUserIds.push(doctor.userId)
      dedupeKeys.push(key)
    }
  }

  if (!seenAnyCandidate) {
    return {
      shouldSend: false,
      reason: 'no_eligible_recipients',
      eligibleDoctorUserIds: [],
      dedupeKeys: [],
    }
  }

  if (allAlreadySent || eligibleDoctorUserIds.length === 0) {
    return {
      shouldSend: false,
      reason: 'already_sent_for_bucket',
      eligibleDoctorUserIds: [],
      dedupeKeys: [],
    }
  }

  return {
    shouldSend: true,
    reason: 'eligible',
    eligibleDoctorUserIds,
    dedupeKeys,
  }
}
