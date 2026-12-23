/**
 * Explicit payment & settlement state machines, PII-minimized webhook
 * normalization, and integer-cent multi-currency ledger reconciliation helpers.
 *
 * Ref #1049 — all monetary amounts are strictly integer minor units (cents).
 */

export type PaymentLifecycleStatus =
  | 'pending'
  | 'approved'
  | 'partially_refunded'
  | 'refunded'
  | 'charged_back'
  | 'rejected'
  | 'cancelled'

export type SettlementLifecycleStatus =
  | 'pending'
  | 'processing'
  | 'settled'
  | 'failed'
  | 'reversed'
  | 'cancelled'

export type SettlementStepAction = 'begin' | 'complete' | 'fail' | 'reverse'

export type AttributionOriginType =
  | 'direct'
  | 'partner_qr'
  | 'pharmacy'
  | 'campaign'
  | 'doctor_referral'

export type PaymentWebhookTransitionDecision =
  | { action: 'apply'; reason: string }
  | { action: 'noop_idempotent'; reason: string }
  | { action: 'ignore_out_of_order'; reason: string }
  | { action: 'reject_conflict'; reason: string }

export type SettlementStepDecision =
  | { allowed: true; nextStatus: SettlementLifecycleStatus; idempotent: boolean; resumed: boolean; reason: string }
  | { allowed: false; reason: string }

/** Allowed forward transitions for payment lifecycle. */
export const PAYMENT_TRANSITIONS: Readonly<Record<PaymentLifecycleStatus, readonly PaymentLifecycleStatus[]>> = {
  pending: ['approved', 'rejected', 'cancelled', 'refunded', 'charged_back'],
  rejected: ['approved', 'cancelled'],
  cancelled: ['approved'],
  approved: ['partially_refunded', 'refunded', 'charged_back'],
  partially_refunded: ['partially_refunded', 'refunded', 'charged_back'],
  refunded: [],
  charged_back: [],
}

/** Allowed transitions for resumable settlement/payout lifecycle. */
export const SETTLEMENT_TRANSITIONS: Readonly<Record<SettlementLifecycleStatus, readonly SettlementLifecycleStatus[]>> = {
  pending: ['processing', 'cancelled'],
  processing: ['settled', 'failed'],
  failed: ['processing', 'cancelled'],
  settled: ['reversed'],
  reversed: [],
  cancelled: [],
}

export function isPaymentLifecycleStatus(value: string | null | undefined): value is PaymentLifecycleStatus {
  if (!value) return false
  return Object.prototype.hasOwnProperty.call(PAYMENT_TRANSITIONS, value)
}

export function isSettlementLifecycleStatus(value: string | null | undefined): value is SettlementLifecycleStatus {
  if (!value) return false
  return Object.prototype.hasOwnProperty.call(SETTLEMENT_TRANSITIONS, value)
}

export function canTransitionPaymentStatus(
  from: PaymentLifecycleStatus,
  to: PaymentLifecycleStatus,
): boolean {
  return PAYMENT_TRANSITIONS[from].includes(to)
}

export function canTransitionSettlementStatus(
  from: SettlementLifecycleStatus,
  to: SettlementLifecycleStatus,
): boolean {
  return SETTLEMENT_TRANSITIONS[from].includes(to)
}

/**
 * Evaluates an incoming provider status update against the local payment state
 * so duplicate or out-of-order webhooks never regress confirmed/terminal states
 * or overwrite a confirmed provider payment identity.
 */
export function evaluatePaymentWebhookTransition(input: {
  currentStatus: PaymentLifecycleStatus | null
  incomingStatus: PaymentLifecycleStatus
  currentProviderPaymentId?: string | null
  incomingProviderPaymentId?: string | null
  currentRefundedCents?: number
  incomingRefundedCents?: number
}): PaymentWebhookTransitionDecision {
  const {
    currentStatus,
    incomingStatus,
    currentProviderPaymentId,
    incomingProviderPaymentId,
    currentRefundedCents = 0,
    incomingRefundedCents = 0,
  } = input

  if (!currentStatus) {
    return { action: 'apply', reason: 'initial_payment_state' }
  }

  const confirmedStatuses: readonly PaymentLifecycleStatus[] = [
    'approved',
    'partially_refunded',
    'refunded',
    'charged_back',
  ]

  if (
    confirmedStatuses.includes(currentStatus) &&
    currentProviderPaymentId &&
    incomingProviderPaymentId &&
    currentProviderPaymentId !== incomingProviderPaymentId
  ) {
    return { action: 'reject_conflict', reason: 'provider_payment_id_conflict' }
  }

  if (currentStatus === incomingStatus) {
    if (
      incomingStatus === 'partially_refunded' &&
      Number.isSafeInteger(incomingRefundedCents) &&
      incomingRefundedCents > currentRefundedCents
    ) {
      return { action: 'apply', reason: 'incremental_partial_refund' }
    }
    return { action: 'noop_idempotent', reason: 'already_in_target_status' }
  }

  if (currentStatus === 'refunded' || currentStatus === 'charged_back') {
    return { action: 'ignore_out_of_order', reason: `terminal_state_${currentStatus}` }
  }

  if (!canTransitionPaymentStatus(currentStatus, incomingStatus)) {
    return {
      action: 'ignore_out_of_order',
      reason: `disallowed_regression_${currentStatus}_to_${incomingStatus}`,
    }
  }

  if (
    incomingStatus === 'partially_refunded' &&
    incomingRefundedCents < currentRefundedCents
  ) {
    return { action: 'ignore_out_of_order', reason: 'stale_refund_amount' }
  }

  return { action: 'apply', reason: `transition_${currentStatus}_to_${incomingStatus}` }
}

/**
 * Evaluates a settlement/payout step so a failure mid-settlement can be resumed
 * safely with the same idempotency key while double payouts are blocked.
 */
export function evaluateSettlementStep(input: {
  currentStatus: SettlementLifecycleStatus
  action: SettlementStepAction
  currentPayoutReference?: string | null
  incomingPayoutReference?: string | null
  attemptCount?: number
}): SettlementStepDecision {
  const {
    currentStatus,
    action,
    currentPayoutReference,
    incomingPayoutReference,
    attemptCount = 0,
  } = input
  const cleanRef = incomingPayoutReference?.trim() ?? ''

  if (action === 'begin') {
    if (currentStatus === 'settled') {
      return { allowed: false, reason: 'settlement_already_settled' }
    }
    if (currentStatus === 'reversed' || currentStatus === 'cancelled') {
      return { allowed: false, reason: `settlement_terminal_${currentStatus}` }
    }
    if (currentStatus === 'processing') {
      return {
        allowed: true,
        nextStatus: 'processing',
        idempotent: true,
        resumed: true,
        reason: 'settlement_processing_resumed',
      }
    }
    return {
      allowed: true,
      nextStatus: 'processing',
      idempotent: false,
      resumed: currentStatus === 'failed' || attemptCount > 0,
      reason: currentStatus === 'failed' ? 'settlement_retry_after_failure' : 'settlement_started',
    }
  }

  if (action === 'fail') {
    if (currentStatus === 'settled') {
      return { allowed: false, reason: 'settlement_already_settled' }
    }
    if (currentStatus === 'failed') {
      return {
        allowed: true,
        nextStatus: 'failed',
        idempotent: true,
        resumed: false,
        reason: 'settlement_already_failed',
      }
    }
    if (currentStatus !== 'processing') {
      return { allowed: false, reason: `cannot_fail_from_${currentStatus}` }
    }
    return {
      allowed: true,
      nextStatus: 'failed',
      idempotent: false,
      resumed: false,
      reason: 'settlement_marked_failed',
    }
  }

  if (action === 'complete') {
    if (!cleanRef) {
      return { allowed: false, reason: 'payout_reference_required' }
    }
    if (currentStatus === 'settled') {
      if (currentPayoutReference === cleanRef) {
        return {
          allowed: true,
          nextStatus: 'settled',
          idempotent: true,
          resumed: false,
          reason: 'settlement_already_settled_idempotent',
        }
      }
      return { allowed: false, reason: 'settlement_already_settled_with_different_reference' }
    }
    if (currentStatus !== 'processing') {
      return { allowed: false, reason: `cannot_complete_from_${currentStatus}` }
    }
    return {
      allowed: true,
      nextStatus: 'settled',
      idempotent: false,
      resumed: attemptCount > 1,
      reason: 'settlement_completed',
    }
  }

  // reverse
  if (currentStatus === 'reversed') {
    return {
      allowed: true,
      nextStatus: 'reversed',
      idempotent: true,
      resumed: false,
      reason: 'settlement_already_reversed',
    }
  }
  if (currentStatus !== 'settled') {
    return { allowed: false, reason: `cannot_reverse_from_${currentStatus}` }
  }
  return {
    allowed: true,
    nextStatus: 'reversed',
    idempotent: false,
    resumed: false,
    reason: 'settlement_reversed',
  }
}

const ALLOWED_MINIMIZED_KEYS = new Set([
  'id',
  'type',
  'action',
  'status',
  'status_detail',
  'currency_id',
  'transaction_amount',
  'transaction_amount_refunded',
  'date_approved',
  'date_last_updated',
  'external_reference',
  'payment_type',
  'live_mode',
  'data_id',
  'request_id',
])

/**
 * Produces a strictly minimized webhook payload safe to persist in
 * payment_webhook_events: strips card fields, tokens, emails, phones, CPFs, DNIs.
 */
export function minimizeWebhookPayload(
  raw: Record<string, unknown> | null | undefined,
  extra?: { dataId?: string | null; requestId?: string | null; paymentType?: string | null },
): Record<string, unknown> {
  const minimized: Record<string, unknown> = {}
  if (raw) {
    for (const [key, value] of Object.entries(raw)) {
      if (!ALLOWED_MINIMIZED_KEYS.has(key)) continue
      if (
        typeof value === 'string' ||
        typeof value === 'number' ||
        typeof value === 'boolean' ||
        value === null
      ) {
        minimized[key] = value
      }
    }
  }

  if (extra?.dataId) minimized.data_id = extra.dataId
  if (extra?.requestId) minimized.request_id = extra.requestId
  if (extra?.paymentType) minimized.payment_type = extra.paymentType
  return minimized
}

/**
 * Builds a deterministic provider_event_id for webhook deduplication.
 * Prefers the provider's delivery request ID; falls back to a canonical tuple
 * when a provider omits x-request-id.
 */
export function buildProviderWebhookEventId(input: {
  provider: string
  requestId?: string | null
  eventType: string
  dataId: string
  action?: string | null
}): string {
  const cleanRequestId = input.requestId?.trim()
  if (cleanRequestId && cleanRequestId.length >= 4) {
    return `${input.provider}:${cleanRequestId}:${input.dataId}`
  }
  const cleanAction = input.action?.trim() || input.eventType.trim()
  return `${input.provider}:${cleanAction}:${input.dataId}`
}

export interface LedgerEntryLike {
  payment_id: string
  currency: string
  entry_type:
    | 'payment_gross'
    | 'platform_fee'
    | 'processor_fee'
    | 'partner_commission'
    | 'settlement_accrual'
    | 'settlement_payout'
    | 'refund_gross'
    | 'refund_fee_reversal'
    | 'chargeback_gross'
    | 'adjustment_compensating'
  amount_cents: number
  metadata?: Record<string, unknown> | null
}

export interface CurrencyLedgerBalance {
  currency: string
  grossCents: number
  platformFeeCents: number
  processorFeeCents: number
  partnerCommissionCents: number
  totalFeesCents: number
  refundedCents: number
  chargebackCents: number
  netCents: number
  accruedNetCents: number
  paidOutCents: number
  reconciliationDeltaCents: number
  balanced: boolean
}

/**
 * Pure integer-cent ledger balance checker per ISO 4217 currency.
 * Never mixes currencies and never uses floating-point arithmetic.
 */
export function computeCurrencyLedgerBalances(
  entries: readonly LedgerEntryLike[],
): Record<string, CurrencyLedgerBalance> {
  const byCurrency: Record<string, CurrencyLedgerBalance> = {}

  const bucket = (rawCurrency: string): CurrencyLedgerBalance => {
    const currency = rawCurrency.trim().toUpperCase() || 'UNKNOWN'
    const existing = byCurrency[currency]
    if (existing) return existing
    const fresh: CurrencyLedgerBalance = {
      currency,
      grossCents: 0,
      platformFeeCents: 0,
      processorFeeCents: 0,
      partnerCommissionCents: 0,
      totalFeesCents: 0,
      refundedCents: 0,
      chargebackCents: 0,
      netCents: 0,
      accruedNetCents: 0,
      paidOutCents: 0,
      reconciliationDeltaCents: 0,
      balanced: true,
    }
    byCurrency[currency] = fresh
    return fresh
  }

  for (const entry of entries) {
    if (!Number.isSafeInteger(entry.amount_cents) || entry.amount_cents <= 0) {
      throw new Error(`invalid_ledger_entry_amount_cents:${entry.amount_cents}`)
    }
    const row = bucket(entry.currency)
    switch (entry.entry_type) {
      case 'payment_gross':
        row.grossCents += entry.amount_cents
        break
      case 'platform_fee':
        row.platformFeeCents += entry.amount_cents
        break
      case 'refund_fee_reversal':
        row.platformFeeCents -= entry.amount_cents
        break
      case 'processor_fee':
        row.processorFeeCents += entry.amount_cents
        break
      case 'partner_commission':
        row.partnerCommissionCents += entry.amount_cents
        break
      case 'refund_gross':
        row.refundedCents += entry.amount_cents
        break
      case 'chargeback_gross':
        row.chargebackCents += entry.amount_cents
        break
      case 'settlement_accrual':
        row.accruedNetCents += entry.amount_cents
        break
      case 'settlement_payout':
        row.paidOutCents += entry.amount_cents
        break
      case 'adjustment_compensating': {
        const reason = typeof entry.metadata?.reason === 'string' ? entry.metadata.reason : ''
        if (
          reason === 'full_refund_settlement_reversal' ||
          reason === 'partial_refund_settlement_adjustment' ||
          reason === 'processor_fee_settlement_adjustment' ||
          reason === 'chargeback_settlement_reversal'
        ) {
          row.accruedNetCents -= entry.amount_cents
        }
        break
      }
    }
  }

  for (const row of Object.values(byCurrency)) {
    row.totalFeesCents = row.platformFeeCents + row.processorFeeCents + row.partnerCommissionCents
    row.netCents = row.grossCents - row.totalFeesCents - row.refundedCents - row.chargebackCents
    row.reconciliationDeltaCents = row.netCents - row.accruedNetCents
    row.balanced = row.reconciliationDeltaCents === 0
  }

  return byCurrency
}
