import { describe, expect, it } from 'vitest'
import {
  buildUnattendedAppointmentCreditRef,
  buildUnattendedAppointmentReversalRef,
  buildUnattendedAppointmentWalletLegRef,
  computeFundingLegBreakdown,
  computePostCreditPspReversalPlan,
  DEFAULT_UNATTENDED_CREDIT_POLICY,
  evaluateUnattendedAppointmentCreditEligibility,
  isUnattendedCreditAutoEnabled,
  resolveUnattendedCreditPolicy,
  type AttendanceClassificationFact,
  type PaidAppointmentBillingSnapshot,
} from './unattended-appointment-credit-policy'

const NOW = new Date('2026-12-29T17:00:00.000Z')
const CLOSED_90M_AGO = '2026-12-29T15:30:00.000Z'
const CLOSED_30M_AGO = '2026-12-29T16:30:00.000Z'

function makeFact(
  overrides: Partial<AttendanceClassificationFact> = {},
): AttendanceClassificationFact {
  return {
    appointmentId: 'apt-0001',
    liveState: null,
    finalState: 'medico_ausente',
    isPaid: true,
    isQa: false,
    hooks: { reviewCandidateForCompensation: true },
    evidence: {
      closedAt: CLOSED_90M_AGO,
      closureReason: 'patient_wait_timeout_doctor_absent',
      overlapSeconds: 0,
      patientWaitSeconds: 900,
      linkedClinicalActsCount: 0,
      scheduledEndAt: '2026-12-29T15:30:00.000Z',
    },
    ...overrides,
  }
}

function makeBilling(
  overrides: Partial<PaidAppointmentBillingSnapshot> = {},
): PaidAppointmentBillingSnapshot {
  return {
    appointmentId: 'apt-0001',
    appointmentStatus: 'confirmed',
    appointmentStartTime: '2026-12-29T15:00:00.000Z',
    appointmentEndTime: '2026-12-29T15:30:00.000Z',
    patientId: 'pat-0001',
    paymentId: 'pay-0001',
    paymentStatus: 'approved',
    provider: 'mercadopago',
    providerPaymentId: '999000111',
    currency: 'ARS',
    grossAmountCents: 2000000, // ARS 20.000 (not ARS 38.000)
    walletCreditCents: 0,
    externalAmountCents: 2000000,
    walletReservationId: null,
    alreadyCreditedLedgerId: null,
    hasLegacyConsultationCredit: false,
    walletCurrency: 'ARS',
    ...overrides,
  }
}

describe('unattended-appointment-credit-policy (Ref #1428)', () => {
  it('credits exact paid amount for medico_ausente (ARS 20.000 != ARS 38.000) and sin_match (BRL 79,00) after 60min grace', () => {
    const arDecision = evaluateUnattendedAppointmentCreditEligibility({
      attendance: makeFact({ finalState: 'medico_ausente' }),
      billing: makeBilling({ currency: 'ARS', grossAmountCents: 2000000, walletCurrency: 'ARS' }),
      now: NOW,
    })
    expect(arDecision.decision).toBe('eligible_credit')
    expect(arDecision.eligible).toBe(true)
    expect(arDecision.currency).toBe('ARS')
    expect(arDecision.breakdown).toEqual({
      totalCents: 2000000,
      walletLegCents: 0,
      externalLegCents: 2000000,
      fundingMode: 'external_only',
    })

    const brDecision = evaluateUnattendedAppointmentCreditEligibility({
      attendance: makeFact({
        finalState: 'sin_match',
        evidence: {
          closedAt: CLOSED_90M_AGO,
          closureReason: 'both_entered_without_overlap',
          overlapSeconds: 0,
          patientWaitSeconds: 600,
          linkedClinicalActsCount: 0,
          scheduledEndAt: '2026-12-29T15:30:00.000Z',
        },
      }),
      billing: makeBilling({
        currency: 'BRL',
        grossAmountCents: 7900,
        externalAmountCents: 7900,
        walletCurrency: 'BRL',
      }),
      now: NOW,
    })
    expect(brDecision.decision).toBe('eligible_credit')
    expect(brDecision.eligible).toBe(true)
    expect(brDecision.currency).toBe('BRL')
    expect(brDecision.breakdown?.totalCents).toBe(7900)
  })

  it('never credits atendida (including completed without prescription when video overlap occurred)', () => {
    const decision = evaluateUnattendedAppointmentCreditEligibility({
      attendance: makeFact({
        finalState: 'atendida',
        evidence: {
          closedAt: CLOSED_90M_AGO,
          closureReason: 'overlap_threshold_met',
          overlapSeconds: 600,
          patientWaitSeconds: 120,
          linkedClinicalActsCount: 0,
          scheduledEndAt: '2026-12-29T15:30:00.000Z',
        },
      }),
      billing: makeBilling({ appointmentStatus: 'completed' }),
      now: NOW,
    })
    expect(decision.decision).toBe('ineligible')
    expect(decision.eligible).toBe(false)
    expect(decision.reason).toBe('ineligible_attended')
  })

  it('routes ambigua, ambos_ausentes, and cancelled paid appointments to manual_review without crediting', () => {
    const ambiguous = evaluateUnattendedAppointmentCreditEligibility({
      attendance: makeFact({
        finalState: 'ambigua',
        evidence: {
          closedAt: CLOSED_90M_AGO,
          closureReason: 'completed_without_sufficient_evidence',
          overlapSeconds: 20,
          patientWaitSeconds: 60,
          linkedClinicalActsCount: 0,
          scheduledEndAt: '2026-12-29T15:30:00.000Z',
        },
      }),
      billing: makeBilling({ appointmentStatus: 'completed' }),
      now: NOW,
    })
    expect(ambiguous.decision).toBe('manual_review')
    expect(ambiguous.eligible).toBe(false)
    expect(ambiguous.reason).toBe('manual_review_ambiguous_evidence')

    const bothAbsent = evaluateUnattendedAppointmentCreditEligibility({
      attendance: makeFact({
        finalState: 'ambos_ausentes',
        evidence: {
          closedAt: CLOSED_90M_AGO,
          closureReason: 'window_closed_no_presence',
          overlapSeconds: 0,
          patientWaitSeconds: null,
          linkedClinicalActsCount: 0,
          scheduledEndAt: '2026-12-29T15:30:00.000Z',
        },
      }),
      billing: makeBilling(),
      now: NOW,
    })
    expect(bothAbsent.decision).toBe('manual_review')
    expect(bothAbsent.eligible).toBe(false)
    expect(bothAbsent.reason).toBe('manual_review_both_absent')

    const cancelledPaid = evaluateUnattendedAppointmentCreditEligibility({
      attendance: makeFact({
        finalState: 'ambigua',
        evidence: {
          closedAt: CLOSED_90M_AGO,
          closureReason: 'appointment_cancelled',
          overlapSeconds: 0,
          patientWaitSeconds: null,
          linkedClinicalActsCount: 0,
          scheduledEndAt: '2026-12-29T15:30:00.000Z',
        },
      }),
      billing: makeBilling({ appointmentStatus: 'cancelled' }),
      now: NOW,
    })
    expect(cancelledPaid.decision).toBe('manual_review')
    expect(cancelledPaid.reason).toBe('manual_review_cancelled_paid_appointment')
  })

  it('never credits paciente_ausente, rescheduled future appointments, QA accounts, or already-credited/refunded payments', () => {
    const patientAbsent = evaluateUnattendedAppointmentCreditEligibility({
      attendance: makeFact({ finalState: 'paciente_ausente' }),
      billing: makeBilling(),
      now: NOW,
    })
    expect(patientAbsent.decision).toBe('ineligible')
    expect(patientAbsent.reason).toBe('ineligible_patient_absent')

    const rescheduled = evaluateUnattendedAppointmentCreditEligibility({
      attendance: makeFact({ finalState: null, liveState: null }),
      billing: makeBilling({
        appointmentStatus: 'confirmed',
        appointmentStartTime: '2026-12-30T15:00:00.000Z',
      }),
      now: NOW,
    })
    expect(rescheduled.decision).toBe('ineligible')
    expect(rescheduled.reason).toBe('ineligible_not_finalized_or_rescheduled')

    const qaAccount = evaluateUnattendedAppointmentCreditEligibility({
      attendance: makeFact({ isQa: true }),
      billing: makeBilling(),
      now: NOW,
    })
    expect(qaAccount.decision).toBe('ineligible')
    expect(qaAccount.reason).toBe('ineligible_qa_account')

    const alreadyCredited = evaluateUnattendedAppointmentCreditEligibility({
      attendance: makeFact(),
      billing: makeBilling({ alreadyCreditedLedgerId: 'ledger-existing-1' }),
      now: NOW,
    })
    expect(alreadyCredited.decision).toBe('ineligible')
    expect(alreadyCredited.reason).toBe('ineligible_already_credited')

    const refunded = evaluateUnattendedAppointmentCreditEligibility({
      attendance: makeFact(),
      billing: makeBilling({ paymentStatus: 'refunded' }),
      now: NOW,
    })
    expect(refunded.decision).toBe('ineligible')
    expect(refunded.reason).toBe('ineligible_payment_not_approved')
  })

  it('enforces configurable grace window (default 60min) and blocks cross-currency conversion', () => {
    const deferred = evaluateUnattendedAppointmentCreditEligibility({
      attendance: makeFact({
        evidence: {
          closedAt: CLOSED_30M_AGO,
          closureReason: 'patient_wait_timeout_doctor_absent',
          overlapSeconds: 0,
          patientWaitSeconds: 900,
          linkedClinicalActsCount: 0,
          scheduledEndAt: CLOSED_30M_AGO,
        },
      }),
      billing: makeBilling(),
      now: NOW,
    })
    expect(deferred.decision).toBe('defer_grace_window')
    expect(deferred.eligible).toBe(false)
    expect(deferred.graceRemainingSeconds).toBe(1800)

    const shorterGrace = evaluateUnattendedAppointmentCreditEligibility({
      attendance: makeFact({
        evidence: {
          closedAt: CLOSED_30M_AGO,
          closureReason: 'patient_wait_timeout_doctor_absent',
          overlapSeconds: 0,
          patientWaitSeconds: 900,
          linkedClinicalActsCount: 0,
          scheduledEndAt: CLOSED_30M_AGO,
        },
      }),
      billing: makeBilling(),
      now: NOW,
      policy: { graceMinutes: 20 },
    })
    expect(shorterGrace.decision).toBe('eligible_credit')
    expect(shorterGrace.eligible).toBe(true)

    const currencyMismatch = evaluateUnattendedAppointmentCreditEligibility({
      attendance: makeFact(),
      billing: makeBilling({ currency: 'ARS', walletCurrency: 'BRL' }),
      now: NOW,
    })
    expect(currencyMismatch.decision).toBe('manual_review')
    expect(currencyMismatch.reason).toBe('manual_review_currency_conflict')
  })

  it('computes exact mixed funding legs and post-credit PSP refund/chargeback reversal with shortfall', () => {
    const mixed = computeFundingLegBreakdown({
      provider: 'mercadopago',
      grossAmountCents: 3800000,
      walletCreditCents: 1500000,
      externalAmountCents: 2300000,
    })
    expect(mixed).toEqual({
      totalCents: 3800000,
      walletLegCents: 1500000,
      externalLegCents: 2300000,
      fundingMode: 'mixed_wallet_mercadopago',
    })

    // Mixed payment refunded by MP after unattended credit: reverse ONLY external leg (23.000), leaving wallet leg (15.000) intact
    const mixedRefund = computePostCreditPspReversalPlan({
      externalLegCreditedCents: 2300000,
      availableWalletCents: 3800000,
      incomingPaymentStatus: 'refunded',
    })
    expect(mixedRefund).toEqual({
      targetReversalCents: 2300000,
      reclaimableFromWalletCents: 2300000,
      shortfallCents: 0,
      resultingAvailableBalanceCents: 1500000,
      requiresFinanceShortfallRecord: false,
    })

    // Chargeback after patient already spent BRL 50,00 of BRL 79,00 credit -> reverses remaining BRL 29,00, tracks BRL 50,00 shortfall, balance stays 0
    const spentChargeback = computePostCreditPspReversalPlan({
      externalLegCreditedCents: 7900,
      availableWalletCents: 2900,
      incomingPaymentStatus: 'charged_back',
    })
    expect(spentChargeback).toEqual({
      targetReversalCents: 7900,
      reclaimableFromWalletCents: 2900,
      shortfallCents: 5000,
      resultingAvailableBalanceCents: 0,
      requiresFinanceShortfallRecord: true,
    })

    expect(resolveUnattendedCreditPolicy({}).graceMinutes).toBe(DEFAULT_UNATTENDED_CREDIT_POLICY.graceMinutes)
    expect(resolveUnattendedCreditPolicy({ UNATTENDED_CREDIT_GRACE_MINUTES: '90' }).graceMinutes).toBe(90)
    expect(isUnattendedCreditAutoEnabled({})).toBe(false)
    expect(isUnattendedCreditAutoEnabled({ UNATTENDED_APPOINTMENT_CREDIT_AUTO_ENABLED: 'true' })).toBe(true)
    expect(buildUnattendedAppointmentCreditRef('p1')).toBe('unattended_appointment_wallet_credit:p1')
    expect(buildUnattendedAppointmentWalletLegRef('p1')).toBe('unattended_appointment_wallet_leg:p1')
    expect(buildUnattendedAppointmentReversalRef('p1')).toBe('unattended_appointment_wallet_reversal:p1')
  })
})
