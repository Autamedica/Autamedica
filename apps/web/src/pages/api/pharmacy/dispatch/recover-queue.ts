import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createAstroAdminClient } from '@/lib/supabase'
import { internalError, jsonOk, notFound, serviceUnavailable } from '@/lib/api-helpers'
import { resolveGuestSecret } from '@/lib/runtime-env'
import { signGuestToken } from '@/lib/calls/lib/guest-token'
import { createGuestQueueRecoveryToken, hashGuestQueueRecoveryToken } from '@/lib/pharmacy/guest-queue-recovery'
import { consumeGuestRecoveryRateLimit, guestRecoveryClientIp } from '@/lib/pharmacy/guest-recovery-rate-limit'
import { createMercadoPagoBrokerHeaders } from '@/lib/payments/mercadopago-broker-signature'
import {
  reconcilePharmacyProviderPayment,
  type VerifiedPharmacyProviderPayment,
} from '@/lib/pharmacy/payments/referral-finance'
import { logger } from '@autamedica/shared'

const NOT_FOUND = 'No encontramos una consulta paga activa con esos datos'
const NOT_FOUND_PT = 'N\u00E3o encontramos um atendimento pago ativo com esses dados'
const ACTIVE_STATUSES = ['searching', 'assigned', 'matched', 'in_call', 'paid', 'pending_payment']

const digits = (value: unknown) => typeof value === 'string' ? value.replace(/\D/g, '') : ''

export const POST: APIRoute = async ({ request, locals }) => {
  try {
    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body)) return notFound(NOT_FOUND)
    const careCountry = body.careCountry
    const document = digits(body.document)
    const phone = digits(body.phone)
    if ((careCountry !== 'AR' && careCountry !== 'BR')
      || document.length < 5 || document.length > 14 || phone.length < 6 || phone.length > 15) {
      return notFound(NOT_FOUND)
    }

    const secret = resolveGuestSecret(locals.runtime?.env)
    if (!secret) return serviceUnavailable('guest_token_not_configured')

    const admin = createAstroAdminClient(locals.runtime?.env) as unknown as SupabaseClient
    const notFoundResponse = () => notFound(request.headers.get('accept-language')?.toLowerCase().startsWith('pt') ? NOT_FOUND_PT : NOT_FOUND)

    // Distributed controls: edge IP + exact document/phone pair. Only HMAC
    // digests leave this worker; raw PII/IP never enters the limiter table.
    let ipLimit
    let identityLimit
    try {
      ipLimit = await consumeGuestRecoveryRateLimit(
        admin, secret, 'ip', guestRecoveryClientIp(request), 12, 600, 900,
      )
      if (!ipLimit.allowed) {
        return new Response(JSON.stringify({ error: 'too_many_requests' }), {
          status: 429,
          headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store',
            'Retry-After': String(ipLimit.retryAfterSeconds) },
        })
      }
      identityLimit = await consumeGuestRecoveryRateLimit(
        admin, secret, 'identity', `${careCountry}:${document}:${phone}`, 5, 1800, 1800,
      )
      if (!identityLimit.allowed) return notFoundResponse()
    } catch {
      logger.error('[api/pharmacy/dispatch/recover-queue] rate_limit_unavailable')
      return serviceUnavailable('queue_recovery_unavailable')
    }

    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
    const { data: candidates, error: requestError } = await admin
      .from('pharmacy_dispatch_requests')
      .select('id,status,created_at,care_country,patient_dni,patient_cpf,patient_phone,patient_name,cloudflare_room_id')
      .gte('created_at', since)
      .eq('care_country', careCountry)
      .eq(document.length === 11 ? 'patient_cpf' : 'patient_dni', document)
      .order('created_at', { ascending: false })

    if (requestError) {
      logger.error('[api/pharmacy/dispatch/recover-queue] request_lookup_failed', { code: requestError.code ?? 'INTERNAL' })
      return internalError('queue_recovery_unavailable')
    }

    const match = (candidates ?? []).find((row) =>
      ACTIVE_STATUSES.includes(String(row.status))
      && row.care_country === careCountry
      && digits(document.length === 11 ? row.patient_cpf : row.patient_dni) === document
      && digits(row.patient_phone) === phone
      && Date.now() - new Date(row.created_at).getTime() <= 24 * 60 * 60 * 1000,
    )
    if (!match) return notFoundResponse()

    // A separate request-scoped ceiling prevents repeated token rotation for
    // one dispatch even when the caller distributes attempts across IPs.
    try {
      const requestLimit = await consumeGuestRecoveryRateLimit(
        admin, secret, 'request', String(match.id), 5, 1800, 1800,
      )
      if (!requestLimit.allowed) return notFoundResponse()
    } catch {
      logger.error('[api/pharmacy/dispatch/recover-queue] request_rate_limit_unavailable')
      return serviceUnavailable('queue_recovery_unavailable')
    }

    const { data: payment, error: paymentError } = await admin
      .from('pharmacy_dispatch_payments')
      .select('status,provider,provider_payment_id,provider_preference_id')
      .eq('dispatch_request_id', match.id)
      .maybeSingle()
    if (paymentError) {
      logger.error('[api/pharmacy/dispatch/recover-queue] payment_lookup_failed', { code: paymentError.code ?? 'INTERNAL' })
      return internalError('queue_recovery_unavailable')
    }
    let paymentStatus = payment?.status ?? null
    const isManualOverride = String(payment?.provider_payment_id ?? '').startsWith('MANUAL_OVERRIDE_')
    if (
      paymentStatus !== 'approved' &&
      match.care_country === 'AR' &&
      payment?.provider === 'mercadopago' &&
      !isManualOverride
    ) {
      try {
        const brokerPath = '/api/ops/mercadopago/argentina-broker'
        const brokerBody = JSON.stringify({
          action: payment.provider_payment_id ? 'get_payment' : 'search_payment',
          dispatchId: match.id,
          ...(payment.provider_payment_id ? { paymentId: payment.provider_payment_id } : {}),
          ...(payment.provider_preference_id ? { preferenceId: payment.provider_preference_id } : {}),
        })
        const brokerHeaders = await createMercadoPagoBrokerHeaders(
          'POST', brokerPath, brokerBody, locals.runtime?.env,
        )
        const brokerResponse = await fetch('https://empresa.autamedica.com' + brokerPath, {
          method: 'POST',
          headers: brokerHeaders,
          body: brokerBody,
          signal: AbortSignal.timeout(12000),
        })
        if (brokerResponse.ok) {
          const brokerResult = await brokerResponse.json() as {
            success?: boolean
            data?: { found?: boolean; payment?: VerifiedPharmacyProviderPayment }
          }
          if (brokerResult.data?.found && brokerResult.data.payment) {
            await reconcilePharmacyProviderPayment(admin, brokerResult.data.payment)
            const { data: refreshed } = await admin
              .from('pharmacy_dispatch_payments')
              .select('status')
              .eq('dispatch_request_id', match.id)
              .maybeSingle()
            paymentStatus = refreshed?.status ?? paymentStatus
          }
        }
      } catch {
        logger.warn('[api/pharmacy/dispatch/recover-queue] AR backup reconciliation unavailable', {
          requestId: match.id,
        })
      }
    }
    if (paymentStatus !== 'approved') return notFoundResponse()

    const { data: session, error: sessionReadError } = await admin
      .from('pharmacy_guest_dispatch_sessions')
      .select('request_id,token_sha256')
      .eq('request_id', match.id)
      .maybeSingle()
    if (sessionReadError) {
      logger.error('[api/pharmacy/dispatch/recover-queue] session_lookup_failed', { code: sessionReadError.code ?? 'INTERNAL' })
      return internalError('queue_recovery_unavailable')
    }

    // Persist only the SHA-256 digest, preserving request.ts token format
    // and its 30-day recovery lifetime.
    const recoveryToken = createGuestQueueRecoveryToken()
    const tokenHash = await hashGuestQueueRecoveryToken(recoveryToken)
    const sessionValues = {
      token_sha256: tokenHash,
      last_used_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 30 * 86400_000).toISOString(),
      revoked_at: null,
    }

    let sessionWriteError: { code?: string } | null = null
    let sessionPersisted = false
    if (session) {
      // Compare-and-swap: never invalidate a token that another concurrent
      // recovery has already issued after our session read.
      if (typeof session.token_sha256 !== 'string') return notFoundResponse()
      const { data: updated, error } = await admin
        .from('pharmacy_guest_dispatch_sessions')
        .update(sessionValues)
        .eq('request_id', match.id)
        .eq('token_sha256', session.token_sha256)
        .select('request_id')
        .maybeSingle()
      sessionWriteError = error
      sessionPersisted = Boolean(updated?.request_id)
    } else {
      // A uniqueness race means another recovery created the session first.
      // Do not overwrite its token; the caller can retry with a fresh read.
      const { data: inserted, error } = await admin
        .from('pharmacy_guest_dispatch_sessions')
        .insert({ request_id: match.id, ...sessionValues })
        .select('request_id')
        .maybeSingle()
      sessionWriteError = error
      sessionPersisted = Boolean(inserted?.request_id)
    }

    if (sessionWriteError?.code === '23505') return notFoundResponse()

    if (sessionWriteError) {
      logger.error('[api/pharmacy/dispatch/recover-queue] session_persist_failed', { code: sessionWriteError.code ?? 'INTERNAL' })
      return internalError('queue_recovery_unavailable')
    }
    if (!sessionPersisted) return notFoundResponse()

    const guestToken = await signGuestToken({
      callId: match.id,
      roomId: match.cloudflare_room_id,
      guestName: match.patient_name?.trim() || 'Paciente Farmacia',
    }, secret)

    return jsonOk({ requestId: match.id, status: match.status, guestToken, recoveryToken })
  } catch {
    logger.error('[api/pharmacy/dispatch/recover-queue] unexpected_failure')
    return internalError('queue_recovery_unavailable')
  }
}
