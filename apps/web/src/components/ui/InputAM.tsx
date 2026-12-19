'use client';

import { forwardRef, useId } from 'react';
import type { InputHTMLAttributes, ReactNode } from 'react';
import { getI18n, type Locale } from '@/i18n/index';
import { cn } from '@/lib/utils';

export interface InputAMProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  success?: string;
  locale?: Locale;
  icon?: ReactNode;
}

const baseInputStyles =
  'w-full min-h-[44px] rounded-xl border border-[var(--au-border-interactive)] bg-[var(--au-bg)] px-3.5 text-sm text-[var(--au-text-primary)] placeholder:text-[var(--au-text-muted)] transition-colors motion-reduce:transition-none focus-visible:border-[var(--au-focus-ring)] focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]/25 focus-visible:outline-none disabled:bg-[var(--au-disabled-surface)] disabled:border-[var(--au-disabled-border)] disabled:text-[var(--au-disabled-text)] disabled:cursor-not-allowed';

const errorInputStyles =
  'w-full min-h-[44px] rounded-xl border-2 border-[var(--au-danger-text)] bg-[var(--au-bg)] px-3.5 text-sm text-[var(--au-text-primary)] placeholder:text-[var(--au-text-muted)] transition-colors motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-red-600/25 focus-visible:outline-none';

const successInputStyles =
  'w-full min-h-[44px] rounded-xl border-2 border-[var(--au-success-text)] bg-[var(--au-bg)] px-3.5 text-sm text-[var(--au-text-primary)] placeholder:text-[var(--au-text-muted)] transition-colors motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-emerald-600/25 focus-visible:outline-none';

export const InputAM = forwardRef<HTMLInputElement, InputAMProps>(function InputAM(
  {
    label,
    hint,
    error,
    success,
    locale = 'es',
    icon,
    className = '',
    id: externalId,
    required,
    'aria-describedby': externalDescribedBy,
    ...rest
  },
  ref,
) {
  const autoId = useId();
  const id = externalId ?? autoId;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const successId = `${id}-success`;
  const { dict } = getI18n(locale);

  const describedBy = [
    externalDescribedBy,
    hint ? hintId : undefined,
    error ? errorId : undefined,
    !error && success ? successId : undefined,
  ]
    .filter(Boolean)
    .join(' ');

  const stateClass = error
    ? errorInputStyles
    : success
      ? successInputStyles
      : baseInputStyles;

  return (
    <div className="w-full">
      {label && (
        <label
          htmlFor={id}
          className="mb-1.5 flex items-baseline justify-between gap-2 text-sm font-medium text-[var(--au-text-primary)]"
        >
          <span>{label}</span>
          {required && (
            <span className="text-xs font-normal text-[var(--au-text-muted)]">
              {dict.ui.forms.required}
            </span>
          )}
        </label>
      )}
      <div className="relative">
        {icon && (
          <span
            className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-[var(--au-text-muted)]"
            aria-hidden="true"
          >
            {icon}
          </span>
        )}
        <input
          ref={ref}
          id={id}
          required={required}
          className={cn(stateClass, icon && 'pl-10', className)}
          aria-invalid={error ? 'true' : undefined}
          aria-required={required ? 'true' : undefined}
          aria-describedby={describedBy || undefined}
          {...rest}
        />
      </div>
      {hint && (
        <p id={hintId} className="mt-1.5 text-xs text-[var(--au-text-muted)]">
          {hint}
        </p>
      )}
      {error && (
        <p
          id={errorId}
          className="mt-1.5 text-xs font-medium text-[var(--au-danger-text)]"
          role="alert"
          aria-live="assertive"
        >
          {error}
        </p>
      )}
      {!error && success && (
        <p
          id={successId}
          className="mt-1.5 text-xs font-medium text-[var(--au-success-text)]"
          role="status"
          aria-live="polite"
        >
          {success}
        </p>
      )}
    </div>
  );
});
