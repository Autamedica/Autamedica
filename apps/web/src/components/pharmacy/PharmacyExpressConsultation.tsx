'use client'
import { useState, useEffect, useCallback, useId, useRef, type FormEvent } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Phone,
  User,
  Video,
  XCircle,
  Loader2,
  ArrowRight,
} from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { getClientI18n, type Locale } from '@/i18n/index'
import type { PharmacyPricing } from '@/lib/pharmacy/intake-config'
import { PATIENT_CANONICAL_ROUTES } from '@/lib/patients/navigation'
import type { DispatchRequest } from '@/lib/pharmacy/pharmacy-on-demand.service'
import type { PatientPharmacySessionCreditState } from '@/lib/pharmacy/patient-credit-recognition'
import {
  parsePharmacyQueueStatus,
  type PharmacyQueueStatus,
} from '@/lib/pharmacy/queue-status'
import GuestCallPage from '@/components/calls/GuestCallPage'
import { JordanPaymentWidget } from './JordanPaymentWidget'
import { LiveMedicalPresenceRadar } from './LiveMedicalPresenceRadar'
import { PharmacyQueueStatusCard } from './PharmacyQueueStatusCard'
import { getBrowserSupabaseClient } from '@/lib/supabase-browser'
import { validCpf } from '@/lib/prescriptions/brazil/cpf'
import { withErrorBoundary } from '@/components/ErrorBoundary'

interface PharmacyExpressConsultationProps {
  pharmacyId?: string | null
  pharmacyName?: string
  initialDni?: string
  initialCareCountry?: 'AR' | 'BR' | null
  recoverPaidReturn?: boolean
  uiLocale?: Locale
  guestCountryLanguage?: boolean
  availableCountries?: readonly ('AR' | 'BR')[]
  referralCode?: string | null
  qrToken?: string | null
  referralPartnerName?: string | null
  jordanPaymentsEnabled?: boolean
  pharmacyPaymentsEnabled?: boolean
  pricingByCountry?: PharmacyPricing
  availableCreditsCount?: number
  isAuthenticatedPatient?: boolean
  initialSessionCreditState?: PatientPharmacySessionCreditState | null
  /** Paciente logueado desde su cuenta (Ref #1571): guardia online, no farmacia. */
  onlineGuardia?: boolean
}

type Step = 'FORM' | 'WAITING' | 'CALL' | 'ENDED' | 'CANCELLED'

type EncounterDocument = {
  id: string; kind: 'memed' | 'core' | 'certificate'; title: string; provider: string;
  createdAt: string; status: string; verificationCode: string | null; downloadUrl: string;
}

const COPY = {
  AR: {
    brand: 'Consulta médica', ready: 'Médico conectado', connectingCall: 'Médico asignado · Conectando sala', restart: 'Nueva consulta', country: 'País de atención',
    document: 'DNI', name: 'Nombre y apellido', phone: 'WhatsApp', reason: 'Motivo',
    nameExample: 'Ej. Juan Pérez', phoneExample: 'Ej. 11 2345-6789', reasonExample: 'Describí brevemente el motivo',
    submit: 'Continuar', submitting: 'Conectando...', searching: 'Buscando médico', elapsed: 'Tiempo',
    patient: 'Paciente', reasonLabel: 'Motivo', cancel: 'Cancelar',
    cancelReady: 'La búsqueda local alcanzó 15 minutos. Podés cancelar la solicitud.',
    ended: 'Consulta finalizada', endedHint: 'La consulta terminó.', cancelled: 'Consulta cancelada', back: 'Volver',
    availabilityChecking: 'Comprobando médicos disponibles en Argentina…',
    availabilityUnavailable: 'No pudimos comprobar la disponibilidad ahora. Volvé a consultar antes de iniciar.',
    noDoctorsAvailable: 'En este momento no hay médicos disponibles en Argentina. Volvé a comprobar la disponibilidad más tarde.',
    doctorsAvailable: (count: number) => count === 1 ? 'Hay 1 médico disponible para atenderte.' : `Hay ${count} médicos disponibles para atenderte.`,
    retryAvailability: 'Volver a comprobar disponibilidad',
  },
  BR: {
    brand: 'Consulta médica de plantão', ready: 'Médico conectado', connectingCall: 'Médico designado · Conectando sala', restart: 'Nova consulta', country: 'País de atendimento',
    document: 'CPF', name: 'Nome completo', phone: 'WhatsApp', reason: 'Motivo',
    nameExample: 'Ex.: João da Silva', phoneExample: 'Ex.: (51) 99999-9999', reasonExample: 'Descreva o motivo em poucas palavras',
    submit: 'Iniciar consulta', submitting: 'Conectando...', searching: 'Buscando médico', elapsed: 'Tempo',
    patient: 'Paciente', reasonLabel: 'Motivo', cancel: 'Cancelar',
    cancelReady: 'A busca local completou 15 minutos. Você pode cancelar a solicitação.',
    ended: 'Consulta finalizada', endedHint: 'A consulta foi concluída.', cancelled: 'Consulta cancelada', back: 'Voltar',
    availabilityChecking: 'Verificando médicos disponíveis no Brasil…',
    availabilityUnavailable: 'Não foi possível confirmar a disponibilidade agora. Consulte novamente antes de iniciar.',
    noDoctorsAvailable: 'No momento não há médicos disponíveis no Brasil. Consulte a disponibilidade novamente mais tarde.',
    doctorsAvailable: (count: number) => count === 1 ? 'Há 1 médico disponível para atender você.' : `Há ${count} médicos disponíveis para atender você.`,
    retryAvailability: 'Verificar disponibilidade novamente',
  },
} as const

const QUICK_REASONS = [
  'Dolor / malestar',
  'Revisar tratamiento',
  'Otro motivo',
] as const

function PharmacyExpressConsultationContent({
  pharmacyId = null,
  pharmacyName,
  referralPartnerName = null,
  initialDni = '',
  initialCareCountry = null,
  recoverPaidReturn = false,
  uiLocale,
  guestCountryLanguage = uiLocale === undefined,
  availableCountries,
  referralCode = null,
  qrToken = null,
  jordanPaymentsEnabled = false,
  pharmacyPaymentsEnabled = false,
  pricingByCountry = {},
  availableCreditsCount = 0,
  isAuthenticatedPatient = false,
  initialSessionCreditState = null,
  onlineGuardia = false,
}: PharmacyExpressConsultationProps) {
  const dniInputId = useId()
  const nameInputId = useId()
  const phoneInputId = useId()
  const reasonInputId = useId()
  const isJordanReferral = referralCode?.toUpperCase() === 'JORDAN'
  const requiresAvailabilityPreflight = true

  const [step, setStep] = useState<Step>('FORM')
  const [formData, setFormData] = useState({
    careCountry: (initialCareCountry ?? initialSessionCreditState?.careCountry ?? '') as '' | 'AR' | 'BR',
    dni: initialDni || initialSessionCreditState?.prefill.dni || '',
    genderCode: (initialSessionCreditState?.prefill.genderCode ?? '') as '' | 'F' | 'M' | 'X',
    name: initialSessionCreditState?.prefill.name || '',
    phone: initialSessionCreditState?.prefill.phone || '',
    reason: '',
  })
  const [reasonCategory, setReasonCategory] = useState<'pain' | 'prescription' | 'other' | ''>('')
  const [waitingSeconds, setWaitingSeconds] = useState(0)
  const [waitingStartedAt, setWaitingStartedAt] = useState<number | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const creatingRequest = useRef(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [lgpdConsent, setLgpdConsent] = useState(false)
  const [recoveryModalOpen, setRecoveryModalOpen] = useState(false)
  const [recoveryDocument, setRecoveryDocument] = useState('')
  const [recoveryPhone, setRecoveryPhone] = useState('')
  const [recoveringQueue, setRecoveringQueue] = useState(false)
  const [recoveryError, setRecoveryError] = useState<string | null>(null)

  // Active request state (Gen 2: pharmacy_dispatch_requests)
  const [requestId, setRequestId] = useState<string | null>(null)
  const [accessToken, setAccessToken] = useState<string | null>(null)
  const [recoveryToken, setRecoveryToken] = useState<string | null>(null)
  const [callRoomId, setCallRoomId] = useState<string | null>(null)
  const [isCallMediaConnected, setIsCallMediaConnected] = useState(false)
  const [countryPaymentApproved, setCountryPaymentApproved] = useState(false)
  const [fundedByCredit, setFundedByCredit] = useState(false)
  const [availableCredits, setAvailableCredits] = useState(
    initialSessionCreditState?.availableConsultationCredits ?? availableCreditsCount,
  )
  const [sessionCreditState, setSessionCreditState] = useState<PatientPharmacySessionCreditState | null>(
    initialSessionCreditState,
  )
  const [authenticatedFromBrowser, setAuthenticatedFromBrowser] = useState(
    isAuthenticatedPatient || initialSessionCreditState?.authenticated === true,
  )
  const [sessionCreditChecking, setSessionCreditChecking] = useState(false)
  const [sessionCreditError, setSessionCreditError] = useState(false)
  const [sessionCreditRefreshKey, setSessionCreditRefreshKey] = useState(0)
  const [onDutyDoctorCount, setOnDutyDoctorCount] = useState<number | null>(null)
  const [availabilityChecked, setAvailabilityChecked] = useState(false)
  const [availabilityLoading, setAvailabilityLoading] = useState(false)
  const [availabilityRefreshKey, setAvailabilityRefreshKey] = useState(0)
  const [documents, setDocuments] = useState<EncounterDocument[]>([])
  const [queueStatus, setQueueStatus] = useState<PharmacyQueueStatus | null>(null)
  const [queueStatusLoaded, setQueueStatusLoaded] = useState(false)
  const [queueStatusError, setQueueStatusError] = useState(false)
  const [activeRequestStatus, setActiveRequestStatus] = useState<DispatchRequest['status'] | null>(null)
  const [sessionRestoreFinished, setSessionRestoreFinished] = useState(false)
  const recoveryInProgress = useRef(false)
  const lastRecoveryAttemptAt = useRef(0)
  const autoRecoveryPromptHandled = useRef(false)
  const serverActiveResumeApplied = useRef(false)

  const isAuthenticated = authenticatedFromBrowser || sessionCreditState?.authenticated === true

  const applyServerActiveRequest = useCallback((state: PatientPharmacySessionCreditState) => {
    const activeReq = state.activeRequest
    if (!activeReq || serverActiveResumeApplied.current) return
    const shouldResume =
      activeReq.paymentApproved ||
      activeReq.fundedByCredit ||
      activeReq.status === 'searching' ||
      activeReq.status === 'matched' ||
      activeReq.status === 'in_call' ||
      (recoverPaidReturn && activeReq.status === 'pending_payment')
    if (!shouldResume) return

    serverActiveResumeApplied.current = true
    setRequestId(activeReq.requestId)
    setAccessToken(activeReq.accessToken)
    setCallRoomId(activeReq.cloudflareRoomId)
    setActiveRequestStatus(activeReq.status as DispatchRequest['status'])
    setFundedByCredit(activeReq.fundedByCredit)
    setCountryPaymentApproved(activeReq.paymentApproved || activeReq.fundedByCredit)
    setWaitingStartedAt(activeReq.searchStartedAt ? Date.parse(activeReq.searchStartedAt) : Date.now())
    setQueueStatus(null)
    setQueueStatusLoaded(false)
    setQueueStatusError(false)
    setFormData((current) => ({
      ...current,
      careCountry: current.careCountry || state.careCountry,
      dni: current.dni || state.prefill.dni,
      name: current.name || state.prefill.name,
      phone: current.phone || state.prefill.phone,
      genderCode: current.genderCode || state.prefill.genderCode,
    }))
    setStep(activeReq.status === 'in_call' || activeReq.status === 'matched' ? 'CALL' : 'WAITING')
  }, [recoverPaidReturn])

  // If SSR provided an active paid/funded request, hydrate directly without duplicating entry.
  useEffect(() => {
    if (!initialSessionCreditState || !sessionRestoreFinished || requestId || step !== 'FORM') return
    applyServerActiveRequest(initialSessionCreditState)
  }, [initialSessionCreditState, sessionRestoreFinished, requestId, step, applyServerActiveRequest])

  // Single server source of truth for authenticated browser sessions:
  // session -> patient -> wallet + consultation credits + active dispatch + profile identity.
  useEffect(() => {
    if (step !== 'FORM') return
    if (initialSessionCreditState && sessionCreditRefreshKey === 0) return

    let active = true
    const loadSessionCreditState = async () => {
      let detectedAuth = isAuthenticatedPatient
      try {
        const client = getBrowserSupabaseClient() as unknown as {
          auth?: { getUser?: () => Promise<{ data?: { user?: { id?: string } | null } }> }
        }
        const hasBrowserAuth = typeof client?.auth?.getUser === 'function'
        if (!isAuthenticatedPatient && !hasBrowserAuth) return

        setSessionCreditChecking(true)
        setSessionCreditError(false)

        if (hasBrowserAuth) {
          try {
            const { data } = await client.auth!.getUser!()
            if (!active) return
            if (data?.user?.id) {
              detectedAuth = true
              setAuthenticatedFromBrowser(true)
            }
          } catch {
            // Cookie-backed server sessions still resolve via /api/pharmacy/dispatch/session-state.
          }
        }

        const state = await fetchApi<PatientPharmacySessionCreditState | { authenticated: false }>(
          '/api/pharmacy/dispatch/session-state',
        )
        if (!active) return
        if (state?.authenticated !== true) {
          setAuthenticatedFromBrowser(false)
          setSessionCreditState(null)
          return
        }

        setSessionCreditState(state)
        setAuthenticatedFromBrowser(true)
        setAvailableCredits(Math.max(0, Number(state.availableConsultationCredits) || 0))
        setFormData((current) => ({
          ...current,
          careCountry: current.careCountry || state.careCountry,
          dni: current.dni || state.prefill.dni,
          name: current.name || state.prefill.name,
          phone: current.phone || state.prefill.phone,
          genderCode: current.genderCode || state.prefill.genderCode,
        }))
        if (!requestId) {
          applyServerActiveRequest(state)
        }
      } catch {
        if (active && detectedAuth) {
          setSessionCreditError(true)
        }
      } finally {
        if (active) setSessionCreditChecking(false)
      }
    }

    void loadSessionCreditState()
    return () => { active = false }
  }, [step, initialSessionCreditState, isAuthenticatedPatient, sessionCreditRefreshKey, requestId, applyServerActiveRequest])

  useEffect(() => {
    if (!recoverPaidReturn || !sessionRestoreFinished || autoRecoveryPromptHandled.current) return
    if (isAuthenticated || sessionCreditChecking) return
    if (requestId !== null || step !== 'FORM') {
      autoRecoveryPromptHandled.current = true
      return
    }
    if (!formData.careCountry) return
    autoRecoveryPromptHandled.current = true
    setRecoveryError(null)
    setRecoveryModalOpen(true)
  }, [recoverPaidReturn, sessionRestoreFinished, isAuthenticated, sessionCreditChecking, step, requestId, formData.careCountry])

  useEffect(() => {
    let active = true
    const restore = async () => {
      const key = 'autamedica:pharmacy-express:active-session'
      try {
        const raw = window.sessionStorage.getItem(key) || window.localStorage.getItem(key)
        if (!raw) return
        const saved = JSON.parse(raw) as {
          requestId?: string; guestToken?: string; recoveryToken?: string;
          country?: 'AR' | 'BR'; careCountry?: 'AR' | 'BR';
          referralCode?: string | null; partnerName?: string | null; paymentApproved?: boolean; fundedByCredit?: boolean; savedAt?: number;
        }
        const country = saved.country ?? saved.careCountry
        if (!saved.requestId || !saved.recoveryToken || (country !== 'AR' && country !== 'BR')) {
          window.sessionStorage.removeItem(key); window.localStorage.removeItem(key); return
        }
        if (initialCareCountry && country !== initialCareCountry) return
        const restored = await fetchApi<{ request: DispatchRequest; accessToken: string }>('/api/pharmacy/dispatch/resume', {
          method: 'POST', body: { requestId: saved.requestId, recoveryToken: saved.recoveryToken },
        })
        if (!active || !restored?.accessToken || (restored.request.care_country && restored.request.care_country !== country)) return
        setRequestId(saved.requestId)
        setAccessToken(restored.accessToken)
        setRecoveryToken(saved.recoveryToken)
        setCallRoomId(restored.request.cloudflare_room_id)
        setActiveRequestStatus(restored.request.status)
        setQueueStatus(null)
        setQueueStatusLoaded(false)
        setQueueStatusError(false)
        setWaitingStartedAt(restored.request.search_started_at ? Date.parse(restored.request.search_started_at) : null)
        const restoredByCredit =
          saved.fundedByCredit === true ||
          restored.request.payment_funding_source === 'consultation_credit' ||
          restored.request.payment_funding_source === 'patient_wallet' ||
          Boolean(restored.request.credit_id)
        setFundedByCredit(restoredByCredit)
        setCountryPaymentApproved(restoredByCredit || saved.paymentApproved === true || restored.request.status !== 'pending_payment')
        if (restored.request.status === 'expired') setWaitingSeconds(15 * 60)
        setFormData((current) => ({ ...current, careCountry: country }))
        const next = { ...saved, guestToken: restored.accessToken, country, careCountry: country, savedAt: Date.now() }
        window.sessionStorage.setItem(key, JSON.stringify(next))
        window.localStorage.setItem(key, JSON.stringify(next))
        setStep(restored.request.status === 'in_call' ? 'CALL' : restored.request.status === 'completed' ? 'ENDED' : 'WAITING')
      } catch {
        // Retain the device-scoped backup after transient network failures.
      } finally {
        if (active) setSessionRestoreFinished(true)
      }
    }
    void restore()
    return () => { active = false }
  }, [isJordanReferral, initialCareCountry])

  // Only anonymous visitors without a language choice follow the QR market.
  const isPtUi = guestCountryLanguage && formData.careCountry
    ? formData.careCountry === 'BR'
    : uiLocale === 'pt'
  const locale = isPtUi ? 'pt' : 'es'
  const careCopy = getClientI18n(locale).dict.patientPortal.immediateCare
  const unavailable = !!formData.careCountry && availableCountries &&
    !availableCountries.includes(formData.careCountry)
  const expectedCurrency = formData.careCountry === 'BR' ? 'BRL' : 'ARS'
  const pricing = formData.careCountry ? pricingByCountry[formData.careCountry] : undefined
  const currentPricing = pricing?.currency === expectedCurrency ? pricing : undefined
  const requiresCountryPayment = currentPricing?.require_payment_before_dispatch === true
  const formatCurrencyMinor = useCallback(
    (minor: number, currency: 'ARS' | 'BRL') =>
      new Intl.NumberFormat(isPtUi ? 'pt-BR' : 'es-AR', {
        style: 'currency',
        currencyDisplay: 'code',
        currency,
      }).format(minor / 100),
    [isPtUi],
  )
  const amountLabel = currentPricing ? formatCurrencyMinor(currentPricing.consultation_price_minor, currentPricing.currency) : null
  const effectiveCoverage = sessionCreditState?.coverage ?? (isAuthenticated && availableCredits > 0 ? 'consultation_credit_full' : 'none')
  const hasFullCoverage = isAuthenticated && (
    effectiveCoverage === 'active_paid_request' ||
    effectiveCoverage === 'consultation_credit_full' ||
    effectiveCoverage === 'wallet_full'
  )
  const hasPartialCoverage = isAuthenticated &&
    effectiveCoverage === 'wallet_partial' &&
    (sessionCreditState?.coveredAmountMinor ?? 0) > 0 &&
    (sessionCreditState?.remainingToPayMinor ?? 0) > 0
  const hasRecognizedCredit = hasFullCoverage || hasPartialCoverage
  const effectiveCurrency: 'ARS' | 'BRL' = sessionCreditState?.currency ?? currentPricing?.currency ?? expectedCurrency
  const coveredAmountLabel = formatCurrencyMinor(
    sessionCreditState?.coveredAmountMinor ?? (hasFullCoverage ? (currentPricing?.consultation_price_minor ?? 0) : 0),
    effectiveCurrency,
  )
  const remainingToPayMinor = sessionCreditState?.remainingToPayMinor ?? (hasFullCoverage ? 0 : (currentPricing?.consultation_price_minor ?? 0))
  const remainingToPayLabel = formatCurrencyMinor(remainingToPayMinor, effectiveCurrency)
  const remainingWalletLabel = formatCurrencyMinor(sessionCreditState?.remainingWalletMinor ?? 0, effectiveCurrency)
  const zeroAmountLabel = formatCurrencyMinor(0, effectiveCurrency)
  const noDoctorsNow = requiresAvailabilityPreflight && Boolean(formData.careCountry) && availabilityChecked && onDutyDoctorCount !== null && onDutyDoctorCount < 1
  const canEnterRecognizedQueueWithoutDoctors = hasFullCoverage && noDoctorsNow
  const skipManualIdentityFields = hasFullCoverage
  const baseCopy = isPtUi ? COPY.BR : COPY.AR
  const countryInPhrase = formData.careCountry === 'AR'
    ? (isPtUi ? 'na Argentina' : 'en Argentina')
    : (isPtUi ? 'no Brasil' : 'en Brasil')
  const copy = {
    ...baseCopy,
    phoneExample: formData.careCountry === 'BR'
      ? (isPtUi ? COPY.BR.phoneExample : 'Ej. (51) 99999-9999')
      : formData.careCountry === 'AR'
        ? (isPtUi ? 'Ex.: 11 2345-6789' : COPY.AR.phoneExample)
        : baseCopy.phoneExample,
    availabilityChecking: isPtUi
      ? `Verificando médicos disponíveis ${countryInPhrase}…`
      : `Comprobando médicos disponibles ${countryInPhrase}…`,
    noDoctorsAvailable: isPtUi
      ? `No momento não há médicos disponíveis ${countryInPhrase}. Consulte a disponibilidade novamente mais tarde.`
      : `En este momento no hay médicos disponibles ${countryInPhrase}. Volvé a comprobar la disponibilidad más tarde.`,
  }
  const documentLabel = 'DNI / CPF'
  const isCpf = formData.dni.replace(/\D/g, '').length === 11
  const selectedReason = reasonCategory === 'pain' ? (isPtUi ? 'Dor / mal-estar' : 'Dolor / malestar') : reasonCategory === 'prescription' ? (isPtUi ? 'Revisão do tratamento' : 'Revisar tratamiento') : reasonCategory === 'other' ? (isPtUi ? 'Outro motivo' : 'Otro motivo') : ''
  const reasonSummary = [selectedReason, formData.reason.trim()].filter(Boolean).join(': ')
  const reasonOptions = isPtUi
    ? [
        { value: 'pain' as const, label: 'Dor / mal-estar' },
        { value: 'prescription' as const, label: 'Revisão do tratamento' },
        { value: 'other' as const, label: 'Outro motivo' },
      ]
    : [
        { value: 'pain' as const, label: QUICK_REASONS[0] },
        { value: 'prescription' as const, label: QUICK_REASONS[1] },
        { value: 'other' as const, label: QUICK_REASONS[2] },
      ]

  // Use the same country-aware capacity RPC that powers the patient and doctor portals.
  // Verify capacity before creating a request or opening any checkout.
  useEffect(() => {
    const validCountry = formData.careCountry === 'AR' || formData.careCountry === 'BR'
    const shouldCheck = requiresAvailabilityPreflight && ((step === 'FORM' && !unavailable) || (step === 'WAITING' &&
      (!pricingByCountry[formData.careCountry as 'AR' | 'BR']?.require_payment_before_dispatch || countryPaymentApproved)))
      && validCountry

    if (!shouldCheck) {
      setOnDutyDoctorCount(null)
      setAvailabilityChecked(false)
      setAvailabilityLoading(false)
      return
    }

    let current = true
    const refresh = async () => {
      setAvailabilityLoading(true)
      try {
        const client = getBrowserSupabaseClient() as unknown as {
          rpc: (name: string, args: { p_care_country: 'AR' | 'BR' }) => Promise<{ data: unknown; error: unknown }>
        }
        const { data, error } = await client.rpc('get_country_on_duty_capacity', {
          p_care_country: formData.careCountry as 'AR' | 'BR',
        })
        if (error) throw error
        const count = typeof data === 'number' ? data : typeof data === 'string' ? Number(data) : Number.NaN
        if (!current) return
        setOnDutyDoctorCount(Number.isSafeInteger(count) && count >= 0 ? count : null)
      } catch {
        if (current) setOnDutyDoctorCount(null)
      } finally {
        if (current) {
          setAvailabilityChecked(true)
          setAvailabilityLoading(false)
        }
      }
    }

    setAvailabilityChecked(false)
    setOnDutyDoctorCount(null)
    void refresh()
    const timer = window.setInterval(() => void refresh(), 15000)
    return () => {
      current = false
      window.clearInterval(timer)
    }
  }, [step, formData.careCountry, countryPaymentApproved, pricingByCountry, availabilityRefreshKey, requiresAvailabilityPreflight, unavailable])

  useEffect(() => {
    if (step !== 'WAITING' || (requiresCountryPayment && !countryPaymentApproved) || waitingStartedAt === null) {
      setWaitingSeconds(0)
      return
    }
    const updateElapsed = () => setWaitingSeconds(Math.max(0, Math.floor((Date.now() - waitingStartedAt) / 1000)))
    updateElapsed()
    const timer = window.setInterval(updateElapsed, 1000)
    return () => window.clearInterval(timer)
  }, [step, waitingStartedAt, countryPaymentApproved, requiresCountryPayment])

  // Polling / escucha para consultar GET /api/pharmacy/dispatch/${requestId}?token=${accessToken}
  const checkStatus = useCallback(async (id: string, token: string | null) => {
    try {
      const tokenParam = token ? `?token=${encodeURIComponent(token)}` : ''
      const data = await fetchApi<{
        request: DispatchRequest
        doctor: {
          full_name: string
          license_number: string
          specialty: string
        } | null
        documents?: EncounterDocument[]
        queueStatus?: unknown
      }>(`/api/pharmacy/dispatch/${encodeURIComponent(id)}${tokenParam}`)

      const req = data?.request
      if (!req || (req.care_country && req.care_country !== formData.careCountry)) return
      setActiveRequestStatus(req.status)
      const parsedQueueStatus = parsePharmacyQueueStatus(data.queueStatus)
      if (parsedQueueStatus) {
        setQueueStatus(parsedQueueStatus)
        setQueueStatusLoaded(true)
        setQueueStatusError(false)
      } else if (req.status === 'searching' || req.status === 'pending_payment' || req.status === 'matched') {
        setQueueStatus(null)
        setQueueStatusLoaded(true)
        setQueueStatusError(true)
      } else {
        setQueueStatus(null)
        setQueueStatusLoaded(true)
        setQueueStatusError(false)
      }
      if (Array.isArray(data.documents)) setDocuments(data.documents)
      if (req.search_started_at) setWaitingStartedAt(Date.parse(req.search_started_at))
      if (
        req.payment_funding_source === 'consultation_credit' ||
        req.payment_funding_source === 'patient_wallet' ||
        Boolean(req.credit_id)
      ) {
        setFundedByCredit(true)
        setCountryPaymentApproved(true)
      }
      if (req.status === 'searching' || req.status === 'matched' || req.status === 'in_call' || req.status === 'expired') {
        setCountryPaymentApproved(true)
      }
      if (req.status === 'expired') setWaitingSeconds(15 * 60)

      // `assigned` no pertenece al enum `dispatch_request_status` de la tabla
      // `pharmacy_dispatch_requests` (ver #530). La comparacion era codigo muerto
      // y rompia el typecheck. `matched` es el estado real de asignacion.
      if (req.status === 'matched' || req.status === 'in_call') {
        const roomId = req.cloudflare_room_id || callRoomId
        if (roomId) {
          setCallRoomId(roomId)
          if (token && typeof window !== 'undefined') {
            const url = new URL(window.location.href)
            url.searchParams.set('token', token)
            window.history.replaceState(null, '', url.toString())
          }
          setStep('CALL')
        }
      } else if (req.status === 'searching') {
        setIsCallMediaConnected(false)
        setStep('WAITING')
      } else if (req.status === 'pending_payment') {
        if (!countryPaymentApproved) setCountryPaymentApproved(false)
        setStep('WAITING')
      } else if (req.status === 'completed') {
        setStep('ENDED')
      } else if (req.status === 'expired') {
        // Local search is complete; preserve the request so the patient can cancel.
        setStep('WAITING')
      } else if (req.status === 'cancelled') {
        window.sessionStorage.removeItem('autamedica:pharmacy-express:active-session')
        window.localStorage.removeItem('autamedica:pharmacy-express:active-session')
        setStep('CANCELLED')
      }
    } catch {
      setQueueStatusLoaded(true)
      setQueueStatusError(true)
      // Re-issue a short-lived room JWT with the device-scoped recovery secret
      // when the active guest token has expired or been rejected.
      if (recoveryInProgress.current || Date.now() - lastRecoveryAttemptAt.current < 15000) return
      recoveryInProgress.current = true
      lastRecoveryAttemptAt.current = Date.now()
      try {
        const key = 'autamedica:pharmacy-express:active-session'
        const raw = window.sessionStorage.getItem(key) || window.localStorage.getItem(key)
        const saved = raw ? JSON.parse(raw) as {
          requestId?: string; recoveryToken?: string; country?: 'AR' | 'BR';
          careCountry?: 'AR' | 'BR'; referralCode?: string | null;
          partnerName?: string | null; savedAt?: number;
        } : null
        if (saved?.requestId !== id) return
        const secret = saved.recoveryToken || recoveryToken
        if (!secret) return
        const restored = await fetchApi<{ request: DispatchRequest; accessToken: string }>('/api/pharmacy/dispatch/resume', {
          method: 'POST',
          body: { requestId: id, recoveryToken: secret },
        })
        const country = saved?.country ?? saved?.careCountry ?? formData.careCountry
        if (country !== formData.careCountry || (restored.request.care_country && restored.request.care_country !== country)) return
        const next = {
          requestId: id,
          guestToken: restored.accessToken,
          recoveryToken: secret,
          country,
          referralCode: saved?.referralCode ?? referralCode,
          partnerName: saved?.partnerName ?? referralPartnerName,
          savedAt: Date.now(),
        }
        setAccessToken(restored.accessToken)
        setRecoveryToken(secret)
        setCallRoomId(restored.request.cloudflare_room_id)
        setFormData((current) => ({ ...current, careCountry: country === 'BR' || country === 'AR' ? country : current.careCountry }))
        window.sessionStorage.setItem(key, JSON.stringify(next))
        window.localStorage.setItem(key, JSON.stringify(next))
        const url = new URL(window.location.href)
        url.searchParams.set('token', restored.accessToken)
        window.history.replaceState(null, '', url.toString())
        if (restored.request.status === 'in_call' || restored.request.status === 'matched') setStep('CALL')
        else if (restored.request.status === 'completed') setStep('ENDED')
        else setStep('WAITING')
      } catch {
        // Keep the recovery secret so the next healthy poll can retry.
      } finally {
        recoveryInProgress.current = false
      }
    }
  }, [callRoomId, recoveryToken, formData.careCountry, referralCode, referralPartnerName, countryPaymentApproved])

  useEffect(() => {
    if (step !== 'ENDED' || !requestId) return
    void checkStatus(requestId, accessToken)
  }, [step, requestId, accessToken, checkStatus])

  useEffect(() => {
    if ((step !== 'WAITING' && step !== 'CALL') || !requestId) return

    // Chequeo inmediato
    void checkStatus(requestId, accessToken)

    const interval = setInterval(() => {
      void checkStatus(requestId, accessToken)
    }, 3000)

    return () => clearInterval(interval)
  }, [step, requestId, accessToken, checkStatus])

  const handleRecoverQueue = async (event: FormEvent) => {
    event.preventDefault()
    if (!formData.careCountry) {
      setRecoveryError(isPtUi ? 'Selecione o pa\u00EDs no formul\u00E1rio primeiro.' : 'Seleccion\u00E1 el pa\u00EDs en el formulario primero.')
      return
    }
    setRecoveringQueue(true)
    setRecoveryError(null)
    try {
      const recovered = await fetchApi<{
        requestId: string
        status: string
        guestToken: string
        recoveryToken: string
      }>('/api/pharmacy/dispatch/recover-queue', {
        method: 'POST',
        body: {
          careCountry: formData.careCountry,
          document: recoveryDocument.replace(/\D/g, ''),
          phone: recoveryPhone.replace(/\D/g, ''),
        },
      })
      if (!recovered?.requestId || !recovered.guestToken || !recovered.recoveryToken) {
        throw new Error('queue_recovery_not_found')
      }
      const key = 'autamedica:pharmacy-express:active-session'
      const activeSession = {
        requestId: recovered.requestId,
        guestToken: recovered.guestToken,
        recoveryToken: recovered.recoveryToken,
        country: formData.careCountry,
        careCountry: formData.careCountry,
        referralCode, partnerName: referralPartnerName,
        paymentApproved: true,
        savedAt: Date.now(),
      }
      window.sessionStorage.setItem(key, JSON.stringify(activeSession))
      window.localStorage.setItem(key, JSON.stringify(activeSession))
      setRequestId(recovered.requestId)
      setAccessToken(recovered.guestToken)
      setRecoveryToken(recovered.recoveryToken)
      setActiveRequestStatus(recovered.status as DispatchRequest['status'])
      setQueueStatus(null)
      setQueueStatusLoaded(false)
      setQueueStatusError(false)
      setWaitingStartedAt(Date.now())
      setCountryPaymentApproved(true)
      setFormData((current) => ({ ...current, dni: recoveryDocument, phone: recoveryPhone }))
      setRecoveryModalOpen(false)
      setStep('WAITING')
    } catch {
      setRecoveryError(isPtUi
        ? 'N\u00E3o encontramos um atendimento pago ativo com esses dados'
        : 'No encontramos una consulta paga activa con esos datos')
    } finally {
      setRecoveringQueue(false)
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!sessionRestoreFinished || creatingRequest.current || requestId || recoveringQueue || recoveryModalOpen) return
    setFormError(null)

    if (!pharmacyPaymentsEnabled) {
      setFormError(isPtUi ? 'Os pagamentos da Consulta Expressa estão desativados.' : 'Los pagos de Consulta Exprés están desactivados.')
      return
    }
    if (!formData.careCountry) {
      setFormError(isPtUi ? 'Escolha Argentina ou Brasil para continuar.' : 'Elegí Argentina o Brasil para continuar.')
      return
    }
    if (!currentPricing) {
      setFormError(isPtUi ? 'A tarifa deste país ainda não está configurada.' : 'La tarifa de este país todavía no está configurada.')
      return
    }
    if (unavailable) {
      setFormError(careCopy.pharmacyUnavailable)
      return
    }
    if (requiresAvailabilityPreflight && (!availabilityChecked || onDutyDoctorCount === null)) {
      setFormError(copy.availabilityUnavailable)
      return
    }
    if (
      requiresAvailabilityPreflight &&
      onDutyDoctorCount !== null &&
      onDutyDoctorCount < 1 &&
      !canEnterRecognizedQueueWithoutDoctors
    ) {
      setFormError(copy.noDoctorsAvailable)
      return
    }
    if (formData.careCountry === 'BR' && !lgpdConsent) {
      setFormError(isPtUi
        ? 'Ao continuar, você precisa aceitar os termos de teleconsulta e o tratamento de dados conforme a LGPD.'
        : 'Para continuar, necesitás aceptar los términos de teleconsulta y el tratamiento de datos conforme a la LGPD.')
      return
    }
    if (isJordanReferral && !jordanPaymentsEnabled) {
      setFormError(isPtUi ? 'Este canal ainda não está disponível para atendimento.' : 'Este canal todavía no está disponible para atención.')
      return
    }
    const documentNumber = formData.dni.replace(/\D/g, '')
    if (!skipManualIdentityFields) {
      if (isCpf ? !validCpf(documentNumber) : documentNumber.length < 5 || documentNumber.length > 10) {
        setFormError(isPtUi ? 'Informe um DNI ou CPF válido.' : 'Ingresá un DNI o CPF válido.')
        return
      }
      if (!formData.name.trim() || formData.name.trim().length < 3) {
        setFormError(isPtUi ? 'Digite seu nome completo.' : 'Ingresá tu nombre y apellido completos.')
        return
      }
      if (!formData.phone.trim() || formData.phone.trim().length < 6) {
        setFormError(isPtUi ? 'Digite um telefone ou WhatsApp válido.' : 'Ingresá un teléfono o WhatsApp válido.')
        return
      }
      if (!reasonCategory && !formData.reason.trim()) {
        setFormError(isPtUi ? 'Informe o motivo da consulta.' : 'Indicá el motivo de consulta.')
        return
      }
    }

    try {
      creatingRequest.current = true
      setSubmitting(true)
      setCountryPaymentApproved(false)

      const effectiveReasonSummary =
        reasonSummary ||
        (skipManualIdentityFields
          ? (isPtUi ? 'Consulta médica de plantão' : 'Consulta médica de guardia')
          : '')

      // Consumir el motor Gen 2 (POST /api/pharmacy/dispatch/request)
      const res = await fetchApi<{
        request: DispatchRequest
        cloudflare_room_id: string
        accessToken: string
        recoveryToken?: string
        fundedByCredit?: boolean
        fundingSource?: string | null
        creditId?: string | null
        paymentApproved?: boolean
        idempotentResume?: boolean
      }>('/api/pharmacy/dispatch/request', {
        method: 'POST',
        body: {
          careCountry: formData.careCountry,
          currency: currentPricing.currency,
          ...(isAuthenticated ? { useSessionIdentity: true } : {}),
          ...(documentNumber
            ? (isCpf ? { patientCpf: documentNumber } : { patientDni: documentNumber })
            : {}),
          ...(formData.careCountry === 'BR' ? { lgpdConsent: true, telemedicineConsent: true } : {}),
          ...(formData.careCountry === 'AR' && !isCpf && formData.genderCode ? { patientGenderCode: formData.genderCode } : {}),
          ...(formData.name.trim() ? { patientName: formData.name.trim() } : {}),
          ...(formData.phone.trim() ? { patientPhone: formData.phone.trim() } : {}),
          symptomSummary: effectiveReasonSummary,
          pharmacyId: pharmacyId || undefined,
          referralCode: referralCode || undefined,
          qrToken: qrToken || undefined,
          tier: 'general',
        },
      })

      if (res.request.care_country && res.request.care_country !== formData.careCountry) throw new Error('country_mismatch')
      const reqId = res.request.id
      const token = res.accessToken
      const roomId = res.cloudflare_room_id || res.request.cloudflare_room_id
      const usedCredit =
        res.fundedByCredit === true ||
        res.fundingSource === 'consultation_credit' ||
        res.fundingSource === 'patient_wallet' ||
        res.request.payment_funding_source === 'consultation_credit' ||
        res.request.payment_funding_source === 'patient_wallet' ||
        Boolean(res.creditId || res.request.credit_id)
      const isApproved =
        usedCredit ||
        res.paymentApproved === true ||
        ['searching', 'matched', 'in_call'].includes(String(res.request.status))

      setRequestId(reqId)
      setAccessToken(token)
      setRecoveryToken(res.recoveryToken ?? null)
      setCallRoomId(roomId)
      setActiveRequestStatus(res.request.status)
      setFundedByCredit(usedCredit)
      if (isApproved) {
        setCountryPaymentApproved(true)
      }
      if (usedCredit && !res.idempotentResume) {
        setAvailableCredits((prev) => Math.max(0, prev - 1))
      }
      if (res.request.patient_name && !formData.name.trim()) {
        setFormData((current) => ({ ...current, name: res.request.patient_name ?? current.name }))
      }
      setQueueStatus(null)
      setQueueStatusLoaded(false)
      setQueueStatusError(false)
      setWaitingStartedAt(res.request.search_started_at ? Date.parse(res.request.search_started_at) : (isApproved ? Date.now() : null))
      if (res.recoveryToken) {
        const activeSession = {
          requestId: reqId,
          guestToken: token,
          recoveryToken: res.recoveryToken,
          country: formData.careCountry,
          referralCode,
          partnerName: referralPartnerName,
          paymentApproved: isApproved,
          fundedByCredit: usedCredit,
          savedAt: Date.now(),
        }
        // A storage failure cannot be reported as a failed POST: the request already exists.
        try { window.sessionStorage.setItem('autamedica:pharmacy-express:active-session', JSON.stringify(activeSession)) } catch { /* In-memory session */ }
        try { window.localStorage.setItem('autamedica:pharmacy-express:active-session', JSON.stringify(activeSession)) } catch { /* Private browsing */ }
      }
      setStep(res.request.status === 'in_call' || res.request.status === 'matched' ? 'CALL' : 'WAITING')
    } catch (error) {
      const message = error instanceof Error ? error.message : ''
      if (message.includes('pharmacy_dispatch_already_active')) {
        setFormError(careCopy.activeRequest)
      } else if (message.includes('no_doctors_available_now')) {
        setOnDutyDoctorCount(0)
        setAvailabilityChecked(true)
        setFormError(copy.noDoctorsAvailable)
      } else if (message.includes('doctor_availability_unavailable')) {
        setOnDutyDoctorCount(null)
        setAvailabilityChecked(true)
        setFormError(copy.availabilityUnavailable)
      } else if (message.includes('pharmacy_qr_registry_unavailable')) {
        setFormError(isPtUi
          ? 'Este QR ainda não está habilitado para atendimento. Solicite à farmácia a atualização do QR.'
          : 'Este QR todavía no está habilitado para atención. Solicitá a la farmacia que actualice el QR.')
      } else {
        setFormError(isPtUi ? 'Não foi possível iniciar a consulta. Tente novamente.' : 'No pudimos iniciar la consulta. Volvé a intentar.')
      }
    } finally {
      creatingRequest.current = false
      setSubmitting(false)
    }
  }

  const handleCancelRequest = async () => {
    if (!requestId || !accessToken) {
      setFormError(isPtUi ? 'Não foi possível cancelar sem autorização.' : 'No se puede cancelar sin autorización de esta consulta.')
      return
    }
    try {
      const result = await fetchApi<{ cancelled: boolean }>(
        `/api/pharmacy/dispatch/${encodeURIComponent(requestId)}`,
        {
          method: 'DELETE',
          headers: { 'x-guest-token': accessToken, 'Content-Type': 'application/json' },
          body: JSON.stringify({ accessToken, guestRecoveryCredential: accessToken }),
        },
      )
      if (!result.cancelled) {
        setFormError(isPtUi ? 'A consulta já foi atribuída ou não pôde ser cancelada.' : 'La consulta ya fue asignada o no pudo cancelarse.')
        return
      }
      window.sessionStorage.removeItem('autamedica:pharmacy-express:active-session')
      window.localStorage.removeItem('autamedica:pharmacy-express:active-session')
      setStep('CANCELLED')
    } catch {
      setFormError(isPtUi ? 'Não foi possível cancelar a solicitação. Tente novamente.' : 'No pudimos cancelar la solicitud. Volvé a intentar.')
    }
  }

  // 1. STEP: CALL
  if (step === 'CALL' && callRoomId) {
    return (
      <div className="w-full h-full min-h-[100dvh] bg-slate-50">
        <div className="fixed top-3 left-4 z-50 flex items-center gap-2.5 bg-white/95 backdrop-blur-md px-3.5 py-1.5 rounded-full border border-slate-200 shadow-lg text-xs font-medium text-slate-900">
          <img src="/logo_bioceramic.jpg" alt="AutaMedica" className="w-5 h-5 rounded-md object-contain" />
          <span className="font-bold tracking-tight text-slate-900">{pharmacyName || copy.brand}</span>
          {referralPartnerName && <span className="hidden text-slate-500 sm:inline">· {referralPartnerName}</span>}
          <span className="text-slate-400">•</span>
          <span className={isCallMediaConnected ? 'text-[#0284C7] flex items-center gap-1.5 font-semibold' : 'text-sky-700 flex items-center gap-1.5 font-semibold'}>
            <span className={isCallMediaConnected ? 'w-1.5 h-1.5 rounded-full bg-[#0EA5E9] animate-ping' : 'w-1.5 h-1.5 rounded-full bg-sky-400 animate-pulse'} />
            {isCallMediaConnected ? copy.ready : copy.connectingCall}
          </span>
          <span className="text-slate-400 hidden sm:inline">•</span>
        </div>
        {(!requiresCountryPayment || countryPaymentApproved) && (
          <GuestCallPage
            roomId={callRoomId}
            dispatchId={requestId ?? undefined}
            guestToken={accessToken ?? undefined}
            language={locale}
            onConnectionChange={setIsCallMediaConnected}
            onBackToQueue={() => setStep('WAITING')}
          />
        )}
        {requiresCountryPayment && !fundedByCredit && requestId && accessToken && currentPricing && (
          <JordanPaymentWidget
            locale={locale}
            dispatchId={requestId}
            guestToken={accessToken}
            currency={currentPricing.currency}
            amountMinor={currentPricing.consultation_price_minor}
            countryCode={formData.careCountry as 'AR' | 'BR'}
            onStatusChange={(status) => setCountryPaymentApproved(status === 'approved')}
          />
        )}
      </div>
    )
  }

  return (
    <div className="min-h-[100dvh] bg-slate-50 text-slate-900 flex flex-col items-center justify-center p-3 sm:p-5 relative font-sans overflow-x-hidden">

      <div className="w-full max-w-xl flex flex-col items-center relative z-10 my-auto">
        <header className="mb-5 flex items-center justify-center gap-2.5 text-center">
          <img src="/logo_bioceramic.jpg" alt="AutaMedica" className="h-9 w-9 object-contain" />
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            {isPtUi ? 'Consulta médica de plantão' : 'Consulta médica'}
          </h1>
        </header>
        {/* STEP: FORM */}
        {step === 'FORM' && (
          <div className="w-full rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">

            {formError && (
              <div className="mb-5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            {!isAuthenticated && !sessionCreditChecking && (
              <div className="mb-4">
                <button type="button" disabled={!sessionRestoreFinished || submitting} onClick={() => {
                    if (!formData.careCountry) {
                      setFormError(isPtUi ? 'Selecione o pa\u00EDs no formul\u00E1rio primeiro.' : 'Seleccion\u00E1 el pa\u00EDs en el formulario primero.')
                      return
                    }
                    setRecoveryError(null)
                    setRecoveryModalOpen(true)
                  }}
                  className="min-h-11 w-full rounded-xl border border-sky-400 bg-white px-4 py-2.5 text-sm font-semibold text-sky-700 hover:bg-sky-50">
                  {isPtUi ? 'J\u00E1 paguei \u00B7 Entrar na fila' : 'Ya pagu\u00E9 \u00B7 Entrar a la fila'}
                </button>
              </div>
            )}
            {!isAuthenticated && recoveryModalOpen && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true"
                aria-label={isPtUi ? 'Recuperar fila' : 'Recuperar fila'}>
                <form onSubmit={handleRecoverQueue} className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-5 shadow-xl">
                  <h2 className="text-base font-semibold text-slate-900">{isPtUi ? 'Entrar na fila' : 'Entrar a la fila'}</h2>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700">{documentLabel}</label>
                    <input autoFocus required inputMode="numeric" value={recoveryDocument}
                      onChange={(event) => setRecoveryDocument(event.target.value.replace(/\D/g, ''))}
                      className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500" />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700">WhatsApp</label>
                    <input required type="tel" inputMode="tel" value={recoveryPhone}
                      onChange={(event) => setRecoveryPhone(event.target.value)}
                      className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500" />
                  </div>
                  {recoveryError && <p role="alert" className="text-xs text-sky-700">{recoveryError}</p>}
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setRecoveryModalOpen(false)}
                      className="min-h-11 flex-1 rounded-xl border border-sky-300 px-3 text-sm font-medium text-sky-700">
                      {isPtUi ? 'Cancelar' : 'Cancelar'}
                    </button>
                    <button type="submit" disabled={recoveringQueue || !recoveryDocument || !recoveryPhone.trim()}
                      className="min-h-11 flex-1 rounded-xl bg-sky-500 px-3 text-sm font-semibold text-white hover:bg-sky-600 disabled:opacity-50">
                      {recoveringQueue ? (isPtUi ? 'Entrando...' : 'Ingresando...') : (isPtUi ? 'Entrar na fila' : 'Entrar a la fila')}
                    </button>
                  </div>
                </form>
              </div>
            )}
            {formData.careCountry && hasFullCoverage && (
              <div
                data-testid="pharmacy-accredited-credit-banner"
                className="mb-4 rounded-xl border border-sky-300 bg-sky-50 px-4 py-3.5 text-left text-xs text-slate-900"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center rounded-full bg-[#0EA5E9] px-2.5 py-0.5 text-[11px] font-bold text-white">
                    {isPtUi ? 'Crédito aplicado' : 'Crédito aplicado'}
                  </span>
                  <span className="font-semibold text-[#0369A1]">
                    {isPtUi ? 'Você já tem sua consulta coberta' : 'Ya tenés tu consulta cubierta'}
                  </span>
                </div>
                <div className="mt-2.5 space-y-1 border-t border-sky-200/80 pt-2 text-slate-700">
                  <div className="flex items-center justify-between gap-2">
                    <span>{isPtUi ? 'Valor coberto' : 'Monto cubierto'}</span>
                    <strong className="tabular-nums text-slate-900">{coveredAmountLabel}</strong>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>{isPtUi ? 'Total a pagar agora' : 'Total a pagar ahora'}</span>
                    <strong className="tabular-nums text-[#0369A1]">{zeroAmountLabel}</strong>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>{isPtUi ? 'Saldo restante' : 'Saldo restante'}</span>
                    <strong className="tabular-nums text-slate-900">
                      {effectiveCoverage === 'consultation_credit_full' && availableCredits > 1
                        ? (isPtUi
                          ? `${availableCredits - 1} crédito${availableCredits - 1 === 1 ? '' : 's'} · ${remainingWalletLabel}`
                          : `${availableCredits - 1} crédito${availableCredits - 1 === 1 ? '' : 's'} · ${remainingWalletLabel}`)
                        : remainingWalletLabel}
                    </strong>
                  </div>
                </div>
                <p className="mt-2 leading-relaxed text-slate-700">
                  {isPtUi
                    ? 'Reconhecemos seu crédito na sua conta. Você entra direto na fila sem informar DNI/WhatsApp nem pagar novamente.'
                    : 'Reconocimos tu crédito desde tu sesión. Entrás directo a la fila sin volver a pedir DNI ni WhatsApp.'}
                </p>
              </div>
            )}
            {formData.careCountry && hasPartialCoverage && (
              <div
                data-testid="pharmacy-partial-credit-banner"
                className="mb-4 rounded-xl border border-sky-300 bg-sky-50 px-4 py-3.5 text-left text-xs text-slate-900"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center rounded-full bg-[#0EA5E9] px-2.5 py-0.5 text-[11px] font-bold text-white">
                    {isPtUi ? 'Crédito parcial aplicado' : 'Crédito parcial aplicado'}
                  </span>
                  <span className="font-semibold text-[#0369A1]">
                    {isPtUi ? 'Você paga apenas a diferença' : 'Pagás solo la diferencia'}
                  </span>
                </div>
                <div className="mt-2.5 space-y-1 border-t border-sky-200/80 pt-2 text-slate-700">
                  {amountLabel && (
                    <div className="flex items-center justify-between gap-2">
                      <span>{isPtUi ? 'Valor da consulta' : 'Valor de la consulta'}</span>
                      <strong className="tabular-nums text-slate-900">{amountLabel}</strong>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <span>{isPtUi ? 'Crédito aplicado' : 'Crédito aplicado'}</span>
                    <strong className="tabular-nums text-[#0369A1]">- {coveredAmountLabel}</strong>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-sky-200/80 pt-1.5 font-semibold text-slate-900">
                    <span>{isPtUi ? 'Diferença a pagar' : 'Diferencia a pagar'}</span>
                    <strong className="text-sm tabular-nums text-[#0369A1]">{remainingToPayLabel}</strong>
                  </div>
                </div>
                <p className="mt-2 leading-relaxed text-slate-700">
                  {isPtUi
                    ? 'Seu saldo disponível será reservado uma única vez e você pagará somente a diferença.'
                    : 'Tu crédito disponible se reserva una sola vez y pagás únicamente la diferencia. Nunca te cobramos el total de nuevo.'}
                </p>
              </div>
            )}
            {isAuthenticated && sessionCreditError && (
              <div role="status" className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs text-slate-800">
                <span>
                  {isPtUi
                    ? 'Não conseguimos verificar seu saldo agora.'
                    : 'No pudimos verificar tu crédito en este momento.'}
                </span>
                <button
                  type="button"
                  disabled={sessionCreditChecking}
                  onClick={() => setSessionCreditRefreshKey((current) => current + 1)}
                  className="min-h-9 shrink-0 rounded-lg border border-sky-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0369A1] hover:bg-sky-50 disabled:opacity-50"
                >
                  {isPtUi ? 'Tentar novamente' : 'Reintentar'}
                </button>
              </div>
            )}
            {unavailable ? (
              <p role="status" className="mb-4 rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm">
                {careCopy.pharmacyUnavailable}
              </p>
            ) : requiresAvailabilityPreflight && formData.careCountry && (
              <div role="status" aria-live="polite" className="mb-4 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-3 text-sm text-sky-900">
                <p className="font-medium">
                  {!availabilityChecked && availabilityLoading
                    ? copy.availabilityChecking
                    : onDutyDoctorCount === null
                      ? copy.availabilityUnavailable
                      : onDutyDoctorCount < 1
                        ? copy.noDoctorsAvailable
                        : copy.doctorsAvailable(onDutyDoctorCount)}
                </p>
                {noDoctorsNow && hasFullCoverage && (
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                    {isPtUi
                      ? 'Seu crédito continua garantido e não se perde. Você pode ficar na fila de espera reconhecida ou agendar um horário.'
                      : 'Tu crédito sigue vigente y no se pierde. Podés quedar en espera reconocida para ingresar primero apenas se conecte un médico, o agendar un turno.'}
                  </p>
                )}
                {noDoctorsNow && hasPartialCoverage && (
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                    {isPtUi
                      ? 'Seu saldo continua intacto e não será reservado até você confirmar a consulta. Você pode verificar novamente depois ou agendar um horário.'
                      : 'Tu crédito sigue disponible y no se reserva hasta confirmar la consulta. Podés volver a comprobar más tarde o agendar un turno.'}
                  </p>
                )}
                {(availabilityChecked && (onDutyDoctorCount === null || onDutyDoctorCount < 1)) && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <button type="button" disabled={availabilityLoading} onClick={() => setAvailabilityRefreshKey((current) => current + 1)}
                      className="min-h-10 rounded-lg border border-sky-300 bg-white px-3 py-2 text-xs font-semibold text-[#0369A1] hover:bg-sky-100 disabled:opacity-50">
                      {availabilityLoading ? copy.availabilityChecking : copy.retryAvailability}
                    </button>
                    {isAuthenticated && noDoctorsNow && (
                      <a
                        href={PATIENT_CANONICAL_ROUTES.requestCare}
                        className="inline-flex min-h-10 items-center rounded-lg border border-sky-300 bg-white px-3 py-2 text-xs font-semibold text-[#0369A1] hover:bg-sky-100"
                      >
                        {isPtUi ? 'Agendar consulta' : 'Agendar turno'}
                      </a>
                    )}
                  </div>
                )}
                {onlineGuardia && availabilityChecked && onDutyDoctorCount === 0 && (
                  <p className="mt-2 text-xs">
                    {isPtUi
                      ? 'Sem médicos livres agora não há fila de plantão para estimar. '
                      : 'Sin médicos libres ahora no hay fila de guardia que estimar. '}
                    <a href={PATIENT_CANONICAL_ROUTES.requestCare} className="font-semibold underline">
                      {careCopy.scheduledCta}
                    </a>
                  </p>
                )}
              </div>
            )}
            <form onSubmit={handleSubmit} className="space-y-3.5">
              {!initialCareCountry && (
              <fieldset className="grid grid-cols-2 gap-2">
                <legend className="mb-2 text-xs font-medium text-slate-600">{copy.country}</legend>
                {(['BR', 'AR'] as const).map((country) => {
                  const selected = formData.careCountry === country
                  return (
                    <label key={country} className={selected ? 'flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#0EA5E9] bg-sky-50 px-3 text-sm font-medium text-sky-800' : 'flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700'}>
                      <input type="radio" name="careCountry" required disabled={submitting || recoveringQueue || !sessionRestoreFinished} checked={selected} onChange={() => {
                        setFormData({ ...formData, careCountry: country })
                        setFormError(null)
                        setAvailabilityChecked(false)
                        setOnDutyDoctorCount(null)
                        setLgpdConsent(false)
                      }} className="sr-only" />
                      <span aria-hidden="true">{country === 'BR' ? '🇧🇷' : '🇦🇷'}</span>
                      <span>{country === 'BR' ? 'Brasil' : 'Argentina'}</span>
                    </label>
                  )
                })}
              </fieldset>
              )}
              {skipManualIdentityFields ? (
                formData.name.trim() && (
                  <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
                    <span className="font-medium text-slate-600">
                      {isPtUi ? 'Sessão identificada' : 'Sesión identificada'}
                    </span>
                    <strong className="font-semibold text-slate-900">{formData.name}</strong>
                  </div>
                )
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {formData.careCountry ? (
                    <div>
                      <label htmlFor={dniInputId} className="block text-xs font-medium text-slate-600 mb-1.5 flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-slate-500" />
                        {documentLabel}
                      </label>
                      <input
                        id={dniInputId}
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        required
                        placeholder={documentLabel}
                        value={formData.dni}
                        onChange={(e) => setFormData({ ...formData, dni: e.target.value.replace(/\D/g, '') })}
                        className="min-h-12 w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder-slate-400 text-base focus:outline-none focus:border-[#0EA5E9] focus:ring-1 focus:ring-[#0EA5E9] transition"
                      />
                      {formData.careCountry === 'AR' && !isCpf && (
                        <div className="mt-2">
                          <label className="mb-1 block text-xs font-medium text-slate-600" htmlFor="pharmacy-express-renaper-sex">
                            {isPtUi ? 'Sexo conforme DNI (opcional)' : 'Sexo según DNI (opcional)'}
                          </label>
                          <select id="pharmacy-express-renaper-sex" value={formData.genderCode}
                            onChange={(event) => setFormData({ ...formData, genderCode: event.target.value as '' | 'F' | 'M' | 'X' })}
                            className="min-h-10 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900">
                            <option value="">{isPtUi ? 'Selecionar…' : 'Seleccionar…'}</option>
                            <option value="F">{isPtUi ? 'F — Feminino' : 'F — Femenino'}</option>
                            <option value="M">M — Masculino</option>
                            <option value="X">{isPtUi ? 'X — Não binário' : 'X — No binario'}</option>
                          </select>
                        </div>
                      )}
                    </div>
                    ) : (
                      <p className="self-center text-sm text-slate-500">
                        {isPtUi ? 'Selecione o país para informar o documento correto.' : 'Seleccioná el país para informar el documento correcto.'}
                      </p>
                    )}

                    <div>
                      <label htmlFor={nameInputId} className="block text-xs font-medium text-slate-600 mb-1.5 flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-slate-500" />
                        {copy.name}
                      </label>
                      <input
                        id={nameInputId}
                        type="text"
                        required
                        placeholder={copy.nameExample}
                        value={formData.name}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                        className="min-h-12 w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder-slate-400 text-base focus:outline-none focus:border-[#0EA5E9] focus:ring-1 focus:ring-[#0EA5E9] transition"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor={phoneInputId} className="block text-xs font-medium text-slate-600 mb-1.5 flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-slate-500" />
                      {copy.phone}
                    </label>
                    <input
                      id={phoneInputId}
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      required
                      placeholder={copy.phoneExample}
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      className="min-h-12 w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder-slate-400 text-base focus:outline-none focus:border-[#0EA5E9] focus:ring-1 focus:ring-[#0EA5E9] transition"
                    />
                  </div>
                </>
              )}

              <div>
                <label htmlFor={reasonInputId} className="mb-1.5 block text-xs font-medium text-slate-600">
                  {skipManualIdentityFields ? `${copy.reason} (${isPtUi ? 'opcional' : 'opcional'})` : copy.reason}
                </label>
                <div className="mb-2 flex flex-wrap gap-2">
                  {reasonOptions.map(({ value, label }) => {
                    const selected = reasonCategory === value
                    return <button key={value} type="button" aria-pressed={selected} onClick={() => { setReasonCategory(value); if (value !== 'other') setFormData((current) => ({ ...current, reason: '' })) }} className={selected ? 'min-h-11 rounded-lg border border-[#0EA5E9] bg-sky-50 px-3 py-2 text-xs font-medium text-sky-800' : 'min-h-11 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600'}>{label}</button>
                  })}
                </div>
                {reasonCategory === 'other' && <textarea
                  id={reasonInputId}
                  rows={2}
                  required={!skipManualIdentityFields}
                  placeholder={copy.reasonExample}
                  value={formData.reason}
                  onChange={(e) => setFormData({ ...formData, reason: e.target.value })}
                  className="min-h-24 w-full px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder-slate-400 text-base focus:outline-none focus:border-[#0EA5E9] focus:ring-1 focus:ring-[#0EA5E9] transition resize-none"
                />}
              </div>

              {formData.careCountry === 'BR' && (
                <label className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
                  <input type="checkbox" required checked={lgpdConsent}
                    onChange={(event) => setLgpdConsent(event.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-sky-600" />
                  <span>{isPtUi
                    ? 'Autorizo a realização desta teleconsulta por meios digitais e concordo com o tratamento dos meus dados pessoais e de saúde para este atendimento, conforme a LGPD.'
                    : 'Autorizo la realización de esta teleconsulta por medios digitales y acepto el tratamiento de mis datos personales y de salud para esta atención, conforme a la LGPD.'}</span>
                </label>
              )}
              {formData.careCountry && currentPricing && amountLabel && !hasRecognizedCredit && (
                <div className="flex items-center justify-between rounded-xl border border-sky-100 bg-sky-50 px-3 py-2 text-sm">
                  <span className="font-medium text-slate-700">{isPtUi ? 'Valor da consulta' : 'Precio de la consulta'}</span>
                  <strong className="tabular-nums text-slate-900">{amountLabel}</strong>
                </div>
              )}
              <div className="pt-2">
                <button
                  type="submit"
                  disabled={!sessionRestoreFinished || submitting || recoveringQueue || recoveryModalOpen || unavailable || (requiresAvailabilityPreflight && Boolean(formData.careCountry) && (!availabilityChecked || onDutyDoctorCount === null || (onDutyDoctorCount < 1 && !canEnterRecognizedQueueWithoutDoctors)))}
                  className="min-h-12 w-full py-3.5 px-4 rounded-xl font-semibold text-sm text-white bg-[#0EA5E9] hover:bg-[#0284C7] active:scale-[0.99] transition shadow-md shadow-sky-200 flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{copy.submitting}</span>
                    </>
                  ) : (
                    <>
                      <Video className="w-4 h-4" />
                      <span>
                        {canEnterRecognizedQueueWithoutDoctors
                          ? (isPtUi ? 'Ficar na fila de espera com meu crédito' : 'Quedar en espera con mi crédito')
                          : hasFullCoverage
                            ? (isPtUi ? 'Entrar na fila' : 'Entrar a la fila')
                            : hasPartialCoverage
                              ? (isPtUi ? `Pagar diferença (${remainingToPayLabel})` : `Pagar diferencia (${remainingToPayLabel})`)
                              : copy.submit}
                      </span>
                      <ArrowRight className="w-4 h-4 ml-1" />
                    </>
                  )}
                </button>
              </div>

            </form>
          </div>
        )}

        {/* STEP: WAITING */}
        {step === 'WAITING' && (
          <div className="w-full rounded-2xl border border-slate-200 bg-white p-4 text-center shadow-sm sm:p-5">
            {(!requiresCountryPayment || countryPaymentApproved) ? (
              <>
                <div className="mb-2 w-full">
                  <LiveMedicalPresenceRadar
                    onDutyCount={queueStatus ? queueStatus.present_doctors_count : onDutyDoctorCount}
                    attendingCount={queueStatus?.attending_doctors_count ?? null}
                    freeCount={queueStatus?.free_doctors_count ?? null}
                    isPortuguese={isPtUi}
                  />
                </div>
                <p className="mb-3 text-xs font-medium text-slate-600" aria-live="polite">{copy.searching}</p>
                <PharmacyQueueStatusCard
                  queueStatus={queueStatus}
                  requestStatus={activeRequestStatus ?? 'searching'}
                  careCountry={formData.careCountry}
                  onDutyDoctorCount={onDutyDoctorCount}
                  isLoaded={queueStatusLoaded}
                  hasError={queueStatusError}
                  isPortuguese={isPtUi}
                  elapsedSeconds={waitingSeconds}
                  elapsedLabel={copy.elapsed}
                  showElapsed={true}
                />
              </>
            ) : queueStatus !== null && (
              <PharmacyQueueStatusCard
                queueStatus={queueStatus}
                requestStatus={activeRequestStatus ?? 'pending_payment'}
                careCountry={formData.careCountry}
                onDutyDoctorCount={onDutyDoctorCount}
                isLoaded={queueStatusLoaded}
                hasError={queueStatusError}
                isPortuguese={isPtUi}
                showElapsed={false}
              />
            )}
            <div className="mb-4 rounded-xl bg-slate-50 px-3 py-2.5 text-left text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-slate-900">{copy.patient}: {formData.name}</p>
                {fundedByCredit && (
                  <span
                    data-testid="pharmacy-waiting-accredited-badge"
                    className="inline-flex items-center rounded-full bg-[#0EA5E9] px-2.5 py-0.5 text-[11px] font-bold text-slate-950"
                  >
                    Consulta acreditada
                  </span>
                )}
              </div>
              {reasonSummary && <p className="mt-1 text-slate-600">{copy.reasonLabel}: {reasonSummary}</p>}
            </div>
            {requiresCountryPayment && !fundedByCredit && requestId && accessToken && currentPricing && (
              <div className="mb-4 w-full">
                <JordanPaymentWidget
                  locale={locale}
                  dispatchId={requestId}
                  guestToken={accessToken}
                  currency={currentPricing.currency}
                  amountMinor={currentPricing.consultation_price_minor}
                  countryCode={formData.careCountry as 'AR' | 'BR'}
                  onStatusChange={(status) => setCountryPaymentApproved(status === 'approved')}
                />
              </div>
            )}
            {(!requiresCountryPayment || countryPaymentApproved) && waitingSeconds >= 15 * 60 && (
              <div className="space-y-3">
                <p className="text-xs font-medium text-slate-600" role="status">{copy.cancelReady}</p>
                <div className="flex items-center justify-center">
                  <button type="button" onClick={handleCancelRequest} className="min-h-11 w-full rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700 transition hover:bg-rose-100">{copy.cancel}</button>
                </div>
              </div>
            )}
          </div>
        )}
        {/* STEP: ENDED */}
        {step === 'ENDED' && (
          <div className="w-full rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-8 shadow-slate-200/70 text-center flex flex-col items-center">
            {/* Bioceramic Success Container */}
            <div className="relative w-16 h-16 rounded-[1.5rem] bg-white p-1 ring-1 ring-slate-200 shadow-lg flex items-center justify-center overflow-hidden mb-4">
              <img
                src="/logo_bioceramic.jpg"
                alt="AutaMedica"
                width={48}
                height={48}
                className="object-contain rounded-xl"
              />
              <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-sky-500 flex items-center justify-center text-white border-2 border-white shadow-md">
                <CheckCircle2 className="w-3.5 h-3.5" />
              </div>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 mb-2">
              {copy.ended}
            </h2>
            <p className="text-sm text-slate-600 max-w-sm mb-5 leading-relaxed">
              {copy.endedHint}
            </p>
            <div className="mb-6 w-full space-y-3 text-left">
              {documents.length > 0 ? documents.map((document) => {
                const documentUrl = new URL(document.downloadUrl, window.location.origin).toString()
                const shareUrl = `https://wa.me/?text=${encodeURIComponent(`${document.title} · AutaMedica: ${documentUrl}`)}`
                return (
                  <article key={document.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900">{document.kind === 'certificate' ? (isPtUi ? 'Atestado médico' : 'Certificado médico') : isPtUi ? 'Receita digital' : 'Receta digital'}</p>
                        <p className="mt-0.5 truncate text-xs text-slate-600">{document.title} · {document.provider}</p>
                        {document.verificationCode && <p className="mt-1 text-[11px] text-slate-500">{isPtUi ? 'Código de verificação' : 'Código de verificación'}: <span className="font-mono font-semibold text-slate-800">{document.verificationCode}</span></p>}
                      </div>
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
                    </div>
                    <div className="mt-3 flex gap-2">
                      <a href={documentUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-10 flex-1 items-center justify-center rounded-lg bg-[#0EA5E9] px-3 text-xs font-semibold text-white hover:bg-[#0284C7]">{isPtUi ? 'Abrir documento' : 'Abrir documento'}</a>
                      <a href={shareUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700">{isPtUi ? 'Compartilhar' : 'Compartir'}</a>
                    </div>
                  </article>
                )
              }) : <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">{isPtUi ? 'Nenhum documento foi emitido nesta consulta.' : 'No se emitieron documentos en esta consulta.'}</p>}
            </div>
            <button
              type="button"
              onClick={() => {
                window.sessionStorage.removeItem('autamedica:pharmacy-express:active-session')
                window.localStorage.removeItem('autamedica:pharmacy-express:active-session')
                setRequestId(null)
                setAccessToken(null)
                setRecoveryToken(null)
                setActiveRequestStatus(null)
                setQueueStatus(null)
                setQueueStatusLoaded(false)
                setQueueStatusError(false)
                setDocuments([])
                setFormData({ careCountry: formData.careCountry, dni: '', genderCode: '', name: '', phone: '', reason: '' })
                setCountryPaymentApproved(false)
                setFundedByCredit(false)
                setReasonCategory('')
                setLgpdConsent(false)
                serverActiveResumeApplied.current = false
                setSessionCreditRefreshKey((current) => current + 1)
                setStep('FORM')
              }}
              className="py-2.5 px-6 rounded-xl bg-[#0EA5E9] hover:bg-[#0284C7] text-white font-medium text-xs transition"
            >
              {copy.restart}
            </button>
          </div>
        )}

        {/* STEP: CANCELLED */}
        {step === 'CANCELLED' && (
          <div className="w-full rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-8 shadow-slate-200/70 text-center flex flex-col items-center">
            <div className="w-14 h-14 rounded-full bg-slate-100 flex items-center justify-center text-slate-500 mb-4">
              <XCircle className="w-8 h-8" />
            </div>
            <h2 className="text-xl font-bold text-slate-900 mb-2">
              {copy.cancelled}
            </h2>
            <p className="text-sm text-slate-600 max-w-xs mb-6">
              {isPtUi ? 'A solicitação foi cancelada.' : 'La solicitud fue cancelada.'}
            </p>
            <button
              type="button"
              onClick={() => {
                window.sessionStorage.removeItem('autamedica:pharmacy-express:active-session')
                window.localStorage.removeItem('autamedica:pharmacy-express:active-session')
                setRequestId(null)
                setAccessToken(null)
                setRecoveryToken(null)
                setActiveRequestStatus(null)
                setQueueStatus(null)
                setQueueStatusLoaded(false)
                setQueueStatusError(false)
                setDocuments([])
                setReasonCategory('')
                serverActiveResumeApplied.current = false
                setSessionCreditRefreshKey((current) => current + 1)
                setStep('FORM')
              }}
              className="py-2.5 px-6 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-medium text-xs transition"
            >
              {copy.back}
            </button>
          </div>
        )}

      </div>
    </div>
  )
}

export const PharmacyExpressConsultation = withErrorBoundary(PharmacyExpressConsultationContent, {
  surface: 'farmacia/express',
  variant: 'light',
  homeHref: PATIENT_CANONICAL_ROUTES.pharmacyCare,
})
