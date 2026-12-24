import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import { badRequest, internalError, notFound, unauthorized } from '@/lib/api-helpers'
import { resolvePatientContext } from '@/lib/patients/api/patient-context'
import { getPatientPaymentReceipt } from '@/lib/patients/services/patient-payments.service'
import { createAstroAdminClient } from '@/lib/supabase'

export const prerender = false

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export const GET: APIRoute = async ({ params, request, locals }) => {
  const context = await resolvePatientContext(request, locals)
  if (!context) return unauthorized()

  const domain = params.domain?.trim()
  const paymentId = params.id?.trim()
  if (domain !== 'pharmacy_dispatch' && domain !== 'appointment') {
    return badRequest('invalid_payment_domain')
  }
  if (!paymentId || !UUID_REGEX.test(paymentId)) {
    return badRequest('invalid_payment_id')
  }

  try {
    const url = new URL(request.url)
    const download = url.searchParams.get('download') === '1'
    const langParam = url.searchParams.get('lang')?.toLowerCase()
    const locale: 'es' | 'pt' =
      langParam === 'pt'
        ? 'pt'
        : langParam === 'es'
          ? 'es'
          : locals.locale === 'pt' || context.careCountry === 'BR'
            ? 'pt'
            : 'es'

    const admin = createAstroAdminClient(locals.runtime?.env) as unknown as SupabaseClient
    const receipt = await getPatientPaymentReceipt(admin, {
      patientId: context.patientId,
      userId: context.userId,
      domain,
      paymentId,
      locale,
    })

    if (!receipt) {
      return notFound('payment_receipt_not_found')
    }

    const disposition = download ? 'attachment' : 'inline'
    return new Response(receipt.buffer as unknown as BodyInit, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `${disposition}; filename="${receipt.filename}"`,
        'Content-Length': String(receipt.buffer.byteLength),
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (error) {
    logger.error('[api/patients/payments/receipt] GET failed', {
      patientId: context.patientId,
      domain,
      reason: error instanceof Error ? error.message : 'unknown',
    })
    return internalError('payment_receipt_generation_failed')
  }
}
