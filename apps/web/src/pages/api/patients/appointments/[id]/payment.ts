import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import { resolvePatientContext } from '@/lib/patients/api/patient-context'
import { createAstroAdminClient } from '@/lib/supabase'
import { appointmentPaymentsService } from '@/lib/payments/services/appointment-payments.service'
import {
  getMercadoPagoMarketToken,
  resolveMercadoPagoMarketExecution,
} from '@/lib/payments/billing-currency'
import { createMercadoPagoBrokerHeaders } from '@/lib/payments/mercadopago-broker-signature'
import { getRuntimeEnvValue } from '@/lib/runtime-env'
import { conflict, internalError, jsonOk, notFound, serviceUnavailable, unauthorized } from '@/lib/api-helpers'

interface StoredAppointmentPaymentStatusRow {
  id: string
  appointment_id: string
  patient_id: string
  doctor_id: string
  status: string
  provider: string
  provider_payment_id: string | null
  gross_amount: number
  wallet_credit_cents?: number | null
  external_amount_cents?: number | null
  wallet_reservation_id?: string | null
  currency: string
}

interface VerifiedProviderAppointmentPayment {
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

/**
 * Authoritative status & webhook-backup reconciliation endpoint for appointment payments.
 * Reconciles pending payments via Mercado Pago search by `external_reference = apt:<id>`
 * so checkout return/polling remains idempotent even when webhooks are delayed.
 */
export const GET: APIRoute = async ({ request, params, locals }) => {
  const context = await resolvePatientContext(request, locals)
  if (!context) return unauthorized()
  const appointmentId = params.id?.trim() ?? ''
  if (!appointmentId) return notFound('appointment_not_found')

  try {
    const admin = createAstroAdminClient(locals.runtime?.env)
    const adminUntyped = admin as unknown as SupabaseClient

    const { data: appointment, error: appointmentError } = await admin
      .from('appointments')
      .select('id, patient_id, doctor_id, status')
      .eq('id', appointmentId)
      .maybeSingle()

    if (appointmentError) throw appointmentError
    if (!appointment) return notFound('appointment_not_found')
    if (appointment.patient_id !== context.patientId) return unauthorized('appointment_access_denied')

    const fetchPayment = async () => adminUntyped
      .from('appointment_payments')
      .select('id, appointment_id, patient_id, doctor_id, status, provider, provider_payment_id, gross_amount, wallet_credit_cents, external_amount_cents, wallet_reservation_id, currency')
      .eq('appointment_id', appointmentId)
      .maybeSingle<StoredAppointmentPaymentStatusRow>()

    const { data: local, error: localError } = await fetchPayment()
    if (localError) throw localError
    if (!local) {
      return jsonOk({
        status: 'not_started',
        appointmentStatus: appointment.status,
        totalAmountCents: null,
        walletAppliedCents: 0,
        externalAmountCents: null,
        currency: null,
      })
    }

    if (local.status === 'pending' && local.provider === 'mercadopago') {
      const marketExecution = resolveMercadoPagoMarketExecution(local.currency)
      if (marketExecution.ok && marketExecution.boundary === 'argentina_company_broker_mla') {
        const brokerBody = JSON.stringify({
          action: local.provider_payment_id ? 'get_appointment_payment' : 'search_appointment_payment',
          appointmentId: local.appointment_id,
          patientId: local.patient_id,
          doctorId: local.doctor_id,
          ...(local.provider_payment_id ? { paymentId: local.provider_payment_id } : {}),
        })
        const brokerHeaders = await createMercadoPagoBrokerHeaders(
          'POST',
          marketExecution.brokerPath,
          brokerBody,
          locals.runtime?.env,
        )
        const brokerRes = await fetch(marketExecution.brokerUrl, {
          method: 'POST',
          headers: brokerHeaders,
          body: brokerBody,
          signal: AbortSignal.timeout(12000),
        }).catch(() => null)
        if (brokerRes?.ok) {
          const brokerPayload = await brokerRes.json().catch(() => null) as {
            success?: boolean
            data?: { found?: boolean; payment?: VerifiedProviderAppointmentPayment }
          } | null
          if (brokerPayload?.success && brokerPayload.data?.found && brokerPayload.data.payment) {
            await appointmentPaymentsService.reconcileVerifiedAppointmentPayment(
              admin,
              brokerPayload.data.payment,
              { expectedCurrency: 'ARS' },
            ).catch((err) => {
              logger.warn('[patients/appointments/[id]/payment] AR backup reconciliation skipped', {
                appointmentId,
                reason: err instanceof Error ? err.message : 'unknown',
              })
            })
          }
        }
      } else if (marketExecution.ok && marketExecution.boundary === 'brazil_web_mlb') {
        const token = getMercadoPagoMarketToken(
          'BRL',
          (name) => (locals.runtime?.env?.[name] as string | undefined) ?? getRuntimeEnvValue(name),
        )
        if (token) {
          const searchUrl = new URL('https://api.mercadopago.com/v1/payments/search')
          searchUrl.searchParams.set('external_reference', `apt:${appointmentId}`)
          searchUrl.searchParams.set('sort', 'date_last_updated')
          searchUrl.searchParams.set('criteria', 'desc')
          searchUrl.searchParams.set('limit', '5')
          const mpRes = await fetch(searchUrl.toString(), {
            headers: { Authorization: `Bearer ${token}` },
            signal: AbortSignal.timeout(12000),
          }).catch(() => null)
          if (mpRes?.ok) {
            const mpPayload = await mpRes.json().catch(() => null) as {
              results?: VerifiedProviderAppointmentPayment[]
            } | null
            const candidate =
              (mpPayload?.results ?? []).find((p) => p.status === 'approved') ??
              (mpPayload?.results ?? [])[0] ??
              null
            if (candidate) {
              await appointmentPaymentsService.reconcileVerifiedAppointmentPayment(
                admin,
                candidate,
                { expectedCurrency: 'BRL' },
              ).catch((err) => {
                logger.warn('[patients/appointments/[id]/payment] BR backup reconciliation skipped', {
                  appointmentId,
                  reason: err instanceof Error ? err.message : 'unknown',
                })
              })
            }
          }
        }
      }
    }

    const { data: latest, error: latestError } = await fetchPayment()
    if (latestError) throw latestError
    const row = latest ?? local
    const walletAppliedCents = Number(row.wallet_credit_cents ?? 0)
    const externalAmountCents = typeof row.external_amount_cents === 'number'
      ? row.external_amount_cents
      : (row.provider === 'autamedica_wallet' ? 0 : Math.max(0, row.gross_amount - walletAppliedCents))
    const walletReleased = walletAppliedCents > 0 && ['rejected', 'cancelled'].includes(row.status)

    return jsonOk({
      status: row.status,
      paymentId: row.provider_payment_id ?? row.id,
      totalAmountCents: row.gross_amount,
      walletAppliedCents,
      externalAmountCents,
      walletReleased,
      currency: row.currency,
      paymentSource:
        row.provider === 'autamedica_wallet'
          ? 'patient_wallet'
          : walletAppliedCents > 0
            ? 'mixed_wallet_mercadopago'
            : 'mercadopago',
    })
  } catch (error) {
    logger.error('[patients/appointments/[id]/payment] GET error', error)
    return internalError('appointment_payment_status_unavailable')
  }
}

export const POST: APIRoute = async ({ request, params, locals }) => {
  const context = await resolvePatientContext(request, locals)
  if (!context) return unauthorized()
  if (!params.id?.trim()) return notFound('appointment_not_found')

  try {
    const rawBody = (await request.json().catch(() => null)) as {
      expectedAmountCents?: unknown
      expectedCurrency?: unknown
      confirmWalletDebit?: unknown
    } | null
    // Issue #1570: only an explicit boolean `true` from the final confirmation
    // step may debit prepaid wallet balance; anything else is read-only here.
    const confirmWalletDebit = rawBody?.confirmWalletDebit === true
    const expectedAmountCents =
      typeof rawBody?.expectedAmountCents === 'number' &&
      Number.isSafeInteger(rawBody.expectedAmountCents) &&
      rawBody.expectedAmountCents > 0
        ? rawBody.expectedAmountCents
        : undefined
    const expectedCurrency =
      typeof rawBody?.expectedCurrency === 'string' && rawBody.expectedCurrency.trim().length > 0
        ? rawBody.expectedCurrency.trim().toUpperCase()
        : undefined

    const admin = createAstroAdminClient(locals.runtime?.env)
    const payment = await appointmentPaymentsService.createCheckoutPreference(admin, {
      appointmentId: params.id,
      patientId: context.patientId,
      runtimeEnv: locals.runtime?.env as Record<string, unknown> | undefined,
      returnBaseUrl: new URL(request.url).origin,
      ...(expectedAmountCents !== undefined ? { expectedAmountCents } : {}),
      ...(expectedCurrency !== undefined ? { expectedCurrency } : {}),
      confirmWalletDebit,
    })

    return jsonOk(payment, 201)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'internal_error'

    if (message === 'appointment_not_found') return notFound(message)
    if (message === 'appointment_access_denied') return unauthorized(message)
    if (
      message === 'appointment_doctor_missing' ||
      message === 'doctor_consultation_fee_missing' ||
      message === 'care_country_mismatch_or_unset' ||
      message === 'billing_currency_unresolved' ||
      message === 'billing_currency_conflict' ||
      message === 'billing_currency_unsupported' ||
      message === 'payment_offer_amount_mismatch' ||
      message === 'payment_offer_currency_mismatch'
    ) {
      return conflict(message)
    }
    if (
      message === 'payment_access_token_missing' ||
      message === 'mercadopago_br_token_missing' ||
      message === 'payment_webhook_secret_missing' ||
      message === 'payment_app_url_missing' ||
      message === 'global_pix_mp_payments_disabled' ||
      message === 'argentina_appointment_broker_unavailable' ||
      message === 'argentina_appointment_broker_response_invalid' ||
      message === 'mercadopago_broker_signing_secret_missing'
    ) {
      return serviceUnavailable(message)
    }

    logger.error('[patients/appointments/[id]/payment] POST error', error)
    return internalError()
  }
}
