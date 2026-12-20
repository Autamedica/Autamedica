'use client'

import { useEffect, useState } from 'react'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import { AlertTriangle, X } from 'lucide-react'
import { resolveClientLocale, type Locale } from '@/i18n/index'

interface OnboardingReminderProps {
  daysRemaining: number
  locale?: Locale
}

export function OnboardingReminder({ daysRemaining, locale: propLocale }: OnboardingReminderProps) {
  const [locale, setLocale] = useState<Locale>(propLocale ?? 'es')
  useEffect(() => {
    setLocale(resolveClientLocale(propLocale))
  }, [propLocale])
  const isPt = locale === 'pt'

  const [dismissed, setDismissed] = useState(false)
  const shouldReduceMotion = useReducedMotion()

  if (dismissed) return null

  const label = isPt
    ? (daysRemaining === 1 ? 'Falta 1 dia' : `Faltam ${daysRemaining} dias`)
    : (daysRemaining === 1 ? 'Te queda 1 día' : `Te quedan ${daysRemaining} días`)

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
          <p className="au-onboarding-title">{isPt ? 'Complete seu perfil' : 'Completá tu perfil'}</p>
          <p className="au-onboarding-subtitle">{label}</p>
        </div>
        <a
          href="/doctors/perfil"
          className="au-onboarding-cta-primary ml-2"
        >
          {isPt ? 'Completar' : 'Completar'}
        </a>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="au-onboarding-icon-btn"
          aria-label={isPt ? 'Fechar lembrete' : 'Cerrar recordatorio'}
        >
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      </motion.div>
    </AnimatePresence>
  )
}
