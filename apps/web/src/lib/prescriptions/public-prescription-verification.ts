import { classifyCuirForRead } from '@autamedica/prescriptions';
import type { createAstroAdminClient } from '@/lib/supabase';
import { isDemoCredentialValue } from '../doctors/services/clinical-pdf-pipeline';
import { verifyPrescriptionPdf, type PrescriptionEvidence } from './prescription-integrity';
import { hasEligibleProfessionalPadesCertificate } from './prescription-issuance-gate';
import { verifyPrescriptionSignature } from './prescription-signature';

type Admin = ReturnType<typeof createAstroAdminClient>;
interface PublicCandidate extends PrescriptionEvidence {
  doctor_id: string;
  vendor_name: string;
  vendor_id: string | null;
}

async function hasTrustedDigitalSignature(
  db: Admin, doctorId: string, fingerprint: unknown, bytes: Uint8Array, issued: number,
): Promise<boolean> {
  if (typeof fingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(fingerprint)) return false;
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
 * Only the direct AR flow currently has sufficient evidence here.
 * Canonical AR prescriptions require platform ID 0268 (41-digit Disposición 1/2025 CUIR);
 * historical AR legacy CUIRs remain readable/verifiable only when backed by full immutable
 * archive & signature evidence, without rewriting historical identifiers.
 * Farmalink's "live" label also occurs in TEST.
 * Memed delivery flags and internal BR PDFs do not attest ICP-Brasil.
 * Unknown/unsupported evidence must be indistinguishable from a miss.
 */
export async function verifyPublicPrescription(db: Admin, rx: PublicCandidate, cuir: string) {
  const cuirClassification = classifyCuirForRead(cuir);
  const validArCuir =
    cuirClassification.kind === 'canonical_0268' ||
    (cuirClassification.kind === 'historical_legacy' && cuirClassification.format === 'ar_legacy');

  if (rx.country_code !== 'AR' || rx.vendor_name !== 'autamedica_renapdis'
    || rx.vendor_id !== cuir || rx.cuir !== cuir || !validArCuir
    || !rx.doctor_id || !rx.pdf_author_license?.trim() || isDemoCredentialValue(rx.pdf_author_license)
    || (rx.signature_method !== 'electronic_verified' && rx.signature_method !== 'ac_external')) return null;

  const pdf = await verifyPrescriptionPdf(db, rx);
  if (pdf.state !== 'verified') return null;
  const { issuance, signature } = pdf;
  // finalize_prescription_pdf writes the same receipt into both immutable events.
  if (issuance.doctor_id !== rx.doctor_id || issuance.provider !== rx.vendor_name
    || issuance.vendor_id !== rx.vendor_id || issuance.operation !== 'initial' || issuance.attempt_id !== null
    || Object.keys(issuance).some(key => signature[key] !== issuance[key])
    || signature.emission_mode !== rx.vendor_name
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
  return {
    integrity: 'verified' as const,
    countryCode: rx.country_code,
    signatureMethod: rx.signature_method,
    prescriberLicense: rx.pdf_author_license,
  };
}
