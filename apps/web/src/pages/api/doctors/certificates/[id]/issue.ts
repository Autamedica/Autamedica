import { requireIssueGrant } from '@/lib/mfa/session';
import { canIssueDocument, documentDenialMessage, OFFICIAL_LICENSE_REQUIRED } from '@/lib/doctors/api/clinical-approval';
import type { APIRoute } from 'astro';
import type { SupabaseClient } from '@supabase/supabase-js';
import { withAuthRole, isAuthed } from '@/lib/api-auth';
import { badRequest, forbidden, notFound, conflict, jsonOk, internalError } from '@/lib/api-helpers';
import { createAstroAdminClient } from '@/lib/supabase';
import { loadElectronicCertificateSource, assertElectronicCertificateEligible,
  issueElectronicCertificate, ELECTRONIC_CONFIRMATION } from '@/lib/doctors/services/certificate-electronic-issuance.service';
import { logger } from '@autamedica/shared';
import { doctorHasPatientAccess } from '@/lib/doctors/lib/resolve-room';
import { isMedicalCertificatePubliclyVerifiable } from '@/lib/doctors/services/medical-certificate-verification';
import { captureSentryException } from '@/lib/observability/sentry';
import { recordClinicalFailureAudit } from '@/lib/observability/clinical-failure-audit';
import { createCorrelationId } from '@/lib/doctors/services/certificate-catalog';

const validId = (id?: string): id is string => Boolean(id && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id));

export const GET: APIRoute = async ({ request, params, locals }) => {
  if (!validId(params.id)) return badRequest('invalid_certificate_id');
  const auth = await withAuthRole(request, ['doctor'], locals);
  if (!isAuthed(auth)) return auth;
  try {
    const admin = createAstroAdminClient(locals.runtime?.env) as unknown as SupabaseClient;
    const source = await loadElectronicCertificateSource(admin, params.id, auth.user.id);
    if (!source) return notFound();
    if (!await doctorHasPatientAccess(admin, String(source.doctor.id), String(source.certificate.patient_id))) return forbidden();
    if (source.certificate.status === 'signed') {
      const { data: evidence, error } = await admin.from('medical_certificate_electronic_issuances')
        .select('pdf_hash').eq('certificate_id', params.id).maybeSingle();
      if (error || !evidence || evidence.pdf_hash !== source.certificate.signature_hash ||
          !isMedicalCertificatePubliclyVerifiable(source.certificate as unknown as Parameters<typeof isMedicalCertificatePubliclyVerifiable>[0])) {
        return conflict('certificate_signature_unverified');
      }
      return jsonOk({ status: 'signed', certificate: source.certificate });
    }
    if (!await canIssueDocument(auth, 'certificate')) return forbidden(await documentDenialMessage(auth, 'certificate'));
    try { assertElectronicCertificateEligible(source); }
    catch (error) { return forbidden(error instanceof Error ? error.message : 'certificate_not_eligible'); }
    const response = jsonOk({ status: 'draft', snapshotHash: source.snapshotHash,
      confirmation: ELECTRONIC_CONFIRMATION, signatureMethod: 'electronic_verified',
      certificate: source.certificate,
      patientName: [source.patientProfile.first_name, source.patientProfile.last_name].filter(Boolean).join(' '),
      jurisdiction: String(source.doctor.enrollment_jurisdiction || source.certificate.country_code || 'AR'),
      doctorLicense: `${String(source.doctor.license_type ?? 'MN')}: ${String(source.doctor.license_number ?? '')}`,
    });
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  } catch {
    const correlationId = createCorrelationId();
    logger.error('[certificate/electronic] review failed', { correlationId, certificateId: params.id });
    return internalError('certificate_review_failed', { correlationId });
  }
};

export const POST: APIRoute = async ({ request, params, locals }) => {
  if (!validId(params.id)) return badRequest('invalid_certificate_id');
  const auth = await withAuthRole(request, ['doctor'], locals);
  if (!isAuthed(auth)) return auth;
  // Native bearer requests have no Origin. Cookie requests must be same-origin.
  const origin = request.headers.get('origin');
  if ((origin && origin !== new URL(request.url).origin) ||
      (!origin && !/^Bearer\s+\S+$/i.test(request.headers.get('authorization') ?? ''))) {
    return forbidden('certificate_cross_origin_request');
  }
  if (!request.headers.get('content-type')?.startsWith('application/json')) return badRequest('json_required');
  let body: { confirmed?: unknown; snapshotHash?: unknown };
  try { body = await request.json(); } catch { return badRequest('invalid_json'); }
  if (body?.confirmed !== true || typeof body.snapshotHash !== 'string' ||
      !/^[a-f0-9]{64}$/.test(body.snapshotHash)) return badRequest('certificate_confirmation_required');
  let admin: ReturnType<typeof createAstroAdminClient> | null = null;
  try {
    if (!(await canIssueDocument(auth, 'certificate'))) return forbidden(await documentDenialMessage(auth, 'certificate'));
    const issueGrant = await requireIssueGrant(auth, request, locals?.runtime?.env, `certificate:${params.id}:${body.snapshotHash}`, params.id);
    if (issueGrant instanceof Response) return issueGrant;
    admin = createAstroAdminClient(locals.runtime?.env, issueGrant);
    const db = admin as unknown as SupabaseClient;
    const source = await loadElectronicCertificateSource(db, params.id, auth.user.id);
    if (!source) return notFound();
    if (!await doctorHasPatientAccess(db, String(source.doctor.id), String(source.certificate.patient_id))) return forbidden();
    if (source.certificate.status === 'signed') {
      if (!isMedicalCertificatePubliclyVerifiable(source.certificate as unknown as Parameters<typeof isMedicalCertificatePubliclyVerifiable>[0])) {
        return conflict('certificate_signature_unverified');
      }
      const { data: evidence, error } = await admin.from('medical_certificate_electronic_issuances')
        .select('snapshot_hash,pdf_hash').eq('certificate_id', params.id).maybeSingle();
      if (error || evidence?.snapshot_hash !== body.snapshotHash ||
          evidence.pdf_hash !== source.certificate.signature_hash) return conflict('certificate_already_issued');
      return jsonOk(source.certificate);
    }
    if (source.snapshotHash !== body.snapshotHash) return conflict('certificate_changed_review_again');
    try { assertElectronicCertificateEligible(source); }
    catch (error) { return forbidden(error instanceof Error ? error.message : 'certificate_not_eligible'); }
    const env = locals.runtime?.env as Record<string, unknown> | undefined;
    const storageOrigin = String(
      env?.PUBLIC_SUPABASE_URL || import.meta.env.PUBLIC_SUPABASE_URL || '',
    ).trim();
    const issued = await issueElectronicCertificate(db, source, auth.user.id, storageOrigin);
    return jsonOk(issued);
  } catch (error) {
    if (error instanceof Error && error.message === 'OFFICIAL_LICENSE_VERIFICATION_REQUIRED') {
      return forbidden(OFFICIAL_LICENSE_REQUIRED);
    }
    const errorCode = 'certificate_issue_failed';
    captureSentryException(error, {
      runtimeEnv: locals.runtime?.env,
      layer: 'controller',
      surface: 'api/doctors/certificates/:id/issue',
      owner: 'Clinical Core',
      context: { errorCode },
      tags: { route: '/api/doctors/certificates/:id/issue', method: 'POST' },
    });
    if (admin) {
      const auditRecorded = await recordClinicalFailureAudit(admin, {
        actorUserId: auth.user.id,
        action: 'certificate_issuance_failed',
        resourceType: 'medical_certificate',
        resourceId: params.id,
        surface: 'api/doctors/certificates/:id/issue',
        errorCode,
        provider: 'supabase',
      });
      if (!auditRecorded) {
        captureSentryException(new Error('clinical_failure_audit_write_failed'), {
          runtimeEnv: locals.runtime?.env,
          layer: 'controller',
          surface: 'api/doctors/certificates/:id/issue/audit',
          owner: 'Clinical Core',
          context: { errorCode: 'clinical_failure_audit_write_failed' },
          tags: { route: '/api/doctors/certificates/:id/issue', method: 'POST' },
        });
      }
    }
    const correlationId = createCorrelationId();
    logger.error('[certificate/electronic] issuance failed', { correlationId, errorCode, errorName: error instanceof Error ? error.name : 'unknown' });
    return conflict(`No se pudo emitir. El borrador se conserva; revise firma, sello y datos antes de reintentar. (Ref: ${correlationId})`);
  }
};
