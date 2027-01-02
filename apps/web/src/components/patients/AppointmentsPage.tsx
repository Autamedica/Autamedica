'use client'

import { patientErrorMessage } from '@/i18n/patient-errors'
import { useEffect, useMemo, useRef, useState } from 'react'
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
  Plus,
  Radio,
  ShieldCheck,
  Video,
  XCircle,
} from 'lucide-react'
import {
  BadgeAM,
  ButtonAM,
  CardAM,
  EmptyState,
  MotionFeedbackContainer,
  MotionProvider,
  MotionStatePanel,
  StateFeedback,
} from '@/components/ui'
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
  getClientBrowserTimeZone,
  getTimeZoneDisplayTag,
  resolvePatientLocalization,
} from '@/i18n/patient-localization'
import { formatMoneyFromCents, isSupportedBillingCurrency } from '@/lib/payments/money'
import {
  computeAppointmentCounters,
  filterAppointmentsByBucket,
  isAppointmentPastDue,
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

type PaymentConfirmationMode = 'wallet_full' | 'mixed' | 'external'

interface PaymentConfirmationState {
  appointment: AppointmentWithDoctor
  amountCents: number | null
  currency: string | null
  walletAvailableCents: number | null
  mode: PaymentConfirmationMode
  error: string | null
}

const SUPPORT_EMAIL = 'soporte@autamedica.com'

function getMovementKindLabel(kind: string, isPt: boolean): string {
  switch (kind) {
    case 'topup':
    case 'credit':
      return isPt ? 'Recarga de saldo' : 'Carga de saldo'
    case 'debit':
    case 'appointment_payment':
      return isPt ? 'Pagamento de consulta' : 'Pago de consulta'
    case 'refund':
    case 'refund_credit':
    case 'release':
      return isPt ? 'Reembolso / estorno' : 'Reembolso / reintegro'
    case 'credit_grant':
      return isPt ? 'Crédito em saldo' : 'Crédito en saldo'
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
  iconTone = 'text-[var(--au-icon-rx,#0ea5e9)] bg-[var(--au-sky-subtle,#f0f9ff)] ring-[var(--au-sky-border,#bae6fd)]',
  onClick,
}: {
  icon: typeof Calendar
  label: string
  value: number
  active: boolean
  iconTone?: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`au-interactive group relative flex min-h-[76px] w-full items-center gap-3.5 overflow-hidden rounded-2xl border p-4 text-left transition-all duration-200 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2 ${
        active
          ? 'border-[var(--au-brand-primary,#0ea5e9)] bg-[var(--au-sky-subtle,#f0f9ff)] shadow-sm'
          : 'border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] shadow-[var(--au-elevation-card)] hover:border-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-surface)]'
      }`}
    >
      <div
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors motion-reduce:transition-none ${
          active
            ? 'bg-[var(--au-brand-primary,#0ea5e9)] text-[var(--au-brand-on-primary,#050505)]'
            : `ring-1 ${iconTone}`
        }`}
      >
        <Icon className="h-5 w-5" aria-hidden="true" />
      </div>
      <div className="min-w-0">
        <p className="truncate text-xs font-semibold uppercase tracking-wide text-[var(--au-text-muted)]">
          {label}
        </p>
        <p className="text-2xl font-bold tabular-nums tracking-tight text-[var(--au-text-primary)]">{value}</p>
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
  const [paymentConfirmation, setPaymentConfirmation] = useState<PaymentConfirmationState | null>(null)
  const [confirmingPayment, setConfirmingPayment] = useState(false)
  const confirmingPaymentRef = useRef(false)
  const [cancellingAppointmentId, setCancellingAppointmentId] = useState<string | null>(null)
  const [isTopupModalOpen, setIsTopupModalOpen] = useState(false)
  const [topupAmount, setTopupAmount] = useState('')
  const [topupLoading, setTopupLoading] = useState(false)
  const [topupError, setTopupError] = useState<string | null>(null)
  const [browserTimeZone, setBrowserTimeZone] = useState<string | null>(null)

  useEffect(() => {
    setBrowserTimeZone(getClientBrowserTimeZone())
  }, [])

  const {
    appointments,
    loading,
    error,
    createAppointment,
    createAppointmentPayment,
    updateAppointment,
    cancelAppointment,
    refreshAppointments,
  } = useAppointments(locale)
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
  } = useReviews(locale)

  const localization = useMemo(
    () =>
      resolvePatientLocalization({
        locale,
        careCountry: patient?.careCountry ?? null,
        patientTimeZone: patient?.timezone ?? null,
        browserTimeZone,
        walletCurrency: walletSummary?.balance.currency ?? null,
      }),
    [locale, patient?.careCountry, patient?.timezone, browserTimeZone, walletSummary?.balance.currency],
  )

  const currency = localization.currency
  const rawWalletCurrency = walletSummary?.balance.currency?.trim().toUpperCase() ?? null
  const walletBalanceCurrency = isSupportedBillingCurrency(rawWalletCurrency)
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
      if (params.get('action') === 'new') params.delete('action')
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
    const returnedAppointmentId = params.get('appointmentId')

    if (!paymentStatus) return

    const reconcileReturnedAppointment = async () => {
      if (!returnedAppointmentId) {
        await refreshAppointments()
        return
      }
      try {
        const verified = await fetchApi<{
          status: string
          walletAppliedCents?: number
          walletReleased?: boolean
        }>(`/api/patients/appointments/${encodeURIComponent(returnedAppointmentId)}/payment`)
        if (verified?.status === 'approved') {
          setPaymentMessage(
            isPt
              ? 'Pagamento confirmado! Sua consulta já está confirmada na agenda.'
              : '¡Pago confirmado! Tu turno ya quedó confirmado en tu agenda.',
          )
        } else if (verified?.walletReleased) {
          setPaymentMessage(
            isPt
              ? 'O pagamento externo não foi concluído e o saldo reservado foi devolvido à sua carteira. Você pode tentar novamente.'
              : 'El pago externo no se completó y el saldo reservado volvió a tu billetera. Podés reintentar sin perder el turno.',
          )
        }
      } catch {
        // Backup reconciliation is best-effort; refreshAppointments still reflects persisted status.
      } finally {
        await refreshAppointments()
        void fetchApi<PatientWalletSummary>('/api/patients/wallet')
          .then(setWalletSummary)
          .catch(() => {})
      }
    }

    if (paymentStatus === 'success') {
      setPaymentMessage(
        isPt
          ? 'Estamos confirmando seu pagamento. A consulta será atualizada em alguns segundos.'
          : 'Estamos confirmando tu pago. El turno se actualiza en unos segundos.',
      )
      void reconcileReturnedAppointment()
    } else if (paymentStatus === 'pending') {
      setPaymentMessage(
        isPt
          ? 'Seu pagamento ficou pendente. Assim que for aprovado, a consulta será confirmada.'
          : 'Tu pago quedó pendiente. Apenas se acredite, la consulta se confirma.',
      )
      void reconcileReturnedAppointment()
    } else if (paymentStatus === 'failure') {
      setPaymentMessage(
        isPt
          ? 'Não foi possível concluir o pagamento. Se havia saldo reservado, ele será liberado para tentar novamente.'
          : 'No se pudo completar el pago. Si había saldo reservado, se libera para que puedas reintentar.',
      )
      void reconcileReturnedAppointment()
    }

    params.delete('payment')
    params.delete('appointmentId')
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
      (appointment) =>
        appointment.status === 'payment_pending' && !isAppointmentPastDue(appointment),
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

  // Issue #1570: "Continuar al pago" only reaches this final review. It never
  // debits the prepaid balance; the debit happens solely from the explicit
  // confirm button below (and the server independently refuses to debit
  // without that same confirmation flag).
  const openPaymentConfirmation = async (appointment: AppointmentWithDoctor) => {
    const amountCents =
      appointment.payment?.amount_cents ?? appointment.doctor?.consultation_fee ?? null
    const chargeCurrency =
      appointment.payment?.currency ?? appointment.doctor?.currency ?? currency ?? null

    let walletAvailableCents: number | null =
      walletSummary?.balance.available_credit_cents ?? null
    let walletCurrency: string | null = walletSummary?.balance.currency ?? null
    try {
      const freshWallet = await fetchApi<PatientWalletSummary>('/api/patients/wallet')
      if (freshWallet) {
        setWalletSummary(freshWallet)
        walletAvailableCents = freshWallet.balance.available_credit_cents
        walletCurrency = freshWallet.balance.currency
      }
    } catch {
      // Fall back to the last known balance; the server still gates the debit
      // behind the explicit confirmation flag sent from the modal.
    }

    const walletMatchesChargeCurrency =
      !chargeCurrency ||
      !walletCurrency ||
      walletCurrency.trim().toUpperCase() === chargeCurrency.trim().toUpperCase()
    const mode: PaymentConfirmationMode =
      amountCents != null &&
      walletAvailableCents != null &&
      walletMatchesChargeCurrency &&
      walletAvailableCents >= amountCents
        ? 'wallet_full'
        : amountCents != null &&
            walletAvailableCents != null &&
            walletAvailableCents > 0 &&
            walletMatchesChargeCurrency
          ? 'mixed'
          : 'external'

    setPaymentConfirmation({
      appointment,
      amountCents,
      currency: chargeCurrency,
      walletAvailableCents,
      mode,
      error: null,
    })
  }

  const handleConfirmPayment = async () => {
    if (!paymentConfirmation || confirmingPaymentRef.current) return
    const { appointment, amountCents, currency: chargeCurrency } = paymentConfirmation
    confirmingPaymentRef.current = true
    setConfirmingPayment(true)
    setPayingAppointmentId(appointment.id)
    setPaymentConfirmation((prev) => (prev ? { ...prev, error: null } : prev))
    try {
      const payment = await createAppointmentPayment(appointment.id, {
        expectedAmountCents: amountCents,
        expectedCurrency: chargeCurrency,
        confirmWalletDebit: true,
      })
      if (payment?.status === 'covered_by_credit') {
        setPaymentConfirmation(null)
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
      if (payment?.status === 'confirmation_required') {
        setPaymentConfirmation((prev) =>
          prev
            ? {
                ...prev,
                error: isPt
                  ? `Seu saldo ainda não cobre o valor. Não debitamos nada: recarregue o saldo ou continue com cartão.`
                  : 'Tu saldo todavía no cubre el importe. No debitamos nada: recargá saldo o continuá con tarjeta.',
              }
            : prev,
        )
        return
      }
      setPaymentConfirmation((prev) =>
        prev
          ? {
              ...prev,
              error: isPt
                ? `Não foi possível iniciar o pagamento e nada foi debitado do seu saldo. Tente novamente; se persistir, escreva para ${SUPPORT_EMAIL}.`
                : `No se pudo iniciar el pago y no se debitó nada de tu saldo. Podés reintentar; si persiste, escribí a ${SUPPORT_EMAIL}.`,
            }
          : prev,
      )
    } finally {
      confirmingPaymentRef.current = false
      setConfirmingPayment(false)
      setPayingAppointmentId(null)
    }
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
      await openPaymentConfirmation(newAppointment)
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
      const result = await cancelAppointment(appointment.id)
      if (result.ok) {
        if (result.walletRestoredCents != null && result.walletRestoredCents > 0) {
          setPaymentMessage(
            isPt
              ? `Consulta cancelada. Devolvemos ${formatMoneyFromCents(result.walletRestoredCents, result.currency ?? currency, locale)} à sua carteira.`
              : `Turno cancelado. Restituimos ${formatMoneyFromCents(result.walletRestoredCents, result.currency ?? currency, locale)} a tu saldo.`,
          )
        } else if (result.walletRestitutionStatus === 'outside_free_window') {
          setPaymentMessage(
            isPt
              ? `Consulta cancelada. O reembolso automático não se aplica fora do prazo de cancelamento gratuito (24h). Escreva para ${SUPPORT_EMAIL} para revisar seu caso.`
              : `Turno cancelado. El reintegro automático no aplica fuera del plazo de cancelación sin costo (24h). Escribí a ${SUPPORT_EMAIL} para revisar tu caso.`,
          )
        } else {
          setPaymentMessage(
            isPt
              ? 'Consulta cancelada. Os contadores da sua agenda foram atualizados.'
              : 'Turno cancelado. Los contadores de tu agenda fueron actualizados.',
          )
        }
        void fetchApi<PatientWalletSummary>('/api/patients/wallet')
          .then(setWalletSummary)
          .catch(() => {})
      } else {
        setPaymentMessage(
          isPt
            ? `Não foi possível cancelar a consulta. Se o turno continuar ativo, escreva para ${SUPPORT_EMAIL} informando a data e o horário; nenhum valor novo foi debitado.`
            : `No se pudo cancelar el turno. Si el turno sigue activo, escribí a ${SUPPORT_EMAIL} con la fecha y el horario; no se debitó ningún monto nuevo.`,
        )
        await refreshAppointments()
      }
    } finally {
      setCancellingAppointmentId(null)
    }
  }

  const handlePayAppointment = async (appointment: AppointmentWithDoctor) => {
    setPaymentMessage(null)
    await openPaymentConfirmation(appointment)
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
        body: { amount, currency },
      })
      if (response?.checkoutUrl) {
        window.location.href = response.checkoutUrl
      } else {
        setTopupError(isPt ? 'Não foi possível iniciar o pagamento.' : 'No pudimos iniciar el pago.')
      }
    } catch (err) {
      setTopupError(patientErrorMessage(err, locale,
        isPt ? 'Não foi possível iniciar a recarga.' : 'No pudimos iniciar la carga.',
      ))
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
      <MotionProvider>
        <div className="min-h-screen bg-[var(--au-surface)] text-[var(--au-text-primary)]">
          {/* Portal-consistent white + sky header */}
          <section className="border-b border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] px-5 pb-8 pt-10 lg:px-12 lg:pt-12">
            <div className="mx-auto max-w-7xl">
              <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <div className="mb-4 flex flex-wrap items-center gap-2 pr-14 sm:pr-0">
                    <BadgeAM variant="primary" size="md">
                      <Calendar className="h-3.5 w-3.5 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />
                      {totalCountLabel}
                    </BadgeAM>
                    <a
                      href="/patients/profile#regional-preferences"
                      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-surface)] px-3 py-1 text-xs font-medium text-[var(--au-text-secondary)] transition-colors motion-reduce:transition-none hover:border-[var(--au-brand-primary,#0ea5e9)] hover:text-[var(--au-text-primary)]"
                    >
                      <Globe className="h-3.5 w-3.5 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />
                      <span>{timeZoneTag}</span>
                      {currency && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-[var(--au-text-primary)]">{currency}</span>
                        </>
                      )}
                    </a>
                  </div>
                  <h1 className="font-heading text-3xl font-bold leading-tight text-[var(--au-text-primary)] lg:text-4xl">
                    {isTelemedicineView
                      ? 'Telemedicina'
                      : isPt
                        ? 'Minhas consultas'
                        : 'Mis citas'}
                  </h1>
                  <p className="mt-2 max-w-xl text-base text-[var(--au-text-muted)]">
                    {isTelemedicineView
                      ? isPt
                        ? 'Videoconsultas com acesso direto à sala no seu fuso horário.'
                        : 'Videoconsultas con acceso directo a la sala en tu huso horario.'
                      : isPt
                        ? 'Agende, reagende e acompanhe suas consultas com horários e valores claros.'
                        : 'Agendá, reprogramá y seguí tus consultas con horarios y precios claros.'}
                  </p>
                </div>

                <ButtonAM
                  type="button"
                  variant="primary"
                  size="lg"
                  onClick={() => {
                    setRescheduleTarget(null)
                    setIsModalOpen(true)
                  }}
                  icon={<Plus className="h-4 w-4" aria-hidden="true" />}
                  className="shrink-0 rounded-full px-6 text-sm"
                >
                  {isTelemedicineView
                    ? isPt
                      ? 'Nova videoconsulta'
                      : 'Nueva videoconsulta'
                    : isPt
                      ? 'Nova consulta'
                      : 'Nueva cita'}
                </ButtonAM>
              </div>
            </div>
          </section>

          <div className="mx-auto max-w-7xl px-5 pb-32 pt-6 lg:px-12">
            {paymentMessage && (
              <MotionFeedbackContainer role="status" ariaLive="polite" className="mb-6">
                <CardAM variant="default" padding="md" className="text-sm text-[var(--au-text-secondary)]">
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--au-success-surface)] text-[var(--au-icon-success,#00a846)] ring-1 ring-[var(--au-success-border)]">
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div>
                      <p className="font-semibold text-[var(--au-text-primary)]">
                        {isPt ? 'Atualização da agenda' : 'Actualización de agenda'}
                      </p>
                      <p className="mt-1 leading-relaxed">{paymentMessage}</p>
                    </div>
                  </div>
                </CardAM>
              </MotionFeedbackContainer>
            )}

            {/* Wallet card + expandable transaction history in original currencies */}
            {walletSummary && !isTelemedicineView && (
              <CardAM variant="default" padding="md" className="mb-6 overflow-hidden">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-3.5">
                    <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--au-sky-subtle,#f0f9ff)] text-[var(--au-icon-rx,#0ea5e9)] ring-1 ring-[var(--au-sky-border,#bae6fd)]">
                      {walletSummary.balance.available_credit_cents > 0 ? (
                        <ShieldCheck className="h-5 w-5 text-[var(--au-icon-success,#00a846)]" aria-hidden="true" />
                      ) : (
                        <CreditCard className="h-5 w-5" aria-hidden="true" />
                      )}
                    </div>
                    <div>
                      <BadgeAM variant="primary" size="sm" className="uppercase tracking-wider">
                        Saldo AutaMedica
                      </BadgeAM>
                      <h2 className="mt-1.5 text-xl font-bold tabular-nums tracking-tight text-[var(--au-text-primary)]">
                        {walletBalanceCurrency
                          ? `${formatMoneyFromCents(
                              walletSummary.balance.available_credit_cents,
                              walletBalanceCurrency,
                              locale,
                              { allowZero: true },
                            )} ${isPt ? 'disponíveis' : 'disponibles'}`
                          : isPt
                            ? 'Moeda da carteira pendente'
                            : 'Moneda de billetera pendiente'}
                      </h2>
                      {walletBalanceCurrency && walletSummary.balance.locked_credit_cents > 0 && (
                        <p className="mt-1 text-xs font-semibold tabular-nums text-[var(--au-text-secondary)]">
                          {formatMoneyFromCents(
                            walletSummary.balance.locked_credit_cents,
                            walletBalanceCurrency,
                            locale,
                            { allowZero: true },
                          )}{' '}
                          {isPt
                            ? 'reservados para consultas em andamento'
                            : 'reservados para turnos en curso'}
                        </p>
                      )}
                      <p className="mt-1 max-w-xl text-sm leading-relaxed text-[var(--au-text-muted)]">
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
                      <ButtonAM
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => setShowWalletHistory((prev) => !prev)}
                        aria-expanded={showWalletHistory}
                        icon={<History className="h-3.5 w-3.5 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />}
                        className="min-h-[40px] rounded-full"
                      >
                        <span>{isPt ? 'Histórico' : 'Historial'}</span>
                        {showWalletHistory ? (
                          <ChevronUp className="h-3.5 w-3.5 text-[var(--au-text-secondary)]" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5 text-[var(--au-text-secondary)]" aria-hidden="true" />
                        )}
                      </ButtonAM>
                    )}
                    <ButtonAM
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={() => setIsTopupModalOpen(true)}
                      icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                      className="min-h-[40px] rounded-full"
                    >
                      {walletSummary.balance.available_credit_cents > 0
                        ? isPt
                          ? 'Adicionar mais'
                          : 'Cargar más'
                        : isPt
                          ? 'Adicionar saldo'
                          : 'Cargar saldo'}
                    </ButtonAM>
                  </div>
                </div>

                {showWalletHistory && walletMovements.length > 0 && (
                  <MotionStatePanel
                    stateKey="wallet-history"
                    role="region"
                    className="mt-4 border-t border-[var(--au-sky-border,#bae6fd)] pt-4"
                  >
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--au-text-muted)]">
                      {isPt
                        ? 'Movimentações recentes (moeda original da transação)'
                        : 'Movimientos recientes (moneda original de la transacción)'}
                    </p>
                    <ul className="divide-y divide-[var(--au-border)]">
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
                              <p className="font-medium text-[var(--au-text-primary)]">
                                {movement.reason || getMovementKindLabel(movement.kind, isPt)}
                              </p>
                              <p className="text-xs text-[var(--au-text-muted)]">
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
                            {isDebit ? (
                              <span className="font-semibold tabular-nums text-[var(--au-text-secondary)]">
                                {sign}
                                {formatMoneyFromCents(
                                  Math.abs(movement.amount_cents),
                                  movement.currency,
                                  locale,
                                  { allowZero: true },
                                )}
                              </span>
                            ) : (
                              <BadgeAM variant="success" size="md" className="tabular-nums">
                                {sign}
                                {formatMoneyFromCents(
                                  Math.abs(movement.amount_cents),
                                  movement.currency,
                                  locale,
                                  { allowZero: true },
                                )}
                              </BadgeAM>
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  </MotionStatePanel>
                )}
              </CardAM>
            )}

            {/* Telemedicine hero focus card */}
            {isTelemedicineView && (
              <CardAM variant="elevated" padding="lg" className="mb-8 overflow-hidden rounded-3xl">
                <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
                  <div className="max-w-2xl">
                    <BadgeAM variant="primary" size="md" dot className="uppercase tracking-[0.2em]">
                      {isPt ? 'Acesso direto' : 'Acceso directo'}
                    </BadgeAM>
                    <h2 className="font-heading mt-3 text-2xl font-bold tracking-tight text-[var(--au-text-primary)]">
                      {isPt
                        ? 'Entre na sua videoconsulta por aqui'
                        : 'Entrá a tu videoconsulta desde acá'}
                    </h2>
                    <p className="mt-2 text-sm text-[var(--au-text-muted)]">
                      {isPt
                        ? 'Quando chegar o horário, abriremos a sala correta para sua consulta.'
                        : 'Cuando llegue el horario, abrimos la sala correcta para tu turno.'}
                    </p>
                  </div>

                  {featuredTelemedicineAppointment ? (
                    <ButtonAM
                      type="button"
                      variant="primary"
                      size="md"
                      locale={locale}
                      onClick={() => void handleJoinTelemedicine(featuredTelemedicineAppointment)}
                      loading={joiningAppointmentId === featuredTelemedicineAppointment.id}
                      loadingLabel={isPt ? 'Abrindo sala...' : 'Abriendo sala...'}
                      disabled={joiningAppointmentId === featuredTelemedicineAppointment.id}
                      icon={<Video className="h-4 w-4" aria-hidden="true" />}
                      className="rounded-full px-5"
                    >
                      {isPt ? 'Entrar na videochamada' : 'Entrar a la videollamada'}
                    </ButtonAM>
                  ) : pendingPaymentTelemedicineAppointment ? (
                    <ButtonAM
                      type="button"
                      variant="primary"
                      size="md"
                      locale={locale}
                      onClick={() => void handlePayAppointment(pendingPaymentTelemedicineAppointment)}
                      loading={payingAppointmentId === pendingPaymentTelemedicineAppointment.id}
                      loadingLabel={isPt ? 'Abrindo pagamento...' : 'Abriendo pago...'}
                      disabled={payingAppointmentId === pendingPaymentTelemedicineAppointment.id}
                      icon={<CreditCard className="h-4 w-4" aria-hidden="true" />}
                      className="rounded-full px-5"
                    >
                      {isPt ? 'Pagar consulta segura' : 'Pagar consulta segura'}
                    </ButtonAM>
                  ) : (
                    <ButtonAM
                      type="button"
                      variant="secondary"
                      size="md"
                      onClick={() => {
                        setRescheduleTarget(null)
                        setIsModalOpen(true)
                      }}
                      icon={<Plus className="h-4 w-4 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />}
                      className="rounded-full px-5"
                    >
                      {isPt ? 'Agendar videoconsulta' : 'Agendar videoconsulta'}
                    </ButtonAM>
                  )}
                </div>

                {featuredTelemedicineAppointment && featuredSchedule ? (
                  <div className="mt-6 grid gap-4 rounded-2xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)] p-5 sm:grid-cols-4">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--au-text-muted)]">
                        {isPt ? 'Profissional' : 'Profesional'}
                      </p>
                      <p className="mt-1 text-sm font-semibold text-[var(--au-text-primary)]">
                        {featuredTelemedicineAppointment.doctor
                          ? `Dr. ${featuredTelemedicineAppointment.doctor.first_name ?? ''} ${featuredTelemedicineAppointment.doctor.last_name ?? ''}`.trim()
                          : isPt
                            ? 'Profissional atribuído'
                            : 'Profesional asignado'}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--au-text-muted)]">
                        {isPt ? 'Data' : 'Fecha'}
                      </p>
                      <p className="mt-1 text-sm font-semibold capitalize text-[var(--au-text-primary)]">
                        {featuredSchedule.relativeDay.label
                          ? `${featuredSchedule.relativeDay.label}, ${featuredSchedule.dateLabel}`
                          : featuredSchedule.dateLabel}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--au-text-muted)]">
                        {isPt ? 'Horário' : 'Hora'}
                      </p>
                      <p className="mt-1 text-sm font-semibold text-[var(--au-text-primary)]">
                        {featuredSchedule.timeLabel}{' '}
                        <span className="text-xs font-medium text-[var(--au-text-secondary)]">
                          ({featuredSchedule.timeZoneLabel})
                        </span>
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--au-text-muted)]">
                        Valor
                      </p>
                      <p className="mt-1 text-sm font-semibold tabular-nums text-[var(--au-text-primary)]">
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
                  <div className="mt-6 overflow-hidden rounded-2xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-surface)]">
                    <div className="grid gap-5 p-5 sm:grid-cols-[1.2fr_0.8fr] sm:items-center">
                      <div className="flex items-start gap-4">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--au-bg)] text-[var(--au-icon-rx,#0ea5e9)] ring-1 ring-[var(--au-sky-border,#bae6fd)]">
                          <CreditCard className="h-6 w-6" aria-hidden="true" />
                        </div>
                        <div>
                          <BadgeAM variant="primary" size="sm" className="uppercase tracking-[0.16em]">
                            {isPt ? 'Pagamento pendente' : 'Pago pendiente'}
                          </BadgeAM>
                          <h3 className="mt-1.5 text-lg font-bold text-[var(--au-text-primary)]">
                            {isPt ? 'Confirme sua consulta AutaMedica' : 'Confirmá tu consulta AutaMedica'}
                          </h3>
                          <p className="mt-2 max-w-xl text-sm leading-relaxed text-[var(--au-text-secondary)]">
                            {isPt
                              ? 'Conclua o pagamento para confirmar a consulta. A revisão de encerramento já está incluída.'
                              : 'Completá el pago para confirmar el turno. La revisión de cierre ya está incluida.'}
                          </p>
                        </div>
                      </div>
                      <div className="rounded-2xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] p-4">
                        <p className="text-xs font-semibold uppercase tracking-wide text-[var(--au-text-muted)]">
                          Total
                        </p>
                        <p className="mt-1 text-2xl font-bold tabular-nums text-[var(--au-text-primary)]">
                          {formatMoneyFromCents(
                            pendingPaymentTelemedicineAppointment.payment?.amount_cents ??
                              pendingPaymentTelemedicineAppointment.doctor?.consultation_fee,
                            pendingPaymentTelemedicineAppointment.payment?.currency ??
                              pendingPaymentTelemedicineAppointment.doctor?.currency ??
                              currency,
                            locale,
                          )}
                        </p>
                        <p className="mt-2 text-xs text-[var(--au-text-muted)]">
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
                  <div className="mt-6 rounded-2xl border border-dashed border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)] p-5">
                    <p className="text-sm text-[var(--au-text-secondary)]">
                      {isPt
                        ? 'Você ainda não tem uma videoconsulta ativa ou próxima para abrir diretamente por aqui.'
                        : 'Todavía no tenés una videoconsulta activa o próxima para abrir directo desde acá.'}
                    </p>
                  </div>
                )}
              </CardAM>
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
                iconTone={
                  isTelemedicineView
                    ? 'text-[var(--au-icon-rx,#0ea5e9)] bg-[var(--au-sky-subtle,#f0f9ff)] ring-[var(--au-sky-border,#bae6fd)]'
                    : 'text-[var(--au-icon-success,#00a846)] bg-[var(--au-success-surface)] ring-[var(--au-success-border)]'
                }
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
                iconTone={
                  isTelemedicineView
                    ? 'text-[var(--au-icon-success,#00a846)] bg-[var(--au-success-surface)] ring-[var(--au-success-border)]'
                    : 'text-[var(--au-icon-danger,#e5002b)] bg-[var(--au-danger-surface)] ring-[var(--au-danger-border)]'
                }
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
                    className={`au-press inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] ${
                      activeFilter === 'live'
                        ? 'border-[var(--au-brand-primary,#0ea5e9)] bg-[var(--au-brand-primary,#0ea5e9)] text-[var(--au-brand-on-primary,#050505)]'
                        : 'border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] text-[var(--au-text-primary)] hover:border-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-sky-subtle,#f0f9ff)]'
                    }`}
                  >
                    <Radio
                      className={`h-3.5 w-3.5 ${
                        activeFilter === 'live'
                          ? 'text-[var(--au-brand-on-primary,#050505)]'
                          : 'text-[var(--au-icon-rx,#0ea5e9)]'
                      }`}
                      aria-hidden="true"
                    />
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
                    className={`au-press inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] ${
                      activeFilter === 'missed'
                        ? 'border-[var(--au-brand-primary,#0ea5e9)] bg-[var(--au-brand-primary,#0ea5e9)] text-[var(--au-brand-on-primary,#050505)]'
                        : 'border-[var(--au-border-strong)] bg-[var(--au-bg)] text-[var(--au-text-secondary)] hover:bg-[var(--au-surface)]'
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
              <MotionFeedbackContainer
                role="alert"
                ariaLive="assertive"
                className="mb-6 rounded-2xl border border-[var(--au-danger-border)] bg-[var(--au-danger-surface)] p-4"
              >
                <p className="text-sm font-medium text-[var(--au-danger-text)]">{String(joinError ?? error)}</p>
              </MotionFeedbackContainer>
            )}

            {/* Content */}
            {loading && visibleAppointments.length === 0 ? (
              <StateFeedback
                kind="loading"
                locale={locale}
                title={
                  isTelemedicineView
                    ? isPt
                      ? 'Carregando videoconsultas...'
                      : 'Cargando videoconsultas...'
                    : isPt
                      ? 'Carregando consultas...'
                      : 'Cargando citas...'
                }
              />
            ) : visibleAppointments.length === 0 ? (
              <EmptyState
                icon={CalendarPlus}
                title={
                  isTelemedicineView
                    ? isPt
                      ? 'Sem videoconsultas agendadas'
                      : 'Sin videoconsultas programadas'
                    : isPt
                      ? 'Sem consultas agendadas'
                      : 'Sin citas programadas'
                }
                description={
                  isTelemedicineView
                    ? isPt
                      ? 'Agende sua primeira consulta online com um profissional de saúde verificado.'
                      : 'Agendá tu primera consulta online con un profesional de salud verificado.'
                    : isPt
                      ? 'Agende sua primeira consulta com um profissional de saúde verificado.'
                      : 'Agendá tu primera consulta con un profesional de salud verificado.'
                }
                action={{
                  label: isTelemedicineView
                    ? isPt
                      ? 'Agendar videoconsulta'
                      : 'Agendar videoconsulta'
                    : isPt
                      ? 'Agendar consulta'
                      : 'Agendar cita',
                  onClick: () => {
                    setRescheduleTarget(null)
                    setIsModalOpen(true)
                  },
                }}
              />
            ) : filteredAppointments.length === 0 ? (
              <StateFeedback
                kind="empty"
                locale={locale}
                title={
                  isPt
                    ? 'Nenhuma consulta neste filtro.'
                    : 'No hay citas en este filtro.'
                }
                description={
                  isPt
                    ? 'Limpe o filtro para ver todas as suas consultas.'
                    : 'Limpiá el filtro para ver todas tus citas.'
                }
                action={{
                  label: isPt ? 'Ver todas as consultas' : 'Ver todas las citas',
                  onClick: () => setActiveFilter('all'),
                }}
              />
            ) : (
              <MotionStatePanel stateKey={`${mode}-${activeFilter}`} role="region">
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
              </MotionStatePanel>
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
            existingAppointments={appointments}
          />

          {paymentConfirmation && (() => {
            const appt = paymentConfirmation.appointment
            const amountCents = paymentConfirmation.amountCents
            const chargeCurrency = paymentConfirmation.currency ?? currency
            const walletAvailableCents = paymentConfirmation.walletAvailableCents
            const walletAppliedCents =
              amountCents == null || walletAvailableCents == null
                ? 0
                : paymentConfirmation.mode === 'wallet_full'
                  ? amountCents
                  : paymentConfirmation.mode === 'mixed'
                    ? Math.min(walletAvailableCents, amountCents)
                    : 0
            const externalCents = amountCents == null ? null : amountCents - walletAppliedCents
            const walletAfterCents =
              walletAvailableCents == null ? null : walletAvailableCents - walletAppliedCents
            const doctorName = appt.doctor
              ? `Dr. ${appt.doctor.first_name ?? ''} ${appt.doctor.last_name ?? ''}`.trim()
              : null
            const scheduleLabel = appt.start_time
              ? formatAppointmentSchedule(appt.start_time, {
                  locale,
                  timeZone: activeTimeZone,
                  doctorTimeZone: appt.doctor?.timezone ?? null,
                }).fullLabel
              : null
            const confirmLabel =
              paymentConfirmation.mode === 'wallet_full' && amountCents != null
                ? isPt
                  ? `Confirmar e pagar ${formatMoneyFromCents(amountCents, chargeCurrency, locale)} com seu saldo`
                  : `Confirmar y pagar ${formatMoneyFromCents(amountCents, chargeCurrency, locale)} con mi saldo`
                : paymentConfirmation.mode === 'mixed' && externalCents != null
                  ? isPt
                    ? `Confirmar e pagar a diferença ${formatMoneyFromCents(externalCents, chargeCurrency, locale)}`
                    : `Confirmar y pagar la diferencia ${formatMoneyFromCents(externalCents, chargeCurrency, locale)}`
                  : isPt
                    ? 'Confirmar e continuar para pagamento'
                    : 'Confirmar y continuar al pago'
            return (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                <div
                  onClick={() => {
                    if (!confirmingPayment) setPaymentConfirmation(null)
                  }}
                  className="absolute inset-0 bg-black/45 backdrop-blur-xs transition-opacity"
                />
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="payment-confirmation-title"
                  className="relative w-full max-w-md overflow-hidden rounded-3xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] p-6 shadow-2xl"
                >
                  <h3
                    id="payment-confirmation-title"
                    className="mb-1 text-xl font-bold tracking-tight text-[var(--au-text-primary)]"
                  >
                    {isPt ? 'Confirmar pagamento' : 'Confirmar pago'}
                  </h3>
                  <p className="mb-4 text-sm text-[var(--au-text-muted)]">
                    {isPt
                      ? 'Revise o valor antes de confirmar. Nada é debitado até você confirmar.'
                      : 'Revisá el importe antes de confirmar. Nada se debita hasta que confirmes.'}
                  </p>

                  <div className="space-y-2 rounded-2xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-surface)] px-4 py-3 text-sm">
                    {doctorName && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[var(--au-text-secondary)]">{isPt ? 'Profissional' : 'Médico'}</span>
                        <span className="font-semibold text-[var(--au-text-primary)]">{doctorName}</span>
                      </div>
                    )}
                    {scheduleLabel && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[var(--au-text-secondary)]">{isPt ? 'Data e horário' : 'Fecha y hora'}</span>
                        <span className="text-right font-semibold capitalize text-[var(--au-text-primary)]">{scheduleLabel}</span>
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2 border-t border-[var(--au-sky-border,#bae6fd)] pt-2">
                      <span className="font-bold text-[var(--au-text-primary)]">{isPt ? 'Total' : 'Total'}</span>
                      <span className="font-bold tabular-nums text-[var(--au-text-primary)]">
                        {amountCents != null ? formatMoneyFromCents(amountCents, chargeCurrency, locale) : '—'}
                      </span>
                    </div>
                    {walletAvailableCents != null && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[var(--au-text-secondary)]">{isPt ? 'Saldo antes' : 'Saldo antes'}</span>
                        <span className="tabular-nums font-medium text-[var(--au-text-primary)]">
                          {formatMoneyFromCents(walletAvailableCents, chargeCurrency, locale)}
                        </span>
                      </div>
                    )}
                    {paymentConfirmation.mode === 'mixed' && walletAppliedCents > 0 && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[var(--au-text-secondary)]">{isPt ? 'Saldo aplicado' : 'Saldo aplicado'}</span>
                        <span className="tabular-nums font-medium text-[var(--au-text-primary)]">
                          {formatMoneyFromCents(walletAppliedCents, chargeCurrency, locale)}
                        </span>
                      </div>
                    )}
                    {walletAfterCents != null && paymentConfirmation.mode === 'wallet_full' && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[var(--au-text-secondary)]">{isPt ? 'Saldo depois' : 'Saldo después'}</span>
                        <span className="tabular-nums font-medium text-[var(--au-text-primary)]">
                          {formatMoneyFromCents(walletAfterCents, chargeCurrency, locale)}
                        </span>
                      </div>
                    )}
                    {paymentConfirmation.mode !== 'wallet_full' && externalCents != null && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[var(--au-text-secondary)]">
                          {paymentConfirmation.mode === 'mixed'
                            ? isPt ? 'Diferença a pagar' : 'Diferencia a pagar'
                            : isPt ? 'A pagar no checkout' : 'A pagar en el checkout'}
                        </span>
                        <span className="tabular-nums font-semibold text-[var(--au-text-primary)]">
                          {formatMoneyFromCents(externalCents, chargeCurrency, locale)}
                        </span>
                      </div>
                    )}
                  </div>

                  <p className="mt-3 text-xs leading-relaxed text-[var(--au-text-muted)]">
                    {paymentConfirmation.mode === 'wallet_full'
                      ? isPt
                        ? 'Ao confirmar, debitamos exatamente esse valor do seu saldo e o horário fica confirmado. Se cancelar dentro do prazo sem custo (24h), restituímos o saldo.'
                        : 'Al confirmar, debitamos exactamente ese importe de tu saldo y el turno queda confirmado. Si cancelás dentro del plazo sin costo (24h), te restituimos el saldo.'
                      : isPt
                        ? 'Ao confirmar, você continua para o checkout do valor restante. Seu saldo só é aplicado nesses termos.'
                        : 'Al confirmar, continuás al checkout por el valor restante. Tu saldo solo se aplica en esos términos.'}
                  </p>

                  {paymentConfirmation.error && (
                    <MotionFeedbackContainer
                      role="alert"
                      ariaLive="assertive"
                      className="mt-3 rounded-xl border border-[var(--au-danger-border)] bg-[var(--au-danger-surface)] p-3 text-xs font-medium text-[var(--au-danger-text)]"
                    >
                      {paymentConfirmation.error}
                    </MotionFeedbackContainer>
                  )}

                  <div className="grid grid-cols-2 gap-3 pt-4">
                    <ButtonAM
                      type="button"
                      variant="secondary"
                      fullWidth
                      onClick={() => setPaymentConfirmation(null)}
                      disabled={confirmingPayment}
                      className="rounded-full"
                    >
                      {isPt ? 'Cancelar' : 'Cancelar'}
                    </ButtonAM>
                    <ButtonAM
                      type="button"
                      variant="primary"
                      fullWidth
                      locale={locale}
                      loading={confirmingPayment}
                      loadingLabel={isPt ? 'Confirmando...' : 'Confirmando...'}
                      disabled={confirmingPayment || amountCents == null}
                      onClick={() => void handleConfirmPayment()}
                      className="rounded-full"
                    >
                      {confirmLabel}
                    </ButtonAM>
                  </div>
                </div>
              </div>
            )
          })()}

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
                className="absolute inset-0 bg-black/45 backdrop-blur-xs transition-opacity"
              />

              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="wallet-topup-title"
                className="relative w-full max-w-md overflow-hidden rounded-3xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] p-6 shadow-2xl transition-all"
              >
                <h3
                  id="wallet-topup-title"
                  className="mb-2 text-xl font-bold tracking-tight text-[var(--au-text-primary)]"
                >
                  {isPt ? 'Adicionar Saldo AutaMedica' : 'Cargar Saldo AutaMedica'}
                </h3>
                <p className="mb-6 text-sm text-[var(--au-text-muted)]">
                  {isPt
                    ? 'Informe o valor e escolha o meio de pagamento na próxima etapa.'
                    : 'Ingresá el monto y elegí el medio de pago en el siguiente paso.'}
                </p>

                <form onSubmit={handleTopup} className="space-y-4">
                  {!currency ? (
                    <div className="rounded-2xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)] p-4 text-sm text-[var(--au-text-primary)]">
                      {isPt
                        ? 'Não foi possível verificar a moeda da carteira. Defina seu país de atendimento no Perfil antes de adicionar saldo.'
                        : 'No se pudo verificar la moneda de la billetera. Definí tu país de atención en Perfil antes de cargar saldo.'}
                    </div>
                  ) : (
                    <div>
                      <label
                        htmlFor="topupAmount"
                        className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[var(--au-text-muted)]"
                      >
                        {isPt ? `Valor para adicionar (${currency})` : `Monto a cargar (${currency})`}
                      </label>
                      <div className="relative overflow-hidden rounded-2xl border border-[var(--au-border-interactive)] bg-[var(--au-surface)] focus-within:border-[var(--au-focus-ring)] focus-within:ring-2 focus-within:ring-[var(--au-focus-ring)]/25">
                        <span className="absolute left-4 top-1/2 -translate-y-1/2 font-semibold text-[var(--au-text-muted)]">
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
                          className="w-full min-h-[48px] bg-transparent py-3 pl-11 pr-16 text-lg font-semibold text-[var(--au-text-primary)] placeholder:text-[var(--au-text-muted)] focus:outline-none"
                        />
                        <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold text-[var(--au-text-secondary)]">
                          {currency}
                        </span>
                      </div>
                    </div>
                  )}

                  {topupError && (
                    <MotionFeedbackContainer
                      role="alert"
                      ariaLive="assertive"
                      className="rounded-xl border border-[var(--au-danger-border)] bg-[var(--au-danger-surface)] p-3 text-xs font-medium text-[var(--au-danger-text)]"
                    >
                      {topupError}
                    </MotionFeedbackContainer>
                  )}

                  <div className="grid grid-cols-2 gap-3 pt-2">
                    <ButtonAM
                      type="button"
                      variant="secondary"
                      fullWidth
                      onClick={() => setIsTopupModalOpen(false)}
                      disabled={topupLoading}
                      className="rounded-full"
                    >
                      Cancelar
                    </ButtonAM>
                    <ButtonAM
                      type="submit"
                      variant="primary"
                      fullWidth
                      locale={locale}
                      loading={topupLoading}
                      loadingLabel={isPt ? 'Iniciando...' : 'Iniciando...'}
                      disabled={topupLoading || !currency}
                      className="rounded-full"
                    >
                      {isPt ? 'Adicionar' : 'Cargar'}
                    </ButtonAM>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      </MotionProvider>
    </ErrorBoundary>
  )
}
