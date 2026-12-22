import type { Database } from '@autamedica/types';
import { domainEvents, logger } from '@autamedica/shared';
import { createAstroAdminClient } from '@/lib/supabase';
import { followupScheduleService } from '@/lib/calls/services/followup-schedule.service';
import type { Locale } from '@/i18n/index';
import {
  DEFAULT_TIMEZONE_BY_COUNTRY,
  formatAppointmentSchedule,
  isValidIanaTimeZone,
} from '@/i18n/patient-localization';

type TriggerAudience = 'doctor' | 'patient';
type TriggerCategory = 'appointment' | 'report' | 'community' | 'system';

type NotificationInput = {
  userId: string;
  audience: TriggerAudience;
  category: TriggerCategory;
  type: string;
  title: string;
  body: string;
  dedupeKey: string;
  actionUrl?: string | null;
  actionLabel?: string | null;
  priority?: 'low' | 'normal' | 'high' | 'urgent';
  contextData?: Record<string, unknown>;
  createdAt?: string;
  actorUserId?: string | null;
};

type GlobalTriggerState = typeof globalThis & {
  __autamedicaNotificationTriggersInitialized__?: boolean;
};

const globalTriggerState = globalThis as GlobalTriggerState;

function getAdminClient() {
  return createAstroAdminClient();
}

async function insertPortalNotification(input: NotificationInput): Promise<void> {
  if (input.actorUserId && input.actorUserId === input.userId) return;
  const admin = getAdminClient();
  const row: Database['public']['Tables']['portal_notifications']['Insert'] = {
    user_id: input.userId,
    audience: input.audience,
    category: input.category,
    type: input.type,
    title: input.title,
    body: input.body,
    action_url: input.actionUrl ?? null,
    action_label: input.actionLabel ?? null,
    priority: input.priority ?? 'normal',
    dedupe_key: input.dedupeKey,
    context_data: {
      ...(input.contextData ?? {}),
      ...(input.actorUserId ? { actor_user_id: input.actorUserId } : {}),
    } as Database['public']['Tables']['portal_notifications']['Insert']['context_data'],
    created_at: input.createdAt ?? new Date().toISOString(),
  };

  const { error } = await admin
    .from('portal_notifications')
    .upsert(row, { onConflict: 'user_id,dedupe_key', ignoreDuplicates: true });
  if (error) {
    logger.error('[notificationTriggers] insert failed', error);
    throw error;
  }
}

interface RecipientPrefs {
  userId: string;
  locale: Locale;
  timeZone: string;
}

async function resolvePatientRecipient(patientId: string | null): Promise<RecipientPrefs | null> {
  if (!patientId) return null;
  const admin = getAdminClient();
  const { data, error } = await admin
    .from('patients')
    .select('user_id, care_country, timezone')
    .eq('id', patientId)
    .maybeSingle();

  if (error) {
    logger.error('[notificationTriggers] resolvePatientUser failed', error);
    return null;
  }

  const row = data as { user_id?: string | null; care_country?: string | null; timezone?: string | null } | null;
  if (!row?.user_id) return null;
  const isBr = row.care_country === 'BR';
  const timeZone = isValidIanaTimeZone(row.timezone)
    ? row.timezone
    : isBr
      ? DEFAULT_TIMEZONE_BY_COUNTRY.BR
      : DEFAULT_TIMEZONE_BY_COUNTRY.AR;
  return {
    userId: row.user_id,
    locale: isBr ? 'pt' : 'es',
    timeZone,
  };
}

async function resolvePatientUser(patientId: string | null): Promise<string | null> {
  const recipient = await resolvePatientRecipient(patientId);
  return recipient?.userId ?? null;
}

async function resolveDoctorRecipient(doctorId: string): Promise<RecipientPrefs | null> {
  const admin = getAdminClient();
  const { data, error } = await admin
    .from('doctors')
    .select('user_id, care_country, timezone')
    .eq('id', doctorId)
    .maybeSingle();

  if (error) {
    logger.error('[notificationTriggers] resolveDoctorUser failed', error);
    return null;
  }

  const row = data as { user_id?: string | null; care_country?: string | null; timezone?: string | null } | null;
  if (!row?.user_id) return null;
  const isBr = row.care_country === 'BR';
  const timeZone = isValidIanaTimeZone(row.timezone)
    ? row.timezone
    : isBr
      ? DEFAULT_TIMEZONE_BY_COUNTRY.BR
      : DEFAULT_TIMEZONE_BY_COUNTRY.AR;
  return {
    userId: row.user_id,
    locale: isBr ? 'pt' : 'es',
    timeZone,
  };
}

async function resolveDoctorUser(doctorId: string): Promise<string | null> {
  const recipient = await resolveDoctorRecipient(doctorId);
  return recipient?.userId ?? null;
}

async function resolvePatientDisplayName(patientId: string | null): Promise<string> {
  if (!patientId) return 'Paciente';
  const admin = getAdminClient();
  const { data: patient, error: patientError } = await admin
    .from('patients')
    .select('user_id')
    .eq('id', patientId)
    .maybeSingle();

  if (patientError || !patient?.user_id) {
    if (patientError) {
      logger.warn('[notificationTriggers] resolvePatientDisplayName patient lookup degraded', patientError);
    }
    return 'Paciente';
  }

  const { data: profile, error: profileError } = await admin
    .from('profiles')
    .select('first_name, last_name')
    .eq('user_id', patient.user_id)
    .maybeSingle();

  if (profileError) {
    logger.warn('[notificationTriggers] resolvePatientDisplayName profile lookup degraded', profileError);
    return 'Paciente';
  }

  const fullName = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ').trim();
  return fullName || 'Paciente';
}

async function resolveActiveDoctorUsersForPatient(patientId: string | null): Promise<string[]> {
  if (!patientId) return [];
  const admin = getAdminClient();

  const { data: careTeam, error: careTeamError } = await admin
    .from('patient_care_team')
    .select('doctor_id')
    .eq('patient_id', patientId)
    .eq('active', true);

  if (careTeamError) {
    logger.warn('[notificationTriggers] care team lookup degraded', careTeamError);
  }

  let doctorIds = (careTeam ?? [])
    .map((row) => row.doctor_id)
    .filter((value): value is string => typeof value === 'string' && value.length > 0);

  if (doctorIds.length === 0) {
    const { data: appointments, error: appointmentsError } = await admin
      .from('appointments')
      .select('doctor_id')
      .eq('patient_id', patientId)
      .is('deleted_at', null)
      .order('start_time', { ascending: false })
      .limit(3);

    if (appointmentsError) {
      logger.warn('[notificationTriggers] fallback doctor lookup degraded', appointmentsError);
    } else {
      doctorIds = (appointments ?? [])
        .map((row) => row.doctor_id)
        .filter((value): value is string => typeof value === 'string' && value.length > 0);
    }
  }

  const uniqueDoctorIds = [...new Set(doctorIds)];
  if (uniqueDoctorIds.length === 0) {
    return [];
  }

  const { data: doctors, error: doctorsError } = await admin
    .from('doctors')
    .select('id, user_id')
    .in('id', uniqueDoctorIds);

  if (doctorsError) {
    logger.warn('[notificationTriggers] doctor user resolution degraded', doctorsError);
    return [];
  }

  return [...new Set((doctors ?? []).map((row) => row.user_id).filter((value): value is string => Boolean(value)))];
}

function formatAppointmentDate(
  iso: string,
  locale: Locale = 'es',
  timeZone: string = DEFAULT_TIMEZONE_BY_COUNTRY.AR,
  otherTimeZone?: string | null,
): string {
  try {
    const formatted = formatAppointmentSchedule(iso, {
      locale,
      timeZone,
      doctorTimeZone: otherTimeZone,
      weekday: 'short',
      month: 'short',
      alwaysShowTimeZone: true,
    });
    return formatted.fullLabel || iso;
  } catch {
    return iso;
  }
}

function registerNotificationTriggers() {
  if (globalTriggerState.__autamedicaNotificationTriggersInitialized__) {
    return;
  }

  globalTriggerState.__autamedicaNotificationTriggersInitialized__ = true;
  logger.info('[notificationTriggers] Registering domain event listeners');

  domainEvents.on('appointment.scheduled', async ({ appointmentId, doctorId, patientId, startTime, actorUserId }) => {
    const [doctorRecipient, patientRecipient, patientName] = await Promise.all([
      resolveDoctorRecipient(doctorId),
      resolvePatientRecipient(patientId),
      resolvePatientDisplayName(patientId),
    ]);

    if (!doctorRecipient) {
      return;
    }

    const isPt = doctorRecipient.locale === 'pt';
    const formattedSlot = formatAppointmentDate(
      startTime,
      doctorRecipient.locale,
      doctorRecipient.timeZone,
      patientRecipient?.timeZone,
    );

    await insertPortalNotification({
      userId: doctorRecipient.userId,
      audience: 'doctor',
      category: 'appointment',
      type: 'event_appointment_scheduled',
      title: isPt ? 'Nova consulta agendada' : 'Nueva cita agendada',
      body: `${patientName} - ${formattedSlot}`,
      actionUrl: '/doctors/agenda',
      actionLabel: isPt ? 'Ver agenda' : 'Ver agenda',
      priority: 'high',
      dedupeKey: `event:appointment.scheduled:${appointmentId}`,
      contextData: { appointmentId, doctorId, patientId, startTime, timeZone: doctorRecipient.timeZone },
      actorUserId: actorUserId ?? null,
      createdAt: startTime,
    });
  });

  domainEvents.on('appointment.cancelled', async ({ appointmentId, cancelledBy, reason, actorUserId }) => {
    const admin = getAdminClient();
    const { data: appointment, error } = await admin
      .from('appointments')
      .select('doctor_id, patient_id, start_time')
      .eq('id', appointmentId)
      .maybeSingle();

    if (error) {
      logger.error('[notificationTriggers] appointment.cancelled lookup failed', error);
      return;
    }

    if (!appointment?.doctor_id) {
      return;
    }

    const [doctorRecipient, patientRecipient, patientName] = await Promise.all([
      resolveDoctorRecipient(appointment.doctor_id),
      resolvePatientRecipient(appointment.patient_id ?? null),
      resolvePatientDisplayName(appointment.patient_id ?? null),
    ]);

    const motive = reason?.trim() ? ` Motivo: ${reason.trim()}.` : '';
    const baseContext = {
      appointmentId,
      doctorId: appointment.doctor_id,
      patientId: appointment.patient_id ?? null,
      cancelledBy,
      reason: reason ?? null,
    };

    const notifications: Promise<void>[] = [];

    if (doctorRecipient && cancelledBy !== 'doctor') {
      const isDocPt = doctorRecipient.locale === 'pt';
      const doctorSlot = appointment.start_time
        ? formatAppointmentDate(
            appointment.start_time,
            doctorRecipient.locale,
            doctorRecipient.timeZone,
            patientRecipient?.timeZone,
          )
        : (isDocPt ? 'horário previsto' : 'horario previsto');
      const doctorBody = isDocPt
        ? cancelledBy === 'patient'
          ? `${patientName} cancelou a consulta de ${doctorSlot}.${motive}`
          : `A consulta com ${patientName} de ${doctorSlot} foi cancelada.${motive}`
        : cancelledBy === 'patient'
          ? `${patientName} cancelo la cita de ${doctorSlot}.${motive}`
          : `Se cancelo la cita con ${patientName} de ${doctorSlot}.${motive}`;

      notifications.push(
        insertPortalNotification({
          userId: doctorRecipient.userId,
          audience: 'doctor',
          category: 'appointment',
          type: 'event_appointment_cancelled',
          title: isDocPt ? 'Consulta cancelada' : 'Cita cancelada',
          body: doctorBody,
          actionUrl: '/doctors/agenda',
          actionLabel: 'Ver agenda',
          priority: 'high',
          dedupeKey: `event:appointment.cancelled:${appointmentId}:doctor`,
          contextData: { ...baseContext, timeZone: doctorRecipient.timeZone },
          actorUserId: actorUserId ?? null,
        }),
      );
    }

    if (patientRecipient && cancelledBy !== 'patient') {
      const isPatPt = patientRecipient.locale === 'pt';
      const patientSlot = appointment.start_time
        ? formatAppointmentDate(
            appointment.start_time,
            patientRecipient.locale,
            patientRecipient.timeZone,
            doctorRecipient?.timeZone,
          )
        : (isPatPt ? 'horário previsto' : 'horario previsto');
      const patientBody = isPatPt
        ? cancelledBy === 'doctor'
          ? `Seu médico cancelou a consulta de ${patientSlot}.${motive}`
          : `Sua consulta de ${patientSlot} foi cancelada.${motive}`
        : cancelledBy === 'doctor'
          ? `Tu medico cancelo la cita de ${patientSlot}.${motive}`
          : `Tu cita de ${patientSlot} fue cancelada.${motive}`;

      notifications.push(
        insertPortalNotification({
          userId: patientRecipient.userId,
          audience: 'patient',
          category: 'appointment',
          type: 'event_appointment_cancelled',
          title: isPatPt ? 'Consulta cancelada' : 'Cita cancelada',
          body: patientBody,
          actionUrl: '/patients/appointments',
          actionLabel: isPatPt ? 'Ver consultas' : 'Ver turnos',
          priority: 'high',
          dedupeKey: `event:appointment.cancelled:${appointmentId}:patient`,
          contextData: { ...baseContext, timeZone: patientRecipient.timeZone },
        }),
      );
    }

    await Promise.all(notifications);
  });

  domainEvents.on('appointment.completed', async ({ appointmentId, doctorId, patientId, actorUserId }) => {
    const patientRecipient = await resolvePatientRecipient(patientId);
    if (!patientRecipient) {
      return;
    }
    const isPt = patientRecipient.locale === 'pt';

    await insertPortalNotification({
      userId: patientRecipient.userId,
      audience: 'patient',
      category: 'appointment',
      type: 'event_appointment_completed',
      title: isPt ? 'Sua consulta foi concluída' : 'Tu consulta fue completada',
      body: isPt
        ? 'Seu atendimento terminou e o acompanhamento ficou registrado no portal.'
        : 'Tu atencion finalizo y el seguimiento quedo registrado en tu portal.',
      actionUrl: '/patients/appointments',
      actionLabel: 'Ver consulta',
      priority: 'normal',
      dedupeKey: `event:appointment.completed:${appointmentId}`,
      contextData: { appointmentId, doctorId, patientId },
      actorUserId: actorUserId ?? null,
    });
  });

  domainEvents.on('anamnesis.completed', async ({ anamnesisId, patientId, actorUserId }) => {
    const [doctorUserIds, patientName, patientUserId] = await Promise.all([
      resolveActiveDoctorUsersForPatient(patientId),
      resolvePatientDisplayName(patientId),
      resolvePatientUser(patientId),
    ]);
    const eventActorUserId = actorUserId ?? patientUserId;

    await Promise.all(
      doctorUserIds.map((doctorUserId) =>
        insertPortalNotification({
          userId: doctorUserId,
          audience: 'doctor',
          category: 'system',
          type: 'event_anamnesis_completed',
          title: 'Anamnesis completada',
          body: `${patientName} completo su anamnesis y ya podes revisarla.`,
          actionUrl: '/doctors/patients',
          actionLabel: 'Ver paciente',
          priority: 'normal',
          dedupeKey: `event:anamnesis.completed:${anamnesisId}:${doctorUserId}`,
          contextData: { anamnesisId, patientId },
          actorUserId: eventActorUserId,
        }),
      ),
    );
  });

  domainEvents.on('consultation.report_generated', async ({ consultationId, doctorId, patientId, reportUrl, actorUserId }) => {
    const [patientUserId, doctorUserId] = await Promise.all([
      resolvePatientUser(patientId),
      resolveDoctorUser(doctorId),
    ]);
    if (!patientUserId) {
      return;
    }

    await insertPortalNotification({
      userId: patientUserId,
      audience: 'patient',
      category: 'report',
      type: 'event_consultation_report_generated',
      title: 'Ya tenes un nuevo informe',
      body: 'El resumen de tu consulta ya esta disponible en tu portal.',
      actionUrl: reportUrl ?? '/patients/reports',
      actionLabel: 'Ver informe',
      priority: 'normal',
      dedupeKey: `event:consultation.report_generated:${consultationId}`,
      contextData: { consultationId, doctorId, patientId, reportUrl: reportUrl ?? null },
      actorUserId: actorUserId ?? doctorUserId,
    });
  });

  domainEvents.on(
    'call.started',
    async ({ callId, roomId, doctorId, patientId, actorUserId }) => {
      try {
        const patientUserId = await resolvePatientUser(patientId);
        if (!patientUserId) return;
        const resolvedActorUserId = actorUserId ?? await resolveDoctorUser(doctorId);
        const { data: call } = await getAdminClient()
          .from('calls')
          .select('appointment_id')
          .eq('id', callId)
          .maybeSingle();

        await insertPortalNotification({
          userId: patientUserId,
          actorUserId: resolvedActorUserId,
          audience: 'patient',
          category: 'appointment',
          type: 'event_call_started',
          title: 'Consulta entrante',
          body: 'Tu médico inició una videollamada.',
          actionUrl: '/patients/videoconsulta',
          actionLabel: 'Atender llamada',
          priority: 'urgent',
          dedupeKey: `event:call.started:${callId}`,
          contextData: {
            event_type: 'CALL_STARTED',
            entity_id: callId,
            callId,
            roomId,
            appointmentId: call?.appointment_id ?? null,
            doctorId,
            patientId,
          },
        });
      } catch (err) {
        logger.error('[notificationTriggers] call.started handler failed', {
          callId,
          error: err instanceof Error ? err.message : err,
        });
      }
    },
  );

    domainEvents.on('call.ended', async ({ callId, roomId, durationSeconds }) => {
    logger.info('[notificationTriggers] Received call.ended domain event', { callId, roomId, durationSeconds });
    try {
      const admin = getAdminClient();
      await followupScheduleService.schedule48hFollowup(admin, { callId });
    } catch (err) {
      logger.error('[notificationTriggers] Failed to schedule 48h followup on call.ended', { callId, error: err });
    }
  });
}

registerNotificationTriggers();

export const notificationTriggers = {
  initialized: true,
};
