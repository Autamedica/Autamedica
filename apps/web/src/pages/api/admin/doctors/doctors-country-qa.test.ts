import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { APIRoute } from 'astro';

const state = vi.hoisted(() => ({
  role: 'platform_admin' as string,
  doctors: [] as Array<Record<string, unknown>>,
  licenses: [] as Array<Record<string, unknown>>,
  rpcCalls: [] as Array<{ name: string; args: Record<string, unknown> }>,
}));

vi.mock('@autamedica/shared', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: 'admin-1' } }, error: null }),
    },
    storage: {
      from: () => ({
        createSignedUrl: async () => ({ data: { signedUrl: 'https://example.invalid/signed' }, error: null }),
      }),
    },
    rpc: async (name: string, args: Record<string, unknown>) => {
      state.rpcCalls.push({ name, args });
      if (name === 'admin_license_verification_monitoring') {
        return { data: [], error: null };
      }
      return { data: { user_id: args.p_target_user_id }, error: null };
    },
    from(table: string) {
      let filterEq: Array<[string, unknown]> = [];
      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: (col: string, val: unknown) => {
          filterEq.push([col, val]);
          return chain;
        },
        in: () => chain,
        order: () => chain,
        limit: () => chain,
        maybeSingle: async () => {
          if (table === 'profiles') {
            const uid = filterEq.find(([c]) => c === 'user_id')?.[1];
            if (uid === 'admin-1') return { data: { role: state.role }, error: null };
            return { data: { base_country_code: 'AR', is_qa: false }, error: null };
          }
          if (table === 'doctors') {
            const id = filterEq.find(([c]) => c === 'id')?.[1];
            const found = state.doctors.find((d) => d.id === id);
            return { data: found ?? null, error: null };
          }
          return { data: null, error: null };
        },
        single: async () => ({ data: state.doctors[0] ?? null, error: null }),
        update: () => ({
          eq: () => Promise.resolve({ error: null }),
        }),
        then: (resolve: (v: unknown) => unknown) => {
          if (table === 'doctors') return Promise.resolve({ data: state.doctors, error: null }).then(resolve);
          if (table === 'doctor_licenses') return Promise.resolve({ data: state.licenses, error: null }).then(resolve);
          return Promise.resolve({ data: [], error: null }).then(resolve);
        },
      };
      return chain;
    },
  }),
}));

import { GET } from './index';
import { PUT } from './[id]';

const makeLocals = () => ({ session: { user: { id: 'admin-1' } }, runtime: { env: {} } });

describe('Admin Doctors Country, Habilitations & QA API (Ref #1069)', () => {
  beforeEach(() => {
    state.role = 'platform_admin';
    state.rpcCalls = [];
    state.doctors = [
      {
        id: 'doc-real-ar',
        user_id: 'u-doc-real',
        specialty: 'Clínica Médica',
        license_number: '112233',
        license_type: 'MN',
        care_country: 'AR',
        enrollment_jurisdiction: 'CABA',
        active: true,
        profile: {
          user_id: 'u-doc-real',
          first_name: 'Synth',
          last_name: 'DoctorAR',
          email: 'synth.doc@autamedica.org',
          role: 'doctor',
          base_country_code: 'AR',
          base_country_source: 'document',
          preferred_locale: 'pt',
          is_qa: false,
        },
      },
      {
        id: 'doc-qa-br',
        user_id: 'u-doc-qa',
        specialty: 'Cardiología',
        license_number: 'CRM-999',
        license_type: 'CRM',
        care_country: 'BR',
        uf_brazil: 'SP',
        active: true,
        profile: {
          user_id: 'u-doc-qa',
          first_name: 'QA',
          last_name: 'DoctorBR',
          email: 'doctor+qa@autamedica.test',
          role: 'doctor',
          base_country_code: 'BR',
          is_qa: true,
          qa_reason: 'QA verification doctor',
        },
      },
    ];
    state.licenses = [
      {
        id: 'lic-1',
        doctor_id: 'doc-real-ar',
        license_type: 'MN',
        license_number: '112233',
        province: 'CABA',
        uf_brazil: null,
        status: 'active',
      },
      {
        id: 'lic-2',
        doctor_id: 'doc-real-ar',
        license_type: 'CRM',
        license_number: '554433',
        province: null,
        uf_brazil: 'RS',
        status: 'active',
        cfm_validation_status: 'valid',
      },
    ];
  });

  it('excludes QA doctors by default and separates base country from multi-country habilitations', async () => {
    const res = await GET({
      request: new Request('https://admin.autamedica.com/api/admin/doctors?withMeta=1'),
      locals: makeLocals(),
    } as unknown as Parameters<APIRoute>[0]);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.qaScope).toBe('real_only');
    expect(body.data.qaExcludedCount).toBe(1);
    expect(body.data.items).toHaveLength(1);
    const doc = body.data.items[0];
    expect(doc.base_country).toBe('AR');
    expect(doc.preferred_locale).toBe('pt');
    expect(doc.currency).toBe('ARS');
    expect(doc.habilitations).toHaveLength(2);
    expect(doc.habilitations.map((h: { country: string }) => h.country).sort()).toEqual(['AR', 'BR']);
  });

  it('requires authorized role and mandatory audit reason when changing doctor base country or QA status', async () => {
    const missingReason = await PUT({
      params: { id: 'doc-real-ar' },
      request: new Request('https://admin.autamedica.com/api/admin/doctors/doc-real-ar', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isQa: true, changeReason: 'no' }),
      }),
      locals: makeLocals(),
    } as unknown as Parameters<APIRoute>[0]);
    expect(missingReason.status).toBe(400);

    const ok = await PUT({
      params: { id: 'doc-real-ar' },
      request: new Request('https://admin.autamedica.com/api/admin/doctors/doc-real-ar', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseCountry: 'BR',
          careCountry: 'BR',
          isQa: true,
          changeReason: 'Isolating synthetic QA clinician account',
        }),
      }),
      locals: makeLocals(),
    } as unknown as Parameters<APIRoute>[0]);
    expect(ok.status).toBe(200);
    expect(state.rpcCalls.some((c) => c.name === 'admin_update_account_country_qa')).toBe(true);
  });
});
