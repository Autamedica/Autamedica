import type { APIRoute } from 'astro'
import { resolvePatientContext } from '@/lib/patients/api/patient-context'
import { isCareCountry } from '@/lib/patients/care-country'
import { parseCareCountrySwitchError } from '@/lib/patients/care-country-switch'
import { CURRENCY_BY_COUNTRY, DEFAULT_TIMEZONE_BY_COUNTRY } from '@/i18n/patient-localization'
import { createAstroBearerClient, createAstroServerClientFromRequest } from '@/lib/supabase'
import { badRequest, conflict, forbidden, internalError, jsonOk, unauthorized } from '@/lib/api-helpers'

export const GET: APIRoute = async ({ request, locals }) => {
  const context = await resolvePatientContext(request, locals)
  if (!context) return unauthorized()
  const response = jsonOk({
    care_country: context.careCountry,
    currency: context.careCountry ? CURRENCY_BY_COUNTRY[context.careCountry] : null,
    timezone: context.timezone ?? (context.careCountry ? DEFAULT_TIMEZONE_BY_COUNTRY[context.careCountry] : null),
  })
  response.headers.set('Cache-Control', 'private, no-store')
  return response
}

export const POST: APIRoute = async ({ request, locals }) => {
  const url = new URL(request.url)
  const origin = request.headers.get('origin')
  if (origin && origin !== url.origin) return forbidden('cross_origin_request')
  const context = await resolvePatientContext(request, locals)
  if (!context) return unauthorized()
  const isForm = request.headers.get('content-type')?.includes('application/x-www-form-urlencoded')
  if (isForm && !origin) return forbidden('origin_required')
  let country: unknown
  let cancelPendingPaymentDispatch = false
  let returnTo = '/'
  try {
    if (isForm) {
      const form = await request.formData()
      country = form.get('care_country')
      const target = form.get('return_to')
      if (typeof target === 'string' && target.startsWith('/') && !target.startsWith('//')
          && new URL(target, url).origin === url.origin) returnTo = target
    } else {
      const body: unknown = await request.json()
      country = body && typeof body === 'object' && 'care_country' in body ? body.care_country : undefined
      cancelPendingPaymentDispatch = Boolean(
        body &&
        typeof body === 'object' &&
        'cancel_pending_payment_dispatch' in body &&
        body.cancel_pending_payment_dispatch === true,
      )
    }
  } catch { return badRequest('invalid_country_request') }
  if (!isCareCountry(country)) return badRequest('care_country_must_be_AR_or_BR')
  const bearer = request.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1]
  const client = bearer && !locals.session?.user
    ? createAstroBearerClient(bearer, locals.runtime?.env)
    : locals.supabase ?? createAstroServerClientFromRequest(request, locals.runtime?.env)
  if (cancelPendingPaymentDispatch) {
    const { error: cancelError } = await client.rpc('cancel_my_pending_payment_dispatches')
    if (cancelError) return internalError('care_country_pending_dispatch_cancel_failed')
  }
  const { data, error } = await client.rpc('set_my_care_country', {
    p_country: country, p_expected_country: context.careCountry,
  })
  if (error?.code === '40001' || error?.code === '55000') {
    const reason = parseCareCountrySwitchError(error.message)
    return conflict(error.message, {
      reason,
      rpc_code: error.message,
      can_cancel_pending_dispatch: reason === 'dispatch_pending_payment',
    })
  }
  if (error || data !== country) return internalError('care_country_save_failed')

  // If the patient was still on the opposite country's default timezone, align their default timezone.
  const oppositeDefaultTz = country === 'BR' ? DEFAULT_TIMEZONE_BY_COUNTRY.AR : DEFAULT_TIMEZONE_BY_COUNTRY.BR
  let effectiveTimezone = context.timezone ?? DEFAULT_TIMEZONE_BY_COUNTRY[country]
  if (!context.timezone || context.timezone === oppositeDefaultTz) {
    const nextDefaultTz = DEFAULT_TIMEZONE_BY_COUNTRY[country]
    const { error: tzError } = await client
      .from('patients')
      .update({ timezone: nextDefaultTz })
      .eq('id', context.patientId)
    if (!tzError) {
      effectiveTimezone = nextDefaultTz
    }
  }

  const response = isForm
    ? new Response(null, { status: 303, headers: { Location: returnTo } })
    : jsonOk({
        care_country: country,
        currency: CURRENCY_BY_COUNTRY[country],
        timezone: effectiveTimezone,
      })
  response.headers.set('Cache-Control', 'private, no-store')
  return response
}

