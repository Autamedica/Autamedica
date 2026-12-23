'use client'

import { patientErrorMessage } from '@/i18n/patient-errors'
import { useCallback, useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { FileText, FileCheck2, ShieldCheck, Download, Loader2, Sparkles, ArrowRight } from 'lucide-react'
import {
  BadgeAM,
  CardAM,
  EmptyState,
  MotionProvider,
  MotionStatePanel,
  StateFeedback,
} from '@/components/ui'
import { fetchApi } from '@/lib/api-client'
import { usePatientReports } from '@/hooks/patients/usePatientReports'
import { usePatientSession } from '@/hooks/patients/usePatientSession'
import { formatPatientDocumentDate } from '@/lib/patients/format-patient-document-date'
import { computeDocumentsCounters } from '@/lib/patients/services/patient-counters'
import { resolveClientLocale, type Locale } from '@/i18n/index'
import { formatPlural } from '@/i18n/formatters'
import { getClientBrowserTimeZone, resolvePatientLocalization } from '@/i18n/patient-localization'
import { PATIENT_CANONICAL_ROUTES } from '@/lib/patients/navigation'
import { getCertificateTypeLabel } from '@/lib/doctors/services/certificate-catalog'

type Certificate = Record<string, unknown>
type ArchivedDocument = { reference: string; status: 'registered' | 'revoked'; documentDate: string; registeredAt: string; pdfSha256: string; signatureType: 'scanned_signature'; issuer: { name: string | null; profession: string | null; license: string | null; jurisdiction: string | null } }

function formatDate(value: string | null, locale: string, timeZone?: string): string {
  return formatPatientDocumentDate(value, locale, timeZone)
}

export default function MedicalReportsPage({ locale: propLocale }: { locale?: Locale } = {}) {
  const { reports, loading, error, downloadPdf, downloading } = usePatientReports(propLocale)
  const { patient } = usePatientSession()
  const [certificates, setCertificates] = useState<Certificate[]>([])
  const [certificatesLoading, setCertificatesLoading] = useState(true)
  const [certificatesError, setCertificatesError] = useState<string | null>(null)
  const [archivedDocuments, setArchivedDocuments] = useState<ArchivedDocument[]>([])
  const [archivesLoading, setArchivesLoading] = useState(true)
  const [archivesError, setArchivesError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<'reports' | 'certificates' | 'archives'>('reports')
  const [activeLocale, setActiveLocale] = useState<Locale>(propLocale ?? 'es')
  const [browserTimeZone, setBrowserTimeZone] = useState<string | null>(null)
  useEffect(() => {
    setActiveLocale(resolveClientLocale(propLocale))
    setBrowserTimeZone(getClientBrowserTimeZone())
  }, [propLocale])
  useEffect(() => {
    const tab = new URLSearchParams(window.location.search).get('tab')
    if (tab === 'certificates' || tab === 'archives' || tab === 'reports') {
      setActiveTab(tab)
    }
  }, [])
  const isPortuguese = activeLocale === 'pt'
  const locale = isPortuguese ? 'pt-BR' : 'es-AR'
  const localization = resolvePatientLocalization({
    locale: activeLocale,
    careCountry: patient?.careCountry ?? null,
    patientTimeZone: patient?.timezone ?? null,
    browserTimeZone,
  })
  const documentCounters = computeDocumentsCounters({
    reportsCount: reports.length,
    certificatesCount: certificates.length,
    archivedCount: archivedDocuments.length,
  })

  const loadDocuments = useCallback(async () => {
    setCertificatesLoading(true)
    setArchivesLoading(true)
    setCertificatesError(null)
    setArchivesError(null)
    const [historyResult, archiveResult] = await Promise.allSettled([
      fetchApi<{ certificates?: Certificate[] }>('/api/patients/medical-history'),
      fetchApi<ArchivedDocument[] | { data?: ArchivedDocument[] }>('/api/patients/archived-documents'),
    ])
    if (historyResult.status === 'fulfilled') {
      setCertificates(historyResult.value.certificates ?? [])
    } else {
      setCertificates([])
      setCertificatesError(patientErrorMessage(historyResult.reason, activeLocale,
        isPortuguese ? 'Não foi possível carregar os atestados médicos.' : 'No pudimos cargar tus certificados médicos.',
      ))
    }
    if (archiveResult.status === 'fulfilled') {
      const value = archiveResult.value
      setArchivedDocuments(Array.isArray(value) ? value : value.data ?? [])
    } else {
      setArchivedDocuments([])
      setArchivesError(patientErrorMessage(archiveResult.reason, activeLocale,
        isPortuguese ? 'Não foi possível carregar os documentos arquivados.' : 'No pudimos cargar los documentos archivados.',
      ))
    }
    setCertificatesLoading(false)
    setArchivesLoading(false)
  }, [isPortuguese, activeLocale])

  useEffect(() => {
    void loadDocuments()
  }, [loadDocuments])

  if (loading && activeTab === 'reports') {
    return (
      <MotionProvider>
        <div className="flex min-h-screen items-center justify-center bg-[var(--au-surface)] px-4">
          <div className="w-full max-w-md">
            <StateFeedback
              kind="loading"
              locale={activeLocale}
              title={isPortuguese ? 'Carregando relatórios...' : 'Cargando informes...'}
            />
          </div>
        </div>
      </MotionProvider>
    )
  }

  return (
    <MotionProvider>
      <div className="min-h-screen bg-[var(--au-surface)]">
        <section className="border-b border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] px-4 pb-12 pt-10 sm:px-6 lg:px-12">
          <div className="mx-auto max-w-7xl">
            <BadgeAM variant="info" className="mb-5">
              <FileText className="size-3.5 text-[var(--au-icon-orders,#6d28d9)]" />
              {formatPlural(
                activeLocale,
                documentCounters.total,
                isPortuguese
                  ? { zero: 'Nenhum documento', one: '{n} documento', other: '{n} documentos' }
                  : { zero: 'Sin documentos', one: '{n} documento', other: '{n} documentos' },
              )}
            </BadgeAM>
            <h1 className="mb-3 text-3xl font-semibold leading-tight tracking-tight text-[var(--au-text-primary)] sm:text-4xl lg:text-5xl">
              {isPortuguese ? 'Documentos médicos' : 'Documentos médicos'}
            </h1>
            <p className="max-w-lg text-sm leading-6 text-[var(--au-text-muted)] sm:text-base">
              {isPortuguese ? 'Acesse relatórios, certificados e atestados emitidos nas suas consultas.' : 'Accedé a informes, certificados y atestados emitidos durante tus consultas.'}
            </p>
          </div>
        </section>

        <section className="mx-auto max-w-4xl px-4 pb-32 pt-6 sm:px-6 lg:px-12">
          <div
            role="tablist"
            className="mb-6 grid grid-cols-2 gap-2 rounded-2xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] p-2 shadow-[var(--au-elevation-card,0_1px_3px_rgba(5,5,5,0.04))]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'reports'}
              onClick={() => setActiveTab('reports')}
              className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] ${
                activeTab === 'reports'
                  ? 'bg-[var(--au-brand-primary,#0ea5e9)] text-[var(--au-brand-on-primary,#050505)] shadow-sm'
                  : 'text-[var(--au-text-secondary)] hover:bg-[var(--au-sky-subtle,#f0f9ff)] hover:text-[var(--au-text-primary)]'
              }`}
            >
              <FileText
                className={`size-3.5 shrink-0 ${
                  activeTab === 'reports' ? 'text-current' : 'text-[var(--au-icon-orders,#6d28d9)]'
                }`}
              />
              <span>{isPortuguese ? 'Relatórios de consulta' : 'Informes de consulta'} ({reports.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'certificates'}
              onClick={() => setActiveTab('certificates')}
              className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] ${
                activeTab === 'certificates'
                  ? 'bg-[var(--au-brand-primary,#0ea5e9)] text-[var(--au-brand-on-primary,#050505)] shadow-sm'
                  : 'text-[var(--au-text-secondary)] hover:bg-[var(--au-sky-subtle,#f0f9ff)] hover:text-[var(--au-text-primary)]'
              }`}
            >
              <FileCheck2
                className={`size-3.5 shrink-0 ${
                  activeTab === 'certificates' ? 'text-current' : 'text-[var(--au-icon-success,#00a846)]'
                }`}
              />
              <span>{isPortuguese ? 'Atestados e certificados' : 'Certificados / Atestados'} ({certificates.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'archives'}
              onClick={() => setActiveTab('archives')}
              className={`col-span-2 inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] ${
                activeTab === 'archives'
                  ? 'bg-[var(--au-brand-primary,#0ea5e9)] text-[var(--au-brand-on-primary,#050505)] shadow-sm'
                  : 'text-[var(--au-text-secondary)] hover:bg-[var(--au-sky-subtle,#f0f9ff)] hover:text-[var(--au-text-primary)]'
              }`}
            >
              <ShieldCheck
                className={`size-3.5 shrink-0 ${
                  activeTab === 'archives' ? 'text-current' : 'text-[var(--au-icon-rx,#0ea5e9)]'
                }`}
              />
              <span>{isPortuguese ? 'Documentos arquivados' : 'Documentos archivados'} ({archivedDocuments.length})</span>
            </button>
          </div>

          <MotionStatePanel stateKey={activeTab} role="tabpanel">
            {activeTab === 'reports' && error && (
              <div className="mb-6">
                <StateFeedback kind="error" locale={activeLocale} description={error} />
              </div>
            )}

            {activeTab === 'reports' && reports.length === 0 && !error && (
              <EmptyState
                icon={FileText}
                title={isPortuguese ? 'Ainda não há relatórios' : 'Todavía no hay informes'}
                description={isPortuguese ? 'Após sua primeira consulta, o relatório médico aparecerá aqui para download em PDF.' : 'Después de tu primera consulta, el informe médico aparecerá acá para descargarlo como PDF.'}
              >
                <motion.a
                  href={PATIENT_CANONICAL_ROUTES.requestCare}
                  className="group inline-flex min-h-12 items-center gap-2 rounded-full bg-[var(--au-brand-primary,#0ea5e9)] px-6 py-3 text-sm font-semibold text-[var(--au-brand-on-primary,#050505)] shadow-sm transition hover:bg-[var(--au-brand-primary-pressed,#0284c7)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2"
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                >
                  {isPortuguese ? 'Agendar consulta' : 'Agendar consulta'}
                  <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
                </motion.a>
              </EmptyState>
            )}

            {activeTab === 'reports' && reports.length > 0 && (
              <div className="space-y-3">
                {reports.map((report, index) => (
                  <motion.div
                    key={report.id}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: index * 0.04 }}
                  >
                    <CardAM
                      variant="default"
                      padding="md"
                      interactive
                      className="flex items-center justify-between gap-4"
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-[#ddd6fe] bg-[#f5f3ff]">
                          <FileText className="size-5 text-[var(--au-icon-orders,#6d28d9)]" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="truncate text-sm font-semibold text-[var(--au-text-primary)]">{report.title}</h3>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--au-text-muted)]">
                            <span>{formatDate(report.dateRecorded, locale, localization.timeZone)}</span>
                            {report.doctorName && <span>· Dr/a. {report.doctorName}</span>}
                            {report.aiGenerated && (
                              <BadgeAM variant="info" size="sm">
                                <Sparkles className="size-3" /> IA
                              </BadgeAM>
                            )}
                          </div>
                        </div>
                      </div>
                      <motion.button
                        type="button"
                        onClick={() => void downloadPdf(report.id)}
                        disabled={downloading === report.id}
                        className="flex size-11 shrink-0 items-center justify-center rounded-full border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] text-[var(--au-text-primary)] transition hover:border-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-sky-subtle,#f0f9ff)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] disabled:opacity-50"
                        whileHover={{ scale: 1.06 }}
                        whileTap={{ scale: 0.95 }}
                        title={isPortuguese ? 'Baixar PDF' : 'Descargar PDF'}
                        aria-label={isPortuguese ? 'Baixar PDF' : 'Descargar PDF'}
                      >
                        {downloading === report.id ? <Loader2 className="size-4 animate-spin text-[var(--au-icon-rx,#0ea5e9)]" /> : <Download className="size-4 text-[var(--au-icon-rx,#0ea5e9)]" />}
                      </motion.button>
                    </CardAM>
                  </motion.div>
                ))}
              </div>
            )}

            {activeTab === 'certificates' && (
              <div className="space-y-3">
                {certificatesLoading ? (
                  <StateFeedback
                    kind="loading"
                    locale={activeLocale}
                    compact
                    title={isPortuguese ? 'Carregando atestados...' : 'Cargando certificados...'}
                  />
                ) : certificatesError ? (
                  <StateFeedback
                    kind="error"
                    locale={activeLocale}
                    description={certificatesError}
                    action={{
                      label: isPortuguese ? 'Tentar novamente' : 'Reintentar',
                      onClick: () => void loadDocuments(),
                    }}
                  />
                ) : certificates.length === 0 ? (
                  <EmptyState
                    icon={FileCheck2}
                    title={isPortuguese ? 'Nenhum atestado foi emitido.' : 'Todavía no hay certificados ni atestados emitidos.'}
                    description={
                      isPortuguese
                        ? 'Quando seu médico emitir e assinar um atestado na consulta, ele aparecerá aqui com PDF e código de verificação.'
                        : 'Cuando tu médico emita y firme un certificado en tu consulta, aparecerá acá con PDF y código de verificación.'
                    }
                  />
                ) : certificates.map((certificate) => {
                  const id = String(certificate.id ?? '')
                  const status = String(certificate.status ?? 'draft')
                  const code = String(certificate.cuir ?? '')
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
                  const pdfUrl = certificate.source === 'memed_br' && typeof certificate.signed_pdf_url === 'string'
                    ? certificate.signed_pdf_url
                    : '/api/doctors/certificates/' + encodeURIComponent(id) + '/pdf'
                  const statusLabel = status === 'signed'
                    ? (certificate.source === 'memed_br'
                        ? (isPortuguese ? 'Assinatura informada' : 'Firma informada')
                        : (isPortuguese ? 'Assinado' : 'Emitido / Firmado'))
                    : status === 'cancelled'
                      ? (isPortuguese ? 'Anulado' : 'Anulado')
                      : status === 'superseded'
                        ? (isPortuguese ? 'Substituído' : 'Sustituido')
                        : status
                  const badgeVariant = status === 'signed' ? 'success' : status === 'cancelled' ? 'danger' : 'default'
                  return (
                    <CardAM key={id} variant="default" padding="md" className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex min-w-0 items-start gap-3">
                        <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-[var(--au-success-border)] bg-[var(--au-success-surface)]">
                          <FileCheck2 className="size-5 text-[var(--au-icon-success,#00a846)]" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-semibold text-[var(--au-text-primary)]">{type}</h3>
                            <BadgeAM variant="info" size="sm">{certCountry}</BadgeAM>
                            <BadgeAM variant={badgeVariant} size="sm" dot>{statusLabel}</BadgeAM>
                          </div>
                          <p className="mt-1 text-sm text-[var(--au-text-muted)]">
                            {formatDate(String(certificate.created_at ?? ''), locale, localization.timeZone)}
                            {doctorName ? ` · Dr/a. ${doctorName}` : ''}
                            {doctorLicense ? ` (${doctorLicense})` : ''}
                          </p>
                          {(restDays > 0 || restHours > 0 || startDate) && (
                            <p className="mt-1 text-xs text-[var(--au-text-secondary)]">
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
                                ? `${restDays > 0 || restHours > 0 ? ' · ' : ''}${formatDate(startDate, locale, localization.timeZone)}${endDate ? ` → ${formatDate(endDate, locale, localization.timeZone)}` : ''}`
                                : ''}
                            </p>
                          )}
                          {code && <p className="mt-1 text-xs text-[var(--au-text-muted)]">{isPortuguese ? 'Código de verificação' : 'Código de verificación'}: <span className="font-mono font-semibold text-[var(--au-text-primary)]">{code}</span></p>}
                        </div>
                      </div>
                      <div className="flex gap-2">
                        {status === 'signed' && (
                          <a
                            href={pdfUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl bg-[var(--au-brand-primary,#0ea5e9)] px-4 text-xs font-semibold text-[var(--au-brand-on-primary,#050505)] shadow-sm transition hover:bg-[var(--au-brand-primary-pressed,#0284c7)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
                          >
                            {isPortuguese ? 'Abrir PDF' : 'Abrir PDF'}
                          </a>
                        )}
                        {code && (
                          <a
                            href={'/verify/' + encodeURIComponent(code)}
                            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] px-4 text-xs font-semibold text-[var(--au-text-primary)] transition hover:border-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-sky-subtle,#f0f9ff)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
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

            {activeTab === 'archives' && (
              <div className="space-y-3">
                {archivesLoading ? (
                  <StateFeedback
                    kind="loading"
                    locale={activeLocale}
                    compact
                    title={isPortuguese ? 'Carregando documentos...' : 'Cargando documentos...'}
                  />
                ) : archivesError ? (
                  <StateFeedback
                    kind="error"
                    locale={activeLocale}
                    description={archivesError}
                    action={{
                      label: isPortuguese ? 'Tentar novamente' : 'Reintentar',
                      onClick: () => void loadDocuments(),
                    }}
                  />
                ) : archivedDocuments.length === 0 ? (
                  <EmptyState
                    icon={ShieldCheck}
                    title={isPortuguese ? 'Nenhum documento arquivado foi vinculado à sua conta.' : 'Todavía no hay documentos archivados vinculados a tu cuenta.'}
                  />
                ) : archivedDocuments.map((document) => (
                  <CardAM key={document.reference} variant="default" padding="md">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                      <div className="flex min-w-0 items-start gap-3">
                        <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-[var(--au-success-border)] bg-[var(--au-success-surface)]">
                          <ShieldCheck className="size-5 text-[var(--au-icon-success,#00a846)]" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-semibold text-[var(--au-text-primary)]">{isPortuguese ? 'Atestado médico arquivado' : 'Atestado médico archivado'}</h3>
                            <BadgeAM variant={document.status === 'registered' ? 'success' : 'danger'} size="sm" dot>
                              {document.status === 'registered' ? (isPortuguese ? 'Registro ativo' : 'Registro vigente') : (isPortuguese ? 'Registro revogado' : 'Registro revocado')}
                            </BadgeAM>
                          </div>
                          <p className="mt-1 text-sm text-[var(--au-text-muted)]">{formatDate(document.documentDate, locale, localization.timeZone)}</p>
                          {document.issuer.name && <p className="mt-1 text-sm text-[var(--au-text-secondary)]">Emitido por: {document.issuer.name}</p>}
                          <p className="mt-2 text-xs text-[var(--au-text-muted)]">{isPortuguese ? 'Referência' : 'Referencia'}: <span className="font-mono font-semibold text-[var(--au-text-primary)]">{document.reference}</span></p>
                        </div>
                      </div>
                      <a
                        href={'/verify/documentos/' + encodeURIComponent(document.reference)}
                        className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-[var(--au-brand-primary,#0ea5e9)] px-4 text-sm font-semibold text-[var(--au-brand-on-primary,#050505)] shadow-sm transition hover:bg-[var(--au-brand-primary-pressed,#0284c7)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
                      >
                        {isPortuguese ? 'Verificar documento' : 'Verificar documento'}
                        <ArrowRight className="size-4" />
                      </a>
                    </div>
                    <details className="mt-4 border-t border-[var(--au-border)] pt-3">
                      <summary className="cursor-pointer text-xs font-semibold text-[var(--au-text-secondary)]">{isPortuguese ? 'Detalhes de integridade' : 'Detalles de integridad'}</summary>
                      <p className="mt-2 break-all font-mono text-[11px] leading-5 text-[var(--au-text-muted)]">SHA-256: {document.pdfSha256}</p>
                      <p className="mt-2 text-xs text-[var(--au-text-muted)]">{isPortuguese ? 'Confira o PDF original pelo hash SHA-256.' : 'Comprobá el PDF original mediante su hash SHA-256.'}</p>
                    </details>
                  </CardAM>
                ))}
              </div>
            )}
          </MotionStatePanel>
        </section>
      </div>
    </MotionProvider>
  )
}
