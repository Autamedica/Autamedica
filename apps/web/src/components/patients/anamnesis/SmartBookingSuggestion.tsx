'use client'

import { useEffect, useMemo } from 'react'
import { CalendarCheck, CheckCircle2, Clock, Globe, Loader2, MapPin, Stethoscope, AlertTriangle, X } from 'lucide-react'
import { useSmartBooking, type SlotSuggestion } from '@/hooks/patients/useSmartBooking'
import { usePatientSession } from '@/hooks/patients/usePatientSession'
import { resolveClientLocale, type Locale } from '@/i18n/index'
import {
  formatAppointmentSchedule,
  resolvePatientLocalization,
} from '@/i18n/patient-localization'

interface SmartBookingSuggestionProps {
  anamnesisId?: string
  onClose: () => void
  onBooked: () => void
  locale?: Locale
}

const URGENCY_STYLES: Record<string, { bg: string; text: string; border: string; icon: string }> = {
  critical: { bg: 'bg-rose-50', text: 'text-rose-800', border: 'border-rose-300', icon: 'text-rose-700' },
  high: { bg: 'bg-sky-100', text: 'text-[#075985]', border: 'border-sky-300', icon: 'text-[#0369A1]' },
  medium: { bg: 'bg-sky-50', text: 'text-[#0369A1]', border: 'border-sky-200', icon: 'text-[#0369A1]' },
}

function SlotCard({
  suggestion,
  locale,
  timeZone,
  onBook,
  booking,
}: {
  suggestion: SlotSuggestion
  locale: Locale
  timeZone: string
  onBook: () => void
  booking: boolean
}) {
  const schedule = formatAppointmentSchedule(suggestion.startTime, {
    locale,
    timeZone,
    alwaysShowTimeZone: true,
  })
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-sky-200 bg-white p-4 shadow-sm">
      <div className="space-y-1">
        <p className="text-sm font-semibold text-[#050505]">{suggestion.doctorName}</p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-700">
          <span className="flex items-center gap-1 capitalize">
            <CalendarCheck className="h-3.5 w-3.5 text-[#0369A1]" />
            {schedule.relativeDay.label
              ? `${schedule.relativeDay.label}, ${schedule.dateLabel}`
              : schedule.dateLabel}
          </span>
          <span className="flex items-center gap-1 font-medium">
            <Clock className="h-3.5 w-3.5 text-[#0369A1]" />
            {schedule.timeLabel}
          </span>
          <span className="inline-flex items-center gap-1 text-[#075985]">
            <Globe className="h-3 w-3" />
            {schedule.timeZoneLabel}
          </span>
        </div>
        {suggestion.location && (
          <p className="flex items-center gap-1 text-xs text-slate-600">
            <MapPin className="h-3 w-3 text-[#0369A1]" />
            {suggestion.location}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={onBook}
        disabled={booking}
        className="shrink-0 rounded-lg bg-[#0369A1] px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#075985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-600"
      >
        {booking ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Agendar'}
      </button>
    </div>
  )
}

export function SmartBookingSuggestion({
  anamnesisId,
  onClose,
  onBooked,
  locale: propLocale,
}: SmartBookingSuggestionProps) {
  const effectiveLocale = resolveClientLocale(propLocale)
  const isPt = effectiveLocale === 'pt'
  const { patient } = usePatientSession()
  const localization = useMemo(
    () =>
      resolvePatientLocalization({
        locale: effectiveLocale,
        careCountry: patient?.careCountry ?? null,
        patientTimeZone: patient?.timezone ?? null,
      }),
    [effectiveLocale, patient?.careCountry, patient?.timezone],
  )
  const {
    loading,
    error,
    specialtyDisplay,
    urgency,
    urgencyLabel,
    suggestions,
    booking,
    bookedAppointment,
    fetchSuggestions,
    bookSuggestion,
  } = useSmartBooking()

  useEffect(() => {
    void fetchSuggestions(anamnesisId)
  }, [anamnesisId, fetchSuggestions])

  const urgencyStyle = URGENCY_STYLES[urgency ?? 'medium'] ?? URGENCY_STYLES.medium

  if (bookedAppointment) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-gradient-to-br from-sky-50 to-white">
        <div className="mx-auto max-w-lg space-y-6 px-6 text-center">
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-sky-100">
            <CheckCircle2 className="h-10 w-10 text-[#0369A1]" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-[#050505]">
              {isPt ? 'Consulta agendada' : 'Cita agendada'}
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              {isPt
                ? 'Sua consulta foi reservada com sucesso. Você receberá um lembrete antes do horário.'
                : 'Tu consulta fue reservada exitosamente. Recibirás un recordatorio antes de la cita.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onBooked}
            className="w-full rounded-xl bg-[#0369A1] px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#075985]"
          >
            Continuar
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gradient-to-br from-sky-50 to-white">
      <div className="mx-auto max-w-lg px-6">
        {loading ? (
          <div className="space-y-6 text-center">
            <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-sky-100">
              <Loader2 className="h-10 w-10 animate-spin text-[#0369A1]" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-[#050505]">
                {isPt ? 'Buscando horários disponíveis' : 'Buscando turnos disponibles'}
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                {isPt
                  ? 'Estamos analisando seus sintomas para recomendar o especialista adequado.'
                  : 'Estamos analizando tus síntomas para recomendarte el especialista adecuado.'}
              </p>
            </div>
          </div>
        ) : error ? (
          <div className="space-y-4 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-rose-100">
              <AlertTriangle className="h-8 w-8 text-rose-700" />
            </div>
            <p className="text-sm text-rose-800">{error}</p>
            <button
              type="button"
              onClick={onClose}
              className="text-sm font-medium text-[#0369A1] underline hover:text-[#075985]"
            >
              {isPt ? 'Continuar sem agendar' : 'Continuar sin agendar'}
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-xl font-bold text-[#050505]">
                  {isPt ? 'Recomendação de consulta' : 'Recomendación de turno'}
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  {isPt
                    ? 'Com base nos seus sintomas, recomendamos:'
                    : 'Basado en tus síntomas, te recomendamos:'}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={isPt ? 'Fechar' : 'Cerrar'}
                className="rounded-full p-1 text-slate-600 hover:bg-sky-50 hover:text-[#0369A1]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex items-center gap-3 rounded-xl border border-sky-200 bg-white p-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sky-100">
                <Stethoscope className="h-5 w-5 text-[#0369A1]" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[#050505]">
                  {specialtyDisplay}
                </p>
                <div className={`mt-1 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${urgencyStyle.bg} ${urgencyStyle.text} ${urgencyStyle.border} border`}>
                  <AlertTriangle className={`h-3 w-3 ${urgencyStyle.icon}`} />
                  {urgencyLabel}
                </div>
              </div>
            </div>

            {suggestions.length > 0 ? (
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-700">
                  {isPt ? 'Próximos horários disponíveis' : 'Próximos turnos disponibles'}
                </h3>
                {suggestions.map((s) => (
                  <SlotCard
                    key={`${s.doctorId}-${s.startTime}`}
                    suggestion={s}
                    locale={effectiveLocale}
                    timeZone={localization.timeZone}
                    onBook={() => void bookSuggestion(s.doctorId, s.startTime, s.durationMinutes)}
                    booking={booking}
                  />
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-sky-200 bg-white p-4 text-center">
                <p className="text-sm text-slate-600">
                  {isPt
                    ? 'Não há horários disponíveis nos próximos dias para esta especialidade.'
                    : 'No hay turnos disponibles en los próximos días para esta especialidad.'}
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-xl border border-sky-200 bg-white px-6 py-3 text-sm font-semibold text-[#0369A1] transition-colors hover:bg-sky-50"
            >
              {isPt ? 'Agendar mais tarde' : 'Agendar más tarde'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
