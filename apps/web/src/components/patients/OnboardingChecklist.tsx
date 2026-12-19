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

export default function OnboardingChecklist({ items, completedCount, totalCount }: OnboardingChecklistProps) {
  const [dismissed, setDismissed] = useState(false)
  const [expanded, setExpanded] = useState(completedCount / totalCount < 0.5)
  const contentId = useId()
  const contentRef = useRef<HTMLDivElement>(null)
  const [contentHeight, setContentHeight] = useState(0)

  useEffect(() => {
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

  return (
    <section className="mb-6">
      <div className="au-onboarding-card">
        {/* Header */}
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={contentId}
          onClick={() => setExpanded(prev => !prev)}
          className="au-onboarding-header"
        >
          <span className="au-onboarding-title">
            Completa tu perfil — {completedCount} de {totalCount}
          </span>
          {expanded ? (
            <ChevronUp aria-hidden="true" className="au-onboarding-chevron h-4 w-4" />
          ) : (
            <ChevronDown aria-hidden="true" className="au-onboarding-chevron h-4 w-4" />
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
                          <span className="au-onboarding-check au-onboarding-check--done">
                            <Check aria-hidden="true" className="h-3 w-3" strokeWidth={3} />
                          </span>
                        ) : (
                          <span className="au-onboarding-check au-onboarding-check--pending" />
                        )}
                        <span className={`au-onboarding-item-label ${item.completed ? 'au-onboarding-item-label--done' : ''}`}>
                          {item.label}
                        </span>
                      </span>
                      {!item.completed && (
                        <span className="au-onboarding-item-cta">
                          Completar &rarr;
                        </span>
                      )}
                    </a>
                  </li>
                ))}
              </ul>

              <button
                type="button"
                onClick={handleDismiss}
                className="au-onboarding-dismiss"
              >
                Ya lo hare despues
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
