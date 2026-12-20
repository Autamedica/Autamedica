'use client'

import { useEffect, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { resolveClientLocale, type Locale } from '@/i18n/index'

export function GracePeriodBanner({ locale: propLocale }: { locale?: Locale } = {}) {
  const [locale, setLocale] = useState<Locale>(propLocale ?? 'es')
  useEffect(() => {
    setLocale(resolveClientLocale(propLocale))
  }, [propLocale])
  const isPt = locale === 'pt'

  return (
    <div className="au-onboarding-banner">
      <AlertTriangle aria-hidden="true" className="au-onboarding-banner-icon h-5 w-5" />
      <p className="min-w-0 flex-1 text-sm text-[var(--au-text-primary)]">
        {isPt
          ? 'Seu perfil profissional não está completo. Complete seus dados para continuar atendendo.'
          : 'Tu perfil profesional no está completo. Completá tus datos para seguir operando.'}
      </p>
      <a
        href="/doctors/perfil"
        className="au-onboarding-cta-primary ml-auto"
      >
        {isPt ? 'Completar perfil' : 'Completar perfil'}
      </a>
    </div>
  )
}
