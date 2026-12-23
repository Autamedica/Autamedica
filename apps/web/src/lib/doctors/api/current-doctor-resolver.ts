import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@autamedica/types';
import { logger } from '@autamedica/shared';
import { forbidden, internalError, notFound } from '@/lib/api-helpers';
import {
  deriveDoctorVerificationSnapshot,
  type DoctorCredentialFileLike,
  type DoctorLicenseRecordLike,
  type DoctorLinkSnapshotPayload,
  type DoctorVerificationState,
} from '@/lib/doctors/services/doctor-link-state';

type AnySupabase = SupabaseClient<Database> | SupabaseClient;

const ALLOWED_DOCTOR_ROLES = new Set([
  'doctor',
  'organization_admin',
  'platform_admin',
  'admin',
]);

export interface ResolvedDoctorProfileRow {
  user_id: string;
  role: string | null;
  active: boolean | null;
  deleted_at: string | null;
  first_name?: string | null;
  last_name?: string | null;
  email?: string | null;
  phone?: string | null;
  avatar_url?: string | null;
  sss_validation_status?: string | null;
  sss_last_checked_at?: string | null;
  especialidad_registrada?: string | null;
  matricula_nacional?: string | null;
}

export interface ResolvedDoctorRecord {
  id: string;
  user_id: string;
  active: boolean | null;
  care_country: string | null;
  license_type: string | null;
  license_number: string | null;
  uf_brazil: string | null;
  enrollment_jurisdiction: string | null;
  enrollment_entity: string | null;
  specialty: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export type DoctorResolutionFailureReason =
  | 'missing_doctor_record'
  | 'missing_profile_record'
  | 'role_mismatch'
  | 'inactive_doctor'
  | 'verification_pending'
  | 'doctor_not_found'
  | 'lookup_failed';

export interface DoctorRecoveryMetadata {
  action: 'complete_profile' | 'verify_license' | 'await_review' | 'contact_support';
  href: string;
  actor: 'doctor' | 'admin' | 'external' | 'none';
}

export interface ResolvedCurrentDoctorSuccess {
  ok: true;
  correlationId: string;
  userId: string;
  doctorId: string;
  doctor: ResolvedDoctorRecord;
  profile: ResolvedDoctorProfileRow | null;
  licenses: DoctorLicenseRecordLike[];
  credentialFiles: DoctorCredentialFileLike[];
  clinicalApproved: boolean | null;
  verification: DoctorLinkSnapshotPayload;
}

export interface ResolvedCurrentDoctorFailure {
  ok: false;
  correlationId: string;
  userId: string;
  doctorId: string | null;
  reason: DoctorResolutionFailureReason;
  verification: DoctorLinkSnapshotPayload;
  recovery: DoctorRecoveryMetadata;
}

export type ResolvedCurrentDoctorResult =
  | ResolvedCurrentDoctorSuccess
  | ResolvedCurrentDoctorFailure;

export interface ResolveCurrentDoctorOptions {
  /** Require doctors.active === true (default: false — allows profile/accounting/availability setup before activation). */
  requireActive?: boolean;
  /** Require SQL `admin_is_dispatch_doctor_approved(doctor_id) === true` (strict clinical gate). */
  requireClinicalApproval?: boolean;
  /** Enrich with doctor_licenses, doctor_credential_files and approval status. */
  includeVerification?: boolean;
  /** Caller route/module label for structured logs (never PII). */
  surface?: string;
}

function createCorrelationId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // Fallback below for constrained runtimes.
  }
  return `doc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function recoveryForState(state: DoctorVerificationState): DoctorRecoveryMetadata {
  switch (state) {
    case 'missing_doctor_record':
    case 'license_unconfigured':
      return { action: 'complete_profile', href: '/doctors/perfil', actor: 'doctor' };
    case 'pending_verification':
    case 'rejected':
      return { action: 'verify_license', href: '/doctors/perfil#license-verification', actor: 'doctor' };
    case 'pending_review':
      return { action: 'await_review', href: '/doctors/perfil#license-verification', actor: 'admin' };
    case 'suspended':
      return { action: 'verify_license', href: '/doctors/perfil#license-verification', actor: 'external' };
    case 'missing_profile_record':
    case 'inactive_role_mismatch':
    case 'approved_inactive_sync':
      return { action: 'contact_support', href: '/doctors/perfil', actor: 'admin' };
    case 'verified':
      return { action: 'complete_profile', href: '/doctors/perfil', actor: 'none' };
  }
}

async function safeSelectMaybeSingle<T>(
  admin: AnySupabase,
  table: string,
  columns: string,
  eqColumn: string,
  eqValue: string,
): Promise<{ data: T | null; error: { code?: string; message?: string } | null; supported: boolean }> {
  try {
    const tableRef = (admin as unknown as {
      from?: (name: string) => {
        select?: (cols: string) => {
          eq?: (col: string, val: string) => {
            maybeSingle?: () => Promise<{ data: T | null; error: { code?: string; message?: string } | null }>;
          };
        };
      };
    }).from?.(table);

    if (typeof tableRef?.select !== 'function') {
      return { data: null, error: null, supported: false };
    }
    const selected = tableRef.select(columns);
    if (typeof selected?.eq !== 'function') {
      return { data: null, error: null, supported: false };
    }
    const filtered = selected.eq(eqColumn, eqValue);
    if (typeof filtered?.maybeSingle !== 'function') {
      return { data: null, error: null, supported: false };
    }
    const result = await filtered.maybeSingle();
    return { data: result.data ?? null, error: result.error ?? null, supported: true };
  } catch {
    return { data: null, error: null, supported: false };
  }
}

async function safeSelectList<T>(
  admin: AnySupabase,
  table: string,
  columns: string,
  eqColumn: string,
  eqValue: string,
): Promise<T[]> {
  try {
    const tableRef = (admin as unknown as {
      from?: (name: string) => {
        select?: (cols: string) => {
          eq?: (col: string, val: string) => Promise<{ data: T[] | null; error: unknown }>;
        };
      };
    }).from?.(table);

    if (typeof tableRef?.select !== 'function') return [];
    const selected = tableRef.select(columns);
    if (typeof selected?.eq !== 'function') return [];
    const result = await selected.eq(eqColumn, eqValue);
    if (result.error || !Array.isArray(result.data)) return [];
    return result.data;
  } catch {
    return [];
  }
}

async function checkClinicalApprovalRpc(
  admin: AnySupabase,
  doctorId: string,
  correlationId: string,
  surface: string,
): Promise<boolean> {
  try {
    const rpcFn = (admin as unknown as {
      rpc?: (
        fn: string,
        args: Record<string, unknown>,
      ) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
    }).rpc;
    if (typeof rpcFn !== 'function') return false;

    const { data, error } = await rpcFn.call(admin, 'admin_is_dispatch_doctor_approved', {
      p_doctor_id: doctorId,
    });
    if (error) {
      logger.error('[resolveCurrentDoctor] Clinical approval RPC failed', {
        correlationId,
        surface,
        doctorId,
        code: error.code ?? 'RPC_ERROR',
      });
      return false;
    }
    return data === true;
  } catch (error) {
    logger.error('[resolveCurrentDoctor] Clinical approval RPC threw', {
      correlationId,
      surface,
      doctorId,
      errorName: error instanceof Error ? error.name : 'unknown',
    });
    return false;
  }
}

/**
 * Single canonical server-side resolver for the authenticated doctor's link
 * across `auth.users -> public.profiles -> public.doctors -> public.doctor_licenses`.
 *
 * Uses the trusted server admin client scoped strictly to the verified `userId`
 * so inactive/pending doctors are never misreported as `doctor_not_found` due to
 * directory RLS filters, while preserving every fail-closed clinical gate.
 */
export async function resolveCurrentDoctor(
  admin: AnySupabase,
  userId: string,
  options: ResolveCurrentDoctorOptions = {},
): Promise<ResolvedCurrentDoctorResult> {
  const correlationId = createCorrelationId();
  const surface = options.surface ?? 'doctor-resolver';

  const [doctorRes, rawProfileRes] = await Promise.all([
    safeSelectMaybeSingle<ResolvedDoctorRecord>(
      admin,
      'doctors',
      'id, user_id, active, care_country, license_type, license_number, uf_brazil, enrollment_jurisdiction, enrollment_entity, specialty, created_at, updated_at',
      'user_id',
      userId,
    ),
    safeSelectMaybeSingle<ResolvedDoctorProfileRow>(
      admin,
      'profiles',
      'user_id, role, active, deleted_at, first_name, last_name, email, phone, avatar_url, sss_validation_status, sss_last_checked_at, especialidad_registrada, matricula_nacional',
      'user_id',
      userId,
    ),
  ]);

  if (doctorRes.error) {
    logger.error('[resolveCurrentDoctor] doctors lookup failed', {
      correlationId,
      surface,
      userId,
      code: doctorRes.error.code ?? 'DB_ERROR',
    });
    const verification = deriveDoctorVerificationSnapshot(null, correlationId);
    return {
      ok: false,
      correlationId,
      userId,
      doctorId: null,
      reason: 'lookup_failed',
      verification,
      recovery: recoveryForState(verification.state),
    };
  }

  const doctor = doctorRes.data;
  // A valid `profiles` row always exposes `user_id`; table-agnostic test stubs
  // that return a doctors-shaped row without `user_id` are treated as unsupported.
  const hasRealProfileShape =
    rawProfileRes.data !== null && typeof rawProfileRes.data.user_id === 'string';
  const profile = !rawProfileRes.error && hasRealProfileShape ? rawProfileRes.data : null;
  const profileLookupEvaluated =
    rawProfileRes.supported &&
    !rawProfileRes.error &&
    (rawProfileRes.data === null || hasRealProfileShape);

  // Case 1: No `doctors` row exists for this authenticated user.
  if (!doctor?.id) {
    if (profile) {
      if (profile.active !== false && !profile.deleted_at) {
        const hasDoctorRole =
          typeof profile.role === 'string' && ALLOWED_DOCTOR_ROLES.has(profile.role);

        if (!hasDoctorRole) {
          logger.warn('[resolveCurrentDoctor] non_doctor_profile_attempt', {
            correlationId,
            surface,
            userId,
            profileRole: profile.role ?? 'none',
          });
          const verification = deriveDoctorVerificationSnapshot(
            { profile },
            correlationId,
          );
          return {
            ok: false,
            correlationId,
            userId,
            doctorId: null,
            reason: 'role_mismatch',
            verification,
            recovery: recoveryForState('inactive_role_mismatch'),
          };
        }

        logger.warn('[resolveCurrentDoctor] doctor_link_desync_missing_doctor_row', {
          correlationId,
          surface,
          userId,
          profileRole: profile.role,
        });
        const verification = deriveDoctorVerificationSnapshot(null, correlationId);
        return {
          ok: false,
          correlationId,
          userId,
          doctorId: null,
          reason: 'missing_doctor_record',
          verification,
          recovery: recoveryForState('missing_doctor_record'),
        };
      }
    }

    // Truly impossible state: neither a valid doctor profile nor a doctor record exists.
    logger.error('[resolveCurrentDoctor] doctor_not_found', {
      correlationId,
      surface,
      userId,
      hasProfile: Boolean(profile),
      profileActive: profile?.active ?? null,
    });
    const verification = deriveDoctorVerificationSnapshot(null, correlationId);
    return {
      ok: false,
      correlationId,
      userId,
      doctorId: null,
      reason: 'doctor_not_found',
      verification,
      recovery: recoveryForState('missing_doctor_record'),
    };
  }

  // Case 2: `doctors` row exists, check reverse desync (`doctors` without valid `profiles`).
  if (profileLookupEvaluated && !profile) {
    logger.error('[resolveCurrentDoctor] doctor_link_desync_missing_profile_row', {
      correlationId,
      surface,
      userId,
      doctorId: doctor.id,
    });
    const verification = deriveDoctorVerificationSnapshot(
      { ...doctor, profile: null },
      correlationId,
    );
    return {
      ok: false,
      correlationId,
      userId,
      doctorId: doctor.id,
      reason: 'missing_profile_record',
      verification,
      recovery: recoveryForState('missing_profile_record'),
    };
  }

  if (profile) {
    const isProfileInactiveOrInvalid =
      profile.active === false ||
      Boolean(profile.deleted_at) ||
      (typeof profile.role === 'string' && !ALLOWED_DOCTOR_ROLES.has(profile.role));
    if (isProfileInactiveOrInvalid) {
      logger.warn('[resolveCurrentDoctor] doctor_profile_inactive_or_role_mismatch', {
        correlationId,
        surface,
        userId,
        doctorId: doctor.id,
        profileActive: profile.active ?? null,
        profileRole: profile.role ?? null,
      });
      const verification = deriveDoctorVerificationSnapshot(
        { ...doctor, profile },
        correlationId,
      );
      return {
        ok: false,
        correlationId,
        userId,
        doctorId: doctor.id,
        reason: 'role_mismatch',
        verification,
        recovery: recoveryForState('inactive_role_mismatch'),
      };
    }
  }

  const shouldEvaluateApproval =
    Boolean(options.requireClinicalApproval) || Boolean(options.includeVerification);

  const [licenses, credentialFiles, clinicalApproved] = shouldEvaluateApproval
    ? await Promise.all([
        safeSelectList<DoctorLicenseRecordLike>(
          admin,
          'doctor_licenses',
          'id, license_type, license_number, province, uf_brazil, status, cfm_validation_status, cfm_evidence_path, cfm_review_notes, cfm_reviewed_by, cfm_reviewed_at, cfm_last_checked_at, created_at, updated_at',
          'doctor_id',
          doctor.id,
        ),
        safeSelectList<DoctorCredentialFileLike>(
          admin,
          'doctor_credential_files',
          'kind, review_status, submitted_at, reviewed_at, correction_reason',
          'doctor_id',
          doctor.id,
        ),
        doctor.active === true
          ? checkClinicalApprovalRpc(admin, doctor.id, correlationId, surface)
          : Promise.resolve(false),
      ])
    : [[], [], null];

  const verification = deriveDoctorVerificationSnapshot(
    {
      ...doctor,
      ...(profile ? { profile } : {}),
      licenses,
      credentialFiles,
      clinicalApproved,
    },
    correlationId,
  );

  if (options.requireActive && doctor.active !== true) {
    logger.info('[resolveCurrentDoctor] inactive_doctor_blocked', {
      correlationId,
      surface,
      userId,
      doctorId: doctor.id,
      verificationState: verification.state,
    });
    return {
      ok: false,
      correlationId,
      userId,
      doctorId: doctor.id,
      reason: 'inactive_doctor',
      verification,
      recovery: recoveryForState(verification.state),
    };
  }

  if (options.requireClinicalApproval && clinicalApproved !== true) {
    logger.info('[resolveCurrentDoctor] clinical_approval_pending', {
      correlationId,
      surface,
      userId,
      doctorId: doctor.id,
      verificationState: verification.state,
      actor: verification.actor,
      careCountry: doctor.care_country ?? null,
    });
    return {
      ok: false,
      correlationId,
      userId,
      doctorId: doctor.id,
      reason: 'verification_pending',
      verification,
      recovery: recoveryForState(verification.state),
    };
  }

  return {
    ok: true,
    correlationId,
    userId,
    doctorId: doctor.id,
    doctor,
    profile,
    licenses,
    credentialFiles,
    clinicalApproved,
    verification,
  };
}

/**
 * Builds a consistent, recovery-ready HTTP Response for doctor link or
 * verification failures, preserving machine-readable error codes while
 * attaching `correlationId`, `verificationState`, `actor`, and `recoveryHref`
 * in `error.details`.
 */
export function buildDoctorLinkErrorResponse(
  failure: ResolvedCurrentDoctorFailure,
  options?: {
    /** Override the primary error.message code for backward compatibility with existing consumers. */
    legacyCode?: string;
    /** Return 404 instead of 403 when doctor record is absent (e.g. signature/public-profile). */
    notFoundWhenMissing?: boolean;
  },
): Response {
  const details = {
    correlationId: failure.correlationId,
    reason: failure.reason,
    verificationState: failure.verification.state,
    actor: failure.verification.actor,
    careCountry: failure.verification.careCountry,
    licenseType: failure.verification.licenseType,
    formattedLicense: failure.verification.formattedLicense,
    jurisdictionLabel: failure.verification.jurisdictionLabel,
    recoveryAction: failure.recovery.action,
    recoveryHref: failure.recovery.href,
    ...(failure.verification.reason ? { rejectionReason: failure.verification.reason } : {}),
  };

  if (failure.reason === 'lookup_failed') {
    return internalError('doctor_lookup_failed', details);
  }

  const code =
    options?.legacyCode ??
    (failure.reason === 'verification_pending'
      ? 'doctor_verification_pending'
      : failure.reason === 'inactive_doctor'
        ? 'doctor_profile_required'
        : failure.reason === 'missing_doctor_record' || failure.reason === 'missing_profile_record'
          ? 'doctor_profile_required'
          : 'doctor_not_found');

  if (
    options?.notFoundWhenMissing &&
    (failure.reason === 'missing_doctor_record' || failure.reason === 'doctor_not_found')
  ) {
    return notFound(code, details);
  }

  return forbidden(code, details);
}
