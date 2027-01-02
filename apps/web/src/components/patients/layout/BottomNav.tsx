'use client'

import { useEffect, useState } from 'react'
import { Calendar, Home, MessageCircle, Pill, Video } from 'lucide-react'
import { resolveClientLocale, type Locale } from '@/i18n/index'
import { PATIENT_CANONICAL_ROUTES } from '@/lib/patients/navigation'

export type PatientTab = 'inicio' | 'agenda' | 'consultar' | 'historial' | 'comunidad'

interface BottomNavProps {
  activeTab?: PatientTab
  locale?: Locale
}

const TABS: Array<{
  key: PatientTab
  label: { es: string; pt: string }
  href: string
  icon: typeof Home
  center?: boolean
}> = [
  { key: 'inicio', label: { es: 'Inicio', pt: 'Início' }, href: PATIENT_CANONICAL_ROUTES.home, icon: Home },
  { key: 'agenda', label: { es: 'Mi agenda', pt: 'Minha agenda' }, href: PATIENT_CANONICAL_ROUTES.appointments, icon: Calendar },
  { key: 'consultar', label: { es: 'Solicitar atención', pt: 'Solicitar atendimento' }, href: PATIENT_CANONICAL_ROUTES.immediateCare, icon: Video, center: true },
  { key: 'historial', label: { es: 'Mis recetas', pt: 'Minhas receitas' }, href: PATIENT_CANONICAL_ROUTES.prescriptions, icon: Pill },
  { key: 'comunidad', label: { es: 'Comunidad', pt: 'Comunidade' }, href: PATIENT_CANONICAL_ROUTES.community, icon: MessageCircle },
]

export default function BottomNav({ activeTab = 'inicio', locale: propLocale }: BottomNavProps) {
  const [locale, setLocale] = useState<Locale>(propLocale ?? 'es')
  useEffect(() => {
    setLocale(resolveClientLocale(propLocale))
  }, [propLocale])

  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--au-sky-border,#bae6fd)] bg-white/95 backdrop-blur-xl md:hidden">
      <div className="mx-auto flex max-w-lg items-end justify-around px-2 pb-[env(safe-area-inset-bottom)]">
        {TABS.map(({ key, label, href, icon: Icon, center }) => {
          const isActive = activeTab === key
          const text = label[locale]

          if (center) {
            return (
              <a
                key={key}
                href={href}
                className="group -mt-5 flex flex-col items-center gap-0.5 pb-2"
              >
                <div
                  className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--au-brand-primary,#0ea5e9)] text-[var(--au-brand-on-primary,#050505)] shadow-lg hover:bg-[var(--au-brand-primary-pressed,#0284c7)] transition-transform active:scale-95"
                  style={{
                    boxShadow: isActive
                      ? '0 0 20px rgba(14,165,233,0.22), 0 4px 12px rgba(5,5,5,0.14)'
                      : '0 4px 12px rgba(5,5,5,0.12)',
                  }}
                >
                  <Icon className="h-6 w-6 text-current" />
                </div>
                <span className={`text-[11px] ${isActive ? 'font-semibold text-[var(--au-text-primary)]' : 'font-medium text-[var(--au-text-secondary)]'}`}>
                  {text}
                </span>
              </a>
            )
          }

          return (
            <a
              key={key}
              href={href}
              className={`flex flex-col items-center gap-0.5 rounded-xl px-3 py-2 transition-colors ${isActive ? 'bg-[var(--au-sky-subtle,#f0f9ff)]' : ''}`}
            >
              <Icon className={`h-5 w-5 transition-colors ${isActive ? 'text-[var(--au-brand-primary,#0ea5e9)]' : 'text-[var(--au-text-secondary)]'}`} />
              <span className={`text-[11px] transition-colors ${isActive ? 'font-semibold text-[var(--au-text-primary)]' : 'font-medium text-[var(--au-text-secondary)]'}`}>
                {text}
              </span>
            </a>
          )
        })}
      </div>
    </nav>
  )
}
