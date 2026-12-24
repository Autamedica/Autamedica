import type { SupabaseClient } from '@supabase/supabase-js'
import { jsPDF } from 'jspdf'
import {
  consultationCreditsService,
  type CareCountry,
  type ConsultationCreditDomain,
  type ConsultationCreditRecord,
  type CreditCurrency,
  type PatientConsultationCreditSummary,
} from '@/lib/payments/consultation-credits.service'
import { HISTORICAL_PENDING_PAYMENT_WINDOW_MINUTES } from '@/lib/pharmacy/payments/referral-finance'

export type PatientPaymentDisplayStatus =
  | 'consulta_acreditada'
  | 'pagado'
  | 'pago_pendiente'
  | 'reembolsado'
  | 'rechazado'

export interface PatientPaymentHistoryItem {
  id: string
  domain: ConsultationCreditDomain
  requestId: string
  amountMinor: number
  currency: CreditCurrency
  careCountry: CareCountry
  provider: string
  providerPaymentId: string | null
  paymentStatus: string
  consultationStatus: string
  displayStatus: PatientPaymentDisplayStatus
  creditStatus: 'available' | 'reserved' | 'consumed' | 'revoked' | null
  creditId: string | null
  paidAt: string | null
  createdAt: string
  receiptUrl: string
  receiptDownloadUrl: string
}

export interface PatientPaymentsOverview {
  patientId: string
  summary: PatientConsultationCreditSummary & {
    inferredFromPayments: boolean
    accreditedStatusLabel: string | null
  }
  credits: ConsultationCreditRecord[]
  payments: PatientPaymentHistoryItem[]
}

export interface PatientPaymentReceiptPdf {
  buffer: Uint8Array
  filename: string
  payment: PatientPaymentHistoryItem
}

interface AppointmentPaymentRow {
  id: string
  appointment_id: string
  patient_id: string
  gross_amount: number
  currency: string
  status: string
  provider: string
  provider_payment_id: string | null
  paid_at: string | null
  created_at: string
}

interface AppointmentStatusRow {
  id: string
  status: string
  type: string | null
  start_time: string | null
}

interface DispatchRequestRow {
  id: string
  patient_id: string | null
  care_country: string | null
  status: string
  price_minor: number | null
  currency: string | null
  payment_funding_source?: string | null
  credit_id?: string | null
  payment_started_at?: string | null
  created_at: string
}

interface DispatchPaymentRow {
  id: string
  dispatch_request_id: string
  status: string
  provider: string
  provider_payment_id: string | null
  amount_minor: number
  currency: string
  paid_at: string | null
  created_at: string
}

function toCountryFromCurrency(currency: string): CareCountry {
  return currency === 'BRL' ? 'BR' : 'AR'
}

function toSafeCurrency(currency: string | null | undefined, country: CareCountry): CreditCurrency {
  if (currency === 'BRL' || currency === 'ARS') return currency
  return country === 'BR' ? 'BRL' : 'ARS'
}

function isHistoricalUnattendedDispatch(
  req: Pick<DispatchRequestRow, 'status' | 'payment_started_at' | 'created_at'>,
  nowMs: number,
): boolean {
  if (req.status === 'expired' || req.status === 'cancelled') return true
  if (req.status === 'pending_payment') {
    const anchor = Date.parse(req.payment_started_at ?? req.created_at)
    return Number.isFinite(anchor) && (nowMs - anchor) > HISTORICAL_PENDING_PAYMENT_WINDOW_MINUTES * 60_000
  }
  return false
}

function normalizeConsultationStatusForApprovedPayment(
  domain: ConsultationCreditDomain,
  rawStatus: string,
  hasActiveCredit: boolean,
): string {
  if (hasActiveCredit) return 'consulta_acreditada'
  if (domain === 'pharmacy_dispatch' && rawStatus === 'pending_payment') return 'expired'
  if (domain === 'appointment' && rawStatus === 'payment_pending') return 'confirmed'
  return rawStatus
}

function resolveDisplayStatus(input: {
  paymentStatus: string
  creditStatus: 'available' | 'reserved' | 'consumed' | 'revoked' | null
  inferredAvailableCredit: boolean
}): PatientPaymentDisplayStatus {
  if (input.paymentStatus === 'refunded' || input.paymentStatus === 'charged_back' || input.paymentStatus === 'partially_refunded') {
    return 'reembolsado'
  }
  if (input.paymentStatus === 'rejected' || input.paymentStatus === 'cancelled' || input.paymentStatus === 'failed') {
    return 'rechazado'
  }
  if (
    input.paymentStatus === 'approved'
    && (input.creditStatus === 'available' || input.creditStatus === 'reserved' || input.inferredAvailableCredit)
  ) {
    return 'consulta_acreditada'
  }
  if (input.paymentStatus === 'approved') {
    return 'pagado'
  }
  return 'pago_pendiente'
}

export function formatReceiptCurrencyAmount(
  amountMinor: number,
  currency: CreditCurrency,
  locale: 'es' | 'pt',
): string {
  return new Intl.NumberFormat(locale === 'pt' ? 'pt-BR' : 'es-AR', {
    style: 'currency',
    currency,
    currencyDisplay: 'code',
  }).format(amountMinor / 100)
}

interface PatientPaymentsQueryChain extends PromiseLike<{ data: unknown; error: unknown }> {
  select: (columns: string) => PatientPaymentsQueryChain
  eq: (column: string, value: string) => PatientPaymentsQueryChain
  in: (column: string, values: string[]) => PatientPaymentsQueryChain
  order: (column: string, opts: { ascending: boolean }) => Promise<{ data: unknown; error: unknown }>
  maybeSingle: () => Promise<{ data: Record<string, unknown> | null; error: unknown }>
}

export async function getPatientPaymentsOverview(
  admin: SupabaseClient,
  patientId: string,
  options?: { nowMs?: number },
): Promise<PatientPaymentsOverview> {
  const nowMs = options?.nowMs ?? Date.now()
  const db = admin as unknown as {
    from: (table: string) => PatientPaymentsQueryChain
  }

  const [
    creditListing,
    appointmentPaymentsRes,
    dispatchRequestsRes,
  ] = await Promise.all([
    consultationCreditsService.listPatientCredits(admin, patientId),
    db
      .from('appointment_payments')
      .select('id,appointment_id,patient_id,gross_amount,currency,status,provider,provider_payment_id,paid_at,created_at')
      .eq('patient_id', patientId)
      .order('created_at', { ascending: false }),
    db
      .from('pharmacy_dispatch_requests')
      .select('id,patient_id,care_country,status,price_minor,currency,payment_funding_source,credit_id,payment_started_at,created_at')
      .eq('patient_id', patientId)
      .order('created_at', { ascending: false }),
  ])

  const appointmentPayments: AppointmentPaymentRow[] = Array.isArray(appointmentPaymentsRes?.data)
    ? (appointmentPaymentsRes.data as AppointmentPaymentRow[])
    : []
  const dispatchRequests: DispatchRequestRow[] = Array.isArray(dispatchRequestsRes?.data)
    ? (dispatchRequestsRes.data as DispatchRequestRow[])
    : []

  const appointmentIds = appointmentPayments.map((row) => row.appointment_id).filter(Boolean)
  const dispatchIds = dispatchRequests.map((row) => row.id).filter(Boolean)

  const [appointmentsRes, dispatchPaymentsRes] = await Promise.all([
    appointmentIds.length > 0
      ? db
          .from('appointments')
          .select('id,status,type,start_time')
          .in('id', appointmentIds)
      : Promise.resolve({ data: [], error: null }),
    dispatchIds.length > 0
      ? db
          .from('pharmacy_dispatch_payments')
          .select('id,dispatch_request_id,status,provider,provider_payment_id,amount_minor,currency,paid_at,created_at')
          .in('dispatch_request_id', dispatchIds)
          .order('created_at', { ascending: false })
      : Promise.resolve({ data: [], error: null }),
  ])

  const appointmentMap = new Map<string, AppointmentStatusRow>()
  for (const row of (appointmentsRes?.data ?? []) as AppointmentStatusRow[]) {
    appointmentMap.set(row.id, row)
  }

  const dispatchRequestMap = new Map<string, DispatchRequestRow>()
  for (const row of dispatchRequests) {
    dispatchRequestMap.set(row.id, row)
  }

  const dispatchPayments: DispatchPaymentRow[] = Array.isArray(dispatchPaymentsRes?.data)
    ? (dispatchPaymentsRes.data as DispatchPaymentRow[])
    : []

  const creditBySourceKey = new Map<string, ConsultationCreditRecord>()
  for (const credit of creditListing.credits) {
    creditBySourceKey.set(`${credit.source_domain}:${credit.source_payment_id}`, credit)
  }

  const payments: PatientPaymentHistoryItem[] = []
  let inferredAvailableCount = 0
  const inferredAvailableByCountry: Record<CareCountry, number> = { AR: 0, BR: 0 }

  for (const pay of dispatchPayments) {
    const req = dispatchRequestMap.get(pay.dispatch_request_id)
    if (!req || req.patient_id !== patientId) continue

    const careCountry: CareCountry =
      req.care_country === 'BR' || req.care_country === 'AR'
        ? req.care_country
        : toCountryFromCurrency(pay.currency)
    const currency = toSafeCurrency(pay.currency, careCountry)
    const credit = creditBySourceKey.get(`pharmacy_dispatch:${pay.id}`) ?? null

    const inferredAvailable =
      !creditListing.tableAvailable
      && pay.status === 'approved'
      && isHistoricalUnattendedDispatch(req, nowMs)

    if (inferredAvailable) {
      inferredAvailableCount += 1
      inferredAvailableByCountry[careCountry] += 1
    }

    const effectiveCreditStatus = credit?.status ?? (inferredAvailable ? 'available' : null)
    const hasActiveCredit = effectiveCreditStatus === 'available' || effectiveCreditStatus === 'reserved'
    const normalizedConsultationStatus = pay.status === 'approved'
      ? normalizeConsultationStatusForApprovedPayment('pharmacy_dispatch', req.status, hasActiveCredit)
      : req.status

    payments.push({
      id: pay.id,
      domain: 'pharmacy_dispatch',
      requestId: pay.dispatch_request_id,
      amountMinor: pay.amount_minor,
      currency,
      careCountry,
      provider: pay.provider,
      providerPaymentId: pay.provider_payment_id,
      paymentStatus: pay.status,
      consultationStatus: normalizedConsultationStatus,
      displayStatus: resolveDisplayStatus({
        paymentStatus: pay.status,
        creditStatus: effectiveCreditStatus,
        inferredAvailableCredit: inferredAvailable,
      }),
      creditStatus: effectiveCreditStatus,
      creditId: credit?.id ?? null,
      paidAt: pay.paid_at,
      createdAt: pay.created_at,
      receiptUrl: `/api/patients/payments/pharmacy_dispatch/${encodeURIComponent(pay.id)}/receipt`,
      receiptDownloadUrl: `/api/patients/payments/pharmacy_dispatch/${encodeURIComponent(pay.id)}/receipt?download=1`,
    })
  }

  for (const pay of appointmentPayments) {
    if (pay.patient_id !== patientId) continue
    const appt = appointmentMap.get(pay.appointment_id)
    const careCountry = toCountryFromCurrency(pay.currency)
    const currency = toSafeCurrency(pay.currency, careCountry)
    const credit = creditBySourceKey.get(`appointment:${pay.id}`) ?? null
    const rawApptStatus = appt?.status ?? 'confirmed'

    const inferredAvailable =
      !creditListing.tableAvailable
      && pay.status === 'approved'
      && (rawApptStatus === 'cancelled' || rawApptStatus === 'no_show')

    if (inferredAvailable) {
      inferredAvailableCount += 1
      inferredAvailableByCountry[careCountry] += 1
    }

    const effectiveCreditStatus = credit?.status ?? (inferredAvailable ? 'available' : null)
    const hasActiveCredit = effectiveCreditStatus === 'available' || effectiveCreditStatus === 'reserved'
    const normalizedConsultationStatus = pay.status === 'approved'
      ? normalizeConsultationStatusForApprovedPayment('appointment', rawApptStatus, hasActiveCredit)
      : rawApptStatus

    payments.push({
      id: pay.id,
      domain: 'appointment',
      requestId: pay.appointment_id,
      amountMinor: pay.gross_amount,
      currency,
      careCountry,
      provider: pay.provider,
      providerPaymentId: pay.provider_payment_id,
      paymentStatus: pay.status,
      consultationStatus: normalizedConsultationStatus,
      displayStatus: resolveDisplayStatus({
        paymentStatus: pay.status,
        creditStatus: effectiveCreditStatus,
        inferredAvailableCredit: inferredAvailable,
      }),
      creditStatus: effectiveCreditStatus,
      creditId: credit?.id ?? null,
      paidAt: pay.paid_at,
      createdAt: pay.created_at,
      receiptUrl: `/api/patients/payments/appointment/${encodeURIComponent(pay.id)}/receipt`,
      receiptDownloadUrl: `/api/patients/payments/appointment/${encodeURIComponent(pay.id)}/receipt?download=1`,
    })
  }

  payments.sort((left, right) => {
    const leftTs = Date.parse(left.paidAt ?? left.createdAt) || 0
    const rightTs = Date.parse(right.paidAt ?? right.createdAt) || 0
    return rightTs - leftTs
  })

  let availableCount = 0
  let reservedCount = 0
  let consumedCount = 0
  let revokedCount = 0
  const availableByCountry: Record<CareCountry, number> = { AR: 0, BR: 0 }

  if (creditListing.tableAvailable) {
    for (const credit of creditListing.credits) {
      if (credit.status === 'available') {
        availableCount += 1
        availableByCountry[credit.care_country] += 1
      } else if (credit.status === 'reserved') {
        reservedCount += 1
      } else if (credit.status === 'consumed') {
        consumedCount += 1
      } else if (credit.status === 'revoked') {
        revokedCount += 1
      }
    }
  } else {
    availableCount = inferredAvailableCount
    availableByCountry.AR = inferredAvailableByCountry.AR
    availableByCountry.BR = inferredAvailableByCountry.BR
  }

  const hasAccreditedConsultation = availableCount > 0 || reservedCount > 0

  return {
    patientId,
    summary: {
      patientId,
      availableCount,
      reservedCount,
      consumedCount,
      revokedCount,
      totalUsableCount: availableCount + reservedCount,
      availableByCountry,
      hasAccreditedConsultation,
      tableAvailable: creditListing.tableAvailable,
      inferredFromPayments: !creditListing.tableAvailable && inferredAvailableCount > 0,
      accreditedStatusLabel: hasAccreditedConsultation ? 'Consulta acreditada' : null,
    },
    credits: creditListing.credits,
    payments,
  }
}

/**
 * Generates a patient payment receipt PDF using jsPDF (edge-compatible).
 * Strictly excludes phone numbers and clinical notes/symptoms.
 */
export function generatePatientPaymentReceiptPdf(input: {
  payment: PatientPaymentHistoryItem
  patientDisplayName: string
  locale: 'es' | 'pt'
}): PatientPaymentReceiptPdf {
  const { payment, locale } = input
  const isPt = locale === 'pt'
  const safeName = input.patientDisplayName.trim() || (isPt ? 'Paciente AutaMedica' : 'Paciente AutaMedica')
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })

  const pageWidth = 210
  const marginX = 20
  const contentWidth = pageWidth - marginX * 2

  // Sky-blue AutaMedica header (#0EA5E9)
  doc.setFillColor(14, 165, 233)
  doc.rect(0, 0, pageWidth, 34, 'F')

  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(18)
  doc.text('AutaMedica', marginX, 15)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.text(
    isPt ? 'Comprovante de pagamento de consulta' : 'Comprobante de pago de consulta',
    marginX,
    23,
  )

  doc.setFontSize(8)
  doc.text(`Ref: ${payment.id.slice(0, 8).toUpperCase()}`, pageWidth - marginX, 23, { align: 'right' })

  let y = 46

  const statusLabel =
    payment.displayStatus === 'consulta_acreditada'
      ? 'Consulta acreditada'
      : payment.displayStatus === 'pagado'
        ? (isPt ? 'Pagamento confirmado' : 'Pago confirmado')
        : payment.displayStatus === 'reembolsado'
          ? (isPt ? 'Reembolsado' : 'Reembolsado')
          : payment.displayStatus === 'rechazado'
            ? (isPt ? 'Não aprovado' : 'No aprobado')
            : (isPt ? 'Pagamento pendente' : 'Pago pendiente')

  const domainLabel =
    payment.domain === 'pharmacy_dispatch'
      ? (isPt ? 'Consulta médica de plantão' : 'Consulta médica de guardia')
      : (isPt ? 'Consulta médica agendada' : 'Consulta médica programada')

  const dateRaw = payment.paidAt ?? payment.createdAt
  const parsedDate = new Date(dateRaw)
  const formattedDate = Number.isFinite(parsedDate.getTime())
    ? parsedDate.toLocaleString(isPt ? 'pt-BR' : 'es-AR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : dateRaw

  const amountText = formatReceiptCurrencyAmount(payment.amountMinor, payment.currency, locale)

  // Highlighted status box
  doc.setFillColor(240, 249, 255)
  doc.setDrawColor(186, 230, 253)
  doc.roundedRect(marginX, y - 5, contentWidth, 18, 2, 2, 'FD')

  doc.setTextColor(15, 23, 42)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.text(statusLabel, marginX + 5, y + 3)

  doc.setFontSize(13)
  doc.text(amountText, pageWidth - marginX - 5, y + 4, { align: 'right' })

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(71, 85, 105)
  doc.text(domainLabel, marginX + 5, y + 9)

  y += 26

  const rows: Array<[string, string]> = [
    [isPt ? 'Titular' : 'Titular', safeName],
    [isPt ? 'Serviço' : 'Servicio', domainLabel],
    [isPt ? 'País de atendimento' : 'País de atención', payment.careCountry === 'BR' ? 'Brasil (BRL)' : 'Argentina (ARS)'],
    [isPt ? 'Estado' : 'Estado', statusLabel],
    [isPt ? 'Valor' : 'Importe', amountText],
    [isPt ? 'Meio de pagamento' : 'Medio de pago', payment.provider === 'mercadopago' ? 'Mercado Pago' : payment.provider],
    [isPt ? 'Data do pagamento' : 'Fecha del pago', formattedDate],
    [isPt ? 'Comprovante interno' : 'Referencia interna', payment.id],
    ...(payment.providerPaymentId
      ? [[isPt ? 'Operação do provedor' : 'Operación del proveedor', payment.providerPaymentId] as [string, string]]
      : []),
    ...(payment.displayStatus === 'consulta_acreditada'
      ? [[
          isPt ? 'Crédito de consulta' : 'Crédito de consulta',
          isPt
            ? 'Disponível para entrar diretamente na fila sem pagar novamente'
            : 'Disponible para ingresar directo a la fila sin volver a pagar',
        ] as [string, string]]
      : []),
  ]

  for (const [label, value] of rows) {
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9)
    doc.setTextColor(71, 85, 105)
    doc.text(label, marginX, y)

    doc.setFont('helvetica', 'normal')
    doc.setTextColor(15, 23, 42)
    const wrapped = doc.splitTextToSize(value, contentWidth - 52)
    doc.text(wrapped, marginX + 52, y)
    y += Math.max(7, wrapped.length * 5 + 2)

    doc.setDrawColor(226, 232, 240)
    doc.line(marginX, y - 2, pageWidth - marginX, y - 2)
    y += 2
  }

  // Footer
  doc.setDrawColor(203, 213, 225)
  doc.line(marginX, 274, pageWidth - marginX, 274)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.5)
  doc.setTextColor(100, 116, 139)
  doc.text(
    isPt
      ? 'Comprovante emitido por AutaMedica para uso administrativo do paciente. Não contém dados clínicos.'
      : 'Comprobante emitido por AutaMedica para uso administrativo del paciente. No contiene datos clínicos.',
    marginX,
    280,
  )

  const buffer = new Uint8Array(doc.output('arraybuffer'))
  const dateSlug = (payment.paidAt ?? payment.createdAt).slice(0, 10).replace(/-/g, '')
  const filename = `comprobante-autamedica-${dateSlug || 'pago'}-${payment.id.slice(0, 8)}.pdf`

  return { buffer, filename, payment }
}

export async function getPatientPaymentReceipt(
  admin: SupabaseClient,
  input: {
    patientId: string
    userId: string
    domain: ConsultationCreditDomain
    paymentId: string
    locale: 'es' | 'pt'
  },
): Promise<PatientPaymentReceiptPdf | null> {
  const overview = await getPatientPaymentsOverview(admin, input.patientId)
  const payment = overview.payments.find(
    (item) => item.domain === input.domain && item.id === input.paymentId,
  )
  if (!payment) return null

  const { data: profile } = await (admin as unknown as { from: (table: string) => PatientPaymentsQueryChain })
    .from('profiles')
    .select('first_name,last_name')
    .eq('user_id', input.userId)
    .maybeSingle()

  const fullName = [profile?.first_name, profile?.last_name]
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .join(' ')
    .trim()

  return generatePatientPaymentReceiptPdf({
    payment,
    patientDisplayName: fullName || 'Paciente AutaMedica',
    locale: input.locale,
  })
}
