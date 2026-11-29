import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { isAuthed, withAuthRole } from '@/lib/api-auth'
import { badRequest, conflict, forbidden, internalError, jsonOk } from '@/lib/api-helpers'
import { createAstroAdminClient } from '@/lib/supabase'
import { getRuntimeEnvValue } from '@/lib/runtime-env'
import {
  applyVerifiedJordanMercadoPagoPayment,
  type JordanMercadoPagoPayment,
} from '@/lib/pharmacy/payments/jordan-finance'
import { logger } from '@autamedica/shared'
import { isJordanCommissionEligible } from '@/lib/pharmacy/payments/jordan-commission-eligibility'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/**
 * Admin-only recovery if a Mercado Pago webhook was delayed or lost.
 * Never credit by CPF/DNI/name or by trusting a redirect query parameter.
 * Multiple payments for the same dispatch are an audit incident, not a
 * reason to award multiple referral commissions.
 */
export const POST: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request,['admin','platform_admin'],locals)
  if (!isAuthed(auth)) return auth

  const origin = request.headers.get('origin')
  if (!origin || origin !== new URL(request.url).origin) return forbidden('cross_origin_not_allowed')
  const body = await request.json().catch(() => null)
  const dispatchId = body?.requestId
  if (typeof dispatchId !== 'string' || !UUID.test(dispatchId)) return badRequest('invalid_request_id')

  try {
    const admin = createAstroAdminClient(locals.runtime?.env) as unknown as SupabaseClient
    const { data: dispatch, error: dispatchError } = await admin
      .from('pharmacy_dispatch_requests')
      .select('id,referral_partner_id,care_country,tier_requested')
      .eq('id', dispatchId).maybeSingle()
    if (dispatchError) throw dispatchError
    if (dispatch?.care_country !== 'BR' || dispatch?.tier_requested !== 'general' || !dispatch?.referral_partner_id) {
      return badRequest('jordan_country_dispatch_required')
    }
    const { data: partner, error: partnerError } = await admin
      .from('commercial_referral_partners').select('code,active')
      .eq('id',dispatch.referral_partner_id).maybeSingle()
    if (partnerError) throw partnerError
    if (partner?.code !== 'JORDAN' || partner.active !== true) return badRequest('jordan_country_dispatch_required')

    const { data: local, error: localError } = await admin.from('pharmacy_dispatch_payments')
      .select('id,dispatch_request_id,provider_payment_id,provider_preference_id,amount_minor,currency,status,provider')
      .eq('dispatch_request_id',dispatchId).maybeSingle()
    if (localError) throw localError
    if (!local?.provider_preference_id) return conflict('no_checkout_preference_to_reconcile')

    const secret = (locals.runtime?.env?.MERCADOPAGO_ACCESS_TOKEN as string | undefined)
      ?? getRuntimeEnvValue('MERCADOPAGO_ACCESS_TOKEN')
    if (!secret) return internalError('payment_provider_not_configured')

    const search = new URL('https://api.mercadopago.com/v1/payments/search')
    search.searchParams.set('external_reference',`pharm:${dispatchId}`)
    search.searchParams.set('sort','date_last_updated')
    search.searchParams.set('criteria','desc')
    search.searchParams.set('limit','10')
    const response = await fetch(search.toString(),{
      headers: { Authorization: `Bearer ${secret}` },
      signal: AbortSignal.timeout(15000),
    })
    if (!response.ok) {
      logger.warn('[jordan-reconcile] Provider search unavailable',{ status:response.status })
      return internalError('payment_provider_unavailable')
    }
    const result = await response.json() as { results?: JordanMercadoPagoPayment[] }
    // Search is constrained by this dispatch external_reference. Keep every
    // matching provider charge so the DB can flag a second payment as review.
    const candidates = (result.results ?? []).filter(p =>
      p.external_reference === `pharm:${dispatchId}` || p.metadata?.dispatch_id === dispatchId,
    )
    if (candidates.length === 0) {
      return jsonOk({ providerMatchedPayments:0,eligibleCommissionCreated:false,
        reason:'no_provider_verified_payment',paidOut:false })
    }

    let reconciledCount = 0
    for (const evidence of candidates) {
      const reconciled = await applyVerifiedJordanMercadoPagoPayment(
        admin, evidence, { source: 'admin_reconcile', accessToken: secret, dispatchId },
      )
      if (!reconciled.handled) return conflict(reconciled.reason ?? 'provider_match_failed')
      reconciledCount += 1
    }
    if (candidates.length > 1) {
      return conflict('multiple_matching_payments_manual_review_required')
    }

    // Provider reconciliation triggers the database's first phone/CPF acquisition decision.
    const [
      { data: payment, error: paymentError },
      { data: commission, error: commissionError },
      { data: tariff, error: tariffError },
    ] = await Promise.all([
      admin.from('pharmacy_dispatch_payments')
        .select('status').eq('dispatch_request_id',dispatchId).maybeSingle(),
      admin.from('commercial_referral_commissions')
        .select('status,amount_minor,currency')
        .eq('dispatch_request_id',dispatchId)
        .eq('referral_partner_id',dispatch.referral_partner_id)
        .maybeSingle(),
      (admin as any).from('pharmacy_dispatch_pricing_configs')
        .select('currency,partner_commission_minor')
        .eq('country_code',dispatch.care_country).maybeSingle(),
    ])
    if (paymentError || commissionError || tariffError) throw paymentError ?? commissionError ?? tariffError
    const eligibleCommissionCreated = Boolean(tariff
      && commission?.currency === tariff.currency
      && commission?.amount_minor === tariff.partner_commission_minor
      && isJordanCommissionEligible(payment?.status, commission))
    return jsonOk({
      providerMatchedPayments:reconciledCount,
      verifiedStatus:payment?.status ?? 'unknown',
      eligibleCommissionCreated,
      commissionIdentityRule: 'BR + normalized CPF + normalized phone',
      requiresTrustedIdentityVerification: false,
      paidOut:false,
      providerConfirmedIsNotBankSettled:true,
    })
  } catch (error) {
    logger.error('[jordan-reconcile] Failed to reconcile', {
      reason:error instanceof Error?error.message:'unknown',
    })
    return internalError('jordan_reconciliation_failed')
  }
}
