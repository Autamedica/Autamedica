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
  { key: 'consultar', label: { es: 'Solicitar atención', pt: 'Solicitar atendimento' }, href: PATIENT_CANONICAL_ROUTES.requestCare, icon: Video, center: true },
  { key: 'historial', label: { es: 'Mis recetas', pt: 'Minhas receitas' }, href: PATIENT_CANONICAL_ROUTES.prescriptions, icon: Pill },
  { key: 'comunidad', label: { es: 'Comunidad', pt: 'Comunidade' }, href: PATIENT_CANONICAL_ROUTES.community, icon: MessageCircle },
]

export default function BottomNav({ activeTab = 'inicio', locale: propLocale }: BottomNavProps) {
  const [locale, setLocale] = useState<Locale>(propLocale ?? 'es')
  useEffect(() => {
    setLocale(resolveClientLocale(propLocale))
  }, [propLocale])

  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-gray-100 bg-white/90 backdrop-blur-xl md:hidden">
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
                  className="flex h-14 w-14 items-center justify-center rounded-full bg-gray-900 shadow-lg transition-transform active:scale-95"
                  style={{
                    boxShadow: isActive
                      ? '0 0 20px rgba(0,0,0,0.15), 0 4px 12px rgba(0,0,0,0.2)'
                      : '0 4px 12px rgba(0,0,0,0.15)',
                  }}
                >
                  <Icon className="h-6 w-6 text-white" />
                </div>
                <span className={`text-[10px] font-medium ${isActive ? 'text-gray-900' : 'text-gray-400'}`}>
                  {text}
                </span>
              </a>
            )
          }

          return (
            <a
              key={key}
              href={href}
              className="flex flex-col items-center gap-0.5 px-3 py-2"
            >
              <Icon className={`h-5 w-5 transition-colors ${isActive ? 'text-gray-900' : 'text-gray-400'}`} />
              <span className={`text-[10px] font-medium transition-colors ${isActive ? 'text-gray-900' : 'text-gray-400'}`}>
                {text}
              </span>
            </a>
          )
        })}
      </div>
    </nav>
  )
}
