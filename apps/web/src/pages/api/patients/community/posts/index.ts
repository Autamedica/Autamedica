import { badRequest, forbidden, internalError, jsonOk, notFound, unauthorized } from '@/lib/api-helpers';
import { resolvePrivatePatientContext } from '@/lib/patients/api/patient-context';
import { auditPatientAccess } from '@/lib/patients/api/private-access';
import { communityService } from '@/lib/patients/services/community.service';
import { patientPermitted } from '@/lib/patients/services/portal-privacy.service';
import type { CreateCommunityPostInput } from '@/lib/patients/types/community';
import { createAstroAdminClient } from '@/lib/supabase';
import type { APIRoute } from 'astro';

export const POST: APIRoute = async ({ request, locals }) => {
  const context = await resolvePrivatePatientContext(request, locals);
  if (!context) {
    return unauthorized();
  }

  const body = (await request.json().catch(() => null)) as CreateCommunityPostInput | null;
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
    const post = await communityService.createPost(admin, context, {
      ...body,
      anonymous,
    });
    return jsonOk(post, 201);
  } catch (error) {
    const code = (error as { code?: string }).code;

    if (code === 'VALIDATION') {
      return badRequest((error as Error).message);
    }

    if (code === 'GROUP_NOT_FOUND') {
      return notFound((error as Error).message);
    }

    return internalError();
  }
};
