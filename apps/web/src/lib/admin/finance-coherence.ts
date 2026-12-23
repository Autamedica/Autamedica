/**
 * Admin Finance, Authorizations, Manual Overrides & Commissions Coherence Engine
 * (Issue #1068).
 *
 * Pure TypeScript module — zero React or Supabase imports so it executes
 * identically across API routes, Astro SSR, React islands, exports, and Vitest.
 * All monetary amounts are strictly integer minor units (cents).
 */
import type { Locale } from '../../i18n/index'
import {
  computeAdminPeriodRange,
  type AdminPeriodPreset,
  type AdminPeriodRange,
} from './operator-context'

export type FinanceDataScope = 'production' | 'qa_only' | 'all'
export type FinanceCountryCode = 'AR' | 'BR' | 'UNKNOWN'
export type FinanceCountryFilter = 'ALL' | 'AR' | 'BR' | 'UNKNOWN'
export type FinanceRecordType =
  | 'consultation_payment'
  | 'pharmacy_dispatch_payment'
  | 'doctor_payout'
  | 'refund'
  | 'adjustment'
  | 'commission'

export type CommissionMode = 'percentage_bps' | 'fixed_minor' | 'disabled'
export type CommissionRecognitionEvent = 'booking' | 'payment_confirmed' | 'appointment_completed'
export type CommissionReversalPolicy = 'full_reversal_entry' | 'proportional_adjustment'

export interface CommissionRule {
  id: string
  version: number
  countryCode: 'AR' | 'BR' | 'ALL'
  paymentDomain: 'appointment' | 'pharmacy_dispatch'
  specialty: string | null
  doctorId: string | null
  currency: string
  commissionMode: CommissionMode
  rateBps: number
  fixedMinor: number
  recognitionEvent: CommissionRecognitionEvent
  reversalPolicy: CommissionReversalPolicy
  effectiveFrom: string
  effectiveTo: string | null
  commercialDecisionReason: string
  commercialDecisionRef: string | null
}

export interface CommissionBreakdown {
  grossMinor: number
  platformCommissionMinor: number
  partnerCommissionMinor: number
  processorFeeMinor: number
  doctorNetMinor: number
  currency: string
  ruleId: string | null
  ruleVersion: number | null
  ruleMode: CommissionMode
  rateBps: number
  zeroCommissionReasonCode:
    | null
    | 'configured_disabled'
    | 'not_partner_referred'
    | 'payment_not_confirmed'
    | 'refunded_or_reversed'
    | 'test_data_excluded'
  explanationEs: string
  explanationPt: string
}

export interface UnifiedFinanceRecord {
  id: string
  recordType: FinanceRecordType
  domain: 'appointment' | 'pharmacy_dispatch'
  status: string
  currency: string
  country: FinanceCountryCode
  createdAt: string
  paidAt: string | null
  grossAmountMinor: number
  platformCommissionMinor: number
  partnerCommissionMinor: number
  processorFeeMinor: number
  doctorNetMinor: number
  settlementStatus: string | null
  provider: string
  providerPaymentId: string | null
  originId: string
  appointmentId: string | null
  dispatchRequestId: string | null
  patient: { id: string; name: string; email: string }
  doctor: {
    id: string
    name: string
    email: string
    cbu: string | null
    alias: string | null
  }
  earningId: string | null
  hasManualOverride: boolean
  manualOverrideBy: string | null
  manualOverrideReason: string | null
  manualOverrideEvidenceRef: string | null
  commissionRuleId: string | null
  commissionRuleVersion: number | null
  commissionExplanationEs: string
  commissionExplanationPt: string
  isTestData: boolean
  testDataReasons: string[]
  reconciledWithLedger: boolean
  ledgerEntryCount: number
  metadata?: Record<string, unknown> | null
}

export interface FinanceFilterParams {
  period?: AdminPeriodPreset
  fromDate?: string | null
  toDate?: string | null
  timeZone?: string
  country?: FinanceCountryFilter
  currency?: string
  status?: string
  recordType?: FinanceRecordType | 'ALL'
  doctorId?: string
  search?: string
  dataScope?: FinanceDataScope
  now?: Date
}

export interface CurrencyFinanceTotals {
  currency: string
  recordCount: number
  approvedCount: number
  pendingCount: number
  refundedCount: number
  grossApproved: number
  grossRefunded: number
  grossPending: number
  platformFees: number
  partnerCommissions: number
  processorFees: number
  pendingPayouts: number
  paidPayouts: number
  manualOverrideCount: number
}

export interface FinanceReconciliationSummary {
  byCurrency: Record<string, CurrencyFinanceTotals>
  counts: {
    totalObservedRecords: number
    productionRecords: number
    qaExcludedRecords: number
    visibleRecords: number
    manualOverrideRecords: number
    byDomain: Record<'appointment' | 'pharmacy_dispatch', number>
    byType: Record<string, number>
    byStatus: Record<string, number>
    byCountry: Record<FinanceCountryCode, number>
  }
  periodWindow: AdminPeriodRange
  dataScope: FinanceDataScope
  amountsReconciledWithProvider: false
  ledgerReconciled: boolean
  ledgerUnreconciledCount: number
}

// ── Default baseline commission rules (used as read fallback before SQL migration) ─

export const DEFAULT_COMMISSION_RULES: readonly CommissionRule[] = [
  {
    id: 'default-ar-appointment-v1',
    version: 1,
    countryCode: 'AR',
    paymentDomain: 'appointment',
    specialty: null,
    doctorId: null,
    currency: 'ARS',
    commissionMode: 'percentage_bps',
    rateBps: 1800,
    fixedMinor: 0,
    recognitionEvent: 'payment_confirmed',
    reversalPolicy: 'full_reversal_entry',
    effectiveFrom: '2026-01-01T00:00:00Z',
    effectiveTo: null,
    commercialDecisionReason:
      'Regla vigente de plataforma AutaMedica: 18% sobre consultas agendadas pagadas en ARS; revertida por asiento compensatorio ante reembolso.',
    commercialDecisionRef: 'POLICY-COMM-AR-APT-V1',
  },
  {
    id: 'default-br-appointment-v1',
    version: 1,
    countryCode: 'BR',
    paymentDomain: 'appointment',
    specialty: null,
    doctorId: null,
    currency: 'BRL',
    commissionMode: 'percentage_bps',
    rateBps: 1800,
    fixedMinor: 0,
    recognitionEvent: 'payment_confirmed',
    reversalPolicy: 'full_reversal_entry',
    effectiveFrom: '2026-01-01T00:00:00Z',
    effectiveTo: null,
    commercialDecisionReason:
      'Regra vigente da plataforma AutaMedica: 18% sobre consultas agendadas pagas em BRL; estornada por lançamento compensatório em caso de reembolso.',
    commercialDecisionRef: 'POLICY-COMM-BR-APT-V1',
  },
  {
    id: 'default-br-pharmacy-v1',
    version: 1,
    countryCode: 'BR',
    paymentDomain: 'pharmacy_dispatch',
    specialty: null,
    doctorId: null,
    currency: 'BRL',
    commissionMode: 'disabled',
    rateBps: 0,
    fixedMinor: 0,
    recognitionEvent: 'payment_confirmed',
    reversalPolicy: 'full_reversal_entry',
    effectiveFrom: '2026-01-01T00:00:00Z',
    effectiveTo: null,
    commercialDecisionReason:
      'Comissão percentual de plataforma desativada por decisão comercial em Farmácia Express BR: receita governada por tarifário fixo por país e comissão de canal (Jordan/parceiro) na primeira aquisição.',
    commercialDecisionRef: 'POLICY-COMM-BR-PHARM-V1',
  },
  {
    id: 'default-ar-pharmacy-v1',
    version: 1,
    countryCode: 'AR',
    paymentDomain: 'pharmacy_dispatch',
    specialty: null,
    doctorId: null,
    currency: 'ARS',
    commissionMode: 'disabled',
    rateBps: 0,
    fixedMinor: 0,
    recognitionEvent: 'payment_confirmed',
    reversalPolicy: 'full_reversal_entry',
    effectiveFrom: '2026-01-01T00:00:00Z',
    effectiveTo: null,
    commercialDecisionReason:
      'Comisión porcentual de plataforma desactivada por decisión comercial en Farmacia Express AR: margen gobernado por tarifario fijo por país y comisión de canal cuando corresponde.',
    commercialDecisionRef: 'POLICY-COMM-AR-PHARM-V1',
  },
]

export const DEFAULT_OVERRIDE_POLICIES: Readonly<
  Record<string, { currency: string; dualApprovalThresholdMinor: number; allowedRoles: readonly string[] }>
> = {
  BRL: { currency: 'BRL', dualApprovalThresholdMinor: 20_000, allowedRoles: ['admin', 'platform_admin'] },
  ARS: { currency: 'ARS', dualApprovalThresholdMinor: 5_000_000, allowedRoles: ['admin', 'platform_admin'] },
  USD: { currency: 'USD', dualApprovalThresholdMinor: 5_000, allowedRoles: ['admin', 'platform_admin'] },
}

// ── 1. QA / Test Data Classification ─────────────────────────────────────────

const TEST_EMAIL_RE =
  /(@autamedica\.test$|@example\.(com|org|net)$|\+(qa|test|e2e|smoke)@|^(qa|test|smoke|e2e)[._-])/i
const TEST_TOKEN_RE = /(^|[-_:\s])(qa|test|smoke|e2e|sandbox|instrumented|dummy)([-_:\s]|$)/i

export function classifyFinanceTestRecord(input: {
  isTestDataFlag?: boolean | null
  metadata?: Record<string, unknown> | null
  emails?: Array<string | null | undefined>
  references?: Array<string | null | undefined>
  names?: Array<string | null | undefined>
}): { isTestData: boolean; reasons: string[] } {
  const reasons: string[] = []
  if (input.isTestDataFlag === true) {
    reasons.push('db_is_test_data_flag')
  }
  const meta = input.metadata ?? null
  if (meta) {
    if (meta.is_test === true || meta.is_qa === true || meta.is_test_data === true) {
      reasons.push('metadata_test_flag')
    }
    const env = typeof meta.environment === 'string' ? meta.environment.trim().toLowerCase() : ''
    if (env === 'qa' || env === 'test' || env === 'sandbox' || env === 'staging') {
      reasons.push(`metadata_env_${env}`)
    }
    if (meta.live_mode === false) {
      reasons.push('provider_sandbox_mode')
    }
  }
  for (const email of input.emails ?? []) {
    if (typeof email === 'string' && TEST_EMAIL_RE.test(email.trim())) {
      reasons.push('test_email_pattern')
      break
    }
  }
  for (const ref of input.references ?? []) {
    if (typeof ref === 'string' && TEST_TOKEN_RE.test(ref.trim())) {
      reasons.push('test_reference_pattern')
      break
    }
  }
  for (const name of input.names ?? []) {
    if (typeof name === 'string' && TEST_TOKEN_RE.test(name.trim())) {
      reasons.push('test_name_pattern')
      break
    }
  }

  return { isTestData: reasons.length > 0, reasons }
}

export function normalizeFinanceCountry(
  explicitCountry?: string | null,
  currency?: string | null,
): FinanceCountryCode {
  const normalized = explicitCountry?.trim().toUpperCase() ?? ''
  if (normalized === 'AR' || normalized === 'BR') return normalized
  const curr = currency?.trim().toUpperCase() ?? ''
  if (curr === 'ARS') return 'AR'
  if (curr === 'BRL') return 'BR'
  return 'UNKNOWN'
}

// ── 2. Versioned Commission Rule Resolution & Calculation ───────────────────

export function resolveActiveCommissionRule(
  rules: readonly CommissionRule[],
  query: {
    paymentDomain: 'appointment' | 'pharmacy_dispatch'
    countryCode: FinanceCountryCode
    specialty?: string | null
    doctorId?: string | null
    atIso?: string | null
  },
): CommissionRule | null {
  const atMs = query.atIso ? Date.parse(query.atIso) : Date.now()
  const safeAtMs = Number.isFinite(atMs) ? atMs : Date.now()
  const targetSpecialty = query.specialty?.trim().toLowerCase() ?? null

  const activeCandidates = rules.filter((rule) => {
    if (rule.paymentDomain !== query.paymentDomain) return false
    if (rule.countryCode !== 'ALL' && rule.countryCode !== query.countryCode) return false
    if (rule.doctorId && rule.doctorId !== query.doctorId) return false
    if (rule.specialty && rule.specialty.trim().toLowerCase() !== targetSpecialty) return false
    const fromMs = Date.parse(rule.effectiveFrom)
    const toMs = rule.effectiveTo ? Date.parse(rule.effectiveTo) : Infinity
    return Number.isFinite(fromMs) && safeAtMs >= fromMs && safeAtMs < toMs
  })

  if (activeCandidates.length === 0) return null

  const specificityScore = (rule: CommissionRule): number => {
    let score = 0
    if (rule.doctorId) score += 100
    if (rule.specialty) score += 40
    if (rule.countryCode !== 'ALL') score += 20
    return score
  }

  activeCandidates.sort((a, b) => {
    const diff = specificityScore(b) - specificityScore(a)
    if (diff !== 0) return diff
    return b.version - a.version
  })

  return activeCandidates[0] ?? null
}

export function calculateCommissionBreakdown(input: {
  grossMinor: number
  currency: string
  paymentStatus: string
  processorFeeMinor?: number
  partnerCommissionMinor?: number
  doctorFeeOverrideMinor?: number | null
  isTestData?: boolean
  rule: CommissionRule | null
}): CommissionBreakdown {
  const currency = input.currency.trim().toUpperCase() || 'UNKNOWN'
  const grossMinor = Math.max(0, Math.round(input.grossMinor))
  const processorFeeMinor = Math.max(0, Math.round(input.processorFeeMinor ?? 0))
  const partnerCommissionMinor = Math.max(0, Math.round(input.partnerCommissionMinor ?? 0))
  const rule = input.rule

  const isConfirmed = input.paymentStatus === 'approved' || input.paymentStatus === 'partially_refunded'
  const isReversed =
    input.paymentStatus === 'refunded' ||
    input.paymentStatus === 'charged_back' ||
    input.paymentStatus === 'cancelled' ||
    input.paymentStatus === 'rejected'

  if (!isConfirmed) {
    const code = isReversed ? 'refunded_or_reversed' : 'payment_not_confirmed'
    return {
      grossMinor,
      platformCommissionMinor: 0,
      partnerCommissionMinor: 0,
      processorFeeMinor: 0,
      doctorNetMinor: 0,
      currency,
      ruleId: rule?.id ?? null,
      ruleVersion: rule?.version ?? null,
      ruleMode: rule?.commissionMode ?? 'disabled',
      rateBps: rule?.rateBps ?? 0,
      zeroCommissionReasonCode: code,
      explanationEs: isReversed
        ? 'Comisión en 0: pago reembolsado, cancelado o revertido mediante asiento compensatorio.'
        : 'Comisión en 0: el pago aún no fue confirmado (solo se reconoce al confirmarse el pago).',
      explanationPt: isReversed
        ? 'Comissão em 0: pagamento estornado, cancelado ou revertido por lançamento compensatório.'
        : 'Comissão em 0: pagamento ainda não confirmado (reconhecida apenas na confirmação).',
    }
  }

  let platformCommissionMinor = 0
  if (rule?.commissionMode === 'percentage_bps') {
    platformCommissionMinor = Math.round((grossMinor * rule.rateBps) / 10_000)
  } else if (rule?.commissionMode === 'fixed_minor') {
    platformCommissionMinor = Math.min(grossMinor, rule.fixedMinor)
  }

  const doctorNetMinor =
    typeof input.doctorFeeOverrideMinor === 'number' && Number.isFinite(input.doctorFeeOverrideMinor)
      ? Math.max(0, Math.round(input.doctorFeeOverrideMinor))
      : Math.max(0, grossMinor - platformCommissionMinor - processorFeeMinor)

  if (platformCommissionMinor === 0 && partnerCommissionMinor === 0) {
    const reasonText = rule?.commercialDecisionReason?.trim()
    const sinceDate = rule?.effectiveFrom ? rule.effectiveFrom.slice(0, 10) : '2026-01-01'
    const refTag = rule?.commercialDecisionRef ? ` (${rule.commercialDecisionRef})` : ''
    return {
      grossMinor,
      platformCommissionMinor: 0,
      partnerCommissionMinor: 0,
      processorFeeMinor,
      doctorNetMinor,
      currency,
      ruleId: rule?.id ?? null,
      ruleVersion: rule?.version ?? null,
      ruleMode: rule?.commissionMode ?? 'disabled',
      rateBps: 0,
      zeroCommissionReasonCode: 'configured_disabled',
      explanationEs: reasonText
        ? `Comisión en 0 por decisión configurada desde ${sinceDate}${refTag}: ${reasonText}`
        : `Comisión desactivada desde ${sinceDate}${refTag} por configuración comercial vigente.`,
      explanationPt: reasonText
        ? `Comissão em 0 por decisão configurada desde ${sinceDate}${refTag}: ${reasonText}`
        : `Comissão desativada desde ${sinceDate}${refTag} por decisão comercial vigente.`,
    }
  }

  const pct = rule && rule.commissionMode === 'percentage_bps' ? `${(rule.rateBps / 100).toFixed(2)}%` : 'fija'
  const refTag = rule?.commercialDecisionRef ? ` · ${rule.commercialDecisionRef}` : ''
  return {
    grossMinor,
    platformCommissionMinor,
    partnerCommissionMinor,
    processorFeeMinor,
    doctorNetMinor,
    currency,
    ruleId: rule?.id ?? null,
    ruleVersion: rule?.version ?? null,
    ruleMode: rule?.commissionMode ?? 'percentage_bps',
    rateBps: rule?.rateBps ?? 0,
    zeroCommissionReasonCode: null,
    explanationEs:
      platformCommissionMinor > 0
        ? `Regla v${rule?.version ?? 1} (${pct}${refTag}): comisión aplicada al confirmarse el pago.`
        : `Comisión de canal registrada (${currency}); comisión porcentual de plataforma desactivada por regla v${rule?.version ?? 1}.`,
    explanationPt:
      platformCommissionMinor > 0
        ? `Regra v${rule?.version ?? 1} (${pct}${refTag}): comissão aplicada na confirmação do pagamento.`
        : `Comissão de canal registrada (${currency}); comissão percentual da plataforma desativada pela regra v${rule?.version ?? 1}.`,
  }
}

export interface RefundReversalEntrySpec {
  idempotencyKey: string
  entryType: 'refund_gross' | 'refund_fee_reversal' | 'adjustment_compensating'
  direction: 'credit' | 'debit'
  amountCents: number
  currency: string
  reason: string
}

/**
 * Pure deterministic calculator for refund compensating ledger entries.
 * Preserves original ledger rows and guarantees idempotent keys across duplicate webhooks.
 */
export function computeRefundReversalEntries(input: {
  paymentId: string
  currency: string
  grossCents: number
  platformFeeCents: number
  doctorNetCents: number
  refundedCents?: number
  existingIdempotencyKeys?: ReadonlySet<string>
}): RefundReversalEntrySpec[] {
  const currency = input.currency.trim().toUpperCase()
  const refundAmount = Math.min(input.grossCents, Math.max(0, input.refundedCents ?? input.grossCents))
  if (refundAmount <= 0) return []

  const isFullRefund = refundAmount >= input.grossCents
  const specs: RefundReversalEntrySpec[] = [
    {
      idempotencyKey: `ledger:appointment:${input.paymentId}:refund_gross:0:${refundAmount}`,
      entryType: 'refund_gross',
      direction: 'debit',
      amountCents: refundAmount,
      currency,
      reason: isFullRefund ? 'full_refund_gross' : 'partial_refund_gross',
    },
  ]

  if (isFullRefund && input.platformFeeCents > 0) {
    specs.push({
      idempotencyKey: `ledger:appointment:${input.paymentId}:refund_fee_reversal`,
      entryType: 'refund_fee_reversal',
      direction: 'credit',
      amountCents: input.platformFeeCents,
      currency,
      reason: 'full_refund_platform_fee_reversal',
    })
  }

  const netReversal = isFullRefund
    ? input.doctorNetCents
    : Math.min(input.doctorNetCents, refundAmount)
  if (netReversal > 0) {
    specs.push({
      idempotencyKey: isFullRefund
        ? `ledger:appointment:${input.paymentId}:refund_settlement_reversal`
        : `ledger:appointment:${input.paymentId}:partial_refund_adj:0:${refundAmount}`,
      entryType: 'adjustment_compensating',
      direction: 'credit',
      amountCents: netReversal,
      currency,
      reason: isFullRefund ? 'full_refund_settlement_reversal' : 'partial_refund_settlement_adjustment',
    })
  }

  const existing = input.existingIdempotencyKeys
  if (!existing || existing.size === 0) return specs
  return specs.filter((item) => !existing.has(item.idempotencyKey))
}

// ── 3. Unified Finance Filtering & Strict Per-Currency Aggregation ──────────

export function filterAndSummarizeFinanceRecords(
  allRecords: readonly UnifiedFinanceRecord[],
  params: FinanceFilterParams = {},
): { records: UnifiedFinanceRecord[]; summary: FinanceReconciliationSummary } {
  const dataScope: FinanceDataScope = params.dataScope ?? 'production'
  const periodRange = computeAdminPeriodRange({
    preset: params.period ?? 'all',
    timeZone: params.timeZone ?? 'America/Argentina/Buenos_Aires',
    fromDate: params.fromDate,
    toDate: params.toDate,
    now: params.now,
  })

  const countryFilter = params.country && params.country !== 'ALL' ? params.country : null
  const currencyFilter = params.currency && params.currency !== 'ALL'
    ? params.currency.trim().toUpperCase()
    : null
  const statusFilter = params.status?.trim().toLowerCase() || null
  const typeFilter = params.recordType && params.recordType !== 'ALL' ? params.recordType : null
  const doctorIdFilter = params.doctorId?.trim() || null
  const searchLower = params.search?.trim().toLowerCase() || ''

  const inPeriod = (record: UnifiedFinanceRecord): boolean => {
    if (periodRange.startMs === null && periodRange.endMs === null) return true
    const ts = Date.parse(record.paidAt ?? record.createdAt)
    if (!Number.isFinite(ts)) return false
    if (periodRange.startMs !== null && ts < periodRange.startMs) return false
    if (periodRange.endMs !== null && ts >= periodRange.endMs) return false
    return true
  }

  // First apply non-QA filters so qaExcludedRecords reflects the exact filtered slice.
  const preScopeFiltered = allRecords.filter((rec) => {
    if (!inPeriod(rec)) return false
    if (countryFilter && rec.country !== countryFilter) return false
    if (currencyFilter && rec.currency.toUpperCase() !== currencyFilter) return false
    if (statusFilter && rec.status.toLowerCase() !== statusFilter) return false
    if (typeFilter && rec.recordType !== typeFilter) return false
    if (doctorIdFilter && rec.doctor.id !== doctorIdFilter) return false
    if (searchLower) {
      const hay = [
        rec.id,
        rec.originId,
        rec.providerPaymentId ?? '',
        rec.patient.name,
        rec.patient.email,
        rec.doctor.name,
        rec.doctor.email,
        rec.currency,
        rec.country,
      ]
        .join(' ')
        .toLowerCase()
      if (!hay.includes(searchLower)) return false
    }
    return true
  })

  const productionSlice = preScopeFiltered.filter((r) => !r.isTestData)
  const qaSlice = preScopeFiltered.filter((r) => r.isTestData)
  const visible =
    dataScope === 'production'
      ? productionSlice
      : dataScope === 'qa_only'
        ? qaSlice
        : preScopeFiltered

  const byCurrency: Record<string, CurrencyFinanceTotals> = {}
  const ensureCurrency = (rawCurrency: string): CurrencyFinanceTotals => {
    const code = rawCurrency.trim().toUpperCase() || 'UNKNOWN'
    if (!byCurrency[code]) {
      byCurrency[code] = {
        currency: code,
        recordCount: 0,
        approvedCount: 0,
        pendingCount: 0,
        refundedCount: 0,
        grossApproved: 0,
        grossRefunded: 0,
        grossPending: 0,
        platformFees: 0,
        partnerCommissions: 0,
        processorFees: 0,
        pendingPayouts: 0,
        paidPayouts: 0,
        manualOverrideCount: 0,
      }
    }
    return byCurrency[code]
  }

  const byDomain: Record<'appointment' | 'pharmacy_dispatch', number> = {
    appointment: 0,
    pharmacy_dispatch: 0,
  }
  const byType: Record<string, number> = {}
  const byStatus: Record<string, number> = {}
  const byCountry: Record<FinanceCountryCode, number> = { AR: 0, BR: 0, UNKNOWN: 0 }
  let manualOverrideRecords = 0
  let ledgerUnreconciledCount = 0

  for (const rec of visible) {
    const totals = ensureCurrency(rec.currency)
    totals.recordCount += 1
    byDomain[rec.domain] += 1
    byType[rec.recordType] = (byType[rec.recordType] ?? 0) + 1
    byStatus[rec.status] = (byStatus[rec.status] ?? 0) + 1
    byCountry[rec.country] += 1

    if (rec.hasManualOverride) {
      manualOverrideRecords += 1
      totals.manualOverrideCount += 1
    }
    if (rec.status === 'approved' && !rec.reconciledWithLedger) {
      ledgerUnreconciledCount += 1
    }

    if (rec.status === 'approved' || rec.status === 'partially_refunded') {
      totals.approvedCount += 1
      totals.grossApproved += rec.grossAmountMinor
      totals.platformFees += rec.platformCommissionMinor
      totals.partnerCommissions += rec.partnerCommissionMinor
      totals.processorFees += rec.processorFeeMinor
    } else if (rec.status === 'refunded' || rec.status === 'charged_back') {
      totals.refundedCount += 1
      totals.grossRefunded += rec.grossAmountMinor
    } else if (rec.status === 'pending' || rec.status === 'pending_payment' || rec.status === 'initializing') {
      totals.pendingCount += 1
      totals.grossPending += rec.grossAmountMinor
    }

    if (rec.settlementStatus === 'pending' || rec.settlementStatus === 'processing' || rec.settlementStatus === 'failed') {
      totals.pendingPayouts += rec.doctorNetMinor
    } else if (rec.settlementStatus === 'paid' || rec.settlementStatus === 'settled') {
      totals.paidPayouts += rec.doctorNetMinor
    }
  }

  return {
    records: visible,
    summary: {
      byCurrency,
      counts: {
        totalObservedRecords: preScopeFiltered.length,
        productionRecords: productionSlice.length,
        qaExcludedRecords: qaSlice.length,
        visibleRecords: visible.length,
        manualOverrideRecords,
        byDomain,
        byType,
        byStatus,
        byCountry,
      },
      periodWindow: periodRange,
      dataScope,
      amountsReconciledWithProvider: false,
      ledgerReconciled: ledgerUnreconciledCount === 0,
      ledgerUnreconciledCount,
    },
  }
}

// ── 4. Authorization Work Queue Normalization, SLA, Expiry & Filtering ──────

export type AuthorizationQueueStatus = 'pending' | 'approved' | 'rejected' | 'expired' | 'revoked'
export type AuthorizationPriority = 'urgent' | 'high' | 'normal' | 'low'
export type AuthorizationSlaStatus = 'breached' | 'due_soon' | 'on_track' | 'closed'

export interface RawApprovalRow {
  id: string
  status: string
  domain: string
  proposed_by: string
  summary: string
  risk_reason: string
  impact_scope: string
  payload?: Record<string, unknown> | null
  reviewed_by?: string | null
  reviewed_at?: string | null
  review_notes?: string | null
  created_at: string
  updated_at?: string | null
  object_type?: string | null
  object_id?: string | null
  criteria?: string | null
  priority?: string | null
  assigned_to?: string | null
  assigned_to_name?: string | null
  reviewed_by_name?: string | null
  expires_at?: string | null
  sla_due_at?: string | null
  expiry_consequence?: string | null
  effect_status?: string | null
  effect_summary?: string | null
  effect_executed_at?: string | null
  requester_notified_at?: string | null
  requester_notification_note?: string | null
  revoked_by?: string | null
  revoked_at?: string | null
  revoked_reason?: string | null
  country_code?: string | null
  currency?: string | null
  amount_minor?: number | null
  is_test_data?: boolean | null
}

export interface AuthorizationQueueItem {
  id: string
  rawStatus: string
  status: AuthorizationQueueStatus
  domain: string
  objectType: string
  objectId: string | null
  proposedBy: string
  assignedTo: string | null
  assignedToName: string | null
  reviewedBy: string | null
  reviewedByName: string | null
  reviewedAt: string | null
  reviewNotes: string | null
  summary: string
  riskReason: string
  impactScope: string
  criteria: string
  priority: AuthorizationPriority
  countryCode: FinanceCountryCode
  currency: string | null
  amountMinor: number | null
  createdAt: string
  expiresAt: string | null
  slaDueAt: string
  expiryConsequence: string
  ageMinutes: number
  slaStatus: AuthorizationSlaStatus
  effectStatus: 'pending' | 'executed' | 'not_applicable' | 'failed' | 'expired_no_effect' | 'revoked'
  effectSummary: string | null
  effectExecutedAt: string | null
  requesterNotifiedAt: string | null
  revokedReason: string | null
  isTestData: boolean
  payload: Record<string, unknown>
}

export interface AuthorizationQueueCounts {
  total: number
  pending: number
  approved: number
  rejected: number
  expired: number
  revoked: number
  slaBreached: number
  unassigned: number
  qaExcluded: number
}

const DEFAULT_SLA_MINUTES_BY_DOMAIN: Record<string, number> = {
  money: 240, // 4h SLA for money/refund/override decisions
  clinical: 120, // 2h SLA for clinical ops
  operations: 360, // 6h
  infra: 480,
  data: 720,
  comms: 720,
}

const PRIORITY_RANK: Record<AuthorizationPriority, number> = {
  urgent: 0,
  high: 1,
  normal: 2,
  low: 3,
}

export function inferAuthorizationObjectType(row: RawApprovalRow): {
  objectType: string
  objectId: string | null
} {
  const payload = row.payload ?? {}
  if (row.object_type && row.object_type !== 'operation') {
    return { objectType: row.object_type, objectId: row.object_id ?? null }
  }
  const actionType = typeof payload.action_type === 'string' ? payload.action_type : ''
  const action = typeof payload.action === 'string' ? payload.action : ''
  if (action === 'manual_override_approval') {
    return {
      objectType: 'manual_override',
      objectId: typeof payload.payment_id === 'string' ? payload.payment_id : null,
    }
  }
  if (action === 'mercadopago_refund') {
    return {
      objectType: 'payment_refund',
      objectId: typeof payload.paymentId === 'string' ? payload.paymentId : null,
    }
  }
  if (actionType === 'expired_paid_dispatch' || actionType === 'cancelled_paid_dispatch') {
    return {
      objectType: 'paid_dispatch_exception',
      objectId: typeof payload.dispatch_request_id === 'string' ? payload.dispatch_request_id : null,
    }
  }
  if (action === 'growth_agent_job') {
    return {
      objectType: 'growth_job',
      objectId: typeof payload.jobId === 'string' ? payload.jobId : null,
    }
  }
  if (payload.source === 'openai-governance-engine') {
    return { objectType: 'ai_governance_evaluation', objectId: row.id }
  }
  return { objectType: row.object_type ?? 'operation', objectId: row.object_id ?? null }
}

export function normalizeAuthorizationItem(
  row: RawApprovalRow,
  now: Date = new Date(),
): AuthorizationQueueItem {
  const payload = (row.payload && typeof row.payload === 'object' ? row.payload : {}) as Record<string, unknown>
  const nowMs = now.getTime()
  const createdMs = Date.parse(row.created_at)
  const ageMinutes = Number.isFinite(createdMs) ? Math.max(0, Math.round((nowMs - createdMs) / 60_000)) : 0

  const expiresAt = row.expires_at ?? (typeof payload.expires_at === 'string' ? payload.expires_at : null)
  const expiresMs = expiresAt ? Date.parse(expiresAt) : NaN
  const isTimeExpired = Number.isFinite(expiresMs) && expiresMs <= nowMs

  let status: AuthorizationQueueStatus = 'pending'
  const upperStatus = (row.status ?? '').toUpperCase()
  if (upperStatus === 'APPROVED') status = 'approved'
  else if (upperStatus === 'REJECTED') status = 'rejected'
  else if (upperStatus === 'REVOKED') status = 'revoked'
  else if (upperStatus === 'EXPIRED' || (upperStatus === 'PENDING_HUMAN_APPROVAL' && isTimeExpired)) {
    status = 'expired'
  }

  const slaMinutes = DEFAULT_SLA_MINUTES_BY_DOMAIN[row.domain] ?? 360
  const slaDueAt =
    row.sla_due_at ??
    (Number.isFinite(createdMs)
      ? new Date(createdMs + slaMinutes * 60_000).toISOString()
      : now.toISOString())
  const slaDueMs = Date.parse(slaDueAt)

  let slaStatus: AuthorizationSlaStatus = 'closed'
  if (status === 'pending') {
    if (Number.isFinite(slaDueMs) && nowMs > slaDueMs) {
      slaStatus = 'breached'
    } else if (Number.isFinite(slaDueMs) && slaDueMs - nowMs <= 60 * 60_000) {
      slaStatus = 'due_soon'
    } else {
      slaStatus = 'on_track'
    }
  }

  const rawPriority = (row.priority ?? (typeof payload.risk_level === 'string' ? payload.risk_level : '')).toLowerCase()
  const priority: AuthorizationPriority =
    rawPriority === 'urgent' || rawPriority === 'critical'
      ? 'urgent'
      : rawPriority === 'high'
        ? 'high'
        : rawPriority === 'low'
          ? 'low'
          : 'normal'

  const { objectType, objectId } = inferAuthorizationObjectType(row)
  const countryCode = normalizeFinanceCountry(
    row.country_code ?? (typeof payload.care_country === 'string' ? payload.care_country : null),
    row.currency ?? (typeof payload.currency === 'string' ? payload.currency : null),
  )

  const qaCheck = classifyFinanceTestRecord({
    isTestDataFlag: row.is_test_data,
    metadata: payload,
    references: [row.proposed_by, row.summary, row.impact_scope],
  })

  const rawEffect = row.effect_status ?? ''
  const effectStatus: AuthorizationQueueItem['effectStatus'] =
    status === 'expired'
      ? 'expired_no_effect'
      : status === 'revoked'
        ? 'revoked'
        : rawEffect === 'executed' ||
            rawEffect === 'not_applicable' ||
            rawEffect === 'failed' ||
            rawEffect === 'expired_no_effect' ||
            rawEffect === 'revoked'
          ? rawEffect
          : status === 'approved'
            ? payload.source === 'openai-governance-engine'
              ? 'not_applicable'
              : 'executed'
            : 'pending'

  const expiryConsequence =
    row.expiry_consequence ??
    (objectType === 'manual_override'
      ? 'Si expira, la excepción queda bloqueada y no se modifica el pago ni el ledger.'
      : objectType === 'paid_dispatch_exception'
        ? 'Si expira sin decisión, no se reabre ni reembolsa automáticamente; requiere nueva evaluación.'
        : 'Si expira, la autorización queda sin efecto y no ejecuta cambios.')

  return {
    id: row.id,
    rawStatus: row.status,
    status,
    domain: row.domain,
    objectType,
    objectId,
    proposedBy: row.proposed_by,
    assignedTo: row.assigned_to ?? null,
    assignedToName: row.assigned_to_name ?? null,
    reviewedBy: row.reviewed_by ?? null,
    reviewedByName: row.reviewed_by_name ?? null,
    reviewedAt: row.reviewed_at ?? null,
    reviewNotes: row.review_notes ?? null,
    summary: row.summary,
    riskReason: row.risk_reason,
    impactScope: row.impact_scope,
    criteria:
      row.criteria ??
      (typeof payload.recommendation === 'string'
        ? payload.recommendation
        : row.risk_reason),
    priority,
    countryCode,
    currency: row.currency ?? (typeof payload.currency === 'string' ? payload.currency : null),
    amountMinor:
      typeof row.amount_minor === 'number'
        ? row.amount_minor
        : typeof payload.amount_minor === 'number'
          ? payload.amount_minor
          : null,
    createdAt: row.created_at,
    expiresAt,
    slaDueAt,
    expiryConsequence,
    ageMinutes,
    slaStatus,
    effectStatus,
    effectSummary:
      row.effect_summary ??
      (status === 'expired'
        ? 'Expirada sin efecto operativo.'
        : status === 'approved' && payload.source === 'openai-governance-engine'
          ? 'Evaluación revisada; no ejecuta mutaciones automáticas.'
          : null),
    effectExecutedAt: row.effect_executed_at ?? (status === 'approved' ? row.reviewed_at ?? null : null),
    requesterNotifiedAt: row.requester_notified_at ?? null,
    revokedReason: row.revoked_reason ?? null,
    isTestData: qaCheck.isTestData,
    payload,
  }
}

export function filterAndSortAuthorizations(
  rawRows: readonly RawApprovalRow[],
  options: {
    status?: AuthorizationQueueStatus | 'all'
    domain?: string
    country?: FinanceCountryFilter
    priority?: AuthorizationPriority | 'all'
    search?: string
    sort?: 'urgency' | 'oldest' | 'newest'
    dataScope?: FinanceDataScope
    now?: Date
  } = {},
): { items: AuthorizationQueueItem[]; counts: AuthorizationQueueCounts } {
  const now = options.now ?? new Date()
  const dataScope = options.dataScope ?? 'production'
  const normalized = rawRows.map((row) => normalizeAuthorizationItem(row, now))

  const searchLower = options.search?.trim().toLowerCase() ?? ''
  const domainFilter = options.domain && options.domain !== 'ALL' ? options.domain : null
  const countryFilter = options.country && options.country !== 'ALL' ? options.country : null
  const priorityFilter = options.priority && options.priority !== 'all' ? options.priority : null

  const baseMatches = normalized.filter((item) => {
    if (domainFilter && item.domain !== domainFilter) return false
    if (countryFilter && item.countryCode !== countryFilter) return false
    if (priorityFilter && item.priority !== priorityFilter) return false
    if (searchLower) {
      const hay = [
        item.id,
        item.summary,
        item.riskReason,
        item.impactScope,
        item.proposedBy,
        item.objectType,
        item.objectId ?? '',
      ]
        .join(' ')
        .toLowerCase()
      if (!hay.includes(searchLower)) return false
    }
    return true
  })

  const qaExcluded = baseMatches.filter((i) => i.isTestData).length
  const scoped =
    dataScope === 'production'
      ? baseMatches.filter((i) => !i.isTestData)
      : dataScope === 'qa_only'
        ? baseMatches.filter((i) => i.isTestData)
        : baseMatches

  const counts: AuthorizationQueueCounts = {
    total: scoped.length,
    pending: scoped.filter((i) => i.status === 'pending').length,
    approved: scoped.filter((i) => i.status === 'approved').length,
    rejected: scoped.filter((i) => i.status === 'rejected').length,
    expired: scoped.filter((i) => i.status === 'expired').length,
    revoked: scoped.filter((i) => i.status === 'revoked').length,
    slaBreached: scoped.filter((i) => i.slaStatus === 'breached').length,
    unassigned: scoped.filter((i) => i.status === 'pending' && !i.assignedTo).length,
    qaExcluded,
  }

  const statusFilter = options.status && options.status !== 'all' ? options.status : null
  const filtered = statusFilter ? scoped.filter((i) => i.status === statusFilter) : [...scoped]

  const sortMode = options.sort ?? 'urgency'
  filtered.sort((a, b) => {
    if (sortMode === 'oldest') {
      return Date.parse(a.createdAt) - Date.parse(b.createdAt)
    }
    if (sortMode === 'newest') {
      return Date.parse(b.createdAt) - Date.parse(a.createdAt)
    }
    // urgency: pending first -> SLA breached -> priority -> oldest first
    const pendingRank = (x: AuthorizationQueueItem) => (x.status === 'pending' ? 0 : 1)
    if (pendingRank(a) !== pendingRank(b)) return pendingRank(a) - pendingRank(b)
    const slaRank = (x: AuthorizationQueueItem) =>
      x.slaStatus === 'breached' ? 0 : x.slaStatus === 'due_soon' ? 1 : 2
    if (slaRank(a) !== slaRank(b)) return slaRank(a) - slaRank(b)
    if (PRIORITY_RANK[a.priority] !== PRIORITY_RANK[b.priority]) {
      return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]
    }
    return Date.parse(a.createdAt) - Date.parse(b.createdAt)
  })

  return { items: filtered, counts }
}

// ── 5. Manual Override Eligibility, Dual Approval & Pattern Report ──────────

export type OverrideReasonCategory =
  | 'webhook_delay'
  | 'manual_pix_receipt'
  | 'psp_timeout'
  | 'provider_mismatch'
  | 'operational_exception'
  | 'other'

export interface OverridePolicy {
  currency: string
  dualApprovalThresholdMinor: number
  allowedRoles: readonly string[]
}

export interface ManualOverrideRecord {
  id: string
  targetDomain: string
  targetId: string
  approvalDecisionId: string | null
  ledgerEntryId: string | null
  countryCode: FinanceCountryCode
  currency: string
  amountMinor: number
  beforeState: Record<string, unknown>
  afterState: Record<string, unknown>
  reasonCategory: OverrideReasonCategory
  reason: string
  evidenceReference: string
  requestedBy: string
  requestedByName: string | null
  approvedBy: string | null
  approvedByName: string | null
  dualApprovalRequired: boolean
  dualApprovalThresholdMinor: number | null
  status: 'pending_second_approval' | 'applied' | 'rejected' | 'expired'
  isTestData: boolean
  createdAt: string
  appliedAt: string | null
}

export function evaluateManualOverridePolicy(input: {
  actorRole: string | null | undefined
  amountMinor: number
  currency: string
  policies?: Readonly<Record<string, OverridePolicy>>
}): {
  allowed: boolean
  code: string
  requiresDualApproval: boolean
  thresholdMinor: number
} {
  const currency = input.currency.trim().toUpperCase()
  const policy =
    input.policies?.[currency] ??
    DEFAULT_OVERRIDE_POLICIES[currency] ?? {
      currency,
      dualApprovalThresholdMinor: 20_000,
      allowedRoles: ['admin', 'platform_admin'],
    }

  const normalizedRole = input.actorRole?.trim().toLowerCase() ?? ''
  if (!policy.allowedRoles.includes(normalizedRole)) {
    return {
      allowed: false,
      code: 'manual_override_role_restricted',
      requiresDualApproval: false,
      thresholdMinor: policy.dualApprovalThresholdMinor,
    }
  }

  const requiresDualApproval =
    policy.dualApprovalThresholdMinor >= 0 && input.amountMinor >= policy.dualApprovalThresholdMinor

  return {
    allowed: true,
    code: requiresDualApproval ? 'dual_approval_required' : 'direct_override_allowed',
    requiresDualApproval,
    thresholdMinor: policy.dualApprovalThresholdMinor,
  }
}

export interface OverridePatternReport {
  totalOverrides: number
  appliedCount: number
  pendingDualApprovalCount: number
  qaExcludedCount: number
  byActor: Array<{ actorId: string; actorName: string; count: number }>
  byReasonCategory: Array<{ category: OverrideReasonCategory; count: number }>
  byCurrency: Record<string, { count: number; totalAmountMinor: number }>
  repeatedPatternAlert: boolean
  repeatedPatternMessageEs: string | null
  repeatedPatternMessagePt: string | null
}

export function summarizeOverrideReport(
  records: readonly ManualOverrideRecord[],
  options: { dataScope?: FinanceDataScope; totalPaymentsInPeriod?: number } = {},
): { items: ManualOverrideRecord[]; report: OverridePatternReport } {
  const dataScope = options.dataScope ?? 'production'
  const qaExcludedCount = records.filter((r) => r.isTestData).length
  const items =
    dataScope === 'production'
      ? records.filter((r) => !r.isTestData)
      : dataScope === 'qa_only'
        ? records.filter((r) => r.isTestData)
        : [...records]

  const actorMap = new Map<string, { actorId: string; actorName: string; count: number }>()
  const reasonMap = new Map<OverrideReasonCategory, number>()
  const byCurrency: Record<string, { count: number; totalAmountMinor: number }> = {}

  let appliedCount = 0
  let pendingDualApprovalCount = 0

  for (const rec of items) {
    if (rec.status === 'applied') appliedCount += 1
    if (rec.status === 'pending_second_approval') pendingDualApprovalCount += 1

    const existingActor = actorMap.get(rec.requestedBy)
    if (existingActor) {
      existingActor.count += 1
    } else {
      actorMap.set(rec.requestedBy, {
        actorId: rec.requestedBy,
        actorName: rec.requestedByName ?? rec.requestedBy,
        count: 1,
      })
    }

    reasonMap.set(rec.reasonCategory, (reasonMap.get(rec.reasonCategory) ?? 0) + 1)

    const code = rec.currency.trim().toUpperCase() || 'UNKNOWN'
    if (!byCurrency[code]) byCurrency[code] = { count: 0, totalAmountMinor: 0 }
    byCurrency[code].count += 1
    byCurrency[code].totalAmountMinor += rec.amountMinor
  }

  const byActor = [...actorMap.values()].sort((a, b) => b.count - a.count)
  const byReasonCategory = [...reasonMap.entries()]
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count)

  const totalPayments = options.totalPaymentsInPeriod ?? 0
  const highRate = totalPayments >= 5 && items.length / totalPayments >= 0.1
  const repeatedPatternAlert = items.length >= 3 || highRate
  const topCategory = byReasonCategory[0]?.category ?? 'operational_exception'

  return {
    items,
    report: {
      totalOverrides: items.length,
      appliedCount,
      pendingDualApprovalCount,
      qaExcludedCount,
      byActor,
      byReasonCategory,
      byCurrency,
      repeatedPatternAlert,
      repeatedPatternMessageEs: repeatedPatternAlert
        ? `Alerta de patrón: ${items.length} overrides manuales registrados (categoría principal: ${topCategory}). Un uso repetido indica un bug en webhooks/reglas que debe corregirse en origen.`
        : null,
      repeatedPatternMessagePt: repeatedPatternAlert
        ? `Alerta de padrão: ${items.length} overrides manuais registrados (categoria principal: ${topCategory}). O uso repetido indica bug em webhooks/regras que deve ser corrigido na origem.`
        : null,
    },
  }
}

export function getMetricDefinitions(locale: Locale) {
  if (locale === 'pt') {
    return {
      grossApproved: 'Soma dos pagamentos aprovados dentro do período, país e moeda filtrados. Exclui registros de QA/teste no modo Produção.',
      commissions: 'Comissão da plataforma (consultas agendadas conforme regra versionada) + comissão de canal (Farmácia Express / parceiros). Zero sempre exibe a regra configurada.',
      pendingPayouts: 'Valor líquido devido a médicos em status pendente/processando, separado estritamente por moeda ISO.',
      paidPayouts: 'Repasses já liquidados com referência bancária registrada no livro razão, por moeda ISO.',
    }
  }
  return {
    grossApproved: 'Suma de pagos aprobados dentro del período, país y moneda filtrados. Excluye registros de QA/prueba en modo Producción.',
    commissions: 'Comisión de plataforma (consultas agendadas según regla versionada) + comisión de canal (Farmacia Express / partners). Cero siempre muestra la regla configurada.',
    pendingPayouts: 'Importe neto pendiente de liquidar a médicos en estado pendiente/procesando, separado estrictamente por moneda ISO.',
    paidPayouts: 'Liquidaciones ya pagadas con referencia bancaria registrada en el libro mayor, por moneda ISO.',
  }
}
