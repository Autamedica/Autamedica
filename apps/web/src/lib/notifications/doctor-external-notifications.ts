/* eslint-disable @typescript-eslint/no-explicit-any */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@autamedica/types';
import { logger } from '@autamedica/shared';
import type { Locale } from '@/i18n/index';
import {
  DEFAULT_TIMEZONE_BY_COUNTRY,
  isValidIanaTimeZone,
} from '@/i18n/patient-localization';
import { resolveServiceRoleKey } from '@/lib/runtime-env';
import {
  hasChannelDeliveryAlreadySucceeded,
  recordAppointmentNotificationDelivery,
  type DoctorNotificationEvent,
  type NotificationDeliveryStatus,
} from './delivery-tracker';

type AdminClient = SupabaseClient<Database>;
type RuntimeEnv = Record<string, unknown> | null | undefined;

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

export const PRE_APPOINTMENT_2H_MS = 2 * HOUR_MS;
export const PRE_APPOINTMENT_15M_MS = 15 * MINUTE_MS;

export interface DoctorNotificationLocalization {
  country: 'AR' | 'BR';
  locale: Locale;
  timeZone: string;
}

export interface ScheduledPreAppointmentReminder {
  eventType: 't_pre_2h' | 't_pre_15m';
  scheduledFor: string;
}

export interface DoctorAlertAppointmentInput {
  appointmentId: string;
  doctorId: string;
  patientId?: string | null;
  startTime: string;
  confirmedAt?: string | null;
  reinforced?: boolean;
}

export interface PushDispatchResult {
  status: 'sent' | 'no_token' | 'failed';
  errorCode?: string | null;
}

export type PushDispatcherFn = (input: {
  userId: string;
  title: string;
  body: string;
  data: Record<string, string>;
}) => Promise<PushDispatchResult>;

export interface DispatchDoctorAlertResult {
  appointmentId: string;
  eventType: DoctorNotificationEvent;
  emailStatus: NotificationDeliveryStatus;
  fcmStatus: NotificationDeliveryStatus;
  fallbackActivated: boolean;
  duplicateSkipped: boolean;
}

/**
 * Integration contract for #1430 (live attendance state classifier & T+5 realert hook).
 * Does not duplicate #1430's classifier logic; consumes its output once merged.
 */
export interface AttendanceRealertHookInput {
  appointmentId: string;
  doctorId: string;
  patientId?: string | null;
  startTime: string;
  liveState: 'esperando_medico' | 'esperando_paciente' | 'en_atencion' | 'sin_presencia';
  shouldRealertDoctor: boolean;
  doctorRealertEligibleAt?: string | null;
}

export function buildDoctorAppointmentDeepLink(appointmentId: string): string {
  return `https://doctor.autamedica.com/doctors/appointments?appointmentId=${encodeURIComponent(appointmentId)}`;
}

export function buildDoctorAppointmentPortalPath(appointmentId: string): string {
  return `/doctors/appointments?appointmentId=${encodeURIComponent(appointmentId)}`;
}

export function resolveDoctorLocalization(input: {
  timezone?: string | null;
  careCountry?: string | null;
}): DoctorNotificationLocalization {
  const normalizedCountry = (input.careCountry ?? '').trim().toUpperCase();
  const country: 'AR' | 'BR' = normalizedCountry === 'BR' ? 'BR' : 'AR';
  const locale: Locale = country === 'BR' ? 'pt' : 'es';
  const timeZone = isValidIanaTimeZone(input.timezone)
    ? input.timezone.trim()
    : DEFAULT_TIMEZONE_BY_COUNTRY[country];

  return { country, locale, timeZone };
}

/**
 * Formats an appointment ISO timestamp in the doctor's real IANA timezone
 * without leaking clinical details.
 */
export function formatDoctorAppointmentTime(
  startTimeIso: string,
  localization: DoctorNotificationLocalization,
): string {
  const date = new Date(startTimeIso);
  if (Number.isNaN(date.getTime())) return startTimeIso;

  const intlLocale = localization.locale === 'pt' ? 'pt-BR' : 'es-AR';
  return new Intl.DateTimeFormat(intlLocale, {
    timeZone: localization.timeZone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(date);
}

/**
 * Policy #1429 for pre-appointment doctor reminders:
 * - Lead time > 2h: schedule both T-2h and T-15m.
 * - Lead time > 15m and <= 2h: schedule ONLY T-15m.
 * - Lead time <= 15m: schedule neither (T0 confirmation already covers it).
 */
export function computeDoctorPreAppointmentSchedule(input: {
  confirmedAt: string | Date;
  startTime: string | Date;
}): ScheduledPreAppointmentReminder[] {
  const confirmedMs =
    input.confirmedAt instanceof Date
      ? input.confirmedAt.getTime()
      : Date.parse(input.confirmedAt);
  const startMs =
    input.startTime instanceof Date
      ? input.startTime.getTime()
      : Date.parse(input.startTime);

  if (!Number.isFinite(confirmedMs) || !Number.isFinite(startMs)) return [];
  const leadMs = startMs - confirmedMs;
  if (leadMs <= PRE_APPOINTMENT_15M_MS) return [];

  const reminders: ScheduledPreAppointmentReminder[] = [];
  if (leadMs > PRE_APPOINTMENT_2H_MS) {
    reminders.push({
      eventType: 't_pre_2h',
      scheduledFor: new Date(startMs - PRE_APPOINTMENT_2H_MS).toISOString(),
    });
  }
  reminders.push({
    eventType: 't_pre_15m',
    scheduledFor: new Date(startMs - PRE_APPOINTMENT_15M_MS).toISOString(),
  });
  return reminders;
}

/**
 * Returns which T-pre reminders from the appointment schedule are currently due
 * (scheduled_for <= now) and not expired yet.
 */
export function computeDuePreAppointmentEvents(input: {
  confirmedAt: string | Date;
  startTime: string | Date;
  now?: Date;
}): Array<'t_pre_2h' | 't_pre_15m'> {
  const nowMs = (input.now ?? new Date()).getTime();
  const startMs =
    input.startTime instanceof Date
      ? input.startTime.getTime()
      : Date.parse(input.startTime);

  if (!Number.isFinite(startMs)) return [];

  const schedule = computeDoctorPreAppointmentSchedule({
    confirmedAt: input.confirmedAt,
    startTime: input.startTime,
  });

  const due: Array<'t_pre_2h' | 't_pre_15m'> = [];
  for (const item of schedule) {
    const scheduledMs = Date.parse(item.scheduledFor);
    if (!Number.isFinite(scheduledMs) || nowMs < scheduledMs) continue;

    if (item.eventType === 't_pre_2h' && nowMs < startMs) {
      due.push('t_pre_2h');
    } else if (item.eventType === 't_pre_15m' && nowMs < startMs + 15 * MINUTE_MS) {
      due.push('t_pre_15m');
    }
  }
  return due;
}

function resolveEmailJobType(eventType: DoctorNotificationEvent): string {
  switch (eventType) {
    case 't_pre_2h':
      return 'doctor_appointment_reminder_2h';
    case 't_pre_15m':
      return 'doctor_appointment_reminder_15m';
    case 't_room_patient_waiting':
    case 't_plus_5_realert':
      return 'doctor_patient_waiting_room';
    default:
      return 'doctor_new_appointment';
  }
}

function resolvePortalNotificationType(eventType: DoctorNotificationEvent): string {
  switch (eventType) {
    case 't_pre_2h':
      return 'doctor_appointment_reminder_2h';
    case 't_pre_15m':
      return 'doctor_appointment_reminder_15m';
    case 't_room_patient_waiting':
      return 'doctor_patient_waiting_room';
    case 't_plus_5_realert':
      return 't_plus_5_realert';
    default:
      return 'event_appointment_payment_confirmed';
  }
}

function resolveEmailDedupeKey(
  appointmentId: string,
  eventType: DoctorNotificationEvent,
): string {
  if (eventType === 't0_confirmed') {
    return `doctor_new_appointment:${appointmentId}`;
  }
  return `doctor_appt_${eventType}:${appointmentId}`;
}

function resolvePortalDedupeKey(
  appointmentId: string,
  eventType: DoctorNotificationEvent,
): string {
  if (eventType === 't0_confirmed') {
    return `event:appointment.payment_confirmed:${appointmentId}`;
  }
  return `event:appointment.${eventType}:${appointmentId}`;
}

function buildDoctorPortalCopy(input: {
  eventType: DoctorNotificationEvent;
  patientName: string;
  formattedTime: string;
  locale: Locale;
  reinforced?: boolean;
}): { title: string; body: string; priority: 'high' | 'urgent' } {
  const isPt = input.locale === 'pt';
  switch (input.eventType) {
    case 't_pre_2h':
      return {
        title: isPt ? 'Consulta confirmada em 2 horas' : 'Turno confirmado en 2 horas',
        body: isPt
          ? `${input.patientName} · ${input.formattedTime}.`
          : `${input.patientName} · ${input.formattedTime}.`,
        priority: input.reinforced ? 'urgent' : 'high',
      };
    case 't_pre_15m':
      return {
        title: isPt ? 'Consulta começa em 15 minutos' : 'Tu consulta comienza en 15 minutos',
        body: isPt
          ? `${input.patientName} · ${input.formattedTime}. Prepare-se para entrar.`
          : `${input.patientName} · ${input.formattedTime}. Preparate para ingresar.`,
        priority: 'urgent',
      };
    case 't_room_patient_waiting':
      return {
        title: isPt ? 'Paciente aguardando na sala' : 'Paciente esperando en sala',
        body: isPt
          ? `${input.patientName} já entrou na sala de consulta.`
          : `${input.patientName} ya ingresó a la sala de videoconsulta.`,
        priority: 'urgent',
      };
    case 't_plus_5_realert':
      return {
        title: isPt ? 'Paciente aguardando há 5 minutos' : 'Paciente esperando hace 5 minutos',
        body: isPt
          ? `${input.patientName} segue aguardando na sala de consulta.`
          : `${input.patientName} sigue esperando en la sala de videoconsulta.`,
        priority: 'urgent',
      };
    default:
      return {
        title: isPt ? 'Consulta paga e confirmada' : 'Consulta pagada y confirmada',
        body: isPt
          ? `${input.patientName} confirmou o pagamento para ${input.formattedTime}.`
          : `${input.patientName} confirmó el pago para ${input.formattedTime}.`,
        priority: 'urgent',
      };
  }
}

function readRuntimeString(runtimeEnv: RuntimeEnv, key: string): string {
  const fromRuntime = runtimeEnv?.[key];
  if (typeof fromRuntime === 'string' && fromRuntime.trim()) return fromRuntime.trim();
  const fromImport = (import.meta.env as Record<string, unknown> | undefined)?.[key];
  return typeof fromImport === 'string' ? fromImport.trim() : '';
}

async function resolveDoctorContact(admin: AdminClient, doctorId: string): Promise<{
  doctorId: string;
  userId: string;
  email: string | null;
  firstName: string | null;
  fcmToken: string | null;
  localization: DoctorNotificationLocalization;
} | null> {
  const { data: doctor, error: doctorError } = await (admin as any)
    .from('doctors')
    .select('id, user_id, care_country, timezone')
    .eq('id', doctorId)
    .maybeSingle();

  if (doctorError || !doctor?.user_id) {
    return null;
  }

  const { data: profile } = await (admin as any)
    .from('profiles')
    .select('user_id, email, first_name, fcm_token')
    .eq('user_id', doctor.user_id)
    .maybeSingle();

  const email =
    typeof profile?.email === 'string' && profile.email.trim().includes('@')
      ? profile.email.trim().toLowerCase()
      : null;
  const fcmToken =
    typeof profile?.fcm_token === 'string' && profile.fcm_token.trim().length > 0
      ? profile.fcm_token.trim()
      : null;
  const firstName =
    typeof profile?.first_name === 'string' && profile.first_name.trim().length > 0
      ? profile.first_name.trim()
      : null;

  return {
    doctorId: doctor.id,
    userId: doctor.user_id,
    email,
    firstName,
    fcmToken,
    localization: resolveDoctorLocalization({
      timezone: doctor.timezone,
      careCountry: doctor.care_country,
    }),
  };
}

async function resolvePatientSafeName(
  admin: AdminClient,
  patientId: string | null | undefined,
  locale: Locale,
): Promise<string> {
  const fallback = locale === 'pt' ? 'Um paciente' : 'Un paciente';
  if (!patientId) return fallback;

  const { data: patient } = await (admin as any)
    .from('patients')
    .select('user_id')
    .eq('id', patientId)
    .maybeSingle();

  if (!patient?.user_id) return fallback;

  const { data: profile } = await (admin as any)
    .from('profiles')
    .select('first_name, last_name')
    .eq('user_id', patient.user_id)
    .maybeSingle();

  const fullName = [profile?.first_name, profile?.last_name]
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .map((part) => part.trim())
    .join(' ');

  return fullName || fallback;
}

async function enqueueEmailJobWithPreMigrationFallback(
  admin: AdminClient,
  row: Record<string, unknown>,
): Promise<{ enqueued: boolean; duplicate: boolean; errorCode: string | null }> {
  const tryInsert = async (jobRow: Record<string, unknown>) =>
    (admin as any)
      .schema('growth_os')
      .from('email_jobs')
      .upsert(jobRow, { onConflict: 'dedupe_key', ignoreDuplicates: true })
      .select('id');

  let result = await tryInsert(row);

  // Pre-migration fallback: if the new job_type is not yet in email_jobs_job_type_check (23514),
  // fall back to existing `doctor_new_appointment` while keeping `template_data.notification_event`.
  if (result.error && String(result.error.code ?? '') === '23514' && row.job_type !== 'doctor_new_appointment') {
    result = await tryInsert({ ...row, job_type: 'doctor_new_appointment' });
  }

  if (result.error) {
    return {
      enqueued: false,
      duplicate: false,
      errorCode: String(result.error.code ?? 'EMAIL_ENQUEUE_FAILED'),
    };
  }

  const insertedRows = Array.isArray(result.data) ? result.data : [];
  return {
    enqueued: insertedRows.length > 0,
    duplicate: insertedRows.length === 0,
    errorCode: null,
  };
}

async function defaultSendPushViaEdgeFunction(
  runtimeEnv: RuntimeEnv,
  input: {
    userId: string;
    title: string;
    body: string;
    data: Record<string, string>;
  },
): Promise<PushDispatchResult> {
  const supabaseUrl = readRuntimeString(runtimeEnv, 'PUBLIC_SUPABASE_URL') || readRuntimeString(runtimeEnv, 'SUPABASE_URL');
  const pushSecret =
    readRuntimeString(runtimeEnv, 'PUSH_DISPATCH_SECRET') ||
    readRuntimeString(runtimeEnv, 'CRON_SECRET') ||
    resolveServiceRoleKey(runtimeEnv)?.trim() ||
    '';

  if (!supabaseUrl || !pushSecret) {
    return { status: 'failed', errorCode: 'PUSH_EDGE_NOT_CONFIGURED' };
  }

  try {
    const res = await fetch(`${supabaseUrl.replace(/\/+$/, '')}/functions/v1/send-push-notification`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${pushSecret}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(input),
    });

    const parsed = (await res.json().catch(() => null)) as {
      success?: boolean;
      status?: string;
      error?: string;
    } | null;

    if (parsed?.status === 'no_token' || parsed?.status === 'token_invalid') {
      return { status: 'no_token', errorCode: parsed.error ?? parsed.status };
    }
    if (res.ok && parsed?.success) {
      return { status: 'sent', errorCode: null };
    }
    return { status: 'failed', errorCode: parsed?.error ?? `FCM_HTTP_${res.status}` };
  } catch {
    return { status: 'failed', errorCode: 'FCM_NETWORK_ERROR' };
  }
}

/**
 * Dispatches parallel Email + FCM + Portal notification for a doctor appointment event
 * (T0, T-pre 2h/15m, T-room, T+5 realert, or reinforced paused-doctor alert).
 *
 * Guarantees:
 * - Zero clinical content in email or push payloads.
 * - Time formatted in doctor's IANA timezone (care_country fallback).
 * - Direct appointment deep link compatible with Web and Android #1499.
 * - Idempotent per (appointment_id, event_type, channel).
 * - Automatic fallback tracking when FCM has no_token or fails (email runs in parallel).
 */
export async function dispatchDoctorExternalAppointmentAlert(
  admin: AdminClient,
  runtimeEnv: RuntimeEnv,
  input: DoctorAlertAppointmentInput & {
    eventType: DoctorNotificationEvent;
    scheduledFor?: string;
    sendPushFn?: PushDispatcherFn;
  },
): Promise<DispatchDoctorAlertResult> {
  const doctor = await resolveDoctorContact(admin, input.doctorId);
  if (!doctor) {
    return {
      appointmentId: input.appointmentId,
      eventType: input.eventType,
      emailStatus: 'suppressed',
      fcmStatus: 'failed',
      fallbackActivated: false,
      duplicateSkipped: false,
    };
  }

  const [emailAlreadySent, fcmAlreadySent] = await Promise.all([
    hasChannelDeliveryAlreadySucceeded(admin, {
      appointmentId: input.appointmentId,
      eventType: input.eventType,
      channel: 'email',
    }),
    hasChannelDeliveryAlreadySucceeded(admin, {
      appointmentId: input.appointmentId,
      eventType: input.eventType,
      channel: 'fcm',
    }),
  ]);

  if (emailAlreadySent && fcmAlreadySent) {
    return {
      appointmentId: input.appointmentId,
      eventType: input.eventType,
      emailStatus: 'sent',
      fcmStatus: 'sent',
      fallbackActivated: false,
      duplicateSkipped: true,
    };
  }

  const patientName = await resolvePatientSafeName(
    admin,
    input.patientId,
    doctor.localization.locale,
  );
  const formattedTime = formatDoctorAppointmentTime(input.startTime, doctor.localization);
  const deepLink = buildDoctorAppointmentDeepLink(input.appointmentId);
  const portalPath = buildDoctorAppointmentPortalPath(input.appointmentId);
  const portalCopy = buildDoctorPortalCopy({
    eventType: input.eventType,
    patientName,
    formattedTime,
    locale: doctor.localization.locale,
    reinforced: input.reinforced,
  });

  // 1. Insert internal portal notification (idempotent; preserves in-app bell without duplication)
  const portalDedupeKey = resolvePortalDedupeKey(input.appointmentId, input.eventType);
  const portalType = resolvePortalNotificationType(input.eventType);
  let portalInserted = false;
  try {
    const { data: portalRows } = await (admin as any)
      .from('portal_notifications')
      .upsert(
        {
          user_id: doctor.userId,
          audience: 'doctor',
          category: 'appointment',
          type: portalType,
          title: portalCopy.title,
          body: portalCopy.body,
          action_url: portalPath,
          action_label: doctor.localization.locale === 'pt' ? 'Abrir turno' : 'Abrir turno',
          priority: portalCopy.priority,
          dedupe_key: portalDedupeKey,
          context_data: {
            appointmentId: input.appointmentId,
            appointment_id: input.appointmentId,
            doctorId: doctor.doctorId,
            startTime: input.startTime,
            notification_event: input.eventType,
            event_type: portalType,
            deep_link: portalPath,
            reinforced: Boolean(input.reinforced),
          },
        },
        { onConflict: 'user_id,dedupe_key', ignoreDuplicates: true },
      )
      .select('id');
    portalInserted = Array.isArray(portalRows) && portalRows.length > 0;
  } catch (err) {
    logger.warn('[doctor-external-notifications] portal_notifications upsert failed (non-blocking)', {
      eventType: input.eventType,
      error: err instanceof Error ? err.message : 'portal_error',
    });
  }

  // 2. FCM push channel (in parallel with email; never duplicates if already sent)
  let fcmStatus: NotificationDeliveryStatus = fcmAlreadySent ? 'sent' : 'no_token';
  let fcmErrorCode: string | null = null;
  if (!fcmAlreadySent) {
    if (!doctor.fcmToken) {
      fcmStatus = 'no_token';
      fcmErrorCode = 'NO_FCM_TOKEN';
    } else if (input.sendPushFn) {
      const pushResult = await input.sendPushFn({
        userId: doctor.userId,
        title: portalCopy.title,
        body: portalCopy.body,
        data: {
          event_type: portalType,
          delivery_event_type: input.eventType,
          entity_id: input.appointmentId,
          appointment_id: input.appointmentId,
          recipient_audience: 'doctor',
        },
      });
      fcmStatus = pushResult.status;
      fcmErrorCode = pushResult.errorCode ?? null;
    } else if (portalInserted && (input.eventType === 't0_confirmed')) {
      // trg_portal_notification_fcm_push dispatches FCM on portal_notifications INSERT for T0.
      fcmStatus = 'queued';
    } else {
      const pushResult = await defaultSendPushViaEdgeFunction(runtimeEnv, {
        userId: doctor.userId,
        title: portalCopy.title,
        body: portalCopy.body,
        data: {
          event_type: portalType,
          delivery_event_type: input.eventType,
          entity_id: input.appointmentId,
          appointment_id: input.appointmentId,
          recipient_audience: 'doctor',
        },
      });
      fcmStatus = pushResult.status;
      fcmErrorCode = pushResult.errorCode ?? null;
    }

    await recordAppointmentNotificationDelivery(admin, {
      appointmentId: input.appointmentId,
      doctorId: doctor.doctorId,
      doctorUserId: doctor.userId,
      eventType: input.eventType,
      channel: 'fcm',
      status: fcmStatus,
      provider: 'fcm',
      providerErrorCode: fcmErrorCode,
    });
  }

  // 3. Email channel (always runs in parallel; marked as fallback_activated when FCM is no_token or failed)
  const fcmUnavailable = fcmStatus === 'no_token' || fcmStatus === 'failed';
  let emailStatus: NotificationDeliveryStatus = emailAlreadySent ? 'sent' : 'suppressed';
  let fallbackActivated = false;

  if (!emailAlreadySent) {
    if (!doctor.email) {
      emailStatus = 'suppressed';
      await recordAppointmentNotificationDelivery(admin, {
        appointmentId: input.appointmentId,
        doctorId: doctor.doctorId,
        doctorUserId: doctor.userId,
        eventType: input.eventType,
        channel: 'email',
        status: 'suppressed',
        provider: 'email',
        providerErrorCode: 'DOCTOR_EMAIL_MISSING',
        fallbackActivated: false,
        fallbackForChannel: fcmUnavailable ? 'fcm' : null,
      });
    } else {
      const emailDedupeKey = resolveEmailDedupeKey(input.appointmentId, input.eventType);
      const emailJobType = resolveEmailJobType(input.eventType);
      const enqueueResult = await enqueueEmailJobWithPreMigrationFallback(admin, {
        job_type: emailJobType,
        recipient_email: doctor.email,
        recipient_name: doctor.firstName,
        user_id: doctor.userId,
        appointment_id: input.appointmentId,
        dedupe_key: emailDedupeKey,
        scheduled_for: input.scheduledFor ?? new Date().toISOString(),
        template_data: {
          appointment_id: input.appointmentId,
          appointment_start_time: input.startTime,
          appointment_time: formattedTime,
          doctor_timezone: doctor.localization.timeZone,
          country: doctor.localization.country,
          locale: doctor.localization.locale,
          patient_name: patientName,
          action_url: deepLink,
          notification_event: input.eventType,
          reinforced: Boolean(input.reinforced),
          fallback_for_fcm: fcmUnavailable,
        },
      });

      if (enqueueResult.errorCode) {
        emailStatus = 'failed';
      } else {
        fallbackActivated = fcmUnavailable;
        emailStatus = fallbackActivated ? 'fallback_activated' : 'queued';
      }

      await recordAppointmentNotificationDelivery(admin, {
        appointmentId: input.appointmentId,
        doctorId: doctor.doctorId,
        doctorUserId: doctor.userId,
        eventType: input.eventType,
        channel: 'email',
        status: emailStatus,
        provider: 'brevo',
        providerErrorCode: enqueueResult.errorCode,
        fallbackActivated,
        fallbackForChannel: fallbackActivated ? 'fcm' : null,
      });
    }
  } else if (fcmUnavailable) {
    fallbackActivated = true;
    await recordAppointmentNotificationDelivery(admin, {
      appointmentId: input.appointmentId,
      doctorId: doctor.doctorId,
      doctorUserId: doctor.userId,
      eventType: input.eventType,
      channel: 'email',
      status: 'sent',
      provider: 'brevo',
      fallbackActivated: true,
      fallbackForChannel: 'fcm',
    });
  }

  return {
    appointmentId: input.appointmentId,
    eventType: input.eventType,
    emailStatus,
    fcmStatus,
    fallbackActivated,
    duplicateSkipped: false,
  };
}

/**
 * T-room alert: notifies the doctor ONCE per appointment when the patient enters
 * the waiting room and the doctor has not joined the call yet.
 */
export async function notifyDoctorPatientInWaitingRoom(
  admin: AdminClient,
  runtimeEnv: RuntimeEnv,
  input: {
    appointmentId: string;
    doctorId: string;
    patientId?: string | null;
    startTime: string;
    callStatus?: string | null;
    doctorAlreadyInRoom?: boolean;
    sendPushFn?: PushDispatcherFn;
  },
): Promise<{ triggered: boolean; reason: string; result?: DispatchDoctorAlertResult }> {
  const normalizedCallStatus = (input.callStatus ?? '').trim().toLowerCase();
  if (input.doctorAlreadyInRoom || normalizedCallStatus === 'connected') {
    return { triggered: false, reason: 'doctor_already_in_room' };
  }

  // Also check active telemedicine_sessions if available (graceful degradation).
  try {
    const { data: session } = await (admin as any)
      .from('telemedicine_sessions')
      .select('status')
      .eq('appointment_id', input.appointmentId)
      .maybeSingle();

    if (typeof session?.status === 'string' && session.status.toLowerCase() === 'in_progress') {
      return { triggered: false, reason: 'doctor_already_in_room' };
    }
  } catch {
    // Non-blocking: fall back to call status check.
  }

  const alreadyDeliveredEmail = await hasChannelDeliveryAlreadySucceeded(admin, {
    appointmentId: input.appointmentId,
    eventType: 't_room_patient_waiting',
    channel: 'email',
  });
  const alreadyDeliveredFcm = await hasChannelDeliveryAlreadySucceeded(admin, {
    appointmentId: input.appointmentId,
    eventType: 't_room_patient_waiting',
    channel: 'fcm',
  });
  if (alreadyDeliveredEmail || alreadyDeliveredFcm) {
    return { triggered: false, reason: 'already_notified_once' };
  }

  const result = await dispatchDoctorExternalAppointmentAlert(admin, runtimeEnv, {
    appointmentId: input.appointmentId,
    doctorId: input.doctorId,
    patientId: input.patientId,
    startTime: input.startTime,
    eventType: 't_room_patient_waiting',
    sendPushFn: input.sendPushFn,
  });

  return {
    triggered: !result.duplicateSkipped,
    reason: result.duplicateSkipped ? 'already_notified_once' : 'dispatched',
    result,
  };
}

/**
 * Integration hook for #1430 (`shouldRealertDoctor` at T+5 when liveState is `esperando_medico`).
 * Does not duplicate #1430's classifier; consumes its boolean decision idempotently.
 */
export async function evaluateAndTriggerDoctorAttendanceRealert(
  admin: AdminClient,
  runtimeEnv: RuntimeEnv,
  hook: AttendanceRealertHookInput & { sendPushFn?: PushDispatcherFn },
): Promise<{ triggered: boolean; reason: string; result?: DispatchDoctorAlertResult }> {
  if (!hook.shouldRealertDoctor || hook.liveState !== 'esperando_medico') {
    return { triggered: false, reason: 'hook_condition_not_met' };
  }

  const result = await dispatchDoctorExternalAppointmentAlert(admin, runtimeEnv, {
    appointmentId: hook.appointmentId,
    doctorId: hook.doctorId,
    patientId: hook.patientId,
    startTime: hook.startTime,
    eventType: 't_plus_5_realert',
    sendPushFn: hook.sendPushFn,
  });

  return {
    triggered: !result.duplicateSkipped,
    reason: result.duplicateSkipped ? 'already_realerted_once' : 'dispatched',
    result,
  };
}

/**
 * Minimal idempotent scheduler for doctor T-pre reminders (2h and 15m before start_time).
 * Designed to be called from the existing minute cron (`/api/admin/process-email-jobs`)
 * when `DOCTOR_EXTERNAL_ALERTS_ENABLED=true`.
 */
export async function enqueueDueDoctorAppointmentReminders(
  admin: AdminClient,
  runtimeEnv: RuntimeEnv,
  options?: {
    now?: Date;
    limit?: number;
    sendPushFn?: PushDispatcherFn;
  },
): Promise<{ scanned: number; dispatched: number }> {
  const now = options?.now ?? new Date();
  const limit = Math.min(Math.max(options?.limit ?? 50, 1), 100);
  const windowEnd = new Date(now.getTime() + PRE_APPOINTMENT_2H_MS + 5 * MINUTE_MS);

  const { data: appointments, error } = await (admin as any)
    .from('appointments')
    .select('id, doctor_id, patient_id, start_time, status, created_at, updated_at')
    .eq('status', 'confirmed')
    .gt('start_time', now.toISOString())
    .lte('start_time', windowEnd.toISOString())
    .order('start_time', { ascending: true })
    .limit(limit);

  if (error || !Array.isArray(appointments)) {
    return { scanned: 0, dispatched: 0 };
  }

  let dispatched = 0;
  for (const appt of appointments as Array<{
    id: string;
    doctor_id?: string | null;
    patient_id?: string | null;
    start_time?: string | null;
    created_at?: string | null;
    updated_at?: string | null;
  }>) {
    if (!appt.id || !appt.doctor_id || !appt.start_time) continue;
    const confirmedAt = appt.updated_at ?? appt.created_at ?? now.toISOString();
    const dueEvents = computeDuePreAppointmentEvents({
      confirmedAt,
      startTime: appt.start_time,
      now,
    });

    for (const eventType of dueEvents) {
      const outcome = await dispatchDoctorExternalAppointmentAlert(admin, runtimeEnv, {
        appointmentId: appt.id,
        doctorId: appt.doctor_id,
        patientId: appt.patient_id ?? null,
        startTime: appt.start_time,
        eventType,
        sendPushFn: options?.sendPushFn,
      });
      if (!outcome.duplicateSkipped) {
        dispatched += 1;
      }
    }
  }

  return { scanned: appointments.length, dispatched };
}
