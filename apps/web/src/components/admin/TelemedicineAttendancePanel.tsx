'use client'

import { useCallback, useEffect, useState } from 'react'
import { fetchApi } from '@/lib/api-client'
import { formatDuration } from '@/lib/date-utils'
import { AdminTimestamp } from './AdminTimestamp'
import type { Locale } from '@/i18n/index'
import type {
  AttendanceClosureReason,
  AttendanceDenominatorSummary,
  AttendanceFinalState,
  AttendanceLiveState,
} from '@/lib/calls/lib/attendance-classifier'
import type { AttendancePolicyConfig } from '@/lib/calls/lib/attendance-policy'

interface AdminAttendanceItemView {
  appointmentId: string
  appointmentRef: string
  startTime: string
  endTime: string | null
  durationMinutes: number | null
  appointmentStatus: string
  appointmentType: string | null
  paymentStatus: string | null
  isPaid: boolean
  isQa: boolean
  liveState: AttendanceLiveState | null
  finalState: AttendanceFinalState | null
  hooks: {
    shouldRealertDoctor: boolean
    shouldAlertAdmin: boolean
    adminAlertReason: 'patient_waiting_over_threshold' | 'paid_medico_ausente' | 'paid_sin_match' | null
    showPatientWaitOptions: boolean
    reviewCandidateForCompensation: boolean
  }
  evidence: {
    firstPatientPresenceAt: string | null
    lastPatientPresenceAt: string | null
    firstDoctorPresenceAt: string | null
    lastDoctorPresenceAt: string | null
    overlapSeconds: number
    patientWaitSeconds: number | null
    closureReason: AttendanceClosureReason | null
    closedAt: string | null
    linkedClinicalActsCount: number
    unattributedPresenceEvents: number
  }
}

interface AdminAttendanceReportView {
  range: {
    from: string
    to: string
    period: string
    timeZone: string
  }
  qaScope: 'real_only' | 'all' | 'qa_only'
  policy: AttendancePolicyConfig
  denominator: AttendanceDenominatorSummary
  alerts: AdminAttendanceItemView[]
  items: AdminAttendanceItemView[]
  generatedAt: string
}

type AttendancePeriod = 'today' | '7d' | '30d'
type QaScope = 'real_only' | 'all' | 'qa_only'

const LIVE_STATE_META: Record<AttendanceLiveState, { label: string; badgeClass: string }> = {
  esperando_medico: {
    label: 'Esperando médico',
    badgeClass: 'bg-sky-100 text-sky-900 border border-sky-300',
  },
  esperando_paciente: {
    label: 'Esperando paciente',
    badgeClass: 'bg-sky-50 text-sky-800 border border-sky-200',
  },
  en_atencion: {
    label: 'En atención',
    badgeClass: 'bg-emerald-100 text-emerald-800 border border-emerald-200',
  },
  sin_presencia: {
    label: 'Sin presencia',
    badgeClass: 'bg-slate-100 text-slate-700 border border-slate-200',
  },
}

const FINAL_STATE_META: Record<AttendanceFinalState, { label: string; badgeClass: string }> = {
  atendida: {
    label: 'Atendida',
    badgeClass: 'bg-emerald-100 text-emerald-800 border border-emerald-200',
  },
  medico_ausente: {
    label: 'Médico ausente',
    badgeClass: 'bg-rose-100 text-rose-800 border border-rose-200',
  },
  paciente_ausente: {
    label: 'Paciente ausente',
    badgeClass: 'bg-amber-100 text-amber-900 border border-amber-200',
  },
  ambos_ausentes: {
    label: 'Ambos ausentes',
    badgeClass: 'bg-slate-100 text-slate-700 border border-slate-200',
  },
  sin_match: {
    label: 'Sin match',
    badgeClass: 'bg-rose-50 text-rose-800 border border-rose-200',
  },
  ambigua: {
    label: 'Ambigua',
    badgeClass: 'bg-amber-50 text-amber-800 border border-amber-200',
  },
}

const CLOSURE_REASON_LABELS: Record<AttendanceClosureReason, string> = {
  overlap_threshold_met: 'Solape verificado >= umbral',
  clinical_act_linked: 'Acto clínico vinculado',
  patient_wait_timeout_doctor_absent: 'Espera máxima alcanzada sin médico',
  doctor_wait_timeout_patient_absent: 'Ventana cerrada sin paciente',
  window_closed_no_presence: 'Ventana cerrada sin presencia',
  both_entered_without_overlap: 'Ambos entraron sin solape',
  partial_overlap_below_threshold: 'Solape parcial inferior al mínimo',
  unattributed_presence_events: 'Eventos sin rol atribuible',
  unattributed_session_activity: 'Actividad de sesión sin rol verificable',
  completed_without_sufficient_evidence: 'Completed sin evidencia suficiente',
  no_show_without_presence_evidence: 'No-show sin evidencia de presencia',
  invalid_schedule: 'Horario inválido',
  appointment_cancelled: 'Turno cancelado',
}

function formatWaitMinutes(seconds: number | null): string {
  if (seconds === null) return '—'
  if (seconds < 60) return `${seconds}s`
  return formatDuration(seconds)
}

export function TelemedicineAttendancePanel({ initialLocale = 'es' }: { initialLocale?: Locale }) {
  const [period, setPeriod] = useState<AttendancePeriod>('today')
  const [qaScope, setQaScope] = useState<QaScope>('real_only')
  const [report, setReport] = useState<AdminAttendanceReportView | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadAttendance = useCallback(async () => {
    try {
      const data = await fetchApi<AdminAttendanceReportView>(
        `/api/admin/attendance?period=${encodeURIComponent(period)}&qaScope=${encodeURIComponent(qaScope)}`,
      )
      setReport(data)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar el estado de atención')
    } finally {
      setLoading(false)
    }
  }, [period, qaScope])

  useEffect(() => {
    setLoading(true)
    void loadAttendance()
    const interval = setInterval(() => void loadAttendance(), 30_000)
    return () => clearInterval(interval)
  }, [loadAttendance])

  const denominator = report?.denominator
  const alerts = report?.alerts ?? []
  const items = report?.items ?? []

  return (
    <section className="rounded-xl border border-sky-200 bg-white shadow-sm overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-sky-100 bg-sky-50/60 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-950">
            Estado de atención en vivo y final (turnos)
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            Denominador operativo sobre turnos pagados excluyendo cuentas QA.
            {report ? ` Umbrales: solape >= ${report.policy.minOverlapSeconds}s, espera máx. ${report.policy.patientMaxWaitMinutes} min.` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-sky-200 bg-white p-0.5 text-xs">
            {(
              [
                ['today', 'Hoy'],
                ['7d', '7 días'],
                ['30d', '30 días'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setPeriod(key)}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                  period === key
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-700 hover:bg-sky-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <select
            aria-label="Filtro de cuentas QA"
            value={qaScope}
            onChange={(event) => setQaScope(event.target.value as QaScope)}
            className="rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
          >
            <option value="real_only">Reales (sin QA)</option>
            <option value="all">Todos (incl. QA)</option>
            <option value="qa_only">Solo QA</option>
          </select>
        </div>
      </div>

      <div className="space-y-4 p-4">
        {loading && !report && (
          <div className="flex items-center justify-center py-8">
            <div className="h-6 w-6 animate-spin rounded-full border-b-2 border-sky-600" />
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
            <p className="font-medium">No se pudo cargar el monitor de atención</p>
            <p className="mt-0.5">{error}</p>
            <button
              type="button"
              onClick={() => void loadAttendance()}
              className="mt-2 font-semibold underline"
            >
              Reintentar
            </button>
          </div>
        )}

        {denominator && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
            <MetricPill label="Pagados (op.)" value={denominator.paidTotal} tone="sky" />
            <MetricPill label="Atendidas" value={denominator.atendida} tone="emerald" />
            <MetricPill label="Médico ausente" value={denominator.medico_ausente} tone="rose" />
            <MetricPill label="Paciente ausente" value={denominator.paciente_ausente} tone="amber" />
            <MetricPill label="Ambos ausentes" value={denominator.ambos_ausentes} tone="slate" />
            <MetricPill label="Sin match" value={denominator.sin_match} tone="rose" />
            <MetricPill label="Ambiguas" value={denominator.ambigua} tone="amber" />
            <MetricPill label="En vivo" value={denominator.liveTotal} tone="sky" />
          </div>
        )}

        {(denominator?.qaExcluded ?? 0) > 0 && (
          <p className="text-xs text-slate-500">
            {denominator?.qaExcluded} turno(s) de cuentas QA/prueba excluidos del denominador operativo.
          </p>
        )}

        {/* Visible admin alert banner for paid medico_ausente / sin_match or live wait >= T+10 */}
        {alerts.length > 0 && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-950"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold">
                Alerta operativa ({alerts.length}): turnos pagados con médico ausente, sin match o espera prolongada
              </p>
              <span className="rounded-full bg-rose-100 px-2 py-0.5 font-medium text-rose-800">
                Solo monitoreo interno · sin envío externo
              </span>
            </div>
            <ul className="mt-2 space-y-1.5">
              {alerts.slice(0, 10).map((alert) => {
                const stateLabel = alert.finalState
                  ? FINAL_STATE_META[alert.finalState].label
                  : alert.liveState
                    ? LIVE_STATE_META[alert.liveState].label
                    : 'En revisión'
                return (
                  <li
                    key={alert.appointmentId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-rose-200/70 bg-white px-2.5 py-1.5"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-slate-900">
                        {alert.appointmentRef}
                      </span>
                      <span className="rounded-full bg-rose-100 px-2 py-0.5 font-semibold text-rose-800">
                        {stateLabel}
                      </span>
                      {alert.isPaid && (
                        <span className="rounded-full bg-sky-100 px-2 py-0.5 font-medium text-sky-900">
                          Pagado
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-slate-600">
                      <span>Espera: {formatWaitMinutes(alert.evidence.patientWaitSeconds)}</span>
                      <span>
                        Inicio: <AdminTimestamp value={alert.startTime} initialLocale={initialLocale} />
                      </span>
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        {/* Attendance rows table */}
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="min-w-full divide-y divide-slate-200 text-xs">
            <thead className="bg-sky-50/70 text-left text-slate-600">
              <tr>
                <th className="px-3 py-2 font-semibold uppercase">Turno</th>
                <th className="px-3 py-2 font-semibold uppercase">Horario</th>
                <th className="px-3 py-2 font-semibold uppercase">Pago</th>
                <th className="px-3 py-2 font-semibold uppercase">Atención</th>
                <th className="px-3 py-2 font-semibold uppercase">Espera pac.</th>
                <th className="px-3 py-2 font-semibold uppercase">Solape</th>
                <th className="px-3 py-2 font-semibold uppercase">Cierre / Evidencia</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {items.map((item) => {
                const badge = item.finalState
                  ? FINAL_STATE_META[item.finalState]
                  : item.liveState
                    ? LIVE_STATE_META[item.liveState]
                    : { label: item.appointmentStatus, badgeClass: 'bg-slate-100 text-slate-600' }

                return (
                  <tr key={item.appointmentId} className="hover:bg-sky-50/40">
                    <td className="px-3 py-2 font-mono text-slate-800">
                      <span>{item.appointmentRef}</span>
                      {item.isQa && (
                        <span className="ml-1.5 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-sans font-semibold text-slate-700">
                          QA
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-slate-700 whitespace-nowrap">
                      <AdminTimestamp value={item.startTime} initialLocale={initialLocale} />
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {item.isPaid ? (
                        <span className="rounded-full bg-sky-100 px-2 py-0.5 font-medium text-sky-900">
                          Pagado
                        </span>
                      ) : (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">
                          {item.paymentStatus ?? 'Sin pago'}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <span className={`inline-flex items-center rounded-full px-2 py-0.5 font-medium ${badge.badgeClass}`}>
                        {badge.label}
                      </span>
                      {item.hooks.shouldRealertDoctor && (
                        <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                          Re-aviso T+5
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 font-mono text-slate-800 whitespace-nowrap">
                      {formatWaitMinutes(item.evidence.patientWaitSeconds)}
                    </td>
                    <td className="px-3 py-2 font-mono text-slate-800 whitespace-nowrap">
                      {item.evidence.overlapSeconds > 0 ? formatDuration(item.evidence.overlapSeconds) : '0s'}
                    </td>
                    <td className="px-3 py-2 text-slate-600">
                      <div>
                        {item.evidence.closureReason
                          ? CLOSURE_REASON_LABELS[item.evidence.closureReason]
                          : item.liveState
                            ? 'En curso'
                            : '—'}
                      </div>
                      {item.evidence.closedAt && (
                        <div className="text-[11px] text-slate-500">
                          Cierre: <AdminTimestamp value={item.evidence.closedAt} initialLocale={initialLocale} />
                        </div>
                      )}
                      {item.evidence.linkedClinicalActsCount > 0 && (
                        <div className="text-[11px] text-emerald-700">
                          {item.evidence.linkedClinicalActsCount} acto(s) clínico(s)
                        </div>
                      )}
                    </td>
                  </tr>
                )
              })}
              {!loading && items.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-6 text-center text-slate-500">
                    Sin turnos en el período seleccionado.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  )
}

function MetricPill({
  label,
  value,
  tone,
}: {
  label: string
  value: number
  tone: 'sky' | 'emerald' | 'rose' | 'amber' | 'slate'
}) {
  const styles: Record<typeof tone, string> = {
    sky: 'border-sky-200 bg-sky-50 text-sky-950',
    emerald: 'border-emerald-200 bg-emerald-50 text-emerald-950',
    rose: 'border-rose-200 bg-rose-50 text-rose-950',
    amber: 'border-amber-200 bg-amber-50 text-amber-950',
    slate: 'border-slate-200 bg-slate-50 text-slate-900',
  }
  return (
    <div className={`rounded-lg border px-3 py-2 ${styles[tone]}`}>
      <p className="text-[11px] font-medium opacity-80">{label}</p>
      <p className="mt-0.5 text-lg font-bold font-mono">{value}</p>
    </div>
  )
}
