/**
 * Panel de gestión de pacientes para el portal de doctores.
 * Arquitectura: UI Layer.
 * Consume hooks de la capa Hook/Controller.
 */
'use client'

import { Card, CardContent } from '@/components/ui/Card'
import { DoctorLinkStatusCard } from '@/components/ui/DoctorLinkStatusCard'
import { Input } from '@/components/ui/Input'
import { Skeleton } from '@/components/ui/Skeleton'
import { useAuthenticatedUser } from '@/hooks/doctors/useAuthenticatedUser'
import { useCurrentDoctor } from '@/hooks/doctors/useRealDoctors'
import { mapDoctorApiError } from '@/lib/doctors/services/doctor-link-state'
import { useRealPatients } from '@/hooks/doctors/useRealPatients'
import { useDoctorAppointments } from '@/hooks/doctors/useDoctorAppointments'
import { useStartCall } from '@/hooks/doctors/useStartCall'
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  Globe,
  MessageSquare,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { getInitials } from '@/lib/doctors/lib/utils'
import { PatientChat } from './PatientChat'
import { AddExternalPatientModal } from './AddExternalPatientModal'
import type { Locale } from '@/i18n/index'
import { resolveClientLocale } from '@/i18n/index'
import {
  buildDoctorPatientCareSummaries,
  computeDoctorPatientCounters,
  filterDoctorPatients,
  formatDoctorAppointmentSchedule,
  formatDoctorHumanError,
  formatPatientDocument,
  normalizeDoctorPatient,
  resolveDoctorLocalization,
  translatePatientGender,
  type DoctorPatientFilter,
  type DoctorPatientPeriodFilter,
} from '@/lib/doctors/services/doctor-coherence'

interface PatientsPanelProps {
  doctorUserId?: string
  locale?: Locale
  onSelectPatient?: (patientId: string, tab?: PatientWorkspaceTab) => void
}

type PatientWorkspaceTab = 'patient-info' | 'medical-history'

function PatientCardActions({
  doctorId,
  patientId,
  patientName,
  patientPhone,
  appointmentId,
  locale,
  onSelectPatient,
  onOpenChat,
}: {
  doctorId: string
  patientId: string
  patientName: string
  patientPhone?: string | null
  appointmentId?: string
  locale: Locale
  onSelectPatient?: (patientId: string, tab?: PatientWorkspaceTab) => void
  onOpenChat?: (patient: { id: string; name: string }) => void
}) {
  const isPt = locale === 'pt'
  const { startCall, isStarting, error } = useStartCall({
    doctorId,
    patientId,
    ...(appointmentId ? { appointmentId } : {}),
  })
  const [phoneNotice, setPhoneNotice] = useState(false)

  return (
    <>
      <div className="grid grid-cols-2 gap-2 border-t border-sky-100 bg-[#F8FBFF]/70 p-3">
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation()
            void startCall()
          }}
          disabled={isStarting}
          className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-[#0EA5E9] px-3 py-2 text-xs font-bold text-[#050505] shadow-sm transition hover:bg-[#0284C7] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Video className="h-3.5 w-3.5" />
          {isStarting
            ? isPt ? 'Chamando...' : 'Llamando...'
            : isPt ? 'Videochamada' : 'Videollamada'}
        </button>
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation()
            onOpenChat?.({ id: patientId, name: patientName })
          }}
          className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-bold text-[#050505] transition hover:border-[#0EA5E9] hover:bg-sky-100"
        >
          <MessageSquare className="h-3.5 w-3.5 text-[#0EA5E9]" />
          Chat
        </button>
        <a
          href={patientPhone ? 'tel:' + patientPhone : undefined}
          onClick={(event) => {
            event.stopPropagation()
            if (!patientPhone) {
              setPhoneNotice(true)
              event.preventDefault()
            }
          }}
          className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#050505] transition hover:border-sky-300 hover:bg-sky-50"
        >
          <Phone className="h-3.5 w-3.5 text-[#00A846]" />
          {isPt ? 'Telefone' : 'Teléfono'}
        </a>
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation()
            onSelectPatient?.(patientId, 'medical-history')
          }}
          className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#050505] transition hover:border-sky-300 hover:bg-sky-50"
        >
          <FileText className="h-3.5 w-3.5 text-[#6D28D9]" />
          {isPt ? 'Prontuário' : 'Historial'}
        </button>
      </div>
      {phoneNotice && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="border-t border-sky-100 bg-sky-50 px-4 py-2 text-[11px] font-medium text-[#050505]"
        >
          {isPt
            ? 'Este paciente ainda não tem telefone cadastrado.'
            : 'Este paciente no tiene un teléfono registrado.'}
        </div>
      )}
      {error && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="border-t border-red-100 bg-red-50 px-4 py-2 text-[11px] text-[#B91C1C]"
        >
          {isPt
            ? `Não foi possível iniciar a chamada com ${patientName}. Tente pela agenda ou pela ficha.`
            : `No pudimos iniciar la llamada con ${patientName}. Reintentá desde la agenda o la ficha del paciente.`}
        </div>
      )}
    </>
  )
}

export function PatientsPanel({ doctorUserId, locale: propLocale, onSelectPatient }: PatientsPanelProps) {
  const [searchTerm, setSearchTerm] = useState('')
  const [patientFilter, setPatientFilter] = useState<DoctorPatientFilter>('all')
  const [periodFilter, setPeriodFilter] = useState<DoctorPatientPeriodFilter>('all')
  const [showAddExternalModal, setShowAddExternalModal] = useState(false)
  const [chatPatient, setChatPatient] = useState<{ id: string; name: string } | null>(null)
  const [isSyncing, setIsSyncing] = useState(false)
  const [syncMessage, setSyncMessage] = useState<string | null>(null)
  const [clientLocale, setClientLocale] = useState<Locale>(propLocale ?? 'es')
  const syncTimerRef = useRef<number | null>(null)

  useEffect(() => {
    setClientLocale(resolveClientLocale(propLocale))
  }, [propLocale])

  const { user } = useAuthenticatedUser()
  const { doctor } = useCurrentDoctor(user?.id)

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

  const { patients, loading, error, rawError, refetch } = useRealPatients()
  const { appointments } = useDoctorAppointments()

  useEffect(() => {
    return () => {
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current)
      }
    }
  }, [])

  const handleSync = async () => {
    if (isSyncing) return
    setIsSyncing(true)
    setSyncMessage(null)
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current)
      syncTimerRef.current = null
    }
    try {
      await Promise.resolve(refetch())
      setSyncMessage(isPt ? 'Sincronizado' : 'Sincronizado')
      syncTimerRef.current = window.setTimeout(() => {
        setSyncMessage(null)
      }, 2500)
    } catch {
      setSyncMessage(isPt ? 'Erro ao sincronizar' : 'Error al sincronizar')
    } finally {
      setIsSyncing(false)
    }
  }

  const resolvedDoctorUserId = doctorUserId ?? user?.doctorProfileId ?? user?.id ?? ''

  const normalizedPatients = useMemo(
    () => patients.map((p) => normalizeDoctorPatient(p)),
    [patients],
  )

  const careSummaries = useMemo(
    () => buildDoctorPatientCareSummaries(appointments, loc.timeZone),
    [appointments, loc.timeZone],
  )

  const counters = useMemo(
    () => computeDoctorPatientCounters(normalizedPatients, careSummaries),
    [normalizedPatients, careSummaries],
  )

  const filteredPatients = useMemo(
    () =>
      filterDoctorPatients(normalizedPatients, careSummaries, {
        search: searchTerm,
        filter: patientFilter,
        period: periodFilter,
      }),
    [normalizedPatients, careSummaries, searchTerm, patientFilter, periodFilter],
  )

  const errorBanner = useMemo(
    () => (error ? formatDoctorHumanError(error, loc.locale) : null),
    [error, loc.locale],
  )

  if (loading && patients.length === 0) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <Skeleton className="h-10 w-48" />
          <Skeleton className="h-10 w-32" />
        </div>
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <Card key={i}>
              <CardContent className="p-5">
                <div className="flex items-center gap-4">
                  <Skeleton className="h-12 w-12 rounded-full" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-1/2 rounded" />
                    <Skeleton className="h-3 w-2/3 rounded" />
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    )
  }

  if (error && patients.length === 0) {
    const mappedError = mapDoctorApiError(rawError ?? error, loc.locale)
    if (mappedError.isLinkOrVerificationBlock) {
      return (
        <DoctorLinkStatusCard
          apiError={mappedError}
          locale={loc.locale}
          onRetry={() => void refetch()}
        />
      )
    }
    const humanError =
      errorBanner ?? formatDoctorHumanError(rawError ?? error, loc.locale, mappedError.correlationId)
    return (
      <div
        role="alert"
        className="rounded-2xl border border-sky-200 bg-white p-8 text-center shadow-sm"
      >
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-[#E5002B]">
          <AlertCircle className="h-6 w-6" />
        </div>
        <h2 className="text-base font-bold text-[#050505]">
          {isPt ? 'Não foi possível carregar sua lista de pacientes' : 'No pudimos cargar tu lista de pacientes'}
        </h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">{humanError.message}</p>
        <p className="mt-1 text-xs font-mono text-slate-500">Ref: {humanError.correlationId}</p>
        <button
          type="button"
          onClick={() => void refetch()}
          className="mt-5 inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#0EA5E9] px-5 py-2.5 text-xs font-bold text-[#050505] transition hover:bg-[#0284C7]"
        >
          <RefreshCw className="h-4 w-4" />
          {isPt ? 'Tentar novamente' : 'Reintentar'}
        </button>
      </div>
    )
  }

  const filterChips: Array<{ id: DoctorPatientFilter; label: string; count: number }> = [
    { id: 'all', label: isPt ? 'Todos' : 'Todos', count: counters.total },
    { id: 'today', label: isPt ? 'Hoje' : 'Hoy', count: counters.today },
    { id: 'upcoming', label: isPt ? 'Próximas' : 'Próximos', count: counters.upcoming },
    { id: 'attended', label: isPt ? 'Atendidos' : 'Atendidos', count: counters.attended },
    { id: 'external', label: isPt ? 'Externos' : 'Externos', count: counters.external },
  ]

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-sky-200 bg-sky-50 text-[#0EA5E9]">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-[#050505]">Pacientes</h1>
              <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#050505]">
                <Globe className="h-3 w-3 text-[#0EA5E9]" />
                {loc.timeZoneTag}
              </span>
            </div>
            <p className="text-sm text-slate-600">
              {isPt
                ? `${counters.total} paciente${counters.total === 1 ? '' : 's'} com vínculo de cuidado ativo`
                : `${counters.total} paciente${counters.total === 1 ? '' : 's'} con vínculo de atención activo`}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start">
          {syncMessage && (
            <span
              role="status"
              aria-live="polite"
              className="inline-flex items-center gap-1 rounded-full border border-[#BBF7D0] bg-[#F0FDF4] px-3 py-1 text-xs font-semibold text-[#15803D]"
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-[#00A846]" />
              {syncMessage}
            </span>
          )}
          <button
            type="button"
            onClick={() => setShowAddExternalModal(true)}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#0EA5E9] px-4 py-2 text-xs font-bold text-[#050505] shadow-sm transition hover:bg-[#0284C7]"
          >
            <UserPlus className="h-4 w-4" />
            {isPt ? 'Adicionar paciente externo' : 'Agregar paciente externo'}
          </button>
          <button
            type="button"
            onClick={() => void handleSync()}
            disabled={isSyncing}
            aria-busy={isSyncing}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-sky-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#050505] transition hover:bg-sky-50 disabled:cursor-wait disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-[#0EA5E9] ${isSyncing ? 'animate-spin' : ''}`} />
            {isSyncing
              ? isPt ? 'Sincronizando...' : 'Sincronizando...'
              : isPt ? 'Sincronizar' : 'Sincronizar'}
          </button>
        </div>
      </div>

      {/* Auditable Counters (strictly match the filter tabs below) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="flex items-center gap-3 rounded-2xl border border-sky-200 bg-white px-4 py-3.5 shadow-sm">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-[#0EA5E9]">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-600">
              {isPt ? 'Total vinculados' : 'Total asignados'}
            </p>
            <p className="text-xl font-bold text-[#050505]">{counters.total}</p>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-2xl border border-sky-200 bg-white px-4 py-3.5 shadow-sm">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-[#0EA5E9]">
            <Calendar className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-600">
              {isPt ? 'Com consulta hoje' : 'Con turno hoy'}
            </p>
            <p className="text-xl font-bold text-[#050505]">{counters.today}</p>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-2xl border border-sky-200 bg-white px-4 py-3.5 shadow-sm">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F0FDF4] text-[#00A846]">
            <UserCheck className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-600">
              {isPt ? 'Já atendidos' : 'Atendidos'}
            </p>
            <p className="text-xl font-bold text-[#050505]">{counters.attended}</p>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-2xl border border-sky-200 bg-white px-4 py-3.5 shadow-sm">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F5F3FF] text-[#6D28D9]">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-600">
              {isPt ? 'Cadastro completo' : 'Datos completos'}
            </p>
            <p className="text-xl font-bold text-[#050505]">{counters.completeIdentity}</p>
          </div>
        </div>
      </div>

      {/* Search, Care-State Filters & Period */}
      <div className="space-y-3 rounded-2xl border border-sky-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              placeholder={
                isPt
                  ? 'Buscar por nome, CPF, telefone ou e-mail...'
                  : 'Buscar por nombre, DNI, teléfono o email...'
              }
              className="border-sky-200 pl-9 focus:border-[#0EA5E9]"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <select
            aria-label={isPt ? 'Filtrar por período' : 'Filtrar por período'}
            value={periodFilter}
            onChange={(e) => setPeriodFilter(e.target.value as DoctorPatientPeriodFilter)}
            className="min-h-[40px] rounded-xl border border-sky-200 bg-[#F8FBFF] px-3 py-2 text-xs font-semibold text-[#050505] outline-none focus:border-[#0EA5E9]"
          >
            <option value="all">{isPt ? 'Qualquer período' : 'Todo el período'}</option>
            <option value="7d">{isPt ? 'Últimos 7 dias' : 'Últimos 7 días'}</option>
            <option value="30d">{isPt ? 'Últimos 30 dias' : 'Últimos 30 días'}</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {filterChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setPatientFilter(chip.id)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                  patientFilter === chip.id
                    ? 'border-[#0EA5E9] bg-[#0EA5E9] text-[#050505]'
                    : 'border-sky-200 bg-white text-slate-700 hover:bg-sky-50'
                }`}
              >
                <span>{chip.label}</span>
                <span
                  className={`rounded-full px-1.5 text-[10px] font-bold ${
                    patientFilter === chip.id
                      ? 'bg-white/80 text-[#050505]'
                      : 'bg-sky-50 text-slate-700'
                  }`}
                >
                  {chip.count}
                </span>
              </button>
            ))}
          </div>

          <p className="text-xs font-medium text-slate-600">
            {isPt
              ? `Mostrando ${filteredPatients.length} de ${counters.total}`
              : `Mostrando ${filteredPatients.length} de ${counters.total}`}
          </p>
        </div>
      </div>

      {/* Patient Cards */}
      {filteredPatients.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-sky-200 bg-white py-14 text-center">
          <Search className="mb-3 h-9 w-9 text-sky-300" />
          <p className="text-sm font-bold text-[#050505]">
            {searchTerm
              ? isPt
                ? `Nenhum paciente encontrado para "${searchTerm}".`
                : `No hay coincidencias para "${searchTerm}".`
              : isPt
                ? 'Nenhum paciente corresponde a este filtro.'
                : 'No hay pacientes en este filtro.'}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            {isPt
              ? 'Ajuste a busca ou limpe os filtros para ver todos os pacientes vinculados.'
              : 'Probá limpiar los filtros o verificar tus citas programadas.'}
          </p>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filteredPatients.map((patient) => {
            const initials = getInitials(patient.firstName || undefined, patient.lastName || undefined)
            const summary = careSummaries.get(patient.id)
            const nextAppt = summary?.nextAppointment ?? null
            const completedCount = summary?.completedCount ?? 0
            const formattedDoc = formatPatientDocument(patient.document, patient.careCountry ?? loc.careCountry)
            const genderLabel = translatePatientGender(patient.gender, loc.locale)
            const nextSchedule = nextAppt
              ? formatDoctorAppointmentSchedule(nextAppt.start_time, {
                  locale: loc.locale,
                  doctorTimeZone: loc.timeZone,
                  patientTimeZone: patient.timezone,
                  weekday: 'short',
                  month: 'short',
                })
              : null

            return (
              <div
                key={patient.id}
                role="button"
                tabIndex={0}
                className="group cursor-pointer"
                onClick={() => onSelectPatient?.(patient.id, 'patient-info')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onSelectPatient?.(patient.id, 'patient-info')
                }}
              >
                <Card className="overflow-hidden rounded-2xl border-sky-200 bg-white shadow-sm transition-all duration-200 group-hover:-translate-y-0.5 group-hover:border-[#0EA5E9] group-hover:shadow-md">
                  <CardContent className="p-0">
                    {/* Patient identity */}
                    <div className="flex items-start gap-3 px-5 pt-5 pb-4">
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-sky-200 bg-sky-50 text-sm font-bold text-[#050505]">
                        {initials}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-sm font-bold text-[#050505] transition-colors group-hover:text-[#0284C7]">
                            {patient.fullName}
                          </p>
                          {(patient.careCountry ?? loc.careCountry) && (
                            <span className="shrink-0 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-[#050505]">
                              {patient.careCountry ?? loc.careCountry}
                            </span>
                          )}
                        </div>
                        {patient.email && patient.email !== patient.fullName && (
                          <p className="truncate text-xs text-slate-600">{patient.email}</p>
                        )}
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          {formattedDoc && (
                            <span className="rounded-md border border-slate-200 bg-[#F8FBFF] px-2 py-0.5 text-[10px] font-semibold text-[#050505]">
                              {formattedDoc}
                            </span>
                          )}
                          {genderLabel && (
                            <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700">
                              {genderLabel}
                            </span>
                          )}
                          {patient.birthDate && (
                            <span className="text-[10px] font-medium text-slate-600">
                              {new Date(patient.birthDate).toLocaleDateString(loc.intlLocale, {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                              })}
                            </span>
                          )}
                          {patient.isExternal && (
                            <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-[#050505]">
                              {isPt ? 'Externo' : 'Externo'}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Context info */}
                    <div className="space-y-1.5 border-t border-sky-100 bg-[#F8FBFF]/60 px-5 py-3">
                      {nextAppt && nextSchedule ? (
                        <div className="flex items-start gap-2 text-xs">
                          {nextAppt.type === 'telemedicine' ? (
                            <Video className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0EA5E9]" />
                          ) : (
                            <Calendar className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#00A846]" />
                          )}
                          <div className="min-w-0">
                            <span className="text-slate-600">
                              {isPt ? 'Próxima consulta:' : 'Próximo turno:'}{' '}
                            </span>
                            <span className="font-bold text-[#050505]">
                              {nextSchedule.relativeDay.label
                                ? `${nextSchedule.relativeDay.label}, `
                                : ''}
                              {nextSchedule.dateLabel} · {nextSchedule.timeLabel}
                            </span>
                            <span className="ml-1 text-[10px] font-medium text-slate-600">
                              ({nextSchedule.timeZoneLabel})
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 text-xs text-slate-600">
                          <Clock className="h-3.5 w-3.5 text-slate-400" />
                          <span>
                            {isPt ? 'Sem consultas agendadas' : 'Sin turnos programados'}
                          </span>
                        </div>
                      )}
                      {completedCount > 0 && (
                        <div className="flex items-center gap-2 text-xs text-slate-600">
                          <FileText className="h-3.5 w-3.5 text-[#6D28D9]" />
                          <span>
                            {isPt
                              ? `${completedCount} consulta${completedCount !== 1 ? 's' : ''} realizada${completedCount !== 1 ? 's' : ''}`
                              : `${completedCount} consulta${completedCount !== 1 ? 's' : ''} realizada${completedCount !== 1 ? 's' : ''}`}
                          </span>
                        </div>
                      )}
                    </div>

                    <PatientCardActions
                      doctorId={resolvedDoctorUserId}
                      patientId={patient.id}
                      patientName={patient.fullName}
                      patientPhone={patient.phone}
                      appointmentId={nextAppt?.id}
                      locale={loc.locale}
                      onSelectPatient={onSelectPatient}
                      onOpenChat={setChatPatient}
                    />
                  </CardContent>
                </Card>
              </div>
            )
          })}
        </div>
      )}

      {chatPatient && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/35 backdrop-blur-sm"
          onClick={() => setChatPatient(null)}
        >
          <aside
            className="h-full w-full max-w-md bg-white shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-sky-100 px-4 py-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#0284C7]">
                  {isPt ? 'Chat clínico' : 'Chat clínico'}
                </p>
                <h2 className="text-sm font-bold text-[#050505]">{chatPatient.name}</h2>
              </div>
              <button
                type="button"
                onClick={() => setChatPatient(null)}
                className="rounded-full p-2 text-slate-500 transition hover:bg-sky-50 hover:text-[#050505]"
                aria-label={isPt ? 'Fechar chat' : 'Cerrar chat'}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <PatientChat
              patientId={chatPatient.id}
              doctorId={resolvedDoctorUserId}
              caseId="general_followup"
              patientName={chatPatient.name}
              compact
            />
          </aside>
        </div>
      )}

      {showAddExternalModal && (
        <AddExternalPatientModal
          isBrazilianDoctor={loc.careCountry === 'BR'}
          onClose={() => setShowAddExternalModal(false)}
          onCreated={(newPatientId) => {
            setShowAddExternalModal(false)
            void refetch()
            onSelectPatient?.(newPatientId, 'patient-info')
          }}
        />
      )}
    </div>
  )
}
