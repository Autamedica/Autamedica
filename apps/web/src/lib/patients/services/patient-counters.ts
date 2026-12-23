/**
 * Auditable Patient Portal Counters — Single Source of Truth.
 *
 * Every counter displayed in the patient dashboard, agenda, profile, notifications,
 * and document modules MUST derive from these pure functions so that badge counts
 * match the exact items shown when the patient navigates to the target module.
 *
 * Definitions:
 * - `live`: appointments currently `in_progress`.
 * - `upcoming`: appointments in `payment_pending`, `scheduled`, or `confirmed` that
 *   are NOT past-due (end_time + 2h grace >= now). Excludes cancelled, completed,
 *   no_show, and expired/past-due items.
 * - `pendingPayment`: subset of `upcoming` with `status === 'payment_pending'`.
 * - `completed`: appointments with `status === 'completed'`.
 * - `cancelled`: appointments with `status === 'cancelled'`.
 * - `missedOrExpired`: appointments with `status === 'no_show'` OR past-due
 *   (`payment_pending`/`scheduled`/`confirmed` whose end_time + 2h grace < now).
 * - `active`: `live + upcoming` (all actionable appointments).
 * - `total`: total visible rows in the agenda list.
 */

import type { AppointmentWithDoctor } from '@/lib/patients/types/appointment';

export const APPOINTMENT_PAST_DUE_GRACE_MS = 2 * 60 * 60 * 1000;

export type AppointmentFilterBucket =
  | 'all'
  | 'upcoming'
  | 'live'
  | 'completed'
  | 'cancelled'
  | 'missed';

export type EffectiveAppointmentStatus =
  | 'payment_pending'
  | 'scheduled'
  | 'confirmed'
  | 'in_progress'
  | 'completed'
  | 'cancelled'
  | 'no_show'
  | 'expired';

export interface AppointmentCounters {
  total: number;
  live: number;
  upcoming: number;
  pendingPayment: number;
  active: number;
  completed: number;
  cancelled: number;
  missed: number;
}

export function isAppointmentPastDue(
  appointment: Pick<AppointmentWithDoctor, 'status' | 'start_time' | 'end_time' | 'duration_minutes'>,
  nowMs: number = Date.now(),
): boolean {
  const { status, start_time, end_time, duration_minutes } = appointment;
  if (status !== 'scheduled' && status !== 'confirmed' && status !== 'payment_pending') {
    return false;
  }
  if (!start_time) return false;

  const startMs = Date.parse(start_time);
  if (!Number.isFinite(startMs)) return false;

  const parsedEnd = end_time ? Date.parse(end_time) : Number.NaN;
  const endMs = Number.isFinite(parsedEnd)
    ? parsedEnd
    : startMs + (duration_minutes ?? 30) * 60 * 1000;

  return nowMs > endMs + APPOINTMENT_PAST_DUE_GRACE_MS;
}

export function getEffectiveAppointmentStatus(
  appointment: Pick<AppointmentWithDoctor, 'status' | 'start_time' | 'end_time' | 'duration_minutes'>,
  nowMs: number = Date.now(),
): EffectiveAppointmentStatus {
  if (isAppointmentPastDue(appointment, nowMs)) {
    return 'expired';
  }
  return appointment.status ?? 'scheduled';
}

export function classifyAppointmentBucket(
  appointment: Pick<AppointmentWithDoctor, 'status' | 'start_time' | 'end_time' | 'duration_minutes'>,
  nowMs: number = Date.now(),
): Exclude<AppointmentFilterBucket, 'all'> {
  const effective = getEffectiveAppointmentStatus(appointment, nowMs);
  switch (effective) {
    case 'in_progress':
      return 'live';
    case 'payment_pending':
    case 'scheduled':
    case 'confirmed':
      return 'upcoming';
    case 'completed':
      return 'completed';
    case 'cancelled':
      return 'cancelled';
    case 'no_show':
    case 'expired':
      return 'missed';
  }
}

export function computeAppointmentCounters(
  appointments: ReadonlyArray<
    Pick<AppointmentWithDoctor, 'status' | 'start_time' | 'end_time' | 'duration_minutes'>
  >,
  nowMs: number = Date.now(),
): AppointmentCounters {
  let live = 0;
  let upcoming = 0;
  let pendingPayment = 0;
  let completed = 0;
  let cancelled = 0;
  let missed = 0;

  for (const apt of appointments) {
    const bucket = classifyAppointmentBucket(apt, nowMs);
    if (bucket === 'live') {
      live += 1;
    } else if (bucket === 'upcoming') {
      upcoming += 1;
      if (apt.status === 'payment_pending') {
        pendingPayment += 1;
      }
    } else if (bucket === 'completed') {
      completed += 1;
    } else if (bucket === 'cancelled') {
      cancelled += 1;
    } else {
      missed += 1;
    }
  }

  return {
    total: appointments.length,
    live,
    upcoming,
    pendingPayment,
    active: live + upcoming,
    completed,
    cancelled,
    missed,
  };
}

export function filterAppointmentsByBucket<
  T extends Pick<AppointmentWithDoctor, 'status' | 'start_time' | 'end_time' | 'duration_minutes'>,
>(
  appointments: readonly T[],
  bucket: AppointmentFilterBucket,
  nowMs: number = Date.now(),
): T[] {
  if (bucket === 'all') return [...appointments];
  return appointments.filter((apt) => classifyAppointmentBucket(apt, nowMs) === bucket);
}

/**
 * Selects the next actionable appointment:
 * 1. Earliest `in_progress` appointment.
 * 2. Earliest non-past-due `confirmed` / `scheduled` / `payment_pending` appointment.
 */
export function selectNextUpcomingAppointment<
  T extends Pick<AppointmentWithDoctor, 'status' | 'start_time' | 'end_time' | 'duration_minutes'>,
>(
  appointments: readonly T[],
  nowMs: number = Date.now(),
): T | null {
  const byStartAsc = (left: T, right: T) =>
    Date.parse(left.start_time ?? '') - Date.parse(right.start_time ?? '');

  const live = appointments
    .filter((apt) => apt.status === 'in_progress')
    .sort(byStartAsc)[0];
  if (live) return live;

  const upcoming = appointments
    .filter((apt) => classifyAppointmentBucket(apt, nowMs) === 'upcoming')
    .filter((apt) => {
      const startMs = Date.parse(apt.start_time ?? '');
      return Number.isFinite(startMs);
    })
    .sort(byStartAsc)[0];

  return upcoming ?? null;
}

/**
 * Reconciles unread notification count against the fetched notification feed.
 */
export function countUnreadNotifications(
  notifications: ReadonlyArray<{ read_at?: string | null }>,
): number {
  return notifications.filter((item) => !item.read_at).length;
}

/**
 * Counts telemedicine-eligible appointments using the exact same bucketing rules
 * so Home telemedicine badges match `/patients/appointments?type=telemedicine` 1:1.
 */
export function computeTelemedicineAppointmentCounters(
  appointments: ReadonlyArray<
    Pick<
      AppointmentWithDoctor,
      'type' | 'meeting_url' | 'status' | 'start_time' | 'end_time' | 'duration_minutes'
    >
  >,
  nowMs: number = Date.now(),
): AppointmentCounters {
  const telemedicine = appointments.filter(
    (apt) => apt.type === 'telemedicine' || Boolean(apt.meeting_url),
  );
  return computeAppointmentCounters(telemedicine, nowMs);
}

/**
 * Counts unread doctor replies in the patient chat.
 * Any doctor message newer than both the patient's last-opened timestamp and the
 * latest patient reply counts as unread; clears to 0 immediately upon reading.
 */
export function countUnreadDoctorMessages(
  messages: ReadonlyArray<{ role: string; createdAt?: string | null }>,
  lastReadAtMs?: number | null,
): number {
  let effectiveReadMs =
    typeof lastReadAtMs === 'number' && Number.isFinite(lastReadAtMs) && lastReadAtMs > 0
      ? lastReadAtMs
      : 0;

  for (const msg of messages) {
    if (msg.role === 'patient' && msg.createdAt) {
      const parsed = Date.parse(msg.createdAt);
      if (Number.isFinite(parsed) && parsed > effectiveReadMs) {
        effectiveReadMs = parsed;
      }
    }
  }

  let unread = 0;
  for (const msg of messages) {
    if (msg.role !== 'doctor') continue;
    if (!msg.createdAt) {
      if (effectiveReadMs === 0) unread += 1;
      continue;
    }
    const msgMs = Date.parse(msg.createdAt);
    if (!Number.isFinite(msgMs)) {
      if (effectiveReadMs === 0) unread += 1;
      continue;
    }
    if (msgMs > effectiveReadMs) {
      unread += 1;
    }
  }
  return unread;
}

/**
 * Counts patient document totals across reports, certificates, and archived documents.
 */
export function computeDocumentsCounters(input: {
  reportsCount: number;
  certificatesCount: number;
  archivedCount: number;
}): {
  reports: number;
  certificates: number;
  archived: number;
  total: number;
} {
  const reports = Math.max(0, input.reportsCount);
  const certificates = Math.max(0, input.certificatesCount);
  const archived = Math.max(0, input.archivedCount);
  return {
    reports,
    certificates,
    archived,
    total: reports + certificates + archived,
  };
}

/**
 * Counts medical-history module tabs so hero badges always match tab counts.
 */
export function computeMedicalHistoryTabCounters(input: {
  prescriptionsCount: number;
  certificatesCount: number;
  ordersCount: number;
}): {
  prescriptions: number;
  certificates: number;
  orders: number;
  total: number;
} {
  const prescriptions = Math.max(0, input.prescriptionsCount);
  const certificates = Math.max(0, input.certificatesCount);
  const orders = Math.max(0, input.ordersCount);
  return {
    prescriptions,
    certificates,
    orders,
    total: prescriptions + certificates + orders,
  };
}
