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
  DOCTOR_ROLES: ['doctor', 'organization_admin', 'platform_admin', 'admin'],
  withAuthRole: (...args: unknown[]) => mockWithAuthRole(...args),
  isAuthed: (val: unknown) => Boolean(val && typeof val === 'object' && 'user' in val),
}));

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: (...args: unknown[]) => mockCreateAstroAdminClient(...args),
}));

vi.mock('@autamedica/shared', () => ({
  logger: mockLogger,
}));

import { GET, PATCH } from './public-profile';

function buildDoctorRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'doc-sint-1',
    care_country: 'AR',
    uf_brazil: null,
    enrollment_jurisdiction: 'CABA',
    specialty: 'Clínica Médica',
    subspecialty: null,
    bio: 'Bio inicial',
    years_experience: 8,
    education: [],
    certifications: [],
    clinical_focus_areas: [],
    professional_experience: [],
    academic_activity: [],
    public_profile_enabled: false,
    public_profile_opt_out: false,
    public_profile_opt_out_at: null,
    public_profile_accepts_consultations: true,
    public_profile_headline: null,
    public_profile_published_at: null,
    public_profile_updated_at: null,
    ...overrides,
  };
}

describe('/api/doctors/public-profile (#1327)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockWithAuthRole.mockResolvedValue({ user: { id: 'user-sint-1' } });
  });

  it('does not write public_profile_updated_by when saving metadata with public_profile_enabled unchanged', async () => {
    const updatePayloads: Array<Record<string, unknown>> = [];
    const doctor = buildDoctorRow({ public_profile_enabled: false, public_profile_opt_out: false });

    const admin = {
      from: vi.fn((table: string) => {
        if (table !== 'doctors') throw new Error(`unexpected table ${table}`);
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn(async () => ({ data: doctor, error: null })),
            })),
          })),
          update: vi.fn((patch: Record<string, unknown>) => {
            updatePayloads.push(patch);
            return {
              eq: vi.fn(() => ({
                eq: vi.fn(() => ({
                  select: vi.fn(() => ({
                    single: vi.fn(async () => ({ data: { ...doctor, ...patch }, error: null })),
                  })),
                })),
              })),
            };
          }),
        };
      }),
    };
    mockCreateAstroAdminClient.mockReturnValue(admin);

    const res = await PATCH({
      request: new Request('https://doctor.autamedica.com/api/doctors/public-profile', {
        method: 'PATCH',
        body: JSON.stringify({
          bio: 'Bio actualizada sin cambiar visibilidad',
          public_profile_enabled: false,
        }),
      }),
      locals: {},
    } as never);

    expect(res.status).toBe(200);
    expect(updatePayloads).toHaveLength(1);
    expect(updatePayloads[0]).toEqual({ bio: 'Bio actualizada sin cambiar visibilidad' });
    expect('public_profile_enabled' in updatePayloads[0]).toBe(false);
    expect('public_profile_updated_by' in updatePayloads[0]).toBe(false);
  });

  it('writes public_profile_enabled and public_profile_updated_by when visibility actually changes', async () => {
    const updatePayloads: Array<Record<string, unknown>> = [];
    const doctor = buildDoctorRow({ public_profile_enabled: true, public_profile_opt_out: false });

    const admin = {
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn(async () => ({ data: doctor, error: null })),
          })),
        })),
        update: vi.fn((patch: Record<string, unknown>) => {
          updatePayloads.push(patch);
          return {
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                select: vi.fn(() => ({
                  single: vi.fn(async () => ({ data: { ...doctor, ...patch }, error: null })),
                })),
              })),
            })),
          };
        }),
      })),
    };
    mockCreateAstroAdminClient.mockReturnValue(admin);

    const res = await PATCH({
      request: new Request('https://doctor.autamedica.com/api/doctors/public-profile', {
        method: 'PATCH',
        body: JSON.stringify({ public_profile_enabled: false }),
      }),
      locals: {},
    } as never);

    expect(res.status).toBe(200);
    expect(updatePayloads).toHaveLength(1);
    expect(updatePayloads[0]).toEqual({
      public_profile_enabled: false,
      public_profile_updated_by: 'user-sint-1',
    });
  });

  it('records explicit public_profile_opt_out and forces public_profile_enabled=false', async () => {
    const updatePayloads: Array<Record<string, unknown>> = [];
    const doctor = buildDoctorRow({ public_profile_enabled: false, public_profile_opt_out: false });

    const admin = {
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn(async () => ({ data: doctor, error: null })),
          })),
        })),
        update: vi.fn((patch: Record<string, unknown>) => {
          updatePayloads.push(patch);
          return {
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                select: vi.fn(() => ({
                  single: vi.fn(async () => ({ data: { ...doctor, ...patch }, error: null })),
                })),
              })),
            })),
          };
        }),
      })),
    };
    mockCreateAstroAdminClient.mockReturnValue(admin);

    const res = await PATCH({
      request: new Request('https://doctor.autamedica.com/api/doctors/public-profile', {
        method: 'PATCH',
        body: JSON.stringify({ public_profile_opt_out: true }),
      }),
      locals: {},
    } as never);

    expect(res.status).toBe(200);
    expect(updatePayloads).toHaveLength(1);
    expect(updatePayloads[0]).toEqual({
      public_profile_opt_out: true,
      public_profile_enabled: false,
      public_profile_updated_by: 'user-sint-1',
    });
  });

  it('GET falls back safely to base columns when opt-out migration has not been applied yet', async () => {
    const legacyDoctor = buildDoctorRow();
    delete (legacyDoctor as Record<string, unknown>).public_profile_opt_out;
    delete (legacyDoctor as Record<string, unknown>).public_profile_opt_out_at;

    let doctorSelectCalls = 0;
    const admin = {
      from: vi.fn((table: string) => {
        if (table === 'doctors') {
          return {
            select: vi.fn((columns: string) => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn(async () => {
                  doctorSelectCalls += 1;
                  if (columns.includes('public_profile_opt_out')) {
                    return {
                      data: null,
                      error: { code: '42703', message: 'column doctors.public_profile_opt_out does not exist' },
                    };
                  }
                  return { data: legacyDoctor, error: null };
                }),
              })),
            })),
          };
        }
        if (table === 'profiles') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn(async () => ({
                  data: { first_name: 'Sint', last_name: 'Uno', avatar_url: null },
                  error: null,
                })),
              })),
            })),
          };
        }
        if (table === 'doctor_licenses') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn(async () => ({ data: [], error: null })),
              })),
            })),
          };
        }
        if (table === 'vademecum_interaction_validations') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn(() => ({
                  eq: vi.fn(async () => ({ count: 0, error: null })),
                })),
              })),
            })),
          };
        }
        throw new Error(`unexpected table ${table}`);
      }),
    };
    mockCreateAstroAdminClient.mockReturnValue(admin);

    const res = await GET({
      request: new Request('https://doctor.autamedica.com/api/doctors/public-profile'),
      locals: {},
    } as never);

    expect(res.status).toBe(200);
    expect(doctorSelectCalls).toBe(2);
    const body = (await res.json()) as { data: { public_profile_opt_out: boolean; public_profile_opt_out_at: null } };
    expect(body.data.public_profile_opt_out).toBe(false);
    expect(body.data.public_profile_opt_out_at).toBeNull();
  });

  it('GET returns public_profile_slug and falls back cleanly when only public_profile_slug is missing', async () => {
    const withSlug = buildDoctorRow({ public_profile_slug: 'sint-uno' });
    const withoutSlug = buildDoctorRow();

    let calls = 0;
    const adminWithSlug = {
      from: vi.fn((table: string) => {
        if (table === 'doctors') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn(async () => ({ data: withSlug, error: null })),
              })),
            })),
          };
        }
        if (table === 'profiles') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn(async () => ({
                  data: { first_name: 'Sint', last_name: 'Uno', avatar_url: null },
                  error: null,
                })),
              })),
            })),
          };
        }
        if (table === 'doctor_licenses') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn(async () => ({ data: [], error: null })),
              })),
            })),
          };
        }
        if (table === 'vademecum_interaction_validations') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn(() => ({
                  eq: vi.fn(async () => ({ count: 0, error: null })),
                })),
              })),
            })),
          };
        }
        throw new Error(`unexpected table ${table}`);
      }),
    };
    mockCreateAstroAdminClient.mockReturnValue(adminWithSlug);

    const okRes = await GET({
      request: new Request('https://doctor.autamedica.com/api/doctors/public-profile'),
      locals: {},
    } as never);
    expect(okRes.status).toBe(200);
    const okBody = (await okRes.json()) as { data: { public_profile_slug: string | null } };
    expect(okBody.data.public_profile_slug).toBe('sint-uno');

    const adminFallback = {
      from: vi.fn((table: string) => {
        if (table === 'doctors') {
          return {
            select: vi.fn((columns: string) => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn(async () => {
                  calls += 1;
                  if (columns.includes('public_profile_slug')) {
                    return {
                      data: null,
                      error: { code: '42703', message: 'column doctors.public_profile_slug does not exist' },
                    };
                  }
                  return { data: withoutSlug, error: null };
                }),
              })),
            })),
          };
        }
        if (table === 'profiles') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn(async () => ({
                  data: { first_name: 'Sint', last_name: 'Uno', avatar_url: null },
                  error: null,
                })),
              })),
            })),
          };
        }
        if (table === 'doctor_licenses') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn(async () => ({ data: [], error: null })),
              })),
            })),
          };
        }
        if (table === 'vademecum_interaction_validations') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn(() => ({
                  eq: vi.fn(async () => ({ count: 0, error: null })),
                })),
              })),
            })),
          };
        }
        throw new Error(`unexpected table ${table}`);
      }),
    };
    mockCreateAstroAdminClient.mockReturnValue(adminFallback);

    const fbRes = await GET({
      request: new Request('https://doctor.autamedica.com/api/doctors/public-profile'),
      locals: {},
    } as never);
    expect(fbRes.status).toBe(200);
    expect(calls).toBe(2);
    const fbBody = (await fbRes.json()) as { data: { public_profile_slug: string | null; public_profile_opt_out: boolean } };
    expect(fbBody.data.public_profile_slug).toBeNull();
    expect(fbBody.data.public_profile_opt_out).toBe(false);
  });
});
