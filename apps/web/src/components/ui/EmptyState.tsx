import type { JSX, ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

export interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: { label: string; href?: string; onClick?: () => void };
  children?: ReactNode;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  children,
}: EmptyStateProps): JSX.Element {
  const actionClassName =
    'inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--au-brand-primary,#0ea5e9)] px-5 py-2.5 text-sm font-semibold text-[var(--au-brand-on-primary,#050505)] shadow-sm transition-colors motion-reduce:transition-none hover:bg-[var(--au-brand-primary-pressed,#0284c7)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2';

  return (
    <div
      className="flex flex-col items-center justify-center gap-4 rounded-2xl border border-dashed border-[var(--au-border-strong)] bg-[var(--au-surface)] px-6 py-12 text-center"
      role="status"
      aria-live="polite"
    >
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--au-border-strong)] bg-[var(--au-bg)] shadow-sm">
        <Icon className="h-6 w-6 text-[var(--au-text-secondary)]" aria-hidden="true" />
      </div>
      <div>
        <p className="font-semibold text-[var(--au-text-primary)]">{title}</p>
        {description && (
          <p className="mt-1 max-w-sm text-sm text-[var(--au-text-secondary)]">
            {description}
          </p>
        )}
      </div>
      {action?.href && (
        <a href={action.href} className={actionClassName}>
          {action.label}
        </a>
      )}
      {action && !action.href && action.onClick && (
        <button type="button" onClick={action.onClick} className={actionClassName}>
          {action.label}
        </button>
      )}
      {children}
    </div>
  );
}
