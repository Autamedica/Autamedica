'use client';

import { forwardRef, useId } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { getI18n, type Locale } from '@/i18n/index';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center font-semibold transition-all duration-200 motion-reduce:transition-none active:scale-[0.98] motion-reduce:active:scale-100 disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2',
  {
    variants: {
      variant: {
        primary:
          'bg-[var(--au-brand-primary,#0ea5e9)] text-[var(--au-brand-on-primary,#050505)] hover:bg-[var(--au-brand-primary-pressed,#0284c7)] shadow-sm',
        secondary:
          'border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] text-[var(--au-text-primary)] hover:border-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-sky-subtle,#f0f9ff)]',
        ghost:
          'text-[var(--au-text-secondary)] hover:bg-[var(--au-sky-subtle,#f0f9ff)] hover:text-[var(--au-text-primary)]',
        danger: 'bg-[var(--au-icon-danger,#e5002b)] text-white hover:bg-[#b91c1c] shadow-sm',
      },
      size: {
        sm: 'min-h-[36px] px-3.5 text-xs rounded-lg gap-1.5',
        md: 'min-h-[44px] px-4 text-sm rounded-xl gap-2',
        lg: 'min-h-[48px] px-6 text-base rounded-xl gap-2.5',
      },
      fullWidth: {
        true: 'w-full',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  },
);

export interface ButtonAMProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  loading?: boolean;
  loadingLabel?: string;
  locale?: Locale;
  disabledReason?: string;
  icon?: ReactNode;
}

function Spinner() {
  return (
    <svg
      className="h-4 w-4 animate-spin motion-reduce:animate-none"
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="4"
      />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
      />
    </svg>
  );
}

export const ButtonAM = forwardRef<HTMLButtonElement, ButtonAMProps>(
  function ButtonAM(
    {
      variant,
      size,
      fullWidth,
      loading = false,
      loadingLabel,
      locale = 'es',
      disabledReason,
      icon,
      className,
      disabled,
      type = 'button',
      'aria-describedby': ariaDescribedBy,
      children,
      ...rest
    },
    ref,
  ) {
    const reasonId = useId();
    const isDisabled = Boolean(disabled || loading);
    const resolvedLoadingLabel = loadingLabel ?? getI18n(locale).dict.ui.states.loading;
    const describedByIds = [
      ariaDescribedBy,
      isDisabled && disabledReason ? reasonId : undefined,
    ]
      .filter(Boolean)
      .join(' ');

    return (
      <span className={cn('inline-flex flex-col', fullWidth && 'w-full')}>
        <button
          ref={ref}
          type={type}
          className={cn(buttonVariants({ variant, size, fullWidth, className }))}
          disabled={isDisabled}
          aria-busy={loading || undefined}
          aria-describedby={describedByIds || undefined}
          {...rest}
        >
          {loading ? (
            <>
              <Spinner />
              <span>{resolvedLoadingLabel}</span>
            </>
          ) : (
            <>
              {icon && (
                <span className="shrink-0" aria-hidden="true">
                  {icon}
                </span>
              )}
              {children}
            </>
          )}
        </button>
        {isDisabled && disabledReason && (
          <span
            id={reasonId}
            className="mt-1.5 text-xs text-[var(--au-text-muted)]"
          >
            {disabledReason}
          </span>
        )}
      </span>
    );
  },
);
