'use client'

import { useMemo, useState, useEffect } from 'react'
import { useFocusTrap } from '@/hooks/shared/useFocusTrap'
import type { Appointment } from '@autamedica/types'
import {
  ArrowLeft,
  Calendar,
  Clock,
  Globe,
  MapPin,
  Search,
  Stethoscope,
  UserPlus,
  UserRound,
  Video,
  X,
} from 'lucide-react'
import { useRealPatients } from '@/hooks/doctors/useRealPatients'
import { useAuthenticatedUser } from '@/hooks/doctors/useAuthenticatedUser'
import { useCurrentDoctor } from '@/hooks/doctors/useRealDoctors'
import type { Locale } from '@/i18n/index'
import { resolveClientLocale } from '@/i18n/index'
import {
  formatDoctorHumanError,
  formatPatientDocument,
  matchesDoctorPatientQuery,
  normalizeDoctorPatient,
  resolveDoctorLocalization,
} from '@/lib/doctors/services/doctor-coherence'
import { isPastAppointmentStart, localDateInput, localDateTimeInputToIso } from '@/lib/appointments/time'
import type {
  DoctorAppointmentFormValues,
  DoctorAppointmentType,
} from '@/lib/doctors/types/appointments'

interface CreateAppointmentModalProps {
  onClose: () => void
  onSaved: (values: DoctorAppointmentFormValues) => Promise<void>
  appointment?: Appointment
  locale?: Locale
}

function getInitialDate(iso: string | undefined, timeZone: string): string {
  if (iso) return localDateInput(new Date(iso), timeZone)
  return localDateInput(new Date(), timeZone)
}

function getInitialTime(iso: string | undefined, timeZone: string): string {
  const target = iso ? new Date(iso) : (() => {
    const nextSlot = new Date()
    nextSlot.setMinutes(Math.ceil(nextSlot.getMinutes() / 30) * 30, 0, 0)
    return nextSlot
  })()

  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(target)
    const hh = parts.find((p) => p.type === 'hour')?.value ?? '09'
    const mm = parts.find((p) => p.type === 'minute')?.value ?? '00'
    return `${hh}:${mm}`
  } catch {
    return target.toTimeString().slice(0, 5)
  }
}

export function CreateAppointmentModal({
  onClose,
  onSaved,
  appointment,
  locale: propLocale,
}: CreateAppointmentModalProps) {
  const isEditing = !!appointment
  const { containerRef } = useFocusTrap({ isOpen: true, onClose })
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

  const appointmentTypes: Array<{
    value: DoctorAppointmentType
    label: string
    description: string
    icon: typeof Video
  }> = useMemo(
    () => [
      {
        value: 'telemedicine',
        label: isPt ? 'Telemedicina' : 'Telemedicina',
        description: isPt ? 'Videoconsulta com link seguro' : 'Videoconsulta con enlace canónico',
        icon: Video,
      },
      {
        value: 'consultation',
        label: isPt ? 'Consulta' : 'Consulta',
        description: isPt ? 'Consulta médica geral' : 'Consulta médica general',
        icon: Stethoscope,
      },
      {
        value: 'follow_up',
        label: isPt ? 'Retorno' : 'Seguimiento',
        description: isPt ? 'Controle posterior de evolução' : 'Control posterior de evolución',
        icon: Clock,
      },
      {
        value: 'emergency',
        label: isPt ? 'Urgência' : 'Urgencia',
        description: isPt ? 'Atendimento priorizado de resolução rápida' : 'Turno priorizado para resolución rápida',
        icon: Calendar,
      },
    ],
    [isPt],
  )

  const { patients, loading: patientsLoading } = useRealPatients()
  const normalizedPatients = useMemo(
    () => patients.map((p) => normalizeDoctorPatient(p)),
    [patients],
  )

  const [search, setSearch] = useState('')
  const [saving, setSaving] = useState(false)
  const [errorBanner, setErrorBanner] = useState<{ message: string; correlationId: string } | null>(null)
  const [isGuestMode, setIsGuestMode] = useState(false)
  const [guestConfirmed, setGuestConfirmed] = useState(false)

  const [form, setForm] = useState<DoctorAppointmentFormValues>({
    patientId: appointment?.patient_id ?? '',
    guestName: '',
    date: getInitialDate(appointment?.start_time, loc.timeZone),
    time: getInitialTime(appointment?.start_time, loc.timeZone),
    timeZone: loc.timeZone,
    durationMinutes: appointment?.duration_minutes ?? 30,
    type: (appointment?.type as DoctorAppointmentType) ?? 'telemedicine',
    notes: appointment?.notes ?? '',
    location: appointment?.location ?? '',
  })

  useEffect(() => {
    setForm((prev) => ({ ...prev, timeZone: loc.timeZone }))
  }, [loc.timeZone])

  useEffect(() => {
    if (isEditing && appointment?.patient_id && !search && normalizedPatients.length > 0) {
      const patient = normalizedPatients.find((p) => p.id === appointment.patient_id)
      if (patient) {
        setSearch(patient.fullName)
      }
    }
  }, [isEditing, appointment?.patient_id, normalizedPatients, search])

  const filteredPatients = useMemo(() => {
    if (!search.trim()) return normalizedPatients.slice(0, 15)
    return normalizedPatients.filter((patient) => matchesDoctorPatientQuery(patient, search))
  }, [normalizedPatients, search])

  const selectedType = useMemo(
    () => appointmentTypes.find((type) => type.value === form.type) ?? appointmentTypes[0],
    [appointmentTypes, form.type],
  )

  const hasSelectedPatient = !!form.patientId || (isGuestMode && guestConfirmed)

  const selectedPatient = useMemo(() => {
    if (!form.patientId) return null
    return normalizedPatients.find((p) => p.id === form.patientId) ?? null
  }, [normalizedPatients, form.patientId])

  const selectedPatientName = useMemo(() => {
    if (selectedPatient) return selectedPatient.fullName
    if (form.guestName) return `${form.guestName} (${isPt ? 'Convidado' : 'Invitado'})`
    return ''
  }, [selectedPatient, form.guestName, isPt])

  const handleChange = <K extends keyof DoctorAppointmentFormValues>(
    key: K,
    value: DoctorAppointmentFormValues[K],
  ) => {
    setForm((prev) => ({
      ...prev,
      [key]: value,
      ...(key === 'type' && value === 'telemedicine' ? { location: '' } : {}),
    }))
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setErrorBanner(null)

    try {
      const startIso = localDateTimeInputToIso(form.date, form.time, loc.timeZone)
      if (isPastAppointmentStart(startIso)) {
        setErrorBanner(formatDoctorHumanError('past', loc.locale))
        setSaving(false)
        return
      }
      await onSaved({ ...form, timeZone: loc.timeZone })
    } catch (err) {
      setErrorBanner(formatDoctorHumanError(err, loc.locale))
      setSaving(false)
      return
    }

    setSaving(false)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-6">
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-label={isEditing ? (isPt ? 'Editar consulta' : 'Editar Cita') : isPt ? 'Agendar consulta' : 'Programar Cita'}
        className="flex h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-t-3xl border border-sky-200 bg-white shadow-2xl sm:h-auto sm:max-h-[90vh] sm:rounded-3xl"
      >
        <div className="flex items-start justify-between border-b border-sky-100 px-5 py-4 sm:px-6">
          <div>
            <h2 className="text-xl font-bold text-[#050505]">
              {isEditing ? (isPt ? 'Reagendar ou editar consulta' : 'Editar Cita') : isPt ? 'Agendar consulta' : 'Programar Cita'}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {isEditing
                ? isPt
                  ? 'Atualize horário ou detalhes da consulta. O paciente será notificado no fuso horário dele.'
                  : 'Actualizá los detalles de la cita médica. El paciente recibirá una notificación en su huso horario.'
                : isPt
                  ? 'Crie uma consulta no portal médico e deixe visível imediatamente na agenda do paciente.'
                  : 'Creá un turno nuevo desde el portal médico y dejalo visible en la agenda del paciente.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-sky-200 p-2 text-slate-600 transition hover:bg-sky-50 hover:text-[#050505]"
            aria-label={isPt ? 'Fechar modal' : 'Cerrar modal'}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="grid flex-1 gap-0 overflow-hidden md:grid-cols-[1.15fr_0.85fr]">
          <section
            className={`flex min-h-0 flex-col border-b border-sky-100 md:border-b-0 md:border-r ${
              hasSelectedPatient ? 'hidden md:flex' : 'flex'
            }`}
          >
            {!isGuestMode ? (
              <>
                <div className="border-b border-sky-100 px-5 py-4 sm:px-6">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="patient-search"
                      aria-label={
                        isPt
                          ? 'Buscar paciente por nome, CPF ou e-mail'
                          : 'Buscar paciente por nombre, DNI o email'
                      }
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                      placeholder={
                        isPt
                          ? 'Buscar paciente por nome, CPF ou e-mail'
                          : 'Buscar paciente por nombre, DNI o email'
                      }
                      className="w-full rounded-2xl border border-sky-200 bg-[#F8FBFF] py-3 pl-10 pr-4 text-sm text-[#050505] outline-none transition focus:border-[#0EA5E9] focus:bg-white focus-visible:ring-2 focus-visible:ring-[#0EA5E9]"
                    />
                  </div>
                </div>

                <div className="min-h-0 flex-1 overflow-auto px-3 py-3 sm:px-4">
                  <div className="grid gap-2">
                    {!isEditing && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsGuestMode(true)
                          handleChange('patientId', '')
                        }}
                        className="w-full rounded-2xl border border-dashed border-sky-300 bg-sky-50 px-4 py-3 text-left transition hover:border-[#0EA5E9] hover:bg-sky-100/60"
                      >
                        <div className="flex items-start gap-3">
                          <div className="mt-0.5 rounded-xl bg-white p-2 text-[#0EA5E9] shadow-sm">
                            <UserPlus className="h-4 w-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-bold text-[#050505]">
                              {isPt ? 'Convidar paciente externo' : 'Invitar paciente externo'}
                            </p>
                            <p className="text-xs text-slate-600">
                              {isPt
                                ? 'Criar um link seguro de acesso sem cadastro prévio.'
                                : 'Crear un enlace de acceso temporal sin registro previo.'}
                            </p>
                          </div>
                        </div>
                      </button>
                    )}

                    {patientsLoading ? (
                      <div className="rounded-2xl border border-sky-100 bg-[#F8FBFF] px-4 py-5 text-sm text-slate-600">
                        {isPt ? 'Carregando pacientes...' : 'Cargando pacientes...'}
                      </div>
                    ) : filteredPatients.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-600">
                        {isPt
                          ? 'Nenhum paciente encontrado para essa busca.'
                          : 'No hay pacientes para esa búsqueda.'}
                      </div>
                    ) : (
                      filteredPatients.map((patient) => {
                        const isSelected = form.patientId === patient.id
                        const docFormatted = formatPatientDocument(patient.document, patient.careCountry)

                        return (
                          <button
                            key={patient.id}
                            type="button"
                            onClick={() => handleChange('patientId', patient.id)}
                            className={`w-full rounded-2xl border px-4 py-3 text-left transition ${
                              isSelected
                                ? 'border-[#0EA5E9] bg-sky-50 shadow-sm'
                                : 'border-slate-200 bg-white hover:border-sky-300 hover:bg-[#F8FBFF]'
                            }`}
                          >
                            <div className="flex items-start gap-3">
                              <div
                                className={`mt-0.5 rounded-xl p-2 ${
                                  isSelected ? 'bg-[#0EA5E9] text-[#050505]' : 'bg-sky-50 text-[#0EA5E9]'
                                }`}
                              >
                                <UserRound className="h-4 w-4" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-bold text-[#050505]">
                                  {patient.fullName}
                                </p>
                                <p className="truncate text-xs text-slate-600">
                                  {docFormatted
                                    ? `${docFormatted}${patient.email ? ` · ${patient.email}` : ''}`
                                    : patient.email ?? (isPt ? 'Sem e-mail' : 'Sin email')}
                                </p>
                              </div>
                            </div>
                          </button>
                        )
                      })
                    )}
                  </div>
                </div>
              </>
            ) : (
              <div className="flex h-full flex-col">
                <div className="flex items-center gap-3 border-b border-sky-100 px-5 py-4 sm:px-6">
                  <button
                    type="button"
                    onClick={() => setIsGuestMode(false)}
                    className="-ml-2 rounded-xl p-2 text-slate-600 transition-colors hover:bg-sky-50"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <h3 className="font-bold text-[#050505]">
                    {isPt ? 'Dados do convidado' : 'Datos del Invitado'}
                  </h3>
                </div>

                <div className="space-y-6 p-5 sm:p-6">
                  <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4">
                    <p className="text-xs font-medium leading-relaxed text-[#050505]">
                      {isPt
                        ? 'Você está agendando uma consulta para um paciente externo. Um link seguro será gerado para compartilhar sem exigir conta na AutaMedica.'
                        : 'Estás agendando una cita para un paciente externo. Se generará un enlace de acceso que podrás compartir sin exigir cuenta en AutaMedica.'}
                    </p>
                  </div>

                  <label className="block space-y-2">
                    <span className="text-sm font-semibold text-[#050505]">
                      {isPt ? 'Nome completo do paciente' : 'Nombre completo del paciente'}
                    </span>
                    <input
                      autoFocus
                      required
                      placeholder={isPt ? 'Ex: Maria Silva' : 'Ej: Juan Pérez'}
                      value={form.guestName}
                      onChange={(e) => handleChange('guestName', e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          if ((form.guestName ?? '').trim().length >= 2) {
                            setGuestConfirmed(true)
                          }
                        }
                      }}
                      className="w-full rounded-2xl border border-sky-200 bg-white px-4 py-3 text-sm text-[#050505] outline-none transition focus:border-[#0EA5E9] focus-visible:ring-2 focus-visible:ring-[#0EA5E9]"
                    />
                  </label>

                  <div className="pt-2">
                    <button
                      type="button"
                      disabled={(form.guestName ?? '').trim().length < 2}
                      onClick={() => setGuestConfirmed(true)}
                      className="w-full rounded-2xl bg-[#0EA5E9] px-4 py-3 text-sm font-bold text-[#050505] transition hover:bg-[#0284C7] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isPt ? 'Continuar' : 'Continuar'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>

          <section
            className={`min-h-0 overflow-auto px-5 py-5 sm:px-6 ${
              hasSelectedPatient ? 'block' : 'hidden md:block'
            }`}
          >
            {hasSelectedPatient && (
              <div className="mb-4 rounded-2xl border border-sky-200 bg-sky-50 p-4 md:hidden">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="rounded-xl bg-white p-2 text-[#0EA5E9] shadow-sm">
                      <UserRound className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                        {isPt ? 'Paciente selecionado' : 'Paciente seleccionado'}
                      </p>
                      <p className="text-sm font-bold text-[#050505]">{selectedPatientName}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      handleChange('patientId', '')
                      handleChange('guestName', '')
                      setSearch('')
                      setIsGuestMode(false)
                      setGuestConfirmed(false)
                    }}
                    className="text-xs font-bold text-[#0284C7] hover:underline"
                  >
                    {isPt ? 'Alterar' : 'Cambiar'}
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-5">
              <div className="rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold uppercase tracking-[0.14em] text-slate-600">
                    {isPt ? 'Modalidade selecionada' : 'Tipo seleccionado'}
                  </p>
                  <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#050505] border border-sky-200">
                    <Globe className="h-3 w-3 text-[#0EA5E9]" />
                    {loc.timeZoneTag}
                  </span>
                </div>
                <div className="mt-2 flex items-center gap-3">
                  <div className="rounded-xl bg-white p-2 text-[#0EA5E9] shadow-sm">
                    <selectedType.icon className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-[#050505]">{selectedType.label}</p>
                    <p className="text-xs text-slate-600">{selectedType.description}</p>
                  </div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-2">
                  <span className="text-sm font-semibold text-[#050505]">
                    {isPt ? 'Data' : 'Fecha'}
                  </span>
                  <input
                    type="date"
                    min={isEditing ? undefined : localDateInput(new Date(), loc.timeZone)}
                    value={form.date}
                    onChange={(event) => handleChange('date', event.target.value)}
                    className="w-full rounded-2xl border border-slate-300 px-4 py-3 text-sm text-[#050505] outline-none transition focus:border-[#0EA5E9] focus-visible:ring-2 focus-visible:ring-[#0EA5E9]"
                  />
                </label>

                <label className="space-y-2">
                  <span className="text-sm font-semibold text-[#050505]">
                    {isPt ? 'Horário' : 'Hora'}
                  </span>
                  <input
                    type="time"
                    value={form.time}
                    onChange={(event) => handleChange('time', event.target.value)}
                    className="w-full rounded-2xl border border-slate-300 px-4 py-3 text-sm text-[#050505] outline-none transition focus:border-[#0EA5E9] focus-visible:ring-2 focus-visible:ring-[#0EA5E9]"
                  />
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-2">
                  <span className="text-sm font-semibold text-[#050505]">
                    {isPt ? 'Duração' : 'Duración'}
                  </span>
                  <select
                    value={String(form.durationMinutes)}
                    onChange={(event) => handleChange('durationMinutes', Number(event.target.value))}
                    className="w-full rounded-2xl border border-slate-300 px-4 py-3 text-sm text-[#050505] outline-none transition focus:border-[#0EA5E9] focus-visible:ring-2 focus-visible:ring-[#0EA5E9]"
                  >
                    <option value="15">15 min</option>
                    <option value="20">20 min</option>
                    <option value="30">30 min</option>
                    <option value="45">45 min</option>
                    <option value="60">60 min</option>
                  </select>
                </label>

                <label className="space-y-2">
                  <span className="text-sm font-semibold text-[#050505]">
                    {isPt ? 'Modalidade' : 'Modalidad'}
                  </span>
                  <select
                    value={form.type}
                    onChange={(event) => handleChange('type', event.target.value as DoctorAppointmentType)}
                    className="w-full rounded-2xl border border-slate-300 px-4 py-3 text-sm text-[#050505] outline-none transition focus:border-[#0EA5E9] focus-visible:ring-2 focus-visible:ring-[#0EA5E9]"
                  >
                    {appointmentTypes.map((type) => (
                      <option key={type.value} value={type.value}>
                        {type.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {form.type !== 'telemedicine' && (
                <label className="space-y-2">
                  <span className="flex items-center gap-2 text-sm font-semibold text-[#050505]">
                    <MapPin className="h-4 w-4 text-[#0EA5E9]" />
                    {isPt ? 'Local' : 'Ubicación'}
                  </span>
                  <input
                    value={form.location}
                    onChange={(event) => handleChange('location', event.target.value)}
                    placeholder={isPt ? 'Consultório, unidade ou referência' : 'Consultorio, sede o referencia'}
                    className="w-full rounded-2xl border border-slate-300 px-4 py-3 text-sm text-[#050505] outline-none transition focus:border-[#0EA5E9] focus-visible:ring-2 focus-visible:ring-[#0EA5E9]"
                  />
                </label>
              )}

              <label className="space-y-2">
                <span className="text-sm font-semibold text-[#050505]">
                  {isPt ? 'Notas clínicas ou motivo' : 'Notas clínicas o motivo'}
                </span>
                <textarea
                  rows={4}
                  value={form.notes}
                  onChange={(event) => handleChange('notes', event.target.value)}
                  placeholder={
                    isPt
                      ? 'Motivo breve, contexto ou preparo prévio'
                      : 'Motivo breve, contexto o preparación previa'
                  }
                  className="w-full rounded-2xl border border-slate-300 px-4 py-3 text-sm text-[#050505] outline-none transition focus:border-[#0EA5E9] focus-visible:ring-2 focus-visible:ring-[#0EA5E9]"
                />
              </label>

              {errorBanner && (
                <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#B91C1C]">
                  <p className="font-semibold">{errorBanner.message}</p>
                  <p className="mt-0.5 text-xs opacity-80">Ref: {errorBanner.correlationId}</p>
                </div>
              )}
            </div>
          </section>

          <div className="col-span-full flex flex-col gap-3 border-t border-sky-100 px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
            <button
              type="button"
              onClick={onClose}
              className="rounded-2xl border border-slate-300 px-5 py-3 text-sm font-semibold text-[#050505] transition hover:bg-sky-50"
            >
              {isPt ? 'Cancelar' : 'Cancelar'}
            </button>
            <button
              type="submit"
              disabled={saving || (!form.patientId && !form.guestName) || !form.date || !form.time}
              className="rounded-2xl bg-[#0EA5E9] px-5 py-3 text-sm font-bold text-[#050505] transition hover:bg-[#0284C7] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving
                ? isPt ? 'Salvando...' : 'Guardando...'
                : isEditing
                  ? isPt ? 'Salvar alterações' : 'Guardar cambios'
                  : isPt ? 'Agendar consulta' : 'Programar cita'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
