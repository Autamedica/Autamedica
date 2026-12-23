/**
 * Server-side Audit Context Extractor for Admin Endpoints (Issue #1072).
 *
 * Captures UTC instant, operator identity, session timezone/locale/country,
 * and correlation ID so every admin audit log entry reconstructs exactly
 * what the operator saw and did.
 */
import type { Locale } from '../../i18n/index';
import {
  resolveAdminOperatorPreferences,
  type AdminCountryScope,
} from './operator-context';
import { isValidIanaTimeZone } from '../../i18n/patient-localization';

export interface AdminAuditContext {
  occurred_at_utc: string;
  operator_id: string | null;
  operator_role: string | null;
  operator_timezone: string;
  operator_locale: Locale;
  operator_country: AdminCountryScope;
  correlation_id: string;
}

function generateCorrelationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `adm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function extractAdminAuditContext(
  request: Request,
  locals?: {
    locale?: Locale;
    session?: { user?: { id?: string; user_metadata?: Record<string, unknown> } } | null;
  } | null,
  operatorRole: string | null = null,
): AdminAuditContext {
  const headerTz = request.headers.get('x-admin-timezone');
  const headerLocale = request.headers.get('x-admin-locale');
  const headerCountry = request.headers.get('x-admin-country');
  const rawCorrelation = request.headers.get('x-correlation-id')?.trim();
  const correlationId =
    rawCorrelation && /^[A-Za-z0-9._-]{8,128}$/.test(rawCorrelation)
      ? rawCorrelation
      : generateCorrelationId();

  const prefs = resolveAdminOperatorPreferences({
    locale: headerLocale ?? locals?.locale,
    timeZone: isValidIanaTimeZone(headerTz) ? headerTz : null,
    defaultCountry: headerCountry,
    cookieHeader: request.headers.get('cookie'),
    savedMetadata: locals?.session?.user?.user_metadata ?? null,
  });

  return {
    occurred_at_utc: new Date().toISOString(),
    operator_id: locals?.session?.user?.id ?? null,
    operator_role: operatorRole,
    operator_timezone: prefs.timeZone,
    operator_locale: prefs.locale,
    operator_country: prefs.defaultCountry,
    correlation_id: correlationId,
  };
}
