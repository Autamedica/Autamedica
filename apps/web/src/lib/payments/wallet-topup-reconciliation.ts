import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import { resolveBillingCurrency, type BillingCurrency } from '@/lib/payments/billing-currency'
import { majorUnitToCents } from '@/lib/payments/money'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const PAYMENT_ID = /^\d{1,20}$/

export interface VerifiedWalletTopupProviderPayment {
  id: number | string
  status: string
  status_detail?: string | null
  transaction_amount: number
  currency_id: string
  external_reference?: string | null
  date_approved?: string | null
  metadata?: Record<string, unknown> | null
}

export interface WalletTopupReconciliationOptions {
  expectedCurrency: BillingCurrency
  requireExternalReference?: boolean
  requireMetadataAmount?: boolean
  allowLegacyPixReference?: boolean
}

export interface WalletTopupReconciliationResult {
  handled: boolean
  credited: boolean
  reason?: string
}

interface PatientCurrencyRow {
  id: string
  cpf: string | null
  dni: string | null
  care_country: string | null
}

interface StoredWalletRow {
  currency: string | null
}

function isWalletTopupMetadata(metadata: Record<string, unknown> | null | undefined): boolean {
  return metadata?.type === 'wallet_topup' || metadata?.payment_type === 'wallet_topup'
}

function isApprovedWalletPayment(payment: VerifiedWalletTopupProviderPayment): boolean {
  if (payment.status === 'approved') return true
  if ((payment.status === 'pending' || payment.status === 'in_process') && Boolean(payment.date_approved)) {
    return true
  }
  return false
}

/**
 * Validates provider evidence for a wallet topup payment and grants credit idempotently
 * only when the payment currency strictly matches both the market handler boundary
 * (`ARS` via company MLA broker, `BRL` via web MLB webhook) and the patient's authoritative
 * wallet denomination.
 */
export async function reconcileWalletTopupPayment(
  supabase: SupabaseClient,
  payment: VerifiedWalletTopupProviderPayment,
  options: WalletTopupReconciliationOptions,
): Promise<WalletTopupReconciliationResult> {
  const paymentId = String(payment.id ?? '').trim()
  if (!PAYMENT_ID.test(paymentId)) {
    return { handled: false, credited: false, reason: 'invalid_payment_id' }
  }

  if (!isWalletTopupMetadata(payment.metadata)) {
    return { handled: false, credited: false, reason: 'not_wallet_topup' }
  }

  const paymentCurrency = String(payment.currency_id ?? '').trim().toUpperCase()
  if (paymentCurrency !== options.expectedCurrency) {
    logger.warn('[wallet-topup-reconciliation] Payment currency does not match market handler', {
      paymentId,
      paymentCurrency,
      expectedCurrency: options.expectedCurrency,
    })
    return { handled: false, credited: false, reason: 'payment_currency_mismatch' }
  }

  const patientId = typeof payment.metadata?.patient_id === 'string'
    ? payment.metadata.patient_id.trim()
    : ''
  if (!UUID.test(patientId)) {
    return { handled: false, credited: false, reason: 'invalid_patient_id' }
  }

  const externalReference = typeof payment.external_reference === 'string'
    ? payment.external_reference.trim()
    : ''
  const canonicalReference = `wallet_topup:${patientId}`
  const legacyPixReference = `topup:${patientId}`
  if (options.requireExternalReference) {
    if (externalReference !== canonicalReference) {
      return { handled: false, credited: false, reason: 'external_reference_mismatch' }
    }
  } else if (externalReference) {
    const referenceMatches = externalReference === canonicalReference
      || (Boolean(options.allowLegacyPixReference) && externalReference === legacyPixReference)
    if (!referenceMatches) {
      return { handled: false, credited: false, reason: 'external_reference_mismatch' }
    }
  }

  const amountCents = Number.isFinite(payment.transaction_amount)
    ? majorUnitToCents(payment.transaction_amount)
    : 0
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
    return { handled: false, credited: false, reason: 'invalid_payment_amount' }
  }

  const rawMetadataAmount = payment.metadata?.amount_cents
  if (rawMetadataAmount != null) {
    const metadataAmountCents = Number(rawMetadataAmount)
    if (!Number.isSafeInteger(metadataAmountCents) || metadataAmountCents !== amountCents) {
      return { handled: false, credited: false, reason: 'metadata_amount_mismatch' }
    }
  } else if (options.requireMetadataAmount) {
    return { handled: false, credited: false, reason: 'metadata_amount_missing' }
  }

  const rawMetadataCurrency = payment.metadata?.currency
  if (rawMetadataCurrency != null) {
    if (String(rawMetadataCurrency).trim().toUpperCase() !== options.expectedCurrency) {
      return { handled: false, credited: false, reason: 'metadata_currency_mismatch' }
    }
  }

  if (!isApprovedWalletPayment(payment)) {
    return { handled: true, credited: false, reason: 'payment_not_approved' }
  }

  const [
    { data: patient, error: patientError },
    { data: storedWallet, error: walletError },
  ] = await Promise.all([
    supabase
      .from('patients')
      .select('id, cpf, dni, care_country')
      .eq('id', patientId)
      .maybeSingle<PatientCurrencyRow>(),
    supabase
      .from('patient_wallets' as never)
      .select('currency')
      .eq('patient_id', patientId)
      .maybeSingle<StoredWalletRow>(),
  ])

  if (patientError) {
    logger.error('[wallet-topup-reconciliation] Patient currency lookup failed', {
      paymentId,
      patientId,
      error: patientError,
    })
    throw patientError
  }
  if (walletError) {
    logger.error('[wallet-topup-reconciliation] Wallet currency lookup failed', {
      paymentId,
      patientId,
      error: walletError,
    })
    throw walletError
  }

  const resolved = resolveBillingCurrency({
    patientCpf: patient?.cpf,
    patientDni: patient?.dni,
    patientCareCountry: patient?.care_country,
    walletCurrency: storedWallet?.currency,
  })

  if (!resolved.ok || !('currency' in resolved) || resolved.currency !== options.expectedCurrency) {
    logger.error('[wallet-topup-reconciliation] Wallet currency mismatch — credit withheld', {
      paymentId,
      patientId,
      expectedCurrency: options.expectedCurrency,
      resolved,
    })
    return { handled: false, credited: false, reason: 'wallet_currency_mismatch' }
  }

  const reason = options.expectedCurrency === 'BRL'
    ? `Adição de saldo via Mercado Pago MLB (Pago ID: ${paymentId})`
    : `Carga de Saldo vía Mercado Pago MLA (Pago ID: ${paymentId})`
  const idempotencyKey = `wallet_topup:${paymentId}`

  const { data, error } = await supabase.rpc('grant_patient_wallet_credit' as never, {
    p_patient_id: patientId,
    p_amount_cents: amountCents,
    p_reason: reason,
    p_idempotency_key: idempotencyKey,
  } as never)

  if (error) {
    logger.error('[wallet-topup-reconciliation] grant_patient_wallet_credit failed', {
      paymentId,
      patientId,
      amountCents,
      currency: options.expectedCurrency,
      error,
    })
    throw error
  }

  const creditRow = Array.isArray(data) ? data[0] : data
  if (
    creditRow
    && typeof creditRow === 'object'
    && 'success' in creditRow
    && (creditRow as { success?: unknown }).success === false
  ) {
    throw new Error('wallet_credit_not_confirmed')
  }

  logger.info('[wallet-topup-reconciliation] Wallet topup credited successfully', {
    paymentId,
    patientId,
    amountCents,
    currency: options.expectedCurrency,
  })

  return { handled: true, credited: true }
}
