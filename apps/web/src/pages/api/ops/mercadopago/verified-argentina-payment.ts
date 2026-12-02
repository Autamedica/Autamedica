import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createAstroAdminClient } from '@/lib/supabase'
import { verifyMercadoPagoBrokerRequest } from '@/lib/payments/mercadopago-broker-signature'
import {
  reconcilePharmacyProviderPayment,
  type VerifiedPharmacyProviderPayment,
} from '@/lib/pharmacy/payments/referral-finance'
import {
  reconcileWalletTopupPayment,
  type VerifiedWalletTopupProviderPayment,
} from '@/lib/payments/wallet-topup-reconciliation'
import { badRequest, internalError, jsonOk, unauthorized } from '@/lib/api-helpers'

export const prerender = false

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const PAYMENT_ID = /^\d{1,20}$/

type VerifiedArgentinaPayment =
  | VerifiedPharmacyProviderPayment
  | VerifiedWalletTopupProviderPayment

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

  const dispatchId = typeof payment.metadata?.dispatch_id === 'string' ? payment.metadata.dispatch_id : ''
  const referenceMatch = /^pharm:([0-9a-f-]{36})$/i.exec(payment.external_reference ?? '')
  if (
    payment.metadata?.payment_type !== 'pharmacy_consultation' ||
    !dispatchId ||
    referenceMatch?.[1] !== dispatchId
  ) return badRequest('argentina_pharmacy_payment_evidence_invalid')

  try {
    const admin = createAstroAdminClient(locals.runtime?.env)
    const result = await reconcilePharmacyProviderPayment(
      admin,
      payment as VerifiedPharmacyProviderPayment,
    )
    // An authenticated MLA webhook whose payment does not map to a local
    // dispatch is acknowledged once; transient DB failures still throw/retry.
    return jsonOk({ received: true, handled: result.handled, ...(result.reason ? { reason: result.reason } : {}) })
  } catch {
    return internalError('argentina_pharmacy_payment_reconciliation_failed')
  }
}
