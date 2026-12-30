/**
 * Canonical 14-day doctor agenda recent-presence policy (Ref #1429).
 *
 * - Scheduled booking agenda requires clinician activity within 14 days
 *   (`GREATEST(doctor_presence.last_seen_at, doctor_presence.agenda_reconfirmed_at,
 *    doctor_duty_status.last_heartbeat_at, max(doctor_availability.updated_at))`).
 * - Day 11..14 triggers an idempotent 72-hour pre-pause reconfirmation warning
 *   (gated in production).
 * - Day >= 14 pauses NEW bookings only: never deletes availability/profile,
 *   never cancels already-confirmed/paid appointments, keeps public SEO profile 200.
 * - Live on-duty dispatch presence remains strictly separate at <= 120 seconds.
 */

export const AGENDA_RECENT_PRESENCE_DAYS = 14;
export const AGENDA_RECONFIRM_WARNING_DAYS = 11;
export const DISPATCH_LIVE_PRESENCE_SECONDS = 120;

const DAY_MS = 24 * 60 * 60 * 1000;
const FUTURE_CLOCK_SKEW_MS = 5 * 60 * 1000;

export interface DoctorAgendaActivitySignals {
  presenceLastSeenAt?: string | null;
  agendaReconfirmedAt?: string | null;
  dutyLastHeartbeatAt?: string | null;
  availabilityUpdatedAt?: string | null;
}

export interface DoctorAgendaPresenceEvaluation {
  lastActivityAt: string | null;
  hasRecentPresence: boolean;
  agendaPaused: boolean;
  needsReconfirmWarning: boolean;
  daysSinceActivity: number | null;
  pausesAt: string | null;
  policyWindowDays: number;
  warningThresholdDays: number;
}

export interface PublicProfileBookingState {
  showActiveBookingCta: boolean;
  showPausedAgendaNotice: boolean;
  agendaPaused: boolean;
}

function parseTimestampMs(raw: string | null | undefined): number | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : null;
}

export function resolveLatestDoctorActivityIso(
  signals: DoctorAgendaActivitySignals,
  now: Date = new Date(),
): string | null {
  const maxAllowedMs = now.getTime() + FUTURE_CLOCK_SKEW_MS;
  const candidates = [
    signals.presenceLastSeenAt,
    signals.agendaReconfirmedAt,
    signals.dutyLastHeartbeatAt,
    signals.availabilityUpdatedAt,
  ];

  let latestMs = Number.NEGATIVE_INFINITY;
  for (const candidate of candidates) {
    const ms = parseTimestampMs(candidate);
    if (ms === null || ms > maxAllowedMs) continue;
    if (ms > latestMs) {
      latestMs = ms;
    }
  }

  return Number.isFinite(latestMs) ? new Date(latestMs).toISOString() : null;
}

export function evaluateDoctorAgendaPresence(
  signals: DoctorAgendaActivitySignals,
  now: Date = new Date(),
  options?: {
    windowDays?: number;
    warningDays?: number;
  },
): DoctorAgendaPresenceEvaluation {
  const windowDays = Math.max(1, options?.windowDays ?? AGENDA_RECENT_PRESENCE_DAYS);
  const warningDays = Math.min(
    windowDays,
    Math.max(1, options?.warningDays ?? AGENDA_RECONFIRM_WARNING_DAYS),
  );
  const nowMs = now.getTime();
  const lastActivityAt = resolveLatestDoctorActivityIso(signals, now);

  if (!lastActivityAt) {
    return {
      lastActivityAt: null,
      hasRecentPresence: false,
      agendaPaused: true,
      needsReconfirmWarning: false,
      daysSinceActivity: null,
      pausesAt: null,
      policyWindowDays: windowDays,
      warningThresholdDays: warningDays,
    };
  }

  const lastMs = Date.parse(lastActivityAt);
  const ageMs = Math.max(0, nowMs - lastMs);
  const windowMs = windowDays * DAY_MS;
  const warningMs = warningDays * DAY_MS;
  const hasRecentPresence = ageMs <= windowMs;
  const agendaPaused = !hasRecentPresence;
  const needsReconfirmWarning = hasRecentPresence && ageMs >= warningMs;
  const daysSinceActivity = Math.floor(ageMs / DAY_MS);
  const pausesAt = new Date(lastMs + windowMs).toISOString();

  return {
    lastActivityAt,
    hasRecentPresence,
    agendaPaused,
    needsReconfirmWarning,
    daysSinceActivity,
    pausesAt,
    policyWindowDays: windowDays,
    warningThresholdDays: warningDays,
  };
}

/**
 * Deterministic idempotency key for the Day-11 pre-pause warning, anchored to
 * the doctor's current inactivity cycle (`lastActivityAt` UTC date).
 */
export function buildReconfirmWarningCycleKey(
  doctorId: string,
  lastActivityAt: string,
): string {
  const cycleDate = lastActivityAt.slice(0, 10);
  return `doctor_agenda_reconfirm:${doctorId}:${cycleDate}`;
}

export interface DirectoryDoctorPresenceFields {
  lastSeenAt?: string | null;
  last_seen_at?: string | null;
  presenceLastSeenAt?: string | null;
  presence_last_seen_at?: string | null;
  hasRecentPresence?: boolean | null;
  has_recent_presence?: boolean | null;
  agendaPaused?: boolean | null;
  agenda_paused?: boolean | null;
}

/**
 * Filters directory entries using the exact same contract as Android #1500
 * (`filterDoctorsByRecentPresencePolicy`):
 * - Excludes doctors explicitly marked paused or stale when presence signals exist.
 * - Preserves backward compatibility if a legacy RPC omits presence fields entirely.
 */
export function filterDirectoryDoctorsByRecentPresencePolicy<
  T extends object,
>(doctors: readonly T[], now: Date = new Date()): T[] {
  const readPresence = (doc: T): DirectoryDoctorPresenceFields =>
    doc as unknown as DirectoryDoctorPresenceFields;

  const carriesPresenceSignals = doctors.some((raw) => {
    const doc = readPresence(raw);
    return (
      doc.hasRecentPresence !== undefined ||
      doc.has_recent_presence !== undefined ||
      doc.agendaPaused !== undefined ||
      doc.agenda_paused !== undefined ||
      Boolean(doc.lastSeenAt ?? doc.last_seen_at ?? doc.presenceLastSeenAt ?? doc.presence_last_seen_at)
    );
  });

  if (!carriesPresenceSignals) {
    return [...doctors];
  }

  return doctors.filter((raw) => {
    const doc = readPresence(raw);
    const paused = doc.agendaPaused ?? doc.agenda_paused ?? false;
    if (paused === true) return false;

    const explicitRecent = doc.hasRecentPresence ?? doc.has_recent_presence;
    if (typeof explicitRecent === 'boolean') return explicitRecent;

    const ts =
      doc.lastSeenAt ??
      doc.last_seen_at ??
      doc.presenceLastSeenAt ??
      doc.presence_last_seen_at ??
      null;
    if (!ts) return false;

    return evaluateDoctorAgendaPresence({ presenceLastSeenAt: ts }, now).hasRecentPresence;
  });
}

/**
 * Resolves booking CTA state on public SEO doctor profiles.
 * Public profile ALWAYS remains HTTP 200 with credentials/bio/SEO intact;
 * only the booking CTA is paused when the clinician's 14-day agenda presence expired.
 */
export function resolvePublicProfileBookingState(input: {
  acceptsConsultations: boolean;
  isFounderCurator?: boolean;
  presence?: Pick<DoctorAgendaPresenceEvaluation, 'agendaPaused'> | null;
}): PublicProfileBookingState {
  if (!input.acceptsConsultations || input.isFounderCurator) {
    return {
      showActiveBookingCta: false,
      showPausedAgendaNotice: false,
      agendaPaused: false,
    };
  }

  if (input.presence?.agendaPaused === true) {
    return {
      showActiveBookingCta: false,
      showPausedAgendaNotice: true,
      agendaPaused: true,
    };
  }

  return {
    showActiveBookingCta: true,
    showPausedAgendaNotice: false,
    agendaPaused: false,
  };
}
