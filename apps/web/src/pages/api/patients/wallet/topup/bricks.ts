import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import {
  badRequest,
  conflict,
  internalError,
  jsonOk,
  serviceUnavailable,
  unauthorized,
} from '@/lib/api-helpers'
import { resolvePatientContext } from '@/lib/patients/api/patient-context'
import { createAstroAdminClient } from '@/lib/supabase'
import {
  ARGENTINA_MERCADOPAGO_BROKER_PATH,
  ARGENTINA_MERCADOPAGO_BROKER_URL,
  resolveBillingCurrency,
} from '@/lib/payments/billing-currency'
import { createMercadoPagoBrokerHeaders } from '@/lib/payments/mercadopago-broker-signature'
import { getOperationalPaymentSwitches } from '@/lib/payments/operational-switches'
import {
  reconcileWalletTopupPayment,
  type VerifiedWalletTopupProviderPayment,
} from '@/lib/payments/wallet-topup-reconciliation'
import { captureSentryException } from '@/lib/observability/sentry'

export const prerender = false

const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{16,96}$/

interface PatientCurrencyRow {
  id: string
  care_country: string | null
}

interface StoredWalletRow {
  currency: string | null
}

export const POST: APIRoute = async ({ request, locals }) => {
  const context = await resolvePatientContext(request, locals)
  if (!context) return unauthorized()

  let failureStage = 'initialize'
  let brokerHttpStatus: number | null = null

  try {
    const body = await request.json().catch(() => null)
    const amount = Number(body?.amount)
    const idempotencyKey = typeof body?.idempotencyKey === 'string' ? body.idempotencyKey.trim() : ''
    const formData =
      body?.formData && typeof body.formData === 'object' && !Array.isArray(body.formData)
        ? body.formData as Record<string, unknown>
        : null

    if (!Number.isFinite(amount) || amount <= 0) {
      return badRequest('invalid_amount')
    }
    const amountCents = Math.round(amount * 100)
    if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
      return badRequest('invalid_amount')
    }
    if (!IDEMPOTENCY_KEY.test(idempotencyKey)) {
      return badRequest('invalid_bricks_idempotency_key')
    }
    if (
      !formData ||
      typeof formData.token !== 'string' ||
      !formData.token.trim() ||
      typeof formData.payment_method_id !== 'string' ||
      !formData.payment_method_id.trim()
    ) {
      return badRequest('invalid_bricks_payment_data')
    }

    const admin = createAstroAdminClient(locals.runtime?.env) as unknown as SupabaseClient
    const switches = await getOperationalPaymentSwitches(admin).catch(() => null)
    if (!switches?.global_pix_mp_payments_enabled) {
      return serviceUnavailable('global_pix_mp_payments_disabled')
    }

    failureStage = 'resolve_wallet_currency'
    const [
      { data: patient, error: patientError },
      { data: storedWallet, error: storedWalletError },
      { data: profile, error: profileError },
    ] = await Promise.all([
      admin
        .from('patients')
        .select('id, care_country')
        .eq('id', context.patientId)
        .maybeSingle(),
      admin
        .from('patient_wallets' as never)
        .select('currency')
        .eq('patient_id', context.patientId)
        .maybeSingle(),
      admin
        .from('profiles')
        .select('email')
        .eq('user_id', context.userId)
        .maybeSingle(),
    ])

    if (patientError) throw patientError
    if (storedWalletError) throw storedWalletError

    const patientData = patient as PatientCurrencyRow | null
    const walletData = storedWallet as StoredWalletRow | null
    const resolved = resolveBillingCurrency({
      patientCareCountry: patientData?.care_country ?? context.careCountry,
      walletCurrency: walletData?.currency,
    })

    if (!resolved.ok || !('currency' in resolved)) {
      const errorCode = 'error' in resolved ? resolved.error : 'billing_currency_unresolved'
      return conflict(errorCode)
    }
    if (resolved.currency !== 'ARS' || (body?.currency != null && body.currency !== 'ARS')) {
      return conflict('billing_currency_conflict')
    }

    const payerEmail = typeof profile?.email === 'string' ? profile.email.trim() : ''
    if (profileError || !payerEmail) {
      return badRequest('patient_email_not_found')
    }

    failureStage = 'argentina_wallet_bricks_broker_signature'
    const safeFormData: Record<string, unknown> = {
      token: String(formData.token).trim(),
      payment_method_id: String(formData.payment_method_id).trim(),
      installments: typeof formData.installments === 'number' ? formData.installments : 1,
      ...(formData.issuer_id != null ? { issuer_id: formData.issuer_id } : {}),
      ...(formData.payer && typeof formData.payer === 'object' ? { payer: formData.payer } : {}),
    }

    const brokerBody = JSON.stringify({
      action: 'create_wallet_topup_bricks_payment',
      patientId: context.patientId,
      amountMinor: amountCents,
      payerEmail,
      idempotencyKey,
      bricksFormData: safeFormData,
    })

    const brokerHeaders = await createMercadoPagoBrokerHeaders(
      'POST',
      ARGENTINA_MERCADOPAGO_BROKER_PATH,
      brokerBody,
      locals.runtime?.env,
    )

    failureStage = 'argentina_wallet_bricks_broker_http'
    const brokerResponse = await fetch(ARGENTINA_MERCADOPAGO_BROKER_URL, {
      method: 'POST',
      headers: brokerHeaders,
      body: brokerBody,
      signal: AbortSignal.timeout(18000),
    })

    if (!brokerResponse.ok) {
      brokerHttpStatus = brokerResponse.status
      return serviceUnavailable('argentina_wallet_topup_broker_unavailable')
    }

    failureStage = 'argentina_wallet_bricks_broker_response'
    const brokerResult = await brokerResponse.json() as {
      success?: boolean
      data?: { found?: boolean; payment?: VerifiedWalletTopupProviderPayment }
    }
    const verifiedPayment = brokerResult.data?.payment
    if (brokerResult.success !== true || !verifiedPayment) {
      return serviceUnavailable('argentina_wallet_topup_broker_response_invalid')
    }

    failureStage = 'reconcile_wallet_bricks_payment'
    const reconciled = await reconcileWalletTopupPayment(admin, verifiedPayment, {
      expectedCurrency: 'ARS',
      requireExternalReference: true,
      requireMetadataAmount: true,
    })

    return jsonOk({
      status: verifiedPayment.status,
      paymentId: String(verifiedPayment.id),
      amountCents,
      currency: 'ARS',
      credited: reconciled.credited,
      reconciled: reconciled.handled,
    })
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'unknown'
    logger.error('[patients/wallet/topup/bricks] POST error', {
      failureStage,
      reason,
      brokerHttpStatus: brokerHttpStatus ?? undefined,
    })
    captureSentryException(error, {
      surface: 'wallet_topup_bricks',
      layer: 'server',
      owner: 'patients_wallet_topup_bricks',
      runtimeEnv: locals.runtime?.env,
      tags: {
        country: 'AR',
        failure_stage: failureStage,
        broker_http_status: brokerHttpStatus ? String(brokerHttpStatus) : 'none',
      },
      fingerprint: ['wallet-topup-bricks', 'AR', failureStage],
    })
    if (reason === 'mercadopago_broker_signing_secret_missing') {
      return serviceUnavailable(reason)
    }
    return internalError('failed_to_process_wallet_topup_bricks')
  }
}
