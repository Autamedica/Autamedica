import type { APIRoute } from 'astro'
import { badRequest, conflict, forbidden, internalError, jsonOk, serviceUnavailable, unauthorized } from '@/lib/api-helpers'
import { createAstroAdminClient } from '@/lib/supabase'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { DispatchTierCategory } from '@/lib/pharmacy/pharmacy-on-demand.service'
import { signGuestToken } from '@/lib/calls/lib/guest-token'
import { createGuestQueueRecoveryToken, hashGuestQueueRecoveryToken } from '@/lib/pharmacy/guest-queue-recovery'
import { resolveGuestSecret } from '@/lib/runtime-env'
import { hasSecureGuestPaymentSecret } from '@/lib/pharmacy/payments/guest-payment-access'
import { logger } from '@autamedica/shared'
import { resolvePatientContext } from '@/lib/patients/api/patient-context'
import { getOperationalPaymentSwitches } from '@/lib/payments/operational-switches'
import { validCpf } from '@/lib/prescriptions/brazil/cpf'
import { fetchAndPersistOfficialIdentity } from '@/lib/patients/services/patient-identity.service'
import {
  decideImmediateCareFunding,
  getAvailableConsultationCreditsCount,
  reserveConsultationCreditForDispatch,
} from '@/lib/payments/consultation-credits.service'

const BR_TELEMEDICINE_CONSENT_VERSION = 'br-pharmacy-express-telemedicine-v1'

const VALID_TIERS: DispatchTierCategory[] = [
  'general',
  'cardiologia',
  'salud_mental',
  'pediatria',
  'dermatologia',
  'traumatologia',
  'salud_femenina',
  'oftalmo_otorrino',
  'neumonologia',
  'gastroenterologia',
  'urologia',
  'endocrinologia',
]

type DispatchDocument =
  | { ok: true; dni: string | null; cpf: string | null }
  | { ok: false; message: string }

/**
 * Classifies the patient's own document independently of the care country.
 * A declared CPF must be a valid CPF; a declared DNI keeps the 5-10 digit rule.
 * Legacy Brazilian clients that sent a CPF inside `patientDni` keep working.
 */
function resolveDispatchDocument(patientDni: unknown, patientCpf: unknown): DispatchDocument {
  const digitsOf = (value: unknown): string | null =>
    typeof value === 'string' && value.trim() ? value.replace(/\D/g, '') : null
  const cpfDigits = digitsOf(patientCpf)
  const dniDigits = digitsOf(patientDni)
  if (cpfDigits === null && dniDigits === null) return { ok: false, message: 'Número de documento requerido' }
  if (cpfDigits !== null) {
    if (!validCpf(cpfDigits)) return { ok: false, message: 'CPF inválido: informe os 11 dígitos válidos' }
    return { ok: true, dni: null, cpf: cpfDigits }
  }
  const digits = dniDigits as string
  if (digits.length === 11 && validCpf(digits)) return { ok: true, dni: null, cpf: digits }
  if (digits.length < 5 || digits.length > 10) return { ok: false, message: 'DNI inválido' }
  return { ok: true, dni: digits, cpf: null }
}

export const POST: APIRoute = async ({ request, locals }) => {
  try {
    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object') {
      return badRequest('Cuerpo de solicitud inválido')
    }

    const { patientDni, patientCpf, patientGenderCode, careCountry, patientPhone, patientName, tier, kioskId, pharmacyId, symptomSummary, referralCode, qrToken, lgpdConsent, telemedicineConsent } = body

    // A QR token is only a lookup credential. Never accept source codes,
    // pharmacy IDs or kiosk IDs from the browser as attribution evidence.
    let referralSourceCode: string | null = null
    let resolvedQrId: string | null = null
    let resolvedPharmacyId: string | null = null
    if (kioskId != null) return badRequest('pharmacy_kiosks_not_supported')
    if (qrToken != null && (typeof qrToken !== 'string' || !/^[0-9a-f]{64}$/i.test(qrToken))) {
      return badRequest('qr_token_invalid')
    }

    if (careCountry !== 'AR' && careCountry !== 'BR') {
      return badRequest('Seleccioná Argentina o Brasil como país de atención')
    }
    if (careCountry === 'BR' && lgpdConsent !== true) {
      return badRequest('lgpd_consent_required')
    }

    // Do not send a referred Jordan patient into a clinical queue without
    // a checkout that's explicitly live and secured server-side.
    const operationalSwitches = await getOperationalPaymentSwitches(createAstroAdminClient(locals.runtime?.env)).catch(() => null)
    if (!operationalSwitches?.pharmacy_express_payments_enabled) return serviceUnavailable('pharmacy_express_payments_disabled')
    if (tier && tier !== 'general') return badRequest('pharmacy_general_consultation_only')
    if (referralCode === 'JORDAN' && !operationalSwitches.jordan_qr_payments_enabled) {
      return serviceUnavailable('jordan_checkout_not_ready')
    }
    // The patient's identity document belongs to the person, not to the market
    // where care is delivered: an Argentine can be seen in Brazil with their DNI
    // and a Brazilian in Argentina with their CPF. Never demand a foreign document.
    if (body.currency != null && body.currency !== (careCountry === 'BR' ? 'BRL' : 'ARS')) {
      return conflict('billing_currency_conflict')
    }
    const document = resolveDispatchDocument(patientDni, patientCpf)
    if (document.ok === false) return badRequest(document.message)
    const sanitizedDni = document.dni
    const sanitizedCpf = document.cpf
    // RENAPER enrichment only applies when an Argentine DNI is actually provided.
    const requiresRenaperSex = careCountry === 'AR' && sanitizedDni !== null
    const sanitizedGenderCode = requiresRenaperSex && ['F', 'M', 'X'].includes(patientGenderCode) ? patientGenderCode as 'F' | 'M' | 'X' : null

    if (!patientPhone || typeof patientPhone !== 'string') {
      return badRequest('Teléfono celular requerido')
    }
    const sanitizedPhone = patientPhone.trim().replace(/[^\d+()-\s]/g, '')
    if (sanitizedPhone.replace(/\D/g, '').length < 6 || sanitizedPhone.length > 30) {
      return badRequest('Teléfono celular inválido')
    }

    const sanitizedName = typeof patientName === 'string' && patientName.trim()
      ? patientName.trim().slice(0, 120)
      : null

    const sanitizedSymptoms = typeof symptomSummary === 'string' && symptomSummary.trim()
      ? symptomSummary.trim().slice(0, 500)
      : null

    const selectedTier: DispatchTierCategory = (typeof tier === 'string' && VALID_TIERS.includes(tier as DispatchTierCategory))
      ? (tier as DispatchTierCategory)
      : 'general'

    const supabase = createAstroAdminClient(locals.runtime?.env)

    if (typeof qrToken === 'string') {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(qrToken.toLowerCase()))
      const tokenHash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
      const { data: qr, error: qrError } = await (supabase as unknown as SupabaseClient)
        .from('pharmacy_acrylic_qr_codes')
        .select('id,pharmacy_id,source_code,active')
        .eq('token_sha256', tokenHash)
        .eq('active', true)
        .maybeSingle()
      if (qrError) return serviceUnavailable('pharmacy_qr_registry_unavailable')
      if (!qr?.id || !qr.pharmacy_id || !qr.source_code || qr.active !== true) {
        return badRequest('pharmacy_qr_unknown_or_revoked')
      }
      const { data: pharmacy, error: pharmacyError } = await supabase
        .from('pharmacies')
        .select('id,active,deleted_at')
        .eq('id', qr.pharmacy_id)
        .maybeSingle()
      if (pharmacyError) return serviceUnavailable('pharmacy_qr_registry_unavailable')
      if (!pharmacy?.active || pharmacy.deleted_at) return forbidden('pharmacy_qr_origin_inactive')
      if (pharmacyId && pharmacyId !== qr.pharmacy_id) return badRequest('pharmacy_qr_origin_mismatch')
      resolvedQrId = qr.id
      resolvedPharmacyId = qr.pharmacy_id
      referralSourceCode = qr.source_code
    }

    // Native Android bearer must be verified by Supabase Auth, never parsed
    // without signature checks. Malformed or expired bearer cannot become a
    // new anonymous guest record by silently falling back.
    const authorization = request.headers.get('authorization')?.trim() ?? ''
    let mobileUserId: string | null = null
    if (authorization) {
      const match = /^Bearer\s+([A-Za-z0-9._-]+)$/i.exec(authorization)
      if (!match) return unauthorized('invalid_mobile_session')
      const { data: bearerIdentity, error: bearerError } = await supabase.auth.getUser(match[1])
      if (bearerError || !bearerIdentity.user) return unauthorized('invalid_mobile_session')
      mobileUserId = bearerIdentity.user.id
    }
    const sessionUser = (locals as { user?: { id: string } }).user ?? locals.session?.user
    if (sessionUser?.id && mobileUserId && sessionUser.id !== mobileUserId) {
      return forbidden('mobile_session_conflicts_with_cookie_session')
    }
    const requestedByUserId = mobileUserId || sessionUser?.id || null

    // The web guest and browser intake must explicitly accept telemedicine.
    // Legacy native clients keep their existing LGPD flow until their UI is updated;
    // never fabricate telemedicine consent evidence for those requests.
    const telemedicineConsentAccepted = careCountry === 'BR' && telemedicineConsent === true
    const telemedicineConsentRequired = locals.runtime?.env?.BR_TELEMEDICINE_CONSENT_REQUIRED !== 'false'
    if (careCountry === 'BR' && telemedicineConsentRequired && !mobileUserId && !telemedicineConsentAccepted) {
      return badRequest('telemedicine_consent_required')
    }

    // A plain pharmacyId URL parameter is display-only. It cannot attribute
    // the dispatch; only the server-resolved acrylic QR above can do so.

    const context = await resolvePatientContext(request, locals)
    // Authenticated patients use their persisted jurisdiction and patient link.
    // Pharmacy QR visitors remain first-class guests with explicit country and validated identity/contact.
    if (requestedByUserId && !context) {
      return unauthorized('La sesión no corresponde a un paciente habilitado')
    }
    if (context && !context.careCountry) {
      return conflict('Selecciona tu país de atención en el portal del paciente antes de continuar')
    }
    if (context && careCountry !== context.careCountry) {
      return forbidden('patient_inactive_or_country_mismatch')
    }
    if (!sanitizedName) return badRequest('Nombre completo requerido')
    // Resolve the establishment from persisted data, never from the QR payload.
    if (resolvedPharmacyId) {
      const { data: origin, error: originError } = await supabase.from('pharmacies')
        .select('id, active, deleted_at').eq('id', resolvedPharmacyId).maybeSingle()
      if (originError) return internalError()
      if (!origin?.active || origin.deleted_at) {
        return forbidden('La farmacia del QR no está activa. Usa el acceso de una farmacia adherida')
      }
    }

    // Referral attribution is country-scoped by the tariff config and matcher.
    // Jordan supports both BR and AR general-consultation channels.

    // Attribution only at creation time, resolving the QR code on the server.
    // Never trust a client-submitted partner ID or pharmacy ID as commercial proof.
    let referralPartnerId: string | null = null
    if (referralCode != null) {
      if (typeof referralCode !== 'string' || !/^[A-Z0-9_-]{3,32}$/.test(referralCode)) {
        return badRequest('referral_code_invalid')
      }
      const { data: partner, error: referralError } = await (supabase as unknown as SupabaseClient)
        .from('commercial_referral_partners')
        .select('id')
        .eq('code', referralCode)
        .eq('active', true)
        .maybeSingle()
      if (referralError) {
        logger.error('[api/pharmacy/dispatch/request] referral_lookup_failed', {
          code: typeof referralError.code === 'string' ? referralError.code : 'INTERNAL',
        })
        return serviceUnavailable('referral_lookup_unavailable')
      }
      if (!partner) return badRequest('referral_code_not_found')
      referralPartnerId = partner.id
    }

    const cloudflareRoomId = `cf-room-${selectedTier}-${crypto.randomUUID()}`

    const pricingAdmin = createAstroAdminClient(locals.runtime?.env) as any
    const { data: countryPricing, error: pricingError } = await pricingAdmin
      .from('pharmacy_dispatch_pricing_configs')
      .select('country_code,currency,consultation_price_minor,doctor_fee_minor,partner_commission_minor,require_payment_before_dispatch')
      .eq('country_code', careCountry)
      .maybeSingle()
    if (pricingError || !countryPricing) return serviceUnavailable('pharmacy_dispatch_pricing_not_configured')

    if (countryPricing.country_code !== careCountry || countryPricing.currency !== (careCountry === 'BR' ? 'BRL' : 'ARS')) {
      return conflict('billing_currency_conflict')
    }

    // Identical server-side preflight for QR and direct access, before request insertion.
    {
      const { data: capacity, error: capacityError } = await supabase.rpc('get_country_on_duty_capacity', {
        p_care_country: careCountry,
      })
      if (capacityError || typeof capacity !== 'number' || !Number.isSafeInteger(capacity) || capacity < 0) {
        return serviceUnavailable('doctor_availability_unavailable')
      }
      if (capacity === 0) return conflict('no_doctors_available_now')
    }

    const availableCreditsCount = context?.patientId
      ? await getAvailableConsultationCreditsCount(
          supabase as unknown as SupabaseClient,
          context.patientId,
          careCountry,
        )
      : 0
    const fundingDecision = decideImmediateCareFunding({
      requirePaymentBeforeDispatch: countryPricing.require_payment_before_dispatch === true,
      availableCreditsCount,
    })
    const useConsultationCredit = fundingDecision.mode === 'consultation_credit'

    if (fundingDecision.requiresPayment && !operationalSwitches?.global_pix_mp_payments_enabled) {
      return serviceUnavailable('global_pix_mp_payments_disabled')
    }

    if (fundingDecision.requiresPayment && !hasSecureGuestPaymentSecret(locals.runtime?.env)) {
      return serviceUnavailable('pharmacy_checkout_guest_security_not_configured')
    }

    const secret = resolveGuestSecret(locals.runtime?.env)
    if (!secret) {
      logger.error('[api/pharmacy/dispatch/request] GUEST_TOKEN_SECRET missing or invalid')
      return serviceUnavailable(fundingDecision.requiresPayment
        ? 'pharmacy_checkout_guest_security_not_configured'
        : 'guest_token_not_configured')
    }

    const dispatchStartedAt = new Date().toISOString()
    // An authenticated browser may arrive from another shortcut or device
    // without the original recovery token. Detect an ongoing request within
    // the same window as recover-queue, without returning its data or tokens.
    if (context && sessionUser?.id && !mobileUserId) {
      const { data: active, error: lookupError } = await supabase
        .from('pharmacy_dispatch_requests')
        .select('id')
        .eq('requested_by_user_id', context.userId)
        .eq('patient_id', context.patientId)
        .eq('care_country', context.careCountry)
        .in('status', ['pending_payment', 'searching', 'matched', 'in_call'])
        .gte('created_at', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())
        .limit(1)
        .maybeSingle()
      if (lookupError) return serviceUnavailable('pharmacy_dispatch_lookup_unavailable')
      if (active) return conflict('pharmacy_dispatch_already_active')
    }
    const insertPayload = {
      care_country: context?.careCountry ?? careCountry,
      payment_started_at: dispatchStartedAt,
      search_started_at: fundingDecision.requiresPayment || useConsultationCredit ? null : dispatchStartedAt,
      patient_id: context?.patientId ?? null,
      ...(useConsultationCredit ? { payment_funding_source: 'consultation_credit' as const } : {}),
      ...(careCountry === 'BR' ? {
        lgpd_consent: lgpdConsent === true,
        ...(telemedicineConsentAccepted ? {
          telemedicine_consent_at: dispatchStartedAt,
          telemedicine_consent_version: BR_TELEMEDICINE_CONSENT_VERSION,
        } : {}),
      } : {}),
      patient_dni: sanitizedDni,
      patient_cpf: sanitizedCpf,
      ...(sanitizedGenderCode ? { patient_gender_code: sanitizedGenderCode } : {}),
      patient_phone: sanitizedPhone,
      patient_name: sanitizedName,
      tier_requested: selectedTier,
      kiosk_id: null,
      pharmacy_id: resolvedPharmacyId,
      // Direct intake stays compatible before the optional QR-registry migration.
      // QR intake reaches this insert only after server-side registry resolution.
      ...(resolvedQrId ? { pharmacy_acrylic_qr_id: resolvedQrId } : {}),
      referral_partner_id: referralPartnerId,
      referral_source_code: referralSourceCode,
      symptom_summary: sanitizedSymptoms,
      cloudflare_room_id: cloudflareRoomId,
      // Insert credit-funded requests as pending_payment first so the insert trigger
      // cannot notify on-duty doctors before reserve_patient_consultation_credit promotes
      // the row atomically to searching with credit_id attached.
      status: useConsultationCredit ? 'pending_payment' : fundingDecision.initialRequestStatus,
      // The database insert trigger owns the canonical search clock.
      requested_by_user_id: context?.userId ?? null,
    }

    const { data, error } = await supabase
      .from('pharmacy_dispatch_requests')
      .insert(insertPayload)
      .select('*')
      .single()

    if (error) {
      if (error.code === '42501' && error.message.includes('care_country')) {
        return forbidden('care_country_required_or_mismatched')
      }
      // Database errors may include failing rows with DNI/CPF, symptoms or PHI.
      logger.error('[api/pharmacy/dispatch/request] insertion_failed', {
        code: typeof error.code === 'string' && /^[A-Z0-9]{5}$/.test(error.code) ? error.code : 'INTERNAL',
      })
      return internalError('dispatch_request_failed')
    }

    // RENAPER/PUCO is visit enrichment, never an admission dependency.
    if (careCountry === 'AR' && sanitizedDni && sanitizedGenderCode) {
      await fetchAndPersistOfficialIdentity({
        supabase, dni: sanitizedDni, sexId: sanitizedGenderCode === 'F' ? 1 : sanitizedGenderCode === 'M' ? 2 : 3,
        patientId: data.patient_id, dispatchRequestId: data.id, declaredName: sanitizedName,
        runtimeEnv: locals.runtime?.env, timeoutMs: 3500,
      }).catch((lookupError) => {
        logger.warn('[api/pharmacy/dispatch/request] RENAPER enrichment unavailable', {
          code: lookupError instanceof Error && 'code' in lookupError ? String(lookupError.code) : 'RENAPER_LOOKUP_UNAVAILABLE',
        });
        return null;
      });
    }

    // Persist only an explicit kiosk acceptance, with immutable evidence metadata.
    // A conflicting AR patient record is never relabelled as Brazilian.
    if (careCountry === 'BR') {
      if (!data.patient_id) {
        await supabase.from('pharmacy_dispatch_requests')
          .update({ status: 'cancelled' }).eq('id', data.id).eq('status', insertPayload.status)
        return serviceUnavailable('patient_consent_persistence_failed')
      }
      const { data: consentedPatient, error: consentError } = await (supabase as unknown as SupabaseClient)
        .from('patients')
        .update({
          care_country: 'BR',
          lgpd_consent: true,
          lgpd_consent_date: new Date().toISOString(),
          lgpd_consent_version: 'pharmacy-express-lgpd-v1',
          ...(telemedicineConsentAccepted ? {
            telemedicine_consent_at: dispatchStartedAt,
            telemedicine_consent_version: BR_TELEMEDICINE_CONSENT_VERSION,
          } : {}),
        })
        .eq('id', data.patient_id)
        .or('care_country.eq.BR,care_country.is.null')
        .select('id')
        .maybeSingle()
      if (consentError || !consentedPatient) {
        await supabase.from('pharmacy_dispatch_requests')
          .update({ status: 'cancelled' }).eq('id', data.id).eq('status', insertPayload.status)
        logger.error('[api/pharmacy/dispatch/request] patient_consent_persistence_failed', {
          code: consentError?.code ?? 'NO_PATIENT_ROW',
        })
        return serviceUnavailable('patient_consent_persistence_failed')
      }
    }

    // Generar token de acceso criptográfico (JWT firmado con HS256)
    const accessToken = await signGuestToken(
      {
        callId: data.id,
        roomId: cloudflareRoomId,
        guestName: (data.patient_name?.trim() || 'Paciente Kiosco').trim(),
      },
      secret,
    )

    // Web patients also need the per-request recovery secret when returning
    // from checkout or another portal shortcut. Resume checks ownership too.
    const recoveryToken = createGuestQueueRecoveryToken()
    const digest = await hashGuestQueueRecoveryToken(recoveryToken)
    const { error: recoveryError } = await (supabase as unknown as SupabaseClient)
      .from('pharmacy_guest_dispatch_sessions')
      .insert({ request_id: data.id, token_sha256: digest })

    if (recoveryError) {
      logger.error('[api/pharmacy/dispatch/request] recovery_session_creation_failed', {
        code: recoveryError.code ?? 'INTERNAL',
      })
      await supabase.from('pharmacy_dispatch_requests')
        .update({ status: 'cancelled' })
        .eq('id', data.id)
        .eq('status', insertPayload.status)
      return serviceUnavailable('guest_queue_recovery_unavailable')
    }

    let fundedByCredit = false
    let reservedCreditId: string | null = null
    let remainingCreditsCount = availableCreditsCount
    let finalRequestData = data

    // Atomically reserve 1 consultation credit and trigger immediate matching.
    // If a concurrent request consumed the last credit, fail closed to pending_payment.
    if (useConsultationCredit && context?.patientId) {
      const reservation = await reserveConsultationCreditForDispatch(
        supabase as unknown as SupabaseClient,
        {
          patientId: context.patientId,
          careCountry,
          dispatchRequestId: data.id,
        },
      )

      if (reservation.reserved) {
        fundedByCredit = true
        reservedCreditId = reservation.creditId
        remainingCreditsCount = reservation.remainingCreditsCount
        finalRequestData = {
          ...data,
          status: 'searching',
          payment_funding_source: 'consultation_credit',
          credit_id: reservation.creditId,
        }
        try {
          await (supabase as unknown as SupabaseClient).rpc('match_dispatch_doctors', {
            p_dispatch_id: data.id,
          })
        } catch (matchError) {
          logger.warn('[api/pharmacy/dispatch/request] credit_dispatch_match_deferred', {
            code: matchError instanceof Error ? matchError.message : 'match_deferred',
          })
        }
      } else {
        remainingCreditsCount = 0
        await (supabase as unknown as SupabaseClient)
          .from('pharmacy_dispatch_requests')
          .update({
            status: 'pending_payment',
            payment_funding_source: 'direct_payment',
            payment_started_at: dispatchStartedAt,
            search_started_at: null,
          })
          .eq('id', data.id)
        finalRequestData = {
          ...data,
          status: 'pending_payment',
        }
      }
    }

    return jsonOk({
      request: finalRequestData,
      cloudflare_room_id: cloudflareRoomId,
      accessToken,
      recoveryToken,
      ...(fundedByCredit
        ? {
            fundedByCredit: true,
            creditId: reservedCreditId,
            remainingCreditsCount,
          }
        : {}),
    })
  } catch (error) {
    // Keep clinical payloads out of logs while preserving a safe stack hint
    // for diagnosing unexpected server-side failures.
    logger.error('[api/pharmacy/dispatch/request] unexpected_failure', {
      name: error instanceof Error ? error.name : typeof error,
      stack: error instanceof Error ? error.stack?.split('\n').slice(0, 4).join('\n') : undefined,
    })
    return internalError('dispatch_request_failed')
  }
}

