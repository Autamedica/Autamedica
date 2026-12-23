import { describe, expect, it } from 'vitest'
import {
  DEFAULT_COMMISSION_RULES,
  calculateCommissionBreakdown,
  classifyFinanceTestRecord,
  computeRefundReversalEntries,
  evaluateManualOverridePolicy,
  filterAndSortAuthorizations,
  filterAndSummarizeFinanceRecords,
  resolveActiveCommissionRule,
  summarizeOverrideReport,
  type CommissionRule,
  type ManualOverrideRecord,
  type RawApprovalRow,
  type UnifiedFinanceRecord,
} from './finance-coherence'

function makeFinanceRecord(overrides: Partial<UnifiedFinanceRecord> = {}): UnifiedFinanceRecord {
  return {
    id: 'pay-1',
    recordType: 'consultation_payment',
    domain: 'appointment',
    status: 'approved',
    currency: 'BRL',
    country: 'BR',
    createdAt: '2026-12-20T14:00:00Z',
    paidAt: '2026-12-20T14:05:00Z',
    grossAmountMinor: 10_000,
    platformCommissionMinor: 1_800,
    partnerCommissionMinor: 0,
    processorFeeMinor: 300,
    doctorNetMinor: 7_900,
    settlementStatus: 'pending',
    provider: 'mercadopago',
    providerPaymentId: '1234567890',
    originId: 'apt-1',
    appointmentId: 'apt-1',
    dispatchRequestId: null,
    patient: { id: 'pat-1', name: 'Ana Silva', email: 'ana@real.com' },
    doctor: { id: 'doc-1', name: 'Dr. Costa', email: 'costa@real.com', cbu: null, alias: null },
    earningId: 'earn-1',
    hasManualOverride: false,
    manualOverrideBy: null,
    manualOverrideReason: null,
    manualOverrideEvidenceRef: null,
    commissionRuleId: 'default-br-appointment-v1',
    commissionRuleVersion: 1,
    commissionExplanationEs: 'Regla v1 (18.00%)',
    commissionExplanationPt: 'Regra v1 (18.00%)',
    isTestData: false,
    testDataReasons: [],
    reconciledWithLedger: true,
    ledgerEntryCount: 3,
    metadata: {},
    ...overrides,
  }
}

describe('Admin Finance Coherence (Ref #1068)', () => {
  it('reconciles patient paid, platform commission, processor fee, and doctor net to the exact cent in same currency', () => {
    const rule = resolveActiveCommissionRule(DEFAULT_COMMISSION_RULES, {
      paymentDomain: 'appointment',
      countryCode: 'BR',
      atIso: '2026-12-20T14:00:00Z',
    })
    expect(rule).not.toBeNull()
    expect(rule?.rateBps).toBe(1800)

    const breakdown = calculateCommissionBreakdown({
      grossMinor: 15_000,
      currency: 'BRL',
      paymentStatus: 'approved',
      processorFeeMinor: 450,
      rule,
    })

    expect(breakdown.currency).toBe('BRL')
    expect(breakdown.platformCommissionMinor).toBe(2_700)
    expect(breakdown.doctorNetMinor).toBe(11_850)
    expect(
      breakdown.platformCommissionMinor + breakdown.processorFeeMinor + breakdown.doctorNetMinor,
    ).toBe(breakdown.grossMinor)
    expect(breakdown.zeroCommissionReasonCode).toBeNull()
  })

  it('explains configured zero commission explicitly instead of silent 0', () => {
    const pharmacyRule = resolveActiveCommissionRule(DEFAULT_COMMISSION_RULES, {
      paymentDomain: 'pharmacy_dispatch',
      countryCode: 'BR',
      atIso: '2026-12-20T14:00:00Z',
    })
    expect(pharmacyRule?.commissionMode).toBe('disabled')

    const breakdown = calculateCommissionBreakdown({
      grossMinor: 7_990,
      currency: 'BRL',
      paymentStatus: 'approved',
      doctorFeeOverrideMinor: 4_000,
      rule: pharmacyRule,
    })

    expect(breakdown.platformCommissionMinor).toBe(0)
    expect(breakdown.zeroCommissionReasonCode).toBe('configured_disabled')
    expect(breakdown.explanationPt).toContain('POLICY-COMM-BR-PHARM-V1')
    expect(breakdown.explanationEs).toContain('POLICY-COMM-BR-PHARM-V1')
  })

  it('versioned commission rules do not retroactively alter past consultations', () => {
    const rules: CommissionRule[] = [
      {
        ...DEFAULT_COMMISSION_RULES[1],
        id: 'br-v1',
        version: 1,
        rateBps: 1800,
        effectiveFrom: '2026-01-01T00:00:00Z',
        effectiveTo: '2026-06-01T00:00:00Z',
      },
      {
        ...DEFAULT_COMMISSION_RULES[1],
        id: 'br-v2',
        version: 2,
        rateBps: 1500,
        effectiveFrom: '2026-06-01T00:00:00Z',
        effectiveTo: null,
      },
    ]

    const historical = resolveActiveCommissionRule(rules, {
      paymentDomain: 'appointment',
      countryCode: 'BR',
      atIso: '2026-03-15T12:00:00Z',
    })
    const current = resolveActiveCommissionRule(rules, {
      paymentDomain: 'appointment',
      countryCode: 'BR',
      atIso: '2026-12-20T12:00:00Z',
    })

    expect(historical?.id).toBe('br-v1')
    expect(historical?.rateBps).toBe(1800)
    expect(current?.id).toBe('br-v2')
    expect(current?.rateBps).toBe(1500)
  })

  it('reverses commission and doctor net via compensating entries without deleting original, and deduplicates repeat webhooks', () => {
    const firstPass = computeRefundReversalEntries({
      paymentId: 'pay-99',
      currency: 'BRL',
      grossCents: 10_000,
      platformFeeCents: 1_800,
      doctorNetCents: 8_200,
    })

    expect(firstPass).toHaveLength(3)
    expect(firstPass.find((e) => e.entryType === 'refund_gross')?.amountCents).toBe(10_000)
    expect(firstPass.find((e) => e.entryType === 'refund_fee_reversal')?.amountCents).toBe(1_800)
    expect(firstPass.find((e) => e.entryType === 'adjustment_compensating')?.amountCents).toBe(8_200)

    const existingKeys = new Set(firstPass.map((e) => e.idempotencyKey))
    const duplicateWebhookPass = computeRefundReversalEntries({
      paymentId: 'pay-99',
      currency: 'BRL',
      grossCents: 10_000,
      platformFeeCents: 1_800,
      doctorNetCents: 8_200,
      existingIdempotencyKeys: existingKeys,
    })
    expect(duplicateWebhookPass).toHaveLength(0)
  })

  it('excludes QA/test records from production totals and never mixes currencies', () => {
    const qaFlag = classifyFinanceTestRecord({
      emails: ['qa+patient@autamedica.test'],
      metadata: { is_test: true },
    })
    expect(qaFlag.isTestData).toBe(true)

    const records: UnifiedFinanceRecord[] = [
      makeFinanceRecord({ id: 'br-1', country: 'BR', currency: 'BRL', grossAmountMinor: 10_000, platformCommissionMinor: 1_800 }),
      makeFinanceRecord({ id: 'ar-1', country: 'AR', currency: 'ARS', grossAmountMinor: 500_000, platformCommissionMinor: 90_000 }),
      makeFinanceRecord({ id: 'qa-1', country: 'BR', currency: 'BRL', grossAmountMinor: 99_900, platformCommissionMinor: 17_982, isTestData: true }),
    ]

    const prod = filterAndSummarizeFinanceRecords(records, { dataScope: 'production' })
    expect(prod.records.map((r) => r.id)).toEqual(['br-1', 'ar-1'])
    expect(prod.summary.counts.visibleRecords).toBe(2)
    expect(prod.summary.counts.qaExcludedRecords).toBe(1)
    expect(prod.summary.byCurrency.BRL.grossApproved).toBe(10_000)
    expect(prod.summary.byCurrency.ARS.grossApproved).toBe(500_000)

    const brOnly = filterAndSummarizeFinanceRecords(records, {
      dataScope: 'production',
      country: 'BR',
      currency: 'BRL',
    })
    expect(brOnly.records).toHaveLength(1)
    expect(brOnly.summary.counts.visibleRecords).toBe(1)
    expect(brOnly.summary.byCurrency.ARS).toBeUndefined()
  })

  it('normalizes authorization queue into 5 states, marks overdue expirations as expired without effect, and matches counts to list', () => {
    const now = new Date('2026-12-23T12:00:00Z')
    const raw: RawApprovalRow[] = [
      {
        id: 'auth-pending',
        status: 'PENDING_HUMAN_APPROVAL',
        domain: 'money',
        proposed_by: 'system',
        summary: 'Refund AR',
        risk_reason: 'Patient requested refund',
        impact_scope: 'payment-1',
        country_code: 'AR',
        created_at: '2026-12-23T06:00:00Z', // 6h old > 4h SLA -> breached
      },
      {
        id: 'auth-expired',
        status: 'PENDING_HUMAN_APPROVAL',
        domain: 'money',
        proposed_by: 'admin:u1',
        summary: 'Expired override',
        risk_reason: 'Expired before review',
        impact_scope: 'payment-2',
        country_code: 'BR',
        created_at: '2026-12-21T10:00:00Z',
        expires_at: '2026-12-22T10:00:00Z',
      },
      {
        id: 'auth-approved',
        status: 'APPROVED',
        domain: 'operations',
        proposed_by: 'system',
        summary: 'Dispatch reopen',
        risk_reason: 'No doctor matched',
        impact_scope: 'dispatch-1',
        country_code: 'BR',
        created_at: '2026-12-22T12:00:00Z',
      },
      {
        id: 'auth-qa',
        status: 'PENDING_HUMAN_APPROVAL',
        domain: 'money',
        proposed_by: 'qa_runner',
        summary: 'E2E test approval',
        risk_reason: 'Test only',
        impact_scope: 'qa-1',
        is_test_data: true,
        created_at: '2026-12-23T11:00:00Z',
      },
    ]

    const { items, counts } = filterAndSortAuthorizations(raw, {
      status: 'all',
      dataScope: 'production',
      now,
    })

    expect(counts.qaExcluded).toBe(1)
    expect(counts.total).toBe(3)
    expect(counts.pending).toBe(1)
    expect(counts.expired).toBe(1)
    expect(counts.approved).toBe(1)
    expect(counts.slaBreached).toBe(1)
    expect(items).toHaveLength(counts.total)

    const expiredItem = items.find((i) => i.id === 'auth-expired')
    expect(expiredItem?.status).toBe('expired')
    expect(expiredItem?.effectStatus).toBe('expired_no_effect')
  })

  it('enforces manual override role restriction, dual-approval threshold, and repeated-pattern alert', () => {
    const denied = evaluateManualOverridePolicy({
      actorRole: 'organization_admin',
      amountMinor: 5_000,
      currency: 'BRL',
    })
    expect(denied.allowed).toBe(false)
    expect(denied.code).toBe('manual_override_role_restricted')

    const direct = evaluateManualOverridePolicy({
      actorRole: 'admin',
      amountMinor: 7_990,
      currency: 'BRL',
    })
    expect(direct.allowed).toBe(true)
    expect(direct.requiresDualApproval).toBe(false)

    const dual = evaluateManualOverridePolicy({
      actorRole: 'platform_admin',
      amountMinor: 25_000,
      currency: 'BRL',
    })
    expect(dual.allowed).toBe(true)
    expect(dual.requiresDualApproval).toBe(true)

    const overrides: ManualOverrideRecord[] = [1, 2, 3].map((idx) => ({
      id: `ov-${idx}`,
      targetDomain: 'pharmacy_dispatch_payment',
      targetId: `pay-${idx}`,
      approvalDecisionId: null,
      ledgerEntryId: `le-${idx}`,
      countryCode: 'BR',
      currency: 'BRL',
      amountMinor: 7_990,
      beforeState: { status: 'pending' },
      afterState: { status: 'approved' },
      reasonCategory: 'webhook_delay',
      reason: 'Webhook MercadoPago no llegó tras comprobante PIX',
      evidenceReference: `E2E-PIX-${idx}`,
      requestedBy: 'admin-1',
      requestedByName: 'Admin Uno',
      approvedBy: 'admin-1',
      approvedByName: 'Admin Uno',
      dualApprovalRequired: false,
      dualApprovalThresholdMinor: 20_000,
      status: 'applied',
      isTestData: false,
      createdAt: `2026-12-2${idx}T10:00:00Z`,
      appliedAt: `2026-12-2${idx}T10:00:00Z`,
    }))

    const { report } = summarizeOverrideReport(overrides, { dataScope: 'production' })
    expect(report.totalOverrides).toBe(3)
    expect(report.repeatedPatternAlert).toBe(true)
    expect(report.byReasonCategory[0]?.category).toBe('webhook_delay')
    expect(report.byCurrency.BRL.totalAmountMinor).toBe(23_970)
  })
})
