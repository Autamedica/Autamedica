import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { followupScheduleService } from '@/lib/calls/services/followup-schedule.service';

const { fakeBus } = vi.hoisted(() => {
  type Handler = (payload: unknown) => unknown | Promise<unknown>;
  const handlers = new Map<string, Set<Handler>>();
  return {
    fakeBus: {
      on(event: string, handler: Handler) {
        let set = handlers.get(event);
        if (!set) {
          set = new Set();
          handlers.set(event, set);
        }
        set.add(handler);
        return () => set?.delete(handler);
      },
      off(event: string, handler: Handler) {
        handlers.get(event)?.delete(handler);
      },
      async emit(event: string, payload: unknown) {
        const listeners = handlers.get(event);
        if (!listeners || listeners.size === 0) return;
        await Promise.all([...listeners].map((h) => h(payload)));
      },
      clear() {
        handlers.clear();
      },
    },
  };
});

vi.mock('@autamedica/shared', () => ({
  domainEvents: fakeBus,
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const insertedRows: Array<Record<string, unknown>> = [];
const appointmentsRow = { doctor_id: 'doc-1', patient_id: 'pat-1', start_time: '2026-04-20T15:00:00Z' };
const doctorsRow = { user_id: 'doctor-user-1' };
const patientsRow = { user_id: 'patient-user-1' };
const profilesRow = { first_name: 'Ana', last_name: 'Paciente', avatar_url: 'https://cdn.example.com/avatar.jpg' };
const insertCallsRow: Record<string, unknown> = { appointment_id: null };

function makeMaybeSingleResponse(data: unknown) {
  return Promise.resolve({ data, error: null });
}

function makeTableQuery(table: string) {
  const builder = {
    _filters: {} as Record<string, unknown>,
    select() {
      return builder;
    },
    eq(_col: string, value: string) {
      builder._filters[_col] = value;
      return builder;
    },
    in() {
      return builder;
    },
    is() {
      return builder;
    },
    order() {
      return builder;
    },
    limit() {
      return Promise.resolve({ data: [], error: null });
    },
    maybeSingle() {
      switch (table) {
        case 'appointments':
          return makeMaybeSingleResponse(appointmentsRow);
        case 'calls':
          return makeMaybeSingleResponse(insertCallsRow);
        case 'doctors':
          return makeMaybeSingleResponse(doctorsRow);
        case 'patients':
          return makeMaybeSingleResponse(patientsRow);
        case 'profiles':
          return makeMaybeSingleResponse(profilesRow);
        case 'portal_notifications':
          return makeMaybeSingleResponse(null);
        default:
          return makeMaybeSingleResponse(null);
      }
    },
    upsert(row: Record<string, unknown>) {
      insertedRows.push({ ...row, _table: table });
      return Promise.resolve({ error: null });
    },
    insert(row: Record<string, unknown>) {
      insertedRows.push({ ...row, _table: table });
      return Promise.resolve({ error: null });
    },
  };
  return builder;
}

const fakeAdminClient = {
  auth: { admin: { getUserById: vi.fn().mockResolvedValue({ data: { user: null } }) } },
  from(table: string) {
    return makeTableQuery(table);
  },
};

vi.mock('@/lib/runtime-env', () => ({
  resolvePublicSupabaseEnv: () => ({ publicSupabaseUrl: 'https://project.supabase.co' }),
  resolveServiceRoleKey: () => 'service-role-key',
}));

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: () => fakeAdminClient,
}));

const fetchCalls: Array<{ url: string; init: RequestInit | undefined }> = [];

globalThis.fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
  fetchCalls.push({ url: String(url), init });
  return new Response(JSON.stringify({ success: true }), { status: 200 });
}) as unknown as typeof fetch;

// Reset the init guard before importing so the module registers against our fake bus.
(globalThis as Record<string, unknown>).__autamedicaNotificationTriggersInitialized__ = false;

await import('./notification-triggers');

describe('appointment.cancelled notification trigger', () => {
  beforeEach(() => {
    insertedRows.length = 0;
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('notifica solo al paciente cuando el doctor cancela', async () => {
    await fakeBus.emit('appointment.cancelled', {
      appointmentId: 'appt-1',
      cancelledBy: 'doctor',
      reason: 'Reprograma vacaciones',
    });

    const notifs = insertedRows.filter((row) => row._table === 'portal_notifications');
    expect(notifs).toHaveLength(1);

    const doctorNotif = notifs.find((row) => row.audience === 'doctor');
    const patientNotif = notifs.find((row) => row.audience === 'patient');
    expect(doctorNotif).toBeUndefined();
    expect(patientNotif).toBeDefined();
    expect(patientNotif?.user_id).toBe('patient-user-1');
    expect(patientNotif?.dedupe_key).toBe('event:appointment.cancelled:appt-1:patient');
    expect(String(patientNotif?.body)).toMatch(/medico cancelo/i);
    expect(String(patientNotif?.body)).toContain('Reprograma vacaciones');
  });

  it('incluye motivo opcional solo si viene en el payload', async () => {
    await fakeBus.emit('appointment.cancelled', {
      appointmentId: 'appt-2',
      cancelledBy: 'patient',
    });

    const notifs = insertedRows.filter((row) => row._table === 'portal_notifications');
    expect(notifs).toHaveLength(1);

    const doctorNotif = notifs.find((row) => row.audience === 'doctor');
    const patientNotif = notifs.find((row) => row.audience === 'patient');
    expect(doctorNotif).toBeDefined();
    expect(patientNotif).toBeUndefined();
    expect(String(doctorNotif?.body)).toContain('Ana Paciente');
    expect(String(doctorNotif?.body)).not.toContain('Motivo:');
  });

  it('ejecuta la programación del seguimiento a 48h cuando se emite call.ended', async () => {
    const spy = vi.spyOn(followupScheduleService, 'schedule48hFollowup').mockResolvedValue({
      ok: true,
      callId: 'call-ended-1',
    } as any);

    await fakeBus.emit('call.ended', {
      callId: 'call-ended-1',
      roomId: 'room-1',
      durationSeconds: 900,
    });

    expect(spy).toHaveBeenCalledWith(expect.anything(), { callId: 'call-ended-1' });
  });

  it('persiste un evento genérico y delega FCM al emisor SQL sin duplicar llamadas', async () => {
    insertCallsRow.appointment_id = 'appt-call-1';
    fetchCalls.length = 0;
    await fakeBus.emit('call.started', {
      callId: 'call-started-1',
      roomId: 'room_abc',
      doctorId: 'doc-1',
      patientId: 'pat-1',
      actorUserId: 'doctor-user-1',
    });
    expect(fetchCalls).toHaveLength(0);
    const notifs = insertedRows.filter((row) => row._table === 'portal_notifications');
    const callNotif = notifs.find((row) => row.type === 'event_call_started');
    expect(callNotif).toBeDefined();
    expect(callNotif?.user_id).toBe('patient-user-1');
    expect(callNotif?.title).toBe('Consulta entrante');
    expect(callNotif?.action_url).toBe('/patients/appointments?type=telemedicine&appointmentId=appt-call-1');
    expect(callNotif?.body).toBe('Tu médico inició una videollamada.');
    expect(callNotif?.dedupe_key).toBe('event:call.started:call-started-1');
    expect((callNotif?.context_data as Record<string, unknown>).actor_user_id).toBe('doctor-user-1');
    insertCallsRow.appointment_id = null;
  });

  it('usa el idioma guardado del paciente también para eventos sin navegador', async () => {
    fakeAdminClient.auth.admin.getUserById.mockResolvedValueOnce({
      data: { user: { user_metadata: { patient_locale: 'pt' } } },
    });
    await fakeBus.emit('appointment.confirmed', {
      appointmentId: 'appt-pt',
      patientId: 'pat-1',
      doctorId: 'doc-1',
      actorUserId: 'doctor-user-1',
    });
    expect(insertedRows.find((row) => row.audience === 'patient')).toMatchObject({
      title: 'Consulta confirmada',
      action_label: 'Ver consultas',
    });
  });

  it('notifica al paciente cuando el médico agenda una cita en su nombre', async () => {
    await fakeBus.emit('appointment.scheduled', {
      appointmentId: 'appt-doc-sched-1',
      doctorId: 'doc-1',
      patientId: 'pat-1',
      startTime: '2026-04-20T15:00:00Z',
      actorUserId: 'doctor-user-1',
    });

    const notifs = insertedRows.filter((row) => row._table === 'portal_notifications');
    const patientNotif = notifs.find((row) => row.audience === 'patient');
    const doctorNotif = notifs.find((row) => row.audience === 'doctor');
    expect(doctorNotif).toBeUndefined();
    expect(patientNotif).toBeDefined();
    expect(patientNotif?.user_id).toBe('patient-user-1');
    expect(patientNotif?.dedupe_key).toBe('event:appointment.scheduled:appt-doc-sched-1:patient');
  });

  it('notifica a la contraparte cuando se reprograma una cita', async () => {
    await fakeBus.emit('appointment.rescheduled', {
      appointmentId: 'appt-resched-1',
      doctorId: 'doc-1',
      patientId: 'pat-1',
      previousStartTime: '2026-04-20T15:00:00Z',
      newStartTime: '2026-04-21T16:00:00Z',
      rescheduledBy: 'patient',
      actorUserId: 'patient-user-1',
    });

    const notifs = insertedRows.filter((row) => row._table === 'portal_notifications');
    const doctorNotif = notifs.find((row) => row.audience === 'doctor');
    const patientNotif = notifs.find((row) => row.audience === 'patient');
    expect(patientNotif).toBeUndefined();
    expect(doctorNotif).toBeDefined();
    expect(doctorNotif?.user_id).toBe('doctor-user-1');
    expect(String(doctorNotif?.title)).toMatch(/reprogramada/i);
  });

  it('notifica al paciente cuando el médico confirma la cita', async () => {
    await fakeBus.emit('appointment.confirmed', {
      appointmentId: 'appt-conf-1',
      doctorId: 'doc-1',
      patientId: 'pat-1',
      startTime: '2026-04-20T15:00:00Z',
      actorUserId: 'doctor-user-1',
    });

    const notifs = insertedRows.filter((row) => row._table === 'portal_notifications');
    const patientNotif = notifs.find((row) => row.audience === 'patient');
    expect(patientNotif).toBeDefined();
    expect(patientNotif?.user_id).toBe('patient-user-1');
    expect(patientNotif?.dedupe_key).toBe('event:appointment.confirmed:appt-conf-1:patient');
  });
});
