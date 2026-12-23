import { createAstroAdminClient, createAstroServerClientFromRequest } from '@/lib/supabase';
import { logger } from '@autamedica/shared';
import { unauthorized } from '@/lib/api-helpers';
import {
  buildDoctorLinkErrorResponse,
  resolveCurrentDoctor,
  type ResolveCurrentDoctorOptions,
  type ResolvedCurrentDoctorSuccess,
} from '@/lib/doctors/api/current-doctor-resolver';

export interface DoctorContext {
  userId: string;
  doctorId: string;
}

interface AstroLocals {
  session?: {
    user?: {
      id?: string;
      user_metadata?: Record<string, unknown>;
      app_metadata?: Record<string, unknown>;
    };
  } | null;
  runtime?: { env?: Record<string, unknown> };
}

const DOCTOR_ALLOWED_ROLES = new Set(['doctor', 'organization_admin', 'platform_admin', 'admin']);

function extractRole(metadata: Record<string, unknown> | undefined): string | undefined {
  const raw = metadata?.role;
  return typeof raw === 'string' ? raw : undefined;
}

async function resolveAuthenticatedUser(
  request: Request,
  locals?: AstroLocals,
): Promise<{ userId: string; jwtRole?: string } | null> {
  let userId = locals?.session?.user?.id ?? null;
  let jwtRole =
    extractRole(locals?.session?.user?.app_metadata as Record<string, unknown> | undefined) ??
    extractRole(locals?.session?.user?.user_metadata);

  if (!userId) {
    const supabase = createAstroServerClientFromRequest(request, locals?.runtime?.env);
    const { data } = await supabase.auth.getUser();
    userId = data.user?.id ?? null;
    if (!jwtRole && data.user) {
      jwtRole =
        extractRole(data.user.app_metadata as Record<string, unknown>) ??
        extractRole(data.user.user_metadata as Record<string, unknown>);
    }
  }

  if (!userId) return null;
  return { userId, ...(jwtRole ? { jwtRole } : {}) };
}

export async function resolveDoctorContext(
  request: Request,
  locals?: AstroLocals,
  options: Omit<ResolveCurrentDoctorOptions, 'requireActive'> & { requireActive?: boolean } = {},
): Promise<DoctorContext | null> {
  try {
    const authUser = await resolveAuthenticatedUser(request, locals);
    if (!authUser) {
      return null;
    }

    const admin = createAstroAdminClient(locals?.runtime?.env);
    const resolved = await resolveCurrentDoctor(admin, authUser.userId, {
      requireActive: options.requireActive ?? true,
      ...(options.requireClinicalApproval !== undefined
        ? { requireClinicalApproval: options.requireClinicalApproval }
        : {}),
      ...(options.includeVerification !== undefined
        ? { includeVerification: options.includeVerification }
        : {}),
      surface: options.surface ?? 'resolveDoctorContext',
    });

    if (resolved.ok === false) {
      return null;
    }

    // Verify role against authoritative `profiles.role` first, falling back to JWT metadata
    // when profile lookup wasn't available in lightweight mocks.
    const effectiveRole = resolved.profile?.role ?? authUser.jwtRole;
    if (!effectiveRole || !DOCTOR_ALLOWED_ROLES.has(effectiveRole)) {
      logger.info('[resolveDoctorContext] User role does not grant doctor access', {
        correlationId: resolved.correlationId,
        userId: authUser.userId,
        role: effectiveRole ?? 'none',
      });
      return null;
    }

    return { userId: resolved.userId, doctorId: resolved.doctorId };
  } catch (error) {
    logger.error('[resolveDoctorContext] Unhandled error', error);
    return null;
  }
}

export async function resolveDoctorContextOrResponse(
  request: Request,
  locals?: AstroLocals,
  options: ResolveCurrentDoctorOptions & {
    legacyCode?: string;
    notFoundWhenMissing?: boolean;
  } = {},
): Promise<(DoctorContext & { resolved: ResolvedCurrentDoctorSuccess }) | Response> {
  try {
    const authUser = await resolveAuthenticatedUser(request, locals);
    if (!authUser) {
      return unauthorized();
    }

    const admin = createAstroAdminClient(locals?.runtime?.env);
    const resolved = await resolveCurrentDoctor(admin, authUser.userId, options);
    if (resolved.ok === false) {
      return buildDoctorLinkErrorResponse(resolved, {
        ...(options.legacyCode !== undefined ? { legacyCode: options.legacyCode } : {}),
        ...(options.notFoundWhenMissing !== undefined
          ? { notFoundWhenMissing: options.notFoundWhenMissing }
          : {}),
      });
    }

    const effectiveRole = resolved.profile?.role ?? authUser.jwtRole;
    if (!effectiveRole || !DOCTOR_ALLOWED_ROLES.has(effectiveRole)) {
      logger.info('[resolveDoctorContextOrResponse] User role does not grant doctor access', {
        correlationId: resolved.correlationId,
        userId: authUser.userId,
        role: effectiveRole ?? 'none',
      });
      return unauthorized();
    }

    return {
      userId: resolved.userId,
      doctorId: resolved.doctorId,
      resolved,
    };
  } catch (error) {
    logger.error('[resolveDoctorContextOrResponse] Unhandled error', error);
    return unauthorized();
  }
}
