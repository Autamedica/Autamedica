/**
 * Pure domain policy for automated monetary wallet credits on paid scheduled
 * appointments without proven clinical attendance (Ref #1428).
 *
 * Consumes proven attendance facts from #1430 (`medico_ausente` / `sin_match` /
 * `atendida` / `paciente_ausente` / `ambos_ausentes` / `ambigua`) without
 * duplicating #1430's presence or overlap state machine.
 */

import type {
  AttendanceFinalState,
  AttendanceLiveState,
} from '@/lib/calls/lib/attendance-classifier'

export type AttendanceLiveStateFact = AttendanceLiveState

export type AttendanceFinalStateFact = AttendanceFinalState

export type WalletCreditCurrency = 'ARS' | 'BRL'

export interface AttendanceEvidenceFact {
  closedAt: string | null
  closureReason: string | null
  overlapSeconds: number
  patientWaitSeconds: number | null
  linkedClinicalActsCount: number
  scheduledEndAt: string | null
}

/**
 * Minimal structural subset of PR #1505 (#1430) `AttendanceClassification`
 * consumed by #1428. Keeps zero coupling to UI/classifier internals.
 */
export interface AttendanceClassificationFact {
  appointmentId: string
  liveState: AttendanceLiveStateFact | null
  finalState: AttendanceFinalStateFact | null
  isPaid: boolean
  isQa: boolean
  hooks?: {
    reviewCandidateForCompensation?: boolean
  }
  evidence: AttendanceEvidenceFact
}

export interface PaidAppointmentBillingSnapshot {
  appointmentId: string
  appointmentStatus: string
  appointmentStartTime: string
  appointmentEndTime?: string | null
  patientId: string | null
  paymentId: string
  paymentStatus: string
  provider: string
  providerPaymentId: string | null
  currency: string
  grossAmountCents: number
  walletCreditCents?: number | null
  externalAmountCents?: number | null
  walletReservationId?: string | null
  alreadyCreditedLedgerId?: string | null
  hasLegacyConsultationCredit?: boolean
  walletCurrency?: string | null
}

export interface UnattendedCreditPolicyConfig {
  /** Grace window in minutes after #1430 closure before auto-crediting. Default: 60. */
  graceMinutes: number
  /** Default operational sweep lookback window in hours (no historical backfill). Default: 24. */
  defaultLookbackHours: number
  /** Hard cap for operational sweep lookback window in hours. Default: 72. */
  maxOperationalLookbackHours: number
}

export const DEFAULT_UNATTENDED_CREDIT_POLICY: Readonly<UnattendedCreditPolicyConfig> = {
  graceMinutes: 60,
  defaultLookbackHours: 24,
  maxOperationalLookbackHours: 72,
}

export const MIN_GRACE_MINUTES = 15
export const MAX_GRACE_MINUTES = 1440

export type UnattendedCreditDecisionKind =
  | 'eligible_credit'
  | 'defer_grace_window'
  | 'manual_review'
  | 'ineligible'

export interface FundingLegBreakdown {
  totalCents: number
  walletLegCents: number
  externalLegCents: number
  fundingMode: 'wallet_full' | 'mixed_wallet_mercadopago' | 'external_only'
}

export interface UnattendedCreditEligibilityDecision {
  appointmentId: string
  paymentId: string
  decision: UnattendedCreditDecisionKind
  eligible: boolean
  reason: string
  attendanceFinalState: AttendanceFinalStateFact | null
  currency: WalletCreditCurrency | null
  breakdown: FundingLegBreakdown | null
  eligibleAt: string | null
  graceRemainingSeconds: number | null
}

export function resolveUnattendedCreditPolicy(
  env?: Record<string, unknown> | null,
  overrides?: Partial<UnattendedCreditPolicyConfig>,
): UnattendedCreditPolicyConfig {
  const readNum = (key: string): number | undefined => {
    const raw = env?.[key]
    if (typeof raw === 'number' && Number.isFinite(raw)) return raw
    if (typeof raw === 'string' && raw.trim() !== '') {
      const parsed = Number(raw.trim())
      if (Number.isFinite(parsed)) return parsed
    }
    return undefined
  }

  const rawGrace = overrides?.graceMinutes ?? readNum('UNATTENDED_CREDIT_GRACE_MINUTES')
  const graceMinutes =
    rawGrace != null && Number.isFinite(rawGrace)
      ? Math.min(MAX_GRACE_MINUTES, Math.max(MIN_GRACE_MINUTES, Math.trunc(rawGrace)))
      : DEFAULT_UNATTENDED_CREDIT_POLICY.graceMinutes

  const rawLookback = overrides?.defaultLookbackHours ?? readNum('UNATTENDED_CREDIT_LOOKBACK_HOURS')
  const maxOperationalLookbackHours =
    overrides?.maxOperationalLookbackHours ?? DEFAULT_UNATTENDED_CREDIT_POLICY.maxOperationalLookbackHours
  const defaultLookbackHours =
    rawLookback != null && Number.isFinite(rawLookback)
      ? Math.min(maxOperationalLookbackHours, Math.max(1, Math.trunc(rawLookback)))
      : DEFAULT_UNATTENDED_CREDIT_POLICY.defaultLookbackHours

  return {
    graceMinutes,
    defaultLookbackHours,
    maxOperationalLookbackHours,
  }
}

export function isUnattendedCreditAutoEnabled(env?: Record<string, unknown> | null): boolean {
  const raw = env?.UNATTENDED_APPOINTMENT_CREDIT_AUTO_ENABLED
  if (typeof raw === 'boolean') return raw
  if (typeof raw === 'string') return raw.trim().toLowerCase() === 'true'
  return false
}

/**
 * Canonical idempotency keys for unattended appointment wallet credits and reversals.
 */
export function buildUnattendedAppointmentCreditRef(appointmentPaymentId: string): string {
  return `unattended_appointment_wallet_credit:${appointmentPaymentId}`
}

export function buildUnattendedAppointmentWalletLegRef(appointmentPaymentId: string): string {
  return `unattended_appointment_wallet_leg:${appointmentPaymentId}`
}

export function buildUnattendedAppointmentReversalRef(
  appointmentPaymentId: string,
  partialTotalCents?: number | null,
): string {
  if (typeof partialTotalCents === 'number' && Number.isSafeInteger(partialTotalCents) && partialTotalCents > 0) {
    return `unattended_appointment_wallet_reversal:${appointmentPaymentId}:partial:${partialTotalCents}`
  }
  return `unattended_appointment_wallet_reversal:${appointmentPaymentId}`
}

/**
 * Splits a paid appointment into its exact wallet and external legs so mixed
 * payments restore each leg coherently without creating extra balance.
 */
export function computeFundingLegBreakdown(input: {
  provider: string
  grossAmountCents: number
  walletCreditCents?: number | null
  externalAmountCents?: number | null
}): FundingLegBreakdown | null {
  const totalCents = Math.trunc(input.grossAmountCents)
  if (!Number.isSafeInteger(totalCents) || totalCents <= 0) return null

  if (input.provider === 'autamedica_wallet') {
    return {
      totalCents,
      walletLegCents: totalCents,
      externalLegCents: 0,
      fundingMode: 'wallet_full',
    }
  }

  const rawWallet = typeof input.walletCreditCents === 'number' && Number.isFinite(input.walletCreditCents)
    ? Math.trunc(input.walletCreditCents)
    : 0
  const walletLegCents = Math.min(totalCents, Math.max(0, rawWallet))
  const externalLegCents = Math.max(0, totalCents - walletLegCents)

  return {
    totalCents,
    walletLegCents,
    externalLegCents,
    fundingMode: walletLegCents > 0 ? 'mixed_wallet_mercadopago' : 'external_only',
  }
}

function normalizeCurrency(raw: string | null | undefined): WalletCreditCurrency | null {
  const upper = (raw ?? '').trim().toUpperCase()
  if (upper === 'ARS' || upper === 'BRL') return upper
  return null
}

/**
 * Evaluates a single paid appointment against its #1430 attendance fact,
 * payment snapshot, grace window, and edge-case rules.
 */
export function evaluateUnattendedAppointmentCreditEligibility(input: {
  attendance: AttendanceClassificationFact
  billing: PaidAppointmentBillingSnapshot
  now?: Date | string | number
  policy?: Partial<UnattendedCreditPolicyConfig>
}): UnattendedCreditEligibilityDecision {
  const { attendance, billing } = input
  const policy = resolveUnattendedCreditPolicy(null, input.policy)
  const nowMs =
    input.now instanceof Date
      ? input.now.getTime()
      : typeof input.now === 'number'
        ? input.now
        : typeof input.now === 'string'
          ? Date.parse(input.now)
          : Date.now()

  const currency = normalizeCurrency(billing.currency)
  const base = {
    appointmentId: billing.appointmentId,
    paymentId: billing.paymentId,
    attendanceFinalState: attendance.finalState,
    currency,
    breakdown: null as FundingLegBreakdown | null,
    eligibleAt: null as string | null,
    graceRemainingSeconds: null as number | null,
  }

  // 1. QA isolation
  if (attendance.isQa) {
    return { ...base, decision: 'ineligible', eligible: false, reason: 'ineligible_qa_account' }
  }

  // 2. Payment must be approved (never credit pending/rejected/cancelled/refunded/charged_back)
  if (!attendance.isPaid || billing.paymentStatus !== 'approved') {
    return { ...base, decision: 'ineligible', eligible: false, reason: 'ineligible_payment_not_approved' }
  }

  // 3. Idempotency: already credited (automated, manual admin_wallet_credit, or legacy unit credit)
  if (billing.alreadyCreditedLedgerId || billing.hasLegacyConsultationCredit) {
    return { ...base, decision: 'ineligible', eligible: false, reason: 'ineligible_already_credited' }
  }

  // 4. Currency and exact monetary validity (ARS <-> ARS, BRL <-> BRL; zero cross-currency conversion)
  if (!currency) {
    return { ...base, decision: 'ineligible', eligible: false, reason: 'ineligible_unsupported_currency' }
  }
  const walletCurrency = normalizeCurrency(billing.walletCurrency)
  if (walletCurrency && walletCurrency !== currency) {
    return { ...base, decision: 'manual_review', eligible: false, reason: 'manual_review_currency_conflict' }
  }

  const breakdown = computeFundingLegBreakdown({
    provider: billing.provider,
    grossAmountCents: billing.grossAmountCents,
    walletCreditCents: billing.walletCreditCents,
    externalAmountCents: billing.externalAmountCents,
  })
  if (!breakdown) {
    return { ...base, decision: 'ineligible', eligible: false, reason: 'ineligible_invalid_amount' }
  }

  // 5. Rescheduled / still live appointment (no final attendance state yet, or start_time moved to future)
  const startMs = Date.parse(billing.appointmentStartTime)
  if (
    attendance.finalState === null ||
    (Number.isFinite(startMs) && startMs > nowMs && ['scheduled', 'confirmed'].includes(billing.appointmentStatus))
  ) {
    return {
      ...base,
      breakdown,
      decision: 'ineligible',
      eligible: false,
      reason: 'ineligible_not_finalized_or_rescheduled',
    }
  }

  // 6. Explicit edge-case handling by #1430 final state
  switch (attendance.finalState) {
    case 'atendida':
      // Includes completed appointments with proven video overlap even without prescription.
      return {
        ...base,
        breakdown,
        decision: 'ineligible',
        eligible: false,
        reason: 'ineligible_attended',
      }

    case 'paciente_ausente':
      // Documented policy: doctor showed up and waited; patient did not join -> no auto-credit.
      return {
        ...base,
        breakdown,
        decision: 'ineligible',
        eligible: false,
        reason: 'ineligible_patient_absent',
      }

    case 'ambos_ausentes':
      // Documented policy: neither party joined -> ambiguous/review unless explicit notice evidence.
      return {
        ...base,
        breakdown,
        decision: 'manual_review',
        eligible: false,
        reason: 'manual_review_both_absent',
      }

    case 'ambigua':
      // Includes completed without prescription AND without sufficient overlap, unattributed events,
      // or cancelled paid appointment without medico_ausente/sin_match evidence.
      return {
        ...base,
        breakdown,
        decision: 'manual_review',
        eligible: false,
        reason:
          attendance.evidence.closureReason === 'appointment_cancelled'
            ? 'manual_review_cancelled_paid_appointment'
            : 'manual_review_ambiguous_evidence',
      }

    case 'medico_ausente':
    case 'sin_match': {
      // 7. Configurable grace window after #1430 closure (default 60 min)
      const anchorIso =
        attendance.evidence.closedAt ??
        attendance.evidence.scheduledEndAt ??
        billing.appointmentEndTime ??
        null
      const anchorMs = anchorIso ? Date.parse(anchorIso) : Number.NaN

      if (!Number.isFinite(anchorMs)) {
        return {
          ...base,
          breakdown,
          decision: 'manual_review',
          eligible: false,
          reason: 'manual_review_missing_closure_timestamp',
        }
      }

      const eligibleAtMs = anchorMs + policy.graceMinutes * 60_000
      const eligibleAt = new Date(eligibleAtMs).toISOString()

      if (nowMs < eligibleAtMs) {
        return {
          ...base,
          breakdown,
          decision: 'defer_grace_window',
          eligible: false,
          reason: 'grace_window_not_elapsed',
          eligibleAt,
          graceRemainingSeconds: Math.max(1, Math.ceil((eligibleAtMs - nowMs) / 1000)),
        }
      }

      return {
        ...base,
        breakdown,
        decision: 'eligible_credit',
        eligible: true,
        reason: `eligible_${attendance.finalState}`,
        eligibleAt,
        graceRemainingSeconds: 0,
      }
    }
  }
}

export interface PostCreditReversalPlan {
  targetReversalCents: number
  reclaimableFromWalletCents: number
  shortfallCents: number
  resultingAvailableBalanceCents: number
  requiresFinanceShortfallRecord: boolean
}

/**
 * Pure calculation for reversing an unattended appointment's external-leg wallet
 * credit when Mercado Pago later sends a refund, partial refund, or chargeback.
 * Mirrors the DB trigger math so unit tests and operational previews stay aligned.
 */
export function computePostCreditPspReversalPlan(input: {
  externalLegCreditedCents: number
  alreadyReversedCents?: number
  availableWalletCents: number
  incomingPaymentStatus: 'partially_refunded' | 'refunded' | 'charged_back'
  incomingRefundedAmountCents?: number
}): PostCreditReversalPlan {
  const externalCredited = Math.max(0, Math.trunc(input.externalLegCreditedCents))
  const alreadyReversed = Math.max(0, Math.trunc(input.alreadyReversedCents ?? 0))
  const available = Math.max(0, Math.trunc(input.availableWalletCents))

  const cumulativeTarget =
    input.incomingPaymentStatus === 'partially_refunded'
      ? Math.min(externalCredited, Math.max(0, Math.trunc(input.incomingRefundedAmountCents ?? 0)))
      : externalCredited

  const targetReversalCents = Math.max(0, cumulativeTarget - alreadyReversed)
  const reclaimableFromWalletCents = Math.min(available, targetReversalCents)
  const shortfallCents = Math.max(0, targetReversalCents - reclaimableFromWalletCents)

  return {
    targetReversalCents,
    reclaimableFromWalletCents,
    shortfallCents,
    resultingAvailableBalanceCents: available - reclaimableFromWalletCents,
    requiresFinanceShortfallRecord: shortfallCents > 0,
  }
}
