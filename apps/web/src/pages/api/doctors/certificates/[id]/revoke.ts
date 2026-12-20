import type { APIRoute } from 'astro';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { DOCTOR_ROLES, isAuthed, withAuthRole } from '@/lib/api-auth';
import { badRequest, conflict, forbidden, internalError, jsonOk, notFound } from '@/lib/api-helpers';
import { createAstroAdminClient } from '@/lib/supabase';
import { createCorrelationId } from '@/lib/doctors/services/certificate-catalog';
import { logger } from '@autamedica/shared';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const RevokeSchema = z.object({
  reason: z.string().trim().min(5, 'revocation_reason_invalid').max(500, 'revocation_reason_invalid'),
  targetStatus: z.enum(['cancelled', 'superseded']).default('cancelled'),
  supersededById: z.string().uuid().optional().nullable(),
});

export const POST: APIRoute = async ({ request, params, locals }) => {
  const certificateId = params.id;
  if (!certificateId || !UUID_RE.test(certificateId)) {
    return badRequest('invalid_certificate_id');
  }

  const auth = await withAuthRole(request, DOCTOR_ROLES, locals);
  if (!isAuthed(auth)) return auth;

  const origin = request.headers.get('origin');
  if (
    (origin && origin !== new URL(request.url).origin) ||
    (!origin && !/^Bearer\s+\S+$/i.test(request.headers.get('authorization') ?? ''))
  ) {
    return forbidden('certificate_cross_origin_request');
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return badRequest('invalid_json');
  }

  const parsed = RevokeSchema.safeParse(rawBody);
  if (!parsed.success) {
    return badRequest('revocation_reason_invalid');
  }
  if (parsed.data.targetStatus === 'superseded' && !parsed.data.supersededById) {
    return badRequest('replacement_certificate_required');
  }

  const correlationId = createCorrelationId();
  try {
    const admin = createAstroAdminClient(locals.runtime?.env) as unknown as SupabaseClient;
    const { data, error } = await admin.rpc('revoke_medical_certificate', {
      p_certificate_id: certificateId,
      p_actor_user_id: auth.user.id,
      p_reason: parsed.data.reason,
      p_target_status: parsed.data.targetStatus,
      p_superseded_by_id: parsed.data.targetStatus === 'superseded' ? parsed.data.supersededById : null,
    });

    if (error) {
      const code = (error as { code?: string; message?: string }).code ?? '';
      const message = (error as { message?: string }).message ?? '';
      if (code === 'PGRST202' || message.includes('revoke_medical_certificate')) {
        logger.warn('[certificates/revoke] migration pending for revoke RPC', { correlationId, certificateId });
        return conflict('certificate_revocation_migration_pending');
      }
      if (message.includes('certificate_missing')) return notFound('certificate_missing');
      if (message.includes('certificate_not_owned')) return forbidden('certificate_not_owned');
      if (
        message.includes('revocation_reason_invalid') ||
        message.includes('replacement_certificate_') ||
        message.includes('invalid_revocation_status')
      ) {
        return badRequest(message);
      }
      if (message.includes('certificate_cannot_be_revoked')) {
        return conflict('certificate_cannot_be_revoked');
      }
      logger.error('[certificates/revoke] RPC failed', { correlationId, certificateId, code, message });
      return internalError('certificate_revoke_failed', { correlationId });
    }

    logger.info('[certificates/revoke] certificate status updated', {
      correlationId,
      certificateId,
      targetStatus: parsed.data.targetStatus,
    });
    return jsonOk(data);
  } catch (err) {
    logger.error('[certificates/revoke] unexpected failure', {
      correlationId,
      certificateId,
      errorName: err instanceof Error ? err.name : 'unknown',
    });
    return internalError('certificate_revoke_failed', { correlationId });
  }
};
