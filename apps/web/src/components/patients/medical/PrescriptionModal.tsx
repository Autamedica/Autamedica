'use client'

import { useEffect, useState } from 'react'
import { X, Pill, Calendar, User, Clock, AlertCircle, CheckCircle2, ExternalLink } from 'lucide-react'
import { BadgeAM, CardAM, StateFeedback, type BadgeAMProps } from '@/components/ui'
import { logger } from '@autamedica/shared'
import { fetchApi } from '@/lib/api-client'
import { resolveClientLocale, type Locale } from '@/i18n/index'
import { formatLocalDate, formatPlural } from '@/i18n/formatters'

interface Medication {
  name: string
  dosage: string
  frequency: string
  duration: string
  instructions: string
}

interface PrescriptionData {
  id: string
  medication: string
  dosage: string
  frequency: string
  duration: string
  instructions: string
  diagnosis: string | null
  notes: string | null
  doctorName: string | null
  date: string
  cuir?: string | null
  vendorName?: string | null
  vendorId?: string | null
  signedPdfUrl?: string | null
  hasDigitalArtifact?: boolean
  artifactWarning?: string | null
  requiresStrictValidation?: boolean
  source?: 'legacy' | 'prescriptions_core' | 'memed_br'
  medications?: Medication[]
}

interface PrescriptionModalProps {
  prescription: PrescriptionData
  onClose: () => void
  locale?: Locale
  timeZone?: string
}

interface DispensationOrderData {
  id: string
  status: string
  pharmacy_name: string | null
  dispense_window_start: string | null
  dispense_window_end: string | null
  updated_at: string
}

interface DispensationEventData {
  id: string
  dispense_status: string | null
  dispensed_medication: string | null
  dispensed_formulation: string | null
  dispensed_quantity: number | null
  substitution_type: string | null
  pharmacy_notes: string | null
  dispensed_at: string | null
}

interface PatientDispensationResponse {
  prescription_status: string
  dispensation: DispensationOrderData | null
  events: DispensationEventData[]
}

const DISPENSATION_STATUS_LABEL: Record<string, string> = {
  pending: 'Pendiente de asignación',
  assigned: 'Asignada a farmacia',
  under_review: 'En revisión farmacéutica',
  clarification_requested: 'Farmacia pidió aclaración',
  clarification_provided: 'Aclaración enviada',
  approved_for_dispensation: 'Lista para dispensar',
  dispensed: 'Dispensada',
  partially_dispensed: 'Dispensación parcial',
  blocked: 'Bloqueada',
  cancelled: 'Cancelada',
  expired: 'Vencida',
}

const DISPENSATION_STATUS_VARIANT: Record<string, NonNullable<BadgeAMProps['variant']>> = {
  pending: 'default',
  assigned: 'primary',
  under_review: 'info',
  clarification_requested: 'info',
  clarification_provided: 'primary',
  approved_for_dispensation: 'success',
  dispensed: 'success',
  partially_dispensed: 'primary',
  blocked: 'danger',
  cancelled: 'danger',
  expired: 'default',
}

function getVerifyUrl(cuir?: string | null): string | null {
  if (!cuir) return null
  return `/verify/${encodeURIComponent(cuir)}`
}

function getDownloadablePdfUrl(
  signedPdfUrl?: string | null,
  verifyUrl?: string | null,
): string | null {
  if (!signedPdfUrl) return null
  if (verifyUrl && signedPdfUrl === verifyUrl) return null
  if (signedPdfUrl.includes('/verify/')) return null
  return signedPdfUrl
}

function formatShortDate(
  value: string | null | undefined,
  locale: Locale,
  timeZone?: string,
): string | null {
  if (!value) return null
  const formatted = formatLocalDate(
    locale,
    value,
    { day: 'numeric', month: 'short', year: 'numeric' },
    timeZone,
  )
  return formatted || null
}

export function PrescriptionModal({
  prescription,
  onClose,
  locale: propLocale,
  timeZone,
}: PrescriptionModalProps) {
  const effectiveLocale = resolveClientLocale(propLocale)
  const isPt = effectiveLocale === 'pt'
  const [dispensationData, setDispensationData] = useState<PatientDispensationResponse | null>(null)
  const [dispensationLoading, setDispensationLoading] = useState(true)
  const [dispensationError, setDispensationError] = useState<string | null>(null)
  const meds: Medication[] = prescription.medications ?? [{
    name: prescription.medication,
    dosage: prescription.dosage,
    frequency: prescription.frequency,
    duration: prescription.duration,
    instructions: prescription.instructions,
  }]
  const doctorName = prescription.doctorName ?? 'Profesional tratante'
  const hasDigitalArtifact = Boolean(prescription.hasDigitalArtifact)
  const verifyUrl = getVerifyUrl(prescription.cuir)
  const downloadablePdfUrl = getDownloadablePdfUrl(prescription.signedPdfUrl, verifyUrl)
  const artifactMessage = prescription.artifactWarning
    ?? (
      prescription.requiresStrictValidation
        ? 'Esta medicacion requiere validacion reforzada y todavia no vemos un soporte electronico verificable desde esta pantalla.'
        : 'Este registro no incluye todavia un PDF firmado ni un codigo verificable para presentacion en farmacia.'
    )

  useEffect(() => {
    const controller = new AbortController()
    let cancelled = false

    const loadDispensation = async () => {
      setDispensationLoading(true)
      setDispensationError(null)

      try {
        const data = await fetchApi<PatientDispensationResponse>(
          `/api/patients/prescriptions/${prescription.id}/dispensation`,
          { signal: controller.signal },
        )

        if (!cancelled) {
          setDispensationData(data)
        }
      } catch (error) {
        if (controller.signal.aborted || cancelled) return
        logger.error('[PrescriptionModal] Failed to load dispensation status', error)
        setDispensationError('No pudimos cargar el seguimiento de farmacia.')
      } finally {
        if (!cancelled) {
          setDispensationLoading(false)
        }
      }
    }

    void loadDispensation()

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [prescription.id])

  const dispensation = dispensationData?.dispensation ?? null
  const latestEvents = dispensationData?.events?.slice(0, 3) ?? []
  const dispensationStatusLabel = dispensation
    ? DISPENSATION_STATUS_LABEL[dispensation.status] ?? dispensation.status
    : null
  const dispensationStatusVariant = dispensation
    ? DISPENSATION_STATUS_VARIANT[dispensation.status] ?? 'default'
    : 'default'
  const windowStart = formatShortDate(dispensation?.dispense_window_start, effectiveLocale, timeZone)
  const windowEnd = formatShortDate(dispensation?.dispense_window_end, effectiveLocale, timeZone)

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div className="fixed inset-0 bg-black/45 backdrop-blur-[2px]" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        className="relative max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] p-6 shadow-2xl sm:rounded-3xl"
      >
        <div className="mb-5 flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)]">
              <Pill className="h-5 w-5 text-[var(--au-icon-rx,#0ea5e9)]" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[var(--au-text-primary)]">
                Receta médica
              </h2>
              <p className="text-xs text-[var(--au-text-muted)]">
                Prescripción #{prescription.id.slice(0, 8)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isPt ? 'Fechar receita' : 'Cerrar receta'}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--au-border)] bg-[var(--au-bg)] text-[var(--au-text-secondary)] transition hover:border-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-sky-subtle,#f0f9ff)] hover:text-[var(--au-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-5 flex flex-wrap gap-4 text-xs text-[var(--au-text-muted)]">
          <span className="flex items-center gap-1.5">
            <User className="h-3.5 w-3.5 text-[var(--au-icon-rx,#0ea5e9)]" />
            {doctorName}
          </span>
          <span className="flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 text-[var(--au-icon-orders,#6d28d9)]" />
            {formatShortDate(prescription.date, effectiveLocale, timeZone) ?? ''}
          </span>
        </div>

        {/* ── ALTA PRIORIDAD: Información Clínica ── */}
        <div className="mb-6 space-y-4">
          <h3 className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--au-text-secondary)]">
            <span className="h-2 w-2 rounded-full bg-[var(--au-brand-primary,#0ea5e9)]" aria-hidden="true" />
            Medicación Activa
          </h3>
          {meds.map((med, i) => (
            <CardAM key={i} variant="default" padding="md">
              <div className="mb-3 flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--au-success-border)] bg-[var(--au-success-surface)] text-[var(--au-icon-success,#00a846)]">
                  <Pill className="h-5 w-5" />
                </div>
                <div>
                  <span className="block text-lg font-bold text-[var(--au-text-primary)]">
                    {med.name}
                  </span>
                  <span className="mt-0.5 block text-sm font-medium text-[var(--au-text-secondary)]">
                    {med.dosage}
                  </span>
                </div>
              </div>

              <div className="mb-3 grid grid-cols-2 gap-3 rounded-xl border border-[var(--au-border)] bg-[var(--au-surface)] p-3">
                {med.frequency && (
                  <div className="flex items-center gap-2">
                    <Clock className="h-4 w-4 text-[var(--au-icon-rx,#0ea5e9)]" />
                    <span className="text-sm font-medium text-[var(--au-text-primary)]">{med.frequency}</span>
                  </div>
                )}
                {med.duration && (
                  <div className="flex items-center gap-2 text-sm text-[var(--au-text-primary)]">
                    <span className="font-medium text-[var(--au-text-muted)]">Por:</span>
                    <span className="font-semibold">{med.duration}</span>
                  </div>
                )}
              </div>

              {med.instructions && (
                <div className="rounded-xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)] px-4 py-3">
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-[var(--au-text-secondary)]">Indicación médica</p>
                  <p className="text-sm font-medium leading-relaxed text-[var(--au-text-primary)]">
                    {med.instructions}
                  </p>
                </div>
              )}
            </CardAM>
          ))}

          {prescription.notes && (
            <div className="rounded-xl border border-[var(--au-border)] bg-[var(--au-surface)] p-4">
              <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--au-text-muted)]">
                Indicaciones generales
              </p>
              <p className="text-sm font-medium leading-relaxed text-[var(--au-text-primary)]">
                {prescription.notes}
              </p>
            </div>
          )}
        </div>

        <div className="mb-6 border-t border-[var(--au-border)] pt-5">
          <h3 className="mb-3 text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--au-text-muted)]">
            Seguimiento en farmacia
          </h3>

          <div className="rounded-xl border border-[var(--au-border)] bg-[var(--au-surface)] p-4">
            {dispensationLoading ? (
              <StateFeedback
                kind="loading"
                locale={effectiveLocale}
                compact
                title="Cargando estado de dispensación..."
              />
            ) : dispensationError ? (
              <StateFeedback
                kind="error"
                locale={effectiveLocale}
                compact
                description={dispensationError}
              />
            ) : !dispensation ? (
              <div className="space-y-2">
                <p className="text-sm font-medium text-[var(--au-text-primary)]">
                  Todavía no hay una dispensación activa para esta receta.
                </p>
                <p className="text-sm text-[var(--au-text-muted)]">
                  Cuando la receta entre al circuito de farmacia, vas a ver acá la farmacia asignada, el estado actual y los movimientos recientes.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <BadgeAM variant={dispensationStatusVariant} dot>
                    {dispensationStatusLabel}
                  </BadgeAM>
                  {dispensation.pharmacy_name && (
                    <span className="text-sm font-medium text-[var(--au-text-primary)]">
                      {dispensation.pharmacy_name}
                    </span>
                  )}
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-[var(--au-border)] bg-[var(--au-bg)] px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--au-text-muted)]">
                      Ventana de retiro
                    </p>
                    <p className="mt-1 text-sm font-medium text-[var(--au-text-primary)]">
                      {windowStart && windowEnd
                        ? `${windowStart} al ${windowEnd}`
                        : windowEnd
                          ? `Hasta ${windowEnd}`
                          : 'A confirmar por farmacia'}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[var(--au-border)] bg-[var(--au-bg)] px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--au-text-muted)]">
                      Última actualización
                    </p>
                    <p className="mt-1 text-sm font-medium text-[var(--au-text-primary)]">
                      {formatShortDate(dispensation.updated_at, effectiveLocale, timeZone) ??
                        (isPt ? 'Sem movimentações recentes' : 'Sin movimientos recientes')}
                    </p>
                  </div>
                </div>

                {latestEvents.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--au-text-muted)]">
                      Movimientos recientes
                    </p>
                    {latestEvents.map((event) => (
                      <div key={event.id} className="rounded-xl border border-[var(--au-border)] bg-[var(--au-bg)] px-3 py-2">
                        <div className="flex items-center justify-between gap-3">
                          <p className="text-sm font-semibold text-[var(--au-text-primary)]">
                            {DISPENSATION_STATUS_LABEL[event.dispense_status ?? ''] ?? 'Movimiento registrado'}
                          </p>
                          <span className="text-xs text-[var(--au-text-muted)]">
                            {formatShortDate(event.dispensed_at, effectiveLocale, timeZone) ??
                              (isPt ? 'Data pendente' : 'Fecha pendiente')}
                          </span>
                        </div>
                        {(event.dispensed_medication || event.dispensed_quantity) && (
                          <p className="mt-1 text-sm text-[var(--au-text-secondary)]">
                            {event.dispensed_medication ??
                              (isPt ? 'Medicamento registrado' : 'Medicamento registrado')}
                            {event.dispensed_quantity
                              ? ` · ${formatPlural(
                                  effectiveLocale,
                                  event.dispensed_quantity,
                                  isPt
                                    ? { one: '{n} unidade', other: '{n} unidades' }
                                    : { one: '{n} unidad', other: '{n} unidades' },
                                )}`
                              : ''}
                          </p>
                        )}
                        {event.pharmacy_notes && (
                          <p className="mt-1 text-xs text-[var(--au-text-muted)]">
                            Nota de farmacia: {event.pharmacy_notes}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* ── BAJA PRIORIDAD: Soporte para mostrador / QR / PDF ── */}
        <div className="border-t border-[var(--au-border)] pt-5">
          <h3 className="mb-3 text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--au-text-muted)]">
            Presentación en mostrador
          </h3>

          <div className="rounded-xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-surface)] p-4">
            <div className="flex items-start gap-3">
              {hasDigitalArtifact ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[var(--au-icon-success,#00a846)]" />
              ) : (
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--au-icon-orders,#6d28d9)]" />
              )}
              <div className="min-w-0 w-full">
                <p className="mb-1 text-xs font-bold uppercase tracking-wide text-[var(--au-text-secondary)]">
                  {hasDigitalArtifact ? 'Código Verificador (QR)' : 'Disponibilidad'}
                </p>
                <p className="mb-2 text-sm leading-relaxed text-[var(--au-text-secondary)]">
                  {hasDigitalArtifact
                    ? 'Mostrá el soporte electrónico en la farmacia para retirar la medicación.'
                    : artifactMessage}
                </p>

                {hasDigitalArtifact && verifyUrl && (
                  <a
                    href={verifyUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[var(--au-success-border)] bg-[var(--au-success-surface)] px-4 py-3 text-sm font-semibold text-[var(--au-success-text)] transition hover:bg-[#dcfce7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
                  >
                    <ExternalLink className="h-4 w-4 text-[var(--au-icon-success,#00a846)]" />
                    Abrir verificador / QR
                  </a>
                )}

                {downloadablePdfUrl && (
                  <a
                    href={downloadablePdfUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--au-brand-primary,#0ea5e9)] px-4 py-3 text-sm font-semibold text-[var(--au-brand-on-primary,#050505)] shadow-sm transition hover:bg-[var(--au-brand-primary-pressed,#0284c7)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
                  >
                    <ExternalLink className="h-4 w-4" />
                    Abrir receta en PDF
                  </a>
                )}

                {prescription.cuir && (
                  <p className="mt-3 text-center text-xs font-medium text-[var(--au-text-muted)]">
                    CUIR: {prescription.cuir}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
