'use client'

import { useState, useEffect, useMemo } from 'react'
import { fetchApi } from '@/lib/api-client'
import { getBrowserSupabaseClient } from '@/lib/supabase-browser'
import { useAuthenticatedUser } from '@/hooks/doctors/useAuthenticatedUser'
import { useCurrentDoctor } from '@/hooks/doctors/useRealDoctors'
import { MEDICAL_SPECIALTIES } from '@autamedica/types'
import { logger } from '@autamedica/shared'
import { CheckCircle2, Loader2, ArrowLeft, ShieldAlert, ShieldCheck, Heart, MessageSquareText, Stethoscope } from 'lucide-react'
import { SignaturePad } from './SignaturePad'
import {
  getLicenseVerificationStatusBadge,
  resolveLicenseVerificationFeedback,
} from '@/lib/doctors/services/license-verification-feedback'
import { getCountrySelectOptions } from '@/lib/identity/country-identity'
import { resolveClientLocale, type Locale } from '@/i18n/index'
import {
  deriveDoctorVerificationViewModel,
  inferArgentinaLicenseType,
  mapDoctorApiError,
  type DoctorVerificationInput,
} from '@/lib/doctors/services/doctor-link-state'
import { DoctorLinkStatusCard } from '@/components/ui/DoctorLinkStatusCard'

const ARGENTINE_PROVINCES = [
  'Buenos Aires', 'CABA', 'Catamarca', 'Chaco', 'Chubut', 'Córdoba',
  'Corrientes', 'Entre Ríos', 'Formosa', 'Jujuy', 'La Pampa', 'La Rioja',
  'Mendoza', 'Misiones', 'Neuquén', 'Río Negro', 'Salta', 'San Juan',
  'San Luis', 'Santa Cruz', 'Santa Fe', 'Santiago del Estero',
  'Tierra del Fuego', 'Tucumán',
] as const

const SPECIALTY_OPTIONS = Array.from(
  new Set([...Object.values(MEDICAL_SPECIALTIES), 'Clínica Médica']),
).sort((a, b) => a.localeCompare(b, 'es'))

export function buildDoctorSpecialtyOptions(currentSpecialty?: string | null): string[] {
  const trimmed = currentSpecialty?.trim()
  if (!trimmed || SPECIALTY_OPTIONS.includes(trimmed)) {
    return SPECIALTY_OPTIONS
  }
  return [trimmed, ...SPECIALTY_OPTIONS]
}

const inputClass =
  'w-full px-3.5 py-2.5 border border-am-surface-300 rounded-xl bg-white text-am-surface-900 placeholder:text-am-surface-400 focus:ring-2 focus:ring-am-doctor-400 focus:border-am-doctor-400 transition-colors disabled:bg-am-surface-50 disabled:text-am-surface-400'

function normalizeMatricula(value: unknown): string {
  return String(value ?? '').trim().replace(/[^A-Za-z0-9]/g, '').toUpperCase()
}

const BRAZIL_UFS = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA',
  'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN',
  'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
] as const

const URUGUAY_DEPARTMENTS = [
  'Artigas', 'Canelones', 'Cerro Largo', 'Colonia', 'Durazno',
  'Flores', 'Florida', 'Lavalleja', 'Maldonado', 'Montevideo',
  'Paysandú', 'Río Negro', 'Rivera', 'Rocha', 'Salto',
  'San José', 'Soriano', 'Tacuarembó', 'Treinta y Tres',
] as const

type Country = 'argentina' | 'brasil' | 'uruguay' | 'other'
type LicenseValidationStatus = 'pending' | 'valid' | 'pending_review' | 'rejected' | 'exempt'

export interface DoctorJurisdictionInput {
  care_country?: string | null
  careCountry?: string | null
  enrollment_jurisdiction?: string | null
  enrollmentJurisdiction?: string | null
  uf_brazil?: string | null
  ufBrazil?: string | null
  license_type?: string | null
  licenseType?: string | null
  license_number?: string | null
  licenseNumber?: string | null
}

export interface ResolvedDoctorJurisdiction {
  country: Country
  province: string
  ufBrazil: string
  departmentUy: string
  otherRegion: string
}

function extractBrazilUf(value: unknown): string {
  const raw = String(value ?? '').trim().toUpperCase()
  if (!raw) return ''
  if ((BRAZIL_UFS as readonly string[]).includes(raw)) return raw
  const crmMatch = raw.match(/\bCRM[-\s/]*([A-Z]{2})\b/)
  if (crmMatch && (BRAZIL_UFS as readonly string[]).includes(crmMatch[1])) {
    return crmMatch[1]
  }
  return ''
}

export function resolveDoctorProfileJurisdiction(
  input: DoctorJurisdictionInput,
): ResolvedDoctorJurisdiction {
  const careCountry = String(input.care_country ?? input.careCountry ?? '').trim().toUpperCase()
  const licenseType = String(input.license_type ?? input.licenseType ?? '').trim().toUpperCase()
  const jur = String(input.enrollment_jurisdiction ?? input.enrollmentJurisdiction ?? '').trim()
  const explicitUf =
    extractBrazilUf(input.uf_brazil ?? input.ufBrazil) ||
    extractBrazilUf(jur) ||
    extractBrazilUf(input.license_number ?? input.licenseNumber)

  if (careCountry === 'BR' || licenseType === 'CRM' || explicitUf !== '') {
    return {
      country: 'brasil',
      province: '',
      ufBrazil: explicitUf,
      departmentUy: '',
      otherRegion: '',
    }
  }

  if (careCountry === 'UY' || licenseType === 'MSP' || (URUGUAY_DEPARTMENTS as readonly string[]).includes(jur)) {
    return {
      country: 'uruguay',
      province: '',
      ufBrazil: '',
      departmentUy: (URUGUAY_DEPARTMENTS as readonly string[]).includes(jur) ? jur : '',
      otherRegion: '',
    }
  }

  if (careCountry === 'AR' || (ARGENTINE_PROVINCES as readonly string[]).includes(jur)) {
    return {
      country: 'argentina',
      province: (ARGENTINE_PROVINCES as readonly string[]).includes(jur) ? jur : '',
      ufBrazil: '',
      departmentUy: '',
      otherRegion: '',
    }
  }

  if (jur) {
    return {
      country: 'other',
      province: '',
      ufBrazil: '',
      departmentUy: '',
      otherRegion: jur,
    }
  }

  return {
    country: 'argentina',
    province: '',
    ufBrazil: '',
    departmentUy: '',
    otherRegion: '',
  }
}

type VerifyDoctorLicenseResponse = {
  success: true
  data: {
    status: 'valid' | 'exempt'
    profession: string | null
    is_psychiatrist: boolean
    checked_at: string
  }
}

export function ProfileForm({ locale: propLocale }: { locale?: Locale } = {}) {
  const [uiLocale, setUiLocale] = useState<Locale>(propLocale ?? 'es')
  useEffect(() => {
    setUiLocale(resolveClientLocale(propLocale))
  }, [propLocale])
  const isPt = uiLocale === 'pt'

  const { user } = useAuthenticatedUser()
  const { doctor, loading: doctorLoading, error: doctorError, refetch: refetchDoctor } = useCurrentDoctor(user?.id)

  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [phone, setPhone] = useState('')
  const [nationalityCountryCode, setNationalityCountryCode] = useState('')
  const [residenceCountryCode, setResidenceCountryCode] = useState('')
  const [specialty, setSpecialty] = useState('')
  const [country, setCountry] = useState<Country>('argentina')
  const [arLicenseType, setArLicenseType] = useState<'MN' | 'MP'>('MN')
  const [province, setProvince] = useState('')
  const [ufBrazil, setUfBrazil] = useState('')
  const [departmentUy, setDepartmentUy] = useState('')
  const [otherRegion, setOtherRegion] = useState('')
  const [licenseNumber, setLicenseNumber] = useState('')
  const [cpf, setCpf] = useState('')
  const [rqeNumber, setRqeNumber] = useState('')
  const [refepsId, setRefepsId] = useState('')
  const [enrollmentEntity, setEnrollmentEntity] = useState('')
  const [professionalAddress, setProfessionalAddress] = useState('')
  const [consultationFee, setConsultationFee] = useState('')
  const [payoutCbu, setPayoutCbu] = useState('')
  const [payoutAlias, setPayoutAlias] = useState('')
  const [payoutPixKey, setPayoutPixKey] = useState('')
  const [signatureUrl, setSignatureUrl] = useState<string | null>(null)
  const [stampUrl, setStampUrl] = useState<string | null>(null)
  const [professionalDni, setProfessionalDni] = useState('')
  const [careGuideTemplate, setCareGuideTemplate] = useState<'neutral' | 'female' | 'empathetic'>('neutral')
  const [isVerifyingLicense, setIsVerifyingLicense] = useState(false)
  const [verificationMessage, setVerificationMessage] = useState<string | null>(null)

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  useEffect(() => {
    if (doctor) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const d = doctor as any
      
      // Robust loading: Support both DB snake_case and Hook camelCase
      const first = d.profile?.firstName ?? d.profile?.first_name ?? d.first_name ?? d.firstName
      const last = d.profile?.lastName ?? d.profile?.last_name ?? d.last_name ?? d.lastName
      const ph = d.profile?.phone ?? d.phone ?? d.phoneNumber
      const natCode = d.profile?.nationalityCountryCode ?? d.profile?.nationality_country_code ?? d.nationality_country_code
      const resCode = d.profile?.residenceCountryCode ?? d.profile?.residence_country_code ?? d.residence_country_code
      const license = d.license_number ?? d.licenseNumber
      const refeps = d.refeps_id ?? d.refepsId
      const entity = d.enrollment_entity ?? d.enrollmentEntity
      const address = d.professional_address ?? d.professionalAddress
      const fee = d.consultation_fee ?? d.consultationFee
      const cbu = d.payout_cbu ?? d.payoutCbu
      const alias = d.payout_alias ?? d.payoutAlias
      const pix = d.payout_pix_key ?? d.payoutPixKey
      const docCpf = d.cpf ?? d.profile?.cpf
      const docRqe = d.rqe_number ?? d.rqeNumber
      const sig = d.signatureUrl ?? d.signature_url ?? d.signatureImageUrl ?? d.signature_image_url
      const sta = d.stampUrl ?? d.stamp_url ?? d.stampImageUrl ?? d.stamp_image_url
      const cgt = d.care_guide_template ?? d.careGuideTemplate ?? 'neutral'

      if (first) setFirstName(first)
      if (last) setLastName(last)
      if (ph) setPhone(ph)
      if (natCode) setNationalityCountryCode(String(natCode).toUpperCase())
      if (resCode) setResidenceCountryCode(String(resCode).toUpperCase())
      if (license) setLicenseNumber(license)
      if (d.specialty) setSpecialty(d.specialty)
      if (refeps) setRefepsId(refeps)
      if (entity) setEnrollmentEntity(entity)
      if (address) setProfessionalAddress(address)
      if (typeof fee === 'number') setConsultationFee(String(fee / 100))
      if (cbu) setPayoutCbu(cbu)
      if (alias) setPayoutAlias(alias)
      if (pix) setPayoutPixKey(pix)
      if (docCpf) setCpf(String(docCpf).replace(/\D/g, '').slice(0, 11))
      if (docRqe) setRqeNumber(String(docRqe))
      if (sig) setSignatureUrl(sig)
      if (sta) setStampUrl(sta)
      if (cgt) setCareGuideTemplate(cgt)

      const resolved = resolveDoctorProfileJurisdiction(d)
      setCountry(resolved.country)
      setProvince(resolved.province)
      setUfBrazil(resolved.ufBrazil)
      setDepartmentUy(resolved.departmentUy)
      setOtherRegion(resolved.otherRegion)
      setArLicenseType(
        inferArgentinaLicenseType({
          licenseType: d.licenseType ?? d.license_type ?? null,
          licenseNumber: license ?? null,
          province: resolved.province || null,
        }),
      )
    }
  }, [doctor])

  const region = country === 'argentina' 
    ? province 
    : country === 'brasil' 
      ? ufBrazil 
      : country === 'uruguay' 
        ? departmentUy 
        : otherRegion.trim()

  const normalizedCbu = payoutCbu.replace(/\D/g, '')
  const normalizedFee = consultationFee.trim()
  const consultationFeeValue = normalizedFee === '' ? undefined : Number(consultationFee)
  const consultationFeeIsValid =
    normalizedFee === '' || (Number.isFinite(consultationFeeValue) && consultationFeeValue >= 0)
  const payoutCbuIsValid = country !== 'argentina' || normalizedCbu === '' || normalizedCbu.length === 22
  const payoutPixIsValid = country !== 'brasil' || payoutPixKey.trim() !== ''
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const profile = (doctor as any)?.profile
  const verificationVm = useMemo(
    () => deriveDoctorVerificationViewModel(doctor as DoctorVerificationInput | null, uiLocale),
    [doctor, uiLocale],
  )
  const licenseValidationStatus = (
    verificationVm.isVerified
      ? 'valid'
      : profile?.sssValidationStatus ??
        profile?.sss_validation_status ??
        'pending'
  ) as LicenseValidationStatus
  const effectiveBadgeStatus = verificationVm.isVerified
    ? 'valid'
    : verificationVm.state === 'rejected'
      ? 'rejected'
      : verificationVm.state === 'suspended'
        ? 'suspended'
        : verificationVm.state === 'pending_review'
          ? 'pending_review'
          : licenseValidationStatus
  const registeredSpecialty = profile?.especialidadRegistrada ?? profile?.especialidad_registrada
  const lastLicenseCheck =
    verificationVm.since ?? profile?.sssLastCheckedAt ?? profile?.sss_last_checked_at
  const normalizedDni = professionalDni.replace(/\D/g, '')
  const savedLicenseNumber = normalizeMatricula(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (doctor as any)?.licenseNumber ?? (doctor as any)?.license_number,
  )
  const currentLicenseNumber = normalizeMatricula(licenseNumber)
  const licenseMatchesSavedProfile = currentLicenseNumber !== '' && currentLicenseNumber === savedLicenseNumber
  const canVerifyLicense =
    country === 'argentina' &&
    normalizedDni.length >= 7 &&
    normalizedDni.length <= 9 &&
    currentLicenseNumber.length >= 3 &&
    licenseMatchesSavedProfile &&
    licenseValidationStatus !== 'exempt' &&
    !isVerifyingLicense

  const canSubmit =
    firstName.trim() !== '' &&
    lastName.trim() !== '' &&
    specialty !== '' &&
    licenseNumber.trim().length >= 3 &&
    region !== '' &&
    consultationFeeIsValid &&
    payoutCbuIsValid &&
    payoutPixIsValid

  async function handleVerifyLicense() {
    if (!canVerifyLicense) return

    setIsVerifyingLicense(true)
    setError(null)
    setVerificationMessage(null)

    try {
      const supabase = getBrowserSupabaseClient()
      const { data, error: invokeError } = await supabase.functions.invoke<VerifyDoctorLicenseResponse>(
        'verify-doctor-license',
        {
          body: {
            dni: normalizedDni,
            matricula: currentLicenseNumber,
          },
        },
      )

      if (invokeError) {
        let errorCode: string | undefined
        let correlationId: string | undefined
        try {
          const context = invokeError.context
          if (context instanceof Response) {
            const payload: unknown = await context.json()
            if (payload && typeof payload === 'object') {
              const record = payload as { code?: unknown; correlation_id?: unknown }
              if (typeof record.code === 'string') errorCode = record.code
              if (typeof record.correlation_id === 'string') correlationId = record.correlation_id
            }
          }
        } catch {
          // Network and preflight failures may not include a JSON response.
        }

        const feedback = resolveLicenseVerificationFeedback(errorCode, correlationId, uiLocale)
        if (feedback.shouldRefreshDoctor) {
          await refetchDoctor()
        }
        if (feedback.tone === 'error') {
          logger.error('[ProfileForm] license verification failed', { errorCode, correlationId })
          setError(feedback.message)
        } else {
          logger.warn('[ProfileForm] license verification incomplete', { errorCode, correlationId })
          setVerificationMessage(feedback.message)
        }
        return
      }

      if (data?.success) {
        await refetchDoctor()
        setVerificationMessage(
          data.data.profession
            ? isPt
              ? `Matrícula validada como ${data.data.profession}.`
              : `Matrícula validada como ${data.data.profession}.`
            : isPt
              ? 'Matrícula validada.'
              : 'Matrícula validada.',
        )
      } else {
        setError(
          isPt
            ? 'O serviço não confirmou a validação. Tente novamente mais tarde.'
            : 'El servicio no confirmó la validación. Intentá nuevamente más tarde.',
        )
      }
    } catch (err) {
      logger.error('[ProfileForm] license verification error', err)
      setVerificationMessage(
        isPt
          ? 'Não foi possível conectar ao registro nacional. Você pode salvar seu perfil mesmo assim e tentar verificar mais tarde.'
          : 'No se pudo conectar con el registro nacional. Podés guardar tu perfil igualmente y reintentar la verificación más tarde.',
      )
    } finally {
      setIsVerifyingLicense(false)
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!canSubmit || !user) return

    setIsSubmitting(true)
    setError(null)

    try {
      const resolvedLicenseType =
        country === 'brasil'
          ? 'CRM'
          : country === 'uruguay'
            ? 'MSP'
            : inferArgentinaLicenseType({
                licenseType: arLicenseType,
                licenseNumber,
                province,
              })

      await fetchApi('/api/profiles/doctors', {
        body: {
          first_name: firstName.trim() || undefined,
          last_name: lastName.trim() || undefined,
          phone: phone.trim() || undefined,
          nationality_country_code: nationalityCountryCode || undefined,
          residence_country_code: residenceCountryCode || undefined,
          license_number: licenseNumber.trim(),
          license_type: resolvedLicenseType,
          uf_brazil: country === 'brasil' ? ufBrazil : undefined,
          rqe_number: rqeNumber.trim() || undefined,
          cpf: cpf.trim() || undefined,
          specialty,
          refeps_id: refepsId.trim() || undefined,
          enrollment_entity: enrollmentEntity.trim() || undefined,
          enrollment_jurisdiction: region.trim() || undefined,
          professional_address: professionalAddress.trim() || undefined,
          consultation_fee: normalizedFee === '' ? undefined : Math.round((consultationFeeValue || 0) * 100),
          payout_cbu: normalizedCbu || undefined,
          payout_alias: payoutAlias.trim() || undefined,
          payout_pix_key: payoutPixKey.trim() || undefined,
          signature_url: signatureUrl || undefined,
          stamp_url: stampUrl || undefined,
          care_guide_template: careGuideTemplate,
          active: true,
        },
      })

      await fetchApi('/api/doctors/onboarding-complete', { method: 'POST' })

      setSuccess(true)
      setTimeout(() => {
        window.location.href = '/doctors'
      }, 1500)
    } catch (err) {
      const mapped = mapDoctorApiError(err, uiLocale)
      setError(mapped.message)
      logger.error('[ProfileForm] submit error', err)
    } finally {
      setIsSubmitting(false)
    }
  }

  if (success) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center">
        <div className="flex flex-col items-center gap-4 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-100">
            <CheckCircle2 className="h-8 w-8 text-emerald-700" />
          </div>
          <div>
            <p className="text-lg font-semibold text-am-surface-900">Perfil completado</p>
            <p className="mt-1 text-sm text-am-surface-500">Redirigiendo al portal...</p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="w-full bg-am-surface-50 py-4 px-2 sm:py-8 sm:px-4 pb-28 sm:pb-8">
      <div className="mx-auto w-full max-w-lg">
        <a
          href="/doctors"
          className="mb-6 inline-flex items-center gap-1.5 text-sm text-am-surface-500 transition-colors hover:text-am-surface-700"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver al portal
        </a>

        <div className="rounded-2xl border border-am-surface-200 bg-white p-4 sm:p-6 shadow-am-sm">
          <h1 className="text-xl font-semibold text-am-surface-900">
            {isPt ? 'Complete seu perfil profissional' : 'Completa tu perfil profesional'}
          </h1>
          <p className="mt-1 text-sm text-am-surface-500">
            {isPt
              ? 'Revise e complete seus dados de identidade profissional. Alterar o idioma da interface não muda seu país de atuação nem sua matrícula.'
              : 'Revisá y completá tus datos de identidad profesional. Cambiar el idioma de la interfaz no modifica tu país de ejercicio ni tu matrícula.'}
          </p>

          {!doctorLoading && !doctorError && (
            <div className="mt-4">
              <DoctorLinkStatusCard viewModel={verificationVm} locale={uiLocale} />
            </div>
          )}

          {(doctorLoading && !doctor) ? (
            <div className="mt-8 flex justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-am-doctor-500" />
            </div>
          ) : (doctorError && !doctor) ? (
            <div role="alert" data-testid="profile-load-error" className="mt-6 rounded-xl border border-red-200 bg-red-50 px-4 py-4 text-sm text-red-700">
              <p className="font-medium">No pudimos cargar tu perfil profesional.</p>
              <p className="mt-1">Revisá tu conexión e intentá de nuevo. Tus datos guardados no se modificaron.</p>
              <button
                type="button"
                onClick={() => void refetchDoctor()}
                className="mt-3 inline-flex items-center gap-2 rounded-full bg-[#0EA5E9] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#0284C7]"
              >
                Reintentar
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-6 space-y-5">
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="firstName" className="block text-sm font-medium text-am-surface-700 mb-1.5">
                    Nombre
                  </label>
                  <input
                    type="text"
                    id="firstName"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder="Tu nombre"
                    className={inputClass}
                    disabled={isSubmitting}
                  />
                </div>
                <div>
                  <label htmlFor="lastName" className="block text-sm font-medium text-am-surface-700 mb-1.5">
                    Apellido
                  </label>
                  <input
                    type="text"
                    id="lastName"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="Tu apellido"
                    className={inputClass}
                    disabled={isSubmitting}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="phone" className="block text-sm font-medium text-am-surface-700 mb-1.5">
                  Teléfono (opcional)
                </label>
                <input
                  type="tel"
                  id="phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Ej: +54 9 11 1234-5678"
                  className={inputClass}
                  disabled={isSubmitting}
                />
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="nationalityCountryCode" className="block text-sm font-medium text-am-surface-700 mb-1.5">
                    Nacionalidad (ISO)
                  </label>
                  <select
                    id="nationalityCountryCode"
                    value={nationalityCountryCode}
                    onChange={(e) => setNationalityCountryCode(e.target.value)}
                    className={inputClass}
                    disabled={isSubmitting}
                  >
                    {getCountrySelectOptions('es').map((opt) => (
                      <option key={`doc-nat-${opt.value || 'empty'}`} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="residenceCountryCode" className="block text-sm font-medium text-am-surface-700 mb-1.5">
                    País de residencia (ISO)
                  </label>
                  <select
                    id="residenceCountryCode"
                    value={residenceCountryCode}
                    onChange={(e) => setResidenceCountryCode(e.target.value)}
                    className={inputClass}
                    disabled={isSubmitting}
                  >
                    {getCountrySelectOptions('es').map((opt) => (
                      <option key={`doc-res-${opt.value || 'empty'}`} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <p className="-mt-3 text-xs text-am-surface-500">
                La nacionalidad y residencia se registran por separado y no definen tu país de ejercicio ni matrícula.
              </p>

              <div className="h-px w-full bg-am-surface-200 my-6" />
            {/* Especialidad */}
            <div>
              <label htmlFor="specialty" className="block text-sm font-medium text-am-surface-700 mb-1.5">
                Especialidad
              </label>
              <select
                id="specialty"
                value={specialty}
                onChange={(e) => setSpecialty(e.target.value)}
                className={inputClass}
                disabled={isSubmitting}
              >
                <option value="">Selecciona tu especialidad</option>
                {buildDoctorSpecialtyOptions(specialty).map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </select>
            </div>

            {/* País */}
            <div>
              <label htmlFor="country" className="block text-sm font-medium text-am-surface-700 mb-1.5">
                País de Ejercicio Profesional
              </label>
              <select
                id="country"
                value={country}
                onChange={(e) => {
                  setCountry(e.target.value as Country)
                  setProvince('')
                  setUfBrazil('')
                  setDepartmentUy('')
                  setOtherRegion('')
                }}
                className={inputClass}
                disabled={isSubmitting}
              >
                <option value="argentina">Argentina 🇦🇷</option>
                <option value="brasil">Brasil 🇧🇷</option>
                <option value="uruguay">Uruguay 🇺🇾</option>
                <option value="other">Otro país 🌐</option>
              </select>
            </div>

            {/* Jurisdicción por País */}
            {country === 'argentina' && (
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="province" className="block text-sm font-medium text-am-surface-700 mb-1.5">
                    {isPt ? 'Província de Registro (Argentina)' : 'Provincia de Registro'}
                  </label>
                  <select
                    id="province"
                    value={province}
                    onChange={(e) => {
                      const nextProvince = e.target.value
                      setProvince(nextProvince)
                      if (nextProvince && nextProvince !== 'CABA') {
                        setArLicenseType('MP')
                      } else if (nextProvince === 'CABA') {
                        setArLicenseType('MN')
                      }
                    }}
                    className={inputClass}
                    disabled={isSubmitting}
                  >
                    <option value="">{isPt ? 'Selecione uma província' : 'Selecciona una provincia'}</option>
                    {ARGENTINE_PROVINCES.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="arLicenseType" className="block text-sm font-medium text-am-surface-700 mb-1.5">
                    {isPt ? 'Tipo de Matrícula (AR)' : 'Tipo de Matrícula'}
                  </label>
                  <select
                    id="arLicenseType"
                    value={arLicenseType}
                    onChange={(e) => setArLicenseType(e.target.value === 'MP' ? 'MP' : 'MN')}
                    className={inputClass}
                    disabled={isSubmitting}
                  >
                    <option value="MN">MN — {isPt ? 'Matrícula Nacional' : 'Matrícula Nacional'}</option>
                    <option value="MP">MP — {isPt ? 'Matrícula Provincial' : 'Matrícula Provincial'}</option>
                  </select>
                </div>
              </div>
            )}

            {country === 'brasil' && (
              <div>
                <label htmlFor="ufBrazil" className="block text-sm font-medium text-am-surface-700 mb-1.5">
                  Estado / UF do CRM (Conselho Regional de Medicina)
                </label>
                <select
                  id="ufBrazil"
                  value={ufBrazil}
                  onChange={(e) => setUfBrazil(e.target.value)}
                  className={inputClass}
                  disabled={isSubmitting}
                >
                  <option value="">Selecione o Estado (UF)</option>
                  {BRAZIL_UFS.map((uf) => (
                    <option key={uf} value={uf}>{uf}</option>
                  ))}
                </select>
              </div>
            )}

            {country === 'uruguay' && (
              <div>
                <label htmlFor="departmentUy" className="block text-sm font-medium text-am-surface-700 mb-1.5">
                  Departamento de Registro (Uruguay)
                </label>
                <select
                  id="departmentUy"
                  value={departmentUy}
                  onChange={(e) => setDepartmentUy(e.target.value)}
                  className={inputClass}
                  disabled={isSubmitting}
                >
                  <option value="">Selecciona un departamento</option>
                  {URUGUAY_DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>
            )}

            {country === 'other' && (
              <div>
                <label htmlFor="region" className="block text-sm font-medium text-am-surface-700 mb-1.5">
                  País / Región de Registro
                </label>
                <input
                  type="text"
                  id="region"
                  value={otherRegion}
                  onChange={(e) => setOtherRegion(e.target.value)}
                  placeholder="Ej: Colombia, Bogotá"
                  className={inputClass}
                  disabled={isSubmitting}
                />
              </div>
            )}

            {/* Número de matrícula y campos específicos por país */}
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor="license" className="block text-sm font-medium text-am-surface-700 mb-1.5">
                  {country === 'brasil' ? 'Número do CRM' : country === 'uruguay' ? 'Número de Registro MSP / Caja Profesional' : 'Número de Matrícula (MN / MP)'}
                </label>
                <input
                  type="text"
                  id="license"
                  value={licenseNumber}
                  onChange={(e) => setLicenseNumber(e.target.value)}
                  placeholder={country === 'brasil' ? 'Ej: 123456' : country === 'uruguay' ? 'Ej: 98765' : 'Ej: MP12345'}
                  className={inputClass}
                  disabled={isSubmitting}
                />
              </div>

              {country === 'brasil' ? (
                <div>
                  <label htmlFor="cpf" className="block text-sm font-medium text-am-surface-700 mb-1.5">
                    CPF do Médico (11 dígitos)
                  </label>
                  <input
                    type="text"
                    id="cpf"
                    value={cpf}
                    onChange={(e) => setCpf(e.target.value.replace(/\D/g, '').slice(0, 11))}
                    placeholder="000.000.000-00"
                    className={inputClass}
                    disabled={isSubmitting}
                  />
                </div>
              ) : (
                <div>
                  <label htmlFor="enrollmentEntity" className="block text-sm font-medium text-am-surface-700 mb-1.5">
                    Entidad de Matrícula (opcional)
                  </label>
                  <input
                    type="text"
                    id="enrollmentEntity"
                    value={enrollmentEntity}
                    onChange={(e) => setEnrollmentEntity(e.target.value)}
                    placeholder={country === 'uruguay' ? 'Ej: MSP / Facultad de Medicina' : 'Ej: Min. de Salud'}
                    className={inputClass}
                    disabled={isSubmitting}
                  />
                </div>
              )}
            </div>

            {country === 'brasil' && (
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="rqeNumber" className="block text-sm font-medium text-am-surface-700 mb-1.5">
                    RQE - Registro de Qualificação de Especialista (opcional)
                  </label>
                  <input
                    type="text"
                    id="rqeNumber"
                    value={rqeNumber}
                    onChange={(e) => setRqeNumber(e.target.value)}
                    placeholder="Ej: RQE 12345"
                    className={inputClass}
                    disabled={isSubmitting}
                  />
                </div>
                <div>
                  <label htmlFor="enrollmentEntityBr" className="block text-sm font-medium text-am-surface-700 mb-1.5">
                    Conselho Regional Emissor (opcional)
                  </label>
                  <input
                    type="text"
                    id="enrollmentEntityBr"
                    value={enrollmentEntity}
                    onChange={(e) => setEnrollmentEntity(e.target.value)}
                    placeholder="Ej: CREMESP / CREMERJ"
                    className={inputClass}
                    disabled={isSubmitting}
                  />
                </div>
              </div>
            )}

            <section
              id="license-verification"
              className="rounded-2xl border border-am-surface-200 bg-am-surface-50 p-4"
            >
              <div className="flex items-start gap-3">
                <div className="mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[#0284C7]">
                  {verificationVm.isVerified ? (
                    <ShieldCheck className="h-5 w-5" />
                  ) : (
                    <ShieldAlert className="h-5 w-5" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold text-am-surface-900">
                      {isPt ? 'Validação nacional de registro profissional' : 'Validación nacional de matrícula'}
                    </h2>
                    <span className={`rounded-full border px-2.5 py-1 text-xs font-medium ${getLicenseVerificationStatusBadge(effectiveBadgeStatus, uiLocale).toneClass}`}>
                      {getLicenseVerificationStatusBadge(effectiveBadgeStatus, uiLocale).label}
                    </span>
                  </div>
                    <p className="mt-1 text-xs leading-relaxed text-am-surface-500">
                      {country === 'brasil'
                        ? isPt
                          ? 'Os registros CRM no Brasil são validados via consulta ao CFM e conferência documental pela equipe AutaMedica.'
                          : 'Los registros CRM en Brasil se validan mediante consulta al CFM y revisión documental del equipo de AutaMedica.'
                        : country === 'uruguay'
                          ? isPt
                            ? 'Os registros MSP no Uruguai são auditados pela equipe médica.'
                            : 'Los registros MSP en Uruguay son auditados por el equipo médico.'
                          : licenseValidationStatus === 'exempt'
                            ? isPt
                              ? 'Este perfil está isento de validação automática.'
                              : 'Este perfil no requiere validación automática.'
                            : isPt
                              ? 'Usamos sua matrícula (MN/MP) e DNI profissional para validar o perfil via SISA / REFEPS.'
                              : 'Usamos tu matrícula y DNI profesional para validar el perfil vía SISA / REFEPS.'}
                    </p>
                  {country === 'argentina' && !licenseMatchesSavedProfile && licenseValidationStatus !== 'exempt' && (
                    <p className="mt-2 text-xs leading-relaxed text-amber-700">
                      Guardá el perfil antes de validar si modificaste la matrícula.
                    </p>
                  )}

                  {country === 'argentina' && licenseValidationStatus !== 'exempt' && (
                    <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
                      <div>
                        <label htmlFor="professionalDni" className="block text-sm font-medium text-am-surface-700 mb-1.5">
                          DNI profesional
                        </label>
                        <input
                          type="text"
                          id="professionalDni"
                          value={professionalDni}
                          onChange={(e) => setProfessionalDni(e.target.value.replace(/[^\d]/g, '').slice(0, 9))}
                          placeholder="Solo números"
                          inputMode="numeric"
                          className={inputClass}
                          disabled={isSubmitting || isVerifyingLicense}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={handleVerifyLicense}
                        disabled={!canVerifyLicense}
                        className="w-full sm:w-auto inline-flex h-11 items-center justify-center rounded-xl bg-am-doctor-500 px-4 text-sm font-medium text-white shadow-am-sm transition-all hover:bg-am-doctor-600 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {isVerifyingLicense ? (
                          <span className="inline-flex items-center gap-2">
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Validando...
                          </span>
                        ) : (
                          'Validar'
                        )}
                      </button>
                    </div>
                  )}

                  {licenseValidationStatus === 'valid' && registeredSpecialty && (
                    <p className="mt-3 text-xs text-am-surface-500">
                      Especialidad registrada: {registeredSpecialty}
                    </p>
                  )}
                  {lastLicenseCheck && (
                    <p className="mt-1 text-xs text-am-surface-500">
                      Última verificación: {new Date(lastLicenseCheck).toLocaleDateString('es-AR')}
                    </p>
                  )}
                  {verificationMessage && (
                    <div className="mt-3 rounded-xl border border-am-surface-200 bg-white px-4 py-3 text-sm text-am-surface-700">
                      {verificationMessage}
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* REFEPS e Institución */}
            <div className={country === 'argentina' ? 'grid gap-5 sm:grid-cols-2' : 'grid gap-5'}>
              {country === 'argentina' && (
                <div>
                  <label htmlFor="refepsId" className="block text-sm font-medium text-am-surface-700 mb-1.5">
                    Nº de REFEPS (Requerido para emitir recetas en Arg)
                  </label>
                  <input
                    type="text"
                    id="refepsId"
                    value={refepsId}
                    onChange={(e) => setRefepsId(e.target.value)}
                    placeholder="Registro de Establecimientos"
                    className={inputClass}
                    disabled={isSubmitting}
                  />
                </div>
              )}
              <div>
                <label htmlFor="professionalAddress" className="block text-sm font-medium text-am-surface-700 mb-1.5">
                  {country === 'brasil' ? 'Endereço do consultório' : 'Domicilio Profesional / Consultorio'}
                </label>
                <input
                  type="text"
                  id="professionalAddress"
                  value={professionalAddress}
                  onChange={(e) => setProfessionalAddress(e.target.value)}
                  placeholder={country === 'brasil' ? 'Endereço do consultório' : 'Dirección del consultorio'}
                  className={inputClass}
                  disabled={isSubmitting}
                />
              </div>
            </div>

            <div className="h-px w-full bg-am-surface-200 my-6" />
            <h2 className="text-base font-semibold text-am-surface-800 mb-1">Cobros</h2>
            <p className="text-xs text-am-surface-500 mb-4">
              Configurá cuánto cobrás por consulta y a qué cuenta querés recibir transferencias.
            </p>

            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor="consultationFee" className="block text-sm font-medium text-am-surface-700 mb-1.5">
                  Valor de consulta ({country === 'brasil' ? 'BRL R$' : country === 'uruguay' ? 'UYU $' : 'ARS $'})
                </label>
                <input
                  type="number"
                  id="consultationFee"
                  value={consultationFee}
                  onChange={(e) => setConsultationFee(e.target.value)}
                  placeholder={country === 'brasil' ? 'Ej: 150' : country === 'uruguay' ? 'Ej: 1800' : 'Ej: 25000'}
                  min="0"
                  step="0.01"
                  className={inputClass}
                  disabled={isSubmitting}
                />
              </div>

              {country === 'brasil' ? (
                <div>
                  <label htmlFor="payoutPixKey" className="block text-sm font-medium text-am-surface-700 mb-1.5">
                    Chave Pix para recebimento
                  </label>
                  <input
                    type="text"
                    id="payoutPixKey"
                    value={payoutPixKey}
                    onChange={(e) => setPayoutPixKey(e.target.value)}
                    placeholder="CPF, E-mail, Telefone ou Chave Aleatória"
                    className={inputClass}
                    disabled={isSubmitting}
                  />
                  <p className="mt-1 text-xs text-am-surface-500">
                    Os repasses de consultas no Brasil são efetuados diretamente via Pix.
                  </p>
                </div>
              ) : (
                <div>
                  <label htmlFor="payoutAlias" className="block text-sm font-medium text-am-surface-700 mb-1.5">
                    Alias de cobro (opcional)
                  </label>
                  <input
                    type="text"
                    id="payoutAlias"
                    value={payoutAlias}
                    onChange={(e) => setPayoutAlias(e.target.value)}
                    placeholder="Ej: dr.garcia.consultas"
                    className={inputClass}
                    disabled={isSubmitting}
                  />
                </div>
              )}
            </div>

            {country === 'argentina' && (
              <div>
                <label htmlFor="payoutCbu" className="block text-sm font-medium text-am-surface-700 mb-1.5">
                  CBU/CVU para cobros (Argentina)
                </label>
                <input
                  type="text"
                  id="payoutCbu"
                  value={payoutCbu}
                  onChange={(e) => setPayoutCbu(e.target.value.replace(/[^\d]/g, '').slice(0, 22))}
                  placeholder="22 dígitos"
                  inputMode="numeric"
                  className={inputClass}
                  disabled={isSubmitting}
                />
                <p className="mt-1 text-xs text-am-surface-500">
                  Guardamos sólo números. Si cargás CBU/CVU, tienen que ser 22 dígitos.
                </p>
              </div>
            )}

            {country === 'uruguay' && (
              <div>
                <label htmlFor="payoutCbuUy" className="block text-sm font-medium text-am-surface-700 mb-1.5">
                  Cuenta Bancaria para transferencias (BROU / Itaú / Santander)
                </label>
                <input
                  type="text"
                  id="payoutCbuUy"
                  value={payoutCbu}
                  onChange={(e) => setPayoutCbu(e.target.value)}
                  placeholder="Número de cuenta y banco"
                  className={inputClass}
                  disabled={isSubmitting}
                />
              </div>
            )}

            {!consultationFeeIsValid && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                El valor de consulta tiene que ser un número válido mayor o igual a 0.
              </div>
            )}

            {country === 'argentina' && !payoutCbuIsValid && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                El CBU/CVU tiene que tener exactamente 22 dígitos.
              </div>
            )}

            {/* Patient Instructions Template Picker */}
            <div className="h-px w-full bg-am-surface-200 my-6" />
            <h2 className="text-base font-semibold text-am-surface-800 mb-1 flex items-center gap-2">
              <MessageSquareText className="h-5 w-5 text-am-doctor-500" />
              Indicaciones para el paciente
            </h2>
            <p className="text-xs text-am-surface-500 mb-4 leading-relaxed">
              Elegí el estilo de comunicación que se usará como base editable en las indicaciones de tus recetas.
            </p>

            <div className="grid gap-4 sm:grid-cols-3">
              {/* Tarjeta Neutra */}
              <button
                type="button"
                onClick={() => setCareGuideTemplate('neutral')}
                disabled={isSubmitting}
                className={`flex flex-col items-start text-left p-4 rounded-2xl border-2 transition-all duration-300 ${
                  careGuideTemplate === 'neutral'
                    ? 'border-am-doctor-500 bg-am-doctor-50/40 shadow-sm'
                    : 'border-am-surface-200 bg-white hover:border-am-surface-300 hover:shadow-am-sm'
                }`}
              >
                <div className={`p-2 rounded-xl mb-3 ${
                  careGuideTemplate === 'neutral' ? 'bg-am-doctor-100 text-am-doctor-600' : 'bg-am-surface-100 text-am-surface-500'
                }`}>
                  <Stethoscope className="h-5 w-5" />
                </div>
                <h3 className="text-sm font-semibold text-am-surface-900">Neutra / Clínica</h3>
              </button>

              {/* Tarjeta Profesional Femenina */}
              <button
                type="button"
                onClick={() => setCareGuideTemplate('female')}
                disabled={isSubmitting}
                className={`flex flex-col items-start text-left p-4 rounded-2xl border-2 transition-all duration-300 ${
                  careGuideTemplate === 'female'
                    ? 'border-am-doctor-500 bg-am-doctor-50/40 shadow-sm'
                    : 'border-am-surface-200 bg-white hover:border-am-surface-300 hover:shadow-am-sm'
                }`}
              >
                <div className={`p-2 rounded-xl mb-3 ${
                  careGuideTemplate === 'female' ? 'bg-rose-100 text-rose-600' : 'bg-am-surface-100 text-am-surface-500'
                }`}>
                  <Heart className="h-5 w-5" />
                </div>
                <h3 className="text-sm font-semibold text-am-surface-900">Profesional Femenina</h3>
              </button>

              {/* Tarjeta Empática / Cercana */}
              <button
                type="button"
                onClick={() => setCareGuideTemplate('empathetic')}
                disabled={isSubmitting}
                className={`flex flex-col items-start text-left p-4 rounded-2xl border-2 transition-all duration-300 ${
                  careGuideTemplate === 'empathetic'
                    ? 'border-am-doctor-500 bg-am-doctor-50/40 shadow-sm'
                    : 'border-am-surface-200 bg-white hover:border-am-surface-300 hover:shadow-am-sm'
                }`}
              >
                <div className={`p-2 rounded-xl mb-3 ${
                  careGuideTemplate === 'empathetic' ? 'bg-amber-100 text-amber-600' : 'bg-am-surface-100 text-am-surface-500'
                }`}>
                  <MessageSquareText className="h-5 w-5" />
                </div>
                <h3 className="text-sm font-semibold text-am-surface-900">Cercana</h3>
              </button>
            </div>

            {/* Vista previa de indicaciones */}
            <div className="mt-4 rounded-2xl border border-am-surface-200 bg-am-surface-50/50 p-4 transition-all duration-300">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-am-surface-400">
                  Vista previa del tono
                </span>
              </div>
              <div className="text-xs text-am-surface-700 leading-relaxed italic bg-white p-3 rounded-xl border border-am-surface-100 shadow-am-xs">
                {careGuideTemplate === 'neutral' && (
                  <span>
                    "Tomar Amoxicilina 500 mg cada 8 horas durante 7 días. Completar el tratamiento indicado aunque los síntomas mejoren antes. Consultar ante reacción alérgica, dificultad para respirar o diarrea intensa."
                  </span>
                )}
                {careGuideTemplate === 'female' && (
                  <span>
                    "Tomá Amoxicilina 500 mg cada 8 horas durante 7 días. Completá el esquema indicado aunque te sientas mejor antes. Consultá si aparece alergia, dificultad para respirar o diarrea intensa."
                  </span>
                )}
                {careGuideTemplate === 'empathetic' && (
                  <span>
                    "Tomá Amoxicilina 500 mg cada 8 horas durante 7 días. No suspendas el tratamiento antes de tiempo aunque mejores. Si aparece sarpullido, falta de aire o diarrea fuerte, consultá de inmediato."
                  </span>
                )}
              </div>
            </div>

            {/* Firma y Sello */}
            <div className="h-px w-full bg-am-surface-200 my-6" />
            <h2 className="text-base font-semibold text-am-surface-800 mb-1">Firma y Sello</h2>
            <p className="text-xs text-am-surface-500 mb-4">
              Tu firma aparecerá en las recetas electrónicas que emitas.
            </p>
            <div className="space-y-4">
              <SignaturePad
                type="signature"
                currentUrl={signatureUrl}
                onSaved={setSignatureUrl}
              />
              <SignaturePad
                type="stamp"
                currentUrl={stampUrl}
                onSaved={setStampUrl}
              />
            </div>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={!canSubmit || isSubmitting}
              className="w-full rounded-xl bg-am-doctor-500 px-4 py-2.5 font-medium text-white shadow-am-sm transition-all hover:bg-am-doctor-600 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSubmitting ? (
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Guardando...
                </span>
              ) : (
                'Completar perfil'
              )}
            </button>
          </form>
          )}
        </div>
      </div>
    </div>
  )
}
