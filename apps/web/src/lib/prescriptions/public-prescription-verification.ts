import type { SupabaseClient } from '@supabase/supabase-js';
import { classifyCuirForRead } from '@autamedica/prescriptions';
import type { createAstroAdminClient } from '@/lib/supabase';
import { isDemoCredentialValue } from '../doctors/services/clinical-pdf-pipeline';
import { verifyPrescriptionPdf, type PrescriptionEvidence } from './prescription-integrity';
import { hasEligibleProfessionalPadesCertificate } from './prescription-issuance-gate';
import { verifyPrescriptionSignature } from './prescription-signature';
import { validateFarmalinkReturnedCuir } from './farmalink-cuir';

type Admin = ReturnType<typeof createAstroAdminClient>;
interface PublicCandidate extends PrescriptionEvidence {
  doctor_id: string;
  vendor_name: string;
  vendor_id: string | null;
}

const FARMALINK_VENDOR_ID_RE = /^[0-9]{1,32}$/;
const FARMALINK_NON_PROD_HOST_RE = /(^|[.-])(test|sandbox|homo|homolog|qa|staging|stg|dev)([.-]|$)/i;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256_RE = /^[a-f0-9]{64}$/;

interface FarmalinkIssueAttemptRow {
  attempt_id?: string | null;
  state?: string | null;
  response_code?: string | null;
  vendor_id?: string | null;
  artifact_path?: string | null;
  artifact_sha256?: string | null;
  issue_snapshot?: unknown;
}

interface ConfirmedFarmalinkAttempt {
  attemptId: string;
  vendorId: string;
  artifactPath: string;
  artifactSha256: string;
}

export function isProductionFarmalinkBaseUrl(baseUrl: unknown): boolean {
  if (typeof baseUrl !== 'string') return false;
  const trimmed = baseUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (host !== 'farmalink.com.ar' && !host.endsWith('.farmalink.com.ar')) return false;
    if (FARMALINK_NON_PROD_HOST_RE.test(host)) return false;
    return true;
  } catch {
    return false;
  }
}

async function loadConfirmedProductionFarmalinkAttempt(
  db: Admin,
  rx: PublicCandidate,
): Promise<ConfirmedFarmalinkAttempt | null> {
  if (
    !rx.vendor_id || !FARMALINK_VENDOR_ID_RE.test(rx.vendor_id)
    || !rx.pdf_storage_path || !rx.pdf_sha256 || !SHA256_RE.test(rx.pdf_sha256)
  ) {
    return null;
  }

  const untypedDb = db as unknown as SupabaseClient;
  const { data, error } = await untypedDb
    .from('farmalink_issue_attempts')
    .select('attempt_id,state,response_code,vendor_id,artifact_path,artifact_sha256,issue_snapshot')
    .eq('prescription_id', rx.id)
    .maybeSingle();

  const attempt = data as FarmalinkIssueAttemptRow | null;
  if (error || !attempt) return null;

  const snapshot =
    attempt.issue_snapshot && typeof attempt.issue_snapshot === 'object' && !Array.isArray(attempt.issue_snapshot)
      ? attempt.issue_snapshot as Record<string, unknown>
      : null;

  if (
    attempt.state !== 'confirmed'
    || (attempt.response_code !== '00' && attempt.response_code !== '0')
    || attempt.vendor_id !== rx.vendor_id
    || typeof attempt.attempt_id !== 'string' || !UUID_RE.test(attempt.attempt_id)
    || attempt.artifact_path !== rx.pdf_storage_path
    || attempt.artifact_sha256 !== rx.pdf_sha256
    || !isProductionFarmalinkBaseUrl(snapshot?.providerBaseUrl)
  ) {
    return null;
  }

  return {
    attemptId: attempt.attempt_id,
    vendorId: attempt.vendor_id,
    artifactPath: attempt.artifact_path,
    artifactSha256: attempt.artifact_sha256,
  };
}

async function hasTrustedDigitalSignature(
  db: Admin, doctorId: string, fingerprint: unknown, bytes: Uint8Array, issued: number,
): Promise<boolean> {
  if (typeof fingerprint !== 'string' || !SHA256_RE.test(fingerprint)) return false;
  const { data: cert, error } = await db.from('signature_certificates')
    .select('ac_provider,cert_status,cert_valid_from,cert_valid_until,signature_method')
    .eq('doctor_id', doctorId).eq('cert_fingerprint', fingerprint).maybeSingle();
  if (error || cert?.cert_status !== 'active'
    || !(Date.parse(cert.cert_valid_from) <= issued)
    || !hasEligibleProfessionalPadesCertificate({
      acProvider: cert.ac_provider, signatureMethod: cert.signature_method,
      certValidUntil: cert.cert_valid_until,
    })) return false;
  return verifyPrescriptionSignature(bytes, fingerprint, issued);
}

/**
 * Direct AR (`autamedica_renapdis`) and production Farmalink (`farmalink`) prescriptions
 * are verified only when backed by full immutable archive, signature, and issuance proof.
 * Canonical AR prescriptions require platform ID 0268 (41-digit Disposición 1/2025 CUIR);
 * historical AR legacy CUIRs remain readable/verifiable only for direct AR rows with full
 * immutable evidence, without rewriting historical identifiers.
 * Farmalink rows must also hold a confirmed production attempt in `farmalink_issue_attempts`
 * (TEST/sandbox URLs and unconfirmed attempts fail closed before consulting private files).
 * Memed delivery flags and internal BR PDFs do not attest ICP-Brasil.
 * Unknown/unsupported evidence must be indistinguishable from a miss.
 */
export async function verifyPublicPrescription(db: Admin, rx: PublicCandidate, cuir: string) {
  if (rx.country_code !== 'AR' || (rx.status !== 'active' && rx.status !== 'sent')) return null;

  const isDirectAr = rx.vendor_name === 'autamedica_renapdis';
  const isFarmalink = rx.vendor_name === 'farmalink';
  if (!isDirectAr && !isFarmalink) return null;

  const cuirClassification = classifyCuirForRead(cuir);
  const validDirectCuir =
    cuirClassification.kind === 'canonical_0268' ||
    (cuirClassification.kind === 'historical_legacy' && cuirClassification.format === 'ar_legacy');
  const validVendorIdentity = isFarmalink
    ? cuirClassification.kind === 'canonical_0268'
      && typeof rx.vendor_id === 'string' && FARMALINK_VENDOR_ID_RE.test(rx.vendor_id)
    : validDirectCuir && rx.vendor_id === cuir;

  if (
    rx.cuir !== cuir || !validVendorIdentity
    || !rx.doctor_id || !rx.pdf_author_license?.trim() || isDemoCredentialValue(rx.pdf_author_license)
    || (rx.signature_method !== 'electronic_verified' && rx.signature_method !== 'ac_external')
  ) {
    return null;
  }

  // Validate Farmalink production confirmation before downloading private originals.
  const farmalinkAttempt = isFarmalink
    ? await loadConfirmedProductionFarmalinkAttempt(db, rx)
    : null;
  if (isFarmalink && !farmalinkAttempt) return null;

  const pdf = await verifyPrescriptionPdf(db, rx);
  if (pdf.state !== 'verified') return null;
  if (farmalinkAttempt && pdf.hash !== farmalinkAttempt.artifactSha256) return null;

  const { issuance, signature } = pdf;
  const expectedOperationValid = isFarmalink
    ? (issuance.operation === 'initial' || issuance.operation === 'recovery')
    : issuance.operation === 'initial';
  const expectedAttemptMatch = isFarmalink
    ? issuance.attempt_id === farmalinkAttempt?.attemptId
    : issuance.attempt_id === null;
  const expectedEmissionMode = isFarmalink ? 'farmalink_provider_live' : rx.vendor_name;
  const expectedFarmalinkDispatch = !isFarmalink || signature.farmalink_dispatch_status === 'farmalink_confirmed';

  // finalize_prescription_pdf writes the same receipt into both immutable events.
  if (issuance.doctor_id !== rx.doctor_id || issuance.provider !== rx.vendor_name
    || issuance.vendor_id !== rx.vendor_id || !expectedOperationValid || !expectedAttemptMatch
    || Object.keys(issuance).some(key => signature[key] !== issuance[key])
    || signature.emission_mode !== expectedEmissionMode
    || !expectedFarmalinkDispatch
    || typeof signature.refeps_id !== 'string' || !signature.refeps_id.trim()
    || isDemoCredentialValue(signature.refeps_id)) return null;

  const issued = Date.parse(rx.pdf_issued_at ?? '');
  const captured = Date.parse(rx.pdf_integrity_captured_at ?? '');
  if (typeof issuance.expires_at !== 'string' || !/^\d{4}-\d\d-\d\dT/.test(issuance.expires_at)) return null;
  const expires = Date.parse(issuance.expires_at);
  const now = Date.now();
  if (!(issued <= captured && captured <= now && now < expires)) return null;

  if (rx.signature_method === 'electronic_verified') {
    if (signature.certificate_policy !== 'electronic_attributable_refeps_sss'
      || signature.cert_fingerprint !== null) return null;
  } else if (!await hasTrustedDigitalSignature(db, rx.doctor_id, signature.cert_fingerprint, pdf.bytes, issued)) {
    return null;
  }

  // Recheck lifecycle and credentials after Storage, with the actual digest.
  const proof = await db.rpc('has_prescription_issuance_proof', { p_id: rx.id, p_sha256: pdf.hash });
  if (proof.error || proof.data !== true || Date.now() >= expires) return null;

  if (isFarmalink) {
    const rawFarmalinkCuir =
      typeof signature.farmalink_cuir === 'string' ? signature.farmalink_cuir : undefined;
    const validatedFarmalinkCuir = rawFarmalinkCuir
      ? validateFarmalinkReturnedCuir(rawFarmalinkCuir, { receiptNumber: rx.vendor_id })
      : null;

    return {
      integrity: 'verified' as const,
      countryCode: rx.country_code,
      signatureMethod: rx.signature_method,
      prescriberLicense: rx.pdf_author_license,
      vendorName: 'farmalink' as const,
      verificationState: 'vigente' as const,
      ...(validatedFarmalinkCuir?.valid ? { farmalinkCuir: validatedFarmalinkCuir.normalized } : {}),
    };
  }

  return {
    integrity: 'verified' as const,
    countryCode: rx.country_code,
    signatureMethod: rx.signature_method,
    prescriberLicense: rx.pdf_author_license,
  };
}
