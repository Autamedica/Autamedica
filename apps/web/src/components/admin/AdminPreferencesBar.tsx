'use client';

import { useEffect, useMemo, useState } from 'react';
import { type Locale } from '../../i18n/index';
import {
  buildAdminModuleHref,
  getAdminBreadcrumbs,
  getVisibleAdminNavItems,
  resolveActiveAdminNavItem,
} from '../../lib/admin/navigation';
import {
  ADMIN_TIMEZONE_OPTIONS,
  type AdminCountryScope,
} from '../../lib/admin/operator-context';
import { getUtcOffsetLabel } from '../../i18n/patient-localization';
import { useAdminPreferences } from '../../hooks/admin/useAdminPreferences';

export interface AdminPreferencesBarProps {
  initialLocale?: Locale;
  initialTimeZone?: string | null;
  initialCountry?: AdminCountryScope | null;
  currentPath?: string;
  canViewExecutive?: boolean;
}

export function AdminPreferencesBar({
  initialLocale,
  initialTimeZone = null,
  initialCountry = null,
  currentPath = '',
  canViewExecutive = false,
}: AdminPreferencesBarProps) {
  const {
    locale,
    timeZone,
    defaultCountry,
    dict,
    isPt,
    saving,
    saveError,
    saveSuccess,
    formatTime,
    updatePreferences,
  } = useAdminPreferences({
    initialLocale,
    initialTimeZone,
    initialCountry,
    hydrateFromServer: true,
  });

  const [pathname, setPathname] = useState<string>(currentPath);
  const [search, setSearch] = useState<string>('');
  const [now, setNow] = useState<Date | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const syncLocation = () => {
      setPathname(window.location.pathname || currentPath || '');
      setSearch(window.location.search || '');
    };
    syncLocation();
    setNow(new Date());

    window.addEventListener('popstate', syncLocation);
    const timer = window.setInterval(() => {
      setNow(new Date());
      setSearch(window.location.search || '');
    }, 30000);

    return () => {
      window.removeEventListener('popstate', syncLocation);
      window.clearInterval(timer);
    };
  }, [currentPath]);

  const formattedTime = now ? formatTime(now) : '--:--';
  const utcOffset = now ? getUtcOffsetLabel(now, timeZone) : '';

  const timeZoneOptions = useMemo(() => {
    const hasCurrent = ADMIN_TIMEZONE_OPTIONS.some((opt) => opt.value === timeZone);
    if (hasCurrent) return ADMIN_TIMEZONE_OPTIONS;
    const label = utcOffset ? `${timeZone} (${utcOffset})` : timeZone;
    return [
      {
        value: timeZone,
        labelEs: label,
        labelPt: label,
      },
      ...ADMIN_TIMEZONE_OPTIONS,
    ];
  }, [timeZone, utcOffset]);

  const visibleItems = getVisibleAdminNavItems(canViewExecutive);
  const primaryItems = visibleItems.filter((item) => item.primary);
  const secondaryItems = visibleItems.filter((item) => !item.primary);
  const activeItem = resolveActiveAdminNavItem(pathname);
  const activeSecondaryItem = secondaryItems.find((item) => item.href === activeItem?.href);
  const breadcrumbs = getAdminBreadcrumbs(pathname);

  const moduleHref = (href: string) =>
    buildAdminModuleHref(href, search, {
      tz: timeZone,
      ...(defaultCountry !== 'ALL' && !new URLSearchParams(search).get('country')
        ? { country: defaultCountry }
        : {}),
    });

  const linkClass = (href: string) => {
    const active = activeItem?.href === href;
    return `shrink-0 rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0ea5e9] ${
      active
        ? 'bg-[#0ea5e9] text-white shadow-sm'
        : 'text-slate-700 hover:bg-sky-50 hover:text-slate-950'
    }`;
  };

  const summaryClass = `cursor-pointer list-none rounded-md border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0ea5e9] ${
    activeSecondaryItem
      ? 'border-[#0ea5e9] bg-[#0ea5e9] text-white'
      : 'border-sky-100 bg-white text-slate-700 hover:bg-sky-50'
  }`;

  const handleLanguageChange = (nextLocale: Locale) => {
    if (nextLocale === locale) return;
    void updatePreferences({ locale: nextLocale }, { reloadOnLocaleChange: true });
  };

  const handleTimeZoneChange = (nextTz: string) => {
    void updatePreferences({ timeZone: nextTz }, { syncUrl: true });
  };

  const handleCountryChange = (nextCountry: AdminCountryScope) => {
    void updatePreferences({ defaultCountry: nextCountry }, { syncUrl: true });
  };

  return (
    <div className="rounded-xl border border-sky-100 bg-white px-4 py-3 shadow-sm">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        {/* Mobile active-module bar + toggle */}
        <div className="flex items-center justify-between gap-2 lg:hidden">
          <div className="flex min-w-0 items-center gap-2">
            <span className="inline-flex items-center rounded-md bg-[#0ea5e9] px-2.5 py-1 text-xs font-semibold text-white">
              {activeItem ? dict.admin.nav[activeItem.key] : dict.admin.nav.home}
            </span>
            <span className="truncate text-xs text-slate-500">
              {utcOffset ? `${formattedTime} (${utcOffset})` : formattedTime}
            </span>
          </div>
          <button
            type="button"
            aria-expanded={mobileMenuOpen}
            aria-controls="admin-mobile-nav-drawer"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="shrink-0 rounded-md border border-sky-200 bg-white px-3 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0ea5e9]"
          >
            {mobileMenuOpen
              ? dict.admin.preferencesBar.mobileMenuClose
              : dict.admin.preferencesBar.mobileMenuOpen}
          </button>
        </div>

        {/* Desktop canonical navigation */}
        <nav
          aria-label={dict.admin.common.navLabel}
          className="hidden min-w-0 flex-1 flex-wrap items-center gap-1.5 pb-0.5 lg:flex"
        >
          {primaryItems.map((item) => (
            <a
              key={item.href}
              href={moduleHref(item.href)}
              aria-current={activeItem?.href === item.href ? 'page' : undefined}
              className={linkClass(item.href)}
            >
              {dict.admin.nav[item.key]}
            </a>
          ))}
          {secondaryItems.length > 0 && (
            <details className="relative shrink-0">
              <summary className={summaryClass}>
                {activeSecondaryItem
                  ? `${dict.admin.common.more}: ${dict.admin.nav[activeSecondaryItem.key]}`
                  : dict.admin.common.more}
              </summary>
              <div className="mt-1.5 flex flex-wrap gap-1.5 rounded-lg border border-sky-100 bg-white p-2 shadow-sm sm:absolute sm:left-0 sm:z-20 sm:min-w-72">
                {secondaryItems.map((item) => (
                  <a
                    key={item.href}
                    href={moduleHref(item.href)}
                    aria-current={activeItem?.href === item.href ? 'page' : undefined}
                    className={linkClass(item.href)}
                  >
                    {dict.admin.nav[item.key]}
                  </a>
                ))}
              </div>
            </details>
          )}
        </nav>

        {/* Mobile expanded canonical navigation */}
        {mobileMenuOpen && (
          <nav
            id="admin-mobile-nav-drawer"
            aria-label={dict.admin.common.navLabel}
            className="grid grid-cols-2 gap-1.5 border-t border-sky-100 pt-2.5 lg:hidden"
          >
            {visibleItems.map((item) => (
              <a
                key={item.href}
                href={moduleHref(item.href)}
                aria-current={activeItem?.href === item.href ? 'page' : undefined}
                className={linkClass(item.href)}
              >
                {dict.admin.nav[item.key]}
              </a>
            ))}
          </nav>
        )}

        {/* Operator context controls: clock + IANA timezone + default country + ES/PT language */}
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <div
            className="flex items-center gap-1.5 rounded-md border border-sky-100 bg-white px-2.5 py-1.5"
            title={
              utcOffset
                ? `${dict.admin.preferencesBar.localTime}: ${timeZone} (${utcOffset})`
                : `${dict.admin.preferencesBar.localTime}: ${timeZone}`
            }
          >
            <span className="font-semibold text-slate-700">
              {dict.admin.preferencesBar.localTime}:
            </span>
            <span className="tabular-nums font-semibold text-slate-900">
              {formattedTime}
            </span>
            {utcOffset && <span className="text-slate-500">({utcOffset})</span>}
          </div>

          <label className="inline-flex items-center gap-1.5">
            <span className="sr-only">{dict.admin.preferencesBar.timeZoneLabel}</span>
            <select
              aria-label={dict.admin.preferencesBar.timeZoneLabel}
              value={timeZone}
              onChange={(event) => handleTimeZoneChange(event.target.value)}
              className="max-w-[210px] rounded-md border border-sky-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0ea5e9]"
            >
              {timeZoneOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {isPt ? opt.labelPt : opt.labelEs}
                </option>
              ))}
            </select>
          </label>

          <label className="inline-flex items-center gap-1.5">
            <span className="sr-only">{dict.admin.preferencesBar.countryLabel}</span>
            <select
              aria-label={dict.admin.preferencesBar.countryLabel}
              value={defaultCountry}
              onChange={(event) =>
                handleCountryChange(event.target.value as AdminCountryScope)
              }
              className="rounded-md border border-sky-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0ea5e9]"
            >
              <option value="ALL">{dict.admin.preferencesBar.countryAll}</option>
              <option value="BR">{dict.admin.countries.BR}</option>
              <option value="AR">{dict.admin.countries.AR}</option>
            </select>
          </label>

          <div
            data-language-switcher
            role="group"
            aria-label={dict.admin.preferencesBar.languageLabel}
            className="inline-flex items-center gap-0.5 rounded-lg border border-sky-200 bg-white p-0.5"
          >
            {(['es', 'pt'] as const).map((lang) => {
              const isActive = locale === lang;
              return (
                <button
                  key={lang}
                  type="button"
                  lang={lang === 'pt' ? 'pt-BR' : 'es'}
                  onClick={() => handleLanguageChange(lang)}
                  aria-pressed={isActive}
                  aria-label={`${dict.admin.preferencesBar.languageLabel}: ${lang.toUpperCase()}`}
                  className={`min-h-[30px] min-w-[34px] rounded-md border px-2 py-1 text-[11px] font-bold uppercase tracking-wider transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0ea5e9] ${
                    isActive
                      ? 'border-[#0ea5e9] bg-[#0ea5e9] text-white shadow-sm'
                      : 'border-transparent bg-white text-slate-700 hover:bg-sky-50 hover:text-slate-950'
                  }`}
                >
                  {lang.toUpperCase()}
                </button>
              );
            })}
          </div>

          {saving && (
            <span role="status" className="text-[11px] text-sky-700">
              {dict.admin.preferencesBar.saving}
            </span>
          )}
          {!saving && saveSuccess && (
            <span role="status" className="text-[11px] text-sky-700">
              {dict.admin.preferencesBar.saved}
            </span>
          )}
          {!saving && saveError && (
            <span role="alert" className="text-[11px] text-rose-700">
              {saveError}
            </span>
          )}
        </div>
      </div>

      {/* Breadcrumbs + context hint */}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-sky-100 pt-2 text-xs text-slate-500">
        {breadcrumbs.length > 1 ? (
          <nav aria-label={dict.admin.common.breadcrumbLabel}>
            <ol className="flex flex-wrap items-center gap-1.5">
              {breadcrumbs.map((crumb, index) => (
                <li key={crumb.href} className="inline-flex items-center gap-1.5">
                  {index > 0 && (
                    <span aria-hidden="true" className="text-slate-300">
                      /
                    </span>
                  )}
                  {crumb.current ? (
                    <span aria-current="page" className="font-semibold text-[#0ea5e9]">
                      {dict.admin.nav[crumb.key]}
                    </span>
                  ) : (
                    <a
                      href={moduleHref(crumb.href)}
                      className="font-medium text-slate-600 transition-colors hover:text-[#0ea5e9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0ea5e9]"
                    >
                      {dict.admin.nav[crumb.key]}
                    </a>
                  )}
                </li>
              ))}
            </ol>
          </nav>
        ) : (
          <span className="font-semibold text-[#0ea5e9]">{dict.admin.nav.home}</span>
        )}
        <span className="text-[11px] text-slate-500">
          {dict.admin.preferencesBar.localeVsCountryHint}
        </span>
      </div>
    </div>
  );
}
