'use client';

import { Sparkles } from 'lucide-react';
import { CardAM } from '@/components/ui';

export function CrossModuleCard({
  title,
  description,
  href,
  stats,
  actionLabel = 'Ir al módulo',
}: {
  title: string;
  description: string;
  href?: string;
  stats: Array<{ label: string; value: string }>;
  actionLabel?: string;
}) {
  const content = (
    <CardAM
      variant="default"
      padding="md"
      interactive={Boolean(href)}
      className="rounded-3xl"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="font-heading text-2xl text-[var(--au-text-primary)]">{title}</h3>
          <p className="mt-2 text-sm leading-6 text-[var(--au-text-secondary)]">{description}</p>
        </div>
        <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)] text-[var(--au-icon-rx,#0ea5e9)]">
          <Sparkles className="h-5 w-5" />
        </span>
      </div>
      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {stats.map((stat) => (
          <div key={stat.label} className="rounded-2xl border border-[var(--au-border)] bg-[var(--au-sky-subtle,#f0f9ff)]/70 px-4 py-3">
            <p className="text-xs uppercase tracking-[0.18em] text-[var(--au-text-muted)]">{stat.label}</p>
            <p className="mt-1 text-sm font-semibold text-[var(--au-text-primary)]">{stat.value}</p>
          </div>
        ))}
      </div>
      {href ? (
        <div className="mt-5">
          <span className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--au-text-primary)] underline decoration-[var(--au-brand-primary,#0ea5e9)] decoration-2 underline-offset-2">
            {actionLabel}
            <span aria-hidden="true" className="text-[var(--au-icon-rx,#0ea5e9)]">→</span>
          </span>
        </div>
      ) : null}
    </CardAM>
  );

  if (!href) {
    return content;
  }

  return (
    <a href={href} className="block">
      {content}
    </a>
  );
}
