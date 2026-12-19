import type { APIRoute } from 'astro';
import { badRequest, forbidden, internalError, notFound, unauthorized } from '@/lib/api-helpers';
import { resolvePatientContext } from '@/lib/patients/api/patient-context';
import { PDF_COLUMNS, prescriptionPdfResponse, sha256BytesHex } from '@/lib/prescriptions/prescription-integrity';
import { createAstroAdminClient } from '@/lib/supabase';
import { logger } from '@autamedica/shared';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_PDF_BYTES = 25 * 1024 * 1024;
const MEMED_HOSTS = new Set(['memed.com.br', 'memed.com']);
const REDIRECT_HOSTS = new Set(['amazonaws.com', 'cloudfront.net', 'googleapis.com']);

type JsonObject = Record<string, unknown>;

interface MemedPrescriptionPdfRow {
  id: string;
  patient_id: string;
  status: string;
  provider_data: unknown;
  digital_link_data: unknown;
  pdf_signature_verified: boolean | null;
  pdf_sha256: string | null;
  pdf_byte_length: number | null;
}

function isMemedHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  return [...MEMED_HOSTS].some((domain) => host === domain || host.endsWith(`.${domain}`));
}

function isAllowedProviderHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  return isMemedHost(host) ||
    [...REDIRECT_HOSTS].some((domain) => host === domain || host.endsWith(`.${domain}`));
}

function findMemedUrl(value: unknown, pdfKeysOnly: boolean, depth = 0, inPdfContext = false): string | null {
  if (depth > 7 || value === null || typeof value !== 'object') return null;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findMemedUrl(item, pdfKeysOnly, depth + 1, inPdfContext);
      if (found) return found;
    }
    return null;
  }

  const object = value as JsonObject;
  for (const [key, nested] of Object.entries(object)) {
    const documentKey = /(pdf|document)/i.test(key);
    const matches = documentKey || (pdfKeysOnly
      ? inPdfContext && /(url|link)/i.test(key)
      : /(digital|url|link)/i.test(key));
    if (!matches || typeof nested !== 'string') continue;
    try {
      const url = new URL(nested);
      if (url.protocol === 'https:' && isMemedHost(url.hostname)) return url.toString();
    } catch {
      // Ignore malformed provider links.
    }
  }

  for (const [key, nested] of Object.entries(object)) {
    const found = findMemedUrl(nested, pdfKeysOnly, depth + 1, inPdfContext || /(pdf|document)/i.test(key));
    if (found) return found;
  }
  return null;
}

function findMemedPdfUrl(value: unknown): string | null {
  // Prefer the full PDF/document artifact to a patient-facing landing page.
  return findMemedUrl(value, true) ?? findMemedUrl(value, false);
}

async function fetchOfficialPdf(initialUrl: string): Promise<Uint8Array> {
  let current = new URL(initialUrl);

  for (let attempt = 0; attempt <= 3; attempt += 1) {
    if (current.protocol !== 'https:' || !isAllowedProviderHost(current.hostname)) {
      throw new Error('memed_pdf_host_not_allowed');
    }

    const response = await fetch(current, {
      method: 'GET',
      redirect: 'manual',
      headers: { Accept: 'application/pdf' },
      signal: AbortSignal.timeout(20_000),
    });

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location || attempt === 3) throw new Error('memed_pdf_redirect_invalid');
      current = new URL(location, current);
      continue;
    }

    if (!response.ok) throw new Error('memed_pdf_provider_http_error');
    const declaredLength = Number(response.headers.get('content-length') ?? 0);
    if (declaredLength > MAX_PDF_BYTES) throw new Error('memed_pdf_too_large');

    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength < 5 || bytes.byteLength > MAX_PDF_BYTES) {
      throw new Error('memed_pdf_invalid_size');
    }
    if (new TextDecoder().decode(bytes.subarray(0, 5)) !== '%PDF-') {
      throw new Error('memed_pdf_invalid_signature');
    }
    return bytes;
  }

  throw new Error('memed_pdf_redirect_limit');
}

/** Patient-scoped proxy; handles both core prescriptions (<uuid>) and Memed BR (<memed-uuid>). */
export const GET: APIRoute = async ({ request, params, locals }) => {
  const routeId = params.id ?? '';
  const isMemed = routeId.startsWith('memed-');
  const rowId = isMemed ? routeId.slice('memed-'.length) : routeId;
  if (!UUID.test(rowId)) {
    return badRequest(isMemed ? 'invalid_memed_prescription_id' : 'invalid_prescription_id');
  }

  const context = await resolvePatientContext(request, locals);
  if (!context) return unauthorized();

  try {
    const admin = createAstroAdminClient(locals.runtime?.env);

    if (!isMemed) {
      if (!context.careCountry) return notFound();
      const { data: rx, error } = await admin.from('prescriptions').select(PDF_COLUMNS)
        .eq('id', rowId).eq('patient_id', context.patientId)
        .eq('country_code', context.careCountry).maybeSingle();
      if (error) throw error;
      if (!rx || rx.patient_id !== context.patientId || rx.country_code !== context.careCountry) return notFound();
      return await prescriptionPdfResponse(admin, rx, request);
    }

    if (context.careCountry !== 'BR') return forbidden('prescription_country_mismatch');
    const { data, error } = await admin.from('memed_prescriptions')
      .select('id,patient_id,status,provider_data,digital_link_data,pdf_signature_verified,pdf_sha256,pdf_byte_length')
      .eq('id', rowId).eq('patient_id', context.patientId)
      .maybeSingle();

    if (error) throw error;
    const row = data as MemedPrescriptionPdfRow | null;
    if (!row || row.status === 'deleted') return notFound();
    if (row.patient_id !== context.patientId) return notFound();
    const providerData = row.provider_data !== null && typeof row.provider_data === 'object'
      && !Array.isArray(row.provider_data) ? row.provider_data as JsonObject : {};
    const providerReportedSigned = providerData.provider_reported_signed === true;
    const providerDeliveryEligible = providerData.patient_delivery_eligible === true;
    // Release only when Memed reports the signature and a full PDF is available.
    // AutaMedica checks URL origin, PDF format, size and SHA-256 integrity; it
    // does not claim local cryptographic ICP-Brasil certificate validation.
    if (row.pdf_signature_verified !== true && !(providerReportedSigned && providerDeliveryEligible)) {
      return forbidden('memed_pdf_signature_not_verified');
    }

    const providerUrl = findMemedPdfUrl(row.digital_link_data)
      ?? findMemedPdfUrl(row.provider_data);
    if (!providerUrl) return notFound('memed_pdf_not_available');

    const bytes = await fetchOfficialPdf(providerUrl);
    const actualHash = await sha256BytesHex(bytes);
    const storedHash = row.pdf_sha256?.toLowerCase() ?? null;

    if (storedHash && storedHash !== actualHash) return forbidden('memed_pdf_integrity_mismatch');
    if (row.pdf_byte_length !== null && row.pdf_byte_length !== bytes.byteLength) {
      return forbidden('memed_pdf_integrity_mismatch');
    }

    // A provider download without issuance evidence is never a retroactive seal.
    return new Response(bytes.buffer as ArrayBuffer, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="receita-digital-${row.id}.pdf"`,
        'Cache-Control': 'private, no-store, max-age=0',
        'X-Content-Type-Options': 'nosniff',
        'X-Content-SHA256': actualHash,
        'X-Content-Length': String(bytes.byteLength),
        'X-PDF-Integrity': storedHash ? 'provider-hash-match' : 'unverified',
      },
    });
  } catch (error) {
    const errorCode = error instanceof Error && /^memed_pdf_[a-z0-9_]+$/.test(error.message)
      ? error.message
      : 'memed_pdf_download_failed';
    logger.error('[patients/memed-prescription-pdf] download failed', { rowId, errorCode });
    return internalError('memed_pdf_download_failed');
  }
};
