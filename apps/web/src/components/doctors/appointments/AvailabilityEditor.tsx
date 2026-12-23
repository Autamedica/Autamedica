"use client"

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  CalendarOff,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Globe,
  Plus,
  Save,
  Settings2,
  Trash2,
} from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { useAuthenticatedUser } from '@/hooks/doctors/useAuthenticatedUser'
import { useCurrentDoctor } from '@/hooks/doctors/useRealDoctors'
import type { Locale } from '@/i18n/index'
import { resolveClientLocale } from '@/i18n/index'
import {
  formatDoctorHumanError,
  resolveDoctorLocalization,
  type DoctorLocalizationProfile,
} from '@/lib/doctors/services/doctor-coherence'
import { localDateInput } from '@/lib/appointments/time'

const DAY_LABELS_ES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'] as const
const DAY_LABELS_PT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const
const DAY_FULL_ES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'] as const
const DAY_FULL_PT = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'] as const

const DURATION_OPTIONS = [15, 20, 30, 45, 60] as const

interface TimeSlot {
  dayOfWeek: number
  startTime: string
  endTime: string
  slotDuration: number
  location?: string | null
}

interface WeeklySlotRow {
  id: string
  day_of_week: number
  start_time: string
  end_time: string
  slot_duration: number
  location: string | null
  is_active: boolean
}

interface OverrideRow {
  id: string
  override_date: string
  is_available: boolean
  start_time: string | null
  end_time: string | null
  reason: string | null
}

type SaveStatus = 'idle' | 'saving' | 'saved' | 'error'

function normalizeTime(t: string): string {
  return t.slice(0, 5)
}

export function AvailabilityEditor({ locale: propLocale }: { locale?: Locale } = {}) {
  const { user } = useAuthenticatedUser()
  const { doctor } = useCurrentDoctor(user?.id)
  const [clientLocale, setClientLocale] = useState<Locale>(propLocale ?? 'es')

  useEffect(() => {
    setClientLocale(resolveClientLocale(propLocale))
  }, [propLocale])

  const loc: DoctorLocalizationProfile = useMemo(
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
  const dayLabels = isPt ? DAY_LABELS_PT : DAY_LABELS_ES
  const dayFullLabels = isPt ? DAY_FULL_PT : DAY_FULL_ES

  const [slots, setSlots] = useState<TimeSlot[]>([])
  const [overrides, setOverrides] = useState<OverrideRow[]>([])
  const [loading, setLoading] = useState(true)
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle')
  const [errorBanner, setErrorBanner] = useState<{ message: string; correlationId: string } | null>(null)
  const [isOpen, setIsOpen] = useState(false)

  // Override creation state
  const [overrideDate, setOverrideDate] = useState(() => localDateInput(new Date(), loc.timeZone))
  const [overrideMode, setOverrideMode] = useState<'block' | 'custom'>('block')
  const [overrideStart, setOverrideStart] = useState('09:00')
  const [overrideEnd, setOverrideEnd] = useState('13:00')
  const [overrideReason, setOverrideReason] = useState('')
  const [overrideSaving, setOverrideSaving] = useState(false)
  const [deletingOverrideId, setDeletingOverrideId] = useState<string | null>(null)

  const fetchSchedule = useCallback(async () => {
    try {
      setLoading(true)
      const data = await fetchApi<{ weekly?: WeeklySlotRow[]; overrides?: OverrideRow[] }>(
        '/api/doctors/availability',
      )
      const weekly = data.weekly ?? []
      setOverrides(data.overrides ?? [])

      const isFake =
        weekly.length >= 7 &&
        weekly.every((s) => s.start_time === '00:00:00' && s.end_time === '23:59:00')

      if (isFake || weekly.length === 0) {
        setSlots([])
        setIsOpen(true)
      } else {
        setSlots(
          weekly.map((s) => ({
            dayOfWeek: s.day_of_week,
            startTime: normalizeTime(s.start_time),
            endTime: normalizeTime(s.end_time),
            slotDuration: s.slot_duration || 30,
            location: s.location,
          })),
        )
      }
    } catch (err) {
      setErrorBanner(formatDoctorHumanError(err, loc.locale))
    } finally {
      setLoading(false)
    }
  }, [loc.locale])

  useEffect(() => {
    void fetchSchedule()
  }, [fetchSchedule])

  const handleSave = async () => {
    if (slots.length === 0) {
      setErrorBanner({
        message: isPt
          ? 'Adicione pelo menos um bloco de horário para publicar sua disponibilidade.'
          : 'Agregá al menos un bloque horario para publicar tu disponibilidad.',
        correlationId: 'AVAIL-EMPTY',
      })
      return
    }
    for (const slot of slots) {
      if (slot.startTime >= slot.endTime) {
        setErrorBanner({
          message: isPt
            ? `${dayFullLabels[slot.dayOfWeek]}: o horário de início deve ser anterior ao de término.`
            : `${dayFullLabels[slot.dayOfWeek]}: la hora de inicio debe ser anterior a la de fin.`,
          correlationId: 'AVAIL-RANGE',
        })
        return
      }
    }

    try {
      setSaveStatus('saving')
      setErrorBanner(null)
      await fetchApi('/api/doctors/availability', {
        method: 'PUT',
        body: { slots },
      })
      setSaveStatus('saved')
      setTimeout(() => setSaveStatus('idle'), 3000)
    } catch (err) {
      setSaveStatus('error')
      setErrorBanner(formatDoctorHumanError(err, loc.locale))
    }
  }

  const handleAddOverride = async () => {
    if (!overrideDate) return
    if (overrideMode === 'custom' && overrideStart >= overrideEnd) {
      setErrorBanner({
        message: isPt
          ? 'No horário especial, o início deve ser anterior ao término.'
          : 'En el horario especial, la hora de inicio debe ser anterior a la de fin.',
        correlationId: 'OVR-RANGE',
      })
      return
    }

    setOverrideSaving(true)
    setErrorBanner(null)
    try {
      const created = await fetchApi<OverrideRow>('/api/doctors/availability', {
        method: 'POST',
        body: {
          overrideDate,
          isAvailable: overrideMode === 'custom',
          startTime: overrideMode === 'custom' ? overrideStart : null,
          endTime: overrideMode === 'custom' ? overrideEnd : null,
          reason: overrideReason.trim() || null,
        },
      })
      setOverrides((prev) =>
        [...prev.filter((o) => o.id !== created.id), created].sort((a, b) =>
          a.override_date.localeCompare(b.override_date),
        ),
      )
      setOverrideReason('')
    } catch (err) {
      setErrorBanner(formatDoctorHumanError(err, loc.locale))
    } finally {
      setOverrideSaving(false)
    }
  }

  const handleDeleteOverride = async (id: string) => {
    setDeletingOverrideId(id)
    setErrorBanner(null)
    try {
      await fetchApi(`/api/doctors/availability?overrideId=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      })
      setOverrides((prev) => prev.filter((o) => o.id !== id))
    } catch (err) {
      setErrorBanner(formatDoctorHumanError(err, loc.locale))
    } finally {
      setDeletingOverrideId(null)
    }
  }

  const addSlot = (day: number) => {
    setSlots((prev) => [
      ...prev,
      {
        dayOfWeek: day,
        startTime: '09:00',
        endTime: '17:00',
        slotDuration: 30,
      },
    ])
    setSaveStatus('idle')
  }

  const removeSlot = (index: number) => {
    setSlots((prev) => prev.filter((_, i) => i !== index))
    setSaveStatus('idle')
  }

  const updateSlot = (index: number, field: keyof TimeSlot, value: string | number) => {
    setSlots((prev) => prev.map((s, i) => (i === index ? { ...s, [field]: value } : s)))
    setSaveStatus('idle')
    setErrorBanner(null)
  }

  const applyTemplate = (template: 'weekdays' | 'weekdays_half') => {
    const days = [1, 2, 3, 4, 5]
    const newSlots: TimeSlot[] = days.map((d) => ({
      dayOfWeek: d,
      startTime: template === 'weekdays_half' ? '08:00' : '09:00',
      endTime: template === 'weekdays_half' ? '13:00' : '18:00',
      slotDuration: 30,
    }))
    setSlots(newSlots)
    setSaveStatus('idle')
  }

  const hasSlots = slots.length > 0

  if (loading) {
    return (
      <div className="rounded-2xl border border-sky-200 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-center gap-3 py-6">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-[#0EA5E9] border-t-transparent" />
          <span className="text-xs font-medium text-slate-600">
            {isPt ? 'Carregando disponibilidade...' : 'Cargando disponibilidad...'}
          </span>
        </div>
      </div>
    )
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-sky-200 bg-white shadow-sm">
      {/* Header */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        className="flex w-full items-center justify-between gap-4 border-b border-sky-100 px-5 py-4 text-left transition-colors hover:bg-sky-50/50"
      >
        <div className="flex min-w-0 items-center gap-3">
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
              hasSlots
                ? 'bg-[#F0FDF4] text-[#00A846] border border-[#BBF7D0]'
                : 'bg-sky-50 text-[#0EA5E9] border border-sky-200'
            }`}
          >
            {hasSlots ? <CheckCircle2 className="h-4.5 w-4.5" /> : <AlertCircle className="h-4.5 w-4.5" />}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-[#050505]">
                {isPt ? 'Disponibilidade e exceções' : 'Disponibilidad y excepciones'}
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#050505]">
                <Globe className="h-3 w-3 text-[#0EA5E9]" />
                {loc.timeZoneTag}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-600">
              {hasSlots
                ? isPt
                  ? `${slots.length} bloco${slots.length > 1 ? 's' : ''} semanal${slots.length > 1 ? 'is' : ''} · ${overrides.length} exceç${overrides.length === 1 ? 'ão' : 'ões'} de data`
                  : `${slots.length} bloque${slots.length > 1 ? 's' : ''} semanal${slots.length > 1 ? 'es' : ''} · ${overrides.length} excepci${overrides.length === 1 ? 'ón' : 'ones'} de fecha`
                : isPt
                  ? 'Sem horários configurados — os pacientes não podem agendar consultas'
                  : 'Sin horarios configurados — los pacientes no pueden agendar turnos'}
            </p>
          </div>
        </div>
        <Settings2 className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${isOpen ? 'rotate-90 text-[#0EA5E9]' : ''}`} />
      </button>

      {/* Body */}
      {isOpen && (
        <div className="space-y-6 p-5 sm:p-6">
          {!hasSlots && (
            <div className="flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50 p-4">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#0EA5E9]" />
              <div>
                <p className="text-sm font-bold text-[#050505]">
                  {isPt ? 'Configure sua disponibilidade' : 'Configurá tu disponibilidad'}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-700">
                  {isPt
                    ? 'Sem horários publicados, os pacientes não veem horários livres para agendar. Use um modelo rápido ou adicione blocos manualmente.'
                    : 'Sin horarios configurados, los pacientes no pueden verte ni agendar turnos. Elegí una plantilla rápida o agregá bloques manualmente.'}
                </p>
              </div>
            </div>
          )}

          {!hasSlots && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => applyTemplate('weekdays')}
                className="rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2 text-xs font-bold text-[#050505] transition hover:border-[#0EA5E9] hover:bg-sky-100"
              >
                {isPt ? 'Seg-Sex 09:00-18:00' : 'Lun-Vie 09:00-18:00'}
              </button>
              <button
                type="button"
                onClick={() => applyTemplate('weekdays_half')}
                className="rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2 text-xs font-bold text-[#050505] transition hover:border-[#0EA5E9] hover:bg-sky-100"
              >
                {isPt ? 'Seg-Sex 08:00-13:00' : 'Lun-Vie 08:00-13:00'}
              </button>
            </div>
          )}

          {/* Weekly schedule */}
          <div>
            <h3 className="mb-3 text-xs font-bold uppercase tracking-[0.14em] text-slate-600">
              {isPt ? 'Grade semanal recorrente' : 'Horarios semanales recurrentes'}
            </h3>
            <div className="space-y-1.5">
              {[0, 1, 2, 3, 4, 5, 6].map((day) => {
                const daySlots = slots
                  .map((s, i) => ({ ...s, _index: i }))
                  .filter((s) => s.dayOfWeek === day)

                return (
                  <div key={day} className="rounded-xl border border-slate-100 bg-[#F8FBFF]/60 px-3 py-2.5 transition-colors hover:border-sky-200">
                    <div className="flex flex-wrap items-center gap-3">
                      <span
                        className={`w-10 shrink-0 text-xs font-bold uppercase tracking-wider ${
                          daySlots.length > 0 ? 'text-[#050505]' : 'text-slate-400'
                        }`}
                      >
                        {dayLabels[day]}
                      </span>

                      <div className="flex flex-1 flex-wrap items-center gap-2">
                        {daySlots.length === 0 ? (
                          <span className="text-xs italic text-slate-500">
                            {isPt ? 'Sem atendimento' : 'Sin horario'}
                          </span>
                        ) : (
                          daySlots.map((slot) => (
                            <div
                              key={slot._index}
                              className="flex flex-wrap items-center gap-1.5 rounded-xl border border-sky-200 bg-white px-2.5 py-1.5 shadow-sm"
                            >
                              <Clock className="h-3.5 w-3.5 shrink-0 text-[#0EA5E9]" />
                              <input
                                type="time"
                                aria-label={`${dayFullLabels[day]} ${isPt ? 'início' : 'inicio'}`}
                                value={slot.startTime}
                                onChange={(e) => updateSlot(slot._index, 'startTime', e.target.value)}
                                className="w-[74px] bg-transparent text-xs font-bold text-[#050505] outline-none"
                              />
                              <span className="text-[10px] text-slate-400">—</span>
                              <input
                                type="time"
                                aria-label={`${dayFullLabels[day]} ${isPt ? 'término' : 'fin'}`}
                                value={slot.endTime}
                                onChange={(e) => updateSlot(slot._index, 'endTime', e.target.value)}
                                className="w-[74px] bg-transparent text-xs font-bold text-[#050505] outline-none"
                              />
                              <select
                                aria-label={isPt ? 'Duração da consulta' : 'Duración del turno'}
                                value={slot.slotDuration}
                                onChange={(e) => updateSlot(slot._index, 'slotDuration', Number(e.target.value))}
                                className="rounded-lg border border-slate-200 bg-sky-50 px-1.5 py-0.5 text-[11px] font-semibold text-[#050505] outline-none"
                              >
                                {DURATION_OPTIONS.map((mins) => (
                                  <option key={mins} value={mins}>
                                    {mins} min
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => removeSlot(slot._index)}
                                className="ml-0.5 rounded-md p-1 text-slate-500 transition-colors hover:bg-red-50 hover:text-[#E5002B]"
                                title={isPt ? 'Remover bloco' : 'Eliminar bloque'}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => addSlot(day)}
                        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-sky-200 bg-white text-[#0EA5E9] transition hover:bg-sky-50 hover:text-[#0284C7]"
                        title={
                          isPt
                            ? `Adicionar bloco para ${dayFullLabels[day]}`
                            : `Agregar bloque para ${dayFullLabels[day]}`
                        }
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-600">
                {isPt
                  ? `Os horários salvos refletem imediatamente na oferta vista pelo paciente (${loc.timeZoneTag}).`
                  : `Los horarios guardados se reflejan de inmediato en la oferta que ve el paciente (${loc.timeZoneTag}).`}
              </p>
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={saveStatus === 'saving'}
                className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold uppercase tracking-wider shadow-sm transition active:scale-[0.98] ${
                  saveStatus === 'saved'
                    ? 'border border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]'
                    : saveStatus === 'error'
                      ? 'bg-[#E5002B] text-white hover:bg-[#B91C1C]'
                      : 'bg-[#0EA5E9] text-[#050505] hover:bg-[#0284C7]'
                }`}
              >
                {saveStatus === 'saving' ? (
                  <>
                    <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#050505] border-t-transparent" />
                    {isPt ? 'Salvando...' : 'Guardando...'}
                  </>
                ) : saveStatus === 'saved' ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#00A846]" />
                    {isPt ? 'Salvo' : 'Guardado'}
                  </>
                ) : (
                  <>
                    <Save className="h-3.5 w-3.5" />
                    {isPt ? 'Salvar disponibilidade' : 'Guardar disponibilidad'}
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Date-specific overrides (blocks & special openings) */}
          <div className="border-t border-sky-100 pt-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-[#050505]">
                  {isPt ? 'Bloqueios e horários especiais por data' : 'Bloqueos y horarios especiales por fecha'}
                </h3>
                <p className="mt-0.5 text-xs text-slate-600">
                  {isPt
                    ? 'Datas bloqueadas deixam de aparecer para os pacientes; horários especiais substituem a grade daquele dia.'
                    : 'Las fechas bloqueadas dejan de mostrarse a los pacientes; los horarios especiales reemplazan la grilla de ese día.'}
                </p>
              </div>
            </div>

            <div className="grid gap-3 rounded-xl border border-sky-200 bg-[#F8FBFF] p-4 sm:grid-cols-2 lg:grid-cols-[150px_170px_1fr_auto]">
              <input
                type="date"
                min={localDateInput(new Date(), loc.timeZone)}
                value={overrideDate}
                onChange={(e) => setOverrideDate(e.target.value)}
                aria-label={isPt ? 'Data da exceção' : 'Fecha de excepción'}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#050505] outline-none focus:border-[#0EA5E9]"
              />
              <select
                value={overrideMode}
                onChange={(e) => setOverrideMode(e.target.value as 'block' | 'custom')}
                aria-label={isPt ? 'Tipo de exceção' : 'Tipo de excepción'}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#050505] outline-none focus:border-[#0EA5E9]"
              >
                <option value="block">{isPt ? 'Bloquear dia inteiro' : 'Bloquear día completo'}</option>
                <option value="custom">{isPt ? 'Horário especial' : 'Horario especial'}</option>
              </select>

              <div className="flex flex-wrap items-center gap-2">
                {overrideMode === 'custom' && (
                  <div className="flex items-center gap-1.5 rounded-xl border border-sky-200 bg-white px-2.5 py-1.5">
                    <input
                      type="time"
                      value={overrideStart}
                      onChange={(e) => setOverrideStart(e.target.value)}
                      className="w-[70px] text-xs font-bold text-[#050505] outline-none"
                    />
                    <span className="text-[10px] text-slate-400">—</span>
                    <input
                      type="time"
                      value={overrideEnd}
                      onChange={(e) => setOverrideEnd(e.target.value)}
                      className="w-[70px] text-xs font-bold text-[#050505] outline-none"
                    />
                  </div>
                )}
                <input
                  type="text"
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  placeholder={isPt ? 'Motivo opcional (ex: feriado, congresso)' : 'Motivo opcional (ej: feriado, congreso)'}
                  className="min-w-[160px] flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-[#050505] outline-none focus:border-[#0EA5E9]"
                />
              </div>

              <button
                type="button"
                disabled={overrideSaving || !overrideDate}
                onClick={() => void handleAddOverride()}
                className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-[#0EA5E9] px-4 py-2 text-xs font-bold text-[#050505] transition hover:bg-[#0284C7] disabled:opacity-50"
              >
                {overrideMode === 'block' ? (
                  <CalendarOff className="h-3.5 w-3.5" />
                ) : (
                  <CalendarPlus className="h-3.5 w-3.5" />
                )}
                {overrideSaving
                  ? isPt ? 'Aplicando...' : 'Aplicando...'
                  : overrideMode === 'block'
                    ? isPt ? 'Bloquear data' : 'Bloquear fecha'
                    : isPt ? 'Abrir horário' : 'Abrir horario'}
              </button>
            </div>

            {overrides.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {overrides.map((ovr) => (
                  <div
                    key={ovr.id}
                    className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs ${
                      ovr.is_available
                        ? 'border-sky-200 bg-sky-50 text-[#050505]'
                        : 'border-red-200 bg-red-50 text-[#B91C1C]'
                    }`}
                  >
                    {ovr.is_available ? (
                      <CalendarPlus className="h-3.5 w-3.5 text-[#0EA5E9]" />
                    ) : (
                      <CalendarOff className="h-3.5 w-3.5 text-[#E5002B]" />
                    )}
                    <span className="font-bold">{ovr.override_date}</span>
                    <span>
                      {ovr.is_available
                        ? `${normalizeTime(ovr.start_time ?? '09:00')}–${normalizeTime(ovr.end_time ?? '18:00')}`
                        : isPt ? 'Bloqueado' : 'Bloqueado'}
                    </span>
                    {ovr.reason ? <span className="text-[11px] opacity-80">· {ovr.reason}</span> : null}
                    <button
                      type="button"
                      disabled={deletingOverrideId === ovr.id}
                      onClick={() => void handleDeleteOverride(ovr.id)}
                      aria-label={isPt ? 'Remover exceção' : 'Eliminar excepción'}
                      className="ml-1 rounded p-0.5 transition hover:bg-white/70"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {errorBanner && (
            <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-[#B91C1C]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#E5002B]" />
              <div>
                <p className="font-semibold">{errorBanner.message}</p>
                <p className="mt-0.5 text-[11px] opacity-80">Ref: {errorBanner.correlationId}</p>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
