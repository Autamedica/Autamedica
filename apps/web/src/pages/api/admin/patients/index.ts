import type { APIRoute } from 'astro';
import { logger } from '@autamedica/shared';
import { createAstroAdminClient } from '@/lib/supabase';
import { badRequest, forbidden, internalError, jsonOk, unauthorized } from '@/lib/api-helpers';
import {
  buildScopedCsvExport,
  canMutateCountryOrQa,
  classifyAccountQa,
  classifyAccountSanitation,
  isUndefinedColumnError,
  matchesQaScope,
  normalizeCareCountry,
  normalizePreferredLocale,
  normalizeQaScope,
  resolvePatientDimensions,
  summarizeSanitation,
  validateAdminCountryInput,
  validateAdminMutationReason,
  type AuditHistoryEntry,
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

const EXTENDED_PATIENT_PROFILE_SELECT = `
  user_id,
  first_name,
  last_name,
  email,
  phone,
  avatar_url,
  role,
  sss_validation_status,
  nationality_country_code,
  residence_country_code,
  base_country_code,
  base_country_source,
  preferred_locale,
  is_qa,
  qa_reason,
  qa_marked_at,
  qa_expires_at,
  created_at,
  patient:patients(
    id,
    dni,
    cuil,
    cpf,
    address,
    birth_date,
    gender,
    care_country,
    care_country_source,
    timezone,
    insurance_info,
    active,
    created_at
  )
`;

const LEGACY_PATIENT_PROFILE_SELECT = `
  user_id,
  first_name,
  last_name,
  email,
  phone,
  avatar_url,
  role,
  sss_validation_status,
  nationality_country_code,
  residence_country_code,
  created_at,
  patient:patients(
    id,
    dni,
    cuil,
    cpf,
    address,
    birth_date,
    gender,
    care_country,
    timezone,
    insurance_info,
    active,
    created_at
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
    parts.push(`País atención: ${String(meta.old_care_country ?? '—')} → ${String(meta.new_care_country ?? '—')}`);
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
    const search = (url.searchParams.get('q') || '').trim();
    const qaScope = normalizeQaScope(url.searchParams.get('qaScope'));
    const countryFilter = (url.searchParams.get('country') || 'all').trim().toUpperCase();
    const localeFilter = (url.searchParams.get('locale') || 'all').trim().toLowerCase();
    const statusFilter = (url.searchParams.get('status') || 'all').trim().toLowerCase();
    const format = (url.searchParams.get('format') || 'json').trim().toLowerCase();
    const withMeta = url.searchParams.get('withMeta') === '1';

    const buildQuery = (selectClause: string) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let qb = (admin as any)
        .from('profiles')
        .select(selectClause)
        .eq('role', 'patient')
        .order('created_at', { ascending: false });
      if (search) {
        qb = qb.or(`first_name.ilike.%${search}%,last_name.ilike.%${search}%,email.ilike.%${search}%`);
      }
      return qb;
    };

    let { data: rawPatients, error } = await buildQuery(EXTENDED_PATIENT_PROFILE_SELECT);
    if (error && isUndefinedColumnError(error)) {
      const fallback = await buildQuery(LEGACY_PATIENT_PROFILE_SELECT);
      rawPatients = fallback.data;
      error = fallback.error;
    }
    if (error) throw error;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rawPatientRows = (rawPatients || []) as any[];

    const userIds = rawPatientRows
      .map((row) => row.user_id)
      .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0);

    const auditByUserId = new Map<string, AuditHistoryEntry[]>();
    if (userIds.length > 0) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const auditRes = await (admin as any)
        .from('audit_logs')
        .select('id, action, user_id, resource_id, metadata, created_at')
        .in('resource_id', userIds.slice(0, 500))
        .in('action', [
          'profile_country_identity_updated',
          'profile_base_country_updated',
          'profile_qa_flag_updated',
          'admin_account_country_qa_updated',
          'admin_patient_country_updated',
          'admin_account_qa_updated',
        ])
        .order('created_at', { ascending: false })
        .limit(500);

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

    const allFormatted = rawPatientRows.map((p) => {
      const patientDetails = Array.isArray(p.patient) ? p.patient[0] : p.patient;
      const qa = classifyAccountQa({
        isQaFlag: typeof p.is_qa === 'boolean' ? p.is_qa : null,
        qaMarkedAt: p.qa_marked_at ?? null,
        qaReason: p.qa_reason ?? null,
        qaExpiresAt: p.qa_expires_at ?? null,
        email: p.email ?? null,
      });
      const dims = resolvePatientDimensions({
        baseCountryCode: p.base_country_code ?? null,
        careCountry: patientDetails?.care_country ?? null,
        residenceCountryCode: p.residence_country_code ?? null,
        countrySource: p.base_country_source ?? null,
        careCountrySource: patientDetails?.care_country_source ?? null,
        preferredLocale: p.preferred_locale ?? null,
        timezone: patientDetails?.timezone ?? null,
      });
      const sanitationStatus = classifyAccountSanitation({
        baseCountry: dims.baseCountry,
        careCountry: dims.careCountry,
        qa,
      });

      return {
        id: patientDetails?.id || '',
        userId: p.user_id,
        firstName: p.first_name || '',
        lastName: p.last_name || '',
        email: p.email || '',
        phone: p.phone || '',
        avatarUrl: p.avatar_url || '',
        sssValidationStatus: p.sss_validation_status || null,
        dni: patientDetails?.dni || '',
        cuil: patientDetails?.cuil || '',
        cpf: patientDetails?.cpf || '',
        address: patientDetails?.address || '',
        birthDate: patientDetails?.birth_date || '',
        gender: patientDetails?.gender || '',
        insuranceInfo: patientDetails?.insurance_info || null,
        active: patientDetails?.active ?? true,
        createdAt: patientDetails?.created_at || p.created_at,
        baseCountry: dims.baseCountry,
        careCountry: dims.careCountry,
        baseCountrySource: dims.countrySource,
        nationalityCountryCode: p.nationality_country_code ?? null,
        residenceCountryCode: p.residence_country_code ?? null,
        preferredLocale: dims.preferredLocale,
        currency: dims.currency,
        timezone: dims.timezone,
        isQa: qa.isQa,
        qaSource: qa.source,
        qaSignal: qa.signal,
        qaReason: qa.reason,
        qaMarkedAt: qa.markedAt,
        qaExpiresAt: qa.expiresAt,
        qaExpired: qa.isExpired,
        sanitationStatus,
        auditHistory: auditByUserId.get(p.user_id) ?? [],
      };
    });

    const sanitation = summarizeSanitation(allFormatted);

    const filtered = allFormatted.filter((item) => {
      if (!matchesQaScope(item.isQa, qaScope)) return false;

      if (countryFilter !== 'ALL') {
        const effectiveCountry = item.careCountry ?? item.baseCountry ?? 'UNKNOWN';
        if (countryFilter === 'UNKNOWN') {
          if (effectiveCountry !== 'UNKNOWN') return false;
        } else if (effectiveCountry !== countryFilter && item.baseCountry !== countryFilter) {
          return false;
        }
      }

      if (localeFilter !== 'all') {
        if (localeFilter === 'unset') {
          if (item.preferredLocale !== null) return false;
        } else if (item.preferredLocale !== localeFilter) {
          return false;
        }
      }

      if (statusFilter !== 'all') {
        if (statusFilter === 'active' && !item.active) return false;
        if (statusFilter === 'inactive' && item.active) return false;
        if (statusFilter === 'missing_country' && item.sanitationStatus !== 'missing_country') return false;
        if (['valid', 'pending', 'pending_review', 'exempt', 'rejected'].includes(statusFilter)) {
          if ((item.sssValidationStatus || 'pending') !== statusFilter) return false;
        }
      }

      return true;
    });

    const qaExcludedCount = qaScope === 'real_only' ? sanitation.qaTotal : 0;

    if (format === 'csv') {
      const csv = buildScopedCsvExport({
        dataset: 'patients',
        countryFilter: countryFilter === 'ALL' ? 'ALL' : countryFilter,
        qaScope,
        localeFilter,
        statusFilter,
        headers: [
          'patient_id',
          'user_id',
          'base_country',
          'care_country',
          'country_source',
          'preferred_locale',
          'currency',
          'timezone',
          'verification_status',
          'active',
          'account_environment',
          'qa_signal',
          'sanitation_status',
          'created_at',
        ],
        rows: filtered.map((p) => [
          p.id,
          p.userId,
          p.baseCountry ?? 'UNKNOWN',
          p.careCountry ?? 'UNKNOWN',
          p.baseCountrySource,
          p.preferredLocale ?? 'unset',
          p.currency ?? 'unset',
          p.timezone ?? 'unset',
          p.sssValidationStatus ?? 'pending',
          p.active ? 'active' : 'inactive',
          p.isQa ? 'QA' : 'PRODUCTION',
          p.qaSignal ?? '',
          p.sanitationStatus,
          p.createdAt ?? '',
        ]),
      });

      return new Response(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="autamedica-patients-${countryFilter.toLowerCase()}-${qaScope}.csv"`,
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
    logger.error('[api/admin/patients] GET failed', { details });
    return internalError('failed to load patients', details);
  }
};

export const POST: APIRoute = async ({ request, locals }) => {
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
      sssValidationStatus,
      baseCountry,
      careCountry,
      preferredLocale,
      isQa,
      qaReason,
      qaExpiresAt,
    } = body;

    if (!firstName || !lastName || !email) {
      return badRequest('firstName, lastName and email are required');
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

    // 1. Create the Auth User in Supabase
    const { data: authUser, error: authErr } = await admin.auth.admin.createUser({
      email,
      email_confirm: true,
      user_metadata: {
        first_name: firstName,
        last_name: lastName,
        role: 'patient',
      },
    });

    if (authErr) {
      logger.error('[api/admin/patients] Auth creation failed', authErr);
      return badRequest(authErr.message);
    }

    const userId = authUser.user.id;
    const nowIso = new Date().toISOString();

    // 2. Update the profile row (gracefully handles pre-migration columns)
    const extendedProfilePayload: Record<string, unknown> = {
      first_name: firstName,
      last_name: lastName,
      email,
      phone: phone || null,
      role: 'patient',
      sss_validation_status: sssValidationStatus || 'pending',
      base_country_code: resolvedBaseCountry,
      base_country_source: 'admin',
      residence_country_code: resolvedBaseCountry,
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

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let { error: profileErr } = await (admin as any)
      .from('profiles')
      .update(extendedProfilePayload)
      .eq('user_id', userId);

    if (profileErr && isUndefinedColumnError(profileErr)) {
      const legacyRes = await admin
        .from('profiles')
        .update({
          first_name: firstName,
          last_name: lastName,
          email,
          phone: phone || null,
          role: 'patient',
          sss_validation_status: sssValidationStatus || 'pending',
          residence_country_code: resolvedBaseCountry,
        })
        .eq('user_id', userId);
      profileErr = legacyRes.error;
    }

    if (profileErr) throw profileErr;

    // 3. Create the patient row
    const patientPayload: Record<string, unknown> = {
      user_id: userId,
      dni: dni || null,
      cuil: cuil || null,
      gender: gender || null,
      birth_date: birthDate || null,
      address: address || null,
      insurance_info: insuranceInfo || null,
      care_country: resolvedCareCountry,
      care_country_source: 'admin',
      active: true,
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let { data: newPatient, error: patientErr } = await (admin as any)
      .from('patients')
      .insert(patientPayload)
      .select('*')
      .single();

    if (patientErr && isUndefinedColumnError(patientErr)) {
      const { care_country_source: _omit, ...legacyPatientPayload } = patientPayload;
      const legacyInsert = await admin
        .from('patients')
        .insert(legacyPatientPayload as never)
        .select('*')
        .single();
      newPatient = legacyInsert.data;
      patientErr = legacyInsert.error;
    }

    if (patientErr) throw patientErr;

    // 4. Record audit log (zero-PII)
    try {
      await admin.from('audit_logs').insert({
        user_id: auth.userId ?? userId,
        action: 'admin_patient_created',
        resource_type: 'profile',
        resource_id: userId,
        metadata: {
          actor_role: auth.role ?? 'admin',
          new_base_country_code: resolvedBaseCountry,
          new_care_country: resolvedCareCountry,
          new_is_qa: wantsQa,
          reason: wantsQa ? String(qaReason).trim() : 'admin_manual_registration',
          qa_expires_at: wantsQa ? (qaExpiresAt || null) : null,
        },
      });
    } catch {
      // Non-fatal in mocked environments
    }

    return jsonOk({
      id: newPatient.id,
      userId,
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
      active: true,
      sssValidationStatus: sssValidationStatus || 'pending',
      baseCountry: resolvedBaseCountry,
      careCountry: resolvedCareCountry,
      baseCountrySource: 'admin',
      preferredLocale: normalizedLocale,
      isQa: wantsQa,
      qaReason: wantsQa ? String(qaReason).trim() : null,
      qaExpiresAt: wantsQa ? (qaExpiresAt || null) : null,
    });
  } catch (err) {
    const details = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    logger.error('[api/admin/patients] POST failed', { details });
    return internalError('failed to create patient', details);
  }
};
