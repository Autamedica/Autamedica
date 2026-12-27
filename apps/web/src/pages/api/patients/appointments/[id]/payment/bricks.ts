import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import {
  badRequest,
  conflict,
  internalError,
  jsonOk,
  notFound,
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
import { appointmentPaymentsService } from '@/lib/payments/services/appointment-payments.service'
import { mixedWalletService } from '@/lib/payments/mixed-wallet.service'
import { captureSentryException } from '@/lib/observability/sentry'

export const prerender = false

const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{16,96}$/

interface AppointmentWithDoctorRow {
  id: string
  patient_id: string
  doctor_id: string | null
  type: string | null
  status: string
  doctor?: {
    id: string
    consultation_fee: number | null
    care_country: string | null
  } | Array<{
    id: string
    consultation_fee: number | null
    care_country: string | null
  }> | null
}

interface PatientRow {
  id: string
  care_country: string | null
}

interface ExistingAppointmentPaymentRow {
  id: string
  status: string
  gross_amount: number
  currency: string
  provider_payment_id: string | null
}

interface PatientWalletBalanceRow {
  available_credit_cents: number | string | null
  currency: string | null
}

interface WalletPayResultRow {
  success: boolean
  appointment_payment_id?: string | null
  ledger_id?: string | null
  amount_cents?: number | null
}

interface VerifiedBrokerAppointmentPayment {
  id: string | number
  status: string
  status_detail?: string | null
  transaction_amount: number
  currency_id: string
  external_reference?: string | null
  date_approved?: string | null
  metadata?: Record<string, unknown> | null
}

export const POST: APIRoute = async ({ request, params, locals }) => {
  const context = await resolvePatientContext(request, locals)
  if (!context) return unauthorized()

  const appointmentId = params.id?.trim() ?? ''
  if (!appointmentId) return notFound('appointment_not_found')

  let failureStage = 'initialize'
  let brokerHttpStatus: number | null = null
  let reservedWalletId: string | null = null
  let admin: SupabaseClient | null = null

  try {
    const body = await request.json().catch(() => null)
    const idempotencyKey = typeof body?.idempotencyKey === 'string' ? body.idempotencyKey.trim() : ''
    const formData =
      body?.formData && typeof body.formData === 'object' && !Array.isArray(body.formData)
        ? body.formData as Record<string, unknown>
        : null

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

    const adminClient = createAstroAdminClient(locals.runtime?.env) as unknown as SupabaseClient
    admin = adminClient
    const switches = await getOperationalPaymentSwitches(adminClient).catch(() => null)
    if (!switches?.global_pix_mp_payments_enabled) {
      return serviceUnavailable('global_pix_mp_payments_disabled')
    }

    failureStage = 'load_appointment'
    const [
      { data: appointmentRaw, error: appointmentError },
      { data: patientRow, error: patientError },
      { data: profileRow },
    ] = await Promise.all([
      admin
        .from('appointments')
        .select('id, patient_id, doctor_id, type, status, doctor:doctors!appointments_doctor_id_fkey(id, consultation_fee, care_country)')
        .eq('id', appointmentId)
        .maybeSingle(),
      admin
        .from('patients')
        .select('id, care_country')
        .eq('id', context.patientId)
        .maybeSingle(),
      admin
        .from('profiles')
        .select('email')
        .eq('user_id', context.userId)
        .maybeSingle(),
    ])

    if (appointmentError) throw appointmentError
    if (patientError) throw patientError

    const appointment = appointmentRaw as unknown as AppointmentWithDoctorRow | null
    if (!appointment) return notFound('appointment_not_found')
    if (appointment.patient_id !== context.patientId) return unauthorized('appointment_access_denied')
    if (!appointment.doctor_id) return conflict('appointment_doctor_missing')

    const doctor = Array.isArray(appointment.doctor)
      ? appointment.doctor[0] ?? null
      : appointment.doctor ?? null
    if (!doctor) return conflict('appointment_doctor_missing')

    // Server-authoritative consultation fee only; never trust client-supplied amount.
    const amountCents = Number(doctor.consultation_fee)
    if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
      return conflict('doctor_consultation_fee_missing')
    }

    const patient = patientRow as PatientRow | null
    const patientCareCountry = (patient?.care_country ?? context.careCountry)?.trim().toUpperCase() ?? null
    const doctorCareCountry = doctor.care_country?.trim().toUpperCase() ?? null
    if (doctorCareCountry && patientCareCountry && doctorCareCountry !== patientCareCountry) {
      return conflict('care_country_mismatch_or_unset')
    }

    const billing = resolveBillingCurrency({
      patientCareCountry,
    })
    if (!billing.ok || !('currency' in billing)) {
      return conflict('error' in billing ? billing.error : 'billing_currency_unresolved')
    }
    if (billing.currency !== 'ARS' || (body?.currency != null && body.currency !== 'ARS')) {
      return conflict('billing_currency_conflict')
    }

    failureStage = 'check_existing_payment'
    const { data: existingRaw, error: existingError } = await admin
      .from('appointment_payments')
      .select('id, status, gross_amount, currency, provider_payment_id')
      .eq('appointment_id', appointment.id)
      .maybeSingle()
    if (existingError) throw existingError

    const existing = existingRaw as ExistingAppointmentPaymentRow | null
    if (existing) {
      if (existing.currency !== 'ARS') {
        return conflict('billing_currency_conflict')
      }
      if (existing.status === 'approved') {
        return jsonOk({
          status: 'approved',
          paymentId: existing.provider_payment_id ?? existing.id,
          amountCents: existing.gross_amount,
          currency: 'ARS',
          idempotentReplay: true,
        })
      }
    }

    // Credit without payment is preserved: if wallet credit covers the consultation,
    // settle from wallet without charging Mercado Pago.
    failureStage = 'check_wallet_credit'
    const { data: walletRows, error: walletError } = await admin
      .rpc('patient_wallet_get_balance', { p_patient_id: context.patientId })
    if (walletError) throw walletError

    const walletBalance = Array.isArray(walletRows)
      ? walletRows[0] as PatientWalletBalanceRow | undefined
      : null
    const availableCreditCents = Number(walletBalance?.available_credit_cents ?? 0)
    const walletCurrency = walletBalance?.currency?.trim().toUpperCase() ?? null

    if (
      availableCreditCents >= amountCents &&
      (!walletCurrency || walletCurrency === 'ARS')
    ) {
      const { data: walletPayRows, error: walletPayError } = await admin
        .rpc('pay_appointment_with_patient_wallet', {
          p_appointment_id: appointment.id,
          p_patient_id: context.patientId,
          p_idempotency_key: `patient_wallet_payment:${appointment.id}`,
        })
      if (walletPayError) throw walletPayError

      const walletPay = Array.isArray(walletPayRows)
        ? walletPayRows[0] as WalletPayResultRow | undefined
        : null
      if (walletPay?.success) {
        return jsonOk({
          status: 'approved',
          paymentId: walletPay.appointment_payment_id ?? null,
          fundedByCredit: true,
          paymentSource: 'patient_wallet',
          amountCents: 0,
          totalAmountCents: amountCents,
          walletAppliedCents: amountCents,
          externalAmountCents: 0,
          currency: 'ARS',
          reconciled: true,
        })
      }
    }

    // Partial wallet balance: atomically hold available credit in locked_credit_cents
    // and charge Mercado Pago Bricks ONLY for the remaining difference.
    let walletAppliedCents = 0
    let externalAmountCents = amountCents
    let walletReservationId: string | null = null

    if (
      availableCreditCents > 0 &&
      availableCreditCents < amountCents &&
      (!walletCurrency || walletCurrency === 'ARS')
    ) {
      failureStage = 'reserve_partial_wallet_credit'
      const reservation = await mixedWalletService.reserveForPayment(admin, {
        patientId: context.patientId,
        paymentDomain: 'appointment',
        targetId: appointment.id,
        totalAmountCents: amountCents,
        currency: 'ARS',
        idempotencyKey: `bricks_appt_wallet:${appointment.id}:${idempotencyKey}`,
      })
      if (!reservation.ok) {
        return conflict(reservation.error ?? 'billing_currency_conflict')
      }
      if (reservation.mode === 'mixed' && reservation.walletAppliedCents > 0 && reservation.externalAmountCents > 0) {
        walletAppliedCents = reservation.walletAppliedCents
        externalAmountCents = reservation.externalAmountCents
        walletReservationId = reservation.reservationId
        reservedWalletId = reservation.reservationId

        const { error: preUpsertError } = await admin
          .from('appointment_payments')
          .upsert({
            appointment_id: appointment.id,
            patient_id: context.patientId,
            doctor_id: appointment.doctor_id,
            gross_amount: amountCents,
            wallet_credit_cents: walletAppliedCents,
            external_amount_cents: externalAmountCents,
            wallet_reservation_id: walletReservationId,
            currency: 'ARS',
            status: 'pending',
            provider: 'mercadopago',
            idempotency_key: `appointment_payment:${appointment.id}`,
            metadata: {
              payment_type: 'appointment',
              appointment_id: appointment.id,
              patient_id: context.patientId,
              doctor_id: appointment.doctor_id,
              wallet_credit_cents: walletAppliedCents,
              external_amount_cents: externalAmountCents,
              wallet_reservation_id: walletReservationId,
              funding_source: 'mixed_wallet_mercadopago',
              checkout_channel: 'bricks',
            },
            updated_at: new Date().toISOString(),
          } as never, { onConflict: 'appointment_id' })
        if (preUpsertError) throw preUpsertError
      }
    }

    failureStage = 'argentina_appointment_bricks_broker_signature'
    const safeFormData: Record<string, unknown> = {
      token: String(formData.token).trim(),
      payment_method_id: String(formData.payment_method_id).trim(),
      installments: typeof formData.installments === 'number' ? formData.installments : 1,
      ...(formData.issuer_id != null ? { issuer_id: formData.issuer_id } : {}),
      ...(formData.payer && typeof formData.payer === 'object' ? { payer: formData.payer } : {}),
    }

    const brokerBody = JSON.stringify({
      action: 'create_appointment_bricks_payment',
      appointmentId: appointment.id,
      patientId: context.patientId,
      doctorId: appointment.doctor_id,
      appointmentType: appointment.type ?? 'consultation',
      amountMinor: externalAmountCents,
      idempotencyKey,
      ...(typeof profileRow?.email === 'string' && profileRow.email.trim()
        ? { payerEmail: profileRow.email.trim() }
        : {}),
      bricksFormData: safeFormData,
    })

    const brokerHeaders = await createMercadoPagoBrokerHeaders(
      'POST',
      ARGENTINA_MERCADOPAGO_BROKER_PATH,
      brokerBody,
      locals.runtime?.env,
    )

    failureStage = 'argentina_appointment_bricks_broker_http'
    const brokerResponse = await fetch(ARGENTINA_MERCADOPAGO_BROKER_URL, {
      method: 'POST',
      headers: brokerHeaders,
      body: brokerBody,
      signal: AbortSignal.timeout(18000),
    })

    if (!brokerResponse.ok) {
      brokerHttpStatus = brokerResponse.status
      if (reservedWalletId) {
        await mixedWalletService.releaseReservation(admin, reservedWalletId, 'appointment_bricks_broker_unavailable').catch(() => {})
        reservedWalletId = null
      }
      return serviceUnavailable('argentina_appointment_bricks_broker_unavailable')
    }

    failureStage = 'argentina_appointment_bricks_broker_response'
    const brokerResult = await brokerResponse.json() as {
      success?: boolean
      data?: { found?: boolean; payment?: VerifiedBrokerAppointmentPayment }
    }
    const verifiedPayment = brokerResult.data?.payment
    if (brokerResult.success !== true || !verifiedPayment) {
      if (reservedWalletId) {
        await mixedWalletService.releaseReservation(admin, reservedWalletId, 'appointment_bricks_response_invalid').catch(() => {})
        reservedWalletId = null
      }
      return serviceUnavailable('argentina_appointment_bricks_response_invalid')
    }

    failureStage = 'reconcile_appointment_bricks_payment'
    const reconciled = await appointmentPaymentsService.reconcileVerifiedAppointmentPayment(
      admin as never,
      {
        id: verifiedPayment.id,
        status: verifiedPayment.status,
        status_detail: verifiedPayment.status_detail ?? null,
        transaction_amount: verifiedPayment.transaction_amount,
        currency_id: verifiedPayment.currency_id,
        external_reference: verifiedPayment.external_reference ?? null,
        date_approved: verifiedPayment.date_approved ?? null,
        metadata: verifiedPayment.metadata ?? null,
      },
      { expectedCurrency: 'ARS' },
    )

    const { data: latestRow } = await admin
      .from('appointment_payments')
      .select('status, provider_payment_id')
      .eq('appointment_id', appointment.id)
      .maybeSingle()

    const resolvedStatus =
      (latestRow as { status?: string } | null)?.status ??
      (verifiedPayment.status === 'approved' ? 'pending' : verifiedPayment.status)

    let walletReleased = false
    if (reservedWalletId && ['rejected', 'cancelled', 'failed'].includes(resolvedStatus)) {
      const rel = await mixedWalletService.releaseReservation(admin, reservedWalletId, `appointment_bricks_${resolvedStatus}`).catch(() => null)
      walletReleased = rel?.released === true
    }
    reservedWalletId = null

    return jsonOk({
      status: resolvedStatus,
      paymentId:
        (latestRow as { provider_payment_id?: string } | null)?.provider_payment_id ??
        String(verifiedPayment.id),
      amountCents: externalAmountCents,
      totalAmountCents: amountCents,
      walletAppliedCents,
      externalAmountCents,
      walletReleased,
      currency: 'ARS',
      reconciled: reconciled.handled,
    })
  } catch (error) {
    if (admin && reservedWalletId) {
      await mixedWalletService.releaseReservation(admin, reservedWalletId, `appointment_bricks_error:${failureStage}`).catch(() => {})
    }
    const reason = error instanceof Error ? error.message : 'unknown'
    logger.error('[patients/appointments/[id]/payment/bricks] POST error', {
      appointmentId,
      failureStage,
      reason,
      brokerHttpStatus: brokerHttpStatus ?? undefined,
    })
    captureSentryException(error, {
      surface: 'appointment_payment_bricks',
      layer: 'server',
      owner: 'patients_appointment_payment_bricks',
      runtimeEnv: locals.runtime?.env,
      tags: {
        country: 'AR',
        failure_stage: failureStage,
        broker_http_status: brokerHttpStatus ? String(brokerHttpStatus) : 'none',
      },
      fingerprint: ['appointment-payment-bricks', 'AR', failureStage],
    })
    if (reason === 'mercadopago_broker_signing_secret_missing') {
      return serviceUnavailable(reason)
    }
    return internalError('appointment_bricks_payment_unavailable')
  }
}
