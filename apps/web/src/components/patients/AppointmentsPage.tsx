'use client'

import { useEffect, useMemo, useState } from 'react'
import { fetchApi } from '@/lib/api-client'
import { AppointmentsTable } from '@/components/patients/appointments/AppointmentsTable'
import { CreateAppointmentModal } from '@/components/patients/appointments/CreateAppointmentModal'
import { ReviewModal } from '@/components/patients/appointments/ReviewModal'
import { useAppointments } from '@/hooks/patients/useAppointments'
import { useJoinTelemedicineAppointment } from '@/hooks/patients/useJoinTelemedicineAppointment'
import { usePatientSession } from '@/hooks/patients/usePatientSession'
import { useReviews } from '@/hooks/patients/useReviews'
import { ErrorBoundary } from '@/components/patients/ErrorBoundary'
import {
  Calendar,
  CalendarPlus,
  CheckCircle,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Globe,
  History,
  Layers,
  Loader2,
  Plus,
  Radio,
  ShieldCheck,
  Video,
  XCircle,
} from 'lucide-react'
import {
  getAppointmentStartIso,
  isJoinableTelemedicineAppointment,
  isTelemedicineAppointment,
} from '@/lib/patients/lib/telemedicine-entry'
import type {
  AppointmentType,
  AppointmentWithDoctor,
  CreateAppointmentInput,
} from '@/lib/patients/types/appointment'
import { resolveClientLocale, type Locale } from '@/i18n/index'
import { formatLocalDate, formatPlural } from '@/i18n/formatters'
import {
  formatAppointmentSchedule,
  getTimeZoneDisplayTag,
  resolvePatientLocalization,
} from '@/i18n/patient-localization'
import { formatMoneyFromCents, isSupportedBillingCurrency } from '@/lib/payments/money'
import {
  computeAppointmentCounters,
  filterAppointmentsByBucket,
  type AppointmentFilterBucket,
} from '@/lib/patients/services/patient-counters'

type AppointmentsPageMode = 'all' | 'telemedicine'

interface PatientWalletMovement {
  id: string
  kind: string
  amount_cents: number
  balance_after_cents?: number | null
  currency: string
  appointment_id?: string | null
  reason?: string | null
  created_at: string
}

interface PatientWalletSummary {
  balance: {
    available_credit_cents: number
    locked_credit_cents: number
    total_credit_cents: number
    currency: string | null
  }
  movements?: PatientWalletMovement[]
}

function getMovementKindLabel(kind: string, isPt: boolean): string {
  switch (kind) {
    case 'topup':
    case 'credit':
      return isPt ? 'Recarga de saldo' : 'Carga de saldo'
    case 'debit':
    case 'appointment_payment':
      return isPt ? 'Pagamento de consulta' : 'Pago de consulta'
    case 'refund':
    case 'release':
      return isPt ? 'Reembolso / estorno' : 'Reembolso / reintegro'
    case 'lock':
      return isPt ? 'Reserva para consulta' : 'Reserva para turno'
    default:
      return isPt ? 'Movimentação' : 'Movimiento'
  }
}

function StatCard({
  icon: Icon,
  label,
  value,
  active,
  onClick,
}: {
  icon: typeof Calendar
  label: string
  value: number
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`group relative flex min-h-[76px] w-full items-center gap-3.5 overflow-hidden rounded-2xl border p-4 text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] focus-visible:ring-offset-2 ${
        active
          ? 'border-[#0369A1] bg-sky-50/90 shadow-sm'
          : 'border-sky-100 bg-white hover:border-sky-300 hover:bg-sky-50/40 hover:shadow-xs'
      }`}
    >
      <div
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors ${
          active
            ? 'bg-[#0369A1] text-white'
            : 'bg-sky-50 text-[#0369A1] ring-1 ring-sky-200'
        }`}
      >
        <Icon className="h-5 w-5" aria-hidden="true" />
      </div>
      <div className="min-w-0">
        <p className="truncate text-xs font-semibold uppercase tracking-wide text-slate-600">
          {label}
        </p>
        <p className="text-2xl font-bold tracking-tight text-[#050505]">{value}</p>
      </div>
    </button>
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

  const { patient } = usePatientSession()
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [rescheduleTarget, setRescheduleTarget] = useState<AppointmentWithDoctor | null>(null)
  const [reviewTarget, setReviewTarget] = useState<AppointmentWithDoctor | null>(null)
  const [activeFilter, setActiveFilter] = useState<AppointmentFilterBucket>('all')
  const [showWalletHistory, setShowWalletHistory] = useState(false)
  const [walletSummary, setWalletSummary] = useState<PatientWalletSummary | null>(null)
  const [paymentMessage, setPaymentMessage] = useState<string | null>(null)
  const [payingAppointmentId, setPayingAppointmentId] = useState<string | null>(null)
  const [cancellingAppointmentId, setCancellingAppointmentId] = useState<string | null>(null)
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
    updateAppointment,
    cancelAppointment,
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

  const localization = useMemo(
    () =>
      resolvePatientLocalization({
        locale,
        careCountry: patient?.careCountry ?? null,
        patientTimeZone: patient?.timezone ?? null,
        walletCurrency: walletSummary?.balance.currency ?? null,
      }),
    [locale, patient?.careCountry, patient?.timezone, walletSummary?.balance.currency],
  )

  const rawWalletCurrency = walletSummary?.balance.currency?.trim().toUpperCase() ?? null
  const currency = isSupportedBillingCurrency(rawWalletCurrency)
    ? rawWalletCurrency
    : localization.currency
  const activeTimeZone = localization.timeZone
  const timeZoneTag = useMemo(
    () => getTimeZoneDisplayTag(new Date(), activeTimeZone),
    [activeTimeZone],
  )

  useEffect(() => {
    let cancelled = false

    const loadPatientContext = async () => {
      try {
        const [data, wallet] = await Promise.all([
          fetchApi<{ role?: string } | null>('/api/auth/me'),
          fetchApi<PatientWalletSummary>('/api/patients/wallet'),
        ])

        if (cancelled || data?.role !== 'patient') {
          return
        }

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

  const counters = useMemo(
    () => computeAppointmentCounters(visibleAppointments),
    [visibleAppointments],
  )

  const filteredAppointments = useMemo(
    () => filterAppointmentsByBucket(visibleAppointments, activeFilter),
    [visibleAppointments, activeFilter],
  )

  const featuredTelemedicineAppointment = useMemo(() => {
    if (!isTelemedicineView) {
      return null
    }

    const joinableAppointments = visibleAppointments.filter(isJoinableTelemedicineAppointment)
    if (joinableAppointments.length === 0) {
      return null
    }

    if (focusAppointmentId) {
      const focused = joinableAppointments.find(
        (appointment) => appointment.id === focusAppointmentId,
      )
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

    return (
      [...joinableAppointments].sort(
        (left, right) =>
          new Date(getAppointmentStartIso(left)).getTime() -
          new Date(getAppointmentStartIso(right)).getTime(),
      )[0] ?? null
    )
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
      const focused = pendingAppointments.find(
        (appointment) => appointment.id === focusAppointmentId,
      )
      if (focused) {
        return focused
      }
    }

    return (
      [...pendingAppointments].sort(
        (left, right) =>
          new Date(getAppointmentStartIso(left)).getTime() -
          new Date(getAppointmentStartIso(right)).getTime(),
      )[0] ?? null
    )
  }, [focusAppointmentId, isTelemedicineView, visibleAppointments])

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
          : 'El turno fue creado, pero no se pudo abrir el checkout. Reintentá desde "Pagar consulta".',
      )
    }
  }

  const handleRescheduleAppointment = async (
    appointmentId: string,
    data: { start_time: string; duration_minutes: number },
  ) => {
    const updated = await updateAppointment(appointmentId, {
      start_time: new Date(data.start_time).toISOString(),
      duration_minutes: data.duration_minutes,
    })
    if (updated) {
      setRescheduleTarget(null)
      setIsModalOpen(false)
      await refreshAppointments()
      setPaymentMessage(
        isPt
          ? 'Horário reagendado com sucesso.'
          : 'Horario reprogramado correctamente.',
      )
    }
  }

  const handleCancelAppointment = async (appointment: AppointmentWithDoctor) => {
    setCancellingAppointmentId(appointment.id)
    setPaymentMessage(null)
    try {
      const ok = await cancelAppointment(appointment.id)
      if (ok) {
        setPaymentMessage(
          isPt
            ? 'Consulta cancelada. Os contadores da sua agenda foram atualizados.'
            : 'Turno cancelado. Los contadores de tu agenda fueron actualizados.',
        )
      }
    } finally {
      setCancellingAppointmentId(null)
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
        isPt
          ? 'Não foi possível iniciar o pagamento da consulta.'
          : 'No se pudo iniciar el pago de la consulta.',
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
          ? 'Complete seu país de atendimento no Perfil antes de adicionar saldo.'
          : 'Completá tu país de atención en Perfil antes de cargar saldo.',
      )
      return
    }
    const amount = parseFloat(topupAmount)
    if (Number.isNaN(amount) || amount <= 0) {
      setTopupError(
        isPt ? 'Informe um valor válido maior que 0.' : 'Ingresá un monto válido mayor a 0.',
      )
      return
    }
    setTopupLoading(true)
    setTopupError(null)
    try {
      const response = await fetchApi<{ checkoutUrl: string }>('/api/patients/wallet/topup', {
        body: { amount },
      })
      if (response?.checkoutUrl) {
        window.location.href = response.checkoutUrl
      } else {
        throw new Error(
          isPt ? 'Não foi possível iniciar o pagamento.' : 'No pudimos iniciar el pago.',
        )
      }
    } catch (err) {
      setTopupError(
        err instanceof Error
          ? err.message
          : isPt
            ? 'Não foi possível iniciar a recarga.'
            : 'No pudimos iniciar la carga.',
      )
    } finally {
      setTopupLoading(false)
    }
  }

  const totalCountLabel = formatPlural(
    locale,
    counters.total,
    isPt
      ? { zero: 'Nenhuma consulta', one: '{n} consulta', other: '{n} consultas' }
      : { zero: 'Sin citas', one: '{n} cita', other: '{n} citas' },
  )

  const featuredSchedule = featuredTelemedicineAppointment
    ? formatAppointmentSchedule(getAppointmentStartIso(featuredTelemedicineAppointment), {
        locale,
        timeZone: activeTimeZone,
        doctorTimeZone: featuredTelemedicineAppointment.doctor?.timezone ?? null,
      })
    : null

  const walletMovements = walletSummary?.movements ?? []

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-[#F8FBFF] text-[#050505]">
        {/* Portal-consistent white + sky header */}
        <section className="border-b border-sky-100 bg-white px-5 pb-8 pt-10 lg:px-12 lg:pt-12">
          <div className="mx-auto max-w-7xl">
            <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <div className="mb-4 flex flex-wrap items-center gap-2 pr-14 sm:pr-0">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-semibold text-[#0369A1]">
                    <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                    {totalCountLabel}
                  </span>
                  <a
                    href="/patients/profile#regional-preferences"
                    className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-[#F8FBFF] px-3 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-[#0369A1] hover:text-[#0369A1]"
                  >
                    <Globe className="h-3.5 w-3.5 text-[#0369A1]" aria-hidden="true" />
                    <span>{timeZoneTag}</span>
                    {currency && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-[#0369A1]">{currency}</span>
                      </>
                    )}
                  </a>
                </div>
                <h1 className="font-heading text-3xl font-bold leading-tight text-[#050505] lg:text-4xl">
                  {isTelemedicineView
                    ? 'Telemedicina'
                    : isPt
                      ? 'Minhas consultas'
                      : 'Mis citas'}
                </h1>
                <p className="mt-2 max-w-xl text-base text-slate-600">
                  {isTelemedicineView
                    ? isPt
                      ? 'Videoconsultas com acesso direto à sala no seu fuso horário.'
                      : 'Videoconsultas con acceso directo a la sala en tu huso horario.'
                    : isPt
                      ? 'Agende, reagende e acompanhe suas consultas com horários e valores claros.'
                      : 'Agendá, reprogramá y seguí tus consultas con horarios y precios claros.'}
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setRescheduleTarget(null)
                  setIsModalOpen(true)
                }}
                className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-full bg-[#0369A1] px-6 py-3 text-sm font-semibold text-white shadow-sm transition-all hover:bg-[#075985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] focus-visible:ring-offset-2 active:scale-[0.98]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {isTelemedicineView
                  ? isPt
                    ? 'Nova videoconsulta'
                    : 'Nueva videoconsulta'
                  : isPt
                    ? 'Nova consulta'
                    : 'Nueva cita'}
              </button>
            </div>
          </div>
        </section>

        <div className="mx-auto max-w-7xl px-5 pb-32 pt-6 lg:px-12">
          {paymentMessage && (
            <section
              role="status"
              className="mb-6 rounded-2xl border border-sky-200 bg-white px-5 py-4 text-sm text-slate-700 shadow-xs"
            >
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-[#0369A1] ring-1 ring-sky-200">
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <div>
                  <p className="font-semibold text-[#050505]">
                    {isPt ? 'Atualização da agenda' : 'Actualización de agenda'}
                  </p>
                  <p className="mt-1 leading-relaxed">{paymentMessage}</p>
                </div>
              </div>
            </section>
          )}

          {/* Wallet card + expandable transaction history in original currencies */}
          {walletSummary && !isTelemedicineView && (
            <section className="mb-6 overflow-hidden rounded-2xl border border-sky-200 bg-white p-5 shadow-xs">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3.5">
                  <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-[#0369A1] ring-1 ring-sky-200">
                    {walletSummary.balance.available_credit_cents > 0 ? (
                      <ShieldCheck className="h-5 w-5" />
                    ) : (
                      <CreditCard className="h-5 w-5" />
                    )}
                  </div>
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#0369A1]">
                      Saldo AutaMedica
                    </p>
                    <h2 className="mt-1 text-xl font-bold tracking-tight text-[#050505]">
                      {currency
                        ? `${formatMoneyFromCents(
                            walletSummary.balance.available_credit_cents,
                            currency,
                            locale,
                            { allowZero: true },
                          )} ${isPt ? 'disponíveis' : 'disponibles'}`
                        : isPt
                          ? 'Moeda da carteira pendente'
                          : 'Moneda de billetera pendiente'}
                    </h2>
                    <p className="mt-1 max-w-xl text-sm leading-relaxed text-slate-600">
                      {walletSummary.balance.available_credit_cents > 0
                        ? isPt
                          ? 'Seu saldo é aplicado automaticamente ao confirmar sua próxima consulta elegível.'
                          : 'Tu saldo se aplica automáticamente al confirmar tu próxima consulta elegible.'
                        : isPt
                          ? 'Adicione saldo na moeda do seu país de atendimento para agendar consultas na hora.'
                          : 'Cargá saldo en la moneda de tu país de atención para agendar turnos al instante.'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {walletMovements.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowWalletHistory((prev) => !prev)}
                      aria-expanded={showWalletHistory}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-sky-200 bg-white px-4 py-2 text-xs font-semibold text-[#0369A1] transition-colors hover:bg-sky-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1]"
                    >
                      <History className="h-3.5 w-3.5" aria-hidden="true" />
                      {isPt ? 'Histórico' : 'Historial'}
                      {showWalletHistory ? (
                        <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsTopupModalOpen(true)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#0369A1] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#075985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] focus-visible:ring-offset-2"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    {walletSummary.balance.available_credit_cents > 0
                      ? isPt
                        ? 'Adicionar mais'
                        : 'Cargar más'
                      : isPt
                        ? 'Adicionar saldo'
                        : 'Cargar saldo'}
                  </button>
                </div>
              </div>

              {showWalletHistory && walletMovements.length > 0 && (
                <div className="mt-4 border-t border-sky-100 pt-4">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-600">
                    {isPt
                      ? 'Movimentações recentes (moeda original da transação)'
                      : 'Movimientos recientes (moneda original de la transacción)'}
                  </p>
                  <ul className="divide-y divide-sky-100">
                    {walletMovements.slice(0, 8).map((movement) => {
                      const isDebit =
                        movement.amount_cents < 0 ||
                        movement.kind === 'debit' ||
                        movement.kind === 'appointment_payment' ||
                        movement.kind === 'lock'
                      const sign = movement.amount_cents === 0 ? '' : isDebit ? '−' : '+'
                      return (
                        <li
                          key={movement.id}
                          className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                        >
                          <div>
                            <p className="font-medium text-[#050505]">
                              {movement.reason || getMovementKindLabel(movement.kind, isPt)}
                            </p>
                            <p className="text-xs text-slate-600">
                              {formatLocalDate(
                                locale,
                                movement.created_at,
                                {
                                  day: '2-digit',
                                  month: 'short',
                                  year: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                },
                                activeTimeZone,
                              )}
                            </p>
                          </div>
                          <span className={`font-semibold ${isDebit ? 'text-slate-800' : 'text-[#075985]'}`}>
                            {sign}
                            {formatMoneyFromCents(
                              Math.abs(movement.amount_cents),
                              movement.currency,
                              locale,
                              { allowZero: true },
                            )}
                          </span>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}
            </section>
          )}

          {/* Telemedicine hero focus card */}
          {isTelemedicineView && (
            <section className="mb-8 overflow-hidden rounded-3xl border border-sky-200 bg-white p-6 text-[#050505] shadow-xs">
              <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
                <div className="max-w-2xl">
                  <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#0369A1]">
                    {isPt ? 'Acesso direto' : 'Acceso directo'}
                  </p>
                  <h2 className="font-heading mt-2 text-2xl font-bold tracking-tight">
                    {isPt
                      ? 'Entre na sua videoconsulta por aqui'
                      : 'Entrá a tu videoconsulta desde acá'}
                  </h2>
                  <p className="mt-2 text-sm text-slate-600">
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
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#0369A1] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#075985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] focus-visible:ring-offset-2 disabled:cursor-wait disabled:bg-slate-200 disabled:text-slate-600"
                  >
                    {joiningAppointmentId === featuredTelemedicineAppointment.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Video className="h-4 w-4" />
                    )}
                    {joiningAppointmentId === featuredTelemedicineAppointment.id
                      ? isPt
                        ? 'Abrindo sala...'
                        : 'Abriendo sala...'
                      : isPt
                        ? 'Entrar na videochamada'
                        : 'Entrar a la videollamada'}
                  </button>
                ) : pendingPaymentTelemedicineAppointment ? (
                  <button
                    type="button"
                    onClick={() => void handlePayAppointment(pendingPaymentTelemedicineAppointment)}
                    disabled={payingAppointmentId === pendingPaymentTelemedicineAppointment.id}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#0369A1] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#075985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] focus-visible:ring-offset-2 disabled:cursor-wait disabled:bg-slate-200 disabled:text-slate-600"
                  >
                    {payingAppointmentId === pendingPaymentTelemedicineAppointment.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CreditCard className="h-4 w-4" />
                    )}
                    {payingAppointmentId === pendingPaymentTelemedicineAppointment.id
                      ? isPt
                        ? 'Abrindo pagamento...'
                        : 'Abriendo pago...'
                      : isPt
                        ? 'Pagar consulta segura'
                        : 'Pagar consulta segura'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setRescheduleTarget(null)
                      setIsModalOpen(true)
                    }}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-sky-300 bg-sky-50 px-5 py-3 text-sm font-semibold text-[#0369A1] transition hover:bg-sky-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1]"
                  >
                    <Plus className="h-4 w-4" />
                    {isPt ? 'Agendar videoconsulta' : 'Agendar videoconsulta'}
                  </button>
                )}
              </div>

              {featuredTelemedicineAppointment && featuredSchedule ? (
                <div className="mt-6 grid gap-4 rounded-2xl border border-sky-200 bg-sky-50/60 p-5 sm:grid-cols-4">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                      {isPt ? 'Profissional' : 'Profesional'}
                    </p>
                    <p className="mt-1 text-sm font-semibold text-[#050505]">
                      {featuredTelemedicineAppointment.doctor
                        ? `Dr. ${featuredTelemedicineAppointment.doctor.first_name ?? ''} ${featuredTelemedicineAppointment.doctor.last_name ?? ''}`.trim()
                        : isPt
                          ? 'Profissional atribuído'
                          : 'Profesional asignado'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                      {isPt ? 'Data' : 'Fecha'}
                    </p>
                    <p className="mt-1 text-sm font-semibold capitalize text-[#050505]">
                      {featuredSchedule.relativeDay.label
                        ? `${featuredSchedule.relativeDay.label}, ${featuredSchedule.dateLabel}`
                        : featuredSchedule.dateLabel}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                      {isPt ? 'Horário' : 'Hora'}
                    </p>
                    <p className="mt-1 text-sm font-semibold text-[#050505]">
                      {featuredSchedule.timeLabel}{' '}
                      <span className="text-xs font-medium text-[#075985]">
                        ({featuredSchedule.timeZoneLabel})
                      </span>
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Valor
                    </p>
                    <p className="mt-1 text-sm font-semibold text-[#050505]">
                      {formatMoneyFromCents(
                        featuredTelemedicineAppointment.payment?.amount_cents ??
                          featuredTelemedicineAppointment.doctor?.consultation_fee,
                        featuredTelemedicineAppointment.payment?.currency ??
                          featuredTelemedicineAppointment.doctor?.currency ??
                          currency,
                        locale,
                      )}
                    </p>
                  </div>
                </div>
              ) : pendingPaymentTelemedicineAppointment ? (
                <div className="mt-6 overflow-hidden rounded-2xl border border-sky-200 bg-[#F8FBFF]">
                  <div className="grid gap-5 p-5 sm:grid-cols-[1.2fr_0.8fr] sm:items-center">
                    <div className="flex items-start gap-4">
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white text-[#0369A1] ring-1 ring-sky-200">
                        <CreditCard className="h-6 w-6" />
                      </div>
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#0369A1]">
                          {isPt ? 'Pagamento pendente' : 'Pago pendiente'}
                        </p>
                        <h3 className="mt-1 text-lg font-bold text-[#050505]">
                          {isPt ? 'Confirme sua consulta AutaMedica' : 'Confirmá tu consulta AutaMedica'}
                        </h3>
                        <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-700">
                          {isPt
                            ? 'Conclua o pagamento para confirmar a consulta. A revisão de encerramento já está incluída.'
                            : 'Completá el pago para confirmar el turno. La revisión de cierre ya está incluida.'}
                        </p>
                      </div>
                    </div>
                    <div className="rounded-2xl border border-sky-200 bg-white p-4">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                        Total
                      </p>
                      <p className="mt-1 text-2xl font-bold text-[#050505]">
                        {formatMoneyFromCents(
                          pendingPaymentTelemedicineAppointment.payment?.amount_cents ??
                            pendingPaymentTelemedicineAppointment.doctor?.consultation_fee,
                          pendingPaymentTelemedicineAppointment.payment?.currency ??
                            pendingPaymentTelemedicineAppointment.doctor?.currency ??
                            currency,
                          locale,
                        )}
                      </p>
                      <p className="mt-2 text-xs text-slate-600">
                        {isPt ? 'Profissional:' : 'Profesional:'}{' '}
                        {pendingPaymentTelemedicineAppointment.doctor
                          ? `Dr. ${pendingPaymentTelemedicineAppointment.doctor.first_name ?? ''} ${pendingPaymentTelemedicineAppointment.doctor.last_name ?? ''}`.trim()
                          : isPt
                            ? 'Profissional atribuído'
                            : 'Profesional asignado'}
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="mt-6 rounded-2xl border border-dashed border-sky-300 bg-sky-50/50 p-5">
                  <p className="text-sm text-slate-600">
                    {isPt
                      ? 'Você ainda não tem uma videoconsulta ativa ou próxima para abrir diretamente por aqui.'
                      : 'Todavía no tenés una videoconsulta activa o próxima para abrir directo desde acá.'}
                  </p>
                </div>
              )}
            </section>
          )}

          {/* Filterable Stat Cards — every counter matches exact bucket length */}
          <div
            className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4"
            role="region"
            aria-label={isPt ? 'Filtros e contadores de consultas' : 'Filtros y contadores de citas'}
          >
            <StatCard
              icon={Layers}
              label={isPt ? 'Todas' : 'Todas'}
              value={counters.total}
              active={activeFilter === 'all'}
              onClick={() => setActiveFilter('all')}
            />
            <StatCard
              icon={Calendar}
              label={isPt ? 'Próximas' : 'Próximas'}
              value={counters.upcoming}
              active={activeFilter === 'upcoming'}
              onClick={() =>
                setActiveFilter((prev) => (prev === 'upcoming' ? 'all' : 'upcoming'))
              }
            />
            <StatCard
              icon={isTelemedicineView ? Radio : CheckCircle}
              label={
                isTelemedicineView
                  ? isPt
                    ? 'Ao vivo'
                    : 'En vivo'
                  : isPt
                    ? 'Concluídas'
                    : 'Completadas'
              }
              value={isTelemedicineView ? counters.live : counters.completed}
              active={activeFilter === (isTelemedicineView ? 'live' : 'completed')}
              onClick={() => {
                const target: AppointmentFilterBucket = isTelemedicineView ? 'live' : 'completed'
                setActiveFilter((prev) => (prev === target ? 'all' : target))
              }}
            />
            <StatCard
              icon={isTelemedicineView ? CheckCircle : XCircle}
              label={
                isTelemedicineView
                  ? isPt
                    ? 'Concluídas'
                    : 'Completadas'
                  : isPt
                    ? 'Canceladas'
                    : 'Canceladas'
              }
              value={isTelemedicineView ? counters.completed : counters.cancelled}
              active={activeFilter === (isTelemedicineView ? 'completed' : 'cancelled')}
              onClick={() => {
                const target: AppointmentFilterBucket = isTelemedicineView
                  ? 'completed'
                  : 'cancelled'
                setActiveFilter((prev) => (prev === target ? 'all' : target))
              }}
            />
          </div>

          {((!isTelemedicineView && counters.live > 0) || counters.missed > 0) && (
            <div className="-mt-4 mb-6 flex flex-wrap items-center gap-2">
              {!isTelemedicineView && counters.live > 0 && (
                <button
                  type="button"
                  aria-pressed={activeFilter === 'live'}
                  onClick={() => setActiveFilter((prev) => (prev === 'live' ? 'all' : 'live'))}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] ${
                    activeFilter === 'live'
                      ? 'border-[#0369A1] bg-[#0369A1] text-white'
                      : 'border-sky-200 bg-white text-[#0369A1] hover:bg-sky-50'
                  }`}
                >
                  <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {isPt ? 'Em andamento' : 'En curso'} ({counters.live})
                  </span>
                </button>
              )}
              {counters.missed > 0 && (
                <button
                  type="button"
                  aria-pressed={activeFilter === 'missed'}
                  onClick={() => setActiveFilter((prev) => (prev === 'missed' ? 'all' : 'missed'))}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] ${
                    activeFilter === 'missed'
                      ? 'border-[#0369A1] bg-[#0369A1] text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <History className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {isPt ? 'Não realizadas / Faltas' : 'No realizadas / Ausencias'} ({counters.missed})
                  </span>
                </button>
              )}
            </div>
          )}

          {/* Error */}
          {(joinError || error) && (
            <div role="alert" className="mb-6 rounded-xl border border-rose-300 bg-rose-50 p-4">
              <p className="text-sm font-medium text-rose-800">{String(joinError ?? error)}</p>
            </div>
          )}

          {/* Content */}
          {loading && visibleAppointments.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-sky-100 bg-white py-20">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-sky-200 border-t-[#0369A1]" />
              <p className="mt-4 text-sm text-slate-600">
                {isTelemedicineView
                  ? isPt
                    ? 'Carregando videoconsultas...'
                    : 'Cargando videoconsultas...'
                  : isPt
                    ? 'Carregando consultas...'
                    : 'Cargando citas...'}
              </p>
            </div>
          ) : visibleAppointments.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-sky-300 bg-white py-20 text-center">
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-sky-50 text-[#0369A1]">
                <CalendarPlus className="h-7 w-7" />
              </div>
              <h3 className="font-heading text-lg font-semibold text-[#050505]">
                {isTelemedicineView
                  ? isPt
                    ? 'Sem videoconsultas agendadas'
                    : 'Sin videoconsultas programadas'
                  : isPt
                    ? 'Sem consultas agendadas'
                    : 'Sin citas programadas'}
              </h3>
              <p className="mt-1 max-w-sm text-sm text-slate-600">
                {isTelemedicineView
                  ? isPt
                    ? 'Agende sua primeira consulta online com um profissional de saúde verificado.'
                    : 'Agendá tu primera consulta online con un profesional de salud verificado.'
                  : isPt
                    ? 'Agende sua primeira consulta com um profissional de saúde verificado.'
                    : 'Agendá tu primera consulta con un profesional de salud verificado.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setRescheduleTarget(null)
                  setIsModalOpen(true)
                }}
                className="mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#0369A1] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-all hover:bg-[#075985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] focus-visible:ring-offset-2 active:scale-[0.98]"
              >
                <Plus className="h-4 w-4" />
                {isTelemedicineView
                  ? isPt
                    ? 'Agendar videoconsulta'
                    : 'Agendar videoconsulta'
                  : isPt
                    ? 'Agendar consulta'
                    : 'Agendar cita'}
              </button>
            </div>
          ) : filteredAppointments.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-sky-200 bg-white px-6 py-16 text-center">
              <p className="text-base font-semibold text-[#050505]">
                {isPt
                  ? 'Nenhuma consulta neste filtro.'
                  : 'No hay citas en este filtro.'}
              </p>
              <button
                type="button"
                onClick={() => setActiveFilter('all')}
                className="mt-4 inline-flex min-h-[44px] items-center rounded-full border border-sky-300 bg-sky-50 px-5 py-2 text-sm font-semibold text-[#0369A1] transition-colors hover:bg-sky-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1]"
              >
                {isPt ? 'Ver todas as consultas' : 'Ver todas las citas'}
              </button>
            </div>
          ) : (
            <AppointmentsTable
              appointments={filteredAppointments}
              locale={locale}
              timeZone={activeTimeZone}
              patientCurrency={currency}
              reviewedAppointmentIds={reviewedAppointmentIds}
              onReviewClick={(apt) => setReviewTarget(apt)}
              onJoinTelemedicine={(appointment) => void handleJoinTelemedicine(appointment)}
              onPayAppointment={(appointment) => void handlePayAppointment(appointment)}
              onRescheduleAppointment={(appointment) => {
                setRescheduleTarget(appointment)
                setIsModalOpen(true)
              }}
              onCancelAppointment={(appointment) => void handleCancelAppointment(appointment)}
              payingAppointmentId={payingAppointmentId}
              joiningAppointmentId={joiningAppointmentId}
              cancellingAppointmentId={cancellingAppointmentId}
              walletSummary={walletSummary}
            />
          )}
        </div>

        <CreateAppointmentModal
          isOpen={isModalOpen}
          onClose={() => {
            setIsModalOpen(false)
            setInitialDoctorId(undefined)
            setRescheduleTarget(null)
          }}
          onSubmit={handleCreateAppointment}
          onReschedule={handleRescheduleAppointment}
          rescheduleAppointment={rescheduleTarget}
          initialDoctorId={initialDoctorId}
          patientTimeZone={activeTimeZone}
          patientCurrency={currency}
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
            <div
              onClick={() => {
                if (!topupLoading) setIsTopupModalOpen(false)
              }}
              className="absolute inset-0 bg-slate-950/45 backdrop-blur-xs transition-opacity"
            />

            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="wallet-topup-title"
              className="relative w-full max-w-md overflow-hidden rounded-3xl border border-sky-100 bg-white p-6 shadow-2xl transition-all"
            >
              <h3
                id="wallet-topup-title"
                className="mb-2 text-xl font-bold tracking-tight text-[#050505]"
              >
                {isPt ? 'Adicionar Saldo AutaMedica' : 'Cargar Saldo AutaMedica'}
              </h3>
              <p className="mb-6 text-sm text-slate-600">
                {isPt
                  ? 'Informe o valor e escolha o meio de pagamento na próxima etapa.'
                  : 'Ingresá el monto y elegí el medio de pago en el siguiente paso.'}
              </p>

              <form onSubmit={handleTopup} className="space-y-4">
                {!currency ? (
                  <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm text-[#075985]">
                    {isPt
                      ? 'Não foi possível verificar a moeda da carteira. Defina seu país de atendimento no Perfil antes de adicionar saldo.'
                      : 'No se pudo verificar la moneda de la billetera. Definí tu país de atención en Perfil antes de cargar saldo.'}
                  </div>
                ) : (
                  <div>
                    <label
                      htmlFor="topupAmount"
                      className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-600"
                    >
                      {isPt ? `Valor para adicionar (${currency})` : `Monto a cargar (${currency})`}
                    </label>
                    <div className="relative overflow-hidden rounded-2xl border border-sky-200 bg-[#F8FBFF] focus-within:border-[#0369A1] focus-within:ring-2 focus-within:ring-[#0369A1]/20">
                      <span className="absolute left-4 top-1/2 -translate-y-1/2 font-semibold text-slate-600">
                        {currency === 'BRL' ? 'R$' : '$'}
                      </span>
                      <input
                        type="number"
                        id="topupAmount"
                        value={topupAmount}
                        onChange={(e) => setTopupAmount(e.target.value)}
                        placeholder={isPt ? 'Valor' : 'Monto'}
                        min="1"
                        required
                        disabled={topupLoading}
                        className="w-full bg-transparent py-3 pl-11 pr-16 text-lg font-semibold text-[#050505] placeholder-slate-500 focus:outline-none"
                      />
                      <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold text-[#0369A1]">
                        {currency}
                      </span>
                    </div>
                  </div>
                )}

                {topupError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs font-medium text-rose-800"
                  >
                    {topupError}
                  </div>
                )}

                <div className="flex items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsTopupModalOpen(false)}
                    disabled={topupLoading}
                    className="flex-1 min-h-[44px] rounded-full border border-sky-200 bg-white py-2.5 text-sm font-semibold text-[#0369A1] transition-colors hover:bg-sky-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] disabled:border-slate-300 disabled:bg-slate-100 disabled:text-slate-600"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={topupLoading || !currency}
                    className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-full bg-[#0369A1] py-2.5 text-sm font-semibold text-white shadow-sm transition-all hover:bg-[#075985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] focus-visible:ring-offset-2 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-600"
                  >
                    {topupLoading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        {isPt ? 'Iniciando...' : 'Iniciando...'}
                      </>
                    ) : isPt ? (
                      'Adicionar'
                    ) : (
                      'Cargar'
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
