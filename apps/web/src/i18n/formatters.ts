import type { Locale } from './index';
import {
  AMBIGUOUS_SYMBOL_CURRENCIES,
  INTL_LOCALE_MAP,
  isValidIanaTimeZone,
  normalizeCurrencyCode,
} from './patient-localization';

export interface PluralForms {
  zero?: string;
  one: string;
  other: string;
}

const DEFAULT_CURRENCY: Record<Locale, string> = {
  es: 'ARS',
  pt: 'BRL',
};

/**
 * Formats a count using locale-aware plural rules (ES/PT) and replaces `{count}` / `{n}`.
 */
export function formatPlural(
  locale: Locale,
  count: number,
  forms: PluralForms,
): string {
  const intlLocale = INTL_LOCALE_MAP[locale];
  const formattedCount = new Intl.NumberFormat(intlLocale).format(count);
  const interpolate = (template: string) =>
    template
      .replaceAll('{count}', formattedCount)
      .replaceAll('{n}', formattedCount);
  if (count === 0 && forms.zero) {
    return interpolate(forms.zero);
  }
  const rule = new Intl.PluralRules(intlLocale).select(Math.abs(count));
  const template = rule === 'one' ? forms.one : forms.other;
  return interpolate(template);
}

/**
 * Formats a date using the locale's regional conventions (es-AR or pt-BR)
 * and optional explicit IANA timezone (via `options.timeZone` or the 4th `timeZone` argument).
 */
export function formatLocalDate(
  locale: Locale,
  value: Date | string,
  options: Intl.DateTimeFormatOptions = {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  },
  timeZone?: string,
): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const requestedTimeZone = timeZone ?? options.timeZone;
  const safeOptions: Intl.DateTimeFormatOptions = {
    ...options,
    timeZone:
      requestedTimeZone && isValidIanaTimeZone(requestedTimeZone)
        ? requestedTimeZone
        : undefined,
  };
  return new Intl.DateTimeFormat(INTL_LOCALE_MAP[locale], safeOptions).format(date);
}

/**
 * Formats a monetary value using regional currency conventions (ARS in ES, BRL in PT)
 * and appends the ISO 4217 code whenever the symbol alone is ambiguous (e.g. "$" for ARS/USD).
 */
export function formatLocalCurrency(
  locale: Locale,
  amount: number,
  currency?: string,
): string {
  const code = normalizeCurrencyCode(currency) ?? DEFAULT_CURRENCY[locale];
  const formatted = new Intl.NumberFormat(INTL_LOCALE_MAP[locale], {
    style: 'currency',
    currency: code,
    maximumFractionDigits: 2,
  }).format(amount);

  const needsIsoCode =
    AMBIGUOUS_SYMBOL_CURRENCIES.has(code) || (code === 'BRL' && locale !== 'pt');

  if (needsIsoCode && !formatted.toUpperCase().includes(code)) {
    return `${formatted} ${code}`;
  }

  return formatted;
}
