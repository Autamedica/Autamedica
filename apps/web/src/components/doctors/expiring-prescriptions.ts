const MS_PER_DAY = 86_400_000;
const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface ExpiringPrescriptionRecord {
  id: string;
  created_at?: string | null;
  clinical_data?: unknown;
}

export type ExpiringPrescriptionWithDays<T extends ExpiringPrescriptionRecord> = T & {
  daysLeft: number;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function parseExpiryDaysDelta(raw: unknown, nowMs: number): number | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const dateOnlyMatch = DATE_ONLY_RE.exec(trimmed);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    const targetDate = new Date(Date.UTC(year, month - 1, day));
    if (
      targetDate.getUTCFullYear() !== year ||
      targetDate.getUTCMonth() !== month - 1 ||
      targetDate.getUTCDate() !== day
    ) {
      return null;
    }
    const nowDate = new Date(nowMs);
    const nowUtcDay = Date.UTC(
      nowDate.getUTCFullYear(),
      nowDate.getUTCMonth(),
      nowDate.getUTCDate(),
    );
    return Math.round((targetDate.getTime() - nowUtcDay) / MS_PER_DAY);
  }

  const parsedMs = Date.parse(trimmed);
  if (!Number.isFinite(parsedMs)) return null;
  return Math.ceil((parsedMs - nowMs) / MS_PER_DAY);
}

/**
 * Resolves whole days remaining until a prescription expires, returning `null`
 * whenever no explicit expiration signal exists instead of fabricating a default.
 */
export function resolvePrescriptionDaysLeft(
  pres: ExpiringPrescriptionRecord,
  dispenseWindowEnd?: string | null,
  nowMs = Date.now(),
): number | null {
  const fromWindow = parseExpiryDaysDelta(dispenseWindowEnd, nowMs);
  if (fromWindow !== null) return fromWindow;

  const clinical = asRecord(pres.clinical_data);
  const fromClinicalDate = parseExpiryDaysDelta(
    clinical?.expiration_date ?? clinical?.expires_at,
    nowMs,
  );
  if (fromClinicalDate !== null) return fromClinicalDate;

  const explicitDays = clinical?.expiring_in_days;
  if (typeof explicitDays === 'number' && Number.isFinite(explicitDays)) {
    return Math.floor(explicitDays);
  }

  const durationDays = clinical?.duration_days;
  if (
    typeof durationDays === 'number' &&
    Number.isFinite(durationDays) &&
    durationDays > 0 &&
    typeof pres.created_at === 'string'
  ) {
    const createdMs = Date.parse(pres.created_at);
    if (Number.isFinite(createdMs)) {
      const expiryMs = createdMs + durationDays * MS_PER_DAY;
      return Math.ceil((expiryMs - nowMs) / MS_PER_DAY);
    }
  }

  return null;
}

/**
 * Keeps only issued prescriptions whose resolved expiry falls within `0..maxDays`
 * days from `nowMs`, sorted most urgent first.
 */
export function filterExpiringPrescriptions<T extends ExpiringPrescriptionRecord>(
  prescriptions: readonly T[],
  dispenseWindowByPrescriptionId?: ReadonlyMap<string, string | null>,
  maxDays = 7,
  nowMs = Date.now(),
): Array<ExpiringPrescriptionWithDays<T>> {
  const results: Array<ExpiringPrescriptionWithDays<T>> = [];
  for (const pres of prescriptions) {
    const dispenseWindowEnd = dispenseWindowByPrescriptionId?.get(pres.id);
    const daysLeft = resolvePrescriptionDaysLeft(pres, dispenseWindowEnd, nowMs);
    if (daysLeft !== null && daysLeft >= 0 && daysLeft <= maxDays) {
      results.push({ ...pres, daysLeft });
    }
  }
  results.sort((a, b) => a.daysLeft - b.daysLeft);
  return results;
}
