import type { APIRoute } from 'astro'
import { getRuntimeEnvValue } from '@/lib/runtime-env'
import { verifyMercadoPagoBrokerRequest } from '@/lib/payments/mercadopago-broker-signature'
import { normalizeWalletTopupReturnOrigin } from '@/lib/payments/billing-currency'
import { badRequest, internalError, jsonOk, serviceUnavailable, unauthorized } from '@/lib/api-helpers'
import { captureSentryException } from '@/lib/observability/sentry'

export const prerender = false

const API = 'https://api.mercadopago.com'
/**
 * MLA notifications land on the patient portal, which owns the Supabase audit
 * trail (payment_webhook_events) and the reconciliation runtime. The patient
 * receiver never reads Argentine credentials: it verifies every notification
 * against MLA through the `verify_webhook_payment` action of this broker.
 */
const ARGENTINA_WEBHOOK_NOTIFICATION_URL =
  'https://paciente.autamedica.com/api/ops/mercadopago/argentina-webhook'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const PHARMACY_REF = /^pharm:([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i
const WALLET_TOPUP_REF = /^wallet_topup:([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i
const APPOINTMENT_REF = /^apt:([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i
const PAYMENT_ID = /^\d{1,20}$/
const PREFERENCE_ID = /^[A-Za-z0-9_-]{6,128}$/
const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{16,96}$/
const SIMPLE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const PHARMACY_ACTIONS = new Set([
  'create_preference',
  'create_bricks_payment',
  'get_payment',
  'search_payment',
  'refund_payment',
])

const WALLET_TOPUP_ACTIONS = new Set([
  'create_wallet_topup_preference',
  'create_wallet_topup_bricks_payment',
  'get_wallet_topup_payment',
  'search_wallet_topup_payment',
])

const APPOINTMENT_ACTIONS = new Set([
  'create_appointment_preference',
  'create_appointment_bricks_payment',
  'get_appointment_payment',
  'search_appointment_payment',
])

// Read-only verification of an MLA payment notified to the patient portal.
const WEBHOOK_VERIFICATION_ACTIONS = new Set([
  'verify_webhook_payment',
])

interface MercadoPagoPayment {
  id: number | string
  status: string
  status_detail?: string | null
  transaction_amount: number
  transaction_amount_refunded?: number | null
  currency_id: string
  external_reference?: string | null
  date_approved?: string | null
  metadata?: Record<string, unknown> | null
  collector_id?: number | string | null
  fee_details?: Array<{ amount?: number | null; type?: string | null }> | null
}

function safePayment(payment: MercadoPagoPayment, dispatchId: string) {
  const normalizedDispatchId = dispatchId.toLowerCase()
  const ref = typeof payment.external_reference === 'string' ? payment.external_reference.trim() : ''
  const metaPaymentType = typeof payment.metadata?.payment_type === 'string'
    ? payment.metadata.payment_type.trim()
    : ''
  const metaDispatchId = typeof payment.metadata?.dispatch_id === 'string'
    ? payment.metadata.dispatch_id.trim()
    : ''
  if (
    !PAYMENT_ID.test(String(payment.id)) ||
    payment.currency_id !== 'ARS' ||
    ref.toLowerCase() !== 'pharm:' + normalizedDispatchId ||
    (metaPaymentType && metaPaymentType !== 'pharmacy_consultation') ||
    (metaDispatchId && metaDispatchId.toLowerCase() !== normalizedDispatchId)
  ) return null

  return {
    id: String(payment.id),
    status: payment.status,
    status_detail: payment.status_detail ?? null,
    transaction_amount: payment.transaction_amount,
    transaction_amount_refunded: payment.transaction_amount_refunded ?? 0,
    currency_id: payment.currency_id,
    external_reference: 'pharm:' + dispatchId,
    date_approved: payment.date_approved ?? null,
    metadata: { payment_type: 'pharmacy_consultation', dispatch_id: dispatchId },
  }
}

function selectBestPharmacyPayment<T extends { status: string }>(matches: T[]): T | null {
  if (matches.length === 0) return null
  return (
    matches.find((payment) => payment.status === 'approved') ??
    matches.find((payment) => ['partially_refunded', 'refunded', 'charged_back'].includes(payment.status)) ??
    matches.find((payment) => ['pending', 'in_process', 'authorized'].includes(payment.status)) ??
    matches[0] ??
    null
  )
}

function safeWalletTopupPayment(payment: MercadoPagoPayment, patientId: string) {
  const isWalletTopup =
    payment.metadata?.type === 'wallet_topup' ||
    payment.metadata?.payment_type === 'wallet_topup'
  const amountCents = Number.isFinite(payment.transaction_amount)
    ? Math.round(payment.transaction_amount * 100)
    : 0
  const metadataAmountCents = Number(payment.metadata?.amount_cents)
  if (
    !PAYMENT_ID.test(String(payment.id)) ||
    payment.currency_id !== 'ARS' ||
    payment.external_reference !== 'wallet_topup:' + patientId ||
    !isWalletTopup ||
    payment.metadata?.patient_id !== patientId ||
    !Number.isSafeInteger(amountCents) ||
    amountCents <= 0 ||
    !Number.isSafeInteger(metadataAmountCents) ||
    metadataAmountCents !== amountCents
  ) return null

  return {
    id: String(payment.id),
    status: payment.status,
    status_detail: payment.status_detail ?? null,
    transaction_amount: payment.transaction_amount,
    transaction_amount_refunded: payment.transaction_amount_refunded ?? 0,
    currency_id: 'ARS',
    external_reference: 'wallet_topup:' + patientId,
    date_approved: payment.date_approved ?? null,
    metadata: {
      type: 'wallet_topup',
      payment_type: 'wallet_topup',
      patient_id: patientId,
      amount_cents: amountCents,
      currency: 'ARS',
      country_code: 'AR',
    },
  }
}

interface ParsedBricksFormData {
  cardToken: string
  paymentMethodId: string
  installments: number
  issuerId?: string
  payerEmail?: string
  identification?: { type: string; number: string }
}

function parseSafeBricksFormData(raw: unknown): ParsedBricksFormData | null {
  const formData = raw && typeof raw === 'object' && !Array.isArray(raw)
    ? raw as Record<string, unknown>
    : null
  const cardToken = typeof formData?.token === 'string' ? formData.token.trim() : ''
  const paymentMethodId = typeof formData?.payment_method_id === 'string' ? formData.payment_method_id.trim() : ''
  if (!cardToken || !paymentMethodId) return null

  const installments =
    typeof formData?.installments === 'number' &&
    Number.isSafeInteger(formData.installments) &&
    formData.installments > 0
      ? formData.installments
      : 1
  const issuerId = formData?.issuer_id != null ? String(formData.issuer_id).trim() : ''
  const payerObj = formData?.payer && typeof formData.payer === 'object'
    ? formData.payer as Record<string, unknown>
    : null
  const payerEmail = typeof payerObj?.email === 'string' && SIMPLE_EMAIL.test(payerObj.email.trim())
    ? payerObj.email.trim()
    : undefined
  const identificationRaw = payerObj?.identification && typeof payerObj.identification === 'object'
    ? payerObj.identification as Record<string, unknown>
    : null
  const identification =
    identificationRaw?.type && identificationRaw?.number
      ? { type: String(identificationRaw.type), number: String(identificationRaw.number) }
      : undefined

  return {
    cardToken,
    paymentMethodId,
    installments,
    ...(issuerId ? { issuerId } : {}),
    ...(payerEmail ? { payerEmail } : {}),
    ...(identification ? { identification } : {}),
  }
}

function safeAppointmentPayment(
  payment: MercadoPagoPayment,
  appointmentId: string,
  patientId: string,
  doctorId: string,
  expectedAmountMinor?: number,
) {
  const amountCents = Number.isFinite(payment.transaction_amount)
    ? Math.round(payment.transaction_amount * 100)
    : 0
  if (
    !PAYMENT_ID.test(String(payment.id)) ||
    payment.currency_id !== 'ARS' ||
    payment.external_reference !== 'apt:' + appointmentId ||
    !Number.isSafeInteger(amountCents) ||
    amountCents <= 0 ||
    (expectedAmountMinor != null && amountCents !== expectedAmountMinor)
  ) return null

  return {
    id: String(payment.id),
    status: payment.status,
    status_detail: payment.status_detail ?? null,
    transaction_amount: payment.transaction_amount,
    transaction_amount_refunded: payment.transaction_amount_refunded ?? 0,
    currency_id: 'ARS',
    external_reference: 'apt:' + appointmentId,
    date_approved: payment.date_approved ?? null,
    metadata: {
      payment_type: 'appointment',
      appointment_id: appointmentId,
      patient_id: patientId,
      doctor_id: doctorId,
      amount_cents: amountCents,
      currency: 'ARS',
      country_code: 'AR',
      checkout_channel: typeof payment.metadata?.checkout_channel === 'string'
        ? payment.metadata.checkout_channel
        : 'bricks',
    },
  }
}

function safeFeeDetails(payment: MercadoPagoPayment): Array<{ amount: number; type: string | null }> | null {
  if (!Array.isArray(payment.fee_details)) return null
  return payment.fee_details
    .filter((fee) => typeof fee?.amount === 'number' && Number.isFinite(fee.amount) && fee.amount >= 0)
    .map((fee) => ({ amount: fee.amount as number, type: typeof fee.type === 'string' ? fee.type : null }))
}

type WebhookPaymentEvidence =
  | { verified: true; domain: 'pharmacy_dispatch' | 'wallet_topup' | 'appointment'; payment: Record<string, unknown> }
  | { verified: false; reason: string }

/**
 * Builds PII-free evidence for an MLA payment notified to the patient portal.
 * The domain is taken only from the provider-side external_reference
 * (`apt:`, `wallet_topup:` or `pharm:`); payer, card and token fields never leave MLA.
 */
function resolveWebhookPaymentEvidence(
  payment: MercadoPagoPayment,
  paymentId: string,
  accountId: string | null,
): WebhookPaymentEvidence {
  if (String(payment.id ?? '') !== paymentId) return { verified: false, reason: 'provider_payment_id_mismatch' }
  if (payment.currency_id !== 'ARS') return { verified: false, reason: 'non_ars_currency' }
  if (accountId && payment.collector_id != null && String(payment.collector_id) !== accountId) {
    return { verified: false, reason: 'collector_account_mismatch' }
  }

  const ref = typeof payment.external_reference === 'string' ? payment.external_reference.trim() : ''
  const metaPaymentType = typeof payment.metadata?.payment_type === 'string'
    ? payment.metadata.payment_type.trim()
    : ''

  if (ref.toLowerCase().startsWith('pharm:')) {
    const match = PHARMACY_REF.exec(ref)
    const amountCents = Number.isFinite(payment.transaction_amount)
      ? Math.round(payment.transaction_amount * 100)
      : 0
    const verified = match && Number.isSafeInteger(amountCents) && amountCents > 0
      ? safePayment(payment, match[1].toLowerCase())
      : null
    if (!verified) return { verified: false, reason: 'pharmacy_evidence_invalid' }
    const feeDetails = safeFeeDetails(payment)
    return {
      verified: true,
      domain: 'pharmacy_dispatch',
      payment: { ...verified, ...(feeDetails ? { fee_details: feeDetails } : {}) },
    }
  }

  if (ref.toLowerCase().startsWith('wallet_topup:')) {
    const match = WALLET_TOPUP_REF.exec(ref)
    const verified = match ? safeWalletTopupPayment(payment, match[1]) : null
    if (!verified) return { verified: false, reason: 'wallet_topup_evidence_invalid' }
    return { verified: true, domain: 'wallet_topup', payment: verified }
  }

  if (ref.toLowerCase().startsWith('apt:')) {
    const match = APPOINTMENT_REF.exec(ref)
    const appointmentId = match?.[1]?.toLowerCase() ?? ''
    const metaAppointmentId = typeof payment.metadata?.appointment_id === 'string'
      ? payment.metadata.appointment_id.trim().toLowerCase()
      : ''
    const amountCents = Number.isFinite(payment.transaction_amount)
      ? Math.round(payment.transaction_amount * 100)
      : 0
    if (
      !appointmentId ||
      metaAppointmentId !== appointmentId ||
      (metaPaymentType && metaPaymentType !== 'appointment') ||
      !Number.isSafeInteger(amountCents) ||
      amountCents <= 0
    ) {
      return { verified: false, reason: 'appointment_evidence_invalid' }
    }
    const metaPatientId = typeof payment.metadata?.patient_id === 'string' && UUID.test(payment.metadata.patient_id)
      ? payment.metadata.patient_id
      : null
    const metaDoctorId = typeof payment.metadata?.doctor_id === 'string' && UUID.test(payment.metadata.doctor_id)
      ? payment.metadata.doctor_id
      : null
    const feeDetails = safeFeeDetails(payment)
    return {
      verified: true,
      domain: 'appointment',
      payment: {
        id: String(payment.id),
        status: payment.status,
        status_detail: payment.status_detail ?? null,
        transaction_amount: payment.transaction_amount,
        transaction_amount_refunded: payment.transaction_amount_refunded ?? 0,
        ...(feeDetails ? { fee_details: feeDetails } : {}),
        currency_id: 'ARS',
        external_reference: 'apt:' + appointmentId,
        date_approved: payment.date_approved ?? null,
        metadata: {
          payment_type: 'appointment',
          appointment_id: appointmentId,
          patient_id: metaPatientId,
          doctor_id: metaDoctorId,
          amount_cents: amountCents,
          currency: 'ARS',
          country_code: 'AR',
        },
      },
    }
  }

  return { verified: false, reason: 'unrecognized_argentina_payment_domain' }
}

async function providerFetch(path: string, token: string, init?: RequestInit): Promise<Response> {
  return fetch(API + path, {
    ...init,
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
      ...init?.headers,
    },
    signal: AbortSignal.timeout(12000),
  })
}

/** Argentina Mercado Pago broker; runs on empresa.autamedica.com (MLA). */
export const POST: APIRoute = async ({ request, locals }) => {
  const rawBody = await request.text()
  if (!await verifyMercadoPagoBrokerRequest(request, rawBody, locals.runtime?.env)) {
    captureSentryException(new Error('mercadopago_broker_signature_invalid'), {
      surface: 'mercadopago_argentina_broker',
      layer: 'server',
      owner: 'argentina_broker',
      runtimeEnv: locals.runtime?.env,
      tags: { country: 'AR', failure_stage: 'verify_broker_signature' },
      fingerprint: ['mercadopago-argentina-broker', 'verify-signature'],
    })
    return unauthorized('mercadopago_broker_signature_invalid')
  }

  let body: {
    action?: string
    dispatchId?: string
    appointmentId?: string
    doctorId?: string
    appointmentType?: string
    patientId?: string
    payerEmail?: string
    returnBaseUrl?: string
    amountMinor?: number
    paymentId?: string
    preferenceId?: string
    idempotencyKey?: string
    bricksFormData?: Record<string, unknown>
  }
  try {
    body = JSON.parse(rawBody) as typeof body
  } catch {
    return badRequest('invalid_json')
  }

  const action = typeof body.action === 'string' ? body.action : ''
  const isPharmacyAction = PHARMACY_ACTIONS.has(action)
  const isWalletTopupAction = WALLET_TOPUP_ACTIONS.has(action)
  const isAppointmentAction = APPOINTMENT_ACTIONS.has(action)
  const isWebhookVerificationAction = WEBHOOK_VERIFICATION_ACTIONS.has(action)
  if (!isPharmacyAction && !isWalletTopupAction && !isAppointmentAction && !isWebhookVerificationAction) {
    return badRequest('unsupported_argentina_broker_action')
  }

  const dispatchId = typeof body.dispatchId === 'string' ? body.dispatchId : ''
  const patientId = typeof body.patientId === 'string' ? body.patientId : ''
  const appointmentId = typeof body.appointmentId === 'string' ? body.appointmentId : ''
  const doctorId = typeof body.doctorId === 'string' ? body.doctorId : ''
  if (isPharmacyAction && !UUID.test(dispatchId)) return badRequest('invalid_dispatch_id')
  if (isWalletTopupAction && !UUID.test(patientId)) return badRequest('invalid_patient_id')
  if (isAppointmentAction && (!UUID.test(appointmentId) || !UUID.test(patientId) || !UUID.test(doctorId))) {
    return badRequest('invalid_appointment_payload')
  }
  if (isWebhookVerificationAction && !PAYMENT_ID.test(typeof body.paymentId === 'string' ? body.paymentId : '')) {
    return badRequest('invalid_provider_payment_id')
  }

  const token = (locals.runtime?.env?.MERCADOPAGO_ACCESS_TOKEN as string | undefined)
    ?? getRuntimeEnvValue('MERCADOPAGO_ACCESS_TOKEN')
  if (!token) {
    const error = new Error('argentina_mercadopago_access_not_configured')
    captureSentryException(error, { surface: 'mercadopago_argentina_broker', layer: 'server', owner: 'argentina_broker', runtimeEnv: locals.runtime?.env, tags: { country: 'AR', failure_stage: 'resolve_access_token' } })
    return serviceUnavailable('argentina_mercadopago_access_not_configured')
  }

  let failureStage = 'validate_argentina_access_token'
  try {
    // Validate that the company secret belongs to Mercado Pago Argentina (MLA),
    // rather than accepting a valid Brazilian (MLB) token by mistake.
    const accountResponse = await providerFetch('/users/me', token)
    if (!accountResponse.ok) {
      const error = new Error('argentina_mercadopago_token_rejected')
      captureSentryException(error, { surface: 'mercadopago_argentina_broker', layer: 'server', owner: 'argentina_broker', runtimeEnv: locals.runtime?.env, tags: { country: 'AR', failure_stage: 'validate_access_token', provider_http_status: accountResponse.status } })
      return serviceUnavailable('argentina_mercadopago_token_rejected')
    }
    const account = await accountResponse.json() as { id?: number | string; country_id?: string; site_id?: string }
    if (account.country_id !== 'AR' || account.site_id !== 'MLA') {
      const error = new Error('argentina_mercadopago_token_wrong_account')
      captureSentryException(error, { surface: 'mercadopago_argentina_broker', layer: 'server', owner: 'argentina_broker', runtimeEnv: locals.runtime?.env, tags: { country: 'AR', failure_stage: 'validate_account_country', account_country: account.country_id ?? 'unknown', account_site: account.site_id ?? 'unknown' } })
      return serviceUnavailable('argentina_mercadopago_token_wrong_account')
    }
    if (action === 'verify_webhook_payment') {
      failureStage = 'verify_webhook_payment'
      const paymentId = String(body.paymentId)
      const response = await providerFetch('/v1/payments/' + encodeURIComponent(paymentId), token)
      if (response.status === 404) {
        return jsonOk({ found: false, verified: false, reason: 'provider_payment_not_found' })
      }
      if (!response.ok) {
        const error = new Error('argentina_mercadopago_payment_lookup_unavailable')
        captureSentryException(error, { surface: 'mercadopago_argentina_broker', layer: 'server', owner: 'argentina_broker', runtimeEnv: locals.runtime?.env, tags: { country: 'AR', failure_stage: failureStage, provider_http_status: response.status } })
        return serviceUnavailable('argentina_mercadopago_payment_lookup_unavailable')
      }
      const accountId = account.id != null && String(account.id).trim() ? String(account.id).trim() : null
      const evidence = resolveWebhookPaymentEvidence(await response.json() as MercadoPagoPayment, paymentId, accountId)
      if (evidence.verified === false) {
        return jsonOk({ found: true, verified: false, reason: evidence.reason })
      }
      return jsonOk({
        found: true,
        verified: true,
        domain: evidence.domain,
        currency: 'ARS',
        account: { country_id: 'AR', site_id: 'MLA' },
        payment: evidence.payment,
      })
    }

    if (action === 'create_preference') {
      failureStage = 'create_preference'
      const amountMinor = Number(body.amountMinor)
      if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
        return badRequest('invalid_argentina_payment_amount')
      }
      const response = await providerFetch('/checkout/preferences', token, {
        method: 'POST',
        body: JSON.stringify({
          items: [{
            title: 'AutaMedica - Consulta médica',
            quantity: 1,
            unit_price: amountMinor / 100,
            currency_id: 'ARS',
          }],
          external_reference: 'pharm:' + dispatchId,
          notification_url: ARGENTINA_WEBHOOK_NOTIFICATION_URL,
          back_urls: {
            success: 'https://paciente.autamedica.com/farmacia/pago/retorno?careCountry=AR',
            pending: 'https://paciente.autamedica.com/farmacia/pago/retorno?careCountry=AR',
            failure: 'https://paciente.autamedica.com/farmacia/pago/retorno?careCountry=AR',
          },
          auto_return: 'approved',
          metadata: {
            payment_type: 'pharmacy_consultation',
            dispatch_id: dispatchId,
            country_code: 'AR',
          },
        }),
      })
      if (!response.ok) {
        const error = new Error('argentina_mercadopago_checkout_unavailable')
        captureSentryException(error, { surface: 'mercadopago_argentina_broker', layer: 'server', owner: 'argentina_broker', runtimeEnv: locals.runtime?.env, tags: { country: 'AR', failure_stage: failureStage, provider_http_status: response.status } })
        return serviceUnavailable('argentina_mercadopago_checkout_unavailable')
      }
      const preference = await response.json() as { id?: string; init_point?: string }
      if (!preference.id || !preference.init_point?.startsWith('https://')) {
        return serviceUnavailable('argentina_mercadopago_preference_invalid')
      }
      return jsonOk({ id: preference.id, init_point: preference.init_point, currency: 'ARS' })
    }

    if (action === 'create_bricks_payment') {
      failureStage = 'create_bricks_payment'
      const amountMinor = Number(body.amountMinor)
      const idempotencyKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : ''
      if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
        return badRequest('invalid_argentina_payment_amount')
      }
      if (!IDEMPOTENCY_KEY.test(idempotencyKey)) {
        return badRequest('invalid_bricks_idempotency_key')
      }
      const formData = body.bricksFormData && typeof body.bricksFormData === 'object' ? body.bricksFormData : null
      const cardToken = typeof formData?.token === 'string' ? formData.token.trim() : ''
      const paymentMethodId = typeof formData?.payment_method_id === 'string' ? formData.payment_method_id.trim() : ''
      const installments = typeof formData?.installments === 'number' && Number.isSafeInteger(formData.installments) && formData.installments > 0
        ? formData.installments
        : 1
      const issuerId = formData?.issuer_id != null ? String(formData.issuer_id).trim() : ''
      const payerObj = formData?.payer && typeof formData.payer === 'object' ? formData.payer as Record<string, unknown> : null
      const payerEmail = typeof payerObj?.email === 'string' && SIMPLE_EMAIL.test(payerObj.email.trim())
        ? payerObj.email.trim()
        : undefined
      const identification = payerObj?.identification && typeof payerObj.identification === 'object'
        ? payerObj.identification as Record<string, unknown>
        : null
      if (!cardToken || !paymentMethodId) {
        return badRequest('invalid_bricks_payment_data')
      }

      const response = await providerFetch('/v1/payments', token, {
        method: 'POST',
        headers: { 'X-Idempotency-Key': idempotencyKey },
        body: JSON.stringify({
          transaction_amount: amountMinor / 100,
          currency_id: 'ARS',
          description: 'AutaMedica - Consulta médica',
          token: cardToken,
          payment_method_id: paymentMethodId,
          installments,
          ...(issuerId ? { issuer_id: issuerId } : {}),
          external_reference: 'pharm:' + dispatchId,
          notification_url: ARGENTINA_WEBHOOK_NOTIFICATION_URL,
          payer: {
            ...(payerEmail ? { email: payerEmail } : {}),
            ...(identification?.type && identification?.number
              ? { identification: { type: String(identification.type), number: String(identification.number) } }
              : {}),
          },
          metadata: {
            payment_type: 'pharmacy_consultation',
            dispatch_id: dispatchId,
            country_code: 'AR',
            checkout_channel: 'bricks',
          },
        }),
      })
      if (!response.ok) {
        const error = new Error('argentina_mercadopago_bricks_payment_unavailable')
        captureSentryException(error, {
          surface: 'mercadopago_argentina_broker',
          layer: 'server',
          owner: 'argentina_broker',
          runtimeEnv: locals.runtime?.env,
          tags: { country: 'AR', failure_stage: failureStage, provider_http_status: response.status },
        })
        return serviceUnavailable('argentina_mercadopago_bricks_payment_unavailable')
      }
      const createdPayment = await response.json() as MercadoPagoPayment
      const verifiedPayment = safePayment(createdPayment, dispatchId)
      if (!verifiedPayment) {
        return serviceUnavailable('argentina_mercadopago_bricks_response_invalid')
      }
      return jsonOk({ found: true, payment: verifiedPayment, currency: 'ARS' })
    }

    if (action === 'get_payment') {
      const paymentId = typeof body.paymentId === 'string' ? body.paymentId : ''
      if (!PAYMENT_ID.test(paymentId)) return badRequest('invalid_provider_payment_id')
      const response = await providerFetch('/v1/payments/' + encodeURIComponent(paymentId), token)
      if (response.status === 404) return jsonOk({ found: false })
      if (!response.ok) return serviceUnavailable('argentina_mercadopago_payment_lookup_unavailable')
      const payment = safePayment(await response.json() as MercadoPagoPayment, dispatchId)
      return payment ? jsonOk({ found: true, payment }) : jsonOk({ found: false })
    }

    if (action === 'search_payment') {
      const query = new URLSearchParams({
        external_reference: 'pharm:' + dispatchId,
        sort: 'date_created',
        criteria: 'desc',
        limit: '10',
      })
      const response = await providerFetch('/v1/payments/search?' + query.toString(), token)
      if (!response.ok) return serviceUnavailable('argentina_mercadopago_search_unavailable')
      const result = await response.json() as { results?: MercadoPagoPayment[] }
      const matches = (result.results ?? [])
        .map((payment) => safePayment(payment, dispatchId))
        .filter((payment): payment is NonNullable<ReturnType<typeof safePayment>> => payment !== null)

      const preferenceId = typeof body.preferenceId === 'string' ? body.preferenceId.trim() : ''
      if (matches.length === 0 && PREFERENCE_ID.test(preferenceId)) {
        const orderQuery = new URLSearchParams({ preference_id: preferenceId })
        const orderResponse = await providerFetch('/merchant_orders/search?' + orderQuery.toString(), token)
        if (orderResponse.ok) {
          const orderResult = await orderResponse.json() as {
            elements?: Array<{ payments?: Array<{ id?: string | number }> }>
          }
          const candidateIds = Array.from(new Set(
            (orderResult.elements ?? [])
              .flatMap((element) => element.payments ?? [])
              .map((entry) => (entry.id != null ? String(entry.id) : ''))
              .filter((id) => PAYMENT_ID.test(id)),
          )).slice(0, 5)
          for (const candidateId of candidateIds) {
            const paymentResponse = await providerFetch('/v1/payments/' + encodeURIComponent(candidateId), token)
            if (!paymentResponse.ok) continue
            const verified = safePayment(await paymentResponse.json() as MercadoPagoPayment, dispatchId)
            if (verified) matches.push(verified)
          }
        }
      }

      const selected = selectBestPharmacyPayment(matches)
      return selected ? jsonOk({ found: true, payment: selected }) : jsonOk({ found: false })
    }

    if (action === 'refund_payment') {
      failureStage = 'refund_payment'
      const paymentId = typeof body.paymentId === 'string' ? body.paymentId : ''
      const idempotencyKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : ''
      const amountMinor = Number(body.amountMinor)
      if (!PAYMENT_ID.test(paymentId)) return badRequest('invalid_provider_payment_id')
      if (!IDEMPOTENCY_KEY.test(idempotencyKey)) return badRequest('invalid_refund_idempotency_key')
      if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
        return badRequest('invalid_argentina_refund_amount')
      }

      // Verify ownership, ARS currency, and dispatch correlation directly with MLA before refunding.
      const lookupResponse = await providerFetch('/v1/payments/' + encodeURIComponent(paymentId), token)
      if (!lookupResponse.ok) {
        return serviceUnavailable('argentina_mercadopago_payment_lookup_unavailable')
      }
      const verified = safePayment(await lookupResponse.json() as MercadoPagoPayment, dispatchId)
      if (!verified) return badRequest('argentina_mercadopago_payment_mismatch')
      const totalMinor = Math.round(verified.transaction_amount * 100)
      if (amountMinor > totalMinor) return badRequest('argentina_mercadopago_refund_exceeds_payment')

      const refundResponse = await providerFetch(
        '/v1/payments/' + encodeURIComponent(paymentId) + '/refunds',
        token,
        {
          method: 'POST',
          headers: { 'X-Idempotency-Key': idempotencyKey },
          body: JSON.stringify({ amount: amountMinor / 100 }),
        },
      )
      const refundPayload = await refundResponse.json().catch(() => ({})) as {
        id?: string | number
        status?: string
        status_detail?: string | null
        amount?: number
      }
      if (!refundResponse.ok) {
        const error = new Error('argentina_mercadopago_refund_failed_' + refundResponse.status)
        captureSentryException(error, {
          surface: 'mercadopago_argentina_broker',
          layer: 'server',
          owner: 'argentina_broker',
          runtimeEnv: locals.runtime?.env,
          tags: { country: 'AR', failure_stage: failureStage, provider_http_status: refundResponse.status },
        })
        return serviceUnavailable('argentina_mercadopago_refund_failed_' + refundResponse.status)
      }
      return jsonOk({
        id: refundPayload.id == null ? null : String(refundPayload.id),
        status: typeof refundPayload.status === 'string' ? refundPayload.status : null,
        status_detail: typeof refundPayload.status_detail === 'string' ? refundPayload.status_detail : null,
        amount: typeof refundPayload.amount === 'number' ? refundPayload.amount : null,
      })
    }

    if (action === 'create_appointment_preference') {
      failureStage = 'create_appointment_preference'
      const amountMinor = Number(body.amountMinor)
      if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
        return badRequest('invalid_argentina_payment_amount')
      }
      const returnOrigin = normalizeWalletTopupReturnOrigin(body.returnBaseUrl)
      const appointmentType = typeof body.appointmentType === 'string' && body.appointmentType.trim()
        ? body.appointmentType.trim()
        : 'consultation'
      const response = await providerFetch('/checkout/preferences', token, {
        method: 'POST',
        body: JSON.stringify({
          items: [{
            title: 'AutaMedica - Consulta médica',
            description: `Consulta ${appointmentType} con revisión de cierre incluida si el caso lo requiere`,
            quantity: 1,
            unit_price: amountMinor / 100,
            currency_id: 'ARS',
          }],
          external_reference: 'apt:' + appointmentId,
          statement_descriptor: 'AUTAMEDICA',
          notification_url: ARGENTINA_WEBHOOK_NOTIFICATION_URL,
          back_urls: {
            success: `${returnOrigin}/patients/appointments?payment=success&appointmentId=${appointmentId}`,
            failure: `${returnOrigin}/patients/appointments?payment=failure&appointmentId=${appointmentId}`,
            pending: `${returnOrigin}/patients/appointments?payment=pending&appointmentId=${appointmentId}`,
          },
          auto_return: 'approved',
          metadata: {
            payment_type: 'appointment',
            appointment_id: appointmentId,
            patient_id: patientId,
            doctor_id: doctorId,
            amount_cents: amountMinor,
            currency: 'ARS',
            country_code: 'AR',
            care_model: 'episode_safe_closure',
            ceeds_closure_included: true,
          },
        }),
      })
      if (!response.ok) {
        const error = new Error('argentina_mercadopago_checkout_unavailable')
        captureSentryException(error, {
          surface: 'mercadopago_argentina_broker',
          layer: 'server',
          owner: 'argentina_broker',
          runtimeEnv: locals.runtime?.env,
          tags: { country: 'AR', failure_stage: failureStage, provider_http_status: response.status },
        })
        return serviceUnavailable('argentina_mercadopago_checkout_unavailable')
      }
      const preference = await response.json() as { id?: string; init_point?: string }
      if (!preference.id || !preference.init_point?.startsWith('https://')) {
        return serviceUnavailable('argentina_mercadopago_preference_invalid')
      }
      return jsonOk({ id: preference.id, init_point: preference.init_point, currency: 'ARS' })
    }

    if (action === 'create_appointment_bricks_payment') {
      failureStage = 'create_appointment_bricks_payment'
      const amountMinor = Number(body.amountMinor)
      const idempotencyKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : ''
      if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
        return badRequest('invalid_argentina_payment_amount')
      }
      if (!IDEMPOTENCY_KEY.test(idempotencyKey)) {
        return badRequest('invalid_bricks_idempotency_key')
      }
      const parsed = parseSafeBricksFormData(body.bricksFormData)
      if (!parsed) {
        return badRequest('invalid_bricks_payment_data')
      }
      const fallbackPayerEmail = typeof body.payerEmail === 'string' && SIMPLE_EMAIL.test(body.payerEmail.trim())
        ? body.payerEmail.trim()
        : undefined
      const resolvedPayerEmail = parsed.payerEmail ?? fallbackPayerEmail
      const appointmentType = typeof body.appointmentType === 'string' && body.appointmentType.trim()
        ? body.appointmentType.trim()
        : 'consultation'

      const response = await providerFetch('/v1/payments', token, {
        method: 'POST',
        headers: { 'X-Idempotency-Key': idempotencyKey },
        body: JSON.stringify({
          transaction_amount: amountMinor / 100,
          currency_id: 'ARS',
          description: `AutaMedica - Consulta ${appointmentType}`,
          statement_descriptor: 'AUTAMEDICA',
          token: parsed.cardToken,
          payment_method_id: parsed.paymentMethodId,
          installments: parsed.installments,
          ...(parsed.issuerId ? { issuer_id: parsed.issuerId } : {}),
          external_reference: 'apt:' + appointmentId,
          notification_url: ARGENTINA_WEBHOOK_NOTIFICATION_URL,
          payer: {
            ...(resolvedPayerEmail ? { email: resolvedPayerEmail } : {}),
            ...(parsed.identification ? { identification: parsed.identification } : {}),
          },
          metadata: {
            payment_type: 'appointment',
            appointment_id: appointmentId,
            patient_id: patientId,
            doctor_id: doctorId,
            amount_cents: amountMinor,
            currency: 'ARS',
            country_code: 'AR',
            care_model: 'episode_safe_closure',
            ceeds_closure_included: true,
            checkout_channel: 'bricks',
          },
        }),
      })
      if (!response.ok) {
        const error = new Error('argentina_mercadopago_bricks_payment_unavailable')
        captureSentryException(error, {
          surface: 'mercadopago_argentina_broker',
          layer: 'server',
          owner: 'argentina_broker',
          runtimeEnv: locals.runtime?.env,
          tags: { country: 'AR', failure_stage: failureStage, provider_http_status: response.status },
        })
        return serviceUnavailable('argentina_mercadopago_bricks_payment_unavailable')
      }
      const createdPayment = await response.json() as MercadoPagoPayment
      const verifiedPayment = safeAppointmentPayment(
        createdPayment,
        appointmentId,
        patientId,
        doctorId,
        amountMinor,
      )
      if (!verifiedPayment) {
        return serviceUnavailable('argentina_mercadopago_bricks_response_invalid')
      }
      return jsonOk({ found: true, payment: verifiedPayment, currency: 'ARS' })
    }

    if (action === 'get_appointment_payment') {
      failureStage = 'get_appointment_payment'
      const paymentId = typeof body.paymentId === 'string' ? body.paymentId : ''
      if (!PAYMENT_ID.test(paymentId)) return badRequest('invalid_provider_payment_id')
      const response = await providerFetch('/v1/payments/' + encodeURIComponent(paymentId), token)
      if (response.status === 404) return jsonOk({ found: false })
      if (!response.ok) return serviceUnavailable('argentina_mercadopago_payment_lookup_unavailable')
      const payment = safeAppointmentPayment(
        await response.json() as MercadoPagoPayment,
        appointmentId,
        patientId,
        doctorId,
      )
      return payment ? jsonOk({ found: true, payment }) : jsonOk({ found: false })
    }

    if (action === 'search_appointment_payment') {
      failureStage = 'search_appointment_payment'
      const query = new URLSearchParams({
        external_reference: 'apt:' + appointmentId,
        sort: 'date_created',
        criteria: 'desc',
        limit: '10',
      })
      const response = await providerFetch('/v1/payments/search?' + query.toString(), token)
      if (!response.ok) return serviceUnavailable('argentina_mercadopago_search_unavailable')
      const result = await response.json() as { results?: MercadoPagoPayment[] }
      const matches = (result.results ?? [])
        .map((payment) => safeAppointmentPayment(payment, appointmentId, patientId, doctorId))
        .filter((payment): payment is NonNullable<ReturnType<typeof safeAppointmentPayment>> => payment !== null)
      const selected = selectBestPharmacyPayment(matches)
      return selected ? jsonOk({ found: true, payment: selected }) : jsonOk({ found: false })
    }

    if (action === 'create_wallet_topup_preference') {
      failureStage = 'create_wallet_topup_preference'
      const amountMinor = Number(body.amountMinor)
      const payerEmail = typeof body.payerEmail === 'string' ? body.payerEmail.trim() : ''
      if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
        return badRequest('invalid_argentina_payment_amount')
      }
      if (!SIMPLE_EMAIL.test(payerEmail)) {
        return badRequest('invalid_payer_email')
      }

      const returnOrigin = normalizeWalletTopupReturnOrigin(body.returnBaseUrl)
      const response = await providerFetch('/checkout/preferences', token, {
        method: 'POST',
        body: JSON.stringify({
          items: [{
            title: 'AutaMedica - Carga de Saldo',
            description: 'Carga de credito virtual en billetera para consultas medicas en AutaMedica',
            quantity: 1,
            unit_price: amountMinor / 100,
            currency_id: 'ARS',
          }],
          payer: {
            email: payerEmail,
          },
          external_reference: 'wallet_topup:' + patientId,
          statement_descriptor: 'AUTAMEDICA',
          notification_url: ARGENTINA_WEBHOOK_NOTIFICATION_URL,
          back_urls: {
            success: `${returnOrigin}/patients/appointments?payment=success&type=wallet_topup`,
            failure: `${returnOrigin}/patients/appointments?payment=failure&type=wallet_topup`,
            pending: `${returnOrigin}/patients/appointments?payment=pending&type=wallet_topup`,
          },
          auto_return: 'approved',
          metadata: {
            type: 'wallet_topup',
            payment_type: 'wallet_topup',
            patient_id: patientId,
            amount_cents: amountMinor,
            currency: 'ARS',
            country_code: 'AR',
          },
        }),
      })
      if (!response.ok) {
        const error = new Error('argentina_mercadopago_checkout_unavailable')
        captureSentryException(error, {
          surface: 'mercadopago_argentina_broker',
          layer: 'server',
          owner: 'argentina_broker',
          runtimeEnv: locals.runtime?.env,
          tags: { country: 'AR', failure_stage: failureStage, provider_http_status: response.status },
        })
        return serviceUnavailable('argentina_mercadopago_checkout_unavailable')
      }
      const preference = await response.json() as { id?: string; init_point?: string }
      if (!preference.id || !preference.init_point?.startsWith('https://')) {
        return serviceUnavailable('argentina_mercadopago_preference_invalid')
      }
      return jsonOk({ id: preference.id, init_point: preference.init_point, currency: 'ARS' })
    }

    if (action === 'create_wallet_topup_bricks_payment') {
      failureStage = 'create_wallet_topup_bricks_payment'
      const amountMinor = Number(body.amountMinor)
      const idempotencyKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : ''
      const payerEmail = typeof body.payerEmail === 'string' ? body.payerEmail.trim() : ''
      if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
        return badRequest('invalid_argentina_payment_amount')
      }
      if (!IDEMPOTENCY_KEY.test(idempotencyKey)) {
        return badRequest('invalid_bricks_idempotency_key')
      }
      const parsed = parseSafeBricksFormData(body.bricksFormData)
      if (!parsed) {
        return badRequest('invalid_bricks_payment_data')
      }
      const resolvedPayerEmail = parsed.payerEmail ?? (SIMPLE_EMAIL.test(payerEmail) ? payerEmail : '')
      if (!resolvedPayerEmail) {
        return badRequest('invalid_payer_email')
      }

      const response = await providerFetch('/v1/payments', token, {
        method: 'POST',
        headers: { 'X-Idempotency-Key': idempotencyKey },
        body: JSON.stringify({
          transaction_amount: amountMinor / 100,
          currency_id: 'ARS',
          description: 'AutaMedica - Carga de Saldo',
          statement_descriptor: 'AUTAMEDICA',
          token: parsed.cardToken,
          payment_method_id: parsed.paymentMethodId,
          installments: parsed.installments,
          ...(parsed.issuerId ? { issuer_id: parsed.issuerId } : {}),
          external_reference: 'wallet_topup:' + patientId,
          notification_url: ARGENTINA_WEBHOOK_NOTIFICATION_URL,
          payer: {
            email: resolvedPayerEmail,
            ...(parsed.identification ? { identification: parsed.identification } : {}),
          },
          metadata: {
            type: 'wallet_topup',
            payment_type: 'wallet_topup',
            patient_id: patientId,
            amount_cents: amountMinor,
            currency: 'ARS',
            country_code: 'AR',
            checkout_channel: 'bricks',
          },
        }),
      })
      if (!response.ok) {
        const error = new Error('argentina_mercadopago_bricks_payment_unavailable')
        captureSentryException(error, {
          surface: 'mercadopago_argentina_broker',
          layer: 'server',
          owner: 'argentina_broker',
          runtimeEnv: locals.runtime?.env,
          tags: { country: 'AR', failure_stage: failureStage, provider_http_status: response.status },
        })
        return serviceUnavailable('argentina_mercadopago_bricks_payment_unavailable')
      }
      const createdPayment = await response.json() as MercadoPagoPayment
      const verifiedPayment = safeWalletTopupPayment(createdPayment, patientId)
      if (!verifiedPayment) {
        return serviceUnavailable('argentina_mercadopago_bricks_response_invalid')
      }
      return jsonOk({ found: true, payment: verifiedPayment, currency: 'ARS' })
    }

    if (action === 'get_wallet_topup_payment') {
      failureStage = 'get_wallet_topup_payment'
      const paymentId = typeof body.paymentId === 'string' ? body.paymentId : ''
      if (!PAYMENT_ID.test(paymentId)) return badRequest('invalid_provider_payment_id')
      const response = await providerFetch('/v1/payments/' + encodeURIComponent(paymentId), token)
      if (response.status === 404) return jsonOk({ found: false })
      if (!response.ok) return serviceUnavailable('argentina_mercadopago_payment_lookup_unavailable')
      const payment = safeWalletTopupPayment(await response.json() as MercadoPagoPayment, patientId)
      return payment ? jsonOk({ found: true, payment }) : jsonOk({ found: false })
    }

    if (action === 'search_wallet_topup_payment') {
      failureStage = 'search_wallet_topup_payment'
      const query = new URLSearchParams({
        external_reference: 'wallet_topup:' + patientId,
        sort: 'date_created',
        criteria: 'desc',
        limit: '10',
      })
      const response = await providerFetch('/v1/payments/search?' + query.toString(), token)
      if (!response.ok) return serviceUnavailable('argentina_mercadopago_search_unavailable')
      const result = await response.json() as { results?: MercadoPagoPayment[] }
      const matches = (result.results ?? [])
        .map((payment) => safeWalletTopupPayment(payment, patientId))
        .filter((payment): payment is NonNullable<ReturnType<typeof safeWalletTopupPayment>> => payment !== null)
      const selected = matches.find((payment) => !['rejected', 'cancelled'].includes(payment.status)) ?? matches[0]
      return selected
        ? jsonOk({ found: true, payment: selected, payments: matches })
        : jsonOk({ found: false, payments: [] })
    }

    return badRequest('unsupported_argentina_broker_action')
  } catch (error) {
    captureSentryException(error, { surface: 'mercadopago_argentina_broker', layer: 'server', owner: 'argentina_broker', runtimeEnv: locals.runtime?.env, tags: { country: 'AR', failure_stage: failureStage }, fingerprint: ['mercadopago-argentina-broker', failureStage] })
    return internalError('argentina_mercadopago_broker_failed')
  }
}
