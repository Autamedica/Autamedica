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
  const patientId = params.id;
  if (!patientId) return badRequest('Patient ID is required');

  const admin = createAstroAdminClient(locals.runtime?.env);
  const auth = await assertAdmin(request, admin, locals);
  if (!auth.ok) return unauthorized('admin role required');

  try {
    const body = await request.json();
    const {
      firstName,
      lastName,
      email,
      phone,
      dni,
      cuil,
      gender,
      birthDate,
      address,
      insuranceInfo,
      active,
      sssValidationStatus,
      baseCountry,
      careCountry,
      preferredLocale,
      isQa,
      qaExpiresAt,
      changeReason,
    } = body;

    // 1. Fetch patient to get user_id and current care_country
    const { data: patient, error: findErr } = await admin
      .from('patients')
      .select('user_id, care_country')
      .eq('id', patientId)
      .maybeSingle();

    if (findErr || !patient || !patient.user_id) {
      return badRequest('patient not found');
    }

    const userId = patient.user_id;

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

    const validatedBase = baseCountry !== undefined ? validateAdminCountryInput(baseCountry) : { ok: true, value: undefined as string | null | undefined };
    if (!validatedBase.ok) {
      return badRequest(validatedBase.error ?? 'invalid_iso_country_code');
    }

    const nextCareCountry = careCountry !== undefined ? normalizeCareCountry(careCountry) : undefined;
    if (careCountry !== undefined && careCountry !== null && careCountry !== '' && !nextCareCountry) {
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
      (nextCareCountry !== undefined && nextCareCountry !== (patient.care_country ?? null));
    const qaChanged =
      typeof isQa === 'boolean' && isQa !== Boolean(currentProfile.is_qa);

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

    // 2. Apply audited country/QA mutation via RPC when available, with safe fallback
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
        // Fallback when migration RPC is not yet deployed in the target environment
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
            .from('patients')
            .update({ care_country: nextCareCountry })
            .eq('id', patientId);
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
            old_care_country: patient.care_country ?? null,
            new_care_country: nextCareCountry ?? patient.care_country ?? null,
            old_is_qa: Boolean(currentProfile.is_qa),
            new_is_qa: qaChanged ? isQa : Boolean(currentProfile.is_qa),
            qa_expires_at: qaChanged && isQa ? (qaExpiresAt || null) : null,
          },
        });
      }
    }

    // 3. Update profile descriptive fields
    const profileUpdates: Record<string, unknown> = {};
    if (firstName !== undefined) profileUpdates.first_name = firstName;
    if (lastName !== undefined) profileUpdates.last_name = lastName;
    if (email !== undefined) profileUpdates.email = email;
    if (phone !== undefined) profileUpdates.phone = phone || null;
    if (sssValidationStatus !== undefined) profileUpdates.sss_validation_status = sssValidationStatus || 'pending';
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
      if (profileErr) throw profileErr;
    }

    // 4. Update patient descriptive fields (skip empty PATCH to avoid PostgREST empty update errors)
    const patientUpdates: Record<string, unknown> = {};
    if (dni !== undefined) patientUpdates.dni = dni || null;
    if (cuil !== undefined) patientUpdates.cuil = cuil || null;
    if (gender !== undefined) patientUpdates.gender = gender || null;
    if (birthDate !== undefined) patientUpdates.birth_date = birthDate || null;
    if (address !== undefined) patientUpdates.address = address || null;
    if (insuranceInfo !== undefined) patientUpdates.insurance_info = insuranceInfo || null;
    if (active !== undefined) patientUpdates.active = active ?? true;

    const { data: updatedPatient, error: patientErr } =
      Object.keys(patientUpdates).length > 0
        ? await admin
            .from('patients')
            .update(patientUpdates as never)
            .eq('id', patientId)
            .select('*')
            .single()
        : await admin
            .from('patients')
            .select('*')
            .eq('id', patientId)
            .single();

    if (patientErr) throw patientErr;

    // 5. Update auth user email if changed
    if (email) {
      await admin.auth.admin.updateUserById(userId, { email });
    }

    return jsonOk({
      id: updatedPatient.id,
      userId,
      firstName,
      lastName,
      email,
      phone,
      dni: updatedPatient.dni,
      cuil: updatedPatient.cuil,
      gender: updatedPatient.gender,
      birthDate: updatedPatient.birth_date,
      address: updatedPatient.address,
      insuranceInfo: updatedPatient.insurance_info,
      active: updatedPatient.active,
      sssValidationStatus,
      baseCountry: nextBaseCountry ?? currentBaseCountry,
      careCountry: updatedPatient.care_country ?? nextCareCountry ?? null,
      preferredLocale: normalizedLocale ?? currentProfile.preferred_locale ?? null,
      isQa: qaChanged ? isQa : Boolean(currentProfile.is_qa),
      qaReason: qaChanged ? validatedReason : null,
    });
  } catch (err) {
    const details = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    logger.error(`[api/admin/patients/${patientId}] PUT failed`, { details });
    return internalError('failed to update patient', details);
  }
};

export const DELETE: APIRoute = async ({ params, request, locals }) => {
  const patientId = params.id;
  if (!patientId) return badRequest('Patient ID is required');

  const admin = createAstroAdminClient(locals.runtime?.env);
  const auth = await assertAdmin(request, admin, locals);
  if (!auth.ok) return unauthorized('admin role required');

  try {
    const { data: patient, error: findErr } = await admin
      .from('patients')
      .select('user_id')
      .eq('id', patientId)
      .maybeSingle();

    if (findErr || !patient) {
      return badRequest('patient not found');
    }

    const userId = patient.user_id;

    const { error: patientErr } = await admin
      .from('patients')
      .delete()
      .eq('id', patientId);

    if (patientErr) throw patientErr;

    const { error: profileErr } = await admin
      .from('profiles')
      .delete()
      .eq('user_id', userId);

    if (profileErr) throw profileErr;

    const { error: authErr } = await admin.auth.admin.deleteUser(userId);
    if (authErr) {
      logger.warn(`[api/admin/patients/${patientId}] Failed to delete auth user, keeping profile deleted`, authErr);
    }

    return jsonOk({ success: true });
  } catch (err) {
    const details = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    logger.error(`[api/admin/patients/${patientId}] DELETE failed`, { details });
    return internalError('failed to delete patient', details);
  }
};
