/**
 * POST /api/admin/doctors/license-status
 * Admin-only manual decision for national license validation.
 */
import type { APIRoute } from 'astro';
import { logger } from '@autamedica/shared';
import { createAstroAdminClient } from '@/lib/supabase';
import { badRequest, internalError, jsonOk, unauthorized } from '@/lib/api-helpers';

const LICENSE_STATUSES = ['valid', 'pending_review', 'rejected', 'exempt'] as const;

type LicenseStatus = (typeof LICENSE_STATUSES)[number];
type ArLicenseType = 'MN' | 'MP';
type DoctorLicenseRowStatus = 'active' | 'suspended' | 'inactive';

type DoctorLicenseTarget = {
  care_country: string | null;
  license_type: string | null;
};

type RequestBody = {
  userId?: string;
  doctorId?: string;
  status?: string;
  evidence?: string;
};

async function assertAdmin(
  request: Request,
  admin: ReturnType<typeof createAstroAdminClient>,
): Promise<{ ok: boolean; userId?: string }> {
  const authHeader = request.headers.get('authorization') ?? '';
  const token = authHeader.replace(/^Bearer\s+/i, '');
  if (!token) return { ok: false };

  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return { ok: false };

  const { data: profile } = await admin
    .from('profiles')
    .select('role')
    .eq('user_id', data.user.id)
    .maybeSingle();

  if (!profile?.role || !['admin', 'platform_admin', 'organization_admin'].includes(profile.role)) {
    return { ok: false };
  }

  return { ok: true, userId: data.user.id };
}

function isLicenseStatus(value: string | undefined): value is LicenseStatus {
  return LICENSE_STATUSES.includes(value as LicenseStatus);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function isPlaceholderLicenseNumber(value: string): boolean {
  return value.trim() === '' || /^PENDING/i.test(value.trim());
}

function isArgentinaLicenseTarget(doctor: DoctorLicenseTarget): boolean {
  const country = (doctor.care_country ?? '').trim().toUpperCase();
  const licenseType = (doctor.license_type ?? '').trim().toUpperCase();
  if (country === 'BR' || licenseType === 'CRM') return false;
  return country === 'AR' || licenseType === 'MN' || licenseType === 'MP';
}

function resolveArLicenseType(
  licenseType: string | null | undefined,
  enrollmentJurisdiction: string | null | undefined,
): ArLicenseType {
  const normalized = (licenseType ?? '').trim().toUpperCase();
  if (normalized === 'MN' || normalized === 'MP') return normalized;
  return (enrollmentJurisdiction ?? '').trim().toUpperCase() === 'CABA' ? 'MN' : 'MP';
}

function statusToArLicenseRowStatus(status: LicenseStatus): DoctorLicenseRowStatus {
  if (status === 'valid' || status === 'exempt') return 'active';
  if (status === 'rejected') return 'suspended';
  return 'inactive';
}

export const POST: APIRoute = async ({ request, locals }) => {
  const admin = createAstroAdminClient(locals.runtime?.env);
  const auth = await assertAdmin(request, admin);
  if (!auth.ok || !auth.userId) return unauthorized('admin role required');

  let body: RequestBody;
  try {
    body = await request.json();
  } catch {
    return badRequest('invalid JSON');
  }

  if (!isNonEmptyString(body.userId) && !isNonEmptyString(body.doctorId)) {
    return badRequest('userId or doctorId required');
  }
  if (!isNonEmptyString(body.status) || !isLicenseStatus(body.status)) {
    return badRequest(`status must be one of ${LICENSE_STATUSES.join(', ')}`);
  }
  if (body.status === 'rejected' && !isNonEmptyString(body.evidence)) {
    return badRequest('evidence required when rejecting');
  }

  try {
    const doctorQuery = admin
      .from('doctors')
      .select(
        'id, user_id, active, care_country, license_type, license_number, enrollment_jurisdiction, enrollment_entity',
      );

    const requestedUserId = isNonEmptyString(body.userId) ? body.userId.trim() : '';
    const { data: doctor, error: doctorError } = isNonEmptyString(body.doctorId)
      ? await doctorQuery.eq('id', body.doctorId.trim()).maybeSingle()
      : await doctorQuery.eq('user_id', requestedUserId).maybeSingle();

    if (doctorError) throw doctorError;
    if (!doctor?.user_id) return badRequest('doctor not found');

    const userId = doctor.user_id;
    const checkedAt = new Date().toISOString();
    let licenseStatusSynced: DoctorLicenseRowStatus | null = null;

    // Synchronize AR doctor_licenses (MN/MP) BEFORE updating profiles.sss_validation_status
    // so approval matches app_private.is_doctor_dispatch_approved() atomically and fail-closed.
    // BR doctors (CRM) are intentionally excluded — they require documentary CFM review.
    if (isArgentinaLicenseTarget(doctor)) {
      const targetLicenseStatus = statusToArLicenseRowStatus(body.status);
      const normalizedLicenseNumber = (doctor.license_number ?? '').trim();
      const hasValidLicenseNumber = !isPlaceholderLicenseNumber(normalizedLicenseNumber);

      const { data: existingLicenses, error: existingLicensesError } = await admin
        .from('doctor_licenses')
        .select('id, license_number, license_type, status')
        .eq('doctor_id', doctor.id)
        .in('license_type', ['MN', 'MP']);

      if (existingLicensesError) throw existingLicensesError;

      const arRows = existingLicenses ?? [];
      const rawDoctorLicenseType = (doctor.license_type ?? '').trim().toUpperCase();

      if (targetLicenseStatus === 'active') {
        const exactMatches = hasValidLicenseNumber
          ? arRows.filter((row) => row.license_number.trim() === normalizedLicenseNumber)
          : [];
        const nonPendingRows = arRows.filter(
          (row) => !isPlaceholderLicenseNumber(row.license_number),
        );
        const rowsToActivate = exactMatches.length > 0 ? exactMatches : nonPendingRows;

        let resolvedTypeForDoctor: ArLicenseType | null = null;

        if (rowsToActivate.length > 0) {
          const { error: activateError } = await admin
            .from('doctor_licenses')
            .update({ status: 'active', updated_at: checkedAt })
            .in(
              'id',
              rowsToActivate.map((row) => row.id),
            );
          if (activateError) throw activateError;

          resolvedTypeForDoctor =
            rowsToActivate[0]?.license_type === 'MN' || rowsToActivate[0]?.license_type === 'MP'
              ? rowsToActivate[0].license_type
              : resolveArLicenseType(doctor.license_type, doctor.enrollment_jurisdiction);
          licenseStatusSynced = 'active';
        } else if (hasValidLicenseNumber) {
          const resolvedType = resolveArLicenseType(
            doctor.license_type,
            doctor.enrollment_jurisdiction,
          );
          const { error: insertLicenseError } = await admin
            .from('doctor_licenses')
            .insert({
              doctor_id: doctor.id,
              license_number: normalizedLicenseNumber,
              license_type: resolvedType,
              province: doctor.enrollment_jurisdiction ?? null,
              status: 'active',
              issued_by: doctor.enrollment_entity ?? null,
            });
          if (insertLicenseError) throw insertLicenseError;

          resolvedTypeForDoctor = resolvedType;
          licenseStatusSynced = 'active';
        } else if (body.status === 'valid') {
          return badRequest('doctor has no valid MN/MP license number to activate');
        }

        if (licenseStatusSynced === 'active') {
          const doctorPatch: Record<string, unknown> = {};
          if (doctor.active !== true) {
            doctorPatch.active = true;
          }
          if (rawDoctorLicenseType !== 'MN' && rawDoctorLicenseType !== 'MP' && resolvedTypeForDoctor) {
            doctorPatch.license_type = resolvedTypeForDoctor;
          }
          if (Object.keys(doctorPatch).length > 0) {
            const { error: doctorUpdateError } = await admin
              .from('doctors')
              .update(doctorPatch)
              .eq('id', doctor.id);
            if (doctorUpdateError) throw doctorUpdateError;
          }
        }
      } else if (arRows.length > 0) {
        const { error: deactivateError } = await admin
          .from('doctor_licenses')
          .update({ status: targetLicenseStatus, updated_at: checkedAt })
          .in(
            'id',
            arRows.map((row) => row.id),
          );
        if (deactivateError) throw deactivateError;
        licenseStatusSynced = targetLicenseStatus;
      }
    }

    const { data: currentProfile } = await admin
      .from('profiles')
      .select('sss_validation_status')
      .eq('user_id', userId)
      .maybeSingle();
    const previousStatus =
      (currentProfile as { sss_validation_status?: string | null } | null)?.sss_validation_status ??
      null;

    const { error: updateError } = await admin
      .from('profiles')
      .update({
        sss_validation_status: body.status,
        sss_last_checked_at: checkedAt,
      })
      .eq('user_id', userId);

    if (updateError) throw updateError;

    try {
      const { error: auditError } = await admin.from('audit_logs').insert({
        user_id: auth.userId,
        action: 'doctor_license_manual_decision',
        resource_type: 'doctor',
        resource_id: doctor.id,
        metadata: {
          decision_origin: 'manual',
          admin_user_id: auth.userId,
          target_user_id: userId,
          previous_status: previousStatus,
          new_status: body.status,
          reason: isNonEmptyString(body.evidence) ? body.evidence.trim() : null,
          license_status_synced: licenseStatusSynced,
        },
      });
      if (auditError) {
        logger.warn('[admin/doctors/license-status] audit log insert failed', {
          doctorId: doctor.id,
          code: auditError.code ?? 'AUDIT_INSERT_FAILED',
        });
      }
    } catch (auditErr) {
      logger.warn('[admin/doctors/license-status] audit log write skipped', auditErr);
    }

    logger.info('[admin/doctors/license-status] updated', {
      doctorId: doctor.id,
      targetUserId: userId,
      careCountry: doctor.care_country ?? null,
      status: body.status,
      licenseStatusSynced,
      adminUserId: auth.userId,
      evidenceProvided: isNonEmptyString(body.evidence),
    });

    return jsonOk({
      doctorId: doctor.id,
      userId,
      status: body.status,
      checkedAt,
      licenseStatusSynced,
    });
  } catch (err) {
    logger.error('[admin/doctors/license-status] failed', err);
    return internalError(err instanceof Error ? err.message : 'license status update failed');
  }
};
