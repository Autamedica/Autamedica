import { requireIssueGrant } from '@/lib/mfa/session';
/**
 * POST /api/doctors/prescriptions/:id/issue
 * Thin controller — delegates to issuePrescription service.
 */
import { canIssueDocument, documentDenialMessage, OFFICIAL_LICENSE_REQUIRED } from '@/lib/doctors/api/clinical-approval';
import type { APIRoute } from 'astro';
import { logger } from '@autamedica/shared';
import { withAuthRole, DOCTOR_ROLES, isAuthed } from '@/lib/api-auth';
import { jsonOk, badRequest, forbidden, internalError, conflict } from '@/lib/api-helpers';
import { issuePrescription } from '@/lib/prescriptions/issue-prescription.service';
import { createAstroAdminClient } from '@/lib/supabase';
import { captureSentryException } from '@/lib/observability/sentry';
import { recordClinicalFailureAudit } from '@/lib/observability/clinical-failure-audit';

async function reportFarmalinkIssueFailure(
  admin: ReturnType<typeof createAstroAdminClient>,
  actorUserId: string,
  prescriptionId: string,
  errorCode: 'farmalink_pending_reconciliation' | 'farmalink_idempotency_unavailable',
  runtimeEnv?: Record<string, unknown>,
): Promise<void> {
  captureSentryException(new Error(errorCode), {
    runtimeEnv,
    layer: 'controller',
    surface: 'api/doctors/prescriptions/:id/issue',
    owner: 'Clinical Core',
    context: { errorCode, provider: 'farmalink' },
    tags: { route: '/api/doctors/prescriptions/:id/issue', method: 'POST', provider: 'farmalink' },
  });
  const auditRecorded = await recordClinicalFailureAudit(admin, {
    actorUserId,
    action: 'prescription_issuance_failed',
    resourceType: 'prescription',
    resourceId: prescriptionId,
    surface: 'api/doctors/prescriptions/:id/issue',
    errorCode,
    provider: 'farmalink',
  });
  if (!auditRecorded) {
    captureSentryException(new Error('clinical_failure_audit_write_failed'), {
      runtimeEnv,
      layer: 'controller',
      surface: 'api/doctors/prescriptions/:id/issue/audit',
      owner: 'Clinical Core',
      context: { errorCode: 'clinical_failure_audit_write_failed', provider: 'farmalink' },
      tags: { route: '/api/doctors/prescriptions/:id/issue', method: 'POST', provider: 'farmalink' },
    });
  }
}

function prescriptionIssueFailureMessage(request: Request): string {
  return request.headers.get('accept-language')?.toLowerCase().startsWith('pt')
    ? 'Não foi possível emitir a receita. O rascunho foi mantido; tente novamente mais tarde.'
    : 'No se pudo emitir la receta. El borrador se conserva; vuelve a intentarlo más tarde.'
}

export const POST: APIRoute = async ({ request, params, locals }) => {
  const prescriptionId = params.id;
  if (!prescriptionId) return badRequest('missing_prescription_id');
  let actorUserId: string | null = null;
  let admin: ReturnType<typeof createAstroAdminClient> | null = null;

  try {
    const auth = await withAuthRole(request, DOCTOR_ROLES, locals);
    if (!isAuthed(auth)) return auth;
    if (!(await canIssueDocument(auth, 'prescription'))) return forbidden(await documentDenialMessage(auth, 'prescription'));
    const issueGrant = await requireIssueGrant(auth, request, locals?.runtime?.env, `prescription:${prescriptionId}`, prescriptionId);
    if (issueGrant instanceof Response) return issueGrant;
    const { user } = auth;
    actorUserId = user.id;
    admin = createAstroAdminClient(locals.runtime?.env, issueGrant);

    const result = await issuePrescription(
      admin, prescriptionId, user.id,
      locals.runtime?.env as unknown as Record<string, unknown> | undefined,
    );

    if (result.ok) {
      return jsonOk(result.data);
    }

    const errorResult = result as { ok: false; error: { code: string; details?: string } };
    const { code, details } = errorResult.error;
    if (code === 'OFFICIAL_LICENSE_VERIFICATION_REQUIRED') {
      return forbidden(OFFICIAL_LICENSE_REQUIRED, { errorCode: code });
    }
    if (code === 'farmalink_pending_reconciliation' || code === 'farmalink_idempotency_unavailable') {
      await reportFarmalinkIssueFailure(admin, user.id, prescriptionId, code,
        locals.runtime?.env as unknown as Record<string, unknown> | undefined);
      return conflict(
        'Farmalink no pudo confirmar la emisión. No vuelvas a emitirla todavía; verifica su estado antes de reintentar.',
        { errorCode: code },
      );
    }
    if (code === 'doctor_not_found' || code === 'not_your_prescription') {
      return forbidden(code);
    }
    if ([
      'farmalink_pending_reconciliation',
      'br_cfm_license_required',
      'br_doctor_cpf_required',
      'br_patient_cpf_required',
      'br_requires_memed_provider',
      'br_special_prescription_provider_required',
      'farmalink_governance_disabled',
      'farmalink_registration_required',
      'digital_signature_required',
      'digital_signature_failed',
      'invalid_demo_refeps',
      'missing_doctor_signature',
      'missing_doctor_stamp',
      'doctor_signature_asset_unavailable',
      'doctor_stamp_asset_unavailable',
      'doctor_country_mismatch',
      'patient_country_required_or_mismatched',
      'prescription_country_required',
    ].includes(code)) {
      return conflict(code);
    }
    if (code === 'patient_identity_lookup_failed') {
      return internalError(code);
    }
    if (code === 'patient_identity_consent_required') {
      return conflict(code);
    }
    if (code === 'update_failed') {
      return internalError('update_failed', details);
    }
    if (code === 'pdf_generation_failed') {
      return internalError('pdf_generation_failed', details);
    }
    if (code === 'pdf_upload_failed') {
      return internalError('pdf_upload_failed', details);
    }
    if (code === 'audit_log_failed') {
      return internalError('audit_log_failed', details);
    }

    if (code === 'farmalink_mapping_failed') {
      return badRequest(code, details);
    }

    return badRequest(code);
  } catch (err) {
    const errorCode = 'prescription_issue_unexpected_error'
    captureSentryException(err, {
      runtimeEnv: locals.runtime?.env,
      layer: 'controller',
      surface: 'api/doctors/prescriptions/:id/issue',
      owner: 'Clinical Core',
      context: { errorCode },
      tags: { route: '/api/doctors/prescriptions/:id/issue', method: 'POST' },
    });
    if (actorUserId && admin) {
      const auditRecorded = await recordClinicalFailureAudit(admin, {
        actorUserId,
        action: 'prescription_issuance_failed',
        resourceType: 'prescription',
        resourceId: prescriptionId,
        surface: 'api/doctors/prescriptions/:id/issue',
        errorCode,
        provider: 'supabase',
      });
      if (!auditRecorded) {
        captureSentryException(new Error('clinical_failure_audit_write_failed'), {
          runtimeEnv: locals.runtime?.env,
          layer: 'controller',
          surface: 'api/doctors/prescriptions/:id/issue/audit',
          owner: 'Clinical Core',
          context: { errorCode: 'clinical_failure_audit_write_failed' },
          tags: { route: '/api/doctors/prescriptions/:id/issue', method: 'POST' },
        });
      }
    }
    logger.error('[issue] POST error', { errorCode, errorName: err instanceof Error ? err.name : 'unknown' });
    return internalError(prescriptionIssueFailureMessage(request));
  }
};
