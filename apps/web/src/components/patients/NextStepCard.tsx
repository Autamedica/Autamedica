'use client'

import { useCallback, useEffect, useState } from 'react'
import { ArrowRight, Brain, Calendar, CheckCircle2, ClipboardList, Clock, ShieldCheck, Video } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import type { AppointmentWithDoctor } from '@/lib/patients/types/appointment'
import { resolveClientLocale, type Locale } from '@/i18n/index'
import { formatPlural } from '@/i18n/formatters'
import {
  DEFAULT_FALLBACK_TIMEZONE,
  formatAppointmentSchedule,
  isValidIanaTimeZone,
} from '@/i18n/patient-localization'
import { BadgeAM, CardAM } from '@/components/ui'

interface PsychiatryStatusResponse {
  intake: { lastPhase: string; completedAt?: string | null } | null
}

interface ContinuityStatusResponse {
  status: string
  request: { id: string; intent: string; triageStatus: string } | null
}

interface ClinicalClosureStatusResponse {
  status: string
  episode: { id: string; label: string; incidents: Array<{ id: string; status: string }> } | null
}

interface NextStepCardProps {
  anamnesisProgress: number
  upcomingAppointment: AppointmentWithDoctor | null
  dateLocale: string
  timeZone?: string
  locale?: Locale
}

type Step =
  | { type: 'anamnesis' }
  | { type: 'psychiatry' }
  | { type: 'appointment' }
  | { type: 'clinicalClosure' }
  | { type: 'continuity' }
  | { type: 'upcoming'; appointment: AppointmentWithDoctor; hoursUntil: number }

function hoursUntil(dateStr: string): number {
  return Math.round((new Date(dateStr).getTime() - Date.now()) / (1000 * 60 * 60))
}

function deriveStep(
  anamnesisProgress: number,
  psychiatryCompleted: boolean,
  continuityPending: boolean,
  clinicalClosurePending: boolean,
  upcomingAppointment: AppointmentWithDoctor | null,
): Step {
  if (upcomingAppointment) {
    return { type: 'upcoming', appointment: upcomingAppointment, hoursUntil: hoursUntil(upcomingAppointment.start_time) }
  }
  if (clinicalClosurePending) return { type: 'clinicalClosure' }
  if (continuityPending) return { type: 'continuity' }
  if (anamnesisProgress < 80) return { type: 'anamnesis' }
  if (!psychiatryCompleted) return { type: 'psychiatry' }
  return { type: 'appointment' }
}

const STEP_CONFIG = {
  anamnesis: {
    icon: ClipboardList,
    iconBg: 'bg-[var(--au-sky-subtle,#f0f9ff)] border border-[var(--au-sky-border,#bae6fd)]',
    iconColor: 'text-[var(--au-icon-rx,#0ea5e9)]',
    title: { es: 'Completá tu historia clínica', pt: 'Preencha seu histórico clínico' },
    description: {
      es: 'Documentá tus antecedentes para tu consulta.',
      pt: 'Registre seu histórico para sua consulta.',
    },
    cta: { es: 'Completar ahora', pt: 'Completar agora' },
    href: '/patients/anamnesis',
    ctaStyle:
      'bg-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-brand-primary-pressed,#0284c7)] text-[var(--au-brand-on-primary,#050505)]',
  },
  psychiatry: {
    icon: Brain,
    iconBg: 'bg-[#fdf4ff] border border-[#f5d0fe]',
    iconColor: 'text-[var(--au-icon-other,#c026d3)]',
    title: { es: 'Evaluación psiquiátrica lista', pt: 'Avaliação psiquiátrica pronta' },
    description: {
      es: 'Iniciá el recorrido de salud mental.',
      pt: 'Inicie a etapa de saúde mental.',
    },
    cta: { es: 'Iniciar evaluación', pt: 'Iniciar avaliação' },
    href: '/patients/psychiatry',
    ctaStyle:
      'bg-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-brand-primary-pressed,#0284c7)] text-[var(--au-brand-on-primary,#050505)]',
  },
  appointment: {
    icon: Calendar,
    iconBg: 'bg-[var(--au-sky-subtle,#f0f9ff)] border border-[var(--au-sky-border,#bae6fd)]',
    iconColor: 'text-[var(--au-icon-rx,#0ea5e9)]',
    title: { es: 'Agendá tu consulta', pt: 'Agende sua consulta' },
    description: {
      es: 'Perfil listo para reservar turno.',
      pt: 'Perfil pronto para agendar horário.',
    },
    cta: { es: 'Ver turnos', pt: 'Ver horários' },
    href: '/patients/appointments',
    ctaStyle:
      'bg-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-brand-primary-pressed,#0284c7)] text-[var(--au-brand-on-primary,#050505)]',
  },
  continuity: {
    icon: Clock,
    iconBg: 'bg-[#f5f3ff] border border-[#ddd6fe]',
    iconColor: 'text-[var(--au-icon-orders,#6d28d9)]',
    title: { es: 'Solicitud en revisión', pt: 'Solicitação em análise' },
    description: {
      es: 'Seguimiento de continuidad en curso.',
      pt: 'Acompanhamento de continuidade em andamento.',
    },
    cta: { es: 'Ver estado', pt: 'Ver status' },
    href: '/patients/psychiatry/continuity',
    ctaStyle:
      'bg-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-brand-primary-pressed,#0284c7)] text-[var(--au-brand-on-primary,#050505)]',
  },
  clinicalClosure: {
    icon: ShieldCheck,
    iconBg: 'bg-[var(--au-success-surface)] border border-[var(--au-success-border)]',
    iconColor: 'text-[var(--au-icon-success,#00a846)]',
    title: { es: 'Caso en revisión', pt: 'Caso em análise' },
    description: {
      es: 'Revisión de cierre incluida.',
      pt: 'Revisão de encerramento incluída.',
    },
    cta: { es: 'Ver estado', pt: 'Ver status' },
    href: '/patients/appointments',
    ctaStyle:
      'bg-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-brand-primary-pressed,#0284c7)] text-[var(--au-brand-on-primary,#050505)]',
  },
} as const

export default function NextStepCard({
  anamnesisProgress,
  upcomingAppointment,
  dateLocale: _dateLocale,
  timeZone,
  locale: localeProp,
}: NextStepCardProps) {
  const [psychiatryCompleted, setPsychiatryCompleted] = useState(false)
  const [continuityPending, setContinuityPending] = useState(false)
  const [clinicalClosurePending, setClinicalClosurePending] = useState(false)
  const [ready, setReady] = useState(false)
  const [locale, setLocale] = useState<Locale>(localeProp ?? 'es')

  const fetchStatuses = useCallback(async () => {
    const [psychiatryRes, continuityRes, clinicalClosureRes] = await Promise.allSettled([
      fetchApi<PsychiatryStatusResponse>('/api/patients/psychiatry-intake'),
      fetchApi<ContinuityStatusResponse>('/api/patients/psychiatry/continuity-request'),
      fetchApi<ClinicalClosureStatusResponse>('/api/patients/clinical-closure/status'),
    ])

    if (psychiatryRes.status === 'fulfilled') {
      const { intake } = psychiatryRes.value
      setPsychiatryCompleted(intake?.lastPhase === 'completed' || !!intake?.completedAt)
    }

    if (continuityRes.status === 'fulfilled') {
      const { status, request } = continuityRes.value
      const triageStatus = request?.triageStatus
      // Only show continuity card if there is a real continuity/renewal request (not evaluation)
      const intent = request?.intent
      setContinuityPending(
        status !== 'none' && !!request?.id && !!triageStatus && triageStatus !== 'resolved'
          && (intent === 'continuity' || intent === 'renewal'),
      )
    }

    if (clinicalClosureRes.status === 'fulfilled') {
      setClinicalClosurePending(clinicalClosureRes.value.status === 'medical_validation_pending')
    }

    setReady(true)
  }, [])

  useEffect(() => {
    setLocale(resolveClientLocale(localeProp))
    void fetchStatuses()
  }, [fetchStatuses, localeProp])

  if (!ready) return null

  const step = deriveStep(anamnesisProgress, psychiatryCompleted, continuityPending, clinicalClosurePending, upcomingAppointment)
  const lang = locale
  const activeTimeZone =
    timeZone && isValidIanaTimeZone(timeZone) ? timeZone : DEFAULT_FALLBACK_TIMEZONE

  if (step.type === 'upcoming') {
    const { appointment, hoursUntil: hours } = step
    const doctorName = appointment.doctor
      ? `Dr. ${appointment.doctor.first_name ?? ''} ${appointment.doctor.last_name ?? ''}`.trim()
      : (lang === 'pt' ? 'seu médico' : 'tu médico')
    const timeLabel =
      hours <= 0
        ? (lang === 'pt' ? 'Consulta em andamento' : 'Consulta en curso')
        : formatPlural(
            lang,
            hours,
            lang === 'pt'
              ? { one: 'em {n} hora', other: 'em {n} horas' }
              : { one: 'en {n} hora', other: 'en {n} horas' },
          )
    const schedule = formatAppointmentSchedule(appointment.start_time, {
      locale: lang,
      timeZone: activeTimeZone,
      doctorTimeZone: appointment.doctor?.timezone ?? null,
      weekday: 'short',
      month: 'short',
    })

    return (
      <CardAM variant="default" padding="md" className="mb-6 overflow-hidden">
        <BadgeAM variant="primary" size="sm" className="mb-2 uppercase tracking-wider">
          {lang === 'pt' ? 'Seu próximo passo' : 'Tu próximo paso'}
        </BadgeAM>
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)]">
            <Video className="h-[18px] w-[18px] text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-[var(--au-text-primary)]">
              {lang === 'pt' ? `Consulta com ${doctorName}` : `Consulta con ${doctorName}`}
            </p>
            <p className="mt-0.5 text-sm text-[var(--au-text-secondary)]">
              {schedule.fullLabel}
              {' · '}
              <span className="font-semibold text-[var(--au-text-primary)]">{timeLabel}</span>
            </p>
            <a
              href="/patients/appointments"
              className="au-press mt-3 inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[var(--au-brand-primary,#0ea5e9)] px-4 py-2 text-sm font-semibold text-[var(--au-brand-on-primary,#050505)] shadow-sm transition-colors motion-reduce:transition-none hover:bg-[var(--au-brand-primary-pressed,#0284c7)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2"
            >
              <Video className="h-3.5 w-3.5" aria-hidden="true" />
              {lang === 'pt' ? 'Entrar na chamada' : 'Entrar a la llamada'}
            </a>
          </div>
        </div>
      </CardAM>
    )
  }

  const config = STEP_CONFIG[step.type]
  const StepIcon = config.icon

  return (
    <CardAM variant="default" padding="md" className="mb-6 overflow-hidden">
      <BadgeAM variant="primary" size="sm" className="mb-3 uppercase tracking-wider">
        {lang === 'pt' ? 'Seu próximo passo' : 'Tu próximo paso'}
      </BadgeAM>
      <div className="flex items-start gap-3">
        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${config.iconBg}`}>
          <StepIcon className={`h-[18px] w-[18px] ${config.iconColor}`} aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-[var(--au-text-primary)]">{config.title[lang]}</p>
          <p className="mt-0.5 text-sm text-[var(--au-text-muted)]">{config.description[lang]}</p>
          <a
            href={config.href}
            className={`au-press mt-3 inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold shadow-sm transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2 ${config.ctaStyle}`}
          >
            {config.cta[lang]}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>
    </CardAM>
  )
}

const QUICK_LINKS = [
  { label: { es: 'Historial', pt: 'Histórico' }, href: '/patients/medical-history', icon: CheckCircle2, color: 'text-[var(--au-icon-success,#00a846)]' },
  { label: { es: 'Comunidad', pt: 'Comunidade' }, href: '/patients/community', icon: Clock, color: 'text-[var(--au-icon-rx,#0ea5e9)]' },
  { label: { es: 'Salud mental', pt: 'Saúde mental' }, href: '/patients/psychiatry', icon: Brain, color: 'text-[var(--au-icon-other,#c026d3)]' },
] as const

export function QuickLinks() {
  const [locale, setLocale] = useState<'es' | 'pt'>('es')

  useEffect(() => {
    setLocale(resolveClientLocale())
  }, [])

  return (
    <details className="mb-6 rounded-2xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] px-4 py-3 shadow-[var(--au-elevation-card)]">
      <summary className="cursor-pointer list-none text-xs font-semibold text-[var(--au-text-primary)] select-none">
        {locale === 'pt' ? 'Mais atalhos' : 'Más accesos'}
      </summary>
      <div className="mt-3 flex flex-wrap gap-2 pb-1">
        {QUICK_LINKS.map(({ label, href, icon: Icon, color }) => (
          <a
            key={href}
            href={href}
            className="flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] px-3.5 py-2 text-xs font-semibold text-[var(--au-text-primary)] transition-colors motion-reduce:transition-none hover:border-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-sky-subtle,#f0f9ff)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
          >
            <Icon className={`h-3.5 w-3.5 ${color}`} aria-hidden="true" />
            {label[locale]}
          </a>
        ))}
      </div>
    </details>
  )
}
