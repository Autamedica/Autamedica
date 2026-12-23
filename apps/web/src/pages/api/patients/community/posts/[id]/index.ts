import {
  badRequest,
  forbidden,
  internalError,
  jsonOk,
  notFound,
  unauthorized,
} from '@/lib/api-helpers';
import { resolvePrivatePatientContext } from '@/lib/patients/api/patient-context';
import { auditPatientAccess } from '@/lib/patients/api/private-access';
import { communityService } from '@/lib/patients/services/community.service';
import { patientPermitted } from '@/lib/patients/services/portal-privacy.service';
import type { UpdateCommunityPostInput } from '@/lib/patients/types/community';
import { createAstroAdminClient } from '@/lib/supabase';
import type { APIRoute } from 'astro';

export const PATCH: APIRoute = async ({ request, params, locals }) => {
  const context = await resolvePrivatePatientContext(request, locals);
  if (!context) {
    return unauthorized();
  }

  const postId = params.id;
  if (!postId?.trim()) {
    return badRequest('post id is required');
  }

  const body = (await request.json().catch(() => null)) as UpdateCommunityPostInput | null;
  if (!body) {
    return badRequest('body is required');
  }

  try {
    const admin = createAstroAdminClient(locals.runtime?.env);
    if (!(await patientPermitted(admin, context.patientId, 'community'))) {
      return forbidden('community_consent_required');
    }
    await auditPatientAccess(admin, context, 'community', 'self_update');
    const post = await communityService.updatePost(admin, context, postId, body);
    return jsonOk(post);
  } catch (error) {
    const code = (error as { code?: string }).code;

    if (code === 'VALIDATION') {
      return badRequest((error as Error).message);
    }

    if (code === 'FORBIDDEN' || code === 'GROUP_RESTRICTED') {
      return forbidden((error as Error).message);
    }

    if (code === 'POST_NOT_FOUND') {
      return notFound((error as Error).message);
    }

    return internalError();
  }
};

export const DELETE: APIRoute = async ({ request, params, locals }) => {
  const context = await resolvePrivatePatientContext(request, locals);
  if (!context) {
    return unauthorized();
  }

  const postId = params.id;
  if (!postId?.trim()) {
    return badRequest('post id is required');
  }

  try {
    const admin = createAstroAdminClient(locals.runtime?.env);
    await auditPatientAccess(admin, context, 'community', 'self_update');
    await communityService.deletePost(admin, context, postId);
    return jsonOk({ success: true });
  } catch (error) {
    const code = (error as { code?: string }).code;

    if (code === 'FORBIDDEN') {
      return forbidden((error as Error).message);
    }

    if (code === 'POST_NOT_FOUND') {
      return notFound((error as Error).message);
    }

    return internalError();
  }
};
