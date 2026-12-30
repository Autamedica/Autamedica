import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderEmailTemplateByType } from '@/lib/email/email-templates-catalog';
import {
  buildDoctorAppointmentDeepLink,
  computeDoctorPreAppointmentSchedule,
  computeDuePreAppointmentEvents,
  dispatchDoctorExternalAppointmentAlert,
  evaluateAndTriggerDoctorAttendanceRealert,
  notifyDoctorPatientInWaitingRoom,
  resolveDoctorLocalization,
  type PushDispatcherFn,
} from './doctor-external-notifications';

vi.mock('@autamedica/shared', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  getServerEnvOrDefault: vi.fn(() => undefined),
}));

interface MockDbState {
  doctors: Array<Record<string, unknown>>;
  patients: Array<Record<string, unknown>>;
  profiles: Array<Record<string, unknown>>;
  sessions: Array<Record<string, unknown>>;
  portalNotifications: Array<Record<string, unknown>>;
  emailJobs: Array<Record<string, unknown>>;
  deliveries: Array<Record<string, unknown>>;
}

function createMockAdmin(state: MockDbState) {
  const growth = {
    from(table: string) {
      if (table === 'email_jobs') {
        return {
          upsert(row: Record<string, unknown>) {
            return {
              async select() {
                const exists = state.emailJobs.some((j) => j.dedupe_key === row.dedupe_key);
                if (exists) return { data: [], error: null };
                const inserted = { id: `ej-${state.emailJobs.length + 1}`, ...row };
                state.emailJobs.push(inserted);
                return { data: [{ id: inserted.id }], error: null };
              },
            };
          },
        };
      }
      if (table === 'appointment_notification_deliveries') {
        return {
          select() {
            let targetKey = '';
            const chain = {
              eq(col: string, val: string) {
                if (col === 'dedupe_key') targetKey = val;
                return chain;
              },
              async maybeSingle() {
                const found = state.deliveries.find((d) => d.dedupe_key === targetKey) ?? null;
                return { data: found, error: null };
              },
            };
            return chain;
          },
          async upsert(row: Record<string, unknown>) {
            const idx = state.deliveries.findIndex((d) => d.dedupe_key === row.dedupe_key);
            if (idx >= 0) state.deliveries[idx] = { ...state.deliveries[idx], ...row };
            else state.deliveries.push({ ...row });
            return { error: null };
          },
        };
      }
      throw new Error(`Unexpected growth_os table: ${table}`);
    },
  };

  return {
    schema: () => growth,
    from(table: string) {
      if (table === 'doctors') {
        return {
          select() {
            let targetId = '';
            const chain = {
              eq(col: string, val: string) {
                if (col === 'id') targetId = val;
                return chain;
              },
              async maybeSingle() {
                return {
                  data: state.doctors.find((d) => d.id === targetId) ?? null,
                  error: null,
                };
              },
            };
            return chain;
          },
        };
      }
      if (table === 'patients') {
        return {
          select() {
            let targetId = '';
            const chain = {
              eq(col: string, val: string) {
                if (col === 'id') targetId = val;
                return chain;
              },
              async maybeSingle() {
                return {
                  data: state.patients.find((p) => p.id === targetId) ?? null,
                  error: null,
                };
              },
            };
            return chain;
          },
        };
      }
      if (table === 'profiles') {
        return {
          select() {
            let targetUserId = '';
            const chain = {
              eq(col: string, val: string) {
                if (col === 'user_id') targetUserId = val;
                return chain;
              },
              async maybeSingle() {
                return {
                  data: state.profiles.find((p) => p.user_id === targetUserId) ?? null,
                  error: null,
                };
              },
            };
            return chain;
          },
        };
      }
      if (table === 'telemedicine_sessions') {
        return {
          select() {
            let targetAptId = '';
            const chain = {
              eq(col: string, val: string) {
                if (col === 'appointment_id') targetAptId = val;
                return chain;
              },
              async maybeSingle() {
                return {
                  data: state.sessions.find((s) => s.appointment_id === targetAptId) ?? null,
                  error: null,
                };
              },
            };
            return chain;
          },
        };
      }
      if (table === 'portal_notifications') {
        return {
          upsert(row: Record<string, unknown>) {
            return {
              async select() {
                const exists = state.portalNotifications.some(
                  (n) => n.user_id === row.user_id && n.dedupe_key === row.dedupe_key,
                );
                if (exists) return { data: [], error: null };
                const inserted = { id: `pn-${state.portalNotifications.length + 1}`, ...row };
                state.portalNotifications.push(inserted);
                return { data: [{ id: inserted.id }], error: null };
              },
            };
          },
        };
      }
      throw new Error(`Unexpected public table: ${table}`);
    },
  };
}

describe('doctor external notifications: T0, T-pre (2h/15m), T-room, fallback & idempotency (#1429)', () => {
  let state: MockDbState;

  beforeEach(() => {
    state = {
      doctors: [
        {
          id: 'doc-br-1',
          user_id: 'u-doc-br-1',
          care_country: 'BR',
          timezone: 'America/Manaus',
        },
        {
          id: 'doc-ar-no-token',
          user_id: 'u-doc-ar-no-token',
          care_country: 'AR',
          timezone: 'America/Argentina/Cordoba',
        },
        {
          id: 'doc-no-email',
          user_id: 'u-doc-no-email',
          care_country: 'AR',
          timezone: null,
        },
        {
          id: 'doc-no-channels',
          user_id: 'u-doc-no-channels',
          care_country: 'BR',
          timezone: null,
        },
      ],
      patients: [{ id: 'pat-1', user_id: 'u-pat-1' }],
      profiles: [
        {
          user_id: 'u-doc-br-1',
          email: 'dra.manaus@clinic-demo.br',
          first_name: 'Helena',
          fcm_token: 'fcm-token-synthetic-br',
        },
        {
          user_id: 'u-doc-ar-no-token',
          email: 'dr.cordoba@clinic-demo.ar',
          first_name: 'Mateo',
          fcm_token: null,
        },
        {
          user_id: 'u-doc-no-email',
          email: null,
          first_name: 'Lucas',
          fcm_token: 'fcm-token-synthetic-ar',
        },
        {
          user_id: 'u-doc-no-channels',
          email: '',
          first_name: 'Sofia',
          fcm_token: '',
        },
        {
          user_id: 'u-pat-1',
          first_name: 'Camila',
          last_name: 'Sintetica',
        },
      ],
      sessions: [],
      portalNotifications: [],
      emailJobs: [],
      deliveries: [],
    };
  });

  it('dispatches T0 email + FCM in parallel using doctor real timezone (never hardcoded Buenos Aires) and exact deep link without clinical data', async () => {
    const admin = createMockAdmin(state);
    const sendPushFn = vi.fn<PushDispatcherFn>(async () => ({ status: 'sent', errorCode: null }));

    const result = await dispatchDoctorExternalAppointmentAlert(admin as never, {}, {
      appointmentId: 'apt-t0-br-1',
      doctorId: 'doc-br-1',
      patientId: 'pat-1',
      startTime: '2026-12-30T18:00:00.000Z',
      eventType: 't0_confirmed',
      sendPushFn,
    });

    expect(result).toMatchObject({
      appointmentId: 'apt-t0-br-1',
      eventType: 't0_confirmed',
      emailStatus: 'queued',
      fcmStatus: 'sent',
      fallbackActivated: false,
      duplicateSkipped: false,
    });

    expect(sendPushFn).toHaveBeenCalledTimes(1);
    expect(state.portalNotifications).toHaveLength(1);
    expect(state.emailJobs).toHaveLength(1);

    const job = state.emailJobs[0];
    const templateData = job.template_data as Record<string, unknown>;
    expect(templateData.doctor_timezone).toBe('America/Manaus');
    expect(templateData.country).toBe('BR');
    expect(templateData.locale).toBe('pt');
    expect(templateData.action_url).toBe(buildDoctorAppointmentDeepLink('apt-t0-br-1'));
    expect(templateData.patient_name).toBe('Camila Sintetica');

    // Render template and verify Manaus timezone + deep link + zero clinical fields
    const rendered = renderEmailTemplateByType({
      jobType: 'doctor_new_appointment',
      locale: 'pt',
      country: 'BR',
      recipientName: 'Helena',
      templateData,
    });
    expect(rendered.html).toContain('America/Manaus');
    expect(rendered.html).toContain('appointmentId=apt-t0-br-1');
    expect(rendered.html).not.toContain('Hora de Argentina');
    expect(rendered.html).not.toContain('/unsubscribe');
  });

  it('activates email fallback automatically when FCM has no_token and records both channel outcomes', async () => {
    const admin = createMockAdmin(state);
    const sendPushFn = vi.fn<PushDispatcherFn>();

    const result = await dispatchDoctorExternalAppointmentAlert(admin as never, {}, {
      appointmentId: 'apt-notoken-1',
      doctorId: 'doc-ar-no-token',
      patientId: 'pat-1',
      startTime: '2026-12-30T19:00:00.000Z',
      eventType: 't0_confirmed',
      sendPushFn,
    });

    expect(sendPushFn).not.toHaveBeenCalled();
    expect(result.fcmStatus).toBe('no_token');
    expect(result.emailStatus).toBe('fallback_activated');
    expect(result.fallbackActivated).toBe(true);

    const fcmRecord = state.deliveries.find((d) => d.dedupe_key === 'apt-notoken-1:t0_confirmed:fcm');
    const emailRecord = state.deliveries.find((d) => d.dedupe_key === 'apt-notoken-1:t0_confirmed:email');
    expect(fcmRecord).toMatchObject({ status: 'no_token', provider_error_code: 'NO_FCM_TOKEN' });
    expect(emailRecord).toMatchObject({
      status: 'fallback_activated',
      fallback_activated: true,
      fallback_for_channel: 'fcm',
    });
  });

  it('handles doctor without email (FCM still sent) and doctor without token nor email safely without crashing', async () => {
    const admin = createMockAdmin(state);
    const sendPushFn = vi.fn<PushDispatcherFn>(async () => ({ status: 'sent', errorCode: null }));

    const noEmail = await dispatchDoctorExternalAppointmentAlert(admin as never, {}, {
      appointmentId: 'apt-no-email-1',
      doctorId: 'doc-no-email',
      patientId: 'pat-1',
      startTime: '2026-12-30T19:00:00.000Z',
      eventType: 't0_confirmed',
      sendPushFn,
    });
    expect(noEmail.emailStatus).toBe('suppressed');
    expect(noEmail.fcmStatus).toBe('sent');
    expect(state.emailJobs).toHaveLength(0);

    const noChannels = await dispatchDoctorExternalAppointmentAlert(admin as never, {}, {
      appointmentId: 'apt-no-channels-1',
      doctorId: 'doc-no-channels',
      patientId: 'pat-1',
      startTime: '2026-12-30T19:00:00.000Z',
      eventType: 't0_confirmed',
      sendPushFn,
    });
    expect(noChannels.emailStatus).toBe('suppressed');
    expect(noChannels.fcmStatus).toBe('no_token');
    expect(noChannels.fallbackActivated).toBe(false);
  });

  it('is strictly idempotent on retries and never duplicates FCM or email when already delivered', async () => {
    const admin = createMockAdmin(state);
    const sendPushFn = vi.fn<PushDispatcherFn>(async () => ({ status: 'sent', errorCode: null }));

    // Simulate email already sent + FCM already sent
    state.deliveries.push(
      { dedupe_key: 'apt-idem-1:t0_confirmed:email', status: 'sent' },
      { dedupe_key: 'apt-idem-1:t0_confirmed:fcm', status: 'sent' },
    );

    const second = await dispatchDoctorExternalAppointmentAlert(admin as never, {}, {
      appointmentId: 'apt-idem-1',
      doctorId: 'doc-br-1',
      patientId: 'pat-1',
      startTime: '2026-12-30T20:00:00.000Z',
      eventType: 't0_confirmed',
      sendPushFn,
    });

    expect(second.duplicateSkipped).toBe(true);
    expect(sendPushFn).not.toHaveBeenCalled();
    expect(state.emailJobs).toHaveLength(0);
  });

  it('computes T-pre schedule accurately for normal (>2h) and late (<2h, <15m) bookings', () => {
    const start = new Date('2026-12-30T18:00:00.000Z');

    // Booked 5h ahead -> both 2h and 15m
    const normal = computeDoctorPreAppointmentSchedule({
      confirmedAt: '2026-12-30T13:00:00.000Z',
      startTime: start,
    });
    expect(normal).toEqual([
      { eventType: 't_pre_2h', scheduledFor: '2026-12-30T16:00:00.000Z' },
      { eventType: 't_pre_15m', scheduledFor: '2026-12-30T17:45:00.000Z' },
    ]);

    // Booked 90m ahead (<2h, >15m) -> ONLY 15m
    const lateUnder2h = computeDoctorPreAppointmentSchedule({
      confirmedAt: '2026-12-30T16:30:00.000Z',
      startTime: start,
    });
    expect(lateUnder2h).toEqual([
      { eventType: 't_pre_15m', scheduledFor: '2026-12-30T17:45:00.000Z' },
    ]);

    // Booked 10m ahead (<15m) -> NEITHER (T0 covers it)
    const lateUnder15m = computeDoctorPreAppointmentSchedule({
      confirmedAt: '2026-12-30T17:50:00.000Z',
      startTime: start,
    });
    expect(lateUnder15m).toEqual([]);

    // Due check at T-1h50m triggers t_pre_2h only
    expect(
      computeDuePreAppointmentEvents({
        confirmedAt: '2026-12-30T13:00:00.000Z',
        startTime: start,
        now: new Date('2026-12-30T16:10:00.000Z'),
      }),
    ).toEqual(['t_pre_2h']);

    // Due check at T-10m triggers t_pre_15m too (idempotency prevents re-sending t_pre_2h)
    expect(
      computeDuePreAppointmentEvents({
        confirmedAt: '2026-12-30T16:30:00.000Z',
        startTime: start,
        now: new Date('2026-12-30T17:50:00.000Z'),
      }),
    ).toEqual(['t_pre_15m']);
  });

  it('triggers T-room strictly ONCE per appointment and skips if doctor already joined', async () => {
    const admin = createMockAdmin(state);
    const sendPushFn = vi.fn<PushDispatcherFn>(async () => ({ status: 'sent', errorCode: null }));

    const first = await notifyDoctorPatientInWaitingRoom(admin as never, {}, {
      appointmentId: 'apt-room-1',
      doctorId: 'doc-br-1',
      patientId: 'pat-1',
      startTime: '2026-12-30T18:00:00.000Z',
      callStatus: 'accepted',
      sendPushFn,
    });
    expect(first.triggered).toBe(true);
    expect(sendPushFn).toHaveBeenCalledTimes(1);
    expect(state.emailJobs).toHaveLength(1);

    // Second join / reconnect must NOT send again
    const second = await notifyDoctorPatientInWaitingRoom(admin as never, {}, {
      appointmentId: 'apt-room-1',
      doctorId: 'doc-br-1',
      patientId: 'pat-1',
      startTime: '2026-12-30T18:00:00.000Z',
      callStatus: 'accepted',
      sendPushFn,
    });
    expect(second.triggered).toBe(false);
    expect(second.reason).toBe('already_notified_once');
    expect(sendPushFn).toHaveBeenCalledTimes(1);

    // Skip entirely when doctor is already connected
    const alreadyConnected = await notifyDoctorPatientInWaitingRoom(admin as never, {}, {
      appointmentId: 'apt-room-connected',
      doctorId: 'doc-br-1',
      patientId: 'pat-1',
      startTime: '2026-12-30T18:00:00.000Z',
      callStatus: 'connected',
      sendPushFn,
    });
    expect(alreadyConnected.triggered).toBe(false);
    expect(alreadyConnected.reason).toBe('doctor_already_in_room');
  });

  it('exposes clean #1430 T+5 realert integration hook without duplicating #1430 classifier', async () => {
    const admin = createMockAdmin(state);
    const sendPushFn = vi.fn<PushDispatcherFn>(async () => ({ status: 'sent', errorCode: null }));

    const skipped = await evaluateAndTriggerDoctorAttendanceRealert(admin as never, {}, {
      appointmentId: 'apt-1430-1',
      doctorId: 'doc-br-1',
      patientId: 'pat-1',
      startTime: '2026-12-30T18:00:00.000Z',
      liveState: 'en_atencion',
      shouldRealertDoctor: true,
      sendPushFn,
    });
    expect(skipped.triggered).toBe(false);

    const fired = await evaluateAndTriggerDoctorAttendanceRealert(admin as never, {}, {
      appointmentId: 'apt-1430-1',
      doctorId: 'doc-br-1',
      patientId: 'pat-1',
      startTime: '2026-12-30T18:00:00.000Z',
      liveState: 'esperando_medico',
      shouldRealertDoctor: true,
      sendPushFn,
    });
    expect(fired.triggered).toBe(true);
    expect(sendPushFn).toHaveBeenCalledTimes(1);

    // Timezone fallback by care_country when doctor.timezone is null
    expect(resolveDoctorLocalization({ timezone: null, careCountry: 'BR' })).toEqual({
      country: 'BR',
      locale: 'pt',
      timeZone: 'America/Sao_Paulo',
    });
    expect(resolveDoctorLocalization({ timezone: null, careCountry: 'AR' })).toEqual({
      country: 'AR',
      locale: 'es',
      timeZone: 'America/Argentina/Buenos_Aires',
    });
  });
});
