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
import { createCommunityAdapter } from '@/lib/patients/lib/repos/community.adapter';
import { communityService } from '@/lib/patients/services/community.service';
import { patientPermitted } from '@/lib/patients/services/portal-privacy.service';
import type { CreateCommunityCommentInput } from '@/lib/patients/types/community';
import { createAstroAdminClient, createAstroServerClientFromRequest } from '@/lib/supabase';
import type { APIRoute } from 'astro';

export const GET: APIRoute = async ({ request, params, locals }) => {
  const context = await resolvePrivatePatientContext(request, locals);
  if (!context) return unauthorized();

  const postId = params.id;
  if (!postId?.trim()) return badRequest('post id is required');

  try {
    const client = createAstroServerClientFromRequest(request);
    const communityRepo = createCommunityAdapter(client);
    const comments = await communityRepo.listCommentsByPostId(postId);
    return jsonOk(comments);
  } catch {
    return internalError();
  }
};

export const POST: APIRoute = async ({ request, params, locals }) => {
  const context = await resolvePrivatePatientContext(request, locals);
  if (!context) {
    return unauthorized();
  }

  const postId = params.id;
  if (!postId?.trim()) {
    return badRequest('post id is required');
  }

  const body = (await request.json().catch(() => null)) as Omit<CreateCommunityCommentInput, 'postId'> | null;
  if (!body) {
    return badRequest('body is required');
  }

  try {
    const admin = createAstroAdminClient(locals.runtime?.env);
    const [canParticipate, canShowIdentity] = await Promise.all([
      patientPermitted(admin, context.patientId, 'community'),
      patientPermitted(admin, context.patientId, 'identity'),
    ]);

    if (!canParticipate) {
      return forbidden('community_consent_required');
    }

    const anonymous = body.anonymous ?? !canShowIdentity;
    if (!anonymous && !canShowIdentity) {
      return forbidden('identity_consent_required');
    }

    await auditPatientAccess(admin, context, 'community', 'self_update');
    const comment = await communityService.createComment(admin, context, {
      postId,
      content: body.content ?? '',
      anonymous,
    });
    return jsonOk(comment, 201);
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
