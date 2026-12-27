import type { SupabaseClient } from '@supabase/supabase-js'
import { getRuntimeEnvValue } from '@/lib/runtime-env'
import { createMercadoPagoBrokerHeaders } from '@/lib/payments/mercadopago-broker-signature'
import {
  reconcilePharmacyProviderPayment,
  resolveExpectedExternalMinor,
  type VerifiedPharmacyProviderPayment,
} from '@/lib/pharmacy/payments/referral-finance'

const ARGENTINA_BROKER_BASE_URL = 'https://empresa.autamedica.com'
const ARGENTINA_BROKER_PATH = '/api/ops/mercadopago/argentina-broker'

type RefundEnvironment = Record<string, unknown> | undefined

interface RefundPaymentRow {
  id: string
  dispatch_request_id: string
  provider: string
  provider_payment_id: string | null
  amount_minor: number
  wallet_credit_cents?: number | null
  external_amount_minor?: number | null
  wallet_reservation_id?: string | null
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

export function assertPharmacyDispatchRefundCountrySupported(careCountry: string): asserts careCountry is 'BR' | 'AR' {
  if (careCountry !== 'BR' && careCountry !== 'AR') {
    throw new Error('pharmacy_refund_country_unsupported')
  }
}

export function isPharmacyDispatchRefundEligible(request: {
  status: string
  assigned_doctor_id: string | null
  call_id: string | null
  call_started_at: string | null
}): boolean {
  return ['cancelled', 'expired'].includes(request.status)
    && request.assigned_doctor_id === null
    && request.call_id === null
    && request.call_started_at === null
}

function expectedCurrencyForCountry(careCountry: string): 'BRL' | 'ARS' {
  if (careCountry === 'BR') return 'BRL'
  if (careCountry === 'AR') return 'ARS'
  throw new Error('pharmacy_refund_country_unsupported')
}

function validateProviderPayment(
  payment: VerifiedPharmacyProviderPayment,
  local: RefundPaymentRow,
  request: RefundRequestRow,
): void {
  const expectedCurrency = expectedCurrencyForCountry(request.care_country)
  const expectedExternalMinor = resolveExpectedExternalMinor(local)
  if (String(payment.id) !== local.provider_payment_id
      || payment.currency_id !== local.currency
      || payment.currency_id !== expectedCurrency
      || Math.round(payment.transaction_amount * 100) !== expectedExternalMinor
      || payment.external_reference !== 'pharm:' + request.id
      || payment.metadata?.payment_type !== 'pharmacy_consultation'
      || payment.metadata?.dispatch_id !== request.id) {
    throw new Error('pharmacy_refund_provider_evidence_mismatch')
  }
}

async function getVerifiedPayment(
  local: RefundPaymentRow,
  dispatch: RefundRequestRow,
  env: RefundEnvironment,
): Promise<VerifiedPharmacyProviderPayment> {
  const expectedCurrency = expectedCurrencyForCountry(dispatch.care_country)
  if (local.currency !== expectedCurrency) throw new Error('pharmacy_refund_currency_unsupported')

  if (dispatch.care_country === 'AR') {
    const brokerBody = JSON.stringify({
      action: 'get_payment',
      dispatchId: dispatch.id,
      paymentId: local.provider_payment_id,
    })
    const brokerHeaders = await createMercadoPagoBrokerHeaders(
      'POST', ARGENTINA_BROKER_PATH, brokerBody, env,
    )
    const brokerResponse = await fetch(ARGENTINA_BROKER_BASE_URL + ARGENTINA_BROKER_PATH, {
      method: 'POST',
      headers: brokerHeaders,
      body: brokerBody,
      signal: AbortSignal.timeout(12000),
    })
    if (!brokerResponse.ok) throw new Error('argentina_mercadopago_payment_lookup_unavailable')
    const payload = await brokerResponse.json().catch(() => null) as {
      data?: { found?: boolean; payment?: unknown }
      found?: boolean
      payment?: unknown
    } | null
    const body = payload?.data ?? payload
    if (!body?.found || !isProviderPayment(body.payment)) {
      throw new Error('pharmacy_refund_provider_payment_invalid')
    }
    return body.payment
  }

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
  local: RefundPaymentRow,
  dispatch: RefundRequestRow,
  amountMinor: number,
  idempotencyKey: string,
  env: RefundEnvironment,
): Promise<ProviderRefundResult> {
  const expectedCurrency = expectedCurrencyForCountry(dispatch.care_country)
  if (local.currency !== expectedCurrency) throw new Error('pharmacy_refund_currency_unsupported')

  if (dispatch.care_country === 'AR') {
    const brokerBody = JSON.stringify({
      action: 'refund_payment',
      dispatchId: dispatch.id,
      paymentId: local.provider_payment_id,
      amountMinor,
      idempotencyKey,
    })
    const brokerHeaders = await createMercadoPagoBrokerHeaders(
      'POST', ARGENTINA_BROKER_PATH, brokerBody, env,
    )
    const brokerResponse = await fetch(ARGENTINA_BROKER_BASE_URL + ARGENTINA_BROKER_PATH, {
      method: 'POST',
      headers: brokerHeaders,
      body: brokerBody,
      signal: AbortSignal.timeout(20000),
    })
    const payload = await brokerResponse.json().catch(() => ({})) as {
      data?: ProviderRefundResult
    } & ProviderRefundResult
    if (!brokerResponse.ok) {
      throw new Error('argentina_mercadopago_refund_failed_' + brokerResponse.status)
    }
    return payload.data ?? payload
  }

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
  assertPharmacyDispatchRefundCountrySupported(dispatch.care_country)
  if (!isPharmacyDispatchRefundEligible(dispatch)) {
    if (!['cancelled', 'expired'].includes(dispatch.status)) {
      throw new Error('pharmacy_refund_requires_cancelled_or_expired_request')
    }
    throw new Error('pharmacy_refund_not_eligible_after_assignment_or_call')
  }

  const { data: payment, error: paymentError } = await admin
    .from('pharmacy_dispatch_payments')
    .select('id,dispatch_request_id,provider,provider_payment_id,amount_minor,wallet_credit_cents,external_amount_minor,wallet_reservation_id,currency,status')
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
  if (!['approved', 'partially_refunded', 'refunded', 'charged_back'].includes(local.status)) {
    throw new Error('pharmacy_refund_payment_not_approved')
  }

  const { data: existing, error: existingError } = await admin
    .from('pharmacy_dispatch_refunds')
    .select('id,status,provider_refund_id,amount_minor,currency,idempotency_key')
    .eq('dispatch_payment_id', local.id)
    .maybeSingle()
  if (existingError) throw existingError

  const providerPayment = await getVerifiedPayment(local, dispatch, env)
  validateProviderPayment(providerPayment, local, dispatch)
  const initialReconciliation = await reconcilePharmacyProviderPayment(admin, providerPayment)
  if (!initialReconciliation.handled) {
    throw new Error(initialReconciliation.reason ?? 'pharmacy_refund_reconciliation_failed')
  }
  if (!['approved', 'partially_refunded', 'refunded', 'charged_back'].includes(providerPayment.status)) {
    throw new Error('pharmacy_refund_provider_payment_not_approved')
  }
  if (local.status === 'charged_back' && providerPayment.status !== 'charged_back') {
    throw new Error('pharmacy_refund_local_chargeback_provider_state_conflict')
  }
  const expectedExternalMinor = resolveExpectedExternalMinor(local)
  const verifiedRefundedMinor = providerPayment.status === 'refunded'
    ? expectedExternalMinor
    : Math.round((providerPayment.transaction_amount_refunded ?? 0) * 100)
  if (local.status === 'refunded' && verifiedRefundedMinor < expectedExternalMinor) {
    throw new Error('pharmacy_refund_local_provider_state_conflict')
  }

  // A chargeback is a separate PSP dispute outcome, never a refund operation.
  if (providerPayment.status === 'charged_back') {
    const reconciled = await reconcilePharmacyProviderPayment(admin, providerPayment)
    if (!reconciled.handled) throw new Error(reconciled.reason ?? 'pharmacy_chargeback_reconciliation_failed')
    if (existing) {
      const { error } = await admin.from('pharmacy_dispatch_refunds').update({
        status: 'chargeback',
        provider_status_detail: providerPayment.status_detail ?? 'charged_back',
        completed_at: null,
      }).eq('id', existing.id)
      if (error) throw error
    }
    return { status: 'charged_back', idempotent: true }
  }

  const alreadyRefundedMinor = verifiedRefundedMinor
  const remainingMinor = Math.max(0, expectedExternalMinor - alreadyRefundedMinor)
  if (providerPayment.status === 'refunded' || remainingMinor === 0) {
    const reconciled = await reconcilePharmacyProviderPayment(admin, providerPayment)
    if (!reconciled.handled) throw new Error(reconciled.reason ?? 'pharmacy_refund_reconciliation_failed')
    if (existing) {
      const { error } = await admin.from('pharmacy_dispatch_refunds').update({
        status: 'approved', completed_at: new Date().toISOString(),
        provider_status_detail: providerPayment.status_detail ?? 'refunded',
      }).eq('id', existing.id)
      if (error) throw error
    }
    return { status: 'approved', idempotent: true }
  }
  if (existing?.status === 'partially_refunded') {
    return { status: 'partially_refunded', idempotent: true }
  }

  const idempotencyKey = existing?.idempotency_key
    ?? 'autamedica-pharm-refund-' + local.id.replace(/-/g, '')
  const amountMinor = existing?.amount_minor ?? remainingMinor
  if (amountMinor <= 0 || amountMinor > remainingMinor) {
    throw new Error('pharmacy_refund_remaining_amount_conflict')
  }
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

  const { data: latestAttempt, error: attemptLookupError } = await admin
    .from('pharmacy_dispatch_refund_attempts')
    .select('id,attempt_no,idempotency_key,status,provider_refund_id')
    .eq('refund_id', operation.id)
    .order('attempt_no', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (attemptLookupError) throw attemptLookupError

  let attempt = latestAttempt
  if (!attempt || ['rejected', 'failed'].includes(attempt.status)) {
    const attemptNo = Number(attempt?.attempt_no ?? 0) + 1
    const attemptKey = 'autamedica-pharm-refund-' + local.id.replace(/-/g, '') + '-' + attemptNo
    const { error: attemptInsertError } = await admin
      .from('pharmacy_dispatch_refund_attempts')
      .insert({
        refund_id: operation.id,
        attempt_no: attemptNo,
        idempotency_key: attemptKey,
        status: 'processing',
      })
    if (attemptInsertError) {
      // A competing admin action may have claimed the same attempt number.
      const { data: raced, error: racedError } = await admin
        .from('pharmacy_dispatch_refund_attempts')
        .select('id,attempt_no,idempotency_key,status,provider_refund_id')
        .eq('refund_id', operation.id)
        .eq('attempt_no', attemptNo)
        .maybeSingle()
      if (racedError || !raced) throw attemptInsertError
      attempt = raced
    } else {
      const { data: created, error: createdError } = await admin
        .from('pharmacy_dispatch_refund_attempts')
        .select('id,attempt_no,idempotency_key,status,provider_refund_id')
        .eq('refund_id', operation.id)
        .eq('attempt_no', attemptNo)
        .single()
      if (createdError || !created) throw createdError ?? new Error('pharmacy_refund_attempt_not_persisted')
      attempt = created
    }
  }
  if (!attempt) throw new Error('pharmacy_refund_attempt_not_persisted')

  // Never resend an already accepted attempt while provider reconciliation is pending.
  if (attempt.status === 'approved') {
    return { status: existing?.status === 'partially_refunded' ? 'partially_refunded' : 'pending',
      refundId: attempt.provider_refund_id ?? undefined, idempotent: true }
  }

  const providerResult = await requestProviderRefund(
    local, dispatch, operation.amount_minor, attempt.idempotency_key, env,
  )
  const providerRefundId = providerResult.id == null ? null : String(providerResult.id)
  const providerStatus = String(providerResult.status ?? '').toLowerCase()
  const providerAccepted = ['approved', 'refunded', 'processed'].includes(providerStatus)
  const attemptStatus = providerAccepted ? 'approved'
    : ['rejected', 'cancelled', 'canceled'].includes(providerStatus) ? 'rejected' : 'pending'

  const { error: updateAttemptError } = await admin.from('pharmacy_dispatch_refund_attempts')
    .update({
      provider_refund_id: providerRefundId,
      status: attemptStatus,
      provider_status_detail: providerResult.status_detail ?? providerStatus ?? null,
      provider_response: {
        id: providerRefundId,
        status: providerStatus,
        amount: providerResult.amount ?? null,
      },
      completed_at: providerAccepted || attemptStatus === 'rejected' ? new Date().toISOString() : null,
    })
    .eq('id', attempt.id)
  if (updateAttemptError) throw updateAttemptError

  const { error: updateRefundError } = await admin.from('pharmacy_dispatch_refunds')
    .update({
      provider_refund_id: providerRefundId,
      status: attemptStatus === 'rejected' ? 'rejected' : 'pending',
      provider_status_detail: providerResult.status_detail ?? providerStatus ?? null,
      provider_response: {
        id: providerRefundId,
        status: providerStatus,
        amount: providerResult.amount ?? null,
        attempt_no: attempt.attempt_no,
      },
      completed_at: null,
    })
    .eq('id', operation.id)
  if (updateRefundError) throw updateRefundError

  if (!providerAccepted) return { status: attemptStatus, refundId: providerRefundId ?? undefined }

  // A successful refund POST is only an accepted operation. The local payment
  // and parent refund become fully refunded only after PSP readback proves it.
  const verifiedAfterRefund = await getVerifiedPayment(local, dispatch, env)
  validateProviderPayment(verifiedAfterRefund, local, dispatch)
  if (verifiedAfterRefund.status === 'charged_back') {
    const reconciliation = await reconcilePharmacyProviderPayment(admin, verifiedAfterRefund)
    if (!reconciliation.handled) throw new Error(reconciliation.reason ?? 'pharmacy_chargeback_reconciliation_failed')
    await admin.from('pharmacy_dispatch_refunds').update({
      status: 'chargeback',
      provider_status_detail: verifiedAfterRefund.status_detail ?? 'charged_back',
    }).eq('id', operation.id)
    return { status: 'charged_back', refundId: providerRefundId ?? undefined }
  }

  const totalRefundedMinor = Math.round((verifiedAfterRefund.transaction_amount_refunded ?? 0) * 100)
  const reconciliation = await reconcilePharmacyProviderPayment(admin, verifiedAfterRefund)
  if (!reconciliation.handled) throw new Error(reconciliation.reason ?? 'pharmacy_refund_reconciliation_failed')

  if (verifiedAfterRefund.status === 'refunded' || totalRefundedMinor >= expectedExternalMinor) {
    const { error } = await admin.from('pharmacy_dispatch_refunds')
      .update({ status: 'approved', completed_at: new Date().toISOString() })
      .eq('id', operation.id)
    if (error) throw error
    return { status: 'approved', refundId: providerRefundId ?? undefined }
  }

  const partial = totalRefundedMinor > 0
  const { error } = await admin.from('pharmacy_dispatch_refunds')
    .update({
      status: partial ? 'partially_refunded' : 'pending',
      completed_at: null,
      provider_status_detail: verifiedAfterRefund.status_detail ?? (partial ? 'partially_refunded' : 'refund_readback_pending'),
    })
    .eq('id', operation.id)
  if (error) throw error
  return { status: partial ? 'partially_refunded' : 'pending', refundId: providerRefundId ?? undefined }
}
