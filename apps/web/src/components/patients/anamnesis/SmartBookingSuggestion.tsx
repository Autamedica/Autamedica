'use client'

import { useEffect, useMemo, useState } from 'react'
import { CalendarCheck, Clock, Globe, MapPin, Stethoscope, AlertTriangle, X } from 'lucide-react'
import { useSmartBooking, type SlotSuggestion } from '@/hooks/patients/useSmartBooking'
import { usePatientSession } from '@/hooks/patients/usePatientSession'
import { resolveClientLocale, type Locale } from '@/i18n/index'
import {
  formatAppointmentSchedule,
  getClientBrowserTimeZone,
  resolvePatientLocalization,
  type BillingCurrencyCode,
} from '@/i18n/patient-localization'
import { formatMoneyFromCents } from '@/lib/payments/money'
import {
  BadgeAM,
  ButtonAM,
  CardAM,
  MotionProvider,
  StateFeedback,
} from '@/components/ui'

interface SmartBookingSuggestionProps {
  anamnesisId?: string
  onClose: () => void
  onBooked: () => void
  locale?: Locale
}

const URGENCY_BADGE_VARIANT: Record<string, 'danger' | 'primary' | 'default'> = {
  critical: 'danger',
  high: 'primary',
  medium: 'primary',
}

function SlotCard({
  suggestion,
  locale,
  timeZone,
  patientCurrency,
  onBook,
  booking,
}: {
  suggestion: SlotSuggestion
  locale: Locale
  timeZone: string
  patientCurrency: BillingCurrencyCode | null
  onBook: () => void
  booking: boolean
}) {
  const schedule = formatAppointmentSchedule(suggestion.startTime, {
    locale,
    timeZone,
    doctorTimeZone: suggestion.doctorTimeZone ?? null,
    alwaysShowTimeZone: true,
  })
  const priceLabel =
    suggestion.consultationFeeCents != null
      ? formatMoneyFromCents(
          suggestion.consultationFeeCents,
          suggestion.currency ?? patientCurrency,
          locale,
        )
      : null
  return (
    <CardAM variant="default" padding="sm" className="flex items-center justify-between gap-3">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-semibold text-[var(--au-text-primary)]">{suggestion.doctorName}</p>
          {priceLabel && (
            <BadgeAM variant="primary" size="sm" className="tabular-nums">
              {priceLabel}
            </BadgeAM>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--au-text-secondary)]">
          <span className="flex items-center gap-1 capitalize">
            <CalendarCheck className="h-3.5 w-3.5 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />
            {schedule.relativeDay.label
              ? `${schedule.relativeDay.label}, ${schedule.dateLabel}`
              : schedule.dateLabel}
          </span>
          <span className="flex items-center gap-1 font-medium">
            <Clock className="h-3.5 w-3.5 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />
            {schedule.timeLabel}
          </span>
          <span className="inline-flex items-center gap-1 text-[var(--au-text-secondary)]">
            <Globe className="h-3 w-3 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />
            {schedule.timeZoneLabel}
          </span>
        </div>
        {schedule.doctorTimeLabel && (
          <p className="text-xs text-[var(--au-text-muted)]">
            Médico: {schedule.doctorTimeLabel}
            {schedule.doctorTimeZoneLabel ? ` · ${schedule.doctorTimeZoneLabel}` : ''}
          </p>
        )}
        {suggestion.location && (
          <p className="flex items-center gap-1 text-xs text-[var(--au-text-muted)]">
            <MapPin className="h-3 w-3 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />
            {suggestion.location}
          </p>
        )}
      </div>
      <ButtonAM
        type="button"
        variant="primary"
        size="sm"
        locale={locale}
        onClick={onBook}
        loading={booking}
        disabled={booking}
      >
        Agendar
      </ButtonAM>
    </CardAM>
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
  const [browserTimeZone, setBrowserTimeZone] = useState<string | null>(null)
  useEffect(() => {
    setBrowserTimeZone(getClientBrowserTimeZone())
  }, [])
  const localization = useMemo(
    () =>
      resolvePatientLocalization({
        locale: effectiveLocale,
        careCountry: patient?.careCountry ?? null,
        patientTimeZone: patient?.timezone ?? null,
        browserTimeZone,
      }),
    [effectiveLocale, patient?.careCountry, patient?.timezone, browserTimeZone],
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
  } = useSmartBooking(effectiveLocale)

  useEffect(() => {
    void fetchSuggestions(anamnesisId)
  }, [anamnesisId, fetchSuggestions])

  const urgencyVariant = URGENCY_BADGE_VARIANT[urgency ?? 'medium'] ?? 'primary'

  if (bookedAppointment) {
    return (
      <MotionProvider>
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-gradient-to-br from-[var(--au-sky-subtle,#f0f9ff)] to-[var(--au-bg)] p-6">
          <div className="mx-auto w-full max-w-lg">
            <StateFeedback
              kind="success"
              locale={effectiveLocale}
              title={isPt ? 'Consulta agendada' : 'Cita agendada'}
              description={
                isPt
                  ? 'Sua consulta foi reservada com sucesso. Você receberá um lembrete antes do horário.'
                  : 'Tu consulta fue reservada exitosamente. Recibirás un recordatorio antes de la cita.'
              }
              action={{ label: 'Continuar', onClick: onBooked }}
            />
          </div>
        </div>
      </MotionProvider>
    )
  }

  return (
    <MotionProvider>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-gradient-to-br from-[var(--au-sky-subtle,#f0f9ff)] to-[var(--au-bg)] p-6">
        <div className="mx-auto w-full max-w-lg">
          {loading ? (
            <StateFeedback
              kind="loading"
              locale={effectiveLocale}
              title={isPt ? 'Buscando horários disponíveis' : 'Buscando turnos disponibles'}
              description={
                isPt
                  ? 'Estamos analisando seus sintomas para recomendar o especialista adequado.'
                  : 'Estamos analizando tus síntomas para recomendarte el especialista adecuado.'
              }
            />
          ) : error ? (
            <StateFeedback
              kind="error"
              locale={effectiveLocale}
              description={error}
              action={{
                label: isPt ? 'Continuar sem agendar' : 'Continuar sin agendar',
                onClick: onClose,
              }}
            />
          ) : (
            <div className="space-y-5">
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-xl font-bold text-[var(--au-text-primary)]">
                    {isPt ? 'Recomendação de consulta' : 'Recomendación de turno'}
                  </h2>
                  <p className="mt-1 text-sm text-[var(--au-text-muted)]">
                    {isPt
                      ? 'Com base nos seus sintomas, recomendamos:'
                      : 'Basado en tus síntomas, te recomendamos:'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={isPt ? 'Fechar' : 'Cerrar'}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[var(--au-text-muted)] hover:bg-[var(--au-sky-subtle,#f0f9ff)] hover:text-[var(--au-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <CardAM variant="default" padding="sm" className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--au-sky-tint,#e0f2fe)]">
                  <Stethoscope className="h-5 w-5 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[var(--au-text-primary)]">
                    {specialtyDisplay}
                  </p>
                  <BadgeAM variant={urgencyVariant} size="sm" className="mt-1">
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                    {urgencyLabel}
                  </BadgeAM>
                </div>
              </CardAM>

              {suggestions.length > 0 ? (
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-[var(--au-text-secondary)]">
                    {isPt ? 'Próximos horários disponíveis' : 'Próximos turnos disponibles'}
                  </h3>
                  {suggestions.map((s) => (
                    <SlotCard
                      key={`${s.doctorId}-${s.startTime}`}
                      suggestion={s}
                      locale={effectiveLocale}
                      timeZone={localization.timeZone}
                      patientCurrency={localization.currency}
                      onBook={() => void bookSuggestion(s.doctorId, s.startTime, s.durationMinutes)}
                      booking={booking}
                    />
                  ))}
                </div>
              ) : (
                <StateFeedback
                  kind="empty"
                  locale={effectiveLocale}
                  compact
                  title={isPt ? 'Sem horários nos próximos dias' : 'Sin turnos en los próximos días'}
                  description={
                    isPt
                      ? 'Não há horários disponíveis nos próximos dias para esta especialidade.'
                      : 'No hay turnos disponibles en los próximos días para esta especialidad.'
                  }
                />
              )}

              <ButtonAM type="button" variant="secondary" fullWidth onClick={onClose}>
                {isPt ? 'Agendar mais tarde' : 'Agendar más tarde'}
              </ButtonAM>
            </div>
          )}
        </div>
      </div>
    </MotionProvider>
  )
}
