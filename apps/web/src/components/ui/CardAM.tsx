'use client'
import { forwardRef } from 'react'
import type { HTMLAttributes, ReactNode } from 'react'

export interface CardAMProps extends HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'elevated' | 'outlined' | 'ghost'
  padding?: 'none' | 'sm' | 'md' | 'lg'
  interactive?: boolean
  children: ReactNode
}

const variantStyles: Record<NonNullable<CardAMProps['variant']>, string> = {
  default: 'bg-[var(--au-bg)] border border-[var(--au-sky-border,#bae6fd)] rounded-2xl shadow-[var(--au-elevation-card,0_1px_3px_rgba(5,5,5,0.04))]',
  elevated: 'bg-[var(--au-bg)] border border-[var(--au-sky-border,#bae6fd)] rounded-2xl shadow-[0_8px_24px_rgba(14,165,233,0.10)]',
  outlined: 'bg-[var(--au-bg)] border border-[var(--au-border-strong)] rounded-2xl',
  ghost: 'bg-[var(--au-surface)] border border-[var(--au-border)] rounded-2xl',
}

const paddingStyles: Record<NonNullable<CardAMProps['padding']>, string> = {
  none: '',
  sm: 'p-3.5',
  md: 'p-5',
  lg: 'p-6 sm:p-8',
}

const interactiveStyles = 'au-interactive hover:border-[var(--au-brand-primary,#0ea5e9)] motion-reduce:transition-none'

export const CardAM = forwardRef<HTMLDivElement, CardAMProps>(function CardAM(
  { variant = 'default', padding = 'md', interactive = false, className = '', children, ...rest },
  ref,
) {
  return (
    <div
      ref={ref}
      className={`${variantStyles[variant]} ${paddingStyles[padding]} ${interactive ? interactiveStyles : ''} ${className}`}
      {...rest}
    >
      {children}
    </div>
  )
})
