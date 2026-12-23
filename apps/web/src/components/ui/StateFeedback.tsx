'use client';

import type { JSX, ReactNode } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Inbox,
  Loader2,
  Lock,
  RefreshCw,
  WifiOff,
} from 'lucide-react';
import { getI18n, type Locale } from '@/i18n/index';
import { cn } from '@/lib/utils';
import { MotionFeedbackContainer } from './motion/MotionPrimitives';

export type FeedbackStateKind =
  | 'loading'
  | 'empty'
  | 'error'
  | 'success'
  | 'offline'
  | 'forbidden';

export interface StateFeedbackAction {
  label: string;
  onClick?: () => void;
  href?: string;
  disabled?: boolean;
}

export interface StateFeedbackProps {
  kind: FeedbackStateKind;
  locale?: Locale;
  title?: string;
  description?: string;
  action?: StateFeedbackAction;
  secondaryAction?: StateFeedbackAction;
  compact?: boolean;
  animate?: boolean;
  reducedMotion?: boolean;
  className?: string;
  children?: ReactNode;
}

const TONE_STYLES: Record<
  FeedbackStateKind,
  { container: string; iconWrap: string; iconColor: string; role: 'status' | 'alert'; ariaLive: 'polite' | 'assertive' }
> = {
  loading: {
    container: 'border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-surface)]',
    iconWrap: 'bg-[var(--au-sky-subtle,#f0f9ff)] border border-[var(--au-sky-border,#bae6fd)]',
    iconColor: 'text-[var(--au-brand-primary,#0ea5e9)]',
    role: 'status',
    ariaLive: 'polite',
  },
  empty: {
    container: 'border-dashed border-[var(--au-border-strong)] bg-[var(--au-surface)]',
    iconWrap: 'bg-[var(--au-bg)] border border-[var(--au-border-strong)]',
    iconColor: 'text-[var(--au-text-secondary)]',
    role: 'status',
    ariaLive: 'polite',
  },
  error: {
    container: 'border-[var(--au-danger-border)] bg-[var(--au-danger-surface)]',
    iconWrap: 'bg-[var(--au-bg)] border border-[var(--au-danger-border)]',
    iconColor: 'text-[var(--au-danger-text)]',
    role: 'alert',
    ariaLive: 'assertive',
  },
  success: {
    container: 'border-[var(--au-success-border)] bg-[var(--au-success-surface)]',
    iconWrap: 'bg-[var(--au-bg)] border border-[var(--au-success-border)]',
    iconColor: 'text-[var(--au-success-text)]',
    role: 'status',
    ariaLive: 'polite',
  },
  offline: {
    container: 'border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)]',
    iconWrap: 'bg-[var(--au-bg)] border border-[var(--au-sky-border,#bae6fd)]',
    iconColor: 'text-[var(--au-brand-primary,#0ea5e9)]',
    role: 'alert',
    ariaLive: 'assertive',
  },
  forbidden: {
    container: 'border-[var(--au-border-strong)] bg-[var(--au-surface)]',
    iconWrap: 'bg-[var(--au-danger-surface)] border border-[var(--au-danger-border)]',
    iconColor: 'text-[var(--au-danger-text)]',
    role: 'alert',
    ariaLive: 'polite',
  },
};

function renderStateIcon(kind: FeedbackStateKind, iconColor: string): JSX.Element {
  const iconClass = cn('h-6 w-6', iconColor);
  switch (kind) {
    case 'loading':
      return <Loader2 className={cn(iconClass, 'animate-spin motion-reduce:animate-none')} aria-hidden="true" />;
    case 'empty':
      return <Inbox className={iconClass} aria-hidden="true" />;
    case 'error':
      return <AlertTriangle className={iconClass} aria-hidden="true" />;
    case 'success':
      return <CheckCircle2 className={iconClass} aria-hidden="true" />;
    case 'offline':
      return <WifiOff className={iconClass} aria-hidden="true" />;
    case 'forbidden':
      return <Lock className={iconClass} aria-hidden="true" />;
  }
}

export function StateFeedback({
  kind,
  locale = 'es',
  title,
  description,
  action,
  secondaryAction,
  compact = false,
  animate = true,
  reducedMotion,
  className,
  children,
}: StateFeedbackProps): JSX.Element {
  const { dict } = getI18n(locale);
  const states = dict.ui.states;
  const tone = TONE_STYLES[kind];

  const defaultCopy: Record<FeedbackStateKind, { title: string; description?: string }> = {
    loading: { title: states.loadingContent },
    empty: { title: states.emptyTitle, description: states.emptyDescription },
    error: { title: states.errorTitle, description: states.errorDescription },
    success: { title: states.successTitle, description: states.successDescription },
    offline: { title: states.offlineTitle, description: states.offlineDescription },
    forbidden: { title: states.forbiddenTitle, description: states.forbiddenDescription },
  };

  const resolvedTitle = title ?? defaultCopy[kind].title;
  const resolvedDescription = description ?? defaultCopy[kind].description;

  const renderAction = (item: StateFeedbackAction, isPrimary: boolean): JSX.Element => {
    const baseClasses = cn(
      'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2',
      isPrimary
        ? 'bg-[var(--au-brand-primary,#0ea5e9)] text-[var(--au-brand-on-primary,#050505)] hover:bg-[var(--au-brand-primary-pressed,#0284c7)] disabled:opacity-50 disabled:cursor-not-allowed'
        : 'border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] text-[var(--au-text-primary)] hover:border-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-sky-subtle,#f0f9ff)] disabled:opacity-50 disabled:cursor-not-allowed',
    );

    if (item.href) {
      return (
        <a href={item.href} className={baseClasses}>
          {item.label}
        </a>
      );
    }

    return (
      <button
        type="button"
        onClick={item.onClick}
        disabled={item.disabled}
        className={baseClasses}
      >
        {(kind === 'error' || kind === 'offline') && isPrimary && (
          <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
        )}
        <span>{item.label}</span>
      </button>
    );
  };

  return (
    <MotionFeedbackContainer
      role={tone.role}
      ariaLive={tone.ariaLive}
      ariaBusy={kind === 'loading' ? true : undefined}
      animate={animate}
      reducedMotion={reducedMotion}
      className={cn(
        'flex flex-col items-center justify-center rounded-2xl border text-center',
        compact ? 'gap-3 px-4 py-6' : 'gap-4 px-6 py-10',
        tone.container,
        className,
      )}
    >
      <div className={cn('flex h-12 w-12 items-center justify-center rounded-2xl', tone.iconWrap)}>
        {renderStateIcon(kind, tone.iconColor)}
      </div>
      <div className="max-w-md space-y-1">
        <p className="text-base font-semibold text-[var(--au-text-primary)]">{resolvedTitle}</p>
        {resolvedDescription && (
          <p className="text-sm leading-relaxed text-[var(--au-text-secondary)]">
            {resolvedDescription}
          </p>
        )}
      </div>
      {(action || secondaryAction) && (
        <div className="mt-1 flex flex-wrap items-center justify-center gap-3">
          {action && renderAction(action, true)}
          {secondaryAction && renderAction(secondaryAction, false)}
        </div>
      )}
      {children}
    </MotionFeedbackContainer>
  );
}
