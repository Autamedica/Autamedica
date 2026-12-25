'use client'

import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { Pill, CalendarPlus, FileText, FileCheck2, FlaskConical, ExternalLink, ArrowRight } from 'lucide-react'
import {
  BadgeAM,
  ButtonAM,
  CardAM,
  EmptyState,
  MotionProvider,
  MotionStatePanel,
  StateFeedback,
  type BadgeAMProps,
} from '@/components/ui'
import { useMedicalHistory } from '@/hooks/patients/useMedicalHistory'
import { usePatientSession } from '@/hooks/patients/usePatientSession'
import { PATIENT_CANONICAL_ROUTES } from '@/lib/patients/navigation'
import { PrescriptionModal } from '@/components/patients/medical/PrescriptionModal'
import type { PatientPrescription } from '@/lib/patients/types/medical-history'
import { resolveClientLocale, type Locale } from '@/i18n/index'
import { formatLocalDate, formatPlural } from '@/i18n/formatters'
import { getClientBrowserTimeZone, resolvePatientLocalization } from '@/i18n/patient-localization'
import { computeMedicalHistoryTabCounters } from '@/lib/patients/services/patient-counters'
import { getCertificateTypeLabel } from '@/lib/doctors/services/certificate-catalog'

const STATUS_LABEL: Record<string, string> = {
  activa: 'Activa', active: 'Activa', completada: 'Completada', completed: 'Completada',
  cancelada: 'Cancelada', cancelled: 'Cancelada', pausada: 'Pausada', draft: 'Borrador',
  signed: 'Firmada', sent: 'Emitida', dispensed_partial: 'Parcial', dispensed_total: 'Dispensada', expired: 'Vencida',
}

const STATUS_LABEL_PT: Record<string, string> = {
  activa: 'Ativa', active: 'Ativa', completada: 'Concluída', completed: 'Concluída',
  cancelada: 'Cancelada', cancelled: 'Cancelada', pausada: 'Pausada', draft: 'Rascunho',
  signed: 'Assinada', sent: 'Emitida', dispensed_partial: 'Parcial', dispensed_total: 'Dispensada', expired: 'Expirada',
}

const STATUS_VARIANT: Record<string, NonNullable<BadgeAMProps['variant']>> = {
  activa: 'success', active: 'success',
  sent: 'success', dispensed_total: 'success',
  dispensed_partial: 'primary', completed: 'default',
  completada: 'default', expired: 'danger',
  cancelled: 'danger', cancelada: 'danger',
  draft: 'default', signed: 'primary',
  pausada: 'default',
}

function formatDate(value: string, locale: Locale = 'es', timeZone?: string) {
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return ''
  return formatLocalDate(locale, parsed, { day: 'numeric', month: 'long', year: 'numeric' }, timeZone)
}

function getVerifyUrl(cuir: string | null): string | null {
  if (!cuir) return null
  return `/verify/${encodeURIComponent(cuir)}`
}

function getDownloadablePdfUrl(signedPdfUrl: string | null, verifyUrl: string | null): string | null {
  if (!signedPdfUrl) return null
  if (verifyUrl && signedPdfUrl === verifyUrl) return null
  if (signedPdfUrl.includes('/verify/')) return null
  return signedPdfUrl
}

function toPrescriptionModalData(p: PatientPrescription) {
  return {
    id: p.id, medication: p.medication_name, dosage: p.dosage, frequency: p.frequency,
    duration: p.duration, instructions: p.instructions, diagnosis: p.diagnosis, notes: p.notes,
    doctorName: p.doctor_name, date: p.prescribed_date || p.start_date, cuir: p.cuir,
    vendorName: p.vendor_name, vendorId: p.vendor_id, signedPdfUrl: p.signed_pdf_url,
    hasDigitalArtifact: p.is_digital_artifact_ready, artifactWarning: p.artifact_warning,
    requiresStrictValidation: p.requires_strict_validation, source: p.source,
  }
}

function PrescriptionCard({ prescription, onClick, index, locale, timeZone }: {
  prescription: PatientPrescription; onClick: () => void; index: number; locale: Locale; timeZone?: string
}) {
  const isPortuguese = locale === 'pt'
  const statusLabel = (isPortuguese ? STATUS_LABEL_PT[prescription.status] : STATUS_LABEL[prescription.status]) ?? prescription.status
  const statusVariant = STATUS_VARIANT[prescription.status] ?? 'default'
  const doctorName = prescription.doctor_name ? `Dr. ${prescription.doctor_name}` : (isPortuguese ? 'Profissional' : 'Profesional')
  const dateStr = formatDate(prescription.prescribed_date || prescription.start_date, locale, timeZone)
  const verifyUrl = getVerifyUrl(prescription.cuir)
  const downloadablePdfUrl = getDownloadablePdfUrl(prescription.signed_pdf_url, verifyUrl)

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.08 }}
      whileHover={{ y: -4 }}
      className="group h-full"
    >
      <CardAM variant="default" padding="md" interactive className="flex h-full flex-col justify-between sm:p-6">
        <div>
          <div className="mb-4 flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)]">
                <Pill className="size-5 text-[var(--au-icon-rx,#0ea5e9)]" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-lg font-semibold text-[var(--au-text-primary)]">
                  {prescription.medication_name || (isPortuguese ? 'Receita médica' : 'Prescripción médica')}
                </h3>
                <p className="mt-0.5 text-sm text-[var(--au-text-muted)]">{doctorName} · {dateStr}</p>
                <p className="mt-1 text-[11px] font-semibold text-[var(--au-text-secondary)]">
                  {prescription.source === 'memed_br'
                    ? 'Receita Digital BR'
                    : prescription.source === 'prescriptions_core'
                      ? prescription.vendor_name?.toLowerCase().includes('farmalink')
                        ? 'Farmalink / RCTA AR'
                        : prescription.vendor_name?.toLowerCase() === 'autamedica_renapdis'
                          ? isPortuguese
                            ? 'Receita eletrônica AR · ReNaPDiS 0268'
                            : 'Receta electrónica AR · ReNaPDiS 0268'
                          : isPortuguese
                            ? 'Receita eletrônica AR'
                            : 'Receta electrónica AR'
                      : isPortuguese
                        ? 'Histórico clínico'
                        : 'Historial clínico'}
                </p>
                {prescription.access_code && <p className="mt-1 text-xs text-[var(--au-text-secondary)]">{isPortuguese ? 'Código de acesso' : 'Código de acceso'}: <span className="font-mono font-semibold text-[var(--au-text-primary)]">{prescription.access_code}</span></p>}
              </div>
            </div>
            <BadgeAM variant={statusVariant} dot className="shrink-0">
              {statusLabel}
            </BadgeAM>
          </div>

          {prescription.dosage && (
            <p className="mb-1 text-[var(--au-text-primary)]">{prescription.dosage}</p>
          )}
          {prescription.frequency && (
            <p className="mb-4 text-sm text-[var(--au-text-muted)]">
              {prescription.frequency}{prescription.duration ? ` · ${prescription.duration}` : ''}
            </p>
          )}

          {prescription.cuir && (
            <div className="mb-4 rounded-xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)] px-4 py-3 text-sm text-[var(--au-text-secondary)]">
              CUIR: <span className="font-mono font-semibold text-[var(--au-text-primary)]">{prescription.cuir}</span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-3">
          {downloadablePdfUrl && (
            <a
              href={downloadablePdfUrl}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] px-3 py-2.5 text-sm font-semibold text-[var(--au-text-primary)] transition-all hover:border-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-sky-subtle,#f0f9ff)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
            >
              <ExternalLink className="size-4 text-[var(--au-icon-rx,#0ea5e9)]" /> {prescription.source === 'memed_br' ? (isPortuguese ? 'Abrir receita' : 'Abrir receta') : 'PDF'}
            </a>
          )}
          {prescription.source === 'memed_br' && downloadablePdfUrl && (
            <a
              href={`https://wa.me/?text=${encodeURIComponent([prescription.medication_name, 'AutaMedica', prescription.access_code ? `${isPortuguese ? 'Código de acesso' : 'Código de acceso'}: ${prescription.access_code}` : null, downloadablePdfUrl].filter(Boolean).join('\\n'))}`}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="flex min-h-11 items-center justify-center gap-2 rounded-full border border-[var(--au-success-border)] bg-[var(--au-success-surface)] px-3.5 py-2.5 text-sm font-semibold text-[var(--au-success-text)] transition-all hover:bg-[#dcfce7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
            >
              WhatsApp
            </a>
          )}
          <div className="flex-1">
            <ButtonAM
              variant="primary"
              size="md"
              fullWidth
              onClick={onClick}
              icon={<FileText className="size-4" />}
              className="rounded-full"
            >
              {isPortuguese ? 'Ver detalhes' : 'Ver detalle'}
            </ButtonAM>
          </div>
        </div>
      </CardAM>
    </motion.div>
  )
}

export default function MedicalHistoryPage({ locale: propLocale }: { locale?: Locale } = {}) {
  const { patient } = usePatientSession()
  const { prescriptions, certificates, orders, loading, error } = useMedicalHistory(patient?.id, propLocale)
  const [activeTab, setActiveTab] = useState<'prescriptions' | 'certificates' | 'orders'>('prescriptions')
  const [activeLocale, setActiveLocale] = useState<Locale>(propLocale ?? 'es')
  const [browserTimeZone, setBrowserTimeZone] = useState<string | null>(null)
  useEffect(() => {
    setActiveLocale(resolveClientLocale(propLocale))
    setBrowserTimeZone(getClientBrowserTimeZone())
  }, [propLocale])
  useEffect(() => {
    const tab = new URLSearchParams(window.location.search).get('tab')
    if (tab === 'prescriptions' || tab === 'certificates' || tab === 'orders') {
      setActiveTab(tab)
    }
  }, [])
  const isPortuguese = activeLocale === 'pt'
  const localization = resolvePatientLocalization({
    locale: activeLocale,
    careCountry: patient?.careCountry ?? null,
    patientTimeZone: patient?.timezone ?? null,
    browserTimeZone,
  })
  const [selectedPrescription, setSelectedPrescription] = useState<PatientPrescription | null>(null)
  const tabCounters = computeMedicalHistoryTabCounters({
    prescriptionsCount: prescriptions.length,
    certificatesCount: certificates.length,
    ordersCount: orders.length,
  })

  const heroCountBadge =
    activeTab === 'prescriptions'
      ? formatPlural(
          activeLocale,
          tabCounters.prescriptions,
          isPortuguese
            ? { zero: 'Sem receitas', one: '{n} receita', other: '{n} receitas' }
            : { zero: 'Sin recetas', one: '{n} receta', other: '{n} recetas' },
        )
      : activeTab === 'certificates'
        ? formatPlural(
            activeLocale,
            tabCounters.certificates,
            isPortuguese
              ? { zero: 'Sem atestados', one: '{n} atestado', other: '{n} atestados' }
              : { zero: 'Sin certificados', one: '{n} certificado', other: '{n} certificados' },
          )
        : formatPlural(
            activeLocale,
            tabCounters.orders,
            isPortuguese
              ? { zero: 'Sem ordens', one: '{n} ordem', other: '{n} ordens' }
              : { zero: 'Sin órdenes', one: '{n} orden', other: '{n} órdenes' },
          )

  return (
    <MotionProvider>
      <div className="min-h-screen bg-[var(--au-surface)]">
        {/* Hero */}
        <section className="border-b border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] px-6 pb-12 pt-10 lg:px-12">
          <div className="mx-auto max-w-7xl">
            <motion.div
              className="mb-5 inline-flex"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
            >
              <BadgeAM variant="primary">
                <Pill className="size-3.5 text-[var(--au-icon-rx,#0ea5e9)]" />
                {heroCountBadge}
              </BadgeAM>
            </motion.div>

            <motion.h1
              className="mb-3 text-4xl font-semibold leading-tight tracking-tight text-[var(--au-text-primary)] lg:text-5xl"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
            >
              {isPortuguese ? 'Minhas receitas' : 'Mis Recetas'}
            </motion.h1>
            <motion.p
              className="max-w-lg text-lg text-[var(--au-text-muted)]"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.2 }}
            >
              {isPortuguese ? 'Receitas digitais e prescrições registradas' : 'Prescripciones registradas y recetas electrónicas'}
            </motion.p>
          </div>
        </section>

        {/* Content */}
        <section className="mx-auto max-w-7xl px-4 pb-32 pt-6 sm:px-6 lg:px-12">
          <div
            role="tablist"
            className="mb-6 grid grid-cols-3 gap-2 rounded-2xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] p-2 shadow-[var(--au-elevation-card,0_1px_3px_rgba(5,5,5,0.04))]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'prescriptions'}
              onClick={() => setActiveTab('prescriptions')}
              className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] ${
                activeTab === 'prescriptions'
                  ? 'bg-[var(--au-brand-primary,#0ea5e9)] text-[var(--au-brand-on-primary,#050505)] shadow-sm'
                  : 'text-[var(--au-text-secondary)] hover:bg-[var(--au-sky-subtle,#f0f9ff)] hover:text-[var(--au-text-primary)]'
              }`}
            >
              <Pill className={`size-3.5 shrink-0 ${activeTab === 'prescriptions' ? 'text-current' : 'text-[var(--au-icon-rx,#0ea5e9)]'}`} />
              <span>{isPortuguese ? 'Receitas digitais' : 'Recetas digitales'} ({tabCounters.prescriptions})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'certificates'}
              onClick={() => setActiveTab('certificates')}
              className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] ${
                activeTab === 'certificates'
                  ? 'bg-[var(--au-brand-primary,#0ea5e9)] text-[var(--au-brand-on-primary,#050505)] shadow-sm'
                  : 'text-[var(--au-text-secondary)] hover:bg-[var(--au-sky-subtle,#f0f9ff)] hover:text-[var(--au-text-primary)]'
              }`}
            >
              <FileCheck2 className={`size-3.5 shrink-0 ${activeTab === 'certificates' ? 'text-current' : 'text-[var(--au-icon-success,#00a846)]'}`} />
              <span>{isPortuguese ? 'Atestados' : 'Certificados / Atestados'} ({tabCounters.certificates})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'orders'}
              onClick={() => setActiveTab('orders')}
              className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] ${
                activeTab === 'orders'
                  ? 'bg-[var(--au-brand-primary,#0ea5e9)] text-[var(--au-brand-on-primary,#050505)] shadow-sm'
                  : 'text-[var(--au-text-secondary)] hover:bg-[var(--au-sky-subtle,#f0f9ff)] hover:text-[var(--au-text-primary)]'
              }`}
            >
              <FlaskConical className={`size-3.5 shrink-0 ${activeTab === 'orders' ? 'text-current' : 'text-[var(--au-icon-orders,#6d28d9)]'}`} />
              <span>{isPortuguese ? 'Exames e ordens' : 'Órdenes y estudios'} ({tabCounters.orders})</span>
            </button>
          </div>

          {loading && (
            <StateFeedback
              kind="loading"
              locale={activeLocale}
              title={isPortuguese ? 'Carregando receitas...' : 'Cargando recetas...'}
            />
          )}

          {error && !loading && (
            <StateFeedback
              kind="error"
              locale={activeLocale}
              description={error}
            />
          )}

          {!loading && !error && (
            <MotionStatePanel stateKey={activeTab} role="tabpanel">
              {activeTab === 'prescriptions' && (
                <>
                  {prescriptions.length === 0 ? (
                    <EmptyState
                      icon={Pill}
                      title={isPortuguese ? 'Nenhuma receita ativa' : 'Sin recetas activas'}
                      description={isPortuguese ? 'Quando seu médico prescrever um medicamento, ele aparecerá aqui com verificação digital.' : 'Cuando tu médico te prescriba un medicamento, aparecerá aquí con verificación digital.'}
                    >
                      <motion.a
                        href={PATIENT_CANONICAL_ROUTES.requestCare}
                        className="group inline-flex min-h-12 items-center gap-2 rounded-full bg-[var(--au-brand-primary,#0ea5e9)] px-7 py-3.5 text-sm font-semibold text-[var(--au-brand-on-primary,#050505)] shadow-sm transition-all hover:bg-[var(--au-brand-primary-pressed,#0284c7)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2"
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                      >
                        <CalendarPlus className="size-5" />
                        {isPortuguese ? 'Agendar consulta médica' : 'Solicitar consulta médica'}
                        <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
                      </motion.a>
                    </EmptyState>
                  ) : (
                    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                      {prescriptions.map((p, i) => (
                        <PrescriptionCard
                          key={p.id}
                          prescription={p}
                          onClick={() => setSelectedPrescription(p)}
                          index={i}
                          locale={activeLocale}
                          timeZone={localization.timeZone}
                        />
                      ))}
                    </div>
                  )}
                </>
              )}

              {activeTab === 'certificates' && (
                <div className="grid gap-4 md:grid-cols-2">
                  {certificates.length === 0 ? (
                    <div className="col-span-full">
                      <EmptyState
                        icon={FileCheck2}
                        title={isPortuguese ? 'Nenhum atestado foi emitido.' : 'Todavía no hay certificados ni atestados emitidos.'}
                        description={
                          isPortuguese
                            ? 'Quando seu médico emitir e assinar um atestado na consulta, ele aparecerá aqui com PDF e código de verificação.'
                            : 'Cuando tu médico emita y firme un certificado en tu consulta, aparecerá acá con PDF y código de verificación.'
                        }
                      />
                    </div>
                  ) : certificates.map((certificate) => {
                    const id = String(certificate.id ?? '')
                    const status = String(certificate.status ?? 'draft')
                    const certCountry = certificate.country_code === 'BR' || certificate.source === 'memed_br' ? 'BR' : 'AR'
                    const type =
                      certificate.source === 'memed_br' && typeof certificate.title === 'string' && certificate.title.trim()
                        ? certificate.title.trim()
                        : getCertificateTypeLabel(
                            String(certificate.certificate_type ?? 'otro'),
                            isPortuguese ? 'BR' : certCountry,
                          )
                    const doctorName = typeof certificate.doctor_name === 'string' && certificate.doctor_name.trim()
                      ? certificate.doctor_name.trim()
                      : null
                    const doctorLicense = typeof certificate.doctor_license === 'string' && certificate.doctor_license.trim()
                      ? certificate.doctor_license.trim()
                      : null
                    const restDays = Number(certificate.days_of_rest ?? 0)
                    const restHours = Number(certificate.rest_hours ?? 0)
                    const startDate = typeof certificate.start_date === 'string' ? certificate.start_date : null
                    const endDate = typeof certificate.end_date === 'string' ? certificate.end_date : null
                    const code = String(certificate.cuir ?? '')
                    const pdfUrl = certificate.source === 'memed_br' && typeof certificate.signed_pdf_url === 'string'
                      ? certificate.signed_pdf_url
                      : `/api/doctors/certificates/${encodeURIComponent(id)}/pdf`
                    const certBadgeVariant: NonNullable<BadgeAMProps['variant']> =
                      status === 'signed'
                        ? 'success'
                        : status === 'cancelled' || status === 'revoked' || status === 'expired'
                          ? 'danger'
                          : 'default'
                    return (
                      <CardAM key={id} variant="default" padding="md">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 items-start gap-3">
                            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-[var(--au-success-border)] bg-[var(--au-success-surface)]">
                              <FileCheck2 className="size-5 text-[var(--au-icon-success,#00a846)]" />
                            </div>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="font-semibold text-[var(--au-text-primary)]">{type}</h3>
                                <BadgeAM variant="info" size="sm">{certCountry}</BadgeAM>
                              </div>
                              <p className="mt-1 text-xs text-[var(--au-text-muted)]">
                                {formatDate(String(certificate.created_at ?? ''), activeLocale, localization.timeZone)}
                                {doctorName ? ` · Dr/a. ${doctorName}` : ''}
                                {doctorLicense ? ` (${doctorLicense})` : ''}
                              </p>
                            </div>
                          </div>
                          <BadgeAM variant={certBadgeVariant} dot>
                            {status === 'signed' ? (certificate.source === 'memed_br' ? (isPortuguese ? 'Assinatura informada' : 'Firma informada') : (isPortuguese ? 'Assinado' : 'Firmado')) : status === 'draft' ? (isPortuguese ? 'Rascunho' : 'Borrador') : status === 'cancelled' ? (isPortuguese ? 'Anulado' : 'Anulado') : status === 'superseded' ? (isPortuguese ? 'Substituído' : 'Sustituido') : status === 'revoked' ? (isPortuguese ? 'Revogado' : 'Revocado') : status === 'expired' ? (isPortuguese ? 'Expirado' : 'Vencido') : status}
                          </BadgeAM>
                        </div>
                        {(restDays > 0 || restHours > 0 || startDate) && (
                          <p className="mt-3 text-sm text-[var(--au-text-secondary)]">
                            {restDays > 0
                              ? formatPlural(
                                  activeLocale,
                                  restDays,
                                  isPortuguese
                                    ? { one: '{n} dia de afastamento', other: '{n} dias de afastamento' }
                                    : { one: '{n} día de reposo', other: '{n} días de reposo' },
                                )
                              : restHours > 0
                                ? formatPlural(
                                    activeLocale,
                                    restHours,
                                    isPortuguese
                                      ? { one: '{n} hora de dispensa', other: '{n} horas de dispensa' }
                                      : { one: '{n} hora de reposo', other: '{n} horas de reposo' },
                                  )
                                : ''}
                            {startDate
                              ? `${restDays > 0 || restHours > 0 ? ' · ' : ''}${formatDate(startDate, activeLocale, localization.timeZone)}${endDate ? ` → ${formatDate(endDate, activeLocale, localization.timeZone)}` : ''}`
                              : ''}
                          </p>
                        )}
                        {code && <p className="mt-3 text-xs text-[var(--au-text-muted)]">{isPortuguese ? 'Código de verificação' : 'Código de verificación'}: <span className="font-mono font-semibold text-[var(--au-text-primary)]">{code}</span></p>}
                        <div className="mt-4 flex gap-2">
                          {status === 'signed' && (
                            <a
                              href={pdfUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl bg-[var(--au-brand-primary,#0ea5e9)] px-3 text-xs font-semibold text-[var(--au-brand-on-primary,#050505)] shadow-sm transition hover:bg-[var(--au-brand-primary-pressed,#0284c7)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
                            >
                              {isPortuguese ? 'Abrir PDF assinado' : 'Abrir PDF firmado'}
                            </a>
                          )}
                          {code && (
                            <a
                              href={`/verify/${encodeURIComponent(code)}`}
                              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] px-3 text-xs font-semibold text-[var(--au-text-primary)] transition hover:border-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-sky-subtle,#f0f9ff)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
                            >
                              {isPortuguese ? 'Verificar' : 'Verificar'}
                            </a>
                          )}
                        </div>
                      </CardAM>
                    )
                  })}
                </div>
              )}

              {activeTab === 'orders' && (
                <div className="grid gap-4 md:grid-cols-2">
                  {orders.length === 0 ? (
                    <div className="col-span-full">
                      <EmptyState
                        icon={FlaskConical}
                        title={isPortuguese ? 'Nenhuma ordem ou exame registrado.' : 'Todavía no hay órdenes ni estudios registrados.'}
                      />
                    </div>
                  ) : orders.map((order) => {
                    const id = String(order.id ?? '')
                    const rawStatus = String(order.status ?? '').toLowerCase()
                    const isDiagnosticStudy = order.source === 'diagnostic_studies'
                    const sourceId = isDiagnosticStudy ? id.replace(/^diagnostic-/, '') : id
                    const statusLabel = rawStatus === 'signed' || /available|disponible/.test(rawStatus) ? (isPortuguese ? 'Disponível' : 'Disponible')
                      : /done|completed|performed|realizado/.test(rawStatus) ? (isPortuguese ? 'Realizado' : 'Realizado')
                      : /pending|pendiente/.test(rawStatus) ? (isPortuguese ? 'Pendente' : 'Pendiente')
                      : /cancelled|canceled|cancelado/.test(rawStatus) ? (isPortuguese ? 'Cancelado' : 'Cancelado')
                      : /expired|vencido/.test(rawStatus) ? (isPortuguese ? 'Expirado' : 'Vencido')
                      : (isPortuguese ? 'Solicitado' : 'Solicitado')
                    const orderBadgeVariant: NonNullable<BadgeAMProps['variant']> =
                      rawStatus === 'signed' || /available|disponible|done|completed|performed|realizado/.test(rawStatus)
                        ? 'success'
                        : /cancelled|canceled|cancelado|expired|vencido/.test(rawStatus)
                          ? 'danger'
                          : 'info'
                    const code = String(order.cuir ?? '')
                    const practices = Array.isArray(order.practices) ? (order.practices as unknown[]).map((item) => typeof item === 'string' ? item : String((item as Record<string, unknown>)?.name ?? '')).filter(Boolean).join(', ') : ''
                    return (
                      <CardAM key={id} variant="default" padding="md">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3">
                            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-[#ddd6fe] bg-[#f5f3ff]">
                              <FlaskConical className="size-5 text-[var(--au-icon-orders,#6d28d9)]" />
                            </div>
                            <div>
                              <h3 className="font-semibold text-[var(--au-text-primary)]">{String(order.study_type ?? (isPortuguese ? 'Estudo diagnóstico' : 'Estudio diagnóstico'))}</h3>
                              <p className="mt-1 text-xs text-[var(--au-text-muted)]">{formatDate(String(order.created_at ?? ''), activeLocale, localization.timeZone)}</p>
                            </div>
                          </div>
                          <BadgeAM variant={orderBadgeVariant} dot>{statusLabel}</BadgeAM>
                        </div>
                        {practices && <p className="mt-3 text-sm text-[var(--au-text-secondary)]">{practices}</p>}
                        {order.diagnosis && <p className="mt-2 text-xs text-[var(--au-text-muted)]">{String(order.diagnosis)}</p>}
                        {isDiagnosticStudy && order.result_summary && <p className="mt-2 text-sm leading-relaxed text-[var(--au-text-secondary)]">{String(order.result_summary)}</p>}
                        {code && <p className="mt-3 text-xs text-[var(--au-text-muted)]">CUIR: <span className="font-mono font-semibold text-[var(--au-text-primary)]">{code}</span></p>}
                        {rawStatus === 'signed' && (
                          <a
                            href={`/api/patients/medical-orders/${encodeURIComponent(id)}/pdf`}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[var(--au-brand-primary,#0ea5e9)] px-3 text-xs font-semibold text-[var(--au-brand-on-primary,#050505)] shadow-sm transition hover:bg-[var(--au-brand-primary-pressed,#0284c7)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
                          >
                            {isPortuguese ? 'Abrir PDF do pedido' : 'Abrir PDF de la orden'}
                          </a>
                        )}
                        {isDiagnosticStudy && rawStatus === 'available' && (
                          <a
                            href={`/api/patients/diagnostic-studies/${encodeURIComponent(sourceId)}/result`}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[var(--au-brand-primary,#0ea5e9)] px-3 text-xs font-semibold text-[var(--au-brand-on-primary,#050505)] shadow-sm transition hover:bg-[var(--au-brand-primary-pressed,#0284c7)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
                          >
                            {isPortuguese ? 'Abrir resultado do exame' : 'Abrir resultado del estudio'}
                          </a>
                        )}
                        {code && (
                          <a
                            href={`/verify/${encodeURIComponent(code)}`}
                            className="mt-2 inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] px-3 text-xs font-semibold text-[var(--au-text-primary)] transition hover:border-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-sky-subtle,#f0f9ff)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
                          >
                            {isPortuguese ? 'Verificar ordem' : 'Verificar orden'}
                          </a>
                        )}
                      </CardAM>
                    )
                  })}
                </div>
              )}
            </MotionStatePanel>
          )}
        </section>

        {selectedPrescription && (
          <PrescriptionModal
            prescription={toPrescriptionModalData(selectedPrescription)}
            onClose={() => setSelectedPrescription(null)}
            locale={activeLocale}
            timeZone={localization.timeZone}
          />
        )}
      </div>
    </MotionProvider>
  )
}
