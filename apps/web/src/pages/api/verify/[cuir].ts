/**
 * GET /api/verify/:cuir
 * Public endpoint — verifies a prescription by CUIR.
 * No authentication required (pharmacies and patients scan the QR).
 */
import type { APIRoute } from 'astro';
import { logger } from '@autamedica/shared';
import { createAstroAdminClient } from '@/lib/supabase';
import { jsonOk, internalError } from '@/lib/api-helpers';
import { certificateSha256 } from '@/lib/doctors/services/certificate-electronic-assets';
import { isMedicalCertificatePubliclyVerifiable } from '@/lib/doctors/services/medical-certificate-verification';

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

export const GET: APIRoute = async ({ params, locals }) => {
  const cuir = params.cuir;
  if (!cuir) return jsonOk({ valid: false, prescription: null });

  try {
    const admin = createAstroAdminClient(locals.runtime?.env);

    const { data: rx, error } = await admin
      .from('prescriptions')
      .select('id')
      .eq('cuir', cuir)
      .maybeSingle();

    if (error) {
      logger.error('[verify] Query error', error);
      return internalError();
    }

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
          return jsonOk({ valid: false, prescription: null, certificate: null, medicalOrder: null });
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

      // Fail closed: a database row, locally generated code or unsigned PDF
      // must never be presented as a publicly verified medical certificate.
      if (!isMedicalCertificatePubliclyVerifiable(cert as unknown as Parameters<typeof isMedicalCertificatePubliclyVerifiable>[0])) {
        return jsonOk({
          valid: false,
          reason: 'certificate_not_verified',
          documentType: 'certificate',
          prescription: null,
          certificate: null,
        });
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

      if ((cert as { signature_method?: string }).signature_method === 'electronic_verified') {
        const { data: issuance, error: issuanceError } = await (admin as unknown as import('@supabase/supabase-js').SupabaseClient)
          .from('medical_certificate_electronic_issuances').select('doctor_identity,pdf_hash')
          .eq('certificate_id', cert.id).maybeSingle();
        if (issuanceError || issuance?.pdf_hash !== (cert as { signature_hash?: string }).signature_hash) {
          return jsonOk({ valid: false, reason: 'certificate_not_verified', certificate: null, prescription: null });
        }
        const identity = issuance.doctor_identity as { name: string; license: string; license_type: string };
        prescriberName = identity.name;
        prescriberLicense = `${identity.license_type}: ${identity.license}`;
      }

      return jsonOk({
        valid: true,
        documentType: 'certificate',
        certificate: {
          cuir: cert.cuir,
          status: cert.status,
          countryCode: (cert as { country_code?: string })?.country_code ?? 'AR',
          certificateType: cert.certificate_type,
          daysOfRest: Number(cert.days_of_rest ?? 0),
          startDate: typeof cert.start_date === 'string' ? cert.start_date : null,
          endDate: typeof cert.end_date === 'string' ? cert.end_date : null,
          verificationStatus: cert.status === 'signed' ? 'valid' : 'revoked',
          prescriberName,
          prescriberLicense,
          patientName: 'Datos reservados',
          issuedAt: (cert as { signature_verified_at?: string }).signature_verified_at ?? cert.created_at,
          signatureMethod: (cert as { signature_method?: string }).signature_method,
          signatureLabel: (cert as { signature_method?: string }).signature_method === 'electronic_verified'
            ? 'Firma electrónica confirmada por el profesional' : 'Firma digital certificada',
          pdfUrl: null,
          qrContent: cert.qr_code_content,
        },
        prescription: null,
      });
    }

    const { data: prescription, error: prescriptionError } = await admin
      .from('prescriptions')
      .select('id,doctor_id,patient_id,status,country_code,cuir,signed_pdf_url,signature_method,vendor_name,vendor_id,is_controlled_substance,created_at')
      // Verify the complete signed row resolved by the incoming CUIR.
      .eq('id', rx.id)
      .maybeSingle();
    if (prescriptionError) return internalError();

    // The CUIR row can disappear between the lookup and signature-evidence read.
    const isArgentineGovernancePades =
      prescription?.country_code === 'AR' && prescription?.signature_method === 'electronic_simple';
    const isArgentineElectronicVerified =
      prescription?.country_code === 'AR' && prescription?.signature_method === 'electronic_verified';
    const signatureMethodAllowed =
      prescription?.signature_method === 'ac_external' ||
      isArgentineGovernancePades ||
      isArgentineElectronicVerified;
    if ((prescription?.status !== 'active' && prescription?.status !== 'sent') ||
        (!prescription?.signed_pdf_url && !prescription?.cuir) ||
        !signatureMethodAllowed || prescription?.cuir !== cuir) {
      return jsonOk({
        valid: false, reason: 'prescription_signature_unverified',
        documentType: 'prescription', prescription: null, certificate: null,
      });
    }
    if (prescription.country_code === 'BR' && prescription.is_controlled_substance) {
      return jsonOk({
        valid: false, reason: 'brazil_special_prescription_provider_required',
        documentType: 'prescription', prescription: null, certificate: null,
      });
    }

    const { data: signatureEvent, error: signatureError } = await admin
      .from('prescription_audit_events')
      .select('signature_hash,metadata,timestamp')
      .eq('prescription_id', prescription.id)
      .in('event_type', ['ACT_DIGITAL_SIGNATURE', 'ACT_ELECTRONIC_SIGNATURE'])
      .order('timestamp', { ascending: false })
      .limit(1)
      .maybeSingle();
    const { data: issueEvent, error: issueError } = await admin
      .from('prescription_audit_events')
      .select('metadata,signature_hash')
      .eq('prescription_id', prescription.id)
      .eq('event_type', 'issued')
      .order('timestamp', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (signatureError || issueError || !signatureEvent?.signature_hash || !issueEvent) {
      return jsonOk({
        valid: false, reason: 'prescription_signature_evidence_missing',
        documentType: 'prescription', prescription: null, certificate: null,
      });
    }
    const signatureMetadata = signatureEvent.metadata as Record<string, unknown> | null;
    const issueMetadata = issueEvent.metadata as Record<string, unknown> | null;
    const pdfPath = String(issueMetadata?.pdfPath ?? '');
    const signatureEvidenceMethodOk =
      signatureMetadata?.method === 'PAdES_AC_EXTERNAL'
      || (isArgentineGovernancePades && signatureMetadata?.method === 'PAdES_GOVERNANCE_POLICY')
      || (isArgentineElectronicVerified && signatureMetadata?.method === 'ELECTRONIC_ATTRIBUTABLE');
    if (!pdfPath.startsWith(`prescriptions/${cuir}/`) || !pdfPath.endsWith('.pdf') ||
        !signatureEvidenceMethodOk ||
        signatureMetadata?.document_hash !== signatureEvent.signature_hash ||
        issueMetadata?.signature_hash !== signatureEvent.signature_hash) {
      return jsonOk({
        valid: false, reason: 'prescription_signature_evidence_invalid',
        documentType: 'prescription', prescription: null, certificate: null,
      });
    }
    const { data: signedPdf, error: downloadError } = await admin.storage
      .from('medical-documents').download(pdfPath);
    if (downloadError || !signedPdf) {
      return jsonOk({
        valid: false, reason: 'prescription_pdf_missing',
        documentType: 'prescription', prescription: null, certificate: null,
      });
    }
    const digest = await crypto.subtle.digest('SHA-256', await signedPdf.arrayBuffer());
    const actualHash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    if (actualHash !== signatureEvent.signature_hash) {
      return jsonOk({
        valid: false, reason: 'prescription_pdf_integrity_mismatch',
        documentType: 'prescription', prescription: null, certificate: null,
      });
    }

    let prescriberName = 'Médico';
    let prescriberLicense = '';
    const { data: doctor } = await admin.from('doctors')
      .select('user_id,license_number,specialty,license_type,uf_brazil')
      .eq('id', prescription.doctor_id).maybeSingle();
    if (doctor) {
      const prefix = doctor.license_type === 'CRM' || doctor.uf_brazil
        ? `CRM/${doctor.uf_brazil ?? 'BR'}`
        : doctor.license_type === 'MP' ? 'MP' : 'MN';
      prescriberLicense = `${prefix}: ${doctor.license_number ?? 'N/D'}`;
      if (doctor.specialty) prescriberLicense += ` | ${doctor.specialty}`;
      const { data: doctorProfile } = await admin.from('profiles')
        .select('first_name,last_name').eq('user_id', doctor.user_id).maybeSingle();
      if (doctorProfile) prescriberName = `Dr. ${doctorProfile.first_name ?? ''} ${doctorProfile.last_name ?? ''}`.trim();
    }

    return jsonOk({
      valid: true,
      documentType: 'prescription',
      verificationScope: 'AutaMedica issuer audit and stored PDF integrity',
      signatureVerified: false,
      prescription: {
        cuir: prescription.cuir,
        status: prescription.status,
        countryCode: prescription.country_code,
        prescriberName,
        prescriberLicense,
        patientName: 'Datos reservados',
        issuedAt: signatureEvent.timestamp,
        signatureMethod: prescription.signature_method,
        signatureLabel: prescription.signature_method === 'ac_external'
          ? 'PAdES registrada; integridad del PDF confirmada'
          : prescription.signature_method === 'electronic_verified'
            ? 'Firma electrónica atributiva AR (ReNaPDiS); integridad del PDF confirmada'
            : 'Receta electrónica AR; integridad del PDF confirmada',
        pdfUrl: null,
        qrContent: prescription.cuir,
      },
      certificate: null,
    });
  } catch (err) {
    logger.error('[verify] Error', err);
    return internalError();
  }
};
