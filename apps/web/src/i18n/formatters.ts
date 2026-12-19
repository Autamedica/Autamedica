import type { Locale } from './index';

export interface PluralForms {
  zero?: string;
  one: string;
  other: string;
}

const INTL_LOCALE: Record<Locale, string> = {
  es: 'es-AR',
  pt: 'pt-BR',
};

const DEFAULT_CURRENCY: Record<Locale, string> = {
  es: 'ARS',
  pt: 'BRL',
};

/**
 * Formats a count using locale-aware plural rules (ES/PT) and replaces `{count}`.
 */
export function formatPlural(
  locale: Locale,
  count: number,
  forms: PluralForms,
): string {
  const formattedCount = new Intl.NumberFormat(INTL_LOCALE[locale]).format(count);
  if (count === 0 && forms.zero) {
    return forms.zero.replaceAll('{count}', formattedCount);
  }
  const rule = new Intl.PluralRules(INTL_LOCALE[locale]).select(Math.abs(count));
  const template = rule === 'one' ? forms.one : forms.other;
  return template.replaceAll('{count}', formattedCount);
}

/**
 * Formats a date using the locale's regional conventions (es-AR or pt-BR).
 */
export function formatLocalDate(
  locale: Locale,
  value: Date | string,
  options: Intl.DateTimeFormatOptions = {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  },
): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], options).format(date);
}

/**
 * Formats a monetary value using regional currency conventions (ARS in ES, BRL in PT).
 */
export function formatLocalCurrency(
  locale: Locale,
  amount: number,
  currency?: string,
): string {
  return new Intl.NumberFormat(INTL_LOCALE[locale], {
    style: 'currency',
    currency: currency ?? DEFAULT_CURRENCY[locale],
    maximumFractionDigits: 2,
  }).format(amount);
}
