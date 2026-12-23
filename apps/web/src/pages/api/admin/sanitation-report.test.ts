import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { APIRoute } from 'astro';

const state = vi.hoisted(() => ({
  authorized: true,
  tables: {} as Record<string, Array<Record<string, unknown>>>,
}));

vi.mock('@autamedica/shared', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('@/lib/api-auth', () => ({
  ADMIN_ROLES: ['admin', 'platform_admin'],
  isAuthed: (v: unknown) => !(v instanceof Response),
  withAuthRole: async () =>
    state.authorized
      ? { user: { id: 'admin-1', app_metadata: { role: 'platform_admin' } } }
      : new Response(JSON.stringify({ error: 'forbidden' }), { status: 403 }),
}));

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: () => ({
    from(table: string) {
      const chain: Record<string, unknown> = {
        select: () => chain,
        is: () => chain,
        limit: () => chain,
        then: (resolve: (v: unknown) => unknown) =>
          Promise.resolve({ data: state.tables[table] ?? [], error: null }).then(resolve),
      };
      return chain;
    },
  }),
}));

import { GET } from './sanitation-report';

describe('Admin Sanitation Report API (Ref #1069)', () => {
  beforeEach(() => {
    state.authorized = true;
    state.tables = {
      profiles: [
        { user_id: 'u-p-real-ok', email: 'real1@autamedica.org', role: 'patient', base_country_code: 'AR', is_qa: false },
        { user_id: 'u-p-real-missing', email: 'real2@autamedica.org', role: 'patient', base_country_code: null, is_qa: false },
        { user_id: 'u-p-qa', email: 'patient+qa@autamedica.test', role: 'patient', base_country_code: 'BR', is_qa: true, qa_expires_at: '2026-01-01T00:00:00Z' },
        { user_id: 'u-d-real-missing', email: 'doc.real@autamedica.org', role: 'doctor', base_country_code: null, is_qa: false },
        { user_id: 'u-d-qa', email: 'doc+qa@autamedica.test', role: 'doctor', base_country_code: 'AR', is_qa: true },
      ],
      patients: [
        { id: 'p-1', user_id: 'u-p-real-ok', care_country: 'AR', active: true },
        { id: 'p-2', user_id: 'u-p-real-missing', care_country: null, active: true },
        { id: 'p-qa', user_id: 'u-p-qa', care_country: 'BR', active: true },
      ],
      doctors: [
        { id: 'd-1', user_id: 'u-d-real-missing', care_country: null, active: true },
        { id: 'd-qa', user_id: 'u-d-qa', care_country: 'AR', active: true },
      ],
      appointments: [
        { id: 'a-real', patient_id: 'p-1', doctor_id: 'd-1' },
        { id: 'a-qa', patient_id: 'p-qa', doctor_id: 'd-1' },
      ],
      prescriptions: [
        { id: 'rx-qa', patient_id: 'p-1', doctor_id: 'd-qa', cuir: 'DEMO-RX-1' },
      ],
      medical_certificates: [
        { id: 'cert-qa', patient_id: 'p-qa', doctor_id: 'd-qa', cuir: 'DEMO-CERT-1' },
      ],
      appointment_payments: [
        { id: 'pay-qa', patient_id: 'p-qa', doctor_id: 'd-1' },
      ],
      pharmacy_dispatch_requests: [
        { id: 'disp-qa', patient_id: 'p-qa', assigned_doctor_id: 'd-qa', care_country: 'BR' },
      ],
    };
  });

  it('quantifies countryless legacy records and QA records mixed across derived tables with zero PII', async () => {
    const res = await GET({
      request: new Request('https://admin.autamedica.com/api/admin/sanitation-report'),
      locals: { runtime: { env: {} } },
    } as unknown as Parameters<APIRoute>[0]);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.patients).toMatchObject({
      real_total: 2,
      real_missing_country: 1,
      qa_total: 1,
    });
    expect(body.data.doctors).toMatchObject({
      real_total: 1,
      real_missing_country: 1,
      qa_total: 1,
    });
    expect(body.data.qa_isolation.qa_expired_accounts).toBe(1);
    expect(body.data.qa_isolation.derived_records_excluded_from_production).toEqual({
      appointments: 1,
      prescriptions: 1,
      certificates: 1,
      appointment_payments: 1,
      pharmacy_dispatches: 1,
    });
    expect(body.data.qa_isolation.total_derived_qa_records).toBe(5);
  });

  it('rejects unauthorized requests', async () => {
    state.authorized = false;
    const res = await GET({
      request: new Request('https://admin.autamedica.com/api/admin/sanitation-report'),
      locals: { runtime: { env: {} } },
    } as unknown as Parameters<APIRoute>[0]);
    expect(res.status).toBe(403);
  });
});
