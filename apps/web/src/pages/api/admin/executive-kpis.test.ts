import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { APIRoute } from 'astro';

const state = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  authorized: true,
  role: 'platform_admin',
  failed: '',
}));
vi.mock('@/lib/admin/auth', () => ({
  resolveAdminRole: async () => state.authorized ? state.role : null,
}));
vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: () => ({
    from(table: string) {
      let start = 0;
      let end = 999;
      const filters: ((row: Record<string, unknown>) => boolean)[] = [];
      const query = {
        select(_cols: string) { return query; },
        gte(field: string, date: string) {
          filters.push(row => String(row[field] ?? '') >= date); return query;
        },
        order(_field: string) { return query; },
        range(a: number, b: number) { start = a; end = b; return query; },
        then(resolve: (data: unknown) => unknown) {
          const rows = (state.tables[table] ?? []).filter(row => filters.every(predicate => predicate(row)));
          return Promise.resolve({
            data: rows.slice(start, end + 1),
            error: state.failed === table ? { message: 'test database failure' } : null,
          }).then(resolve);
        },
      };
      return query;
    },
  }),
}));
import { GET } from './executive-kpis';

const iso = new Date(Date.now() - 1000).toISOString();
async function run(country = 'BR', days = 30, qaScope?: string) {
  const qs = qaScope ? `&qaScope=${qaScope}` : '';
  return GET({
    request: new Request(`https://admin.autamedica.com/api/admin/executive-kpis?country=${country}&days=${days}${qs}`),
    locals: { session: { user: { id: 'admin-id' } } },
  } as unknown as Parameters<APIRoute>[0]);
}
beforeEach(() => {
  state.tables = {};
  state.authorized = true;
  state.role = 'platform_admin';
  state.failed = '';
});

describe('executive admin KPIs', () => {
  it('blocks unauthenticated access without querying a protected table', async () => {
    state.authorized = false;
    expect((await run()).status).toBe(403);
  });
  it('prevents tenant admins from accessing platform-wide financial metrics', async () => {
    state.role = 'organization_admin';
    expect((await run()).status).toBe(403);
  });
  it('rejects country mixing and arbitrary time windows', async () => {
    expect((await run('ALL')).status).toBe(400);
    expect((await run('BR', 365)).status).toBe(400);
  });
  it('never places legacy countryless dispatches in Brasil', async () => {
    state.tables.pharmacy_dispatch_requests = [
      { id: 'older', care_country: null, status: 'completed', created_at: iso, call_started_at: iso, referral_partner_id: null },
      { id: 'ar', care_country: 'AR', status: 'expired', created_at: iso, referral_partner_id: null },
      { id: 'br', care_country: 'BR', status: 'completed', created_at: iso, call_started_at: iso, referral_partner_id: null },
    ];
    const result = await (await run()).json();
    expect(result.operational.requests).toBe(1);
    expect(result.quality.unattributed_country_requests).toBe(1);
    expect((await (await run('UNKNOWN')).json()).operational.requests).toBe(1);
    expect((await (await run('AR')).json()).operational.requests).toBe(1);
  });
  it('excludes drafts and counts one prescription-linked completed appointment only once', async () => {
    state.tables.patients = [{ id: 'patient-br', care_country: 'BR' }];
    state.tables.appointments = [{ id: 'a', patient_id: 'patient-br', status: 'completed', created_at: iso, deleted_at: null }];
    state.tables.prescriptions = [
      { id: 'draft', appointment_id: 'a', country_code: 'BR', status: 'draft', created_at: iso },
      { id: 'signed', appointment_id: 'a', country_code: 'BR', status: 'signed', created_at: iso },
      { id: 'sent', appointment_id: 'a', country_code: 'BR', status: 'sent', created_at: iso },
      { id: 'ar', appointment_id: 'a', country_code: 'AR', status: 'signed', created_at: iso },
    ];
    const body = await (await run()).json();
    expect(body.documents.prescriptions_total).toBe(3);
    expect(body.documents.prescriptions_draft).toBe(1);
    expect(body.documents.prescriptions_issued).toBe(2);
    expect(body.documents.completed_appointments_with_issued_prescription).toBe(1);
  });
  it('does not mix ARS with BRL and does not count pending payments as realized revenue', async () => {
    state.tables.patients = [{ id: 'p-br', care_country: 'BR' }, { id: 'p-ar', care_country: 'AR' }];
    state.tables.appointment_payments = [
      { id: 'br', patient_id: 'p-br', status: 'approved', currency: 'BRL', gross_amount: 7900, paid_at: iso, created_at: iso },
      { id: 'ar', patient_id: 'p-ar', status: 'approved', currency: 'ARS', gross_amount: 12000, paid_at: iso, created_at: iso },
      { id: 'pending', patient_id: 'p-br', status: 'pending', currency: 'BRL', gross_amount: 7900, paid_at: null, created_at: iso },
      { id: 'missing', patient_id: 'p-br', status: 'approved', currency: 'BRL', gross_amount: 1000, paid_at: null, created_at: iso },
    ];
    const br = await (await run()).json();
    expect(br.payments.approved_amount_by_currency).toEqual({ BRL: { count: 1, amount: 79 } });
    expect(br.payments.approved_without_paid_at).toBe(1);
    const ar = await (await run('AR')).json();
    expect(ar.payments.approved_amount_by_currency).toEqual({ ARS: { count: 1, amount: 120 } });
  });
  it('paginates historical patients and fails closed on database errors', async () => {
    state.tables.patients = Array.from({ length: 1804 }, (_, i) => ({ id: String(i), care_country: null }));
    const response = await run('UNKNOWN');
    expect(response.status).toBe(200);
    state.failed = 'patients';
    expect((await run()).status).toBe(500);
  });
  it('excludes QA accounts and their derived records by default and includes them only with explicit qaScope (Ref #1069)', async () => {
    state.tables.profiles = [
      { user_id: 'u-real', email: 'real@autamedica.org', is_qa: false },
      { user_id: 'u-qa', email: 'patient+qa@autamedica.test', is_qa: true },
    ];
    state.tables.patients = [
      { id: 'p-real', user_id: 'u-real', care_country: 'BR' },
      { id: 'p-qa', user_id: 'u-qa', care_country: 'BR' },
    ];
    state.tables.appointments = [
      { id: 'a-real', patient_id: 'p-real', status: 'completed', created_at: iso, deleted_at: null },
      { id: 'a-qa', patient_id: 'p-qa', status: 'completed', created_at: iso, deleted_at: null },
    ];
    state.tables.appointment_payments = [
      { id: 'pay-real', patient_id: 'p-real', status: 'approved', currency: 'BRL', gross_amount: 10000, paid_at: iso, created_at: iso },
      { id: 'pay-qa', patient_id: 'p-qa', status: 'approved', currency: 'BRL', gross_amount: 99900, paid_at: iso, created_at: iso },
    ];

    const prodOnly = await (await run('BR', 30)).json();
    expect(prodOnly.qa_scope).toBe('real_only');
    expect(prodOnly.qa_included).toBe(false);
    expect(prodOnly.appointments.total).toBe(1);
    expect(prodOnly.payments.approved_amount_by_currency).toEqual({ BRL: { count: 1, amount: 100 } });
    expect(prodOnly.quality.qa_excluded_appointments).toBe(1);
    expect(prodOnly.quality.qa_excluded_payments).toBe(1);

    const qaOnly = await (await run('BR', 30, 'qa_only')).json();
    expect(qaOnly.qa_scope).toBe('qa_only');
    expect(qaOnly.qa_included).toBe(true);
    expect(qaOnly.appointments.total).toBe(1);
    expect(qaOnly.payments.approved_amount_by_currency).toEqual({ BRL: { count: 1, amount: 999 } });

    const allScope = await (await run('BR', 30, 'all')).json();
    expect(allScope.appointments.total).toBe(2);
    expect(allScope.payments.approved_amount_by_currency).toEqual({ BRL: { count: 2, amount: 1099 } });
  });

  it('calculates explicit custom periods strictly in the requested IANA timezone and returns period_window', async () => {
    // 2026-12-23T01:30:00Z is 2026-12-22 22:30 in America/Sao_Paulo, and 2026-12-23 01:30 in UTC.
    state.tables.pharmacy_dispatch_requests = [
      { id: 'br-midnight', care_country: 'BR', status: 'completed', created_at: '2026-12-23T01:30:00.000Z', call_started_at: '2026-12-23T01:32:00.000Z', referral_partner_id: null },
    ];

    const spRes = await GET({
      request: new Request('https://admin.autamedica.com/api/admin/executive-kpis?country=BR&period=custom&from=2026-12-23&to=2026-12-23&tz=America/Sao_Paulo'),
      locals: { session: { user: { id: 'admin-id' } } },
    } as unknown as Parameters<APIRoute>[0]);
    expect(spRes.status).toBe(200);
    const spJson = await spRes.json();
    expect(spJson.period_window.time_zone).toBe('America/Sao_Paulo');
    expect(spJson.operational.requests).toBe(0);

    const utcRes = await GET({
      request: new Request('https://admin.autamedica.com/api/admin/executive-kpis?country=BR&period=custom&from=2026-12-23&to=2026-12-23&tz=UTC'),
      locals: { session: { user: { id: 'admin-id' } } },
    } as unknown as Parameters<APIRoute>[0]);
    expect(utcRes.status).toBe(200);
    const utcJson = await utcRes.json();
    expect(utcJson.period_window.time_zone).toBe('UTC');
    expect(utcJson.operational.requests).toBe(1);
  });
});
