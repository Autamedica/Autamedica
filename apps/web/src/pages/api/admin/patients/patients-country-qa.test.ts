import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { APIRoute } from 'astro';

const state = vi.hoisted(() => ({
  role: 'platform_admin' as string,
  profiles: [] as Array<Record<string, unknown>>,
  patients: [] as Array<Record<string, unknown>>,
  auditInserts: [] as Array<Record<string, unknown>>,
  rpcCalls: [] as Array<{ name: string; args: Record<string, unknown> }>,
}));

vi.mock('@autamedica/shared', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: 'admin-1' } }, error: null }),
      admin: {
        createUser: async () => ({ data: { user: { id: 'new-user-1' } }, error: null }),
        updateUserById: async () => ({ data: {}, error: null }),
        deleteUser: async () => ({ data: {}, error: null }),
      },
    },
    rpc: async (name: string, args: Record<string, unknown>) => {
      state.rpcCalls.push({ name, args });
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
        or: () => chain,
        order: () => chain,
        limit: () => chain,
        maybeSingle: async () => {
          if (table === 'profiles') {
            const uid = filterEq.find(([c]) => c === 'user_id')?.[1];
            if (uid === 'admin-1') return { data: { role: state.role }, error: null };
            const found = state.profiles.find((p) => p.user_id === uid);
            return { data: found ?? null, error: null };
          }
          if (table === 'patients') {
            const id = filterEq.find(([c]) => c === 'id')?.[1];
            const found = state.patients.find((p) => p.id === id);
            return { data: found ?? null, error: null };
          }
          return { data: null, error: null };
        },
        single: async () => {
          if (table === 'patients') {
            const id = filterEq.find(([c]) => c === 'id')?.[1];
            const found = state.patients.find((p) => p.id === id);
            return { data: found ?? { id: 'pat-1', care_country: 'BR', active: true }, error: null };
          }
          return { data: null, error: null };
        },
        update: (payload: Record<string, unknown>) => {
          const updateChain = {
            eq: () => ({
              select: () => ({
                single: async () => ({
                  data: { id: 'pat-1', care_country: 'BR', active: true, ...payload },
                  error: null,
                }),
              }),
              then: (resolve: (v: unknown) => unknown) => Promise.resolve({ error: null }).then(resolve),
            }),
          };
          return updateChain;
        },
        insert: (payload: Record<string, unknown>) => {
          if (table === 'audit_logs') {
            state.auditInserts.push(payload);
            return Promise.resolve({ error: null });
          }
          return {
            select: () => ({
              single: async () => ({ data: { id: 'new-pat-1', ...payload }, error: null }),
            }),
          };
        },
        then: (resolve: (v: unknown) => unknown) => {
          if (table === 'profiles') {
            return Promise.resolve({ data: state.profiles, error: null }).then(resolve);
          }
          if (table === 'audit_logs') {
            return Promise.resolve({ data: [], error: null }).then(resolve);
          }
          return Promise.resolve({ data: [], error: null }).then(resolve);
        },
      };
      return chain;
    },
  }),
}));

import { GET, POST } from './index';
import { PUT } from './[id]';

const makeLocals = () => ({ session: { user: { id: 'admin-1' } }, runtime: { env: {} } });

describe('Admin Patients Country & QA API (Ref #1069)', () => {
  beforeEach(() => {
    state.role = 'platform_admin';
    state.auditInserts = [];
    state.rpcCalls = [];
    state.profiles = [
      {
        user_id: 'u-real-ar',
        first_name: 'Synth',
        last_name: 'PatientAR',
        email: 'synth.ar@autamedica.org',
        role: 'patient',
        base_country_code: 'AR',
        base_country_source: 'declared',
        preferred_locale: 'pt',
        is_qa: false,
        patient: [{ id: 'pat-real-ar', care_country: 'AR', active: true }],
      },
      {
        user_id: 'u-legacy-missing',
        first_name: 'Synth',
        last_name: 'Legacy',
        email: 'synth.legacy@autamedica.org',
        role: 'patient',
        base_country_code: null,
        is_qa: false,
        patient: [{ id: 'pat-legacy', care_country: null, active: true }],
      },
      {
        user_id: 'u-qa-br',
        first_name: 'QA',
        last_name: 'PatientBR',
        email: 'patient+qa@autamedica.test',
        role: 'patient',
        base_country_code: 'BR',
        is_qa: true,
        qa_reason: 'QA synthetic regression account',
        patient: [{ id: 'pat-qa-br', care_country: 'BR', active: true }],
      },
    ];
    state.patients = [
      { id: 'pat-real-ar', user_id: 'u-real-ar', care_country: 'AR', active: true },
    ];
  });

  it('excludes QA patients by default and exposes exact sanitation counters', async () => {
    const res = await GET({
      request: new Request('https://admin.autamedica.com/api/admin/patients?withMeta=1'),
      locals: makeLocals(),
    } as unknown as Parameters<APIRoute>[0]);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.qaScope).toBe('real_only');
    expect(body.data.qaExcludedCount).toBe(1);
    expect(body.data.sanitation.realMissingCountry).toBe(1);
    expect(body.data.items).toHaveLength(2);
    expect(body.data.items.every((p: { isQa: boolean }) => p.isQa === false)).toBe(true);
  });

  it('returns QA patients only when qaScope=qa_only or qaScope=all is explicitly requested', async () => {
    const res = await GET({
      request: new Request('https://admin.autamedica.com/api/admin/patients?qaScope=qa_only&withMeta=1'),
      locals: makeLocals(),
    } as unknown as Parameters<APIRoute>[0]);

    const body = await res.json();
    expect(body.data.items).toHaveLength(1);
    expect(body.data.items[0].isQa).toBe(true);
    expect(body.data.items[0].baseCountry).toBe('BR');
  });

  it('exports CSV with explicit scope declaration respecting country and QA filters', async () => {
    const res = await GET({
      request: new Request('https://admin.autamedica.com/api/admin/patients?country=AR&qaScope=real_only&format=csv'),
      locals: makeLocals(),
    } as unknown as Parameters<APIRoute>[0]);

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/csv');
    const csv = await res.text();
    expect(csv).toContain('# country_filter=AR');
    expect(csv).toContain('# qa_scope=real_only');
    expect(csv).toContain('# qa_included=false');
    expect(csv).toContain('# exported_rows=1');
    expect(csv).not.toContain('pat-qa-br');
  });

  it('requires valid base country when creating a patient', async () => {
    const res = await POST({
      request: new Request('https://admin.autamedica.com/api/admin/patients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName: 'Test',
          lastName: 'User',
          email: 'new.user@autamedica.org',
        }),
      }),
      locals: makeLocals(),
    } as unknown as Parameters<APIRoute>[0]);

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.message).toBe('base_country_required');
  });

  it('blocks country/QA mutation for organization_admin and requires mandatory audit reason for platform_admin', async () => {
    state.role = 'organization_admin';
    const denied = await PUT({
      params: { id: 'pat-real-ar' },
      request: new Request('https://admin.autamedica.com/api/admin/patients/pat-real-ar', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseCountry: 'BR',
          careCountry: 'BR',
          changeReason: 'Attempted by tenant admin',
        }),
      }),
      locals: makeLocals(),
    } as unknown as Parameters<APIRoute>[0]);
    expect(denied.status).toBe(403);

    state.role = 'platform_admin';
    const noReason = await PUT({
      params: { id: 'pat-real-ar' },
      request: new Request('https://admin.autamedica.com/api/admin/patients/pat-real-ar', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseCountry: 'BR',
          careCountry: 'BR',
          changeReason: 'short',
        }),
      }),
      locals: makeLocals(),
    } as unknown as Parameters<APIRoute>[0]);
    expect(noReason.status).toBe(400);

    const allowed = await PUT({
      params: { id: 'pat-real-ar' },
      request: new Request('https://admin.autamedica.com/api/admin/patients/pat-real-ar', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseCountry: 'BR',
          careCountry: 'BR',
          isQa: true,
          changeReason: 'Verified test fixture moved to QA scope',
        }),
      }),
      locals: makeLocals(),
    } as unknown as Parameters<APIRoute>[0]);
    expect(allowed.status).toBe(200);
    expect(state.rpcCalls).toHaveLength(1);
    expect(state.rpcCalls[0].name).toBe('admin_update_account_country_qa');
    expect(state.rpcCalls[0].args).toMatchObject({
      p_target_user_id: 'u-real-ar',
      p_base_country_code: 'BR',
      p_care_country: 'BR',
      p_is_qa: true,
    });
  });
});
