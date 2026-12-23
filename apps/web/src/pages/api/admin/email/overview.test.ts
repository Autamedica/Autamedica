import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  authResponse: null as Response | null,
  jobs: [] as Array<Record<string, unknown>>,
  growthEvents: [] as Array<Record<string, unknown>>,
  logEvents: [] as Array<Record<string, unknown>>,
  profiles: [] as Array<Record<string, unknown>>,
  auditLogs: [] as Array<Record<string, unknown>>,
  insertedJobs: [] as Array<Record<string, unknown>>,
  insertedAudits: [] as Array<Record<string, unknown>>,
}));

vi.mock('@autamedica/shared', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('@/lib/api-auth', () => ({
  ADMIN_ROLES: ['organization_admin', 'platform_admin', 'admin'],
  isAuthed: (res: unknown) => !(res instanceof Response),
  withAuthRole: vi.fn(async () => {
    if (state.authResponse) return state.authResponse;
    return {
      user: { id: '11111111-1111-1111-1111-111111111111', app_metadata: { role: 'platform_admin' } },
      supabase: {},
    };
  }),
}));

vi.mock('@/lib/supabase', () => {
  const growth = {
    from(table: string) {
      if (table === 'email_jobs') {
        return {
          select() {
            let eqId: string | null = null;
            const chain = {
              eq(col: string, val: string) {
                if (col === 'id') eqId = val;
                return chain;
              },
              order() {
                return chain;
              },
              async limit() {
                return { data: state.jobs, error: null };
              },
              async maybeSingle() {
                const match = state.jobs.find((job) => job.id === eqId) ?? null;
                return { data: match, error: null };
              },
            };
            return chain;
          },
          insert(row: Record<string, unknown>) {
            state.insertedJobs.push(row);
            return {
              select() {
                return {
                  async maybeSingle() {
                    return { data: { id: '22222222-2222-2222-2222-222222222222' }, error: null };
                  },
                };
              },
            };
          },
        };
      }
      if (table === 'email_events') {
        return {
          select() {
            const chain = {
              eq() {
                return chain;
              },
              order() {
                return chain;
              },
              async limit() {
                return { data: state.growthEvents, error: null };
              },
            };
            return chain;
          },
        };
      }
      throw new Error(`Unexpected growth table ${table}`);
    },
  };

  return {
    createAstroAdminClient: () => ({
      schema: () => growth,
      from(table: string) {
        if (table === 'email_events_log') {
          return {
            select() {
              const chain = {
                ilike() {
                  return chain;
                },
                order() {
                  return chain;
                },
                async limit() {
                  return { data: state.logEvents, error: null };
                },
              };
              return chain;
            },
          };
        }
        if (table === 'profiles') {
          return {
            select() {
              const chain = {
                ilike() {
                  return chain;
                },
                order() {
                  return chain;
                },
                async limit() {
                  return { data: state.profiles, error: null };
                },
                async maybeSingle() {
                  return { data: state.profiles[0] ?? null, error: null };
                },
              };
              return chain;
            },
          };
        }
        if (table === 'audit_logs') {
          return {
            select() {
              const chain = {
                eq() {
                  return chain;
                },
                order() {
                  return chain;
                },
                async limit() {
                  return { data: state.auditLogs, error: null };
                },
              };
              return chain;
            },
            async insert(row: Record<string, unknown>) {
              state.insertedAudits.push(row);
              return { error: null };
            },
          };
        }
        throw new Error(`Unexpected table ${table}`);
      },
    }),
  };
});

import { GET as getOverview } from './overview';
import { POST as postResend } from './resend';

beforeEach(() => {
  state.authResponse = null;
  state.jobs = [];
  state.growthEvents = [];
  state.logEvents = [];
  state.profiles = [];
  state.auditLogs = [];
  state.insertedJobs = [];
  state.insertedAudits = [];
});

describe('Admin email overview & audited resend APIs (Ref #1071)', () => {
  it('enforces admin authorization on overview endpoint', async () => {
    state.authResponse = new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 });
    const res = await getOverview({
      request: new Request('https://www.autamedica.com/api/admin/email/overview'),
      locals: { runtime: { env: {} } },
    } as unknown as Parameters<typeof getOverview>[0]);
    expect(res.status).toBe(401);
  });

  it('reconciles Brevo + Resend events, explains zero states, and returns PT/ES template previews', async () => {
    const now = new Date().toISOString();
    state.jobs = [
      {
        id: '33333333-3333-3333-3333-333333333333',
        job_type: 'patient_prescription_ready',
        status: 'sent',
        recipient_email: 'paciente@dominio-real.com.ar',
        dedupe_key: 'rx:overview-1',
        provider: 'brevo',
        provider_message_id: '<msg-overview-1@mailin.fr>',
        sent_at: now,
        created_at: now,
        template_data: { locale: 'es', country: 'AR' },
      },
    ];
    state.growthEvents = [
      {
        id: 500,
        provider: 'brevo',
        provider_event_id: 'brevo:evt-500',
        event_type: 'delivered',
        message_id: 'msg-overview-1@mailin.fr',
        recipient_email: 'paciente@dominio-real.com.ar',
        subject: 'AutaMedica · Nueva receta digital disponible en tu portal',
        occurred_at: now,
        received_at: now,
      },
    ];

    const res = await getOverview({
      request: new Request('https://www.autamedica.com/api/admin/email/overview?days=30&qaScope=real_only'),
      locals: {
        runtime: {
          env: {
            BREVO_API_KEY: 'xkeysib-configured',
            BREVO_WEBHOOK_SECRET: 'brevo-secret',
            RESEND_API_KEY: 're_configured',
            RESEND_WEBHOOK_SECRET: 'whsec_configured',
          },
        },
      },
    } as unknown as Parameters<typeof getOverview>[0]);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.summary.delivered).toBe(1);
    expect(body.data.deliveries[0].state).toBe('delivered');
    expect(body.data.templates.length).toBeGreaterThanOrEqual(10);
    expect(body.data.providers).toHaveLength(2);
  });

  it('queues an audited resend for eligible failed jobs and blocks expiring auth code resends', async () => {
    const failedJobId = '44444444-4444-4444-4444-444444444444';
    const recoveryJobId = '55555555-5555-5555-5555-555555555555';
    const now = new Date().toISOString();

    state.jobs = [
      {
        id: failedJobId,
        job_type: 'appointment_reminder',
        status: 'failed',
        recipient_email: 'paciente@dominio-real.com.br',
        dedupe_key: 'appt:failed-1',
        created_at: now,
        template_data: { locale: 'pt', country: 'BR' },
      },
      {
        id: recoveryJobId,
        job_type: 'password_recovery',
        status: 'failed',
        recipient_email: 'paciente@dominio-real.com.br',
        dedupe_key: 'pwd:failed-1',
        created_at: now,
        template_data: { locale: 'pt', country: 'BR' },
      },
    ];

    const okRes = await postResend({
      request: new Request('https://www.autamedica.com/api/admin/email/resend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId: failedJobId, reason: 'Brevo recovered after outage' }),
      }),
      locals: { runtime: { env: {} } },
    } as unknown as Parameters<typeof postResend>[0]);

    expect(okRes.status).toBe(200);
    const okBody = await okRes.json();
    expect(okBody.data.queued).toBe(true);
    expect(okBody.data.auditLogged).toBe(true);
    expect(state.insertedJobs).toHaveLength(1);
    expect(state.insertedAudits).toHaveLength(1);

    const blockedRes = await postResend({
      request: new Request('https://www.autamedica.com/api/admin/email/resend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId: recoveryJobId, reason: 'Trying to resend expired code' }),
      }),
      locals: { runtime: { env: {} } },
    } as unknown as Parameters<typeof postResend>[0]);

    expect(blockedRes.status).toBe(422);
  });
});
