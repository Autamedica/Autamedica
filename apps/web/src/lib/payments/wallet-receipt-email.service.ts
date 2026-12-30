/**
 * Universal patient wallet credit & reversal email receipt helpers (Ref #1428).
 *
 * - Primary enqueue path in Postgres: `trg_enqueue_patient_wallet_movement_receipt`
 *   on `public.patient_wallet_ledger` (covers EVERY `credit_grant`, `refund_credit`,
 *   and `credit_reversal` from any origin: unattended appointment, topup, admin,
 *   dispatch, mixed refund, PSP chargeback/refund reversal).
 * - Application helper below provides:
 *   1. Deterministic receipt code & patient-safe copy origin classification (zero
 *      internal/third-party IDs, never admits fault, never mentions webhooks/errors).
 *   2. Idempotent app-level enqueue fallback (safe pre-migration or on retries via
 *      `dedupe_key = wallet_receipt:<kind>:<ledgerId>`).
 *   3. Normalized delivery status lookup (`pendiente | enviado | entregado | rebotado |
 *      fallido_reintentable | fallido`) backed by `growth_os.email_jobs` + `email_events`.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import {
  normalizeEmailEventType,
  normalizeMessageId,
} from '@/lib/email/email-observability'

export type WalletReceiptMovementKind = 'credit_grant' | 'refund_credit' | 'credit_reversal'

export type WalletReceiptJobType =
  | 'patient_wallet_credit_receipt'
  | 'patient_wallet_reversal_receipt'

export type WalletReceiptOriginCode =
  | 'unattended_appointment'
  | 'wallet_topup'
  | 'unattended_dispatch'
  | 'mixed_payment_refund'
  | 'consultation_credit_migration'
  | 'external_refund_reversal'
  | 'wallet_adjustment_reversal'
  | 'admin_credit'

export type WalletReceiptDeliveryStatus =
  | 'pendiente'
  | 'enviado'
  | 'entregado'
  | 'rebotado'
  | 'fallido_reintentable'
  | 'fallido'

export interface WalletLedgerMovementReceiptInput {
  ledgerId: string
  patientId: string
  userId?: string | null
  appointmentId?: string | null
  recipientEmail: string
  recipientName?: string | null
  kind: WalletReceiptMovementKind
  amountCents: number
  balanceAfterCents: number
  currency: 'ARS' | 'BRL'
  ref: string
  metadataSource?: string | null
  occurredAt: string
  expiresAt?: string | null
}

export interface WalletReceiptJobPayload {
  job_type: WalletReceiptJobType
  recipient_email: string
  recipient_name: string | null
  user_id: string | null
  patient_id: string
  appointment_id: string | null
  wallet_ledger_id: string
  dedupe_key: string
  template_data: {
    receipt_code: string
    movement_kind: WalletReceiptMovementKind
    origin_code: WalletReceiptOriginCode
    amount_cents: number
    balance_after_cents: number
    currency: 'ARS' | 'BRL'
    occurred_at: string
    expires_at: string | null
    country: 'AR' | 'BR'
    locale: 'es' | 'pt'
    support_email: string
    action_url: string
  }
}

export const WALLET_RECEIPT_SUPPORT_EMAIL = 'soporte@autamedica.com'
export const WALLET_RECEIPT_PORTAL_URL = 'https://patients.autamedica.com/patients/payments'

/**
 * Derives an opaque, patient-traceable receipt code from the ledger UUID
 * without exposing raw internal or third-party identifiers.
 */
export function buildWalletReceiptCode(
  ledgerId: string,
  kind: WalletReceiptMovementKind,
): string {
  const prefix = kind === 'credit_reversal' ? 'AM-RV-' : 'AM-CR-'
  const compact = ledgerId.replace(/[^a-fA-F0-9]/g, '').slice(0, 8).toUpperCase() || '00000000'
  return `${prefix}${compact}`
}

export function buildWalletReceiptDedupeKey(
  ledgerId: string,
  kind: WalletReceiptMovementKind,
): string {
  return `wallet_receipt:${kind}:${ledgerId}`
}

export function resolveWalletReceiptJobType(
  kind: WalletReceiptMovementKind,
): WalletReceiptJobType {
  return kind === 'credit_reversal'
    ? 'patient_wallet_reversal_receipt'
    : 'patient_wallet_credit_receipt'
}

/**
 * Classifies a ledger movement into a patient-safe origin enum.
 * Never passes raw internal strings, provider IDs, or fault/webhook terms.
 */
export function classifyWalletReceiptOrigin(input: {
  kind: WalletReceiptMovementKind
  ref: string
  metadataSource?: string | null
}): WalletReceiptOriginCode {
  const ref = (input.ref ?? '').trim()
  const source = (input.metadataSource ?? '').trim().toLowerCase()

  if (input.kind === 'credit_reversal') {
    if (
      source === 'external_refund_reversal' ||
      source === 'mixed_payment_refund_dedup' ||
      source === 'unattended_appointment_psp_reversal' ||
      ref.startsWith('unattended_appointment_wallet_reversal:') ||
      ref.startsWith('unattended_dispatch_wallet_reversal:') ||
      ref.startsWith('wallet_reservation_ext_dedup:')
    ) {
      return 'external_refund_reversal'
    }
    return 'wallet_adjustment_reversal'
  }

  if (ref.startsWith('wallet_topup:') || source === 'mercadopago_topup') {
    return 'wallet_topup'
  }
  if (
    ref.startsWith('unattended_appointment_') ||
    source === 'unattended_appointment_credit' ||
    source === 'unattended_appointment_wallet_leg'
  ) {
    return 'unattended_appointment'
  }
  if (ref.startsWith('unattended_dispatch_')) {
    return 'unattended_dispatch'
  }
  if (ref.startsWith('wallet_reservation_refund:') || source === 'mixed_payment_refund') {
    return 'mixed_payment_refund'
  }
  if (ref.startsWith('consultation_credit_convert:') || source === 'consultation_credit_migration') {
    return 'consultation_credit_migration'
  }
  return 'admin_credit'
}

export function buildWalletReceiptEmailJobPayload(
  input: WalletLedgerMovementReceiptInput,
): WalletReceiptJobPayload {
  const country: 'AR' | 'BR' = input.currency === 'BRL' ? 'BR' : 'AR'
  const locale: 'es' | 'pt' = input.currency === 'BRL' ? 'pt' : 'es'

  return {
    job_type: resolveWalletReceiptJobType(input.kind),
    recipient_email: input.recipientEmail.trim().toLowerCase(),
    recipient_name: input.recipientName?.trim() || null,
    user_id: input.userId ?? null,
    patient_id: input.patientId,
    appointment_id: input.appointmentId ?? null,
    wallet_ledger_id: input.ledgerId,
    dedupe_key: buildWalletReceiptDedupeKey(input.ledgerId, input.kind),
    template_data: {
      receipt_code: buildWalletReceiptCode(input.ledgerId, input.kind),
      movement_kind: input.kind,
      origin_code: classifyWalletReceiptOrigin({
        kind: input.kind,
        ref: input.ref,
        metadataSource: input.metadataSource,
      }),
      amount_cents: Math.trunc(input.amountCents),
      balance_after_cents: Math.trunc(input.balanceAfterCents),
      currency: input.currency,
      occurred_at: input.occurredAt,
      expires_at: input.expiresAt ?? null,
      country,
      locale,
      support_email: WALLET_RECEIPT_SUPPORT_EMAIL,
      action_url: WALLET_RECEIPT_PORTAL_URL,
    },
  }
}

/**
 * Resolves patient-facing delivery status from a `growth_os.email_jobs` row
 * and any correlated webhook events (`growth_os.email_events`).
 */
export function resolveWalletReceiptDeliveryStatus(input: {
  jobStatus: string
  attempts?: number | null
  maxAttempts?: number | null
  lastError?: string | null
  providerEventTypes?: readonly string[]
}): {
  status: WalletReceiptDeliveryStatus
  retryable: boolean
} {
  const normalizedEvents = (input.providerEventTypes ?? []).map((evt) =>
    normalizeEmailEventType(evt),
  )

  if (normalizedEvents.includes('hard_bounce') || normalizedEvents.includes('complained')) {
    return { status: 'rebotado', retryable: false }
  }
  if (normalizedEvents.includes('delivered') || normalizedEvents.includes('opened') || normalizedEvents.includes('clicked')) {
    return { status: 'entregado', retryable: false }
  }
  if (normalizedEvents.includes('soft_bounce')) {
    return { status: 'rebotado', retryable: true }
  }

  const attempts = Number(input.attempts ?? 0)
  const maxAttempts = Math.max(1, Number(input.maxAttempts ?? 3))

  if (input.jobStatus === 'sent') {
    if (input.lastError?.includes('hard_bounce') || input.lastError?.includes('complained')) {
      return { status: 'rebotado', retryable: false }
    }
    return { status: 'enviado', retryable: false }
  }

  if (input.jobStatus === 'failed') {
    const permanentSuppression = Boolean(input.lastError?.startsWith('suppressed_'))
    return {
      status: permanentSuppression ? 'rebotado' : 'fallido',
      retryable: !permanentSuppression,
    }
  }

  if (input.jobStatus === 'pending' && attempts > 0 && attempts < maxAttempts) {
    return { status: 'fallido_reintentable', retryable: true }
  }

  return { status: 'pendiente', retryable: false }
}

/**
 * Idempotent app-level enqueue helper (used as fallback when DB trigger is not
 * yet applied or when explicitly verifying receipt creation). Degrades safely
 * if the migration's `wallet_ledger_id` column or constraint is not yet applied.
 */
export async function enqueueWalletMovementReceiptIdempotent(
  admin: SupabaseClient,
  input: WalletLedgerMovementReceiptInput,
): Promise<{
  enqueued: boolean
  alreadyExists: boolean
  dedupeKey: string
  schemaDegraded?: boolean
}> {
  const payload = buildWalletReceiptEmailJobPayload(input)
  const growth = (admin as unknown as {
    schema: (name: string) => {
      from: (table: string) => {
        insert: (row: Record<string, unknown>) => Promise<{ error: { code?: string; message?: string } | null }>
      }
    }
  }).schema('growth_os')

  const { error } = await growth.from('email_jobs').insert(payload as unknown as Record<string, unknown>)

  if (!error) {
    return { enqueued: true, alreadyExists: false, dedupeKey: payload.dedupe_key }
  }

  if (error.code === '23505') {
    return { enqueued: false, alreadyExists: true, dedupeKey: payload.dedupe_key }
  }

  // Graceful degradation pre-migration (column wallet_ledger_id or new job_type CHECK missing)
  const msg = (error.message ?? '').toLowerCase()
  if (
    error.code === '42703' ||
    error.code === '23514' ||
    msg.includes('wallet_ledger_id') ||
    msg.includes('email_jobs_job_type_check')
  ) {
    logger.warn('[wallet-receipt-email] Migration 20261230170000 not yet applied; skipping app-level receipt enqueue', {
      ledgerId: input.ledgerId,
      code: error.code,
    })
    return {
      enqueued: false,
      alreadyExists: false,
      dedupeKey: payload.dedupe_key,
      schemaDegraded: true,
    }
  }

  throw new Error(`wallet_receipt_enqueue_failed:${error.message ?? 'unknown'}`)
}

export interface WalletReceiptDeliverySummary {
  ledgerId: string
  jobId: string | null
  jobType: WalletReceiptJobType | null
  status: WalletReceiptDeliveryStatus | 'sin_comprobante'
  retryable: boolean
  provider: string | null
  sentAt: string | null
  attempts: number
}

export async function getWalletReceiptDeliveryByLedgerId(
  admin: SupabaseClient,
  ledgerId: string,
  kind: WalletReceiptMovementKind = 'credit_grant',
): Promise<WalletReceiptDeliverySummary> {
  const dedupeKey = buildWalletReceiptDedupeKey(ledgerId, kind)
  const growth = (admin as unknown as {
    schema: (name: string) => {
      from: (table: string) => {
        select: (cols: string) => {
          eq: (col: string, val: string) => {
            maybeSingle?: () => Promise<{ data: Record<string, unknown> | null; error: { code?: string; message?: string } | null }>
            limit?: (n: number) => Promise<{ data: Array<Record<string, unknown>> | null; error: { code?: string; message?: string } | null }>
          }
        }
      }
    }
  }).schema('growth_os')

  const jobRes = await growth
    .from('email_jobs')
    .select('id, job_type, status, provider, provider_message_id, sent_at, attempts, max_attempts, last_error')
    .eq('dedupe_key', dedupeKey)
    .maybeSingle?.()

  if (jobRes?.error || !jobRes?.data) {
    return {
      ledgerId,
      jobId: null,
      jobType: null,
      status: 'sin_comprobante',
      retryable: false,
      provider: null,
      sentAt: null,
      attempts: 0,
    }
  }

  const job = jobRes.data
  const messageId = normalizeMessageId(typeof job.provider_message_id === 'string' ? job.provider_message_id : null)
  let providerEventTypes: string[] = []

  if (messageId) {
    const eventsRes = await growth
      .from('email_events')
      .select('event_type')
      .eq('message_id', messageId)
      .limit?.(20)
    if (!eventsRes?.error && Array.isArray(eventsRes?.data)) {
      providerEventTypes = eventsRes.data
        .map((row) => (typeof row.event_type === 'string' ? row.event_type : ''))
        .filter(Boolean)
    }
  }

  const delivery = resolveWalletReceiptDeliveryStatus({
    jobStatus: String(job.status ?? 'pending'),
    attempts: typeof job.attempts === 'number' ? job.attempts : 0,
    maxAttempts: typeof job.max_attempts === 'number' ? job.max_attempts : 3,
    lastError: typeof job.last_error === 'string' ? job.last_error : null,
    providerEventTypes,
  })

  return {
    ledgerId,
    jobId: typeof job.id === 'string' ? job.id : null,
    jobType: (job.job_type as WalletReceiptJobType | null) ?? null,
    status: delivery.status,
    retryable: delivery.retryable,
    provider: typeof job.provider === 'string' ? job.provider : null,
    sentAt: typeof job.sent_at === 'string' ? job.sent_at : null,
    attempts: typeof job.attempts === 'number' ? job.attempts : 0,
  }
}
