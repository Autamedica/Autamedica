'use client';

import { useEffect, useState } from 'react';
import { LanguageSwitcher } from '../LanguageSwitcher';
import {
  getClientI18n,
  resolveClientLocale,
  type Locale,
} from '../../i18n/index';
import {
  getAdminBreadcrumbs,
  getVisibleAdminNavItems,
  resolveActiveAdminNavItem,
} from '../../lib/admin/navigation';
import { formatTime } from '../../lib/date-utils';

export interface AdminPreferencesBarProps {
  initialLocale?: Locale;
  currentPath?: string;
  canViewExecutive?: boolean;
}

export function AdminPreferencesBar({
  initialLocale,
  currentPath = '',
  canViewExecutive = false,
}: AdminPreferencesBarProps) {
  const [locale, setLocale] = useState<Locale>(initialLocale ?? 'es');
  const [pathname, setPathname] = useState<string>(currentPath);
  const [timeZone, setTimeZone] = useState<string>('UTC');
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    setLocale(resolveClientLocale(initialLocale));
    setPathname(window.location.pathname || currentPath || '');
    try {
      const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (resolved) setTimeZone(resolved);
    } catch {
      setTimeZone('UTC');
    }
    setNow(new Date());

    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 60000);

    return () => window.clearInterval(timer);
  }, [initialLocale, currentPath]);

  const { dict } = getClientI18n(locale);
  const isPt = locale === 'pt';
  const intlLocale = isPt ? 'pt-BR' : 'es-AR';
  const formattedTime = formatTime(now, { locale: intlLocale, timeZone });

  const visibleItems = getVisibleAdminNavItems(canViewExecutive);
  const primaryItems = visibleItems.filter((item) => item.primary);
  const secondaryItems = visibleItems.filter((item) => !item.primary);
  const activeItem = resolveActiveAdminNavItem(pathname);
  const activeSecondaryItem = secondaryItems.find((item) => item.href === activeItem?.href);
  const breadcrumbs = getAdminBreadcrumbs(pathname);

  const linkClass = (href: string) => {
    const active = activeItem?.href === href;
    return `shrink-0 rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0ea5e9] ${
      active
        ? 'bg-[#0ea5e9] text-white'
        : 'text-slate-700 hover:bg-sky-50 hover:text-slate-950'
    }`;
  };

  const summaryClass = `cursor-pointer list-none rounded-md border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0ea5e9] ${
    activeSecondaryItem
      ? 'border-[#0ea5e9] bg-[#0ea5e9] text-white'
      : 'border-sky-100 bg-white text-slate-700 hover:bg-sky-50'
  }`;

  return (
    <div className="rounded-xl border border-sky-100 bg-white px-4 py-3 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav
          aria-label={dict.admin.common.navLabel}
          className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 pb-0.5"
        >
          {primaryItems.map((item) => (
            <a
              key={item.href}
              href={item.href}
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
                    href={item.href}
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

        <div className="flex shrink-0 flex-wrap items-center gap-3 text-xs text-slate-600">
          <div className="flex items-center gap-1.5 rounded-md border border-sky-100 bg-white px-2.5 py-1.5">
            <span className="font-semibold text-slate-700">
              {dict.admin.preferencesBar.localTime}:
            </span>
            <span className="tabular-nums text-slate-900">{formattedTime}</span>
            <span className="text-slate-500">({timeZone})</span>
          </div>
          <LanguageSwitcher currentLocale={locale} />
        </div>
      </div>

      {breadcrumbs.length > 1 && (
        <nav
          aria-label={dict.admin.common.breadcrumbLabel}
          className="mt-2 border-t border-sky-100 pt-2 text-xs text-slate-500"
        >
          <ol className="flex flex-wrap items-center gap-1.5">
            {breadcrumbs.map((crumb, index) => (
              <li key={crumb.href} className="inline-flex items-center gap-1.5">
                {index > 0 && <span aria-hidden="true" className="text-slate-300">/</span>}
                {crumb.current ? (
                  <span aria-current="page" className="font-semibold text-[#0ea5e9]">
                    {dict.admin.nav[crumb.key]}
                  </span>
                ) : (
                  <a
                    href={crumb.href}
                    className="font-medium text-slate-600 transition-colors hover:text-[#0ea5e9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0ea5e9]"
                  >
                    {dict.admin.nav[crumb.key]}
                  </a>
                )}
              </li>
            ))}
          </ol>
        </nav>
      )}
    </div>
  );
}
