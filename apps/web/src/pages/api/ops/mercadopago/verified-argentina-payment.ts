import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import { createAstroAdminClient } from '@/lib/supabase'
import { verifyMercadoPagoBrokerRequest } from '@/lib/payments/mercadopago-broker-signature'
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
import { badRequest, internalError, jsonOk, unauthorized } from '@/lib/api-helpers'

export const prerender = false

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const PAYMENT_ID = /^\d{1,20}$/

interface VerifiedAppointmentProviderPayment {
  id: string | number
  status: string
  status_detail?: string | null
  transaction_amount: number
  transaction_amount_refunded?: number | null
  currency_id: string
  external_reference?: string | null
  date_approved?: string | null
  metadata?: Record<string, unknown> | null
}

type VerifiedArgentinaPayment =
  | VerifiedPharmacyProviderPayment
  | VerifiedWalletTopupProviderPayment
  | VerifiedAppointmentProviderPayment

export const POST: APIRoute = async ({ request, locals }) => {
  const rawBody = await request.text()
  if (!await verifyMercadoPagoBrokerRequest(request, rawBody, locals.runtime?.env)) {
    return unauthorized('mercadopago_broker_signature_invalid')
  }

  let body: { payment?: VerifiedArgentinaPayment }
  try {
    body = JSON.parse(rawBody) as typeof body
  } catch {
    return badRequest('invalid_json')
  }

  const payment = body.payment
  if (!payment || !PAYMENT_ID.test(String(payment.id)) || payment.currency_id !== 'ARS') {
    return badRequest('argentina_pharmacy_payment_evidence_invalid')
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
      return badRequest('argentina_wallet_topup_payment_evidence_invalid')
    }

    try {
      const admin = createAstroAdminClient(locals.runtime?.env) as unknown as SupabaseClient
      const result = await reconcileWalletTopupPayment(
        admin,
        payment as VerifiedWalletTopupProviderPayment,
        {
          expectedCurrency: 'ARS',
          requireExternalReference: true,
          requireMetadataAmount: true,
        },
      )
      return jsonOk({
        received: true,
        handled: result.handled,
        credited: result.credited,
        ...(result.reason ? { reason: result.reason } : {}),
      })
    } catch {
      return internalError('argentina_wallet_topup_reconciliation_failed')
    }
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
      return badRequest('argentina_appointment_payment_evidence_invalid')
    }

    try {
      const admin = createAstroAdminClient(locals.runtime?.env)
      const result = await appointmentPaymentsService.reconcileVerifiedAppointmentPayment(
        admin,
        {
          id: payment.id,
          status: payment.status,
          status_detail: payment.status_detail ?? null,
          transaction_amount: payment.transaction_amount,
          currency_id: payment.currency_id,
          external_reference: payment.external_reference ?? null,
          date_approved: payment.date_approved ?? null,
          metadata: payment.metadata ?? null,
        },
        { expectedCurrency: 'ARS' },
      )
      return jsonOk({
        received: true,
        handled: result.handled,
        ...(result.reason ? { reason: result.reason } : {}),
      })
    } catch (error) {
      logger.error('[verified-argentina-payment] appointment reconciliation failed', {
        appointmentId,
        paymentId: payment.id,
        error: error instanceof Error ? error.message : String(error),
      })
      return internalError('argentina_appointment_reconciliation_failed')
    }
  }

  const dispatchId = resolvePharmacyPaymentDispatchId(payment as VerifiedPharmacyProviderPayment)
  if (!dispatchId) return badRequest('argentina_pharmacy_payment_evidence_invalid')

  const normalizedPharmacyPayment: VerifiedPharmacyProviderPayment = {
    ...(payment as VerifiedPharmacyProviderPayment),
    external_reference: `pharm:${dispatchId}`,
    metadata: {
      ...(payment.metadata ?? {}),
      payment_type: 'pharmacy_consultation',
      dispatch_id: dispatchId,
    },
  }

  try {
    const admin = createAstroAdminClient(locals.runtime?.env)
    const result = await reconcilePharmacyProviderPayment(
      admin,
      normalizedPharmacyPayment,
    )
    // An authenticated MLA webhook whose payment does not map to a local
    // dispatch is acknowledged once; transient DB failures still throw/retry.
    return jsonOk({ received: true, handled: result.handled, ...(result.reason ? { reason: result.reason } : {}) })
  } catch {
    return internalError('argentina_pharmacy_payment_reconciliation_failed')
  }
}
