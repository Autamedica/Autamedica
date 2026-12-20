/**
 * GET /api/verify/:cuir
 * Public endpoint — verifies a prescription by CUIR.
 * No authentication required (pharmacies and patients scan the QR).
 */
import type { APIRoute } from 'astro';
import { logger } from '@autamedica/shared';
import { createAstroAdminClient } from '@/lib/supabase';
import { jsonOk, internalError } from '@/lib/api-helpers';
import { PDF_COLUMNS, verifyPrescriptionPdf } from '@/lib/prescriptions/prescription-integrity';
import { certificateSha256 } from '@/lib/doctors/services/certificate-electronic-assets';
import {
  hasTrustedCertificateSignatureEvidence,
  isMedicalCertificatePubliclyVerifiable,
} from '@/lib/doctors/services/medical-certificate-verification';

async function recordCertificateVerificationEvent(
  admin: ReturnType<typeof createAstroAdminClient>,
  input: {
    certificateId?: string | null;
    reference: string;
    outcome: 'valid' | 'revoked' | 'superseded' | 'invalid';
    statusReturned: string | null;
  },
): Promise<void> {
  try {
    const referenceSha256 = await certificateSha256(new TextEncoder().encode(input.reference.toUpperCase()));
    const db = admin as unknown as {
      from: (table: string) => {
        insert?: (payload: Record<string, unknown>) => Promise<{ error?: unknown }>;
      };
    };
    const tbl = db.from('medical_certificate_verification_events');
    if (typeof tbl?.insert !== 'function') return;
    await tbl.insert({
      certificate_id: input.certificateId ?? null,
      reference_sha256: referenceSha256,
      outcome: input.outcome,
      status_returned: input.statusReturned,
      source: 'public_api',
    });
  } catch {
    // Best-effort audit: never break public verification before migration is applied.
  }
}

function resolveDoctorDisplayLicense(doctor: {
  license_number?: string | null;
  specialty?: string | null;
  license_type?: string | null;
  uf_brazil?: string | null;
}): string {
  let licPrefix = 'Matrícula';
  if (doctor.license_type === 'CRM' || doctor.uf_brazil) {
    licPrefix = `CRM/${doctor.uf_brazil ?? 'BR'}`;
  } else if (doctor.license_type === 'MSP') {
    licPrefix = 'MSP (Uruguay)';
  } else if (doctor.license_type === 'MN') {
    licPrefix = 'MN';
  } else if (doctor.license_type === 'MP') {
    licPrefix = 'MP';
  }
  let label = `${licPrefix}: ${doctor.license_number ?? 'N/D'}`;
  if (doctor.specialty) label += ` | ${doctor.specialty}`;
  return label;
}

// Missing, inactive, historical, incomplete and altered prescriptions share a
// single negative response. No patient/doctor lookup, URL or digest is public.
function unverified(): Response {
  return jsonOk({ valid: false, prescription: null, certificate: null, medicalOrder: null });
}

export const GET: APIRoute = async ({ params, locals }) => {
  const cuir = params.cuir;
  if (!cuir || cuir.length > 128) return unverified();

  try {
    const admin = createAstroAdminClient(locals.runtime?.env);

    const { data: rx, error } = await admin
      .from('prescriptions')
      .select(PDF_COLUMNS)
      .eq('cuir', cuir)
      .maybeSingle();

    if (error) return unverified();
    const prescriptionCode = /^[0-9]{41}$/.test(cuir) || /^BR-AUTA-[A-Z0-9]+-[A-F0-9]{8}$/.test(cuir);
    if (!rx && prescriptionCode) return unverified();

    if (!rx) {
      const { data: cert, error: certError } = await admin
        .from('medical_certificates')
        .select('*')
        .eq('cuir', cuir)
        .maybeSingle();

      if (certError) {
        logger.error('[verify] Certificate query error', certError);
        return internalError();
      }

      if (!cert) {
        const { data: order, error: orderError } = await admin
          .from('medical_orders')
          .select('id,doctor_id,status,study_type,practices,cuir,signed_pdf_url,pdf_storage_path,pdf_sha256,signature_method,signature_verified_at,updated_at,created_at')
          .eq('cuir', cuir)
          .maybeSingle();

        if (orderError) {
          logger.error('[verify] Medical order query error', orderError);
          return internalError();
        }
        if (!order) {
          return unverified();
        }

        const orderRecord = order as typeof order & {
          pdf_storage_path?: string | null;
          pdf_sha256?: string | null;
          signature_method?: string | null;
          signature_verified_at?: string | null;
        };
        if (order.status !== 'signed' || !order.cuir || (!order.signed_pdf_url && !orderRecord.pdf_storage_path)) {
          return jsonOk({
            valid: false,
            reason: 'medical_order_not_verified',
            documentType: 'medical_order',
            prescription: null,
            certificate: null,
            medicalOrder: null,
          });
        }

        if (!orderRecord.pdf_storage_path || !orderRecord.pdf_sha256 || !/^[0-9a-f]{64}$/.test(orderRecord.pdf_sha256)) {
          return jsonOk({
            valid: false,
            reason: 'medical_order_integrity_evidence_missing',
            documentType: 'medical_order',
            prescription: null,
            certificate: null,
            medicalOrder: null,
          });
        }

        const { data: orderPdf, error: downloadError } = await admin.storage
          .from('medical-documents')
          .download(orderRecord.pdf_storage_path);
        if (downloadError || !orderPdf) {
          return jsonOk({
            valid: false,
            reason: 'medical_order_pdf_missing',
            documentType: 'medical_order',
            prescription: null,
            certificate: null,
            medicalOrder: null,
          });
        }
        const actualHash = await certificateSha256(new Uint8Array(await orderPdf.arrayBuffer()));
        if (actualHash !== orderRecord.pdf_sha256) {
          return jsonOk({
            valid: false,
            reason: 'medical_order_pdf_integrity_mismatch',
            documentType: 'medical_order',
            prescription: null,
            certificate: null,
            medicalOrder: null,
          });
        }

        let orderDoctorName = 'Médico';
        let orderDoctorLicense = '';
        const { data: orderDoctor } = await admin
          .from('doctors')
          .select('user_id, license_number, specialty, license_type, uf_brazil')
          .eq('id', order.doctor_id)
          .maybeSingle();
        if (orderDoctor) {
          orderDoctorLicense = resolveDoctorDisplayLicense(orderDoctor);
          const { data: dProfile } = await admin
            .from('profiles')
            .select('first_name, last_name')
            .eq('user_id', orderDoctor.user_id)
            .maybeSingle();
          if (dProfile) {
            orderDoctorName = `Dr. ${dProfile.first_name ?? ''} ${dProfile.last_name ?? ''}`.trim();
          }
        }

        return jsonOk({
          valid: true,
          documentType: 'medical_order',
          verificationScope: 'AutaMedica issuer audit and stored PDF integrity',
          prescription: null,
          certificate: null,
          medicalOrder: {
            cuir: order.cuir,
            status: order.status,
            studyType: order.study_type,
            practicesCount: Array.isArray(order.practices) ? order.practices.length : 0,
            prescriberName: orderDoctorName,
            prescriberLicense: orderDoctorLicense,
            patientName: 'Datos reservados',
            issuedAt: orderRecord.signature_verified_at ?? order.updated_at ?? order.created_at,
            signatureMethod: orderRecord.signature_method ?? 'electronic_verified',
            signatureLabel: orderRecord.signature_method === 'ac_external'
              ? 'PAdES registrada; integridad del PDF confirmada'
              : 'Orden médica firmada electrónicamente; integridad verificada',
            pdfUrl: null,
            qrContent: order.cuir,
          },
        });
      }

      // Anti-enumeration: unsigned drafts and missing records return the exact same response.
      const certRecord = cert as typeof cert & {
        revoked_at?: string | null;
        rest_hours?: number | null;
        timezone?: string | null;
        signature_method?: string | null;
        signature_hash?: string | null;
        signature_verified_at?: string | null;
      };

      const isRevokedIssuedCert =
        (certRecord.status === 'cancelled' || certRecord.status === 'superseded' || Boolean(certRecord.revoked_at)) &&
        hasTrustedCertificateSignatureEvidence(certRecord as unknown as Parameters<typeof hasTrustedCertificateSignatureEvidence>[0]);

      if (isRevokedIssuedCert) {
        const publicRevokedStatus = certRecord.status === 'superseded' ? 'superseded' : 'cancelled';
        await recordCertificateVerificationEvent(admin, {
          certificateId: cert.id,
          reference: cuir,
          outcome: publicRevokedStatus === 'superseded' ? 'superseded' : 'revoked',
          statusReturned: publicRevokedStatus,
        });
        const response = jsonOk({
          valid: false,
          reason: publicRevokedStatus === 'superseded' ? 'certificate_superseded' : 'certificate_revoked',
          documentType: 'certificate',
          prescription: null,
          medicalOrder: null,
          certificate: {
            cuir: cert.cuir,
            status: publicRevokedStatus,
            countryCode: (cert as { country_code?: string })?.country_code ?? 'AR',
            certificateType: cert.certificate_type,
            verificationStatus: publicRevokedStatus,
            revokedAt: certRecord.revoked_at ?? null,
            issuedAt: certRecord.signature_verified_at ?? cert.created_at,
            patientName: 'Datos reservados',
            pdfUrl: null,
          },
        });
        response.headers.set('Cache-Control', 'no-store, max-age=0');
        return response;
      }

      // Fail closed: a database row, draft, locally generated code or unsigned PDF
      // must never be presented as a publicly verified medical certificate.
      if (!isMedicalCertificatePubliclyVerifiable(certRecord as unknown as Parameters<typeof isMedicalCertificatePubliclyVerifiable>[0])) {
        await recordCertificateVerificationEvent(admin, {
          certificateId: cert.id,
          reference: cuir,
          outcome: 'invalid',
          statusReturned: null,
        });
        return unverified();
      }

      let prescriberName = 'Médico';
      let prescriberLicense = '';
      const { data: doctor } = await admin
        .from('doctors')
        .select('user_id, license_number, specialty, license_type, uf_brazil')
        .eq('id', cert.doctor_id)
        .maybeSingle();

      if (doctor) {
        let licPrefix = 'Matrícula';
        if (doctor.license_type === 'CRM' || doctor.uf_brazil) {
          licPrefix = `CRM-${doctor.uf_brazil ?? 'BR'}`;
        } else if (doctor.license_type === 'MSP') {
          licPrefix = 'MSP (Uruguay)';
        } else if (doctor.license_type === 'MN') {
          licPrefix = 'MN';
        } else if (doctor.license_type === 'MP') {
          licPrefix = 'MP';
        }

        prescriberLicense = `${licPrefix}: ${doctor.license_number ?? 'N/D'}`;
        if (doctor.specialty) prescriberLicense += ` | ${doctor.specialty}`;
        const { data: dProfile } = await admin
          .from('profiles')
          .select('first_name, last_name')
          .eq('user_id', doctor.user_id)
          .maybeSingle();
        if (dProfile) prescriberName = `Dr. ${dProfile.first_name ?? ''} ${dProfile.last_name ?? ''}`.trim();
      }

      if (certRecord.signature_method === 'electronic_verified') {
        const { data: issuance, error: issuanceError } = await (admin as unknown as import('@supabase/supabase-js').SupabaseClient)
          .from('medical_certificate_electronic_issuances').select('doctor_identity,pdf_hash')
          .eq('certificate_id', cert.id).maybeSingle();
        if (issuanceError || issuance?.pdf_hash !== certRecord.signature_hash) {
          await recordCertificateVerificationEvent(admin, {
            certificateId: cert.id,
            reference: cuir,
            outcome: 'invalid',
            statusReturned: null,
          });
          return unverified();
        }
        const identity = issuance.doctor_identity as { name: string; license: string; license_type: string };
        prescriberName = identity.name;
        prescriberLicense = `${identity.license_type}: ${identity.license}`;
      }

      await recordCertificateVerificationEvent(admin, {
        certificateId: cert.id,
        reference: cuir,
        outcome: 'valid',
        statusReturned: 'signed',
      });

      const response = jsonOk({
        valid: true,
        documentType: 'certificate',
        certificate: {
          cuir: cert.cuir,
          status: cert.status,
          countryCode: (cert as { country_code?: string })?.country_code ?? 'AR',
          certificateType: cert.certificate_type,
          daysOfRest: Number(cert.days_of_rest ?? 0),
          restHours: Number(certRecord.rest_hours ?? 0),
          startDate: typeof cert.start_date === 'string' ? cert.start_date : null,
          endDate: typeof cert.end_date === 'string' ? cert.end_date : null,
          timezone: typeof certRecord.timezone === 'string' ? certRecord.timezone : null,
          verificationStatus: 'valid',
          prescriberName,
          prescriberLicense,
          patientName: 'Datos reservados',
          issuedAt: certRecord.signature_verified_at ?? cert.created_at,
          signatureMethod: certRecord.signature_method,
          signatureLabel: certRecord.signature_method === 'electronic_verified'
            ? 'Firma electrónica confirmada por el profesional' : 'Firma digital certificada',
          pdfUrl: null,
          qrContent: cert.qr_code_content,
        },
        prescription: null,
      });
      response.headers.set('Cache-Control', 'no-store, max-age=0');
      return response;
    }

    if (rx.cuir !== cuir || (rx.country_code === 'AR'
      ? !/^[0-9]{41}$/.test(cuir)
      : !/^BR-AUTA-[A-Z0-9]+-[A-F0-9]{8}$/.test(cuir))) return unverified();

    const integrity = await verifyPrescriptionPdf(admin, rx).catch(() => null);
    if (integrity?.state !== 'verified') return unverified();
    return jsonOk({
      valid: true,
      documentType: 'prescription',
      prescription: { integrity: 'verified', countryCode: rx.country_code },
    });
  } catch (err) {
    logger.error('[verify] Error', err);
    return internalError();
  }
};
