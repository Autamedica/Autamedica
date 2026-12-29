import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockWithAuthRole = vi.fn();
const mockCreateAstroAdminClient = vi.fn();
const mockLogger = vi.hoisted(() => ({
  warn: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  debug: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  ADMIN_ROLES: ['admin', 'organization_admin', 'platform_admin'],
  withAuthRole: (...args: unknown[]) => mockWithAuthRole(...args),
  isAuthed: (val: unknown) => Boolean(val && typeof val === 'object' && 'user' in val),
}));

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: (...args: unknown[]) => mockCreateAstroAdminClient(...args),
}));

vi.mock('@autamedica/shared', () => ({
  logger: mockLogger,
}));

import { GET } from './public-profile';

describe('GET /api/admin/doctors/public-profile (#1368)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockWithAuthRole.mockResolvedValue({ user: { id: 'admin-user-1' } });
  });

  it('requires authenticated admin role', async () => {
    mockWithAuthRole.mockResolvedValue(new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 }));

    const res = await GET({
      request: new Request('https://www.autamedica.com/api/admin/doctors/public-profile'),
      locals: {},
    } as never);

    expect(res.status).toBe(401);
  });

  it('computes zero-PII country counts, scopes queries, excludes QA/opt-out/unverified, and emits clean sitemap URLs', async () => {
    const inCalls: Array<{ table: string; column: string; values: unknown[] }> = [];

    const doctors = [
      {
        id: 'doc-ar-pub',
        user_id: 'u-ar-pub',
        care_country: 'AR',
        active: true,
        public_profile_enabled: true,
        public_profile_opt_out: false,
        public_profile_slug: 'ana-lopez',
      },
      {
        id: 'doc-ar-optout',
        user_id: 'u-ar-optout',
        care_country: 'AR',
        active: true,
        public_profile_enabled: false,
        public_profile_opt_out: true,
        public_profile_slug: 'carlos-optout',
      },
      {
        id: 'doc-ar-inact',
        user_id: 'u-ar-inact',
        care_country: 'AR',
        active: true,
        public_profile_enabled: false,
        public_profile_opt_out: false,
        public_profile_slug: 'sofia-inactiva',
      },
      {
        id: 'doc-br-pub',
        user_id: 'u-br-pub',
        care_country: 'BR',
        active: true,
        public_profile_enabled: true,
        public_profile_opt_out: false,
        public_profile_slug: 'matheus-castro-neves',
      },
      {
        id: 'doc-br-qa',
        user_id: 'u-br-qa',
        care_country: 'BR',
        active: true,
        public_profile_enabled: true,
        public_profile_opt_out: false,
        public_profile_slug: 'qa-sint',
      },
      {
        id: 'doc-br-unver',
        user_id: 'u-br-unver',
        care_country: 'BR',
        active: true,
        public_profile_enabled: true,
        public_profile_opt_out: false,
        public_profile_slug: 'no-verificado',
      },
    ];

    const profiles = [
      { user_id: 'u-ar-pub', active: true, deleted_at: null, is_qa: false, role: 'doctor', email: 'private-ar@example.com' },
      { user_id: 'u-ar-optout', active: true, deleted_at: null, is_qa: false, role: 'doctor' },
      { user_id: 'u-ar-inact', active: true, deleted_at: null, is_qa: false, role: 'doctor' },
      { user_id: 'u-br-pub', active: true, deleted_at: null, is_qa: false, role: 'doctor', email: 'private-br@example.com' },
      { user_id: 'u-br-qa', active: true, deleted_at: null, is_qa: true, role: 'doctor' },
      { user_id: 'u-br-unver', active: true, deleted_at: null, is_qa: false, role: 'doctor' },
    ];

    const licenses = [
      { doctor_id: 'doc-ar-pub', license_type: 'MN', status: 'active', cfm_validation_status: null },
      { doctor_id: 'doc-ar-optout', license_type: 'MP', status: 'active', cfm_validation_status: null },
      { doctor_id: 'doc-ar-inact', license_type: 'MN', status: 'active', cfm_validation_status: null },
      { doctor_id: 'doc-br-pub', license_type: 'CRM', status: 'active', cfm_validation_status: 'valid' },
      { doctor_id: 'doc-br-qa', license_type: 'CRM', status: 'active', cfm_validation_status: 'valid' },
      { doctor_id: 'doc-br-unver', license_type: 'CRM', status: 'active', cfm_validation_status: 'pending' },
    ];

    const db = {
      from: vi.fn((table: string) => {
        if (table === 'doctors') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                in: vi.fn(async (column: string, values: unknown[]) => {
                  inCalls.push({ table, column, values });
                  return { data: doctors, error: null };
                }),
              })),
            })),
          };
        }
        if (table === 'profiles') {
          return {
            select: vi.fn(() => ({
              in: vi.fn(async (column: string, values: unknown[]) => {
                inCalls.push({ table, column, values });
                return { data: profiles, error: null };
              }),
            })),
          };
        }
        if (table === 'doctor_licenses') {
          return {
            select: vi.fn(() => ({
              in: vi.fn((column: string, values: unknown[]) => {
                inCalls.push({ table, column, values });
                return {
                  eq: vi.fn(async () => ({ data: licenses, error: null })),
                };
              }),
            })),
          };
        }
        throw new Error(`unexpected table ${table}`);
      }),
      rpc: vi.fn(async (name: string) => {
        expect(name).toBe('list_public_vademecum_sitemap_entries');
        return {
          data: {
            doctors: [
              {
                id: 'doc-ar-pub',
                public_profile_slug: 'ana-lopez',
                care_country: 'AR',
                first_name: 'Ana',
                last_name: 'López',
                lastmod: '2026-12-28T00:00:00Z',
              },
              {
                id: 'doc-br-pub',
                public_profile_slug: 'matheus-castro-neves',
                care_country: 'BR',
                first_name: 'Matheus',
                last_name: 'Castro Neves',
                lastmod: '2026-12-28T00:00:00Z',
              },
            ],
          },
          error: null,
        };
      }),
    };
    mockCreateAstroAdminClient.mockReturnValue(db);

    const res = await GET({
      request: new Request('https://www.autamedica.com/api/admin/doctors/public-profile'),
      locals: {},
    } as never);

    expect(res.status).toBe(200);
    expect(inCalls.some((c) => c.table === 'profiles' && c.column === 'user_id')).toBe(true);
    expect(inCalls.some((c) => c.table === 'doctor_licenses' && c.column === 'doctor_id')).toBe(true);

    const body = await res.json() as {
      data: {
        counts: {
          AR: Record<string, number>;
          BR: Record<string, number>;
          total: Record<string, number>;
        };
        sitemap_endpoint: string;
        sitemap_doctor_urls_count: number;
        sitemap_urls: Array<{ care_country: string; url: string; lastmod: string }>;
        measurement_note: string;
      };
    };

    expect(body.data.counts.AR).toEqual({
      verified_doctors_total: 3,
      public_enabled_count: 1,
      explicit_opt_out_count: 1,
      eligible_inactive_count: 1,
    });
    expect(body.data.counts.BR).toEqual({
      verified_doctors_total: 1,
      public_enabled_count: 1,
      explicit_opt_out_count: 0,
      eligible_inactive_count: 0,
    });
    expect(body.data.counts.total).toEqual({
      verified_doctors_total: 4,
      public_enabled_count: 2,
      explicit_opt_out_count: 1,
      eligible_inactive_count: 1,
    });
    expect(body.data.sitemap_endpoint).toBe('https://www.autamedica.com/sitemap.xml');
    expect(body.data.sitemap_doctor_urls_count).toBe(2);
    expect(body.data.sitemap_urls).toEqual([
      {
        care_country: 'AR',
        url: 'https://www.autamedica.com/ar/medicos/ana-lopez',
        lastmod: '2026-12-28T00:00:00Z',
      },
      {
        care_country: 'BR',
        url: 'https://www.autamedica.com/br/medicos/matheus-castro-neves',
        lastmod: '2026-12-28T00:00:00Z',
      },
    ]);

    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain('private-ar@example.com');
    expect(serialized).not.toContain('private-br@example.com');
    expect(serialized).not.toContain('carlos-optout');
    expect(serialized).not.toContain('sofia-inactiva');
    expect(serialized).not.toContain('doc-ar-pub');
    expect(serialized).not.toContain('doc-br-pub');
  });
});
