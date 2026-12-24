/**
 * Service: Patient payment history, consultation credit balance & PDF receipt generation.
 *
 * Aggregates confirmed/historical payments across both `appointment_payments`
 * and `pharmacy_dispatch_payments` for the authenticated patient, merges
 * `patient_consultation_credits` (1 approved unattended payment = 1 credit,
 * no money refund), applies fail-safe state reconciliation so approved payments
 * never surface as `pending_payment`, and renders an edge-compatible PDF receipt.
 *
 * Security & privacy:
 * - Strictly scoped to `patientId`.
 * - Never queries or renders phone numbers or clinical notes.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { jsPDF } from 'jspdf'
import { formatMoneyFromCents } from '@/lib/payments/money'
import {
  loadPatientConsultationCredits,
  summarizePatientConsultationCredits,
  type ConsultationCreditStatus,
  type PatientConsultationCreditItem,
  type PatientConsultationCreditsSummary,
} from '@/lib/payments/consultation-credits.service'
import type { Locale } from '@/i18n/index'

export type PatientPaymentDomain = 'appointment' | 'pharmacy_dispatch'

export type PatientPaymentStatus =
  | 'initializing'
  | 'pending'
  | 'approved'
  | 'partially_refunded'
  | 'refunded'
  | 'charged_back'
  | 'rejected'
  | 'cancelled'
  | 'failed'

export interface PatientPaymentRecord {
  id: string
  domain: PatientPaymentDomain
  referenceId: string
  amountCents: number
  currency: string
  paymentStatus: PatientPaymentStatus
  effectiveEntityStatus: string
  rawEntityStatus: string | null
  wasStateReconciled: boolean
  creditId: string | null
  creditStatus: ConsultationCreditStatus | null
  provider: string
  providerPaymentId: string | null
  receiptNumber: string
  conceptEs: string
  conceptPt: string
  paidAt: string | null
  createdAt: string
  receiptAvailable: boolean
  receiptViewUrl: string | null
  receiptDownloadUrl: string | null
}

export interface PatientPaymentsSummary {
  totalCount: number
  approvedCount: number
  reconciledCount: number
  totalsByCurrency: Record<string, number>
}

export interface PatientPaymentsHistoryResult {
  payments: PatientPaymentRecord[]
  summary: PatientPaymentsSummary
  credits: PatientConsultationCreditsSummary
}

export interface PatientPaymentReceiptContext {
  payment: PatientPaymentRecord
  patientName: string
  patientEmail: string | null
}

export interface PaymentReceiptPdfResult {
  buffer: Uint8Array
  filename: string
}

const RECEIPT_ELIGIBLE_STATUSES = new Set<string>([
  'approved',
  'partially_refunded',
  'refunded',
])

const CONFIRMED_PAYMENT_STATUSES = new Set<string>([
  'approved',
  'partially_refunded',
])

const UNATTENDED_ENTITY_STATUSES = new Set<string>([
  'pending_payment',
  'payment_pending',
  'expired',
  'cancelled',
  'no_show',
])

const VALID_PAYMENT_STATUSES = new Set<PatientPaymentStatus>([
  'initializing',
  'pending',
  'approved',
  'partially_refunded',
  'refunded',
  'charged_back',
  'rejected',
  'cancelled',
  'failed',
])

export function isPatientPaymentDomain(value: string | undefined): value is PatientPaymentDomain {
  return value === 'appointment' || value === 'pharmacy_dispatch'
}

export function normalizePatientPaymentStatus(raw: unknown): PatientPaymentStatus {
  const normalized = typeof raw === 'string' ? raw.trim().toLowerCase() : ''
  if (normalized === 'canceled') return 'cancelled'
  if (VALID_PAYMENT_STATUSES.has(normalized as PatientPaymentStatus)) {
    return normalized as PatientPaymentStatus
  }
  return 'pending'
}

/**
 * Reconciles the displayed entity status against the payment and credit status
 * so an approved payment never displays `pending_payment` / `payment_pending`,
 * and reflects `consulta_acreditada` whenever a consultation credit is active.
 */
export function reconcilePatientPaymentEntityStatus(input: {
  domain: PatientPaymentDomain
  paymentStatus: PatientPaymentStatus
  entityStatus: string | null
  creditStatus?: ConsultationCreditStatus | null
}): { effectiveStatus: string; wasReconciled: boolean } {
  const raw = input.entityStatus?.trim().toLowerCase() ?? null

  if (input.creditStatus === 'available' || input.creditStatus === 'reserved') {
    return {
      effectiveStatus: 'consulta_acreditada',
      wasReconciled: raw === 'pending_payment' || raw === 'payment_pending',
    }
  }

  if (input.creditStatus === 'consumed') {
    return {
      effectiveStatus: 'completed',
      wasReconciled: raw === 'pending_payment' || raw === 'payment_pending',
    }
  }

  if (
    CONFIRMED_PAYMENT_STATUSES.has(input.paymentStatus) &&
    (raw === 'pending_payment' || raw === 'payment_pending')
  ) {
    return {
      effectiveStatus: input.domain === 'appointment' ? 'confirmed' : 'consulta_acreditada',
      wasReconciled: true,
    }
  }

  return {
    effectiveStatus: raw ?? input.paymentStatus,
    wasReconciled: false,
  }
}

export function buildPaymentReceiptNumber(
  domain: PatientPaymentDomain,
  paymentId: string,
): string {
  const prefix = domain === 'appointment' ? 'AM-CON' : 'AM-EXP'
  const shortId = paymentId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase()
  return `${prefix}-${shortId || '00000000'}`
}

function buildAppointmentConcept(type: string | null | undefined): { es: string; pt: string } {
  const normalized = (type ?? '').trim().toLowerCase()
  if (normalized === 'follow_up' || normalized === 'followup') {
    return { es: 'Consulta médica de seguimiento', pt: 'Consulta médica de retorno' }
  }
  if (normalized === 'emergency' || normalized === 'urgent') {
    return { es: 'Consulta médica de guardia', pt: 'Consulta médica de urgência' }
  }
  return { es: 'Consulta médica por telemedicina', pt: 'Consulta médica por telemedicina' }
}

function buildPharmacyConcept(tier: string | null | undefined): { es: string; pt: string } {
  const normalized = (tier ?? '').trim().toLowerCase()
  if (normalized && normalized !== 'general') {
    return {
      es: 'Consulta médica express en guardia',
      pt: 'Consulta médica express de plantão',
    }
  }
  return {
    es: 'Consulta médica express',
    pt: 'Consulta médica express',
  }
}

function toRecord(input: {
  id: string
  domain: PatientPaymentDomain
  referenceId: string
  amountCents: number
  currency: string
  status: unknown
  entityStatus: string | null
  creditId?: string | null
  creditStatus?: ConsultationCreditStatus | null
  provider: string | null
  providerPaymentId: string | null
  concept: { es: string; pt: string }
  paidAt: string | null
  createdAt: string
}): PatientPaymentRecord {
  const paymentStatus = normalizePatientPaymentStatus(input.status)
  const creditStatus = input.creditStatus ?? null
  const reconciled = reconcilePatientPaymentEntityStatus({
    domain: input.domain,
    paymentStatus,
    entityStatus: input.entityStatus,
    creditStatus,
  })
  const receiptAvailable = RECEIPT_ELIGIBLE_STATUSES.has(paymentStatus)
  const baseReceiptPath = `/api/patients/payments/${input.domain}/${encodeURIComponent(input.id)}/receipt`

  return {
    id: input.id,
    domain: input.domain,
    referenceId: input.referenceId,
    amountCents: input.amountCents,
    currency: input.currency.trim().toUpperCase() || 'ARS',
    paymentStatus,
    effectiveEntityStatus: reconciled.effectiveStatus,
    rawEntityStatus: input.entityStatus,
    wasStateReconciled: reconciled.wasReconciled,
    creditId: input.creditId ?? null,
    creditStatus,
    provider: input.provider?.trim() || 'mercadopago',
    providerPaymentId: input.providerPaymentId?.trim() || null,
    receiptNumber: buildPaymentReceiptNumber(input.domain, input.id),
    conceptEs: input.concept.es,
    conceptPt: input.concept.pt,
    paidAt: input.paidAt,
    createdAt: input.createdAt,
    receiptAvailable,
    receiptViewUrl: receiptAvailable ? baseReceiptPath : null,
    receiptDownloadUrl: receiptAvailable ? `${baseReceiptPath}?download=1` : null,
  }
}

export async function listPatientPayments(
  admin: SupabaseClient,
  patientId: string,
): Promise<PatientPaymentsHistoryResult> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = admin as any

  const [appointmentPaymentsRes, dispatchRequestsRes, creditsLoad] = await Promise.all([
    db
      .from('appointment_payments')
      .select(
        'id, appointment_id, gross_amount, currency, status, provider, provider_payment_id, paid_at, confirmed_at, created_at',
      )
      .eq('patient_id', patientId)
      .order('created_at', { ascending: false })
      .limit(100),
    db
      .from('pharmacy_dispatch_requests')
      .select('id, status, tier_requested, care_country, created_at')
      .eq('patient_id', patientId)
      .order('created_at', { ascending: false })
      .limit(100),
    loadPatientConsultationCredits(admin, patientId),
  ])

  if (appointmentPaymentsRes.error) throw appointmentPaymentsRes.error
  if (dispatchRequestsRes.error) throw dispatchRequestsRes.error

  const appointmentPayments = (appointmentPaymentsRes.data ?? []) as Array<Record<string, unknown>>
  const dispatchRequests = (dispatchRequestsRes.data ?? []) as Array<Record<string, unknown>>

  const appointmentIds = [
    ...new Set(
      appointmentPayments
        .map((row) => (typeof row.appointment_id === 'string' ? row.appointment_id : ''))
        .filter(Boolean),
    ),
  ]
  const dispatchIds = [
    ...new Set(
      dispatchRequests
        .map((row) => (typeof row.id === 'string' ? row.id : ''))
        .filter(Boolean),
    ),
  ]

  const [appointmentsRes, pharmacyPaymentsRes] = await Promise.all([
    appointmentIds.length > 0
      ? db
          .from('appointments')
          .select('id, status, type')
          .in('id', appointmentIds)
      : Promise.resolve({ data: [], error: null }),
    dispatchIds.length > 0
      ? db
          .from('pharmacy_dispatch_payments')
          .select(
            'id, dispatch_request_id, amount_minor, currency, status, provider, provider_payment_id, paid_at, created_at',
          )
          .in('dispatch_request_id', dispatchIds)
          .order('created_at', { ascending: false })
      : Promise.resolve({ data: [], error: null }),
  ])

  if (appointmentsRes.error) throw appointmentsRes.error
  if (pharmacyPaymentsRes.error) throw pharmacyPaymentsRes.error

  const appointmentById = new Map<string, Record<string, unknown>>(
    ((appointmentsRes.data ?? []) as Array<Record<string, unknown>>).map((row) => [
      String(row.id),
      row,
    ]),
  )
  const dispatchById = new Map<string, Record<string, unknown>>(
    dispatchRequests.map((row) => [String(row.id), row]),
  )

  const creditBySourceKey = new Map<string, PatientConsultationCreditItem>()
  for (const credit of creditsLoad.summary.items) {
    creditBySourceKey.set(`${credit.sourceDomain}:${credit.sourcePaymentId}`, credit)
  }

  const inferredCredits: PatientConsultationCreditItem[] = []
  const records: PatientPaymentRecord[] = []

  for (const row of appointmentPayments) {
    const id = String(row.id)
    const appointmentId = String(row.appointment_id ?? '')
    const appointment = appointmentById.get(appointmentId)
    const entityStatus = typeof appointment?.status === 'string' ? appointment.status : null
    const paidAt =
      typeof row.paid_at === 'string'
        ? row.paid_at
        : typeof row.confirmed_at === 'string'
          ? row.confirmed_at
          : null

    let linkedCredit = creditBySourceKey.get(`appointment:${id}`) ?? null
    if (
      !linkedCredit &&
      creditsLoad.source === 'unavailable' &&
      normalizePatientPaymentStatus(row.status) === 'approved' &&
      entityStatus &&
      UNATTENDED_ENTITY_STATUSES.has(entityStatus.toLowerCase()) &&
      entityStatus.toLowerCase() !== 'payment_pending'
    ) {
      const currency = String(row.currency ?? 'ARS').toUpperCase() === 'BRL' ? 'BRL' : 'ARS'
      linkedCredit = {
        id: `inferred-appointment-${id}`,
        careCountry: currency === 'BRL' ? 'BR' : 'AR',
        currency,
        amountMinor: Number(row.gross_amount ?? 0),
        sourceDomain: 'appointment',
        sourcePaymentId: id,
        sourceEntityId: appointmentId || id,
        providerPaymentId:
          typeof row.provider_payment_id === 'string' ? row.provider_payment_id : null,
        status: 'available',
        reservedDispatchRequestId: null,
        consumedDispatchRequestId: null,
        grantedAt: paidAt ?? String(row.created_at ?? new Date().toISOString()),
        reservedAt: null,
        consumedAt: null,
      }
      inferredCredits.push(linkedCredit)
    }

    records.push(
      toRecord({
        id,
        domain: 'appointment',
        referenceId: appointmentId || id,
        amountCents: Number(row.gross_amount ?? 0),
        currency: String(row.currency ?? 'ARS'),
        status: row.status,
        entityStatus,
        creditId: linkedCredit?.id ?? null,
        creditStatus: linkedCredit?.status ?? null,
        provider: typeof row.provider === 'string' ? row.provider : 'mercadopago',
        providerPaymentId:
          typeof row.provider_payment_id === 'string' ? row.provider_payment_id : null,
        concept: buildAppointmentConcept(
          typeof appointment?.type === 'string' ? appointment.type : null,
        ),
        paidAt,
        createdAt: String(row.created_at ?? new Date().toISOString()),
      }),
    )
  }

  for (const row of (pharmacyPaymentsRes.data ?? []) as Array<Record<string, unknown>>) {
    const id = String(row.id)
    const dispatchId = String(row.dispatch_request_id ?? '')
    const dispatch = dispatchById.get(dispatchId)
    if (!dispatch) continue

    const entityStatus = typeof dispatch.status === 'string' ? dispatch.status : null
    const paidAt = typeof row.paid_at === 'string' ? row.paid_at : null

    let linkedCredit = creditBySourceKey.get(`pharmacy_dispatch:${id}`) ?? null
    if (
      !linkedCredit &&
      creditsLoad.source === 'unavailable' &&
      normalizePatientPaymentStatus(row.status) === 'approved' &&
      entityStatus &&
      UNATTENDED_ENTITY_STATUSES.has(entityStatus.toLowerCase())
    ) {
      const currency = String(row.currency ?? 'ARS').toUpperCase() === 'BRL' ? 'BRL' : 'ARS'
      const careCountry =
        dispatch.care_country === 'BR'
          ? 'BR'
          : dispatch.care_country === 'AR'
            ? 'AR'
            : currency === 'BRL'
              ? 'BR'
              : 'AR'
      linkedCredit = {
        id: `inferred-pharmacy-${id}`,
        careCountry,
        currency,
        amountMinor: Number(row.amount_minor ?? 0),
        sourceDomain: 'pharmacy_dispatch',
        sourcePaymentId: id,
        sourceEntityId: dispatchId || id,
        providerPaymentId:
          typeof row.provider_payment_id === 'string' ? row.provider_payment_id : null,
        status: 'available',
        reservedDispatchRequestId: null,
        consumedDispatchRequestId: null,
        grantedAt: paidAt ?? String(row.created_at ?? dispatch.created_at ?? new Date().toISOString()),
        reservedAt: null,
        consumedAt: null,
      }
      inferredCredits.push(linkedCredit)
    }

    records.push(
      toRecord({
        id,
        domain: 'pharmacy_dispatch',
        referenceId: dispatchId || id,
        amountCents: Number(row.amount_minor ?? 0),
        currency: String(row.currency ?? 'ARS'),
        status: row.status,
        entityStatus,
        creditId: linkedCredit?.id ?? null,
        creditStatus: linkedCredit?.status ?? null,
        provider: typeof row.provider === 'string' ? row.provider : 'mercadopago',
        providerPaymentId:
          typeof row.provider_payment_id === 'string' ? row.provider_payment_id : null,
        concept: buildPharmacyConcept(
          typeof dispatch.tier_requested === 'string' ? dispatch.tier_requested : null,
        ),
        paidAt,
        createdAt: String(row.created_at ?? dispatch.created_at ?? new Date().toISOString()),
      }),
    )
  }

  records.sort((a, b) => {
    const timeA = Date.parse(a.paidAt ?? a.createdAt) || 0
    const timeB = Date.parse(b.paidAt ?? b.createdAt) || 0
    return timeB - timeA
  })

  const totalsByCurrency: Record<string, number> = {}
  let approvedCount = 0
  let reconciledCount = 0

  for (const record of records) {
    if (record.wasStateReconciled) {
      reconciledCount += 1
    }
    if (CONFIRMED_PAYMENT_STATUSES.has(record.paymentStatus)) {
      approvedCount += 1
      totalsByCurrency[record.currency] =
        (totalsByCurrency[record.currency] ?? 0) + record.amountCents
    }
  }

  const credits =
    creditsLoad.source === 'database'
      ? creditsLoad.summary
      : summarizePatientConsultationCredits(inferredCredits)

  return {
    payments: records,
    summary: {
      totalCount: records.length,
      approvedCount,
      reconciledCount,
      totalsByCurrency,
    },
    credits,
  }
}

export async function getPatientPaymentForReceipt(
  admin: SupabaseClient,
  input: {
    patientId: string
    userId: string
    domain: PatientPaymentDomain
    paymentId: string
  },
): Promise<PatientPaymentReceiptContext | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = admin as any

  let payment: PatientPaymentRecord | null = null

  if (input.domain === 'appointment') {
    const { data: row, error } = await db
      .from('appointment_payments')
      .select(
        'id, appointment_id, patient_id, gross_amount, currency, status, provider, provider_payment_id, paid_at, confirmed_at, created_at',
      )
      .eq('id', input.paymentId)
      .eq('patient_id', input.patientId)
      .maybeSingle()

    if (error) throw error
    if (!row) return null

    const { data: appointment } = await db
      .from('appointments')
      .select('id, status, type')
      .eq('id', row.appointment_id)
      .maybeSingle()

    const paidAt =
      typeof row.paid_at === 'string'
        ? row.paid_at
        : typeof row.confirmed_at === 'string'
          ? row.confirmed_at
          : null

    payment = toRecord({
      id: String(row.id),
      domain: 'appointment',
      referenceId: String(row.appointment_id ?? row.id),
      amountCents: Number(row.gross_amount ?? 0),
      currency: String(row.currency ?? 'ARS'),
      status: row.status,
      entityStatus: typeof appointment?.status === 'string' ? appointment.status : null,
      provider: typeof row.provider === 'string' ? row.provider : 'mercadopago',
      providerPaymentId:
        typeof row.provider_payment_id === 'string' ? row.provider_payment_id : null,
      concept: buildAppointmentConcept(
        typeof appointment?.type === 'string' ? appointment.type : null,
      ),
      paidAt,
      createdAt: String(row.created_at ?? new Date().toISOString()),
    })
  } else {
    const { data: row, error } = await db
      .from('pharmacy_dispatch_payments')
      .select(
        'id, dispatch_request_id, amount_minor, currency, status, provider, provider_payment_id, paid_at, created_at',
      )
      .eq('id', input.paymentId)
      .maybeSingle()

    if (error) throw error
    if (!row) return null

    const { data: dispatch, error: dispatchError } = await db
      .from('pharmacy_dispatch_requests')
      .select('id, patient_id, status, tier_requested, created_at')
      .eq('id', row.dispatch_request_id)
      .eq('patient_id', input.patientId)
      .maybeSingle()

    if (dispatchError) throw dispatchError
    if (!dispatch) return null

    payment = toRecord({
      id: String(row.id),
      domain: 'pharmacy_dispatch',
      referenceId: String(row.dispatch_request_id ?? row.id),
      amountCents: Number(row.amount_minor ?? 0),
      currency: String(row.currency ?? 'ARS'),
      status: row.status,
      entityStatus: typeof dispatch.status === 'string' ? dispatch.status : null,
      provider: typeof row.provider === 'string' ? row.provider : 'mercadopago',
      providerPaymentId:
        typeof row.provider_payment_id === 'string' ? row.provider_payment_id : null,
      concept: buildPharmacyConcept(
        typeof dispatch.tier_requested === 'string' ? dispatch.tier_requested : null,
      ),
      paidAt: typeof row.paid_at === 'string' ? row.paid_at : null,
      createdAt: String(row.created_at ?? dispatch.created_at ?? new Date().toISOString()),
    })
  }

  const { data: profile } = await db
    .from('profiles')
    .select('first_name, last_name, email')
    .eq('user_id', input.userId)
    .maybeSingle()

  const fullName = [profile?.first_name, profile?.last_name]
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .join(' ')
    .trim()

  return {
    payment,
    patientName: fullName || 'Paciente',
    patientEmail: typeof profile?.email === 'string' && profile.email.trim() ? profile.email.trim() : null,
  }
}

function formatReceiptDateTime(iso: string | null, locale: Locale): string {
  if (!iso) return locale === 'pt' ? 'Sem data' : 'Sin fecha'
  const parsed = new Date(iso)
  if (!Number.isFinite(parsed.getTime())) return locale === 'pt' ? 'Sem data' : 'Sin fecha'
  return new Intl.DateTimeFormat(locale === 'pt' ? 'pt-BR' : 'es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: locale === 'pt' ? 'America/Sao_Paulo' : 'America/Argentina/Buenos_Aires',
  }).format(parsed)
}

function formatReceiptStatusLabel(status: PatientPaymentStatus, locale: Locale): string {
  const isPt = locale === 'pt'
  switch (status) {
    case 'approved':
      return isPt ? 'Aprovado' : 'Aprobado'
    case 'partially_refunded':
      return isPt ? 'Reembolso parcial' : 'Reembolso parcial'
    case 'refunded':
      return isPt ? 'Reembolsado' : 'Reembolsado'
    case 'charged_back':
      return isPt ? 'Estornado (chargeback)' : 'Contracargo'
    case 'rejected':
      return isPt ? 'Recusado' : 'Rechazado'
    case 'cancelled':
      return isPt ? 'Cancelado' : 'Cancelado'
    case 'failed':
      return isPt ? 'Falhou' : 'Fallido'
    default:
      return isPt ? 'Pendente' : 'Pendiente'
  }
}

function formatProviderLabel(provider: string, locale: Locale): string {
  const normalized = provider.trim().toLowerCase()
  if (normalized === 'mercadopago') return 'Mercado Pago'
  if (normalized === 'patient_wallet') {
    return locale === 'pt' ? 'Carteira AutaMedica' : 'Billetera AutaMedica'
  }
  return locale === 'pt' ? 'Pagamento verificado' : 'Pago verificado'
}

/**
 * Generates an edge-compatible PDF receipt for a confirmed patient payment.
 * Never includes phone numbers or clinical notes.
 */
export function generatePaymentReceiptPdf(input: {
  payment: PatientPaymentRecord
  patientName: string
  patientEmail: string | null
  locale: Locale
}): PaymentReceiptPdfResult {
  const { payment, patientName, patientEmail, locale } = input
  const isPt = locale === 'pt'
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })

  const pageWidth = 210
  const margin = 18
  const contentWidth = pageWidth - margin * 2

  doc.setFillColor(14, 165, 233)
  doc.rect(0, 0, pageWidth, 34, 'F')

  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(18)
  doc.text('AutaMedica', margin, 15)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.text(
    isPt ? 'Comprovante de Pagamento' : 'Comprobante de Pago',
    margin,
    24,
  )

  doc.setFontSize(9)
  doc.text(payment.receiptNumber, pageWidth - margin, 15, { align: 'right' })
  doc.setFontSize(8)
  doc.text(
    `${isPt ? 'Emitido em' : 'Emitido el'}: ${formatReceiptDateTime(new Date().toISOString(), locale)}`,
    pageWidth - margin,
    24,
    { align: 'right' },
  )

  let y = 48

  doc.setFillColor(240, 249, 255)
  doc.setDrawColor(186, 230, 253)
  doc.roundedRect(margin, y - 6, contentWidth, 26, 3, 3, 'FD')

  const formattedAmount = formatMoneyFromCents(payment.amountCents, payment.currency, locale, {
    alwaysIncludeCode: true,
  })
  const statusLabel = formatReceiptStatusLabel(payment.paymentStatus, locale)

  doc.setTextColor(3, 105, 161)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8.5)
  doc.text(isPt ? 'VALOR PAGO' : 'IMPORTE ABONADO', margin + 6, y + 1)

  doc.setTextColor(15, 23, 42)
  doc.setFontSize(16)
  doc.text(formattedAmount, margin + 6, y + 12)

  doc.setTextColor(3, 105, 161)
  doc.setFontSize(8.5)
  doc.text(isPt ? 'ESTADO DO PAGAMENTO' : 'ESTADO DEL PAGO', pageWidth - margin - 6, y + 1, {
    align: 'right',
  })

  doc.setTextColor(15, 23, 42)
  doc.setFontSize(11)
  doc.text(statusLabel, pageWidth - margin - 6, y + 12, { align: 'right' })

  y += 34

  const rows: Array<{ label: string; value: string }> = [
    {
      label: isPt ? 'Comprovante Nº' : 'Comprobante Nº',
      value: payment.receiptNumber,
    },
    {
      label: isPt ? 'Conceito' : 'Concepto',
      value: isPt ? payment.conceptPt : payment.conceptEs,
    },
    {
      label: isPt ? 'Paciente' : 'Paciente',
      value: patientName,
    },
    ...(patientEmail
      ? [{ label: isPt ? 'E-mail' : 'Correo electrónico', value: patientEmail }]
      : []),
    {
      label: isPt ? 'Data do pagamento' : 'Fecha de pago',
      value: formatReceiptDateTime(payment.paidAt ?? payment.createdAt, locale),
    },
    {
      label: isPt ? 'Meio / provedor' : 'Medio / proveedor',
      value: formatProviderLabel(payment.provider, locale),
    },
    {
      label: isPt ? 'Referência da operação' : 'Referencia de operación',
      value: payment.providerPaymentId ?? payment.id.slice(0, 12).toUpperCase(),
    },
    {
      label: isPt ? 'Moeda' : 'Moneda',
      value: payment.currency,
    },
  ]

  doc.setFontSize(9.5)
  for (const row of rows) {
    doc.setDrawColor(226, 232, 240)
    doc.line(margin, y + 4, pageWidth - margin, y + 4)

    doc.setTextColor(100, 116, 139)
    doc.setFont('helvetica', 'bold')
    doc.text(row.label, margin, y)

    doc.setTextColor(15, 23, 42)
    doc.setFont('helvetica', 'normal')
    const wrapped = doc.splitTextToSize(row.value, contentWidth - 62)
    doc.text(wrapped, margin + 62, y)
    y += Math.max(10, wrapped.length * 5 + 5)
  }

  doc.setDrawColor(226, 232, 240)
  doc.line(margin, 266, pageWidth - margin, 266)
  doc.setTextColor(100, 116, 139)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.text(
    isPt
      ? 'Comprovante eletrônico emitido pela plataforma AutaMedica. Documento informativo de operação registrada.'
      : 'Comprobante electrónico emitido por la plataforma AutaMedica. Documento informativo de operación registrada.',
    margin,
    273,
  )
  doc.text(`ID: ${payment.id}`, margin, 279)

  const buffer = new Uint8Array(doc.output('arraybuffer'))
  const dateSlug = (payment.paidAt ?? payment.createdAt).slice(0, 10).replace(/-/g, '')
  const filename = `comprobante-autamedica-${dateSlug || 'pago'}-${payment.id.slice(0, 8)}.pdf`

  return { buffer, filename }
}
