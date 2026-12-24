/**
 * Service: Idempotent patient consultation credits for paid-without-attention flows.
 *
 * Business rules:
 * 1. Never refund money automatically: each approved payment without a completed
 *    consultation idempotently grants 1 consultation credit (2 approved unattended
 *    payments => 2 credits, never duplicated).
 * 2. When a patient has >= 1 available credit, immediate care enters the queue
 *    directly (`status = 'searching'`, `payment_funding_source = 'consultation_credit'`)
 *    without charging again.
 * 3. Upon consultation completion, 1 reserved credit is consumed atomically and
 *    idempotently. When available balance reaches 0, the next request returns to
 *    the normal payment flow (`pending_payment`).
 * 4. Doctors receive explicit billing status distinguishing `consulta_acreditada`
 *    (with available credit count) from `pagado` and `pago_pendiente`.
 */
import type { SupabaseClient } from '@supabase/supabase-js'

export type ConsultationCreditStatus = 'available' | 'reserved' | 'consumed' | 'revoked'

export type ConsultationCreditSourceDomain = 'pharmacy_dispatch' | 'appointment'

export type DoctorQueueBillingStatus =
  | 'consulta_acreditada'
  | 'pagado'
  | 'pago_pendiente'

export interface PatientConsultationCreditItem {
  id: string
  careCountry: 'AR' | 'BR'
  currency: 'ARS' | 'BRL'
  amountMinor: number
  sourceDomain: ConsultationCreditSourceDomain
  sourcePaymentId: string
  sourceEntityId: string
  providerPaymentId: string | null
  status: ConsultationCreditStatus
  reservedDispatchRequestId: string | null
  consumedDispatchRequestId: string | null
  grantedAt: string
  reservedAt: string | null
  consumedAt: string | null
}

export interface PatientConsultationCreditsSummary {
  availableCount: number
  reservedCount: number
  consumedCount: number
  totalGrantedCount: number
  status: 'consulta_acreditada' | 'sin_creditos'
  items: PatientConsultationCreditItem[]
}

export interface ImmediateCareFundingDecision {
  mode: 'consultation_credit' | 'direct_payment' | 'direct_free'
  initialRequestStatus: 'searching' | 'pending_payment'
  requiresPayment: boolean
}

export interface DoctorQueueBillingState {
  billingStatus: DoctorQueueBillingStatus
  fundedByCredit: boolean
  availableCreditsCount: number
  reservedCreditsCount: number
  labelEs: string
  labelPt: string
}

export function isMissingCreditsRelationError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const rec = error as { code?: unknown; message?: unknown }
  const code = typeof rec.code === 'string' ? rec.code : ''
  const msg = typeof rec.message === 'string' ? rec.message.toLowerCase() : ''
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === 'PGRST202' ||
    code === '42883' ||
    code === '42703' ||
    msg.includes('patient_consultation_credits') ||
    msg.includes('does not exist') ||
    msg.includes('could not find the function') ||
    msg.includes('could not find the table')
  )
}

export function buildConsultationCreditIdempotencyKey(
  sourceDomain: ConsultationCreditSourceDomain,
  sourcePaymentId: string,
): string {
  return `consultation_credit:${sourceDomain}:${sourcePaymentId}`
}

/**
 * Pure decision function for immediate-care queue entry.
 * - Available credits > 0 => enters queue immediately (`searching`) without payment.
 * - Available credits === 0 => normal payment flow when required by country pricing.
 */
export function decideImmediateCareFunding(input: {
  requirePaymentBeforeDispatch: boolean
  availableCreditsCount: number
}): ImmediateCareFundingDecision {
  if (input.availableCreditsCount > 0) {
    return {
      mode: 'consultation_credit',
      initialRequestStatus: 'searching',
      requiresPayment: false,
    }
  }

  if (input.requirePaymentBeforeDispatch) {
    return {
      mode: 'direct_payment',
      initialRequestStatus: 'pending_payment',
      requiresPayment: true,
    }
  }

  return {
    mode: 'direct_free',
    initialRequestStatus: 'searching',
    requiresPayment: false,
  }
}

/**
 * Pure state resolver for doctor queue / attention panel visibility.
 * Clearly distinguishes `consulta_acreditada` from `pagado` and `pago_pendiente`.
 */
export function resolveDoctorQueueBillingState(input: {
  paymentFundingSource?: string | null
  creditId?: string | null
  availableCreditsCount?: number
  reservedCreditsCount?: number
  paymentStatus?: string | null
  requestStatus?: string | null
}): DoctorQueueBillingState {
  const availableCreditsCount = Math.max(0, Math.trunc(input.availableCreditsCount ?? 0))
  const reservedCreditsCount = Math.max(0, Math.trunc(input.reservedCreditsCount ?? 0))
  const fundedByCredit =
    input.paymentFundingSource === 'consultation_credit' || Boolean(input.creditId)
  const paymentApproved =
    input.paymentStatus === 'approved' || input.paymentStatus === 'partially_refunded'

  if (fundedByCredit || availableCreditsCount > 0 || reservedCreditsCount > 0) {
    return {
      billingStatus: 'consulta_acreditada',
      fundedByCredit,
      availableCreditsCount,
      reservedCreditsCount,
      labelEs: 'Consulta acreditada',
      labelPt: 'Consulta creditada',
    }
  }

  if (paymentApproved || (input.requestStatus && input.requestStatus !== 'pending_payment')) {
    return {
      billingStatus: 'pagado',
      fundedByCredit: false,
      availableCreditsCount: 0,
      reservedCreditsCount: 0,
      labelEs: 'Pago confirmado',
      labelPt: 'Pagamento confirmado',
    }
  }

  return {
    billingStatus: 'pago_pendiente',
    fundedByCredit: false,
    availableCreditsCount: 0,
    reservedCreditsCount: 0,
    labelEs: 'Pago pendiente',
    labelPt: 'Pagamento pendente',
  }
}

export function summarizePatientConsultationCredits(
  items: readonly PatientConsultationCreditItem[],
): PatientConsultationCreditsSummary {
  let availableCount = 0
  let reservedCount = 0
  let consumedCount = 0

  for (const item of items) {
    if (item.status === 'available') availableCount += 1
    else if (item.status === 'reserved') reservedCount += 1
    else if (item.status === 'consumed') consumedCount += 1
  }

  return {
    availableCount,
    reservedCount,
    consumedCount,
    totalGrantedCount: items.filter((item) => item.status !== 'revoked').length,
    status: availableCount > 0 || reservedCount > 0 ? 'consulta_acreditada' : 'sin_creditos',
    items: [...items],
  }
}

export async function grantConsultationCreditForUnattendedPayment(
  admin: SupabaseClient,
  input: {
    patientId: string
    careCountry: 'AR' | 'BR'
    currency: 'ARS' | 'BRL'
    amountMinor: number
    sourceDomain: ConsultationCreditSourceDomain
    sourcePaymentId: string
    sourceEntityId: string
    providerPaymentId?: string | null
    reason?: string
    metadata?: Record<string, unknown>
  },
): Promise<{
  success: boolean
  granted: boolean
  idempotent: boolean
  creditId: string | null
  availableCreditsCount: number
}> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = admin as any
  const { data, error } = await db.rpc('grant_consultation_credit_for_unattended_payment', {
    p_patient_id: input.patientId,
    p_care_country: input.careCountry,
    p_currency: input.currency,
    p_amount_minor: input.amountMinor,
    p_source_domain: input.sourceDomain,
    p_source_payment_id: input.sourcePaymentId,
    p_source_entity_id: input.sourceEntityId,
    p_provider_payment_id: input.providerPaymentId ?? null,
    p_reason: input.reason ?? 'paid_without_consultation',
    p_metadata: input.metadata ?? {},
  })

  if (error) {
    if (isMissingCreditsRelationError(error)) {
      return {
        success: false,
        granted: false,
        idempotent: true,
        creditId: null,
        availableCreditsCount: 0,
      }
    }
    throw error
  }

  const row = (data ?? {}) as Record<string, unknown>
  return {
    success: row.success === true,
    granted: row.granted === true,
    idempotent: row.idempotent === true,
    creditId: typeof row.credit_id === 'string' ? row.credit_id : null,
    availableCreditsCount:
      typeof row.available_credits_count === 'number' ? row.available_credits_count : 0,
  }
}

export async function getAvailableConsultationCreditsCount(
  admin: SupabaseClient,
  patientId: string,
  careCountry: 'AR' | 'BR',
): Promise<number> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = admin as any
  try {
    const { data, error } = await db
      .from('patient_consultation_credits')
      .select('id')
      .eq('patient_id', patientId)
      .eq('care_country', careCountry)
      .eq('status', 'available')

    if (error) {
      if (isMissingCreditsRelationError(error)) return 0
      throw error
    }

    return Array.isArray(data) ? data.length : 0
  } catch (error) {
    if (isMissingCreditsRelationError(error)) return 0
    throw error
  }
}

export async function reserveConsultationCreditForDispatch(
  admin: SupabaseClient,
  input: {
    patientId: string
    careCountry: 'AR' | 'BR'
    dispatchRequestId: string
  },
): Promise<{
  reserved: boolean
  idempotent: boolean
  creditId: string | null
  remainingCreditsCount: number
}> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = admin as any
  const { data, error } = await db.rpc('reserve_patient_consultation_credit', {
    p_patient_id: input.patientId,
    p_care_country: input.careCountry,
    p_dispatch_request_id: input.dispatchRequestId,
  })

  if (error) {
    if (isMissingCreditsRelationError(error)) {
      return {
        reserved: false,
        idempotent: false,
        creditId: null,
        remainingCreditsCount: 0,
      }
    }
    throw error
  }

  const row = (data ?? {}) as Record<string, unknown>
  return {
    reserved: row.reserved === true,
    idempotent: row.idempotent === true,
    creditId: typeof row.credit_id === 'string' ? row.credit_id : null,
    remainingCreditsCount:
      typeof row.remaining_available_credits === 'number' ? row.remaining_available_credits : 0,
  }
}

export async function consumeConsultationCreditOnCompletion(
  admin: SupabaseClient,
  dispatchRequestId: string,
): Promise<{
  success: boolean
  consumed: boolean
  idempotent: boolean
  creditId: string | null
  remainingCreditsCount: number | null
}> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = admin as any
  const { data, error } = await db.rpc('consume_patient_consultation_credit', {
    p_dispatch_request_id: dispatchRequestId,
  })

  if (error) {
    if (isMissingCreditsRelationError(error)) {
      return {
        success: false,
        consumed: false,
        idempotent: true,
        creditId: null,
        remainingCreditsCount: null,
      }
    }
    throw error
  }

  const row = (data ?? {}) as Record<string, unknown>
  return {
    success: row.success === true,
    consumed: row.consumed === true,
    idempotent: row.idempotent === true,
    creditId: typeof row.credit_id === 'string' ? row.credit_id : null,
    remainingCreditsCount:
      typeof row.remaining_available_credits === 'number' ? row.remaining_available_credits : null,
  }
}

export async function releaseConsultationCreditForDispatch(
  admin: SupabaseClient,
  dispatchRequestId: string,
): Promise<{
  success: boolean
  released: boolean
  creditId: string | null
  availableCreditsCount: number | null
}> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = admin as any
  const { data, error } = await db.rpc('release_patient_consultation_credit', {
    p_dispatch_request_id: dispatchRequestId,
  })

  if (error) {
    if (isMissingCreditsRelationError(error)) {
      return {
        success: false,
        released: false,
        creditId: null,
        availableCreditsCount: null,
      }
    }
    throw error
  }

  const row = (data ?? {}) as Record<string, unknown>
  return {
    success: row.success === true,
    released: row.released === true,
    creditId: typeof row.credit_id === 'string' ? row.credit_id : null,
    availableCreditsCount:
      typeof row.available_credits_count === 'number' ? row.available_credits_count : null,
  }
}

export async function loadPatientConsultationCredits(
  admin: SupabaseClient,
  patientId: string,
): Promise<{ summary: PatientConsultationCreditsSummary; source: 'database' | 'unavailable' }> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = admin as any
  try {
    const { data, error } = await db
      .from('patient_consultation_credits')
      .select(
        'id, care_country, currency, amount_minor, source_domain, source_payment_id, source_entity_id, provider_payment_id, status, reserved_dispatch_request_id, consumed_dispatch_request_id, granted_at, reserved_at, consumed_at',
      )
      .eq('patient_id', patientId)
      .order('granted_at', { ascending: false })
      .limit(100)

    if (error) {
      if (isMissingCreditsRelationError(error)) {
        return {
          summary: summarizePatientConsultationCredits([]),
          source: 'unavailable',
        }
      }
      throw error
    }

    const items: PatientConsultationCreditItem[] = (
      (data ?? []) as Array<Record<string, unknown>>
    ).map((row) => ({
      id: String(row.id),
      careCountry: row.care_country === 'BR' ? 'BR' : 'AR',
      currency: row.currency === 'BRL' ? 'BRL' : 'ARS',
      amountMinor: Number(row.amount_minor ?? 0),
      sourceDomain:
        row.source_domain === 'appointment' ? 'appointment' : 'pharmacy_dispatch',
      sourcePaymentId: String(row.source_payment_id),
      sourceEntityId: String(row.source_entity_id),
      providerPaymentId:
        typeof row.provider_payment_id === 'string' ? row.provider_payment_id : null,
      status:
        row.status === 'reserved' ||
        row.status === 'consumed' ||
        row.status === 'revoked'
          ? row.status
          : 'available',
      reservedDispatchRequestId:
        typeof row.reserved_dispatch_request_id === 'string'
          ? row.reserved_dispatch_request_id
          : null,
      consumedDispatchRequestId:
        typeof row.consumed_dispatch_request_id === 'string'
          ? row.consumed_dispatch_request_id
          : null,
      grantedAt: String(row.granted_at ?? new Date().toISOString()),
      reservedAt: typeof row.reserved_at === 'string' ? row.reserved_at : null,
      consumedAt: typeof row.consumed_at === 'string' ? row.consumed_at : null,
    }))

    return {
      summary: summarizePatientConsultationCredits(items),
      source: 'database',
    }
  } catch (error) {
    if (isMissingCreditsRelationError(error)) {
      return {
        summary: summarizePatientConsultationCredits([]),
        source: 'unavailable',
      }
    }
    throw error
  }
}
