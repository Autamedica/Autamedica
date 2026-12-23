import type { Locale } from './index';

export type CareCountryCode = 'AR' | 'BR';
export type BillingCurrencyCode = 'ARS' | 'BRL';

export function normalizePatientLocale(value: unknown): Locale | null {
  if (typeof value !== 'string') return null;
  const match = /^(es|pt)(?:-[a-z]{2}|-419)?$/i.exec(value.trim());
  return match ? (match[1].toLowerCase() as Locale) : null;
}

/** A selection in the portal is saved to Auth before reload. An automatically
 * seeded au-locale cookie on another device must never override that profile.
 * The route and the site's browser/default detection are fallbacks only. */
export function resolvePatientLocale(
  metadata: Record<string, unknown> | null | undefined,
  params: URLSearchParams,
  fallback: Locale,
): Locale {
  return normalizePatientLocale(metadata?.patient_locale)
    ?? normalizePatientLocale(params.get('lang'))
    ?? normalizePatientLocale(params.get('locale'))
    ?? fallback;
}

export const INTL_LOCALE_MAP: Record<Locale, string> = {
  es: 'es-AR',
  pt: 'pt-BR',
};

export const DEFAULT_TIMEZONE_BY_COUNTRY: Record<CareCountryCode, string> = {
  AR: 'America/Argentina/Buenos_Aires',
  BR: 'America/Sao_Paulo',
};

export const CURRENCY_BY_COUNTRY: Record<CareCountryCode, BillingCurrencyCode> = {
  AR: 'ARS',
  BR: 'BRL',
};

export const DEFAULT_FALLBACK_TIMEZONE = 'America/Argentina/Buenos_Aires';

/**
 * Currencies that commonly render with a bare "$" symbol in Intl.NumberFormat
 * and MUST always include their ISO 4217 code to avoid cross-country ambiguity.
 */
export const AMBIGUOUS_SYMBOL_CURRENCIES = new Set<string>([
  'ARS',
  'USD',
  'UYU',
  'CLP',
  'COP',
  'MXN',
  'CAD',
  'AUD',
]);

export interface PatientTimeZoneOption {
  value: string;
  labelEs: string;
  labelPt: string;
  country?: CareCountryCode;
}

export const PATIENT_TIMEZONE_OPTIONS: readonly PatientTimeZoneOption[] = [
  {
    value: 'America/Argentina/Buenos_Aires',
    labelEs: 'Argentina — Buenos Aires (UTC-3)',
    labelPt: 'Argentina — Buenos Aires (UTC-3)',
    country: 'AR',
  },
  {
    value: 'America/Argentina/Cordoba',
    labelEs: 'Argentina — Córdoba (UTC-3)',
    labelPt: 'Argentina — Córdoba (UTC-3)',
    country: 'AR',
  },
  {
    value: 'America/Argentina/Mendoza',
    labelEs: 'Argentina — Mendoza (UTC-3)',
    labelPt: 'Argentina — Mendoza (UTC-3)',
    country: 'AR',
  },
  {
    value: 'America/Sao_Paulo',
    labelEs: 'Brasil — São Paulo / Brasília (UTC-3)',
    labelPt: 'Brasil — São Paulo / Brasília (UTC-3)',
    country: 'BR',
  },
  {
    value: 'America/Fortaleza',
    labelEs: 'Brasil — Fortaleza / Nordeste (UTC-3)',
    labelPt: 'Brasil — Fortaleza / Nordeste (UTC-3)',
    country: 'BR',
  },
  {
    value: 'America/Manaus',
    labelEs: 'Brasil — Manaus / Amazonas (UTC-4)',
    labelPt: 'Brasil — Manaus / Amazonas (UTC-4)',
    country: 'BR',
  },
  {
    value: 'America/Cuiaba',
    labelEs: 'Brasil — Cuiabá / Mato Grosso (UTC-4)',
    labelPt: 'Brasil — Cuiabá / Mato Grosso (UTC-4)',
    country: 'BR',
  },
  {
    value: 'America/Rio_Branco',
    labelEs: 'Brasil — Rio Branco / Acre (UTC-5)',
    labelPt: 'Brasil — Rio Branco / Acre (UTC-5)',
    country: 'BR',
  },
  {
    value: 'America/Montevideo',
    labelEs: 'Uruguay — Montevideo (UTC-3)',
    labelPt: 'Uruguai — Montevidéu (UTC-3)',
  },
  {
    value: 'America/Santiago',
    labelEs: 'Chile — Santiago',
    labelPt: 'Chile — Santiago',
  },
  {
    value: 'America/Bogota',
    labelEs: 'Colombia — Bogotá (UTC-5)',
    labelPt: 'Colômbia — Bogotá (UTC-5)',
  },
  {
    value: 'America/Lima',
    labelEs: 'Perú — Lima (UTC-5)',
    labelPt: 'Peru — Lima (UTC-5)',
  },
  {
    value: 'America/Mexico_City',
    labelEs: 'México — Ciudad de México',
    labelPt: 'México — Cidade do México',
  },
  {
    value: 'America/New_York',
    labelEs: 'Estados Unidos — Nueva York (ET)',
    labelPt: 'Estados Unidos — Nova York (ET)',
  },
  {
    value: 'Europe/Madrid',
    labelEs: 'España — Madrid (CET/CEST)',
    labelPt: 'Espanha — Madri (CET/CEST)',
  },
  {
    value: 'Europe/Lisbon',
    labelEs: 'Portugal — Lisboa (WET/WEST)',
    labelPt: 'Portugal — Lisboa (WET/WEST)',
  },
  {
    value: 'UTC',
    labelEs: 'UTC (Tiempo Universal)',
    labelPt: 'UTC (Tempo Universal)',
  },
] as const;

export function isValidIanaTimeZone(value: string | null | undefined): value is string {
  if (!value || typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

export function getClientBrowserTimeZone(): string | null {
  if (typeof Intl === 'undefined') return null;
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return isValidIanaTimeZone(resolved) ? resolved.trim() : null;
  } catch {
    return null;
  }
}

export function getAppointmentTypeLabel(
  type: string | null | undefined,
  locale: Locale,
): string {
  const isPt = locale === 'pt';
  switch (type) {
    case 'telemedicine':
      return 'Telemedicina';
    case 'follow_up':
      return isPt ? 'Acompanhamento' : 'Seguimiento';
    case 'emergency':
      return isPt ? 'Emergência' : 'Urgencia';
    case 'lab_test':
      return isPt ? 'Laboratório' : 'Laboratorio';
    case 'consultation':
    default:
      return 'Consulta';
  }
}

export function normalizeCareCountry(value: string | null | undefined): CareCountryCode | null {
  const normalized = value?.trim().toUpperCase();
  if (normalized === 'AR' || normalized === 'BR') return normalized;
  return null;
}

export function normalizeCurrencyCode(value: string | null | undefined): string | null {
  const normalized = value?.trim().toUpperCase();
  if (!normalized || !/^[A-Z]{3}$/.test(normalized)) return null;
  return normalized;
}

export function resolveBillingCurrencyForCountry(
  careCountry: string | null | undefined,
): BillingCurrencyCode | null {
  const country = normalizeCareCountry(careCountry);
  return country ? CURRENCY_BY_COUNTRY[country] : null;
}

export interface PatientLocalizationInput {
  locale?: Locale | null;
  careCountry?: string | null;
  patientTimeZone?: string | null;
  walletCurrency?: string | null;
  browserTimeZone?: string | null;
}

export interface PatientLocalizationProfile {
  locale: Locale;
  intlLocale: string;
  careCountry: CareCountryCode | null;
  currency: BillingCurrencyCode | null;
  timeZone: string;
}

/**
 * Single source of truth for patient localization preferences.
 *
 * Precedence:
 * 1. `careCountry`: persisted DB `patients.care_country` ('AR' | 'BR'). Never inferred from locale.
 * 2. `currency`: derived authoritatively from `careCountry` ('BR' -> 'BRL', 'AR' -> 'ARS'),
 *    falling back to validated `walletCurrency` only if `careCountry` is not yet loaded.
 * 3. `locale`: explicit UI locale ('es' | 'pt') when provided, else country default ('BR' -> 'pt', 'AR' -> 'es').
 * 4. `timeZone`: persisted valid `patients.timezone` > country default > browser IANA zone > fallback.
 */
export function resolvePatientLocalization(
  input: PatientLocalizationInput,
): PatientLocalizationProfile {
  const careCountry = normalizeCareCountry(input.careCountry);
  const locale: Locale =
    input.locale === 'pt' || input.locale === 'es'
      ? input.locale
      : careCountry === 'BR'
        ? 'pt'
        : 'es';

  const normalizedWallet = normalizeCurrencyCode(input.walletCurrency);
  const walletBilling: BillingCurrencyCode | null =
    normalizedWallet === 'ARS' || normalizedWallet === 'BRL' ? normalizedWallet : null;

  const currency: BillingCurrencyCode | null = careCountry
    ? CURRENCY_BY_COUNTRY[careCountry]
    : walletBilling;

  let timeZone = DEFAULT_FALLBACK_TIMEZONE;
  if (isValidIanaTimeZone(input.patientTimeZone)) {
    timeZone = input.patientTimeZone.trim();
  } else if (careCountry) {
    timeZone = DEFAULT_TIMEZONE_BY_COUNTRY[careCountry];
  } else if (isValidIanaTimeZone(input.browserTimeZone)) {
    timeZone = input.browserTimeZone.trim();
  }

  return {
    locale,
    intlLocale: INTL_LOCALE_MAP[locale],
    careCountry,
    currency,
    timeZone,
  };
}

/**
 * Returns the calendar date key (`YYYY-MM-DD`) for an instant in a specific IANA timezone.
 */
export function getDateKeyInTimeZone(
  value: Date | string,
  timeZone: string,
): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const safeTz = isValidIanaTimeZone(timeZone) ? timeZone : DEFAULT_FALLBACK_TIMEZONE;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value ?? '';
  const month = parts.find((p) => p.type === 'month')?.value ?? '';
  const day = parts.find((p) => p.type === 'day')?.value ?? '';
  return year && month && day ? `${year}-${month}-${day}` : '';
}

/**
 * Returns the current hour (0-23) in the patient's timezone for greeting calculations.
 */
export function getHourInTimeZone(
  value: Date | string,
  timeZone: string,
): number {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return 12;
  const safeTz = isValidIanaTimeZone(timeZone) ? timeZone : DEFAULT_FALLBACK_TIMEZONE;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: safeTz,
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const hourStr = parts.find((p) => p.type === 'hour')?.value;
  const parsed = hourStr ? Number.parseInt(hourStr, 10) : 12;
  return Number.isFinite(parsed) ? parsed % 24 : 12;
}

/**
 * Returns a normalized UTC offset string like `UTC-3`, `UTC-4`, `UTC+1`, `UTC+5:30`
 * for an exact instant in an IANA timezone (DST-aware).
 */
export function getUtcOffsetLabel(
  value: Date | string,
  timeZone: string,
): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return 'UTC';
  const safeTz = isValidIanaTimeZone(timeZone) ? timeZone : DEFAULT_FALLBACK_TIMEZONE;
  if (safeTz === 'UTC') return 'UTC';
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: safeTz,
    timeZoneName: 'shortOffset',
  }).formatToParts(date);
  const raw = parts.find((p) => p.type === 'timeZoneName')?.value ?? 'GMT';
  if (raw === 'GMT' || raw === 'UTC') return 'UTC';
  return raw.replace(/^GMT/, 'UTC');
}

/**
 * Returns the ISO-8601 offset (`-03:00`, `+05:30`, `+00:00`) for a date in an IANA timezone.
 */
export function getIsoOffsetForTimeZone(
  value: Date | string,
  timeZone: string,
): string {
  const label = getUtcOffsetLabel(value, timeZone);
  if (label === 'UTC') return '+00:00';
  const match = label.match(/^UTC([+-])(\d{1,2})(?::(\d{2}))?$/);
  if (!match?.[1] || !match[2]) return '-03:00';
  const sign = match[1];
  const hours = match[2].padStart(2, '0');
  const minutes = match[3] ?? '00';
  return `${sign}${hours}:${minutes}`;
}

/**
 * Returns a concise human-readable timezone tag, e.g. `São Paulo (UTC-3)` or `Manaus (UTC-4)`.
 */
export function getTimeZoneDisplayTag(
  value: Date | string,
  timeZone: string,
): string {
  const safeTz = isValidIanaTimeZone(timeZone) ? timeZone : DEFAULT_FALLBACK_TIMEZONE;
  const offset = getUtcOffsetLabel(value, safeTz);
  if (safeTz === 'UTC') return 'UTC';
  const city = safeTz.split('/').pop()?.replace(/_/g, ' ') ?? safeTz;
  return `${city} (${offset})`;
}

/**
 * True when patient and doctor timezones represent different IANA zones or offsets at `referenceDate`.
 */
export function areTimeZonesDifferent(
  patientTimeZone: string | null | undefined,
  doctorTimeZone: string | null | undefined,
  referenceDate: Date | string = new Date(),
): boolean {
  if (!isValidIanaTimeZone(patientTimeZone) || !isValidIanaTimeZone(doctorTimeZone)) {
    return false;
  }
  const pTz = patientTimeZone.trim();
  const dTz = doctorTimeZone.trim();
  if (pTz === dTz) return false;
  return (
    getUtcOffsetLabel(referenceDate, pTz) !== getUtcOffsetLabel(referenceDate, dTz) ||
    pTz !== dTz
  );
}

/**
 * True when the UTC offset itself differs at `referenceDate` (meaning clock hours differ).
 */
export function doTimeZoneOffsetsDiffer(
  patientTimeZone: string | null | undefined,
  doctorTimeZone: string | null | undefined,
  referenceDate: Date | string = new Date(),
): boolean {
  if (!isValidIanaTimeZone(patientTimeZone) || !isValidIanaTimeZone(doctorTimeZone)) {
    return false;
  }
  return (
    getUtcOffsetLabel(referenceDate, patientTimeZone) !==
    getUtcOffsetLabel(referenceDate, doctorTimeZone)
  );
}

function addDaysToYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return ymd;
  const utc = new Date(Date.UTC(y, m - 1, d + deltaDays, 12, 0, 0));
  const yy = utc.getUTCFullYear();
  const mm = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(utc.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export interface RelativeDayInfo {
  kind: 'yesterday' | 'today' | 'tomorrow' | null;
  label: string | null;
}

/**
 * Computes "hoje/amanhã/ontem" (PT) or "hoy/mañana/ayer" (ES) strictly in `timeZone`.
 */
export function getRelativeDayInfo(
  value: Date | string,
  locale: Locale,
  timeZone: string,
  now: Date = new Date(),
): RelativeDayInfo {
  const targetKey = getDateKeyInTimeZone(value, timeZone);
  const todayKey = getDateKeyInTimeZone(now, timeZone);
  if (!targetKey || !todayKey) return { kind: null, label: null };

  if (targetKey === todayKey) {
    return { kind: 'today', label: locale === 'pt' ? 'Hoje' : 'Hoy' };
  }
  if (targetKey === addDaysToYmd(todayKey, 1)) {
    return { kind: 'tomorrow', label: locale === 'pt' ? 'Amanhã' : 'Mañana' };
  }
  if (targetKey === addDaysToYmd(todayKey, -1)) {
    return { kind: 'yesterday', label: locale === 'pt' ? 'Ontem' : 'Ayer' };
  }
  return { kind: null, label: null };
}

export interface FormattedAppointmentSchedule {
  dateLabel: string;
  timeLabel: string;
  endTimeLabel: string | null;
  relativeDay: RelativeDayInfo;
  timeZoneLabel: string;
  showTimeZone: boolean;
  doctorTimeLabel: string | null;
  doctorTimeZoneLabel: string | null;
  doctorDateDiffers: boolean;
  fullLabel: string;
}

export function formatAppointmentSchedule(
  startIso: string | Date,
  options: {
    locale: Locale;
    timeZone: string;
    endIso?: string | Date | null;
    doctorTimeZone?: string | null;
    now?: Date;
    alwaysShowTimeZone?: boolean;
    weekday?: 'long' | 'short';
    month?: 'long' | 'short';
    includeYear?: boolean;
  },
): FormattedAppointmentSchedule {
  const date = startIso instanceof Date ? startIso : new Date(startIso);
  const safeTz = isValidIanaTimeZone(options.timeZone)
    ? options.timeZone
    : DEFAULT_FALLBACK_TIMEZONE;
  const intlLocale = INTL_LOCALE_MAP[options.locale];

  if (Number.isNaN(date.getTime())) {
    return {
      dateLabel: '',
      timeLabel: '',
      endTimeLabel: null,
      relativeDay: { kind: null, label: null },
      timeZoneLabel: getUtcOffsetLabel(new Date(), safeTz),
      showTimeZone: false,
      doctorTimeLabel: null,
      doctorTimeZoneLabel: null,
      doctorDateDiffers: false,
      fullLabel: '',
    };
  }

  const dateLabel = new Intl.DateTimeFormat(intlLocale, {
    timeZone: safeTz,
    weekday: options.weekday ?? 'long',
    day: 'numeric',
    month: options.month ?? 'long',
    ...(options.includeYear ? { year: 'numeric' } : {}),
  }).format(date);

  const timeLabel = new Intl.DateTimeFormat(intlLocale, {
    timeZone: safeTz,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);

  let endTimeLabel: string | null = null;
  if (options.endIso) {
    const endDate = options.endIso instanceof Date ? options.endIso : new Date(options.endIso);
    if (!Number.isNaN(endDate.getTime())) {
      endTimeLabel = new Intl.DateTimeFormat(intlLocale, {
        timeZone: safeTz,
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).format(endDate);
    }
  }

  const relativeDay = getRelativeDayInfo(date, options.locale, safeTz, options.now);
  const timeZoneLabel = getTimeZoneDisplayTag(date, safeTz);
  const zonesDiffer = areTimeZonesDifferent(safeTz, options.doctorTimeZone, date);
  const offsetsDiffer = doTimeZoneOffsetsDiffer(safeTz, options.doctorTimeZone, date);
  const showTimeZone = Boolean(options.alwaysShowTimeZone || zonesDiffer);

  let doctorTimeLabel: string | null = null;
  let doctorTimeZoneLabel: string | null = null;
  let doctorDateDiffers = false;
  if (offsetsDiffer && isValidIanaTimeZone(options.doctorTimeZone)) {
    const patientDateKey = getDateKeyInTimeZone(date, safeTz);
    const doctorDateKey = getDateKeyInTimeZone(date, options.doctorTimeZone);
    doctorDateDiffers = Boolean(patientDateKey && doctorDateKey && patientDateKey !== doctorDateKey);

    const doctorClock = new Intl.DateTimeFormat(intlLocale, {
      timeZone: options.doctorTimeZone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(date);

    if (doctorDateDiffers) {
      const doctorShortDate = new Intl.DateTimeFormat(intlLocale, {
        timeZone: options.doctorTimeZone,
        day: 'numeric',
        month: 'short',
      }).format(date);
      doctorTimeLabel = `${doctorShortDate}, ${doctorClock}`;
    } else {
      doctorTimeLabel = doctorClock;
    }

    doctorTimeZoneLabel = getTimeZoneDisplayTag(date, options.doctorTimeZone);
  }

  const dayPrefix = relativeDay.label ? `${relativeDay.label}, ` : '';
  const tzSuffix = showTimeZone ? ` (${timeZoneLabel})` : '';
  const rangeLabel = endTimeLabel ? `${timeLabel} — ${endTimeLabel}` : timeLabel;
  const fullLabel = `${dayPrefix}${dateLabel} · ${rangeLabel}${tzSuffix}`;

  return {
    dateLabel,
    timeLabel,
    endTimeLabel,
    relativeDay,
    timeZoneLabel,
    showTimeZone,
    doctorTimeLabel,
    doctorTimeZoneLabel,
    doctorDateDiffers,
    fullLabel,
  };
}

/**
 * Formats a major-unit monetary amount with locale separators and explicit unambiguous currency.
 * Currencies that use an ambiguous "$" symbol (ARS, USD, UYU, CLP, COP, MXN, etc.)
 * ALWAYS include their ISO 4217 code in the output (e.g. "$ 25.000 ARS", "US$ 50,00 USD").
 */
export function formatCurrencyAmount(
  amount: number,
  currency: string | null | undefined,
  locale: Locale,
  options?: {
    minimumFractionDigits?: number;
    maximumFractionDigits?: number;
    alwaysIncludeCode?: boolean;
  },
): string {
  const code = normalizeCurrencyCode(currency);
  if (!code || !Number.isFinite(amount)) {
    return '—';
  }

  const intlLocale = INTL_LOCALE_MAP[locale];
  const hasFractional = Math.abs(Math.round(amount * 100) % 100) > 0;
  const defaultMinDecimals = code === 'BRL' ? 2 : hasFractional ? 2 : 0;
  const defaultMaxDecimals = code === 'BRL' ? 2 : hasFractional ? 2 : 0;

  const formatted = new Intl.NumberFormat(intlLocale, {
    style: 'currency',
    currency: code,
    minimumFractionDigits: options?.minimumFractionDigits ?? defaultMinDecimals,
    maximumFractionDigits: options?.maximumFractionDigits ?? defaultMaxDecimals,
  }).format(amount);

  const needsIsoCode =
    Boolean(options?.alwaysIncludeCode) ||
    AMBIGUOUS_SYMBOL_CURRENCIES.has(code) ||
    (code === 'BRL' && locale !== 'pt');

  if (needsIsoCode && !formatted.toUpperCase().includes(code)) {
    return `${formatted} ${code}`;
  }

  return formatted;
}

/**
 * Formats an integer minor-unit amount (cents) with explicit currency and locale formatting.
 * Never invents a currency when `currency` is missing.
 */
export function formatCurrencyFromCents(
  amountCents: number | null | undefined,
  currency: string | null | undefined,
  locale: Locale,
  options?: {
    allowZero?: boolean;
    alwaysIncludeCode?: boolean;
    fallbackUnpriced?: string;
    fallbackNoCurrency?: string;
  },
): string {
  const code = normalizeCurrencyCode(currency);
  if (!code) {
    return options?.fallbackNoCurrency ?? (locale === 'pt' ? 'Moeda pendente' : 'Moneda pendiente');
  }
  if (amountCents == null || !Number.isFinite(amountCents)) {
    return options?.fallbackUnpriced ?? 'Valor a confirmar';
  }
  if (amountCents < 0 || (!options?.allowZero && amountCents === 0)) {
    return options?.fallbackUnpriced ?? 'Valor a confirmar';
  }
  return formatCurrencyAmount(amountCents / 100, code, locale, {
    alwaysIncludeCode: options?.alwaysIncludeCode,
  });
}

export const APPOINTMENT_CANCELLATION_POLICY_HOURS = 24;

export interface AppointmentPolicySummary {
  deadlineIso: string;
  formattedDeadline: string;
  withinFreeWindow: boolean;
  summaryText: string;
  consequenceText: string;
}

/**
 * Computes the explicit reschedule/cancellation deadline (24h prior to start)
 * and renders rules and consequences in the patient's locale and timezone.
 */
export function getAppointmentPolicySummary(
  startIso: string | Date,
  options: {
    locale: Locale;
    timeZone: string;
    now?: Date;
  },
): AppointmentPolicySummary | null {
  const startDate = startIso instanceof Date ? startIso : new Date(startIso);
  if (Number.isNaN(startDate.getTime())) return null;

  const now = options.now ?? new Date();
  const safeTz = isValidIanaTimeZone(options.timeZone)
    ? options.timeZone
    : DEFAULT_FALLBACK_TIMEZONE;
  const deadlineMs = startDate.getTime() - APPOINTMENT_CANCELLATION_POLICY_HOURS * 60 * 60 * 1000;
  const deadlineDate = new Date(deadlineMs);
  const withinFreeWindow = now.getTime() < deadlineMs;

  const intlLocale = INTL_LOCALE_MAP[options.locale];
  const datePart = new Intl.DateTimeFormat(intlLocale, {
    timeZone: safeTz,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(deadlineDate);
  const timePart = new Intl.DateTimeFormat(intlLocale, {
    timeZone: safeTz,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(deadlineDate);
  const tzTag = getTimeZoneDisplayTag(deadlineDate, safeTz);
  const formattedDeadline = `${datePart}, ${timePart} (${tzTag})`;

  if (options.locale === 'pt') {
    return {
      deadlineIso: deadlineDate.toISOString(),
      formattedDeadline,
      withinFreeWindow,
      summaryText: withinFreeWindow
        ? `Reagendamento ou cancelamento sem custo até ${formattedDeadline}.`
        : `Prazo gratuito encerrado em ${formattedDeadline} (menos de 24h para a consulta).`,
      consequenceText: withinFreeWindow
        ? 'Cancelando dentro do prazo, o valor pago permanece disponível para reagendamento ou estorno na mesma moeda.'
        : 'Cancelando fora do prazo de 24h, o reembolso automático pode não se aplicar.',
    };
  }

  return {
    deadlineIso: deadlineDate.toISOString(),
    formattedDeadline,
    withinFreeWindow,
    summaryText: withinFreeWindow
      ? `Reprogramación o cancelación sin costo hasta el ${formattedDeadline}.`
      : `El plazo sin costo venció el ${formattedDeadline} (faltan menos de 24h para el turno).`,
    consequenceText: withinFreeWindow
      ? 'Si cancelás dentro del plazo, el monto abonado queda disponible para reprogramar o reintegrar en la misma moneda.'
      : 'Si cancelás fuera del plazo de 24h, el reintegro automático puede no aplicar.',
  };
}

export type CanonicalAppointmentStatus =
  | 'payment_pending'
  | 'scheduled'
  | 'confirmed'
  | 'in_progress'
  | 'completed'
  | 'cancelled'
  | 'no_show'
  | 'expired';

export interface AppointmentStatusMeta {
  key: CanonicalAppointmentStatus;
  label: string;
  badgeClass: string;
  iconName: 'credit-card' | 'calendar' | 'check-circle' | 'video' | 'check' | 'x-circle' | 'alert-circle' | 'clock';
}

/**
 * Single source of truth for appointment status labels and WCAG AA white+sky badge tokens
 * aligned with Figma Design System (6DprZ1ick6ODeG9iwEVFxp).
 */
export function getAppointmentStatusMeta(
  status: string | null | undefined,
  locale: Locale,
): AppointmentStatusMeta {
  const isPt = locale === 'pt';
  switch (status) {
    case 'payment_pending':
      return {
        key: 'payment_pending',
        label: isPt ? 'Aguardando pagamento' : 'Pago pendiente',
        badgeClass:
          'border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)] text-[var(--au-text-primary)]',
        iconName: 'credit-card',
      };
    case 'confirmed':
      return {
        key: 'confirmed',
        label: isPt ? 'Confirmada' : 'Confirmada',
        badgeClass:
          'border border-[var(--au-success-border)] bg-[var(--au-success-surface)] text-[var(--au-success-text)]',
        iconName: 'check-circle',
      };
    case 'in_progress':
      return {
        key: 'in_progress',
        label: isPt ? 'Em andamento' : 'En curso',
        badgeClass:
          'border border-[var(--au-brand-primary,#0ea5e9)] bg-[var(--au-brand-primary,#0ea5e9)] text-[var(--au-brand-on-primary,#050505)]',
        iconName: 'video',
      };
    case 'completed':
      return {
        key: 'completed',
        label: isPt ? 'Concluída' : 'Completada',
        badgeClass:
          'border border-[var(--au-border-strong)] bg-[var(--au-disabled-surface)] text-[var(--au-text-secondary)]',
        iconName: 'check',
      };
    case 'cancelled':
      return {
        key: 'cancelled',
        label: isPt ? 'Cancelada' : 'Cancelada',
        badgeClass:
          'border border-[var(--au-danger-border)] bg-[var(--au-danger-surface)] text-[var(--au-danger-text)]',
        iconName: 'x-circle',
      };
    case 'no_show':
      return {
        key: 'no_show',
        label: isPt ? 'Falta' : 'Ausencia',
        badgeClass:
          'border border-[var(--au-border-strong)] bg-[var(--au-disabled-surface)] text-[var(--au-text-muted)]',
        iconName: 'alert-circle',
      };
    case 'expired':
      return {
        key: 'expired',
        label: isPt ? 'Não realizada' : 'No realizada',
        badgeClass:
          'border border-[var(--au-border-strong)] bg-[var(--au-disabled-surface)] text-[var(--au-text-muted)]',
        iconName: 'clock',
      };
    case 'scheduled':
    default:
      return {
        key: 'scheduled',
        label: isPt ? 'Agendada' : 'Agendada',
        badgeClass:
          'border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)] text-[var(--au-text-primary)]',
        iconName: 'calendar',
      };
  }
}
