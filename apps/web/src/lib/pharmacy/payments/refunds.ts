import type { SupabaseClient } from '@supabase/supabase-js'
import { getRuntimeEnvValue } from '@/lib/runtime-env'
import { createMercadoPagoBrokerHeaders } from '@/lib/payments/mercadopago-broker-signature'
import {
  reconcilePharmacyProviderPayment,
  type VerifiedPharmacyProviderPayment,
} from '@/lib/pharmacy/payments/referral-finance'

const AR_BROKER_PATH = '/api/ops/mercadopago/argentina-broker'
const AR_BROKER_ORIGIN = 'https://empresa.autamedica.com'

type RefundEnvironment = Record<string, unknown> | undefined

interface RefundPaymentRow {
  id: string
  dispatch_request_id: string
  provider: string
  provider_payment_id: string | null
  amount_minor: number
  currency: string
  status: string
}

interface RefundRequestRow {
  id: string
  care_country: string
  status: string
  assigned_doctor_id: string | null
  call_id: string | null
  call_started_at: string | null
}

interface ProviderRefundResult {
  id?: string | number
  status?: string
  status_detail?: string | null
  amount?: number
}

function getAccessToken(env: RefundEnvironment): string {
  return (env?.MERCADOPAGO_ACCESS_TOKEN as string | undefined)
    ?? getRuntimeEnvValue('MERCADOPAGO_ACCESS_TOKEN')
    ?? ''
}

function isProviderPayment(value: unknown): value is VerifiedPharmacyProviderPayment {
  if (!value || typeof value !== 'object') return false
  const p = value as Record<string, unknown>
  return /^\d{1,20}$/.test(String(p.id ?? ''))
    && typeof p.transaction_amount === 'number'
    && typeof p.currency_id === 'string'
    && typeof p.external_reference === 'string'
}

function validateProviderPayment(
  payment: VerifiedPharmacyProviderPayment,
  local: RefundPaymentRow,
  request: RefundRequestRow,
): void {
  if (String(payment.id) !== local.provider_payment_id
      || payment.currency_id !== local.currency
      || payment.currency_id !== (request.care_country === 'BR' ? 'BRL' : 'ARS')
      || Math.round(payment.transaction_amount * 100) !== local.amount_minor
      || payment.external_reference !== 'pharm:' + request.id
      || payment.metadata?.payment_type !== 'pharmacy_consultation'
      || payment.metadata?.dispatch_id !== request.id) {
    throw new Error('pharmacy_refund_provider_evidence_mismatch')
  }
}

async function getVerifiedPayment(
  request: RefundRequestRow,
  local: RefundPaymentRow,
  env: RefundEnvironment,
): Promise<VerifiedPharmacyProviderPayment> {
  if (request.care_country === 'AR') {
    const path = AR_BROKER_PATH
    const body = JSON.stringify({
      action: 'get_payment',
      dispatchId: request.id,
      paymentId: local.provider_payment_id,
    })
    const headers = await createMercadoPagoBrokerHeaders('POST', path, body, env)
    const response = await fetch(AR_BROKER_ORIGIN + path, {
      method: 'POST', headers, body, signal: AbortSignal.timeout(15000),
    })
    if (!response.ok) throw new Error('argentina_mercadopago_payment_lookup_unavailable')
    const result = await response.json() as { data?: { found?: boolean; payment?: VerifiedPharmacyProviderPayment } }
    if (!result.data?.found || !isProviderPayment(result.data.payment)) {
      throw new Error('pharmacy_refund_provider_payment_not_found')
    }
    return result.data.payment
  }

  if (request.care_country !== 'BR') throw new Error('pharmacy_refund_country_unsupported')
  const token = getAccessToken(env)
  if (!token) throw new Error('mercadopago_access_not_configured')
  const accountResponse = await fetch('https://api.mercadopago.com/users/me', {
    headers: { Authorization: 'Bearer ' + token },
    signal: AbortSignal.timeout(10000),
  })
  if (!accountResponse.ok) throw new Error('brazil_mercadopago_account_lookup_unavailable')
  const account = await accountResponse.json() as { country_id?: string; site_id?: string }
  if (account.country_id !== 'BR' || account.site_id !== 'MLB') {
    throw new Error('brazil_mercadopago_token_wrong_account')
  }
  const response = await fetch(
    'https://api.mercadopago.com/v1/payments/' + encodeURIComponent(local.provider_payment_id ?? ''),
    { headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(12000) },
  )
  if (!response.ok) throw new Error('brazil_mercadopago_payment_lookup_unavailable')
  const payment = await response.json() as VerifiedPharmacyProviderPayment
  if (!isProviderPayment(payment)) throw new Error('pharmacy_refund_provider_payment_invalid')
  return payment
}

async function requestProviderRefund(
  request: RefundRequestRow,
  local: RefundPaymentRow,
  amountMinor: number,
  idempotencyKey: string,
  env: RefundEnvironment,
): Promise<ProviderRefundResult> {
  if (request.care_country === 'AR') {
    const path = AR_BROKER_PATH
    const body = JSON.stringify({
      action: 'refund_payment',
      dispatchId: request.id,
      paymentId: local.provider_payment_id,
      amountMinor,
      idempotencyKey,
    })
    const headers = await createMercadoPagoBrokerHeaders('POST', path, body, env)
    const response = await fetch(AR_BROKER_ORIGIN + path, {
      method: 'POST', headers, body, signal: AbortSignal.timeout(20000),
    })
    const result = await response.json().catch(() => ({})) as {
      success?: boolean
      data?: { refund?: ProviderRefundResult }
      error?: string
    }
    if (!response.ok || !result.data?.refund) {
      throw new Error(result.error || 'argentina_mercadopago_refund_unavailable')
    }
    return result.data.refund
  }

  if (request.care_country !== 'BR') throw new Error('pharmacy_refund_country_unsupported')
  const token = getAccessToken(env)
  if (!token) throw new Error('mercadopago_access_not_configured')
  const response = await fetch(
    'https://api.mercadopago.com/v1/payments/' + encodeURIComponent(local.provider_payment_id ?? '') + '/refunds',
    {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
        'X-Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify({ amount: amountMinor / 100 }),
      signal: AbortSignal.timeout(20000),
    },
  )
  const result = await response.json().catch(() => ({})) as ProviderRefundResult
  if (!response.ok) throw new Error('brazil_mercadopago_refund_failed_' + response.status)
  return result
}

export async function refundPharmacyDispatchPayment(
  admin: SupabaseClient,
  env: RefundEnvironment,
  input: {
    requestId: string
    paymentId: string
    actorId: string
    reason: string
  },
): Promise<{ status: string; refundId?: string; idempotent?: boolean }> {
  const reason = input.reason.trim()
  if (reason.length < 8 || reason.length > 500) throw new Error('pharmacy_refund_reason_required')

  const { data: request, error: requestError } = await admin
    .from('pharmacy_dispatch_requests')
    .select('id,care_country,status,assigned_doctor_id,call_id,call_started_at')
    .eq('id', input.requestId)
    .maybeSingle()
  if (requestError) throw requestError
  if (!request) throw new Error('pharmacy_refund_request_not_found')
  const dispatch = request as RefundRequestRow
  if (!['cancelled', 'expired'].includes(dispatch.status)) {
    throw new Error('pharmacy_refund_requires_cancelled_or_expired_request')
  }
  if (dispatch.assigned_doctor_id || dispatch.call_id || dispatch.call_started_at) {
    throw new Error('pharmacy_refund_not_eligible_after_assignment_or_call')
  }

  const { data: payment, error: paymentError } = await admin
    .from('pharmacy_dispatch_payments')
    .select('id,dispatch_request_id,provider,provider_payment_id,amount_minor,currency,status')
    .eq('id', input.paymentId)
    .eq('dispatch_request_id', input.requestId)
    .maybeSingle()
  if (paymentError) throw paymentError
  if (!payment) throw new Error('pharmacy_refund_payment_not_found')
  const local = payment as RefundPaymentRow
  if (local.provider !== 'mercadopago'
      || !local.provider_payment_id
      || !/^\d{1,20}$/.test(local.provider_payment_id)) {
    throw new Error('pharmacy_refund_requires_real_mercadopago_payment')
  }
  if (local.status !== 'approved' && local.status !== 'refunded') {
    throw new Error('pharmacy_refund_payment_not_approved')
  }

  const { data: existing, error: existingError } = await admin
    .from('pharmacy_dispatch_refunds')
    .select('id,status,provider_refund_id,amount_minor,currency,idempotency_key')
    .eq('dispatch_payment_id', local.id)
    .maybeSingle()
  if (existingError) throw existingError
  const providerPayment = await getVerifiedPayment(dispatch, local, env)
  validateProviderPayment(providerPayment, local, dispatch)
  if (!['approved', 'refunded', 'charged_back'].includes(providerPayment.status)) {
    throw new Error('pharmacy_refund_provider_payment_not_approved')
  }
  if (local.status === 'refunded'
      && providerPayment.status !== 'refunded'
      && providerPayment.status !== 'charged_back'
      && (providerPayment.transaction_amount_refunded ?? 0) <= 0) {
    throw new Error('pharmacy_refund_local_provider_state_conflict')
  }
  const alreadyRefundedMinor = Math.round((providerPayment.transaction_amount_refunded ?? 0) * 100)
  const remainingMinor = Math.max(0, local.amount_minor - alreadyRefundedMinor)
  if (providerPayment.status === 'refunded' || providerPayment.status === 'charged_back'
      || remainingMinor === 0) {
    const reconciled = await reconcilePharmacyProviderPayment(admin, providerPayment)
    if (!reconciled.handled) throw new Error(reconciled.reason ?? 'pharmacy_refund_reconciliation_failed')
    if (existing) {
      await admin.from('pharmacy_dispatch_refunds').update({
        status: 'approved', completed_at: new Date().toISOString(),
        provider_status_detail: providerPayment.status_detail ?? providerPayment.status,
      }).eq('id', existing.id)
    }
    return { status: 'approved', idempotent: true }
  }

  const idempotencyKey = existing?.idempotency_key
    ?? 'autamedica-pharm-refund-' + local.id.replace(/-/g, '')
  const amountMinor = existing?.amount_minor ?? remainingMinor
  if (!existing) {
    const { error: insertError } = await admin.from('pharmacy_dispatch_refunds').insert({
      dispatch_request_id: dispatch.id,
      dispatch_payment_id: local.id,
      provider: 'mercadopago',
      idempotency_key: idempotencyKey,
      amount_minor: amountMinor,
      currency: local.currency,
      status: 'processing',
      reason,
      requested_by: input.actorId,
    })
    if (insertError) {
      // A concurrent caller may have inserted the unique payment row first.
      const { data: raced, error: racedError } = await admin
        .from('pharmacy_dispatch_refunds')
        .select('id,status,provider_refund_id,amount_minor,currency,idempotency_key')
        .eq('dispatch_payment_id', local.id)
        .maybeSingle()
      if (racedError || !raced) throw insertError
    }
  }

  const operation = existing ?? (await admin.from('pharmacy_dispatch_refunds')
    .select('id,status,provider_refund_id,amount_minor,currency,idempotency_key')
    .eq('dispatch_payment_id', local.id).single()).data
  if (!operation) throw new Error('pharmacy_refund_operation_not_persisted')

  const providerResult = await requestProviderRefund(
    dispatch, local, operation.amount_minor, operation.idempotency_key, env,
  )
  const providerRefundId = providerResult.id == null ? null : String(providerResult.id)
  const providerStatus = String(providerResult.status ?? '').toLowerCase()
  const providerApproved = ['approved', 'refunded', 'processed'].includes(providerStatus)
  const refundStatus = providerApproved ? 'approved'
    : ['rejected', 'cancelled', 'canceled'].includes(providerStatus) ? 'rejected' : 'pending'

  const { error: updateRefundError } = await admin.from('pharmacy_dispatch_refunds')
    .update({
      provider_refund_id: providerRefundId,
      status: refundStatus,
      provider_status_detail: providerResult.status_detail ?? providerStatus ?? null,
      provider_response: {
        id: providerRefundId,
        status: providerStatus,
        amount: providerResult.amount ?? null,
      },
      completed_at: providerApproved ? new Date().toISOString() : null,
    })
    .eq('id', operation.id)
  if (updateRefundError) throw updateRefundError

  if (!providerApproved) return { status: refundStatus, refundId: providerRefundId ?? undefined }

  // Do not mark the local payment refunded based only on the refund POST response.
  const verifiedAfterRefund = await getVerifiedPayment(dispatch, local, env)
  validateProviderPayment(verifiedAfterRefund, local, dispatch)
  const totalRefundedMinor = Math.round((verifiedAfterRefund.transaction_amount_refunded ?? 0) * 100)
  if (verifiedAfterRefund.status !== 'refunded' && totalRefundedMinor < local.amount_minor) {
    return { status: 'pending', refundId: providerRefundId ?? undefined }
  }
  const reconciliation = await reconcilePharmacyProviderPayment(admin, verifiedAfterRefund)
  if (!reconciliation.handled) {
    throw new Error(reconciliation.reason ?? 'pharmacy_refund_reconciliation_failed')
  }
  return { status: 'approved', refundId: providerRefundId ?? undefined }
}
