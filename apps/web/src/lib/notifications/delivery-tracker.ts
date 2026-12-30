/* eslint-disable @typescript-eslint/no-explicit-any */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@autamedica/types';
import { logger } from '@autamedica/shared';

export type DoctorNotificationEvent =
  | 't0_confirmed'
  | 't_pre_2h'
  | 't_pre_15m'
  | 't_room_patient_waiting'
  | 't_plus_5_realert'
  | 'paused_doctor_upcoming_paid';

export type NotificationDeliveryChannel = 'email' | 'fcm' | 'portal';

export type NotificationDeliveryStatus =
  | 'queued'
  | 'sent'
  | 'delivered'
  | 'failed'
  | 'no_token'
  | 'fallback_activated'
  | 'expired'
  | 'suppressed';

export interface AppointmentNotificationDeliveryRecord {
  appointmentId: string;
  doctorId?: string | null;
  doctorUserId?: string | null;
  eventType: DoctorNotificationEvent;
  channel: NotificationDeliveryChannel;
  status: NotificationDeliveryStatus;
  provider?: string | null;
  providerMessageId?: string | null;
  providerErrorCode?: string | null;
  fallbackActivated?: boolean;
  fallbackForChannel?: 'email' | 'fcm' | null;
  attempts?: number;
  deliveredAt?: string | null;
}

type AdminClient = SupabaseClient<Database>;

export function buildDeliveryDedupeKey(
  appointmentId: string,
  eventType: DoctorNotificationEvent,
  channel: NotificationDeliveryChannel,
): string {
  return `${appointmentId}:${eventType}:${channel}`;
}

export function resolveDoctorNotificationEventFromJob(
  jobType: string,
  templateData?: Record<string, unknown> | null,
): DoctorNotificationEvent | null {
  const explicit =
    typeof templateData?.notification_event === 'string'
      ? templateData.notification_event.trim().toLowerCase()
      : '';

  if (
    explicit === 't0_confirmed' ||
    explicit === 't_pre_2h' ||
    explicit === 't_pre_15m' ||
    explicit === 't_room_patient_waiting' ||
    explicit === 't_plus_5_realert' ||
    explicit === 'paused_doctor_upcoming_paid'
  ) {
    return explicit;
  }

  switch (jobType) {
    case 'doctor_new_appointment':
      return 't0_confirmed';
    case 'doctor_appointment_reminder_2h':
      return 't_pre_2h';
    case 'doctor_appointment_reminder_15m':
      return 't_pre_15m';
    case 'doctor_patient_waiting_room':
      return 't_room_patient_waiting';
    default:
      return null;
  }
}

export function isMissingDeliveryTableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { code?: string; message?: string };
  const code = String(err.code ?? '');
  const message = String(err.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    message.includes('appointment_notification_deliveries') &&
      (message.includes('does not exist') || message.includes('could not find'))
  );
}

function sanitizeErrorCode(value: string | null | undefined): string | null {
  if (!value) return null;
  const cleaned = value
    .replace(/re_[A-Za-z0-9_-]{8,}/g, '[REDACTED]')
    .replace(/xkeysib-[A-Za-z0-9_-]{8,}/g, '[REDACTED]')
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [REDACTED]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]')
    .trim();
  return cleaned ? cleaned.slice(0, 120) : null;
}

/**
 * Persists non-PII per-channel delivery telemetry for doctor appointment alerts.
 * Degrades safely if the additive table is not migrated yet.
 */
export async function recordAppointmentNotificationDelivery(
  admin: AdminClient,
  record: AppointmentNotificationDeliveryRecord,
): Promise<{ persisted: boolean; degraded: boolean }> {
  const nowIso = new Date().toISOString();
  const dedupeKey = buildDeliveryDedupeKey(
    record.appointmentId,
    record.eventType,
    record.channel,
  );

  try {
    const payload: Record<string, unknown> = {
      appointment_id: record.appointmentId,
      event_type: record.eventType,
      channel: record.channel,
      dedupe_key: dedupeKey,
      status: record.status,
      provider: record.provider ?? null,
      provider_message_id: record.providerMessageId ?? null,
      provider_error_code: sanitizeErrorCode(record.providerErrorCode),
      fallback_activated: Boolean(record.fallbackActivated),
      fallback_for_channel: record.fallbackForChannel ?? null,
      attempts: record.attempts ?? 1,
      last_attempt_at: nowIso,
      delivered_at: record.deliveredAt ?? (record.status === 'delivered' ? nowIso : null),
      updated_at: nowIso,
    };

    if (record.doctorId) payload.doctor_id = record.doctorId;
    if (record.doctorUserId) payload.doctor_user_id = record.doctorUserId;

    const { error } = await (admin as any)
      .schema('growth_os')
      .from('appointment_notification_deliveries')
      .upsert(payload, { onConflict: 'dedupe_key' });

    if (error) {
      if (isMissingDeliveryTableError(error)) {
        return { persisted: false, degraded: true };
      }
      logger.warn('[delivery-tracker] delivery record upsert failed (non-blocking)', {
        eventType: record.eventType,
        channel: record.channel,
        status: record.status,
        code: (error as { code?: string }).code ?? 'DB_ERROR',
      });
      return { persisted: false, degraded: true };
    }

    return { persisted: true, degraded: false };
  } catch (err) {
    if (!isMissingDeliveryTableError(err)) {
      logger.warn('[delivery-tracker] delivery record upsert threw (non-blocking)', {
        eventType: record.eventType,
        channel: record.channel,
        status: record.status,
      });
    }
    return { persisted: false, degraded: true };
  }
}

/**
 * Checks whether a `(appointment_id, event_type, channel)` delivery has already
 * succeeded (`sent` or `delivered`) so retries never duplicate notifications.
 */
export async function hasChannelDeliveryAlreadySucceeded(
  admin: AdminClient,
  input: {
    appointmentId: string;
    eventType: DoctorNotificationEvent;
    channel: NotificationDeliveryChannel;
  },
): Promise<boolean> {
  const dedupeKey = buildDeliveryDedupeKey(
    input.appointmentId,
    input.eventType,
    input.channel,
  );

  try {
    const { data, error } = await (admin as any)
      .schema('growth_os')
      .from('appointment_notification_deliveries')
      .select('status')
      .eq('dedupe_key', dedupeKey)
      .maybeSingle();

    if (error || !data) return false;
    return data.status === 'sent' || data.status === 'delivered';
  } catch {
    return false;
  }
}
