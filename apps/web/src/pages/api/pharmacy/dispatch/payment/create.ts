import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { badRequest, conflict, internalError, jsonFail, jsonOk, serviceUnavailable, unauthorized } from '@/lib/api-helpers'
import { createAstroAdminClient } from '@/lib/supabase'
import { getRuntimeEnvValue } from '@/lib/runtime-env'
import {
  getMercadoPagoMarketToken,
  resolveMercadoPagoMarketExecution,
} from '@/lib/payments/billing-currency'
import { createMercadoPagoBrokerHeaders } from '@/lib/payments/mercadopago-broker-signature'
import { authorizePharmacyPaymentRequest, hasSecureGuestPaymentSecret } from '@/lib/pharmacy/payments/guest-payment-access'
import { logger } from '@autamedica/shared'
import { captureSentryException } from '@/lib/observability/sentry'
import { getOperationalPaymentSwitches } from '@/lib/payments/operational-switches'
import { consultationCreditsService } from '@/lib/payments/consultation-credits.service'
import { mixedWalletService } from '@/lib/payments/mixed-wallet.service'

interface CheckoutPreference {
  id: string
  init_point: string
}

interface PricingConfigRow {
  country_code: string
  currency: string
  consultation_price_minor: number
  doctor_fee_minor: number
  partner_commission_minor?: number | null
  require_payment_before_dispatch?: boolean | null
}

interface DispatchQuoteRow {
  doctor_fee_minor: number | null
  price_minor: number | null
  currency: string | null
  status?: string | null
}

type QuoteReconciliationResult =
  | { ok: true; requoted: boolean }
  | { ok: false; response: Response }

function quotePriceChangedConflict(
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

async function reconcileDispatchQuote(
  admin: SupabaseClient,
  dispatch: { id: string; care_country: 'AR' | 'BR'; status: string },
  pricing: PricingConfigRow,
  quote: DispatchQuoteRow | null,
  requestedCurrency: unknown,
  existingPaymentStatus: string | null,
): Promise<QuoteReconciliationResult> {
  const expectedCurrency = dispatch.care_country === 'BR' ? 'BRL' : 'ARS'
  const activePriceMinor = Number(pricing.consultation_price_minor)
  const activeDoctorFeeMinor = Number(pricing.doctor_fee_minor)
  if (
    !Number.isFinite(activePriceMinor) || activePriceMinor <= 0 ||
    !Number.isFinite(activeDoctorFeeMinor) || activeDoctorFeeMinor <= 0
  ) {
    return { ok: false, response: serviceUnavailable('pharmacy_dispatch_pricing_not_configured') }
  }
  if (
    pricing.currency !== expectedCurrency ||
    (requestedCurrency != null && requestedCurrency !== pricing.currency)
  ) {
    return { ok: false, response: conflict('billing_currency_conflict') }
  }
  if (!quote) {
    return { ok: false, response: serviceUnavailable('pharmacy_country_quote_not_verified') }
  }
  const quoteCurrency = typeof quote.currency === 'string' ? quote.currency.trim() : ''
  if (!quoteCurrency) {
    return { ok: false, response: serviceUnavailable('pharmacy_country_quote_not_verified') }
  }
  if (quoteCurrency !== pricing.currency) {
    return { ok: false, response: conflict('billing_currency_conflict') }
  }
  const quotedPriceMinor = quote.price_minor == null ? Number.NaN : Number(quote.price_minor)
  if (!Number.isFinite(quotedPriceMinor) || quotedPriceMinor <= 0) {
    return { ok: false, response: serviceUnavailable('pharmacy_country_quote_not_verified') }
  }
  if (quotedPriceMinor !== activePriceMinor) {
    return {
      ok: false,
      response: quotePriceChangedConflict(pricing.currency, quotedPriceMinor, activePriceMinor),
    }
  }
  const quotedDoctorFeeMinor = quote.doctor_fee_minor == null ? null : Number(quote.doctor_fee_minor)
  if (quotedDoctorFeeMinor === activeDoctorFeeMinor) {
    return { ok: true, requoted: false }
  }
  if (existingPaymentStatus === 'initializing') {
    return { ok: false, response: serviceUnavailable('checkout_already_initializing') }
  }
  if (!['pending_payment', 'searching'].includes(dispatch.status)) {
    if (existingPaymentStatus === 'approved') {
      return { ok: true, requoted: false }
    }
    return { ok: false, response: serviceUnavailable('pharmacy_country_quote_not_verified') }
  }
  const doctorFeeBrl = dispatch.care_country === 'BR'
    ? Number((activeDoctorFeeMinor / 100).toFixed(2))
    : null
  const baseRequote = admin
    .from('pharmacy_dispatch_requests')
    .update({
      doctor_fee_minor: activeDoctorFeeMinor,
      doctor_fee_brl: doctorFeeBrl,
    })
    .eq('id', dispatch.id)
    .eq('care_country', dispatch.care_country)
    .eq('currency', pricing.currency)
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
      requoted.currency === pricing.currency &&
      Number(requoted.price_minor) === activePriceMinor &&
      Number(requoted.doctor_fee_minor) === activeDoctorFeeMinor
    if (requotedMatches) {
      logger.info('[pharmacy-payment/create] Reconciled stale internal doctor fee quote', {
        country: dispatch.care_country,
        currency: pricing.currency,
        priceMinor: activePriceMinor,
        previousDoctorFeeMinor: quotedDoctorFeeMinor,
        doctorFeeMinor: activeDoctorFeeMinor,
      })
      return { ok: true, requoted: true }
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
  if (latestCurrency && latestCurrency !== pricing.currency) {
    return { ok: false, response: conflict('billing_currency_conflict') }
  }
  const latestPriceMinor = latestQuote.price_minor == null ? Number.NaN : Number(latestQuote.price_minor)
  if (Number.isFinite(latestPriceMinor) && latestPriceMinor > 0 && latestPriceMinor !== activePriceMinor) {
    return {
      ok: false,
      response: quotePriceChangedConflict(pricing.currency, latestPriceMinor, activePriceMinor),
    }
  }
  if (
    latestCurrency === pricing.currency &&
    latestPriceMinor === activePriceMinor &&
    Number(latestQuote.doctor_fee_minor) === activeDoctorFeeMinor &&
    ['pending_payment', 'searching'].includes(String(latestQuote.status ?? ''))
  ) {
    return { ok: true, requoted: false }
  }
  return { ok: false, response: serviceUnavailable('pharmacy_country_quote_not_verified') }
}

const API = 'https://api.mercadopago.com'

async function readArgentinaBrokerErrorCode(response: Response): Promise<string | null> {
  const payload = await response.clone().json().catch(() => null) as {
    error?: { code?: unknown; message?: unknown }
  } | null
  const code = payload?.error?.message ?? payload?.error?.code
  return typeof code === 'string' && /^[a-z0-9_]{2,80}$/i.test(code) ? code : null
}

export const POST: APIRoute = async ({ request, locals }) => {
  let initializedPaymentId: string | null = null
  let reservedWalletId: string | null = null
  let admin: SupabaseClient | null = null
  let failureStage = 'initialize'
  let failureCountry: 'AR' | 'BR' | 'unknown' = 'unknown'
  let brokerHttpStatus: number | null = null
  let brokerErrorCode: string | null = null
  try {
    admin = createAstroAdminClient(locals.runtime?.env) as unknown as SupabaseClient
    if (!hasSecureGuestPaymentSecret(locals.runtime?.env)) return serviceUnavailable('pharmacy_checkout_guest_security_not_configured')

    const body = await request.json().catch(() => null)
    // Optional client confirmation is a constraint, never the source of pricing.
    const expectedExternal = body?.expectedExternalAmountCents
    const requestId = body?.requestId
    const token = body?.accessToken

    failureStage = 'authorize_dispatch'
    const authHeader = request.headers.get('authorization')
    const dispatch = authHeader
      ? await authorizePharmacyPaymentRequest(admin, requestId, token, locals.runtime?.env, authHeader)
      : await authorizePharmacyPaymentRequest(admin, requestId, token, locals.runtime?.env)
    if (!dispatch) return unauthorized('pharmacy_request_token_required')
    failureCountry = dispatch.care_country === 'AR' || dispatch.care_country === 'BR' ? dispatch.care_country : 'unknown'
    if (!['BR', 'AR'].includes(dispatch?.care_country ?? '') || dispatch?.tier_requested !== 'general') {
      return badRequest('pharmacy_payment_available_for_ar_br_general_only')
    }
    if (!['pending_payment','searching','matched','in_call'].includes(dispatch.status)) {
      return badRequest('pharmacy_payment_request_not_payable')
    }
    let existingPaymentStatus: string | null = null
    {
      const { data: existingPayment, error: existingPaymentError } = await admin
        .from('pharmacy_dispatch_payments')
        .select('id,status')
        .eq('dispatch_request_id', dispatch.id)
        .maybeSingle()
      if (existingPaymentError) throw existingPaymentError
      existingPaymentStatus = typeof existingPayment?.status === 'string' ? existingPayment.status : null
      const cookieUserId = (locals as { user?: { id?: string } }).user?.id ?? locals.session?.user?.id ?? null
      const authenticatedOwner = Boolean(
        dispatch.authenticatedOwner
        || (cookieUserId && dispatch.requested_by_user_id && cookieUserId === dispatch.requested_by_user_id),
      )
      const credit = await consultationCreditsService.reconcileDispatchCredit(
        admin, { ...dispatch, authenticatedOwner }, Boolean(existingPayment),
      )
      if (credit.fundedByCredit) {
        return jsonOk({
          status: 'approved',
          fundedByCredit: true,
          fundingSource: 'consultation_credit',
          creditId: credit.creditId,
          checkoutUrl: null,
          amountCents: 0,
          currency: dispatch.care_country === 'BR' ? 'BRL' : 'ARS',
        })
      }
    }

    // QR attribution is copied from the dispatch by the database trigger when
    // the QR-registry migration is installed. Avoid querying/writing that optional
    // FK here so direct checkout remains compatible before that migration.
    // Amount and currency are sourced from the active country tariff.
    // Jordan is an attribution overlay, not a different payment requirement.
    const { data: source, error: sourceError } = await admin
      .from('pharmacy_dispatch_requests')
      .select('referral_partner_id,referral_source_code,commercial_referral_partners!pharmacy_dispatch_requests_referral_partner_id_fkey(code,active)')
      .eq('id', dispatch.id).maybeSingle()
    if (sourceError) throw sourceError
    const partner = source?.commercial_referral_partners as { code?: string; active?: boolean } | null
    const isJordan = partner?.code === 'JORDAN'
    const qrSourceCode = typeof source?.referral_source_code === 'string' ? source.referral_source_code : null
    if (source?.referral_partner_id && partner?.active !== true) {
      return badRequest('unsupported_or_inactive_pharmacy_referral')
    }

    const { data: pricing, error: pricingError } = await (admin as any)
      .from('pharmacy_dispatch_pricing_configs')
      .select('country_code,currency,consultation_price_minor,doctor_fee_minor,partner_commission_minor,require_payment_before_dispatch')
      .eq('country_code', dispatch.care_country)
      .maybeSingle()
    if (pricingError || !pricing) return serviceUnavailable('pharmacy_dispatch_pricing_not_configured')
    const { data: quote, error: quoteError } = await admin
      .from('pharmacy_dispatch_requests')
      .select('doctor_fee_minor,price_minor,currency')
      .eq('id', dispatch.id)
      .maybeSingle()
    if (quoteError) throw quoteError
    failureStage = 'reconcile_dispatch_quote'
    const careCountry: 'AR' | 'BR' = dispatch.care_country === 'BR' ? 'BR' : 'AR'
    const quoteCheck = await reconcileDispatchQuote(
      admin,
      { id: dispatch.id, care_country: careCountry, status: dispatch.status },
      pricing as PricingConfigRow,
      quote as DispatchQuoteRow | null,
      body?.currency,
      existingPaymentStatus,
    )
    if (quoteCheck.ok === false) return quoteCheck.response
    failureStage = 'payment_initialization'
    const amountCents = Number(pricing.consultation_price_minor)
    const currency = pricing.currency as 'BRL' | 'ARS'
    const marketExecution = resolveMercadoPagoMarketExecution(currency)
    if ('error' in marketExecution) return conflict(marketExecution.error)
    // Brazil uses the MLB token in this patient portal. Argentina's MLA
    // token lives in the company Pages environment and is never read here.
    const providerToken = dispatch.care_country === 'BR' && marketExecution.boundary === 'brazil_web_mlb'
      ? getMercadoPagoMarketToken(
        'BRL',
        (name) => (locals.runtime?.env?.[name] as string | undefined) ?? getRuntimeEnvValue(name),
      ) ?? undefined
      : undefined
    const { data: old, error: oldError } = await admin.from('pharmacy_dispatch_payments')
      .select('id,status,checkout_url,amount_minor,wallet_credit_cents,external_amount_minor,wallet_reservation_id,currency,provider,provider_preference_id,provider_payment_id,referral_source_code,metadata')
      .eq('dispatch_request_id',dispatch.id).maybeSingle()
    if (oldError) throw oldError

    const sessionUserId = (locals as { user?: { id?: string } }).user?.id ?? locals.session?.user?.id ?? null
    if (sessionUserId && dispatch.requested_by_user_id && sessionUserId !== dispatch.requested_by_user_id) {
      return unauthorized('pharmacy_dispatch_session_mismatch')
    }
    const walletPatientId = dispatch.patient_id && dispatch.requested_by_user_id ? dispatch.patient_id : null

    // Capacity never blocks payment (Eduardo, 2026-12-24): paid without
    // immediate attention becomes a consultation credit, first in queue.
    if (old) {
      if (old.currency !== currency) return conflict('billing_currency_conflict')
      if (old.amount_minor !== amountCents) {
        return quotePriceChangedConflict(currency, Number(old.amount_minor), amountCents)
      }
      const oldWalletApplied = Number((old as { wallet_credit_cents?: number | null }).wallet_credit_cents ?? 0)
      const oldExternalMinor = typeof (old as { external_amount_minor?: number | null }).external_amount_minor === 'number'
        ? Number((old as { external_amount_minor?: number | null }).external_amount_minor)
        : Math.max(0, amountCents - oldWalletApplied)
      if (qrSourceCode && old.referral_source_code !== qrSourceCode) {
        const previousMetadata = old.metadata && typeof old.metadata === 'object' && !Array.isArray(old.metadata)
          ? old.metadata as Record<string, unknown> : {}
        const { error: attributionError } = await (admin as any).from('pharmacy_dispatch_payments')
          .update({
            referral_source_code: qrSourceCode,
            metadata: {
              ...previousMetadata,
              referral_source_code: qrSourceCode,
              referral_partner_code: partner?.code ?? null,
            },
          })
          .eq('id', old.id)
        if (attributionError) throw attributionError
      }
      if (old.status === 'approved') {
        const fundedByWallet = old.provider === 'autamedica_wallet'
        return jsonOk({
          status: 'approved',
          checkoutUrl: null,
          amountCents: fundedByWallet ? 0 : oldExternalMinor,
          totalAmountCents: amountCents,
          walletAppliedCents: oldWalletApplied,
          externalAmountCents: fundedByWallet ? 0 : oldExternalMinor,
          currency,
          ...(fundedByWallet ? { fundedByCredit: true, fundingSource: 'patient_wallet' } : {}),
        })
      }
      if (old.status === 'pending' && old.checkout_url) {
        if (expectedExternal != null && (expectedExternal !== oldExternalMinor || oldExternalMinor <= 0)) {
          return conflict('pharmacy_wallet_quote_changed')
        }
        return jsonOk({
          status: 'pending',
          checkoutUrl: old.checkout_url,
          amountCents: oldExternalMinor,
          totalAmountCents: amountCents,
          walletAppliedCents: oldWalletApplied,
          externalAmountCents: oldExternalMinor,
          currency,
        })
      }
    }

    // Unified monetary wallet engine for authenticated dispatch owners:
    // 1. If wallet balance covers 100%, settle directly from wallet (no MP charge).
    // 2. If wallet balance is partial, atomically hold wallet credit in locked_credit_cents
    //    and charge Mercado Pago ONLY for the exact remaining difference.
    let walletAppliedCents = 0
    let externalAmountCents = amountCents
    let walletReservationId: string | null = null

    if (walletPatientId && (!old || ['rejected', 'cancelled', 'failed'].includes(old.status))) {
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
            fundedByCredit: true,
            fundingSource: 'patient_wallet',
            checkoutUrl: null,
            amountCents: 0,
            totalAmountCents: amountCents,
            walletAppliedCents: amountCents,
            externalAmountCents: 0,
            remainingWalletCents: fullPay.newAvailableCreditCents,
            currency,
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
            fundedByCredit: true,
            fundingSource: 'patient_wallet',
            checkoutUrl: null,
            amountCents: 0,
            totalAmountCents: amountCents,
            walletAppliedCents: amountCents,
            externalAmountCents: 0,
            remainingWalletCents: fullPay.newAvailableCreditCents,
            currency,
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

    if (old) {
      const recoverableManualPlaceholder = (old.status === 'pending' || old.status === 'failed')
        && old.metadata?.payment_mode === 'manual_pilot'
        && old.metadata?.manual_approval_pending === true
        && !old.provider_preference_id && !old.provider_payment_id && !old.checkout_url
      const retryableFailedOrRejected =
        (old.status === 'rejected' || old.status === 'cancelled') && !old.provider_payment_id
      if (recoverableManualPlaceholder) {
        if (currency === 'BRL' && !providerToken) return serviceUnavailable('mercadopago_access_not_configured')
        // These rows were created by the old AR fallback without contacting Mercado Pago.
        // Upgrade the same row atomically and create the first real provider preference.
        const { data: recovered, error: recoverError } = await admin.from('pharmacy_dispatch_payments')
          .update({
            status: 'initializing',
            provider: 'mercadopago',
            checkout_url: null,
            ...(walletAppliedCents > 0 ? {
              wallet_credit_cents: walletAppliedCents,
              external_amount_minor: externalAmountCents,
              wallet_reservation_id: walletReservationId,
            } : {}),
            referral_source_code: qrSourceCode,
            metadata: {
              ...(old.metadata ?? {}),
              payment_mode: 'mercadopago',
              manual_approval_pending: false,
              referral_source_code: qrSourceCode,
              referral_partner_code: partner?.code ?? null,
              recovered_from_manual_placeholder_at: new Date().toISOString(),
            },
          })
          .eq('id', old.id).eq('status', old.status).select('id').maybeSingle()
        if (recoverError) throw recoverError
        if (!recovered) return serviceUnavailable('checkout_already_initializing')
        initializedPaymentId = old.id
      } else if (retryableFailedOrRejected) {
        if (currency === 'BRL' && !providerToken) return serviceUnavailable('mercadopago_access_not_configured')
        const { data: recovered, error: recoverError } = await admin.from('pharmacy_dispatch_payments')
          .update({
            status: 'initializing',
            provider: 'mercadopago',
            provider_preference_id: null,
            checkout_url: null,
            wallet_credit_cents: walletAppliedCents,
            external_amount_minor: externalAmountCents,
            wallet_reservation_id: walletReservationId,
            referral_source_code: qrSourceCode,
            metadata: {
              ...(old.metadata ?? {}),
              payment_mode: 'mercadopago',
              wallet_credit_cents: walletAppliedCents,
              external_amount_minor: externalAmountCents,
              retried_after_status: old.status,
              retried_at: new Date().toISOString(),
            },
          })
          .eq('id', old.id).eq('status', old.status).select('id').maybeSingle()
        if (recoverError) throw recoverError
        if (!recovered) return serviceUnavailable('checkout_already_initializing')
        initializedPaymentId = old.id
      } else if (old.status === 'failed' && marketExecution.boundary === 'argentina_company_broker_mla' &&
          !old.provider_preference_id && !old.provider_payment_id && !old.checkout_url) {
        // A failed AR checkout with no stored preference/payment cannot be shown to the patient.
        // Reconcile the provider's payment ledger before retrying; this prevents a second
        // preference when an earlier payment actually exists while unblocking transient failures.
        failureStage = 'argentina_reconcile_signature'
        const brokerPath = marketExecution.brokerPath
        const reconcileBody = JSON.stringify({ action: 'search_payment', dispatchId: dispatch.id })
        const reconcileHeaders = await createMercadoPagoBrokerHeaders(
          'POST', brokerPath, reconcileBody, locals.runtime?.env,
        )
        failureStage = 'argentina_reconcile_http'
        const reconcileResponse = await fetch(marketExecution.brokerUrl, {
          method: 'POST', headers: reconcileHeaders, body: reconcileBody,
          signal: AbortSignal.timeout(18000),
        })
        if (!reconcileResponse.ok) {
          brokerHttpStatus = reconcileResponse.status
          brokerErrorCode = await readArgentinaBrokerErrorCode(reconcileResponse)
          throw new Error('argentina_checkout_reconciliation_unavailable')
        }
        failureStage = 'argentina_reconcile_response'
        const reconcileResult = await reconcileResponse.json() as {
          success?: boolean
          data?: { found?: boolean; payment?: { status?: string } }
        }
        if (reconcileResult.success !== true || typeof reconcileResult.data?.found !== 'boolean') {
          throw new Error('argentina_checkout_reconciliation_response_invalid')
        }
        const providerPaymentStatus = reconcileResult.data.payment?.status ?? ''
        if (reconcileResult.data.found && !['rejected', 'cancelled'].includes(providerPaymentStatus)) {
          return serviceUnavailable('checkout_requires_manual_reconciliation')
        }
        const { data: recovered, error: recoverError } = await admin.from('pharmacy_dispatch_payments')
          .update({
            status: 'initializing',
            ...(walletAppliedCents > 0 ? {
              wallet_credit_cents: walletAppliedCents,
              external_amount_minor: externalAmountCents,
              wallet_reservation_id: walletReservationId,
            } : {}),
            referral_source_code: qrSourceCode,
            metadata: {
              ...(old.metadata ?? {}),
              payment_mode: 'mercadopago',
              manual_approval_pending: false,
              referral_source_code: qrSourceCode,
              referral_partner_code: partner?.code ?? null,
              recovered_failed_checkout_at: new Date().toISOString(),
              provider_reconciliation: reconcileResult.data.found ? providerPaymentStatus : 'no_payment_found',
            },
          })
          .eq('id', old.id).eq('status', 'failed')
          .is('provider_preference_id', null).is('provider_payment_id', null).is('checkout_url', null)
          .select('id').maybeSingle()
        if (recoverError) throw recoverError
        if (!recovered) return serviceUnavailable('checkout_already_initializing')
        initializedPaymentId = old.id
      } else {
        if (reservedWalletId) {
          await mixedWalletService.releaseReservation(admin, reservedWalletId, 'existing_checkout_blocked').catch(() => {})
          reservedWalletId = null
        }
        // A provider request may have succeeded even if the response was lost.
        // Keep unresolved rows blocked unless the provider ledger proves a safe retry.
        return serviceUnavailable(old.status === 'initializing'
          ? 'checkout_already_initializing'
          : 'checkout_requires_manual_reconciliation')
      }
    } else {
      if (currency === 'BRL' && !providerToken) {
        if (reservedWalletId) {
          await mixedWalletService.releaseReservation(admin, reservedWalletId, 'mercadopago_access_not_configured').catch(() => {})
          reservedWalletId = null
        }
        return serviceUnavailable('mercadopago_access_not_configured')
      }
      // Operational switches stop new checkouts only. Existing pending/approved payments
      // above remain readable and usable after an Admin pause.
      const operationalSwitches = await getOperationalPaymentSwitches(admin).catch(() => null)
      if (!operationalSwitches?.pharmacy_express_payments_enabled || !operationalSwitches.global_pix_mp_payments_enabled || (isJordan && !operationalSwitches.jordan_qr_payments_enabled)) {
        if (reservedWalletId) {
          await mixedWalletService.releaseReservation(admin, reservedWalletId, 'pharmacy_checkout_not_enabled').catch(() => {})
          reservedWalletId = null
        }
        return serviceUnavailable('pharmacy_checkout_not_enabled')
      }
      // Clinical provider health is intentionally not a checkout dependency.
      // A Memed/Farmalink incident may leave a document pending without disabling payments.
      const countryScope = dispatch.care_country
      const requiredScopes = [countryScope, 'EXPRESS', ...(isJordan ? ['JORDAN'] : [])]
      const scopes = await admin.from('platform_operational_domains')
        .select('scope_key,commercial_status,financial_status')
        .in('scope_key', requiredScopes)
      if (scopes.error) {
        if (reservedWalletId) {
          await mixedWalletService.releaseReservation(admin, reservedWalletId, 'commercial_governance_unavailable').catch(() => {})
          reservedWalletId = null
        }
        return serviceUnavailable('commercial_governance_unavailable')
      }
      const scopeByKey = new Map((scopes.data ?? []).map((row: any) => [row.scope_key,row]))
      const channelOpen = requiredScopes.every((key) => {
        const row: any = scopeByKey.get(key)
        return row && ['enabled','limited'].includes(row.commercial_status)
      })
      const financialOpen = requiredScopes.every((key) => {
        const row: any = scopeByKey.get(key)
        return row && row.financial_status !== 'unavailable'
      })
      if (!channelOpen) {
        if (reservedWalletId) {
          await mixedWalletService.releaseReservation(admin, reservedWalletId, 'pharmacy_commercial_channel_paused').catch(() => {})
          reservedWalletId = null
        }
        return serviceUnavailable('pharmacy_commercial_channel_paused')
      }
      if (!financialOpen) {
        if (reservedWalletId) {
          await mixedWalletService.releaseReservation(admin, reservedWalletId, 'pharmacy_financial_rail_unavailable').catch(() => {})
          reservedWalletId = null
        }
        return serviceUnavailable('pharmacy_financial_rail_unavailable')
      }
      const { data: created, error: createError } = await admin.from('pharmacy_dispatch_payments')
        .insert({
          dispatch_request_id: dispatch.id,
          amount_minor: amountCents,
          ...(walletAppliedCents > 0 ? {
            wallet_credit_cents: walletAppliedCents,
            external_amount_minor: externalAmountCents,
            wallet_reservation_id: walletReservationId,
          } : {}),
          currency,
          referral_source_code: qrSourceCode,
          metadata: {
            payment_type: 'pharmacy_consultation',
            dispatch_id: dispatch.id,
            referral_source_code: qrSourceCode,
            referral_partner_code: partner?.code ?? null,
            ...(walletAppliedCents > 0 ? {
              wallet_credit_cents: walletAppliedCents,
              external_amount_minor: externalAmountCents,
              wallet_reservation_id: walletReservationId,
            } : {}),
          },
          status: 'initializing',
          provider: 'mercadopago',
        })
        .select('id').single()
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
    let checkout: CheckoutPreference
    if (dispatch.care_country === 'AR' && marketExecution.boundary === 'argentina_company_broker_mla') {
      failureStage = 'argentina_broker_signature'
      // ARS is always created by the MLA account hosted at https://empresa.autamedica.com/api/ops/mercadopago/argentina-broker.
      // The patient portal never reads or forwards its local MLB token for AR.
      const brokerPath = marketExecution.brokerPath
      const brokerBody = JSON.stringify({
        action: 'create_preference',
        dispatchId: dispatch.id,
        amountMinor: externalAmountCents,
      })
      const brokerHeaders = await createMercadoPagoBrokerHeaders(
        'POST', brokerPath, brokerBody, locals.runtime?.env,
      )
      failureStage = 'argentina_broker_http'
      const brokerResponse = await fetch(marketExecution.brokerUrl, {
        method: 'POST',
        headers: brokerHeaders,
        body: brokerBody,
        signal: AbortSignal.timeout(18000),
      })
      if (!brokerResponse.ok) {
        brokerHttpStatus = brokerResponse.status
        brokerErrorCode = await readArgentinaBrokerErrorCode(brokerResponse)
        logger.warn('[pharmacy-payment/create] Argentina broker unavailable', {
          httpStatus: brokerHttpStatus, brokerErrorCode: brokerErrorCode ?? 'unknown',
        })
        throw new Error('argentina_checkout_broker_unavailable')
      }
      failureStage = 'argentina_broker_response'
      const brokerResult = await brokerResponse.json() as {
        success?: boolean
        data?: { id?: string; init_point?: string }
      }
      checkout = {
        id: brokerResult.data?.id ?? '',
        init_point: brokerResult.data?.init_point ?? '',
      }
    } else {
      failureStage = 'brazil_mercadopago_preference'
      const appUrl = 'https://paciente.autamedica.com'
      const response = await fetch(API + '/checkout/preferences', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + providerToken,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          items: [{
            title: walletAppliedCents > 0
              ? 'AutaMedica - Consulta médica (diferença após saldo)'
              : 'AutaMedica - Consulta médica',
            quantity: 1,
            unit_price: externalAmountCents / 100,
            currency_id: 'BRL',
          }],
          external_reference: 'pharm:' + dispatch.id,
          notification_url: appUrl + '/api/payments/mercadopago/webhook',
          back_urls: {
            success: appUrl + '/farmacia/pago/retorno?careCountry=BR',
            pending: appUrl + '/farmacia/pago/retorno?careCountry=BR',
            failure: appUrl + '/farmacia/pago/retorno?careCountry=BR',
          },
          auto_return: 'approved',
          metadata: {
            payment_type: 'pharmacy_consultation',
            dispatch_id: dispatch.id,
            referral_source_code: qrSourceCode,
            referral_partner_code: partner?.code ?? null,
            ...(walletAppliedCents > 0 ? {
              wallet_credit_cents: walletAppliedCents,
              external_amount_minor: externalAmountCents,
            } : {}),
          },
        }),
        signal: AbortSignal.timeout(15000),
      })
      if (!response.ok) {
        logger.warn('[pharmacy-payment/create] Brazil provider checkout unavailable', { httpStatus: response.status })
        throw new Error('checkout_provider_unavailable')
      }
      checkout = await response.json() as CheckoutPreference
    }
    failureStage = 'validate_provider_preference'
    if (!checkout.id || !checkout.init_point?.startsWith('https://')) {
      throw new Error('provider_checkout_response_invalid')
    }
    failureStage = 'persist_provider_preference'
    const { data: saved, error: saveError } = await admin.from('pharmacy_dispatch_payments')
      .update({
        status: 'pending',
        provider_preference_id: checkout.id,
        checkout_url: checkout.init_point,
      })
      .eq('id', initializedPaymentId).eq('status','initializing')
      .select('id').maybeSingle()
    if (saveError || !saved) throw saveError ?? new Error('checkout_save_conflict')
    reservedWalletId = null
    return jsonOk({
      status: 'pending',
      checkoutUrl: checkout.init_point,
      amountCents: externalAmountCents,
      totalAmountCents: amountCents,
      walletAppliedCents,
      externalAmountCents,
      ...(walletReservationId ? { walletReservationId, walletReservationStatus: 'reserved' } : {}),
      currency,
    })
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'unknown'
    logger.error('[pharmacy-payment/create] Could not create checkout', {
      reason, failureStage, country: failureCountry, paymentIdPresent: Boolean(initializedPaymentId),
      brokerHttpStatus: brokerHttpStatus ?? undefined, brokerErrorCode: brokerErrorCode ?? undefined,
    })
    captureSentryException(error, {
      surface: 'pharmacy_payment_checkout',
      layer: 'server',
      owner: 'pharmacy_dispatch_payment_create',
      runtimeEnv: locals.runtime?.env,
      tags: {
        country: failureCountry, failure_stage: failureStage, operation: 'create_preference',
        broker_http_status: brokerHttpStatus ? String(brokerHttpStatus) : 'none',
        broker_error_code: brokerErrorCode ?? 'none',
      },
      context: { reason, paymentIdPresent: Boolean(initializedPaymentId), brokerHttpStatus, brokerErrorCode },
      fingerprint: ['pharmacy-payment-checkout', failureCountry, failureStage],
    })
    if (admin && initializedPaymentId) {
      const { data: failedPayment } = await admin.from('pharmacy_dispatch_payments')
        .select('metadata').eq('id', initializedPaymentId).maybeSingle()
      const existingMetadata = failedPayment?.metadata && typeof failedPayment.metadata === 'object'
        ? failedPayment.metadata as Record<string, unknown> : {}
      await admin.from('pharmacy_dispatch_payments')
        .update({
          status: 'failed',
          metadata: {
            ...existingMetadata,
            last_checkout_failure: {
              stage: failureStage, reason, broker_http_status: brokerHttpStatus,
              broker_error_code: brokerErrorCode, failed_at: new Date().toISOString(),
            },
          },
        })
        .eq('id',initializedPaymentId).eq('status','initializing')
    }
    if (failureStage.startsWith('argentina_reconcile_')) {
      return serviceUnavailable('argentina_checkout_reconciliation_unavailable')
    }
    return internalError('pharmacy_checkout_unavailable')
  } finally {
    // Also cover early returns while retrying a failed checkout. Successful
    // preferences transfer the hold to the pending payment and clear this ID.
    if (admin && reservedWalletId) {
      await mixedWalletService.releaseReservation(
        admin,
        reservedWalletId,
        `checkout_create_failed:${failureStage}`,
      ).catch(() => {})
    }
  }
}
