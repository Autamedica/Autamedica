import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'

export type ConsultationCreditDomain = 'pharmacy_dispatch' | 'appointment'
export type ConsultationCreditStatus = 'available' | 'reserved' | 'consumed' | 'revoked'
export type CareCountry = 'AR' | 'BR'
export type CreditCurrency = 'ARS' | 'BRL'
export type DoctorQueueBillingStatus = 'consulta_acreditada' | 'pagado' | 'pago_pendiente'
export type DispatchFundingSource = 'direct_payment' | 'consultation_credit'

export interface ConsultationCreditRecord {
  id: string
  patient_id: string
  care_country: CareCountry
  currency: CreditCurrency
  amount_minor: number
  source_domain: ConsultationCreditDomain
  source_payment_id: string
  source_request_id: string | null
  provider_payment_id: string | null
  status: ConsultationCreditStatus
  reserved_dispatch_request_id: string | null
  reserved_at: string | null
  consumed_dispatch_request_id: string | null
  consumed_appointment_id: string | null
  consumed_at: string | null
  created_at: string
  updated_at: string
}

export interface PatientConsultationCreditSummary {
  patientId: string
  availableCount: number
  reservedCount: number
  consumedCount: number
  revokedCount: number
  totalUsableCount: number
  availableByCountry: Record<CareCountry, number>
  hasAccreditedConsultation: boolean
  tableAvailable: boolean
}

export interface DoctorQueueBillingState {
  billingStatus: DoctorQueueBillingStatus
  fundedByCredit: boolean
  availableCreditsCount: number
  reservedCreditsCount: number
}

export interface DispatchFundingDecision {
  fundingSource: DispatchFundingSource
  initialStatus: 'searching' | 'pending_payment'
  shouldReserveCredit: boolean
}

function isMissingCreditSchemaError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const record = error as { code?: unknown; message?: unknown }
  const code = typeof record.code === 'string' ? record.code : ''
  const message = typeof record.message === 'string' ? record.message.toLowerCase() : ''
  return (
    code === '42P01' ||
    code === '42883' ||
    code === 'PGRST202' ||
    code === 'PGRST205' ||
    message.includes('patient_consultation_credits') && message.includes('does not exist')
  )
}

export function resolveDispatchFundingDecision(input: {
  requirePaymentBeforeDispatch: boolean
  availableCreditsCount: number
}): DispatchFundingDecision {
  if (!input.requirePaymentBeforeDispatch) {
    return {
      fundingSource: 'direct_payment',
      initialStatus: 'searching',
      shouldReserveCredit: false,
    }
  }
  if (input.availableCreditsCount > 0) {
    return {
      fundingSource: 'consultation_credit',
      initialStatus: 'searching',
      shouldReserveCredit: true,
    }
  }
  return {
    fundingSource: 'direct_payment',
    initialStatus: 'pending_payment',
    shouldReserveCredit: false,
  }
}

export function resolveDoctorQueueBillingState(input: {
  paymentFundingSource?: string | null
  creditId?: string | null
  paymentStatus?: string | null
  availableCreditsCount?: number
  reservedCreditsCount?: number
}): DoctorQueueBillingState {
  const availableCreditsCount = Math.max(0, Math.trunc(input.availableCreditsCount ?? 0))
  const reservedCreditsCount = Math.max(0, Math.trunc(input.reservedCreditsCount ?? 0))
  const fundedByCredit =
    input.paymentFundingSource === 'consultation_credit' ||
    Boolean(input.creditId) ||
    reservedCreditsCount > 0

  if (fundedByCredit) {
    return {
      billingStatus: 'consulta_acreditada',
      fundedByCredit: true,
      availableCreditsCount,
      reservedCreditsCount: Math.max(reservedCreditsCount, input.creditId ? 1 : 0),
    }
  }

  if (input.paymentStatus === 'approved') {
    return {
      billingStatus: 'pagado',
      fundedByCredit: false,
      availableCreditsCount,
      reservedCreditsCount: 0,
    }
  }

  return {
    billingStatus: 'pago_pendiente',
    fundedByCredit: false,
    availableCreditsCount,
    reservedCreditsCount: 0,
  }
}

export function summarizeConsultationCredits(
  patientId: string,
  rows: ReadonlyArray<Pick<ConsultationCreditRecord, 'status' | 'care_country'>>,
  tableAvailable = true,
): PatientConsultationCreditSummary {
  let availableCount = 0
  let reservedCount = 0
  let consumedCount = 0
  let revokedCount = 0
  const availableByCountry: Record<CareCountry, number> = { AR: 0, BR: 0 }

  for (const row of rows) {
    if (row.status === 'available') {
      availableCount += 1
      if (row.care_country === 'AR' || row.care_country === 'BR') {
        availableByCountry[row.care_country] += 1
      }
    } else if (row.status === 'reserved') {
      reservedCount += 1
    } else if (row.status === 'consumed') {
      consumedCount += 1
    } else if (row.status === 'revoked') {
      revokedCount += 1
    }
  }

  return {
    patientId,
    availableCount,
    reservedCount,
    consumedCount,
    revokedCount,
    totalUsableCount: availableCount + reservedCount,
    availableByCountry,
    hasAccreditedConsultation: availableCount > 0 || reservedCount > 0,
    tableAvailable,
  }
}

interface CreditQueryChain {
  select: (columns: string) => CreditQueryChain
  eq: (column: string, value: string) => CreditQueryChain
  order: (column: string, opts: { ascending: boolean }) => Promise<{ data: unknown; error: unknown }>
}

export const consultationCreditsService = {
  async listPatientCredits(
    admin: SupabaseClient,
    patientId: string,
    careCountry?: CareCountry,
  ): Promise<{ credits: ConsultationCreditRecord[]; tableAvailable: boolean }> {
    try {
      let query = (admin as unknown as { from: (t: string) => CreditQueryChain })
        .from('patient_consultation_credits')
        .select(
          'id,patient_id,care_country,currency,amount_minor,source_domain,source_payment_id,source_request_id,provider_payment_id,status,reserved_dispatch_request_id,reserved_at,consumed_dispatch_request_id,consumed_appointment_id,consumed_at,created_at,updated_at',
        )
        .eq('patient_id', patientId)

      if (careCountry) {
        query = query.eq('care_country', careCountry)
      }

      const { data, error } = await query.order('created_at', { ascending: false })
      if (error) {
        if (isMissingCreditSchemaError(error)) {
          return { credits: [], tableAvailable: false }
        }
        throw error
      }

      return {
        credits: Array.isArray(data) ? (data as ConsultationCreditRecord[]) : [],
        tableAvailable: true,
      }
    } catch (error) {
      if (isMissingCreditSchemaError(error)) {
        return { credits: [], tableAvailable: false }
      }
      logger.warn('[consultation-credits] Failed to read credit ledger', {
        patientId,
        reason: error instanceof Error ? error.message : 'unknown',
      })
      return { credits: [], tableAvailable: false }
    }
  },

  async getPatientCreditSummary(
    admin: SupabaseClient,
    patientId: string,
    careCountry?: CareCountry,
  ): Promise<PatientConsultationCreditSummary> {
    const { credits, tableAvailable } = await consultationCreditsService.listPatientCredits(
      admin,
      patientId,
      careCountry,
    )
    return summarizeConsultationCredits(patientId, credits, tableAvailable)
  },

  async grantForUnattendedPayment(
    admin: SupabaseClient,
    input: {
      patientId: string
      careCountry: CareCountry
      currency: CreditCurrency
      amountMinor: number
      sourceDomain: ConsultationCreditDomain
      sourcePaymentId: string
      sourceRequestId?: string | null
      providerPaymentId?: string | null
      metadata?: Record<string, unknown>
    },
  ): Promise<{ granted: boolean; alreadyExists: boolean; creditId: string | null; schemaAvailable: boolean }> {
    const { data, error } = await (admin as unknown as { rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }> })
      .rpc('grant_consultation_credit_for_unattended_payment', {
        p_patient_id: input.patientId,
        p_care_country: input.careCountry,
        p_currency: input.currency,
        p_amount_minor: input.amountMinor,
        p_source_domain: input.sourceDomain,
        p_source_payment_id: input.sourcePaymentId,
        p_source_request_id: input.sourceRequestId ?? null,
        p_provider_payment_id: input.providerPaymentId ?? null,
        p_metadata: input.metadata ?? {},
      })

    if (error) {
      if (isMissingCreditSchemaError(error)) {
        return { granted: false, alreadyExists: false, creditId: null, schemaAvailable: false }
      }
      throw error
    }

    const row = (data ?? {}) as Record<string, unknown>
    return {
      granted: row.granted === true,
      alreadyExists: row.already_exists === true,
      creditId: typeof row.credit_id === 'string' ? row.credit_id : null,
      schemaAvailable: true,
    }
  },

  async reserveForDispatch(
    admin: SupabaseClient,
    input: {
      patientId: string
      dispatchRequestId: string
      careCountry: CareCountry
    },
  ): Promise<{ reserved: boolean; creditId: string | null; code?: string }> {
    const { data, error } = await (admin as unknown as { rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }> })
      .rpc('reserve_patient_consultation_credit', {
        p_patient_id: input.patientId,
        p_dispatch_request_id: input.dispatchRequestId,
        p_care_country: input.careCountry,
      })

    if (error) {
      if (isMissingCreditSchemaError(error)) {
        return { reserved: false, creditId: null, code: 'CREDIT_SCHEMA_UNAVAILABLE' }
      }
      throw error
    }

    const row = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>
    return {
      reserved: row.reserved === true,
      creditId: typeof row.credit_id === 'string' ? row.credit_id : null,
      code: typeof row.code === 'string' ? row.code : undefined,
    }
  },

  async validateDispatchCredit(
    admin: SupabaseClient,
    dispatch: {
      id: string
      patient_id?: string | null
      care_country: string
      payment_funding_source?: string | null
      credit_id?: string | null
    },
  ): Promise<{ fundedByCredit: boolean; creditId: string | null; code?: string }> {
    if (dispatch.payment_funding_source !== 'consultation_credit' || !dispatch.credit_id || !dispatch.patient_id) {
      return { fundedByCredit: false, creditId: null, code: 'credit_reservation_conflict' }
    }
    const { data, error } = await admin
      .from('patient_consultation_credits')
      .select('id,patient_id,care_country,status,reserved_dispatch_request_id,consumed_dispatch_request_id')
      .eq('id', dispatch.credit_id)
      .maybeSingle()
    if (error) {
      if (isMissingCreditSchemaError(error)) return { fundedByCredit: false, creditId: null, code: 'credit_unavailable' }
      throw error
    }
    const valid = Boolean(data)
      && data.patient_id === dispatch.patient_id
      && data.care_country === dispatch.care_country
      && (
        (data.status === 'reserved' && data.reserved_dispatch_request_id === dispatch.id)
        || (data.status === 'consumed' && data.consumed_dispatch_request_id === dispatch.id)
      )
    return valid
      ? { fundedByCredit: true, creditId: data.id as string }
      : { fundedByCredit: false, creditId: null, code: 'credit_reservation_conflict' }
  },

  async reconcileDispatchCredit(
    admin: SupabaseClient,
    dispatch: {
      id: string
      patient_id?: string | null
      care_country: string
      status: string
      payment_funding_source?: string | null
      credit_id?: string | null
      authenticatedOwner?: boolean
    },
    hasProviderPayment: boolean,
  ): Promise<{ fundedByCredit: boolean; creditId: string | null; code?: string }> {
    if (dispatch.payment_funding_source === 'consultation_credit' || dispatch.credit_id) {
      return consultationCreditsService.validateDispatchCredit(admin, dispatch)
    }
    // Reconcile an old active request only for its authenticated owner and
    // only when no PSP payment row exists: never double-fund a live checkout.
    if (
      !dispatch.authenticatedOwner
      || !dispatch.patient_id
      || hasProviderPayment
      || !['pending_payment', 'searching'].includes(dispatch.status)
      || !['AR', 'BR'].includes(dispatch.care_country)
    ) {
      return { fundedByCredit: false, creditId: null, code: 'credit_unavailable' }
    }
    const reservation = await consultationCreditsService.reserveForDispatch(admin, {
      patientId: dispatch.patient_id,
      dispatchRequestId: dispatch.id,
      careCountry: dispatch.care_country as CareCountry,
    })
    return reservation.reserved && reservation.creditId
      ? { fundedByCredit: true, creditId: reservation.creditId, code: 'credit_reserved' }
      : { fundedByCredit: false, creditId: null, code: 'credit_unavailable' }
  },

  async consumeForDispatch(
    admin: SupabaseClient,
    dispatchRequestId: string,
  ): Promise<{ consumed: boolean; idempotent: boolean; creditId: string | null }> {
    const { data, error } = await (admin as unknown as { rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }> })
      .rpc('consume_patient_consultation_credit', {
        p_dispatch_request_id: dispatchRequestId,
      })

    if (error) {
      if (isMissingCreditSchemaError(error)) {
        return { consumed: false, idempotent: false, creditId: null }
      }
      throw error
    }

    const row = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>
    return {
      consumed: row.consumed === true,
      idempotent: row.idempotent === true,
      creditId: typeof row.credit_id === 'string' ? row.credit_id : null,
    }
  },

  async releaseForDispatch(
    admin: SupabaseClient,
    dispatchRequestId: string,
  ): Promise<{ released: boolean; creditId: string | null }> {
    const { data, error } = await (admin as unknown as { rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }> })
      .rpc('release_patient_consultation_credit', {
        p_dispatch_request_id: dispatchRequestId,
      })

    if (error) {
      if (isMissingCreditSchemaError(error)) {
        return { released: false, creditId: null }
      }
      throw error
    }

    const row = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>
    return {
      released: row.released === true,
      creditId: typeof row.credit_id === 'string' ? row.credit_id : null,
    }
  },

  async reconcileStuckPendingPayments(
    admin: SupabaseClient,
    activeWindowMinutes = 15,
  ): Promise<{
    pharmacyDispatchesExpired: number
    appointmentsConfirmed: number
    creditsGranted: number
  }> {
    const safeMinutes = Number.isSafeInteger(activeWindowMinutes) && activeWindowMinutes > 0
      ? activeWindowMinutes
      : 15
    const { data, error } = await (admin as unknown as { rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }> })
      .rpc('reconcile_stuck_pending_payment_states', {
        p_active_window_minutes: safeMinutes,
      })

    if (error) {
      if (isMissingCreditSchemaError(error)) {
        return { pharmacyDispatchesExpired: 0, appointmentsConfirmed: 0, creditsGranted: 0 }
      }
      throw error
    }

    const row = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>
    return {
      pharmacyDispatchesExpired: Number(row.pharmacy_dispatches_expired ?? 0),
      appointmentsConfirmed: Number(row.appointments_confirmed ?? 0),
      creditsGranted: Number(row.credits_granted ?? 0),
    }
  },
}
