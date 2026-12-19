import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createAstroAdminClient } from '@/lib/supabase'
import { resolveGuestSecret } from '@/lib/runtime-env'
import { verifyGuestToken } from '@/lib/calls/lib/guest-token'
import { resolvePatientContext } from '@/lib/patients/api/patient-context'
import { badRequest, forbidden, internalError, notFound, unauthorized } from '@/lib/api-helpers'
import { isMedicalCertificatePubliclyVerifiable } from '@/lib/doctors/services/medical-certificate-verification'
import { certificateSha256 } from '@/lib/doctors/services/certificate-electronic-assets'
import { logger } from '@autamedica/shared'

function safeExternalDocumentUrl(value: unknown, allowed: RegExp): string | null {
  if (typeof value !== 'string') return null
  try {
    const parsed = new URL(value)
    if (parsed.protocol !== 'https:' || !allowed.test(parsed.hostname)) return null
    return parsed.toString()
  } catch {
    return null
  }
}

function findMemedDocumentUrl(value: unknown, depth = 0): string | null {
  if (depth > 5 || !value || typeof value !== 'object') return null
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findMemedDocumentUrl(item, depth + 1)
      if (found) return found
    }
    return null
  }
  const object = value as Record<string, unknown>
  for (const [key, nested] of Object.entries(object)) {
    if (/(url|link|pdf|document)/i.test(key) && typeof nested === 'string') {
      const safe = safeExternalDocumentUrl(nested, /(^|[.])memed[.]com(?:[.]br)?$/i)
      if (safe) return safe
    }
  }
  for (const nested of Object.values(object)) {
    const found = findMemedDocumentUrl(nested, depth + 1)
    if (found) return found
  }
  return null
}

function findMemedPdfUrl(value: unknown, depth = 0, inPdfContext = false): string | null {
  if (depth > 7 || !value || typeof value !== 'object') return null
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findMemedPdfUrl(item, depth + 1, inPdfContext)
      if (found) return found
    }
    return null
  }
  const obj = value as Record<string, unknown>
  for (const [key, nested] of Object.entries(obj)) {
    const documentKey = /(pdf|document)/i.test(key)
    const matches = documentKey || (inPdfContext && /(url|link)/i.test(key))
    if (!matches || typeof nested !== 'string') continue
    const safe = safeExternalDocumentUrl(nested, /(^|[.])memed[.]com(?:[.]br)?$/i)
    if (safe) return safe
  }
  for (const [key, nested] of Object.entries(obj)) {
    const found = findMemedPdfUrl(nested, depth + 1, inPdfContext || /(pdf|document)/i.test(key))
    if (found) return found
  }
  return null
}

const MAX_MEMED_PDF_BYTES = 25 * 1024 * 1024
const MEMED_REDIRECT_HOST_ALLOWLIST = /(^|[.])(memed[.]com(?:[.]br)?|amazonaws[.]com|cloudfront[.]net|googleapis[.]com)$/i

async function fetchMemedPdfBytes(initialUrl: string): Promise<Uint8Array | null> {
  let current = new URL(initialUrl)

  for (let attempt = 0; attempt <= 3; attempt += 1) {
    const normalizedHost = current.hostname.toLowerCase().replace(/\.$/, '')
    if (current.protocol !== 'https:' || !MEMED_REDIRECT_HOST_ALLOWLIST.test(normalizedHost)) {
      return null
    }

    // Cloudflare Workers (workerd) does not support redirect: 'error'.
    // Handle redirects manually against an explicit HTTPS allowlist.
    const upstream = await fetch(current.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(15_000),
      headers: { Accept: 'application/pdf' },
    })

    if ([301, 302, 303, 307, 308].includes(upstream.status)) {
      const location = upstream.headers.get('location')
      if (!location || attempt === 3) return null
      current = new URL(location, current)
      continue
    }

    if (!upstream.ok) return null
    const declaredLength = Number(upstream.headers.get('content-length') ?? 0)
    if (declaredLength > MAX_MEMED_PDF_BYTES) return null

    const pdfBytes = new Uint8Array(await upstream.arrayBuffer())
    if (pdfBytes.byteLength < 5 || pdfBytes.byteLength > MAX_MEMED_PDF_BYTES) return null
    const isPdf = pdfBytes[0] === 0x25 && pdfBytes[1] === 0x50
      && pdfBytes[2] === 0x44 && pdfBytes[3] === 0x46 && pdfBytes[4] === 0x2d
    return isPdf ? pdfBytes : null
  }

  return null
}

function isMemedGuestDeliveryEligible(row: {
  pdf_signature_verified?: boolean | null
  provider_data?: unknown
}): boolean {
  if (row.pdf_signature_verified === true) return true
  const provider = row.provider_data && typeof row.provider_data === 'object' && !Array.isArray(row.provider_data)
    ? (row.provider_data as Record<string, unknown>)
    : {}
  return provider.provider_reported_signed === true && provider.patient_delivery_eligible === true
}

/** Guest-token/session scoped PDF delivery for a pharmacy dispatch encounter. */
export const GET: APIRoute = async ({ params, request, locals }) => {
  const dispatchId = params.id?.trim()
  const docId = params.docId?.trim()
  if (!dispatchId || !docId) return badRequest('document_id_required')
  const match = /^(memed|core|certificate)-([0-9a-f-]{36})$/i.exec(docId)
  if (!match) return badRequest('invalid_document_id')
  const [, kind, recordId] = match

  try {
    const admin = createAstroAdminClient(locals.runtime?.env) as unknown as SupabaseClient
    const { data: dispatch, error: dispatchError } = await admin
      .from('pharmacy_dispatch_requests')
      .select('id,care_country,patient_id,assigned_doctor_id,requested_by_user_id,cloudflare_room_id,status,call_started_at,created_at')
      .eq('id', dispatchId)
      .maybeSingle()
    if (dispatchError) return internalError()
    if (!dispatch?.patient_id || !dispatch.assigned_doctor_id
      || !['in_call', 'completed'].includes(String(dispatch.status))) return notFound('document_not_found')

    const url = new URL(request.url)
    const queryToken = url.searchParams.get('token')?.trim() || ''
    const authHeader = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim() || ''
    const headerToken = request.headers.get('x-guest-token')?.trim() || authHeader
    const token = queryToken || headerToken
    let authorized = false
    if (token) {
      const secret = resolveGuestSecret(locals.runtime?.env)
      if (secret) {
        const guest = await verifyGuestToken(token, secret)
        authorized = Boolean(guest && guest.callId === dispatch.id && guest.roomId === dispatch.cloudflare_room_id)
      }
    }
    if (!authorized) {
      const patientContext = await resolvePatientContext(request, locals).catch(() => null)
      authorized = Boolean(patientContext && patientContext.patientId === dispatch.patient_id && patientContext.careCountry === dispatch.care_country)
    }
    if (!authorized) return unauthorized()

    if (dispatch.care_country !== 'AR' && dispatch.care_country !== 'BR') return notFound('document_not_found')
    if (kind === 'memed' && dispatch.care_country !== 'BR') return notFound('document_not_found')
    const createdAfter = String(dispatch.call_started_at ?? dispatch.created_at)
    if (kind === 'memed') {
      const { data: row, error } = await admin.from('memed_prescriptions')
        .select('id,patient_id,doctor_id,memed_id,status,pdf_signature_verified,provider_data,digital_link_data,created_at')
        .eq('id', recordId).eq('patient_id', dispatch.patient_id)
        .eq('doctor_id', dispatch.assigned_doctor_id).maybeSingle()
      if (error) return internalError()
      if (!row || row.status === 'deleted' || new Date(row.created_at).getTime() < new Date(createdAfter).getTime()) {
        return notFound('document_not_found')
      }
      if (!isMemedGuestDeliveryEligible(row)) {
        return forbidden('memed_signature_unverified')
      }
      const pdfUrl = findMemedPdfUrl(row.digital_link_data) ?? findMemedPdfUrl(row.provider_data)
      if (pdfUrl) {
        try {
          const pdfBytes = await fetchMemedPdfBytes(pdfUrl)
          if (pdfBytes) {
            const sha256 = await certificateSha256(pdfBytes)
            return new Response(Uint8Array.from(pdfBytes).buffer, {
              headers: {
                'Content-Type': 'application/pdf',
                'Content-Disposition': `inline; filename="receita-memed-${recordId}.pdf"`,
                'Cache-Control': 'private, no-store, max-age=0',
                'X-Content-Type-Options': 'nosniff',
                'X-Content-SHA256': sha256,
                'X-Content-Length': String(pdfBytes.byteLength),
              },
            })
          }
        } catch {
          // Fall back to safe provider digital link redirect if direct PDF fetch fails cleanly
        }
      }
      const link = findMemedDocumentUrl(row.digital_link_data)
      if (!link) return notFound('memed_document_link_unavailable')
      return new Response(null, {
        status: 302,
        headers: { Location: link, 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' },
      })
    }

    if (kind === 'core') {
      const { data: row, error } = await admin.from('prescriptions')
        .select('id,patient_id,doctor_id,status,country_code,cuir,signature_method,created_at')
        .eq('id', recordId).eq('patient_id', dispatch.patient_id)
        .eq('doctor_id', dispatch.assigned_doctor_id).maybeSingle()
      if (error) return internalError()
      const isArgentineElectronic = row?.country_code === 'AR' && row?.signature_method === 'electronic_simple'
      if (row?.status !== 'active' || row.country_code !== dispatch.care_country || !row.cuir
        || (row.signature_method !== 'ac_external' && !isArgentineElectronic)
        || new Date(row.created_at).getTime() < new Date(createdAfter).getTime()) {
        return notFound('document_not_found')
      }

      // Match the clinical prescription PDF endpoint: guest delivery requires
      // the actual PAdES audit evidence and verified document hash, never a
      // long-lived Supabase signed URL from the database row.
      const [{ data: signatureEvent, error: signatureError }, { data: issueEvent, error: issueError }] = await Promise.all([
        admin.from('prescription_audit_events').select('signature_hash,metadata')
          .eq('prescription_id', recordId).eq('event_type', 'ACT_DIGITAL_SIGNATURE')
          .order('timestamp', { ascending: false }).limit(1).maybeSingle(),
        admin.from('prescription_audit_events').select('signature_hash,metadata')
          .eq('prescription_id', recordId).eq('event_type', 'issued')
          .order('timestamp', { ascending: false }).limit(1).maybeSingle(),
      ])
      if (signatureError || issueError) return internalError()
      const signatureMeta = signatureEvent?.metadata as Record<string, unknown> | null
      const issueMeta = issueEvent?.metadata as Record<string, unknown> | null
      const hash = signatureEvent?.signature_hash
      const path = String(issueMeta?.pdfPath ?? '')
      const signatureMethodOk = signatureMeta?.method === 'PAdES_AC_EXTERNAL'
        || (isArgentineElectronic && signatureMeta?.method === 'PAdES_GOVERNANCE_POLICY')
      if (!hash || issueMeta?.signature_hash !== hash
        || !signatureMethodOk
        || signatureMeta?.document_hash !== hash
        || !path.startsWith(`prescriptions/${row.cuir}/`) || !path.endsWith('.pdf')) {
        return forbidden('prescription_signature_evidence_invalid')
      }
      const { data: pdf, error: downloadError } = await admin.storage.from('medical-documents').download(path)
      if (downloadError || !pdf) return notFound('signed_pdf_missing')
      const pdfBytes = new Uint8Array(await pdf.arrayBuffer())
      const actualHash = await certificateSha256(pdfBytes)
      if (actualHash !== hash) return forbidden('prescription_pdf_integrity_mismatch')
      return new Response(Uint8Array.from(pdfBytes).buffer, {
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `inline; filename="receita-${recordId}.pdf"`,
          'Cache-Control': 'private, no-store, max-age=0',
          'X-Content-Type-Options': 'nosniff',
        },
      })
    }

    const { data: certificate, error } = await admin.from('medical_certificates')
      .select('*').eq('id', recordId).eq('patient_id', dispatch.patient_id)
      .eq('doctor_id', dispatch.assigned_doctor_id).maybeSingle()
    if (error) return internalError()
    if (certificate?.status !== 'signed' || certificate.country_code !== dispatch.care_country
      || new Date(certificate.created_at).getTime() < new Date(createdAfter).getTime()) {
      return notFound('document_not_found')
    }
    if (!isMedicalCertificatePubliclyVerifiable(certificate as unknown as Parameters<typeof isMedicalCertificatePubliclyVerifiable>[0])) {
      return forbidden('certificate_signature_unverified')
    }
    const evidence = certificate as typeof certificate & { signature_hash?: string | null; signature_method?: string | null }
    const hash = evidence.signature_hash
    const path = evidence.signature_method === 'electronic_verified'
      ? `certificates/electronic/${recordId}/${hash}.pdf`
      : `certificates/signed/${recordId}.pdf`
    if (!hash || certificate.signed_pdf_url !== path) return forbidden('certificate_pdf_path_invalid')
    const { data, error: downloadError } = await admin.storage.from('medical-documents').download(path)
    if (downloadError || !data) return notFound('document_pdf_unavailable')
    const pdf = new Uint8Array(await data.arrayBuffer())
    if (await certificateSha256(pdf) !== hash) return forbidden('signed_document_integrity_mismatch')
    return new Response(Uint8Array.from(pdf).buffer, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="atestado-${recordId}.pdf"`,
        'Cache-Control': 'private, no-store, max-age=0',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (error) {
    logger.error('[pharmacy/dispatch/documents] delivery failed', {
      dispatchId, documentKind: kind,
      errorName: error instanceof Error ? error.name : typeof error,
    })
    return internalError('document_delivery_failed')
  }
}
