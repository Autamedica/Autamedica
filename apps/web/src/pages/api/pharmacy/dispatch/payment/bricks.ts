import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { badRequest, conflict, internalError, jsonFail, jsonOk, serviceUnavailable, unauthorized } from '@/lib/api-helpers'
import { createAstroAdminClient } from '@/lib/supabase'
import { createMercadoPagoBrokerHeaders } from '@/lib/payments/mercadopago-broker-signature'
import { authorizePharmacyPaymentRequest, hasSecureGuestPaymentSecret } from '@/lib/pharmacy/payments/guest-payment-access'
import {
  reconcilePharmacyProviderPayment,
  type VerifiedPharmacyProviderPayment,
} from '@/lib/pharmacy/payments/referral-finance'
import { logger } from '@autamedica/shared'
import { captureSentryException } from '@/lib/observability/sentry'
import { mixedWalletService } from '@/lib/payments/mixed-wallet.service'

const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{16,96}$/

interface BricksPricingConfigRow {
  country_code: string
  currency: string
  consultation_price_minor: number
  doctor_fee_minor: number
}

interface BricksDispatchQuoteRow {
  doctor_fee_minor: number | null
  price_minor: number | null
  currency: string | null
  status?: string | null
}

function bricksQuotePriceChangedConflict(
  currency: string,
  quotedPriceMinor: number,
  currentPriceMinor: number,
): Response {
  return jsonFail('CONFLICT', 'pharmacy_quote_price_changed', 409, {
    action: 'reconfirm_price',
    requiresReconfirmation: true,
    currency,
    quotedPriceMinor,
    currentPriceMinor,
  })
}

async function reconcileArBricksQuote(
  admin: SupabaseClient,
  dispatch: { id: string; status: string },
  pricing: BricksPricingConfigRow,
  quote: BricksDispatchQuoteRow | null,
  requestedCurrency: unknown,
): Promise<{ ok: true } | { ok: false; response: Response }> {
  const activePriceMinor = Number(pricing.consultation_price_minor)
  const activeDoctorFeeMinor = Number(pricing.doctor_fee_minor)
  if (
    !Number.isFinite(activePriceMinor) || activePriceMinor <= 0 ||
    !Number.isFinite(activeDoctorFeeMinor) || activeDoctorFeeMinor <= 0
  ) {
    return { ok: false, response: serviceUnavailable('pharmacy_dispatch_pricing_not_configured') }
  }
  if (pricing.currency !== 'ARS' || (requestedCurrency != null && requestedCurrency !== 'ARS')) {
    return { ok: false, response: conflict('billing_currency_conflict') }
  }
  if (!quote) {
    return { ok: false, response: serviceUnavailable('pharmacy_country_quote_not_verified') }
  }
  const quoteCurrency = typeof quote.currency === 'string' ? quote.currency.trim() : ''
  if (!quoteCurrency) {
    return { ok: false, response: serviceUnavailable('pharmacy_country_quote_not_verified') }
  }
  if (quoteCurrency !== 'ARS') {
    return { ok: false, response: conflict('billing_currency_conflict') }
  }
  const quotedPriceMinor = quote.price_minor == null ? Number.NaN : Number(quote.price_minor)
  if (!Number.isFinite(quotedPriceMinor) || quotedPriceMinor <= 0) {
    return { ok: false, response: serviceUnavailable('pharmacy_country_quote_not_verified') }
  }
  if (quotedPriceMinor !== activePriceMinor) {
    return {
      ok: false,
      response: bricksQuotePriceChangedConflict('ARS', quotedPriceMinor, activePriceMinor),
    }
  }
  const quotedDoctorFeeMinor = quote.doctor_fee_minor == null ? null : Number(quote.doctor_fee_minor)
  if (quotedDoctorFeeMinor === activeDoctorFeeMinor) {
    return { ok: true }
  }
  if (!['pending_payment', 'searching'].includes(dispatch.status)) {
    return { ok: false, response: serviceUnavailable('pharmacy_country_quote_not_verified') }
  }
  const baseRequote = admin
    .from('pharmacy_dispatch_requests')
    .update({
      doctor_fee_minor: activeDoctorFeeMinor,
      doctor_fee_brl: null,
    })
    .eq('id', dispatch.id)
    .eq('care_country', 'AR')
    .eq('currency', 'ARS')
    .eq('price_minor', activePriceMinor)
    .eq('status', dispatch.status)
  const { data: requoted, error: requoteError } = await (
    quotedDoctorFeeMinor == null
      ? baseRequote.is('doctor_fee_minor', null)
      : baseRequote.eq('doctor_fee_minor', quotedDoctorFeeMinor)
  )
    .select('doctor_fee_minor,price_minor,currency')
    .maybeSingle()
  if (requoteError) throw requoteError
  if (requoted) {
    const requotedMatches =
      requoted.currency === 'ARS' &&
      Number(requoted.price_minor) === activePriceMinor &&
      Number(requoted.doctor_fee_minor) === activeDoctorFeeMinor
    if (requotedMatches) {
      logger.info('[pharmacy-payment/bricks] Reconciled stale internal doctor fee quote', {
        country: 'AR',
        currency: 'ARS',
        priceMinor: activePriceMinor,
        previousDoctorFeeMinor: quotedDoctorFeeMinor,
        doctorFeeMinor: activeDoctorFeeMinor,
      })
      return { ok: true }
    }
  }
  const { data: latestQuote, error: latestQuoteError } = await admin
    .from('pharmacy_dispatch_requests')
    .select('doctor_fee_minor,price_minor,currency,status')
    .eq('id', dispatch.id)
    .maybeSingle()
  if (latestQuoteError) throw latestQuoteError
  if (!latestQuote) {
    return { ok: false, response: serviceUnavailable('pharmacy_country_quote_not_verified') }
  }
  const latestCurrency = typeof latestQuote.currency === 'string' ? latestQuote.currency.trim() : ''
  if (latestCurrency && latestCurrency !== 'ARS') {
    return { ok: false, response: conflict('billing_currency_conflict') }
  }
  const latestPriceMinor = latestQuote.price_minor == null ? Number.NaN : Number(latestQuote.price_minor)
  if (Number.isFinite(latestPriceMinor) && latestPriceMinor > 0 && latestPriceMinor !== activePriceMinor) {
    return {
      ok: false,
      response: bricksQuotePriceChangedConflict('ARS', latestPriceMinor, activePriceMinor),
    }
  }
  if (
    latestCurrency === 'ARS' &&
    latestPriceMinor === activePriceMinor &&
    Number(latestQuote.doctor_fee_minor) === activeDoctorFeeMinor &&
    ['pending_payment', 'searching'].includes(String(latestQuote.status ?? ''))
  ) {
    return { ok: true }
  }
  return { ok: false, response: serviceUnavailable('pharmacy_country_quote_not_verified') }
}

async function readArgentinaBrokerErrorCode(response: Response): Promise<string | null> {
  const payload = await response.clone().json().catch(() => null) as {
    error?: { code?: unknown; message?: unknown }
  } | null
  const code = payload?.error?.message ?? payload?.error?.code
  return typeof code === 'string' && /^[a-z0-9_]{2,80}$/i.test(code) ? code : null
}

export const POST: APIRoute = async ({ request, locals }) => {
  let admin: SupabaseClient | null = null
  let initializedPaymentId: string | null = null
  let reservedWalletId: string | null = null
  let failureStage = 'initialize'
  let brokerHttpStatus: number | null = null
  let brokerErrorCode: string | null = null

  try {
    admin = createAstroAdminClient(locals.runtime?.env) as unknown as SupabaseClient
    if (!hasSecureGuestPaymentSecret(locals.runtime?.env)) {
      return serviceUnavailable('pharmacy_checkout_guest_security_not_configured')
    }

    const body = await request.json().catch(() => null)
    // Optional client confirmation is a constraint, never the source of pricing.
    const expectedExternal = body?.expectedExternalAmountCents
    const requestId = typeof body?.requestId === 'string' ? body.requestId : ''
    const token = typeof body?.accessToken === 'string' ? body.accessToken : ''
    const idempotencyKey = typeof body?.idempotencyKey === 'string' ? body.idempotencyKey.trim() : ''
    const formData = body?.formData && typeof body.formData === 'object' && !Array.isArray(body.formData)
      ? body.formData as Record<string, unknown>
      : null

    if (!IDEMPOTENCY_KEY.test(idempotencyKey)) {
      return badRequest('invalid_bricks_idempotency_key')
    }
    if (!formData || typeof formData.token !== 'string' || !formData.token.trim() || typeof formData.payment_method_id !== 'string' || !formData.payment_method_id.trim()) {
      return badRequest('invalid_bricks_payment_data')
    }

    failureStage = 'authorize_dispatch'
    const authHeader = request.headers.get('authorization')
    const dispatch = authHeader
      ? await authorizePharmacyPaymentRequest(admin, requestId, token, locals.runtime?.env, authHeader)
      : await authorizePharmacyPaymentRequest(admin, requestId, token, locals.runtime?.env)
    if (!dispatch) return unauthorized('pharmacy_request_token_required')
    if (dispatch.care_country !== 'AR' || dispatch.tier_requested !== 'general') {
      return badRequest('pharmacy_bricks_available_for_ar_general_only')
    }
    if (!['pending_payment', 'searching', 'matched', 'in_call'].includes(dispatch.status)) {
      return badRequest('pharmacy_payment_request_not_payable')
    }

    const { data: pricing, error: pricingError } = await (admin as any)
      .from('pharmacy_dispatch_pricing_configs')
      .select('country_code,currency,consultation_price_minor,doctor_fee_minor,partner_commission_minor,require_payment_before_dispatch')
      .eq('country_code', 'AR')
      .maybeSingle()
    if (pricingError || !pricing) return serviceUnavailable('pharmacy_dispatch_pricing_not_configured')

    const { data: quote, error: quoteError } = await admin
      .from('pharmacy_dispatch_requests')
      .select('doctor_fee_minor,price_minor,currency')
      .eq('id', dispatch.id)
      .maybeSingle()
    if (quoteError) throw quoteError

    failureStage = 'reconcile_dispatch_quote'
    const quoteCheck = await reconcileArBricksQuote(
      admin,
      { id: dispatch.id, status: dispatch.status },
      pricing as BricksPricingConfigRow,
      quote as BricksDispatchQuoteRow | null,
      body?.currency,
    )
    if (quoteCheck.ok === false) return quoteCheck.response
    failureStage = 'payment_initialization'

    // Server-authoritative amount only; never accept or trust client-supplied amount/currency.
    const amountCents = Number(pricing.consultation_price_minor)
    const currency = 'ARS' as const

    const sessionUserId = (locals as { user?: { id?: string } }).user?.id ?? locals.session?.user?.id ?? null
    if (sessionUserId && dispatch.requested_by_user_id && sessionUserId !== dispatch.requested_by_user_id) {
      return unauthorized('pharmacy_dispatch_session_mismatch')
    }
    const walletPatientId = dispatch.patient_id && dispatch.requested_by_user_id ? dispatch.patient_id : null

    const { data: existing, error: existingError } = await admin
      .from('pharmacy_dispatch_payments')
      .select('id,status,amount_minor,wallet_credit_cents,external_amount_minor,wallet_reservation_id,currency,provider,provider_payment_id,metadata')
      .eq('dispatch_request_id', dispatch.id)
      .maybeSingle()
    if (existingError) throw existingError

    if (existing) {
      if (existing.currency !== currency) {
        return conflict('billing_currency_conflict')
      }
      if (existing.amount_minor !== amountCents) {
        return bricksQuotePriceChangedConflict(currency, Number(existing.amount_minor), amountCents)
      }
      const existingWalletApplied = Number((existing as { wallet_credit_cents?: number | null }).wallet_credit_cents ?? 0)
      const existingExternalMinor = typeof (existing as { external_amount_minor?: number | null }).external_amount_minor === 'number'
        ? Number((existing as { external_amount_minor?: number | null }).external_amount_minor)
        : Math.max(0, amountCents - existingWalletApplied)
      if (existing.status === 'approved') {
        return jsonOk({
          status: 'approved',
          paymentId: existing.provider_payment_id ?? null,
          amountCents: existing.provider === 'autamedica_wallet' ? 0 : existingExternalMinor,
          totalAmountCents: amountCents,
          walletAppliedCents: existingWalletApplied,
          externalAmountCents: existing.provider === 'autamedica_wallet' ? 0 : existingExternalMinor,
          currency,
          fundedByCredit: existing.provider === 'autamedica_wallet',
          idempotentReplay: true,
        })
      }
      const existingMeta = existing.metadata && typeof existing.metadata === 'object'
        ? existing.metadata as Record<string, unknown>
        : {}
      if (existingMeta.bricks_idempotency_key === idempotencyKey && existing.provider_payment_id) {
        return jsonOk({
          status: existing.status,
          paymentId: existing.provider_payment_id,
          amountCents: existingExternalMinor,
          totalAmountCents: amountCents,
          walletAppliedCents: existingWalletApplied,
          externalAmountCents: existingExternalMinor,
          currency,
          idempotentReplay: true,
        })
      }
      if (existing.status === 'initializing') {
        return serviceUnavailable('checkout_already_initializing')
      }
      if (existing.status === 'pending' && existing.provider_payment_id) {
        return jsonOk({
          status: existing.status,
          paymentId: existing.provider_payment_id,
          amountCents: existingExternalMinor,
          totalAmountCents: amountCents,
          walletAppliedCents: existingWalletApplied,
          externalAmountCents: existingExternalMinor,
          currency,
          idempotentReplay: true,
        })
      }
    }

    let walletAppliedCents = 0
    let externalAmountCents = amountCents
    let walletReservationId: string | null = null

    if (walletPatientId) {
      failureStage = 'mixed_wallet_quote'
      const quote = await mixedWalletService.quotePayment(admin, {
        patientId: walletPatientId,
        totalAmountCents: amountCents,
        currency,
        paymentDomain: 'pharmacy_dispatch',
        targetId: dispatch.id,
      })
      if (!quote.ok) {
        return conflict(quote.error ?? 'billing_currency_conflict')
      }
      if (expectedExternal != null && (!quote.schemaAvailable || expectedExternal !== quote.externalAmountCents)) {
        return conflict('pharmacy_wallet_quote_changed')
      }
      if (quote.mode === 'wallet_full') {
        failureStage = 'full_wallet_dispatch_payment'
        const fullPay = await mixedWalletService.payDispatchWithWallet(admin, {
          dispatchRequestId: dispatch.id,
          patientId: walletPatientId,
          idempotencyKey: `patient_wallet_dispatch_payment:${dispatch.id}`,
        })
        if (fullPay.success && fullPay.dispatchPaymentId) {
          return jsonOk({
            status: 'approved',
            paymentId: fullPay.dispatchPaymentId,
            fundedByCredit: true,
            fundingSource: 'patient_wallet',
            amountCents: 0,
            totalAmountCents: amountCents,
            walletAppliedCents: amountCents,
            externalAmountCents: 0,
            remainingWalletCents: fullPay.newAvailableCreditCents,
            currency,
            reconciled: true,
          })
        }
        return conflict('pharmacy_wallet_quote_changed')
      }

      failureStage = 'mixed_wallet_reserve'
      const reservation = await mixedWalletService.reserveForPayment(admin, {
        patientId: walletPatientId,
        paymentDomain: 'pharmacy_dispatch',
        targetId: dispatch.id,
        totalAmountCents: amountCents,
        currency,
        idempotencyKey: `bricks_wallet:${dispatch.id}:${idempotencyKey}`,
      })
      if (!reservation.ok) {
        return conflict(reservation.error ?? 'billing_currency_conflict')
      }
      if (expectedExternal != null && (!reservation.schemaAvailable ||
        reservation.externalAmountCents !== expectedExternal ||
        reservation.walletAppliedCents + reservation.externalAmountCents !== amountCents ||
        (reservation.walletAppliedCents > 0 && (!reservation.reservationId || reservation.reservationStatus !== 'reserved'))
      )) {
        if (reservation.reservationId && !reservation.idempotent) {
          await mixedWalletService.releaseReservation(admin, reservation.reservationId, 'wallet_quote_changed')
        }
        return conflict('pharmacy_wallet_quote_changed')
      }
      if (reservation.mode === 'wallet_full' && reservation.reservationId) {
        await mixedWalletService.releaseReservation(admin, reservation.reservationId, 'upgraded_to_full_wallet')
        const fullPay = await mixedWalletService.payDispatchWithWallet(admin, {
          dispatchRequestId: dispatch.id,
          patientId: walletPatientId,
          idempotencyKey: `patient_wallet_dispatch_payment:${dispatch.id}`,
        })
        if (fullPay.success && fullPay.dispatchPaymentId) {
          return jsonOk({
            status: 'approved',
            paymentId: fullPay.dispatchPaymentId,
            fundedByCredit: true,
            fundingSource: 'patient_wallet',
            amountCents: 0,
            totalAmountCents: amountCents,
            walletAppliedCents: amountCents,
            externalAmountCents: 0,
            remainingWalletCents: fullPay.newAvailableCreditCents,
            currency,
            reconciled: true,
          })
        }
        return conflict('pharmacy_wallet_quote_changed')
      }
      walletAppliedCents = reservation.walletAppliedCents
      externalAmountCents = reservation.externalAmountCents
      walletReservationId = reservation.reservationId
      // Until we claim the payment row, an existing reservation may belong to a concurrent attempt.
      reservedWalletId = reservation.idempotent ? null : reservation.reservationId
    } else if (expectedExternal != null && expectedExternal !== amountCents) {
      return conflict('pharmacy_wallet_quote_changed')
    }

    if (existing) {
      const existingMeta = existing.metadata && typeof existing.metadata === 'object'
        ? existing.metadata as Record<string, unknown>
        : {}
      const { data: claimed, error: claimError } = await admin
        .from('pharmacy_dispatch_payments')
        .update({
          status: 'initializing',
          provider: 'mercadopago',
          ...(walletAppliedCents > 0 ? {
            wallet_credit_cents: walletAppliedCents,
            external_amount_minor: externalAmountCents,
            wallet_reservation_id: walletReservationId,
          } : {}),
          metadata: {
            ...existingMeta,
            payment_mode: 'mercadopago_bricks',
            manual_approval_pending: false,
            bricks_idempotency_key: idempotencyKey,
            ...(walletAppliedCents > 0 ? {
              wallet_credit_cents: walletAppliedCents,
              external_amount_minor: externalAmountCents,
              wallet_reservation_id: walletReservationId,
            } : {}),
          },
        })
        .eq('id', existing.id)
        .eq('status', existing.status)
        .select('id')
        .maybeSingle()
      if (claimError) throw claimError
      if (!claimed) {
        if (reservedWalletId) {
          await mixedWalletService.releaseReservation(admin, reservedWalletId, 'checkout_already_initializing').catch(() => {})
          reservedWalletId = null
        }
        return serviceUnavailable('checkout_already_initializing')
      }
      initializedPaymentId = existing.id
    } else {
      const { data: created, error: createError } = await admin
        .from('pharmacy_dispatch_payments')
        .insert({
          dispatch_request_id: dispatch.id,
          amount_minor: amountCents,
          ...(walletAppliedCents > 0 ? {
            wallet_credit_cents: walletAppliedCents,
            external_amount_minor: externalAmountCents,
            wallet_reservation_id: walletReservationId,
          } : {}),
          currency,
          metadata: {
            payment_type: 'pharmacy_consultation',
            dispatch_id: dispatch.id,
            payment_mode: 'mercadopago_bricks',
            bricks_idempotency_key: idempotencyKey,
            ...(walletAppliedCents > 0 ? {
              wallet_credit_cents: walletAppliedCents,
              external_amount_minor: externalAmountCents,
              wallet_reservation_id: walletReservationId,
            } : {}),
          },
          status: 'initializing',
          provider: 'mercadopago',
        })
        .select('id')
        .single()
      if (createError?.code === '23505') {
        if (reservedWalletId) {
          await mixedWalletService.releaseReservation(admin, reservedWalletId, 'checkout_already_initializing').catch(() => {})
          reservedWalletId = null
        }
        return serviceUnavailable('checkout_already_initializing')
      }
      if (createError || !created) throw createError ?? new Error('payment_row_creation_failed')
      initializedPaymentId = created.id
    }

    reservedWalletId = walletReservationId
    failureStage = 'argentina_bricks_broker_signature'
    const brokerPath = '/api/ops/mercadopago/argentina-broker'
    const safeFormData: Record<string, unknown> = {
      token: String(formData.token).trim(),
      payment_method_id: String(formData.payment_method_id).trim(),
      installments: typeof formData.installments === 'number' ? formData.installments : 1,
      ...(formData.issuer_id != null ? { issuer_id: formData.issuer_id } : {}),
      ...(formData.payer && typeof formData.payer === 'object' ? { payer: formData.payer } : {}),
    }
    const brokerBody = JSON.stringify({
      action: 'create_bricks_payment',
      dispatchId: dispatch.id,
      amountMinor: externalAmountCents,
      idempotencyKey,
      bricksFormData: safeFormData,
    })
    const brokerHeaders = await createMercadoPagoBrokerHeaders(
      'POST',
      brokerPath,
      brokerBody,
      locals.runtime?.env,
    )

    failureStage = 'argentina_bricks_broker_http'
    const brokerResponse = await fetch('https://empresa.autamedica.com' + brokerPath, {
      method: 'POST',
      headers: brokerHeaders,
      body: brokerBody,
      signal: AbortSignal.timeout(18000),
    })
    if (!brokerResponse.ok) {
      brokerHttpStatus = brokerResponse.status
      brokerErrorCode = await readArgentinaBrokerErrorCode(brokerResponse)
      throw new Error('argentina_bricks_broker_unavailable')
    }

    failureStage = 'argentina_bricks_broker_response'
    const brokerResult = await brokerResponse.json() as {
      success?: boolean
      data?: { found?: boolean; payment?: VerifiedPharmacyProviderPayment }
    }
    const verifiedPayment = brokerResult.data?.payment
    if (brokerResult.success !== true || !verifiedPayment) {
      throw new Error('argentina_bricks_payment_invalid')
    }

    // Never trust client return status alone; reconcile through the shared server-side ledger function.
    failureStage = 'reconcile_bricks_payment'
    const reconciled = await reconcilePharmacyProviderPayment(admin, verifiedPayment)
    const { data: latestRow } = await admin
      .from('pharmacy_dispatch_payments')
      .select('status,provider_payment_id')
      .eq('dispatch_request_id', dispatch.id)
      .maybeSingle()

    const resolvedStatus = latestRow?.status ?? (verifiedPayment.status === 'approved' ? 'pending' : verifiedPayment.status)
    let walletReleased = false
    if (reservedWalletId && ['rejected', 'cancelled', 'failed'].includes(resolvedStatus)) {
      const rel = await mixedWalletService.releaseReservation(
        admin,
        reservedWalletId,
        `bricks_${resolvedStatus}`,
      ).catch(() => null)
      walletReleased = rel?.released === true
    }
    reservedWalletId = null

    return jsonOk({
      status: resolvedStatus,
      paymentId: latestRow?.provider_payment_id ?? String(verifiedPayment.id),
      amountCents: externalAmountCents,
      totalAmountCents: amountCents,
      walletAppliedCents,
      externalAmountCents,
      walletReleased,
      currency,
      reconciled: reconciled.handled,
    })
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'unknown'
    logger.error('[pharmacy-payment/bricks] Could not process Bricks payment', {
      reason,
      failureStage,
      paymentIdPresent: Boolean(initializedPaymentId),
      brokerHttpStatus: brokerHttpStatus ?? undefined,
      brokerErrorCode: brokerErrorCode ?? undefined,
    })
    captureSentryException(error, {
      surface: 'pharmacy_payment_bricks',
      layer: 'server',
      owner: 'pharmacy_dispatch_payment_bricks',
      runtimeEnv: locals.runtime?.env,
      tags: {
        country: 'AR',
        failure_stage: failureStage,
        broker_http_status: brokerHttpStatus ? String(brokerHttpStatus) : 'none',
        broker_error_code: brokerErrorCode ?? 'none',
      },
      fingerprint: ['pharmacy-payment-bricks', 'AR', failureStage],
    })
    if (admin && reservedWalletId) {
      await mixedWalletService.releaseReservation(
        admin,
        reservedWalletId,
        `bricks_failed:${failureStage}`,
      ).catch(() => {})
    }
    if (admin && initializedPaymentId) {
      const { data: failedRow } = await admin
        .from('pharmacy_dispatch_payments')
        .select('metadata')
        .eq('id', initializedPaymentId)
        .maybeSingle()
      const existingMeta = failedRow?.metadata && typeof failedRow.metadata === 'object'
        ? failedRow.metadata as Record<string, unknown>
        : {}
      await admin
        .from('pharmacy_dispatch_payments')
        .update({
          status: 'failed',
          metadata: {
            ...existingMeta,
            last_bricks_failure: {
              stage: failureStage,
              reason,
              failed_at: new Date().toISOString(),
            },
          },
        })
        .eq('id', initializedPaymentId)
        .eq('status', 'initializing')
    }
    return internalError('pharmacy_bricks_payment_unavailable')
  }
}
