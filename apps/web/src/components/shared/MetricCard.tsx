'use client';

import type { ReactNode } from 'react';
import { CardAM } from '@/components/ui';

export function MetricCard({
  icon,
  label,
  value,
  accent = 'text-[var(--au-icon-rx,#0ea5e9)]',
}: {
  icon: ReactNode;
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <CardAM variant="default" padding="sm" className="p-4">
      <div className={`mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)] ${accent}`}>
        {icon}
      </div>
      <p className="text-xs font-medium uppercase tracking-[0.18em] text-[var(--au-text-muted)]">{label}</p>
      <p className="mt-2 text-lg font-semibold text-[var(--au-text-primary)]">{value}</p>
    </CardAM>
  );
}
