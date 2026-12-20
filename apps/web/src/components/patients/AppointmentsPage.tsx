"use client"

import { useEffect, useMemo, useState } from 'react'
import { fetchApi } from '@/lib/api-client'

import { AppointmentsTable } from '@/components/patients/appointments/AppointmentsTable'
import { CreateAppointmentModal } from '@/components/patients/appointments/CreateAppointmentModal'
import { ReviewModal } from '@/components/patients/appointments/ReviewModal'
import { useAppointments } from '@/hooks/patients/useAppointments'
import { useJoinTelemedicineAppointment } from '@/hooks/patients/useJoinTelemedicineAppointment'
import { useReviews } from '@/hooks/patients/useReviews'
import { ErrorBoundary } from '@/components/patients/ErrorBoundary'
import { Calendar, Plus, CheckCircle, XCircle, CalendarPlus, Video, Loader2, CreditCard, ShieldCheck } from 'lucide-react'
import {
  getAppointmentStartIso,
  isJoinableTelemedicineAppointment,
  isTelemedicineAppointment,
} from '@/lib/patients/lib/telemedicine-entry'
import type { CreateAppointmentInput, AppointmentWithDoctor } from '@/lib/patients/types/appointment'
import type { AppointmentType } from '@/lib/patients/types/appointment'
import { resolveClientLocale, type Locale } from '@/i18n/index'

type AppointmentsPageMode = 'all' | 'telemedicine'

function formatAppointmentMoney(
  amountCents: number | null | undefined,
  currency: string | null | undefined,
  allowZero = false,
  isPt = false,
): string {
  if (!currency || (currency !== 'BRL' && currency !== 'ARS')) return '—'
  if (amountCents == null || (!allowZero && amountCents <= 0)) return isPt ? 'Valor a confirmar' : 'Valor a confirmar'
  const locale = currency === 'BRL' ? 'pt-BR' : 'es-AR'
  return new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 2 }).format(amountCents / 100)
}

type PatientWalletSummary = {
  balance: {
    available_credit_cents: number
    locked_credit_cents: number
    total_credit_cents: number
    currency: string | null
  }
}

function StatCard({
  icon: Icon,
  label,
  value,
  accent,
}: {
  icon: typeof Calendar
  label: string
  value: number
  accent: string
}) {
  return (
    <div className="group relative overflow-hidden rounded-2xl border border-sky-100 bg-white p-5 transition-all duration-200 hover:border-sky-200 hover:shadow-md">
      <div className="flex items-center gap-4">
        <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${accent}`}>
          <Icon className="h-5 w-5" />
        </div>
        <div>
          <p className="text-sm font-medium text-slate-500">{label}</p>
          <p className="text-2xl font-bold tracking-tight text-stone-950">{value}</p>
        </div>
      </div>
    </div>
  )
}

export default function AppointmentsPage({
  mode = 'all',
  focusAppointmentId = null,
  locale: propLocale,
}: {
  mode?: AppointmentsPageMode
  focusAppointmentId?: string | null
  locale?: Locale
}) {
  const [locale, setLocale] = useState<Locale>(propLocale ?? 'es')
  useEffect(() => {
    setLocale(resolveClientLocale(propLocale))
  }, [propLocale])
  const isPt = locale === 'pt'
  const uiDateLocale = isPt ? 'pt-BR' : 'es-AR'
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [reviewTarget, setReviewTarget] = useState<AppointmentWithDoctor | null>(null)
  const [_patientProfileId, setPatientProfileId] = useState<string | null>(null)
  const [walletSummary, setWalletSummary] = useState<PatientWalletSummary | null>(null)
  const rawWalletCurrency = walletSummary?.balance.currency?.trim().toUpperCase()
  const currency: 'BRL' | 'ARS' | null =
    rawWalletCurrency === 'BRL' || rawWalletCurrency === 'ARS' ? rawWalletCurrency : null
  const [paymentMessage, setPaymentMessage] = useState<string | null>(null)
  const [payingAppointmentId, setPayingAppointmentId] = useState<string | null>(null)
  const [isTopupModalOpen, setIsTopupModalOpen] = useState(false)
  const [topupAmount, setTopupAmount] = useState('')
  const [topupLoading, setTopupLoading] = useState(false)
  const [topupError, setTopupError] = useState<string | null>(null)
  const {
    appointments,
    loading,
    error,
    createAppointment,
    createAppointmentPayment,
    refreshAppointments,
  } = useAppointments()
  const {
    joinAppointment,
    joiningAppointmentId,
    error: joinError,
    clearError: clearJoinError,
  } = useJoinTelemedicineAppointment()
  const {
    reviewedAppointmentIds,
    submitting: reviewSubmitting,
    error: reviewError,
    submitReview,
  } = useReviews()

  useEffect(() => {
    let cancelled = false

    const loadPatientContext = async () => {
      try {
        const [data, wallet] = await Promise.all([
          fetchApi<{ role?: string; _patientProfileId?: string } | null>('/api/auth/me'),
          fetchApi<PatientWalletSummary>('/api/patients/wallet'),
        ])

        if (cancelled || data?.role !== 'patient') {
          return
        }

        setPatientProfileId(data._patientProfileId ?? null)
        setWalletSummary(wallet)
      } catch {
        // Non-blocking enhancement only.
      }
    }

    void loadPatientContext()

    return () => {
      cancelled = true
    }
  }, [])

  const [initialDoctorId, setInitialDoctorId] = useState<string | undefined>(undefined)

  useEffect(() => {
    if (typeof window === 'undefined') return

    const params = new URLSearchParams(window.location.search)
    const preconsultationStatus = params.get('preconsultation')
    const openModal = params.get('openModal')
    const doctorParam = params.get('doctor')

    if (preconsultationStatus === 'completed' || openModal === 'true') {
      if (doctorParam) setInitialDoctorId(doctorParam)
      setIsModalOpen(true)
      params.delete('preconsultation')
      params.delete('openModal')
      params.delete('doctor')
      const nextUrl = params.toString()
        ? `${window.location.pathname}?${params.toString()}`
        : window.location.pathname
      window.history.replaceState({}, '', nextUrl)
    }
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return

    const params = new URLSearchParams(window.location.search)
    const paymentStatus = params.get('payment')

    if (!paymentStatus) return

    if (paymentStatus === 'success') {
      setPaymentMessage(
        isPt
          ? 'Estamos confirmando seu pagamento. A consulta será atualizada em alguns segundos.'
          : 'Estamos confirmando tu pago. El turno se actualiza en unos segundos.',
      )
      void refreshAppointments()
    } else if (paymentStatus === 'pending') {
      setPaymentMessage(
        isPt
          ? 'Seu pagamento ficou pendente. Assim que for aprovado, a consulta será confirmada.'
          : 'Tu pago quedó pendiente. Apenas se acredite, la consulta se confirma.',
      )
      void refreshAppointments()
    } else if (paymentStatus === 'failure') {
      setPaymentMessage(
        isPt
          ? 'Não foi possível concluir o pagamento. Você pode tentar novamente na sua consulta.'
          : 'No se pudo completar el pago. Podés reintentarlo desde tu turno.',
      )
    }

    params.delete('payment')
    const nextUrl = params.toString()
      ? `${window.location.pathname}?${params.toString()}`
      : window.location.pathname
    window.history.replaceState({}, '', nextUrl)
  }, [refreshAppointments, isPt])

  const isTelemedicineView = mode === 'telemedicine'

  const visibleAppointments = useMemo(() => {
    const filtered = isTelemedicineView
      ? appointments.filter(isTelemedicineAppointment)
      : appointments

    if (!isTelemedicineView) {
      return filtered
    }

    return filtered.map((appointment) => {
      if (appointment.type === 'telemedicine' || !appointment.meeting_url) {
        return appointment
      }

      return {
        ...appointment,
        type: 'telemedicine' as AppointmentType,
      }
    })
  }, [appointments, isTelemedicineView])

  const featuredTelemedicineAppointment = useMemo(() => {
    if (!isTelemedicineView) {
      return null
    }

    const joinableAppointments = visibleAppointments.filter(isJoinableTelemedicineAppointment)
    if (joinableAppointments.length === 0) {
      return null
    }

    if (focusAppointmentId) {
      const focused = joinableAppointments.find((appointment) => appointment.id === focusAppointmentId)
      if (focused) {
        return focused
      }
    }

    const liveAppointment = joinableAppointments.find(
      (appointment) => appointment.status === 'in_progress',
    )
    if (liveAppointment) {
      return liveAppointment
    }

    return [...joinableAppointments].sort(
      (left, right) =>
        new Date(getAppointmentStartIso(left)).getTime() -
        new Date(getAppointmentStartIso(right)).getTime(),
    )[0] ?? null
  }, [focusAppointmentId, isTelemedicineView, visibleAppointments])

  const pendingPaymentTelemedicineAppointment = useMemo(() => {
    if (!isTelemedicineView) {
      return null
    }

    const pendingAppointments = visibleAppointments.filter(
      (appointment) => appointment.status === 'payment_pending',
    )

    if (pendingAppointments.length === 0) {
      return null
    }

    if (focusAppointmentId) {
      const focused = pendingAppointments.find((appointment) => appointment.id === focusAppointmentId)
      if (focused) {
        return focused
      }
    }

    return [...pendingAppointments].sort(
      (left, right) =>
        new Date(getAppointmentStartIso(left)).getTime() -
        new Date(getAppointmentStartIso(right)).getTime(),
    )[0] ?? null
  }, [focusAppointmentId, isTelemedicineView, visibleAppointments])

  const stats = useMemo(() => {
    const upcoming = visibleAppointments.filter(
      (apt) => apt.status === 'payment_pending' || apt.status === 'scheduled' || apt.status === 'confirmed'
    ).length
    const completed = visibleAppointments.filter((apt) => apt.status === 'completed').length
    const cancelled = visibleAppointments.filter((apt) => apt.status === 'cancelled').length
    const live = visibleAppointments.filter((apt) => apt.status === 'in_progress').length

    return { upcoming, completed, cancelled, live }
  }, [visibleAppointments])

  const handleJoinTelemedicine = async (appointment: AppointmentWithDoctor) => {
    clearJoinError()
    await joinAppointment(appointment.id)
  }

  const handleCreateAppointment = async (data: CreateAppointmentInput) => {
    const appointmentData = {
      ...data,
      start_time: data.start_time
        ? new Date(data.start_time).toISOString()
        : new Date().toISOString(),
    }
    const newAppointment = await createAppointment(appointmentData)
    if (newAppointment) {
      setIsModalOpen(false)
      setInitialDoctorId(undefined)
      await refreshAppointments()
      const payment = await createAppointmentPayment(newAppointment.id)
      if (payment?.status === 'covered_by_credit') {
        await refreshAppointments()
        setPaymentMessage(
          isPt
            ? 'Seu saldo AutaMedica cobriu a consulta. O horário já está confirmado.'
            : 'Tu saldo AutaMedica cubrió la consulta. El turno ya quedó confirmado.',
        )
        void fetchApi<PatientWalletSummary>('/api/patients/wallet')
          .then(setWalletSummary)
          .catch(() => {})
        return
      }
      if (payment?.checkoutUrl) {
        window.location.href = payment.checkoutUrl
        return
      }
      setPaymentMessage(
        isPt
          ? 'A consulta foi criada, mas não foi possível abrir o checkout. Tente novamente em "Pagar consulta".'
          : 'El turno fue creado, pero no se pudo abrir el checkout. Reintentá desde "Pagar ahora".',
      )
    }
  }

  const handlePayAppointment = async (appointment: AppointmentWithDoctor) => {
    setPayingAppointmentId(appointment.id)
    setPaymentMessage(null)
    try {
      const payment = await createAppointmentPayment(appointment.id)
      if (payment?.status === 'covered_by_credit') {
        await refreshAppointments()
        setPaymentMessage(
          isPt
            ? 'Seu saldo AutaMedica cobriu a consulta. O horário já está confirmado.'
            : 'Tu saldo AutaMedica cubrió la consulta. El turno ya quedó confirmado.',
        )
        void fetchApi<PatientWalletSummary>('/api/patients/wallet')
          .then(setWalletSummary)
          .catch(() => {})
        return
      }
      if (payment?.checkoutUrl) {
        window.location.href = payment.checkoutUrl
        return
      }
      setPaymentMessage(
        isPt ? 'Não foi possível iniciar o pagamento da consulta.' : 'No se pudo iniciar el pago de la consulta.',
      )
    } finally {
      setPayingAppointmentId(null)
    }
  }

  const handleTopup = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!currency) {
      setTopupError(
        isPt
          ? 'Complete seu país ou documento (CPF/DNI) no Perfil antes de adicionar saldo.'
          : 'Completá tu país o documento (CPF/DNI) en Perfil antes de cargar saldo.',
      )
      return
    }
    const amount = parseFloat(topupAmount)
    if (isNaN(amount) || amount <= 0) {
      setTopupError(
        isPt ? 'Informe um valor válido maior que 0.' : 'Ingresá un monto válido mayor a 0.',
      )
      return
    }
    setTopupLoading(true)
    setTopupError(null)
    try {
      const response = await fetchApi<{ checkoutUrl: string }>('/api/patients/wallet/topup', {
        body: { amount }
      })
      if (response?.checkoutUrl) {
        window.location.href = response.checkoutUrl
      } else {
        throw new Error(isPt ? 'Não foi possível iniciar o pagamento.' : 'No pudimos iniciar el pago.')
      }
    } catch (err) {
      setTopupError(
        err instanceof Error
          ? err.message
          : (isPt ? 'Não foi possível iniciar a recarga.' : 'No pudimos iniciar la carga.'),
      )
    } finally {
      setTopupLoading(false)
    }
  }

  return (
    <ErrorBoundary>
    <div className="min-h-screen bg-white">
      {/* Hero Header */}
      <section className="bg-neutral-900 px-6 lg:px-12 pt-16 pb-20">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-end sm:justify-between gap-6">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-white/10 text-white/80 rounded-full text-xs font-medium mb-6">
              <Calendar className="size-3.5" />
              {stats.upcoming + stats.completed} {isPt ? 'consultas' : 'citas'}
            </div>
            <h1 className="text-4xl lg:text-5xl text-white mb-4 leading-tight">
              {isTelemedicineView ? 'Telemedicina' : (isPt ? 'Minhas consultas' : 'Mis citas')}
            </h1>
            <p className="text-lg text-white/60 max-w-lg">
              {isTelemedicineView
                ? (isPt ? 'Videoconsultas com acesso direto à sala' : 'Videoconsultas con acceso directo a la sala')
                : (isPt ? 'Agende, gerencie e acompanhe suas consultas' : 'Agenda, gestiona y da seguimiento a tus consultas')}
            </p>
          </div>
          <button
            onClick={() => setIsModalOpen(true)}
            className="inline-flex items-center gap-2 px-7 py-4 bg-white text-neutral-900 rounded-full font-medium hover:bg-neutral-50 transition-all shrink-0"
          >
            <Plus className="size-4" />
            {isTelemedicineView
              ? (isPt ? 'Nova videoconsulta' : 'Nueva videoconsulta')
              : (isPt ? 'Nova consulta' : 'Nueva cita')}
          </button>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-6 lg:px-12 -mt-8 pb-32">
        {paymentMessage && (
          <section className="mb-6 rounded-2xl border border-sky-100 bg-gradient-to-r from-sky-50 via-white to-emerald-50 px-5 py-4 text-sm text-slate-700 shadow-sm shadow-sky-500/5">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-sky-700 ring-1 ring-sky-100">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div>
                <p className="font-semibold text-stone-950">{isPt ? 'Status do pagamento' : 'Estado del pago'}</p>
                <p className="mt-1 leading-relaxed">{paymentMessage}</p>
              </div>
            </div>
          </section>
        )}

        {walletSummary && !isTelemedicineView && (
          (() => {
            const hasBalance = walletSummary.balance.available_credit_cents > 0;
            if (hasBalance) {
              return (
                <section className="mb-6 overflow-hidden rounded-2xl border border-emerald-100/60 bg-gradient-to-br from-white via-white to-emerald-50/20 p-5 shadow-sm shadow-emerald-500/[0.02]">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-3.5">
                      <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100/50">
                        <ShieldCheck className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-600">
                          Saldo AutaMedica
                        </p>
                        <h3 className="mt-1 text-xl font-bold tracking-tight text-neutral-900">
                          {formatAppointmentMoney(walletSummary.balance.available_credit_cents, currency, false, isPt)} {isPt ? 'disponíveis' : 'disponibles'}
                        </h3>
                        <p className="mt-1 max-w-xl text-sm leading-relaxed text-neutral-500">
                          {isPt
                            ? 'Você tem saldo disponível para cobrir imediatamente sua próxima consulta médica elegível.'
                            : 'Disponés de saldo a favor para cubrir de forma inmediata tu próxima consulta médica elegible.'}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-100/60">
                        {isPt ? 'Aplicado automaticamente' : 'Se aplica automáticamente'}
                      </span>
                      <button
                        onClick={() => setIsTopupModalOpen(true)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-stone-950 px-4 py-2 text-xs font-semibold text-white transition hover:bg-stone-800"
                      >
                        <Plus className="size-3.5" />
                        {isPt ? 'Adicionar mais' : 'Cargar más'}
                      </button>
                    </div>
                  </div>
                </section>
              );
            }

            return (
              <section className="mb-6 overflow-hidden rounded-2xl border border-sky-100/60 bg-gradient-to-br from-white via-white to-sky-50/20 p-5 shadow-sm shadow-sky-500/[0.01]">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-3.5">
                    <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600 ring-1 ring-sky-100/50">
                      <CreditCard className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-sky-600">
                        Saldo AutaMedica
                      </p>
                      <h3 className="mt-1 text-xl font-bold tracking-tight text-neutral-900">
                        {currency
                          ? `${formatAppointmentMoney(0, currency, true, isPt)} ${isPt ? 'disponíveis' : 'disponibles'}`
                          : (isPt ? 'Moeda da carteira pendente' : 'Moneda de billetera pendiente')}
                      </h3>
                      <p className="mt-1 max-w-xl text-sm leading-relaxed text-neutral-500">
                        {isPt ? 'Adicione saldo para agendar consultas na hora.' : 'Cargá saldo para agendar turnos al instante.'}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0">
                    <button
                      onClick={() => setIsTopupModalOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-stone-950 px-4 py-2 text-xs font-semibold text-white transition hover:bg-stone-800 shadow-sm"
                    >
                      <Plus className="size-3.5" />
                      {isPt ? 'Adicionar saldo' : 'Cargar Saldo'}
                    </button>
                  </div>
                </div>
              </section>
            );
          })()
        )}

        {isTelemedicineView && (
          <section className="mb-8 overflow-hidden rounded-[28px] border border-sky-100 bg-white p-6 text-stone-950 shadow-xl shadow-sky-500/5">
            <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
              <div className="max-w-2xl">
                <p className="text-xs font-semibold uppercase tracking-[0.24em] text-sky-600">
                  {isPt ? 'Acesso direto' : 'Acceso directo'}
                </p>
                <h2 className="font-heading mt-2 text-2xl font-bold tracking-tight">
                  {isPt ? 'Entre na sua videoconsulta por aqui' : 'Entrá a tu videoconsulta desde acá'}
                </h2>
                <p className="mt-3 text-sm text-slate-500">
                  {isPt
                    ? 'Quando chegar o horário, abriremos a sala correta para sua consulta.'
                    : 'Cuando llegue el horario, abrimos la sala correcta para tu turno.'}
                </p>
              </div>

              {featuredTelemedicineAppointment ? (
                <button
                  type="button"
                  onClick={() => void handleJoinTelemedicine(featuredTelemedicineAppointment)}
                  disabled={joiningAppointmentId === featuredTelemedicineAppointment.id}
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-sky-500 px-5 py-3 text-sm font-semibold text-white transition hover:bg-sky-600 disabled:cursor-wait disabled:opacity-70"
                >
                  {joiningAppointmentId === featuredTelemedicineAppointment.id ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Video className="h-4 w-4" />
                  )}
                  {joiningAppointmentId === featuredTelemedicineAppointment.id
                    ? (isPt ? 'Abrindo sala...' : 'Abriendo sala...')
                    : (isPt ? 'Entrar na videochamada' : 'Entrar a la videollamada')}
                </button>
              ) : pendingPaymentTelemedicineAppointment ? (
                <button
                  type="button"
                  onClick={() => void handlePayAppointment(pendingPaymentTelemedicineAppointment)}
                  disabled={payingAppointmentId === pendingPaymentTelemedicineAppointment.id}
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-amber-500 px-5 py-3 text-sm font-semibold text-white transition hover:bg-amber-600 disabled:cursor-wait disabled:opacity-70"
                >
                  {payingAppointmentId === pendingPaymentTelemedicineAppointment.id ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Calendar className="h-4 w-4" />
                  )}
                  {payingAppointmentId === pendingPaymentTelemedicineAppointment.id
                    ? (isPt ? 'Abrindo pagamento...' : 'Abriendo pago...')
                    : (isPt ? 'Pagar consulta segura' : 'Pagar consulta segura')}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsModalOpen(true)}
                  className="inline-flex items-center justify-center gap-2 rounded-full border border-sky-200 bg-sky-50 px-5 py-3 text-sm font-semibold text-sky-700 transition hover:bg-sky-100"
                >
                  <Plus className="h-4 w-4" />
                  {isPt ? 'Agendar videoconsulta' : 'Agendar videoconsulta'}
                </button>
              )}
            </div>

            {featuredTelemedicineAppointment ? (
              <div className="mt-6 grid gap-4 rounded-2xl border border-sky-100 bg-sky-50/60 p-5 sm:grid-cols-3">
                <div>
                  <p className="text-xs uppercase tracking-wide text-slate-500">{isPt ? 'Profissional' : 'Profesional'}</p>
                  <p className="mt-1 text-sm font-semibold text-stone-950">
                    {featuredTelemedicineAppointment.doctor
                      ? `Dr. ${featuredTelemedicineAppointment.doctor.first_name ?? ''} ${featuredTelemedicineAppointment.doctor.last_name ?? ''}`.trim()
                      : (isPt ? 'Profissional atribuído' : 'Profesional asignado')}
                  </p>
                </div>
                <div>
                  <p className="text-xs uppercase tracking-wide text-slate-500">{isPt ? 'Data' : 'Fecha'}</p>
                  <p className="mt-1 text-sm font-semibold text-stone-950">
                    {new Intl.DateTimeFormat(uiDateLocale, {
                      weekday: 'short',
                      day: 'numeric',
                      month: 'short',
                    }).format(new Date(getAppointmentStartIso(featuredTelemedicineAppointment)))}
                  </p>
                </div>
                <div>
                  <p className="text-xs uppercase tracking-wide text-slate-500">{isPt ? 'Horário' : 'Hora'}</p>
                  <p className="mt-1 text-sm font-semibold text-stone-950">
                    {new Intl.DateTimeFormat(uiDateLocale, {
                      hour: '2-digit',
                      minute: '2-digit',
                    }).format(new Date(getAppointmentStartIso(featuredTelemedicineAppointment)))}
                  </p>
                </div>
                <div>
                  <p className="text-xs uppercase tracking-wide text-slate-500">Valor</p>
                  <p className="mt-1 text-sm font-semibold text-stone-950">
                    {formatAppointmentMoney(featuredTelemedicineAppointment.doctor?.consultation_fee, currency, false, isPt)}
                  </p>
                </div>
              </div>
            ) : pendingPaymentTelemedicineAppointment ? (
              <div className="mt-6 overflow-hidden rounded-3xl border border-amber-100 bg-gradient-to-br from-amber-50 via-white to-sky-50 shadow-sm shadow-amber-500/5">
                <div className="grid gap-5 p-5 sm:grid-cols-[1.2fr_0.8fr] sm:items-center">
                  <div className="flex items-start gap-4">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white text-amber-700 shadow-sm ring-1 ring-amber-100">
                      <CreditCard className="h-6 w-6" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.22em] text-amber-700">
                        {isPt ? 'Pagamento pendente' : 'Pago pendiente'}
                      </p>
                      <h3 className="mt-1 text-lg font-bold text-stone-950">
                        {isPt ? 'Confirme sua consulta AutaMedica' : 'Confirmá tu consulta AutaMedica'}
                      </h3>
                      <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-600">
                        {isPt
                          ? 'Conclua o pagamento para confirmar a consulta. A revisão de encerramento já está incluída.'
                          : 'Completá el pago para confirmar el turno. La revisión de cierre ya está incluida.'}
                      </p>
                    </div>
                  </div>
                  <div className="rounded-2xl bg-white p-4 ring-1 ring-amber-100">
                    <p className="text-xs uppercase tracking-wide text-slate-500">Total</p>
                    <p className="mt-1 text-2xl font-bold text-stone-950">
                      {formatAppointmentMoney(pendingPaymentTelemedicineAppointment.doctor?.consultation_fee, currency, false, isPt)}
                    </p>
                    <p className="mt-2 text-xs text-slate-500">
                      {isPt ? 'Profissional:' : 'Profesional:'} {pendingPaymentTelemedicineAppointment.doctor
                        ? `Dr. ${pendingPaymentTelemedicineAppointment.doctor.first_name ?? ''} ${pendingPaymentTelemedicineAppointment.doctor.last_name ?? ''}`.trim()
                        : (isPt ? 'Profissional atribuído' : 'Profesional asignado')}
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-6 rounded-2xl border border-dashed border-sky-200 bg-sky-50/60 p-5">
                <p className="text-sm text-slate-500">
                  {isPt
                    ? 'Você ainda não tem uma videoconsulta ativa ou próxima para abrir diretamente por aqui.'
                    : 'Todavía no tenés una videoconsulta activa o próxima para abrir directo desde acá.'}
                </p>
              </div>
            )}
          </section>
        )}

        {/* Stats */}
        <div className="mb-8 grid grid-cols-3 gap-3 sm:gap-4" role="region" aria-label={isPt ? 'Estatísticas de consultas' : 'Estadísticas de citas'}>
          <StatCard
            icon={Calendar}
            label={isPt ? 'Próximas' : 'Próximas'}
            value={stats.upcoming}
            accent="bg-sky-50 text-sky-700"
          />
          <StatCard
            icon={CheckCircle}
            label={isTelemedicineView ? (isPt ? 'Ao vivo' : 'En vivo') : (isPt ? 'Concluídas' : 'Completadas')}
            value={isTelemedicineView ? stats.live : stats.completed}
            accent="bg-sky-50 text-sky-700"
          />
          <StatCard
            icon={XCircle}
            label={isTelemedicineView ? (isPt ? 'Concluídas' : 'Completadas') : (isPt ? 'Canceladas' : 'Canceladas')}
            value={isTelemedicineView ? stats.completed : stats.cancelled}
            accent="bg-sky-50 text-sky-700"
          />
        </div>

        {/* Error */}
        {(joinError || error) && (
          <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4">
            <p className="text-sm text-red-800">{String(joinError ?? error)}</p>
          </div>
        )}

        {/* Content */}
        {loading && visibleAppointments.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-sky-100 bg-white py-20">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-sky-100 border-t-sky-500" />
            <p className="mt-4 text-sm text-slate-500">
              {isTelemedicineView
                ? (isPt ? 'Carregando videoconsultas...' : 'Cargando videoconsultas...')
                : (isPt ? 'Carregando consultas...' : 'Cargando citas...')}
            </p>
          </div>
        ) : visibleAppointments.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-sky-200 bg-white py-20 text-center">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-sky-50">
              <CalendarPlus className="h-7 w-7 text-sky-600" />
            </div>
            <h3 className="font-heading text-lg font-semibold text-stone-950">
              {isTelemedicineView
                ? (isPt ? 'Sem videoconsultas agendadas' : 'Sin videoconsultas programadas')
                : (isPt ? 'Sem consultas agendadas' : 'Sin citas programadas')}
            </h3>
            <p className="mt-1 max-w-sm text-sm text-slate-500">
              {isTelemedicineView
                ? (isPt ? 'Agende sua primeira consulta online com um profissional de saúde verificado' : 'Agendá tu primera consulta online con un profesional de salud verificado')
                : (isPt ? 'Agende sua primeira consulta com um profissional de saúde verificado' : 'Agendá tu primera consulta con un profesional de salud verificado')}
            </p>
            <button
              onClick={() => setIsModalOpen(true)}
              className="mt-6 inline-flex items-center gap-2 rounded-full bg-sky-500 px-5 py-2.5 text-sm font-semibold text-white shadow-sm shadow-sky-500/20 transition-all hover:bg-sky-600 active:scale-[0.98]"
            >
              <Plus className="h-4 w-4" />
              {isTelemedicineView ? 'Agendar videoconsulta' : (isPt ? 'Agendar consulta' : 'Agendar cita')}
            </button>
          </div>
        ) : (
          <AppointmentsTable
            appointments={visibleAppointments}
            locale={locale}
            reviewedAppointmentIds={reviewedAppointmentIds}
            onReviewClick={(apt) => setReviewTarget(apt)}
            onJoinTelemedicine={(appointment) => void handleJoinTelemedicine(appointment)}
            onPayAppointment={(appointment) => void handlePayAppointment(appointment)}
            payingAppointmentId={payingAppointmentId}
            joiningAppointmentId={joiningAppointmentId}
            walletSummary={walletSummary}
          />
        )}
      </div>

      <CreateAppointmentModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false)
          setInitialDoctorId(undefined)
        }}
        onSubmit={handleCreateAppointment}
        initialDoctorId={initialDoctorId}
        locale={locale}
      />

      {reviewTarget && (
        <ReviewModal
          isOpen={!!reviewTarget}
          onClose={() => setReviewTarget(null)}
          appointment={reviewTarget}
          onSubmit={submitReview}
          submitting={reviewSubmitting}
          error={reviewError}
          locale={locale}
        />
      )}

      {isTopupModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* Backdrop */}
          <div
            onClick={() => { if (!topupLoading) setIsTopupModalOpen(false) }}
            className="absolute inset-0 bg-neutral-950/40 backdrop-blur-sm transition-opacity"
          />

          {/* Modal Content */}
          <div className="relative w-full max-w-md overflow-hidden rounded-[28px] border border-neutral-100 bg-white p-6 shadow-2xl transition-all">
            <h3 className="text-xl font-bold tracking-tight text-neutral-900 mb-2">
              {isPt ? 'Adicionar Saldo AutaMedica' : 'Cargar Saldo AutaMedica'}
            </h3>
            <p className="text-sm text-neutral-500 mb-6">
              {isPt
                ? 'Informe o valor e escolha o meio de pagamento na próxima etapa.'
                : 'Ingresá el monto y elegí el medio de pago en el siguiente paso.'}
            </p>

            <form onSubmit={handleTopup} className="space-y-4">
              {!currency ? (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                  {isPt
                    ? 'Não foi possível verificar a moeda da carteira. Complete seu documento (CPF/DNI) ou país no Perfil antes de adicionar saldo.'
                    : 'No se pudo verificar la moneda de la billetera. Completá tu documento (CPF/DNI) o país en Perfil antes de cargar saldo.'}
                </div>
              ) : (
                <div>
                  <label htmlFor="topupAmount" className="block text-xs font-semibold uppercase tracking-wider text-neutral-400 mb-2">
                    {isPt ? `Valor para adicionar (${currency})` : `Monto a cargar (${currency})`}
                  </label>
                  <div className="relative rounded-2xl border border-neutral-200 focus-within:border-sky-500 focus-within:ring-1 focus-within:ring-sky-500 overflow-hidden bg-stone-50/50">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400 font-semibold">{currency === 'BRL' ? 'R$' : '$'}</span>
                    <input
                      type="number"
                      id="topupAmount"
                      value={topupAmount}
                      onChange={(e) => setTopupAmount(e.target.value)}
                      placeholder={isPt ? 'Valor' : 'Monto'}
                      min="1"
                      required
                      disabled={topupLoading}
                      className="w-full pl-11 pr-4 py-3 bg-transparent text-stone-900 placeholder-neutral-400 focus:outline-none font-semibold text-lg"
                    />
                  </div>
                </div>
              )}

              {topupError && (
                <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-600">
                  {topupError}
                </div>
              )}

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsTopupModalOpen(false)}
                  disabled={topupLoading}
                  className="flex-1 rounded-full border border-neutral-200 py-3 text-sm font-semibold text-stone-600 hover:bg-stone-50 disabled:opacity-50 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={topupLoading || !currency}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-full bg-stone-950 py-3 text-sm font-semibold text-white hover:bg-stone-800 disabled:opacity-50 active:scale-[0.98] transition-all shadow-sm"
                >
                  {topupLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {isPt ? 'Iniciando...' : 'Iniciando...'}
                    </>
                  ) : (
                    isPt ? 'Adicionar' : 'Cargar'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
    </ErrorBoundary>
  )
}