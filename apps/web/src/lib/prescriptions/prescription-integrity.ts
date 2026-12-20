import type { SupabaseClient } from '@supabase/supabase-js';
import { conflict, forbidden, jsonOk, notFound } from '@/lib/api-helpers';
import type { LoadedDoctorVisualAssets } from '../doctors/services/clinical-pdf-pipeline';

const BUCKET = 'prescription-originals';
const SHA256 = /^[a-f0-9]{64}$/;
const FILE = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.pdf$/;
type Method = 'ac_external' | 'electronic_simple' | 'electronic_verified';
const METHODS = {
  ac_external: 'PAdES_AC_EXTERNAL',
  electronic_simple: 'PAdES_GOVERNANCE_POLICY',
  electronic_verified: 'ELECTRONIC_ATTRIBUTABLE',
};

export function supportsSignedPrescriptionDownload(country: string | null, method: string | null): boolean {
  return (country === 'AR' && (method === 'electronic_simple' || method === 'electronic_verified'))
    || ((country === 'AR' || country === 'BR') && method === 'ac_external');
}

export function prescriptionPdfUrl(id: string): string {
  // Both the doctor and Android patient clients use this authenticated proxy.
  return `https://www.autamedica.com/api/doctors/prescriptions/${id}/pdf`;
}

export async function sha256BytesHex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', Uint8Array.from(bytes));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

interface Finalization {
  id: string;
  actor: string;
  doctorId: string;
  patientId: string;
  license: string;
  country: 'AR' | 'BR';
  clinicalData: unknown;
  cuir: string;
  registrationId: string | null;
  issuedAt: string;
  expiresAt: string;
  vendorName: string;
  vendorId: string;
  attemptId?: string;
  operation: 'initial' | 'recovery';
  signatureMethod: Method;
  signatureMetadata: Record<string, unknown>;
  assets: LoadedDoctorVisualAssets;
  order: Record<string, unknown>;
}

function isPdf(bytes: Uint8Array): boolean {
  return new TextDecoder().decode(bytes.subarray(0, 5)) === '%PDF-';
}

/** Publish only after reading back the exact post-signing bytes. An ambiguous commit
 * must never cause a compensating delete of a possibly committed original. */
export async function finalizePrescriptionPdf(
  db: SupabaseClient, bytes: Uint8Array, input: Finalization,
): Promise<'committed' | 'pdf_upload_failed' | 'update_failed'> {
  const { assets, signatureMetadata, order, clinicalData, id, actor, ...details } = input;
  if (!isPdf(bytes) || !assets.signatureBytes?.length || !assets.stampBytes?.length
    || !SHA256.test(assets.signatureSha256 ?? '') || !SHA256.test(assets.stampSha256 ?? '')) {
    return 'pdf_upload_failed';
  }
  const path = `${input.country}/${id}/${crypto.randomUUID()}.pdf`;
  const hash = await sha256BytesHex(bytes);
  const bucket = db.storage.from(BUCKET);
  try {
    const uploaded = await bucket.upload(path, bytes, { contentType: 'application/pdf', upsert: false });
    if (uploaded.error) return 'pdf_upload_failed';
    const { data, error } = await bucket.download(path);
    if (error || !data) return 'pdf_upload_failed';
    const stored = new Uint8Array(await data.arrayBuffer());
    if (stored.byteLength !== bytes.byteLength || await sha256BytesHex(stored) !== hash) {
      return 'pdf_upload_failed';
    }
  } catch {
    return 'pdf_upload_failed';
  }

  try {
    const { data, error } = await db.rpc('finalize_prescription_pdf', {
      p_id: id,
      p_actor: actor,
      p_clinical_data: clinicalData,
      p_order: order,
      p_artifact: {
        ...details, path, hash, byteLength: bytes.byteLength,
        signature: {
          ...signatureMetadata,
          method: METHODS[input.signatureMethod],
          signature_image_sha256: assets.signatureSha256,
          stamp_image_sha256: assets.stampSha256,
        },
      },
    });
    return !error && data === path ? 'committed' : 'update_failed';
  } catch {
    return 'update_failed';
  }
}

const EVIDENCE_COLUMNS = 'id,doctor_id,status,country_code,cuir,signature_method,is_controlled_substance,pdf_sha256,pdf_byte_length,pdf_storage_path,pdf_format_version,pdf_integrity_captured_at,pdf_integrity_effective_at,pdf_author_user_id,pdf_author_license,pdf_issued_at';
export const PDF_COLUMNS = `${EVIDENCE_COLUMNS},patient_id,created_at,pdf_dispatch_id` as const;
export const PUBLIC_VERIFICATION_COLUMNS = `${EVIDENCE_COLUMNS},vendor_name,vendor_id` as const;

export interface PrescriptionEvidence {
  id: string;
  status: string;
  country_code: string;
  cuir: string | null;
  signature_method: string | null;
  is_controlled_substance: boolean | null;
  pdf_sha256: string | null;
  pdf_byte_length: number | null;
  pdf_storage_path: string | null;
  pdf_format_version: string | null;
  pdf_integrity_captured_at: string | null;
  pdf_integrity_effective_at: string | null;
  pdf_author_user_id: string | null;
  pdf_author_license: string | null;
  pdf_issued_at: string | null;
}

type IntegrityResult =
  | { state: 'verified'; bytes: Uint8Array; hash: string;
      issuance: Record<string, unknown>; signature: Record<string, unknown> }
  | { state: 'historical'; bytes: Uint8Array; hash: string }
  | { state: 'missing' | 'unavailable' | 'mismatch' };

/** Integrity alone does not establish public validity. Never serialize this result. */
export async function verifyPrescriptionPdf(
  db: SupabaseClient, rx: PrescriptionEvidence, allowHistoricalDownload = false,
): Promise<IntegrityResult> {
  const { cuir, country_code: country, signature_method: method, pdf_storage_path: path } = rx;
  if (!cuir || !method || !['active', 'sent'].includes(rx.status)
    || !supportsSignedPrescriptionDownload(country, method)
    || (country === 'BR' && rx.is_controlled_substance)) return { state: 'unavailable' };

  const historical = !rx.pdf_format_version;
  if (historical && !allowHistoricalDownload) return { state: 'missing' };
  if (!historical) {
    const prefix = `${country}/${rx.id}/`;
    if (rx.pdf_format_version !== '1' || !path?.startsWith(prefix) || !FILE.test(path.slice(prefix.length))
      || !rx.pdf_author_user_id || !rx.pdf_author_license?.trim() || !rx.pdf_issued_at
      || !rx.pdf_integrity_effective_at || !rx.pdf_integrity_captured_at
      || !(Date.parse(rx.pdf_integrity_captured_at) >= Date.parse(rx.pdf_integrity_effective_at))
      || !rx.pdf_byte_length || !SHA256.test(rx.pdf_sha256 ?? '')) return { state: 'missing' };
  }

  const event = (type: string) => db.from('prescription_audit_events')
    .select('signature_hash,metadata,user_id,timestamp')
    .eq('prescription_id', rx.id).eq('event_type', type)
    .order('timestamp', { ascending: false }).limit(1).maybeSingle();
  const [signature, issue] = await Promise.all([
    event(method === 'electronic_verified' ? 'ACT_ELECTRONIC_SIGNATURE' : 'ACT_DIGITAL_SIGNATURE'),
    event('issued'),
  ]);
  const signed = signature.data;
  const issued = issue.data;
  const hash = signed?.signature_hash;
  const object = issued?.metadata?.pdfPath;
  if (signature.error || issue.error || !signed || !issued || !hash || !SHA256.test(hash)
    || typeof object !== 'string') return { state: 'missing' };
  if (signed.metadata?.method !== METHODS[method as Method] || signed.metadata?.document_hash !== hash
    || issued.metadata.signature_hash !== hash || signed.user_id !== issued.user_id
    || (rx.pdf_sha256 && rx.pdf_sha256 !== hash) || (path && path !== object)) return { state: 'mismatch' };

  if (historical) {
    // Never upgrade a legacy download to verified or persist a first-read digest.
    const prefix = `prescriptions/${cuir}/`;
    if (!/^[a-zA-Z0-9-]+$/.test(cuir) || !object.startsWith(prefix)
      || !/^[a-zA-Z0-9_-]+\.pdf$/.test(object.slice(prefix.length))) return { state: 'missing' };
  } else if (signed.user_id !== rx.pdf_author_user_id || issued.signature_hash !== hash
    || issued.metadata.license_number !== rx.pdf_author_license || issued.metadata.country !== country
    || issued.metadata.byte_length !== rx.pdf_byte_length
    || Date.parse(issued.timestamp) !== Date.parse(rx.pdf_integrity_captured_at ?? '')
    || Date.parse(signed.timestamp) !== Date.parse(rx.pdf_integrity_captured_at ?? '')
    || Date.parse(issued.metadata.issued_at) !== Date.parse(rx.pdf_issued_at ?? '')
    || Date.parse(issued.metadata.effective_at) !== Date.parse(rx.pdf_integrity_effective_at ?? '')
    || issued.metadata.cuir !== cuir || issued.metadata.signature_method !== method
    || issued.metadata.pdf_format_version !== rx.pdf_format_version
    || !SHA256.test(signed.metadata.signature_image_sha256 ?? '')
    || !SHA256.test(signed.metadata.stamp_image_sha256 ?? '')) {
    return { state: 'mismatch' };
  }

  const file = await db.storage.from(historical ? 'medical-documents' : BUCKET).download(object);
  if (file.error || !file.data) return { state: 'unavailable' };
  const bytes = new Uint8Array(await file.data.arrayBuffer());
  if (!isPdf(bytes) || (rx.pdf_byte_length != null && Number(rx.pdf_byte_length) !== bytes.byteLength)
    || await sha256BytesHex(bytes) !== hash) return { state: 'mismatch' };
  if (historical) return { state: 'historical', bytes, hash };
  return { state: 'verified', bytes, hash, issuance: issued.metadata, signature: signed.metadata };
}

export async function prescriptionPdfResponse(
  db: SupabaseClient, rx: PrescriptionEvidence, request: Request, inline = false,
): Promise<Response> {
  const result = await verifyPrescriptionPdf(db, rx, true);
  if (result.state === 'missing') return conflict('prescription_integrity_evidence_missing');
  if (result.state === 'mismatch') return forbidden('prescription_pdf_integrity_mismatch');
  if (!('bytes' in result)) return notFound();
  const { bytes, hash, state } = result;
  if (!inline && new URL(request.url).searchParams.get('downloadUrl') === 'true') {
    return jsonOk({ url: prescriptionPdfUrl(rx.id), sha256: hash, byteLength: bytes.byteLength, integrity: state });
  }
  return new Response(bytes.buffer as ArrayBuffer, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="autamedica-${rx.id}.pdf"`,
      'Cache-Control': 'private, no-store, max-age=0',
      'X-Content-Type-Options': 'nosniff',
      'X-Content-SHA256': hash,
      'X-Content-Length': String(bytes.byteLength),
      'X-PDF-Integrity': state,
    },
  });
}
