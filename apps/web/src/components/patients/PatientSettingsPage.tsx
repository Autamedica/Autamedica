'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { fetchApi } from '@/lib/api-client';
import { usePatientSession } from '@/hooks/patients/usePatientSession';
import { updatePassword } from '@/lib/auth/service';
import { getClientI18n, resolveClientLocale, type Locale } from '@/i18n/index';
import {
  getClientBrowserTimeZone,
  getTimeZoneDisplayTag,
  resolvePatientLocalization,
} from '@/i18n/patient-localization';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { AuthAlert } from '@/components/auth/AuthAlert';
import { AuthButton } from '@/components/auth/AuthButton';
import { BadgeAM, CardAM, MotionProvider } from '@/components/ui';
import {
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Bell,
  Shield,
  Trash2,
  ExternalLink,
} from 'lucide-react';

type PatientSettingsCopy = ReturnType<typeof getClientI18n>['dict']['patientPortal']['settings'];

/* ------------------------------------------------------------------ */
/*  Password Change Section                                           */
/* ------------------------------------------------------------------ */

function ChangePasswordSection({ copy }: { copy: PatientSettingsCopy }) {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (newPassword.length < 6) {
      setError(copy.passwordMinError);
      return;
    }

    if (newPassword !== confirmPassword) {
      setError(copy.passwordMismatchError);
      return;
    }

    setLoading(true);
    try {
      const result = await updatePassword(newPassword);
      if (!result.ok) {
        setError(result.errorMessage ?? copy.passwordUpdateError);
        return;
      }
      setSuccess(copy.passwordUpdated);
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : copy.unexpectedError);
    } finally {
      setLoading(false);
    }
  }

  const inputClass =
    'w-full px-4 py-3 pr-12 bg-[var(--au-surface)] border-2 border-[var(--au-border-strong)] rounded-xl text-[var(--au-text-primary)] placeholder:text-[var(--au-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--au-focus-ring)] focus:border-[var(--au-brand-primary,#0ea5e9)] transition-all disabled:opacity-50';

  return (
    <CardAM variant="default" padding="md" className="p-6">
      <div className="mb-4 flex items-center gap-2.5">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)]">
          <KeyRound className="h-5 w-5 text-[var(--au-icon-rx,#0ea5e9)]" />
        </span>
        <h2 className="text-lg font-semibold text-[var(--au-text-primary)]">
          {copy.passwordSection}
        </h2>
      </div>

      {error && <div className="mb-4"><AuthAlert tone="error">{error}</AuthAlert></div>}
      {success && <div className="mb-4"><AuthAlert tone="success">{success}</AuthAlert></div>}

      <form onSubmit={handleSubmit} className="space-y-4 max-w-md">
        {/* New password */}
        <div>
          <label
            htmlFor="settings-new-pw"
            className="block text-sm font-medium text-[var(--au-text-secondary)] mb-1"
          >
            {copy.newPassword}
          </label>
          <div className="relative">
            <input
              id="settings-new-pw"
              type={showNew ? 'text' : 'password'}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
              minLength={6}
              autoComplete="new-password"
              disabled={loading}
              className={inputClass}
              placeholder={copy.newPassword}
            />
            <button
              type="button"
              onClick={() => setShowNew((v) => !v)}
              disabled={loading}
              aria-label={showNew ? copy.hidePassword : copy.showPassword}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--au-text-tertiary)] hover:text-[var(--au-text-secondary)] transition-colors"
            >
              {showNew ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Confirm password */}
        <div>
          <label
            htmlFor="settings-confirm-pw"
            className="block text-sm font-medium text-[var(--au-text-secondary)] mb-1"
          >
            {copy.confirmPassword}
          </label>
          <div className="relative">
            <input
              id="settings-confirm-pw"
              type={showConfirm ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              minLength={6}
              autoComplete="new-password"
              disabled={loading}
              className={inputClass}
              placeholder={copy.confirmPassword}
            />
            <button
              type="button"
              onClick={() => setShowConfirm((v) => !v)}
              disabled={loading}
              aria-label={showConfirm ? copy.hidePassword : copy.showPassword}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--au-text-tertiary)] hover:text-[var(--au-text-secondary)] transition-colors"
            >
              {showConfirm ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
            </button>
          </div>
          {confirmPassword && newPassword !== confirmPassword && (
            <p className="mt-1 text-xs font-medium text-[var(--au-danger-text)]">{copy.passwordMismatchError}</p>
          )}
        </div>

        <AuthButton
          type="submit"
          variant="primary"
          loading={loading}
          disabled={loading || newPassword.length < 6 || newPassword !== confirmPassword}
        >
          {copy.updatePasswordAction}
        </AuthButton>
      </form>
    </CardAM>
  );
}

/* ------------------------------------------------------------------ */
/*  Notifications Section                                             */
/* ------------------------------------------------------------------ */

function NotificationsSection({ copy }: { copy: PatientSettingsCopy }) {
  const STORAGE_KEY = 'autamedica:notification-prefs';
  const [prefs, setPrefs] = useState({ email: true, push: true });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const serverPrefs = await fetchApi<{ email: boolean; push: boolean }>('/api/patients/notification-preferences');
        if (!active) return;
        const next = { email: serverPrefs.email, push: serverPrefs.push };
        setPrefs(next);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        try {
          const cached = localStorage.getItem(STORAGE_KEY);
          if (active && cached) {
            const parsed = JSON.parse(cached) as { email?: unknown; push?: unknown };
            if (typeof parsed.email === 'boolean' && typeof parsed.push === 'boolean') {
              setPrefs({ email: parsed.email, push: parsed.push });
            }
          }
        } catch { /* Optimistic cache only; Supabase remains authoritative. */ }
      }
    };
    void load();
    return () => { active = false; };
  }, []);

  async function toggle(key: 'email' | 'push') {
    const previous = prefs;
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    setSaving(true);
    try {
      const saved = await fetchApi<{ email: boolean; push: boolean }>('/api/patients/notification-preferences', {
        method: 'PATCH',
        body: next,
      });
      const confirmed = { email: saved.email, push: saved.push };
      setPrefs(confirmed);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(confirmed));
    } catch {
      setPrefs(previous);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(previous));
    } finally {
      setSaving(false);
    }
  }

  return (
    <CardAM variant="default" padding="md" className="p-6">
      <div className="mb-4 flex items-center gap-2.5">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#ddd6fe] bg-[#f5f3ff]">
          <Bell className="h-5 w-5 text-[var(--au-icon-orders,#6d28d9)]" />
        </span>
        <h2 className="text-lg font-semibold text-[var(--au-text-primary)]">{copy.notificationsSection}</h2>
      </div>
      <div className="max-w-md space-y-4">
        <ToggleRow
          label={copy.emailNotifications}
          description={copy.emailNotificationsDesc}
          checked={prefs.email}
          onChange={() => void toggle('email')}
          disabled={saving}
        />
        <ToggleRow
          label={copy.pushNotifications}
          description={copy.pushNotificationsDesc}
          checked={prefs.push}
          onChange={() => void toggle('push')}
          disabled={saving}
        />
      </div>
    </CardAM>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
  disabled = false,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: () => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <p className="text-sm font-medium text-[var(--au-text-primary)]">{label}</p>
        <p className="text-xs text-[var(--au-text-tertiary)]">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={onChange}
        disabled={disabled}
        className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-[var(--au-focus-ring)] ${
          checked ? 'bg-[var(--au-brand-primary,#0ea5e9)]' : 'bg-[var(--au-border-strong)]'
        }`}
      >
        <span
          className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Privacy Section                                                   */
/* ------------------------------------------------------------------ */

function PrivacySection({ copy, isPt }: { copy: PatientSettingsCopy; isPt: boolean }) {
  return (
    <CardAM variant="default" padding="md" className="p-6">
      <div className="mb-4 flex items-center gap-2.5">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)]">
          <Shield className="h-5 w-5 text-[var(--au-icon-rx,#0ea5e9)]" />
        </span>
        <h2 className="text-lg font-semibold text-[var(--au-text-primary)]">
          {copy.privacySection}
        </h2>
      </div>

      <div className="max-w-md space-y-3">
        <a
          href="/patients/profile#privacy"
          className="flex min-h-11 items-center justify-between rounded-xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] px-4 py-3 text-sm font-medium text-[var(--au-text-primary)] transition-colors hover:border-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-sky-subtle,#f0f9ff)]"
        >
          {isPt ? 'Gerenciar permissões e exportar dados' : 'Gestionar permisos y exportar datos'}
          <ExternalLink className="h-4 w-4 text-[var(--au-icon-rx,#0ea5e9)]" />
        </a>
        <a
          href="/eliminacion-de-datos"
          className="flex min-h-11 items-center justify-between rounded-xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] px-4 py-3 text-sm font-medium text-[var(--au-text-primary)] transition-colors hover:border-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-sky-subtle,#f0f9ff)]"
        >
          {isPt ? 'Direitos do titular e eliminação de dados' : 'Derechos del titular y eliminación de datos'}
          <ExternalLink className="h-4 w-4 text-[var(--au-icon-rx,#0ea5e9)]" />
        </a>
        <a
          href="/privacidad"
          className="flex min-h-11 items-center justify-between rounded-xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] px-4 py-3 text-sm font-medium text-[var(--au-text-primary)] transition-colors hover:border-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-sky-subtle,#f0f9ff)]"
        >
          {copy.privacyPolicy}
          <ExternalLink className="h-4 w-4 text-[var(--au-icon-rx,#0ea5e9)]" />
        </a>
        <a
          href="/eliminar-cuenta"
          className="flex min-h-11 items-center justify-between rounded-xl border border-[var(--au-border-strong)] bg-[var(--au-bg)] px-4 py-3 text-sm font-medium text-[var(--au-text-primary)] transition-colors hover:border-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-sky-subtle,#f0f9ff)]"
        >
          {copy.requestAccountDeletion}
          <ExternalLink className="h-4 w-4 text-[var(--au-icon-rx,#0ea5e9)]" />
        </a>
      </div>
    </CardAM>
  );
}

/* ------------------------------------------------------------------ */
/*  Danger Zone                                                       */
/* ------------------------------------------------------------------ */

function DangerZoneSection({ copy }: { copy: PatientSettingsCopy }) {
  return (
    <section className="rounded-2xl border border-[var(--au-danger-border)] bg-[var(--au-danger-surface)] p-6">
      <div className="mb-4 flex items-center gap-2.5">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--au-danger-border)] bg-[var(--au-bg)]">
          <Trash2 className="h-5 w-5 text-[var(--au-icon-danger,#e5002b)]" />
        </span>
        <h2 className="text-lg font-semibold text-[var(--au-danger-text)]">{copy.dangerSection}</h2>
      </div>

      <p className="mb-4 text-sm text-[var(--au-text-secondary)]">
        {copy.dangerDescription}
      </p>

      <a
        href="/eliminar-cuenta"
        className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--au-danger-border)] bg-[var(--au-bg)] px-4 py-2.5 text-sm font-semibold text-[var(--au-danger-text)] transition-colors hover:bg-[#fee2e2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
      >
        <Trash2 className="h-4 w-4 text-[var(--au-icon-danger,#e5002b)]" />
        {copy.deleteAccountAction}
      </a>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*  Main Page                                                         */
/* ------------------------------------------------------------------ */

export default function PatientSettingsPage({ locale: localeProp }: { locale?: Locale }) {
  const { patient } = usePatientSession();
  const locale = resolveClientLocale(localeProp);
  const isPt = locale === 'pt';
  const [browserTimeZone, setBrowserTimeZone] = useState<string | null>(null);
  useEffect(() => {
    setBrowserTimeZone(getClientBrowserTimeZone());
  }, []);
  const localization = resolvePatientLocalization({
    locale,
    careCountry: patient?.careCountry ?? null,
    patientTimeZone: patient?.timezone ?? null,
    browserTimeZone,
  });
  const timeZoneTag = getTimeZoneDisplayTag(new Date(), localization.timeZone);
  const { dict } = getClientI18n(locale);
  const copy = dict.patientPortal.settings;
  return (
    <MotionProvider>
      <div className="min-h-screen bg-[var(--au-surface)]">
        {/* Hero */}
        <section className="border-b border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] px-6 pb-12 pt-10 lg:px-12">
          <div className="mx-auto max-w-7xl">
            <BadgeAM variant="primary" className="mb-5">
              <Shield className="h-3.5 w-3.5 text-[var(--au-icon-success,#00a846)]" />
              {copy.heroBadge}
            </BadgeAM>
            <h1 className="mb-3 text-4xl font-semibold leading-tight tracking-tight text-[var(--au-text-primary)] lg:text-5xl">
              {copy.heroTitle}
            </h1>
            <p className="max-w-lg text-lg text-[var(--au-text-muted)]">
              {copy.heroSubtitle}
            </p>
          </div>
        </section>

        <div className="mx-auto max-w-3xl space-y-6 px-6 pb-32 pt-6 lg:px-12">
          <CardAM variant="default" padding="md" className="p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)]">
                  <Globe className="h-5 w-5 text-[var(--au-icon-rx,#0ea5e9)]" />
                </span>
                <div>
                  <h2 className="text-lg font-semibold text-[var(--au-text-primary)]">
                    {isPt
                      ? 'Idioma, país, moeda e fuso horário'
                      : 'Idioma, país, moneda y huso horario'}
                  </h2>
                  <p className="mt-1 text-sm text-[var(--au-text-secondary)]">
                    {isPt
                      ? `País de atendimento: ${localization.careCountry === 'BR' ? 'Brasil (BRL)' : localization.careCountry === 'AR' ? 'Argentina (ARS)' : 'Não definido'} · Fuso horário: ${timeZoneTag}`
                      : `País de atención: ${localization.careCountry === 'BR' ? 'Brasil (BRL)' : localization.careCountry === 'AR' ? 'Argentina (ARS)' : 'Sin definir'} · Huso horario: ${timeZoneTag}`}
                  </p>
                </div>
              </div>
              <LanguageSwitcher currentLocale={locale} saveToProfile />
            </div>
            <div className="mt-4">
              <a
                href="/patients/profile#regional-preferences"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--au-text-primary)] underline decoration-[var(--au-brand-primary,#0ea5e9)] decoration-2 underline-offset-2 transition hover:text-[var(--au-text-secondary)]"
              >
                {isPt
                  ? 'Alterar país de atendimento ou fuso horário no perfil'
                  : 'Cambiar país de atención o huso horario en el perfil'}
                <ExternalLink className="h-3.5 w-3.5 text-[var(--au-icon-rx,#0ea5e9)]" />
              </a>
            </div>
          </CardAM>

          <a
            className="flex min-h-12 items-center justify-between rounded-2xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] p-5 font-semibold text-[var(--au-text-primary)] shadow-[var(--au-elevation-card,0_1px_3px_rgba(5,5,5,0.04))] transition hover:border-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-sky-subtle,#f0f9ff)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
            href="/auth/2fa?returnTo=/patients/settings"
          >
            <span>{copy.optionalTwoFactor}</span>
            <ExternalLink className="h-4 w-4 text-[var(--au-icon-rx,#0ea5e9)]" />
          </a>
          <ChangePasswordSection copy={copy} />
          <div id="notifications"><NotificationsSection copy={copy} /></div>
          <PrivacySection copy={copy} isPt={isPt} />
          <DangerZoneSection copy={copy} />
        </div>
      </div>
    </MotionProvider>
  );
}
