'use client'

import { Check, ChevronDown, ChevronUp } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'

interface ChecklistItem {
  key: string
  label: string
  completed: boolean
  href: string
}

interface OnboardingChecklistProps {
  items: ChecklistItem[]
  completedCount: number
  totalCount: number
}

const DISMISS_KEY = 'au-onboarding-dismissed'

function resolveClientLocale(): 'es' | 'pt' {
  if (typeof document === 'undefined') return 'es'
  const match = document.cookie.match(/(?:^|;\s*)au-locale=(es|pt)(?:;|$)/i)
  return match?.[1]?.toLowerCase() === 'pt' ? 'pt' : 'es'
}

export default function OnboardingChecklist({ items, completedCount, totalCount }: OnboardingChecklistProps) {
  const [dismissed, setDismissed] = useState(false)
  const [expanded, setExpanded] = useState(completedCount / totalCount < 0.5)
  const [locale, setLocale] = useState<'es' | 'pt'>('es')
  const contentId = useId()
  const contentRef = useRef<HTMLDivElement>(null)
  const [contentHeight, setContentHeight] = useState(0)

  useEffect(() => {
    setLocale(resolveClientLocale())
    try {
      if (sessionStorage.getItem(DISMISS_KEY) === '1') setDismissed(true)
    } catch {
      // SSR or blocked storage
    }
  }, [])

  useEffect(() => {
    if (contentRef.current) {
      setContentHeight(contentRef.current.scrollHeight)
    }
  }, [items, expanded])

  function handleDismiss() {
    setDismissed(true)
    try {
      sessionStorage.setItem(DISMISS_KEY, '1')
    } catch {
      // blocked storage
    }
  }

  if (dismissed) return null

  const pending = items.filter(i => !i.completed)
  const completed = items.filter(i => i.completed)
  const sorted = [...completed, ...pending]
  const copy = locale === 'pt'
    ? {
        heading: `Complete seu perfil — ${completedCount} de ${totalCount}`,
        complete: 'Completar',
        dismiss: 'Farei depois',
      }
    : {
        heading: `Completa tu perfil — ${completedCount} de ${totalCount}`,
        complete: 'Completar',
        dismiss: 'Lo haré después',
      }

  return (
    <section className="mb-6">
      <div className="au-onboarding-card border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)]">
        {/* Header */}
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={contentId}
          onClick={() => setExpanded(prev => !prev)}
          className="au-onboarding-header"
        >
          <span className="au-onboarding-title text-[var(--au-text-primary)]">
            {copy.heading}
          </span>
          {expanded ? (
            <ChevronUp aria-hidden="true" className="au-onboarding-chevron h-4 w-4 text-[var(--au-brand-primary,#0ea5e9)]" />
          ) : (
            <ChevronDown aria-hidden="true" className="au-onboarding-chevron h-4 w-4 text-[var(--au-brand-primary,#0ea5e9)]" />
          )}
        </button>

        {/* Collapsible content */}
        <div
          id={contentId}
          style={{ maxHeight: expanded ? `${contentHeight}px` : '0px' }}
          className="au-onboarding-collapse"
        >
          <div ref={contentRef}>
            <div className="au-onboarding-body">
              <ul className="au-onboarding-list">
                {sorted.map(item => (
                  <li key={item.key}>
                    <a
                      href={item.href}
                      className="au-onboarding-item"
                    >
                      <span className="au-onboarding-item-main">
                        {item.completed ? (
                          <span className="au-onboarding-check au-onboarding-check--done bg-[var(--au-brand-primary,#0ea5e9)] text-[var(--au-brand-on-primary,#050505)]">
                            <Check aria-hidden="true" className="h-3 w-3" strokeWidth={3} />
                          </span>
                        ) : (
                          <span className="au-onboarding-check au-onboarding-check--pending border-[var(--au-sky-border,#bae6fd)]" />
                        )}
                        <span className={`au-onboarding-item-label ${item.completed ? 'au-onboarding-item-label--done' : ''}`}>
                          {item.label}
                        </span>
                      </span>
                      {!item.completed && (
                        <span className="au-onboarding-item-cta font-semibold text-[var(--au-text-primary)] underline decoration-[var(--au-brand-primary,#0ea5e9)] decoration-2 underline-offset-2">
                          {copy.complete} &rarr;
                        </span>
                      )}
                    </a>
                  </li>
                ))}
              </ul>

              <button
                type="button"
                onClick={handleDismiss}
                className="au-onboarding-dismiss text-[var(--au-text-secondary)] hover:text-[var(--au-text-primary)]"
              >
                {copy.dismiss}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
