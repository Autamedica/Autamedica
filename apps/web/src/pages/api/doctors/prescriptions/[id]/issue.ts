/**
 * POST /api/doctors/prescriptions/:id/issue
 * Thin controller — delegates to issuePrescription service.
 */
import { canIssueDocument, documentDenialMessage, OFFICIAL_LICENSE_REQUIRED } from '@/lib/doctors/api/clinical-approval';
import type { APIRoute } from 'astro';
import { logger } from '@autamedica/shared';
import { withAuthRole, DOCTOR_ROLES, isAuthed } from '@/lib/api-auth';
import { jsonOk, badRequest, forbidden, internalError, conflict } from '@/lib/api-helpers';
import { issuePrescription, type IssuanceError } from '@/lib/prescriptions/issue-prescription.service';
import { createAstroAdminClient } from '@/lib/supabase';
import { captureSentryException } from '@/lib/observability/sentry';
import { recordClinicalFailureAudit } from '@/lib/observability/clinical-failure-audit';

const farmalinkMessages = {
  farmalink_missing_config: 'Falta completar la configuración de Farmalink. No se emitió la receta.',
  farmalink_codes_missing: 'Faltan códigos válidos de Farmalink (codProducto y codDroga) para esta presentación de Argentina. No se emitió la receta.',
  farmalink_mapping_failed: 'Revisa los datos de la receta requeridos por Farmalink. No se emitió la receta.',
  farmalink_registration_required: 'Farmalink no confirmó el registro. Verifica el estado antes de reintentar.',
  farmalink_registration_failed: 'Falló el registro en Farmalink. Verifica el estado antes de reintentar.',
  farmalink_rejected: 'Farmalink rechazó la receta. Consulta con soporte antes de volver a emitirla.',
  farmalink_cuir_format_invalid: 'Farmalink devolvió un CUIR con formato inesperado. No se generó el PDF para evitar una receta incompleta; verifica el estado antes de reintentar.',
  farmalink_pending_reconciliation: 'Farmalink no pudo confirmar la emisión. No vuelvas a emitirla hasta verificar su estado.',
  farmalink_idempotency_unavailable: 'No se pudo verificar si ya existe un alta en Farmalink. No vuelvas a emitirla hasta verificar su estado.',
  farmalink_governance_disabled: 'Farmalink está deshabilitado.',
} satisfies Record<Extract<IssuanceError['code'], `farmalink_${string}`>, string>;

async function reportFarmalinkIssueFailure(
  admin: ReturnType<typeof createAstroAdminClient>,
  actorUserId: string,
  prescriptionId: string,
  errorCode: keyof typeof farmalinkMessages,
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
    if (!/^[0-9a-f-]{36}$/i.test(prescriptionId)) return badRequest('invalid_prescription_id');
    const { user } = auth;
    actorUserId = user.id;
    admin = createAstroAdminClient(locals.runtime?.env);

    const result = await issuePrescription(
      admin, prescriptionId, user.id,
      locals.runtime?.env as unknown as Record<string, unknown> | undefined,
    );

    if (result.ok) {
      return jsonOk(result.data);
    }

    const errorResult = result as {
      ok: false;
      error: {
        code: string;
        details?: string;
        message?: string;
        missing?: string[];
        missingFields?: string[];
        responseCode?: string;
        responseDescription?: string;
      };
    };
    const {
      code,
      details,
      message,
      missing,
      missingFields,
      responseCode,
      responseDescription,
    } = errorResult.error;
    if (code === 'OFFICIAL_LICENSE_VERIFICATION_REQUIRED') {
      return forbidden(OFFICIAL_LICENSE_REQUIRED, { errorCode: code });
    }
    if (Object.prototype.hasOwnProperty.call(farmalinkMessages, code)) {
      const errorCode = code as keyof typeof farmalinkMessages;
      await reportFarmalinkIssueFailure(admin, user.id, prescriptionId, errorCode,
        locals.runtime?.env as unknown as Record<string, unknown> | undefined);
      const fallbackMessage = farmalinkMessages[errorCode];
      if (errorCode === 'farmalink_mapping_failed' || errorCode === 'farmalink_codes_missing') {
        const detailText = message ?? details;
        return badRequest(
          errorCode === 'farmalink_mapping_failed' && message ? message : fallbackMessage,
          {
            errorCode,
            ...(detailText ? { detail: detailText } : {}),
            ...(missingFields?.length ? { missingFields } : {}),
          },
        );
      }
      if (errorCode === 'farmalink_missing_config') {
        const detailText = details ?? (missing?.length ? `Faltan variables: ${missing.join(', ')}` : undefined);
        return conflict(detailText ?? fallbackMessage, {
          errorCode,
          ...(detailText ? { detail: detailText } : {}),
          ...(missing?.length ? { missing } : {}),
        });
      }
      if (errorCode === 'farmalink_rejected') {
        const hasStructuredRejection = Boolean(details || responseDescription);
        const detailText = hasStructuredRejection
          ? (details ?? ([responseCode, responseDescription].filter(Boolean).join(' - ') || undefined))
          : undefined;
        return conflict(
          detailText ? `Farmalink rechazó la receta (${detailText}).` : fallbackMessage,
          {
            errorCode,
            ...(hasStructuredRejection && responseCode ? { responseCode } : {}),
            ...(detailText ? { detail: detailText } : {}),
          },
        );
      }
      if (errorCode === 'farmalink_cuir_format_invalid') {
        const detailText = details;
        return conflict(
          detailText ? `${fallbackMessage} Detalle: ${detailText}.` : fallbackMessage,
          {
            errorCode,
            ...(detailText ? { detail: detailText } : {}),
          },
        );
      }
      return conflict(fallbackMessage, { errorCode });
    }
    if (code === 'doctor_not_found' || code === 'not_your_prescription') {
      return forbidden(code);
    }
    if ([
      'br_cfm_license_required',
      'br_doctor_cpf_required',
      'br_patient_cpf_required',
      'br_requires_memed_provider',
      'br_special_prescription_provider_required',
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
