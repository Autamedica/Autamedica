'use client';

import type { Locale } from '../i18n/index';
import { LOCALE_COOKIE } from '../i18n/index';

interface Props {
  currentLocale: Locale;
}

const LANG_LABELS: Record<Locale, string> = {
  es: 'ES',
  pt: 'PT',
};

export function LanguageSwitcher({ currentLocale }: Props) {
  const handleSwitch = (newLocale: Locale) => {
    if (newLocale === currentLocale) return;
    const secure = location.protocol === 'https:' ? '; secure' : '';
    const maxAge = 60 * 60 * 24 * 365;
    document.cookie = `${LOCALE_COOKIE}=${newLocale}; path=/; max-age=${maxAge}; samesite=lax${secure}`;
    window.location.reload();
  };

  const isPt = currentLocale === 'pt';

  return (
    <div
      role="group"
      aria-label={isPt ? 'Selecionar idioma' : 'Seleccionar idioma'}
      className="flex items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-50 p-0.5"
    >
      {(Object.keys(LANG_LABELS) as Locale[]).map((lang) => (
        <button
          key={lang}
          type="button"
          onClick={() => handleSwitch(lang)}
          aria-pressed={currentLocale === lang}
          aria-label={isPt ? `Mudar para ${LANG_LABELS[lang]}` : `Cambiar a ${LANG_LABELS[lang]}`}
          className={`min-h-[32px] min-w-[36px] rounded-md px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0ea5e9] ${
            currentLocale === lang
              ? 'bg-[#0ea5e9] text-[#050505] shadow-sm'
              : 'text-slate-700 hover:bg-white hover:text-slate-950'
          }`}
        >
          {LANG_LABELS[lang]}
        </button>
      ))}
    </div>
  );
}
