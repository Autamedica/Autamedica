import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import { badRequest, conflict, internalError, notFound, unauthorized } from '@/lib/api-helpers'
import { resolvePatientContext } from '@/lib/patients/api/patient-context'
import {
  generatePaymentReceiptPdf,
  getPatientPaymentForReceipt,
  isPatientPaymentDomain,
} from '@/lib/patients/services/patient-payments.service'
import { createAstroAdminClient } from '@/lib/supabase'
import type { Locale } from '@/i18n/index'

export const prerender = false

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function resolveReceiptLocale(request: Request, url: URL): Locale {
  const param = url.searchParams.get('locale')?.trim().toLowerCase()
  if (param === 'pt' || param === 'pt-br') return 'pt'
  if (param === 'es' || param === 'es-ar') return 'es'
  const acceptLanguage = request.headers.get('accept-language')?.toLowerCase() ?? ''
  return acceptLanguage.startsWith('pt') ? 'pt' : 'es'
}

export const GET: APIRoute = async ({ params, request, locals }) => {
  const domain = params.domain?.trim()
  const paymentId = params.id?.trim()

  if (!isPatientPaymentDomain(domain) || !paymentId || !UUID_REGEX.test(paymentId)) {
    return badRequest('invalid_payment_receipt_params')
  }

  const context = await resolvePatientContext(request, locals)
  if (!context) return unauthorized()

  try {
    const admin = createAstroAdminClient(locals.runtime?.env) as unknown as SupabaseClient
    const receiptContext = await getPatientPaymentForReceipt(admin, {
      patientId: context.patientId,
      userId: context.userId,
      domain,
      paymentId,
    })

    if (!receiptContext) {
      return notFound('payment_not_found')
    }

    if (!receiptContext.payment.receiptAvailable) {
      return conflict('payment_receipt_not_available')
    }

    const url = new URL(request.url)
    const locale = resolveReceiptLocale(request, url)
    const download = url.searchParams.get('download') === '1'

    const pdf = generatePaymentReceiptPdf({
      payment: receiptContext.payment,
      patientName: receiptContext.patientName,
      patientEmail: receiptContext.patientEmail,
      locale,
    })

    return new Response(pdf.buffer as unknown as BodyInit, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${pdf.filename}"`,
        'Content-Length': String(pdf.buffer.byteLength),
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        Vary: 'Cookie, Authorization',
      },
    })
  } catch (error) {
    logger.error('[patients/payments/receipt] GET error', {
      patientId: context.patientId,
      domain,
      paymentId,
      error: error instanceof Error ? error.message : String(error),
    })
    return internalError('failed_to_generate_payment_receipt')
  }
}
