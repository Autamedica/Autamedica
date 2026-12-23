import {
  isMemedAtestadoRow,
  type MemedAtestadoRow,
} from '@/lib/doctors/services/certificate-memed-handoff';
import {
  hasTrustedCertificateSignatureEvidence,
  isMedicalCertificatePubliclyVerifiable,
} from '@/lib/doctors/services/medical-certificate-verification';

export type ClinicalDocumentKind =
  | 'certificate'
  | 'prescription'
  | 'medical_order'
  | 'archive';

export type ClinicalDocumentCountry = 'AR' | 'BR' | 'UNKNOWN';

export type ClinicalDocumentPipelineStage =
  | 'draft'
  | 'issued'
  | 'signed'
  | 'pdf_ready'
  | 'patient_visible'
  | 'qr_verifiable'
  | 'revoked';

export type ClinicalDocumentExclusionReason =
  | 'draft_not_issued'
  | 'signature_unverified'
  | 'pdf_missing'
  | 'provider_pending_signature'
  | 'provider_pending_delivery'
  | 'provider_pending_reconciliation'
  | 'provider_blocked'
  | 'revoked_or_superseded'
  | 'expired'
  | 'patient_link_missing';

export const ALL_CLINICAL_EXCLUSION_REASONS: readonly ClinicalDocumentExclusionReason[] = [
  'draft_not_issued',
  'signature_unverified',
  'pdf_missing',
  'provider_pending_signature',
  'provider_pending_delivery',
  'provider_pending_reconciliation',
  'provider_blocked',
  'revoked_or_superseded',
  'expired',
  'patient_link_missing',
] as const;

export type ClinicalDocumentProvider =
  | 'internal_electronic'
  | 'memed'
  | 'farmalink'
  | 'pades_ac'
  | 'external_archive';

export type ClinicalDocumentStateBucket = 'visible' | 'pending' | 'draft' | 'revoked';

export type ClinicalDocumentQaScope = 'real_only' | 'all' | 'qa_only';

export type ClinicalDocumentPeriodDays = 7 | 30 | 90 | 'all';

export interface ClinicalDocumentPipelineSteps {
  emitted: boolean;
  signed: boolean;
  pdfGenerated: boolean;
  visibleToPatient: boolean;
  qrVerifiable: boolean;
}

export interface ClinicalDocumentRecord {
  id: string;
  kind: ClinicalDocumentKind;
  subType: string;
  country: ClinicalDocumentCountry;
  status: string;
  stage: ClinicalDocumentPipelineStage;
  steps: ClinicalDocumentPipelineSteps;
  exclusionReason: ClinicalDocumentExclusionReason | null;
  verificationCode: string | null;
  providerReference: string | null;
  provider: ClinicalDocumentProvider;
  signatureMethod: string | null;
  signatureHashPrefix: string | null;
  createdAt: string;
  signedAt: string | null;
  revokedAt: string | null;
  isQa: boolean;
  qaSignal: string | null;
  doctorId: string | null;
  doctorLabel: string | null;
  patientRef: string | null;
  previewUrl: string | null;
  verifyUrl: string | null;
}

export interface ClinicalDocumentFilterState {
  kind: 'all' | ClinicalDocumentKind;
  country: 'all' | ClinicalDocumentCountry;
  state: 'all' | ClinicalDocumentStateBucket;
  days: ClinicalDocumentPeriodDays;
  qaScope: ClinicalDocumentQaScope;
  search?: string;
}

export interface ClinicalDocumentGroupCounter {
  total: number;
  patientVisible: number;
}

export interface ClinicalDocumentMetrics {
  total: number;
  patientVisible: number;
  qrVerifiable: number;
  drafts: number;
  pendingPipeline: number;
  revoked: number;
  qaExcludedCount: number;
  ratioLabel: string;
  byReason: Record<ClinicalDocumentExclusionReason, number>;
  byKind: Record<ClinicalDocumentKind, ClinicalDocumentGroupCounter>;
  byCountry: Record<ClinicalDocumentCountry, ClinicalDocumentGroupCounter>;
}

export interface IntegrationObservabilityCard {
  provider: 'memed' | 'farmalink';
  country: 'BR' | 'AR';
  environment: 'production' | 'homologation' | 'not_configured';
  health: 'healthy' | 'degraded' | 'not_configured' | 'disabled';
  credentialsConfigured: boolean;
  featureEnabled: boolean;
  effectiveActive: boolean;
  inCriticalDeliveryPath: boolean;
  arIssuancePromised: boolean;
  pendingQueueCount: number;
  lastSuccessAt: string | null;
  lastErrorAt: string | null;
  lastErrorCode: string | null;
  clinicalStatus: string | null;
  ownerRole: 'platform_admin';
}

export interface OperationalDocumentAlert {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  code:
    | 'integration_unconfigured'
    | 'integration_unreachable'
    | 'farmalink_queue_pending'
    | 'issued_without_pdf'
    | 'issued_not_visible_to_patient';
  provider?: 'memed' | 'farmalink';
  country?: ClinicalDocumentCountry;
  count?: number;
}

export interface ClinicalDocumentActorContext {
  isQa?: boolean;
  qaSignal?: string | null;
  doctorLabel?: string | null;
  patientRef?: string | null;
  farmalinkAttemptState?: string | null;
}

export interface CertificateSourceRow {
  id: string;
  doctor_id: string;
  patient_id: string;
  cuir: string | null;
  status: string;
  certificate_type: string;
  country_code: string | null;
  start_date?: string | null;
  end_date?: string | null;
  days_of_rest?: number | null;
  rest_hours?: number | null;
  signed_pdf_url: string | null;
  signature_verified_at: string | null;
  signature_hash: string | null;
  signature_method: string | null;
  revoked_at: string | null;
  created_at: string;
}

export interface PrescriptionSourceRow {
  id: string;
  doctor_id: string;
  patient_id: string;
  cuir: string | null;
  status: string;
  country_code: string | null;
  vendor_name: string | null;
  vendor_id: string | null;
  signed_pdf_url: string | null;
  pdf_storage_path: string | null;
  pdf_sha256: string | null;
  signature_method: string | null;
  blocked_reason: string | null;
  qr_code_content: string | null;
  pdf_issued_at?: string | null;
  issued_at?: string | null;
  created_at: string;
}

export interface MedicalOrderSourceRow {
  id: string;
  doctor_id: string;
  patient_id: string;
  cuir: string | null;
  status: string;
  study_type: string;
  signed_pdf_url: string | null;
  pdf_storage_path: string | null;
  pdf_sha256: string | null;
  signature_method: string | null;
  signature_verified_at: string | null;
  qr_code_content: string | null;
  created_at: string;
  country_code?: string | null;
}

export interface ArchiveSourceRow {
  id: string;
  reference: string;
  doctor_id: string;
  status: string;
  document_date: string;
  registered_at: string;
  pdf_sha256: string;
  signature_type: string;
  issuer_snapshot?: unknown;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function firstHttpsUrl(...values: unknown[]): string | null {
  for (const raw of values) {
    if (typeof raw !== 'string' || !raw.trim()) continue;
    try {
      const parsed = new URL(raw.trim());
      if (parsed.protocol === 'https:') return parsed.toString();
    } catch {
      // Ignore malformed URLs
    }
  }
  return null;
}

export function normalizeDocumentCountry(value: unknown): ClinicalDocumentCountry {
  if (typeof value !== 'string') return 'UNKNOWN';
  const upper = value.trim().toUpperCase();
  if (upper === 'AR') return 'AR';
  if (upper === 'BR') return 'BR';
  return 'UNKNOWN';
}

export function isDemoDocumentCredential(value?: string | null): boolean {
  if (!value) return false;
  const normalized = value.trim().toUpperCase();
  if (!normalized) return false;
  return normalized.startsWith('DEMO') || /(^|[-_\s/])DEMO($|[-_\s/0-9])/i.test(normalized);
}

const QA_EMAIL_MARKERS = [
  '+qa@',
  'qa.',
  'qa-',
  'qa_',
  'test@',
  '.test',
  'e2e',
  'sandbox',
  '@example.com',
  'bounced_',
];

/**
 * Detects whether an account or credential carries an unambiguous QA/demo signal
 * so production counters can exclude test traffic cleanly by default.
 */
export function detectQaSignal(input: {
  email?: string | null;
  refepsId?: string | null;
  cuir?: string | null;
  vendorId?: string | null;
}): { isQa: boolean; signal: string | null } {
  if (isDemoDocumentCredential(input.refepsId)) {
    return { isQa: true, signal: 'demo_refeps' };
  }
  if (isDemoDocumentCredential(input.cuir)) {
    return { isQa: true, signal: 'demo_cuir' };
  }
  if (isDemoDocumentCredential(input.vendorId)) {
    return { isQa: true, signal: 'demo_vendor_id' };
  }
  const email = input.email?.trim().toLowerCase() ?? '';
  if (email && QA_EMAIL_MARKERS.some((marker) => email.includes(marker))) {
    return { isQa: true, signal: 'qa_email' };
  }
  return { isQa: false, signal: null };
}

function emptyReasonCounters(): Record<ClinicalDocumentExclusionReason, number> {
  return {
    draft_not_issued: 0,
    signature_unverified: 0,
    pdf_missing: 0,
    provider_pending_signature: 0,
    provider_pending_delivery: 0,
    provider_pending_reconciliation: 0,
    provider_blocked: 0,
    revoked_or_superseded: 0,
    expired: 0,
    patient_link_missing: 0,
  };
}

function hashPrefix(hash: string | null | undefined): string | null {
  const clean = hash?.trim() ?? '';
  return clean ? clean.slice(0, 12) : null;
}

export function formatPatientReference(patientId: string | null | undefined): string | null {
  const clean = patientId?.trim() ?? '';
  return clean ? clean.slice(-8) : null;
}

/**
 * Evaluates medical certificate pipeline state and patient visibility using the exact
 * cryptographic/evidence contract enforced by the patient portal and public QR verifier.
 */
export function evaluateCertificateVisibility(
  cert: CertificateSourceRow,
  context: ClinicalDocumentActorContext = {},
): ClinicalDocumentRecord {
  const country = normalizeDocumentCountry(cert.country_code);
  const provider: ClinicalDocumentProvider =
    cert.signature_method === 'ac_external' ? 'pades_ac' : 'internal_electronic';
  const verificationCode = cert.cuir?.trim() || null;
  const verifyUrl = verificationCode ? `/verify/${encodeURIComponent(verificationCode)}` : null;
  const hasSignedPdf = Boolean(cert.signed_pdf_url?.trim());
  const isRevoked =
    Boolean(cert.revoked_at) || cert.status === 'cancelled' || cert.status === 'superseded';
  const qa = detectQaSignal({ cuir: verificationCode });
  const isQa = context.isQa ?? qa.isQa;
  const qaSignal = context.qaSignal ?? qa.signal;

  let stage: ClinicalDocumentPipelineStage = 'draft';
  let exclusionReason: ClinicalDocumentExclusionReason | null = 'draft_not_issued';
  let steps: ClinicalDocumentPipelineSteps = {
    emitted: false,
    signed: false,
    pdfGenerated: false,
    visibleToPatient: false,
    qrVerifiable: false,
  };
  let previewUrl: string | null = null;

  if (isRevoked) {
    stage = 'revoked';
    exclusionReason = 'revoked_or_superseded';
    steps = {
      emitted: true,
      signed: Boolean(cert.signature_verified_at),
      pdfGenerated: hasSignedPdf,
      visibleToPatient: false,
      qrVerifiable: false,
    };
  } else if (cert.status === 'expired') {
    stage = 'revoked';
    exclusionReason = 'expired';
    steps = {
      emitted: true,
      signed: Boolean(cert.signature_verified_at),
      pdfGenerated: hasSignedPdf,
      visibleToPatient: false,
      qrVerifiable: false,
    };
  } else if (cert.status === 'draft') {
    stage = 'draft';
    exclusionReason = 'draft_not_issued';
  } else if (cert.status === 'signed') {
    const trustedMethod =
      cert.signature_method === 'ac_external' || cert.signature_method === 'electronic_verified';
    const hasVerifiedSignature = Boolean(
      cert.signature_verified_at && cert.signature_hash?.trim() && trustedMethod,
    );
    const evidence = {
      status: cert.status,
      signed_pdf_url: cert.signed_pdf_url,
      signature_verified_at: cert.signature_verified_at,
      signature_hash: cert.signature_hash,
      signature_method: cert.signature_method,
      revoked_at: cert.revoked_at,
    };
    const evidenceValid =
      hasTrustedCertificateSignatureEvidence(evidence) &&
      isMedicalCertificatePubliclyVerifiable(evidence);

    if (!hasVerifiedSignature) {
      stage = 'issued';
      exclusionReason = 'signature_unverified';
      steps = {
        emitted: true,
        signed: false,
        pdfGenerated: hasSignedPdf,
        visibleToPatient: false,
        qrVerifiable: false,
      };
    } else if (!hasSignedPdf || !evidenceValid) {
      stage = 'signed';
      exclusionReason = 'pdf_missing';
      steps = {
        emitted: true,
        signed: true,
        pdfGenerated: false,
        visibleToPatient: false,
        qrVerifiable: false,
      };
    } else {
      stage = 'qr_verifiable';
      exclusionReason = null;
      steps = {
        emitted: true,
        signed: true,
        pdfGenerated: true,
        visibleToPatient: true,
        qrVerifiable: Boolean(verificationCode),
      };
      previewUrl = `/api/admin/documents/certificate/${encodeURIComponent(cert.id)}/pdf`;
    }
  } else {
    stage = 'issued';
    exclusionReason = 'signature_unverified';
    steps = {
      emitted: true,
      signed: false,
      pdfGenerated: hasSignedPdf,
      visibleToPatient: false,
      qrVerifiable: false,
    };
  }

  return {
    id: cert.id,
    kind: 'certificate',
    subType: cert.certificate_type || 'otro',
    country,
    status: cert.status,
    stage,
    steps,
    exclusionReason,
    verificationCode,
    providerReference: null,
    provider,
    signatureMethod: cert.signature_method,
    signatureHashPrefix: hashPrefix(cert.signature_hash),
    createdAt: cert.created_at,
    signedAt: cert.signature_verified_at,
    revokedAt: cert.revoked_at,
    isQa,
    qaSignal,
    doctorId: cert.doctor_id,
    doctorLabel: context.doctorLabel ?? null,
    patientRef: context.patientRef ?? formatPatientReference(cert.patient_id),
    previewUrl,
    verifyUrl,
  };
}

/**
 * Evaluates core prescription pipeline state across Farmalink, Memed, and electronic AR signing.
 */
export function evaluatePrescriptionVisibility(
  rx: PrescriptionSourceRow,
  context: ClinicalDocumentActorContext = {},
): ClinicalDocumentRecord {
  const country = normalizeDocumentCountry(rx.country_code);
  const vendorLower = rx.vendor_name?.trim().toLowerCase() ?? '';
  const provider: ClinicalDocumentProvider =
    vendorLower === 'memed'
      ? 'memed'
      : vendorLower === 'farmalink'
        ? 'farmalink'
        : rx.signature_method === 'ac_external'
          ? 'pades_ac'
          : 'internal_electronic';
  const verificationCode = rx.cuir?.trim() || null;
  const providerReference = rx.vendor_id?.trim() || null;
  const verifyUrl = verificationCode ? `/verify/${encodeURIComponent(verificationCode)}` : null;
  const hasPdfStorage = Boolean(rx.pdf_storage_path?.trim() && rx.pdf_sha256?.trim());
  const hasPdf = hasPdfStorage || Boolean(rx.signed_pdf_url?.trim());
  const hasSignature =
    rx.signature_method === 'ac_external' ||
    rx.signature_method === 'electronic_simple' ||
    rx.signature_method === 'electronic_verified' ||
    (vendorLower === 'memed' && rx.status === 'signed');
  const isIssuedStatus = [
    'active',
    'sent',
    'signed',
    'dispensed_partial',
    'dispensed_total',
  ].includes(rx.status);
  const isPendingReconciliation =
    context.farmalinkAttemptState === 'reserved' || context.farmalinkAttemptState === 'unknown';
  const isBlocked = rx.status === 'blocked' || Boolean(rx.blocked_reason?.trim());
  const qa = detectQaSignal({ cuir: verificationCode, vendorId: providerReference });
  const isQa = context.isQa ?? qa.isQa;
  const qaSignal = context.qaSignal ?? qa.signal;

  let stage: ClinicalDocumentPipelineStage = 'draft';
  let exclusionReason: ClinicalDocumentExclusionReason | null = 'draft_not_issued';
  let steps: ClinicalDocumentPipelineSteps = {
    emitted: false,
    signed: false,
    pdfGenerated: false,
    visibleToPatient: false,
    qrVerifiable: false,
  };
  let previewUrl: string | null = null;

  if (rx.status === 'cancelled') {
    stage = 'revoked';
    exclusionReason = 'revoked_or_superseded';
    steps = {
      emitted: true,
      signed: hasSignature,
      pdfGenerated: hasPdf,
      visibleToPatient: false,
      qrVerifiable: false,
    };
  } else if (rx.status === 'expired') {
    stage = 'revoked';
    exclusionReason = 'expired';
    steps = {
      emitted: true,
      signed: hasSignature,
      pdfGenerated: hasPdf,
      visibleToPatient: false,
      qrVerifiable: false,
    };
  } else if (rx.status === 'draft') {
    if (isPendingReconciliation) {
      stage = 'issued';
      exclusionReason = 'provider_pending_reconciliation';
      steps = {
        emitted: true,
        signed: false,
        pdfGenerated: false,
        visibleToPatient: false,
        qrVerifiable: false,
      };
    } else if (isBlocked) {
      stage = 'issued';
      exclusionReason = 'provider_blocked';
      steps = {
        emitted: true,
        signed: false,
        pdfGenerated: false,
        visibleToPatient: false,
        qrVerifiable: false,
      };
    } else {
      stage = 'draft';
      exclusionReason = 'draft_not_issued';
    }
  } else if (isBlocked) {
    stage = 'issued';
    exclusionReason = 'provider_blocked';
    steps = {
      emitted: true,
      signed: hasSignature,
      pdfGenerated: hasPdf,
      visibleToPatient: false,
      qrVerifiable: false,
    };
  } else if (isIssuedStatus) {
    if (!hasSignature) {
      stage = 'issued';
      exclusionReason = 'signature_unverified';
      steps = {
        emitted: true,
        signed: false,
        pdfGenerated: hasPdf,
        visibleToPatient: false,
        qrVerifiable: false,
      };
    } else if (!hasPdf) {
      stage = 'signed';
      exclusionReason = 'pdf_missing';
      steps = {
        emitted: true,
        signed: true,
        pdfGenerated: false,
        visibleToPatient: false,
        qrVerifiable: false,
      };
    } else {
      const qrOk = Boolean(verificationCode || rx.qr_code_content?.trim());
      stage = qrOk ? 'qr_verifiable' : 'patient_visible';
      exclusionReason = null;
      steps = {
        emitted: true,
        signed: true,
        pdfGenerated: true,
        visibleToPatient: true,
        qrVerifiable: qrOk,
      };
      if (hasPdfStorage) {
        previewUrl = `/api/admin/documents/prescription/${encodeURIComponent(rx.id)}/pdf`;
      }
    }
  }

  return {
    id: rx.id,
    kind: 'prescription',
    subType: 'prescription',
    country,
    status: rx.status,
    stage,
    steps,
    exclusionReason,
    verificationCode,
    providerReference,
    provider,
    signatureMethod: rx.signature_method,
    signatureHashPrefix: hashPrefix(rx.pdf_sha256),
    createdAt: rx.created_at,
    signedAt: rx.pdf_issued_at ?? rx.issued_at ?? null,
    revokedAt: null,
    isQa,
    qaSignal,
    doctorId: rx.doctor_id,
    doctorLabel: context.doctorLabel ?? null,
    patientRef: context.patientRef ?? formatPatientReference(rx.patient_id),
    previewUrl,
    verifyUrl,
  };
}

/**
 * Evaluates Memed BR records (atestados and digital prescriptions) consistently
 * with `medical-history.service.ts` and `certificate-memed-handoff.ts`.
 */
export function evaluateMemedDocumentVisibility(
  row: MemedAtestadoRow,
  context: ClinicalDocumentActorContext = {},
): ClinicalDocumentRecord {
  const isAtestado = isMemedAtestadoRow(row);
  const kind: ClinicalDocumentKind = isAtestado ? 'certificate' : 'prescription';
  const providerData = asRecord(row.provider_data);
  const linkData = asRecord(row.digital_link_data);
  const providerReportedSigned =
    providerData.provider_reported_signed === true ||
    providerData.signature_status === 'provider_reported_signed';
  const pdfUrl = firstHttpsUrl(
    linkData.pdf_url,
    linkData.document_url,
    linkData.url,
    linkData.link,
  );
  const patientDeliveryEligible =
    providerData.patient_delivery_eligible === true && providerReportedSigned && Boolean(pdfUrl);
  const isRevoked = row.status === 'deleted' || row.status === 'cancelled';
  const verificationCode =
    typeof providerData.cuir === 'string' && providerData.cuir.trim()
      ? providerData.cuir.trim()
      : null;
  const qa = detectQaSignal({ cuir: verificationCode, vendorId: row.memed_id });
  const isQa = context.isQa ?? qa.isQa;
  const qaSignal = context.qaSignal ?? qa.signal;

  let stage: ClinicalDocumentPipelineStage = 'issued';
  let exclusionReason: ClinicalDocumentExclusionReason | null = null;
  let steps: ClinicalDocumentPipelineSteps = {
    emitted: true,
    signed: false,
    pdfGenerated: false,
    visibleToPatient: false,
    qrVerifiable: false,
  };

  if (isRevoked) {
    stage = 'revoked';
    exclusionReason = 'revoked_or_superseded';
  } else if (!providerReportedSigned) {
    stage = 'issued';
    exclusionReason = 'provider_pending_signature';
  } else if (!pdfUrl || (isAtestado && !patientDeliveryEligible)) {
    stage = 'signed';
    exclusionReason = 'provider_pending_delivery';
    steps = {
      emitted: true,
      signed: true,
      pdfGenerated: Boolean(pdfUrl),
      visibleToPatient: false,
      qrVerifiable: false,
    };
  } else {
    const qrOk = Boolean(linkData.qr_code_content || linkData.qr_code || verificationCode);
    stage = qrOk ? 'qr_verifiable' : 'patient_visible';
    exclusionReason = null;
    steps = {
      emitted: true,
      signed: true,
      pdfGenerated: true,
      visibleToPatient: true,
      qrVerifiable: qrOk,
    };
  }

  return {
    id: row.id,
    kind,
    subType: isAtestado ? 'memed_atestado' : 'memed_prescription',
    country: 'BR',
    status: row.status ?? 'recorded_pending_signature_and_delivery',
    stage,
    steps,
    exclusionReason,
    verificationCode,
    providerReference: row.memed_id,
    provider: 'memed',
    signatureMethod: providerReportedSigned ? 'memed_icp_brasil' : null,
    signatureHashPrefix: null,
    createdAt: row.created_at,
    signedAt: providerReportedSigned ? row.created_at : null,
    revokedAt: null,
    isQa,
    qaSignal,
    doctorId: row.doctor_id,
    doctorLabel: context.doctorLabel ?? null,
    patientRef: context.patientRef ?? formatPatientReference(row.patient_id),
    previewUrl: null,
    verifyUrl: verificationCode ? `/verify/${encodeURIComponent(verificationCode)}` : null,
  };
}

/**
 * Evaluates medical orders (laboratory, imaging, cardiology, studies).
 */
export function evaluateMedicalOrderVisibility(
  order: MedicalOrderSourceRow,
  context: ClinicalDocumentActorContext = {},
): ClinicalDocumentRecord {
  const country = normalizeDocumentCountry(order.country_code);
  const verificationCode = order.cuir?.trim() || null;
  const verifyUrl = verificationCode ? `/verify/${encodeURIComponent(verificationCode)}` : null;
  const hasPdf = Boolean(order.pdf_storage_path?.trim() || order.signed_pdf_url?.trim());
  const qa = detectQaSignal({ cuir: verificationCode });
  const isQa = context.isQa ?? qa.isQa;
  const qaSignal = context.qaSignal ?? qa.signal;

  let stage: ClinicalDocumentPipelineStage = 'draft';
  let exclusionReason: ClinicalDocumentExclusionReason | null = 'draft_not_issued';
  let steps: ClinicalDocumentPipelineSteps = {
    emitted: false,
    signed: false,
    pdfGenerated: false,
    visibleToPatient: false,
    qrVerifiable: false,
  };
  let previewUrl: string | null = null;

  if (order.status === 'cancelled') {
    stage = 'revoked';
    exclusionReason = 'revoked_or_superseded';
    steps = {
      emitted: true,
      signed: Boolean(order.signature_verified_at),
      pdfGenerated: hasPdf,
      visibleToPatient: false,
      qrVerifiable: false,
    };
  } else if (order.status === 'expired') {
    stage = 'revoked';
    exclusionReason = 'expired';
    steps = {
      emitted: true,
      signed: Boolean(order.signature_verified_at),
      pdfGenerated: hasPdf,
      visibleToPatient: false,
      qrVerifiable: false,
    };
  } else if (order.status === 'draft') {
    stage = 'draft';
    exclusionReason = 'draft_not_issued';
  } else if (order.status === 'signed') {
    if (!hasPdf) {
      stage = 'signed';
      exclusionReason = 'pdf_missing';
      steps = {
        emitted: true,
        signed: true,
        pdfGenerated: false,
        visibleToPatient: false,
        qrVerifiable: false,
      };
    } else {
      const qrOk = Boolean(verificationCode || order.qr_code_content?.trim());
      stage = qrOk ? 'qr_verifiable' : 'patient_visible';
      exclusionReason = null;
      steps = {
        emitted: true,
        signed: true,
        pdfGenerated: true,
        visibleToPatient: true,
        qrVerifiable: qrOk,
      };
      previewUrl = `/api/admin/documents/medical_order/${encodeURIComponent(order.id)}/pdf`;
    }
  } else {
    stage = 'issued';
    exclusionReason = 'signature_unverified';
    steps = {
      emitted: true,
      signed: false,
      pdfGenerated: hasPdf,
      visibleToPatient: false,
      qrVerifiable: false,
    };
  }

  return {
    id: order.id,
    kind: 'medical_order',
    subType: order.study_type || 'other',
    country,
    status: order.status,
    stage,
    steps,
    exclusionReason,
    verificationCode,
    providerReference: null,
    provider: order.signature_method === 'ac_external' ? 'pades_ac' : 'internal_electronic',
    signatureMethod: order.signature_method,
    signatureHashPrefix: hashPrefix(order.pdf_sha256),
    createdAt: order.created_at,
    signedAt: order.signature_verified_at,
    revokedAt: null,
    isQa,
    qaSignal,
    doctorId: order.doctor_id,
    doctorLabel: context.doctorLabel ?? null,
    patientRef: context.patientRef ?? formatPatientReference(order.patient_id),
    previewUrl,
    verifyUrl,
  };
}

/**
 * Evaluates external archived medical documents and patient linkage.
 */
export function evaluateArchiveVisibility(
  archive: ArchiveSourceRow,
  hasPatientLink: boolean,
  context: ClinicalDocumentActorContext = {},
): ClinicalDocumentRecord {
  const issuer = asRecord(archive.issuer_snapshot);
  const jurisdiction =
    typeof issuer.jurisdiction === 'string' ? issuer.jurisdiction.toUpperCase() : '';
  const country: ClinicalDocumentCountry =
    jurisdiction === 'BR' || /^[A-Z]{2}$/.test(jurisdiction)
      ? jurisdiction === 'BR'
        ? 'BR'
        : 'AR'
      : 'UNKNOWN';
  const hasPdf = Boolean(archive.pdf_sha256?.trim());
  const qa = detectQaSignal({ cuir: archive.reference });
  const isQa = context.isQa ?? qa.isQa;
  const qaSignal = context.qaSignal ?? qa.signal;

  let stage: ClinicalDocumentPipelineStage = 'qr_verifiable';
  let exclusionReason: ClinicalDocumentExclusionReason | null = null;
  let steps: ClinicalDocumentPipelineSteps = {
    emitted: true,
    signed: true,
    pdfGenerated: hasPdf,
    visibleToPatient: hasPatientLink,
    qrVerifiable: hasPdf,
  };
  let previewUrl: string | null = null;

  if (archive.status === 'revoked') {
    stage = 'revoked';
    exclusionReason = 'revoked_or_superseded';
    steps = {
      emitted: true,
      signed: true,
      pdfGenerated: hasPdf,
      visibleToPatient: false,
      qrVerifiable: false,
    };
  } else if (!hasPdf) {
    stage = 'signed';
    exclusionReason = 'pdf_missing';
    steps = {
      emitted: true,
      signed: true,
      pdfGenerated: false,
      visibleToPatient: false,
      qrVerifiable: false,
    };
  } else if (!hasPatientLink) {
    stage = 'pdf_ready';
    exclusionReason = 'patient_link_missing';
    previewUrl = `/api/admin/documents/archive/${encodeURIComponent(archive.id)}/pdf`;
  } else {
    stage = 'qr_verifiable';
    exclusionReason = null;
    previewUrl = `/api/admin/documents/archive/${encodeURIComponent(archive.id)}/pdf`;
  }

  return {
    id: archive.id,
    kind: 'archive',
    subType: 'archived_pdf',
    country,
    status: archive.status,
    stage,
    steps,
    exclusionReason,
    verificationCode: archive.reference,
    providerReference: null,
    provider: 'external_archive',
    signatureMethod: archive.signature_type,
    signatureHashPrefix: hashPrefix(archive.pdf_sha256),
    createdAt: archive.registered_at,
    signedAt: archive.registered_at,
    revokedAt: null,
    isQa,
    qaSignal,
    doctorId: archive.doctor_id,
    doctorLabel: context.doctorLabel ?? null,
    patientRef: context.patientRef ?? null,
    previewUrl,
    verifyUrl: `/verify/documentos/${encodeURIComponent(archive.reference)}`,
  };
}

/**
 * Classifies every normalized document into one mutually exclusive state bucket
 * so `patientVisible + pendingPipeline + drafts + revoked === total` always holds.
 */
export function classifyDocumentStateBucket(
  doc: Pick<ClinicalDocumentRecord, 'stage' | 'exclusionReason'>,
): ClinicalDocumentStateBucket {
  if (doc.exclusionReason === null) return 'visible';
  if (doc.stage === 'draft') return 'draft';
  if (doc.stage === 'revoked') return 'revoked';
  return 'pending';
}

export function summarizeClinicalDocuments(
  docs: ReadonlyArray<ClinicalDocumentRecord>,
  qaExcludedCount = 0,
): ClinicalDocumentMetrics {
  const byReason = emptyReasonCounters();
  const byKind: Record<ClinicalDocumentKind, ClinicalDocumentGroupCounter> = {
    certificate: { total: 0, patientVisible: 0 },
    prescription: { total: 0, patientVisible: 0 },
    medical_order: { total: 0, patientVisible: 0 },
    archive: { total: 0, patientVisible: 0 },
  };
  const byCountry: Record<ClinicalDocumentCountry, ClinicalDocumentGroupCounter> = {
    AR: { total: 0, patientVisible: 0 },
    BR: { total: 0, patientVisible: 0 },
    UNKNOWN: { total: 0, patientVisible: 0 },
  };

  let patientVisible = 0;
  let qrVerifiable = 0;
  let drafts = 0;
  let pendingPipeline = 0;
  let revoked = 0;

  for (const doc of docs) {
    byKind[doc.kind].total += 1;
    byCountry[doc.country].total += 1;

    if (doc.steps.qrVerifiable) {
      qrVerifiable += 1;
    }

    const bucket = classifyDocumentStateBucket(doc);
    if (bucket === 'visible') {
      patientVisible += 1;
      byKind[doc.kind].patientVisible += 1;
      byCountry[doc.country].patientVisible += 1;
    } else if (bucket === 'draft') {
      drafts += 1;
    } else if (bucket === 'revoked') {
      revoked += 1;
    } else {
      pendingPipeline += 1;
    }

    if (doc.exclusionReason) {
      byReason[doc.exclusionReason] += 1;
    }
  }

  const total = docs.length;
  return {
    total,
    patientVisible,
    qrVerifiable,
    drafts,
    pendingPipeline,
    revoked,
    qaExcludedCount,
    ratioLabel: `${patientVisible}/${total}`,
    byReason,
    byKind,
    byCountry,
  };
}

function matchesNonQaFilters(
  doc: ClinicalDocumentRecord,
  filters: ClinicalDocumentFilterState,
  sinceMs: number | null,
): boolean {
  if (filters.kind !== 'all' && doc.kind !== filters.kind) return false;
  if (filters.country !== 'all' && doc.country !== filters.country) return false;
  if (filters.state !== 'all' && classifyDocumentStateBucket(doc) !== filters.state) return false;

  if (sinceMs !== null) {
    const createdMs = Date.parse(doc.createdAt);
    if (!Number.isFinite(createdMs) || createdMs < sinceMs) return false;
  }

  const q = filters.search?.trim().toLowerCase() ?? '';
  if (q) {
    const haystack = [
      doc.id,
      doc.verificationCode ?? '',
      doc.providerReference ?? '',
      doc.doctorLabel ?? '',
      doc.patientRef ?? '',
      doc.subType,
      doc.status,
      doc.exclusionReason ?? '',
    ]
      .join(' ')
      .toLowerCase();
    if (!haystack.includes(q)) return false;
  }

  return true;
}

/**
 * Filters and computes 1:1 reconciled document metrics for the Admin panel.
 * Production scope (`qaScope: 'real_only'`) is the default and tracks how many QA
 * documents matched the same non-QA filters so exclusion is always transparent.
 */
export function filterAndSummarizeClinicalDocuments(
  docs: ReadonlyArray<ClinicalDocumentRecord>,
  filters: ClinicalDocumentFilterState,
  nowMs = Date.now(),
): { items: ClinicalDocumentRecord[]; metrics: ClinicalDocumentMetrics } {
  const sinceMs =
    filters.days === 'all' ? null : nowMs - filters.days * 24 * 60 * 60 * 1000;

  const baseMatches = docs.filter((doc) => matchesNonQaFilters(doc, filters, sinceMs));
  const qaExcludedCount =
    filters.qaScope === 'real_only' ? baseMatches.filter((doc) => doc.isQa).length : 0;

  const items = baseMatches.filter((doc) => {
    if (filters.qaScope === 'real_only') return !doc.isQa;
    if (filters.qaScope === 'qa_only') return doc.isQa;
    return true;
  });

  return {
    items,
    metrics: summarizeClinicalDocuments(items, qaExcludedCount),
  };
}

/**
 * Builds operational alerts for unconfigured/unreachable providers, queued Farmalink attempts,
 * and real issued documents stalled without PDF or patient visibility beyond `staleHours`.
 */
export function buildDocumentOperationalAlerts(input: {
  documents: ReadonlyArray<ClinicalDocumentRecord>;
  integrations: ReadonlyArray<IntegrationObservabilityCard>;
  nowMs?: number;
  staleHours?: number;
}): OperationalDocumentAlert[] {
  const nowMs = input.nowMs ?? Date.now();
  const staleMs = (input.staleHours ?? 2) * 60 * 60 * 1000;
  const alerts: OperationalDocumentAlert[] = [];

  for (const integration of input.integrations) {
    if (integration.provider === 'farmalink' && !integration.credentialsConfigured) {
      alerts.push({
        id: 'farmalink-unconfigured',
        severity: 'info',
        code: 'integration_unconfigured',
        provider: 'farmalink',
        country: 'AR',
      });
    } else if (integration.featureEnabled && integration.health === 'degraded') {
      alerts.push({
        id: `${integration.provider}-unreachable`,
        severity: 'critical',
        code: 'integration_unreachable',
        provider: integration.provider,
        country: integration.country,
      });
    }

    if (integration.provider === 'farmalink' && integration.pendingQueueCount > 0) {
      alerts.push({
        id: 'farmalink-queue-pending',
        severity: 'warning',
        code: 'farmalink_queue_pending',
        provider: 'farmalink',
        country: 'AR',
        count: integration.pendingQueueCount,
      });
    }
  }

  const staleNoPdf = input.documents.filter((doc) => {
    if (doc.isQa || doc.exclusionReason !== 'pdf_missing') return false;
    const createdMs = Date.parse(doc.createdAt);
    return Number.isFinite(createdMs) && nowMs - createdMs >= staleMs;
  });
  if (staleNoPdf.length > 0) {
    alerts.push({
      id: 'stale-issued-without-pdf',
      severity: 'warning',
      code: 'issued_without_pdf',
      count: staleNoPdf.length,
    });
  }

  const staleNotVisible = input.documents.filter((doc) => {
    if (doc.isQa || !doc.steps.emitted || doc.steps.visibleToPatient) return false;
    if (doc.stage === 'revoked' || doc.exclusionReason === 'pdf_missing') return false;
    const createdMs = Date.parse(doc.createdAt);
    return Number.isFinite(createdMs) && nowMs - createdMs >= staleMs;
  });
  if (staleNotVisible.length > 0) {
    alerts.push({
      id: 'stale-issued-not-visible',
      severity: 'warning',
      code: 'issued_not_visible_to_patient',
      count: staleNotVisible.length,
    });
  }

  return alerts;
}
