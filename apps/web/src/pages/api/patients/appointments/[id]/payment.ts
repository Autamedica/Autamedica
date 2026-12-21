import type { APIRoute } from 'astro'
import { logger } from '@autamedica/shared'
import { resolvePatientContext } from '@/lib/patients/api/patient-context'
import { createAstroAdminClient } from '@/lib/supabase'
import { appointmentPaymentsService } from '@/lib/payments/services/appointment-payments.service'
import { conflict, internalError, jsonOk, notFound, serviceUnavailable, unauthorized } from '@/lib/api-helpers'

export const POST: APIRoute = async ({ request, params, locals }) => {
  const context = await resolvePatientContext(request, locals)
  if (!context) return unauthorized()
  if (!params.id?.trim()) return notFound('appointment_not_found')

  try {
    const admin = createAstroAdminClient(locals.runtime?.env)
    const payment = await appointmentPaymentsService.createCheckoutPreference(admin, {
      appointmentId: params.id,
      patientId: context.patientId,
      runtimeEnv: locals.runtime?.env as Record<string, unknown> | undefined,
      returnBaseUrl: new URL(request.url).origin,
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
      message === 'billing_currency_unsupported'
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
