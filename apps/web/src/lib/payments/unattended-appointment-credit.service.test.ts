import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  classifyAppointmentAttendance,
  summarizeAttendanceDenominator,
} from '@/lib/calls/lib/attendance-classifier'
import { DEFAULT_ATTENDANCE_POLICY } from '@/lib/calls/lib/attendance-policy'
import {
  toAttendanceSummary,
  type AppointmentAttendanceRecord,
} from '@/lib/calls/services/attendance.backend'
import { createDefaultAttendanceFactProvider, type AttendanceFactProvider } from './attendance-fact-adapter'
import type { AttendanceClassificationFact } from './unattended-appointment-credit-policy'
import { unattendedAppointmentCreditService } from './unattended-appointment-credit.service'

const NOW = new Date('2026-12-29T18:00:00.000Z')
const CLOSED_90M_AGO = '2026-12-29T16:30:00.000Z'
const CLOSED_20M_AGO = '2026-12-29T17:40:00.000Z'

interface MockDbState {
  appointments: Array<Record<string, unknown>>
  appointment_payments: Array<Record<string, unknown>>
  patient_wallets: Array<Record<string, unknown>>
  patient_wallet_ledger: Array<Record<string, unknown>>
  patient_consultation_credits: Array<Record<string, unknown>>
  rpcCalls: Array<{ fn: string; args: Record<string, unknown> }>
  creditedPaymentIds: Set<string>
  rpcMissing?: boolean
}

function createMockAdmin(state: MockDbState): SupabaseClient {
  const from = (table: string) => {
    const filters: Array<{ col: string; values: unknown[] }> = []
    const chain = {
      select() {
        return chain
      },
      in(col: string, values: unknown[]) {
        filters.push({ col, values })
        return chain
      },
      eq(col: string, val: unknown) {
        filters.push({ col, values: [val] })
        return chain
      },
      then(resolve: (res: { data: unknown[]; error: null }) => unknown) {
        const rows = ((state as unknown as Record<string, Array<Record<string, unknown>>>)[table] ?? []).filter(
          (row) => filters.every((f) => f.values.includes(row[f.col])),
        )
        return Promise.resolve({ data: rows, error: null }).then(resolve)
      },
    }
    return chain
  }

  const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => {
    state.rpcCalls.push({ fn, args })
    if (state.rpcMissing) {
      return { data: null, error: { code: '42883', message: 'function credit_unattended_appointment_to_wallet does not exist' } }
    }
    const aptId = String(args.p_appointment_id)
    const pay = state.appointment_payments.find((p) => p.appointment_id === aptId)
    const payId = String(pay?.id ?? aptId)
    if (state.creditedPaymentIds.has(payId)) {
      return {
        data: {
          ok: true,
          credited: false,
          idempotent: true,
          already_credited: true,
          code: 'ALREADY_CREDITED',
          existing_ledger_id: `ledger-${payId}`,
        },
        error: null,
      }
    }
    state.creditedPaymentIds.add(payId)
    return {
      data: {
        ok: true,
        credited: true,
        idempotent: false,
        already_credited: false,
        code: 'CREDITED',
        primary_ledger_id: `ledger-${payId}`,
        doctor_earning_action: 'cancelled',
      },
      error: null,
    }
  })

  return { from, rpc } as unknown as SupabaseClient
}

function makeProvider(facts: AttendanceClassificationFact[]): AttendanceFactProvider {
  return {
    async loadForRange() {
      return {
        providerAvailable: true,
        providerSource: 'injected',
        facts,
      }
    },
  }
}

describe('unattendedAppointmentCreditService (Ref #1428)', () => {
  it('consumes real #1430 classifyAppointmentAttendance output through createDefaultAttendanceFactProvider without duplicating state-machine logic', async () => {
    const docAbsentClassification = classifyAppointmentAttendance({
      appointment: {
        id: 'apt-real-doc-absent',
        startTime: '2026-12-29T16:00:00.000Z',
        endTime: CLOSED_90M_AGO,
        durationMinutes: 30,
        status: 'confirmed',
        type: 'telemedicine',
        isPaid: true,
        isQa: false,
      },
      calls: [
        {
          id: 'call-real-1',
          roomId: 'room-real-1',
          status: 'ended',
          appointmentId: 'apt-real-doc-absent',
          createdAt: '2026-12-29T15:59:00.000Z',
          endedAt: '2026-12-29T16:20:00.000Z',
        },
      ],
      callEvents: [
        {
          callId: 'call-real-1',
          at: '2026-12-29T16:00:00.000Z',
          type: 'signaling_connected',
          payload: { reporterRole: 'patient' },
        },
        {
          callId: 'call-real-1',
          at: '2026-12-29T16:18:00.000Z',
          type: 'user_left',
          payload: { reporterRole: 'patient' },
        },
      ],
      now: NOW,
    })

    const attendedClassification = classifyAppointmentAttendance({
      appointment: {
        id: 'apt-real-attended',
        startTime: '2026-12-29T16:00:00.000Z',
        endTime: CLOSED_90M_AGO,
        durationMinutes: 30,
        status: 'completed',
        type: 'telemedicine',
        isPaid: true,
        isQa: false,
      },
      calls: [
        {
          id: 'call-real-2',
          roomId: 'room-real-2',
          status: 'ended',
          appointmentId: 'apt-real-attended',
          createdAt: '2026-12-29T15:59:00.000Z',
          endedAt: '2026-12-29T16:10:00.000Z',
        },
      ],
      callEvents: [
        { callId: 'call-real-2', at: '2026-12-29T16:00:00.000Z', type: 'signaling_connected', payload: { reporterRole: 'patient' } },
        { callId: 'call-real-2', at: '2026-12-29T16:05:00.000Z', type: 'user_left', payload: { reporterRole: 'patient' } },
        { callId: 'call-real-2', at: '2026-12-29T16:01:00.000Z', type: 'signaling_connected', payload: { reporterRole: 'doctor' } },
        { callId: 'call-real-2', at: '2026-12-29T16:05:00.000Z', type: 'user_left', payload: { reporterRole: 'doctor' } },
      ],
      now: NOW,
    })

    expect(docAbsentClassification.finalState).toBe('medico_ausente')
    expect(attendedClassification.finalState).toBe('atendida')

    const items: AppointmentAttendanceRecord[] = [
      {
        appointment: {
          id: 'apt-real-doc-absent',
          patientId: 'pat-ar',
          doctorId: 'doc-ar',
          startTime: '2026-12-29T16:00:00.000Z',
          endTime: CLOSED_90M_AGO,
          durationMinutes: 30,
          status: 'confirmed',
          type: 'telemedicine',
          paymentStatus: 'approved',
          isPaid: true,
          isQa: false,
        },
        classification: docAbsentClassification,
        summary: toAttendanceSummary(docAbsentClassification),
      },
      {
        appointment: {
          id: 'apt-real-attended',
          patientId: 'pat-ar',
          doctorId: 'doc-ar',
          startTime: '2026-12-29T16:00:00.000Z',
          endTime: CLOSED_90M_AGO,
          durationMinutes: 30,
          status: 'completed',
          type: 'telemedicine',
          paymentStatus: 'approved',
          isPaid: true,
          isQa: false,
        },
        classification: attendedClassification,
        summary: toAttendanceSummary(attendedClassification),
      },
    ]

    const provider = createDefaultAttendanceFactProvider(async () => ({
      items,
      denominator: summarizeAttendanceDenominator(items.map((i) => i.classification)),
      policy: DEFAULT_ATTENDANCE_POLICY,
      evaluatedAt: NOW.toISOString(),
    }))

    const state: MockDbState = {
      appointments: [
        { id: 'apt-real-doc-absent', patient_id: 'pat-ar', status: 'confirmed', start_time: '2026-12-29T16:00:00.000Z', end_time: CLOSED_90M_AGO },
        { id: 'apt-real-attended', patient_id: 'pat-ar', status: 'completed', start_time: '2026-12-29T16:00:00.000Z', end_time: CLOSED_90M_AGO },
      ],
      appointment_payments: [
        { id: 'pay-real-1', appointment_id: 'apt-real-doc-absent', patient_id: 'pat-ar', status: 'approved', provider: 'mercadopago', provider_payment_id: '90001', currency: 'ARS', gross_amount: 2000000, wallet_credit_cents: 0, external_amount_cents: 2000000 },
        { id: 'pay-real-2', appointment_id: 'apt-real-attended', patient_id: 'pat-ar', status: 'approved', provider: 'mercadopago', provider_payment_id: '90002', currency: 'ARS', gross_amount: 2000000, wallet_credit_cents: 0, external_amount_cents: 2000000 },
      ],
      patient_wallets: [{ patient_id: 'pat-ar', currency: 'ARS' }],
      patient_wallet_ledger: [],
      patient_consultation_credits: [],
      rpcCalls: [],
      creditedPaymentIds: new Set(),
    }
    const admin = createMockAdmin(state)

    const summary = await unattendedAppointmentCreditService.runOperationalSweep(admin, {
      dryRun: false,
      now: NOW,
      runtimeEnv: { UNATTENDED_APPOINTMENT_CREDIT_AUTO_ENABLED: 'true' },
      attendanceProvider: provider,
    })

    expect(summary.providerAvailable).toBe(true)
    expect(summary.providerSource).toBe('attendance_backend_1430')
    expect(summary.counts.evaluated).toBe(2)
    expect(summary.counts.credited).toBe(1)
    expect(summary.counts.ineligible).toBe(1)
    expect(summary.totalsCentsByCurrency.credited.ARS).toBe(2000000)
    expect(state.rpcCalls).toHaveLength(1)
    expect(state.rpcCalls[0]?.args.p_appointment_id).toBe('apt-real-doc-absent')
    expect(state.rpcCalls[0]?.args.p_attendance_final_state).toBe('medico_ausente')
  })

  it('defaults to dry-run and blocks live mutation while feature gate is OFF', async () => {
    const state: MockDbState = {
      appointments: [
        { id: 'apt-ar', patient_id: 'pat-ar', status: 'confirmed', start_time: '2026-12-29T16:00:00Z', end_time: CLOSED_90M_AGO },
      ],
      appointment_payments: [
        { id: 'pay-ar', appointment_id: 'apt-ar', patient_id: 'pat-ar', status: 'approved', provider: 'mercadopago', provider_payment_id: '5511', currency: 'ARS', gross_amount: 2000000, wallet_credit_cents: 0, external_amount_cents: 2000000 },
      ],
      patient_wallets: [{ patient_id: 'pat-ar', currency: 'ARS' }],
      patient_wallet_ledger: [],
      patient_consultation_credits: [],
      rpcCalls: [],
      creditedPaymentIds: new Set(),
    }
    const admin = createMockAdmin(state)
    const provider = makeProvider([
      {
        appointmentId: 'apt-ar',
        liveState: null,
        finalState: 'medico_ausente',
        isPaid: true,
        isQa: false,
        evidence: { closedAt: CLOSED_90M_AGO, closureReason: 'patient_wait_timeout_doctor_absent', overlapSeconds: 0, patientWaitSeconds: 900, linkedClinicalActsCount: 0, scheduledEndAt: CLOSED_90M_AGO },
      },
    ])

    // Even when caller asks dryRun: false, missing feature gate keeps effectiveDryRun: true
    const summary = await unattendedAppointmentCreditService.runOperationalSweep(admin, {
      dryRun: false,
      now: NOW,
      runtimeEnv: {},
      attendanceProvider: provider,
    })

    expect(summary.autoEnabled).toBe(false)
    expect(summary.effectiveDryRun).toBe(true)
    expect(summary.counts.eligible).toBe(1)
    expect(summary.counts.credited).toBe(0)
    expect(summary.totalsCentsByCurrency.eligible.ARS).toBe(2000000)
    expect(summary.items[0]?.execution.status).toBe('gate_disabled_dry_run')
    expect(state.rpcCalls).toHaveLength(0)
  })

  it('credits medico_ausente (ARS) + sin_match (BRL + mixed) once, reports ambigua/ambos_ausentes, skips atendida/manual/grace, and stays idempotent on concurrent retries', async () => {
    const state: MockDbState = {
      appointments: [
        { id: 'apt-ar-doc-absent', patient_id: 'pat-ar', status: 'confirmed', start_time: '2026-12-29T16:00:00Z', end_time: CLOSED_90M_AGO },
        { id: 'apt-br-sin-match', patient_id: 'pat-br', status: 'in_progress', start_time: '2026-12-29T16:00:00Z', end_time: CLOSED_90M_AGO },
        { id: 'apt-ar-mixed', patient_id: 'pat-ar2', status: 'confirmed', start_time: '2026-12-29T16:00:00Z', end_time: CLOSED_90M_AGO },
        { id: 'apt-attended', patient_id: 'pat-ar', status: 'completed', start_time: '2026-12-29T16:00:00Z', end_time: CLOSED_90M_AGO },
        { id: 'apt-ambiguous', patient_id: 'pat-ar', status: 'completed', start_time: '2026-12-29T16:00:00Z', end_time: CLOSED_90M_AGO },
        { id: 'apt-manual-already', patient_id: 'pat-ar', status: 'confirmed', start_time: '2026-12-29T16:00:00Z', end_time: CLOSED_90M_AGO },
        { id: 'apt-grace-pending', patient_id: 'pat-ar', status: 'confirmed', start_time: '2026-12-29T17:10:00Z', end_time: CLOSED_20M_AGO },
      ],
      appointment_payments: [
        { id: 'pay-ar-1', appointment_id: 'apt-ar-doc-absent', patient_id: 'pat-ar', status: 'approved', provider: 'mercadopago', provider_payment_id: '10001', currency: 'ARS', gross_amount: 2000000, wallet_credit_cents: 0, external_amount_cents: 2000000 },
        { id: 'pay-br-1', appointment_id: 'apt-br-sin-match', patient_id: 'pat-br', status: 'approved', provider: 'mercadopago', provider_payment_id: '10002', currency: 'BRL', gross_amount: 7900, wallet_credit_cents: 0, external_amount_cents: 7900 },
        { id: 'pay-ar-mixed', appointment_id: 'apt-ar-mixed', patient_id: 'pat-ar2', status: 'approved', provider: 'mercadopago', provider_payment_id: '10003', currency: 'ARS', gross_amount: 3800000, wallet_credit_cents: 1500000, external_amount_cents: 2300000, wallet_reservation_id: 'res-1' },
        { id: 'pay-attended', appointment_id: 'apt-attended', patient_id: 'pat-ar', status: 'approved', provider: 'mercadopago', provider_payment_id: '10004', currency: 'ARS', gross_amount: 2000000 },
        { id: 'pay-ambig', appointment_id: 'apt-ambiguous', patient_id: 'pat-ar', status: 'approved', provider: 'mercadopago', provider_payment_id: '10005', currency: 'ARS', gross_amount: 2000000 },
        { id: 'pay-manual', appointment_id: 'apt-manual-already', patient_id: 'pat-ar', status: 'approved', provider: 'mercadopago', provider_payment_id: '10006', currency: 'ARS', gross_amount: 500000 },
        { id: 'pay-grace', appointment_id: 'apt-grace-pending', patient_id: 'pat-ar', status: 'approved', provider: 'mercadopago', provider_payment_id: '10007', currency: 'ARS', gross_amount: 2000000 },
      ],
      patient_wallets: [
        { patient_id: 'pat-ar', currency: 'ARS' },
        { patient_id: 'pat-ar2', currency: 'ARS' },
        { patient_id: 'pat-br', currency: 'BRL' },
      ],
      patient_wallet_ledger: [
        { id: 'ledger-manual-1', ref: 'admin_wallet_credit:mercadopago:10006', kind: 'credit_grant', appointment_id: null, appointment_payment_id: null },
      ],
      patient_consultation_credits: [],
      rpcCalls: [],
      creditedPaymentIds: new Set(),
    }

    const admin = createMockAdmin(state)
    const provider = makeProvider([
      { appointmentId: 'apt-ar-doc-absent', liveState: null, finalState: 'medico_ausente', isPaid: true, isQa: false, evidence: { closedAt: CLOSED_90M_AGO, closureReason: 'patient_wait_timeout_doctor_absent', overlapSeconds: 0, patientWaitSeconds: 900, linkedClinicalActsCount: 0, scheduledEndAt: CLOSED_90M_AGO } },
      { appointmentId: 'apt-br-sin-match', liveState: null, finalState: 'sin_match', isPaid: true, isQa: false, evidence: { closedAt: CLOSED_90M_AGO, closureReason: 'both_entered_without_overlap', overlapSeconds: 0, patientWaitSeconds: 600, linkedClinicalActsCount: 0, scheduledEndAt: CLOSED_90M_AGO } },
      { appointmentId: 'apt-ar-mixed', liveState: null, finalState: 'medico_ausente', isPaid: true, isQa: false, evidence: { closedAt: CLOSED_90M_AGO, closureReason: 'patient_wait_timeout_doctor_absent', overlapSeconds: 0, patientWaitSeconds: 900, linkedClinicalActsCount: 0, scheduledEndAt: CLOSED_90M_AGO } },
      { appointmentId: 'apt-attended', liveState: null, finalState: 'atendida', isPaid: true, isQa: false, evidence: { closedAt: CLOSED_90M_AGO, closureReason: 'overlap_threshold_met', overlapSeconds: 700, patientWaitSeconds: 100, linkedClinicalActsCount: 0, scheduledEndAt: CLOSED_90M_AGO } },
      { appointmentId: 'apt-ambiguous', liveState: null, finalState: 'ambigua', isPaid: true, isQa: false, evidence: { closedAt: CLOSED_90M_AGO, closureReason: 'completed_without_sufficient_evidence', overlapSeconds: 15, patientWaitSeconds: 60, linkedClinicalActsCount: 0, scheduledEndAt: CLOSED_90M_AGO } },
      { appointmentId: 'apt-manual-already', liveState: null, finalState: 'medico_ausente', isPaid: true, isQa: false, evidence: { closedAt: CLOSED_90M_AGO, closureReason: 'patient_wait_timeout_doctor_absent', overlapSeconds: 0, patientWaitSeconds: 900, linkedClinicalActsCount: 0, scheduledEndAt: CLOSED_90M_AGO } },
      { appointmentId: 'apt-grace-pending', liveState: null, finalState: 'medico_ausente', isPaid: true, isQa: false, evidence: { closedAt: CLOSED_20M_AGO, closureReason: 'patient_wait_timeout_doctor_absent', overlapSeconds: 0, patientWaitSeconds: 900, linkedClinicalActsCount: 0, scheduledEndAt: CLOSED_20M_AGO } },
    ])

    // Concurrent execution of two sweeps at the exact same instant
    const [runA, runB] = await Promise.all([
      unattendedAppointmentCreditService.runOperationalSweep(admin, {
        dryRun: false,
        now: NOW,
        runtimeEnv: { UNATTENDED_APPOINTMENT_CREDIT_AUTO_ENABLED: 'true' },
        attendanceProvider: provider,
      }),
      unattendedAppointmentCreditService.runOperationalSweep(admin, {
        dryRun: false,
        now: NOW,
        runtimeEnv: { UNATTENDED_APPOINTMENT_CREDIT_AUTO_ENABLED: 'true' },
        attendanceProvider: provider,
      }),
    ])

    // Exactly 3 distinct payments credited across both concurrent runs (zero duplicates!)
    expect(runA.counts.credited + runB.counts.credited).toBe(3)
    expect(state.creditedPaymentIds.size).toBe(3)
    expect(runA.totalsCentsByCurrency.eligible).toEqual({ ARS: 5800000, BRL: 7900 })
    expect(runA.counts.manualReview).toBe(1)
    expect(runA.manualReviewCandidates[0]?.appointmentId).toBe('apt-ambiguous')
    expect(runA.counts.deferredGraceWindow).toBe(1)
    expect(runA.counts.ineligible).toBe(1) // apt-attended
    // apt-manual-already was detected before RPC (never even called RPC for it)
    expect(state.rpcCalls.some((c) => c.args.p_appointment_id === 'apt-manual-already')).toBe(false)
    expect(state.rpcCalls.some((c) => c.args.p_appointment_id === 'apt-attended')).toBe(false)
    expect(state.rpcCalls.some((c) => c.args.p_appointment_id === 'apt-ambiguous')).toBe(false)
    expect(state.rpcCalls.some((c) => c.args.p_appointment_id === 'apt-grace-pending')).toBe(false)

    // Mixed leg breakdown preserved in output item
    const mixedItem = runA.items.find((i) => i.appointmentId === 'apt-ar-mixed')
    expect(mixedItem?.walletLegCents).toBe(1500000)
    expect(mixedItem?.externalLegCents).toBe(2300000)
  })

  it('degrades safely when DB migration 20261230170000 is not yet applied', async () => {
    const state: MockDbState = {
      appointments: [
        { id: 'apt-1', patient_id: 'pat-1', status: 'confirmed', start_time: '2026-12-29T16:00:00Z', end_time: CLOSED_90M_AGO },
      ],
      appointment_payments: [
        { id: 'pay-1', appointment_id: 'apt-1', patient_id: 'pat-1', status: 'approved', provider: 'mercadopago', provider_payment_id: '9001', currency: 'ARS', gross_amount: 2000000 },
      ],
      patient_wallets: [{ patient_id: 'pat-1', currency: 'ARS' }],
      patient_wallet_ledger: [],
      patient_consultation_credits: [],
      rpcCalls: [],
      creditedPaymentIds: new Set(),
      rpcMissing: true,
    }
    const admin = createMockAdmin(state)
    const provider = makeProvider([
      { appointmentId: 'apt-1', liveState: null, finalState: 'medico_ausente', isPaid: true, isQa: false, evidence: { closedAt: CLOSED_90M_AGO, closureReason: 'patient_wait_timeout_doctor_absent', overlapSeconds: 0, patientWaitSeconds: 900, linkedClinicalActsCount: 0, scheduledEndAt: CLOSED_90M_AGO } },
    ])

    const summary = await unattendedAppointmentCreditService.runOperationalSweep(admin, {
      dryRun: false,
      now: NOW,
      runtimeEnv: { UNATTENDED_APPOINTMENT_CREDIT_AUTO_ENABLED: 'true' },
      attendanceProvider: provider,
    })

    expect(summary.schemaAvailable).toBe(false)
    expect(summary.counts.credited).toBe(0)
    expect(summary.items[0]?.execution.status).toBe('schema_unavailable')
  })
})
