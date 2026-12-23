import type { APIRoute } from 'astro';
import type { Database } from '@autamedica/types';
import { logger } from '@autamedica/shared';
import { createAstroAdminClient } from '@/lib/supabase';
import { badRequest, forbidden, internalError, jsonOk, unauthorized } from '@/lib/api-helpers';
import {
  buildScopedCsvExport,
  canMutateCountryOrQa,
  classifyAccountQa,
  classifyAccountSanitation,
  extractDoctorHabilitations,
  isUndefinedColumnError,
  matchesQaScope,
  normalizeCareCountry,
  normalizePreferredLocale,
  normalizeQaScope,
  resolveDoctorDimensions,
  summarizeSanitation,
  validateAdminCountryInput,
  validateAdminMutationReason,
  type AuditHistoryEntry,
} from '@/lib/admin/country-qa-governance';

export const prerender = false;

type AdminDoctorLicenseRecord = {
  id: string;
  doctor_id: string;
  license_number: string;
  license_type: string;
  province: string | null;
  uf_brazil: string | null;
  status: string;
  cfm_validation_status: string | null;
  cfm_last_checked_at: string | null;
  cfm_evidence_path: string | null;
  cfm_review_notes: string | null;
  cfm_reviewed_by: string | null;
  cfm_reviewed_at: string | null;
  cfm_evidence_url?: string | null;
};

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

const EXTENDED_DOCTOR_SELECT = `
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
  care_country_source,
  timezone,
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
    matricula_nacional,
    nationality_country_code,
    residence_country_code,
    base_country_code,
    base_country_source,
    preferred_locale,
    is_qa,
    qa_reason,
    qa_marked_at,
    qa_expires_at
  )
`;

const LEGACY_DOCTOR_SELECT = `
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
  timezone,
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
    matricula_nacional,
    nationality_country_code,
    residence_country_code
  )
`;

function summarizeAuditRow(row: {
  id: string;
  action: string;
  user_id: string | null;
  created_at: string;
  metadata: Record<string, unknown> | null;
}): AuditHistoryEntry {
  const meta = row.metadata ?? {};
  const parts: string[] = [];
  if (meta.old_base_country_code !== undefined || meta.new_base_country_code !== undefined) {
    parts.push(`País base: ${String(meta.old_base_country_code ?? '—')} → ${String(meta.new_base_country_code ?? '—')}`);
  }
  if (meta.old_care_country !== undefined || meta.new_care_country !== undefined) {
    parts.push(`Mercado clínico: ${String(meta.old_care_country ?? '—')} → ${String(meta.new_care_country ?? '—')}`);
  }
  if (meta.old_is_qa !== undefined || meta.new_is_qa !== undefined) {
    parts.push(`QA: ${String(meta.old_is_qa ?? false)} → ${String(meta.new_is_qa ?? false)}`);
  }
  return {
    id: row.id,
    action: row.action,
    createdAt: row.created_at,
    actorUserId: row.user_id,
    reason: typeof meta.reason === 'string' ? meta.reason : null,
    summary: parts.length > 0 ? parts.join(' · ') : row.action,
  };
}

export const GET: APIRoute = async ({ request, locals }) => {
  const admin = createAstroAdminClient(locals.runtime?.env);
  const auth = await assertAdmin(request, admin, locals);
  if (!auth.ok) return unauthorized('admin role required');

  try {
    const url = new URL(request.url);
    const qaScope = normalizeQaScope(url.searchParams.get('qaScope'));
    const countryFilter = (url.searchParams.get('country') || 'all').trim().toUpperCase();
    const localeFilter = (url.searchParams.get('locale') || 'all').trim().toLowerCase();
    const format = (url.searchParams.get('format') || 'json').trim().toLowerCase();
    const withMeta = url.searchParams.get('withMeta') === '1';

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let { data: doctors, error } = await (admin as any)
      .from('doctors')
      .select(EXTENDED_DOCTOR_SELECT)
      .order('created_at', { ascending: false });

    if (error && isUndefinedColumnError(error)) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const fallback = await (admin as any)
        .from('doctors')
        .select(LEGACY_DOCTOR_SELECT)
        .order('created_at', { ascending: false });
      doctors = fallback.data;
      error = fallback.error;
    }

    if (error) throw error;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const doctorList = (doctors || []) as any[];
    const doctorIds = doctorList.map((doc) => doc.id);
    const userIds = doctorList
      .map((doc) => doc.user_id)
      .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0);

    type Evidence = Database['public']['Functions']['admin_license_verification_monitoring']['Returns'][number];
    const evidence = new Map<string, Evidence>();
    const doctorsWithAvailability = new Set<string>();
    const doctorsWithActiveSubscription = new Set<string>();
    const licensesByDoctor = new Map<string, AdminDoctorLicenseRecord[]>();
    const auditByUserId = new Map<string, AuditHistoryEntry[]>();

    if (doctorIds.length > 0) {
      const [availRes, subRes, licensesRes, blocksRes, auditRes] = await Promise.all([
        admin
          .from('doctor_availability')
          .select('doctor_id, start_time, end_time')
          .in('doctor_id', doctorIds)
          .eq('is_active', true),
        admin
          .from('doctor_subscriptions')
          .select('doctor_id')
          .in('doctor_id', doctorIds)
          .eq('status', 'active'),
        admin
          .from('doctor_licenses')
          .select('id, doctor_id, license_number, license_type, province, uf_brazil, status, cfm_validation_status, cfm_last_checked_at, cfm_evidence_path, cfm_review_notes, cfm_reviewed_by, cfm_reviewed_at')
          .in('doctor_id', doctorIds),
        admin.rpc('admin_license_verification_monitoring', { p_doctor_ids: doctorIds }),
        userIds.length > 0
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          ? (admin as any)
              .from('audit_logs')
              .select('id, action, user_id, resource_id, metadata, created_at')
              .in('resource_id', userIds.slice(0, 500))
              .in('action', [
                'profile_country_identity_updated',
                'profile_base_country_updated',
                'profile_qa_flag_updated',
                'admin_account_country_qa_updated',
                'admin_doctor_created',
              ])
              .order('created_at', { ascending: false })
              .limit(500)
          : Promise.resolve({ data: [], error: null }),
      ]);

      if (blocksRes.error || !blocksRes.data) return internalError('No se pudieron consultar los bloqueos de ReFePS.');
      for (const row of blocksRes.data) evidence.set(row.doctor_id, row);

      if (availRes.error) {
        logger.warn('[api/admin/doctors] availability lookup failed', availRes.error);
      } else {
        const availByDoctor = new Map<string, Array<{ start_time: string; end_time: string }>>();
        for (const row of availRes.data ?? []) {
          const list = availByDoctor.get(row.doctor_id) ?? [];
          list.push({ start_time: row.start_time, end_time: row.end_time });
          availByDoctor.set(row.doctor_id, list);
        }

        availByDoctor.forEach((slots, doctorId) => {
          const isFakePreset = slots.length >= 7 && slots.every(
            (s) => s.start_time === '00:00:00' && s.end_time === '23:59:00',
          );
          if (!isFakePreset && slots.length > 0) {
            doctorsWithAvailability.add(doctorId);
          }
        });
      }

      if (subRes.error) {
        logger.warn('[api/admin/doctors] subscription lookup failed', subRes.error);
      } else {
        for (const row of subRes.data ?? []) {
          doctorsWithActiveSubscription.add(row.doctor_id);
        }
      }

      if (licensesRes.error) {
        logger.error('[api/admin/doctors] license lookup failed', licensesRes.error);
      } else {
        const signedLicenses = await Promise.all((licensesRes.data ?? []).map(async (license) => {
          let evidenceUrl: string | null = null;
          if (license.cfm_evidence_path) {
            const { data: signed, error: signedError } = await admin.storage
              .from('doctor-credential-evidence')
              .createSignedUrl(license.cfm_evidence_path, 10 * 60);
            if (signedError) {
              logger.warn('[api/admin/doctors] CFM evidence link could not be signed', { licenseId: license.id });
            } else {
              evidenceUrl = signed.signedUrl;
            }
          }
          return { ...license, cfm_evidence_url: evidenceUrl };
        }));

        for (const license of signedLicenses) {
          const list = licensesByDoctor.get(license.doctor_id) ?? [];
          list.push(license);
          licensesByDoctor.set(license.doctor_id, list);
        }
      }

      if (!auditRes.error && Array.isArray(auditRes.data)) {
        for (const row of auditRes.data) {
          const rid = typeof row.resource_id === 'string' ? row.resource_id : '';
          if (!rid) continue;
          const list = auditByUserId.get(rid) ?? [];
          if (list.length < 10) {
            list.push(summarizeAuditRow(row));
            auditByUserId.set(rid, list);
          }
        }
      }
    }

    const enrichedAll = doctorList.map((doc) => {
      const profile = doc.profile ?? {};
      const licenses = licensesByDoctor.get(doc.id) ?? [];
      const qa = classifyAccountQa({
        isQaFlag: typeof profile.is_qa === 'boolean' ? profile.is_qa : null,
        qaMarkedAt: profile.qa_marked_at ?? null,
        qaReason: profile.qa_reason ?? null,
        qaExpiresAt: profile.qa_expires_at ?? null,
        email: profile.email ?? null,
        refepsId: doc.refeps_id ?? null,
        licenseNumber: doc.license_number ?? null,
      });
      const dims = resolveDoctorDimensions({
        care_country: doc.care_country,
        license_type: doc.license_type,
        uf_brazil: doc.uf_brazil,
        enrollment_jurisdiction: doc.enrollment_jurisdiction,
        doctor_licenses: licenses,
        baseCountryCode: profile.base_country_code ?? null,
        residenceCountryCode: profile.residence_country_code ?? null,
        countrySource: profile.base_country_source ?? null,
        careCountrySource: doc.care_country_source ?? null,
        preferredLocale: profile.preferred_locale ?? null,
        languages: Array.isArray(doc.languages) ? doc.languages : null,
        timezone: doc.timezone ?? null,
      });
      const habilitations = extractDoctorHabilitations({
        care_country: doc.care_country,
        license_type: doc.license_type,
        license_number: doc.license_number,
        uf_brazil: doc.uf_brazil,
        enrollment_jurisdiction: doc.enrollment_jurisdiction,
        sss_validation_status: profile.sss_validation_status ?? null,
        doctor_licenses: licenses,
      });
      const sanitationStatus = classifyAccountSanitation({
        baseCountry: dims.baseCountry,
        careCountry: dims.careCountry,
        qa,
      });

      return {
        ...doc,
        refeps_blocked: evidence.get(doc.id)?.evidence_status === 'irregular',
        license_evidence: evidence.get(doc.id)?.evidence_status ?? null,
        license_source: evidence.get(doc.id)?.source ?? null,
        license_checked_at: evidence.get(doc.id)?.checked_at ?? null,
        license_recorded_at: evidence.get(doc.id)?.recorded_at ?? null,
        license_next_check_at: evidence.get(doc.id)?.next_check_at ?? null,
        license_valid_until: evidence.get(doc.id)?.valid_until ?? null,
        license_credential_changed: evidence.get(doc.id)?.credential_changed ?? false,
        license_missing_fields: evidence.get(doc.id)?.missing_fields ?? [],
        license_recheck_status: evidence.get(doc.id)?.recheck_status ?? null,
        can_issue_prescription: evidence.get(doc.id)?.can_issue_prescription ?? false,
        last_check_error_at: evidence.get(doc.id)?.last_error_at ?? null,
        doctor_licenses: licenses,
        has_availability: doctorsWithAvailability.has(doc.id),
        has_active_plan: doctorsWithActiveSubscription.has(doc.id),
        base_country: dims.baseCountry,
        base_country_source: dims.countrySource,
        preferred_locale: dims.preferredLocale,
        currency: dims.currency,
        timezone: dims.timezone,
        is_qa: qa.isQa,
        qa_source: qa.source,
        qa_signal: qa.signal,
        qa_reason: qa.reason,
        qa_marked_at: qa.markedAt,
        qa_expires_at: qa.expiresAt,
        qa_expired: qa.isExpired,
        sanitation_status: sanitationStatus,
        habilitations,
        audit_history: auditByUserId.get(doc.user_id) ?? [],
      };
    });

    const sanitation = summarizeSanitation(
      enrichedAll.map((d) => ({
        baseCountry: d.base_country,
        careCountry: normalizeCareCountry(d.care_country),
        isQa: d.is_qa,
        qaExpired: d.qa_expired,
      })),
    );

    const filtered = enrichedAll.filter((doc) => {
      if (!matchesQaScope(doc.is_qa, qaScope)) return false;

      if (countryFilter !== 'ALL') {
        const effective = normalizeCareCountry(doc.care_country) ?? doc.base_country ?? 'UNKNOWN';
        if (countryFilter === 'UNKNOWN') {
          if (effective !== 'UNKNOWN') return false;
        } else if (effective !== countryFilter && doc.base_country !== countryFilter) {
          return false;
        }
      }

      if (localeFilter !== 'all') {
        if (localeFilter === 'unset') {
          if (doc.preferred_locale !== null) return false;
        } else if (doc.preferred_locale !== localeFilter) {
          return false;
        }
      }

      return true;
    });

    const qaExcludedCount = qaScope === 'real_only' ? sanitation.qaTotal : 0;

    if (format === 'csv') {
      const csv = buildScopedCsvExport({
        dataset: 'doctors',
        countryFilter: countryFilter === 'ALL' ? 'ALL' : countryFilter,
        qaScope,
        localeFilter,
        headers: [
          'doctor_id',
          'user_id',
          'base_country',
          'care_country',
          'country_source',
          'habilitations',
          'preferred_locale',
          'currency',
          'timezone',
          'specialty',
          'verification_status',
          'active',
          'account_environment',
          'qa_signal',
          'sanitation_status',
          'created_at',
        ],
        rows: filtered.map((d) => [
          d.id,
          d.user_id,
          d.base_country ?? 'UNKNOWN',
          d.care_country ?? 'UNKNOWN',
          d.base_country_source,
          d.habilitations
            .map((h: { country: string; licenseType: string; licenseNumber: string }) => `${h.country}:${h.licenseType}-${h.licenseNumber}`)
            .join('|'),
          d.preferred_locale ?? 'unset',
          d.currency ?? 'unset',
          d.timezone ?? 'unset',
          d.specialty ?? '',
          d.license_evidence ?? d.profile?.sss_validation_status ?? 'unverified',
          d.active ? 'active' : 'inactive',
          d.is_qa ? 'QA' : 'PRODUCTION',
          d.qa_signal ?? '',
          d.sanitation_status,
          d.created_at ?? '',
        ]),
      });

      return new Response(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="autamedica-doctors-${countryFilter.toLowerCase()}-${qaScope}.csv"`,
          'Cache-Control': 'private, no-store',
          'X-Autamedica-Qa-Scope': qaScope,
          'X-Autamedica-Qa-Excluded': String(qaExcludedCount),
        },
      });
    }

    const payload = withMeta
      ? {
          items: filtered,
          qaScope,
          qaIncluded: qaScope !== 'real_only',
          qaExcludedCount,
          sanitation,
          actorRole: auth.role ?? null,
          canMutateCountryQa: canMutateCountryOrQa(auth.role),
        }
      : filtered;

    const response = jsonOk(payload);
    response.headers.set('X-Autamedica-Qa-Scope', qaScope);
    response.headers.set('X-Autamedica-Qa-Excluded', String(qaExcludedCount));
    response.headers.set('X-Autamedica-Missing-Country', String(sanitation.realMissingCountry));
    response.headers.set('X-Autamedica-Real-Total', String(sanitation.realTotal));
    response.headers.set('X-Autamedica-Qa-Total', String(sanitation.qaTotal));
    return response;
  } catch (err) {
    const details = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    logger.error('[api/admin/doctors] GET failed', { details });
    return internalError('failed to fetch doctors', details);
  }
};

export const POST: APIRoute = async ({ request, locals }) => {
  const admin = createAstroAdminClient(locals.runtime?.env);
  const auth = await assertAdmin(request, admin, locals);
  if (!auth.ok) return unauthorized('admin role required');

  interface CreateDoctorBody {
    email: string;
    firstName?: string;
    lastName?: string;
    phone?: string;
    specialty?: string;
    subspecialty?: string;
    licenseNumber?: string;
    yearsExperience?: string;
    consultationFee?: string;
    enrollmentEntity?: string;
    enrollmentJurisdiction?: string;
    professionalAddress?: string;
    payoutCbu?: string;
    payoutAlias?: string;
    bio?: string;
    languages?: string[] | string;
    sssValidationStatus?: 'valid' | 'pending_review' | 'rejected' | 'exempt' | null;
    matriculaNacional?: string;
    especialidadRegistrada?: string;
    active?: boolean | string;
    baseCountry?: string;
    careCountry?: string;
    preferredLocale?: string;
    isQa?: boolean;
    qaReason?: string;
    qaExpiresAt?: string;
  }

  let body: CreateDoctorBody;
  try {
    body = await request.json() as CreateDoctorBody;
  } catch {
    return badRequest('invalid JSON');
  }

  const {
    email,
    firstName,
    lastName,
    phone,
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
    active = true,
    baseCountry,
    careCountry,
    preferredLocale,
    isQa,
    qaReason,
    qaExpiresAt,
  } = body;

  if (!email || typeof email !== 'string' || !email.trim()) {
    return badRequest('email is required');
  }

  const validatedBase = validateAdminCountryInput(baseCountry ?? careCountry);
  if (!validatedBase.ok) {
    return badRequest(validatedBase.error ?? 'invalid_iso_country_code');
  }
  const resolvedCareCountry = normalizeCareCountry(careCountry ?? validatedBase.value);
  const resolvedBaseCountry = validatedBase.value ?? resolvedCareCountry;
  if (!resolvedBaseCountry) {
    return badRequest('base_country_required');
  }

  const wantsQa = isQa === true;
  if (wantsQa) {
    if (!canMutateCountryOrQa(auth.role)) {
      return forbidden('qa_creation_requires_admin_role');
    }
    const reasonCheck = validateAdminMutationReason(qaReason);
    if (!reasonCheck.ok) {
      return badRequest(reasonCheck.error ?? 'audit_reason_required_min_8_chars');
    }
  }

  const normalizedLocale = normalizePreferredLocale(preferredLocale);
  const cleanEmail = email.trim().toLowerCase();

  try {
    const { data: existingProfile, error: profileFetchErr } = await admin
      .from('profiles')
      .select('user_id, role')
      .eq('email', cleanEmail)
      .maybeSingle();

    if (profileFetchErr) throw profileFetchErr;

    let targetUserId: string;

    if (existingProfile) {
      targetUserId = existingProfile.user_id;
      logger.info('[api/admin/doctors] Using existing user profile', { targetUserId, cleanEmail });
    } else {
      const tempPassword = 'DoctorTempPass' + Math.random().toString(36).slice(-8) + '1!';
      const { data: authData, error: authError } = await admin.auth.admin.createUser({
        email: cleanEmail,
        password: tempPassword,
        email_confirm: true,
        user_metadata: {
          first_name: firstName || '',
          last_name: lastName || '',
        },
      });

      if (authError) {
        logger.error('[api/admin/doctors] Auth user creation failed', authError);
        return badRequest(`Auth user creation failed: ${authError.message}`);
      }

      if (!authData?.user) {
        throw new Error('No user data returned from Auth creation');
      }

      targetUserId = authData.user.id;
      logger.info('[api/admin/doctors] Created new auth user', { targetUserId, cleanEmail });
      await new Promise((resolve) => setTimeout(resolve, 300));
    }

    const nowIso = new Date().toISOString();
    const profileUpdate: Record<string, unknown> = {
      first_name: firstName || '',
      last_name: lastName || '',
      role: 'doctor',
      residence_country_code: resolvedBaseCountry,
      base_country_code: resolvedBaseCountry,
      base_country_source: 'admin',
      ...(normalizedLocale ? { preferred_locale: normalizedLocale } : {}),
      ...(wantsQa
        ? {
            is_qa: true,
            qa_marked_at: nowIso,
            qa_marked_by: auth.userId ?? null,
            qa_reason: String(qaReason).trim(),
            qa_expires_at: qaExpiresAt || null,
          }
        : {}),
    };

    if (phone) profileUpdate.phone = phone;
    if (sssValidationStatus) profileUpdate.sss_validation_status = sssValidationStatus;
    if (matriculaNacional) profileUpdate.matricula_nacional = matriculaNacional;
    if (especialidadRegistrada) profileUpdate.especialidad_registrada = especialidadRegistrada;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let { error: profileUpdateErr } = await (admin as any)
      .from('profiles')
      .upsert({
        user_id: targetUserId,
        email: cleanEmail,
        ...profileUpdate,
      }, { onConflict: 'user_id' });

    if (profileUpdateErr && isUndefinedColumnError(profileUpdateErr)) {
      const {
        base_country_code: _1,
        base_country_source: _2,
        preferred_locale: _3,
        is_qa: _4,
        qa_marked_at: _5,
        qa_marked_by: _6,
        qa_reason: _7,
        qa_expires_at: _8,
        ...legacyProfileUpdate
      } = profileUpdate;
      const legacyRes = await admin
        .from('profiles')
        .upsert({
          user_id: targetUserId,
          email: cleanEmail,
          ...legacyProfileUpdate,
        } as never, { onConflict: 'user_id' });
      profileUpdateErr = legacyRes.error;
    }

    if (profileUpdateErr) {
      logger.error('[api/admin/doctors] Profile upsert failed', profileUpdateErr);
      throw profileUpdateErr;
    }

    const { data: existingDoctor, error: doctorFetchErr } = await admin
      .from('doctors')
      .select('id')
      .eq('user_id', targetUserId)
      .maybeSingle();

    if (doctorFetchErr) throw doctorFetchErr;

    const doctorInsert: Record<string, unknown> = {
      user_id: targetUserId,
      specialty: specialty || '',
      subspecialty: subspecialty || '',
      license_number: licenseNumber || '',
      years_experience: yearsExperience ? parseInt(yearsExperience, 10) : 0,
      consultation_fee: consultationFee ? parseFloat(consultationFee) : 0,
      enrollment_entity: enrollmentEntity || '',
      enrollment_jurisdiction: enrollmentJurisdiction || '',
      professional_address: professionalAddress || '',
      payout_cbu: payoutCbu || '',
      payout_alias: payoutAlias || '',
      bio: bio || '',
      languages: Array.isArray(languages) ? languages : (languages ? [languages] : []),
      care_country: resolvedCareCountry,
      care_country_source: 'admin',
      active: active === true || active === 'true',
    };

    let savedDoctor: { id: string };

    if (existingDoctor) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let updateRes = await (admin as any)
        .from('doctors')
        .update(doctorInsert)
        .eq('id', existingDoctor.id)
        .select()
        .single();
      if (updateRes.error && isUndefinedColumnError(updateRes.error)) {
        const { care_country_source: _omit, ...legacyInsert } = doctorInsert;
        updateRes = await admin
          .from('doctors')
          .update(legacyInsert as never)
          .eq('id', existingDoctor.id)
          .select()
          .single();
      }
      if (updateRes.error) throw updateRes.error;
      savedDoctor = updateRes.data;
    } else {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let insertRes = await (admin as any)
        .from('doctors')
        .insert(doctorInsert)
        .select()
        .single();
      if (insertRes.error && isUndefinedColumnError(insertRes.error)) {
        const { care_country_source: _omit, ...legacyInsert } = doctorInsert;
        insertRes = await admin
          .from('doctors')
          .insert(legacyInsert as never)
          .select()
          .single();
      }
      if (insertRes.error) throw insertRes.error;
      savedDoctor = insertRes.data;
    }

    try {
      await admin.from('audit_logs').insert({
        user_id: auth.userId ?? targetUserId,
        action: 'admin_doctor_created',
        resource_type: 'profile',
        resource_id: targetUserId,
        metadata: {
          actor_role: auth.role ?? 'admin',
          new_base_country_code: resolvedBaseCountry,
          new_care_country: resolvedCareCountry,
          new_is_qa: wantsQa,
          reason: wantsQa ? String(qaReason).trim() : 'admin_manual_doctor_registration',
          qa_expires_at: wantsQa ? (qaExpiresAt || null) : null,
        },
      });
    } catch {
      // Non-fatal in mocked environments
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let finalRes = await (admin as any)
      .from('doctors')
      .select(EXTENDED_DOCTOR_SELECT)
      .eq('id', savedDoctor.id)
      .single();
    if (finalRes.error && isUndefinedColumnError(finalRes.error)) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      finalRes = await (admin as any)
        .from('doctors')
        .select(LEGACY_DOCTOR_SELECT)
        .eq('id', savedDoctor.id)
        .single();
    }

    if (finalRes.error) throw finalRes.error;

    return jsonOk({
      ...finalRes.data,
      base_country: resolvedBaseCountry,
      base_country_source: 'admin',
      preferred_locale: normalizedLocale,
      is_qa: wantsQa,
    });
  } catch (err) {
    const details = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    logger.error('[api/admin/doctors] POST failed', { details });
    return internalError('failed to create/update doctor', details);
  }
};
