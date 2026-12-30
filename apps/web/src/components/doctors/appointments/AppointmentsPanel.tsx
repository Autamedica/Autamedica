"use client"

import { useEffect, useMemo, useState } from 'react'
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Calendar,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  CreditCard,
  FileText,
  Globe,
  List,
  Pill,
  Plus,
  Stethoscope,
  User,
  Video,
  XCircle,
} from 'lucide-react'
import type { Appointment } from '@autamedica/types'
import { useAuthenticatedUser } from '@/hooks/doctors/useAuthenticatedUser'
import { useCurrentDoctor } from '@/hooks/doctors/useRealDoctors'
import { useDoctorAppointments } from '@/hooks/doctors/useDoctorAppointments'
import { resolvePatientNameMap } from '@/lib/doctors/services/appointment.service'
import { getCallWindowStatus } from '@/lib/calls/lib/call-error-messages'
import { CreateAppointmentModal } from './CreateAppointmentModal'
import { AppointmentDetailsPanel } from './AppointmentDetailsPanel'
import { usePatientContext, type PatientContextData } from '@/hooks/doctors/usePatientContext'
import { StartCallButton } from '../calls/StartCallButton'
import type {
  DoctorAppointmentFormValues,
  DoctorAppointmentRecord,
} from '@/lib/doctors/types/appointments'
import type { AppointmentAttendanceSummary } from '@/lib/calls/services/attendance.backend'
import type { Locale } from '@/i18n/index'
import { resolveClientLocale } from '@/i18n/index'
import {
  classifyAppointmentBucket,
  computeDoctorAgendaCounters,
  formatDoctorAppointmentSchedule,
  formatDoctorHumanError,
  getAppointmentStatusMeta,
  getDateKeyInTimeZone,
  getEffectiveAppointmentStatus,
  resolveDoctorLocalization,
  type AppointmentStatusMeta,
} from '@/lib/doctors/services/doctor-coherence'

function cleanAppointmentNotes(notes: string | null | undefined): string {
  return notes?.replace(/\[INVITADO:[^\]]+\]/, '').trim() ?? ''
}

type AttendanceChipIcon =
  | 'clock'
  | 'activity'
  | 'check-circle'
  | 'alert-triangle'
  | 'x-circle'
  | 'alert-circle'

function renderAttendanceChipIcon(icon: AttendanceChipIcon) {
  switch (icon) {
    case 'clock':
      return <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
    case 'activity':
      return <Activity className="h-3 w-3 shrink-0" aria-hidden="true" />
    case 'check-circle':
      return <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
    case 'alert-triangle':
      return <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
    case 'x-circle':
      return <XCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
    case 'alert-circle':
    default:
      return <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
  }
}

function getAttendanceChipMeta(
  attendance: AppointmentAttendanceSummary | null | undefined,
  isPt: boolean,
): { label: string; badgeClass: string; icon: AttendanceChipIcon } | null {
  if (!attendance) return null

  if (attendance.liveState === 'esperando_medico') {
    const waitMin =
      attendance.patientWaitSeconds !== null ? Math.floor(attendance.patientWaitSeconds / 60) : null
    const suffix = waitMin !== null && waitMin > 0 ? ` · ${waitMin} min` : ''
    return {
      label: isPt ? `Paciente aguardando${suffix}` : `Paciente esperando${suffix}`,
      badgeClass: 'border border-sky-400 bg-sky-100 text-sky-950',
      icon: 'clock',
    }
  }
  if (attendance.liveState === 'en_atencion') {
    return {
      label: isPt ? 'Em atendimento' : 'En atención',
      badgeClass: 'border border-sky-600 bg-sky-600 text-white',
      icon: 'activity',
    }
  }
  if (attendance.liveState === 'esperando_paciente') {
    return {
      label: isPt ? 'Aguardando paciente' : 'Esperando paciente',
      badgeClass: 'border border-sky-200 bg-sky-50 text-sky-900',
      icon: 'clock',
    }
  }

  switch (attendance.finalState) {
    case 'atendida':
      return {
        label: isPt ? 'Atendida' : 'Atendida',
        badgeClass: 'border border-sky-300 bg-sky-50 text-sky-900',
        icon: 'check-circle',
      }
    case 'medico_ausente':
      return {
        label: isPt ? 'Médico ausente' : 'Médico ausente',
        badgeClass: 'border border-slate-900 bg-slate-900 text-white',
        icon: 'alert-triangle',
      }
    case 'paciente_ausente':
      return {
        label: isPt ? 'Paciente ausente' : 'Paciente ausente',
        badgeClass: 'border border-slate-300 bg-slate-100 text-slate-800',
        icon: 'x-circle',
      }
    case 'sin_match':
      return {
        label: isPt ? 'Sem encontro' : 'Sin match',
        badgeClass: 'border border-slate-700 bg-white text-slate-900',
        icon: 'alert-circle',
      }
    case 'ambigua':
      return {
        label: isPt ? 'Em revisão' : 'Ambigua',
        badgeClass: 'border border-dashed border-slate-400 bg-slate-50 text-slate-800',
        icon: 'alert-circle',
      }
    default:
      return null
  }
}

function renderStatusIcon(iconName: AppointmentStatusMeta['iconName']) {
  switch (iconName) {
    case 'credit-card':
      return <CreditCard className="h-3 w-3" aria-hidden="true" />
    case 'check-circle':
      return <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
    case 'video':
      return <Activity className="h-3 w-3" aria-hidden="true" />
    case 'check':
      return <Check className="h-3 w-3" aria-hidden="true" />
    case 'x-circle':
      return <XCircle className="h-3 w-3" aria-hidden="true" />
    case 'alert-circle':
      return <AlertCircle className="h-3 w-3" aria-hidden="true" />
    case 'clock':
      return <Clock className="h-3 w-3" aria-hidden="true" />
    case 'calendar':
    default:
      return <Calendar className="h-3 w-3" aria-hidden="true" />
  }
}

const TERMINAL_APPOINTMENT_STATUSES = new Set(['cancelled', 'completed', 'no_show'])
const ACTIVE_APPOINTMENT_STATUSES = new Set(['in_progress', 'scheduled', 'confirmed', 'payment_pending'])

function getAppointmentSortBucket(appointment: Appointment, nowMs: number): number {
  const status = appointment.status ?? 'scheduled'
  const startMs = Date.parse(appointment.start_time)
  const isFutureOrRecent = !Number.isNaN(startMs) && startMs >= nowMs - 30 * 60 * 1000

  if (status === 'in_progress') return 0
  if (ACTIVE_APPOINTMENT_STATUSES.has(status) && isFutureOrRecent) return 1
  if (ACTIVE_APPOINTMENT_STATUSES.has(status)) return 2
  if (TERMINAL_APPOINTMENT_STATUSES.has(status)) return 4
  return 3
}

function sortAppointmentsForAgenda(left: Appointment, right: Appointment, nowMs: number): number {
  const leftBucket = getAppointmentSortBucket(left, nowMs)
  const rightBucket = getAppointmentSortBucket(right, nowMs)
  if (leftBucket !== rightBucket) return leftBucket - rightBucket

  const leftStart = Date.parse(left.start_time)
  const rightStart = Date.parse(right.start_time)
  const safeLeft = Number.isNaN(leftStart) ? 0 : leftStart
  const safeRight = Number.isNaN(rightStart) ? 0 : rightStart

  return leftBucket === 4 ? safeRight - safeLeft : safeLeft - safeRight
}

function getAnamnesisUrl(patientId: string): string {
  return `/api/doctors/patients/${patientId}/anamnesis?format=html`
}

function ClinicalContextSummary({
  appointment,
  context,
  loading,
  locale,
  dense = false,
}: {
  appointment: Appointment
  context: PatientContextData | null
  loading: boolean
  locale: Locale
  dense?: boolean
}) {
  const isPt = locale === 'pt'
  const fallbackReason = cleanAppointmentNotes(appointment.notes)
  const hasPatient = Boolean(appointment.patient_id)
  const hasAnamnesis = context?.hasAnamnesis === true
  const canOpenAnamnesis = hasPatient && hasAnamnesis

  const reasonLabel =
    context?.chiefComplaint ??
    (fallbackReason || (isPt ? 'Não especificado' : 'No especificado'))
  const emptyClinicalText = !hasPatient
    ? isPt ? 'Convidado sem prontuário vinculado' : 'Invitado sin expediente vinculado'
    : hasAnamnesis
      ? isPt ? 'Sem dado registrado' : 'Sin dato registrado'
      : isPt ? 'Sem anamnese compartilhada' : 'Sin anamnesis compartida'
  const chronicDiseases = context?.chronicDiseases ?? []
  const allergies = context?.allergies ?? []
  const hasRelevantHistory = chronicDiseases.length > 0 || allergies.length > 0

  return (
    <>
      {loading ? (
        <div className="flex items-center justify-center gap-3 rounded-2xl bg-[#F8FBFF] py-4">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-[#0EA5E9] border-t-transparent" />
          <span className="text-xs font-medium text-slate-600">
            {isPt ? 'Carregando contexto clínico...' : 'Cargando contexto clínico...'}
          </span>
        </div>
      ) : (
        <div className={`grid ${dense ? 'gap-4 sm:grid-cols-3' : 'gap-6 sm:grid-cols-3'}`}>
          <div className="space-y-1.5">
            <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#0284C7]">
              <Stethoscope className="h-3.5 w-3.5 text-[#0EA5E9]" />
              {isPt ? 'Motivo da consulta' : 'Motivo de consulta'}
            </p>
            <p className="text-sm font-medium leading-relaxed text-[#050505]">
              {reasonLabel}
            </p>
          </div>

          <div className="space-y-1.5">
            <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#0284C7]">
              <AlertTriangle className="h-3.5 w-3.5 text-[#E60039]" />
              {isPt ? 'Antecedentes relevantes' : 'Antecedentes relevantes'}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {hasRelevantHistory ? (
                <>
                  {chronicDiseases.map((d, i) => (
                    <span
                      key={`chronic-${i}`}
                      className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#050505] capitalize"
                    >
                      {d}
                    </span>
                  ))}
                  {allergies.map((a, i) => (
                    <span
                      key={`allergy-${i}`}
                      className="rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#B91C1C]"
                    >
                      {a}
                    </span>
                  ))}
                </>
              ) : (
                <span className="text-sm italic text-slate-500">{emptyClinicalText}</span>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#0284C7]">
              <Pill className="h-3.5 w-3.5 text-[#6D28D9]" />
              {isPt ? 'Medicação atual' : 'Medicación actual'}
            </p>
            <p
              className={`text-sm leading-relaxed ${
                context?.medications ? 'font-medium text-[#050505]' : 'italic text-slate-500'
              }`}
            >
              {context?.medications ?? emptyClinicalText}
            </p>
          </div>
        </div>
      )}

      <div className="mt-5 flex justify-end border-t border-sky-100 pt-3">
        {canOpenAnamnesis ? (
          <a
            href={getAnamnesisUrl(appointment.patient_id as string)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0284C7] transition-colors hover:text-[#050505]"
          >
            <FileText className="h-3.5 w-3.5" />
            {isPt ? 'Ver anamnese completa' : 'Ver anamnesis completa'}
            <ChevronRight className="h-3.5 w-3.5" />
          </a>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
            {hasPatient
              ? isPt ? 'Anamnese não disponível' : 'Anamnesis no disponible'
              : isPt ? 'Sem prontuário vinculado' : 'Sin expediente vinculado'}
          </span>
        )}
      </div>
    </>
  )
}

type AgendaFilter = 'all' | 'today' | 'upcoming' | 'completed' | 'cancelled'
type AgendaViewMode = 'daily' | 'weekly'

export function AppointmentsPanel({ locale: propLocale }: { locale?: Locale } = {}) {
  const { user } = useAuthenticatedUser()
  const { doctor } = useCurrentDoctor(user?.id)
  const [clientLocale, setClientLocale] = useState<Locale>(propLocale ?? 'es')

  useEffect(() => {
    setClientLocale(resolveClientLocale(propLocale))
  }, [propLocale])

  const loc = useMemo(
    () =>
      resolveDoctorLocalization({
        locale: clientLocale,
        doctor: doctor as unknown as {
          care_country?: string | null
          careCountry?: string | null
          license_type?: string | null
          licenseType?: string | null
          uf_brazil?: string | null
          ufBrazil?: string | null
          license_number?: string | null
          licenseNumber?: string | null
          timezone?: string | null
        } | null,
      }),
    [clientLocale, doctor],
  )
  const isPt = loc.locale === 'pt'

  const doctorId = user?.doctorProfileId
  const {
    appointments,
    loading,
    error,
    refetch,
    createAppointment,
    updateAppointment,
    transitionAppointment,
  } = useDoctorAppointments()

  const [selectedAppointmentId, setSelectedAppointmentId] = useState<string | null>(null)
  const [filter, setFilter] = useState<AgendaFilter>('all')
  const [viewMode, setViewMode] = useState<AgendaViewMode>('daily')
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [editingAppointment, setEditingAppointment] = useState<DoctorAppointmentRecord | null>(null)
  const [patientNames, setPatientNames] = useState<Record<string, string>>({})

  useEffect(() => {
    if (appointments.length > 0) {
      void resolvePatientNameMap(appointments).then(setPatientNames)
    }
  }, [appointments])

  const agendaCounters = useMemo(
    () => computeDoctorAgendaCounters(appointments, loc.timeZone),
    [appointments, loc.timeZone],
  )

  const filteredAppointments = useMemo(() => {
    const now = new Date()
    const nowMs = now.getTime()
    const todayKey = getDateKeyInTimeZone(now, loc.timeZone)
    let list = [...appointments]

    if (filter === 'today') {
      list = list.filter(
        (a) =>
          getDateKeyInTimeZone(a.start_time, loc.timeZone) === todayKey &&
          a.status !== 'cancelled' &&
          a.status !== 'no_show',
      )
    } else if (filter === 'upcoming') {
      list = list.filter((a) => {
        const bucket = classifyAppointmentBucket(
          {
            status: (a.status ?? 'scheduled') as Parameters<typeof classifyAppointmentBucket>[0]['status'],
            start_time: a.start_time,
            end_time: a.end_time ?? null,
            duration_minutes: a.duration_minutes ?? 30,
          },
          nowMs,
        )
        return bucket === 'live' || bucket === 'upcoming'
      })
    } else if (filter === 'completed') {
      list = list.filter((a) => a.status === 'completed')
    } else if (filter === 'cancelled') {
      list = list.filter((a) => a.status === 'cancelled')
    }

    return list.sort((a, b) => sortAppointmentsForAgenda(a, b, nowMs))
  }, [appointments, filter, loc.timeZone])

  const groupedByDay = useMemo(() => {
    const groups = new Map<string, { label: string; items: DoctorAppointmentRecord[] }>()
    for (const apt of filteredAppointments) {
      const key = getDateKeyInTimeZone(apt.start_time, loc.timeZone)
      if (!groups.has(key)) {
        const sched = formatDoctorAppointmentSchedule(apt.start_time, {
          locale: loc.locale,
          doctorTimeZone: loc.timeZone,
          weekday: 'long',
          month: 'short',
        })
        groups.set(key, {
          label: sched.relativeDay.label
            ? `${sched.relativeDay.label} · ${sched.dateLabel}`
            : sched.dateLabel,
          items: [],
        })
      }
      groups.get(key)!.items.push(apt)
    }
    return Array.from(groups.entries()).sort(([a], [b]) => a.localeCompare(b))
  }, [filteredAppointments, loc.locale, loc.timeZone])

  const selectedAppointment = useMemo(
    () => appointments.find((a) => a.id === selectedAppointmentId) ?? null,
    [appointments, selectedAppointmentId],
  )

  const selectedPatientId = selectedAppointment?.patient_id ?? null
  const { context: patientContext, loading: contextLoading } = usePatientContext(selectedPatientId)

  const currentTurno = useMemo(() => {
    const now = new Date()
    const todayKey = getDateKeyInTimeZone(now, loc.timeZone)
    const todayAppointments = appointments
      .filter(
        (a) =>
          getDateKeyInTimeZone(a.start_time, loc.timeZone) === todayKey &&
          a.status !== 'cancelled' &&
          a.status !== 'completed' &&
          a.status !== 'no_show',
      )
      .sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time))

    const inProgress = todayAppointments.find((a) => a.status === 'in_progress')
    if (inProgress) return inProgress

    const upcoming = todayAppointments.find(
      (a) => Date.parse(a.start_time) >= now.getTime() - 30 * 60_000,
    )
    return upcoming ?? todayAppointments[0] ?? null
  }, [appointments, loc.timeZone])

  const currentPatientId = currentTurno?.patient_id ?? null
  const { context: currentPatientContext, loading: currentContextLoading } =
    usePatientContext(currentPatientId)

  const handleSaveAppointment = async (values: DoctorAppointmentFormValues) => {
    if (editingAppointment) {
      await updateAppointment(editingAppointment.id, values)
    } else {
      await createAppointment(values)
    }
    setIsCreateModalOpen(false)
    setEditingAppointment(null)
  }

  const getAppointmentPatientName = (appointment: Appointment): string => {
    if (!appointment.patient_id && appointment.notes?.includes('[INVITADO:')) {
      const match = appointment.notes.match(/\[INVITADO:\s*([^\]]+)\]/)
      if (match?.[1]) return match[1].trim()
    }
    return (
      patientNames[appointment.id] ??
      (appointment.patient_id
        ? isPt ? 'Carregando...' : 'Cargando...'
        : isPt ? 'Convidado externo' : 'Invitado externo')
    )
  }

  const windowStatus = currentTurno ? getCallWindowStatus(currentTurno) : null
  const currentTurnoSchedule = currentTurno
    ? formatDoctorAppointmentSchedule(currentTurno.start_time, {
        locale: loc.locale,
        doctorTimeZone: loc.timeZone,
        endIso: currentTurno.end_time,
        patientTimeZone: currentTurno.patient_timezone,
      })
    : null
  const currentTurnoStatusMeta = currentTurno
    ? getAppointmentStatusMeta(
        getEffectiveAppointmentStatus({
          status: (currentTurno.status ?? 'scheduled') as Parameters<
            typeof getEffectiveAppointmentStatus
          >[0]['status'],
          start_time: currentTurno.start_time,
          end_time: currentTurno.end_time ?? null,
          duration_minutes: currentTurno.duration_minutes ?? 30,
        }),
        loc.locale,
      )
    : null

  const errorInfo = useMemo(
    () => (error ? formatDoctorHumanError(error, loc.locale) : null),
    [error, loc.locale],
  )

  const filterChips: Array<{ id: AgendaFilter; label: string; count: number }> = [
    { id: 'all', label: isPt ? 'Todas' : 'Todas', count: agendaCounters.total },
    { id: 'today', label: isPt ? 'Hoje' : 'Hoy', count: agendaCounters.todayTotal },
    { id: 'upcoming', label: isPt ? 'Próximas' : 'Próximas', count: agendaCounters.active },
    { id: 'completed', label: isPt ? 'Concluídas' : 'Completadas', count: agendaCounters.completed },
    { id: 'cancelled', label: isPt ? 'Canceladas' : 'Canceladas', count: agendaCounters.cancelled },
  ]

  const renderAppointmentRow = (a: DoctorAppointmentRecord) => {
    const isSelected = selectedAppointmentId === a.id
    const isCurrent = currentTurno?.id === a.id
    const isTelemedicine = a.type === 'telemedicine'
    const sched = formatDoctorAppointmentSchedule(a.start_time, {
      locale: loc.locale,
      doctorTimeZone: loc.timeZone,
      endIso: a.end_time,
      patientTimeZone: a.patient_timezone,
      weekday: 'short',
      month: 'short',
    })
    const effective = getEffectiveAppointmentStatus({
      status: (a.status ?? 'scheduled') as Parameters<typeof getEffectiveAppointmentStatus>[0]['status'],
      start_time: a.start_time,
      end_time: a.end_time ?? null,
      duration_minutes: a.duration_minutes ?? 30,
    })
    const statusMeta = getAppointmentStatusMeta(effective, loc.locale)
    const attendanceChip = getAttendanceChipMeta(a.attendance, isPt)

    return (
      <button
        key={a.id}
        type="button"
        onClick={() => setSelectedAppointmentId(a.id)}
        className={`group relative flex w-full flex-col gap-2 rounded-xl border px-4 py-3.5 text-left transition-all sm:flex-row sm:items-center sm:gap-4 ${
          isSelected
            ? 'border-[#0EA5E9] bg-sky-50 shadow-sm'
            : isCurrent
              ? 'border-sky-200 bg-[#F8FBFF]'
              : 'border-transparent hover:border-sky-200 hover:bg-[#F8FBFF]'
        }`}
      >
        <div className="flex shrink-0 items-center gap-2.5 sm:w-40">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-[#0EA5E9]">
            {isTelemedicine ? <Video className="h-4 w-4" /> : <User className="h-4 w-4 text-[#6D28D9]" />}
          </div>
          <div>
            <p className="text-sm font-bold text-[#050505]">{sched.timeLabel}</p>
            <p className="text-[11px] text-slate-600 capitalize">
              {sched.relativeDay.label ?? sched.dateLabel}
            </p>
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-[#050505] capitalize">
            {getAppointmentPatientName(a)}
          </p>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600">
            <span>{isTelemedicine ? (isPt ? 'Teleconsulta' : 'Videoconsulta') : 'Presencial'}</span>
            {sched.patientTimeLabel && sched.patientTimeZoneLabel && (
              <span className="font-medium text-[#0284C7]">
                · {isPt ? 'Paciente' : 'Paciente'}: {sched.patientTimeLabel} ({sched.patientTimeZoneLabel})
              </span>
            )}
            {a.notes && !a.notes.includes('[INVITADO:') && (
              <span className="truncate">· {a.notes.slice(0, 48)}</span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5 self-start sm:self-center">
          {attendanceChip && (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${attendanceChip.badgeClass}`}
            >
              {renderAttendanceChipIcon(attendanceChip.icon)}
              {attendanceChip.label}
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${statusMeta.badgeClass}`}
          >
            {renderStatusIcon(statusMeta.iconName)}
            {statusMeta.label}
          </span>
        </div>
      </button>
    )
  }

  return (
    <div className="flex flex-col gap-6 overflow-hidden rounded-2xl border border-sky-200 bg-white shadow-sm xl:flex-row xl:gap-0">
      {/* Main Content */}
      <div className="min-w-0 flex-1 space-y-6 p-4 sm:p-6">
        {/* Hero: Current / Next Appointment */}
        {currentTurno && currentTurnoSchedule && currentTurnoStatusMeta && (
          <div className="rounded-2xl border border-sky-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-[#0284C7]">
                  {isPt ? 'Próxima consulta' : 'Turno actual'}
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#050505]">
                  <Globe className="h-3 w-3 text-[#0EA5E9]" />
                  {currentTurnoSchedule.timeZoneLabel}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(() => {
                  const heroAttendance = getAttendanceChipMeta(currentTurno.attendance, isPt)
                  if (!heroAttendance) return null
                  return (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${heroAttendance.badgeClass}`}
                    >
                      {renderAttendanceChipIcon(heroAttendance.icon)}
                      {heroAttendance.label}
                    </span>
                  )
                })()}
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${currentTurnoStatusMeta.badgeClass}`}
                >
                  {renderStatusIcon(currentTurnoStatusMeta.iconName)}
                  {currentTurnoStatusMeta.label}
                </span>
              </div>
            </div>

            <div className="grid gap-5 lg:grid-cols-[240px_minmax(0,1fr)_220px] lg:items-center">
              <div className="flex items-center gap-4 rounded-2xl border border-sky-200 bg-sky-50 p-4">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white text-[#0EA5E9] shadow-sm">
                  <Clock className="h-7 w-7" strokeWidth={2} />
                </div>
                <div>
                  <p className="text-2xl font-black tracking-tight text-[#050505]">
                    {currentTurnoSchedule.timeLabel}
                  </p>
                  <p className="mt-0.5 text-xs font-semibold capitalize text-slate-700">
                    {currentTurnoSchedule.relativeDay.label
                      ? `${currentTurnoSchedule.relativeDay.label}, `
                      : ''}
                    {currentTurnoSchedule.dateLabel}
                  </p>
                  {currentTurnoSchedule.patientTimeLabel && currentTurnoSchedule.patientTimeZoneLabel && (
                    <p className="mt-1 text-[11px] font-semibold text-[#0284C7]">
                      {isPt ? 'Paciente:' : 'Paciente:'} {currentTurnoSchedule.patientTimeLabel} (
                      {currentTurnoSchedule.patientTimeZoneLabel})
                    </p>
                  )}
                </div>
              </div>

              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  {isPt ? 'Paciente' : 'Paciente'}
                </p>
                <h3 className="mt-1 text-xl font-bold tracking-tight text-[#050505] capitalize">
                  {getAppointmentPatientName(currentTurno)}
                </h3>
                <p className="mt-1 text-xs font-medium text-slate-600">
                  {currentTurno.type === 'telemedicine'
                    ? isPt ? 'Teleconsulta por vídeo' : 'Videoconsulta'
                    : isPt ? 'Consulta presencial' : 'Consulta presencial'}
                  {' · '}
                  {currentTurno.duration_minutes} min
                </p>
                <div className="mt-3">
                  <span className="inline-flex items-center rounded-lg border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-semibold text-[#050505]">
                    {isPt ? 'Motivo:' : 'Motivo:'}{' '}
                    {cleanAppointmentNotes(currentTurno.notes) ||
                      (isPt ? 'Consulta agendada' : 'Consulta programada')}
                  </span>
                </div>
              </div>

              <div className="flex flex-col items-stretch gap-2.5">
                {currentTurno.type === 'telemedicine' &&
                currentTurno.status !== 'payment_pending' &&
                windowStatus?.isOpen ? (
                  <StartCallButton
                    doctorId={currentTurno.doctor_id ?? ''}
                    patientId={currentTurno.patient_id ?? ''}
                    appointmentId={currentTurno.id}
                    patientName={getAppointmentPatientName(currentTurno)}
                    disabled={false}
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => setSelectedAppointmentId(currentTurno.id)}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0EA5E9] px-5 py-3 text-sm font-bold text-[#050505] shadow-sm transition hover:bg-[#0284C7] active:scale-[0.98]"
                  >
                    <Video className="h-4 w-4" />
                    {isPt ? 'Abrir detalhes' : 'Ver detalle del turno'}
                  </button>
                )}
              </div>
            </div>

            <div className="mt-6 border-t border-sky-100 pt-5">
              <p className="mb-4 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-500">
                {isPt ? 'Contexto do paciente' : 'Contexto del paciente'}
              </p>
              <ClinicalContextSummary
                appointment={currentTurno}
                context={currentPatientContext}
                loading={currentContextLoading}
                locale={loc.locale}
              />
            </div>
          </div>
        )}

        {/* Agenda List / Weekly View */}
        <div className="rounded-2xl border border-sky-200 bg-white">
          <div className="space-y-4 border-b border-sky-100 px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-[#050505]">
                    {isPt ? 'Sua agenda' : 'Tu agenda'}
                  </h2>
                  <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#050505]">
                    <Globe className="h-3 w-3 text-[#0EA5E9]" />
                    {loc.timeZoneTag}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-600">
                  {isPt
                    ? `${agendaCounters.todayActive} ativa${agendaCounters.todayActive === 1 ? '' : 's'} hoje · ${agendaCounters.active} pendente${agendaCounters.active === 1 ? '' : 's'} no total`
                    : `${agendaCounters.todayActive} activa${agendaCounters.todayActive === 1 ? '' : 's'} hoy · ${agendaCounters.active} vigente${agendaCounters.active === 1 ? '' : 's'} en total`}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <div className="inline-flex rounded-xl border border-sky-200 bg-[#F8FBFF] p-1">
                  <button
                    type="button"
                    onClick={() => setViewMode('daily')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      viewMode === 'daily'
                        ? 'bg-[#0EA5E9] text-[#050505] shadow-sm'
                        : 'text-slate-600 hover:text-[#050505]'
                    }`}
                  >
                    <List className="h-3.5 w-3.5" />
                    {isPt ? 'Lista' : 'Lista'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('weekly')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      viewMode === 'weekly'
                        ? 'bg-[#0EA5E9] text-[#050505] shadow-sm'
                        : 'text-slate-600 hover:text-[#050505]'
                    }`}
                  >
                    <CalendarDays className="h-3.5 w-3.5" />
                    {isPt ? 'Por dia' : 'Por día'}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setEditingAppointment(null)
                    setIsCreateModalOpen(true)
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#0EA5E9] px-3.5 py-2 text-xs font-bold text-[#050505] shadow-sm transition hover:bg-[#0284C7] active:scale-[0.98]"
                >
                  <Plus className="h-4 w-4" />
                  <span>{isPt ? 'Nova consulta' : 'Nueva cita'}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {filterChips.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setFilter(chip.id)}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                    filter === chip.id
                      ? 'border-[#0EA5E9] bg-[#0EA5E9] text-[#050505]'
                      : 'border-sky-200 bg-white text-slate-700 hover:bg-sky-50'
                  }`}
                >
                  <span>{chip.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                      filter === chip.id ? 'bg-white/80 text-[#050505]' : 'bg-sky-50 text-slate-700'
                    }`}
                  >
                    {chip.count}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-[520px] overflow-y-auto p-3">
            {loading && appointments.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-14">
                <div className="h-7 w-7 animate-spin rounded-full border-2 border-[#0EA5E9] border-t-transparent" />
                <p className="mt-3 text-xs font-semibold text-slate-600">
                  {isPt ? 'Sincronizando agenda...' : 'Sincronizando agenda...'}
                </p>
              </div>
            ) : errorInfo ? (
              <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-5 text-center">
                <p className="text-sm font-bold text-[#B91C1C]">{errorInfo.message}</p>
                <p className="mt-1 text-xs text-red-700">Ref: {errorInfo.correlationId}</p>
                <button
                  type="button"
                  onClick={() => void refetch()}
                  className="mt-3 rounded-xl border border-red-300 bg-white px-4 py-2 text-xs font-bold text-[#B91C1C] hover:bg-red-50"
                >
                  {isPt ? 'Tentar novamente' : 'Reintentar'}
                </button>
              </div>
            ) : filteredAppointments.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
                <Calendar className="mb-3 h-8 w-8 text-sky-300" />
                <h3 className="text-sm font-bold text-[#050505]">
                  {isPt ? 'Nenhuma consulta neste filtro' : 'Agenda sin turnos en este filtro'}
                </h3>
                <p className="mt-1 text-xs text-slate-600">
                  {isPt
                    ? 'Experimente trocar o filtro ou agendar uma nova consulta.'
                    : 'Probá otro filtro o programá una nueva cita.'}
                </p>
              </div>
            ) : viewMode === 'weekly' ? (
              <div className="space-y-5 p-1">
                {groupedByDay.map(([dateKey, group]) => (
                  <div key={dateKey} className="space-y-2">
                    <div className="flex items-center justify-between border-b border-sky-100 pb-1.5">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#0284C7] capitalize">
                        {group.label}
                      </h3>
                      <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-bold text-[#050505]">
                        {group.items.length}
                      </span>
                    </div>
                    <div className="space-y-1.5">{group.items.map(renderAppointmentRow)}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-1.5">{filteredAppointments.map(renderAppointmentRow)}</div>
            )}
          </div>
        </div>

        {/* Mobile / Tablet Detail Panel */}
        {selectedAppointment && (
          <div className="space-y-4 xl:hidden">
            <div className="overflow-hidden rounded-2xl border border-sky-200 bg-white shadow-sm">
              <AppointmentDetailsPanel
                appointment={selectedAppointment}
                patientName={getAppointmentPatientName(selectedAppointment)}
                doctorId={doctorId ?? ''}
                doctorTimeZone={loc.timeZone}
                locale={loc.locale}
                onEdit={() => {
                  setEditingAppointment(selectedAppointment)
                  setIsCreateModalOpen(true)
                }}
                onStatusChange={async (newStatus) => {
                  await transitionAppointment(selectedAppointment.id, newStatus)
                }}
              />
            </div>

            <div className="rounded-2xl border border-sky-200 bg-white p-5 shadow-sm">
              <p className="mb-4 text-xs font-bold uppercase tracking-[0.16em] text-slate-500">
                {isPt ? 'Contexto clínico do paciente' : 'Contexto del paciente'}
              </p>
              <ClinicalContextSummary
                appointment={selectedAppointment}
                context={patientContext}
                loading={contextLoading}
                locale={loc.locale}
                dense
              />
            </div>
          </div>
        )}
      </div>

      {/* Desktop Details Panel */}
      <section className="hidden shrink-0 flex-col overflow-hidden border-l border-sky-100 xl:flex xl:w-[440px] 2xl:w-[480px]">
        {selectedAppointment ? (
          <AppointmentDetailsPanel
            appointment={selectedAppointment}
            patientName={getAppointmentPatientName(selectedAppointment)}
            doctorId={doctorId ?? ''}
            doctorTimeZone={loc.timeZone}
            locale={loc.locale}
            onEdit={() => {
              setEditingAppointment(selectedAppointment)
              setIsCreateModalOpen(true)
            }}
            onStatusChange={async (newStatus) => {
              await transitionAppointment(selectedAppointment.id, newStatus)
            }}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center bg-[#F8FBFF]/60 p-12 text-center">
            <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-3xl border border-sky-200 bg-white text-[#0EA5E9] shadow-sm">
              <Calendar className="h-8 w-8" />
            </div>
            <h3 className="text-sm font-bold uppercase tracking-[0.14em] text-[#050505]">
              {isPt ? 'Selecione uma consulta' : 'Seleccioná una cita'}
            </h3>
            <p className="mt-2 max-w-xs text-xs leading-relaxed text-slate-600">
              {isPt
                ? 'Toque em uma consulta da lista para ver fuso horário, contexto clínico e ações disponíveis.'
                : 'Tocá un turno de la lista para ver el huso horario, el contexto clínico y las acciones disponibles.'}
            </p>
          </div>
        )}
      </section>

      {isCreateModalOpen && (
        <CreateAppointmentModal
          locale={loc.locale}
          onClose={() => {
            setIsCreateModalOpen(false)
            setEditingAppointment(null)
          }}
          onSaved={handleSaveAppointment}
          appointment={editingAppointment ?? undefined}
        />
      )}
    </div>
  )
}
