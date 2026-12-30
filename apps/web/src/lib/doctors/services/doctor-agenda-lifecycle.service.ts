/* eslint-disable @typescript-eslint/no-explicit-any */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@autamedica/types';
import { logger } from '@autamedica/shared';
import { classifyAccountQa } from '@/lib/admin/country-qa-governance';
import {
  buildReconfirmWarningCycleKey,
  type DoctorAgendaPresenceEvaluation,
} from '@/lib/doctors/lib/agenda-presence-policy';
import { fetchDoctorsAgendaPresenceMap } from '@/lib/doctors/services/doctor-agenda-presence.service';
import {
  dispatchDoctorExternalAppointmentAlert,
  resolveDoctorLocalization,
  type PushDispatcherFn,
} from '@/lib/notifications/doctor-external-notifications';

type AdminClient = SupabaseClient<Database>;
type RuntimeEnv = Record<string, unknown> | null | undefined;

export interface PausedDoctorUpcomingPaidAlert {
  appointmentId: string;
  doctorId: string;
  startTime: string;
  urgency: 'p0' | 'p1' | 'p2';
  action: 'keep_confirmed_and_reinforce_alerts';
  cancelled: false;
  reinforcedAlertDispatched: boolean;
}

export interface DoctorAgendaLifecycleSweepReport {
  dryRun: boolean;
  enqueueGateEnabled: boolean;
  reinforceGateEnabled: boolean;
  summary: {
    evaluatedDoctorsWithRealAvailability: number;
    activeRecentDoctors: number;
    warningDay11Doctors: number;
    pausedDoctors: number;
    warningsEnqueued: number;
    pausedFuturePaidAppointments: number;
    pausedFuturePaidReinforced: number;
    appointmentsCancelled: 0;
  };
  pausedDoctorUpcomingAlerts: PausedDoctorUpcomingPaidAlert[];
}

function isRealAvailability(
  slots: Array<{ start_time: string; end_time: string }>,
): boolean {
  if (slots.length === 0) return false;
  const allFake =
    slots.length >= 7 &&
    slots.every((s) => s.start_time === '00:00:00' && s.end_time === '23:59:00');
  return !allFake;
}

function computeAppointmentUrgency(startTimeIso: string, nowMs: number): 'p0' | 'p1' | 'p2' {
  const startMs = Date.parse(startTimeIso);
  if (!Number.isFinite(startMs)) return 'p2';
  const diffHours = (startMs - nowMs) / (60 * 60 * 1000);
  if (diffHours <= 2) return 'p0';
  if (diffHours <= 24) return 'p1';
  return 'p2';
}

async function enqueueDay11ReconfirmNotice(
  admin: AdminClient,
  doctor: {
    id: string;
    userId: string;
    email: string | null;
    firstName: string | null;
    careCountry: string | null;
    timezone: string | null;
  },
  evaluation: DoctorAgendaPresenceEvaluation,
): Promise<boolean> {
  if (!evaluation.lastActivityAt) return false;

  const cycleKey = buildReconfirmWarningCycleKey(doctor.id, evaluation.lastActivityAt);
  const localization = resolveDoctorLocalization({
    timezone: doctor.timezone,
    careCountry: doctor.careCountry,
  });
  const isPt = localization.locale === 'pt';
  const reconfirmUrl = 'https://doctor.autamedica.com/doctors/appointments?reconfirmAgenda=1';

  // Internal portal notification (idempotent per inactivity cycle)
  try {
    await (admin as any)
      .from('portal_notifications')
      .upsert(
        {
          user_id: doctor.userId,
          audience: 'doctor',
          category: 'system',
          type: 'doctor_agenda_reconfirm_warning',
          title: isPt ? 'Reconfirme sua agenda em 1 clique' : 'Reconfirmá tu agenda en 1 clic',
          body: isPt
            ? 'Sua agenda será pausada para novos turnos em 72h sem atividade recente. Seus horários e turnos confirmados continuam intactos.'
            : 'Tu agenda se pausará para nuevos turnos en 72h sin actividad reciente. Tus horarios y turnos confirmados siguen intactos.',
          action_url: '/doctors/appointments?reconfirmAgenda=1',
          action_label: isPt ? 'Reconfirmar agora' : 'Reconfirmar ahora',
          priority: 'high',
          dedupe_key: cycleKey,
          context_data: {
            doctorId: doctor.id,
            pausesAt: evaluation.pausesAt,
            daysSinceActivity: evaluation.daysSinceActivity,
            event_type: 'doctor_agenda_reconfirm_warning',
          },
        },
        { onConflict: 'user_id,dedupe_key', ignoreDuplicates: true },
      );
  } catch (err) {
    logger.warn('[doctor-agenda-lifecycle] portal warning upsert failed (non-blocking)', {
      error: err instanceof Error ? err.message : 'portal_warning_failed',
    });
  }

  if (!doctor.email) return false;

  const baseRow = {
    job_type: 'doctor_agenda_reconfirm_warning',
    recipient_email: doctor.email,
    recipient_name: doctor.firstName,
    user_id: doctor.userId,
    dedupe_key: cycleKey,
    template_data: {
      notification_event: 'agenda_reconfirm_day11',
      country: localization.country,
      locale: localization.locale,
      doctor_timezone: localization.timeZone,
      pauses_at: evaluation.pausesAt,
      action_url: reconfirmUrl,
    },
  };

  let res = await (admin as any)
    .schema('growth_os')
    .from('email_jobs')
    .upsert(baseRow, { onConflict: 'dedupe_key', ignoreDuplicates: true })
    .select('id');

  // Pre-migration fallback if email_jobs_job_type_check hasn't been expanded yet.
  if (res.error && String(res.error.code ?? '') === '23514') {
    res = await (admin as any)
      .schema('growth_os')
      .from('email_jobs')
      .upsert(
        { ...baseRow, job_type: 'doctor_new_appointment' },
        { onConflict: 'dedupe_key', ignoreDuplicates: true },
      )
      .select('id');
  }

  return !res.error && Array.isArray(res.data) && res.data.length > 0;
}

/**
 * Evaluates Day-11 pre-pause warnings (72h before 14d pause), Day-14 paused
 * agendas, and future paid/confirmed appointments belonging to paused doctors.
 *
 * Safety & Gate guarantees:
 * - NEVER deletes `doctor_availability` or `doctors` profiles.
 * - NEVER cancels confirmed/paid appointments (`appointmentsCancelled` is always 0).
 * - NEVER enqueues mass external emails unless BOTH `dryRun === false` AND
 *   `enqueueEnabled === true` (production activation gate).
 */
export async function runDoctorAgendaLifecycleSweep(
  admin: AdminClient,
  runtimeEnv: RuntimeEnv,
  options?: {
    now?: Date;
    dryRun?: boolean;
    enqueueEnabled?: boolean;
    reinforcePausedAppointmentsEnabled?: boolean;
    limit?: number;
    sendPushFn?: PushDispatcherFn;
  },
): Promise<DoctorAgendaLifecycleSweepReport> {
  const now = options?.now ?? new Date();
  const dryRun = options?.dryRun !== false;
  const enqueueGateEnabled = options?.enqueueEnabled === true;
  const reinforceGateEnabled = options?.reinforcePausedAppointmentsEnabled === true;
  const limit = Math.min(Math.max(options?.limit ?? 200, 1), 500);

  const { data: doctorRows, error: doctorsError } = await (admin as any)
    .from('doctors')
    .select(
      'id, user_id, care_country, timezone, license_number, refeps_id, profile:profiles!doctors_user_id_fkey(email, first_name, is_qa, qa_marked_at)',
    )
    .eq('active', true)
    .limit(limit);

  if (doctorsError) {
    throw doctorsError;
  }

  const nonQaDoctors = ((doctorRows ?? []) as Array<{
    id: string;
    user_id?: string | null;
    care_country?: string | null;
    timezone?: string | null;
    license_number?: string | null;
    refeps_id?: string | null;
    profile?: {
      email?: string | null;
      first_name?: string | null;
      is_qa?: boolean | null;
      qa_marked_at?: string | null;
    } | null;
  }>).filter((row) => {
    if (!row.id || !row.user_id) return false;
    const qa = classifyAccountQa({
      isQaFlag: row.profile?.is_qa,
      qaMarkedAt: row.profile?.qa_marked_at,
      email: row.profile?.email,
      refepsId: row.refeps_id,
      licenseNumber: row.license_number,
    });
    return !qa.isQa;
  });

  const doctorIds = nonQaDoctors.map((d) => d.id);
  if (doctorIds.length === 0) {
    return {
      dryRun,
      enqueueGateEnabled,
      reinforceGateEnabled,
      summary: {
        evaluatedDoctorsWithRealAvailability: 0,
        activeRecentDoctors: 0,
        warningDay11Doctors: 0,
        pausedDoctors: 0,
        warningsEnqueued: 0,
        pausedFuturePaidAppointments: 0,
        pausedFuturePaidReinforced: 0,
        appointmentsCancelled: 0,
      },
      pausedDoctorUpcomingAlerts: [],
    };
  }

  const { data: availRows, error: availError } = await (admin as any)
    .from('doctor_availability')
    .select('doctor_id, start_time, end_time, updated_at, created_at')
    .in('doctor_id', doctorIds)
    .eq('is_active', true);

  if (availError) throw availError;

  const slotsByDoctor = new Map<string, Array<{ start_time: string; end_time: string }>>();
  const availUpdatedByDoctor = new Map<string, string | null>();
  for (const row of (availRows ?? []) as Array<{
    doctor_id: string;
    start_time: string;
    end_time: string;
    updated_at?: string | null;
    created_at?: string | null;
  }>) {
    const list = slotsByDoctor.get(row.doctor_id) ?? [];
    list.push({ start_time: row.start_time, end_time: row.end_time });
    slotsByDoctor.set(row.doctor_id, list);

    const candidate = row.updated_at ?? row.created_at ?? null;
    const prev = availUpdatedByDoctor.get(row.doctor_id);
    if (candidate && (!prev || Date.parse(candidate) > Date.parse(prev))) {
      availUpdatedByDoctor.set(row.doctor_id, candidate);
    }
  }

  const doctorsWithRealAgenda = nonQaDoctors.filter((d) =>
    isRealAvailability(slotsByDoctor.get(d.id) ?? []),
  );

  const presenceMap = await fetchDoctorsAgendaPresenceMap(
    admin,
    doctorsWithRealAgenda.map((d) => d.id),
    { now, failClosed: true, preloadedAvailabilityUpdatedAt: availUpdatedByDoctor },
  );

  let activeRecentDoctors = 0;
  let warningDay11Doctors = 0;
  let pausedDoctors = 0;
  let warningsEnqueued = 0;
  const pausedDoctorIds: string[] = [];

  for (const doctor of doctorsWithRealAgenda) {
    const evaluation = presenceMap.get(doctor.id);
    if (!evaluation) continue;

    if (evaluation.agendaPaused) {
      pausedDoctors += 1;
      pausedDoctorIds.push(doctor.id);
    } else if (evaluation.needsReconfirmWarning) {
      activeRecentDoctors += 1;
      warningDay11Doctors += 1;
      if (!dryRun && enqueueGateEnabled && doctor.user_id) {
        const email =
          typeof doctor.profile?.email === 'string' && doctor.profile.email.includes('@')
            ? doctor.profile.email.trim().toLowerCase()
            : null;
        const enqueued = await enqueueDay11ReconfirmNotice(
          admin,
          {
            id: doctor.id,
            userId: doctor.user_id,
            email,
            firstName: doctor.profile?.first_name ?? null,
            careCountry: doctor.care_country ?? null,
            timezone: doctor.timezone ?? null,
          },
          evaluation,
        );
        if (enqueued) warningsEnqueued += 1;
      }
    } else {
      activeRecentDoctors += 1;
    }
  }

  // Detect future confirmed (paid) appointments of paused doctors: NEVER cancel!
  const pausedDoctorUpcomingAlerts: PausedDoctorUpcomingPaidAlert[] = [];
  let pausedFuturePaidReinforced = 0;

  if (pausedDoctorIds.length > 0) {
    const { data: futureAppointments, error: futureError } = await (admin as any)
      .from('appointments')
      .select('id, doctor_id, patient_id, start_time, status')
      .in('doctor_id', pausedDoctorIds)
      .eq('status', 'confirmed')
      .gt('start_time', now.toISOString())
      .order('start_time', { ascending: true })
      .limit(200);

    if (futureError) {
      logger.warn('[doctor-agenda-lifecycle] future paid appointments lookup failed', {
        code: (futureError as { code?: string }).code ?? 'DB_ERROR',
      });
    } else {
      for (const appt of (futureAppointments ?? []) as Array<{
        id: string;
        doctor_id: string;
        patient_id?: string | null;
        start_time: string;
      }>) {
        const urgency = computeAppointmentUrgency(appt.start_time, now.getTime());
        let reinforcedAlertDispatched = false;

        if (!dryRun && reinforceGateEnabled) {
          const dispatch = await dispatchDoctorExternalAppointmentAlert(admin, runtimeEnv, {
            appointmentId: appt.id,
            doctorId: appt.doctor_id,
            patientId: appt.patient_id ?? null,
            startTime: appt.start_time,
            eventType: 'paused_doctor_upcoming_paid',
            reinforced: true,
            sendPushFn: options?.sendPushFn,
          });
          reinforcedAlertDispatched = !dispatch.duplicateSkipped;
          if (reinforcedAlertDispatched) pausedFuturePaidReinforced += 1;
        }

        pausedDoctorUpcomingAlerts.push({
          appointmentId: appt.id,
          doctorId: appt.doctor_id,
          startTime: appt.start_time,
          urgency,
          action: 'keep_confirmed_and_reinforce_alerts',
          cancelled: false,
          reinforcedAlertDispatched,
        });
      }
    }
  }

  return {
    dryRun,
    enqueueGateEnabled,
    reinforceGateEnabled,
    summary: {
      evaluatedDoctorsWithRealAvailability: doctorsWithRealAgenda.length,
      activeRecentDoctors,
      warningDay11Doctors,
      pausedDoctors,
      warningsEnqueued,
      pausedFuturePaidAppointments: pausedDoctorUpcomingAlerts.length,
      pausedFuturePaidReinforced,
      appointmentsCancelled: 0,
    },
    pausedDoctorUpcomingAlerts,
  };
}
