'use client'

import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { Pill, AlertCircle, CalendarPlus, FileText, ExternalLink, ArrowRight } from 'lucide-react'
import { useMedicalHistory } from '@/hooks/patients/useMedicalHistory'
import { usePatientSession } from '@/hooks/patients/usePatientSession'
import { PrescriptionModal } from '@/components/patients/medical/PrescriptionModal'
import type { PatientPrescription } from '@/lib/patients/types/medical-history'
import { resolveClientLocale, type Locale } from '@/i18n/index'
import { formatLocalDate, formatPlural } from '@/i18n/formatters'
import { resolvePatientLocalization } from '@/i18n/patient-localization'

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

const STATUS_STYLE: Record<string, string> = {
  activa: 'bg-[#10B981] text-white', active: 'bg-[#10B981] text-white',
  sent: 'bg-[#10B981] text-white', dispensed_total: 'bg-[#10B981] text-white',
  dispensed_partial: 'bg-neutral-600 text-white', completed: 'bg-neutral-400 text-white',
  completada: 'bg-neutral-400 text-white', expired: 'bg-neutral-200 text-neutral-500',
  cancelled: 'bg-neutral-200 text-neutral-500', cancelada: 'bg-neutral-200 text-neutral-500',
  draft: 'bg-neutral-100 text-neutral-500', signed: 'bg-neutral-100 text-neutral-500',
  pausada: 'bg-neutral-200 text-neutral-600',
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
  const statusStyle = STATUS_STYLE[prescription.status] ?? 'bg-neutral-100 text-neutral-500'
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
      className="group rounded-2xl border border-slate-200 bg-white p-5 transition-all hover:border-sky-500 sm:p-6"
    >
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="min-w-0 flex-1">
          <h3 className="text-lg font-semibold text-neutral-900 truncate">
            {prescription.medication_name || (isPortuguese ? 'Receita médica' : 'Prescripción médica')}
          </h3>
          <p className="text-sm text-neutral-500 mt-0.5">{doctorName} · {dateStr}</p>
          <p className="mt-1 text-[11px] font-semibold text-sky-700">{prescription.source === 'memed_br' ? 'Receita Digital BR' : prescription.source === 'prescriptions_core' ? 'RCTA / Core AR' : (isPortuguese ? 'Histórico clínico' : 'Historial clínico')}</p>
          {prescription.access_code && <p className="mt-1 text-xs text-slate-600">{isPortuguese ? 'Código de acesso' : 'Código de acceso'}: <span className="font-mono font-semibold text-slate-900">{prescription.access_code}</span></p>}
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-bold shrink-0 ${statusStyle}`}>
          {statusLabel}
        </span>
      </div>

      {prescription.dosage && (
        <p className="text-neutral-700 mb-1">{prescription.dosage}</p>
      )}
      {prescription.frequency && (
        <p className="text-sm text-neutral-500 mb-4">
          {prescription.frequency}{prescription.duration ? ` · ${prescription.duration}` : ''}
        </p>
      )}

      {prescription.cuir && (
        <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
          CUIR: <span className="font-mono font-medium text-neutral-900">{prescription.cuir}</span>
        </div>
      )}

      <div className="flex gap-3">
        {downloadablePdfUrl && (
          <a
            href={downloadablePdfUrl}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full border border-slate-200 py-3 font-medium text-slate-700 transition-all hover:border-sky-500"
          >
            <ExternalLink className="size-4" /> {prescription.source === 'memed_br' ? (isPortuguese ? 'Abrir receita' : 'Abrir receta') : 'PDF'}
          </a>
        )}
        {prescription.source === 'memed_br' && downloadablePdfUrl && (
          <a
            href={`https://wa.me/?text=${encodeURIComponent([prescription.medication_name, 'AutaMedica', prescription.access_code ? `${isPortuguese ? 'Código de acesso' : 'Código de acceso'}: ${prescription.access_code}` : null, downloadablePdfUrl].filter(Boolean).join('\\n'))}`}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="flex min-h-11 items-center justify-center gap-2 rounded-full border border-slate-200 px-3 py-3 font-medium text-slate-700 transition-all hover:border-sky-500"
          >
            WhatsApp
          </a>
        )}
        <button
          type="button"
          onClick={onClick}
          className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full bg-sky-500 py-3 font-medium text-white transition-all hover:bg-sky-600"
        >
          <FileText className="size-4" /> {isPortuguese ? 'Ver detalhes' : 'Ver detalle'}
        </button>
      </div>
    </motion.div>
  )
}

export default function MedicalHistoryPage({ locale: propLocale }: { locale?: Locale } = {}) {
  const { patient } = usePatientSession()
  const { prescriptions, certificates, orders, loading, error } = useMedicalHistory(patient?.id)
  const [activeTab, setActiveTab] = useState<'prescriptions' | 'certificates' | 'orders'>('prescriptions')
  const [activeLocale, setActiveLocale] = useState<Locale>(propLocale ?? 'es')
  useEffect(() => {
    setActiveLocale(resolveClientLocale(propLocale))
  }, [propLocale])
  const isPortuguese = activeLocale === 'pt'
  const localization = resolvePatientLocalization({
    locale: activeLocale,
    careCountry: patient?.careCountry ?? null,
    patientTimeZone: patient?.timezone ?? null,
  })
  const [selectedPrescription, setSelectedPrescription] = useState<PatientPrescription | null>(null)

  const heroCountBadge =
    activeTab === 'prescriptions'
      ? formatPlural(
          activeLocale,
          prescriptions.length,
          isPortuguese
            ? { one: '{n} receita', other: '{n} receitas' }
            : { one: '{n} receta', other: '{n} recetas' },
        )
      : activeTab === 'certificates'
        ? formatPlural(
            activeLocale,
            certificates.length,
            isPortuguese
              ? { one: '{n} atestado', other: '{n} atestados' }
              : { one: '{n} certificado', other: '{n} certificados' },
          )
        : formatPlural(
            activeLocale,
            orders.length,
            isPortuguese
              ? { one: '{n} ordem', other: '{n} ordens' }
              : { one: '{n} orden', other: '{n} órdenes' },
          )

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Hero */}
      <section className="bg-[#0284C7] px-6 lg:px-12 pt-10 pb-16">
        <div className="max-w-7xl mx-auto">
          <motion.div
            className="inline-flex items-center gap-2 px-3 py-1.5 bg-white/10 text-white/80 rounded-full text-xs font-medium mb-6"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
          >
            <Pill className="size-3.5" />
            {heroCountBadge}
          </motion.div>

          <motion.h1
            className="text-4xl lg:text-5xl text-white mb-4 leading-tight"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
          >
            {isPortuguese ? 'Minhas receitas' : 'Mis Recetas'}
          </motion.h1>
          <motion.p
            className="text-lg text-white/60 max-w-lg"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.2 }}
          >
            {isPortuguese ? 'Receitas digitais e prescrições registradas' : 'Prescripciones registradas y recetas electrónicas'}
          </motion.p>
        </div>
      </section>

      {/* Content */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-12 -mt-8 pb-32">
        <div className="mb-5 grid grid-cols-3 gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm">
          <button type="button" onClick={() => setActiveTab('prescriptions')} className={`min-h-11 rounded-xl px-2 text-xs font-semibold transition ${activeTab === 'prescriptions' ? 'bg-sky-500 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>{isPortuguese ? 'Receitas digitais' : 'Recetas digitales'} ({prescriptions.length})</button>
          <button type="button" onClick={() => setActiveTab('certificates')} className={`min-h-11 rounded-xl px-2 text-xs font-semibold transition ${activeTab === 'certificates' ? 'bg-sky-500 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>{isPortuguese ? 'Atestados' : 'Certificados / Atestados'} ({certificates.length})</button>
          <button type="button" onClick={() => setActiveTab('orders')} className={`min-h-11 rounded-xl px-2 text-xs font-semibold transition ${activeTab === 'orders' ? 'bg-sky-500 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>{isPortuguese ? 'Exames e ordens' : 'Órdenes y estudios'} ({orders.length})</button>
        </div>
        {loading && (
          <div className="flex flex-col items-center justify-center py-24">
            <motion.div
              className="size-12 animate-spin rounded-full border-2 border-slate-200 border-t-sky-500"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
            />
            <p className="mt-4 text-neutral-500">{isPortuguese ? 'Carregando receitas...' : 'Cargando recetas...'}</p>
          </div>
        )}

        {error && !loading && (
          <motion.div
            className="rounded-2xl border border-red-200 bg-red-50 p-6 flex items-center gap-3"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
          >
            <AlertCircle className="size-5 text-red-500 shrink-0" />
            <p className="text-red-700">{error}</p>
          </motion.div>
        )}

        {!loading && !error && activeTab === 'prescriptions' && (
          <>
            {prescriptions.length === 0 ? (
              <motion.div
                className="text-center py-24"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
              >
                <div className="size-20 rounded-full bg-neutral-100 flex items-center justify-center mx-auto mb-8">
                  <Pill className="size-10 text-neutral-400" />
                </div>
                <h2 className="text-3xl text-neutral-900 mb-4">{isPortuguese ? 'Nenhuma receita ativa' : 'Sin recetas activas'}</h2>
                <p className="text-neutral-500 mb-10 max-w-md mx-auto">
                  {isPortuguese ? 'Quando seu médico prescrever um medicamento, ele aparecerá aqui com verificação digital.' : 'Cuando tu médico te prescriba un medicamento, aparecerá aquí con verificación digital.'}
                </p>
                <motion.a
                  href="/patients/appointments?type=telemedicine"
                  className="group inline-flex min-h-12 items-center gap-2 px-7 py-4 bg-sky-500 text-white rounded-full font-medium hover:bg-sky-600 transition-all"
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                >
                  <CalendarPlus className="size-5" />
                  {isPortuguese ? 'Agendar consulta médica' : 'Solicitar consulta médica'}
                  <ArrowRight className="size-4 group-hover:translate-x-1 transition-transform" />
                </motion.a>
              </motion.div>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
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
        {!loading && !error && activeTab === 'certificates' && (
          <div className="grid gap-4 md:grid-cols-2">
            {certificates.length === 0 ? <div className="col-span-full rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">{isPortuguese ? 'Nenhum atestado foi emitido.' : 'Todavía no hay certificados ni atestados emitidos.'}</div> : certificates.map((certificate) => {
              const id = String(certificate.id ?? '')
              const status = String(certificate.status ?? 'draft')
              const type = String(certificate.certificate_type ?? (isPortuguese ? 'outro' : 'otro')).replace(/_/g, ' ')
              const code = String(certificate.cuir ?? '')
              const pdfUrl = certificate.source === 'memed_br' && typeof certificate.signed_pdf_url === 'string'
                ? certificate.signed_pdf_url
                : `/api/doctors/certificates/${encodeURIComponent(id)}/pdf`
              return (
                <article key={id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div><h3 className="font-semibold capitalize text-slate-900">{type}</h3><p className="mt-1 text-xs text-slate-500">{formatDate(String(certificate.created_at ?? ''), activeLocale, localization.timeZone)}</p></div>
                    <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">{status === 'signed' ? (certificate.source === 'memed_br' ? (isPortuguese ? 'Assinatura informada' : 'Firma informada') : (isPortuguese ? 'Assinado' : 'Firmado')) : status === 'draft' ? (isPortuguese ? 'Rascunho' : 'Borrador') : status === 'cancelled' ? (isPortuguese ? 'Anulado' : 'Anulado') : status === 'superseded' ? (isPortuguese ? 'Substituído' : 'Sustituido') : status === 'revoked' ? (isPortuguese ? 'Revogado' : 'Revocado') : status === 'expired' ? (isPortuguese ? 'Expirado' : 'Vencido') : status}</span>
                  </div>
                  {certificate.days_of_rest ? (
                    <p className="mt-3 text-sm text-slate-700">
                      {formatPlural(
                        activeLocale,
                        Number(certificate.days_of_rest),
                        isPortuguese
                          ? { one: '{n} dia de afastamento', other: '{n} dias de afastamento' }
                          : { one: '{n} día de reposo', other: '{n} días de reposo' },
                      )}
                    </p>
                  ) : null}
                  {code && <p className="mt-3 text-xs text-slate-500">{isPortuguese ? 'Código de verificação' : 'Código de verificación'}: <span className="font-mono font-semibold text-slate-800">{code}</span></p>}
                  <div className="mt-4 flex gap-2">
                    {status === 'signed' && <a href={pdfUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-10 flex-1 items-center justify-center rounded-xl bg-sky-500 px-3 text-xs font-semibold text-white hover:bg-sky-600">{isPortuguese ? 'Abrir PDF assinado' : 'Abrir PDF firmado'}</a>}
                    {code && <a href={`/verify/${encodeURIComponent(code)}`} className="inline-flex min-h-10 items-center justify-center rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700">{isPortuguese ? 'Verificar' : 'Verificar'}</a>}
                  </div>
                </article>
              )
            })}
          </div>
        )}
        {!loading && !error && activeTab === 'orders' && (
          <div className="grid gap-4 md:grid-cols-2">
            {orders.length === 0 ? <div className="col-span-full rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">{isPortuguese ? 'Nenhuma ordem ou exame registrado.' : 'Todavía no hay órdenes ni estudios registrados.'}</div> : orders.map((order) => {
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
              const code = String(order.cuir ?? '')
              const practices = Array.isArray(order.practices) ? (order.practices as unknown[]).map((item) => typeof item === 'string' ? item : String((item as Record<string, unknown>)?.name ?? '')).filter(Boolean).join(', ') : ''
              return (
                <article key={id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-start justify-between gap-3"><div><h3 className="font-semibold text-slate-900">{String(order.study_type ?? (isPortuguese ? 'Estudo diagnóstico' : 'Estudio diagnóstico'))}</h3><p className="mt-1 text-xs text-slate-500">{formatDate(String(order.created_at ?? ''), activeLocale, localization.timeZone)}</p></div><span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">{statusLabel}</span></div>
                  {practices && <p className="mt-3 text-sm text-slate-700">{practices}</p>}
                  {order.diagnosis && <p className="mt-2 text-xs text-slate-500">{String(order.diagnosis)}</p>}
                  {isDiagnosticStudy && order.result_summary && <p className="mt-2 text-sm leading-relaxed text-slate-700">{String(order.result_summary)}</p>}
                  {code && <p className="mt-3 text-xs text-slate-500">CUIR: <span className="font-mono font-semibold text-slate-800">{code}</span></p>}
                  {rawStatus === 'signed' && <a href={`/api/patients/medical-orders/${encodeURIComponent(id)}/pdf`} target="_blank" rel="noreferrer" className="mt-4 inline-flex min-h-10 w-full items-center justify-center rounded-xl bg-sky-500 px-3 text-xs font-semibold text-white hover:bg-sky-600">{isPortuguese ? 'Abrir PDF do pedido' : 'Abrir PDF de la orden'}</a>}
                  {isDiagnosticStudy && rawStatus === 'available' && <a href={`/api/patients/diagnostic-studies/${encodeURIComponent(sourceId)}/result`} target="_blank" rel="noreferrer" className="mt-4 inline-flex min-h-10 w-full items-center justify-center rounded-xl bg-sky-500 px-3 text-xs font-semibold text-white hover:bg-sky-600">{isPortuguese ? 'Abrir resultado do exame' : 'Abrir resultado del estudio'}</a>}
                  {code && <a href={`/verify/${encodeURIComponent(code)}`} className="mt-2 inline-flex min-h-10 w-full items-center justify-center rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700">{isPortuguese ? 'Verificar ordem' : 'Verificar orden'}</a>}
                </article>
              )
            })}
          </div>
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
  )
}
