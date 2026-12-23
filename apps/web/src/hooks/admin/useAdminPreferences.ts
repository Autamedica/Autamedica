'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  getClientI18n,
  LOCALE_COOKIE,
  resolveClientLocale,
  type Locale,
} from '../../i18n/index';
import {
  getClientBrowserTimeZone,
  getTimeZoneDisplayTag,
  isValidIanaTimeZone,
} from '../../i18n/patient-localization';
import {
  ADMIN_COUNTRY_COOKIE,
  ADMIN_PREFS_CHANGED_EVENT,
  ADMIN_PREFS_STORAGE_KEY,
  ADMIN_TIMEZONE_COOKIE,
  formatAdminCurrency,
  formatAdminCurrencyMinor,
  formatAdminDate,
  formatAdminDateTime,
  formatAdminDualDateTime,
  formatAdminNumber,
  formatAdminTime,
  getAdminIntlLocale,
  normalizeAdminCountry,
  normalizeAdminLocale,
  readCookieValue,
  resolveAdminOperatorPreferences,
  syncAdminUrlParams,
  translateAdminError,
  type AdminCountryScope,
  type AdminOperatorPreferences,
  type FormatAdminDateTimeOptions,
} from '../../lib/admin/operator-context';
import { buildAdminContextHeaders } from '../../lib/admin/admin-fetch';

function getCookieDomain(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  const hostname = window.location.hostname;
  if (hostname === 'autamedica.com' || hostname.endsWith('.autamedica.com')) {
    return '.autamedica.com';
  }
  return undefined;
}

function writePreferenceCookie(name: string, value: string): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const secure = window.location.protocol === 'https:' ? '; secure' : '';
  const maxAge = 60 * 60 * 24 * 365;
  const domain = getCookieDomain();
  const encoded = encodeURIComponent(value);
  if (domain) {
    document.cookie = `${name}=; path=/; max-age=0; samesite=lax${secure}`;
    document.cookie = `${name}=${encoded}; domain=${domain}; path=/; max-age=${maxAge}; samesite=lax${secure}`;
  } else {
    document.cookie = `${name}=${encoded}; path=/; max-age=${maxAge}; samesite=lax${secure}`;
  }
}

function readStoredPreferences(): Partial<AdminOperatorPreferences> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(ADMIN_PREFS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return {
      locale: normalizeAdminLocale(parsed.locale) ?? undefined,
      timeZone:
        typeof parsed.timeZone === 'string' && isValidIanaTimeZone(parsed.timeZone)
          ? parsed.timeZone.trim()
          : undefined,
      defaultCountry: normalizeAdminCountry(parsed.defaultCountry) ?? undefined,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : undefined,
    };
  } catch {
    return {};
  }
}

function writeStoredPreferences(prefs: AdminOperatorPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ADMIN_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors in restricted browsing contexts.
  }
  writePreferenceCookie(LOCALE_COOKIE, prefs.locale);
  writePreferenceCookie(ADMIN_TIMEZONE_COOKIE, prefs.timeZone);
  writePreferenceCookie(ADMIN_COUNTRY_COOKIE, prefs.defaultCountry);
}

function broadcastPreferences(prefs: AdminOperatorPreferences): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<AdminOperatorPreferences>(ADMIN_PREFS_CHANGED_EVENT, {
      detail: prefs,
    }),
  );
}

export interface UseAdminPreferencesOptions {
  initialLocale?: Locale;
  initialTimeZone?: string | null;
  initialCountry?: AdminCountryScope | null;
  hydrateFromServer?: boolean;
}

export function useAdminPreferences(options: UseAdminPreferencesOptions = {}) {
  const {
    initialLocale,
    initialTimeZone = null,
    initialCountry = null,
    hydrateFromServer = false,
  } = options;

  const [prefs, setPrefs] = useState<AdminOperatorPreferences>(() =>
    resolveAdminOperatorPreferences({
      locale: initialLocale,
      timeZone: initialTimeZone,
      defaultCountry: initialCountry,
    }),
  );
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);

  // Client-side hydration from URL override -> saved storage -> cookies -> browser TZ.
  useEffect(() => {
    const cookieHeader = typeof document !== 'undefined' ? document.cookie : '';
    const stored = readStoredPreferences();
    const urlParams =
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search)
        : new URLSearchParams();
    const urlTz = urlParams.get('tz');
    const urlCountry = urlParams.get('country');
    const browserTz = getClientBrowserTimeZone();

    const resolved = resolveAdminOperatorPreferences({
      locale: resolveClientLocale(initialLocale ?? stored.locale),
      timeZone:
        (urlTz && isValidIanaTimeZone(urlTz) ? urlTz : null) ??
        (initialTimeZone && isValidIanaTimeZone(initialTimeZone) ? initialTimeZone : null) ??
        readCookieValue(cookieHeader, ADMIN_TIMEZONE_COOKIE) ??
        stored.timeZone ??
        browserTz,
      defaultCountry:
        normalizeAdminCountry(urlCountry) ??
        initialCountry ??
        normalizeAdminCountry(readCookieValue(cookieHeader, ADMIN_COUNTRY_COOKIE)) ??
        stored.defaultCountry,
      cookieHeader,
      browserTimeZone: browserTz,
      updatedAt: stored.updatedAt ?? null,
    });

    setPrefs(resolved);
  }, [initialLocale, initialTimeZone, initialCountry]);

  // Optional authoritative sync from `/api/admin/preferences` (typically driven by AdminPreferencesBar).
  useEffect(() => {
    if (!hydrateFromServer) return;
    const controller = new AbortController();

    void (async () => {
      try {
        const res = await fetch('/api/admin/preferences', {
          credentials: 'include',
          cache: 'no-store',
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) return;
        const json = (await res.json().catch(() => null)) as {
          success?: boolean;
          data?: Partial<AdminOperatorPreferences>;
        } | null;
        if (!json?.success || !json.data || controller.signal.aborted) return;

        const urlParams = new URLSearchParams(window.location.search);
        const urlTz = urlParams.get('tz');
        const next = resolveAdminOperatorPreferences({
          locale: json.data.locale ?? initialLocale,
          timeZone:
            (urlTz && isValidIanaTimeZone(urlTz) ? urlTz : null) ??
            json.data.timeZone ??
            initialTimeZone,
          defaultCountry: json.data.defaultCountry ?? initialCountry,
          cookieHeader: document.cookie,
          browserTimeZone: getClientBrowserTimeZone(),
          updatedAt: json.data.updatedAt ?? null,
        });
        setPrefs(next);
        writeStoredPreferences(next);
        broadcastPreferences(next);
      } catch {
        // Non-blocking: cookie + browser fallback remains active.
      }
    })();

    return () => controller.abort();
  }, [hydrateFromServer, initialLocale, initialTimeZone, initialCountry]);

  // Keep all mounted admin islands synchronized when operator updates preferences.
  useEffect(() => {
    const onCustomEvent = (event: Event) => {
      const detail = (event as CustomEvent<AdminOperatorPreferences>).detail;
      if (!detail) return;
      setPrefs((current) =>
        current.locale === detail.locale &&
        current.timeZone === detail.timeZone &&
        current.defaultCountry === detail.defaultCountry
          ? current
          : detail,
      );
    };

    const onStorage = (event: StorageEvent) => {
      if (event.key !== ADMIN_PREFS_STORAGE_KEY || !event.newValue) return;
      const stored = readStoredPreferences();
      setPrefs((current) => ({
        locale: stored.locale ?? current.locale,
        timeZone: stored.timeZone ?? current.timeZone,
        defaultCountry: stored.defaultCountry ?? current.defaultCountry,
        updatedAt: stored.updatedAt ?? current.updatedAt,
      }));
    };

    window.addEventListener(ADMIN_PREFS_CHANGED_EVENT, onCustomEvent);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(ADMIN_PREFS_CHANGED_EVENT, onCustomEvent);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const updatePreferences = useCallback(
    async (
      patch: Partial<Pick<AdminOperatorPreferences, 'locale' | 'timeZone' | 'defaultCountry'>>,
      opts: { reloadOnLocaleChange?: boolean; syncUrl?: boolean } = {},
    ): Promise<AdminOperatorPreferences> => {
      const next: AdminOperatorPreferences = {
        locale: normalizeAdminLocale(patch.locale) ?? prefs.locale,
        timeZone:
          patch.timeZone && isValidIanaTimeZone(patch.timeZone)
            ? patch.timeZone.trim()
            : prefs.timeZone,
        defaultCountry: normalizeAdminCountry(patch.defaultCountry) ?? prefs.defaultCountry,
        updatedAt: new Date().toISOString(),
      };

      const localeChanged = next.locale !== prefs.locale;
      setPrefs(next);
      writeStoredPreferences(next);
      broadcastPreferences(next);

      if (opts.syncUrl) {
        syncAdminUrlParams(
          {
            tz: next.timeZone,
            ...(patch.defaultCountry ? { country: next.defaultCountry === 'ALL' ? null : next.defaultCountry } : {}),
          },
          { replace: true },
        );
      }

      setSaving(true);
      setSaveError(null);
      setSaveSuccess(false);
      try {
        const res = await fetch('/api/admin/preferences', {
          method: 'PUT',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...buildAdminContextHeaders({
              locale: next.locale,
              timeZone: next.timeZone,
              country: next.defaultCountry,
            }),
          },
          body: JSON.stringify({
            locale: next.locale,
            timeZone: next.timeZone,
            defaultCountry: next.defaultCountry,
          }),
        });
        const json = (await res.json().catch(() => null)) as {
          success?: boolean;
          data?: AdminOperatorPreferences;
          error?: unknown;
        } | null;
        if (!res.ok || !json?.success) {
          setSaveError(translateAdminError(json?.error ?? `HTTP ${res.status}`, next.locale));
        } else {
          setSaveSuccess(true);
          if (json.data) {
            setPrefs(json.data);
            writeStoredPreferences(json.data);
            broadcastPreferences(json.data);
          }
        }
      } catch (err) {
        setSaveError(translateAdminError(err, next.locale));
      } finally {
        setSaving(false);
        if (localeChanged && opts.reloadOnLocaleChange) {
          window.location.reload();
        }
      }

      return next;
    },
    [prefs],
  );

  const { dict } = useMemo(() => getClientI18n(prefs.locale), [prefs.locale]);
  const isPt = prefs.locale === 'pt';
  const intlLocale = getAdminIntlLocale(prefs.locale);
  const timeZoneTag = useMemo(
    () => getTimeZoneDisplayTag(new Date(), prefs.timeZone),
    [prefs.timeZone],
  );

  const formatDateTime = useCallback(
    (
      value: Date | string | number | null | undefined,
      formatOpts?: FormatAdminDateTimeOptions,
    ) => formatAdminDateTime(value, prefs, formatOpts),
    [prefs],
  );

  const formatDate = useCallback(
    (
      value: Date | string | number | null | undefined,
      formatOpts?: { emptyLabel?: string; numeric?: boolean },
    ) => formatAdminDate(value, prefs, formatOpts),
    [prefs],
  );

  const formatTime = useCallback(
    (
      value: Date | string | number | null | undefined,
      formatOpts?: { includeSeconds?: boolean; emptyLabel?: string },
    ) => formatAdminTime(value, prefs, formatOpts),
    [prefs],
  );

  const formatDualDateTime = useCallback(
    (
      value: Date | string | number | null | undefined,
      recordContext?: { timeZone?: string | null; country?: string | null; includeSeconds?: boolean },
    ) => formatAdminDualDateTime(value, prefs, recordContext),
    [prefs],
  );

  const formatCurrency = useCallback(
    (amount: number | null | undefined, currency?: string | null) =>
      formatAdminCurrency(amount, prefs.locale, currency),
    [prefs.locale],
  );

  const formatCurrencyMinor = useCallback(
    (amountMinor: number | null | undefined, currency?: string | null) =>
      formatAdminCurrencyMinor(amountMinor, prefs.locale, currency),
    [prefs.locale],
  );

  const formatNumber = useCallback(
    (value: number | null | undefined, formatOpts?: Intl.NumberFormatOptions) =>
      formatAdminNumber(value, prefs.locale, formatOpts),
    [prefs.locale],
  );

  const translateStatus = useCallback(
    (status: string | null | undefined): string => {
      if (!status) return '—';
      const normalized = status.trim().toLowerCase();
      const map = dict.admin.statuses as Record<string, string>;
      return map[normalized] ?? status;
    },
    [dict],
  );

  const translateError = useCallback(
    (err: unknown, fallback?: string) => translateAdminError(err, prefs.locale, fallback),
    [prefs.locale],
  );

  return {
    prefs,
    locale: prefs.locale,
    timeZone: prefs.timeZone,
    defaultCountry: prefs.defaultCountry,
    timeZoneTag,
    intlLocale,
    isPt,
    dict,
    saving,
    saveError,
    saveSuccess,
    updatePreferences,
    formatDateTime,
    formatDate,
    formatTime,
    formatDualDateTime,
    formatCurrency,
    formatCurrencyMinor,
    formatNumber,
    translateStatus,
    translateError,
  };
}
