import type { APIRoute } from 'astro';
import { ADMIN_ROLES, isAuthed, withAuthRole } from '@/lib/api-auth';
import {
  PUBLIC_SITE_ORIGIN,
  resolveCleanDoctorSlugs,
} from '@/lib/doctors/public-profile-view';
import { createAstroAdminClient } from '@/lib/supabase';
import { logger } from '@autamedica/shared';

export const prerender = false;

type DoctorAuditRow = {
  id: string;
  user_id: string;
  care_country: string | null;
  active: boolean | null;
  public_profile_enabled: boolean | null;
  public_profile_opt_out?: boolean | null;
  public_profile_slug?: string | null;
};

type ProfileAuditRow = {
  user_id: string;
  active: boolean | null;
  deleted_at: string | null;
  is_qa?: boolean | null;
  role: string | null;
};

type LicenseAuditRow = {
  doctor_id: string;
  license_type: string | null;
  status: string | null;
  cfm_validation_status: string | null;
};

type SitemapDoctorRow = {
  id: string;
  care_country: 'AR' | 'BR';
  public_profile_slug?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  lastmod: string;
};

type CountryCounts = {
  verified_doctors_total: number;
  public_enabled_count: number;
  explicit_opt_out_count: number;
  eligible_inactive_count: number;
};

const ELIGIBLE_DOCTOR_ROLES = new Set([
  'doctor',
  'organization_admin',
  'platform_admin',
  'admin',
]);

function response(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store' },
  });
}

function emptyCounts(): CountryCounts {
  return {
    verified_doctors_total: 0,
    public_enabled_count: 0,
    explicit_opt_out_count: 0,
    eligible_inactive_count: 0,
  };
}

function isColumnPending(error: unknown, column?: string): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { code?: string; message?: string; details?: string };
  const text = [candidate.message, candidate.details].filter(Boolean).join(' ').toLowerCase();
  const isMissingCol = candidate.code === '42703'
    || candidate.code === 'PGRST204'
    || (text.includes('column') && text.includes('does not exist'));
  if (!isMissingCol) return false;
  return column ? text.includes(column.toLowerCase()) : true;
}

function isTablePending(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { code?: string; message?: string; details?: string };
  const text = [candidate.message, candidate.details].filter(Boolean).join(' ').toLowerCase();
  return candidate.code === '42P01'
    || candidate.code === 'PGRST205'
    || (text.includes('relation') && text.includes('does not exist'));
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function fetchDoctorsForAudit(db: any): Promise<DoctorAuditRow[]> {
  const full = await db
    .from('doctors')
    .select('id,user_id,care_country,active,public_profile_enabled,public_profile_opt_out,public_profile_slug')
    .eq('active', true)
    .in('care_country', ['AR', 'BR']);
  if (!full.error) return (full.data ?? []) as DoctorAuditRow[];
  if (!isColumnPending(full.error)) throw full.error;

  if (isColumnPending(full.error, 'public_profile_slug')) {
    const extended = await db
      .from('doctors')
      .select('id,user_id,care_country,active,public_profile_enabled,public_profile_opt_out')
      .eq('active', true)
      .in('care_country', ['AR', 'BR']);
    if (!extended.error) return (extended.data ?? []) as DoctorAuditRow[];
    if (!isColumnPending(extended.error)) throw extended.error;
  }

  const base = await db
    .from('doctors')
    .select('id,user_id,care_country,active,public_profile_enabled')
    .eq('active', true)
    .in('care_country', ['AR', 'BR']);
  if (base.error) throw base.error;
  return (base.data ?? []) as DoctorAuditRow[];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function fetchProfilesForAudit(db: any, userIds: string[]): Promise<ProfileAuditRow[]> {
  if (!userIds.length) return [];
  const full = await db
    .from('profiles')
    .select('user_id,active,deleted_at,is_qa,role')
    .in('user_id', userIds);
  if (!full.error) return (full.data ?? []) as ProfileAuditRow[];
  if (!isColumnPending(full.error, 'is_qa')) throw full.error;

  const base = await db
    .from('profiles')
    .select('user_id,active,deleted_at,role')
    .in('user_id', userIds);
  if (base.error) throw base.error;
  return (base.data ?? []) as ProfileAuditRow[];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function fetchLicensesForAudit(db: any, doctorIds: string[]): Promise<LicenseAuditRow[]> {
  if (!doctorIds.length) return [];
  const result = await db
    .from('doctor_licenses')
    .select('doctor_id,license_type,status,cfm_validation_status')
    .in('doctor_id', doctorIds)
    .eq('status', 'active');
  if (result.error) {
    if (isTablePending(result.error)) return [];
    throw result.error;
  }
  return (Array.isArray(result.data) ? result.data : []) as LicenseAuditRow[];
}

export const GET: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, ADMIN_ROLES, locals);
  if (!isAuthed(auth)) return auth;

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = createAstroAdminClient(locals.runtime?.env) as any;

    const [doctors, sitemapResult] = await Promise.all([
      fetchDoctorsForAudit(db),
      db.rpc('list_public_vademecum_sitemap_entries'),
    ]);

    const doctorUserIds = [...new Set(doctors.map((d) => d.user_id).filter(Boolean))];
    const doctorIds = [...new Set(doctors.map((d) => d.id).filter(Boolean))];

    const [profiles, licenseRows] = await Promise.all([
      fetchProfilesForAudit(db, doctorUserIds),
      fetchLicensesForAudit(db, doctorIds),
    ]);

    const profileByUserId = new Map<string, ProfileAuditRow>();
    for (const profile of profiles) {
      if (profile.user_id) profileByUserId.set(profile.user_id, profile);
    }

    const licensesByDoctorId = new Map<string, LicenseAuditRow[]>();
    for (const row of licenseRows) {
      if (!row.doctor_id) continue;
      const list = licensesByDoctorId.get(row.doctor_id) ?? [];
      list.push(row);
      licensesByDoctorId.set(row.doctor_id, list);
    }

    const byCountry: Record<'AR' | 'BR', CountryCounts> = {
      AR: emptyCounts(),
      BR: emptyCounts(),
    };

    for (const doctor of doctors) {
      if (doctor.active !== true) continue;
      if (doctor.care_country !== 'AR' && doctor.care_country !== 'BR') continue;
      const country = doctor.care_country;

      const profile = profileByUserId.get(doctor.user_id);
      if (!profile) continue;
      if (
        profile.active !== true
        || profile.deleted_at !== null
        || profile.is_qa === true
        || !profile.role
        || !ELIGIBLE_DOCTOR_ROLES.has(profile.role)
      ) {
        continue;
      }

      const doctorLicenses = licensesByDoctorId.get(doctor.id) ?? [];
      const hasVerifiedLicense = doctorLicenses.some((license) => (
        license.status === 'active'
        && (
          (country === 'AR' && (license.license_type === 'MN' || license.license_type === 'MP'))
          || (country === 'BR' && license.license_type === 'CRM' && license.cfm_validation_status === 'valid')
        )
      ));
      if (!hasVerifiedLicense) continue;

      const bucket = byCountry[country];
      bucket.verified_doctors_total += 1;

      if (doctor.public_profile_opt_out === true) {
        bucket.explicit_opt_out_count += 1;
      } else if (doctor.public_profile_enabled === true) {
        bucket.public_enabled_count += 1;
      } else {
        bucket.eligible_inactive_count += 1;
      }
    }

    const total: CountryCounts = {
      verified_doctors_total: byCountry.AR.verified_doctors_total + byCountry.BR.verified_doctors_total,
      public_enabled_count: byCountry.AR.public_enabled_count + byCountry.BR.public_enabled_count,
      explicit_opt_out_count: byCountry.AR.explicit_opt_out_count + byCountry.BR.explicit_opt_out_count,
      eligible_inactive_count: byCountry.AR.eligible_inactive_count + byCountry.BR.eligible_inactive_count,
    };

    const rawSitemapDoctors: SitemapDoctorRow[] = !sitemapResult.error
      && sitemapResult.data
      && typeof sitemapResult.data === 'object'
      && Array.isArray((sitemapResult.data as { doctors?: unknown }).doctors)
      ? ((sitemapResult.data as { doctors: unknown[] }).doctors.filter(
          (entry): entry is SitemapDoctorRow => (
            Boolean(entry)
            && typeof entry === 'object'
            && ((entry as SitemapDoctorRow).care_country === 'AR'
              || (entry as SitemapDoctorRow).care_country === 'BR')
            && typeof (entry as SitemapDoctorRow).id === 'string'
          ),
        ))
      : [];

    const sitemapUrls = resolveCleanDoctorSlugs(rawSitemapDoctors).map((entry) => ({
      care_country: entry.care_country,
      url: `${PUBLIC_SITE_ORIGIN}${entry.href}`,
      lastmod: entry.lastmod,
    }));

    return response({
      data: {
        counts: {
          ...byCountry,
          total,
        },
        sitemap_endpoint: `${PUBLIC_SITE_ORIGIN}/sitemap.xml`,
        sitemap_doctor_urls_count: sitemapUrls.length,
        sitemap_urls: sitemapUrls,
        measurement_note:
          'El estado de indexación real en Google se verifica externamente en Google Search Console (Inspección de URL y reporte de Sitemaps); la emisión en sitemap.xml y schema Physician habilita el rastreo sin prometer indexación automática.',
      },
    });
  } catch (error) {
    logger.error('[api/admin/doctors/public-profile] GET failed', error);
    return response({ error: 'profile_visibility_audit_failed' }, 503);
  }
};

export const PATCH: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, ADMIN_ROLES, locals);
  if (!isAuthed(auth)) return auth;

  try {
    const body = await request.json().catch(() => null) as {
      doctor_id?: string;
      enabled?: boolean;
    } | null;
    if (
      !body
      || typeof body.doctor_id !== 'string'
      || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.doctor_id)
      || typeof body.enabled !== 'boolean'
    ) {
      return response({ error: 'valid_doctor_id_and_enabled_required' }, 400);
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = createAstroAdminClient(locals.runtime?.env) as any;
    const { data, error } = await db
      .from('doctors')
      .update({
        public_profile_enabled: body.enabled,
        public_profile_updated_by: auth.user.id,
      })
      .eq('id', body.doctor_id)
      .select('id,public_profile_enabled,public_profile_published_at,public_profile_updated_at')
      .maybeSingle();
    if (error) throw error;
    if (!data) return response({ error: 'doctor_not_found' }, 404);
    // Database trigger writes the visibility audit row and publication timestamp.
    return response({ data });
  } catch (error) {
    logger.error('[api/admin/doctors/public-profile] PATCH failed', error);
    return response({ error: 'profile_visibility_update_failed' }, 503);
  }
};
