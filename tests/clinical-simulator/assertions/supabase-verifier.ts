import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { CountryCode, SimulatorConfig } from '../fixtures/config'

export interface DispatchRequestState {
  readonly id: string
  readonly scenarioId: string
  readonly correlationId: string
  readonly patientId: string
  readonly patientDocument: string
  readonly patientPhone: string
  readonly careCountry: CountryCode
  readonly status: 'pending_payment' | 'searching' | 'assigned' | 'in_call' | 'completed' | 'cancelled'
  readonly assignedDoctorId: string | null
  readonly assignedDoctorIdsHistory: readonly string[]
  readonly cloudflareRoomId: string | null
  readonly hasRecoverySessionToken: boolean
  readonly recoveryAttemptsSucceeded: number
}

export interface PaymentState {
  readonly id: string
  readonly dispatchRequestId: string
  readonly providerPaymentId: string
  readonly status: 'pending' | 'approved' | 'rejected' | 'refunded'
  readonly amount: number
  readonly currency: 'ARS' | 'BRL'
  readonly webhookDeliveries: number
}

export interface ClinicalDocumentState {
  readonly id: string
  readonly patientId: string
  readonly doctorId: string
  readonly careCountry: CountryCode
  readonly documentKind: 'prescription' | 'certificate' | 'order' | 'report'
  readonly storedTable: 'prescriptions' | 'memed_prescriptions' | 'medical_certificates' | 'medical_orders'
  readonly provider: 'farmalink' | 'memed' | 'vidaas' | 'autamedica'
  readonly cuir?: string
  readonly externalRef?: string
  readonly rawCategory?: string
  readonly signatureStatus: 'signed' | 'unsigned' | 'rejected' | 'pending' | 'failed'
  readonly registeredAsSigned: boolean
  readonly publiclyVerifiable: boolean
}

export interface ClientHistoryView {
  readonly channel: 'web' | 'android'
  readonly consultationIds: readonly string[]
  readonly documentIds: readonly string[]
  readonly documentStatuses: Readonly<Record<string, string>>
}

export interface PharmacyValidationState {
  readonly pharmacyCode: string
  readonly receivedDocumentId: string | null
  readonly receivedCuir: string | null
  readonly receivedPatientId: string | null
  readonly verificationValid: boolean
  readonly country: CountryCode
}

export interface ClinicalVerificationSnapshot {
  readonly scenarioId: string
  readonly correlationId: string
  readonly country: CountryCode
  readonly expectedPatientId: string
  readonly dispatchRequest: DispatchRequestState | null
  readonly payments: readonly PaymentState[]
  readonly documents: readonly ClinicalDocumentState[]
  readonly webHistory: ClientHistoryView | null
  readonly androidHistory: ClientHistoryView | null
  readonly pharmacyValidation: PharmacyValidationState | null
  readonly providersUsed: readonly ('farmalink' | 'memed' | 'vidaas' | 'mercadopago')[]
  readonly doctorLicenseTypesUsed: readonly ('MN' | 'MP' | 'CRM')[]
  readonly patientDocumentTypesUsed: readonly ('DNI' | 'CPF')[]
  readonly sessionLostAndRecovered: boolean
}

/**
 * In-memory clinical state store used during `dry-run` and contract tests.
 * Enforces realistic atomic claim semantics (single winning doctor, mirroring
 * Postgres `claim_pharmacy_request_tier` SKIP LOCKED) and idempotent payment tracking.
 */
export class InMemoryClinicalStateStore {
  private readonly requests = new Map<string, DispatchRequestState>()
  private readonly payments = new Map<string, PaymentState[]>()
  private readonly documents: ClinicalDocumentState[] = []

  createDispatchRequest(request: DispatchRequestState): DispatchRequestState {
    this.requests.set(request.id, request)
    return request
  }

  getDispatchRequest(id: string): DispatchRequestState | null {
    return this.requests.get(id) ?? null
  }

  getDispatchRequestsByPatient(patientId: string): readonly DispatchRequestState[] {
    return Array.from(this.requests.values()).filter((req) => req.patientId === patientId)
  }

  /**
   * Mirrors Postgres atomic `claim_pharmacy_request_tier` (SKIP LOCKED):
   * Only the first doctor succeeds when status is `searching`; subsequent concurrent
   * claims receive `conflict` and NEVER overwrite `assignedDoctorId`.
   */
  claimDispatchRequest(
    requestId: string,
    doctorId: string,
  ): { readonly ok: boolean; readonly code: 'CLAIMED' | 'CONFLICT' | 'NOT_FOUND'; readonly request: DispatchRequestState | null } {
    const current = this.requests.get(requestId)
    if (!current) {
      return { ok: false, code: 'NOT_FOUND', request: null }
    }
    if (current.assignedDoctorId !== null || current.status !== 'searching') {
      return { ok: false, code: 'CONFLICT', request: current }
    }

    const updated: DispatchRequestState = {
      ...current,
      status: 'assigned',
      assignedDoctorId: doctorId,
      assignedDoctorIdsHistory: [...current.assignedDoctorIdsHistory, doctorId],
      cloudflareRoomId: current.cloudflareRoomId ?? `cf-room-${requestId.slice(0, 8)}`,
    }
    this.requests.set(requestId, updated)
    return { ok: true, code: 'CLAIMED', request: updated }
  }

  updateDispatchStatus(
    requestId: string,
    status: DispatchRequestState['status'],
    patch?: Partial<Pick<DispatchRequestState, 'hasRecoverySessionToken' | 'recoveryAttemptsSucceeded'>>,
  ): DispatchRequestState | null {
    const current = this.requests.get(requestId)
    if (!current) return null
    const updated: DispatchRequestState = {
      ...current,
      status,
      ...(patch?.hasRecoverySessionToken !== undefined
        ? { hasRecoverySessionToken: patch.hasRecoverySessionToken }
        : {}),
      ...(patch?.recoveryAttemptsSucceeded !== undefined
        ? { recoveryAttemptsSucceeded: patch.recoveryAttemptsSucceeded }
        : {}),
    }
    this.requests.set(requestId, updated)
    return updated
  }

  recordPaymentIdempotent(payment: PaymentState): { readonly created: boolean; readonly payment: PaymentState } {
    const existingList = this.payments.get(payment.dispatchRequestId) ?? []
    const existingIdx = existingList.findIndex(
      (item) => item.providerPaymentId === payment.providerPaymentId,
    )

    if (existingIdx >= 0) {
      const prev = existingList[existingIdx]
      if (!prev) {
        return { created: false, payment }
      }
      const updated: PaymentState = {
        ...prev,
        status: prev.status === 'approved' ? 'approved' : payment.status,
        webhookDeliveries: prev.webhookDeliveries + 1,
      }
      const nextList = [...existingList]
      nextList[existingIdx] = updated
      this.payments.set(payment.dispatchRequestId, nextList)
      return { created: false, payment: updated }
    }

    this.payments.set(payment.dispatchRequestId, [...existingList, payment])
    return { created: true, payment }
  }

  getPayments(dispatchRequestId: string): readonly PaymentState[] {
    return this.payments.get(dispatchRequestId) ?? []
  }

  addDocument(doc: ClinicalDocumentState): void {
    this.documents.push(doc)
  }

  getDocumentsByPatient(patientId: string): readonly ClinicalDocumentState[] {
    return this.documents.filter((doc) => doc.patientId === patientId)
  }

  getAllDocuments(): readonly ClinicalDocumentState[] {
    return [...this.documents]
  }
}

export interface SupabaseReadProbeResult {
  readonly connected: boolean
  readonly mode: 'live-readonly' | 'dry-run' | 'unconfigured'
  readonly tablesChecked: readonly string[]
  readonly findings: Readonly<Record<string, unknown>>
  readonly error?: string
}

/**
 * Read-only Supabase verifier that inspects real AutaMedica tables
 * (`pharmacy_dispatch_requests`, `pharmacy_dispatch_payments`, `prescriptions`,
 * `memed_prescriptions`, `medical_certificates`, `appointments`).
 *
 * Strictly executes SELECT queries only — safe in `prod-readonly`, `prod-canary`,
 * `staging-full`, and `local-full`.
 */
export class SupabaseClinicalVerifier {
  private readonly config: SimulatorConfig
  private readonly client: SupabaseClient | null

  constructor(config: SimulatorConfig, clientOverride?: SupabaseClient | null) {
    this.config = config
    if (clientOverride !== undefined) {
      this.client = clientOverride
    } else if (
      config.executionMode !== 'dry-run' &&
      config.endpoints.supabaseUrl &&
      (config.endpoints.supabaseServiceRoleKey || config.endpoints.supabaseAnonKey)
    ) {
      const key = config.endpoints.supabaseServiceRoleKey || config.endpoints.supabaseAnonKey
      this.client = createClient(config.endpoints.supabaseUrl, key, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    } else {
      this.client = null
    }
  }

  async verifyReadOnlyHealth(): Promise<SupabaseReadProbeResult> {
    if (this.config.executionMode === 'dry-run') {
      return {
        connected: true,
        mode: 'dry-run',
        tablesChecked: [
          'pharmacy_dispatch_requests',
          'pharmacy_dispatch_payments',
          'prescriptions',
          'memed_prescriptions',
          'medical_certificates',
        ],
        findings: { simulated: true },
      }
    }

    if (!this.client) {
      return {
        connected: false,
        mode: 'unconfigured',
        tablesChecked: [],
        findings: {},
        error: 'Supabase URL or API key not configured in environment.',
      }
    }

    const tables = [
      'pharmacy_dispatch_requests',
      'pharmacy_dispatch_payments',
      'prescriptions',
      'memed_prescriptions',
      'medical_certificates',
    ] as const

    const findings: Record<string, unknown> = {}
    for (const table of tables) {
      const { error } = await this.client.from(table).select('id', { count: 'exact', head: true })
      findings[table] = error ? { ok: false, code: error.code } : { ok: true }
    }

    const allOk = Object.values(findings).every(
      (entry) => typeof entry === 'object' && entry !== null && (entry as { ok?: boolean }).ok === true,
    )

    return {
      connected: allOk,
      mode: 'live-readonly',
      tablesChecked: [...tables],
      findings,
      ...(allOk ? {} : { error: 'One or more Supabase table health probes returned an error' }),
    }
  }

  async fetchDispatchRequestRecord(
    requestId: string,
  ): Promise<{
    readonly found: boolean
    readonly status?: string
    readonly doctorId?: string | null
    readonly careCountry?: string
    readonly paymentCount?: number
  }> {
    if (!this.client) return { found: false }

    const { data: req } = await this.client
      .from('pharmacy_dispatch_requests')
      .select('id, status, doctor_id, care_country')
      .eq('id', requestId)
      .maybeSingle()

    if (!req) return { found: false }

    const { count: paymentCount } = await this.client
      .from('pharmacy_dispatch_payments')
      .select('id', { count: 'exact', head: true })
      .eq('dispatch_request_id', requestId)
      .eq('status', 'approved')

    return {
      found: true,
      status: String((req as { status?: unknown }).status ?? ''),
      doctorId: ((req as { doctor_id?: string | null }).doctor_id ?? null),
      careCountry: String((req as { care_country?: unknown }).care_country ?? ''),
      paymentCount: paymentCount ?? 0,
    }
  }
}
