import { requireSecondFactor, issuerClient } from '../_shared/mfa.ts';
import { withEdgeSentry } from '../_shared/sentry.ts';
import { getCorsHeaders, jsonResponse, requireAuth } from '../_shared/auth-helpers.ts';
import {
  generateMedicalOrderPdfBytes,
  type MedicalOrderPractice,
} from '../_shared/pdf-helpers.ts';

const VALID_STUDY_TYPES = new Set(['laboratory', 'imaging', 'cardiology', 'other']);
const DOCTOR_ROLES = new Set(['doctor', 'admin', 'platform_admin', 'organization_admin']);

function generateOrderCuir(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const randomBytes = new Uint8Array(8);
  crypto.getRandomValues(randomBytes);
  let randomPart = '';
  for (let i = 0; i < 8; i++) {
    randomPart += chars[randomBytes[i] % chars.length];
  }
  return `O-${randomPart}`;
}

export async function handler(req: Request): Promise<Response> {
  const origin = req.headers.get('Origin');
  const corsHeaders = getCorsHeaders(origin);
  corsHeaders['Access-Control-Allow-Headers'] += ', x-issuance-proof';

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse(
      { error: 'Method not allowed', code: 'METHOD_NOT_ALLOWED' },
      405,
      corsHeaders,
    );
  }

  let rollbackDraft: (() => Promise<void>) | null = null;

  try {
    const { user, userClient, serviceClient } = await requireAuth(req, corsHeaders);

    // 1. Verify doctor profile and role
    const { data: profile, error: profileError } = await serviceClient
      .from('profiles')
      .select('first_name, last_name, role, active, matricula_nacional')
      .eq('user_id', user.id)
      .maybeSingle();

    if (profileError) {
      throw profileError;
    }

    if (!profile || !DOCTOR_ROLES.has(String(profile.role ?? '').toLowerCase()) || profile.active === false) {
      return jsonResponse(
        { error: 'User is not an authorized active doctor', code: 'FORBIDDEN_ROLE' },
        403,
        corsHeaders,
      );
    }

    // 2. Verify active doctor record
    const { data: doctor, error: doctorError } = await serviceClient
      .from('doctors')
      .select('id, user_id, active, care_country, license_type, license_number, uf_brazil, license_jurisdiction, enrollment_jurisdiction, refeps_id, specialty')
      .eq('user_id', user.id)
      .maybeSingle();

    if (doctorError) {
      throw doctorError;
    }

    if (!doctor || !doctor.active) {
      return jsonResponse(
        { error: 'Active doctor record required', code: 'DOCTOR_INACTIVE' },
        403,
        corsHeaders,
      );
    }

    const permission = await serviceClient.rpc('can_issue_doctor_document', {
      p_kind: 'medical_order', p_doctor_id: doctor.id,
    });
    if (permission.error || permission.data !== true) {
      if (!permission.error && doctor.care_country === 'AR') {
        const blocked = await serviceClient.rpc('refeps_issue_blocked', { p_doctor_id: doctor.id });
        if (!blocked.error && blocked.data === true) {
          return jsonResponse({
            success: false, code: 'REFEPS_LICENSE_IRREGULAR',
            error: 'Tu matrícula no está habilitada en ReFePS. Regularizala y pedí una nueva verificación a administración.',
          }, 403, corsHeaders);
        }
      }
      return jsonResponse(
        { error: 'Doctor credentials required', code: 'DOCTOR_CREDENTIALS_REQUIRED' },
        403,
        corsHeaders,
      );
    }

    const raw = await req.text();
    const body = await Promise.resolve().then(() => JSON.parse(raw)).catch(() => null);
    if (!body || typeof body !== 'object') {
      return jsonResponse(
        { error: 'Invalid JSON payload', code: 'INVALID_JSON' },
        400,
        corsHeaders,
      );
    }

    let orderId = body.orderId ? String(body.orderId) : undefined;
    let patientId = body.patientId ? String(body.patientId) : undefined;
    let studyType = typeof body.studyType === 'string' ? body.studyType.toLowerCase() : undefined;
    let practices: MedicalOrderPractice[] = Array.isArray(body.practices) ? body.practices : [];
    let diagnosis = typeof body.diagnosis === 'string' ? body.diagnosis.trim() : '';
    let notes = typeof body.notes === 'string' ? body.notes.trim() : '';

    // 3. Check existing draft or validate draft payload
    if (orderId) {
      const { data: existingOrder, error: orderFetchError } = await serviceClient
        .from('medical_orders')
        .select('*')
        .eq('id', orderId)
        .maybeSingle();

      if (orderFetchError || !existingOrder) {
        return jsonResponse(
          { error: 'Medical order draft not found', code: 'ORDER_NOT_FOUND' },
          404,
          corsHeaders,
        );
      }

      if (existingOrder.doctor_id !== doctor.id) {
        return jsonResponse(
          {
            error: 'Forbidden: Medical order does not belong to authenticated doctor',
            code: 'FORBIDDEN_ORDER',
          },
          403,
          corsHeaders,
        );
      }

      if (existingOrder.status !== 'draft') {
        return jsonResponse(
          {
            error: `Only draft medical orders can be issued (current status: '${existingOrder.status}')`,
            code: 'INVALID_STATUS',
          },
          409,
          corsHeaders,
        );
      }

      patientId = patientId || existingOrder.patient_id;
      studyType = studyType || existingOrder.study_type;

      if (practices.length === 0 && Array.isArray(existingOrder.practices)) {
        practices = existingOrder.practices as MedicalOrderPractice[];
      }
      if (!diagnosis && typeof existingOrder.diagnosis === 'string') {
        diagnosis = existingOrder.diagnosis;
      }
      if (!notes && typeof existingOrder.notes === 'string') {
        notes = existingOrder.notes;
      }
    }

    if (!patientId) {
      return jsonResponse(
        { error: 'patientId is required', code: 'PATIENT_ID_REQUIRED' },
        400,
        corsHeaders,
      );
    }

    if (!studyType || !VALID_STUDY_TYPES.has(studyType)) {
      return jsonResponse(
        {
          error: `studyType must be one of: ${Array.from(VALID_STUDY_TYPES).join(', ')}`,
          code: 'INVALID_STUDY_TYPE',
        },
        400,
        corsHeaders,
      );
    }

    if (!practices || practices.length === 0) {
      return jsonResponse(
        { error: 'practices array must contain at least one requested study', code: 'PRACTICES_REQUIRED' },
        400,
        corsHeaders,
      );
    }

    // Verify doctor-patient clinical relationship before creating/issuing
    const [teamAccess, apptAccess, doctorPatientAccess, privateIdentityAccess, dispatchAccess] = await Promise.all([
      serviceClient
        .from('patient_care_team')
        .select('id')
        .eq('doctor_id', doctor.id)
        .eq('patient_id', patientId)
        .eq('active', true)
        .limit(1)
        .maybeSingle(),
      serviceClient
        .from('appointments')
        .select('id')
        .eq('doctor_id', doctor.id)
        .eq('patient_id', patientId)
        .is('deleted_at', null)
        .limit(1)
        .maybeSingle(),
      serviceClient
        .from('doctor_patient')
        .select('patient_id')
        .eq('doctor_id', doctor.id)
        .eq('patient_id', patientId)
        .limit(1)
        .maybeSingle(),
      serviceClient
        .from('patient_private_identities')
        .select('id')
        .eq('doctor_id', doctor.id)
        .eq('patient_id', patientId)
        .limit(1)
        .maybeSingle(),
      serviceClient
        .from('pharmacy_dispatch_requests')
        .select('id')
        .eq('assigned_doctor_id', doctor.id)
        .eq('patient_id', patientId)
        .limit(1)
        .maybeSingle(),
    ]);

    if (
      !teamAccess.data &&
      !apptAccess.data &&
      !doctorPatientAccess.data &&
      !privateIdentityAccess.data &&
      !dispatchAccess.data
    ) {
      return jsonResponse(
        { error: 'Doctor does not have access to this patient', code: 'FORBIDDEN_PATIENT_ACCESS' },
        403,
        corsHeaders,
      );
    }

    // 4. Query patient and validate clinical jurisdiction BEFORE inserting a draft
    const { data: patient, error: patientError } = await serviceClient
      .from('patients')
      .select('id, user_id, care_country, dni, cpf, cuil, address, insurance_info')
      .eq('id', patientId)
      .maybeSingle();

    if (patientError) {
      throw patientError;
    }

    if (!patient) {
      return jsonResponse(
        { error: 'Patient not found', code: 'PATIENT_NOT_FOUND' },
        404,
        corsHeaders,
      );
    }

    const countryCode: 'AR' | 'BR' | null = doctor.care_country === 'BR' || (doctor.license_type === 'CRM' && /^[A-Z]{2}$/.test(String(doctor.uf_brazil ?? '')))
      ? 'BR'
      : doctor.care_country === 'AR' || ['MN', 'MP'].includes(String(doctor.license_type ?? ''))
        ? 'AR'
        : null;

    if (!countryCode || !patient.care_country || patient.care_country !== countryCode) {
      return jsonResponse(
        {
          error: 'Patient clinical country is unset or does not match doctor jurisdiction',
          code: 'PATIENT_COUNTRY_MISMATCH',
        },
        409,
        corsHeaders,
      );
    }

    const documentId = orderId ?? crypto.randomUUID();
    const grant = await requireSecondFactor(req, userClient, serviceClient, user.id,
      corsHeaders, 'edge_order', raw, documentId, countryCode);
    if (grant instanceof Response) return grant;

    // 5. Insert draft order if orderId wasn't provided
    if (!orderId) {
      const { data: insertedOrder, error: insertError } = await serviceClient
        .from('medical_orders')
        .insert({
          id: documentId,
          doctor_id: doctor.id,
          patient_id: patientId,
          status: 'draft',
          study_type: studyType,
          practices,
          diagnosis,
          notes,
        })
        .select('id, created_at')
        .single();

      if (insertError || !insertedOrder) {
        throw new Error(`Failed to insert medical order: ${insertError?.message || 'unknown error'}`);
      }

      orderId = insertedOrder.id;
      rollbackDraft = async () => {
        await serviceClient
          .from('medical_orders')
          .delete()
          .eq('id', insertedOrder.id)
          .eq('status', 'draft');
      };
    }

    let patientName = 'Paciente';
    let patientDni = patient?.dni || patient?.cpf;
    let patientCuil = patient?.cuil;
    let patientAddress = patient?.address;
    let insurancePlan: string | undefined;

    if (patient?.insurance_info && typeof patient.insurance_info === 'object') {
      const ins = patient.insurance_info as Record<string, unknown>;
      insurancePlan = (ins.provider || ins.plan || ins.name) as string | undefined;
    }

    if (patient?.user_id) {
      const { data: patProfile } = await serviceClient
        .from('profiles')
        .select('first_name, last_name')
        .eq('user_id', patient.user_id)
        .maybeSingle();

      if (patProfile) {
        patientName = `${patProfile.first_name || ''} ${patProfile.last_name || ''}`.trim() || 'Paciente';
      }
    }
    if (patient?.id && (patientName === 'Paciente' || !patientDni)) {
      const { data: privateIdentity } = await serviceClient
        .from('patient_private_identities')
        .select('full_name, document_number')
        .eq('patient_id', patient.id)
        .eq('doctor_id', doctor.id)
        .maybeSingle();

      if (privateIdentity) {
        if (patientName === 'Paciente') {
          patientName = String(privateIdentity.full_name || '').trim() || 'Paciente';
        }
        patientDni = patientDni || privateIdentity.document_number;
      }
    }

    // 6. Generate CUIR and QR code
    const cuir = generateOrderCuir();
    const qrCodeContent = `https://www.autamedica.com/verify/${encodeURIComponent(cuir)}`;

    // 7. Render official PDF
    const doctorName = `Dr/Dra. ${profile.first_name || ''} ${profile.last_name || ''}`.trim() || (countryCode === 'BR' ? 'Médico(a)' : 'Médico');
    const doctorLicense = doctor.license_number || profile.matricula_nacional || 'S/N';
    const doctorJurisdiction = countryCode === 'BR'
      ? (doctor.uf_brazil || doctor.license_jurisdiction || doctor.enrollment_jurisdiction || 'BR')
      : (doctor.license_jurisdiction || doctor.enrollment_jurisdiction || 'Nacional');
    const rawRefeps = typeof doctor.refeps_id === 'string' ? doctor.refeps_id.trim() : '';
    const safeRefepsId =
      rawRefeps && !/^demo/i.test(rawRefeps) && !/(^|[-_\s/])demo($|[-_\s/0-9])/i.test(rawRefeps)
        ? rawRefeps
        : undefined;

    const pdfBytes = generateMedicalOrderPdfBytes({
      cuir,
      issuedAt: new Date().toISOString(),
      studyType,
      countryCode,
      doctor: {
        name: doctorName,
        licenseNumber: doctorLicense,
        licenseType: doctor.license_type || undefined,
        licenseJurisdiction: doctorJurisdiction,
        refepsId: safeRefepsId,
        specialty: doctor.specialty,
      },
      patient: {
        name: patientName,
        dni: patientDni,
        cuil: patientCuil,
        insurancePlan,
        address: typeof patientAddress === 'string' ? patientAddress : undefined,
      },
      practices,
      diagnosis,
      notes,
    });

    // 8. Compute SHA-256 integrity hash and upload to bucket medical-documents
    const digestBuffer = await crypto.subtle.digest('SHA-256', Uint8Array.from(pdfBytes).buffer);
    const pdfSha256 = Array.from(new Uint8Array(digestBuffer), (b) => b.toString(16).padStart(2, '0')).join('');
    const pdfPath = `medical-orders/${orderId}.pdf`;
    const { error: uploadError } = await serviceClient.storage
      .from('medical-documents')
      .upload(pdfPath, pdfBytes, {
        contentType: 'application/pdf',
        upsert: true,
      });

    if (uploadError) {
      throw new Error(`Failed to upload medical order PDF: ${uploadError.message}`);
    }

    // 9. Generate signed URL (1 year validity)
    const { data: urlData, error: urlError } = await serviceClient.storage
      .from('medical-documents')
      .createSignedUrl(pdfPath, 365 * 24 * 60 * 60);

    if (urlError || !urlData?.signedUrl) {
      throw new Error(`Failed to generate signed URL for medical order: ${urlError?.message || 'missing url'}`);
    }
    const signedPdfUrl = urlData.signedUrl;
    const nowIso = new Date().toISOString();

    // 10. Update medical_orders status to 'signed' with PDF hash and attributable signature metadata
    const { data: updatedOrder, error: updateError } = await issuerClient(grant)
      .from('medical_orders')
      .update({
        status: 'signed',
        cuir,
        qr_code_content: qrCodeContent,
        signed_pdf_url: signedPdfUrl,
        pdf_storage_path: pdfPath,
        pdf_sha256: pdfSha256,
        signature_method: 'electronic_verified',
        signature_verified_at: nowIso,
        study_type: studyType,
        practices,
        diagnosis,
        notes,
        updated_at: nowIso,
      })
      .eq('id', orderId)
      .eq('status', 'draft')
      .select('id, cuir, qr_code_content, signed_pdf_url, status, created_at')
      .single();

    if (updateError || !updatedOrder) {
      throw new Error(`Failed to update medical order: ${updateError?.message}`);
    }

    rollbackDraft = null;

    // 11. Return JSON response
    return jsonResponse(
      {
        success: true,
        data: {
          id: updatedOrder.id,
          cuir: updatedOrder.cuir,
          qr_code_content: updatedOrder.qr_code_content,
          signed_pdf_url: updatedOrder.signed_pdf_url,
          status: 'signed',
          created_at: updatedOrder.created_at,
        },
      },
      200,
      corsHeaders,
    );
  } catch (error) {
    if (error instanceof Response) {
      return error;
    }

    if (rollbackDraft) {
      try {
        await rollbackDraft();
      } catch {
        // Best-effort draft cleanup on issuance failure.
      }
    }

    console.error('[issue-medical-order] Unexpected error:', error);
    const message = error instanceof Error ? error.message : 'Internal server error';

    return jsonResponse(
      {
        error: message,
        code: 'INTERNAL_ERROR',
      },
      500,
      corsHeaders,
    );
  }
}

if (import.meta.main) {
  Deno.serve(withEdgeSentry('issue-medical-order', handler));
}
