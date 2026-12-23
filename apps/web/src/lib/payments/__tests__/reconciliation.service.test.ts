import { describe, expect, it, vi, beforeEach } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

vi.mock('@autamedica/shared', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}))

vi.mock('@/lib/clinical-safety/services/care-episodes.service', () => ({
  careEpisodesService: {
    upsertForPaidAppointment: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('@/lib/payments/operational-switches', () => ({
  getOperationalPaymentSwitches: vi.fn().mockResolvedValue({ global_pix_mp_payments_enabled: true }),
}))

import { paymentReconciliationService, type PaymentReconciliationReport } from '../reconciliation.service'
import { appointmentPaymentsService } from '../services/appointment-payments.service'

const SAMPLE_CLEAN_REPORT: PaymentReconciliationReport = {
  checked_payments_count: 3,
  counts_by_status_currency: {
    ARS: { approved: 1 },
    BRL: { approved: 1, refunded: 1 },
  },
  confirmed_without_attribution: 0,
  confirmed_without_settlement: 0,
  overdue_unsettled_after_sla: 0,
  sla_hours: 72,
  duplicates_prevented: 2,
  totals_by_currency: {
    ARS: {
      gross_cents: 2500000,
      platform_fee_cents: 450000,
      processor_fee_cents: 0,
      partner_commission_cents: 0,
      total_fees_cents: 450000,
      refunded_cents: 0,
      chargeback_cents: 0,
      net_cents: 2050000,
      appointment_reconciliation_delta_cents: 0,
    },
    BRL: {
      gross_cents: 25000,
      platform_fee_cents: 2700,
      processor_fee_cents: 0,
      partner_commission_cents: 0,
      total_fees_cents: 2700,
      refunded_cents: 10000,
      chargeback_cents: 0,
      net_cents: 12300,
      appointment_reconciliation_delta_cents: 0,
    },
  },
  divergences: [],
  unexplained_divergences_count: 0,
  generated_at: '2026-12-23T06:00:00Z',
}

function makeReconciliationDbMock(options?: {
  report?: PaymentReconciliationReport
  payments?: Array<Record<string, unknown>>
}) {
  const insertedRuns: Array<Record<string, unknown>> = []
  const rpcCalls: Array<{ fn: string; args: Record<string, unknown> }> = []

  const rpc = vi.fn(async (fn: string, args: Record<string, unknown> = {}) => {
    rpcCalls.push({ fn, args })
    if (fn === 'get_payment_reconciliation_report') {
      return { data: options?.report ?? SAMPLE_CLEAN_REPORT, error: null }
    }
    if (fn === 'record_payment_webhook_event') {
      const callIndex = rpcCalls.filter((c) => c.fn === 'record_payment_webhook_event').length
      return {
        data: {
          event_id: 'wh-evt-1',
          is_duplicate: callIndex > 1,
          duplicate_count: callIndex - 1,
          processing_status: callIndex > 1 ? 'processed' : 'received',
        },
        error: null,
      }
    }
    if (fn === 'execute_payment_settlement_step') {
      const action = String(args.p_action)
      const status =
        action === 'begin'
          ? 'processing'
          : action === 'fail'
            ? 'failed'
            : action === 'complete'
              ? 'settled'
              : 'reversed'
      return {
        data: {
          success: true,
          idempotent: false,
          resumed: action === 'begin' && rpcCalls.filter((c) => c.fn === 'execute_payment_settlement_step').length > 2,
          settlement_id: args.p_settlement_id,
          status,
          payout_reference: args.p_payout_reference ?? null,
        },
        error: null,
      }
    }
    if (fn === 'correct_payment_attribution') {
      return {
        data: {
          success: true,
          previous_attribution_id: args.p_attribution_id,
          new_attribution_id: 'attr-corrected-2',
        },
        error: null,
      }
    }
    return { data: { success: true }, error: null }
  })

  const from = vi.fn((table: string) => {
    if (table === 'payment_reconciliation_runs') {
      return {
        insert: (payload: Record<string, unknown>) => {
          insertedRuns.push(payload)
          return {
            select: () => ({
              single: async () => ({ data: { id: 'run-1049-1' }, error: null }),
            }),
          }
        },
      }
    }
    if (table === 'appointment_payments') {
      return {
        select: () => ({
          eq: () => ({
            not: () => ({
              order: () => ({
                limit: async () => ({ data: options?.payments ?? [], error: null }),
              }),
            }),
          }),
        }),
      }
    }
    return {}
  })

  return {
    client: { rpc, from } as unknown as SupabaseClient,
    insertedRuns,
    rpcCalls,
  }
}

describe('paymentReconciliationService & webhook idempotency (Ref #1049)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('runs clean periodic reconciliation and persists an append-only audit run without alert', async () => {
    const db = makeReconciliationDbMock()

    const result = await paymentReconciliationService.runPeriodicReconciliation(db.client, {
      runSource: 'scheduled_job',
      overdueHours: 72,
    })

    expect(result.runId).toBe('run-1049-1')
    expect(result.status).toBe('clean')
    expect(result.alertTriggered).toBe(false)
    expect(result.report.unexplained_divergences_count).toBe(0)
    expect(db.insertedRuns).toHaveLength(1)
    expect(db.insertedRuns[0]).toMatchObject({
      run_source: 'scheduled_job',
      status: 'clean',
      duplicates_prevented_count: 2,
      total_divergences_count: 0,
    })
  })

  it('detects provider × DB mismatch during periodic reconciliation and triggers alert', async () => {
    const db = makeReconciliationDbMock({
      payments: [
        {
          id: 'pay-mismatch-1',
          appointment_id: 'apt-1',
          patient_id: 'pat-1',
          provider_payment_id: '991049888',
          provider: 'mercadopago',
          currency: 'BRL',
          gross_amount: 15000,
          status: 'approved',
        },
      ],
    })

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          id: 991049888,
          status: 'refunded',
          currency_id: 'BRL',
          transaction_amount: 150,
          transaction_amount_refunded: 150,
          external_reference: 'apt:apt-1',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )

    const result = await paymentReconciliationService.runPeriodicReconciliation(db.client, {
      runSource: 'admin_manual',
      triggeredBy: 'admin-1',
      providerTokens: { BRL: 'mp-test-token' },
      fetchImpl: fetchMock as unknown as typeof fetch,
    })

    expect(result.status).toBe('divergences_detected')
    expect(result.providerCheckedCount).toBe(1)
    expect(result.providerMismatchCount).toBe(1)
    expect(result.alertTriggered).toBe(true)
    expect(result.report.unexplained_divergences_count).toBe(1)
    expect(result.report.divergences[0]).toMatchObject({
      code: 'provider_state_or_amount_mismatch',
      payment_id: 'pay-mismatch-1',
      currency: 'BRL',
    })
  })

  it('deduplicates repeated webhook events and strips PII before persisting', async () => {
    const db = makeReconciliationDbMock()

    const first = await paymentReconciliationService.recordWebhookEvent(db.client, {
      provider: 'mercadopago',
      requestId: 'req-dedupe-1',
      eventType: 'payment',
      dataId: '991049001',
      rawPayload: {
        status: 'approved',
        card: { number: '4111' },
        email: 'never-store@synthetic.invalid',
      },
    })
    expect(first.isDuplicate).toBe(false)
    expect(db.rpcCalls[0]?.args.p_minimized_payload).not.toHaveProperty('card')
    expect(db.rpcCalls[0]?.args.p_minimized_payload).not.toHaveProperty('email')

    const second = await paymentReconciliationService.recordWebhookEvent(db.client, {
      provider: 'mercadopago',
      requestId: 'req-dedupe-1',
      eventType: 'payment',
      dataId: '991049001',
      rawPayload: { status: 'approved' },
    })
    expect(second.isDuplicate).toBe(true)
    expect(second.duplicateCount).toBe(1)
  })

  it('supports resumable mid-settlement failure recovery and audited attribution correction', async () => {
    const db = makeReconciliationDbMock()

    const begin1 = await paymentReconciliationService.executeSettlementStep(db.client, {
      settlementId: 'settle-1',
      action: 'begin',
      idempotencyKey: 'payout-key-1',
      actorId: 'admin-1',
    })
    expect(begin1.status).toBe('processing')

    const failed = await paymentReconciliationService.executeSettlementStep(db.client, {
      settlementId: 'settle-1',
      action: 'fail',
      idempotencyKey: 'payout-key-1',
      actorId: 'admin-1',
      errorDetail: 'bank_timeout',
    })
    expect(failed.status).toBe('failed')

    const resumed = await paymentReconciliationService.executeSettlementStep(db.client, {
      settlementId: 'settle-1',
      action: 'begin',
      idempotencyKey: 'payout-key-1',
      actorId: 'admin-1',
    })
    expect(resumed.status).toBe('processing')
    expect(resumed.resumed).toBe(true)

    const completed = await paymentReconciliationService.executeSettlementStep(db.client, {
      settlementId: 'settle-1',
      action: 'complete',
      idempotencyKey: 'payout-key-1',
      actorId: 'admin-1',
      payoutReference: 'BANK-REF-1049',
    })
    expect(completed.status).toBe('settled')
    expect(completed.payoutReference).toBe('BANK-REF-1049')

    const corrected = await paymentReconciliationService.correctLockedAttribution(db.client, {
      attributionId: 'attr-1',
      actorId: 'admin-1',
      reason: 'Audited campaign correction after invoice verification',
      originType: 'campaign',
      campaignCode: 'CMP-2026',
    })
    expect(corrected).toEqual({
      success: true,
      previousAttributionId: 'attr-1',
      newAttributionId: 'attr-corrected-2',
    })
  })

  it('ignores out-of-order pending webhook on an already approved appointment payment without mutating DB', async () => {
    const upserts: unknown[] = []
    const mockDb = {
      from: vi.fn((table: string) => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => {
              if (table === 'appointments') {
                return {
                  data: {
                    id: 'apt-ooo-1',
                    patient_id: 'pat-1',
                    doctor_id: 'doc-1',
                    start_time: '2026-12-25T10:00:00Z',
                    type: 'telemedicine',
                    status: 'confirmed',
                    doctor: {
                      id: 'doc-1',
                      consultation_fee: 15000,
                      care_country: 'BR',
                      timezone: 'America/Sao_Paulo',
                      payout_cbu: null,
                      payout_alias: null,
                    },
                  },
                  error: null,
                }
              }
              if (table === 'appointment_payments') {
                return {
                  data: {
                    id: 'pay-ooo-1',
                    status: 'approved',
                    gross_amount: 15000,
                    currency: 'BRL',
                    patient_id: 'pat-1',
                    doctor_id: 'doc-1',
                    provider_payment_id: '991049001',
                    refunded_amount_cents: 0,
                  },
                  error: null,
                }
              }
              return { data: null, error: null }
            },
          }),
        }),
        upsert: (payload: unknown) => {
          upserts.push(payload)
          return Promise.resolve({ data: null, error: null })
        },
      })),
    }

    const result = await appointmentPaymentsService.reconcileVerifiedAppointmentPayment(
      mockDb as unknown as Parameters<typeof appointmentPaymentsService.reconcileVerifiedAppointmentPayment>[0],
      {
        id: '991049001',
        status: 'pending',
        transaction_amount: 150,
        currency_id: 'BRL',
        external_reference: 'apt:apt-ooo-1',
        metadata: { appointment_id: 'apt-ooo-1' },
      },
      { expectedCurrency: 'BRL' },
    )

    expect(result).toEqual({
      handled: true,
      ignored: true,
      reason: 'disallowed_regression_approved_to_pending',
    })
    expect(upserts).toHaveLength(0)
  })
})
