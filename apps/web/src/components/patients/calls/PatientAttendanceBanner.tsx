'use client'

import { useCallback, useEffect, useState } from 'react'
import { Clock, LogOut } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import type {
  AttendanceFinalState,
  AttendanceLiveState,
} from '@/lib/calls/lib/attendance-classifier'
import type { Locale } from '@/i18n/index'

interface PatientAttendanceApiResponse {
  appointmentId: string
  liveState: AttendanceLiveState | null
  finalState: AttendanceFinalState | null
  hooks: {
    showPatientWaitOptions: boolean
  }
  evidence: {
    patientWaitSeconds: number | null
    thresholdsUsed: {
      patientAdminAlertMinutes: number
      patientMaxWaitMinutes: number
    }
  }
}

export interface PatientAttendanceBannerProps {
  appointmentId: string | null | undefined
  locale?: Locale
  onLeave: () => void
}

const POLL_INTERVAL_MS = 15_000

export function PatientAttendanceBanner({
  appointmentId,
  locale = 'es',
  onLeave,
}: PatientAttendanceBannerProps) {
  const [attendance, setAttendance] = useState<PatientAttendanceApiResponse | null>(null)
  const [choseKeepWaiting, setChoseKeepWaiting] = useState(false)

  const fetchAttendance = useCallback(async () => {
    if (!appointmentId) return
    try {
      const data = await fetchApi<PatientAttendanceApiResponse>(
        `/api/calls/attendance?appointmentId=${encodeURIComponent(appointmentId)}`,
      )
      setAttendance(data)
    } catch {
      // Non-blocking: attendance observation must never interrupt or block the call.
    }
  }, [appointmentId])

  useEffect(() => {
    if (!appointmentId) return
    void fetchAttendance()
    const timer = window.setInterval(() => void fetchAttendance(), POLL_INTERVAL_MS)
    return () => window.clearInterval(timer)
  }, [appointmentId, fetchAttendance])

  if (!appointmentId || !attendance) return null

  const { liveState, finalState, hooks, evidence } = attendance
  const isPt = locale === 'pt'

  // Once both parties are actively in consultation or attended, stay out of the way.
  if (liveState === 'en_atencion' || finalState === 'atendida') {
    return null
  }

  const isWaitRelevant =
    liveState === 'esperando_medico' ||
    liveState === 'sin_presencia' ||
    finalState === 'medico_ausente' ||
    finalState === 'sin_match'

  if (!isWaitRelevant) {
    return null
  }

  const waitMinutes =
    evidence.patientWaitSeconds !== null ? Math.floor(evidence.patientWaitSeconds / 60) : 0
  const maxWaitMinutes = evidence.thresholdsUsed?.patientMaxWaitMinutes ?? 15
  const isTimeoutClosed = finalState === 'medico_ausente' || finalState === 'sin_match'
  const showExpandedOptions = (hooks.showPatientWaitOptions || isTimeoutClosed) && !choseKeepWaiting

  const statusHeading = isTimeoutClosed
    ? isPt
      ? `Tempo máximo de espera atingido (${maxWaitMinutes} min)`
      : `Tiempo máximo de espera cumplido (${maxWaitMinutes} min)`
    : isPt
      ? `Aguardando o profissional · ${waitMinutes} min`
      : `Esperando al profesional · ${waitMinutes} min`

  const optionsMessage = isTimeoutClosed
    ? isPt
      ? 'O atendimento não iniciou dentro da janela prevista e o estado ficou registrado. Você pode continuar aguardando ou sair da sala.'
      : 'La consulta no comenzó dentro de la ventana prevista y el estado quedó registrado. Podés seguir esperando o salir de la sala.'
    : isPt
      ? `Você está aguardando há ${waitMinutes} min. Pode continuar aguardando na sala ou sair quando preferir.`
      : `Llevás ${waitMinutes} min esperando al profesional. Podés seguir esperando en sala o salir cuando quieras.`

  return (
    <div
      className="pointer-events-none fixed inset-x-0 top-3 z-40 flex justify-center px-3"
      role="status"
      aria-live="polite"
    >
      <div className="pointer-events-auto w-full max-w-md rounded-2xl border border-sky-200 bg-white/95 px-4 py-3 text-slate-900 shadow-lg backdrop-blur-md">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-sky-900">
            <Clock className="h-4 w-4 shrink-0 text-sky-600" aria-hidden="true" />
            <span>{statusHeading}</span>
          </div>
          {choseKeepWaiting && (hooks.showPatientWaitOptions || isTimeoutClosed) && (
            <button
              type="button"
              onClick={onLeave}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
            >
              <LogOut className="h-3 w-3" aria-hidden="true" />
              {isPt ? 'Sair' : 'Salir'}
            </button>
          )}
        </div>

        {showExpandedOptions && (
          <div className="mt-2 space-y-2.5 border-t border-sky-100 pt-2">
            <p className="text-xs leading-relaxed text-slate-700">{optionsMessage}</p>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setChoseKeepWaiting(true)}
                className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-100"
              >
                {isPt ? 'Continuar aguardando' : 'Seguir esperando'}
              </button>
              <button
                type="button"
                onClick={onLeave}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                {isPt ? 'Sair da sala' : 'Salir de la sala'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
