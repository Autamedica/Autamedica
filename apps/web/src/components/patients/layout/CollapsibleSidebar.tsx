'use client'

import {
    Bot,
    Brain,
    Calendar,
    ChevronLeft,
    ChevronRight,
    ClipboardList,
    FileText,
    Home,
    LogOut,
    MessageSquare,
    Settings,
    User,
    Video,
} from 'lucide-react'
import type { MouseEvent } from 'react'
import { useCallback, useEffect, useState } from 'react'
import { usePatientSession } from '@/hooks/patients/usePatientSession'
import { resolveClientLocale, type Locale } from '@/i18n/index'
import { PATIENT_CANONICAL_ROUTES } from '@/lib/patients/navigation'

type NavigationItem = {
  icon: typeof Home
  key: string
  label: { es: string; pt: string }
  href: string
  /** Optional custom PNG icon path (overrides Lucide icon) */
  customIcon?: string
}

type BottomItem = NavigationItem & {
  assistant?: boolean
  openChat?: boolean
}

const navigationItems: NavigationItem[] = [
  { key: 'home', icon: Home, label: { es: 'Inicio', pt: 'Início' }, href: PATIENT_CANONICAL_ROUTES.home, customIcon: '/images/premium/sidebar/home.webp' },
  { key: 'anamnesis', icon: ClipboardList, label: { es: 'Mi historial de salud', pt: 'Meu histórico de saúde' }, href: PATIENT_CANONICAL_ROUTES.anamnesis },
  { key: 'psychiatry', icon: Brain, label: { es: 'Salud mental', pt: 'Saúde mental' }, href: PATIENT_CANONICAL_ROUTES.psychiatry },
  { key: 'history', icon: FileText, label: { es: 'Mis medicamentos y recetas', pt: 'Meus medicamentos e receitas' }, href: PATIENT_CANONICAL_ROUTES.prescriptions, customIcon: '/images/premium/sidebar/medical_history.webp' },
  { key: 'agenda', icon: Calendar, label: { es: 'Mi agenda', pt: 'Minha agenda' }, href: PATIENT_CANONICAL_ROUTES.appointments, customIcon: '/images/premium/sidebar/appointments.webp' },
  { key: 'online', icon: Video, label: { es: 'Solicitar atención', pt: 'Solicitar atendimento' }, href: PATIENT_CANONICAL_ROUTES.immediateCare },
  { key: 'community', icon: MessageSquare, label: { es: 'Foro de pacientes', pt: 'Comunidade' }, href: PATIENT_CANONICAL_ROUTES.community },
]

const bottomItems: BottomItem[] = [
  { key: 'assistant', icon: Bot, label: { es: 'Asistente Auta', pt: 'Assistente Auta' }, href: '#', assistant: true, openChat: true },
  { key: 'settings', icon: Settings, label: { es: 'Configuración', pt: 'Configurações' }, href: '/patients/settings' },
]

export function CollapsibleSidebar({ locale: propLocale }: { locale?: Locale } = {}) {
  const [locale, setLocale] = useState<Locale>(propLocale ?? 'es')
  const isPt = locale === 'pt'
  const [hoveredItem, setHoveredItem] = useState<string | null>(null)
  const [pathname, setPathname] = useState('')
  const { profile, signOut } = usePatientSession()
  const [signingOut, setSigningOut] = useState(false)

  useEffect(() => {
    setPathname(window.location.pathname)
    setLocale(resolveClientLocale(propLocale))
  }, [propLocale])

  const userName = [profile?.firstName, profile?.lastName].filter(Boolean).join(' ') || 'Paciente'
  const userInitials = (() => {
    const first = profile?.firstName?.[0] ?? ''
    const last = profile?.lastName?.[0] ?? ''
    return (first + last).toUpperCase() || 'P'
  })()

  const handleSignOut = useCallback(async () => {
    setSigningOut(true)
    try {
      await signOut()
      window.location.href = '/auth/login'
    } catch {
      setSigningOut(false)
    }
  }, [signOut])

  const [isCollapsed, setIsCollapsed] = useState(() => {
    if (typeof window === 'undefined') return false
    const saved = localStorage.getItem('sidebar-collapsed')
    return saved === 'true'
  })

  const toggleSidebar = () => {
    const newState = !isCollapsed
    setIsCollapsed(newState)
    localStorage.setItem('sidebar-collapsed', String(newState))
  }

  const isActive = (href: string): boolean => {
    return pathname === href || pathname.startsWith(`${href}/`)
  }

  const handleBottomItemClick = (item: BottomItem, event: MouseEvent<HTMLAnchorElement>) => {
    if (!item.openChat) return
    event.preventDefault()
    window.dispatchEvent(new Event('open-auta-chat'))
  }

  return (
    <aside
      className={`relative flex flex-col border-r border-stone-200 bg-white py-6 shadow-sm transition-all duration-300 ${
        isCollapsed ? 'w-[64px]' : 'w-60'
      }`}
    >
      <button
        onClick={toggleSidebar}
        className="absolute -right-3 top-6 z-10 flex h-6 w-6 items-center justify-center rounded-full border border-stone-200 bg-white shadow-md transition hover:bg-stone-50"
        aria-label={isCollapsed ? (isPt ? 'Expandir barra lateral' : 'Expandir sidebar') : (isPt ? 'Recolher barra lateral' : 'Colapsar sidebar')}
      >
        {isCollapsed ? (
          <ChevronRight className="h-4 w-4 text-stone-600" />
        ) : (
          <ChevronLeft className="h-4 w-4 text-stone-600" />
        )}
      </button>

      <div className={`mb-8 px-4 ${isCollapsed ? 'px-2' : ''}`}>
        <div
          className={`relative mx-auto cursor-pointer group ${isCollapsed ? 'h-10 w-10' : 'h-12 w-12'}`}
          title={userName || (isPt ? 'Usuário' : 'Usuario')}
        >
          <div
            className={`flex items-center justify-center rounded-xl bg-stone-700 font-bold text-white shadow-md transition-colors group-hover:bg-stone-800 ${
              isCollapsed ? 'h-10 w-10 text-xs' : 'h-12 w-12 text-sm'
            }`}
          >
            {isCollapsed ? userInitials[0] : userInitials || <User className="h-5 w-5" />}
          </div>
        </div>
        {!isCollapsed && userName && (
          <p className="mt-2 truncate text-center text-xs font-medium leading-tight text-stone-700">
            {userName.split(' ')[0]}
          </p>
        )}
      </div>

      <nav className="flex-1 space-y-1 px-2">
        {navigationItems.map((item) => {
          const Icon = item.icon
          const label = item.label[locale]
          const isHovered = hoveredItem === item.key
          const isCurrent = isActive(item.href)

          return (
            <div key={item.key} className="relative">
              <a
                href={item.href}
                className={`group relative flex items-center gap-3 rounded-xl px-3 py-3 transition-all ${
                  isCurrent
                    ? 'bg-stone-800 text-white shadow-md'
                    : 'text-stone-700 hover:bg-stone-100 hover:text-stone-900'
                } ${isCollapsed ? 'justify-center' : ''}`}
                onMouseEnter={() => setHoveredItem(item.key)}
                onMouseLeave={() => setHoveredItem(null)}
              >
                {item.customIcon ? (
                  <img
                    src={item.customIcon}
                    alt={label}
                    className={`h-5 w-5 flex-shrink-0 object-contain ${
                      isCurrent ? 'brightness-200' : 'opacity-80 group-hover:opacity-100'
                    }`}
                  />
                ) : (
                  <Icon className="h-5 w-5 flex-shrink-0" />
                )}
                {!isCollapsed && <span className="truncate text-sm font-medium">{label}</span>}
              </a>

              {isCollapsed && isHovered && (
                <div className="absolute left-full top-1/2 z-50 ml-2 -translate-y-1/2 whitespace-nowrap rounded-lg bg-stone-800 px-3 py-2 text-xs font-medium text-white shadow-xl">
                  {label}
                  <div className="absolute right-full top-1/2 -translate-y-1/2 border-4 border-transparent border-r-stone-800" />
                </div>
              )}
            </div>
          )
        })}
      </nav>

      <div className="mx-4 my-4 border-t border-stone-300" />

      <div className="space-y-1 px-2">
        {bottomItems.map((item) => {
          const Icon = item.icon
          const label = item.label[locale]
          const isHovered = hoveredItem === item.key
          const isAssistant = item.assistant

          return (
            <div key={item.key} className="relative">
              <a
                href={item.href}
                className={`group relative flex items-center gap-3 rounded-xl px-3 py-3 transition-all ${
                  isAssistant
                    ? 'bg-gradient-to-br from-stone-700 to-stone-800 text-white shadow-md'
                    : 'text-stone-700 hover:bg-stone-100 hover:text-stone-900'
                } ${isCollapsed ? 'justify-center' : ''}`}
                onMouseEnter={() => setHoveredItem(item.key)}
                onMouseLeave={() => setHoveredItem(null)}
                onClick={(event) => handleBottomItemClick(item, event)}
              >
                <Icon className={`h-5 w-5 flex-shrink-0 ${isAssistant ? 'animate-pulse' : ''}`} />
                {!isCollapsed && <span className="truncate text-sm font-medium">{label}</span>}

                {isAssistant && (
                  <span className="absolute -top-1 -right-1 flex h-5 w-5">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-stone-400 opacity-75"></span>
                    <span className="relative inline-flex h-5 w-5 items-center justify-center rounded-full bg-stone-600 text-[8px] font-bold text-white">
                      AI
                    </span>
                  </span>
                )}
              </a>

              {isCollapsed && isHovered && (
                <div className="absolute left-full top-1/2 z-50 ml-2 -translate-y-1/2 whitespace-nowrap rounded-lg bg-stone-800 px-3 py-2 text-xs font-medium text-white shadow-xl">
                  {label}
                  <div className="absolute right-full top-1/2 -translate-y-1/2 border-4 border-transparent border-r-stone-800" />
                </div>
              )}
            </div>
          )
        })}

        {/* Logout */}
        <div className="relative mt-2">
          <button
            onClick={handleSignOut}
            disabled={signingOut}
            className={`group relative flex w-full items-center gap-3 rounded-xl px-3 py-3 text-red-500 transition-all hover:bg-red-50 hover:text-red-700 disabled:opacity-50 ${
              isCollapsed ? 'justify-center' : ''
            }`}
            onMouseEnter={() => setHoveredItem('logout')}
            onMouseLeave={() => setHoveredItem(null)}
          >
            <LogOut className="h-5 w-5 flex-shrink-0" />
            {!isCollapsed && (
              <span className="truncate text-sm font-medium">
                {signingOut ? (isPt ? 'Saindo...' : 'Cerrando...') : (isPt ? 'Sair' : 'Cerrar sesión')}
              </span>
            )}
          </button>

          {isCollapsed && hoveredItem === 'logout' && (
            <div className="absolute left-full top-1/2 z-50 ml-2 -translate-y-1/2 whitespace-nowrap rounded-lg bg-stone-800 px-3 py-2 text-xs font-medium text-white shadow-xl">
              {isPt ? 'Sair' : 'Cerrar sesión'}
              <div className="absolute right-full top-1/2 -translate-y-1/2 border-4 border-transparent border-r-stone-800" />
            </div>
          )}
        </div>
      </div>
    </aside>
  )
}
