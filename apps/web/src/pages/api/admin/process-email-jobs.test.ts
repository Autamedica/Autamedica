import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  jobs: [] as Array<Record<string, unknown>>,
  growthEvents: [] as Array<Record<string, unknown>>,
  logEvents: [] as Array<Record<string, unknown>>,
  profiles: [] as Array<Record<string, unknown>>,
  jobUpdates: [] as Array<{ id: string; patch: Record<string, unknown> }>,
}));

vi.mock('@autamedica/shared', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('@/lib/supabase', () => {
  const growth = {
    async rpc() {
      return { data: 0, error: null };
    },
    from(table: string) {
      if (table === 'email_jobs') {
        return {
          select() {
            const chain = {
              eq() {
                return chain;
              },
              lte() {
                return chain;
              },
              order() {
                return chain;
              },
              async limit() {
                return { data: state.jobs, error: null };
              },
            };
            return chain;
          },
          update(patch: Record<string, unknown>) {
            let targetId = '';
            const chain = {
              eq(col: string, val: string) {
                if (col === 'id') targetId = val;
                return chain;
              },
              select() {
                return {
                  async maybeSingle() {
                    state.jobUpdates.push({ id: targetId, patch });
                    return { data: { id: targetId }, error: null };
                  },
                };
              },
              then(resolve: (res: unknown) => unknown) {
                state.jobUpdates.push({ id: targetId, patch });
                return Promise.resolve({ error: null }).then(resolve);
              },
            };
            return chain;
          },
        };
      }
      if (table === 'email_events') {
        return {
          select() {
            const chain = {
              in() {
                return chain;
              },
              async limit() {
                return { data: state.growthEvents, error: null };
              },
            };
            return chain;
          },
          async upsert(row: Record<string, unknown>) {
            state.growthEvents.push(row);
            return { error: null };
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
                in() {
                  return chain;
                },
                async limit() {
                  return { data: state.logEvents, error: null };
                },
              };
              return chain;
            },
            async insert(row: Record<string, unknown>) {
              state.logEvents.push(row);
              return { error: null };
            },
          };
        }
        if (table === 'profiles') {
          return {
            select() {
              const chain = {
                in() {
                  return chain;
                },
                async limit() {
                  return { data: state.profiles, error: null };
                },
              };
              return chain;
            },
          };
        }
        throw new Error(`Unexpected public table ${table}`);
      },
    }),
  };
});

import { POST } from './process-email-jobs';

const originalFetch = globalThis.fetch;

beforeEach(() => {
  state.jobs = [];
  state.growthEvents = [];
  state.logEvents = [];
  state.profiles = [];
  state.jobUpdates = [];
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function runProcessor(env: Record<string, string>) {
  return POST({
    request: new Request('https://www.autamedica.com/api/admin/process-email-jobs', {
      method: 'POST',
      headers: { Authorization: 'Bearer cron-secret' },
    }),
    locals: {
      runtime: {
        env: { CRON_SECRET: 'cron-secret', ...env },
      },
    },
  } as unknown as Parameters<typeof POST>[0]);
}

describe('POST /api/admin/process-email-jobs (Ref #1071)', () => {
  it('falls back from Brevo to Resend automatically when Brevo is down and records sent telemetry', async () => {
    state.jobs = [
      {
        id: 'job-fallback-1',
        job_type: 'patient_prescription_ready',
        recipient_email: 'paciente@dominio-real.com.br',
        recipient_name: 'Camila (Fictício)',
        dedupe_key: 'rx:fallback-1',
        template_data: { locale: 'pt', country: 'BR', cuir: 'MEMED-DEMO-1' },
        attempts: 0,
        max_attempts: 3,
      },
    ];

    const calls: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.includes('api.brevo.com')) {
        return new Response('Brevo outage', { status: 503 });
      }
      return new Response(JSON.stringify({ id: 're_fallback_ok_1' }), { status: 200 });
    }) as unknown as typeof fetch;

    const res = await runProcessor({
      BREVO_API_KEY: 'xkeysib-test',
      RESEND_API_KEY: 're_test',
      EMAIL_ENVIRONMENT: 'production',
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.sent).toBe(1);
    expect(body.results[0]).toMatchObject({
      status: 'sent',
      provider: 'resend',
      used_fallback: true,
      locale: 'pt',
      country: 'BR',
    });
    expect(calls).toHaveLength(2);
    // Recorded canonical sent event in both tables so admin never shows 0 events
    expect(state.growthEvents).toHaveLength(1);
    expect(state.logEvents).toHaveLength(1);
  });

  it('enforces suppression and opt-out rules: blocks marketing opt-out, continues essential transactional, flags hard bounce', async () => {
    state.growthEvents = [
      {
        id: 1,
        provider: 'brevo',
        provider_event_id: 'hb-1',
        event_type: 'hard_bounce',
        recipient_email: 'bounced@dominio-real.com',
        occurred_at: '2026-12-22T10:00:00.000Z',
      },
    ];
    state.profiles = [
      { email: 'unsub@dominio-real.com', newsletter_subscribed: false, care_country: 'AR' },
    ];
    state.jobs = [
      {
        id: 'job-hard-bounce',
        job_type: 'appointment_reminder',
        recipient_email: 'bounced@dominio-real.com',
        recipient_name: 'Usuario Rebote',
        dedupe_key: 'appt:hb',
        template_data: {},
        attempts: 0,
        max_attempts: 3,
      },
      {
        id: 'job-marketing-optout',
        job_type: 'nurturing',
        recipient_email: 'unsub@dominio-real.com',
        recipient_name: 'Usuario Baja',
        dedupe_key: 'nurt:optout',
        template_data: {},
        attempts: 0,
        max_attempts: 3,
      },
      {
        id: 'job-essential-optout',
        job_type: 'appointment_reminder',
        recipient_email: 'unsub@dominio-real.com',
        recipient_name: 'Usuario Baja',
        dedupe_key: 'appt:optout',
        template_data: {},
        attempts: 0,
        max_attempts: 3,
      },
    ];

    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ messageId: '<brevo-ok-1@mailin.fr>' }), { status: 201 }),
    ) as unknown as typeof fetch;

    const res = await runProcessor({
      BREVO_API_KEY: 'xkeysib-test',
      EMAIL_ENVIRONMENT: 'production',
    });

    const body = await res.json();
    expect(body.sent).toBe(1);
    expect(body.suppressed).toBe(2);
    expect(body.results).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'job-hard-bounce', status: 'suppressed' }),
        expect.objectContaining({ id: 'job-marketing-optout', status: 'cancelled', reason: 'unsubscribed_marketing_opt_out' }),
        expect.objectContaining({ id: 'job-essential-optout', status: 'sent', provider: 'brevo' }),
      ]),
    );
  });

  it('blocks real external recipients when EMAIL_ENVIRONMENT=qa or EMAIL_SAFE_MODE=true', async () => {
    state.jobs = [
      {
        id: 'job-qa-blocked',
        job_type: 'welcome',
        recipient_email: 'real.person@gmail.com',
        recipient_name: 'Real',
        dedupe_key: 'welcome:real',
        template_data: {},
        attempts: 0,
        max_attempts: 3,
      },
    ];

    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const res = await runProcessor({
      BREVO_API_KEY: 'xkeysib-test',
      EMAIL_ENVIRONMENT: 'qa',
      EMAIL_QA_ALLOWLIST: 'qa.inbox@internal.test',
    });

    const body = await res.json();
    expect(body.sent).toBe(0);
    expect(body.results[0]).toMatchObject({
      id: 'job-qa-blocked',
      status: 'cancelled',
      reason: 'qa_guard_blocked_real_recipient',
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
