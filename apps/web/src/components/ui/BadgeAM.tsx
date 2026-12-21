'use client'
import type { HTMLAttributes, ReactNode } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const badgeVariants = cva(
  'inline-flex items-center justify-center rounded-full font-semibold transition-colors',
  {
    variants: {
      variant: {
        default: 'bg-[var(--au-disabled-surface)] text-[var(--au-text-secondary)] border border-[var(--au-border-strong)]',
        primary: 'bg-[var(--au-sky-subtle,#f0f9ff)] text-[var(--au-text-primary)] border border-[var(--au-sky-border,#bae6fd)]',
        success: 'bg-[var(--au-success-surface)] text-[var(--au-success-text)] border border-[var(--au-success-border)]',
        warning: 'bg-[var(--au-surface)] text-[var(--au-text-primary)] border border-[var(--au-border-strong)]',
        danger: 'bg-[var(--au-danger-surface)] text-[var(--au-danger-text)] border border-[var(--au-danger-border)]',
        info: 'bg-[#f5f3ff] text-[#6d28d9] border border-[#ddd6fe]',
      },
      size: {
        sm: 'text-[10px] px-1.5 py-0.5 gap-1',
        md: 'text-xs px-2.5 py-1 gap-1.5',
      }
    },
    defaultVariants: {
      variant: 'default',
      size: 'md',
    },
  }
)

export interface BadgeAMProps 
  extends HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {
  dot?: boolean
  children: ReactNode
}

const dotColors: Record<NonNullable<VariantProps<typeof badgeVariants>['variant']>, string> = {
  default: 'bg-[var(--au-text-muted)]',
  primary: 'bg-[var(--au-brand-primary,#0ea5e9)]',
  success: 'bg-[var(--au-icon-success,#00a846)]',
  warning: 'bg-[var(--au-text-muted)]',
  danger: 'bg-[var(--au-icon-danger,#e5002b)]',
  info: 'bg-[var(--au-icon-orders,#6d28d9)]',
}

export function BadgeAM({ variant, size, dot = false, className, children, ...props }: BadgeAMProps) {
  return (
    <span className={cn(badgeVariants({ variant, size, className }))} {...props}>
      {dot && <span className={cn('h-1.5 w-1.5 rounded-full', dotColors[variant ?? 'default'])} aria-hidden="true" />}
      {children}
    </span>
  )
}
