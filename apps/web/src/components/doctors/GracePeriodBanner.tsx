'use client'

import { AlertTriangle } from 'lucide-react'

export function GracePeriodBanner() {
  return (
    <div className="au-onboarding-banner">
      <AlertTriangle aria-hidden="true" className="au-onboarding-banner-icon h-5 w-5" />
      <p className="min-w-0 flex-1 text-sm text-[var(--au-text-primary)]">
        Tu perfil profesional no está completo. Completa tus datos para seguir operando.
      </p>
      <a
        href="/doctors/perfil"
        className="au-onboarding-cta-primary ml-auto"
      >
        Completar perfil
      </a>
    </div>
  )
}
