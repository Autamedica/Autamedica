import type { SupabaseClient } from '@supabase/supabase-js'
import {
  reconcilePharmacyProviderPayment,
  resolvePharmacyPaymentDispatchId,
  type VerifiedPharmacyProviderPayment,
} from '@/lib/pharmacy/payments/referral-finance'
import {
  reconcileWalletTopupPayment,
  type VerifiedWalletTopupProviderPayment,
} from '@/lib/payments/wallet-topup-reconciliation'
import { appointmentPaymentsService } from '@/lib/payments/services/appointment-payments.service'

/**
 * Reconciliation of Argentina (MLA / ARS) payment evidence inside the patient
 * portal. The evidence MUST come from Mercado Pago MLA through the HMAC broker
 * hosted at empresa.autamedica.com; this module never reads Mercado Pago
 * credentials and never trusts a raw webhook payload.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const PAYMENT_ID = /^\d{1,20}$/

export interface VerifiedAppointmentProviderPayment {
  id: string | number
  status: string
  status_detail?: string | null
  transaction_amount: number
  transaction_amount_refunded?: number | null
  fee_details?: Array<{ amount?: number | null; type?: string | null }> | null
  currency_id: string
  external_reference?: string | null
  date_approved?: string | null
  metadata?: Record<string, unknown> | null
}

export type VerifiedArgentinaPayment =
  | VerifiedPharmacyProviderPayment
  | VerifiedWalletTopupProviderPayment
  | VerifiedAppointmentProviderPayment

export type ArgentinaPaymentDomain = 'wallet_topup' | 'appointment' | 'pharmacy_dispatch'

export type ArgentinaPaymentClassification =
  | { ok: true; domain: 'wallet_topup'; payment: VerifiedWalletTopupProviderPayment }
  | { ok: true; domain: 'appointment'; payment: VerifiedAppointmentProviderPayment; appointmentId: string }
  | { ok: true; domain: 'pharmacy_dispatch'; payment: VerifiedPharmacyProviderPayment; dispatchId: string }
  | { ok: false; reason: string }

export type ClassifiedArgentinaPayment = Extract<ArgentinaPaymentClassification, { ok: true }>

export interface ArgentinaReconciliationResult {
  handled: boolean
  credited?: boolean
  reason?: string
}

export const ARGENTINA_RECONCILIATION_FAILURE_CODE: Record<ArgentinaPaymentDomain, string> = {
  wallet_topup: 'argentina_wallet_topup_reconciliation_failed',
  appointment: 'argentina_appointment_reconciliation_failed',
  pharmacy_dispatch: 'argentina_pharmacy_payment_reconciliation_failed',
}

/**
 * Validates ARS evidence and resolves its business domain with the same
 * reference/metadata rules used by verified-argentina-payment.
 */
export function classifyVerifiedArgentinaPayment(
  payment: VerifiedArgentinaPayment | null | undefined,
): ArgentinaPaymentClassification {
  if (!payment || !PAYMENT_ID.test(String(payment.id)) || payment.currency_id !== 'ARS') {
    return { ok: false, reason: 'argentina_pharmacy_payment_evidence_invalid' }
  }

  const isWalletTopup =
    payment.metadata?.type === 'wallet_topup' ||
    payment.metadata?.payment_type === 'wallet_topup'

  if (isWalletTopup) {
    const patientId = typeof payment.metadata?.patient_id === 'string'
      ? payment.metadata.patient_id.trim()
      : ''
    const referenceMatch = /^wallet_topup:([0-9a-f-]{36})$/i.exec(payment.external_reference ?? '')
    const amountCents = Number.isFinite(payment.transaction_amount)
      ? Math.round(payment.transaction_amount * 100)
      : 0
    const metadataAmountCents = Number(payment.metadata?.amount_cents)
    if (
      !UUID.test(patientId) ||
      referenceMatch?.[1]?.toLowerCase() !== patientId.toLowerCase() ||
      !Number.isSafeInteger(amountCents) ||
      amountCents <= 0 ||
      !Number.isSafeInteger(metadataAmountCents) ||
      metadataAmountCents !== amountCents
    ) {
      return { ok: false, reason: 'argentina_wallet_topup_payment_evidence_invalid' }
    }
    return { ok: true, domain: 'wallet_topup', payment: payment as VerifiedWalletTopupProviderPayment }
  }

  const isAppointmentPayment =
    payment.metadata?.payment_type === 'appointment' ||
    (typeof payment.external_reference === 'string' && payment.external_reference.startsWith('apt:'))

  if (isAppointmentPayment) {
    const appointmentId = typeof payment.metadata?.appointment_id === 'string'
      ? payment.metadata.appointment_id.trim()
      : ''
    const referenceMatch = /^apt:([0-9a-f-]{36})$/i.exec(payment.external_reference ?? '')
    if (
      !UUID.test(appointmentId) ||
      referenceMatch?.[1]?.toLowerCase() !== appointmentId.toLowerCase()
    ) {
      return { ok: false, reason: 'argentina_appointment_payment_evidence_invalid' }
    }
    return {
      ok: true,
      domain: 'appointment',
      payment: payment as VerifiedAppointmentProviderPayment,
      appointmentId,
    }
  }

  const dispatchId = resolvePharmacyPaymentDispatchId(payment as VerifiedPharmacyProviderPayment)
  if (!dispatchId) return { ok: false, reason: 'argentina_pharmacy_payment_evidence_invalid' }

  return {
    ok: true,
    domain: 'pharmacy_dispatch',
    dispatchId,
    payment: {
      ...(payment as VerifiedPharmacyProviderPayment),
      external_reference: `pharm:${dispatchId}`,
      metadata: {
        ...(payment.metadata ?? {}),
        payment_type: 'pharmacy_consultation',
        dispatch_id: dispatchId,
      },
    },
  }
}

/**
 * Applies classified MLA evidence with the existing amount/currency/reference
 * and idempotency rules of each domain. Transient database failures throw.
 */
export async function reconcileClassifiedArgentinaPayment(
  admin: SupabaseClient,
  classified: ClassifiedArgentinaPayment,
): Promise<ArgentinaReconciliationResult> {
  if (classified.domain === 'wallet_topup') {
    const result = await reconcileWalletTopupPayment(admin, classified.payment, {
      expectedCurrency: 'ARS',
      requireExternalReference: true,
      requireMetadataAmount: true,
    })
    return {
      handled: result.handled,
      credited: result.credited,
      ...(result.reason ? { reason: result.reason } : {}),
    }
  }

  if (classified.domain === 'appointment') {
    const payment = classified.payment
    const result = await appointmentPaymentsService.reconcileVerifiedAppointmentPayment(
      admin as unknown as Parameters<typeof appointmentPaymentsService.reconcileVerifiedAppointmentPayment>[0],
      {
        id: payment.id,
        status: payment.status,
        status_detail: payment.status_detail ?? null,
        transaction_amount: payment.transaction_amount,
        transaction_amount_refunded: payment.transaction_amount_refunded ?? null,
        fee_details: payment.fee_details ?? null,
        currency_id: payment.currency_id,
        external_reference: payment.external_reference ?? null,
        date_approved: payment.date_approved ?? null,
        metadata: payment.metadata ?? null,
      },
      { expectedCurrency: 'ARS' },
    )
    return { handled: result.handled, ...(result.reason ? { reason: result.reason } : {}) }
  }

  const result = await reconcilePharmacyProviderPayment(admin, classified.payment)
  return { handled: result.handled, ...(result.reason ? { reason: result.reason } : {}) }
}

const PERMANENT_RECONCILIATION_ERROR_PREFIXES = [
  'payment_amount_mismatch',
  'payment_currency_mismatch',
  'payment_appointment_party_mismatch',
  'provider_payment_id_conflict',
] as const

/**
 * Evidence-level conflicts raised by the appointment reconciliation (amount,
 * currency, parties or provider payment id) can never succeed on retry.
 */
export function isPermanentArgentinaReconciliationError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : ''
  return PERMANENT_RECONCILIATION_ERROR_PREFIXES.some((prefix) => message.startsWith(prefix))
}
