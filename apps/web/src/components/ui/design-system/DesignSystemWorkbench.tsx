'use client';

import { useEffect, useState } from 'react';
import type { FormEvent, JSX, KeyboardEvent } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Globe,
  Link2,
  Monitor,
  Moon,
  Play,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
} from 'lucide-react';
import { motionDuration, motionEasing } from '@autamedica/ui';
import { getI18n, LOCALE_COOKIE, type Locale } from '@/i18n/index';
import { BadgeAM } from '../BadgeAM';
import { ButtonAM } from '../ButtonAM';
import { InputAM } from '../InputAM';
import { SkeletonDashboard } from '../Skeleton';
import { StateFeedback } from '../StateFeedback';
import {
  MotionProvider,
  MotionStatePanel,
} from '../motion/MotionPrimitives';
import { FlowPrototypes } from './FlowPrototypes';

type StateMatrixTab =
  | 'loading'
  | 'skeleton'
  | 'empty'
  | 'error'
  | 'success'
  | 'validation'
  | 'disabled'
  | 'offlineForbidden';

const STATE_TAB_ORDER: readonly StateMatrixTab[] = [
  'loading',
  'skeleton',
  'empty',
  'error',
  'success',
  'validation',
  'disabled',
  'offlineForbidden',
];

const SEMANTIC_SWATCHES = [
  { token: '--au-bg', label: 'Background', hex: '#FFFFFF', contrast: 'Base' },
  { token: '--au-surface', label: 'Surface', hex: '#F8FBFF', contrast: 'Subtle' },
  { token: '--au-text-primary', label: 'Text Primary', hex: '#050505', contrast: '20.3:1 AA+' },
  { token: '--au-text-secondary', label: 'Text Secondary', hex: '#334155', contrast: '10.3:1 AA+' },
  { token: '--au-accent', label: 'Brand Sky', hex: '#0EA5E9', contrast: '3.0:1 UI' },
  { token: '--au-accent-text', label: 'Accessible CTA', hex: '#0369A1', contrast: '5.9:1 AA' },
  { token: '--au-success-text', label: 'Success Text', hex: '#15803D', contrast: '5.0:1 AA' },
  { token: '--au-danger-text', label: 'Danger Text', hex: '#B91C1C', contrast: '6.4:1 AA' },
  { token: '--au-warning-text', label: 'Warning Text', hex: '#92400E', contrast: '7.1:1 AA' },
] as const;

const MOTION_PRESET_ROWS = [
  {
    key: 'micro' as const,
    cssDurationVar: '--au-duration-fast',
    duration: motionDuration.fast.css,
    easing: motionEasing.standard.css,
  },
  {
    key: 'feedback' as const,
    cssDurationVar: '--au-duration-base',
    duration: motionDuration.base.css,
    easing: motionEasing.standard.css,
  },
  {
    key: 'stateSwap' as const,
    cssDurationVar: '--au-duration-moderate',
    duration: motionDuration.moderate.css,
    easing: motionEasing.standard.css,
  },
  {
    key: 'editorial' as const,
    cssDurationVar: '--au-duration-slow',
    duration: motionDuration.slow.css,
    easing: motionEasing.editorial.css,
  },
] as const;

const CODE_CONNECT_ROWS = [
  {
    component: 'ButtonAM',
    file: 'apps/web/src/components/ui/figma/ButtonAM.figma.tsx',
    placeholder: '<FIGMA_BUTTON_AM>',
    coverage: 'variant, size, fullWidth, loading, disabled, disabledReason, locale (ES/PT)',
  },
  {
    component: 'InputAM',
    file: 'apps/web/src/components/ui/figma/InputAM.figma.tsx',
    placeholder: '<FIGMA_INPUT_AM>',
    coverage: 'label, hint, error, success, required, disabled, locale (ES/PT)',
  },
  {
    component: 'StateFeedback',
    file: 'apps/web/src/components/ui/figma/StateFeedback.figma.tsx',
    placeholder: '<FIGMA_STATE_FEEDBACK>',
    coverage: 'kind (6), compact, animate, reducedMotion, action, locale (ES/PT)',
  },
  {
    component: 'Skeleton / SkeletonDashboard',
    file: 'apps/web/src/components/ui/figma/Skeleton.figma.tsx',
    placeholder: '<FIGMA_SKELETON>',
    coverage: 'Skeleton, SkeletonCard, SkeletonDashboard, circle, locale (ES/PT)',
  },
  {
    component: 'DesignSystemWorkbench / FlowPrototypes',
    file: 'apps/web/src/components/ui/figma/DesignSystemWorkbench.figma.tsx',
    placeholder: '<FIGMA_WORKBENCH>',
    coverage: 'initialLocale (ES/PT), initialTheme, initialViewport, initialReducedMotion, initialFlow',
  },
] as const;

export interface DesignSystemWorkbenchProps {
  initialLocale?: Locale;
  initialTheme?: 'light' | 'dark';
  initialViewport?: 'desktop' | 'mobile';
  initialReducedMotion?: boolean;
}

export function DesignSystemWorkbench({
  initialLocale = 'es',
  initialTheme = 'light',
  initialViewport = 'desktop',
  initialReducedMotion = false,
}: DesignSystemWorkbenchProps): JSX.Element {
  const [locale, setLocale] = useState<Locale>(initialLocale);
  const [theme, setTheme] = useState<'light' | 'dark'>(initialTheme);
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>(initialViewport);
  const [reducedMotion, setReducedMotion] = useState<boolean>(initialReducedMotion);
  const [motionReplayTick, setMotionReplayTick] = useState<number>(0);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [activeStateTab, setActiveStateTab] = useState<StateMatrixTab>('error');
  const [retryCount, setRetryCount] = useState(0);
  const [recovered, setRecovered] = useState(false);

  // Interactive validation sandbox state
  const [formEmail, setFormEmail] = useState('');
  const [formDoc, setFormDoc] = useState('');
  const [formEmailError, setFormEmailError] = useState<string | null>(null);
  const [formDocError, setFormDocError] = useState<string | null>(null);
  const [formSaved, setFormSaved] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const queryLang = params.get('lang');
    if (queryLang === 'es' || queryLang === 'pt') {
      setLocale(queryLang);
      return;
    }
    const cookieMatch = document.cookie.match(/au-locale=([^;]+)/);
    const cookieLocale = cookieMatch?.[1]?.trim();
    if (cookieLocale === 'es' || cookieLocale === 'pt') {
      setLocale(cookieLocale);
    }
  }, []);

  const { dict } = getI18n(locale);
  const ds = dict.ui.designSystem;
  const states = dict.ui.states;
  const forms = dict.ui.forms;

  const handleLocaleChange = (nextLocale: Locale) => {
    setLocale(nextLocale);
    if (typeof document !== 'undefined') {
      document.cookie = `${LOCALE_COOKIE}=${nextLocale}; path=/; max-age=31536000; samesite=lax`;
    }
  };

  const handleCopyToken = (token: string) => {
    setCopiedToken(token);
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(`var(${token})`);
    }
  };

  const handleStateTabKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % STATE_TAB_ORDER.length;
    else if (event.key === 'ArrowLeft')
      nextIndex = (index - 1 + STATE_TAB_ORDER.length) % STATE_TAB_ORDER.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = STATE_TAB_ORDER.length - 1;

    if (nextIndex !== null) {
      event.preventDefault();
      const nextTab = STATE_TAB_ORDER[nextIndex];
      setActiveStateTab(nextTab);
      document.getElementById(`ds-state-tab-${nextTab}`)?.focus();
    }
  };

  const handleValidationSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formEmail.trim());
    const digits = formDoc.replace(/\D/g, '');
    const docOk = locale === 'pt' ? digits.length === 11 : digits.length >= 7 && digits.length <= 8;

    setFormEmailError(emailOk ? null : forms.invalidEmail);
    setFormDocError(docOk ? null : forms.invalidDocument);
    setFormSaved(emailOk && docOk);
  };

  const isSubmitDisabled = !formEmail.trim() && !formDoc.trim();

  return (
    <MotionProvider forceReducedMotion={reducedMotion}>
      <div
        data-au-theme={theme}
        data-motion-mode={reducedMotion ? 'reduced' : 'standard'}
        lang={locale === 'pt' ? 'pt-BR' : 'es-AR'}
        className="min-h-screen bg-[var(--au-bg)] text-[var(--au-text-primary)] transition-colors motion-reduce:transition-none"
      >
        <a href="#ds-main" className="skip-nav">
          {ds.skipToContent}
        </a>

        {/* Hero Header */}
        <header className="border-b border-[var(--au-border)] bg-[var(--au-surface)] px-4 py-10 sm:px-6 lg:px-10">
          <div className="mx-auto max-w-6xl space-y-4">
            <BadgeAM variant="primary" dot>
              {ds.badge}
            </BadgeAM>
            <h1 className="font-heading text-3xl font-bold tracking-tight text-[var(--au-text-primary)] sm:text-4xl">
              {ds.title}
            </h1>
            <p className="max-w-3xl text-base leading-relaxed text-[var(--au-text-secondary)]">
              {ds.subtitle}
            </p>
          </div>
        </header>

        {/* Sticky Controls + Section Navigation */}
        <nav
          aria-label={ds.controlsLabel}
          className="sticky top-0 z-30 border-b border-[var(--au-border)] bg-[var(--au-bg)]/95 px-4 py-3 backdrop-blur-md sm:px-6 lg:px-10"
        >
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  ['#tokens', ds.nav.tokens],
                  ['#components', ds.nav.components],
                  ['#states', ds.nav.states],
                  ['#motion', ds.nav.motion],
                  ['#prototypes', ds.nav.prototypes],
                  ['#code-connect', ds.nav.codeConnect],
                  ['#accessibility', ds.nav.accessibility],
                ] as const
              ).map(([href, label]) => (
                <a
                  key={href}
                  href={href}
                  className="inline-flex min-h-[40px] items-center rounded-lg px-3 py-1.5 text-xs font-semibold text-[var(--au-text-secondary)] transition-colors hover:bg-[var(--au-surface-hover)] hover:text-[var(--au-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
                >
                  {label}
                </a>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* ES / PT Switcher */}
              <div
                role="group"
                aria-label={dict.language.switchTo}
                className="inline-flex rounded-xl border border-[var(--au-border-strong)] bg-[var(--au-surface)] p-0.5"
              >
                {(['es', 'pt'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    aria-pressed={locale === lang}
                    onClick={() => handleLocaleChange(lang)}
                    className={`inline-flex min-h-[38px] min-w-[44px] items-center justify-center gap-1 rounded-lg px-3 text-xs font-bold uppercase transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] ${
                      locale === lang
                        ? 'bg-[var(--au-accent-text)] text-white'
                        : 'text-[var(--au-text-secondary)] hover:text-[var(--au-text-primary)]'
                    }`}
                  >
                    <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{lang.toUpperCase()}</span>
                  </button>
                ))}
              </div>

              {/* Light / Clinical Dark Switcher */}
              <button
                type="button"
                aria-pressed={theme === 'dark'}
                onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--au-border-strong)] bg-[var(--au-surface)] px-3.5 text-xs font-semibold text-[var(--au-text-primary)] hover:bg-[var(--au-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
              >
                {theme === 'dark' ? (
                  <Sun className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Moon className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{theme === 'dark' ? ds.themeLight : ds.themeDark}</span>
              </button>

              {/* Mobile / Desktop Preview Switcher */}
              <button
                type="button"
                aria-pressed={viewport === 'mobile'}
                onClick={() =>
                  setViewport((prev) => (prev === 'desktop' ? 'mobile' : 'desktop'))
                }
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--au-border-strong)] bg-[var(--au-surface)] px-3.5 text-xs font-semibold text-[var(--au-text-primary)] hover:bg-[var(--au-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
              >
                {viewport === 'mobile' ? (
                  <Monitor className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Smartphone className="h-4 w-4" aria-hidden="true" />
                )}
                <span>
                  {viewport === 'mobile' ? ds.viewportDesktop : ds.viewportMobile}
                </span>
              </button>

              {/* Reduced Motion Switcher */}
              <button
                type="button"
                aria-pressed={reducedMotion}
                onClick={() => setReducedMotion((prev) => !prev)}
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] ${
                  reducedMotion
                    ? 'border-[var(--au-accent-text)] bg-[var(--au-accent-text)] text-white'
                    : 'border-[var(--au-border-strong)] bg-[var(--au-surface)] text-[var(--au-text-primary)] hover:bg-[var(--au-surface-hover)]'
                }`}
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>
                  {reducedMotion ? ds.reducedMotionOn : ds.reducedMotionOff}
                </span>
              </button>
            </div>
          </div>
        </nav>

        <main id="ds-main" className="mx-auto max-w-6xl space-y-14 px-4 py-10 sm:px-6 lg:px-10">
          {/* Live copy status announcement */}
          <div role="status" aria-live="polite" className="sr-only">
            {copiedToken ? `${ds.copiedToken}: var(${copiedToken})` : ''}
          </div>

          {/* Section 1: Semantic Tokens */}
          <section id="tokens" aria-labelledby="tokens-heading" className="space-y-5">
            <div>
              <h2
                id="tokens-heading"
                className="font-heading text-2xl font-bold text-[var(--au-text-primary)]"
              >
                {ds.sections.tokensTitle}
              </h2>
              <p className="mt-1 text-sm text-[var(--au-text-secondary)]">
                {ds.sections.tokensSubtitle}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {SEMANTIC_SWATCHES.map((swatch) => {
                const isCopied = copiedToken === swatch.token;
                return (
                  <button
                    key={swatch.token}
                    type="button"
                    onClick={() => handleCopyToken(swatch.token)}
                    className="flex min-h-[72px] items-center justify-between gap-3 rounded-2xl border border-[var(--au-border-strong)] bg-[var(--au-surface)] p-3.5 text-left transition-colors hover:bg-[var(--au-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <span
                        className="h-11 w-11 shrink-0 rounded-xl border border-[var(--au-border-strong)]"
                        style={{ backgroundColor: `var(${swatch.token})` }}
                        aria-hidden="true"
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-[var(--au-text-primary)]">
                          {swatch.label}
                        </span>
                        <span className="block truncate font-mono text-xs text-[var(--au-text-muted)]">
                          {swatch.token} · {swatch.hex}
                        </span>
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-[var(--au-info-text)]">
                      <span>{swatch.contrast}</span>
                      {isCopied ? (
                        <Check className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Copy className="h-4 w-4" aria-hidden="true" />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Section 2: Components & Validation */}
          <section id="components" aria-labelledby="components-heading" className="space-y-5">
            <div>
              <h2
                id="components-heading"
                className="font-heading text-2xl font-bold text-[var(--au-text-primary)]"
              >
                {ds.sections.componentsTitle}
              </h2>
              <p className="mt-1 text-sm text-[var(--au-text-secondary)]">
                {ds.sections.componentsSubtitle}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {/* Buttons & Badges */}
              <div className="space-y-5 rounded-2xl border border-[var(--au-border-strong)] bg-[var(--au-surface)] p-5">
                <div className="flex flex-wrap items-center gap-3">
                  <ButtonAM variant="primary" locale={locale}>
                    {forms.submit}
                  </ButtonAM>
                  <ButtonAM variant="secondary" locale={locale}>
                    {forms.reset}
                  </ButtonAM>
                  <ButtonAM variant="ghost" locale={locale}>
                    {dict.common.backToHome}
                  </ButtonAM>
                  <ButtonAM variant="danger" locale={locale}>
                    {ds.prototypes.videoEndCall}
                  </ButtonAM>
                </div>

                <div className="flex flex-wrap items-start gap-3">
                  <ButtonAM variant="primary" loading locale={locale}>
                    {forms.submit}
                  </ButtonAM>
                  <ButtonAM
                    variant="primary"
                    disabled
                    locale={locale}
                    disabledReason={states.disabledReason}
                  >
                    {forms.submit}
                  </ButtonAM>
                </div>

                <div className="flex flex-wrap gap-2 pt-2">
                  <BadgeAM variant="primary" dot>
                    {dict.roles.patient.label}
                  </BadgeAM>
                  <BadgeAM variant="success" dot>
                    {states.successTitle}
                  </BadgeAM>
                  <BadgeAM variant="warning" dot>
                    {states.offlineTitle}
                  </BadgeAM>
                  <BadgeAM variant="danger" dot>
                    {states.forbiddenTitle}
                  </BadgeAM>
                </div>
              </div>

              {/* Interactive Validation Form */}
              <form
                onSubmit={handleValidationSubmit}
                noValidate
                className="space-y-4 rounded-2xl border border-[var(--au-border-strong)] bg-[var(--au-surface)] p-5"
              >
                <InputAM
                  locale={locale}
                  type="email"
                  required
                  label={forms.emailLabel}
                  placeholder={forms.emailPlaceholder}
                  hint={forms.emailHint}
                  value={formEmail}
                  error={formEmailError ?? undefined}
                  success={formSaved ? states.validationValid : undefined}
                  onChange={(event) => {
                    setFormEmail(event.target.value);
                    if (formEmailError) setFormEmailError(null);
                    if (formSaved) setFormSaved(false);
                  }}
                />

                <InputAM
                  locale={locale}
                  type="text"
                  inputMode="numeric"
                  required
                  label={forms.documentLabel}
                  placeholder={forms.documentPlaceholder}
                  hint={forms.documentHint}
                  value={formDoc}
                  error={formDocError ?? undefined}
                  success={formSaved ? states.validationValid : undefined}
                  onChange={(event) => {
                    setFormDoc(event.target.value);
                    if (formDocError) setFormDocError(null);
                    if (formSaved) setFormSaved(false);
                  }}
                />

                <div className="flex flex-wrap items-start gap-3">
                  <ButtonAM
                    type="submit"
                    locale={locale}
                    disabled={isSubmitDisabled}
                    disabledReason={isSubmitDisabled ? states.disabledReason : undefined}
                  >
                    {forms.submit}
                  </ButtonAM>
                  <ButtonAM
                    type="button"
                    variant="secondary"
                    locale={locale}
                    onClick={() => {
                      setFormEmail('');
                      setFormDoc('');
                      setFormEmailError(null);
                      setFormDocError(null);
                      setFormSaved(false);
                    }}
                  >
                    {forms.reset}
                  </ButtonAM>
                </div>
              </form>
            </div>
          </section>

          {/* Section 3: Complete State Matrix */}
          <section id="states" aria-labelledby="states-heading" className="space-y-5">
            <div>
              <h2
                id="states-heading"
                className="font-heading text-2xl font-bold text-[var(--au-text-primary)]"
              >
                {ds.sections.statesTitle}
              </h2>
              <p className="mt-1 text-sm text-[var(--au-text-secondary)]">
                {ds.sections.statesSubtitle}
              </p>
            </div>

            <div
              role="tablist"
              aria-label={ds.sections.statesTitle}
              className="flex flex-wrap gap-2"
            >
              {STATE_TAB_ORDER.map((tabKey, index) => {
                const isSelected = activeStateTab === tabKey;
                return (
                  <button
                    key={tabKey}
                    id={`ds-state-tab-${tabKey}`}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    aria-controls={`ds-state-panel-${tabKey}`}
                    tabIndex={isSelected ? 0 : -1}
                    onClick={() => setActiveStateTab(tabKey)}
                    onKeyDown={(event) => handleStateTabKeyDown(event, index)}
                    className={`min-h-[44px] rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2 ${
                      isSelected
                        ? 'border-[var(--au-accent-text)] bg-[var(--au-accent-text)] text-white'
                        : 'border-[var(--au-border-strong)] bg-[var(--au-surface)] text-[var(--au-text-primary)] hover:bg-[var(--au-surface-hover)]'
                    }`}
                  >
                    {ds.stateTabs[tabKey]}
                  </button>
                );
              })}
            </div>

            <MotionStatePanel
              stateKey={activeStateTab}
              id={`ds-state-panel-${activeStateTab}`}
              role="tabpanel"
              ariaLabelledBy={`ds-state-tab-${activeStateTab}`}
              className="rounded-2xl border border-[var(--au-border-strong)] bg-[var(--au-surface)] p-5"
            >
              {activeStateTab === 'loading' && (
                <StateFeedback kind="loading" locale={locale} />
              )}

              {activeStateTab === 'skeleton' && (
                <SkeletonDashboard locale={locale} />
              )}

              {activeStateTab === 'empty' && (
                <StateFeedback
                  kind="empty"
                  locale={locale}
                  action={{
                    label: states.emptyAction,
                    onClick: () => setActiveStateTab('success'),
                  }}
                />
              )}

              {activeStateTab === 'error' && (
                <div className="space-y-3">
                  {recovered ? (
                    <StateFeedback
                      kind="success"
                      locale={locale}
                      action={{
                        label: states.retry,
                        onClick: () => setRecovered(false),
                      }}
                    />
                  ) : (
                    <StateFeedback
                      kind="error"
                      locale={locale}
                      action={{
                        label: `${states.retry}${retryCount > 0 ? ` (${retryCount})` : ''}`,
                        onClick: () => {
                          setRetryCount((prev) => prev + 1);
                          setRecovered(true);
                        },
                      }}
                    />
                  )}
                </div>
              )}

              {activeStateTab === 'success' && (
                <StateFeedback kind="success" locale={locale} />
              )}

              {activeStateTab === 'validation' && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <InputAM
                    locale={locale}
                    label={forms.emailLabel}
                    defaultValue="correo-invalido"
                    error={forms.invalidEmail}
                    readOnly
                  />
                  <InputAM
                    locale={locale}
                    label={forms.documentLabel}
                    defaultValue={forms.documentPlaceholder}
                    success={states.validationValid}
                    readOnly
                  />
                </div>
              )}

              {activeStateTab === 'disabled' && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <InputAM
                    locale={locale}
                    label={forms.emailLabel}
                    value={forms.emailPlaceholder}
                    disabled
                    readOnly
                  />
                  <div className="flex items-center">
                    <ButtonAM
                      locale={locale}
                      disabled
                      disabledReason={states.disabledReason}
                    >
                      {forms.submit}
                    </ButtonAM>
                  </div>
                </div>
              )}

              {activeStateTab === 'offlineForbidden' && (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <StateFeedback
                    kind="offline"
                    locale={locale}
                    action={{
                      label: states.retry,
                      onClick: () => setActiveStateTab('success'),
                    }}
                  />
                  <StateFeedback
                    kind="forbidden"
                    locale={locale}
                    action={{
                      label: states.forbiddenAction,
                      href: '/',
                    }}
                  />
                </div>
              )}
            </MotionStatePanel>
          </section>

          {/* Section 4: Senior Motion System */}
          <section id="motion" aria-labelledby="motion-heading" className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2
                  id="motion-heading"
                  className="font-heading text-2xl font-bold text-[var(--au-text-primary)]"
                >
                  {ds.sections.motionTitle}
                </h2>
                <p className="mt-1 text-sm text-[var(--au-text-secondary)]">
                  {ds.sections.motionSubtitle}
                </p>
              </div>
              <ButtonAM
                size="sm"
                variant="secondary"
                locale={locale}
                icon={<Play className="h-3.5 w-3.5" />}
                onClick={() => setMotionReplayTick((prev) => prev + 1)}
              >
                {ds.motion.replayCta}
              </ButtonAM>
            </div>

            <div
              role="status"
              aria-live="polite"
              className="rounded-xl border border-[var(--au-info-border)] bg-[var(--au-info-surface)] px-4 py-3 text-sm font-medium text-[var(--au-info-text)]"
            >
              {reducedMotion ? ds.motion.reducedNotice : ds.motion.standardNotice}
            </div>

            <MotionStatePanel
              stateKey={`motion-demo-${motionReplayTick}`}
              role="region"
              ariaLabelledBy="motion-heading"
              className="grid grid-cols-1 gap-3 sm:grid-cols-2"
            >
              {MOTION_PRESET_ROWS.map((preset) => (
                <div
                  key={preset.key}
                  className="rounded-2xl border border-[var(--au-border-strong)] bg-[var(--au-surface)] p-4"
                >
                  <p className="text-sm font-semibold text-[var(--au-text-primary)]">
                    {ds.motion.presets[preset.key]}
                  </p>
                  <p className="mt-1 font-mono text-xs text-[var(--au-text-muted)]">
                    {ds.motion.durationLabel}: {reducedMotion ? '0ms' : preset.duration} ({preset.cssDurationVar})
                  </p>
                  <p className="mt-0.5 font-mono text-xs text-[var(--au-text-muted)]">
                    {ds.motion.easingLabel}: {preset.easing}
                  </p>
                </div>
              ))}
            </MotionStatePanel>
          </section>

          {/* Section 5: Navigable Flow Prototypes */}
          <section id="prototypes" aria-labelledby="prototypes-heading" className="space-y-5">
            <div>
              <h2
                id="prototypes-heading"
                className="font-heading text-2xl font-bold text-[var(--au-text-primary)]"
              >
                {ds.sections.prototypesTitle}
              </h2>
              <p className="mt-1 text-sm text-[var(--au-text-secondary)]">
                {ds.sections.prototypesSubtitle}
              </p>
            </div>

            <div
              data-viewport-mode={viewport}
              className={
                viewport === 'mobile'
                  ? 'mx-auto w-full max-w-[375px] rounded-3xl border-2 border-[var(--au-border-strong)] bg-[var(--au-surface)] p-3 shadow-sm'
                  : 'w-full'
              }
            >
              <FlowPrototypes locale={locale} />
            </div>
          </section>

          {/* Section 6: Figma Code Connect Registry */}
          <section id="code-connect" aria-labelledby="code-connect-heading" className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <Link2
                  className="mt-1 h-5 w-5 shrink-0 text-[var(--au-info-text)]"
                  aria-hidden="true"
                />
                <div>
                  <h2
                    id="code-connect-heading"
                    className="font-heading text-2xl font-bold text-[var(--au-text-primary)]"
                  >
                    {ds.sections.codeConnectTitle}
                  </h2>
                  <p className="mt-1 text-sm text-[var(--au-text-secondary)]">
                    {ds.sections.codeConnectSubtitle}
                  </p>
                </div>
              </div>
              <BadgeAM variant="warning" dot>
                {ds.codeConnect.statusPendingUrl}
              </BadgeAM>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-[var(--au-border-strong)] bg-[var(--au-surface)]">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="border-b border-[var(--au-border)] bg-[var(--au-bg)] text-[var(--au-text-secondary)]">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      {ds.codeConnect.componentCol}
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      {ds.codeConnect.fileCol}
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      {ds.codeConnect.placeholderCol}
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      {ds.codeConnect.coverageCol}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--au-border)]">
                  {CODE_CONNECT_ROWS.map((row) => (
                    <tr key={row.component}>
                      <td className="px-4 py-3 font-semibold text-[var(--au-text-primary)]">
                        {row.component}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[var(--au-text-secondary)]">
                        {row.file}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[var(--au-info-text)]">
                        {row.placeholder}
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--au-text-secondary)]">
                        {row.coverage}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Section 7: Accessibility Contract */}
          <section id="accessibility" aria-labelledby="accessibility-heading" className="space-y-5">
            <div className="flex items-start gap-3">
              <ShieldCheck
                className="mt-1 h-6 w-6 shrink-0 text-[var(--au-info-text)]"
                aria-hidden="true"
              />
              <div>
                <h2
                  id="accessibility-heading"
                  className="font-heading text-2xl font-bold text-[var(--au-text-primary)]"
                >
                  {ds.sections.accessibilityTitle}
                </h2>
                <p className="mt-1 text-sm text-[var(--au-text-secondary)]">
                  {ds.sections.accessibilitySubtitle}
                </p>
              </div>
            </div>

            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {ds.a11yChecks.map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-3 rounded-2xl border border-[var(--au-border-strong)] bg-[var(--au-surface)] p-4 text-sm text-[var(--au-text-primary)]"
                >
                  <CheckCircle2
                    className="mt-0.5 h-5 w-5 shrink-0 text-[var(--au-success-text)]"
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </section>
        </main>

        <footer className="border-t border-[var(--au-border)] bg-[var(--au-surface)] px-4 py-8 text-center text-xs text-[var(--au-text-muted)] sm:px-6">
          <p>
            AutaMedica Design System · {dict.common.hipaaLegend}
          </p>
        </footer>
      </div>
    </MotionProvider>
  );
}
