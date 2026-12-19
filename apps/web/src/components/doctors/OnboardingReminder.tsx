'use client'

import { useState } from 'react'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import { AlertTriangle, X } from 'lucide-react'

interface OnboardingReminderProps {
  daysRemaining: number
}

export function OnboardingReminder({ daysRemaining }: OnboardingReminderProps) {
  const [dismissed, setDismissed] = useState(false)
  const shouldReduceMotion = useReducedMotion()

  if (dismissed) return null

  const label = daysRemaining === 1
    ? 'Te queda 1 día'
    : `Te quedan ${daysRemaining} días`

  return (
    <AnimatePresence>
      <motion.div
        initial={shouldReduceMotion ? false : { opacity: 0, y: 20, scale: 0.95 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 20, scale: 0.95 }}
        transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
        className="au-onboarding-reminder"
      >
        <AlertTriangle aria-hidden="true" className="au-onboarding-banner-icon h-5 w-5" />
        <div className="min-w-0 flex-1">
          <p className="au-onboarding-title">Completa tu perfil</p>
          <p className="au-onboarding-subtitle">{label}</p>
        </div>
        <a
          href="/doctors/perfil"
          className="au-onboarding-cta-primary ml-2"
        >
          Completar
        </a>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="au-onboarding-icon-btn"
          aria-label="Cerrar recordatorio"
        >
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      </motion.div>
    </AnimatePresence>
  )
}
