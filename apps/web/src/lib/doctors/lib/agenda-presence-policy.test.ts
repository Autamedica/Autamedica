import { describe, expect, it, vi } from 'vitest';
import {
  AGENDA_RECONFIRM_WARNING_DAYS,
  AGENDA_RECENT_PRESENCE_DAYS,
  DISPATCH_LIVE_PRESENCE_SECONDS,
  buildReconfirmWarningCycleKey,
  evaluateDoctorAgendaPresence,
  filterDirectoryDoctorsByRecentPresencePolicy,
  resolvePublicProfileBookingState,
} from './agenda-presence-policy';
import { recordExplicitDoctorAgendaReconfirmation } from '@/lib/doctors/services/doctor-agenda-presence.service';
import { runDoctorAgendaLifecycleSweep } from '@/lib/doctors/services/doctor-agenda-lifecycle.service';
import { appointmentsUseCase } from '@/lib/patients/usecases/appointments.usecase';

vi.mock('@autamedica/shared', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  getServerEnvOrDefault: vi.fn(() => undefined),
}));

vi.mock('@autamedica/scheduling', () => ({
  scheduleReminders: vi.fn(),
  cancelReminders: vi.fn(),
  processWaitlist: vi.fn(),
}));

vi.mock('@/lib/patients/care-country', () => ({
  assertCountryPair: vi.fn(async () => 'AR'),
}));

const DAY_MS = 24 * 60 * 60 * 1000;

describe('14-day doctor agenda recent-presence policy (#1429)', () => {
  const now = new Date('2026-12-30T12:00:00.000Z');
  const daysAgo = (days: number) => new Date(now.getTime() - days * DAY_MS).toISOString();

  it('keeps 14-day scheduled agenda window strictly separate from 120s live duty heartbeat', () => {
    expect(AGENDA_RECENT_PRESENCE_DAYS).toBe(14);
    expect(AGENDA_RECONFIRM_WARNING_DAYS).toBe(11);
    expect(DISPATCH_LIVE_PRESENCE_SECONDS).toBe(120);
  });

  it('computes last_activity as GREATEST across presence, duty heartbeat, availability update, and explicit reconfirmation', () => {
    const freshByAvailability = evaluateDoctorAgendaPresence(
      {
        presenceLastSeenAt: daysAgo(25),
        dutyLastHeartbeatAt: daysAgo(30),
        availabilityUpdatedAt: daysAgo(2),
      },
      now,
    );
    expect(freshByAvailability.hasRecentPresence).toBe(true);
    expect(freshByAvailability.agendaPaused).toBe(false);
    expect(freshByAvailability.needsReconfirmWarning).toBe(false);
    expect(freshByAvailability.lastActivityAt).toBe(daysAgo(2));

    const warningDay12 = evaluateDoctorAgendaPresence(
      { presenceLastSeenAt: daysAgo(12) },
      now,
    );
    expect(warningDay12.hasRecentPresence).toBe(true);
    expect(warningDay12.agendaPaused).toBe(false);
    expect(warningDay12.needsReconfirmWarning).toBe(true);
    expect(buildReconfirmWarningCycleKey('doc-1', warningDay12.lastActivityAt!)).toBe(
      'doctor_agenda_reconfirm:doc-1:2026-12-18',
    );

    const pausedDay15 = evaluateDoctorAgendaPresence(
      {
        presenceLastSeenAt: daysAgo(15),
        dutyLastHeartbeatAt: daysAgo(20),
        availabilityUpdatedAt: daysAgo(40),
      },
      now,
    );
    expect(pausedDay15.hasRecentPresence).toBe(false);
    expect(pausedDay15.agendaPaused).toBe(true);
    expect(pausedDay15.needsReconfirmWarning).toBe(false);

    const neverActive = evaluateDoctorAgendaPresence({}, now);
    expect(neverActive.hasRecentPresence).toBe(false);
    expect(neverActive.agendaPaused).toBe(true);
    expect(neverActive.lastActivityAt).toBeNull();
  });

  it('reactivates a paused doctor immediately upon explicit reconfirmation without touching availability', async () => {
    const upserts: Array<Record<string, unknown>> = [];
    const mockAdmin = {
      from(table: string) {
        if (table === 'doctor_presence') {
          return {
            async upsert(row: Record<string, unknown>) {
              upserts.push(row);
              return { error: null };
            },
          };
        }
        throw new Error(`Unexpected table ${table}`);
      },
    };

    const reconfirmed = await recordExplicitDoctorAgendaReconfirmation(mockAdmin as never, {
      doctorId: 'doc-paused-1',
      userId: 'u-doc-paused-1',
      now,
    });
    expect(reconfirmed.agendaReconfirmedColumnPersisted).toBe(true);
    expect(upserts[0]).toMatchObject({
      doctor_id: 'doc-paused-1',
      last_seen_at: now.toISOString(),
      agenda_reconfirmed_at: now.toISOString(),
    });

    const after = evaluateDoctorAgendaPresence(
      {
        presenceLastSeenAt: daysAgo(25),
        agendaReconfirmedAt: reconfirmed.reconfirmedAt,
      },
      now,
    );
    expect(after.hasRecentPresence).toBe(true);
    expect(after.agendaPaused).toBe(false);
  });

  it('filters directory payloads consistently with Android #1500 while preserving pre-migration legacy compatibility', () => {
    const enriched = filterDirectoryDoctorsByRecentPresencePolicy(
      [
        { id: 'doc-fresh', has_recent_presence: true, agenda_paused: false, last_seen_at: daysAgo(1) },
        { id: 'doc-paused', has_recent_presence: false, agenda_paused: true, last_seen_at: daysAgo(20) },
      ],
      now,
    );
    expect(enriched.map((d) => d.id)).toEqual(['doc-fresh']);

    // Pre-migration payload without presence fields degrades safely
    const legacy = filterDirectoryDoctorsByRecentPresencePolicy(
      [{ id: 'doc-legacy-1' }, { id: 'doc-legacy-2' }],
      now,
    );
    expect(legacy.map((d) => d.id)).toEqual(['doc-legacy-1', 'doc-legacy-2']);
  });

  it('keeps public profile visible (200 SEO) with paused booking CTA when agenda is paused', () => {
    expect(
      resolvePublicProfileBookingState({
        acceptsConsultations: true,
        isFounderCurator: false,
        presence: { agendaPaused: true },
      }),
    ).toEqual({
      showActiveBookingCta: false,
      showPausedAgendaNotice: true,
      agendaPaused: true,
    });

    expect(
      resolvePublicProfileBookingState({
        acceptsConsultations: true,
        isFounderCurator: false,
        presence: { agendaPaused: false },
      }),
    ).toEqual({
      showActiveBookingCta: true,
      showPausedAgendaNotice: false,
      agendaPaused: false,
    });

    expect(
      resolvePublicProfileBookingState({
        acceptsConsultations: false,
        isFounderCurator: false,
        presence: { agendaPaused: true },
      }),
    ).toEqual({
      showActiveBookingCta: false,
      showPausedAgendaNotice: false,
      agendaPaused: false,
    });
  });

  it('blocks new bookings for paused doctors and fails closed on availability DB errors (fixes fail-open)', async () => {
    const futureStart = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
    const repo = {
      listByPatient: vi.fn(),
      findById: vi.fn(),
      doctorExists: vi.fn(async () => true),
      create: vi.fn(async (_patientId: string, payload: Record<string, unknown>) => ({
        id: 'apt-created',
        ...payload,
      })),
      update: vi.fn(),
      cancel: vi.fn(),
    };

    // 1. Paused doctor (>14d stale) -> rejected with DOCTOR_AGENDA_PAUSED
    const staleRelativeIso = new Date(Date.now() - 20 * DAY_MS).toISOString();
    const staleAvailRelativeIso = new Date(Date.now() - 30 * DAY_MS).toISOString();
    const staleDb = {
      from(table: string) {
        if (table === 'doctor_availability') {
          return {
            select: () => ({
              eq: () => ({
                eq: async () => ({
                  data: [{ start_time: '09:00:00', end_time: '12:00:00' }],
                  error: null,
                }),
              }),
              in: () => ({
                eq: async () => ({
                  data: [{ doctor_id: 'doc-stale', updated_at: staleAvailRelativeIso }],
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'doctor_presence') {
          return {
            select: () => ({
              in: async () => ({
                data: [{ doctor_id: 'doc-stale', last_seen_at: staleRelativeIso, agenda_reconfirmed_at: null }],
                error: null,
              }),
            }),
          };
        }
        if (table === 'doctor_duty_status') {
          return {
            select: () => ({
              in: async () => ({ data: [], error: null }),
            }),
          };
        }
        throw new Error(`Unexpected table ${table}`);
      },
    };

    await expect(
      appointmentsUseCase.create(
        { appointmentsRepo: repo as never, dbClient: staleDb as never },
        'pat-1',
        { doctor_id: 'doc-stale', start_time: futureStart },
      ),
    ).rejects.toMatchObject({ code: 'DOCTOR_AGENDA_PAUSED' });
    expect(repo.create).not.toHaveBeenCalled();

    // 2. DB error on doctor_availability -> MUST fail closed (not fail open!)
    const failingAvailabilityDb = {
      from() {
        return {
          select: () => ({
            eq: () => ({
              eq: async () => ({
                data: null,
                error: { code: '57014', message: 'statement timeout' },
              }),
            }),
          }),
        };
      },
    };

    await expect(
      appointmentsUseCase.create(
        { appointmentsRepo: repo as never, dbClient: failingAvailabilityDb as never },
        'pat-1',
        { doctor_id: 'doc-err', start_time: futureStart },
      ),
    ).rejects.toMatchObject({ code: '57014' });
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('detects Day-11 warning without mass-sending when gated, and keeps paused doctors future confirmed appointments intact without cancelling', async () => {
    const emailInserts: Array<Record<string, unknown>> = [];
    const portalInserts: Array<Record<string, unknown>> = [];
    const futurePaidStart = new Date(now.getTime() + 90 * 60 * 1000).toISOString();

    const sweepAdmin = {
      schema() {
        return {
          from(table: string) {
            if (table === 'email_jobs') {
              return {
                upsert(row: Record<string, unknown>) {
                  return {
                    async select() {
                      emailInserts.push(row);
                      return { data: [{ id: `ej-${emailInserts.length}` }], error: null };
                    },
                  };
                },
              };
            }
            if (table === 'appointment_notification_deliveries') {
              return {
                select: () => ({
                  eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
                }),
                upsert: async () => ({ error: null }),
              };
            }
            throw new Error(`Unexpected growth table ${table}`);
          },
        };
      },
      from(table: string) {
        if (table === 'doctors') {
          return {
            select: () => ({
              eq: () => ({
                limit: async () => ({
                  data: [
                    {
                      id: 'doc-day12',
                      user_id: 'u-doc-day12',
                      care_country: 'AR',
                      timezone: 'America/Argentina/Buenos_Aires',
                      profile: { email: 'day12@clinic-demo.ar', first_name: 'Ana', is_qa: false },
                    },
                    {
                      id: 'doc-paused',
                      user_id: 'u-doc-paused',
                      care_country: 'BR',
                      timezone: 'America/Sao_Paulo',
                      profile: { email: 'paused@clinic-demo.br', first_name: 'Bruno', is_qa: false },
                    },
                  ],
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'doctor_availability') {
          return {
            select: () => ({
              in: () => ({
                eq: async () => ({
                  data: [
                    { doctor_id: 'doc-day12', start_time: '09:00:00', end_time: '13:00:00', updated_at: daysAgo(30) },
                    { doctor_id: 'doc-paused', start_time: '10:00:00', end_time: '14:00:00', updated_at: daysAgo(30) },
                  ],
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'doctor_presence') {
          return {
            select: () => ({
              in: async () => ({
                data: [
                  { doctor_id: 'doc-day12', last_seen_at: daysAgo(12), agenda_reconfirmed_at: null },
                  { doctor_id: 'doc-paused', last_seen_at: daysAgo(18), agenda_reconfirmed_at: null },
                ],
                error: null,
              }),
            }),
          };
        }
        if (table === 'doctor_duty_status') {
          return {
            select: () => ({
              in: async () => ({ data: [], error: null }),
            }),
          };
        }
        if (table === 'appointments') {
          return {
            select: () => ({
              in: () => ({
                eq: () => ({
                  gt: () => ({
                    order: () => ({
                      limit: async () => ({
                        data: [
                          {
                            id: 'apt-paid-paused-1',
                            doctor_id: 'doc-paused',
                            patient_id: 'pat-1',
                            start_time: futurePaidStart,
                            status: 'confirmed',
                          },
                        ],
                        error: null,
                      }),
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        if (table === 'portal_notifications') {
          return {
            upsert: async (row: Record<string, unknown>) => {
              portalInserts.push(row);
              return { error: null };
            },
          };
        }
        throw new Error(`Unexpected table ${table}`);
      },
    };

    // Gate OFF: detects Day-11 warning & paused doctor's future paid appointment, enqueues ZERO sends, cancels ZERO appointments
    const gatedReport = await runDoctorAgendaLifecycleSweep(sweepAdmin as never, {}, {
      now,
      dryRun: false,
      enqueueEnabled: false,
      reinforcePausedAppointmentsEnabled: false,
    });
    expect(gatedReport.summary).toEqual({
      evaluatedDoctorsWithRealAvailability: 2,
      activeRecentDoctors: 1,
      warningDay11Doctors: 1,
      pausedDoctors: 1,
      warningsEnqueued: 0,
      pausedFuturePaidAppointments: 1,
      pausedFuturePaidReinforced: 0,
      appointmentsCancelled: 0,
    });
    expect(gatedReport.pausedDoctorUpcomingAlerts).toEqual([
      {
        appointmentId: 'apt-paid-paused-1',
        doctorId: 'doc-paused',
        startTime: futurePaidStart,
        urgency: 'p0',
        action: 'keep_confirmed_and_reinforce_alerts',
        cancelled: false,
        reinforcedAlertDispatched: false,
      },
    ]);
    expect(emailInserts).toHaveLength(0);

    // Gate ON: enqueues Day-11 warning idempotently (never cancels appointments)
    const activeReport = await runDoctorAgendaLifecycleSweep(sweepAdmin as never, {}, {
      now,
      dryRun: false,
      enqueueEnabled: true,
      reinforcePausedAppointmentsEnabled: false,
    });
    expect(activeReport.summary.warningsEnqueued).toBe(1);
    expect(activeReport.summary.appointmentsCancelled).toBe(0);
    expect(emailInserts).toHaveLength(1);
    expect(portalInserts).toHaveLength(1);
  });
});
