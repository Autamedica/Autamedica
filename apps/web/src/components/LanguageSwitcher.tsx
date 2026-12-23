'use client';

import { useState } from 'react';
import { fetchApi } from '@/lib/api-client';
import { getClientI18n, LOCALE_COOKIE, type Locale } from '../i18n/index';

interface Props {
  currentLocale: Locale;
  onSave?: (locale: Locale) => Promise<void>;
  saveToProfile?: boolean;
}

const LANG_LABELS: Record<Locale, string> = {
  es: 'ES',
  pt: 'PT',
};

const LANG_ATTRS: Record<Locale, string> = {
  es: 'es',
  pt: 'pt-BR',
};

function getCookieDomain(): string | undefined {
  const hostname = location.hostname;
  if (hostname === 'autamedica.com' || hostname.endsWith('.autamedica.com')) {
    return '.autamedica.com';
  }
  return undefined;
}

function hasDuplicateLocaleCookie(): boolean {
  const matches = document.cookie.match(new RegExp(`(?:^|;\\s*)${LOCALE_COOKIE}=`, 'g'));
  return (matches?.length ?? 0) > 1;
}

export function LanguageSwitcher({ currentLocale, onSave, saveToProfile = false }: Props) {
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const shouldPersist = Boolean(onSave || saveToProfile);

  const handleSwitch = async (newLocale: Locale) => {
    if (saving || (!shouldPersist && newLocale === currentLocale && !hasDuplicateLocaleCookie())) return;

    if (shouldPersist) {
      setSaving(true);
      setFailed(false);
      try {
        if (onSave) {
          await onSave(newLocale);
        } else if (saveToProfile) {
          await fetchApi('/api/patients/profile/privacy', {
            method: 'PATCH',
            body: { language: newLocale },
          });
        }
      } catch {
        setSaving(false);
        setFailed(true);
        return;
      }
    }

    const secure = location.protocol === 'https:' ? '; secure' : '';
    const maxAge = 60 * 60 * 24 * 365;
    const domain = getCookieDomain();

    if (domain) {
      // Clear any legacy host-only duplicate so the shared domain cookie wins on SSR.
      document.cookie = `${LOCALE_COOKIE}=; path=/; max-age=0; samesite=lax${secure}`;
      document.cookie = `${LOCALE_COOKIE}=${newLocale}; domain=${domain}; path=/; max-age=${maxAge}; samesite=lax${secure}`;
    } else {
      document.cookie = `${LOCALE_COOKIE}=${newLocale}; path=/; max-age=${maxAge}; samesite=lax${secure}`;
    }

    if (newLocale === currentLocale && shouldPersist) {
      setSaving(false);
      return;
    }
    window.location.reload();
  };

  const isPt = currentLocale === 'pt';

  return (
    <div
      data-language-switcher
      role="group"
      aria-label={isPt ? 'Selecionar idioma' : 'Seleccionar idioma'}
      className="inline-flex items-center gap-0.5 rounded-lg border border-[#bae6fd] bg-white p-0.5"
    >
      {(Object.keys(LANG_LABELS) as Locale[]).map((lang) => {
        const isActive = currentLocale === lang;
        return (
          <button
            key={lang}
            type="button"
            lang={LANG_ATTRS[lang]}
            disabled={saving}
            onClick={() => void handleSwitch(lang)}
            aria-pressed={isActive}
            aria-label={isPt ? `Mudar para ${LANG_LABELS[lang]}` : `Cambiar a ${LANG_LABELS[lang]}`}
            className={`min-h-[32px] min-w-[36px] rounded-md border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0ea5e9] ${
              isActive
                ? 'border-[#0ea5e9] bg-[#0ea5e9] text-[#050505] shadow-sm'
                : 'border-transparent bg-white text-[#334155] hover:bg-[#f0f9ff] hover:text-[#050505]'
            }`}
          >
            {LANG_LABELS[lang]}
          </button>
        );
      })}
      {failed && (
        <span role="alert" className="px-2 text-xs text-[var(--au-danger-text)]">
          {getClientI18n(currentLocale).dict.patientPortal.settings.localeSaveError}
        </span>
      )}
    </div>
  );
}
