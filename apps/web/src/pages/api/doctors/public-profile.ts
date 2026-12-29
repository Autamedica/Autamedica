import type { APIRoute } from 'astro';
import { createAstroAdminClient } from '@/lib/supabase';
import { DOCTOR_ROLES, isAuthed, withAuthRole } from '@/lib/api-auth';
import {
  DOCTOR_SOCIAL_NETWORKS,
  formatSocialUrlErrorMessage,
  readDoctorSocialLinksRecord,
  validateDoctorSocialLinksInput,
  type DoctorSocialLinks,
  type DoctorSocialNetwork,
  type StoredDoctorSocialLinksRecord,
} from '@/lib/doctors/public-social-links';
import { logger } from '@autamedica/shared';

const EDITABLE_ARRAYS = [
  'education',
  'certifications',
  'clinical_focus_areas',
  'professional_experience',
  'academic_activity',
] as const;

type EditableArrayKey = (typeof EDITABLE_ARRAYS)[number];

function isProfileSchemaPending(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { code?: string; message?: string; details?: string };
  const text = [candidate.message, candidate.details].filter(Boolean).join(' ').toLowerCase();
  return candidate.code === '42703'
    || candidate.code === 'PGRST204'
    || (text.includes('column') && text.includes('does not exist'));
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store' },
  });
}

function parseLines(value: unknown, maxItems: number, maxLength: number): string[] | null {
  if (typeof value === 'string') {
    const entries = value.split('\n').map((entry) => entry.trim()).filter(Boolean);
    if (entries.length > maxItems || entries.some((entry) => entry.length > maxLength)) return null;
    return entries;
  }
  if (Array.isArray(value)) {
    if (value.length > maxItems || value.some((entry) => typeof entry !== 'string' || entry.trim().length > maxLength)) {
      return null;
    }
    return value.map((entry) => String(entry).trim()).filter(Boolean);
  }
  return null;
}

function isTablePending(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { code?: string; message?: string; details?: string };
  const text = [candidate.message, candidate.details].filter(Boolean).join(' ').toLowerCase();
  return candidate.code === '42P01'
    || candidate.code === 'PGRST205'
    || (text.includes('relation') && text.includes('does not exist'));
}

const DOCTOR_PROFILE_BASE_COLUMNS =
  'id,care_country,uf_brazil,enrollment_jurisdiction,specialty,subspecialty,bio,years_experience,education,certifications,clinical_focus_areas,professional_experience,academic_activity,public_profile_enabled,public_profile_accepts_consultations,public_profile_headline,public_profile_published_at,public_profile_updated_at';
const DOCTOR_PROFILE_EXTENDED_COLUMNS =
  `${DOCTOR_PROFILE_BASE_COLUMNS},public_profile_opt_out,public_profile_opt_out_at`;
const DOCTOR_PROFILE_FULL_COLUMNS =
  `${DOCTOR_PROFILE_EXTENDED_COLUMNS},public_profile_slug`;
const DOCTOR_PATCH_BASE_COLUMNS =
  'id,public_profile_enabled,public_profile_accepts_consultations,public_profile_headline,public_profile_published_at,public_profile_updated_at,bio,years_experience,education,certifications,clinical_focus_areas,professional_experience,academic_activity';
const DOCTOR_PATCH_EXTENDED_COLUMNS =
  `${DOCTOR_PATCH_BASE_COLUMNS},public_profile_opt_out,public_profile_opt_out_at`;
const DOCTOR_PATCH_FULL_COLUMNS =
  `${DOCTOR_PATCH_EXTENDED_COLUMNS},public_profile_slug`;

function errorMentionsColumn(error: unknown, columnName: string): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { message?: string; details?: string };
  return [candidate.message, candidate.details]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .includes(columnName.toLowerCase());
}

// Supabase's generated Database types predate the additive migration on this branch.
// The route uses a server-only admin client and a strictly allowlisted column set.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function getDoctor(admin: any, userId: string) {
  const full = await admin
    .from('doctors')
    .select(DOCTOR_PROFILE_FULL_COLUMNS)
    .eq('user_id', userId)
    .maybeSingle();
  if (!full.error || !isProfileSchemaPending(full.error)) {
    return full;
  }

  if (errorMentionsColumn(full.error, 'public_profile_slug')) {
    const extended = await admin
      .from('doctors')
      .select(DOCTOR_PROFILE_EXTENDED_COLUMNS)
      .eq('user_id', userId)
      .maybeSingle();
    if (!extended.error || !isProfileSchemaPending(extended.error)) {
      return extended;
    }
  }

  return admin
    .from('doctors')
    .select(DOCTOR_PROFILE_BASE_COLUMNS)
    .eq('user_id', userId)
    .maybeSingle();
}

async function readDoctorSocialMetadata(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  authUser: { id: string; app_metadata?: Record<string, unknown> | null },
): Promise<{
  existingAppMetadata: Record<string, unknown>;
  socialRecord: StoredDoctorSocialLinksRecord;
}> {
  let appMetadata: Record<string, unknown> =
    authUser.app_metadata && typeof authUser.app_metadata === 'object'
      ? { ...authUser.app_metadata }
      : {};

  if (typeof admin?.auth?.admin?.getUserById === 'function') {
    const { data: userLookup, error: userError } = await admin.auth.admin.getUserById(authUser.id);
    if (!userError && userLookup?.user?.app_metadata && typeof userLookup.user.app_metadata === 'object') {
      appMetadata = { ...(userLookup.user.app_metadata as Record<string, unknown>) };
    }
  }

  return {
    existingAppMetadata: appMetadata,
    socialRecord: readDoctorSocialLinksRecord(appMetadata),
  };
}

export const GET: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, DOCTOR_ROLES, locals);
  if (!isAuthed(auth)) return auth;

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const admin = createAstroAdminClient(locals.runtime?.env) as any;
    const { data, error } = await getDoctor(admin, auth.user.id);
    if (error) throw error;
    if (!data) {
      const correlationId = crypto.randomUUID();
      logger.warn('[api/doctors/public-profile] GET doctor_profile_not_found', {
        correlationId,
        userId: auth.user.id,
      });
      return jsonResponse({
        error: 'doctor_profile_not_found',
        correlationId,
        recovery: {
          action: 'complete_profile',
          href: '/doctors/perfil',
          actor: 'doctor',
        },
      }, 404);
    }

    const { data: profile, error: profileError } = await admin
      .from('profiles')
      .select('first_name,last_name,avatar_url')
      .eq('user_id', auth.user.id)
      .maybeSingle();
    if (profileError) throw profileError;

    const { data: licenseRows, error: licenseError } = await admin
      .from('doctor_licenses')
      .select('license_type,license_number,cfm_validation_status')
      .eq('doctor_id', data.id)
      .eq('status', 'active');
    if (licenseError && !isTablePending(licenseError)) throw licenseError;

    const verifiedLicenses = (Array.isArray(licenseRows) ? licenseRows : [])
      .filter((row: { license_type?: string; cfm_validation_status?: string }) => (
        (data.care_country === 'AR' && (row.license_type === 'MN' || row.license_type === 'MP'))
        || (data.care_country === 'BR' && row.license_type === 'CRM' && row.cfm_validation_status === 'valid')
      ))
      .map((row: { license_type?: string; license_number?: string }) => ({
        license_type: row.license_type ?? null,
        license_number: row.license_number ?? null,
      }));

    const { count: validationsCount, error: validationsError } = await admin
      .from('vademecum_interaction_validations')
      .select('id', { count: 'exact', head: true })
      .eq('doctor_id', data.id)
      .eq('status', 'active')
      .eq('abuse_flag_active', false);
    if (validationsError && !isTablePending(validationsError)) {
      logger.warn('[api/doctors/public-profile] vademecum count unavailable', { error: validationsError });
    }

    const { socialRecord } = await readDoctorSocialMetadata(
      admin,
      auth.user as { id: string; app_metadata?: Record<string, unknown> | null },
    );

    return jsonResponse({
      data: {
        id: data.id,
        care_country: data.care_country,
        uf_brazil: data.care_country === 'BR' ? data.uf_brazil ?? null : null,
        enrollment_jurisdiction: data.care_country === 'AR' ? data.enrollment_jurisdiction ?? null : null,
        licenses: verifiedLicenses,
        vademecum_validations_count: validationsError ? 0 : (validationsCount ?? 0),
        first_name: profile?.first_name ?? null,
        last_name: profile?.last_name ?? null,
        avatar_url: profile?.avatar_url ?? null,
        specialty: data.specialty,
        subspecialty: data.subspecialty,
        bio: data.bio,
        years_experience: data.years_experience,
        education: data.education,
        certifications: data.certifications,
        clinical_focus_areas: data.clinical_focus_areas,
        professional_experience: data.professional_experience,
        academic_activity: data.academic_activity,
        public_profile_enabled: data.public_profile_enabled,
        public_profile_slug: data.public_profile_slug ?? null,
        public_profile_opt_out: Boolean(data.public_profile_opt_out),
        public_profile_opt_out_at: data.public_profile_opt_out_at ?? null,
        public_profile_accepts_consultations: data.public_profile_accepts_consultations,
        public_profile_headline: data.public_profile_headline,
        public_profile_published_at: data.public_profile_published_at,
        public_profile_updated_at: data.public_profile_updated_at,
        social_links: {
          facebook: socialRecord.facebook,
          linkedin: socialRecord.linkedin,
          instagram: socialRecord.instagram,
        },
        social_links_public_consent: socialRecord.public_consent,
      },
    });
  } catch (error) {
    if (isProfileSchemaPending(error)) {
      return jsonResponse({ error: 'public_profile_schema_pending' }, 503);
    }
    logger.error('[api/doctors/public-profile] GET failed', error);
    return jsonResponse({ error: 'internal_error' }, 500);
  }
};

export const PATCH: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, DOCTOR_ROLES, locals);
  if (!isAuthed(auth)) return auth;

  try {
    const body: unknown = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return jsonResponse({ error: 'invalid_body' }, 400);
    }
    const input = body as Record<string, unknown>;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const admin = createAstroAdminClient(locals.runtime?.env) as any;
    const { data: doctor, error: doctorError } = await getDoctor(admin, auth.user.id);
    if (doctorError) throw doctorError;
    if (!doctor) {
      const correlationId = crypto.randomUUID();
      logger.warn('[api/doctors/public-profile] PATCH doctor_profile_not_found', {
        correlationId,
        userId: auth.user.id,
      });
      return jsonResponse({
        error: 'doctor_profile_not_found',
        correlationId,
        recovery: {
          action: 'complete_profile',
          href: '/doctors/perfil',
          actor: 'doctor',
        },
      }, 404);
    }

    if (
      ('doctor_id' in input && input.doctor_id !== undefined && input.doctor_id !== doctor.id)
      || ('user_id' in input && input.user_id !== undefined && input.user_id !== auth.user.id)
    ) {
      return jsonResponse({ error: 'forbidden_doctor_scope' }, 403);
    }

    const patch: Record<string, unknown> = {};
    const limits: Record<EditableArrayKey, { maxItems: number; maxLength: number }> = {
      education: { maxItems: 30, maxLength: 240 },
      certifications: { maxItems: 30, maxLength: 240 },
      clinical_focus_areas: { maxItems: 20, maxLength: 120 },
      professional_experience: { maxItems: 30, maxLength: 240 },
      academic_activity: { maxItems: 30, maxLength: 240 },
    };

    if ('bio' in input) {
      if (input.bio !== null && typeof input.bio !== 'string') {
        return jsonResponse({ error: 'invalid_bio' }, 400);
      }
      const bio = typeof input.bio === 'string' ? input.bio.trim() : null;
      if (bio && bio.length > 2000) return jsonResponse({ error: 'invalid_bio' }, 400);
      patch.bio = bio;
    }

    if ('public_profile_headline' in input) {
      if (input.public_profile_headline !== null && typeof input.public_profile_headline !== 'string') {
        return jsonResponse({ error: 'invalid_public_profile_headline' }, 400);
      }
      const headline = typeof input.public_profile_headline === 'string'
        ? input.public_profile_headline.trim()
        : null;
      if (headline && headline.length > 160) {
        return jsonResponse({ error: 'invalid_public_profile_headline' }, 400);
      }
      patch.public_profile_headline = headline || null;
    }

    if ('years_experience' in input) {
      const years = input.years_experience;
      if (years === null || years === '') {
        patch.years_experience = null;
      } else if (
        typeof years !== 'number'
        || !Number.isInteger(years)
        || years < 0
        || years > 70
      ) {
        return jsonResponse({ error: 'invalid_years_experience' }, 400);
      } else {
        patch.years_experience = years;
      }
    }

    for (const key of EDITABLE_ARRAYS) {
      if (key in input) {
        const parsed = parseLines(input[key], limits[key].maxItems, limits[key].maxLength);
        if (!parsed) return jsonResponse({ error: `invalid_${key}` }, 400);
        patch[key] = parsed;
      }
    }

    const supportsOptOutColumns = 'public_profile_opt_out' in doctor;
    const supportsSlugColumn = 'public_profile_slug' in doctor;
    const currentEnabled = Boolean(doctor.public_profile_enabled);
    let unchangedVisibilityOnly = false;

    if (typeof input.public_profile_enabled === 'boolean') {
      if (input.public_profile_enabled !== currentEnabled) {
        patch.public_profile_enabled = input.public_profile_enabled;
        patch.public_profile_updated_by = auth.user.id;
      } else {
        unchangedVisibilityOnly = true;
      }
    }

    if (typeof input.public_profile_opt_out === 'boolean') {
      patch.public_profile_opt_out = input.public_profile_opt_out;
      patch.public_profile_updated_by = auth.user.id;
      if (input.public_profile_opt_out) {
        patch.public_profile_enabled = false;
      }
    }

    if (typeof input.public_profile_accepts_consultations === 'boolean') {
      patch.public_profile_accepts_consultations = input.public_profile_accepts_consultations;
    }

    const hasSocialLinksInput = 'social_links' in input;
    const hasSocialConsentInput = 'social_links_public_consent' in input;
    let validatedSocialPatch: Partial<DoctorSocialLinks> | null = null;
    let nextSocialConsent: boolean | null = null;

    if (hasSocialLinksInput) {
      if (
        !input.social_links
        || typeof input.social_links !== 'object'
        || Array.isArray(input.social_links)
      ) {
        return jsonResponse({ error: 'invalid_social_links' }, 400);
      }
      const socialCheck = validateDoctorSocialLinksInput(
        input.social_links as Record<string, unknown>,
      );
      if (!socialCheck.ok) {
        const fieldErrors: Partial<Record<DoctorSocialNetwork, string>> = {};
        for (const [net, code] of Object.entries(socialCheck.errors)) {
          if (code) {
            fieldErrors[net as DoctorSocialNetwork] = formatSocialUrlErrorMessage(
              net as DoctorSocialNetwork,
              code,
              false,
            );
          }
        }
        return jsonResponse({
          error: `invalid_social_link_${socialCheck.firstError.network}`,
          code: socialCheck.firstError.code,
          network: socialCheck.firstError.network,
          message: formatSocialUrlErrorMessage(
            socialCheck.firstError.network,
            socialCheck.firstError.code,
            false,
          ),
          field_errors: fieldErrors,
        }, 400);
      }
      validatedSocialPatch = socialCheck.links;
    }

    if (hasSocialConsentInput) {
      if (typeof input.social_links_public_consent !== 'boolean') {
        return jsonResponse({ error: 'invalid_social_links_public_consent' }, 400);
      }
      nextSocialConsent = input.social_links_public_consent;
    }

    const hasDoctorTableChanges = Object.keys(patch).length > 0;
    const hasSocialChanges = validatedSocialPatch !== null || nextSocialConsent !== null;

    if (!hasDoctorTableChanges && !hasSocialChanges) {
      if (unchangedVisibilityOnly) {
        return jsonResponse({ data: doctor });
      }
      return jsonResponse({ error: 'no_editable_fields' }, 400);
    }

    let updatedDoctor = doctor;
    if (hasDoctorTableChanges) {
      const selectColumns = supportsOptOutColumns && supportsSlugColumn
        ? DOCTOR_PATCH_FULL_COLUMNS
        : supportsOptOutColumns
          ? DOCTOR_PATCH_EXTENDED_COLUMNS
          : DOCTOR_PATCH_BASE_COLUMNS;

      const { data: updated, error: updateError } = await admin
        .from('doctors')
        .update(patch)
        .eq('id', doctor.id)
        .eq('user_id', auth.user.id)
        .select(selectColumns)
        .single();
      if (updateError) throw updateError;
      updatedDoctor = updated;
    }

    let persistedSocial: StoredDoctorSocialLinksRecord | null = null;
    if (hasSocialChanges) {
      if (typeof admin?.auth?.admin?.updateUserById !== 'function') {
        return jsonResponse({
          error: 'social_links_persistence_unavailable',
          details: 'Admin auth client updateUserById is unavailable',
        }, 503);
      }

      const { existingAppMetadata, socialRecord: currentSocial } = await readDoctorSocialMetadata(
        admin,
        auth.user as { id: string; app_metadata?: Record<string, unknown> | null },
      );
      const nowIso = new Date().toISOString();
      const resolvedConsent = nextSocialConsent ?? currentSocial.public_consent;
      const consentChanged = resolvedConsent !== currentSocial.public_consent;
      const nextRecord: StoredDoctorSocialLinksRecord = {
        facebook: validatedSocialPatch && 'facebook' in validatedSocialPatch
          ? (validatedSocialPatch.facebook ?? null)
          : currentSocial.facebook,
        linkedin: validatedSocialPatch && 'linkedin' in validatedSocialPatch
          ? (validatedSocialPatch.linkedin ?? null)
          : currentSocial.linkedin,
        instagram: validatedSocialPatch && 'instagram' in validatedSocialPatch
          ? (validatedSocialPatch.instagram ?? null)
          : currentSocial.instagram,
        public_consent: resolvedConsent,
        consent_updated_at: consentChanged ? nowIso : currentSocial.consent_updated_at,
        updated_at: nowIso,
      };

      const { error: authUpdateError } = await admin.auth.admin.updateUserById(auth.user.id, {
        app_metadata: {
          ...existingAppMetadata,
          public_social_links: nextRecord,
        },
      });
      if (authUpdateError) {
        const details = `${authUpdateError.name ?? 'AuthError'}: ${authUpdateError.message ?? String(authUpdateError)}`;
        logger.error('[api/doctors/public-profile] Failed to persist social links', {
          userId: auth.user.id,
          doctorId: doctor.id,
          details,
        });
        return jsonResponse({ error: 'social_links_save_failed', details }, 500);
      }

      persistedSocial = nextRecord;

      try {
        const auditTable = admin.from('audit_logs');
        if (typeof auditTable?.insert === 'function') {
          await auditTable.insert({
            user_id: auth.user.id,
            action: 'doctor_public_social_links_updated',
            resource_type: 'doctors',
            resource_id: doctor.id,
            metadata: {
              networks_configured: DOCTOR_SOCIAL_NETWORKS.filter((net) => Boolean(nextRecord[net])),
              public_consent: nextRecord.public_consent,
              updated_at: nowIso,
            },
          });
        }
      } catch (auditErr) {
        logger.warn('[api/doctors/public-profile] social links audit log failed', {
          userId: auth.user.id,
          doctorId: doctor.id,
          error: auditErr instanceof Error ? auditErr.message : String(auditErr),
        });
      }
    }

    return jsonResponse({
      data: persistedSocial
        ? {
            ...updatedDoctor,
            social_links: {
              facebook: persistedSocial.facebook,
              linkedin: persistedSocial.linkedin,
              instagram: persistedSocial.instagram,
            },
            social_links_public_consent: persistedSocial.public_consent,
          }
        : updatedDoctor,
    });
  } catch (error) {
    if (isProfileSchemaPending(error)) {
      return jsonResponse({ error: 'public_profile_schema_pending' }, 503);
    }
    logger.error('[api/doctors/public-profile] PATCH failed', error);
    return jsonResponse({ error: 'internal_error' }, 500);
  }
};
