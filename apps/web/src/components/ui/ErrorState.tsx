import { AlertTriangle } from 'lucide-react';
import type { JSX } from 'react';
import { getI18n, type Locale } from '@/i18n/index';

export interface ErrorStateProps {
  title?: string;
  message?: string;
  retryLabel?: string;
  locale?: Locale;
  onRetry?: () => void;
}

export function ErrorState({
  title,
  message,
  retryLabel,
  locale = 'es',
  onRetry,
}: ErrorStateProps): JSX.Element {
  const { dict } = getI18n(locale);
  const resolvedTitle = title ?? dict.ui.states.errorTitle;
  const resolvedRetry = retryLabel ?? dict.ui.states.retry;

  return (
    <div
      className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-[var(--au-danger-border)] bg-[var(--au-danger-surface)] px-6 py-10 text-center"
      role="alert"
      aria-live="assertive"
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-full border border-[var(--au-danger-border)] bg-[var(--au-bg)]">
        <AlertTriangle className="h-6 w-6 text-[var(--au-danger-text)]" aria-hidden="true" />
      </div>
      <div className="max-w-md">
        <p className="font-semibold text-[var(--au-text-primary)]">{resolvedTitle}</p>
        {message && (
          <p className="mt-1 text-sm text-[var(--au-text-secondary)]">{message}</p>
        )}
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-2 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--au-brand-primary,#0ea5e9)] px-5 py-2.5 text-sm font-semibold text-[var(--au-brand-on-primary,#050505)] transition-colors motion-reduce:transition-none hover:bg-[var(--au-brand-primary-pressed,#0284c7)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2"
        >
          {resolvedRetry}
        </button>
      )}
    </div>
  );
}
