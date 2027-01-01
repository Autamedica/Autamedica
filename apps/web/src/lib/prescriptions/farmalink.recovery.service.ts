import type { SupabaseClient } from '@supabase/supabase-js';
import { RENAPDIS_PLATFORM_ID, isCanonicalCuir } from '@autamedica/prescriptions';
import { buildCanonicalVerifyUrl, loadDoctorVisualAssets } from '../doctors/services/clinical-pdf-pipeline';
import { finalizePrescriptionPdf, prescriptionPdfUrl, sha256BytesHex } from './prescription-integrity';
import { getRuntimeEnvValue } from '@/lib/runtime-env';
import { generatePrescriptionPdf, type PrescriptionPdfInput } from './pdf-prescription.service';
import { extractFarmalinkCuirInvalidReason, validateFarmalinkReturnedCuir } from './farmalink-cuir';
import type { IssuanceResult } from './issue-prescription.service';
import { hasEligibleProfessionalPadesCertificate } from './prescription-issuance-gate';
import { getActiveCertificate, loadSigningCredentials } from '../doctors/services/certificate-query.service';

export type RecoveryResult = { ok: true; data: IssuanceResult } | { ok: false; error: string };

export interface FarmalinkSnapshot {
  version: 1;
  prescriptionId: string;
  actorUserId: string;
  doctorId: string;
  registrationId?: string | null;
  signatureSha256?: string;
  stampSha256?: string;
  clinicalData: unknown;
  request: unknown;
  pdfInput: PrescriptionPdfInput & { existingCuir: string; expiresAt: string };
  dispensationOrder: Record<string, unknown>;
}

export function parseFarmalinkSnapshot(
  value: unknown,
  prescriptionId: string,
  actorUserId: string,
): FarmalinkSnapshot | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const s = value as FarmalinkSnapshot;
  const p = s.pdfInput;
  if (
    s.version !== 1 || s.prescriptionId !== prescriptionId || s.actorUserId !== actorUserId
    || !s.doctorId || p?.prescriptionId !== prescriptionId || !isCanonicalCuir(p.existingCuir ?? '')
    || !p.patient?.name || !p.patient.dni || !p.prescriber?.license || !p.medication?.genericName
    || !Number.isSafeInteger(p.medication.quantity) || p.medication.quantity <= 0
    || !Number.isFinite(Date.parse(p.issuedAt)) || !p.expiresAt || !Number.isFinite(Date.parse(p.expiresAt))
    || Date.parse(p.expiresAt) < Date.parse(p.issuedAt) || !s.dispensationOrder || !s.request
  ) {
    return null;
  }
  return s;
}

export const sha256FarmalinkEvidence = sha256BytesHex;

/** No Farmalink client import: recovery cannot issue, query or cancel an external prescription. */
export async function recoverFarmalinkPrescription(
  db: SupabaseClient,
  prescriptionId: string,
  actorUserId: string,
): Promise<RecoveryResult> {
  try {
    const { data, error } = await db.rpc('get_farmalink_recovery', {
      p_prescription_id: prescriptionId,
      p_actor_user_id: actorUserId,
    });
    if (error || !data || !/^[0-9]{1,32}$/.test(data.vendor_id ?? '') || !['00', '0'].includes(data.response_code)) {
      return { ok: false, error: 'farmalink_recovery_not_confirmed' };
    }
    const snapshot = parseFarmalinkSnapshot(data.snapshot, prescriptionId, actorUserId);
    if (!snapshot) return { ok: false, error: 'farmalink_recovery_snapshot_unavailable' };
    const rawFarmalinkCuir =
      typeof data.farmalink_cuir === 'string'
        ? data.farmalink_cuir
        : snapshot.pdfInput.externalPrescription?.cuir;
    let validatedFarmalinkCuir: string | undefined;
    if (rawFarmalinkCuir !== undefined) {
      const cuirValidation = validateFarmalinkReturnedCuir(rawFarmalinkCuir, {
        receiptNumber: data.vendor_id,
      });
      if (!cuirValidation.valid) {
        return { ok: false, error: 'farmalink_cuir_format_invalid' };
      }
      validatedFarmalinkCuir = cuirValidation.normalized;
    }
    const result: RecoveryResult = {
      ok: true,
      data: {
        id: prescriptionId,
        status: 'active',
        cuir: snapshot.pdfInput.existingCuir,
        ...(validatedFarmalinkCuir ? { farmalinkCuir: validatedFarmalinkCuir } : {}),
        qrContent: buildCanonicalVerifyUrl(snapshot.pdfInput.existingCuir),
        signedPdfUrl: prescriptionPdfUrl(prescriptionId),
        issuedAt: snapshot.pdfInput.issuedAt,
        expiresAt: snapshot.pdfInput.expiresAt,
        vendorName: 'farmalink',
        vendorId: data.vendor_id,
        farmalinkDispatchStatus: 'farmalink_confirmed',
      },
    };
    if (data.artifact_path) return result;

    // Certificate lookup errors fail closed rather than silently downgrading.
    // Without a personal PAdES certificate, AR recovery still verifies the visual
    // signature and stamp hashes. The recovery route requires its own MFA grant.
    const requireExternalAc = getRuntimeEnvValue('FARMALINK_REQUIRE_EXTERNAL_AC') !== 'false';
    const cert = await getActiveCertificate(db, snapshot.doctorId);
    const hasEligiblePades = Boolean(
      cert && hasEligibleProfessionalPadesCertificate(cert, Date.now(), requireExternalAc),
    );

    const assets = await loadDoctorVisualAssets({
      adminStorage: db.storage,
      userId: actorUserId,
      doctorId: snapshot.doctorId,
      signatureUrl: snapshot.pdfInput.prescriber.signatureImageUrl,
      stampUrl: snapshot.pdfInput.prescriber.stampImageUrl,
      requireSignature: true,
      requireStamp: true,
    });
    if (!snapshot.signatureSha256 || !snapshot.stampSha256
      || snapshot.signatureSha256 !== assets.signatureSha256 || snapshot.stampSha256 !== assets.stampSha256) {
      return { ok: false, error: 'farmalink_recovery_visual_mismatch' };
    }
    const artifacts = await generatePrescriptionPdf({
      ...snapshot.pdfInput,
      requireVisualSignatureAssets: true,
      signatureMethodLabel: hasEligiblePades ? 'FIRMA DIGITAL' : 'FIRMA ELECTRÓNICA ATRIBUTIVA',
      prescriber: {
        ...snapshot.pdfInput.prescriber,
        signatureBytes: assets.signatureBytes,
        stampBytes: assets.stampBytes,
      },
      externalPrescription: {
        provider: 'farmalink',
        number: data.vendor_id,
        ...(validatedFarmalinkCuir ? { cuir: validatedFarmalinkCuir } : {}),
        displayLabel: 'RECETA FARMALINK',
        legend: 'Número de receta para validación online en farmacia',
      },
    });
    if (
      artifacts.cuir !== snapshot.pdfInput.existingCuir ||
      !isCanonicalCuir(artifacts.cuir, { requiredPlatformId: RENAPDIS_PLATFORM_ID }) ||
      artifacts.qrContent !== buildCanonicalVerifyUrl(artifacts.cuir)
    ) {
      return { ok: false, error: 'farmalink_recovery_failed' };
    }

    let bytes: Uint8Array = artifacts.pdfBuffer;
    let method: 'ac_external' | 'electronic_simple' | 'electronic_verified' = 'electronic_verified';
    let signatureMetadata: Record<string, unknown> = {
      certificate_policy: 'electronic_attributable_refeps_sss',
      cert_fingerprint: null,
      refeps_id: snapshot.pdfInput.prescriber.refeps ?? null,
      emission_mode: 'farmalink_provider_live',
      farmalink_dispatch_status: 'farmalink_confirmed',
      ...(validatedFarmalinkCuir ? { farmalink_cuir: validatedFarmalinkCuir } : {}),
    };

    if (hasEligiblePades && cert) {
      const { p12Buffer, password } = await loadSigningCredentials(db, snapshot.doctorId, cert.certFingerprint);
      const { signPdfWithP12 } = await import('./pdf-signer.service');
      const signed = await signPdfWithP12({
        pdfBuffer: artifacts.pdfBuffer,
        p12Buffer,
        password,
        signerName: snapshot.pdfInput.prescriber.name,
        reason: `Receta ${artifacts.cuir}`,
        location: snapshot.pdfInput.prescriber.licenseJurisdiction ?? 'Argentina',
      });
      if (!signed.signedPdfBuffer?.byteLength) return { ok: false, error: 'farmalink_recovery_failed' };
      bytes = signed.signedPdfBuffer;
      method = cert.signatureMethod === 'ac_external' ? 'ac_external' : 'electronic_simple';
      signatureMetadata = {
        certificate_policy: requireExternalAc
          ? 'external_ac_required'
          : 'external_ac_not_required_by_governance',
        cert_fingerprint: cert.certFingerprint,
        refeps_id: snapshot.pdfInput.prescriber.refeps ?? null,
        emission_mode: 'farmalink_provider_live',
        farmalink_dispatch_status: 'farmalink_confirmed',
        ...(validatedFarmalinkCuir ? { farmalink_cuir: validatedFarmalinkCuir } : {}),
      };
    }

    const committed = await finalizePrescriptionPdf(db, bytes, {
      id: prescriptionId,
      actor: actorUserId,
      doctorId: snapshot.doctorId,
      patientId: String(snapshot.dispensationOrder.patient_id),
      license: snapshot.pdfInput.prescriber.license,
      country: 'AR',
      clinicalData: snapshot.clinicalData,
      cuir: artifacts.cuir,
      registrationId: snapshot.registrationId ?? null,
      issuedAt: snapshot.pdfInput.issuedAt,
      expiresAt: snapshot.pdfInput.expiresAt,
      vendorName: 'farmalink',
      vendorId: data.vendor_id,
      attemptId: data.attempt_id,
      operation: 'recovery',
      signatureMethod: method,
      assets,
      signatureMetadata,
      order: snapshot.dispensationOrder,
    });
    if (committed === 'pdf_upload_failed') return { ok: false, error: committed };
    if (committed !== 'committed') return { ok: false, error: 'farmalink_artifact_commit_failed' };
    return {
      ok: true,
      data: {
        ...result.data,
        signatureMethod: method,
      },
    };
  } catch (error) {
    if (extractFarmalinkCuirInvalidReason(error)) {
      return { ok: false, error: 'farmalink_cuir_format_invalid' };
    }
    return { ok: false, error: 'farmalink_recovery_failed' };
  }
}
