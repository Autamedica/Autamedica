'use client'

import { useState, useEffect } from 'react'
import {
  Activity,
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Edit3,
  FileText,
  Globe,
  Loader2,
  Send,
  Trash2,
  User,
  UserPlus,
  Video,
  X,
  XCircle,
} from 'lucide-react'
import type { AppointmentStatus } from '@autamedica/types'
import type { DoctorAppointmentRecord } from '@/lib/doctors/types/appointments'
import type { Locale } from '@/i18n/index'
import { getCallWindowStatus } from '@/lib/calls/lib/call-error-messages'
import { StartCallButton } from '../calls/StartCallButton'
import { fetchApi } from '@/lib/api-client'
import {
  formatDoctorAppointmentSchedule,
  formatDoctorHumanError,
  formatDoctorMoney,
  getAppointmentStatusMeta,
  getEffectiveAppointmentStatus,
  type AppointmentStatusMeta,
} from '@/lib/doctors/services/doctor-coherence'

interface AppointmentDetailsPanelProps {
  appointment: DoctorAppointmentRecord
  patientName: string
  doctorId: string
  doctorTimeZone: string
  locale: Locale
  onEdit: () => void
  onStatusChange: (status: AppointmentStatus) => Promise<void>
}

function renderStatusIcon(iconName: AppointmentStatusMeta['iconName']) {
  switch (iconName) {
    case 'credit-card':
      return <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
    case 'check-circle':
      return <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
    case 'video':
      return <Activity className="h-3.5 w-3.5" aria-hidden="true" />
    case 'check':
      return <Check className="h-3.5 w-3.5" aria-hidden="true" />
    case 'x-circle':
      return <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
    case 'alert-circle':
      return <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
    case 'clock':
      return <Clock className="h-3.5 w-3.5" aria-hidden="true" />
    case 'calendar':
    default:
      return <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
  }
}

export function AppointmentDetailsPanel({
  appointment,
  patientName,
  doctorTimeZone,
  locale,
  onEdit,
  onStatusChange,
}: AppointmentDetailsPanelProps) {
  const isPt = locale === 'pt'
  const [showShareModal, setShowShareModal] = useState(false)
  const [transitioning, setTransitioning] = useState<AppointmentStatus | null>(null)
  const [actionError, setActionError] = useState<{ message: string; correlationId: string } | null>(null)

  const rawStatus = appointment.status ?? 'scheduled'
  const effectiveStatus = getEffectiveAppointmentStatus({
    status: rawStatus as Parameters<typeof getEffectiveAppointmentStatus>[0]['status'],
    start_time: appointment.start_time,
    end_time: appointment.end_time ?? null,
    duration_minutes: appointment.duration_minutes ?? 30,
  })
  const statusMeta = getAppointmentStatusMeta(effectiveStatus, locale)

  const schedule = formatDoctorAppointmentSchedule(appointment.start_time, {
    locale,
    doctorTimeZone,
    endIso: appointment.end_time,
    patientTimeZone: appointment.patient_timezone,
    weekday: 'long',
    month: 'long',
  })

  const windowStatus = getCallWindowStatus(appointment)
  const isTelemedicine = appointment.type === 'telemedicine'
  const isGuest = !appointment.patient_id && appointment.notes?.includes('[INVITADO:')
  const isPaymentPending = rawStatus === 'payment_pending'
  const isTerminal = rawStatus === 'completed' || rawStatus === 'cancelled'
  const canConfirm = rawStatus === 'scheduled'
  const canStart = rawStatus === 'scheduled' || rawStatus === 'confirmed' || rawStatus === 'no_show'
  const canComplete = rawStatus === 'in_progress'
  const canMarkNoShow = rawStatus === 'scheduled' || rawStatus === 'confirmed'
  const canCancel = rawStatus === 'payment_pending' || rawStatus === 'scheduled' || rawStatus === 'confirmed' || rawStatus === 'no_show'

  const handleTransition = async (nextStatus: AppointmentStatus) => {
    setTransitioning(nextStatus)
    setActionError(null)
    try {
      await onStatusChange(nextStatus)
    } catch (err) {
      setActionError(formatDoctorHumanError(err, locale))
    } finally {
      setTransitioning(null)
    }
  }

  return (
    <div className="relative flex h-full flex-col bg-white">
      {/* Header */}
      <header className="border-b border-sky-100 bg-[#F8FBFF] px-5 py-6 2xl:px-7">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold ${statusMeta.badgeClass}`}
              >
                {renderStatusIcon(statusMeta.iconName)}
                {statusMeta.label}
              </span>
              {isGuest && (
                <span className="rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-[11px] font-bold text-[#050505]">
                  {isPt ? 'Convidado externo' : 'Invitado externo'}
                </span>
              )}
              {appointment.patient_care_country && (
                <span className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
                  {appointment.patient_care_country}
                </span>
              )}
            </div>
            <h2 className="mt-4 truncate text-2xl font-bold tracking-tight text-[#050505] capitalize 2xl:text-3xl">
              {patientName}
            </h2>
            <div className="mt-2 space-y-1.5 text-slate-600">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-semibold text-[#050505]">
                <span className="inline-flex items-center gap-1.5 capitalize">
                  <Calendar className="h-4 w-4 text-[#0EA5E9]" />
                  {schedule.dateLabel}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-[#0EA5E9]" />
                  {schedule.timeLabel}
                  {schedule.endTimeLabel ? ` – ${schedule.endTimeLabel}` : ''} ({appointment.duration_minutes} min)
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 border border-sky-200 font-medium text-[#050505]">
                  <Globe className="h-3 w-3 text-[#0EA5E9]" />
                  {isPt ? 'Seu fuso:' : 'Tu huso:'} {schedule.timeZoneLabel}
                </span>
                {schedule.patientTimeLabel && schedule.patientTimeZoneLabel && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-2 py-0.5 border border-sky-200 font-medium text-[#050505]">
                    {isPt ? 'Paciente:' : 'Paciente:'} {schedule.patientTimeLabel} ({schedule.patientTimeZoneLabel})
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 gap-2">
            {!isTerminal && (
              <button
                type="button"
                onClick={onEdit}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-sky-200 bg-white text-[#050505] shadow-sm transition hover:border-[#0EA5E9] hover:bg-sky-50"
                title={isPt ? 'Reagendar / editar' : 'Editar cita'}
              >
                <Edit3 className="h-4 w-4" />
              </button>
            )}
            {canCancel && (
              <button
                type="button"
                disabled={transitioning !== null}
                onClick={() => void handleTransition('cancelled')}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-red-200 bg-white text-[#E5002B] shadow-sm transition hover:bg-red-50 disabled:opacity-50"
                title={isPt ? 'Cancelar consulta' : 'Cancelar cita'}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Content */}
      <div className="flex-1 space-y-6 overflow-y-auto p-5 2xl:p-7">
        {isPaymentPending && (
          <div className="flex items-start gap-3 rounded-2xl border border-sky-200 bg-sky-50 p-4">
            <CreditCard className="mt-0.5 h-5 w-5 shrink-0 text-[#0EA5E9]" />
            <div className="text-xs leading-relaxed text-[#050505]">
              <p className="font-bold">
                {isPt ? 'Horário reservado aguardando pagamento do paciente' : 'Horario reservado aguardando pago del paciente'}
              </p>
              <p className="mt-1 text-slate-700">
                {isPt
                  ? 'A consulta será confirmada automaticamente assim que o pagamento for aprovado. Você não precisa confirmar manualmente.'
                  : 'El turno se confirmará automáticamente cuando se acredite el pago. No hace falta confirmarlo manualmente.'}
              </p>
            </div>
          </div>
        )}

        {actionError && (
          <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-[#B91C1C]">
            <p className="font-bold">{actionError.message}</p>
            <p className="mt-1 opacity-80">Ref: {actionError.correlationId}</p>
          </div>
        )}

        <div className="grid gap-6">
          <section>
            <h3 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500">
              {isPt ? 'Detalhes da consulta' : 'Detalles de la consulta'}
            </h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-sky-100 bg-[#F8FBFF]/60 p-4">
                <div className="flex items-center gap-3">
                  <div className="rounded-xl bg-sky-100 p-2 text-[#0EA5E9]">
                    <User className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase text-slate-500">
                      {isPt ? 'Modalidade' : 'Modalidad'}
                    </p>
                    <p className="text-sm font-bold text-[#050505]">
                      {appointment.type === 'telemedicine'
                        ? isPt ? 'Teleconsulta' : 'Videoconsulta'
                        : isPt ? 'Presencial' : 'Presencial'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-sky-100 bg-[#F8FBFF]/60 p-4">
                <div className="flex items-center gap-3">
                  <div className="rounded-xl bg-sky-100 p-2 text-[#0EA5E9]">
                    <MapPinIcon className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase text-slate-500">
                      {isPt ? 'Local' : 'Ubicación'}
                    </p>
                    <p className="text-sm font-bold text-[#050505]">
                      {appointment.location ||
                        (appointment.type === 'telemedicine'
                          ? isPt ? 'Consultório Virtual' : 'Consultorio Virtual'
                          : isPt ? 'Não informado' : 'No especificada')}
                    </p>
                  </div>
                </div>
              </div>

              {appointment.payment_amount != null && appointment.payment_currency && (
                <div className="rounded-2xl border border-sky-100 bg-[#F8FBFF]/60 p-4 sm:col-span-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="rounded-xl bg-[#F0FDF4] p-2 text-[#00A846]">
                        <CreditCard className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="text-[10px] font-bold uppercase text-slate-500">
                          {isPt ? 'Pagamento da consulta' : 'Pago de la consulta'}
                        </p>
                        <p className="text-sm font-bold text-[#050505]">
                          {formatDoctorMoney(appointment.payment_amount, appointment.payment_currency, locale)}
                        </p>
                      </div>
                    </div>
                    <span className="rounded-full border border-sky-200 bg-white px-2.5 py-1 text-[11px] font-bold text-[#050505]">
                      {appointment.payment_status === 'approved'
                        ? isPt ? 'Aprovado' : 'Aprobado'
                        : appointment.payment_status === 'refunded'
                          ? isPt ? 'Estornado' : 'Reintegrado'
                          : appointment.payment_status === 'pending'
                            ? isPt ? 'Pendente' : 'Pendiente'
                            : appointment.payment_status ?? '—'}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </section>

          <section>
            <h3 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500">
              {isPt ? 'Notas clínicas' : 'Notas clínicas'}
            </h3>
            <div className="mt-3 rounded-2xl border border-slate-200 bg-[#F8FBFF] p-4">
              <div className="flex items-start gap-3">
                <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[#0EA5E9]" />
                <p className="text-sm leading-relaxed text-slate-700">
                  {appointment.notes?.replace(/\[INVITADO:[^\]]+\]/, '').trim() ||
                    (isPt ? 'Sem observações para esta consulta.' : 'Sin observaciones para este turno.')}
                </p>
              </div>
            </div>
          </section>

          {isTelemedicine && !isPaymentPending && !isTerminal && (
            <section className="rounded-2xl border border-sky-200 bg-sky-50/70 p-5">
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-white p-2 text-[#0EA5E9] shadow-sm">
                  <Video className="h-5 w-5" />
                </div>
                <h3 className="text-sm font-bold text-[#050505]">
                  {isPt ? 'Telemedicina' : 'Telemedicina'}
                </h3>
              </div>

              <div className="mt-4 space-y-4">
                <div
                  className={`rounded-xl border p-3.5 ${
                    windowStatus.isOpen
                      ? 'border-[#BBF7D0] bg-[#F0FDF4]'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <p className="text-[10px] font-bold uppercase text-slate-500">
                    {isPt ? 'Janela de conexão' : 'Ventana de conexión'}
                  </p>
                  <p
                    className={`mt-1 text-sm font-bold ${
                      windowStatus.isOpen ? 'text-[#15803D]' : 'text-slate-700'
                    }`}
                  >
                    {windowStatus.message}
                  </p>
                </div>

                <StartCallButton
                  doctorId={appointment.doctor_id}
                  patientId={appointment.patient_id ?? ''}
                  appointmentId={appointment.id}
                  patientName={patientName}
                  disabled={!windowStatus.isOpen}
                />

                {isGuest && (
                  <div className="rounded-2xl border border-sky-200 bg-white p-4 shadow-sm">
                    <div className="mb-2 flex items-center gap-2">
                      <UserPlus className="h-3.5 w-3.5 text-[#0EA5E9]" />
                      <p className="text-xs font-bold uppercase tracking-wider text-[#050505]">
                        {isPt ? 'Acesso para convidado' : 'Acceso para Invitado'}
                      </p>
                    </div>
                    <p className="mb-3 text-xs leading-relaxed text-slate-600">
                      {isPt
                        ? 'O paciente não tem conta. Compartilhe o link seguro para entrar pelo navegador.'
                        : 'El paciente no tiene cuenta. Compartí el enlace seguro para que pueda unirse desde su navegador.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowShareModal(true)}
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-sky-300 bg-sky-50 py-2.5 text-xs font-bold text-[#050505] transition-colors hover:bg-sky-100"
                    >
                      <Send className="h-3.5 w-3.5 text-[#0EA5E9]" />
                      {isPt ? 'Compartilhar link seguro' : 'Compartir link seguro'}
                    </button>
                  </div>
                )}
              </div>
            </section>
          )}

          {!isTerminal && (
            <section>
              <h3 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500">
                {isPt ? 'Ações de status' : 'Acciones rápidas'}
              </h3>
              <div className="mt-3 grid grid-cols-2 gap-2.5">
                {canConfirm && (
                  <button
                    type="button"
                    disabled={transitioning !== null}
                    onClick={() => void handleTransition('confirmed')}
                    className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#0EA5E9] px-3 py-2.5 text-xs font-bold text-[#050505] shadow-sm transition hover:bg-[#0284C7] disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {transitioning === 'confirmed'
                      ? isPt ? 'Confirmando...' : 'Confirmando...'
                      : isPt ? 'Confirmar' : 'Confirmar'}
                  </button>
                )}
                {canStart && (
                  <button
                    type="button"
                    disabled={transitioning !== null}
                    onClick={() => void handleTransition('in_progress')}
                    className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-sky-300 bg-sky-50 px-3 py-2.5 text-xs font-bold text-[#050505] transition hover:bg-sky-100 disabled:opacity-50"
                  >
                    <Activity className="h-4 w-4 text-[#0EA5E9]" />
                    {isPt ? 'Iniciar atendimento' : 'Iniciar turno'}
                  </button>
                )}
                {canComplete && (
                  <button
                    type="button"
                    disabled={transitioning !== null}
                    onClick={() => void handleTransition('completed')}
                    className="col-span-2 flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#0EA5E9] px-3 py-2.5 text-xs font-bold text-[#050505] shadow-sm transition hover:bg-[#0284C7] disabled:opacity-50"
                  >
                    <Check className="h-4 w-4" />
                    {isPt ? 'Marcar como concluída' : 'Marcar como finalizada'}
                  </button>
                )}
                {canMarkNoShow && (
                  <button
                    type="button"
                    disabled={transitioning !== null}
                    onClick={() => void handleTransition('no_show')}
                    className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                  >
                    <AlertCircle className="h-4 w-4" />
                    {isPt ? 'Registrar falta' : 'Marcar ausencia'}
                  </button>
                )}
                {canCancel && (
                  <button
                    type="button"
                    disabled={transitioning !== null}
                    onClick={() => void handleTransition('cancelled')}
                    className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-3 py-2.5 text-xs font-bold text-[#B91C1C] transition hover:bg-red-50 disabled:opacity-50"
                  >
                    <XCircle className="h-4 w-4" />
                    {isPt ? 'Cancelar consulta' : 'Cancelar cita'}
                  </button>
                )}
              </div>
            </section>
          )}
        </div>
      </div>

      {showShareModal && (
        <ShareGuestLinkModal
          appointmentId={appointment.id}
          patientName={patientName}
          locale={locale}
          onClose={() => setShowShareModal(false)}
        />
      )}
    </div>
  )
}

function ShareGuestLinkModal({
  appointmentId,
  patientName,
  locale,
  onClose,
}: {
  appointmentId: string
  patientName: string
  locale: Locale
  onClose: () => void
}) {
  const isPt = locale === 'pt'
  const [loading, setLoading] = useState(true)
  const [link, setLink] = useState('')
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetchApi<{ guestLink: string }>(`/api/doctors/appointments/${appointmentId}/guest-link`, {
      method: 'POST',
    })
      .then((res) => {
        setLink(res.guestLink)
        setLoading(false)
      })
      .catch(() => {
        setError(
          isPt
            ? 'Não foi possível gerar o link de convidado. Tente novamente.'
            : 'No pudimos generar el enlace de invitado. Intentá de nuevo.',
        )
        setLoading(false)
      })
  }, [appointmentId, isPt])

  const copyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Ignore clipboard failures
    }
  }

  const shareWhatsApp = () => {
    const message = isPt
      ? `Olá ${patientName}, segue o link seguro para nossa teleconsulta na AutaMedica: ${link}`
      : `Hola ${patientName}, te comparto el link seguro para nuestra videoconsulta en AutaMedica: ${link}`
    window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank')
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-3xl border border-sky-200 bg-white p-6 shadow-2xl">
        <div className="mb-6 flex items-center justify-between">
          <h3 className="text-lg font-bold text-[#050505]">
            {isPt ? 'Compartilhar acesso' : 'Compartir acceso'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-500 transition-colors hover:bg-sky-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center py-10">
            <Loader2 className="mb-4 h-8 w-8 animate-spin text-[#0EA5E9]" />
            <p className="text-xs font-bold uppercase tracking-widest text-slate-500">
              {isPt ? 'Gerando link seguro...' : 'Generando enlace seguro...'}
            </p>
          </div>
        ) : error ? (
          <div className="py-6 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-[#E5002B]">
              <AlertCircle className="h-6 w-6" />
            </div>
            <p className="text-sm font-medium text-[#B91C1C]">{error}</p>
          </div>
        ) : (
          <div className="space-y-5">
            <p className="text-sm leading-relaxed text-slate-600">
              {isPt
                ? 'O paciente poderá entrar diretamente tocando neste link pelo celular ou computador.'
                : 'El paciente podrá unirse a la consulta directamente tocando este link desde su celular o computadora.'}
            </p>

            <div className="relative">
              <input
                readOnly
                value={link}
                className="w-full rounded-2xl border border-sky-200 bg-[#F8FBFF] py-3 pl-4 pr-12 font-mono text-xs text-[#050505] outline-none"
              />
              <button
                type="button"
                onClick={() => void copyToClipboard()}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-xl border border-sky-200 bg-white p-2 text-slate-600 transition hover:border-[#0EA5E9] hover:text-[#0EA5E9]"
              >
                {copied ? <CheckCircle2 className="h-4 w-4 text-[#00A846]" /> : <Copy className="h-4 w-4" />}
              </button>
            </div>

            <button
              type="button"
              onClick={shareWhatsApp}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#0EA5E9] py-3.5 text-sm font-bold text-[#050505] shadow-sm transition hover:bg-[#0284C7]"
            >
              <Send className="h-4 w-4" />
              {isPt ? 'Enviar por WhatsApp' : 'Enviar por WhatsApp'}
            </button>
            <p className="text-center text-[11px] font-semibold uppercase tracking-widest text-slate-500">
              {isPt ? 'Válido por 24 horas' : 'Válido por 24 horas'}
            </p>
          </div>
        )}
      </div>
    </div>
  )
}

function MapPinIcon(props: { className?: string }) {
  return (
    <svg
      {...props}
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  )
}
