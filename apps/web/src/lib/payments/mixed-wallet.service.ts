import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import type { BillingCurrency } from '@/lib/payments/billing-currency'
import type { MixedPaymentMode } from '@/lib/payments/mixed-wallet-quote'

export type MixedPaymentDomain = 'appointment' | 'pharmacy_dispatch'

export type WalletReservationStatus =
  | 'reserved'
  | 'committed'
  | 'released'
  | 'expired'
  | 'refunded'

export interface MixedWalletQuote {
  ok: boolean
  error?: string
  mode: MixedPaymentMode
  currency: BillingCurrency
  totalAmountCents: number
  walletAvailableCents: number
  walletLockedCents: number
  walletAppliedCents: number
  externalAmountCents: number
  remainingWalletCents: number
  reservationId: string | null
  reservationStatus: WalletReservationStatus | null
  schemaAvailable: boolean
}

export interface MixedWalletReservationResult {
  ok: boolean
  error?: string
  mode: MixedPaymentMode
  idempotent: boolean
  reservationId: string | null
  reservationStatus: WalletReservationStatus | null
  currency: BillingCurrency
  totalAmountCents: number
  walletAppliedCents: number
  externalAmountCents: number
  availableCreditCents: number
  lockedCreditCents: number
  expiresAt: string | null
  schemaAvailable: boolean
}

export interface MixedWalletCommitResult {
  committed: boolean
  idempotent: boolean
  code?: string
  reservationId: string | null
  ledgerId: string | null
  walletAmountCents: number
  availableCreditCents: number
  lockedCreditCents: number
}

export interface MixedWalletReleaseResult {
  released: boolean
  idempotent: boolean
  code?: string
  reservationId: string | null
  restoredCents: number
  availableCreditCents: number
  lockedCreditCents: number
}

export interface MixedWalletRefundResult {
  refunded: boolean
  idempotent: boolean
  code?: string
  reservationId: string | null
  ledgerId: string | null
  restoredCents: number
  availableCreditCents: number
}

export interface FullWalletDispatchPayResult {
  success: boolean
  message: string
  dispatchPaymentId: string | null
  ledgerId: string | null
  amountCents: number
  newAvailableCreditCents: number | null
  schemaAvailable: boolean
}

type RpcClient = {
  rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>
}

function isMissingMixedWalletSchemaError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const rec = error as { code?: unknown; message?: unknown }
  const code = typeof rec.code === 'string' ? rec.code : ''
  const msg = typeof rec.message === 'string' ? rec.message.toLowerCase() : ''
  return (
    code === '42883' ||
    code === '42P01' ||
    code === 'PGRST202' ||
    code === 'PGRST205' ||
    (msg.includes('could not find the function') && msg.includes('patient_wallet'))
  )
}

function asMode(raw: unknown): MixedPaymentMode {
  if (raw === 'wallet_full' || raw === 'mixed' || raw === 'external_only') return raw
  return 'external_only'
}

function asReservationStatus(raw: unknown): WalletReservationStatus | null {
  if (
    raw === 'reserved' ||
    raw === 'committed' ||
    raw === 'released' ||
    raw === 'expired' ||
    raw === 'refunded'
  ) {
    return raw
  }
  return null
}

function fallbackExternalQuote(
  totalAmountCents: number,
  currency: BillingCurrency,
): MixedWalletQuote {
  return {
    ok: true,
    mode: 'external_only',
    currency,
    totalAmountCents,
    walletAvailableCents: 0,
    walletLockedCents: 0,
    walletAppliedCents: 0,
    externalAmountCents: totalAmountCents,
    remainingWalletCents: 0,
    reservationId: null,
    reservationStatus: null,
    schemaAvailable: false,
  }
}

function fallbackExternalReservation(
  totalAmountCents: number,
  currency: BillingCurrency,
): MixedWalletReservationResult {
  return {
    ok: true,
    mode: 'external_only',
    idempotent: false,
    reservationId: null,
    reservationStatus: null,
    currency,
    totalAmountCents,
    walletAppliedCents: 0,
    externalAmountCents: totalAmountCents,
    availableCreditCents: 0,
    lockedCreditCents: 0,
    expiresAt: null,
    schemaAvailable: false,
  }
}

export const mixedWalletService = {
  async quotePayment(
    admin: SupabaseClient,
    input: {
      patientId: string | null | undefined
      totalAmountCents: number
      currency: BillingCurrency
      paymentDomain?: MixedPaymentDomain
      targetId?: string
    },
  ): Promise<MixedWalletQuote> {
    if (!input.patientId) {
      return {
        ...fallbackExternalQuote(input.totalAmountCents, input.currency),
        schemaAvailable: true,
      }
    }

    const { data, error } = await (admin as unknown as RpcClient).rpc(
      'quote_patient_mixed_payment',
      {
        p_patient_id: input.patientId,
        p_total_amount_cents: input.totalAmountCents,
        p_currency: input.currency,
        p_payment_domain: input.paymentDomain ?? null,
        p_target_id: input.targetId ?? null,
      },
    )

    if (error) {
      if (isMissingMixedWalletSchemaError(error)) {
        return fallbackExternalQuote(input.totalAmountCents, input.currency)
      }
      throw error
    }

    if (!data || typeof data !== 'object' || !('ok' in data)) {
      return fallbackExternalQuote(input.totalAmountCents, input.currency)
    }

    const row = data as Record<string, unknown>
    if (row.ok === false) {
      return {
        ok: false,
        error: typeof row.error === 'string' ? row.error : 'mixed_wallet_quote_failed',
        mode: 'external_only',
        currency: input.currency,
        totalAmountCents: input.totalAmountCents,
        walletAvailableCents: 0,
        walletLockedCents: 0,
        walletAppliedCents: 0,
        externalAmountCents: input.totalAmountCents,
        remainingWalletCents: 0,
        reservationId: null,
        reservationStatus: null,
        schemaAvailable: true,
      }
    }

    return {
      ok: true,
      mode: asMode(row.mode),
      currency: input.currency,
      totalAmountCents: Number(row.total_amount_cents ?? input.totalAmountCents),
      walletAvailableCents: Number(row.wallet_available_cents ?? 0),
      walletLockedCents: Number(row.wallet_locked_cents ?? 0),
      walletAppliedCents: Number(row.wallet_applied_cents ?? 0),
      externalAmountCents: Number(row.external_amount_cents ?? input.totalAmountCents),
      remainingWalletCents: Number(row.remaining_wallet_cents ?? 0),
      reservationId: typeof row.reservation_id === 'string' ? row.reservation_id : null,
      reservationStatus: asReservationStatus(row.reservation_status),
      schemaAvailable: true,
    }
  },

  async reserveForPayment(
    admin: SupabaseClient,
    input: {
      patientId: string | null | undefined
      paymentDomain: MixedPaymentDomain
      targetId: string
      totalAmountCents: number
      currency: BillingCurrency
      idempotencyKey?: string
      ttlMinutes?: number
    },
  ): Promise<MixedWalletReservationResult> {
    if (!input.patientId) {
      return {
        ...fallbackExternalReservation(input.totalAmountCents, input.currency),
        schemaAvailable: true,
      }
    }

    const { data, error } = await (admin as unknown as RpcClient).rpc(
      'reserve_patient_wallet_for_payment',
      {
        p_patient_id: input.patientId,
        p_payment_domain: input.paymentDomain,
        p_target_id: input.targetId,
        p_total_amount_cents: input.totalAmountCents,
        p_currency: input.currency,
        p_idempotency_key: input.idempotencyKey ?? null,
        p_ttl_minutes: input.ttlMinutes ?? 30,
      },
    )

    if (error) {
      if (isMissingMixedWalletSchemaError(error)) {
        return fallbackExternalReservation(input.totalAmountCents, input.currency)
      }
      const msg = error instanceof Error ? error.message : String((error as { message?: unknown })?.message ?? '')
      if (msg.includes('billing_currency_conflict')) {
        throw new Error('billing_currency_conflict')
      }
      throw error
    }

    if (!data || typeof data !== 'object' || !('ok' in data)) {
      return fallbackExternalReservation(input.totalAmountCents, input.currency)
    }

    const row = data as Record<string, unknown>
    return {
      ok: row.ok === true,
      error: typeof row.error === 'string' ? row.error : undefined,
      mode: asMode(row.mode),
      idempotent: row.idempotent === true,
      reservationId: typeof row.reservation_id === 'string' ? row.reservation_id : null,
      reservationStatus: asReservationStatus(row.reservation_status),
      currency: input.currency,
      totalAmountCents: Number(row.total_amount_cents ?? input.totalAmountCents),
      walletAppliedCents: Number(row.wallet_applied_cents ?? 0),
      externalAmountCents: Number(row.external_amount_cents ?? input.totalAmountCents),
      availableCreditCents: Number(row.available_credit_cents ?? 0),
      lockedCreditCents: Number(row.locked_credit_cents ?? 0),
      expiresAt: typeof row.expires_at === 'string' ? row.expires_at : null,
      schemaAvailable: true,
    }
  },

  async commitReservation(
    admin: SupabaseClient,
    input: {
      reservationId: string
      providerPaymentId?: string | null
      appointmentPaymentId?: string | null
      dispatchPaymentId?: string | null
      reason?: string
    },
  ): Promise<MixedWalletCommitResult> {
    const { data, error } = await (admin as unknown as RpcClient).rpc(
      'commit_patient_wallet_reservation',
      {
        p_reservation_id: input.reservationId,
        p_provider_payment_id: input.providerPaymentId ?? null,
        p_appointment_payment_id: input.appointmentPaymentId ?? null,
        p_dispatch_payment_id: input.dispatchPaymentId ?? null,
        p_reason: input.reason ?? null,
      },
    )

    if (error) {
      if (isMissingMixedWalletSchemaError(error)) {
        return {
          committed: false,
          idempotent: false,
          code: 'SCHEMA_UNAVAILABLE',
          reservationId: input.reservationId,
          ledgerId: null,
          walletAmountCents: 0,
          availableCreditCents: 0,
          lockedCreditCents: 0,
        }
      }
      throw error
    }

    const row = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>
    return {
      committed: row.committed === true,
      idempotent: row.idempotent === true,
      code: typeof row.code === 'string' ? row.code : undefined,
      reservationId: typeof row.reservation_id === 'string' ? row.reservation_id : input.reservationId,
      ledgerId: typeof row.ledger_id === 'string' ? row.ledger_id : null,
      walletAmountCents: Number(row.wallet_amount_cents ?? 0),
      availableCreditCents: Number(row.available_credit_cents ?? 0),
      lockedCreditCents: Number(row.locked_credit_cents ?? 0),
    }
  },

  async releaseReservation(
    admin: SupabaseClient,
    reservationId: string,
    reason = 'external_payment_failed',
  ): Promise<MixedWalletReleaseResult> {
    const { data, error } = await (admin as unknown as RpcClient).rpc(
      'release_patient_wallet_reservation',
      {
        p_reservation_id: reservationId,
        p_reason: reason,
      },
    )

    if (error) {
      if (isMissingMixedWalletSchemaError(error)) {
        return {
          released: false,
          idempotent: false,
          code: 'SCHEMA_UNAVAILABLE',
          reservationId,
          restoredCents: 0,
          availableCreditCents: 0,
          lockedCreditCents: 0,
        }
      }
      logger.error('[mixed-wallet] releaseReservation failed', { reservationId, reason, error })
      throw error
    }

    const row = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>
    return {
      released: row.released === true,
      idempotent: row.idempotent === true,
      code: typeof row.code === 'string' ? row.code : undefined,
      reservationId: typeof row.reservation_id === 'string' ? row.reservation_id : reservationId,
      restoredCents: Number(row.restored_cents ?? 0),
      availableCreditCents: Number(row.available_credit_cents ?? 0),
      lockedCreditCents: Number(row.locked_credit_cents ?? 0),
    }
  },

  async refundReservation(
    admin: SupabaseClient,
    input: {
      reservationId: string
      reason: string
      providerPaymentId?: string | null
    },
  ): Promise<MixedWalletRefundResult> {
    const { data, error } = await (admin as unknown as RpcClient).rpc(
      'refund_patient_wallet_reservation',
      {
        p_reservation_id: input.reservationId,
        p_reason: input.reason,
        p_provider_payment_id: input.providerPaymentId ?? null,
      },
    )

    if (error) {
      if (isMissingMixedWalletSchemaError(error)) {
        return {
          refunded: false,
          idempotent: false,
          code: 'SCHEMA_UNAVAILABLE',
          reservationId: input.reservationId,
          ledgerId: null,
          restoredCents: 0,
          availableCreditCents: 0,
        }
      }
      throw error
    }

    const row = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>
    return {
      refunded: row.refunded === true,
      idempotent: row.idempotent === true,
      code: typeof row.code === 'string' ? row.code : undefined,
      reservationId: typeof row.reservation_id === 'string' ? row.reservation_id : input.reservationId,
      ledgerId: typeof row.ledger_id === 'string' ? row.ledger_id : null,
      restoredCents: Number(row.restored_cents ?? 0),
      availableCreditCents: Number(row.available_credit_cents ?? 0),
    }
  },

  async payDispatchWithWallet(
    admin: SupabaseClient,
    input: {
      dispatchRequestId: string
      patientId: string
      idempotencyKey?: string
    },
  ): Promise<FullWalletDispatchPayResult> {
    const { data, error } = await (admin as unknown as RpcClient).rpc(
      'pay_pharmacy_dispatch_with_patient_wallet',
      {
        p_dispatch_request_id: input.dispatchRequestId,
        p_patient_id: input.patientId,
        p_idempotency_key: input.idempotencyKey ?? `patient_wallet_dispatch_payment:${input.dispatchRequestId}`,
      },
    )

    if (error) {
      if (isMissingMixedWalletSchemaError(error)) {
        return {
          success: false,
          message: 'mixed_wallet_schema_unavailable',
          dispatchPaymentId: null,
          ledgerId: null,
          amountCents: 0,
          newAvailableCreditCents: null,
          schemaAvailable: false,
        }
      }
      throw error
    }

    const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null
    if (!row || typeof row !== 'object') {
      return {
        success: false,
        message: 'patient_wallet_dispatch_payment_failed',
        dispatchPaymentId: null,
        ledgerId: null,
        amountCents: 0,
        newAvailableCreditCents: null,
        schemaAvailable: false,
      }
    }

    return {
      success: row.success === true,
      message: typeof row.message === 'string' ? row.message : 'unknown',
      dispatchPaymentId: typeof row.dispatch_payment_id === 'string' ? row.dispatch_payment_id : null,
      ledgerId: typeof row.ledger_id === 'string' ? row.ledger_id : null,
      amountCents: Number(row.amount_cents ?? 0),
      newAvailableCreditCents:
        row.new_available_credit_cents != null ? Number(row.new_available_credit_cents) : null,
      schemaAvailable: true,
    }
  },
}
