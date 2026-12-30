/* eslint-disable @typescript-eslint/no-explicit-any */
import type { SupabaseClient } from '@supabase/supabase-js';
import { logger } from '@autamedica/shared';
import { isUndefinedColumnError } from '@/lib/admin/country-qa-governance';
import {
  evaluateDoctorAgendaPresence,
  type DoctorAgendaPresenceEvaluation,
} from '@/lib/doctors/lib/agenda-presence-policy';

interface PresenceRow {
  doctor_id: string;
  last_seen_at?: string | null;
  agenda_reconfirmed_at?: string | null;
}

interface DutyRow {
  doctor_id: string;
  last_heartbeat_at?: string | null;
}

interface AvailabilityTimestampRow {
  doctor_id: string;
  updated_at?: string | null;
  created_at?: string | null;
}

function maxIso(current: string | null | undefined, candidate: string | null | undefined): string | null {
  if (!candidate) return current ?? null;
  const candMs = Date.parse(candidate);
  if (!Number.isFinite(candMs)) return current ?? null;
  if (!current) return new Date(candMs).toISOString();
  const currMs = Date.parse(current);
  if (!Number.isFinite(currMs) || candMs > currMs) {
    return new Date(candMs).toISOString();
  }
  return current;
}

async function queryPresenceRows(
  supabase: SupabaseClient<any>,
  doctorIds: string[],
): Promise<{ rows: PresenceRow[]; error: unknown | null }> {
  const withReconfirm = await supabase
    .from('doctor_presence')
    .select('doctor_id, last_seen_at, agenda_reconfirmed_at')
    .in('doctor_id', doctorIds);

  if (!withReconfirm.error) {
    return { rows: (withReconfirm.data ?? []) as PresenceRow[], error: null };
  }

  if (isUndefinedColumnError(withReconfirm.error)) {
    const legacy = await supabase
      .from('doctor_presence')
      .select('doctor_id, last_seen_at')
      .in('doctor_id', doctorIds);
    return { rows: (legacy.data ?? []) as PresenceRow[], error: legacy.error ?? null };
  }

  return { rows: [], error: withReconfirm.error };
}

/**
 * Loads 14-day agenda activity signals for a batch of doctors from:
 * - `doctor_presence` (`last_seen_at`, `agenda_reconfirmed_at` if migrated)
 * - `doctor_duty_status` (`last_heartbeat_at`)
 * - `doctor_availability` (`max(updated_at)` for active rows)
 *
 * When `failClosed` is true (default), unexpected DB failures throw instead of
 * silently allowing bookings for unverified/stale agendas.
 */
export async function fetchDoctorsAgendaPresenceMap(
  supabase: SupabaseClient<any>,
  doctorIds: readonly string[],
  options?: {
    now?: Date;
    failClosed?: boolean;
    preloadedAvailabilityUpdatedAt?: Map<string, string | null>;
  },
): Promise<Map<string, DoctorAgendaPresenceEvaluation>> {
  const uniqueIds = Array.from(new Set(doctorIds.map((id) => id.trim()).filter(Boolean)));
  const result = new Map<string, DoctorAgendaPresenceEvaluation>();
  if (uniqueIds.length === 0) return result;

  const failClosed = options?.failClosed !== false;
  const now = options?.now ?? new Date();

  const [presenceRes, dutyRes, availabilityRes] = await Promise.all([
    queryPresenceRows(supabase, uniqueIds),
    supabase
      .from('doctor_duty_status')
      .select('doctor_id, last_heartbeat_at')
      .in('doctor_id', uniqueIds),
    options?.preloadedAvailabilityUpdatedAt
      ? Promise.resolve({ data: null, error: null })
      : supabase
          .from('doctor_availability')
          .select('doctor_id, updated_at, created_at')
          .in('doctor_id', uniqueIds)
          .eq('is_active', true),
  ]);

  if (presenceRes.error) {
    logger.error('[doctor-agenda-presence] doctor_presence lookup failed', {
      count: uniqueIds.length,
      code: (presenceRes.error as { code?: string }).code ?? 'DB_ERROR',
    });
    if (failClosed) throw presenceRes.error;
  }

  if (dutyRes.error) {
    logger.error('[doctor-agenda-presence] doctor_duty_status lookup failed', {
      count: uniqueIds.length,
      code: (dutyRes.error as { code?: string }).code ?? 'DB_ERROR',
    });
    if (failClosed) throw dutyRes.error;
  }

  if (availabilityRes.error) {
    logger.error('[doctor-agenda-presence] doctor_availability lookup failed', {
      count: uniqueIds.length,
      code: (availabilityRes.error as { code?: string }).code ?? 'DB_ERROR',
    });
    if (failClosed) throw availabilityRes.error;
  }

  const presenceByDoctor = new Map<string, PresenceRow>();
  for (const row of presenceRes.rows) {
    presenceByDoctor.set(row.doctor_id, row);
  }

  const dutyByDoctor = new Map<string, DutyRow>();
  for (const row of (dutyRes.data ?? []) as DutyRow[]) {
    dutyByDoctor.set(row.doctor_id, row);
  }

  const availUpdatedByDoctor = new Map<string, string | null>(
    options?.preloadedAvailabilityUpdatedAt ?? [],
  );
  if (!options?.preloadedAvailabilityUpdatedAt) {
    for (const row of (availabilityRes.data ?? []) as AvailabilityTimestampRow[]) {
      const ts = row.updated_at ?? row.created_at ?? null;
      availUpdatedByDoctor.set(row.doctor_id, maxIso(availUpdatedByDoctor.get(row.doctor_id), ts));
    }
  }

  for (const doctorId of uniqueIds) {
    const presence = presenceByDoctor.get(doctorId);
    const duty = dutyByDoctor.get(doctorId);
    const evaluation = evaluateDoctorAgendaPresence(
      {
        presenceLastSeenAt: presence?.last_seen_at ?? null,
        agendaReconfirmedAt: presence?.agenda_reconfirmed_at ?? null,
        dutyLastHeartbeatAt: duty?.last_heartbeat_at ?? null,
        availabilityUpdatedAt: availUpdatedByDoctor.get(doctorId) ?? null,
      },
      now,
    );
    result.set(doctorId, evaluation);
  }

  return result;
}

export async function getDoctorAgendaPresence(
  supabase: SupabaseClient<any>,
  doctorId: string,
  options?: { now?: Date; failClosed?: boolean },
): Promise<DoctorAgendaPresenceEvaluation> {
  const map = await fetchDoctorsAgendaPresenceMap(supabase, [doctorId], options);
  return (
    map.get(doctorId.trim()) ??
    evaluateDoctorAgendaPresence({}, options?.now ?? new Date())
  );
}

/**
 * Persists explicit 1-click agenda reconfirmation (`last_seen_at` + `agenda_reconfirmed_at`
 * when migrated) so a paused doctor's untouched availability immediately becomes bookable again.
 */
export async function recordExplicitDoctorAgendaReconfirmation(
  admin: SupabaseClient<any>,
  input: { doctorId: string; userId: string; now?: Date },
): Promise<{ reconfirmedAt: string; agendaReconfirmedColumnPersisted: boolean }> {
  const reconfirmedAt = (input.now ?? new Date()).toISOString();

  const withColumn = await admin
    .from('doctor_presence')
    .upsert(
      {
        doctor_id: input.doctorId,
        user_id: input.userId,
        last_seen_at: reconfirmedAt,
        agenda_reconfirmed_at: reconfirmedAt,
      },
      { onConflict: 'doctor_id' },
    );

  if (!withColumn.error) {
    return { reconfirmedAt, agendaReconfirmedColumnPersisted: true };
  }

  if (isUndefinedColumnError(withColumn.error)) {
    const legacy = await admin
      .from('doctor_presence')
      .upsert(
        {
          doctor_id: input.doctorId,
          user_id: input.userId,
          last_seen_at: reconfirmedAt,
        },
        { onConflict: 'doctor_id' },
      );
    if (legacy.error) throw legacy.error;
    return { reconfirmedAt, agendaReconfirmedColumnPersisted: false };
  }

  throw withColumn.error;
}
