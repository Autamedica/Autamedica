'use client';

import { useEffect, useState } from 'react';
import { LanguageSwitcher } from '../LanguageSwitcher';
import type { Locale } from '../../i18n/index';
import { LOCALE_COOKIE } from '../../i18n/index';
import { formatTime } from '../../lib/date-utils';

type NavItem = {
  href: string;
  es: string;
  pt: string;
};

const NAV_ITEMS: NavItem[] = [
  { href: '/admin', es: 'Inicio', pt: 'Início' },
  { href: '/admin/executive', es: 'Dirección', pt: 'Direção' },
  { href: '/admin/governance', es: 'Gobernanza', pt: 'Governança' },
  { href: '/admin/doctors', es: 'Médicos', pt: 'Médicos' },
  { href: '/admin/growth', es: 'Growth', pt: 'Growth' },
  { href: '/admin/crm', es: 'CRM', pt: 'CRM' },
  { href: '/admin/telemedicine', es: 'Telemedicina', pt: 'Telemedicina' },
  { href: '/admin/patients', es: 'Pacientes', pt: 'Pacientes' },
  { href: '/admin/clinical', es: 'Clínica', pt: 'Clínica' },
  { href: '/admin/finance', es: 'Finanzas', pt: 'Finanças' },
  { href: '/admin/investors', es: 'Inversores', pt: 'Investidores' },
];

function readLocaleCookie(): Locale {
  if (typeof document === 'undefined') return 'es';
  const match = document.cookie
    .split('; ')
    .find((row) => row.startsWith(`${LOCALE_COOKIE}=`));
  const value = match?.split('=')[1];
  return value === 'pt' ? 'pt' : 'es';
}

export function AdminPreferencesBar() {
  const [locale, setLocale] = useState<Locale>('es');
  const [pathname, setPathname] = useState<string>('');
  const [timeZone, setTimeZone] = useState<string>('UTC');
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    setLocale(readLocaleCookie());
    setPathname(window.location.pathname || '');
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
  }, []);

  const isPt = locale === 'pt';
  const intlLocale = isPt ? 'pt-BR' : 'es-AR';
  const primaryItems = NAV_ITEMS.slice(0, 4);
  const secondaryItems = NAV_ITEMS.slice(4);
  const formattedTime = formatTime(now, { locale: intlLocale, timeZone });

  const linkClass = (href: string) => {
    const active = pathname === href;
    return `shrink-0 rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0ea5e9] ${
      active
        ? 'bg-[#0ea5e9] text-white'
        : 'text-slate-700 hover:bg-sky-50 hover:text-slate-950'
    }`;
  };

  return (
    <div className="rounded-xl border border-sky-100 bg-white px-4 py-3 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav
          aria-label={isPt ? 'Navegação administrativa' : 'Navegación administrativa'}
          className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pb-0.5"
        >
          {primaryItems.map((item) => (
            <a
              key={item.href}
              href={item.href}
              aria-current={pathname === item.href ? 'page' : undefined}
              className={linkClass(item.href)}
            >
              {isPt ? item.pt : item.es}
            </a>
          ))}
          <details className="relative shrink-0">
            <summary className="cursor-pointer list-none rounded-md border border-sky-100 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-sky-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0ea5e9]">
              {isPt ? 'Mais' : 'Más'}
            </summary>
            <div className="mt-1.5 flex flex-wrap gap-1.5 rounded-lg border border-sky-100 bg-white p-2 shadow-sm">
              {secondaryItems.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  aria-current={pathname === item.href ? 'page' : undefined}
                  className={linkClass(item.href)}
                >
                  {isPt ? item.pt : item.es}
                </a>
              ))}
            </div>
          </details>
        </nav>

        <div className="flex shrink-0 flex-wrap items-center gap-3 text-xs text-slate-600">
          <div className="flex items-center gap-1.5 rounded-md border border-sky-100 bg-white px-2.5 py-1.5">
            <span className="font-semibold text-slate-700">
              {isPt ? 'Horário local' : 'Hora local'}:
            </span>
            <span className="tabular-nums text-slate-900">{formattedTime}</span>
            <span className="text-slate-500">({timeZone})</span>
          </div>
          <LanguageSwitcher currentLocale={locale} />
        </div>
      </div>
    </div>
  );
}
