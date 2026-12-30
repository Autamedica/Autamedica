export type EmailJobExpirationReason =
  | 'expired_past_appointment'
  | 'expired_stale_job_age'
  | `expired_appointment_terminal_status:${string}`;

export interface EmailJobExpirationInput {
  job: {
    job_type: string;
    appointment_id?: string | null;
    created_at?: string | null;
    scheduled_for?: string | null;
    template_data?: Record<string, unknown> | null;
  };
  appointment?: {
    id: string;
    status?: string | null;
    start_time?: string | null;
    end_time?: string | null;
  } | null;
  now?: Date;
}

export interface EmailJobExpirationDecision {
  expired: boolean;
  reason: EmailJobExpirationReason | null;
}

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

/**
 * Documented stale-job expiration policy (Ref #1429).
 * Prevents historical/backlog jobs from triggering mass sends when email
 * processing is activated or resumed after downtime.
 */
export const EMAIL_JOB_MAX_AGE_MS: Record<string, number> = {
  doctor_new_appointment: 24 * HOUR_MS,
  doctor_appointment_reminder_2h: 2 * HOUR_MS,
  doctor_appointment_reminder_15m: 30 * MINUTE_MS,
  doctor_patient_waiting_room: 60 * MINUTE_MS,
  appointment_reminder: 24 * HOUR_MS,
  doctor_agenda_reconfirm_warning: 72 * HOUR_MS,
};

const APPOINTMENT_BOUND_JOB_TYPES = new Set([
  'doctor_new_appointment',
  'doctor_appointment_reminder_2h',
  'doctor_appointment_reminder_15m',
  'doctor_patient_waiting_room',
  'appointment_reminder',
]);

const TERMINAL_APPOINTMENT_STATUSES = new Set([
  'cancelled',
  'canceled',
  'completed',
  'no_show',
]);

function parseIsoMs(value: unknown): number | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

function resolveEffectiveJobKind(job: EmailJobExpirationInput['job']): string {
  const notificationEvent =
    typeof job.template_data?.notification_event === 'string'
      ? job.template_data.notification_event.trim().toLowerCase()
      : '';

  if (job.job_type === 'doctor_new_appointment' && notificationEvent) {
    if (notificationEvent === 't_pre_2h') return 'doctor_appointment_reminder_2h';
    if (notificationEvent === 't_pre_15m') return 'doctor_appointment_reminder_15m';
    if (notificationEvent === 't_room_patient_waiting' || notificationEvent === 't_plus_5_realert') {
      return 'doctor_patient_waiting_room';
    }
    if (notificationEvent === 'agenda_reconfirm_day11') {
      return 'doctor_agenda_reconfirm_warning';
    }
  }

  return job.job_type;
}

/**
 * Evaluates whether a pending email job is expired and must be marked with a
 * terminal auditable status (`cancelled` + structured `last_error`) instead of
 * being sent to a provider.
 */
export function evaluateEmailJobExpiration(
  input: EmailJobExpirationInput,
): EmailJobExpirationDecision {
  const nowMs = (input.now ?? new Date()).getTime();
  const effectiveKind = resolveEffectiveJobKind(input.job);

  if (APPOINTMENT_BOUND_JOB_TYPES.has(effectiveKind)) {
    const status = (input.appointment?.status ?? '').trim().toLowerCase();
    if (status && TERMINAL_APPOINTMENT_STATUSES.has(status)) {
      return {
        expired: true,
        reason: `expired_appointment_terminal_status:${status}`,
      };
    }

    const startMs =
      parseIsoMs(input.appointment?.start_time) ??
      parseIsoMs(input.job.template_data?.appointment_start_time) ??
      parseIsoMs(input.job.template_data?.start_time);
    const endMs = parseIsoMs(input.appointment?.end_time);

    if (effectiveKind === 'doctor_patient_waiting_room') {
      const cutoffMs = endMs ?? (startMs !== null ? startMs + 60 * MINUTE_MS : null);
      if (cutoffMs !== null && nowMs >= cutoffMs) {
        return { expired: true, reason: 'expired_past_appointment' };
      }
    } else if (effectiveKind === 'doctor_appointment_reminder_15m') {
      if (startMs !== null && nowMs >= startMs + 15 * MINUTE_MS) {
        return { expired: true, reason: 'expired_past_appointment' };
      }
    } else if (
      effectiveKind === 'doctor_appointment_reminder_2h' ||
      effectiveKind === 'appointment_reminder'
    ) {
      if (startMs !== null && nowMs >= startMs) {
        return { expired: true, reason: 'expired_past_appointment' };
      }
    } else if (effectiveKind === 'doctor_new_appointment') {
      const cutoffMs = endMs ?? (startMs !== null ? startMs + 30 * MINUTE_MS : null);
      if (cutoffMs !== null && nowMs >= cutoffMs) {
        return { expired: true, reason: 'expired_past_appointment' };
      }
    }
  }

  const maxAgeMs = EMAIL_JOB_MAX_AGE_MS[effectiveKind];
  if (typeof maxAgeMs === 'number') {
    const referenceMs =
      parseIsoMs(input.job.scheduled_for) ?? parseIsoMs(input.job.created_at);
    if (referenceMs !== null && nowMs - referenceMs > maxAgeMs) {
      return { expired: true, reason: 'expired_stale_job_age' };
    }
  }

  return { expired: false, reason: null };
}
