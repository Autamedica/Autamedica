import { Loader2 } from 'lucide-react';
import type { JSX } from 'react';
import { getI18n, type Locale } from '@/i18n/index';

export interface LoadingStateProps {
  message?: string;
  locale?: Locale;
  size?: 'sm' | 'md' | 'lg';
}

export function LoadingState({
  message,
  locale = 'es',
  size = 'md',
}: LoadingStateProps): JSX.Element {
  const resolvedMessage = message ?? getI18n(locale).dict.ui.states.loading;
  const iconSize = size === 'sm' ? 'h-5 w-5' : size === 'lg' ? 'h-10 w-10' : 'h-7 w-7';

  return (
    <div
      className="flex flex-col items-center justify-center gap-3 py-12"
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label={resolvedMessage}
    >
      <Loader2
        className={`${iconSize} animate-spin motion-reduce:animate-none text-[var(--au-brand-primary,#0ea5e9)]`}
        aria-hidden="true"
      />
      <p className="text-sm font-medium text-[var(--au-text-secondary)]">
        {resolvedMessage}
      </p>
    </div>
  );
}
