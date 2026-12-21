'use client'

import { Check, Camera, Wifi, FileText, Clock, Lightbulb } from 'lucide-react'
import { useState, useEffect, useCallback } from 'react'
import { resolveClientLocale } from '@/i18n/index'
import { BadgeAM, CardAM, MotionFeedbackContainer } from '@/components/ui'

interface PreConsultationReminderProps {
  doctorName: string
  specialty: string
  scheduledAt: string
  appointmentId: string
  locale?: string
}

interface ChecklistItem {
  id: string
  labelEs: string
  labelPt: string
  icon: typeof Wifi
  href?: string
}

const CHECKLIST_ITEMS: ChecklistItem[] = [
  {
    id: 'wifi',
    labelEs: 'Verificá tu conexión a internet',
    labelPt: 'Verifique sua conexão com a internet',
    icon: Wifi,
  },
  {
    id: 'camera',
    labelEs: 'Probá tu cámara y micrófono',
    labelPt: 'Teste sua câmera e microfone',
    icon: Camera,
    href: '/patients/test-camera',
  },
  {
    id: 'docs',
    labelEs: 'Tené a mano estudios o recetas recientes',
    labelPt: 'Tenha em mãos exames ou receitas recentes',
    icon: FileText,
  },
  {
    id: 'place',
    labelEs: 'Buscá un lugar tranquilo y bien iluminado',
    labelPt: 'Procure um local tranquilo e bem iluminado',
    icon: Lightbulb,
  },
]

function getStorageKey(appointmentId: string) {
  return `au-preconsult-${appointmentId}`
}

function loadChecked(appointmentId: string): Record<string, boolean> {
  try {
    const raw = sessionStorage.getItem(getStorageKey(appointmentId))
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

function saveChecked(appointmentId: string, checked: Record<string, boolean>) {
  try {
    sessionStorage.setItem(getStorageKey(appointmentId), JSON.stringify(checked))
  } catch {
    // sessionStorage full or unavailable
  }
}

function formatCountdown(diffMs: number, isPt: boolean): string {
  if (diffMs <= 0) return isPt ? 'agora' : 'ahora'
  const totalMin = Math.floor(diffMs / 60_000)
  const hours = Math.floor(totalMin / 60)
  const mins = totalMin % 60
  if (hours > 0 && mins > 0) return `${hours}h ${mins}min`
  if (hours > 0) return `${hours}h`
  return `${mins}min`
}

export default function PreConsultationReminder({
  doctorName,
  specialty,
  scheduledAt,
  appointmentId,
  locale = 'es-AR',
}: PreConsultationReminderProps) {
  const resolvedLocale = resolveClientLocale(
    locale.toLowerCase().startsWith('pt') ? 'pt' : locale.toLowerCase().startsWith('es') ? 'es' : undefined,
  )
  const isPt = resolvedLocale === 'pt'
  const [checked, setChecked] = useState<Record<string, boolean>>({})
  const [diffMs, setDiffMs] = useState(() => new Date(scheduledAt).getTime() - Date.now())

  useEffect(() => {
    setChecked(loadChecked(appointmentId))
  }, [appointmentId])

  useEffect(() => {
    const tick = () => setDiffMs(new Date(scheduledAt).getTime() - Date.now())
    tick()
    const id = setInterval(tick, 60_000)
    return () => clearInterval(id)
  }, [scheduledAt])

  const toggle = useCallback((itemId: string) => {
    setChecked(prev => {
      const next = { ...prev, [itemId]: !prev[itemId] }
      saveChecked(appointmentId, next)
      return next
    })
  }, [appointmentId])

  if (diffMs <= 0 || diffMs > 2 * 60 * 60 * 1000) return null

  const checkedCount = CHECKLIST_ITEMS.filter(i => checked[i.id]).length
  const allDone = checkedCount === CHECKLIST_ITEMS.length
  const isUrgent = diffMs <= 30 * 60 * 1000

  const bgClass = isUrgent
    ? 'bg-[var(--au-sky-tint,#e0f2fe)] border-[var(--au-brand-primary,#0ea5e9)]'
    : 'bg-[var(--au-sky-subtle,#f0f9ff)] border-[var(--au-sky-border,#bae6fd)]'

  const countdownColor = 'text-[var(--au-text-primary)]'

  return (
    <MotionFeedbackContainer role="status" ariaLive="polite" className="mb-6">
      <CardAM variant="default" padding="md" className={`${bgClass} transition-colors duration-300 motion-reduce:transition-none`}>
        <div className="mb-4">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />
            <span className={`text-sm font-bold ${countdownColor}`}>
              {isPt
                ? `Sua consulta começa em ${formatCountdown(diffMs, true)}`
                : `Tu consulta empieza en ${formatCountdown(diffMs, false)}`}
            </span>
          </div>
          <p className="mt-1 text-sm text-[var(--au-text-secondary)]">
            {doctorName} &middot; {specialty}
          </p>
        </div>

        <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--au-text-muted)]">
          {isPt ? 'Prepare-se para a consulta' : 'Preparate para la consulta'}
        </p>
        <ul className="space-y-2.5">
          {CHECKLIST_ITEMS.map(item => {
            const isChecked = !!checked[item.id]
            const Icon = item.icon
            const label = isPt ? item.labelPt : item.labelEs
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => toggle(item.id)}
                  className="flex min-h-[36px] w-full items-center gap-3 rounded-lg text-left transition-opacity duration-200 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-1"
                >
                  <div
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-all duration-200 motion-reduce:transition-none ${
                      isChecked
                        ? 'border-[var(--au-icon-success,#00a846)] bg-[var(--au-icon-success,#00a846)] text-white'
                        : 'border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)]'
                    }`}
                  >
                    {isChecked && <Check className="h-3 w-3" aria-hidden="true" />}
                  </div>
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isChecked ? 'text-[var(--au-text-muted)]' : 'text-[var(--au-icon-rx,#0ea5e9)]'
                    }`}
                    aria-hidden="true"
                  />
                  <span
                    className={`text-sm transition-all duration-200 motion-reduce:transition-none ${
                      isChecked ? 'text-[var(--au-text-muted)] line-through' : 'text-[var(--au-text-primary)]'
                    }`}
                  >
                    {item.href ? (
                      <a
                        href={item.href}
                        onClick={e => e.stopPropagation()}
                        className="underline decoration-[var(--au-brand-primary,#0ea5e9)] decoration-dotted underline-offset-2 hover:text-[var(--au-text-primary)]"
                      >
                        {label}
                      </a>
                    ) : (
                      label
                    )}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>

        <div className="mt-4">
          {allDone ? (
            <BadgeAM variant="success" dot>
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              {isPt ? 'Tudo pronto' : 'Estás listo'}
            </BadgeAM>
          ) : (
            <p className="text-xs font-medium text-[var(--au-text-muted)]">
              {isPt
                ? `${checkedCount} de ${CHECKLIST_ITEMS.length} concluídos`
                : `${checkedCount} de ${CHECKLIST_ITEMS.length} completados`}
            </p>
          )}
        </div>
      </CardAM>
    </MotionFeedbackContainer>
  )
}
