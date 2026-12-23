'use client'

import { AlertCircle, CheckCircle2, Clock, Loader2 } from 'lucide-react'
import {
  buildQueueStatusPresentation,
  type PharmacyQueueStatus,
} from '@/lib/pharmacy/queue-status'

interface PharmacyQueueStatusCardProps {
  queueStatus: PharmacyQueueStatus | null
  requestStatus: string | null
  careCountry: 'AR' | 'BR' | '' | null
  onDutyDoctorCount: number | null
  isLoaded: boolean
  hasError: boolean
  isPortuguese: boolean
  elapsedSeconds?: number
  elapsedLabel?: string
  showElapsed?: boolean
}

export function PharmacyQueueStatusCard({
  queueStatus,
  requestStatus,
  careCountry,
  onDutyDoctorCount,
  isLoaded,
  hasError,
  isPortuguese,
  elapsedSeconds = 0,
  elapsedLabel,
  showElapsed = true,
}: PharmacyQueueStatusCardProps) {
  const presentation = buildQueueStatusPresentation({
    queueStatus,
    requestStatus,
    careCountry,
    onDutyDoctorCount,
    isLoaded,
    hasError,
    isPortuguese,
  })

  const formattedElapsed = `${String(Math.floor(elapsedSeconds / 60)).padStart(2, '0')}:${String(elapsedSeconds % 60).padStart(2, '0')}`
  const isErrorState = presentation.stateKind === 'error'
  const isAssignedState = presentation.stateKind === 'assigned'
  const isExpiredState = presentation.stateKind === 'expired'

  const bannerClasses = isErrorState
    ? 'border-rose-200 bg-rose-50 text-rose-800'
    : isExpiredState
      ? 'border-slate-200 bg-slate-50 text-slate-800'
      : 'border-sky-200 bg-sky-50 text-sky-900'

  const renderBannerIcon = () => {
    if (isErrorState) {
      return <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
    }
    if (isAssignedState) {
      return <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0284C7]" aria-hidden="true" />
    }
    if (isExpiredState) {
      return <Clock className="mt-0.5 h-4 w-4 shrink-0 text-slate-600" aria-hidden="true" />
    }
    return <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-[#0EA5E9]" aria-hidden="true" />
  }

  return (
    <section
      data-testid="pharmacy-queue-status"
      data-queue-state={presentation.stateKind}
      className="mb-4 w-full space-y-2.5 text-left"
      aria-label={isPortuguese ? 'Status real da fila' : 'Estado real de la fila'}
    >
      <div
        role="status"
        aria-live="polite"
        className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 ${bannerClasses}`}
      >
        {renderBannerIcon()}
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold leading-snug">{presentation.statusLabel}</p>
          <p className="mt-0.5 text-[11px] leading-relaxed opacity-90">{presentation.statusDetail}</p>
        </div>
      </div>

      {!isExpiredState && (
        <div className="grid grid-cols-2 gap-2.5 text-center">
          <div className="rounded-xl border border-sky-100 bg-white px-3 py-3 shadow-sm">
            <span className="block text-[11px] font-medium text-slate-500">
              {presentation.positionHeading}
            </span>
            <strong
              data-testid="pharmacy-queue-position"
              className={
                presentation.positionMode === 'confirmed'
                  ? 'mt-1 block text-lg font-bold tabular-nums text-[#0284C7]'
                  : presentation.positionMode === 'unavailable'
                    ? 'mt-1 block text-sm font-semibold text-rose-700'
                    : 'mt-1 block text-sm font-semibold text-slate-700'
              }
            >
              {presentation.positionLabel}
            </strong>
            <span
              data-testid="pharmacy-queue-position-basis"
              className="mt-1 block text-[11px] leading-tight text-slate-500"
            >
              {presentation.positionBasisLabel}
            </span>
          </div>

          <div className="rounded-xl border border-sky-100 bg-white px-3 py-3 shadow-sm">
            <span className="flex items-center justify-center gap-1 text-[11px] font-medium text-slate-500">
              <Clock className="h-3 w-3 text-[#0EA5E9]" aria-hidden="true" />
              {presentation.estimateHeading}
            </span>
            <strong
              data-testid="pharmacy-queue-estimate"
              className={
                presentation.estimateMode === 'confirmed'
                  ? 'mt-1 block text-lg font-bold tabular-nums text-slate-900'
                  : presentation.estimateMode === 'unavailable'
                    ? 'mt-1 block text-sm font-semibold text-rose-700'
                    : 'mt-1 block text-sm font-semibold text-slate-700'
              }
            >
              {presentation.estimateLabel}
            </strong>
            <span
              data-testid="pharmacy-queue-estimate-basis"
              className="mt-1 block text-[11px] leading-tight text-slate-500"
            >
              {presentation.estimateBasisLabel}
            </span>
          </div>
        </div>
      )}

      {(showElapsed || presentation.doctorsSummaryLabel) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
          {showElapsed && (
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
              <Clock className="h-3.5 w-3.5 text-[#0EA5E9]" aria-hidden="true" />
              <span>{elapsedLabel ?? (isPortuguese ? 'Tempo' : 'Tiempo')}:</span>
              <strong className="tabular-nums text-slate-900">{formattedElapsed}</strong>
            </span>
          )}
          {presentation.doctorsSummaryLabel && (
            <span data-testid="pharmacy-queue-doctors-summary" className="text-sky-800 font-medium">
              {presentation.doctorsSummaryLabel}
            </span>
          )}
        </div>
      )}
    </section>
  )
}
