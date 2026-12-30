import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  jobs: [] as Array<Record<string, unknown>>,
  appointments: [] as Array<Record<string, unknown>>,
  deliveries: [] as Array<Record<string, unknown>>,
  growthEvents: [] as Array<Record<string, unknown>>,
  logEvents: [] as Array<Record<string, unknown>>,
  profiles: [] as Array<Record<string, unknown>>,
  jobUpdates: [] as Array<{ id: string; patch: Record<string, unknown> }>,
  sweepCalls: [] as Array<Record<string, unknown>>,
  reminderCalls: 0,
  anamnesisRpcError: null as string | null,
}));

vi.mock('@autamedica/shared', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  getServerEnvOrDefault: vi.fn(() => undefined),
}));

vi.mock('@/lib/supabase', () => {
  const growth = {
    async rpc(name: string) {
      if (name === 'enqueue_anamnesis_reminders' && state.anamnesisRpcError) {
        return { data: null, error: { message: state.anamnesisRpcError } };
      }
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
      if (table === 'appointment_notification_deliveries') {
        return {
          select() {
            let targetDedupeKey = '';
            const chain = {
              eq(col: string, val: string) {
                if (col === 'dedupe_key') targetDedupeKey = val;
                return chain;
              },
              async maybeSingle() {
                const found = state.deliveries.find((d) => d.dedupe_key === targetDedupeKey) ?? null;
                return { data: found, error: null };
              },
            };
            return chain;
          },
          async upsert(row: Record<string, unknown>) {
            const idx = state.deliveries.findIndex((d) => d.dedupe_key === row.dedupe_key);
            if (idx >= 0) state.deliveries[idx] = { ...state.deliveries[idx], ...row };
            else state.deliveries.push(row);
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
        if (table === 'appointments') {
          return {
            select() {
              const chain = {
                in() {
                  return chain;
                },
                async limit() {
                  return { data: state.appointments, error: null };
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

vi.mock('@/lib/doctors/services/doctor-agenda-lifecycle.service', () => ({
  runDoctorAgendaLifecycleSweep: vi.fn(
    async (
      _admin: unknown,
      _env: unknown,
      options: Record<string, unknown>,
    ) => {
      state.sweepCalls.push(options);
      return {
        dryRun: options.dryRun,
        enqueueGateEnabled: options.enqueueEnabled,
        reinforceGateEnabled: options.reinforcePausedAppointmentsEnabled,
        summary: {
          evaluatedDoctorsWithRealAvailability: 3,
          activeRecentDoctors: 1,
          warningDay11Doctors: 1,
          pausedDoctors: 1,
          warningsEnqueued: 1,
          pausedFuturePaidAppointments: 1,
          pausedFuturePaidReinforced: 1,
          appointmentsCancelled: 0,
        },
        pausedDoctorUpcomingAlerts: [],
      };
    },
  ),
}));


vi.mock('@/lib/notifications/doctor-external-notifications', () => ({
  enqueueDueDoctorAppointmentReminders: vi.fn(async () => {
    state.reminderCalls += 1;
    return { scanned: 0, dispatched: 0 };
  }),
}));

import { POST } from './process-email-jobs';

const originalFetch = globalThis.fetch;

beforeEach(() => {
  state.jobs = [];
  state.appointments = [];
  state.deliveries = [];
  state.growthEvents = [];
  state.logEvents = [];
  state.profiles = [];
  state.jobUpdates = [];
  state.sweepCalls = [];
  state.reminderCalls = 0;
  state.anamnesisRpcError = null;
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

  it('expires historical doctor_new_appointment and past-appointment reminder jobs without sending (#1429)', async () => {
    const pastIso = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
    const staleCreatedIso = new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString();
    const futureIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    state.appointments = [
      { id: 'apt-past-1', status: 'confirmed', start_time: pastIso, end_time: pastIso, doctor_id: 'doc-1' },
      { id: 'apt-cancelled-1', status: 'cancelled', start_time: futureIso, end_time: futureIso, doctor_id: 'doc-1' },
    ];
    state.jobs = [
      {
        id: 'job-past-appt',
        job_type: 'doctor_new_appointment',
        appointment_id: 'apt-past-1',
        recipient_email: 'doctor@dominio-real.com.ar',
        recipient_name: 'Dra. Ficticia',
        dedupe_key: 'doctor_new_appointment:apt-past-1',
        template_data: { appointment_id: 'apt-past-1', appointment_start_time: pastIso },
        attempts: 0,
        max_attempts: 3,
        created_at: staleCreatedIso,
        scheduled_for: staleCreatedIso,
      },
      {
        id: 'job-cancelled-appt',
        job_type: 'doctor_appointment_reminder_2h',
        appointment_id: 'apt-cancelled-1',
        recipient_email: 'doctor@dominio-real.com.ar',
        recipient_name: 'Dra. Ficticia',
        dedupe_key: 'doctor_appt_t_pre_2h:apt-cancelled-1',
        template_data: { appointment_id: 'apt-cancelled-1', appointment_start_time: futureIso },
        attempts: 0,
        max_attempts: 3,
        created_at: new Date().toISOString(),
        scheduled_for: new Date().toISOString(),
      },
      {
        id: 'job-stale-backlog',
        job_type: 'doctor_new_appointment',
        recipient_email: 'doctor@dominio-real.com.ar',
        recipient_name: 'Dra. Ficticia',
        dedupe_key: 'doctor_new_appointment:legacy-backlog',
        template_data: {},
        attempts: 0,
        max_attempts: 3,
        created_at: staleCreatedIso,
        scheduled_for: staleCreatedIso,
      },
    ];

    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const res = await runProcessor({
      BREVO_API_KEY: 'xkeysib-test',
      EMAIL_ENVIRONMENT: 'production',
    });

    const body = await res.json();
    expect(body.sent).toBe(0);
    expect(body.expired).toBe(3);
    expect(body.results).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'job-past-appt', status: 'expired', reason: 'expired_past_appointment' }),
        expect.objectContaining({ id: 'job-cancelled-appt', status: 'expired', reason: 'expired_appointment_terminal_status:cancelled' }),
        expect.objectContaining({ id: 'job-stale-backlog', status: 'expired', reason: 'expired_stale_job_age' }),
      ]),
    );
    expect(state.jobUpdates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'job-past-appt', patch: expect.objectContaining({ status: 'cancelled' }) }),
        expect.objectContaining({ id: 'job-stale-backlog', patch: expect.objectContaining({ status: 'cancelled' }) }),
      ]),
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('prevents duplicate sends for already-delivered (appointment, event, email) and keeps failed email retryable (#1429)', async () => {
    const futureIso = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();
    const nowIso = new Date().toISOString();

    state.appointments = [
      { id: 'apt-dup-1', status: 'confirmed', start_time: futureIso, doctor_id: 'doc-1' },
      { id: 'apt-retry-1', status: 'confirmed', start_time: futureIso, doctor_id: 'doc-1' },
    ];
    state.deliveries = [
      {
        dedupe_key: 'apt-dup-1:t0_confirmed:email',
        status: 'sent',
      },
    ];
    state.jobs = [
      {
        id: 'job-duplicate',
        job_type: 'doctor_new_appointment',
        appointment_id: 'apt-dup-1',
        recipient_email: 'doctor@dominio-real.com.ar',
        recipient_name: 'Dr. Duplicado',
        dedupe_key: 'doctor_new_appointment:apt-dup-1:retry',
        template_data: { appointment_id: 'apt-dup-1', appointment_start_time: futureIso },
        attempts: 0,
        max_attempts: 3,
        created_at: nowIso,
        scheduled_for: nowIso,
      },
      {
        id: 'job-retryable-fail',
        job_type: 'doctor_new_appointment',
        appointment_id: 'apt-retry-1',
        recipient_email: 'doctor@dominio-real.com.ar',
        recipient_name: 'Dr. Reintento',
        dedupe_key: 'doctor_new_appointment:apt-retry-1',
        template_data: { appointment_id: 'apt-retry-1', appointment_start_time: futureIso },
        attempts: 0,
        max_attempts: 3,
        created_at: nowIso,
        scheduled_for: nowIso,
      },
    ];

    const fetchSpy = vi.fn(async () => new Response('Provider timeout', { status: 503 }));
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const res = await runProcessor({
      BREVO_API_KEY: 'xkeysib-test',
      EMAIL_ENVIRONMENT: 'production',
    });

    const body = await res.json();
    expect(body.sent).toBe(0);
    expect(body.errors).toBe(1);
    expect(body.results).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'job-duplicate', status: 'cancelled', reason: 'duplicate_already_sent' }),
        expect.objectContaining({ id: 'job-retryable-fail', status: 'error' }),
      ]),
    );
    // Only the non-duplicate job attempted provider delivery (never duplicated the sent one)
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    // Failed job stayed `pending` for retry (attempts 1 < max_attempts 3)
    expect(state.jobUpdates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'job-retryable-fail',
          patch: expect.objectContaining({ status: 'pending' }),
        }),
      ]),
    );
  });

  it('schedules doctor-agenda-presence-sweep from the cron only when #1429 flags are on', async () => {
    globalThis.fetch = vi.fn(
      async () => new Response(JSON.stringify({ messageId: '<ok@mailin.fr>' }), { status: 201 }),
    ) as unknown as typeof fetch;

    // Flags off (default): sweep never runs, existing email flow untouched.
    const offRes = await runProcessor({ EMAIL_ENVIRONMENT: 'production' });
    expect(offRes.status).toBe(200);
    expect(state.sweepCalls).toHaveLength(0);
    expect(state.reminderCalls).toBe(0);
    expect((await offRes.json()).doctor_agenda_sweep).toBeNull();

    // Authorized activation flags on: sweep invoked once, not dry-run,
    // with enqueue + reinforce gates forwarded from the flags.
    const onRes = await runProcessor({
      EMAIL_ENVIRONMENT: 'production',
      DOCTOR_EXTERNAL_ALERTS_ENABLED: 'true',
      DOCTOR_AGENDA_RECONFIRM_ENQUEUE_ENABLED: 'true',
    });
    expect(onRes.status).toBe(200);
    expect(state.reminderCalls).toBe(1);
    expect(state.sweepCalls).toEqual([
      {
        dryRun: false,
        enqueueEnabled: true,
        reinforcePausedAppointmentsEnabled: true,
        limit: 200,
      },
    ]);
    const body = await onRes.json();
    expect(body.doctor_agenda_sweep).toMatchObject({
      pausedDoctors: 1,
      warningsEnqueued: 1,
      appointmentsCancelled: 0,
    });
  });

  it('accepts the cron worker TRIGGER_KEY even when a different CRON_SECRET is configured (#1429)', async () => {
    const runWithTriggerKey = (triggerKey: string) =>
      POST({
        request: new Request('https://www.autamedica.com/api/admin/process-email-jobs', {
          method: 'POST',
          headers: { 'x-trigger-key': triggerKey },
        }),
        locals: {
          runtime: {
            env: {
              CRON_SECRET: 'cron-secret',
              TRIGGER_KEY: 'worker-trigger-key',
              EMAIL_ENVIRONMENT: 'production',
            },
          },
        },
      } as unknown as Parameters<typeof POST>[0]);

    const okRes = await runWithTriggerKey('worker-trigger-key');
    expect(okRes.status).toBe(200);

    const badRes = await runWithTriggerKey('not-a-secret');
    expect(badRes.status).toBe(401);
  });

  it('anamnesis enqueue failure does not block doctor reminders or agenda sweep (#1429)', async () => {
    state.anamnesisRpcError = 'anamnesis rpc unavailable';
    const res = await runProcessor({
      EMAIL_ENVIRONMENT: 'production',
      DOCTOR_EXTERNAL_ALERTS_ENABLED: 'true',
      DOCTOR_AGENDA_RECONFIRM_ENQUEUE_ENABLED: 'true',
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.anamnesis_error).toBe('anamnesis rpc unavailable');
    expect(state.reminderCalls).toBe(1);
    expect(state.sweepCalls).toHaveLength(1);
    expect(body.doctor_agenda_sweep).toMatchObject({ pausedDoctors: 1 });
  });
});
