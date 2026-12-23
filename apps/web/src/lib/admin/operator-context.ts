/**
 * Admin Operator Context, Timezone, Period Boundaries, Export & URL Navigation
 * Single Source of Truth (Issue #1072).
 *
 * Pure TypeScript module — zero React or Supabase imports so it runs identically
 * in Astro SSR, React islands, API routes, exports, and Vitest.
 */
import type { Locale } from '../../i18n/index';
import { LOCALE_COOKIE } from '../../i18n/index';
import {
  AMBIGUOUS_SYMBOL_CURRENCIES,
  DEFAULT_FALLBACK_TIMEZONE,
  DEFAULT_TIMEZONE_BY_COUNTRY,
  INTL_LOCALE_MAP,
  PATIENT_TIMEZONE_OPTIONS,
  doTimeZoneOffsetsDiffer,
  getDateKeyInTimeZone,
  getTimeZoneDisplayTag,
  getUtcOffsetLabel,
  isValidIanaTimeZone,
  normalizeCareCountry,
  normalizeCurrencyCode,
  type CareCountryCode,
  type PatientTimeZoneOption,
} from '../../i18n/patient-localization';

export type AdminCountryScope = 'ALL' | 'AR' | 'BR';
export type AdminPeriodPreset =
  | 'today'
  | 'yesterday'
  | 'this_week'
  | '7d'
  | '30d'
  | '90d'
  | 'custom'
  | 'all';

export const ADMIN_TIMEZONE_COOKIE = 'au-admin-tz';
export const ADMIN_COUNTRY_COOKIE = 'au-admin-country';
export const ADMIN_PREFS_STORAGE_KEY = 'autamedica:admin-preferences:v1';
export const ADMIN_PREFS_CHANGED_EVENT = 'autamedica:admin-preferences-changed';

export const ADMIN_TIMEZONE_OPTIONS: readonly PatientTimeZoneOption[] =
  PATIENT_TIMEZONE_OPTIONS;

export interface AdminOperatorPreferences {
  locale: Locale;
  timeZone: string;
  defaultCountry: AdminCountryScope;
  updatedAt?: string | null;
}

export interface AdminPreferencesInput {
  locale?: string | null;
  fallbackLocale?: Locale;
  timeZone?: string | null;
  defaultCountry?: string | null;
  browserTimeZone?: string | null;
  cookieHeader?: string | null;
  savedMetadata?: Record<string, unknown> | null;
  updatedAt?: string | null;
}

export function normalizeAdminLocale(value: unknown): Locale | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().toLowerCase();
  if (trimmed === 'pt' || trimmed.startsWith('pt-')) return 'pt';
  if (trimmed === 'es' || trimmed.startsWith('es-')) return 'es';
  return null;
}

export function normalizeAdminCountry(value: unknown): AdminCountryScope | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().toUpperCase();
  if (trimmed === 'AR' || trimmed === 'BR' || trimmed === 'ALL') {
    return trimmed;
  }
  return null;
}

export function readCookieValue(
  cookieHeader: string | null | undefined,
  name: string,
): string | null {
  if (!cookieHeader) return null;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${escaped}=([^;]+)`));
  if (!match?.[1]) return null;
  try {
    return decodeURIComponent(match[1].trim());
  } catch {
    return match[1].trim();
  }
}

export function extractSavedAdminPreferences(
  userMetadata: Record<string, unknown> | null | undefined,
): Partial<AdminOperatorPreferences> {
  if (!userMetadata || typeof userMetadata !== 'object') return {};
  const raw = userMetadata.admin_preferences;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const record = raw as Record<string, unknown>;
  const locale = normalizeAdminLocale(record.locale) ?? undefined;
  const timeZone =
    typeof record.timeZone === 'string' && isValidIanaTimeZone(record.timeZone)
      ? record.timeZone.trim()
      : typeof record.timezone === 'string' && isValidIanaTimeZone(record.timezone)
        ? record.timezone.trim()
        : undefined;
  const defaultCountry =
    normalizeAdminCountry(record.defaultCountry ?? record.default_country) ?? undefined;
  const updatedAt = typeof record.updatedAt === 'string' ? record.updatedAt : undefined;
  return { locale, timeZone, defaultCountry, updatedAt };
}

/**
 * Resolves admin operator preferences with deterministic precedence:
 * 1. Explicit override passed directly (e.g. URL `tz` or active state)
 * 2. Persisted operator profile metadata (`user_metadata.admin_preferences`)
 * 3. Operator cookies (`au-locale`, `au-admin-tz`, `au-admin-country`)
 * 4. Valid browser IANA timezone (client only)
 * 5. Default country timezone (`AR` / `BR`) -> fallback `America/Argentina/Buenos_Aires`
 */
export function resolveAdminOperatorPreferences(
  input: AdminPreferencesInput = {},
): AdminOperatorPreferences {
  const saved = extractSavedAdminPreferences(input.savedMetadata);
  const cookieLocale = normalizeAdminLocale(
    readCookieValue(input.cookieHeader, LOCALE_COOKIE),
  );
  const cookieTz = readCookieValue(input.cookieHeader, ADMIN_TIMEZONE_COOKIE);
  const cookieCountry = normalizeAdminCountry(
    readCookieValue(input.cookieHeader, ADMIN_COUNTRY_COOKIE),
  );

  const locale: Locale =
    normalizeAdminLocale(input.locale) ??
    saved.locale ??
    cookieLocale ??
    input.fallbackLocale ??
    'es';

  const defaultCountry: AdminCountryScope =
    normalizeAdminCountry(input.defaultCountry) ??
    saved.defaultCountry ??
    cookieCountry ??
    'ALL';

  let timeZone = DEFAULT_FALLBACK_TIMEZONE;
  if (isValidIanaTimeZone(input.timeZone)) {
    timeZone = input.timeZone.trim();
  } else if (isValidIanaTimeZone(saved.timeZone)) {
    timeZone = saved.timeZone.trim();
  } else if (isValidIanaTimeZone(cookieTz)) {
    timeZone = cookieTz.trim();
  } else if (isValidIanaTimeZone(input.browserTimeZone)) {
    timeZone = input.browserTimeZone.trim();
  } else if (defaultCountry === 'BR' || defaultCountry === 'AR') {
    timeZone = DEFAULT_TIMEZONE_BY_COUNTRY[defaultCountry];
  } else if (locale === 'pt') {
    timeZone = DEFAULT_TIMEZONE_BY_COUNTRY.BR;
  }

  return {
    locale,
    timeZone,
    defaultCountry,
    updatedAt: input.updatedAt ?? saved.updatedAt ?? null,
  };
}

export function getAdminIntlLocale(locale: Locale): string {
  return INTL_LOCALE_MAP[locale] ?? 'es-AR';
}

export function resolveRecordTimeZone(
  recordTimeZone?: string | null,
  recordCountry?: string | null,
): string | null {
  if (isValidIanaTimeZone(recordTimeZone)) return recordTimeZone.trim();
  const careCountry = normalizeCareCountry(recordCountry);
  return careCountry ? DEFAULT_TIMEZONE_BY_COUNTRY[careCountry] : null;
}

function toValidDate(value: Date | string | number | null | undefined): Date | null {
  if (value === null || value === undefined || value === '') return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export interface FormatAdminDateTimeOptions {
  includeSeconds?: boolean;
  includeTimeZoneTag?: boolean;
  emptyLabel?: string;
}

/**
 * Single source of truth for formatting date+time across all admin modules,
 * lists, detail drawers, and exports. Always formats in an explicit IANA timezone.
 */
export function formatAdminDateTime(
  value: Date | string | number | null | undefined,
  prefs: Pick<AdminOperatorPreferences, 'locale' | 'timeZone'>,
  options: FormatAdminDateTimeOptions = {},
): string {
  const empty = options.emptyLabel ?? '—';
  const date = toValidDate(value);
  if (!date) return empty;
  const safeTz = isValidIanaTimeZone(prefs.timeZone)
    ? prefs.timeZone
    : DEFAULT_FALLBACK_TIMEZONE;
  const formatted = new Intl.DateTimeFormat(getAdminIntlLocale(prefs.locale), {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    ...(options.includeSeconds ? { second: '2-digit' } : {}),
    hourCycle: 'h23',
    timeZone: safeTz,
  }).format(date);

  if (options.includeTimeZoneTag === false) {
    return formatted;
  }
  return `${formatted} (${getUtcOffsetLabel(date, safeTz)})`;
}

export function formatAdminDate(
  value: Date | string | number | null | undefined,
  prefs: Pick<AdminOperatorPreferences, 'locale' | 'timeZone'>,
  options: { emptyLabel?: string; numeric?: boolean } = {},
): string {
  const empty = options.emptyLabel ?? '—';
  const date = toValidDate(value);
  if (!date) return empty;
  const safeTz = isValidIanaTimeZone(prefs.timeZone)
    ? prefs.timeZone
    : DEFAULT_FALLBACK_TIMEZONE;
  return new Intl.DateTimeFormat(getAdminIntlLocale(prefs.locale), {
    day: '2-digit',
    month: options.numeric ? '2-digit' : 'short',
    year: 'numeric',
    timeZone: safeTz,
  }).format(date);
}

export function formatAdminTime(
  value: Date | string | number | null | undefined,
  prefs: Pick<AdminOperatorPreferences, 'locale' | 'timeZone'>,
  options: { includeSeconds?: boolean; emptyLabel?: string } = {},
): string {
  const empty = options.emptyLabel ?? '—';
  const date = toValidDate(value);
  if (!date) return empty;
  const safeTz = isValidIanaTimeZone(prefs.timeZone)
    ? prefs.timeZone
    : DEFAULT_FALLBACK_TIMEZONE;
  return new Intl.DateTimeFormat(getAdminIntlLocale(prefs.locale), {
    hour: '2-digit',
    minute: '2-digit',
    ...(options.includeSeconds ? { second: '2-digit' } : {}),
    hourCycle: 'h23',
    timeZone: safeTz,
  }).format(date);
}

export interface FormattedAdminDualDateTime {
  valid: boolean;
  utcIso: string;
  operatorText: string;
  operatorDateKey: string;
  operatorTimeZone: string;
  operatorTag: string;
  recordText: string | null;
  recordDateKey: string | null;
  recordTimeZone: string | null;
  recordTag: string | null;
  differs: boolean;
  sameCalendarDay: boolean;
}

/**
 * Formats an instant in the operator's timezone AND, when the record belongs to
 * a patient/doctor/jurisdiction with a different UTC offset at that instant,
 * also provides the record's local formatted timestamp for side-by-side display.
 */
export function formatAdminDualDateTime(
  value: Date | string | number | null | undefined,
  prefs: Pick<AdminOperatorPreferences, 'locale' | 'timeZone'>,
  recordContext?: {
    timeZone?: string | null;
    country?: string | null;
    includeSeconds?: boolean;
  },
): FormattedAdminDualDateTime {
  const date = toValidDate(value);
  const operatorTimeZone = isValidIanaTimeZone(prefs.timeZone)
    ? prefs.timeZone.trim()
    : DEFAULT_FALLBACK_TIMEZONE;

  if (!date) {
    return {
      valid: false,
      utcIso: '',
      operatorText: '—',
      operatorDateKey: '',
      operatorTimeZone,
      operatorTag: getTimeZoneDisplayTag(new Date(), operatorTimeZone),
      recordText: null,
      recordDateKey: null,
      recordTimeZone: null,
      recordTag: null,
      differs: false,
      sameCalendarDay: true,
    };
  }

  const operatorTag = getTimeZoneDisplayTag(date, operatorTimeZone);
  const operatorText = formatAdminDateTime(
    date,
    { locale: prefs.locale, timeZone: operatorTimeZone },
    { includeSeconds: recordContext?.includeSeconds, includeTimeZoneTag: true },
  );
  const operatorDateKey = getDateKeyInTimeZone(date, operatorTimeZone);
  const recordTimeZone = resolveRecordTimeZone(
    recordContext?.timeZone,
    recordContext?.country,
  );

  if (!recordTimeZone) {
    return {
      valid: true,
      utcIso: date.toISOString(),
      operatorText,
      operatorDateKey,
      operatorTimeZone,
      operatorTag,
      recordText: null,
      recordDateKey: null,
      recordTimeZone: null,
      recordTag: null,
      differs: false,
      sameCalendarDay: true,
    };
  }

  const recordDateKey = getDateKeyInTimeZone(date, recordTimeZone);
  const offsetsDiffer = doTimeZoneOffsetsDiffer(operatorTimeZone, recordTimeZone, date);
  const sameCalendarDay = operatorDateKey === recordDateKey;
  const differs = offsetsDiffer || !sameCalendarDay;

  return {
    valid: true,
    utcIso: date.toISOString(),
    operatorText,
    operatorDateKey,
    operatorTimeZone,
    operatorTag,
    recordText: differs
      ? formatAdminDateTime(
          date,
          { locale: prefs.locale, timeZone: recordTimeZone },
          { includeSeconds: recordContext?.includeSeconds, includeTimeZoneTag: true },
        )
      : null,
    recordDateKey,
    recordTimeZone,
    recordTag: getTimeZoneDisplayTag(date, recordTimeZone),
    differs,
    sameCalendarDay,
  };
}

export function formatAdminNumber(
  value: number | null | undefined,
  locale: Locale,
  options?: Intl.NumberFormatOptions,
): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat(getAdminIntlLocale(locale), options).format(value);
}

export function formatAdminCurrency(
  amount: number | null | undefined,
  locale: Locale,
  currency?: string | null,
): string {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return '—';
  const code = normalizeCurrencyCode(currency) ?? (locale === 'pt' ? 'BRL' : 'ARS');
  const formatted = new Intl.NumberFormat(getAdminIntlLocale(locale), {
    style: 'currency',
    currency: code,
    maximumFractionDigits: 2,
  }).format(amount);
  const needsIso =
    AMBIGUOUS_SYMBOL_CURRENCIES.has(code) || (code === 'BRL' && locale !== 'pt');
  if (needsIso && !formatted.toUpperCase().includes(code)) {
    return `${formatted} ${code}`;
  }
  return formatted;
}

export function formatAdminCurrencyMinor(
  amountMinor: number | null | undefined,
  locale: Locale,
  currency?: string | null,
): string {
  if (typeof amountMinor !== 'number' || !Number.isFinite(amountMinor)) return '—';
  return formatAdminCurrency(amountMinor / 100, locale, currency);
}

// ── DST-Safe Explicit IANA Period Calculations ───────────────────────────────

function parseYmd(ymd: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() + 1 !== month ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function addCalendarDays(ymd: string, deltaDays: number): string {
  const parsed = parseYmd(ymd);
  if (!parsed) return ymd;
  const shifted = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day + deltaDays, 12, 0, 0));
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getTimeZoneLocalComponents(date: Date, timeZone: string): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
} {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

  const read = (type: Intl.DateTimeFormatPartTypes) => {
    const raw = parts.find((p) => p.type === type)?.value ?? '0';
    const num = Number.parseInt(raw, 10);
    return Number.isFinite(num) ? num : 0;
  };

  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour: read('hour') % 24,
    minute: read('minute'),
    second: read('second'),
  };
}

/**
 * Resolves the exact UTC Date corresponding to 00:00:00.000 of calendar date
 * `ymd` (`YYYY-MM-DD`) in any IANA `timeZone`, accounting for DST transitions
 * (spring-forward gaps and fall-back repeated hours) without fixed offsets.
 */
export function resolveLocalDayStartUtc(ymd: string, timeZone: string): Date {
  const parsed = parseYmd(ymd);
  const safeTz = isValidIanaTimeZone(timeZone) ? timeZone.trim() : 'UTC';
  if (!parsed) return new Date(NaN);

  const targetAsUtcMs = Date.UTC(parsed.year, parsed.month - 1, parsed.day, 0, 0, 0, 0);
  if (safeTz === 'UTC') {
    return new Date(targetAsUtcMs);
  }

  // Iterative convergence: 3 iterations converge cleanly even across DST boundaries
  let guessMs = targetAsUtcMs;
  for (let i = 0; i < 4; i += 1) {
    const local = getTimeZoneLocalComponents(new Date(guessMs), safeTz);
    const localAsUtcMs = Date.UTC(
      local.year,
      local.month - 1,
      local.day,
      local.hour,
      local.minute,
      local.second,
      0,
    );
    const diffMs = targetAsUtcMs - localAsUtcMs;
    if (diffMs === 0) break;
    guessMs += diffMs;
  }

  return new Date(guessMs);
}

/**
 * Returns the exclusive UTC upper bound (00:00:00.000 of `ymd + 1 day` in `timeZone`).
 */
export function resolveLocalDayEndExclusiveUtc(ymd: string, timeZone: string): Date {
  const nextYmd = addCalendarDays(ymd, 1);
  return resolveLocalDayStartUtc(nextYmd, timeZone);
}

function getMondayOfWeekYmd(ymd: string): string {
  const parsed = parseYmd(ymd);
  if (!parsed) return ymd;
  const probe = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day, 12, 0, 0));
  const utcDay = probe.getUTCDay(); // 0=Sun..6=Sat
  const offsetToMonday = utcDay === 0 ? -6 : 1 - utcDay;
  return addCalendarDays(ymd, offsetToMonday);
}

export interface AdminPeriodRange {
  preset: AdminPeriodPreset;
  timeZone: string;
  timeZoneTag: string;
  fromDate: string | null;
  toDate: string | null;
  startUtcIso: string | null;
  endUtcIso: string | null;
  startMs: number | null;
  endMs: number | null;
}

export function normalizeAdminPeriodPreset(
  value: unknown,
  fallback: AdminPeriodPreset = '30d',
): AdminPeriodPreset {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim().toLowerCase();
  if (
    trimmed === 'today' ||
    trimmed === 'yesterday' ||
    trimmed === 'this_week' ||
    trimmed === '7d' ||
    trimmed === '30d' ||
    trimmed === '90d' ||
    trimmed === 'custom' ||
    trimmed === 'all'
  ) {
    return trimmed;
  }
  if (trimmed === '7') return '7d';
  if (trimmed === '30') return '30d';
  if (trimmed === '90') return '90d';
  return fallback;
}

/**
 * Computes exact `[startMs, endMs)` UTC boundaries for an admin period preset
 * strictly in the given IANA `timeZone` (DST-safe, midnight-boundary exact).
 */
export function computeAdminPeriodRange(input: {
  preset: AdminPeriodPreset;
  timeZone: string;
  fromDate?: string | null;
  toDate?: string | null;
  now?: Date;
}): AdminPeriodRange {
  const safeTz = isValidIanaTimeZone(input.timeZone)
    ? input.timeZone.trim()
    : DEFAULT_FALLBACK_TIMEZONE;
  const now = input.now ?? new Date();
  const timeZoneTag = getTimeZoneDisplayTag(now, safeTz);

  if (input.preset === 'all') {
    return {
      preset: 'all',
      timeZone: safeTz,
      timeZoneTag,
      fromDate: null,
      toDate: null,
      startUtcIso: null,
      endUtcIso: null,
      startMs: null,
      endMs: null,
    };
  }

  const todayYmd = getDateKeyInTimeZone(now, safeTz);
  let fromYmd = todayYmd;
  let toYmd = todayYmd;

  switch (input.preset) {
    case 'today':
      fromYmd = todayYmd;
      toYmd = todayYmd;
      break;
    case 'yesterday': {
      const yesterdayYmd = addCalendarDays(todayYmd, -1);
      fromYmd = yesterdayYmd;
      toYmd = yesterdayYmd;
      break;
    }
    case 'this_week':
      fromYmd = getMondayOfWeekYmd(todayYmd);
      toYmd = addCalendarDays(fromYmd, 6);
      break;
    case '7d':
      fromYmd = addCalendarDays(todayYmd, -6);
      toYmd = todayYmd;
      break;
    case '30d':
      fromYmd = addCalendarDays(todayYmd, -29);
      toYmd = todayYmd;
      break;
    case '90d':
      fromYmd = addCalendarDays(todayYmd, -89);
      toYmd = todayYmd;
      break;
    case 'custom': {
      const validFrom = input.fromDate && parseYmd(input.fromDate) ? input.fromDate.trim() : todayYmd;
      const validTo = input.toDate && parseYmd(input.toDate) ? input.toDate.trim() : validFrom;
      if (validFrom <= validTo) {
        fromYmd = validFrom;
        toYmd = validTo;
      } else {
        fromYmd = validTo;
        toYmd = validFrom;
      }
      break;
    }
  }

  const startDate = resolveLocalDayStartUtc(fromYmd, safeTz);
  const endExclusiveDate = resolveLocalDayEndExclusiveUtc(toYmd, safeTz);

  return {
    preset: input.preset,
    timeZone: safeTz,
    timeZoneTag,
    fromDate: fromYmd,
    toDate: toYmd,
    startUtcIso: startDate.toISOString(),
    endUtcIso: endExclusiveDate.toISOString(),
    startMs: startDate.getTime(),
    endMs: endExclusiveDate.getTime(),
  };
}

/**
 * Checks whether a UTC timestamp falls strictly inside `[startMs, endMs)` of an
 * explicit IANA-timezone period range.
 */
export function isInstantInAdminPeriod(
  instant: Date | string | number | null | undefined,
  range: AdminPeriodRange,
): boolean {
  if (range.preset === 'all' || (range.startMs === null && range.endMs === null)) {
    return true;
  }
  const date = toValidDate(instant);
  if (!date) return false;
  const ms = date.getTime();
  if (range.startMs !== null && ms < range.startMs) return false;
  if (range.endMs !== null && ms >= range.endMs) return false;
  return true;
}

// ── Export Metadata & Localized CSV Builder ──────────────────────────────────

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\r\n;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export interface AdminCsvExportOptions {
  reportTitle: string;
  prefs: Pick<AdminOperatorPreferences, 'locale' | 'timeZone' | 'defaultCountry'>;
  countryFilter?: string;
  periodRange?: AdminPeriodRange | null;
  generatedAt?: Date;
  headers: readonly string[];
  rows: ReadonlyArray<ReadonlyArray<unknown>>;
}

/**
 * Generates a UTF-8 CSV with explicit timezone, UTC export instant, locale,
 * country scope, and period bounds declared in comment/metadata header rows.
 */
export function buildAdminCsv(options: AdminCsvExportOptions): string {
  const isPt = options.prefs.locale === 'pt';
  const generatedAt = options.generatedAt ?? new Date();
  const safeTz = isValidIanaTimeZone(options.prefs.timeZone)
    ? options.prefs.timeZone
    : DEFAULT_FALLBACK_TIMEZONE;
  const tzLabel = `${safeTz} (${getUtcOffsetLabel(generatedAt, safeTz)})`;
  const generatedLocal = formatAdminDateTime(generatedAt, options.prefs, {
    includeSeconds: true,
    includeTimeZoneTag: true,
  });

  const metaRows: string[][] = [
    [isPt ? 'Relatório' : 'Reporte', options.reportTitle],
    [isPt ? 'Fuso horário declarado' : 'Huso horario declarado', tzLabel],
    [
      isPt ? 'Gerado em (operador / UTC)' : 'Generado en (operador / UTC)',
      `${generatedLocal} | ${generatedAt.toISOString()}`,
    ],
    [isPt ? 'Idioma da exportação' : 'Idioma de exportación', options.prefs.locale.toUpperCase()],
    [
      isPt ? 'País / Jurisdição' : 'País / Jurisdicción',
      options.countryFilter ?? options.prefs.defaultCountry,
    ],
  ];

  if (options.periodRange) {
    const rangeDesc =
      options.periodRange.preset === 'all'
        ? isPt
          ? 'Todo o histórico'
          : 'Todo el historial'
        : `${options.periodRange.fromDate} → ${options.periodRange.toDate} (${options.periodRange.timeZone} | UTC: ${options.periodRange.startUtcIso} .. ${options.periodRange.endUtcIso})`;
    metaRows.push([
      isPt ? 'Período calculado' : 'Período calculado',
      rangeDesc,
    ]);
  }

  const lines = [
    ...metaRows.map((row) => row.map(escapeCsvCell).join(',')),
    '',
    options.headers.map(escapeCsvCell).join(','),
    ...options.rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];

  return `\uFEFF${lines.join('\r\n')}`;
}

// ── URL Context Preservation & PII-Safe Deep Links ───────────────────────────

/** Shared operational context params preserved when switching between admin modules. */
export const SHARED_ADMIN_CONTEXT_KEYS = [
  'country',
  'period',
  'from',
  'to',
  'tz',
] as const;

/** Sensitive/PII query parameter names that must NEVER be written or propagated in admin URLs. */
export const SENSITIVE_ADMIN_QUERY_KEYS = new Set([
  'email',
  'mail',
  'cpf',
  'dni',
  'cuil',
  'cuit',
  'phone',
  'telefono',
  'telefone',
  'token',
  'access_token',
  'refresh_token',
  'password',
  'secret',
  'patient_name',
  'full_name',
]);

export function sanitizeAdminQueryParams(
  params: URLSearchParams | string,
): URLSearchParams {
  const raw = typeof params === 'string' ? new URLSearchParams(params) : new URLSearchParams(params);
  const clean = new URLSearchParams();
  for (const [key, value] of raw.entries()) {
    const normalizedKey = key.trim();
    if (!normalizedKey) continue;
    if (SENSITIVE_ADMIN_QUERY_KEYS.has(normalizedKey.toLowerCase())) continue;
    const trimmedVal = value.trim();
    if (!trimmedVal) continue;
    if (normalizedKey === 'tz' && !isValidIanaTimeZone(trimmedVal)) continue;
    clean.set(normalizedKey, trimmedVal);
  }
  return clean;
}

/**
 * Builds a canonical href for navigating to another admin module while preserving
 * shared operational context (`country`, `period`, `from`, `to`, `tz`).
 */
export function buildAdminModuleHref(
  targetPath: string,
  currentSearch?: string | URLSearchParams | null,
  overrides?: Partial<Record<(typeof SHARED_ADMIN_CONTEXT_KEYS)[number], string | null>>,
): string {
  const basePath = targetPath.split('?')[0]?.split('#')[0] || '/admin';
  const current = currentSearch ? sanitizeAdminQueryParams(currentSearch) : new URLSearchParams();
  const next = new URLSearchParams();

  for (const key of SHARED_ADMIN_CONTEXT_KEYS) {
    const overrideVal = overrides?.[key];
    const value = overrideVal !== undefined ? overrideVal : current.get(key);
    if (value?.trim()) {
      if (key === 'tz' && !isValidIanaTimeZone(value)) continue;
      next.set(key, value.trim());
    }
  }

  const qs = next.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

/**
 * Builds a shareable, PII-free deep link for a specific admin record
 * (using opaque IDs/refs only) while preserving current filter context.
 */
export function buildAdminRecordDeepLink(
  modulePath: string,
  recordId: string,
  options?: {
    recordKind?: string;
    tab?: string;
    currentSearch?: string | URLSearchParams | null;
    origin?: string;
    extraParams?: Record<string, string | null | undefined>;
  },
): string {
  const basePath = modulePath.split('?')[0]?.split('#')[0] || '/admin';
  const params = options?.currentSearch
    ? sanitizeAdminQueryParams(options.currentSearch)
    : new URLSearchParams();

  if (options?.tab) params.set('tab', options.tab);
  if (options?.recordKind) params.set('recordKind', options.recordKind);
  if (recordId.trim()) params.set('record', recordId.trim());

  if (options?.extraParams) {
    for (const [k, v] of Object.entries(options.extraParams)) {
      if (SENSITIVE_ADMIN_QUERY_KEYS.has(k.toLowerCase())) continue;
      if (!v?.trim()) {
        params.delete(k);
      } else {
        params.set(k, v.trim());
      }
    }
  }

  const sanitized = sanitizeAdminQueryParams(params);
  const qs = sanitized.toString();
  const relative = qs ? `${basePath}?${qs}` : basePath;
  if (options?.origin) {
    return `${options.origin.replace(/\/$/, '')}${relative}`;
  }
  return relative;
}

/**
 * Synchronizes module filter/selection state into the browser URL without
 * full page reload, stripping sensitive keys and preserving browser history.
 */
export function syncAdminUrlParams(
  patch: Record<string, string | number | null | undefined>,
  options: { replace?: boolean } = {},
): string {
  if (typeof window === 'undefined') return '';
  const url = new URL(window.location.href);
  const next = sanitizeAdminQueryParams(url.searchParams);

  for (const [key, rawValue] of Object.entries(patch)) {
    if (SENSITIVE_ADMIN_QUERY_KEYS.has(key.toLowerCase())) continue;
    if (rawValue === null || rawValue === undefined || String(rawValue).trim() === '') {
      next.delete(key);
    } else {
      const value = String(rawValue).trim();
      if (key === 'tz' && !isValidIanaTimeZone(value)) continue;
      next.set(key, value);
    }
  }

  const qs = next.toString();
  const nextUrl = `${url.pathname}${qs ? `?${qs}` : ''}${url.hash}`;
  const currentUrl = `${url.pathname}${url.search}${url.hash}`;
  if (nextUrl !== currentUrl) {
    if (options.replace) {
      window.history.replaceState(window.history.state, '', nextUrl);
    } else {
      window.history.pushState(window.history.state, '', nextUrl);
    }
  }
  return nextUrl;
}

// ── Localized Error Translator (Never Raw Codes Only) ────────────────────────

const ADMIN_ERROR_MESSAGES: Record<string, { es: string; pt: string }> = {
  forbidden: {
    es: 'Acceso denegado: tu cuenta no tiene permisos administrativos para esta operación.',
    pt: 'Acesso negado: sua conta não tem permissão administrativa para esta operação.',
  },
  unauthorized: {
    es: 'La sesión administrativa expiró o no es válida. Vuelve a iniciar sesión.',
    pt: 'A sessão administrativa expirou ou não é válida. Faça login novamente.',
  },
  invalid_filters: {
    es: 'Los filtros de país o período seleccionados no son válidos.',
    pt: 'Os filtros de país ou período selecionados não são válidos.',
  },
  invalid_timezone: {
    es: 'El huso horario IANA seleccionado no es válido.',
    pt: 'O fuso horário IANA selecionado não é válido.',
  },
  invalid_locale: {
    es: 'El idioma seleccionado no es compatible (usa ES o PT).',
    pt: 'O idioma selecionado não é suportado (use ES ou PT).',
  },
  invalid_country: {
    es: 'El país operativo seleccionado no es válido.',
    pt: 'O país operacional selecionado não é válido.',
  },
  not_found: {
    es: 'El registro solicitado no existe o fue eliminado.',
    pt: 'O registro solicitado não existe ou foi removido.',
  },
  investor_crm_unavailable: {
    es: 'El módulo de inversores no está disponible en este momento.',
    pt: 'O módulo de investidores não está disponível no momento.',
  },
  openai_api_key_not_configured: {
    es: 'Falta configurar OPENAI_API_KEY en el entorno de administración.',
    pt: 'Falta configurar OPENAI_API_KEY no ambiente administrativo.',
  },
};

export function translateAdminError(
  rawError: unknown,
  locale: Locale,
  fallback?: string,
): string {
  const defaultFallback =
    fallback ??
    (locale === 'pt'
      ? 'Não foi possível concluir a operação.'
      : 'No se pudo completar la operación.');

  let codeOrMessage = '';
  if (typeof rawError === 'string') {
    codeOrMessage = rawError.trim();
  } else if (rawError instanceof Error) {
    codeOrMessage = rawError.message.trim();
  } else if (rawError && typeof rawError === 'object') {
    const obj = rawError as { message?: unknown; code?: unknown; error?: unknown };
    if (typeof obj.code === 'string' && obj.code.trim()) {
      codeOrMessage = obj.code.trim();
    } else if (typeof obj.message === 'string' && obj.message.trim()) {
      codeOrMessage = obj.message.trim();
    } else if (typeof obj.error === 'string' && obj.error.trim()) {
      codeOrMessage = obj.error.trim();
    } else if (obj.error && typeof obj.error === 'object') {
      const nested = obj.error as { message?: unknown; code?: unknown };
      codeOrMessage = String(nested.code ?? nested.message ?? '').trim();
    }
  }

  if (!codeOrMessage) return defaultFallback;
  const known = ADMIN_ERROR_MESSAGES[codeOrMessage.toLowerCase()];
  if (known) return known[locale];
  return codeOrMessage;
}

/** Returns true when operator UI language diverges from record country's primary language. */
export function doesOperatorLocaleDifferFromRecordCountry(
  operatorLocale: Locale,
  recordCountry: string | null | undefined,
): boolean {
  const normalized = normalizeCareCountry(recordCountry);
  if (!normalized) return false;
  return (normalized === 'BR' && operatorLocale !== 'pt') || (normalized === 'AR' && operatorLocale !== 'es');
}

export function getCountryLabel(country: string | null | undefined, locale: Locale): string {
  const normalized = normalizeCareCountry(country);
  if (normalized === 'BR') return 'Brasil';
  if (normalized === 'AR') return 'Argentina';
  return locale === 'pt' ? 'Sem país (legado)' : 'Sin país (legado)';
}

export type { CareCountryCode };
