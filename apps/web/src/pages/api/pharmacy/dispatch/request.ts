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
import { consultationCreditsService } from '@/lib/payments/consultation-credits.service'
import { mixedWalletService } from '@/lib/payments/mixed-wallet.service'
import { validCpf } from '@/lib/prescriptions/brazil/cpf'
import { fetchAndPersistOfficialIdentity } from '@/lib/patients/services/patient-identity.service'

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

    const { patientDni, patientCpf, patientGenderCode, careCountry, patientPhone, patientName, tier, kioskId, pharmacyId, symptomSummary, referralCode, qrToken, lgpdConsent, telemedicineConsent, useSessionIdentity } = body
    const wantsSessionIdentity = useSessionIdentity === true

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

    const supabase = createAstroAdminClient(locals.runtime?.env)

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

    let effectivePatientDni: unknown = patientDni
    let effectivePatientCpf: unknown = patientCpf
    let effectivePatientPhone: unknown = patientPhone
    let effectivePatientName: unknown = patientName
    let effectivePatientGenderCode: unknown = patientGenderCode

    let context: Awaited<ReturnType<typeof resolvePatientContext>> = null
    if (wantsSessionIdentity) {
      context = await resolvePatientContext(request, locals)
      if (!context) {
        return unauthorized('authenticated_patient_session_required')
      }
      if (!context.careCountry) {
        return conflict('Selecciona tu país de atención en el portal del paciente antes de continuar')
      }
      if (careCountry !== context.careCountry) {
        return forbidden('patient_inactive_or_country_mismatch')
      }

      const sessionAdmin = supabase as unknown as SupabaseClient
      const [patientRowRes, profileRowRes, latestDispatchRes] = await Promise.all([
        sessionAdmin
          .from('patients')
          .select('dni,gender,official_full_name,official_first_name,official_last_name')
          .eq('id', context.patientId)
          .maybeSingle(),
        sessionAdmin
          .from('profiles')
          .select('first_name,last_name,phone')
          .eq('user_id', context.userId)
          .maybeSingle(),
        sessionAdmin
          .from('pharmacy_dispatch_requests')
          .select('patient_dni,patient_cpf,patient_phone,patient_name')
          .eq('patient_id', context.patientId)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ])

      const patientRow = patientRowRes.data as {
        dni?: string | null
        gender?: string | null
        official_full_name?: string | null
        official_first_name?: string | null
        official_last_name?: string | null
      } | null
      const profileRow = profileRowRes.data as {
        first_name?: string | null
        last_name?: string | null
        phone?: string | null
      } | null
      const latestRow = latestDispatchRes.data as {
        patient_dni?: string | null
        patient_cpf?: string | null
        patient_phone?: string | null
        patient_name?: string | null
      } | null

      if (!effectivePatientCpf && !effectivePatientDni) {
        if (latestRow?.patient_cpf) effectivePatientCpf = latestRow.patient_cpf
        else if (patientRow?.dni) effectivePatientDni = patientRow.dni
        else if (latestRow?.patient_dni) effectivePatientDni = latestRow.patient_dni
      }
      if (!effectivePatientPhone) {
        effectivePatientPhone = profileRow?.phone?.trim() || latestRow?.patient_phone?.trim() || ''
      }
      if (!effectivePatientName) {
        const profileName = [profileRow?.first_name, profileRow?.last_name]
          .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
          .join(' ')
          .trim()
        const officialName =
          patientRow?.official_full_name?.trim() ||
          [patientRow?.official_first_name, patientRow?.official_last_name]
            .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
            .join(' ')
            .trim()
        effectivePatientName = profileName || officialName || latestRow?.patient_name?.trim() || 'Paciente AutaMedica'
      }
      if (!effectivePatientGenderCode && typeof patientRow?.gender === 'string') {
        const g = patientRow.gender.trim().toLowerCase()
        if (g === 'female' || g === 'f') effectivePatientGenderCode = 'F'
        else if (g === 'male' || g === 'm') effectivePatientGenderCode = 'M'
        else if (g === 'other' || g === 'x') effectivePatientGenderCode = 'X'
      }
    }

    let sanitizedDni: string | null = null
    let sanitizedCpf: string | null = null
    const clientProvidedDocument = Boolean(patientDni || patientCpf)
    if (wantsSessionIdentity && !effectivePatientDni && !effectivePatientCpf) {
      sanitizedDni = null
      sanitizedCpf = null
    } else {
      const document = resolveDispatchDocument(effectivePatientDni, effectivePatientCpf)
      if (document.ok === false) {
        if (wantsSessionIdentity && !clientProvidedDocument) {
          sanitizedDni = null
          sanitizedCpf = null
        } else {
          return badRequest(document.message)
        }
      } else {
        sanitizedDni = document.dni
        sanitizedCpf = document.cpf
      }
    }
    // RENAPER enrichment only applies when an Argentine DNI is actually provided.
    const requiresRenaperSex = careCountry === 'AR' && sanitizedDni !== null
    const sanitizedGenderCode = requiresRenaperSex && ['F', 'M', 'X'].includes(String(effectivePatientGenderCode ?? ''))
      ? effectivePatientGenderCode as 'F' | 'M' | 'X'
      : null

    let sanitizedPhone = ''
    if (typeof effectivePatientPhone === 'string' && effectivePatientPhone.trim()) {
      sanitizedPhone = effectivePatientPhone.trim().replace(/[^\d+()-\s]/g, '')
      if (!wantsSessionIdentity && (sanitizedPhone.replace(/\D/g, '').length < 6 || sanitizedPhone.length > 30)) {
        return badRequest('Teléfono celular inválido')
      }
      if (sanitizedPhone.length > 30) sanitizedPhone = sanitizedPhone.slice(0, 30)
    } else if (!wantsSessionIdentity) {
      return badRequest('Teléfono celular requerido')
    }

    const sanitizedName = typeof effectivePatientName === 'string' && effectivePatientName.trim()
      ? effectivePatientName.trim().slice(0, 120)
      : (wantsSessionIdentity ? 'Paciente AutaMedica' : null)

    const sanitizedSymptoms = typeof symptomSummary === 'string' && symptomSummary.trim()
      ? symptomSummary.trim().slice(0, 500)
      : null

    const selectedTier: DispatchTierCategory = (typeof tier === 'string' && VALID_TIERS.includes(tier as DispatchTierCategory))
      ? (tier as DispatchTierCategory)
      : 'general'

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

    if (!wantsSessionIdentity) {
      context = await resolvePatientContext(request, locals)
    }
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

    // Capacity never blocks intake or payment (Eduardo, 2026-12-24): a paid
    // consultation without immediate attention becomes a consultation credit
    // and keeps first place in queue. Availability is shown, not a pay gate.

    if (countryPricing.require_payment_before_dispatch && !operationalSwitches?.global_pix_mp_payments_enabled) {
      return serviceUnavailable('global_pix_mp_payments_disabled')
    }

    if (countryPricing.require_payment_before_dispatch && !hasSecureGuestPaymentSecret(locals.runtime?.env)) {
      return serviceUnavailable('pharmacy_checkout_guest_security_not_configured')
    }

    const secret = resolveGuestSecret(locals.runtime?.env)
    if (!secret) {
      logger.error('[api/pharmacy/dispatch/request] GUEST_TOKEN_SECRET missing or invalid')
      return serviceUnavailable(countryPricing.require_payment_before_dispatch
        ? 'pharmacy_checkout_guest_security_not_configured'
        : 'guest_token_not_configured')
    }

    const dispatchStartedAt = new Date().toISOString()
    // An authenticated browser may arrive from another shortcut or device
    // without the original recovery token. Detect an ongoing request within
    // the same window as recover-queue, without returning its data or tokens.
    // When the authenticated session flow explicitly requests session-backed
    // entry (`useSessionIdentity`), reconcile and resume the active request
    // idempotently so reloads and double-clicks never duplicate reservations
    // or wallet debits.
    if (context && (sessionUser?.id || wantsSessionIdentity) && !mobileUserId) {
      const activeAdmin = supabase as unknown as SupabaseClient
      const { data: activeRaw, error: lookupError } = await activeAdmin
        .from('pharmacy_dispatch_requests')
        .select('id,status,care_country,cloudflare_room_id,search_started_at,payment_funding_source,credit_id,patient_name,patient_dni,patient_cpf,patient_phone,tier_requested,symptom_summary,created_at,assigned_doctor_id,previous_doctor_id,kiosk_id,pharmacy_id,matched_at,call_started_at,call_ended_at')
        .eq('requested_by_user_id', context.userId)
        .eq('patient_id', context.patientId)
        .eq('care_country', context.careCountry)
        .in('status', ['pending_payment', 'searching', 'matched', 'in_call'])
        .gte('created_at', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())
        .limit(1)
        .maybeSingle()
      if (lookupError) return serviceUnavailable('pharmacy_dispatch_lookup_unavailable')
      const active = activeRaw as {
        id: string
        status: string
        care_country: string | null
        cloudflare_room_id: string
        search_started_at: string | null
        payment_funding_source?: string | null
        credit_id?: string | null
        patient_name?: string | null
        patient_dni?: string | null
        patient_cpf?: string | null
        patient_phone?: string | null
      } | null
      if (active) {
        if (!wantsSessionIdentity) {
          return conflict('pharmacy_dispatch_already_active')
        }

        const adminClient = activeAdmin
        const { data: activePayment } = await adminClient
          .from('pharmacy_dispatch_payments')
          .select('id,status,provider,amount_minor,wallet_credit_cents,external_amount_minor')
          .eq('dispatch_request_id', active.id)
          .maybeSingle()

        let resumedRequest: Record<string, unknown> = { ...active }
        let resumedFundedByCredit =
          active.payment_funding_source === 'consultation_credit' ||
          active.payment_funding_source === 'patient_wallet' ||
          Boolean(active.credit_id) ||
          (activePayment?.status === 'approved' && activePayment?.provider === 'autamedica_wallet')
        let resumedFundingSource: string | null = active.payment_funding_source ?? (
          activePayment?.status === 'approved' && activePayment?.provider === 'autamedica_wallet'
            ? 'patient_wallet'
            : null
        )
        let resumedCreditId: string | null = active.credit_id ?? null
        let resumedWalletAppliedCents = Number(activePayment?.wallet_credit_cents ?? 0)
        let resumedExternalAmountCents =
          resumedFundedByCredit || activePayment?.status === 'approved'
            ? 0
            : typeof activePayment?.external_amount_minor === 'number'
              ? Number(activePayment.external_amount_minor)
              : Number(countryPricing.consultation_price_minor)
        let resumedRemainingWalletCents: number | null = null

        if (
          active.status === 'pending_payment'
          && !resumedFundedByCredit
          && activePayment?.status !== 'approved'
        ) {
          const reconciledCredit = await consultationCreditsService.reconcileDispatchCredit(
            adminClient,
            {
              id: active.id,
              patient_id: context.patientId,
              care_country: (context.careCountry ?? careCountry) as 'AR' | 'BR',
              status: active.status,
              payment_funding_source: active.payment_funding_source ?? null,
              credit_id: active.credit_id ?? null,
              authenticatedOwner: true,
            },
            Boolean(activePayment),
          ).catch(() => ({ fundedByCredit: false, creditId: null }))

          if (reconciledCredit.fundedByCredit && reconciledCredit.creditId) {
            resumedFundedByCredit = true
            resumedFundingSource = 'consultation_credit'
            resumedCreditId = reconciledCredit.creditId
            resumedWalletAppliedCents = 0
            resumedExternalAmountCents = 0
            resumedRequest = {
              ...resumedRequest,
              status: 'searching',
              search_started_at: active.search_started_at ?? dispatchStartedAt,
              payment_funding_source: 'consultation_credit',
              credit_id: reconciledCredit.creditId,
            }
          } else if (!activePayment || ['rejected', 'cancelled', 'failed'].includes(String(activePayment.status))) {
            const activeQuote = await mixedWalletService.quotePayment(adminClient, {
              patientId: context.patientId,
              totalAmountCents: Number(countryPricing.consultation_price_minor),
              currency: countryPricing.currency as 'ARS' | 'BRL',
              paymentDomain: 'pharmacy_dispatch',
              targetId: active.id,
            }).catch(() => null)

            if (activeQuote?.ok && activeQuote.mode === 'wallet_full') {
              const fullPay = await mixedWalletService.payDispatchWithWallet(adminClient, {
                dispatchRequestId: active.id,
                patientId: context.patientId,
                idempotencyKey: `patient_wallet_dispatch_payment:${active.id}`,
              }).catch(() => null)

              if (fullPay?.success && fullPay.dispatchPaymentId) {
                resumedFundedByCredit = true
                resumedFundingSource = 'patient_wallet'
                resumedWalletAppliedCents = Number(countryPricing.consultation_price_minor)
                resumedExternalAmountCents = 0
                resumedRemainingWalletCents = fullPay.newAvailableCreditCents
                resumedRequest = {
                  ...resumedRequest,
                  status: 'searching',
                  search_started_at: active.search_started_at ?? dispatchStartedAt,
                  payment_funding_source: 'patient_wallet',
                }
              }
            } else if (activeQuote?.ok && activeQuote.mode === 'mixed' && activeQuote.walletAppliedCents > 0) {
              resumedFundingSource = 'mixed_wallet_mercadopago'
              resumedWalletAppliedCents = activeQuote.walletAppliedCents
              resumedExternalAmountCents = activeQuote.externalAmountCents
              resumedRemainingWalletCents = activeQuote.remainingWalletCents
            }
          }
        }

        const resumedRoomId = active.cloudflare_room_id
        const resumedAccessToken = await signGuestToken(
          {
            callId: active.id,
            roomId: resumedRoomId,
            guestName: (active.patient_name?.trim() || sanitizedName || 'Paciente AutaMedica').trim(),
          },
          secret,
        )

        return jsonOk({
          request: resumedRequest,
          cloudflare_room_id: resumedRoomId,
          accessToken: resumedAccessToken,
          fundedByCredit: resumedFundedByCredit,
          fundingSource: resumedFundingSource,
          creditId: resumedCreditId,
          paymentApproved:
            resumedFundedByCredit ||
            activePayment?.status === 'approved' ||
            ['searching', 'matched', 'in_call'].includes(String(resumedRequest.status)),
          walletAppliedCents: resumedWalletAppliedCents,
          externalAmountCents: resumedExternalAmountCents,
          remainingWalletCents: resumedRemainingWalletCents,
          idempotentResume: true,
        })
      }
    }
    const insertPayload = {
      care_country: context?.careCountry ?? careCountry,
      payment_started_at: countryPricing.require_payment_before_dispatch ? dispatchStartedAt : null,
      search_started_at: countryPricing.require_payment_before_dispatch ? null : dispatchStartedAt,
      patient_id: context?.patientId ?? null,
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
      status: countryPricing.require_payment_before_dispatch ? 'pending_payment' as const : 'searching' as const,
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

    let finalRequest: typeof data & {
      payment_funding_source?: 'direct_payment' | 'consultation_credit' | 'patient_wallet' | 'mixed_wallet_mercadopago'
      credit_id?: string | null
    } = data
    let fundedByCredit = false
    let fundingSource: 'direct_payment' | 'consultation_credit' | 'patient_wallet' | 'mixed_wallet_mercadopago' = 'direct_payment'
    let creditId: string | null = null
    let walletAppliedCents = 0
    let externalAmountCents = Number(countryPricing.consultation_price_minor ?? 0)
    let remainingWalletCents: number | null = null

    // If the authenticated patient holds an available consultation credit or
    // sufficient patient_wallet balance for this country, apply it atomically
    // and enter searching via the Gen-2 engine without double-charging.
    // Partial wallet balance keeps pending_payment and reports exact difference.
    if (
      context?.patientId
      && countryPricing.require_payment_before_dispatch
      && insertPayload.status === 'pending_payment'
    ) {
      const adminClient = supabase as unknown as SupabaseClient
      const priceMinor = Number(countryPricing.consultation_price_minor)
      const billingCurrency = countryPricing.currency as 'ARS' | 'BRL'

      try {
        const reservation = await consultationCreditsService.reserveForDispatch(
          adminClient,
          {
            patientId: context.patientId,
            dispatchRequestId: data.id,
            careCountry: (context.careCountry ?? careCountry) as 'AR' | 'BR',
          },
        )
        if (reservation.reserved && reservation.creditId) {
          fundedByCredit = true
          fundingSource = 'consultation_credit'
          creditId = reservation.creditId
          externalAmountCents = 0
          finalRequest = {
            ...data,
            status: 'searching' as const,
            search_started_at: data.search_started_at ?? dispatchStartedAt,
            payment_funding_source: 'consultation_credit',
            credit_id: reservation.creditId,
          }
        }
      } catch (creditError) {
        logger.warn('[api/pharmacy/dispatch/request] consultation_credit_reserve_fallback_to_payment', {
          requestId: data.id,
          reason: creditError instanceof Error ? creditError.message : 'unknown',
        })
      }

      if (!fundedByCredit && priceMinor > 0) {
        try {
          const walletQuote = await mixedWalletService.quotePayment(adminClient, {
            patientId: context.patientId,
            totalAmountCents: priceMinor,
            currency: billingCurrency,
            paymentDomain: 'pharmacy_dispatch',
            targetId: data.id,
          })
          if (walletQuote.ok && walletQuote.mode === 'wallet_full') {
            const fullPay = await mixedWalletService.payDispatchWithWallet(adminClient, {
              dispatchRequestId: data.id,
              patientId: context.patientId,
              idempotencyKey: `patient_wallet_dispatch_payment:${data.id}`,
            })
            if (fullPay.success && fullPay.dispatchPaymentId) {
              fundedByCredit = true
              fundingSource = 'patient_wallet'
              walletAppliedCents = priceMinor
              externalAmountCents = 0
              remainingWalletCents = fullPay.newAvailableCreditCents
              finalRequest = {
                ...data,
                status: 'searching' as const,
                search_started_at: data.search_started_at ?? dispatchStartedAt,
                payment_funding_source: 'patient_wallet',
              }
            }
          } else if (walletQuote.ok && walletQuote.mode === 'mixed' && walletQuote.walletAppliedCents > 0) {
            fundingSource = 'mixed_wallet_mercadopago'
            walletAppliedCents = walletQuote.walletAppliedCents
            externalAmountCents = walletQuote.externalAmountCents
            remainingWalletCents = walletQuote.remainingWalletCents
          }
        } catch (walletError) {
          logger.warn('[api/pharmacy/dispatch/request] wallet_settlement_fallback_to_payment', {
            requestId: data.id,
            reason: walletError instanceof Error ? walletError.message : 'unknown',
          })
        }
      }
    }

    return jsonOk({
      request: finalRequest,
      cloudflare_room_id: cloudflareRoomId,
      accessToken,
      recoveryToken,
      fundedByCredit,
      fundingSource,
      creditId,
      walletAppliedCents,
      externalAmountCents,
      remainingWalletCents,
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

