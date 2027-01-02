import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database, Json } from '@autamedica/types'
import { logger } from '@autamedica/shared'
import { getRuntimeEnvValue } from '@/lib/runtime-env'
import { reconcilePharmacyProviderPayment } from '@/lib/pharmacy/payments/referral-finance'
import {
  APPOINTMENT_PAYMENT_COMMISSION_BPS,
  APPOINTMENT_PAYMENT_PROVIDER,
  MERCADOPAGO_STATEMENT_DESCRIPTOR,
  calculateNetAmount,
  calculatePlatformFeeAmount,
} from '@/lib/payments/constants'
import { centsToMajorUnit, majorUnitToCents } from '@/lib/payments/money'
import {
  ARGENTINA_MERCADOPAGO_BROKER_BASE_URL,
  ARGENTINA_MERCADOPAGO_BROKER_PATH,
  getMercadoPagoMarketToken,
  normalizeWalletTopupReturnOrigin,
  resolveBillingCurrency,
  resolveMercadoPagoMarketExecution,
  type BillingCurrency,
} from '@/lib/payments/billing-currency'
import {
  DEFAULT_TIMEZONE_BY_COUNTRY,
  getAppointmentTypeLabel,
  isValidIanaTimeZone,
} from '@/i18n/patient-localization'
import { createMercadoPagoBrokerHeaders } from '@/lib/payments/mercadopago-broker-signature'
import {
  reconcileWalletTopupPayment,
  type VerifiedWalletTopupProviderPayment,
} from '@/lib/payments/wallet-topup-reconciliation'
import { careEpisodesService } from '@/lib/clinical-safety/services/care-episodes.service'
import { getOperationalPaymentSwitches } from '@/lib/payments/operational-switches'
import {
  evaluatePaymentWebhookTransition,
  isPaymentLifecycleStatus,
  type AttributionOriginType,
  type PaymentLifecycleStatus,
} from '@/lib/payments/reconciliation-state-machine'
import { mixedWalletService } from '@/lib/payments/mixed-wallet.service'

type Db = SupabaseClient<Database>

type AppointmentPaymentStatus = PaymentLifecycleStatus

type ExistingAppointmentPayment = {
  id: string
  status: AppointmentPaymentStatus
  checkout_url: string | null
  provider_preference_id: string | null
  gross_amount: number
  wallet_credit_cents?: number | null
  external_amount_cents?: number | null
  wallet_reservation_id?: string | null
  currency: string
  patient_id: string
  doctor_id: string
}

type PatientWalletBalance = {
  available_credit_cents: number | null
  currency?: string | null
}

type PatientWalletPaymentResult = {
  success: boolean
  message: string
  appointment_payment_id: string | null
  ledger_id: string | null
  amount_cents: number
  new_available_credit_cents: number | null
}

interface MercadoPagoPreferenceResponse {
  id: string
  init_point: string
}

interface MercadoPagoPaymentDetail {
  id: number | string
  status: string
  status_detail?: string | null
  transaction_amount: number
  transaction_amount_refunded?: number | null
  fee_details?: Array<{ amount?: number | null; type?: string | null }> | null
  currency_id: string
  payment_method_id?: string | null
  external_reference?: string | null
  date_approved?: string | null
  date_last_updated?: string | null
  transaction_details?: Record<string, unknown> | null
  metadata?: Record<string, unknown> | null
}

interface AppointmentWithPaymentContext {
  id: string
  patient_id: string | null
  doctor_id: string | null
  start_time: string | null
  type: string | null
  status: string | null
  doctor: {
    id: string
    consultation_fee: number | null
    care_country?: string | null
    timezone?: string | null
    payout_cbu: string | null
    payout_alias: string | null
  } | null
}

const MERCADOPAGO_API = 'https://api.mercadopago.com'

function getMercadoPagoToken(): string {
  const token = getRuntimeEnvValue('MERCADOPAGO_ACCESS_TOKEN') ?? import.meta.env?.MERCADOPAGO_ACCESS_TOKEN
  if (!token) throw new Error('payment_access_token_missing')
  return token
}

function readRuntimeString(
  name: string,
  runtimeEnv?: Record<string, unknown>,
): string | undefined {
  const fromRuntime = runtimeEnv?.[name]
  if (typeof fromRuntime === 'string' && fromRuntime.trim()) {
    return fromRuntime
  }
  return getRuntimeEnvValue(name)
    ?? (import.meta.env as Record<string, string | undefined> | undefined)?.[name]
}

function getWebhookSecret(runtimeEnv?: Record<string, unknown>): string {
  return readRuntimeString('MERCADOPAGO_WEBHOOK_SECRET', runtimeEnv) ?? ''
}

function getAppUrl(runtimeEnv?: Record<string, unknown>): string {
  const appUrl = readRuntimeString('PUBLIC_APP_URL', runtimeEnv)
  if (!appUrl) throw new Error('payment_app_url_missing')
  return appUrl.replace(/\/+$/, '')
}

function assertWebhookRuntimeConfigured(runtimeEnv?: Record<string, unknown>): void {
  if (!getWebhookSecret(runtimeEnv)) {
    throw new Error('payment_webhook_secret_missing')
  }

  getAppUrl(runtimeEnv)
}

async function mpFetch<T>(
  path: string,
  options: RequestInit = {},
  overrideToken?: string,
): Promise<T> {
  const token = overrideToken ?? getMercadoPagoToken()
  const res = await fetch(`${MERCADOPAGO_API}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...options.headers,
    },
  })

  if (!res.ok) {
    const body = await res.text()
    logger.error('[appointment-payments] MercadoPago API error', {
      status: res.status,
      body,
      path,
    })
    throw new Error(`MercadoPago API ${res.status}: ${body}`)
  }

  return res.json() as Promise<T>
}

function mapMercadoPagoStatus(status: string): AppointmentPaymentStatus {
  const mapping: Record<string, AppointmentPaymentStatus> = {
    approved: 'approved',
    rejected: 'rejected',
    refunded: 'refunded',
    partially_refunded: 'partially_refunded',
    charged_back: 'charged_back',
    cancelled: 'cancelled',
    canceled: 'cancelled',
    pending: 'pending',
    in_process: 'pending',
  }

  return mapping[status] ?? 'pending'
}

function extractProviderFeeCents(payment: MercadoPagoPaymentDetail): number {
  const details = Array.isArray(payment.fee_details) ? payment.fee_details : []
  let totalCents = 0
  for (const fee of details) {
    if (typeof fee?.amount === 'number' && Number.isFinite(fee.amount) && fee.amount > 0) {
      totalCents += majorUnitToCents(fee.amount)
    }
  }
  return totalCents
}

function resolveAppointmentPaymentStatus(payment: MercadoPagoPaymentDetail): AppointmentPaymentStatus {
  if (payment.status === 'charged_back') {
    return 'charged_back'
  }

  const totalCents = majorUnitToCents(payment.transaction_amount)
  const refundedCents =
    typeof payment.transaction_amount_refunded === 'number' &&
    Number.isFinite(payment.transaction_amount_refunded) &&
    payment.transaction_amount_refunded > 0
      ? majorUnitToCents(payment.transaction_amount_refunded)
      : 0

  if (payment.status === 'refunded' || (totalCents > 0 && refundedCents >= totalCents)) {
    return 'refunded'
  }

  if (
    refundedCents > 0 ||
    payment.status === 'partially_refunded' ||
    payment.status_detail === 'partially_refunded'
  ) {
    return 'partially_refunded'
  }

  const mapped = mapMercadoPagoStatus(payment.status)

  if (mapped === 'pending' && payment.date_approved) {
    return 'approved'
  }

  return mapped
}

function serializeMetadata(input: Record<string, unknown>): Json {
  return input as Json
}

function normalizeWhatsappPhone(value?: string | null): string | null {
  const phone = value?.replace(/[^0-9]/g, '') ?? ''
  return phone.length >= 8 ? phone : null
}

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false

  let result = 0
  for (let index = 0; index < left.length; index += 1) {
    result |= left.charCodeAt(index) ^ right.charCodeAt(index)
  }

  return result === 0
}

function parseMercadoPagoSignature(signature: string): { ts: string | null; v1: string | null } {
  return signature.split(',').reduce<{ ts: string | null; v1: string | null }>(
    (acc, part) => {
      const [rawKey, ...rawValue] = part.split('=')
      const key = rawKey?.trim()
      const value = rawValue.join('=').trim()
      if (key === 'ts') acc.ts = value
      if (key === 'v1') acc.v1 = value
      return acc
    },
    { ts: null, v1: null },
  )
}

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(message))

  return [...new Uint8Array(signature)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

async function findAppointmentWithDoctor(
  supabase: Db,
  appointmentId: string,
): Promise<AppointmentWithPaymentContext | null> {
  const { data, error } = await supabase
    .from('appointments')
    .select('id, patient_id, doctor_id, start_time, type, status, doctor:doctors!appointments_doctor_id_fkey(id, consultation_fee, care_country, timezone, payout_cbu, payout_alias)')
    .eq('id', appointmentId)
    .maybeSingle()

  if (error) {
    logger.error('[appointment-payments] findAppointmentWithDoctor failed', { appointmentId, error })
    throw error
  }

  return data as unknown as AppointmentWithPaymentContext | null
}

async function resolveAppointmentBillingCurrency(
  supabase: Db,
  patientId: string,
  doctorCareCountry: string | null | undefined,
): Promise<{ currency: BillingCurrency; country: 'AR' | 'BR' }> {
  const [{ data: patient, error: patientError }, { data: wallet, error: walletError }] = await Promise.all([
    supabase
      .from('patients')
      .select('care_country')
      .eq('id', patientId)
      .maybeSingle(),
    supabase
      .from('patient_wallets' as never)
      .select('currency')
      .eq('patient_id', patientId)
      .maybeSingle<{ currency: string | null }>(),
  ])

  if (patientError) throw patientError
  if (walletError) throw walletError

  const patientCountry = (patient as { care_country?: string | null } | null)?.care_country?.trim().toUpperCase() ?? null
  const normalizedDoctorCountry = doctorCareCountry?.trim().toUpperCase() ?? null

  if (
    (patientCountry !== 'AR' && patientCountry !== 'BR') ||
    (normalizedDoctorCountry && normalizedDoctorCountry !== patientCountry)
  ) {
    throw new Error('care_country_mismatch_or_unset')
  }

  const resolved = resolveBillingCurrency({
    patientCareCountry: patientCountry,
    walletCurrency: wallet?.currency ?? null,
  })
  if (!resolved.ok || !('currency' in resolved)) {
    throw new Error('error' in resolved ? resolved.error : 'billing_currency_unresolved')
  }

  return { currency: resolved.currency, country: patientCountry }
}

async function updateAppointmentStatus(
  supabase: Db,
  appointmentId: string,
  status: string,
): Promise<void> {
  const { error } = await supabase
    .from('appointments')
    .update({
      status,
      updated_at: new Date().toISOString(),
    } as never)
    .eq('id', appointmentId)

  if (error) {
    logger.error('[appointment-payments] updateAppointmentStatus failed', {
      appointmentId,
      status,
      error,
    })
    throw error
  }
}

async function ensureDoctorWhatsAppJobForConfirmedAppointment(
  supabase: Db,
  appointment: AppointmentWithPaymentContext,
): Promise<void> {
  if (!appointment.doctor_id || !appointment.patient_id || !appointment.start_time) return

  const { data: doctor, error: doctorError } = await supabase
    .from('doctors')
    .select('user_id')
    .eq('id', appointment.doctor_id)
    .maybeSingle()

  if (doctorError || !doctor?.user_id) {
    logger.error('[appointment-payments] doctor profile owner lookup failed', {
      appointmentId: appointment.id,
      doctorId: appointment.doctor_id,
      error: doctorError,
    })
    return
  }

  const { data: doctorProfile, error: doctorProfileError } = await supabase
    .from('profiles')
    .select('first_name, phone')
    .eq('user_id', doctor.user_id)
    .maybeSingle()

  if (doctorProfileError) {
    logger.error('[appointment-payments] doctor profile lookup failed', {
      appointmentId: appointment.id,
      doctorId: appointment.doctor_id,
      error: doctorProfileError,
    })
    return
  }

  const doctorPhone = normalizeWhatsappPhone(doctorProfile?.phone)
  if (!doctorPhone) {
    logger.warn('[appointment-payments] doctor WhatsApp phone missing', {
      appointmentId: appointment.id,
      doctorId: appointment.doctor_id,
    })
    return
  }

  const { data: patient } = await supabase
    .from('patients')
    .select('user_id')
    .eq('id', appointment.patient_id)
    .maybeSingle()

  const { data: patientProfile } = patient?.user_id
    ? await supabase
      .from('profiles')
      .select('first_name, last_name')
      .eq('user_id', patient.user_id)
      .maybeSingle()
    : { data: null }

  const doctorCountry = appointment.doctor?.care_country === 'BR' ? 'BR' : 'AR'
  const isDoctorPt = doctorCountry === 'BR'
  const doctorTimeZone = isValidIanaTimeZone(appointment.doctor?.timezone)
    ? appointment.doctor.timezone
    : DEFAULT_TIMEZONE_BY_COUNTRY[doctorCountry]

  const patientName = [patientProfile?.first_name, patientProfile?.last_name].filter(Boolean).join(' ').trim() || (isDoctorPt ? 'Um paciente' : 'Un paciente')
  const start = new Date(appointment.start_time).toLocaleString(isDoctorPt ? 'pt-BR' : 'es-AR', {
    timeZone: doctorTimeZone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
  const localizedType = getAppointmentTypeLabel(appointment.type, isDoctorPt ? 'pt' : 'es')
  const message = isDoctorPt
    ? [
        'AutaMedica - nova consulta confirmada',
        `Paciente: ${patientName}`,
        `Data e horário (${doctorTimeZone}): ${start}`,
        `Tipo de atendimento: ${localizedType}`,
        'Revise a agenda e o contexto clínico antes do atendimento.',
        'Agenda médica: https://doctor.autamedica.com/doctors/appointments',
      ].join('\n')
    : [
        'AutaMedica - nueva consulta confirmada',
        `Paciente: ${patientName}`,
        `Fecha y hora (${doctorTimeZone}): ${start}`,
        `Tipo de atención: ${localizedType}`,
        'Revisá la agenda y el contexto clínico antes del turno.',
        'Agenda médica: https://doctor.autamedica.com/doctors/appointments',
      ].join('\n')

  const { error } = await supabase
    .schema('growth_os')
    .from('doctor_whatsapp_jobs')
    .insert({
      appointment_id: appointment.id,
      doctor_id: appointment.doctor_id,
      user_id: doctor.user_id,
      recipient_phone: doctorPhone,
      message,
      dedupe_key: `doctor_whatsapp:appointment_confirmed:${appointment.id}`,
    } as never)

  if (error && error.code !== '23505') {
    logger.error('[appointment-payments] doctor WhatsApp job fallback failed', {
      appointmentId: appointment.id,
      doctorId: appointment.doctor_id,
      error,
    })
  }
}

export const appointmentPaymentsService = {
  async createCheckoutPreference(
    supabase: Db,
    input: {
      appointmentId: string
      patientId: string
      runtimeEnv?: Record<string, unknown>
      returnBaseUrl?: string
      expectedAmountCents?: number
      expectedCurrency?: string
      // Issue #1570: a full-wallet debit may only happen after the patient
      // explicitly confirmed amount + funding source on a final review step.
      // Callers that merely created a checkout preference (e.g. "Continuar
      // al pago") must omit this flag and receive `confirmation_required`.
      confirmWalletDebit?: boolean
      attribution?: {
        originType?: AttributionOriginType
        sourceCode?: string | null
        campaignCode?: string | null
      }
    },
  ): Promise<{
    appointmentPaymentId: string
    checkoutUrl: string | null
    preferenceId: string | null
    amount: number
    totalAmountCents?: number
    walletAppliedCents?: number
    externalAmountCents?: number
    walletReservationId?: string | null
    currency: string
    paymentSource: 'mercadopago' | 'patient_wallet' | 'mixed_wallet_mercadopago'
    status: 'checkout_required' | 'covered_by_credit' | 'confirmation_required'
    walletLedgerId?: string | null
    remainingCreditCents?: number | null
    walletAvailableCents?: number | null
    walletBalanceAfterCents?: number | null
  }> {
    const appointment = await findAppointmentWithDoctor(supabase, input.appointmentId)
    if (!appointment) throw new Error('appointment_not_found')
    if (appointment.patient_id !== input.patientId) throw new Error('appointment_access_denied')
    if (!appointment.doctor_id || !appointment.doctor) throw new Error('appointment_doctor_missing')
    const switches = await getOperationalPaymentSwitches(supabase).catch(() => null)
    if (!switches?.global_pix_mp_payments_enabled) throw new Error('global_pix_mp_payments_disabled')

    const amountCents = appointment.doctor.consultation_fee
    if (!amountCents || amountCents <= 0) throw new Error('doctor_consultation_fee_missing')

    const { currency: billingCurrency, country: marketCountry } = await resolveAppointmentBillingCurrency(
      supabase,
      input.patientId,
      appointment.doctor.care_country,
    )

    if (
      typeof input.expectedCurrency === 'string' &&
      input.expectedCurrency.trim().length > 0 &&
      input.expectedCurrency.trim().toUpperCase() !== billingCurrency
    ) {
      throw new Error('payment_offer_currency_mismatch')
    }

    if (
      typeof input.expectedAmountCents === 'number' &&
      Number.isFinite(input.expectedAmountCents) &&
      input.expectedAmountCents !== amountCents
    ) {
      throw new Error('payment_offer_amount_mismatch')
    }

    const existing = await (supabase as unknown as SupabaseClient)
      .from('appointment_payments')
      .select('id, status, checkout_url, provider_preference_id, gross_amount, wallet_credit_cents, external_amount_cents, wallet_reservation_id, currency, patient_id, doctor_id')
      .eq('appointment_id', appointment.id)
      .maybeSingle<ExistingAppointmentPayment>()

    if (existing.error) {
      logger.error('[appointment-payments] existing payment lookup failed', {
        appointmentId: appointment.id,
        error: existing.error,
      })
      throw existing.error
    }

    if (existing.data && existing.data.currency !== billingCurrency) {
      throw new Error('billing_currency_conflict')
    }

    if (existing.data?.status === 'approved') {
      const existingPayment = existing.data as ExistingAppointmentPayment
      const isWalletPayment = existingPayment.provider_preference_id === null
        && existingPayment.checkout_url === null
      return {
        appointmentPaymentId: existingPayment.id,
        checkoutUrl: existingPayment.checkout_url ?? null,
        preferenceId: existingPayment.provider_preference_id ?? null,
        amount: existingPayment.gross_amount,
        currency: existingPayment.currency,
        paymentSource: isWalletPayment ? 'patient_wallet' : 'mercadopago',
        status: isWalletPayment ? 'covered_by_credit' : 'checkout_required',
      }
    }

    if (
      existing.data?.status === 'pending' &&
      existing.data.checkout_url &&
      existing.data.provider_preference_id &&
      existing.data.gross_amount === amountCents
    ) {
      const existingPayment = existing.data as unknown as ExistingAppointmentPayment
      const existingWalletApplied = Number(existingPayment.wallet_credit_cents ?? 0)
      const existingExternalCents = typeof existingPayment.external_amount_cents === 'number'
        ? existingPayment.external_amount_cents
        : Math.max(0, existingPayment.gross_amount - existingWalletApplied)
      return {
        appointmentPaymentId: existingPayment.id,
        checkoutUrl: existingPayment.checkout_url,
        preferenceId: existingPayment.provider_preference_id,
        amount: existingExternalCents,
        totalAmountCents: existingPayment.gross_amount,
        walletAppliedCents: existingWalletApplied,
        externalAmountCents: existingExternalCents,
        walletReservationId: existingPayment.wallet_reservation_id ?? null,
        currency: existingPayment.currency,
        paymentSource: existingWalletApplied > 0 ? 'mixed_wallet_mercadopago' : 'mercadopago',
        status: 'checkout_required',
      }
    }

    const { data: walletRows, error: walletError } = await (supabase as unknown as SupabaseClient)
      .rpc('patient_wallet_get_balance', { p_patient_id: input.patientId })

    if (walletError) {
      logger.error('[appointment-payments] patient wallet balance lookup failed', {
        appointmentId: appointment.id,
        patientId: input.patientId,
        error: walletError,
      })
      throw walletError
    }

    const walletBalance = Array.isArray(walletRows)
      ? walletRows[0] as PatientWalletBalance | undefined
      : null
    const availableCreditCents = Number(walletBalance?.available_credit_cents ?? 0)
    const walletCurrency = walletBalance?.currency?.trim().toUpperCase() ?? null

    if (
      availableCreditCents >= amountCents &&
      (!walletCurrency || walletCurrency === billingCurrency)
    ) {
      // Issue #1570 (P0 billing): never debit the prepaid balance as a side
      // effect of opening checkout. Without the patient's explicit final
      // confirmation, report what would be charged and debit nothing: no
      // wallet RPC, no payment row, no appointment confirmation. The debit
      // RPC below is idempotent per appointment (`patient_wallet_payment:
      // <appointmentId>`), so a confirmed retry/double-click charges once.
      if (input.confirmWalletDebit !== true) {
        return {
          appointmentPaymentId: existing.data?.id ?? '',
          checkoutUrl: null,
          preferenceId: null,
          amount: amountCents,
          totalAmountCents: amountCents,
          walletAppliedCents: 0,
          externalAmountCents: 0,
          walletReservationId: null,
          currency: billingCurrency,
          paymentSource: 'patient_wallet',
          status: 'confirmation_required',
          walletLedgerId: null,
          remainingCreditCents: availableCreditCents,
          walletAvailableCents: availableCreditCents,
          walletBalanceAfterCents: availableCreditCents - amountCents,
        }
      }

      const { data: walletPaymentRows, error: walletPaymentError } = await (supabase as unknown as SupabaseClient)
        .rpc('pay_appointment_with_patient_wallet', {
          p_appointment_id: appointment.id,
          p_patient_id: input.patientId,
          p_idempotency_key: `patient_wallet_payment:${appointment.id}`,
        })

      if (walletPaymentError) {
        logger.error('[appointment-payments] patient wallet payment failed', {
          appointmentId: appointment.id,
          patientId: input.patientId,
          error: walletPaymentError,
        })
        throw walletPaymentError
      }

      const walletPayment = Array.isArray(walletPaymentRows)
        ? walletPaymentRows[0] as PatientWalletPaymentResult | undefined
        : null

      if (!walletPayment?.success || !walletPayment.appointment_payment_id) {
        throw new Error(walletPayment?.message || 'patient_wallet_payment_failed')
      }

      await ensureDoctorWhatsAppJobForConfirmedAppointment(supabase, appointment)
      try {
        await careEpisodesService.upsertForPaidAppointment(supabase, appointment.id)
      } catch (episodeError) {
        logger.error('[appointment-payments] episode creation failed after wallet confirmation', {
          appointmentId: appointment.id,
          error: episodeError instanceof Error ? episodeError.message : String(episodeError),
        })
      }

      return {
        appointmentPaymentId: walletPayment.appointment_payment_id,
        checkoutUrl: null,
        preferenceId: null,
        amount: walletPayment.amount_cents,
        totalAmountCents: amountCents,
        walletAppliedCents: amountCents,
        externalAmountCents: 0,
        currency: billingCurrency,
        paymentSource: 'patient_wallet',
        status: 'covered_by_credit',
        walletLedgerId: walletPayment.ledger_id,
        remainingCreditCents: walletPayment.new_available_credit_cents,
        walletAvailableCents: availableCreditCents,
        walletBalanceAfterCents: walletPayment.new_available_credit_cents,
      }
    }

    // Partial wallet credit: atomically reserve available balance in locked_credit_cents
    // before creating Mercado Pago preference for ONLY the remaining difference.
    let walletAppliedCents = 0
    let externalAmountCents = amountCents
    let walletReservationId: string | null = null

    if (
      availableCreditCents > 0 &&
      availableCreditCents < amountCents &&
      (!walletCurrency || walletCurrency === billingCurrency)
    ) {
      const reservation = await mixedWalletService.reserveForPayment(
        supabase as unknown as SupabaseClient,
        {
          patientId: input.patientId,
          paymentDomain: 'appointment',
          targetId: appointment.id,
          totalAmountCents: amountCents,
          currency: billingCurrency,
        },
      )
      if (!reservation.ok) {
        throw new Error(reservation.error ?? 'billing_currency_conflict')
      }
      if (reservation.mode === 'mixed' && reservation.walletAppliedCents > 0 && reservation.externalAmountCents > 0) {
        walletAppliedCents = reservation.walletAppliedCents
        externalAmountCents = reservation.externalAmountCents
        walletReservationId = reservation.reservationId
      }
    }

    const marketExecution = resolveMercadoPagoMarketExecution(billingCurrency)
    if ('error' in marketExecution) {
      if (walletReservationId) {
        await mixedWalletService.releaseReservation(
          supabase as unknown as SupabaseClient,
          walletReservationId,
          marketExecution.error,
        ).catch(() => {})
      }
      throw new Error(marketExecution.error)
    }
    let preferenceId = ''
    let checkoutUrl = ''

    try {
      if (marketExecution.boundary === 'argentina_company_broker_mla') {
        const brokerBody = JSON.stringify({
          action: 'create_appointment_preference',
          appointmentId: appointment.id,
          patientId: input.patientId,
          doctorId: appointment.doctor_id,
          amountMinor: externalAmountCents,
          appointmentType: appointment.type ?? 'consultation',
          returnBaseUrl: normalizeWalletTopupReturnOrigin(input.returnBaseUrl),
        })
        const brokerHeaders = await createMercadoPagoBrokerHeaders(
          'POST',
          marketExecution.brokerPath,
          brokerBody,
          input.runtimeEnv,
        )
        const brokerResponse = await fetch(
          marketExecution.brokerUrl,
          {
            method: 'POST',
            headers: brokerHeaders,
            body: brokerBody,
            signal: AbortSignal.timeout(18000),
          },
        )
        if (!brokerResponse.ok) {
          logger.error('[appointment-payments] Argentina appointment checkout broker unavailable', {
            status: brokerResponse.status,
            appointmentId: appointment.id,
          })
          throw new Error('argentina_appointment_broker_unavailable')
        }

        const brokerResult = await brokerResponse.json() as {
          success?: boolean
          data?: { id?: string; init_point?: string; currency?: string }
        }
        if (
          brokerResult.success !== true ||
          brokerResult.data?.currency !== 'ARS' ||
          !brokerResult.data?.id ||
          !brokerResult.data?.init_point?.startsWith('https://')
        ) {
          throw new Error('argentina_appointment_broker_response_invalid')
        }

        preferenceId = brokerResult.data.id
        checkoutUrl = brokerResult.data.init_point
      } else {
        assertWebhookRuntimeConfigured(input.runtimeEnv)

        const token = getMercadoPagoMarketToken('BRL', (name) => readRuntimeString(name, input.runtimeEnv))
        if (!token) {
          throw new Error('mercadopago_br_token_missing')
        }

        const appUrl = getAppUrl(input.runtimeEnv)
        const returnOrigin = input.returnBaseUrl
          ? normalizeWalletTopupReturnOrigin(input.returnBaseUrl)
          : appUrl
        const amount = centsToMajorUnit(externalAmountCents)
        const mpResponse = await mpFetch<MercadoPagoPreferenceResponse>(
          '/checkout/preferences',
          {
            method: 'POST',
            body: JSON.stringify({
              items: [{
                title: walletAppliedCents > 0
                  ? 'AutaMedica - Consulta médica (diferença após saldo)'
                  : 'AutaMedica - Consulta médica',
                description: `Consulta ${appointment.type ?? 'consultation'} com revisão de encerramento incluída quando indicada`,
                quantity: 1,
                unit_price: amount,
                currency_id: 'BRL',
              }],
              back_urls: {
                success: `${returnOrigin}/patients/appointments?payment=success&appointmentId=${appointment.id}`,
                failure: `${returnOrigin}/patients/appointments?payment=failure&appointmentId=${appointment.id}`,
                pending: `${returnOrigin}/patients/appointments?payment=pending&appointmentId=${appointment.id}`,
              },
              auto_return: 'approved',
              statement_descriptor: MERCADOPAGO_STATEMENT_DESCRIPTOR,
              external_reference: `apt:${appointment.id}`,
              notification_url: `${appUrl}/api/payments/mercadopago/webhook`,
              metadata: {
                payment_type: 'appointment',
                appointment_id: appointment.id,
                patient_id: appointment.patient_id,
                doctor_id: appointment.doctor_id,
                amount_cents: externalAmountCents,
                total_amount_cents: amountCents,
                wallet_credit_cents: walletAppliedCents,
                currency: 'BRL',
                country_code: 'BR',
                care_model: 'episode_safe_closure',
                ceeds_closure_included: true,
              },
            }),
          },
          token,
        )
        preferenceId = mpResponse.id
        checkoutUrl = mpResponse.init_point
      }
    } catch (providerError) {
      if (walletReservationId) {
        await mixedWalletService.releaseReservation(
          supabase as unknown as SupabaseClient,
          walletReservationId,
          'appointment_checkout_create_failed',
        ).catch(() => {})
      }
      throw providerError
    }

    const { data, error } = await supabase
      .from('appointment_payments')
      .upsert({
        appointment_id: appointment.id,
        patient_id: input.patientId,
        doctor_id: appointment.doctor_id,
        gross_amount: amountCents,
        ...(walletAppliedCents > 0 ? {
          wallet_credit_cents: walletAppliedCents,
          external_amount_cents: externalAmountCents,
          wallet_reservation_id: walletReservationId,
        } : {}),
        currency: billingCurrency,
        status: 'pending',
        provider: APPOINTMENT_PAYMENT_PROVIDER,
        provider_preference_id: preferenceId,
        checkout_url: checkoutUrl,
        idempotency_key: `appointment_payment:${appointment.id}`,
        metadata: serializeMetadata({
          appointment_id: appointment.id,
          doctor_id: appointment.doctor_id,
          patient_id: appointment.patient_id,
          currency: billingCurrency,
          country_code: marketCountry,
          commission_bps: APPOINTMENT_PAYMENT_COMMISSION_BPS,
          care_model: 'episode_safe_closure',
          ceeds_closure_included: true,
          patient_billable_ceeds_review: false,
          ...(walletAppliedCents > 0 ? {
            wallet_credit_cents: walletAppliedCents,
            external_amount_cents: externalAmountCents,
            wallet_reservation_id: walletReservationId,
            funding_source: 'mixed_wallet_mercadopago',
          } : {}),
          ...(input.attribution?.originType ? { origin_type: input.attribution.originType } : {}),
          ...(input.attribution?.sourceCode ? { source_code: input.attribution.sourceCode } : {}),
          ...(input.attribution?.campaignCode ? { campaign_code: input.attribution.campaignCode } : {}),
        }),
        updated_at: new Date().toISOString(),
      } as never, {
        onConflict: 'appointment_id',
      })
      .select('id')
      .single()

    if (error) {
      if (walletReservationId) {
        await mixedWalletService.releaseReservation(
          supabase as unknown as SupabaseClient,
          walletReservationId,
          'appointment_payment_upsert_failed',
        ).catch(() => {})
      }
      logger.error('[appointment-payments] upsert appointment payment failed', {
        appointmentId: appointment.id,
        error,
      })
      throw error
    }

    if (appointment.status !== 'payment_pending') {
      await updateAppointmentStatus(supabase, appointment.id, 'payment_pending')
    }

    return {
      appointmentPaymentId: data.id,
      checkoutUrl,
      preferenceId,
      amount: externalAmountCents,
      totalAmountCents: amountCents,
      walletAppliedCents,
      externalAmountCents,
      walletReservationId,
      currency: billingCurrency,
      paymentSource: walletAppliedCents > 0 ? 'mixed_wallet_mercadopago' : 'mercadopago',
      status: 'checkout_required',
    }
  },

  async hasApprovedPayment(supabase: Db, appointmentId: string): Promise<boolean> {
    const { data, error } = await supabase
      .from('appointment_payments')
      .select('id')
      .eq('appointment_id', appointmentId)
      .eq('status', 'approved')
      .maybeSingle()

    if (error) {
      logger.error('[appointment-payments] hasApprovedPayment failed', { appointmentId, error })
      throw error
    }

    return Boolean(data)
  },

  async handleWebhookNotification(
    supabase: Db,
    type: string,
    dataId: string,
  ): Promise<{ handled: boolean; ignored?: boolean; reason?: string }> {
    if (type !== 'payment') {
      logger.info('[appointment-payments] Unhandled MercadoPago webhook type', { type, dataId })
      return { handled: false, ignored: true, reason: `unhandled_type:${type}` }
    }

    // Si es un ID de prueba simulado por Mercado Pago Developers (ej: 123456 o test_payment_id)
    if (dataId === '123456' || dataId === 'test_payment_id') {
      logger.info('[appointment-payments] Simulated MercadoPago test payment received', { dataId })
      return { handled: false, ignored: true, reason: 'payment_not_found_or_simulated' }
    }

    let payment: MercadoPagoPaymentDetail
    try {
      payment = await mpFetch<MercadoPagoPaymentDetail>(`/v1/payments/${dataId}`)
    } catch (fetchError) {
      const errMsg = fetchError instanceof Error ? fetchError.message : String(fetchError)
      // Si Mercado Pago devuelve 404 (pago de prueba o inexistente), registrar warning y retornar 200
      if (errMsg.includes('404') || errMsg.includes('not_found')) {
        logger.warn('[appointment-payments] Webhook payment ID not found in MercadoPago (simulated or expired)', {
          dataId,
          error: errMsg,
        })
        return { handled: false, ignored: true, reason: 'payment_not_found_or_simulated' }
      }
      throw fetchError
    }

    // Pharmacy QR consultations are paid against an explicitly authorized
    // dispatch, not an appointment guessed from DNI/CPF/name/phone.
    if (payment.metadata?.payment_type === 'pharmacy_consultation' ||
        payment.external_reference?.startsWith('pharm:')) {
      const reconciliation = await reconcilePharmacyProviderPayment(
        supabase as unknown as SupabaseClient, payment,
      )
      return {
        handled: reconciliation.handled,
        ignored: !reconciliation.handled,
        reason: reconciliation.reason,
      }
    }

    const isWalletTopup =
      payment.metadata?.type === 'wallet_topup' ||
      payment.metadata?.payment_type === 'wallet_topup'
    if (isWalletTopup) {
      // Web/Patients webhook owns Brazil (MLB / BRL) exclusively.
      // Argentine (MLA / ARS) wallet topups arrive via paciente.autamedica.com/api/ops/mercadopago/argentina-webhook
      // and are verified against MLA through the empresa.autamedica.com HMAC broker.
      const reconciliation = await reconcileWalletTopupPayment(
        supabase as unknown as SupabaseClient,
        payment,
        {
          expectedCurrency: 'BRL',
          requireExternalReference: false,
          requireMetadataAmount: false,
          allowLegacyPixReference: true,
        },
      )
      return {
        handled: reconciliation.handled,
        ignored: !reconciliation.handled,
        reason: reconciliation.reason,
      }
    }

    const isSubscription =
      payment.metadata?.type === 'subscription' ||
      payment.metadata?.payment_type === 'subscription' ||
      (typeof payment.external_reference === 'string' && payment.external_reference.startsWith('sub:'))

    if (isSubscription) {
      const patientId =
        (payment.metadata?.patient_id as string | undefined) ??
        (typeof payment.external_reference === 'string' && payment.external_reference.startsWith('sub:')
          ? payment.external_reference.slice(4)
          : null)

      const status = resolveAppointmentPaymentStatus(payment)

      if (patientId) {
        if (status === 'approved') {
          const { error: subError } = await supabase.from('patient_subscriptions' as never).upsert(
            {
              patient_id: patientId,
              tier: 'cuidado',
              status: 'active',
              price_cents: majorUnitToCents(payment.transaction_amount) || 4990,
              currency: payment.currency_id || 'BRL',
              payment_provider: 'mercadopago_pix',
              provider_subscription_id: String(payment.id),
              current_period_start: new Date().toISOString(),
              current_period_end: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
              updated_at: new Date().toISOString(),
            } as never,
            { onConflict: 'patient_id' },
          )

          if (subError) {
            logger.error('[appointment-payments] Webhook subscription activation failed', {
              paymentId: payment.id,
              patientId,
              error: subError,
            })
            throw subError
          }

          // Ensure Health Reserve in DB
          const { error: reserveError } = await supabase.rpc('ensure_patient_health_reserve' as never, {
            p_patient_id: patientId,
          } as never)

          if (reserveError) {
            logger.error('[appointment-payments] Webhook ensure_patient_health_reserve failed', {
              patientId,
              error: reserveError,
            })
          }

          logger.info('[appointment-payments] Webhook Plano Cuidado subscription activated successfully', {
            paymentId: payment.id,
            patientId,
          })
        }
      }
      return { handled: true }
    }

    return appointmentPaymentsService.reconcileVerifiedAppointmentPayment(supabase, payment, {
      expectedCurrency: 'BRL',
    })
  },

  async reconcileVerifiedAppointmentPayment(
    supabase: Db,
    payment: MercadoPagoPaymentDetail,
    options?: { expectedCurrency?: BillingCurrency },
  ): Promise<{ handled: boolean; ignored?: boolean; reason?: string }> {
    const appointmentId =
      typeof payment.metadata?.appointment_id === 'string'
        ? payment.metadata.appointment_id
        : payment.external_reference?.startsWith('apt:')
          ? payment.external_reference.slice(4)
          : payment.external_reference ?? null

    if (!appointmentId) {
      logger.warn('[appointment-payments] Payment without appointment reference', {
        paymentId: payment.id,
      })
      return { handled: false, ignored: true, reason: 'missing_appointment_reference' }
    }

    const appointment = await findAppointmentWithDoctor(supabase, appointmentId)
    if (!appointment?.patient_id || !appointment.doctor_id) {
      logger.warn('[appointment-payments] Appointment missing patient or doctor while processing webhook', {
        appointmentId,
        paymentId: payment.id,
      })
      return { handled: false, ignored: true, reason: 'appointment_missing_patient_or_doctor' }
    }

    const status = resolveAppointmentPaymentStatus(payment)
    const amountCents = majorUnitToCents(payment.transaction_amount)
    const currency = payment.currency_id?.trim().toUpperCase() ?? ''

    if (options?.expectedCurrency && currency !== options.expectedCurrency) {
      logger.warn('[appointment-payments] Webhook appointment payment currency outside runtime market', {
        appointmentId,
        paymentId: payment.id,
        currency,
        expectedCurrency: options.expectedCurrency,
      })
      return { handled: false, ignored: true, reason: 'payment_currency_mismatch' }
    }

    const { data: existingPayment, error: existingPaymentError } = await (supabase as unknown as SupabaseClient)
      .from('appointment_payments')
      .select('id, status, gross_amount, wallet_credit_cents, external_amount_cents, wallet_reservation_id, currency, patient_id, doctor_id, provider_payment_id, refunded_amount_cents')
      .eq('appointment_id', appointment.id)
      .maybeSingle()

    if (existingPaymentError) {
      logger.error('[appointment-payments] existing payment lookup from webhook failed', {
        appointmentId,
        paymentId: payment.id,
        error: existingPaymentError,
      })
      throw existingPaymentError
    }

    const existingRow = existingPayment as unknown as (null | {
      id: string
      status?: string | null
      gross_amount: number
      wallet_credit_cents?: number | null
      external_amount_cents?: number | null
      wallet_reservation_id?: string | null
      currency: string
      patient_id: string
      doctor_id: string
      provider_payment_id?: string | null
      refunded_amount_cents?: number | null
    })

    const marketCurrency: BillingCurrency | null =
      appointment.doctor?.care_country === 'BR'
        ? 'BRL'
        : appointment.doctor?.care_country === 'AR'
          ? 'ARS'
          : null

    const existingWalletCreditCents = Number(existingRow?.wallet_credit_cents ?? 0)
    const expectedExternalAmountCents = existingRow
      ? (typeof existingRow.external_amount_cents === 'number'
        ? existingRow.external_amount_cents
        : Math.max(0, existingRow.gross_amount - existingWalletCreditCents))
      : (appointment.doctor?.consultation_fee ?? null)
    const expectedCurrency = existingRow?.currency ?? marketCurrency ?? options?.expectedCurrency ?? null

    if (!expectedCurrency || currency !== expectedCurrency) {
      throw new Error(`payment_currency_mismatch:${currency}:${expectedCurrency ?? 'unresolved'}`)
    }

    if (status === 'approved' && expectedExternalAmountCents !== null && amountCents !== expectedExternalAmountCents) {
      throw new Error(`payment_amount_mismatch:${amountCents}:${expectedExternalAmountCents}`)
    }

    if (
      existingRow &&
      (existingRow.patient_id !== appointment.patient_id || existingRow.doctor_id !== appointment.doctor_id)
    ) {
      throw new Error('payment_appointment_party_mismatch')
    }

    const incomingRefundedCents =
      status === 'refunded'
        ? amountCents
        : typeof payment.transaction_amount_refunded === 'number' &&
            Number.isFinite(payment.transaction_amount_refunded) &&
            payment.transaction_amount_refunded > 0
          ? majorUnitToCents(payment.transaction_amount_refunded)
          : 0

    const currentStatus = isPaymentLifecycleStatus(existingRow?.status) ? existingRow.status : null
    const transition = evaluatePaymentWebhookTransition({
      currentStatus,
      incomingStatus: status,
      currentProviderPaymentId: existingRow?.provider_payment_id ?? null,
      incomingProviderPaymentId: String(payment.id),
      currentRefundedCents: Number(existingRow?.refunded_amount_cents ?? 0),
      incomingRefundedCents,
    })

    if (transition.action === 'reject_conflict') {
      logger.error('[appointment-payments] Provider payment ID conflict on confirmed payment', {
        appointmentId,
        currentProviderPaymentId: existingRow?.provider_payment_id ?? null,
        incomingProviderPaymentId: String(payment.id),
      })
      throw new Error(transition.reason)
    }

    if (transition.action === 'ignore_out_of_order' || transition.action === 'noop_idempotent') {
      // Repair appointments still stuck in payment_pending on idempotent approved replays.
      if (
        transition.action === 'noop_idempotent' &&
        currentStatus === 'approved' &&
        status === 'approved' &&
        appointment.status === 'payment_pending'
      ) {
        await updateAppointmentStatus(supabase, appointment.id, 'confirmed')
        return { handled: true, ignored: false, reason: 'repaired_appointment_payment_pending' }
      }

      logger.info('[appointment-payments] Skipping non-advancing webhook state transition', {
        appointmentId,
        paymentId: payment.id,
        currentStatus,
        incomingStatus: status,
        decision: transition.action,
        reason: transition.reason,
      })
      return { handled: true, ignored: true, reason: transition.reason }
    }

    const providerFeeCents = extractProviderFeeCents(payment)
    const confirmedTimestamp =
      status === 'approved' || status === 'partially_refunded' || status === 'refunded' || status === 'charged_back'
        ? payment.date_approved ?? new Date().toISOString()
        : null

    const grossAmountCents = existingRow?.gross_amount ?? amountCents
    const { error } = await supabase
      .from('appointment_payments')
      .upsert({
        appointment_id: appointment.id,
        patient_id: appointment.patient_id,
        doctor_id: appointment.doctor_id,
        gross_amount: grossAmountCents,
        ...(existingWalletCreditCents > 0 ? {
          wallet_credit_cents: existingWalletCreditCents,
          external_amount_cents: expectedExternalAmountCents ?? amountCents,
          wallet_reservation_id: existingRow?.wallet_reservation_id ?? null,
        } : {}),
        currency,
        status,
        provider: APPOINTMENT_PAYMENT_PROVIDER,
        provider_payment_id: String(payment.id),
        idempotency_key: `appointment_payment:${appointment.id}`,
        paid_at: confirmedTimestamp,
        confirmed_at: confirmedTimestamp,
        provider_fee_cents: providerFeeCents,
        refunded_amount_cents: Math.max(Number(existingRow?.refunded_amount_cents ?? 0), incomingRefundedCents),
        metadata: serializeMetadata({
          ...(payment.metadata ?? {}),
          mp_status: payment.status,
          mp_status_detail: payment.status_detail ?? null,
          mp_date_approved: payment.date_approved ?? null,
          mp_date_last_updated: payment.date_last_updated ?? null,
          mp_transaction_details: payment.transaction_details ?? null,
          payment_method_id: payment.payment_method_id ?? null,
          ...(existingWalletCreditCents > 0 ? {
            wallet_credit_cents: existingWalletCreditCents,
            external_amount_cents: expectedExternalAmountCents ?? amountCents,
            wallet_reservation_id: existingRow?.wallet_reservation_id ?? null,
            funding_source: 'mixed_wallet_mercadopago',
          } : {}),
        }),
        updated_at: new Date().toISOString(),
      } as never, {
        onConflict: 'appointment_id',
      })

    if (error) {
      logger.error('[appointment-payments] upsert from webhook failed', {
        appointmentId,
        paymentId: payment.id,
        error,
      })
      throw error
    }

    if (status === 'approved') {
      await updateAppointmentStatus(supabase, appointment.id, 'confirmed')
      await ensureDoctorWhatsAppJobForConfirmedAppointment(supabase, appointment)
      try {
        await careEpisodesService.upsertForPaidAppointment(supabase, appointment.id)
      } catch (episodeError) {
        logger.error('[appointment-payments] episode creation failed after confirmation', {
          appointmentId: appointment.id,
          error: episodeError instanceof Error ? episodeError.message : String(episodeError),
        })
      }
    } else if (status === 'refunded' || status === 'cancelled' || status === 'charged_back') {
      // Preserve the original ledger entry without destructive deletion and mark
      // its reconciliation state idempotently when the payment is refunded/cancelled/charged_back.
      const { data: existingEarning } = await supabase
        .from('doctor_earnings')
        .select('id, status, metadata')
        .eq('appointment_id', appointment.id)
        .maybeSingle()

      if (
        existingEarning &&
        existingEarning.status !== 'refunded' &&
        existingEarning.status !== 'cancelled'
      ) {
        const prevMeta =
          typeof existingEarning.metadata === 'object' && existingEarning.metadata
            ? (existingEarning.metadata as Record<string, unknown>)
            : {}
        const nextStatus = status === 'cancelled' ? 'cancelled' : 'refunded'
        const { error: earningUpdateError } = await supabase
          .from('doctor_earnings')
          .update({
            status: nextStatus,
            metadata: serializeMetadata({
              ...prevMeta,
              previous_status: existingEarning.status,
              reconciled_at: new Date().toISOString(),
              refund_reason:
                payment.status_detail ??
                (status === 'charged_back'
                  ? 'provider_chargeback'
                  : status === 'refunded'
                    ? 'provider_refund'
                    : 'provider_cancellation'),
              provider_payment_id: String(payment.id),
            }),
            updated_at: new Date().toISOString(),
          } as never)
          .eq('id', existingEarning.id)

        if (earningUpdateError) {
          logger.error('[appointment-payments] doctor_earnings refund reconciliation failed', {
            appointmentId: appointment.id,
            earningId: existingEarning.id,
            error: earningUpdateError,
          })
        }
      }
    }

    return { handled: true }
  },

  async createDoctorEarningForAppointment(
    supabase: Db,
    appointmentId: string,
  ): Promise<void> {
    const { data: payment, error: paymentError } = await supabase
      .from('appointment_payments')
      .select('id, doctor_id, gross_amount, currency, status, metadata, doctor:doctors!appointment_payments_doctor_id_fkey(payout_cbu, payout_alias)')
      .eq('appointment_id', appointmentId)
      .eq('status', 'approved')
      .maybeSingle()

    if (paymentError) {
      logger.error('[appointment-payments] createDoctorEarning payment lookup failed', {
        appointmentId,
        error: paymentError,
      })
      throw paymentError
    }

    if (!payment) {
      return
    }

    await careEpisodesService.upsertForPaidAppointment(supabase, appointmentId)

    const platformFeeAmount = calculatePlatformFeeAmount(payment.gross_amount)
    const processorFeeAmount = 0
    const netAmount = calculateNetAmount(payment.gross_amount, processorFeeAmount)

    const { error } = await supabase
      .from('doctor_earnings')
      .upsert({
        doctor_id: payment.doctor_id,
        appointment_id: appointmentId,
        appointment_payment_id: payment.id,
        gross_amount: payment.gross_amount,
        platform_fee_amount: platformFeeAmount,
        processor_fee_amount: processorFeeAmount,
        net_amount: netAmount,
        currency: payment.currency,
        status: 'pending',
        payout_cbu_snapshot: payment.doctor?.payout_cbu ?? null,
        payout_alias_snapshot: payment.doctor?.payout_alias ?? null,
        metadata: serializeMetadata({
          ...(typeof payment.metadata === 'object' && payment.metadata ? payment.metadata as Record<string, unknown> : {}),
          commission_bps: APPOINTMENT_PAYMENT_COMMISSION_BPS,
        }),
        updated_at: new Date().toISOString(),
      } as never, {
        onConflict: 'appointment_id',
      })

    if (error) {
      logger.error('[appointment-payments] createDoctorEarning upsert failed', {
        appointmentId,
        error,
      })
      throw error
    }
  },

  async createWalletTopupPreference(
    _supabase: Db,
    patientId: string,
    amountCents: number,
    patientEmail: string,
    currency: BillingCurrency,
    runtimeEnv?: Record<string, unknown>,
    options?: { returnBaseUrl?: string },
  ): Promise<{
    preferenceId: string
    checkoutUrl: string
  }> {
    const marketExecution = resolveMercadoPagoMarketExecution(currency)
    if ('error' in marketExecution) {
      throw new Error(marketExecution.error)
    }

    // Argentina (ARS / MLA) is owned exclusively by autamedica-companies (empresa.autamedica.com).
    // Never read MERCADOPAGO_ACCESS_TOKEN or an Argentine token in the Web/Patient runtime.
    if (marketExecution.boundary === 'argentina_company_broker_mla') {
      const brokerBody = JSON.stringify({
        action: 'create_wallet_topup_preference',
        patientId,
        amountMinor: amountCents,
        payerEmail: patientEmail,
        returnBaseUrl: normalizeWalletTopupReturnOrigin(options?.returnBaseUrl),
      })
      const brokerHeaders = await createMercadoPagoBrokerHeaders(
        'POST',
        marketExecution.brokerPath,
        brokerBody,
        runtimeEnv,
      )
      const brokerResponse = await fetch(
        marketExecution.brokerUrl,
        {
          method: 'POST',
          headers: brokerHeaders,
          body: brokerBody,
          signal: AbortSignal.timeout(18000),
        },
      )
      if (!brokerResponse.ok) {
        logger.error('[appointment-payments] Argentina wallet topup broker unavailable', {
          status: brokerResponse.status,
          patientId,
        })
        throw new Error('argentina_wallet_topup_broker_unavailable')
      }

      const brokerResult = await brokerResponse.json() as {
        success?: boolean
        data?: { id?: string; init_point?: string; currency?: string }
      }
      const preferenceId = brokerResult.data?.id ?? ''
      const checkoutUrl = brokerResult.data?.init_point ?? ''
      if (
        brokerResult.success !== true ||
        brokerResult.data?.currency !== 'ARS' ||
        !preferenceId ||
        !checkoutUrl.startsWith('https://')
      ) {
        throw new Error('argentina_wallet_topup_broker_response_invalid')
      }

      return { preferenceId, checkoutUrl }
    }

    // Brazil (BRL / MLB) uses exclusively the MLB credential owned by autamedica-web / autamedica-patients.
    assertWebhookRuntimeConfigured(runtimeEnv)

    const token = getMercadoPagoMarketToken('BRL', (name) => readRuntimeString(name, runtimeEnv))
    if (!token) {
      throw new Error('mercadopago_br_token_missing')
    }

    const appUrl = getAppUrl(runtimeEnv)
    const returnOrigin = options?.returnBaseUrl
      ? normalizeWalletTopupReturnOrigin(options.returnBaseUrl)
      : appUrl
    const amount = centsToMajorUnit(amountCents)
    const mpResponse = await mpFetch<MercadoPagoPreferenceResponse>(
      '/checkout/preferences',
      {
        method: 'POST',
        body: JSON.stringify({
          items: [{
            title: 'AutaMedica - Adicionar Saldo',
            description: 'Crédito virtual na carteira para consultas médicas na AutaMedica',
            quantity: 1,
            unit_price: amount,
            currency_id: 'BRL',
          }],
          payer: {
            email: patientEmail,
          },
          external_reference: `wallet_topup:${patientId}`,
          back_urls: {
            success: `${returnOrigin}/patients/appointments?payment=success&type=wallet_topup`,
            failure: `${returnOrigin}/patients/appointments?payment=failure&type=wallet_topup`,
            pending: `${returnOrigin}/patients/appointments?payment=pending&type=wallet_topup`,
          },
          auto_return: 'approved',
          statement_descriptor: MERCADOPAGO_STATEMENT_DESCRIPTOR,
          notification_url: `${appUrl}/api/payments/mercadopago/webhook`,
          metadata: {
            type: 'wallet_topup',
            payment_type: 'wallet_topup',
            patient_id: patientId,
            amount_cents: amountCents,
            currency: 'BRL',
            country_code: 'BR',
          },
        }),
      },
      token,
    )

    return {
      preferenceId: mpResponse.id,
      checkoutUrl: mpResponse.init_point,
    }
  },

  async lookupArgentinaWalletTopupPayment(
    input: {
      patientId: string
      paymentId?: string
    },
    runtimeEnv?: Record<string, unknown>,
  ): Promise<{
    found: boolean
    payment?: VerifiedWalletTopupProviderPayment
    payments?: VerifiedWalletTopupProviderPayment[]
  }> {
    const brokerBody = JSON.stringify({
      action: input.paymentId ? 'get_wallet_topup_payment' : 'search_wallet_topup_payment',
      patientId: input.patientId,
      ...(input.paymentId ? { paymentId: input.paymentId } : {}),
    })
    const brokerHeaders = await createMercadoPagoBrokerHeaders(
      'POST',
      ARGENTINA_MERCADOPAGO_BROKER_PATH,
      brokerBody,
      runtimeEnv,
    )
    const brokerResponse = await fetch(
      `${ARGENTINA_MERCADOPAGO_BROKER_BASE_URL}${ARGENTINA_MERCADOPAGO_BROKER_PATH}`,
      {
        method: 'POST',
        headers: brokerHeaders,
        body: brokerBody,
        signal: AbortSignal.timeout(12000),
      },
    )
    if (!brokerResponse.ok) {
      throw new Error('argentina_wallet_topup_broker_unavailable')
    }
    const brokerResult = await brokerResponse.json() as {
      success?: boolean
      data?: {
        found?: boolean
        payment?: VerifiedWalletTopupProviderPayment
        payments?: VerifiedWalletTopupProviderPayment[]
      }
    }
    if (brokerResult.success !== true || typeof brokerResult.data?.found !== 'boolean') {
      throw new Error('argentina_wallet_topup_broker_response_invalid')
    }
    return {
      found: brokerResult.data.found,
      ...(brokerResult.data.payment ? { payment: brokerResult.data.payment } : {}),
      ...(brokerResult.data.payments ? { payments: brokerResult.data.payments } : {}),
    }
  },

  async validateWebhookSignature(input: {
    signature: string | null
    requestId: string | null
    dataId: string | null
  }): Promise<boolean> {
    const secret = getWebhookSecret()
    if (!secret || !input.signature || !input.requestId || !input.dataId) return false

    const { ts, v1 } = parseMercadoPagoSignature(input.signature)
    if (!ts || !v1) return false

    const manifest = `id:${input.dataId};request-id:${input.requestId};ts:${ts};`
    const expected = await hmacSha256Hex(secret, manifest)

    return constantTimeEqual(expected, v1)
  },
}
