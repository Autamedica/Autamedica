/**
 * Automated unattended-appointment wallet credit sweep & execution service (Ref #1428).
 *
 * Consumes proven attendance classifications from #1430 via AttendanceFactProvider,
 * applies the pure eligibility & grace-window policy, and delegates atomic monetary
 * crediting to `public.credit_unattended_appointment_to_wallet(...)` ONLY when:
 *   1. `dryRun === false`, AND
 *   2. `UNATTENDED_APPOINTMENT_CREDIT_AUTO_ENABLED === 'true'`.
 *
 * Pre-migration degradation: detects missing RPC (`42883` / `PGRST202`) cleanly
 * without crashing or issuing partial/untracked writes.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import {
  createDefaultAttendanceFactProvider,
  type AttendanceFactProvider,
  type AttendanceFactRangeResult,
} from './attendance-fact-adapter'
import {
  buildUnattendedAppointmentCreditRef,
  buildUnattendedAppointmentWalletLegRef,
  evaluateUnattendedAppointmentCreditEligibility,
  isUnattendedCreditAutoEnabled,
  resolveUnattendedCreditPolicy,
  type AttendanceClassificationFact,
  type PaidAppointmentBillingSnapshot,
  type UnattendedCreditEligibilityDecision,
  type UnattendedCreditPolicyConfig,
} from './unattended-appointment-credit-policy'

export interface UnattendedCreditExecutionItem {
  appointmentId: string
  paymentId: string
  decision: UnattendedCreditEligibilityDecision['decision']
  reason: string
  attendanceFinalState: UnattendedCreditEligibilityDecision['attendanceFinalState']
  currency: 'ARS' | 'BRL' | null
  totalCents: number
  walletLegCents: number
  externalLegCents: number
  eligibleAt: string | null
  graceRemainingSeconds: number | null
  execution:
    | { status: 'dry_run_would_credit' }
    | { status: 'gate_disabled_dry_run' }
    | { status: 'credited'; primaryLedgerId: string | null; doctorEarningAction: string }
    | { status: 'already_credited_idempotent'; existingLedgerId: string | null }
    | { status: 'skipped'; code: string }
    | { status: 'schema_unavailable'; code: string }
    | { status: 'error'; code: string }
}

export interface UnattendedCreditSweepSummary {
  dryRun: boolean
  effectiveDryRun: boolean
  autoEnabled: boolean
  providerAvailable: boolean
  providerSource: AttendanceFactRangeResult['providerSource']
  schemaAvailable: boolean
  window: {
    fromIso: string
    toIso: string
    lookbackHours: number
    graceMinutes: number
  }
  counts: {
    evaluated: number
    eligible: number
    credited: number
    alreadyCredited: number
    deferredGraceWindow: number
    manualReview: number
    ineligible: number
    errors: number
  }
  totalsCentsByCurrency: {
    eligible: { ARS: number; BRL: number }
    credited: { ARS: number; BRL: number }
    manualReview: { ARS: number; BRL: number }
  }
  items: UnattendedCreditExecutionItem[]
  manualReviewCandidates: Array<{
    appointmentId: string
    paymentId: string
    reason: string
    attendanceFinalState: UnattendedCreditEligibilityDecision['attendanceFinalState']
    currency: 'ARS' | 'BRL' | null
    totalCents: number
  }>
}

export interface UnattendedCreditSweepOptions {
  dryRun?: boolean
  lookbackHours?: number
  graceMinutes?: number
  now?: Date
  actorId?: string | null
  runtimeEnv?: Record<string, unknown> | null
  attendanceProvider?: AttendanceFactProvider
  policyOverrides?: Partial<UnattendedCreditPolicyConfig>
}

interface RawAppointmentRow {
  id: string
  patient_id: string | null
  status: string | null
  start_time: string
  end_time: string | null
}

interface RawAppointmentPaymentRow {
  id: string
  appointment_id: string
  patient_id: string
  status: string
  provider: string
  provider_payment_id: string | null
  currency: string
  gross_amount: number
  wallet_credit_cents?: number | null
  external_amount_cents?: number | null
  wallet_reservation_id?: string | null
}

interface RawWalletRow {
  patient_id: string
  currency: string
}

interface RawLedgerRow {
  id: string
  ref: string
  kind: string
  appointment_id: string | null
  appointment_payment_id: string | null
}

interface RawLegacyCreditRow {
  source_payment_id: string
  status: string
}

interface QueryChain {
  select: (cols: string) => QueryChain
  in: (col: string, values: string[]) => QueryChain
  eq: (col: string, val: string) => QueryChain
  then: PromiseLike<{ data: unknown[] | null; error: { code?: string; message?: string } | null }>['then']
}

interface RpcLikeClient {
  from: (table: string) => QueryChain
  rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>
}

function isMissingCreditRpcError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const rec = error as { code?: unknown; message?: unknown }
  const code = typeof rec.code === 'string' ? rec.code : ''
  const msg = typeof rec.message === 'string' ? rec.message.toLowerCase() : ''
  return (
    code === '42883' ||
    code === '42P01' ||
    code === 'PGRST202' ||
    code === 'PGRST205' ||
    (msg.includes('credit_unattended_appointment_to_wallet') && msg.includes('could not find'))
  )
}

function isUndefinedColumn(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const rec = error as { code?: unknown; message?: unknown }
  const code = typeof rec.code === 'string' ? rec.code : ''
  const msg = typeof rec.message === 'string' ? rec.message.toLowerCase() : ''
  return code === '42703' || msg.includes('does not exist')
}

async function loadBillingSnapshotsForAppointments(
  admin: SupabaseClient,
  appointmentIds: string[],
): Promise<Map<string, PaidAppointmentBillingSnapshot>> {
  const uniqueIds = [...new Set(appointmentIds.filter(Boolean))]
  const result = new Map<string, PaidAppointmentBillingSnapshot>()
  if (uniqueIds.length === 0) return result

  const db = admin as unknown as RpcLikeClient

  const [aptsRes, paymentsRes] = await Promise.all([
    db
      .from('appointments')
      .select('id, patient_id, status, start_time, end_time')
      .in('id', uniqueIds),
    db
      .from('appointment_payments')
      .select('id, appointment_id, patient_id, status, provider, provider_payment_id, currency, gross_amount, wallet_credit_cents, external_amount_cents, wallet_reservation_id')
      .in('appointment_id', uniqueIds),
  ])

  if (aptsRes.error) throw aptsRes.error
  if (paymentsRes.error) throw paymentsRes.error

  const aptById = new Map<string, RawAppointmentRow>()
  for (const row of (aptsRes.data ?? []) as RawAppointmentRow[]) {
    aptById.set(row.id, row)
  }

  const paymentByAptId = new Map<string, RawAppointmentPaymentRow>()
  for (const row of (paymentsRes.data ?? []) as RawAppointmentPaymentRow[]) {
    const existing = paymentByAptId.get(row.appointment_id)
    if (!existing || (existing.status !== 'approved' && row.status === 'approved')) {
      paymentByAptId.set(row.appointment_id, row)
    }
  }

  const payments = [...paymentByAptId.values()]
  const patientIds = [...new Set(payments.map((p) => p.patient_id).filter(Boolean))]
  const paymentIds = payments.map((p) => p.id)

  const candidateRefs: string[] = []
  for (const p of payments) {
    candidateRefs.push(buildUnattendedAppointmentCreditRef(p.id))
    candidateRefs.push(buildUnattendedAppointmentWalletLegRef(p.id))
    if (p.provider_payment_id?.trim()) {
      candidateRefs.push(`admin_wallet_credit:mercadopago:${p.provider_payment_id.trim()}`)
    }
  }

  const [walletsRes, ledgerByRefRes, ledgerByAptRes, legacyCreditsRes] = await Promise.all([
    patientIds.length > 0
      ? db.from('patient_wallets').select('patient_id, currency').in('patient_id', patientIds)
      : Promise.resolve({ data: [], error: null }),
    candidateRefs.length > 0
      ? db.from('patient_wallet_ledger').select('id, ref, kind, appointment_id, appointment_payment_id').in('ref', candidateRefs)
      : Promise.resolve({ data: [], error: null }),
    uniqueIds.length > 0
      ? db.from('patient_wallet_ledger').select('id, ref, kind, appointment_id, appointment_payment_id').in('appointment_id', uniqueIds)
      : Promise.resolve({ data: [], error: null }),
    paymentIds.length > 0
      ? db.from('patient_consultation_credits').select('source_payment_id, status').in('source_payment_id', paymentIds)
      : Promise.resolve({ data: [], error: null }),
  ])

  if (walletsRes.error) throw walletsRes.error
  if (ledgerByRefRes.error && !isUndefinedColumn(ledgerByRefRes.error)) throw ledgerByRefRes.error
  if (ledgerByAptRes.error && !isUndefinedColumn(ledgerByAptRes.error)) throw ledgerByAptRes.error

  const walletCurrencyByPatient = new Map<string, string>()
  for (const row of (walletsRes.data ?? []) as RawWalletRow[]) {
    walletCurrencyByPatient.set(row.patient_id, row.currency)
  }

  const allLedgerRows: RawLedgerRow[] = [
    ...((ledgerByRefRes.data ?? []) as RawLedgerRow[]),
    ...((ledgerByAptRes.data ?? []) as RawLedgerRow[]),
  ]

  const legacyPaymentIds = new Set<string>()
  if (!legacyCreditsRes.error && Array.isArray(legacyCreditsRes.data)) {
    for (const row of legacyCreditsRes.data as RawLegacyCreditRow[]) {
      if (['available', 'reserved', 'consumed', 'converted_to_wallet'].includes(row.status)) {
        legacyPaymentIds.add(row.source_payment_id)
      }
    }
  }

  for (const [appointmentId, payment] of paymentByAptId.entries()) {
    const apt = aptById.get(appointmentId)
    if (!apt) continue

    const autoRef = buildUnattendedAppointmentCreditRef(payment.id)
    const legRef = buildUnattendedAppointmentWalletLegRef(payment.id)
    const manualRef = payment.provider_payment_id?.trim()
      ? `admin_wallet_credit:mercadopago:${payment.provider_payment_id.trim()}`
      : null

    const matchingCreditLedger = allLedgerRows.find(
      (l) =>
        (l.kind === 'credit_grant' || l.kind === 'refund_credit') &&
        (l.ref === autoRef ||
          l.ref === legRef ||
          (manualRef !== null && l.ref === manualRef) ||
          l.appointment_payment_id === payment.id ||
          l.appointment_id === appointmentId),
    )

    result.set(appointmentId, {
      appointmentId,
      appointmentStatus: apt.status ?? 'confirmed',
      appointmentStartTime: apt.start_time,
      appointmentEndTime: apt.end_time,
      patientId: apt.patient_id ?? payment.patient_id,
      paymentId: payment.id,
      paymentStatus: payment.status,
      provider: payment.provider,
      providerPaymentId: payment.provider_payment_id,
      currency: payment.currency,
      grossAmountCents: Number(payment.gross_amount ?? 0),
      walletCreditCents: payment.wallet_credit_cents ?? 0,
      externalAmountCents: payment.external_amount_cents ?? null,
      walletReservationId: payment.wallet_reservation_id ?? null,
      alreadyCreditedLedgerId: matchingCreditLedger?.id ?? null,
      hasLegacyConsultationCredit: legacyPaymentIds.has(payment.id),
      walletCurrency: walletCurrencyByPatient.get(payment.patient_id) ?? null,
    })
  }

  return result
}

async function applyCreditForEligibleAppointment(
  admin: SupabaseClient,
  fact: AttendanceClassificationFact,
  actorId?: string | null,
): Promise<{
  status: 'credited' | 'already_credited_idempotent' | 'skipped' | 'schema_unavailable' | 'error'
  code: string
  primaryLedgerId?: string | null
  existingLedgerId?: string | null
  doctorEarningAction?: string
}> {
  const db = admin as unknown as RpcLikeClient
  const { data, error } = await db.rpc('credit_unattended_appointment_to_wallet', {
    p_appointment_id: fact.appointmentId,
    p_attendance_final_state: fact.finalState,
    p_attendance_closed_at: fact.evidence.closedAt ?? fact.evidence.scheduledEndAt ?? null,
    p_attendance_evidence: {
      closure_reason: fact.evidence.closureReason,
      overlap_seconds: fact.evidence.overlapSeconds,
      patient_wait_seconds: fact.evidence.patientWaitSeconds,
      linked_clinical_acts_count: fact.evidence.linkedClinicalActsCount,
    },
    p_actor_id: actorId ?? null,
  })

  if (error) {
    if (isMissingCreditRpcError(error)) {
      return { status: 'schema_unavailable', code: 'MIGRATION_20261230170000_PENDING' }
    }
    logger.error('[unattended-appointment-credit] RPC credit_unattended_appointment_to_wallet failed', {
      appointmentId: fact.appointmentId,
      error,
    })
    return { status: 'error', code: error.message ?? 'rpc_failed' }
  }

  const row = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>
  if (row.credited === true) {
    return {
      status: 'credited',
      code: String(row.code ?? 'CREDITED'),
      primaryLedgerId: typeof row.primary_ledger_id === 'string' ? row.primary_ledger_id : null,
      doctorEarningAction: typeof row.doctor_earning_action === 'string' ? row.doctor_earning_action : 'none',
    }
  }

  if (row.already_credited === true || row.idempotent === true) {
    return {
      status: 'already_credited_idempotent',
      code: String(row.code ?? 'ALREADY_CREDITED'),
      existingLedgerId: typeof row.existing_ledger_id === 'string' ? row.existing_ledger_id : null,
    }
  }

  return {
    status: 'skipped',
    code: String(row.code ?? 'NOT_ELIGIBLE'),
  }
}

export const unattendedAppointmentCreditService = {
  /**
   * Runs a bounded operational sweep of paid appointments classified by #1430.
   * Defaults to `dryRun: true` and requires `UNATTENDED_APPOINTMENT_CREDIT_AUTO_ENABLED=true`
   * to execute real wallet credits.
   */
  async runOperationalSweep(
    admin: SupabaseClient,
    options: UnattendedCreditSweepOptions = {},
  ): Promise<UnattendedCreditSweepSummary> {
    const now = options.now ?? new Date()
    const policy = resolveUnattendedCreditPolicy(options.runtimeEnv, {
      ...options.policyOverrides,
      ...(options.graceMinutes != null ? { graceMinutes: options.graceMinutes } : {}),
    })
    const requestedLookback =
      options.lookbackHours != null && Number.isFinite(options.lookbackHours)
        ? Math.min(policy.maxOperationalLookbackHours, Math.max(1, Math.trunc(options.lookbackHours)))
        : policy.defaultLookbackHours

    const toIso = now.toISOString()
    const fromIso = new Date(now.getTime() - requestedLookback * 60 * 60 * 1000).toISOString()

    const autoEnabled = isUnattendedCreditAutoEnabled(options.runtimeEnv)
    const requestedDryRun = options.dryRun !== false
    const effectiveDryRun = requestedDryRun || !autoEnabled

    const provider = options.attendanceProvider ?? createDefaultAttendanceFactProvider()
    const attendanceRange = await provider.loadForRange(admin, {
      fromIso,
      toIso,
      now,
      runtimeEnv: options.runtimeEnv,
    })

    const summary: UnattendedCreditSweepSummary = {
      dryRun: requestedDryRun,
      effectiveDryRun,
      autoEnabled,
      providerAvailable: attendanceRange.providerAvailable,
      providerSource: attendanceRange.providerSource,
      schemaAvailable: true,
      window: {
        fromIso,
        toIso,
        lookbackHours: requestedLookback,
        graceMinutes: policy.graceMinutes,
      },
      counts: {
        evaluated: 0,
        eligible: 0,
        credited: 0,
        alreadyCredited: 0,
        deferredGraceWindow: 0,
        manualReview: 0,
        ineligible: 0,
        errors: 0,
      },
      totalsCentsByCurrency: {
        eligible: { ARS: 0, BRL: 0 },
        credited: { ARS: 0, BRL: 0 },
        manualReview: { ARS: 0, BRL: 0 },
      },
      items: [],
      manualReviewCandidates: [],
    }

    if (!attendanceRange.providerAvailable || attendanceRange.facts.length === 0) {
      return summary
    }

    const paidFacts = attendanceRange.facts.filter((fact) => fact.isPaid && !fact.isQa)
    const billingByApt = await loadBillingSnapshotsForAppointments(
      admin,
      paidFacts.map((f) => f.appointmentId),
    )

    for (const fact of paidFacts) {
      const billing = billingByApt.get(fact.appointmentId)
      if (!billing) continue

      summary.counts.evaluated += 1
      const decision = evaluateUnattendedAppointmentCreditEligibility({
        attendance: fact,
        billing,
        now,
        policy,
      })

      const totalCents = decision.breakdown?.totalCents ?? billing.grossAmountCents
      const walletLegCents = decision.breakdown?.walletLegCents ?? 0
      const externalLegCents = decision.breakdown?.externalLegCents ?? totalCents

      if (decision.decision === 'defer_grace_window') {
        summary.counts.deferredGraceWindow += 1
        summary.items.push({
          appointmentId: decision.appointmentId,
          paymentId: decision.paymentId,
          decision: decision.decision,
          reason: decision.reason,
          attendanceFinalState: decision.attendanceFinalState,
          currency: decision.currency,
          totalCents,
          walletLegCents,
          externalLegCents,
          eligibleAt: decision.eligibleAt,
          graceRemainingSeconds: decision.graceRemainingSeconds,
          execution: { status: 'skipped', code: decision.reason },
        })
        continue
      }

      if (decision.decision === 'manual_review') {
        summary.counts.manualReview += 1
        if (decision.currency) {
          summary.totalsCentsByCurrency.manualReview[decision.currency] += totalCents
        }
        summary.manualReviewCandidates.push({
          appointmentId: decision.appointmentId,
          paymentId: decision.paymentId,
          reason: decision.reason,
          attendanceFinalState: decision.attendanceFinalState,
          currency: decision.currency,
          totalCents,
        })
        summary.items.push({
          appointmentId: decision.appointmentId,
          paymentId: decision.paymentId,
          decision: decision.decision,
          reason: decision.reason,
          attendanceFinalState: decision.attendanceFinalState,
          currency: decision.currency,
          totalCents,
          walletLegCents,
          externalLegCents,
          eligibleAt: null,
          graceRemainingSeconds: null,
          execution: { status: 'skipped', code: decision.reason },
        })
        continue
      }

      if (decision.decision === 'ineligible') {
        if (decision.reason === 'ineligible_already_credited') {
          summary.counts.alreadyCredited += 1
        } else {
          summary.counts.ineligible += 1
        }
        summary.items.push({
          appointmentId: decision.appointmentId,
          paymentId: decision.paymentId,
          decision: decision.decision,
          reason: decision.reason,
          attendanceFinalState: decision.attendanceFinalState,
          currency: decision.currency,
          totalCents,
          walletLegCents,
          externalLegCents,
          eligibleAt: null,
          graceRemainingSeconds: null,
          execution: { status: 'skipped', code: decision.reason },
        })
        continue
      }

      // Eligible to credit!
      summary.counts.eligible += 1
      if (decision.currency) {
        summary.totalsCentsByCurrency.eligible[decision.currency] += totalCents
      }

      if (effectiveDryRun) {
        summary.items.push({
          appointmentId: decision.appointmentId,
          paymentId: decision.paymentId,
          decision: decision.decision,
          reason: decision.reason,
          attendanceFinalState: decision.attendanceFinalState,
          currency: decision.currency,
          totalCents,
          walletLegCents,
          externalLegCents,
          eligibleAt: decision.eligibleAt,
          graceRemainingSeconds: 0,
          execution: requestedDryRun
            ? { status: 'dry_run_would_credit' }
            : { status: 'gate_disabled_dry_run' },
        })
        continue
      }

      const applied = await applyCreditForEligibleAppointment(admin, fact, options.actorId)
      if (applied.status === 'schema_unavailable') {
        summary.schemaAvailable = false
        summary.items.push({
          appointmentId: decision.appointmentId,
          paymentId: decision.paymentId,
          decision: decision.decision,
          reason: decision.reason,
          attendanceFinalState: decision.attendanceFinalState,
          currency: decision.currency,
          totalCents,
          walletLegCents,
          externalLegCents,
          eligibleAt: decision.eligibleAt,
          graceRemainingSeconds: 0,
          execution: { status: 'schema_unavailable', code: applied.code },
        })
        continue
      }

      if (applied.status === 'credited') {
        summary.counts.credited += 1
        if (decision.currency) {
          summary.totalsCentsByCurrency.credited[decision.currency] += totalCents
        }
        summary.items.push({
          appointmentId: decision.appointmentId,
          paymentId: decision.paymentId,
          decision: decision.decision,
          reason: decision.reason,
          attendanceFinalState: decision.attendanceFinalState,
          currency: decision.currency,
          totalCents,
          walletLegCents,
          externalLegCents,
          eligibleAt: decision.eligibleAt,
          graceRemainingSeconds: 0,
          execution: {
            status: 'credited',
            primaryLedgerId: applied.primaryLedgerId ?? null,
            doctorEarningAction: applied.doctorEarningAction ?? 'none',
          },
        })
        continue
      }

      if (applied.status === 'already_credited_idempotent') {
        summary.counts.alreadyCredited += 1
        summary.items.push({
          appointmentId: decision.appointmentId,
          paymentId: decision.paymentId,
          decision: decision.decision,
          reason: decision.reason,
          attendanceFinalState: decision.attendanceFinalState,
          currency: decision.currency,
          totalCents,
          walletLegCents,
          externalLegCents,
          eligibleAt: decision.eligibleAt,
          graceRemainingSeconds: 0,
          execution: {
            status: 'already_credited_idempotent',
            existingLedgerId: applied.existingLedgerId ?? null,
          },
        })
        continue
      }

      if (applied.status === 'error') {
        summary.counts.errors += 1
      }
      summary.items.push({
        appointmentId: decision.appointmentId,
        paymentId: decision.paymentId,
        decision: decision.decision,
        reason: decision.reason,
        attendanceFinalState: decision.attendanceFinalState,
        currency: decision.currency,
        totalCents,
        walletLegCents,
        externalLegCents,
        eligibleAt: decision.eligibleAt,
        graceRemainingSeconds: 0,
        execution: { status: applied.status, code: applied.code },
      })
    }

    return summary
  },
}
