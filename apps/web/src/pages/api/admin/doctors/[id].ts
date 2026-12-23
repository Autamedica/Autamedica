import type { APIRoute } from 'astro';
import { logger } from '@autamedica/shared';
import { createAstroAdminClient } from '@/lib/supabase';
import { badRequest, forbidden, internalError, jsonOk, unauthorized } from '@/lib/api-helpers';
import {
  canMutateCountryOrQa,
  isUndefinedColumnError,
  normalizeCareCountry,
  normalizePreferredLocale,
  validateAdminCountryInput,
  validateAdminMutationReason,
} from '@/lib/admin/country-qa-governance';

export const prerender = false;

interface AdminAuthResult {
  ok: boolean;
  userId?: string;
  role?: string;
}

async function assertAdmin(
  request: Request,
  admin: ReturnType<typeof createAstroAdminClient>,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  locals?: any,
): Promise<AdminAuthResult> {
  if (locals?.session?.user) {
    const userId = locals.session.user.id;
    const { data: profile } = await admin
      .from('profiles')
      .select('role')
      .eq('user_id', userId)
      .maybeSingle();

    if (profile?.role && ['admin', 'platform_admin', 'organization_admin'].includes(profile.role)) {
      return { ok: true, userId, role: profile.role };
    }
  }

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

  return { ok: true, userId: data.user.id, role: profile.role };
}

export const PUT: APIRoute = async ({ params, request, locals }) => {
  const doctorId = params.id;
  if (!doctorId) return badRequest('doctorId parameter is required');

  const admin = createAstroAdminClient(locals.runtime?.env);
  const auth = await assertAdmin(request, admin, locals);
  if (!auth.ok) return unauthorized('admin role required');

  interface UpdateDoctorBody {
    firstName?: string;
    lastName?: string;
    phone?: string | null;
    role?: string;
    specialty?: string;
    subspecialty?: string | null;
    licenseNumber?: string;
    yearsExperience?: string;
    consultationFee?: string;
    enrollmentEntity?: string | null;
    enrollmentJurisdiction?: string | null;
    professionalAddress?: string | null;
    payoutCbu?: string | null;
    payoutAlias?: string | null;
    bio?: string | null;
    languages?: string[] | string | null;
    sssValidationStatus?: 'valid' | 'pending_review' | 'rejected' | 'exempt' | null;
    matriculaNacional?: string | null;
    especialidadRegistrada?: string | null;
    active?: boolean | string;
    baseCountry?: string | null;
    careCountry?: string | null;
    care_country?: string | null;
    preferredLocale?: string | null;
    isQa?: boolean;
    qaExpiresAt?: string | null;
    changeReason?: string;
  }

  let body: UpdateDoctorBody;
  try {
    body = await request.json() as UpdateDoctorBody;
  } catch {
    return badRequest('invalid JSON');
  }

  const {
    firstName,
    lastName,
    phone,
    role: profileRole,
    specialty,
    subspecialty,
    licenseNumber,
    yearsExperience,
    consultationFee,
    enrollmentEntity,
    enrollmentJurisdiction,
    professionalAddress,
    payoutCbu,
    payoutAlias,
    bio,
    languages,
    sssValidationStatus,
    matriculaNacional,
    especialidadRegistrada,
    active,
    baseCountry,
    careCountry,
    care_country,
    preferredLocale,
    isQa,
    qaExpiresAt,
    changeReason,
  } = body;

  try {
    // 1. Fetch current doctor record to get user_id and credential metadata
    const { data: doctor, error: fetchErr } = await admin
      .from('doctors')
      .select('id, user_id, active, care_country, license_type, license_number, enrollment_jurisdiction, enrollment_entity')
      .eq('id', doctorId)
      .maybeSingle();

    if (fetchErr) throw fetchErr;
    if (!doctor?.user_id) return badRequest('doctor not found');

    const userId = doctor.user_id;

    // Fetch current profile country/QA state for diff detection
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let currentProfileRes = await (admin as any)
      .from('profiles')
      .select('base_country_code, residence_country_code, is_qa, preferred_locale')
      .eq('user_id', userId)
      .maybeSingle();

    if (currentProfileRes.error && isUndefinedColumnError(currentProfileRes.error)) {
      currentProfileRes = await admin
        .from('profiles')
        .select('residence_country_code')
        .eq('user_id', userId)
        .maybeSingle();
    }

    const currentProfile = (currentProfileRes.data ?? {}) as {
      base_country_code?: string | null;
      residence_country_code?: string | null;
      is_qa?: boolean | null;
      preferred_locale?: string | null;
    };

    const requestedCareCountry = careCountry !== undefined ? careCountry : care_country;
    const validatedBase = baseCountry !== undefined
      ? validateAdminCountryInput(baseCountry)
      : { ok: true, value: undefined as string | null | undefined };
    if (!validatedBase.ok) {
      return badRequest(validatedBase.error ?? 'invalid_iso_country_code');
    }

    const nextCareCountry = requestedCareCountry !== undefined
      ? normalizeCareCountry(requestedCareCountry)
      : undefined;
    if (
      requestedCareCountry !== undefined &&
      requestedCareCountry !== null &&
      requestedCareCountry !== '' &&
      !nextCareCountry
    ) {
      return badRequest('care_country_must_be_AR_or_BR');
    }

    const nextBaseCountry =
      validatedBase.value !== undefined
        ? validatedBase.value
        : nextCareCountry !== undefined && nextCareCountry !== null
          ? nextCareCountry
          : undefined;

    const currentBaseCountry = currentProfile.base_country_code ?? currentProfile.residence_country_code ?? null;
    const countryChanged =
      (nextBaseCountry !== undefined && nextBaseCountry !== currentBaseCountry) ||
      (nextCareCountry !== undefined && nextCareCountry !== (doctor.care_country ?? null));
    const qaChanged = typeof isQa === 'boolean' && isQa !== Boolean(currentProfile.is_qa);

    let validatedReason: string | null = null;
    if (countryChanged || qaChanged) {
      if (!canMutateCountryOrQa(auth.role)) {
        return forbidden('forbidden_country_qa_mutation');
      }
      const reasonCheck = validateAdminMutationReason(changeReason);
      if (!reasonCheck.ok) {
        return badRequest(reasonCheck.error ?? 'audit_reason_required_min_8_chars');
      }
      validatedReason = reasonCheck.value ?? null;
    }

    const normalizedLocale =
      preferredLocale !== undefined ? normalizePreferredLocale(preferredLocale) : undefined;

    const effectiveCareCountry = nextCareCountry ?? doctor.care_country;
    const effectiveLicenseNumber = (licenseNumber ?? doctor.license_number ?? '').trim();
    const effectiveJurisdiction = (enrollmentJurisdiction !== undefined ? enrollmentJurisdiction : doctor.enrollment_jurisdiction) ?? null;
    const effectiveEntity = (enrollmentEntity !== undefined ? enrollmentEntity : doctor.enrollment_entity) ?? null;
    const isArTarget =
      (effectiveCareCountry ?? '').trim().toUpperCase() !== 'BR' &&
      (doctor.license_type ?? '').trim().toUpperCase() !== 'CRM' &&
      ((effectiveCareCountry ?? '').trim().toUpperCase() === 'AR' ||
        (doctor.license_type ?? '').trim().toUpperCase() === 'MN' ||
        (doctor.license_type ?? '').trim().toUpperCase() === 'MP');
    const hasRealLicense = effectiveLicenseNumber !== '' && !/^PENDING(-|$)/i.test(effectiveLicenseNumber);
    const explicitActive = active !== undefined ? (active === true || active === 'true') : undefined;
    let activateDoctorFromApproval = false;
    let resolvedArLicenseType: 'MN' | 'MP' | null = null;

    // 1b. When admin approves/updates AR sssValidationStatus via the doctor edit modal,
    // keep doctor_licenses and doctors.active synchronized with app_private.is_doctor_dispatch_approved()
    // so manually verified doctors never stay stuck in doctor_verification_pending.
    if (sssValidationStatus !== undefined && sssValidationStatus !== null && isArTarget) {
      const checkedAt = new Date().toISOString();
      const targetLicenseStatus =
        sssValidationStatus === 'valid' || sssValidationStatus === 'exempt'
          ? 'active'
          : sssValidationStatus === 'rejected'
            ? 'suspended'
            : 'inactive';

      const { data: existingLicenses, error: existingLicensesError } = await admin
        .from('doctor_licenses')
        .select('id, license_number, license_type, status')
        .eq('doctor_id', doctorId)
        .in('license_type', ['MN', 'MP']);

      if (existingLicensesError) throw existingLicensesError;

      const arRows = existingLicenses ?? [];
      if (targetLicenseStatus === 'active') {
        const exactMatches = hasRealLicense
          ? arRows.filter((row) => row.license_number.trim() === effectiveLicenseNumber)
          : [];
        const nonPendingRows = arRows.filter((row) => !/^PENDING(-|$)/i.test(row.license_number.trim()));
        const rowsToActivate = exactMatches.length > 0 ? exactMatches : nonPendingRows;

        if (rowsToActivate.length > 0) {
          const { error: activateError } = await admin
            .from('doctor_licenses')
            .update({ status: 'active', updated_at: checkedAt })
            .in('id', rowsToActivate.map((row) => row.id));
          if (activateError) throw activateError;

          const firstType = rowsToActivate[0]?.license_type;
          resolvedArLicenseType =
            firstType === 'MN' || firstType === 'MP'
              ? firstType
              : (effectiveJurisdiction ?? '').trim().toUpperCase() === 'CABA'
                ? 'MN'
                : 'MP';
          activateDoctorFromApproval = true;
        } else if (hasRealLicense) {
          const inferredType: 'MN' | 'MP' =
            doctor.license_type === 'MN' || doctor.license_type === 'MP'
              ? doctor.license_type
              : (effectiveJurisdiction ?? '').trim().toUpperCase() === 'CABA'
                ? 'MN'
                : 'MP';
          const { error: insertLicError } = await admin
            .from('doctor_licenses')
            .insert({
              doctor_id: doctorId,
              license_number: effectiveLicenseNumber,
              license_type: inferredType,
              province: effectiveJurisdiction,
              status: 'active',
              issued_by: effectiveEntity,
            });
          if (insertLicError) throw insertLicError;
          resolvedArLicenseType = inferredType;
          activateDoctorFromApproval = true;
        }
      } else if (arRows.length > 0) {
        const { error: deactivateError } = await admin
          .from('doctor_licenses')
          .update({ status: targetLicenseStatus, updated_at: checkedAt })
          .in('id', arRows.map((row) => row.id));
        if (deactivateError) throw deactivateError;
      }
    }

    // Apply audited country/QA mutation via RPC first, with graceful fallback
    if ((countryChanged || qaChanged) && validatedReason && auth.userId) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const rpcRes = await (admin as any).rpc('admin_update_account_country_qa', {
        p_target_user_id: userId,
        p_actor_user_id: auth.userId,
        p_reason: validatedReason,
        p_base_country_code: nextBaseCountry ?? null,
        p_care_country: nextCareCountry ?? null,
        p_is_qa: qaChanged ? isQa : null,
        p_qa_expires_at: qaChanged && isQa === true ? (qaExpiresAt || null) : null,
        p_preferred_locale: normalizedLocale ?? null,
      });

      if (rpcRes.error) {
        const isMissingFn =
          rpcRes.error.code === '42883' ||
          rpcRes.error.code === 'PGRST202' ||
          /admin_update_account_country_qa/i.test(String(rpcRes.error.message ?? ''));
        if (!isMissingFn) {
          throw rpcRes.error;
        }
        const fallbackProfilePatch: Record<string, unknown> = {};
        if (nextBaseCountry !== undefined) {
          fallbackProfilePatch.residence_country_code = nextBaseCountry;
          fallbackProfilePatch.base_country_code = nextBaseCountry;
          fallbackProfilePatch.base_country_source = 'admin';
        }
        if (normalizedLocale !== undefined) {
          fallbackProfilePatch.preferred_locale = normalizedLocale;
        }
        if (qaChanged) {
          fallbackProfilePatch.is_qa = isQa;
          fallbackProfilePatch.qa_marked_at = new Date().toISOString();
          fallbackProfilePatch.qa_marked_by = auth.userId;
          fallbackProfilePatch.qa_reason = validatedReason;
          fallbackProfilePatch.qa_expires_at = isQa ? (qaExpiresAt || null) : null;
        }
        if (Object.keys(fallbackProfilePatch).length > 0) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const fpRes = await (admin as any).from('profiles').update(fallbackProfilePatch).eq('user_id', userId);
          if (fpRes.error && isUndefinedColumnError(fpRes.error) && nextBaseCountry !== undefined) {
            await admin.from('profiles').update({ residence_country_code: nextBaseCountry }).eq('user_id', userId);
          } else if (fpRes.error) {
            throw fpRes.error;
          }
        }
        if (nextCareCountry !== undefined && nextCareCountry !== null) {
          const { error: careErr } = await admin
            .from('doctors')
            .update({ care_country: nextCareCountry })
            .eq('id', doctorId);
          if (careErr) throw careErr;
        }
        await admin.from('audit_logs').insert({
          user_id: auth.userId,
          action: 'admin_account_country_qa_updated',
          resource_type: 'profile',
          resource_id: userId,
          metadata: {
            actor_role: auth.role ?? 'admin',
            reason: validatedReason,
            old_base_country_code: currentBaseCountry,
            new_base_country_code: nextBaseCountry ?? currentBaseCountry,
            old_care_country: doctor.care_country ?? null,
            new_care_country: nextCareCountry ?? doctor.care_country ?? null,
            old_is_qa: Boolean(currentProfile.is_qa),
            new_is_qa: qaChanged ? isQa : Boolean(currentProfile.is_qa),
            qa_expires_at: qaChanged && isQa ? (qaExpiresAt || null) : null,
          },
        });
      }
    }

    // 2. Update profiles table
    const profileUpdates: Record<string, string | null | undefined> = {};
    if (firstName !== undefined) profileUpdates.first_name = firstName;
    if (lastName !== undefined) profileUpdates.last_name = lastName;
    if (phone !== undefined) profileUpdates.phone = phone;
    if (profileRole !== undefined) profileUpdates.role = profileRole;
    if (sssValidationStatus !== undefined) {
      profileUpdates.sss_validation_status = sssValidationStatus;
      profileUpdates.sss_last_checked_at = new Date().toISOString();
    }
    if (matriculaNacional !== undefined) profileUpdates.matricula_nacional = matriculaNacional;
    if (especialidadRegistrada !== undefined) profileUpdates.especialidad_registrada = especialidadRegistrada;
    if (normalizedLocale !== undefined && !countryChanged && !qaChanged) {
      profileUpdates.preferred_locale = normalizedLocale;
    }

    if (Object.keys(profileUpdates).length > 0) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let { error: profileErr } = await (admin as any)
        .from('profiles')
        .update(profileUpdates)
        .eq('user_id', userId);

      if (profileErr && isUndefinedColumnError(profileErr)) {
        const { preferred_locale: _omit, ...legacyUpdates } = profileUpdates;
        if (Object.keys(legacyUpdates).length > 0) {
          const legacyRes = await admin.from('profiles').update(legacyUpdates as never).eq('user_id', userId);
          profileErr = legacyRes.error;
        } else {
          profileErr = null;
        }
      }

      if (profileErr) {
        logger.error('[api/admin/doctors/[id]] Profile update failed', profileErr);
        throw profileErr;
      }
    }

    // 3. Update doctors table
    const doctorUpdates: Record<string, string | number | boolean | string[] | null | undefined> = {};
    if (specialty !== undefined) doctorUpdates.specialty = specialty;
    if (subspecialty !== undefined) doctorUpdates.subspecialty = subspecialty;
    if (licenseNumber !== undefined) doctorUpdates.license_number = licenseNumber;
    if (yearsExperience !== undefined) doctorUpdates.years_experience = parseInt(yearsExperience, 10);
    if (consultationFee !== undefined) doctorUpdates.consultation_fee = parseFloat(consultationFee);
    if (enrollmentEntity !== undefined) doctorUpdates.enrollment_entity = enrollmentEntity;
    if (enrollmentJurisdiction !== undefined) doctorUpdates.enrollment_jurisdiction = enrollmentJurisdiction;
    if (professionalAddress !== undefined) doctorUpdates.professional_address = professionalAddress;
    if (payoutCbu !== undefined) doctorUpdates.payout_cbu = payoutCbu;
    if (payoutAlias !== undefined) doctorUpdates.payout_alias = payoutAlias;
    if (bio !== undefined) doctorUpdates.bio = bio;
    if (languages !== undefined) {
      doctorUpdates.languages = Array.isArray(languages) ? languages : (languages ? [languages] : []);
    }
    if (explicitActive !== undefined) {
      doctorUpdates.active = explicitActive;
    } else if (activateDoctorFromApproval && doctor.active !== true) {
      doctorUpdates.active = true;
    }
    if (
      resolvedArLicenseType &&
      doctor.license_type !== 'MN' &&
      doctor.license_type !== 'MP'
    ) {
      doctorUpdates.license_type = resolvedArLicenseType;
    }

    if (Object.keys(doctorUpdates).length > 0) {
      const { error: doctorErr } = await admin
        .from('doctors')
        .update(doctorUpdates as never)
        .eq('id', doctorId);

      if (doctorErr) {
        logger.error('[api/admin/doctors/[id]] Doctor update failed', doctorErr);
        throw doctorErr;
      }
    }

    logger.info('[api/admin/doctors/[id]] Doctor updated successfully', { doctorId, userId });

    // 4. Fetch the fully joined record and return
    const { data: finalDoctor, error: finalFetchErr } = await admin
      .from('doctors')
      .select(`
        id,
        user_id,
        specialty,
        subspecialty,
        license_number,
        years_experience,
        consultation_fee,
        refeps_id,
        enrollment_entity,
        enrollment_jurisdiction,
        professional_address,
        payout_cbu,
        payout_alias,
        signature_image_url,
        stamp_image_url,
        bio,
        languages,
        active,
        care_country,
        license_type,
        uf_brazil,
        created_at,
        updated_at,
        profile:profiles!inner(
          user_id,
          first_name,
          last_name,
          email,
          phone,
          avatar_url,
          role,
          sss_validation_status,
          sss_last_checked_at,
          especialidad_registrada,
          matricula_nacional
        )
      `)
      .eq('id', doctorId)
      .single();

    if (finalFetchErr) throw finalFetchErr;

    return jsonOk({
      ...finalDoctor,
      base_country: nextBaseCountry ?? currentBaseCountry,
      preferred_locale: normalizedLocale ?? currentProfile.preferred_locale ?? null,
      is_qa: qaChanged ? isQa : Boolean(currentProfile.is_qa),
    });
  } catch (err) {
    const details = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    logger.error(`[api/admin/doctors/[id]] PUT failed for doctorId ${doctorId}`, { details });
    return internalError('failed to update doctor', details);
  }
};

export const DELETE: APIRoute = async ({ params, request, locals }) => {
  const doctorId = params.id;
  if (!doctorId) return badRequest('doctorId parameter is required');

  const admin = createAstroAdminClient(locals.runtime?.env);
  const auth = await assertAdmin(request, admin, locals);
  if (!auth.ok) return unauthorized('admin role required');

  const url = new URL(request.url);
  const mode = url.searchParams.get('mode') || 'soft';

  try {
    const { data: doctor, error: fetchErr } = await admin
      .from('doctors')
      .select('user_id')
      .eq('id', doctorId)
      .maybeSingle();

    if (fetchErr) throw fetchErr;
    if (!doctor) return badRequest('doctor not found');

    const userId = doctor.user_id;

    if (mode === 'hard') {
      logger.info(`[api/admin/doctors/[id]] Attempting hard delete for doctorId ${doctorId}`);

      const { error: deleteErr } = await admin
        .from('doctors')
        .delete()
        .eq('id', doctorId);

      if (deleteErr) {
        logger.warn(`[api/admin/doctors/[id]] Hard delete failed due to constraints. Falling back to soft delete.`, deleteErr);

        const { error: softErr } = await admin
          .from('doctors')
          .update({ active: false })
          .eq('id', doctorId);

        if (softErr) throw softErr;

        return jsonOk({
          success: true,
          mode: 'soft',
          message: 'Hard delete failed due to constraints; doctor was successfully deactivated (Soft Delete).',
        });
      }

      await admin
        .from('profiles')
        .update({ role: 'patient' })
        .eq('user_id', userId);

      return jsonOk({
        success: true,
        mode: 'hard',
        message: 'Doctor record permanently deleted and role demoted successfully.',
      });
    } else {
      logger.info(`[api/admin/doctors/[id]] Performing soft delete for doctorId ${doctorId}`);

      const { error: softErr } = await admin
        .from('doctors')
        .update({ active: false })
        .eq('id', doctorId);

      if (softErr) throw softErr;

      return jsonOk({
        success: true,
        mode: 'soft',
        message: 'Doctor successfully deactivated.',
      });
    }
  } catch (err) {
    const details = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    logger.error(`[api/admin/doctors/[id]] DELETE failed for doctorId ${doctorId}`, { details });
    return internalError('failed to deactivate/delete doctor', details);
  }
};
