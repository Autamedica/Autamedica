import {
  ADMIN_COUNTRY_COOKIE,
  ADMIN_TIMEZONE_COOKIE,
  readCookieValue,
  translateAdminError,
} from './operator-context';
import { resolveClientLocale, type Locale } from '../../i18n/index';
import { isValidIanaTimeZone } from '../../i18n/patient-localization';

export interface AdminApiResult<T> {
  success: boolean;
  data?: T;
  error?: unknown;
}

function createCorrelationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `adm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Builds session context headers (`X-Admin-Timezone`, `X-Admin-Locale`, `X-Admin-Country`, `X-Correlation-Id`). */
export function buildAdminContextHeaders(
  overrides?: {
    locale?: Locale;
    timeZone?: string;
    country?: string;
    correlationId?: string;
  },
): Record<string, string> {
  const cookieHeader = typeof document !== 'undefined' ? document.cookie : '';
  const locale = overrides?.locale ?? resolveClientLocale();
  const cookieTz = readCookieValue(cookieHeader, ADMIN_TIMEZONE_COOKIE);
  let browserTz = 'UTC';
  try {
    browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    browserTz = 'UTC';
  }
  const timeZone =
    (overrides?.timeZone && isValidIanaTimeZone(overrides.timeZone) ? overrides.timeZone : null) ??
    (cookieTz && isValidIanaTimeZone(cookieTz) ? cookieTz : null) ??
    (isValidIanaTimeZone(browserTz) ? browserTz : 'UTC');
  const country =
    overrides?.country ??
    readCookieValue(cookieHeader, ADMIN_COUNTRY_COOKIE) ??
    'ALL';

  return {
    'X-Admin-Timezone': timeZone,
    'X-Admin-Locale': locale,
    'X-Admin-Country': country,
    'X-Correlation-Id': overrides?.correlationId ?? createCorrelationId(),
  };
}

/** Extract a human-readable, locale-aware error message from varied admin JSON payloads. */
export function extractAdminErrorMessage(
  err: unknown,
  fallback?: string,
  locale?: Locale,
): string {
  const activeLocale = locale ?? resolveClientLocale();
  const defaultFallback =
    fallback ??
    (activeLocale === 'pt'
      ? 'Não foi possível concluir a operação'
      : 'No se pudo completar la operación');
  return translateAdminError(err, activeLocale, defaultFallback);
}

/** Perform an authenticated cookie-bound admin JSON request with operator context headers and unwrap `{ success, data }`. */
export async function fetchAdminJson<T>(url: string, init?: RequestInit): Promise<T> {
  const contextHeaders = buildAdminContextHeaders();
  const response = await fetch(url, {
    credentials: 'include',
    cache: 'no-store',
    ...init,
    headers: {
      ...contextHeaders,
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const payload = (await response.json().catch(() => null)) as AdminApiResult<T> | null;
  if (!response.ok || !payload?.success) {
    throw new Error(extractAdminErrorMessage(payload?.error ?? payload ?? `HTTP ${response.status}`));
  }
  return payload.data as T;
}
