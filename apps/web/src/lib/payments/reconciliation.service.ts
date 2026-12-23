import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import { classifyPspEvidence, type LocalPspPayment, type PspPaymentEvidence } from '@/lib/payments/psp-reconciliation'
import {
  buildProviderWebhookEventId,
  minimizeWebhookPayload,
  type AttributionOriginType,
  type SettlementStepAction,
} from '@/lib/payments/reconciliation-state-machine'

export interface ReconciliationDivergence {
  code: string
  payment_domain: string
  payment_id: string | null
  currency: string
  expected_cents: number
  actual_cents: number
}

export interface CurrencyReconciliationTotals {
  gross_cents: number
  platform_fee_cents: number
  processor_fee_cents: number
  partner_commission_cents: number
  total_fees_cents: number
  refunded_cents: number
  chargeback_cents: number
  net_cents: number
  appointment_reconciliation_delta_cents: number
}

export interface PaymentReconciliationReport {
  checked_payments_count: number
  counts_by_status_currency: Record<string, Record<string, number>>
  confirmed_without_attribution: number
  confirmed_without_settlement: number
  overdue_unsettled_after_sla: number
  sla_hours: number
  duplicates_prevented: number
  totals_by_currency: Record<string, CurrencyReconciliationTotals>
  divergences: ReconciliationDivergence[]
  unexplained_divergences_count: number
  generated_at: string
}

export interface PeriodicReconciliationResult {
  runId: string | null
  status: 'clean' | 'divergences_detected' | 'provider_partial'
  report: PaymentReconciliationReport
  providerCheckedCount: number
  providerMismatchCount: number
  providerUnavailableCount: number
  alertTriggered: boolean
}

export interface WebhookEventRecordResult {
  eventId: string | null
  isDuplicate: boolean
  duplicateCount: number
  processingStatus: string
}

export interface SettlementStepResult {
  success: boolean
  idempotent: boolean
  resumed?: boolean
  settlementId: string
  status: string
  attemptCount?: number
  payoutReference?: string | null
  settledAt?: string | null
  ledgerEntryId?: string | null
}

type UntypedRpcClient = {
  rpc: (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>
  from: (table: string) => unknown
}

function asUntypedClient(supabase: SupabaseClient): UntypedRpcClient {
  return supabase as unknown as UntypedRpcClient
}

function formatErrorDetails(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`
  if (error && typeof error === 'object' && 'message' in error) {
    return String((error as { message?: unknown }).message)
  }
  return String(error)
}

export const paymentReconciliationService = {
  async recordWebhookEvent(
    supabase: SupabaseClient,
    input: {
      provider: 'mercadopago' | 'manual' | 'patient_wallet'
      requestId?: string | null
      eventType: string
      dataId: string
      action?: string | null
      paymentDomain?: 'appointment' | 'pharmacy_dispatch' | 'wallet_topup' | 'subscription' | 'unknown'
      providerStatus?: string | null
      rawPayload?: Record<string, unknown> | null
    },
  ): Promise<WebhookEventRecordResult> {
    const providerEventId = buildProviderWebhookEventId({
      provider: input.provider,
      requestId: input.requestId,
      eventType: input.eventType,
      dataId: input.dataId,
      action: input.action,
    })

    const minimizedPayload = minimizeWebhookPayload(input.rawPayload, {
      dataId: input.dataId,
      requestId: input.requestId,
      paymentType: input.paymentDomain ?? 'unknown',
    })

    const { data, error } = await asUntypedClient(supabase).rpc('record_payment_webhook_event', {
      p_provider: input.provider,
      p_provider_event_id: providerEventId,
      p_provider_payment_id: input.dataId,
      p_event_type: input.eventType,
      p_payment_domain: input.paymentDomain ?? 'unknown',
      p_provider_status: input.providerStatus ?? null,
      p_minimized_payload: minimizedPayload,
    })

    if (error) {
      throw new Error(`record_payment_webhook_event_failed:${formatErrorDetails(error)}`)
    }

    const payload = (data ?? {}) as Record<string, unknown>
    return {
      eventId: typeof payload.event_id === 'string' ? payload.event_id : null,
      isDuplicate: payload.is_duplicate === true,
      duplicateCount: typeof payload.duplicate_count === 'number' ? payload.duplicate_count : 0,
      processingStatus: typeof payload.processing_status === 'string' ? payload.processing_status : 'received',
    }
  },

  async completeWebhookEvent(
    supabase: SupabaseClient,
    eventId: string,
    processingStatus: 'processed' | 'ignored_duplicate' | 'ignored_out_of_order' | 'failed',
    errorDetail?: string | null,
  ): Promise<void> {
    const { error } = await asUntypedClient(supabase).rpc('complete_payment_webhook_event', {
      p_event_id: eventId,
      p_processing_status: processingStatus,
      p_error_detail: errorDetail ?? null,
    })
    if (error) {
      logger.error('[payment-reconciliation] complete_payment_webhook_event failed', {
        eventId,
        processingStatus,
        details: formatErrorDetails(error),
      })
    }
  },

  async getReconciliationReport(
    supabase: SupabaseClient,
    overdueHours = 72,
  ): Promise<PaymentReconciliationReport> {
    const safeHours = Number.isSafeInteger(overdueHours) && overdueHours > 0 ? overdueHours : 72
    const { data, error } = await asUntypedClient(supabase).rpc('get_payment_reconciliation_report', {
      p_overdue_hours: safeHours,
    })

    if (error) {
      throw new Error(`get_payment_reconciliation_report_failed:${formatErrorDetails(error)}`)
    }

    return data as PaymentReconciliationReport
  },

  /**
   * Periodic reconciliation job: compares DB × Append-only Ledger (and optionally
   * live Mercado Pago PSP API), records an append-only audit run, and triggers an
   * operational alert whenever unexplained divergences are detected.
   */
  async runPeriodicReconciliation(
    supabase: SupabaseClient,
    options: {
      runSource: 'scheduled_job' | 'admin_manual' | 'webhook_recovery'
      triggeredBy?: string | null
      overdueHours?: number
      providerTokens?: Partial<Record<'BRL' | 'ARS', string | undefined>>
      checkProviderLimit?: number
      fetchImpl?: typeof fetch
    },
  ): Promise<PeriodicReconciliationResult> {
    const baseReport = await paymentReconciliationService.getReconciliationReport(
      supabase,
      options.overdueHours ?? 72,
    )

    const divergences: ReconciliationDivergence[] = Array.isArray(baseReport.divergences)
      ? [...baseReport.divergences]
      : []

    let providerCheckedCount = 0
    let providerMismatchCount = 0
    let providerUnavailableCount = 0

    const hasAnyToken = Boolean(options.providerTokens?.BRL || options.providerTokens?.ARS)
    const fetchFn = options.fetchImpl ?? globalThis.fetch

    if (hasAnyToken && typeof fetchFn === 'function') {
      const limit = Math.min(Math.max(1, options.checkProviderLimit ?? 50), 100)
      const { data: recentPayments, error: paymentsError } = await (
        supabase.from('appointment_payments')
          .select('id, appointment_id, patient_id, provider_payment_id, provider, currency, gross_amount, status')
          .eq('provider', 'mercadopago')
          .not('provider_payment_id', 'is', null)
          .order('created_at', { ascending: false })
          .limit(limit)
      )

      if (paymentsError) {
        throw new Error(`reconciliation_provider_query_failed:${formatErrorDetails(paymentsError)}`)
      }

      const rows = (recentPayments ?? []) as Array<LocalPspPayment & { id: string }>
      for (const local of rows) {
        if (!local.provider_payment_id || !/^\d{1,20}$/.test(local.provider_payment_id)) {
          continue
        }
        const token = local.currency === 'BRL'
          ? options.providerTokens?.BRL
          : local.currency === 'ARS'
            ? options.providerTokens?.ARS
            : undefined
        if (!token) continue

        providerCheckedCount += 1
        try {
          const response = await fetchFn(
            `https://api.mercadopago.com/v1/payments/${encodeURIComponent(local.provider_payment_id)}`,
            {
              headers: { Authorization: `Bearer ${token}` },
              signal: AbortSignal.timeout(8000),
            },
          )
          if (!response.ok) {
            providerUnavailableCount += 1
            continue
          }
          const psp = (await response.json()) as PspPaymentEvidence
          const verdict = classifyPspEvidence(local, psp)
          if (verdict === 'psp_mismatch') {
            providerMismatchCount += 1
            divergences.push({
              code: 'provider_state_or_amount_mismatch',
              payment_domain: 'appointment',
              payment_id: local.id,
              currency: local.currency,
              expected_cents: local.gross_amount,
              actual_cents: Math.round(Number(psp.transaction_amount ?? 0) * 100),
            })
          }
        } catch {
          providerUnavailableCount += 1
        }
      }
    }

    const ledgerMismatchCount = divergences.filter((d) =>
      d.code === 'ledger_gross_mismatch' || d.code === 'pharmacy_ledger_unbalanced',
    ).length
    const totalDivergencesCount = divergences.length

    const status: PeriodicReconciliationResult['status'] =
      totalDivergencesCount > 0
        ? 'divergences_detected'
        : providerUnavailableCount > 0
          ? 'provider_partial'
          : 'clean'

    const mergedReport: PaymentReconciliationReport = {
      ...baseReport,
      divergences,
      unexplained_divergences_count: totalDivergencesCount,
    }

    const { data: runRow, error: insertError } = await (
      supabase.from('payment_reconciliation_runs' as never)
        .insert({
          run_source: options.runSource,
          triggered_by: options.triggeredBy ?? null,
          status,
          checked_payments_count: mergedReport.checked_payments_count,
          duplicates_prevented_count: mergedReport.duplicates_prevented,
          missing_attribution_count: mergedReport.confirmed_without_attribution,
          overdue_settlement_count: mergedReport.overdue_unsettled_after_sla,
          ledger_mismatch_count: ledgerMismatchCount,
          provider_mismatch_count: providerMismatchCount,
          total_divergences_count: totalDivergencesCount,
          summary_by_currency: mergedReport.totals_by_currency,
          divergences: mergedReport.divergences,
        } as never)
        .select('id')
        .single()
    )

    if (insertError) {
      throw new Error(`payment_reconciliation_run_persist_failed:${formatErrorDetails(insertError)}`)
    }

    const runId = (runRow as { id?: string } | null)?.id ?? null
    const alertTriggered = totalDivergencesCount > 0 || mergedReport.overdue_unsettled_after_sla > 0

    if (alertTriggered) {
      logger.error('[payment-reconciliation] Reconciliation alert: divergences or overdue settlements detected', {
        runId,
        runSource: options.runSource,
        totalDivergencesCount,
        missingAttributionCount: mergedReport.confirmed_without_attribution,
        overdueSettlementCount: mergedReport.overdue_unsettled_after_sla,
        providerMismatchCount,
      })
    }

    return {
      runId,
      status,
      report: mergedReport,
      providerCheckedCount,
      providerMismatchCount,
      providerUnavailableCount,
      alertTriggered,
    }
  },

  async executeSettlementStep(
    supabase: SupabaseClient,
    input: {
      settlementId: string
      action: SettlementStepAction
      idempotencyKey: string
      actorId: string
      payoutReference?: string | null
      errorDetail?: string | null
    },
  ): Promise<SettlementStepResult> {
    const { data, error } = await asUntypedClient(supabase).rpc('execute_payment_settlement_step', {
      p_settlement_id: input.settlementId,
      p_action: input.action,
      p_idempotency_key: input.idempotencyKey,
      p_actor_id: input.actorId,
      p_payout_reference: input.payoutReference ?? null,
      p_error_detail: input.errorDetail ?? null,
    })

    if (error) {
      throw new Error(`execute_payment_settlement_step_failed:${formatErrorDetails(error)}`)
    }

    const row = (data ?? {}) as Record<string, unknown>
    return {
      success: row.success === true,
      idempotent: row.idempotent === true,
      resumed: row.resumed === true,
      settlementId: String(row.settlement_id ?? input.settlementId),
      status: String(row.status ?? ''),
      attemptCount: typeof row.attempt_count === 'number' ? row.attempt_count : undefined,
      payoutReference: typeof row.payout_reference === 'string' ? row.payout_reference : null,
      settledAt: typeof row.settled_at === 'string' ? row.settled_at : null,
      ledgerEntryId: typeof row.ledger_entry_id === 'string' ? row.ledger_entry_id : null,
    }
  },

  async correctLockedAttribution(
    supabase: SupabaseClient,
    input: {
      attributionId: string
      actorId: string
      reason: string
      originType: AttributionOriginType
      partnerId?: string | null
      sourceCode?: string | null
      campaignCode?: string | null
    },
  ): Promise<{ success: boolean; previousAttributionId: string; newAttributionId: string }> {
    const { data, error } = await asUntypedClient(supabase).rpc('correct_payment_attribution', {
      p_attribution_id: input.attributionId,
      p_actor_id: input.actorId,
      p_reason: input.reason,
      p_origin_type: input.originType,
      p_partner_id: input.partnerId ?? null,
      p_source_code: input.sourceCode ?? null,
      p_campaign_code: input.campaignCode ?? null,
    })

    if (error) {
      throw new Error(`correct_payment_attribution_failed:${formatErrorDetails(error)}`)
    }

    const row = (data ?? {}) as Record<string, unknown>
    return {
      success: row.success === true,
      previousAttributionId: String(row.previous_attribution_id ?? input.attributionId),
      newAttributionId: String(row.new_attribution_id ?? ''),
    }
  },
}
