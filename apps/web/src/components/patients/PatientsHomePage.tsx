'use client'

import { patientSpecialty } from '@/i18n/patient-catalog'
import { useState, useRef, useCallback, useEffect, useMemo } from 'react'
import { motion, useScroll, useTransform, AnimatePresence } from 'framer-motion'
import {
  Menu, Video, Calendar, FileText, Brain,
  Heart, Shield, Users,
  Check, AlertCircle, ArrowRight,
  LogOut, Settings, User,
  Wallet, Plus, CreditCard, Gift, Coins, Sparkles, X, Stethoscope, Zap, MapPin, Globe,
} from 'lucide-react'
import {
  BadgeAM,
  ButtonAM,
  CardAM,
  MotionFeedbackContainer,
  MotionProvider,
} from '@/components/ui'
import { PixCheckoutModal } from '@/components/payments/PixCheckoutModal'
import { RESERVA_SAUDE, formatReservaMonthlyPrice } from '@/config/reserva-saude'
import { fetchApi } from '@/lib/api-client'
import { usePatientSession } from '@/hooks/patients/usePatientSession'
import { useAppointments } from '@/hooks/patients/useAppointments'
import { useJoinTelemedicineAppointment } from '@/hooks/patients/useJoinTelemedicineAppointment'
import {
  isJoinableTelemedicineAppointment,
  isTelemedicineAppointment,
} from '@/lib/patients/lib/telemedicine-entry'
import { getClientI18n, resolveClientLocale, type Locale } from '@/i18n/index'
import { formatLocalDate, formatPlural } from '@/i18n/formatters'
import {
  formatAppointmentSchedule,
  getAppointmentStatusMeta,
  getClientBrowserTimeZone,
  getHourInTimeZone,
  resolvePatientLocalization,
} from '@/i18n/patient-localization'
import { formatMoneyFromCents, isSupportedBillingCurrency } from '@/lib/payments/money'
import {
  computeAppointmentCounters,
  computeTelemedicineAppointmentCounters,
  getEffectiveAppointmentStatus,
  selectNextUpcomingAppointment,
} from '@/lib/patients/services/patient-counters'
import PatientNotificationsBell from '@/components/patients/PatientNotificationsBell'
import { PatientDoctorChat } from '@/components/patients/chat/PatientDoctorChat'
import type { DoctorOption } from '@/components/patients/appointments/appointment-modal.types'
import { AvailableDoctorsCarousel } from '@/components/ui/available-doctors-carousel'
import type { Doctor } from '@/components/ui/available-doctors-carousel/types'
import { PATIENT_CANONICAL_ROUTES } from '@/lib/patients/navigation'

function getGreeting(dict: ReturnType<typeof getClientI18n>['dict'], timeZone: string): string {
  const hour = getHourInTimeZone(new Date(), timeZone)
  if (hour < 12) return dict.patientPortal.greetings.morning
  if (hour < 19) return dict.patientPortal.greetings.afternoon
  return dict.patientPortal.greetings.evening
}

function getFirstName(
  profile: ReturnType<typeof usePatientSession>['profile'],
  user: ReturnType<typeof usePatientSession>['user']
): string {
  if (profile?.firstName) return profile.firstName
  const metadata = user?.user_metadata as Record<string, unknown> | undefined
  const fullName = typeof metadata?.full_name === 'string' ? metadata.full_name : undefined
  if (fullName) return fullName.split(' ')[0]
  return user?.email?.split('@')[0] ?? 'Paciente'
}

type PatientWalletMovement = {
  id: string
  kind: string
  amount_cents: number
  currency: string
  reason?: string | null
  created_at: string
}

type PatientWalletSummary = {
  balance: {
    available_credit_cents: number
    locked_credit_cents: number
    total_credit_cents: number
    currency: string | null
  }
  movements?: PatientWalletMovement[]
}

interface HealthReserveData {
  patient_id: string
  benefit_balance: number
  max_cap_credits: number
  status: string
  subscription_tier: 'free' | 'cuidado'
  subscription_status: string
}

function normalizeWalletCurrency(currency: string | null | undefined): 'BRL' | 'ARS' | null {
  const normalized = currency?.trim().toUpperCase()
  return isSupportedBillingCurrency(normalized) ? normalized : null
}

interface PatientsHomePageProps {
  locale?: Locale
  pharmacyCountries: readonly ('AR' | 'BR')[]
}

export default function PatientsHomePage({ locale: propLocale, pharmacyCountries }: PatientsHomePageProps) {
  const [activeLocale, setActiveLocale] = useState<Locale>(propLocale ?? 'es')
  useEffect(() => {
    setActiveLocale(resolveClientLocale(propLocale))
  }, [propLocale])
  const isPt = activeLocale === 'pt'

  const { user, profile, patient, loading: sessionLoading, signOut } = usePatientSession()
  const pharmacyAvailable = !!patient?.careCountry && pharmacyCountries.includes(patient.careCountry)
  const { appointments } = useAppointments(activeLocale)
  const {
    joinAppointment,
    joiningAppointmentId,
    error: joinError,
    clearError: clearJoinError,
  } = useJoinTelemedicineAppointment()

  const { dict } = getClientI18n(activeLocale)
  const reserveCopy = dict.patientPortal.reserveBanner
  const formattedReserveMonthlyPrice = formatReservaMonthlyPrice(activeLocale)

  const [showMenu, setShowMenu] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [hasHydrated, setHasHydrated] = useState(false)
  const [browserTimeZone, setBrowserTimeZone] = useState<string | null>(null)
  const [walletSummary, setWalletSummary] = useState<PatientWalletSummary | null>(null)
  const [reserveData, setReserveData] = useState<HealthReserveData | null>(null)
  const [showReservaBanner, setShowReservaBanner] = useState(true)
  const [showPixSubscriptionModal, setShowPixSubscriptionModal] = useState(false)
  const [isWalletPopoverOpen, setIsWalletPopoverOpen] = useState(false)
  const [isTopupModalOpen, setIsTopupModalOpen] = useState(false)
  const [topupAmount, setTopupAmount] = useState('')
  const [topupLoading, setTopupLoading] = useState(false)
  const [topupError, setTopupError] = useState<string | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const { scrollY } = useScroll()

  const headerOpacity = useTransform(scrollY, [0, 100], [0, 1])

  useEffect(() => {
    setHasHydrated(true)
    setBrowserTimeZone(getClientBrowserTimeZone())
  }, [])

  useEffect(() => {
    if (hasHydrated && user) {
      fetchApi<PatientWalletSummary>('/api/patients/wallet')
        .then(setWalletSummary)
        .catch(err => console.error('Error fetching wallet balance:', err))

      fetchApi<{ reserve?: HealthReserveData | null }>('/api/patients/reserva-saude')
        .then(res => {
          if (res?.reserve) setReserveData(res.reserve)
        })
        .catch(err => console.error('Error fetching health reserve subscription:', err))
    }
  }, [hasHydrated, user])

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setShowMenu(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  // Auto-collapse Assinatura banner after 5 seconds
  useEffect(() => {
    if (!showReservaBanner) return
    const timer = setTimeout(() => setShowReservaBanner(false), 5000)
    return () => clearTimeout(timer)
  }, [showReservaBanner])

  const handleSignOut = useCallback(async () => {
    setSigningOut(true)
    try {
      await signOut()
      window.location.href = '/auth/login'
    } catch {
      setSigningOut(false)
    }
  }, [signOut])

  const handleTopup = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!topupCurrency) {
      setTopupError(
        isPt
          ? 'Complete seu país de atendimento no Perfil antes de adicionar saldo.'
          : 'Completá tu país de atención en Perfil antes de cargar saldo.',
      )
      return
    }
    const parsed = parseFloat(topupAmount)
    if (isNaN(parsed) || parsed <= 0) return

    setTopupLoading(true)
    setTopupError(null)

    try {
      const response = await fetchApi<{ checkoutUrl: string }>('/api/patients/wallet/topup', {
        method: 'POST',
        body: { amount: parsed, currency: topupCurrency },
      })

      if (response.checkoutUrl) {
         window.location.href = response.checkoutUrl
      } else {
         setTopupError(dict.patientPortal.home.checkoutUrlError)
      }
    } catch (err) {
      console.error('Topup request error:', err)
      setTopupError(dict.patientPortal.home.topupError)
    } finally {
      setTopupLoading(false)
    }
  }

  const localization = useMemo(
    () =>
      resolvePatientLocalization({
        locale: activeLocale,
        careCountry: patient?.careCountry ?? null,
        patientTimeZone: patient?.timezone ?? null,
        browserTimeZone,
        walletCurrency: walletSummary?.balance.currency ?? null,
      }),
    [activeLocale, patient?.careCountry, patient?.timezone, browserTimeZone, walletSummary?.balance.currency],
  )
  const topupCurrency = localization.currency
  const walletCurrency =
    normalizeWalletCurrency(walletSummary?.balance.currency) ?? localization.currency
  const formatWalletBalance = useCallback(
    (cents: number | null | undefined, currencyCode: string | null | undefined) => {
      if (!currencyCode) return '—'
      return formatMoneyFromCents(cents ?? 0, currencyCode, activeLocale, { allowZero: true })
    },
    [activeLocale],
  )
  const firstName = getFirstName(profile, user)
  const greeting = hasHydrated
    ? getGreeting(dict, localization.timeZone)
    : dict.patientPortal.greetings.hello
  const freeConsults = patient?.freeConsultationsRemaining ?? 0
  const getWalletFabText = () => {
    if (freeConsults > 0) {
      return formatPlural(
        activeLocale,
        freeConsults,
        isPt
          ? { one: '{n} consulta gratuita', other: '{n} consultas gratuitas' }
          : { one: '{n} consulta gratuita', other: '{n} consultas gratuitas' },
      )
    }
    const balanceCents = walletSummary?.balance.available_credit_cents ?? 0
    return formatWalletBalance(balanceCents, walletCurrency)
  }

  const appointmentCounters = useMemo(
    () => computeAppointmentCounters(appointments),
    [appointments],
  )
  const telemedicineCounters = useMemo(
    () => computeTelemedicineAppointmentCounters(appointments),
    [appointments],
  )
  const completedCount = appointmentCounters.completed

  const anamnesisProgress = patient ? Math.min(
    ((profile?.firstName ? 15 : 0) +
    (profile?.lastName ? 15 : 0) +
    (patient.gender ? 10 : 0) +
    (patient.birthDate ? 10 : 0) +
    (completedCount > 0 ? 25 : 0) +
    (patient.freeConsultationsRemaining !== undefined ? 25 : 0)),
    100
  ) : 0

  const profileProgress = profile ? Math.min(
    ((profile.firstName ? 20 : 0) +
    (profile.lastName ? 20 : 0) +
    (profile.email ? 20 : 0) +
    (profile.phone ? 20 : 0) +
    (patient?.gender ? 10 : 0) +
    (patient?.birthDate ? 10 : 0)),
    100
  ) : 0

  const anamnesisCompleted = anamnesisProgress >= 80

  const upcomingAppointment = useMemo(() => {
    if (!hasHydrated) return null
    return selectNextUpcomingAppointment(appointments)
  }, [appointments, hasHydrated])

  const upcomingSchedule = useMemo(() => {
    if (!upcomingAppointment) return null
    return formatAppointmentSchedule(upcomingAppointment.start_time, {
      locale: activeLocale,
      timeZone: localization.timeZone,
      endIso: upcomingAppointment.end_time,
      doctorTimeZone: upcomingAppointment.doctor?.timezone ?? null,
    })
  }, [upcomingAppointment, activeLocale, localization.timeZone])

  const upcomingTelemedicine = upcomingAppointment && isTelemedicineAppointment(upcomingAppointment) ? upcomingAppointment : null
  const canJoinUpcomingTelemedicine = upcomingTelemedicine ? isJoinableTelemedicineAppointment(upcomingTelemedicine) : false
  const hasUpcomingAppointment = !!upcomingAppointment
  const upcomingStatusMeta = upcomingAppointment
    ? getAppointmentStatusMeta(getEffectiveAppointmentStatus(upcomingAppointment), activeLocale)
    : null
  const upcomingPriceCents = upcomingAppointment
    ? (upcomingAppointment.payment?.amount_cents ?? upcomingAppointment.doctor?.consultation_fee ?? null)
    : null
  const upcomingCurrency =
    upcomingAppointment?.payment?.currency ??
    upcomingAppointment?.doctor?.currency ??
    localization.currency

  const checklistItems = useMemo(() => [
    { id: 1, label: dict.patientPortal.home.checklistName, completed: !!(profile?.firstName && profile?.lastName), link: '/patients/profile' },
    { id: 2, label: dict.patientPortal.home.checklistEmail, completed: !!profile?.email, link: '/patients/settings' },
    { id: 3, label: dict.patientPortal.home.checklistBirth, completed: !!patient?.birthDate, link: '/patients/profile' },
    { id: 4, label: dict.patientPortal.home.checklistPhone, completed: !!profile?.phone, link: '/patients/profile' },
    { id: 5, label: dict.patientPortal.home.checklistGender, completed: !!patient?.gender, link: '/patients/profile' },
    { id: 6, label: dict.patientPortal.home.checklistHistory, completed: anamnesisCompleted, link: '/patients/anamnesis' },
  ], [profile, patient, anamnesisCompleted, dict])

  const incompleteItems = checklistItems.filter(i => !i.completed)

  const services = useMemo(() => [
    {
      label: dict.patientPortal.services.pharmacy,
      desc: pharmacyAvailable || sessionLoading
        ? dict.patientPortal.services.pharmacyDesc
        : `${dict.patientPortal.services.pharmacyDesc} ${dict.patientPortal.immediateCare.pharmacyUnavailable}`,
      href: pharmacyAvailable ? PATIENT_CANONICAL_ROUTES.pharmacyCare : undefined,
      bgImage: '/images/cards/card_bg_recetas.jpg',
      iconImage: '/images/cards/icon_recetas.jpg',
      icon: Stethoscope,
      badge: null as string | null,
    },
    {
      label: dict.patientPortal.services.onlineDoctor,
      desc: dict.patientPortal.services.onlineDoctorDesc,
      href: PATIENT_CANONICAL_ROUTES.immediateCare,
      bgImage: '/images/cards/card_bg_medico_online.jpg',
      iconImage: '/images/cards/icon_medico_online.jpg',
      icon: Video,
      badge:
        telemedicineCounters.live > 0
          ? formatPlural(
              activeLocale,
              telemedicineCounters.live,
              isPt
                ? { one: '{n} ao vivo', other: '{n} ao vivo' }
                : { one: '{n} en vivo', other: '{n} en vivo' },
            )
          : null,
    },
    {
      label: dict.patientPortal.services.subscription,
      desc: dict.patientPortal.services.subscriptionDesc,
      href: PATIENT_CANONICAL_ROUTES.reservaSaude,
      bgImage: '/images/cards/card_bg_suscripcion.jpg',
      iconImage: '/images/cards/icon_suscripcion.jpg',
      icon: Coins,
      badge: null as string | null,
    },
    {
      label: dict.patientPortal.services.mySchedule,
      desc: dict.patientPortal.services.myScheduleDesc,
      href: PATIENT_CANONICAL_ROUTES.appointments,
      bgImage: '/images/cards/card_bg_agenda.jpg',
      iconImage: '/images/cards/icon_agenda.jpg',
      icon: Calendar,
      badge:
        appointmentCounters.upcoming > 0
          ? formatPlural(
              activeLocale,
              appointmentCounters.upcoming,
              isPt
                ? { one: '{n} próxima', other: '{n} próximas' }
                : { one: '{n} próxima', other: '{n} próximas' },
            )
          : appointmentCounters.live > 0
            ? formatPlural(
                activeLocale,
                appointmentCounters.live,
                isPt
                  ? { one: '{n} ao vivo', other: '{n} ao vivo' }
                  : { one: '{n} en vivo', other: '{n} en vivo' },
              )
            : null,
    },
    {
      label: dict.patientPortal.services.myPrescriptions,
      desc: dict.patientPortal.services.myPrescriptionsDesc,
      href: PATIENT_CANONICAL_ROUTES.prescriptions,
      bgImage: '/images/cards/card_bg_recetas.jpg',
      iconImage: '/images/cards/icon_recetas.jpg',
      icon: FileText,
      badge: null as string | null,
    },
    {
      label: dict.patientPortal.services.myHistory,
      desc: dict.patientPortal.services.myHistoryDesc,
      href: PATIENT_CANONICAL_ROUTES.anamnesis,
      bgImage: '/images/cards/card_bg_historial.jpg',
      iconImage: '/images/cards/icon_historial.jpg',
      icon: Heart,
      badge: null as string | null,
    },
    {
      label: dict.patientPortal.services.mentalHealth,
      desc: dict.patientPortal.services.mentalHealthDesc,
      href: PATIENT_CANONICAL_ROUTES.psychiatry,
      bgImage: '/images/cards/card_bg_salud_mental.jpg',
      icon: Brain,
      iconTone: 'bg-[#fdf4ff] text-[var(--au-icon-other,#c026d3)] border-[#f5d0fe]',
      badge: null as string | null,
    },
    {
      label: dict.patientPortal.services.prevention,
      desc: dict.patientPortal.services.preventionDesc,
      href: PATIENT_CANONICAL_ROUTES.preventiveHealth,
      bgImage: '/images/cards/card_bg_prevencion.jpg',
      icon: Shield,
      iconTone: 'bg-[var(--au-success-surface)] text-[var(--au-icon-success,#00a846)] border-[var(--au-success-border)]',
      badge: null as string | null,
    },
    {
      label: dict.patientPortal.services.reproductiveHealth,
      desc: dict.patientPortal.services.reproductiveHealthDesc,
      href: PATIENT_CANONICAL_ROUTES.reproductiveHealth,
      bgImage: '/images/cards/card_bg_salud_reproductiva.jpg',
      icon: Heart,
      iconTone: 'bg-[var(--au-danger-surface)] text-[var(--au-icon-cardio,#e60039)] border-[var(--au-danger-border)]',
      badge: null as string | null,
    },
    {
      label: dict.patientPortal.services.community,
      desc: dict.patientPortal.services.communityDesc,
      href: PATIENT_CANONICAL_ROUTES.community,
      bgImage: '/images/cards/card_bg_comunidad.jpg',
      icon: Users,
      iconTone: 'bg-[#f5f3ff] text-[var(--au-icon-orders,#6d28d9)] border-[#ddd6fe]',
      badge: null as string | null,
    },
  ], [dict, isPt, activeLocale, appointmentCounters.live, appointmentCounters.upcoming, telemedicineCounters.live, pharmacyAvailable, sessionLoading])

  const bottomTabs = useMemo(() => [
    { icon: Heart, label: dict.patientPortal.tabs.inicio, href: PATIENT_CANONICAL_ROUTES.home },
    { icon: Calendar, label: dict.patientPortal.tabs.agenda, href: PATIENT_CANONICAL_ROUTES.appointments },
    { icon: Video, label: dict.patientPortal.tabs.consultar, href: PATIENT_CANONICAL_ROUTES.immediateCare },
    { icon: FileText, label: dict.patientPortal.tabs.recetas, href: PATIENT_CANONICAL_ROUTES.prescriptions },
    { icon: Users, label: dict.patientPortal.tabs.comunidad, href: PATIENT_CANONICAL_ROUTES.community },
  ], [dict])

  const [doctors, setDoctors] = useState<DoctorOption[]>([])
  const [doctorsLoading, setDoctorsLoading] = useState(false)

  useEffect(() => {
    if (hasHydrated) {
      setDoctorsLoading(true)
      fetchApi<DoctorOption[]>('/api/patients/doctors')
        .then((data) => {
          setDoctors((data ?? []).filter(d => 
            !(d.license_number?.startsWith('PENDING') || d.license_number === 'PENDING') &&
            !d.license_number?.includes('DEMO') &&
            d.has_availability !== false
          ))
        })
        .catch((err) => console.error('Error fetching doctors:', err))
        .finally(() => setDoctorsLoading(false))
    }
  }, [hasHydrated])

  const carouselDoctors: Doctor[] = useMemo(() => {
    return doctors.map((doc) => ({
      id: doc.id,
      name: doc.label,
      photoUrl: doc.avatar_url?.trim() ? doc.avatar_url : undefined,
      specialty: doc.specialty || (isPt ? 'Clínico Geral' : 'Médico General'),
      city: doc.license_pills?.[0]?.jurisdiction,
      matricula: doc.license_number || '',
      careCountry: doc.care_country ?? null,
      currency: doc.currency ?? null,
      price: doc.consultation_fee ?? undefined,
      rating: doc.overall_score ? Number(doc.overall_score) : undefined,
      languages: undefined,
      experienceYears: undefined,
      hospital: undefined,
      university: undefined,
      availability: doc.has_availability ? 'available' : undefined,
      verified: Boolean((doc as DoctorOption & { verified?: boolean }).verified),
    }))
  }, [doctors, isPt])

  return (
    <MotionProvider>
      <div ref={containerRef} className="min-h-screen bg-[var(--au-surface)] text-[var(--au-text-primary)]">
        {/* Fixed Minimal Header - Appears on scroll */}
        <motion.header
          className="fixed top-0 left-0 right-0 z-50 bg-white/95 backdrop-blur-xl border-b border-[var(--au-sky-border,#bae6fd)]"
          style={{ opacity: headerOpacity }}
        >
          <div className="max-w-7xl mx-auto px-6 lg:px-12 h-16 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="size-9 rounded-full bg-[var(--au-brand-primary,#0ea5e9)] flex items-center justify-center text-[var(--au-brand-on-primary,#050505)] text-sm font-bold">
                {firstName.charAt(0).toUpperCase()}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-[var(--au-text-primary)]">{firstName}</span>
                {reserveData && (
                  <BadgeAM
                    variant={
                      reserveData.subscription_tier === 'cuidado'
                        ? reserveData.subscription_status === 'past_due'
                          ? 'danger'
                          : 'success'
                        : 'default'
                    }
                    size="sm"
                    className="hidden sm:inline-flex"
                  >
                    {reserveData.subscription_tier === 'cuidado' ? (
                      <Sparkles className="size-3 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />
                    ) : (
                      <Coins className="size-3 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />
                    )}
                    {reserveData.subscription_tier === 'cuidado'
                      ? (reserveData.subscription_status === 'past_due' ? dict.patientPortal.subscription.planCuidadoPastDue : dict.patientPortal.subscription.planCuidadoActive)
                      : dict.patientPortal.subscription.planFree}
                  </BadgeAM>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {/* Botón de Saldo en Header */}
              {walletSummary && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setIsWalletPopoverOpen(!isWalletPopoverOpen)}
                    className="au-press inline-flex min-h-[36px] items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--au-sky-subtle,#f0f9ff)] hover:bg-[var(--au-sky-tint,#e0f2fe)] border border-[var(--au-sky-border,#bae6fd)] text-[var(--au-text-primary)] text-xs font-semibold transition-all motion-reduce:transition-none shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
                    title={isPt ? 'Ver saldo disponível' : 'Ver saldo disponible'}
                  >
                    <Wallet className="size-3.5 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />
                    <span className="tabular-nums">{getWalletFabText()}</span>
                  </button>

                  <AnimatePresence>
                    {isWalletPopoverOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: 8, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 8, scale: 0.95 }}
                        transition={{ duration: 0.15 }}
                        className="absolute right-0 mt-2 w-72 overflow-hidden rounded-3xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] p-5 shadow-2xl z-50"
                      >
                        <div className="flex items-center gap-2.5 mb-4 pb-3 border-b border-[var(--au-border)]">
                          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--au-sky-subtle,#f0f9ff)] text-[var(--au-icon-rx,#0ea5e9)] ring-1 ring-[var(--au-sky-border,#bae6fd)]">
                            <Wallet className="h-5 w-5" aria-hidden="true" />
                          </div>
                          <div>
                            <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--au-text-muted)]">
                              {dict.patientPortal.wallet.title}
                            </p>
                            <p className="text-xs text-[var(--au-text-secondary)] font-medium">
                              {dict.patientPortal.wallet.subtitle}
                            </p>
                          </div>
                        </div>

                        {/* Wallet Balance Info Grid */}
                        <div className="space-y-2.5 mb-4">
                          <div className="flex items-center justify-between p-2.5 rounded-2xl bg-[var(--au-surface)] border border-[var(--au-sky-border,#bae6fd)]">
                            <div className="flex items-center gap-2">
                              <CreditCard className="h-4 w-4 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />
                              <span className="text-xs font-semibold text-[var(--au-text-secondary)]">{dict.patientPortal.wallet.balanceAvailable}</span>
                            </div>
                            <span className="text-sm font-bold tabular-nums text-[var(--au-text-primary)]">
                              {formatWalletBalance(walletSummary.balance.available_credit_cents, walletCurrency)}
                            </span>
                          </div>

                          {walletSummary.balance.locked_credit_cents > 0 && (
                            <div className="flex items-center justify-between p-2.5 rounded-2xl bg-[var(--au-sky-subtle,#f0f9ff)] border border-[var(--au-sky-border,#bae6fd)]">
                              <span className="text-xs font-semibold text-[var(--au-text-secondary)]">
                                {isPt ? 'Saldo reservado' : 'Saldo reservado'}
                              </span>
                              <span className="text-sm font-bold tabular-nums text-[var(--au-text-primary)]">
                                {formatWalletBalance(walletSummary.balance.locked_credit_cents, walletCurrency)}
                              </span>
                            </div>
                          )}

                          <div className={`flex items-center justify-between p-2.5 rounded-2xl border ${
                            freeConsults > 0
                              ? 'bg-[var(--au-success-surface)] border-[var(--au-success-border)]'
                              : 'bg-[var(--au-surface)] border-[var(--au-border)] opacity-70'
                          }`}>
                            <div className="flex items-center gap-2">
                              <Gift className={`h-4 w-4 ${freeConsults > 0 ? 'text-[var(--au-icon-success,#00a846)]' : 'text-[var(--au-text-muted)]'}`} aria-hidden="true" />
                              <span className="text-xs font-semibold text-[var(--au-text-secondary)]">{dict.patientPortal.wallet.giftConsults}</span>
                            </div>
                            <span className={`text-sm font-bold ${freeConsults > 0 ? 'text-[var(--au-success-text)]' : 'text-[var(--au-text-muted)]'}`}>
                              {freeConsults > 0
                                ? formatPlural(
                                    activeLocale,
                                    freeConsults,
                                    isPt
                                      ? { one: '{n} disponível', other: '{n} disponíveis' }
                                      : { one: '{n} disponible', other: '{n} disponibles' },
                                  )
                                : dict.patientPortal.wallet.none}
                            </span>
                          </div>
                        </div>

                        {(walletSummary.movements?.length ?? 0) > 0 && (
                          <div className="mb-4 border-t border-[var(--au-border)] pt-3">
                            <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-[var(--au-text-muted)]">
                              {isPt ? 'Últimas transações' : 'Últimos movimientos'}
                            </p>
                            <div className="space-y-1.5">
                              {walletSummary.movements?.slice(0, 3).map((movement) => {
                                const isDebit =
                                  movement.amount_cents < 0 ||
                                  movement.kind === 'debit' ||
                                  movement.kind === 'appointment_payment' ||
                                  movement.kind === 'lock'
                                const sign = movement.amount_cents === 0 ? '' : isDebit ? '−' : '+'
                                return (
                                  <div key={movement.id} className="flex items-center justify-between gap-2 text-xs">
                                    <span className="truncate text-[var(--au-text-muted)]">
                                      {formatLocalDate(
                                        activeLocale,
                                        movement.created_at,
                                        { day: '2-digit', month: 'short' },
                                        localization.timeZone,
                                      )}
                                    </span>
                                    <span className="font-semibold tabular-nums text-[var(--au-text-primary)]">
                                      {sign}
                                      {formatMoneyFromCents(
                                        Math.abs(movement.amount_cents),
                                        movement.currency,
                                        activeLocale,
                                        { allowZero: true },
                                      )}
                                    </span>
                                  </div>
                                )
                              })}
                            </div>
                          </div>
                        )}

                        <div className="flex flex-col gap-2">
                          <a
                            href="/patients/reserva-saude"
                            className="au-press w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-2xl bg-[var(--au-brand-primary,#0ea5e9)] py-2.5 text-xs font-bold text-[var(--au-brand-on-primary,#050505)] transition motion-reduce:transition-none hover:bg-[var(--au-brand-primary-pressed,#0284c7)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
                          >
                            <Coins className="h-3.5 w-3.5" aria-hidden="true" />
                            {dict.patientPortal.wallet.reserveSaudeBtn}
                          </a>
                          <ButtonAM
                            type="button"
                            variant="secondary"
                            size="sm"
                            fullWidth
                            onClick={() => {
                              setIsWalletPopoverOpen(false);
                              setIsTopupModalOpen(true);
                            }}
                            icon={<Plus className="h-3.5 w-3.5 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />}
                            className="rounded-2xl"
                          >
                            {dict.patientPortal.wallet.topupBtn}
                          </ButtonAM>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )}

              <PatientNotificationsBell locale={activeLocale} />

              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => setShowMenu(!showMenu)}
                  aria-label={isPt ? 'Abrir menu' : 'Abrir menú'}
                  className="p-2 hover:bg-[var(--au-sky-subtle,#f0f9ff)] rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
                >
                  <Menu className="size-5 text-[var(--au-text-secondary)]" aria-hidden="true" />
                </button>

                {showMenu && (
                  <motion.div
                    className="absolute right-0 mt-2 w-48 bg-[var(--au-bg)] border border-[var(--au-sky-border,#bae6fd)] rounded-2xl shadow-2xl overflow-hidden"
                    initial={{ opacity: 0, y: -10, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ type: "spring", duration: 0.3 }}
                  >
                    <a href="/patients/profile" className="flex items-center gap-2.5 w-full px-4 py-3 text-left text-sm text-[var(--au-text-primary)] hover:bg-[var(--au-sky-subtle,#f0f9ff)] transition-colors">
                      <User className="h-4 w-4 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" /> {dict.patientPortal.home.profile}
                    </a>
                    <a href="/patients/settings" className="flex items-center gap-2.5 w-full px-4 py-3 text-left text-sm text-[var(--au-text-primary)] hover:bg-[var(--au-sky-subtle,#f0f9ff)] transition-colors">
                      <Settings className="h-4 w-4 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" /> {dict.patientPortal.home.settings}
                    </a>
                    <div className="border-t border-[var(--au-border)]" />
                    <button
                      type="button"
                      onClick={handleSignOut}
                      disabled={signingOut}
                      className="flex items-center gap-2.5 w-full px-4 py-3 text-left text-sm font-medium text-[var(--au-danger-text)] hover:bg-[var(--au-danger-surface)] transition-colors"
                    >
                      <LogOut className="h-4 w-4" aria-hidden="true" /> {signingOut ? dict.patientPortal.home.loggingOut : dict.patientPortal.home.logout}
                    </button>
                  </motion.div>
                )}
              </div>
            </div>
          </div>
        </motion.header>

        {/* Immediate-care hero: primary patient action, visible without scrolling */}
        <section
          aria-labelledby="patient-home-immediate-title"
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-12 pt-4 sm:pt-5 md:pt-8"
        >
          <CardAM variant="elevated" padding="none" className="relative isolate overflow-hidden rounded-[2rem]">
            <div className="relative h-20 overflow-hidden sm:h-32" aria-hidden="true">
              <img
                src="/images/hero_patient_bg.jpg"
                alt=""
                loading="eager"
                decoding="async"
                className="h-full w-full object-cover object-[center_35%]"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-white/10 via-white/20 to-white/50" />
            </div>
            <div className="relative flex flex-col gap-3 sm:gap-5 p-4 sm:p-6 lg:p-10">
              <div className="max-w-3xl space-y-2">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--au-text-muted)]">
                  {greeting}
                </p>
                <h2 className="text-2xl font-bold leading-tight tracking-tight text-[var(--au-text-primary)] sm:text-3xl">
                  {firstName}, {dict.patientPortal.metrics.healthInControl}
                </h2>
                <p className="text-sm leading-6 text-[var(--au-text-secondary)] sm:text-base">
                  {dict.patientPortal.metrics.allReady}
                </p>
              </div>

              <BadgeAM variant="primary" size="md" className="w-fit py-1.5 font-bold tracking-wide">
                <Zap aria-hidden="true" className="size-3.5 text-[var(--au-icon-rx,#0ea5e9)]" />
                {dict.patientPortal.immediateCare.tag}
              </BadgeAM>

              <div className="max-w-3xl space-y-3">
                <h1 id="patient-home-immediate-title" className="text-3xl font-bold leading-tight tracking-tight text-[var(--au-text-primary)] sm:text-4xl lg:text-5xl">
                  {dict.patientPortal.immediateCare.title}
                </h1>
                <p className="max-w-2xl text-sm leading-6 text-[var(--au-text-secondary)] sm:text-base sm:leading-7">
                  {dict.patientPortal.immediateCare.subtitle}
                </p>
              </div>

              <div className="flex flex-wrap gap-2" aria-label={dict.patientPortal.immediateCare.title}>
                <BadgeAM variant="primary" size="md" className="bg-white/95 py-1.5 text-xs sm:text-sm shadow-2xs">
                  <Stethoscope aria-hidden="true" className="size-4 text-[var(--au-icon-rx,#0ea5e9)]" />
                  {dict.patientPortal.immediateCare.chips.consultation}
                </BadgeAM>
                <BadgeAM variant="primary" size="md" className="bg-white/95 py-1.5 text-xs sm:text-sm shadow-2xs">
                  <FileText aria-hidden="true" className="size-4 text-[var(--au-icon-orders,#6d28d9)]" />
                  {dict.patientPortal.immediateCare.chips.documents}
                </BadgeAM>
                <BadgeAM variant="primary" size="md" className="bg-white/95 py-1.5 text-xs sm:text-sm shadow-2xs">
                  <MapPin aria-hidden="true" className="size-4 text-[var(--au-icon-success,#00a846)]" />
                  {dict.patientPortal.immediateCare.chips.pharmacy}
                </BadgeAM>
              </div>

              <div className="flex w-full flex-col gap-2.5">
                <a
                  href={PATIENT_CANONICAL_ROUTES.immediateCare}
                  className="au-press inline-flex min-h-14 w-full items-center justify-center gap-3 rounded-2xl bg-[var(--au-brand-primary,#0ea5e9)] px-6 py-4 text-base font-bold text-[var(--au-brand-on-primary,#050505)] shadow-md transition motion-reduce:transition-none hover:bg-[var(--au-brand-primary-pressed,#0284c7)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--au-focus-ring)]/40"
                >
                  {dict.patientPortal.immediateCare.cta}
                  <ArrowRight aria-hidden="true" className="size-5" />
                </a>
                <p className="text-center text-xs font-medium text-[var(--au-text-muted)] sm:text-sm">
                  {dict.patientPortal.immediateCare.hint}
                </p>
                <a
                  href={PATIENT_CANONICAL_ROUTES.requestCare}
                  className="au-press inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] px-5 py-3 text-sm font-semibold text-[var(--au-text-primary)] transition-colors motion-reduce:transition-none hover:border-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-sky-subtle,#f0f9ff)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--au-focus-ring)]/25"
                >
                  <Calendar aria-hidden="true" className="size-4 text-[var(--au-icon-rx,#0ea5e9)]" />
                  {dict.patientPortal.immediateCare.scheduledCta}
                </a>
                {pharmacyAvailable ? (
                  <a
                    href={PATIENT_CANONICAL_ROUTES.pharmacyCare}
                    className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] px-5 py-3 text-sm font-semibold text-[var(--au-text-primary)] transition-colors motion-reduce:transition-none hover:border-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-sky-subtle,#f0f9ff)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--au-focus-ring)]/25"
                  >
                    <MapPin aria-hidden="true" className="size-4 text-[var(--au-icon-success,#00a846)]" />
                    {dict.patientPortal.immediateCare.pharmacyCta}
                  </a>
                ) : !sessionLoading && (
                  <div className="text-center text-sm text-[var(--au-text-secondary)]">
                    <p>{dict.patientPortal.immediateCare.pharmacyUnavailable}</p>
                    <a href={`${PATIENT_CANONICAL_ROUTES.pharmacyCare}?recover=1`} className="font-semibold underline">
                      {dict.patientPortal.immediateCare.pharmacyRecovery}
                    </a>
                  </div>
                )}
              </div>
            </div>
          </CardAM>
        </section>

        {/* Main Content */}
        <motion.main className="relative bg-[var(--au-surface)]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-12 py-5 sm:py-8 space-y-8 sm:space-y-12">

            {/* ── CAROUSEL MÉDICOS DISPONIBLES (COMPACT ~13%) ── */}
            <AvailableDoctorsCarousel
              doctors={carouselDoctors}
              isLoading={doctorsLoading}
              compact
              locale={activeLocale}
            />

            {/* ── BANNER / BADGE MINHA RESERVA DE SAÚDE COM FECHAR ── */}
            <AnimatePresence mode="wait">
              {showReservaBanner && reserveData?.subscription_tier !== 'cuidado' ? (
                <motion.section
                  initial={{ opacity: 0, y: -12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, height: 0, marginBottom: 0, overflow: 'hidden' }}
                  transition={{ duration: 0.26 }}
                  className="relative overflow-hidden rounded-3xl bg-[var(--au-bg)] text-[var(--au-text-primary)] p-5 sm:p-6 md:p-8 shadow-[0_8px_24px_rgba(14,165,233,0.10)] border border-[var(--au-sky-border,#bae6fd)]"
                >
                  {/* Botón de cerrar badge */}
                  <button
                    type="button"
                    onClick={() => setShowReservaBanner(false)}
                    className="absolute top-4 right-4 flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full bg-[var(--au-sky-subtle,#f0f9ff)] hover:bg-[var(--au-sky-tint,#e0f2fe)] text-[var(--au-text-secondary)] hover:text-[var(--au-text-primary)] transition-colors z-20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
                    title={reserveCopy.close}
                    aria-label={reserveCopy.close}
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>

                  <div className="relative z-10 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-8">
                    <div className="space-y-3 max-w-2xl">
                      <BadgeAM variant="primary" size="md" className="uppercase tracking-wider">
                        <Coins className="size-3.5 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />
                        {reserveCopy.freeLabel}
                      </BadgeAM>
                      <h2 className="text-3xl md:text-4xl font-semibold tracking-tight text-[var(--au-text-primary)]">
                        {reserveCopy.subscriptionTitle}
                      </h2>
                      <p className="text-[var(--au-text-secondary)] text-sm md:text-base leading-relaxed">
                        {reserveCopy.benefitIntro} <strong className="text-[var(--au-text-primary)] font-semibold">{reserveCopy.benefitUse} </strong>
                        <strong className="text-[var(--au-text-primary)] font-semibold">{reserveCopy.benefitAccumulate} (+{RESERVA_SAUDE.monthlyCredits} {reserveCopy.monthlyCreditsLabel}) </strong>
                        {reserveCopy.benefitTail}
                      </p>
                    </div>

                    {/* Saldo e Capacidade */}
                    <div className="w-full lg:w-auto min-w-[280px] bg-[var(--au-sky-subtle,#f0f9ff)] rounded-2xl border border-[var(--au-sky-border,#bae6fd)] p-5 shadow-xs space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[var(--au-text-secondary)] uppercase tracking-wider">{reserveCopy.balanceAvailable}</span>
                        <Coins className="size-5 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />
                      </div>
                      <div className="flex items-baseline gap-2">
                        <span className="text-4xl font-bold tabular-nums text-[var(--au-text-primary)] tracking-tight">
                          {reserveData?.benefit_balance ?? 0}
                        </span>
                        <span className="text-sm font-semibold text-[var(--au-text-secondary)]">{reserveCopy.creditUnit}</span>
                      </div>
                      <div className="space-y-1.5 pt-1">
                        <div className="flex justify-between text-xs text-[var(--au-text-muted)]">
                          <span>{reserveCopy.capacityLabel}</span>
                          <span className="tabular-nums">{reserveData?.benefit_balance ?? 0} / {reserveData?.max_cap_credits ?? RESERVA_SAUDE.maxCapCredits} {reserveCopy.pointsLabel}</span>
                        </div>
                        <div className="w-full h-2 bg-[var(--au-bg)] border border-[var(--au-sky-border,#bae6fd)] rounded-full overflow-hidden">
                          <div 
                            className="h-full bg-[var(--au-brand-primary,#0ea5e9)] rounded-full transition-all duration-500 motion-reduce:transition-none" 
                            style={{ width: `${Math.min(Math.round(((reserveData?.benefit_balance ?? 0) / (reserveData?.max_cap_credits ?? RESERVA_SAUDE.maxCapCredits)) * 100), 100)}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Upsell / Ativar Plano Cuidado */}
                  <div className="mt-8 pt-6 border-t border-[var(--au-border)] flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base md:text-lg font-semibold text-[var(--au-text-primary)]">
                          {reserveCopy.activatePlanTitle} {formattedReserveMonthlyPrice}{isPt ? '/mês' : '/mes'}
                        </h3>
                        <BadgeAM variant="success" size="sm" className="uppercase tracking-wider">
                          {reserveCopy.paymentMethods}
                        </BadgeAM>
                      </div>
                      <p className="text-[var(--au-text-muted)] text-xs md:text-sm">
                        {reserveCopy.planDescriptionPrefix} {RESERVA_SAUDE.monthlyCredits} {reserveCopy.planDescriptionSuffix}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
                      <ButtonAM
                        type="button"
                        variant="primary"
                        size="md"
                        onClick={() => setShowPixSubscriptionModal(true)}
                        icon={<Sparkles className="size-4" aria-hidden="true" />}
                        className="rounded-full px-6"
                      >
                        {reserveCopy.subscribeWithPix} ({formattedReserveMonthlyPrice})
                      </ButtonAM>
                      <a
                        href="/patients/reserva-saude"
                        className="inline-flex min-h-[44px] items-center gap-1.5 px-4 py-2.5 rounded-full bg-[var(--au-bg)] hover:bg-[var(--au-sky-subtle,#f0f9ff)] border border-[var(--au-sky-border,#bae6fd)] text-[var(--au-text-primary)] text-xs font-semibold transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
                      >
                        {reserveCopy.viewDetails}
                        <ArrowRight className="size-3.5 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />
                      </a>
                    </div>
                  </div>

                  {/* Sub-informações: Catálogo e Extrato */}
                  <div className="mt-6 pt-6 border-t border-[var(--au-border)] grid md:grid-cols-2 gap-4 text-xs text-[var(--au-text-secondary)]">
                    <div className="p-4 rounded-2xl bg-[var(--au-surface)] border border-[var(--au-border)] space-y-1.5">
                      <div className="flex items-center gap-2 text-[var(--au-text-primary)] font-semibold text-sm">
                        <Stethoscope className="size-4 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />
                        {reserveCopy.catalogTitle}
                      </div>
                      <p className="leading-relaxed">
                        {reserveCopy.catalogDescription}
                      </p>
                    </div>

                    <div className="p-4 rounded-2xl bg-[var(--au-surface)] border border-[var(--au-border)] space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[var(--au-text-primary)] font-semibold text-sm flex items-center gap-2">
                          <FileText className="size-4 text-[var(--au-icon-orders,#6d28d9)]" aria-hidden="true" />
                          {reserveCopy.ledgerTitle}
                        </span>
                        <span className="text-[10px] text-[var(--au-text-muted)]">{reserveCopy.ledgerFilters}</span>
                      </div>
                      <p className="text-[var(--au-text-muted)] italic">
                        {reserveCopy.emptyLedger}
                      </p>
                    </div>
                  </div>
                </motion.section>
              ) : reserveData?.subscription_tier !== 'cuidado' ? (
                <motion.div
                  key="banner-collapsed"
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  className="flex justify-start"
                >
                  <button
                    type="button"
                    onClick={() => setShowReservaBanner(true)}
                    className="au-press inline-flex min-h-[40px] items-center gap-2 px-4 py-2 rounded-full bg-[var(--au-bg)] hover:bg-[var(--au-sky-subtle,#f0f9ff)] border border-[var(--au-sky-border,#bae6fd)] text-[var(--au-text-primary)] text-xs font-semibold transition-all shadow-2xs group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
                  >
                    <Sparkles className="size-3.5 text-[var(--au-icon-rx,#0ea5e9)] group-hover:scale-110 transition-transform" aria-hidden="true" />
                    <span>{isPt ? 'Ver planos da AutaMédica' : 'Ver planes de AutaMédica'}</span>
                  </button>
                </motion.div>
              ) : null}
            </AnimatePresence>

            {/* Status Section */}
            <motion.section
              className="grid lg:grid-cols-2 gap-16 lg:gap-24"
              initial={{ opacity: 0 }}
              whileInView={{ opacity: 1 }}
              viewport={{ once: true, margin: "-100px" }}
              transition={{ duration: 0.5 }}
            >
              <div>
                <BadgeAM
                  variant={!anamnesisCompleted ? 'primary' : 'success'}
                  size="md"
                  className="mb-6"
                >
                  {!anamnesisCompleted ? (
                    <><AlertCircle className="size-3.5 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" /> {dict.patientPortal.metrics.actionRequired}</>
                  ) : (
                    <><Check className="size-3.5 text-[var(--au-icon-success,#00a846)]" aria-hidden="true" /> {dict.patientPortal.metrics.active}</>
                  )}
                </BadgeAM>

                <motion.h2
                  className="text-4xl lg:text-5xl text-[var(--au-text-primary)] mb-6 leading-tight"
                  initial={{ opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: 0.1 }}
                >
                  {!anamnesisCompleted
                    ? dict.patientPortal.metrics.completeHistory
                    : dict.patientPortal.metrics.allReady}
                </motion.h2>

                <motion.p
                  className="text-lg text-[var(--au-text-muted)] mb-10 max-w-md"
                  initial={{ opacity: 0 }}
                  whileInView={{ opacity: 1 }}
                  viewport={{ once: true }}
                  transition={{ delay: 0.15 }}
                >
                  {!anamnesisCompleted
                    ? dict.patientPortal.metrics.completeToStart
                    : (isPt ? 'Acesse consultas, receitas e benefícios' : 'Accedé a consultas, recetas y beneficios')}
                </motion.p>

                <motion.a
                  href={!anamnesisCompleted ? PATIENT_CANONICAL_ROUTES.anamnesis : PATIENT_CANONICAL_ROUTES.requestCare}
                  className="au-press group inline-flex min-h-12 items-center gap-2 px-7 py-4 bg-[var(--au-brand-primary,#0ea5e9)] text-[var(--au-brand-on-primary,#050505)] font-semibold rounded-full shadow-sm hover:bg-[var(--au-brand-primary-pressed,#0284c7)] transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2"
                  initial={{ opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: 0.2 }}
                >
                  {!anamnesisCompleted
                    ? (isPt ? 'Completar agora' : 'Completar ahora')
                    : dict.patientPortal.metrics.bookAppointment}
                  <ArrowRight className="size-4 group-hover:translate-x-1 transition-transform" aria-hidden="true" />
                </motion.a>
              </div>

              {/* Metrics */}
              <div className="space-y-10">
                <motion.div
                  initial={{ opacity: 0, x: 12 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: 0.15 }}
                >
                  <div className="flex items-end justify-between mb-3">
                    <span className="text-[var(--au-text-muted)]">{dict.patientPortal.metrics.clinicalHistory}</span>
                    <span className="text-5xl text-[var(--au-text-primary)] tabular-nums">{anamnesisProgress}</span>
                  </div>
                  <div className="h-1.5 bg-[var(--au-sky-tint,#e0f2fe)] rounded-full overflow-hidden">
                    <motion.div
                      className="h-full bg-[var(--au-brand-primary,#0ea5e9)] rounded-full"
                      initial={{ width: 0 }}
                      whileInView={{ width: `${anamnesisProgress}%` }}
                      viewport={{ once: true }}
                      transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1], delay: 0.2 }}
                    />
                  </div>
                </motion.div>

                <motion.div
                  initial={{ opacity: 0, x: 12 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: 0.2 }}
                >
                  <div className="flex items-end justify-between mb-3">
                    <span className="text-[var(--au-text-muted)]">{dict.patientPortal.metrics.completeProfile}</span>
                    <span className="text-5xl text-[var(--au-text-primary)] tabular-nums">{profileProgress}</span>
                  </div>
                  <div className="h-1.5 bg-[var(--au-disabled-surface)] rounded-full overflow-hidden">
                    <motion.div
                      className="h-full bg-[var(--au-icon-success,#00a846)] rounded-full"
                      initial={{ width: 0 }}
                      whileInView={{ width: `${profileProgress}%` }}
                      viewport={{ once: true }}
                      transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1], delay: 0.25 }}
                    />
                  </div>
                </motion.div>

                <motion.div
                  initial={{ opacity: 0, x: 12 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: 0.25 }}
                >
                  <div className="flex items-end justify-between mb-3">
                    <span className="text-[var(--au-text-muted)]">{dict.patientPortal.metrics.freeConsultations}</span>
                    <span className="text-5xl text-[var(--au-text-primary)] tabular-nums">{freeConsults}</span>
                  </div>
                  <div className="h-1.5 bg-[var(--au-sky-tint,#e0f2fe)] rounded-full overflow-hidden">
                    <motion.div
                      className="h-full bg-[var(--au-brand-primary,#0ea5e9)] rounded-full"
                      initial={{ width: 0 }}
                      whileInView={{ width: `${Math.min((freeConsults / 5) * 100, 100)}%` }}
                      viewport={{ once: true }}
                      transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1], delay: 0.3 }}
                    />
                  </div>
                </motion.div>
              </div>
            </motion.section>

            {/* Upcoming Appointment */}
            {hasUpcomingAppointment && upcomingAppointment && (
              <motion.section
                className="border-t border-[var(--au-border)] pt-24 lg:pt-32"
                initial={{ opacity: 0 }}
                whileInView={{ opacity: 1 }}
                viewport={{ once: true, margin: "-100px" }}
              >
                <div className="mb-8 flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-[var(--au-brand-primary,#0ea5e9)] text-[var(--au-brand-on-primary,#050505)] rounded-full text-xs font-bold">
                    {upcomingAppointment.status === 'in_progress' ? dict.patientPortal.home.live : dict.patientPortal.home.next}
                  </div>
                  {upcomingStatusMeta && (
                    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${upcomingStatusMeta.badgeClass}`}>
                      {upcomingStatusMeta.label}
                    </span>
                  )}
                </div>

                <div className="grid lg:grid-cols-3 gap-12 lg:gap-16">
                  <div className="lg:col-span-2">
                    <h3 className="text-4xl lg:text-5xl text-[var(--au-text-primary)] mb-4 leading-tight">
                      {upcomingAppointment.doctor
                        ? `Dr. ${upcomingAppointment.doctor.first_name ?? ''} ${upcomingAppointment.doctor.last_name ?? ''}`.trim()
                        : dict.patientPortal.home.scheduled}
                    </h3>
                    <p className="text-lg text-[var(--au-text-muted)] mb-8">
                      {patientSpecialty(upcomingAppointment.doctor?.specialty, activeLocale) || (isPt ? 'Clínica geral' : 'General')}
                      {upcomingTelemedicine ? ' · Videoconsulta' : ''}
                    </p>

                    <div className="flex flex-col sm:flex-row sm:items-center gap-6">
                      <div>
                        <p className="text-sm text-[var(--au-text-muted)] mb-1">{dict.patientPortal.home.dateTime}</p>
                        <p className="text-lg font-medium text-[var(--au-text-primary)] capitalize">
                          {upcomingSchedule
                            ? `${upcomingSchedule.relativeDay.label ? `${upcomingSchedule.relativeDay.label}, ` : ''}${upcomingSchedule.dateLabel} · ${upcomingSchedule.timeLabel}`
                            : ''}
                        </p>
                        {upcomingSchedule && (
                          <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--au-text-secondary)]">
                            <Globe className="size-3.5 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />
                            <span>{upcomingSchedule.timeZoneLabel}</span>
                            {upcomingSchedule.doctorTimeLabel && (
                              <span className="text-[var(--au-text-muted)]">
                                · {isPt ? 'Médico:' : 'Médico:'} {upcomingSchedule.doctorTimeLabel}
                                {upcomingSchedule.doctorTimeZoneLabel ? ` (${upcomingSchedule.doctorTimeZoneLabel})` : ''}
                              </span>
                            )}
                          </p>
                        )}
                        {upcomingPriceCents != null && (
                          <p className="mt-1.5 text-sm font-semibold tabular-nums text-[var(--au-text-primary)]">
                            {formatMoneyFromCents(upcomingPriceCents, upcomingCurrency, activeLocale)}
                          </p>
                        )}
                      </div>

                      {canJoinUpcomingTelemedicine && upcomingTelemedicine && (
                        <ButtonAM
                          type="button"
                          variant="primary"
                          size="lg"
                          locale={activeLocale}
                          onClick={() => { clearJoinError(); void joinAppointment(upcomingTelemedicine.id) }}
                          loading={joiningAppointmentId === upcomingTelemedicine.id}
                          loadingLabel={dict.patientPortal.home.openingRoom}
                          disabled={joiningAppointmentId === upcomingTelemedicine.id}
                          icon={<Video className="size-5" aria-hidden="true" />}
                          className="rounded-full px-7"
                        >
                          {dict.patientPortal.home.join}
                          <ArrowRight className="size-4" aria-hidden="true" />
                        </ButtonAM>
                      )}
                    </div>
                    {joinError && canJoinUpcomingTelemedicine && (
                      <MotionFeedbackContainer role="alert" ariaLive="assertive" className="mt-3 text-sm font-medium text-[var(--au-danger-text)]">
                        {joinError}
                      </MotionFeedbackContainer>
                    )}
                  </div>

                  <div className="flex items-center justify-center lg:justify-end">
                    <div className="size-32 rounded-full bg-[var(--au-sky-tint,#e0f2fe)] border border-[var(--au-sky-border,#bae6fd)] flex items-center justify-center">
                      <Calendar className="size-16 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />
                    </div>
                  </div>
                </div>
              </motion.section>
            )}

            {/* Onboarding Checklist */}
            {incompleteItems.length > 0 && (
              <motion.section
                className="border-t border-[var(--au-border)] pt-24 lg:pt-32"
                initial={{ opacity: 0 }}
                whileInView={{ opacity: 1 }}
                viewport={{ once: true, margin: "-100px" }}
              >
                <h3 className="text-3xl lg:text-4xl text-[var(--au-text-primary)] mb-12">
                  {dict.patientPortal.home.completeProfile}
                </h3>

                <div className="grid lg:grid-cols-2 gap-4">
                  {incompleteItems.map((item) => (
                    <a
                      key={item.id}
                      href={item.link}
                      className="au-interactive group flex items-center gap-4 p-6 bg-[var(--au-bg)] border border-[var(--au-sky-border,#bae6fd)] rounded-2xl shadow-[var(--au-elevation-card)] hover:border-[var(--au-brand-primary,#0ea5e9)] transition-all"
                    >
                      <div className="size-6 rounded-full border-2 border-[var(--au-border-strong)] group-hover:border-[var(--au-brand-primary,#0ea5e9)] flex items-center justify-center shrink-0 transition-colors" />
                      <span className="flex-1 font-medium text-[var(--au-text-primary)] transition-colors">
                        {item.label}
                      </span>
                      <ArrowRight className="size-5 text-[var(--au-text-muted)] group-hover:text-[var(--au-icon-rx,#0ea5e9)] group-hover:translate-x-1 transition-all" aria-hidden="true" />
                    </a>
                  ))}
                </div>
              </motion.section>
            )}


            {/* Services Grid */}
            <motion.section
              className="border-t border-[var(--au-border)] pt-24 lg:pt-32"
              initial={{ opacity: 0 }}
              whileInView={{ opacity: 1 }}
              viewport={{ once: true, margin: "-100px" }}
            >
              <h3 className="text-3xl lg:text-4xl text-[var(--au-text-primary)] mb-12">
                {isPt ? 'Como podemos te ajudar?' : '¿Cómo te ayudamos?'}
              </h3>

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {services.map((action, i) => (
                  <motion.a
                    key={action.label}
                    href={action.href}
                    aria-disabled={!action.href || undefined}
                    style={action.href ? undefined : { cursor: 'default' }}
                    className="au-interactive group relative flex flex-col justify-between p-7 text-left border border-[var(--au-sky-border,#bae6fd)] rounded-3xl hover:border-[var(--au-brand-primary,#0ea5e9)] bg-[var(--au-bg)] shadow-[var(--au-elevation-card)] hover:shadow-xl transition-all duration-300 motion-reduce:transition-none cursor-pointer overflow-hidden min-h-[220px]"
                    initial={{ opacity: 0, y: 12 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{ delay: i * 0.03 }}
                  >
                    {/* Card Background Texture */}
                    <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none rounded-3xl">
                      <img
                        src={action.bgImage}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover object-right-top opacity-90 group-hover:opacity-100 group-hover:scale-105 transition-all duration-500 motion-reduce:transition-none"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-white via-white/75 to-transparent" />
                    </div>

                    <div className="relative z-10 flex flex-col justify-between h-full">
                      <div className="flex items-center justify-between">
                        {action.iconImage ? (
                          <div className="size-14 rounded-2xl overflow-hidden shadow-md border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] shrink-0 group-hover:scale-105 group-hover:border-[var(--au-brand-primary,#0ea5e9)] transition-all duration-300 motion-reduce:transition-none">
                            <img
                              src={action.iconImage}
                              alt=""
                              loading="lazy"
                              decoding="async"
                              className="w-full h-full object-cover scale-125"
                            />
                          </div>
                        ) : (
                          <div className={`size-14 rounded-2xl flex items-center justify-center shadow-md border shrink-0 group-hover:scale-105 transition-transform duration-300 motion-reduce:transition-none ${'iconTone' in action && action.iconTone ? action.iconTone : 'bg-[var(--au-sky-subtle,#f0f9ff)] text-[var(--au-icon-rx,#0ea5e9)] border-[var(--au-sky-border,#bae6fd)]'}`}>
                            <action.icon className="size-7" strokeWidth={1.8} aria-hidden="true" />
                          </div>
                        )}
                        <div className="flex items-center gap-2">
                          {action.badge && (
                            <BadgeAM variant="primary" size="sm">
                              {action.badge}
                            </BadgeAM>
                          )}
                          {action.href && (
                            <div className="size-8 rounded-full bg-white/90 backdrop-blur-sm border border-[var(--au-sky-border,#bae6fd)] flex items-center justify-center text-[var(--au-text-muted)] group-hover:text-[var(--au-icon-rx,#0ea5e9)] group-hover:translate-x-0.5 transition-all shadow-xs">
                              <ArrowRight className="size-4" aria-hidden="true" />
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="mt-8">
                        <p className="text-[var(--au-text-primary)] font-bold text-lg tracking-tight">
                          {action.label}
                        </p>
                        <p className="text-xs text-[var(--au-text-secondary)] leading-relaxed mt-1 font-medium">
                          {action.desc}
                        </p>
                      </div>
                    </div>
                  </motion.a>
                ))}
              </div>
            </motion.section>

            <div className="h-32" />
          </div>
        </motion.main>

        {/* Bottom Navigation - Mobile Only */}
        <nav className="lg:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-xl border-t border-[var(--au-sky-border,#bae6fd)] z-50">
          <div className="flex items-center justify-around px-4 py-3">
            {bottomTabs.map((tab) => (
              <motion.a
                key={tab.label}
                href={tab.href}
                className="flex flex-col items-center gap-1.5 px-3 py-2 rounded-xl hover:bg-[var(--au-sky-subtle,#f0f9ff)] transition-colors min-w-[60px] cursor-pointer"
                whileTap={{ scale: 0.95 }}
              >
                <tab.icon className="size-5 text-[var(--au-text-secondary)]" aria-hidden="true" />
                <span className="text-xs text-[var(--au-text-secondary)] font-medium">{tab.label}</span>
              </motion.a>
            ))}
          </div>
        </nav>

        {/* Floating P2P Chat */}
        <PatientDoctorChat locale={activeLocale} />

        {/* Topup Modal */}
        {isTopupModalOpen && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
            {/* Backdrop */}
            <div
              onClick={() => { if (!topupLoading) setIsTopupModalOpen(false) }}
              className="absolute inset-0 bg-black/45 backdrop-blur-sm transition-opacity"
            />

            {/* Modal Content */}
            <div className="relative w-full max-w-md overflow-hidden rounded-[28px] border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] p-6 shadow-2xl transition-all">
              <h3 className="text-xl font-bold tracking-tight text-[var(--au-text-primary)] mb-2">
                {dict.patientPortal.home.topupTitle}
              </h3>
              <p className="text-sm text-[var(--au-text-muted)] mb-6">
                {isPt
                  ? 'Informe o valor e escolha o meio de pagamento na próxima etapa.'
                  : 'Ingresá el monto y elegí el medio de pago en el siguiente paso.'}
              </p>

              <form onSubmit={handleTopup} className="space-y-4">
                {!topupCurrency ? (
                  <div className="rounded-2xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)] p-4 text-sm text-[var(--au-text-primary)]">
                    {isPt
                      ? 'Não foi possível verificar a moeda da carteira. Defina seu país de atendimento no Perfil antes de adicionar saldo.'
                      : 'No se pudo verificar la moneda de la billetera. Definí tu país de atención en Perfil antes de cargar saldo.'}
                  </div>
                ) : (
                  <div>
                    <label htmlFor="topupAmount" className="block text-xs font-semibold uppercase tracking-wider text-[var(--au-text-muted)] mb-2">
                      {isPt
                        ? `Valor para adicionar (${topupCurrency})`
                        : `Monto a cargar (${topupCurrency})`}
                    </label>
                    <div className="relative rounded-2xl border border-[var(--au-border-interactive)] focus-within:border-[var(--au-focus-ring)] focus-within:ring-2 focus-within:ring-[var(--au-focus-ring)]/25 overflow-hidden bg-[var(--au-surface)]">
                      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--au-text-muted)] font-semibold">
                        {topupCurrency === 'BRL' ? 'R$' : '$'}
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
                        className="w-full min-h-[48px] pl-11 pr-16 py-3 bg-transparent text-[var(--au-text-primary)] placeholder:text-[var(--au-text-muted)] focus:outline-none font-semibold text-lg"
                      />
                      <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold text-[var(--au-text-secondary)]">
                        {topupCurrency}
                      </span>
                    </div>
                  </div>
                )}

                {topupError && (
                  <MotionFeedbackContainer
                    role="alert"
                    ariaLive="assertive"
                    className="rounded-xl bg-[var(--au-danger-surface)] border border-[var(--au-danger-border)] p-3 text-xs font-medium text-[var(--au-danger-text)]"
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
                    {dict.patientPortal.home.cancel}
                  </ButtonAM>
                  <ButtonAM
                    type="submit"
                    variant="primary"
                    fullWidth
                    locale={activeLocale}
                    loading={topupLoading}
                    loadingLabel={dict.patientPortal.home.starting}
                    disabled={topupLoading || !topupCurrency}
                    className="rounded-full"
                  >
                    {dict.patientPortal.home.topupAction}
                  </ButtonAM>
                </div>
              </form>
            </div>
          </div>
        )}


        <PixCheckoutModal
          isOpen={showPixSubscriptionModal}
          onClose={() => setShowPixSubscriptionModal(false)}
          type="subscription"
          amountCents={4990}
          locale={activeLocale}
          onSuccess={() => {
            setShowPixSubscriptionModal(false)
            fetchApi<{ success: boolean; data: HealthReserveData }>('/api/patients/reserva-saude')
              .then(res => {
                if (res?.data) setReserveData(res.data)
              })
              .catch(() => {})
          }}
        />
      </div>
    </MotionProvider>
  )
}
