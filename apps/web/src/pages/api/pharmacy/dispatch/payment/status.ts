import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { internalError, jsonOk, unauthorized } from '@/lib/api-helpers'
import { createAstroAdminClient } from '@/lib/supabase'
import { authorizePharmacyPaymentRequest } from '@/lib/pharmacy/payments/guest-payment-access'
import { getRuntimeEnvValue } from '@/lib/runtime-env'
import {
  getMercadoPagoMarketToken,
  resolveMercadoPagoMarketExecution,
} from '@/lib/payments/billing-currency'
import { createMercadoPagoBrokerHeaders } from '@/lib/payments/mercadopago-broker-signature'
import {
  classifyVerifiedPharmacyPayment,
  reconcilePharmacyProviderPayment,
  type LocalPharmacyPayment,
  type VerifiedPharmacyProviderPayment,
} from '@/lib/pharmacy/payments/referral-finance'
import { logger } from '@autamedica/shared'
import { consultationCreditsService } from '@/lib/payments/consultation-credits.service'

/**
 * Patient-facing read is protected by the original scoped guest token and
 * returns ONLY commercial payment status, never PII or clinical information.
 * Provider lookup also repairs webhook delivery delays and detects refunds.
 */
export const POST: APIRoute = async ({ request, locals }) => {
  try {
    const body = await request.json().catch(() => null)
    const admin = createAstroAdminClient(locals.runtime?.env) as unknown as SupabaseClient
    const authHeader = request.headers.get('authorization')
    const dispatch = authHeader
      ? await authorizePharmacyPaymentRequest(
        admin, body?.requestId, body?.accessToken, locals.runtime?.env, authHeader,
      )
      : await authorizePharmacyPaymentRequest(
        admin, body?.requestId, body?.accessToken, locals.runtime?.env,
      )
    if (!dispatch) return unauthorized('pharmacy_request_token_required')

    const fetchPayment = async () => admin.from('pharmacy_dispatch_payments')
      .select('id,provider,provider_payment_id,provider_preference_id,status,amount_minor,currency,metadata')
      .eq('dispatch_request_id',dispatch.id)
      .maybeSingle()

    const { data: local, error } = await fetchPayment()
    if (error) throw error

    // Credit is server truth: validate reserved/consumed credit for this
    // dispatch+patient+country, or reconcile an old active request for its
    // authenticated owner only when no PSP payment row exists.
    const credit = await consultationCreditsService.reconcileDispatchCredit(
      admin, dispatch, Boolean(local),
    )
    if (credit.fundedByCredit) {
      return jsonOk({
        status: 'approved',
        fundedByCredit: true,
        fundingSource: 'consultation_credit',
        creditId: credit.creditId,
        amountCents: 0,
        currency: dispatch.care_country === 'BR' ? 'BRL' : 'ARS',
        manualApprovalRequired: false,
      })
    }
    if (!local) return jsonOk({ status: 'not_started', fundedByCredit: false })

    const isManualOverride = String(local.provider_payment_id ?? '').startsWith('MANUAL_OVERRIDE_')
    const returnedPaymentId = typeof body?.paymentId === 'string' && /^\d{1,20}$/.test(body.paymentId.trim())
      ? body.paymentId.trim()
      : null
    if (local.provider === 'mercadopago' && !isManualOverride) {
      const marketExecution = resolveMercadoPagoMarketExecution(dispatch.care_country)
      if (marketExecution.ok && marketExecution.boundary === 'argentina_company_broker_mla') {
        // Resolve ARS exclusively through the MLA broker hosted by the company portal.
        // When the local row is still pending/unconfirmed, prefer searching by external_reference
        // and preferenceId so an approved payment is always found even if the webhook was missed.
        const brokerPath = marketExecution.brokerPath
        const brokerUrl = marketExecution.brokerUrl
        const callArBroker = async (payload: Record<string, unknown>) => {
          const brokerBody = JSON.stringify(payload)
          const brokerHeaders = await createMercadoPagoBrokerHeaders(
            'POST', brokerPath, brokerBody, locals.runtime?.env,
          )
          return fetch(brokerUrl, {
            method: 'POST',
            headers: brokerHeaders,
            body: brokerBody,
            signal: AbortSignal.timeout(12000),
          })
        }

        const lookupPaymentId = local.provider_payment_id ?? returnedPaymentId
        let verifiedArPayment: VerifiedPharmacyProviderPayment | null = null

        if (lookupPaymentId) {
          const getResponse = await callArBroker({
            action: 'get_payment',
            dispatchId: dispatch.id,
            paymentId: lookupPaymentId,
          })
          if (getResponse.ok) {
            const getResult = await getResponse.json() as {
              success?: boolean
              data?: { found?: boolean; payment?: VerifiedPharmacyProviderPayment }
            }
            if (getResult.data?.found && getResult.data.payment) {
              verifiedArPayment = getResult.data.payment
            }
          } else {
            logger.warn('[pharmacy-payment/status] AR broker get_payment unavailable', { httpStatus: getResponse.status })
          }
        }

        if (!verifiedArPayment && local.status !== 'approved') {
          const searchResponse = await callArBroker({
            action: 'search_payment',
            dispatchId: dispatch.id,
            ...(local.provider_preference_id ? { preferenceId: local.provider_preference_id } : {}),
          })
          if (searchResponse.ok) {
            const searchResult = await searchResponse.json() as {
              success?: boolean
              data?: { found?: boolean; payment?: VerifiedPharmacyProviderPayment }
            }
            if (searchResult.data?.found && searchResult.data.payment) {
              verifiedArPayment = searchResult.data.payment
            }
          } else {
            logger.warn('[pharmacy-payment/status] AR broker search_payment unavailable', { httpStatus: searchResponse.status })
          }
        }

        if (verifiedArPayment) {
          const result = await reconcilePharmacyProviderPayment(admin, verifiedArPayment)
          if (!result.handled) logger.warn('[pharmacy-payment/status] AR PSP evidence rejected', { reason: result.reason })
        }
      } else if (marketExecution.ok && marketExecution.boundary === 'brazil_web_mlb') {
        const accessToken = getMercadoPagoMarketToken(
          'BRL',
          (name) => (locals.runtime?.env?.[name] as string | undefined) ?? getRuntimeEnvValue(name),
        )
        if (accessToken) {
          let providerPayments: VerifiedPharmacyProviderPayment[] = []
          if (local.provider_payment_id) {
            const response = await fetch(
              'https://api.mercadopago.com/v1/payments/' + encodeURIComponent(local.provider_payment_id),
              {
                headers: { Authorization: 'Bearer ' + accessToken },
                signal: AbortSignal.timeout(10000),
              },
            )
            if (response.ok) {
              providerPayments = [await response.json() as VerifiedPharmacyProviderPayment]
            } else {
              logger.warn('[pharmacy-payment/status] BR provider unavailable', { httpStatus: response.status })
            }
          } else {
            // Recover a delayed/lost webhook by the exact external reference used
            // by checkout. Candidate classification verifies amount, currency,
            // metadata and dispatch identity before changing local payment state.
            const search = new URL('https://api.mercadopago.com/v1/payments/search')
            search.searchParams.set('external_reference', 'pharm:' + dispatch.id)
            search.searchParams.set('sort', 'date_last_updated')
            search.searchParams.set('criteria', 'desc')
            search.searchParams.set('limit', '10')
            const response = await fetch(search.toString(), {
              headers: { Authorization: 'Bearer ' + accessToken },
              signal: AbortSignal.timeout(12000),
            })
            if (response.ok) {
              const result = await response.json() as { results?: VerifiedPharmacyProviderPayment[] }
              const localEvidence: LocalPharmacyPayment = {
                id: local.id,
                dispatch_request_id: dispatch.id,
                provider_payment_id: null,
                amount_minor: local.amount_minor,
                currency: local.currency,
                status: local.status,
                provider: local.provider,
              }
              providerPayments = (result.results ?? []).filter(payment =>
                classifyVerifiedPharmacyPayment(localEvidence, payment) !== null,
              )
              if (providerPayments.length > 1) {
                logger.warn('[pharmacy-payment/status] BR multiple provider payments match dispatch; reconciliation withheld', {
                  dispatchId: dispatch.id,
                  candidateCount: providerPayments.length,
                })
                providerPayments = []
              }
            } else {
              logger.warn('[pharmacy-payment/status] BR provider search unavailable', { httpStatus: response.status })
            }
          }
          if (providerPayments.length === 1) {
            const result = await reconcilePharmacyProviderPayment(admin, providerPayments[0])
            if (!result.handled) logger.warn('[pharmacy-payment/status] BR PSP evidence rejected', { reason: result.reason })
          }
        }
      }
    }
    const { data: latest, error: latestError } = await fetchPayment()
    if (latestError) throw latestError
    return jsonOk({
      status: latest?.status ?? 'not_started',
      amountCents: latest?.amount_minor ?? null,
      currency: latest?.currency ?? null,
      // Legacy rows created by the old manual fallback are recovered by the
      // next Pagar action; never block the real Mercado Pago checkout behind review.
      manualApprovalRequired: false,
    })
  } catch (error) {
    logger.error('[pharmacy-payment/status] Error checking payment', {
      reason: error instanceof Error ? error.message : 'unknown',
    })
    return internalError('pharmacy_payment_status_unavailable')
  }
}
