import { randomUUID } from 'node:crypto'
import type { ClientHistoryView, DispatchRequestState } from '../../assertions/supabase-verifier'
import { assertOperationAllowed } from '../../engine/safety-guard'
import type { SyntheticIdentity } from '../../fixtures/synthetic-identities'
import type { ActorRuntimeContext, ClinicalActor } from '../types'

export class PatientAndroidActor implements ClinicalActor {
  readonly identity: SyntheticIdentity
  readonly tool: 'maestro' | 'companion-bridge'
  private readonly ctx: ActorRuntimeContext

  constructor(identity: SyntheticIdentity, ctx: ActorRuntimeContext) {
    this.identity = identity
    this.tool = ctx.androidDriver.kind === 'companion-bridge' ? 'companion-bridge' : 'maestro'
    this.ctx = ctx
  }

  async authenticate(): Promise<{ readonly ok: boolean; readonly driver: string }> {
    const start = Date.now()
    const result = await this.ctx.androidDriver.runFlow('patient-login', {
      SCENARIO_ID: this.ctx.coordinator.scenarioId,
      PATIENT_EMAIL: this.identity.email,
      PATIENT_PASSWORD: process.env.SIM_CANARY_PATIENT_PASSWORD || 'SimPlaceholderPass1!',
    })

    this.ctx.coordinator.emit({
      actorId: this.identity.id,
      role: 'patient',
      channel: 'android',
      phase: 'authentication',
      action: 'patient_android_authenticated',
      status: result.ok ? 'completed' : 'failed',
      durationMs: Date.now() - start,
      details: {
        driver: result.driver,
        country: this.identity.country,
        canary: this.identity.canaryTagged,
      },
    })

    return { ok: result.ok, driver: result.driver }
  }

  async submitPharmacyQrDispatch(options: {
    readonly referralCode?: string
    readonly qrSourceCode?: string
    readonly symptomSummary: string
    readonly amount: number
  }): Promise<{ readonly request: DispatchRequestState; readonly paymentStatus: string }> {
    assertOperationAllowed(this.ctx.config, 'enqueue_consultation', {
      actorEmail: this.identity.email,
    })

    const start = Date.now()
    const patientDoc = this.identity.country === 'BR' ? this.identity.cpf ?? '' : this.identity.dni ?? ''

    await this.ctx.androidDriver.runFlow('patient-pharmacy-qr-intake', {
      SCENARIO_ID: this.ctx.coordinator.scenarioId,
      PATIENT_DOCUMENT: patientDoc,
      PATIENT_PHONE: this.identity.phone,
      CARE_COUNTRY: this.identity.country,
    })

    const requestId = randomUUID()
    const request: DispatchRequestState = this.ctx.store.createDispatchRequest({
      id: requestId,
      scenarioId: this.ctx.coordinator.scenarioId,
      correlationId: this.ctx.coordinator.correlationId,
      patientId: this.identity.id,
      patientDocument: patientDoc,
      patientPhone: this.identity.phone,
      careCountry: this.identity.country,
      status: 'pending_payment',
      assignedDoctorId: null,
      assignedDoctorIdsHistory: [],
      cloudflareRoomId: null,
      hasRecoverySessionToken: true,
      recoveryAttemptsSucceeded: 0,
    })

    this.ctx.coordinator.emit({
      actorId: this.identity.id,
      role: 'patient',
      channel: 'android',
      phase: 'intake',
      action: 'pharmacy_dispatch_requested',
      status: 'completed',
      durationMs: Date.now() - start,
      details: {
        requestId,
        careCountry: this.identity.country,
        referralCode: options.referralCode ?? 'JORDAN',
        qrSourceCode: options.qrSourceCode ?? 'QR-SIM-EXPRESS',
      },
    })

    const paymentOutcome = await this.ctx.providers.mercadopago.createAndConfirmPayment({
      scenarioId: this.ctx.coordinator.scenarioId,
      dispatchRequestId: requestId,
      country: this.identity.country,
      amount: options.amount,
      payerEmail: this.identity.email,
    })

    this.ctx.store.recordPaymentIdempotent({
      id: paymentOutcome.data.paymentId,
      dispatchRequestId: requestId,
      providerPaymentId: paymentOutcome.data.providerPaymentId,
      status: paymentOutcome.data.status,
      amount: paymentOutcome.data.amount,
      currency: paymentOutcome.data.currency,
      webhookDeliveries: 1,
    })

    const nextStatus = paymentOutcome.data.status === 'approved' ? 'searching' : 'pending_payment'
    const updated = this.ctx.store.updateDispatchStatus(requestId, nextStatus) ?? request

    this.ctx.coordinator.emit({
      actorId: this.identity.id,
      role: 'patient',
      channel: 'android',
      phase: 'payment',
      action:
        paymentOutcome.data.status === 'approved'
          ? 'test_payment_confirmed_and_enqueued'
          : 'test_payment_pending',
      status: 'completed',
      details: {
        requestId,
        providerPaymentId: paymentOutcome.data.providerPaymentId,
        paymentStatus: paymentOutcome.data.status,
        currency: paymentOutcome.data.currency,
        queueStatus: updated.status,
      },
    })

    return { request: updated, paymentStatus: paymentOutcome.data.status }
  }

  async recoverLostSession(requestId: string): Promise<DispatchRequestState | null> {
    const existing = this.ctx.store.getDispatchRequest(requestId)
    const recovered =
      existing && existing.hasRecoverySessionToken && existing.status !== 'cancelled'
        ? this.ctx.store.updateDispatchStatus(requestId, existing.status, {
            recoveryAttemptsSucceeded: existing.recoveryAttemptsSucceeded + 1,
          })
        : null

    this.ctx.coordinator.emit({
      actorId: this.identity.id,
      role: 'patient',
      channel: 'android',
      phase: 'recovery',
      action: 'guest_queue_session_recovered',
      status: recovered ? 'completed' : 'failed',
      details: {
        requestId,
        recovered: Boolean(recovered),
        preservedStatus: recovered?.status ?? null,
      },
    })

    return recovered
  }

  async inspectClinicalHistory(expectedDocRef?: string): Promise<ClientHistoryView> {
    await this.ctx.androidDriver.runFlow('patient-verify-history', {
      SCENARIO_ID: this.ctx.coordinator.scenarioId,
      EXPECTED_DOCUMENT_REF: expectedDocRef ?? '',
    })

    const docs = this.ctx.store.getDocumentsByPatient(this.identity.id)
    const reqs = Array.from(
      new Set(
        this.ctx.coordinator
          .getTimeline()
          .map((e) => (typeof e.details.requestId === 'string' ? e.details.requestId : null))
          .filter((id): id is string => id !== null),
      ),
    )

    const statuses: Record<string, string> = {}
    for (const doc of docs) {
      statuses[doc.id] = doc.signatureStatus
    }

    this.ctx.coordinator.emit({
      actorId: this.identity.id,
      role: 'patient',
      channel: 'android',
      phase: 'verification',
      action: 'android_history_verified',
      status: 'completed',
      details: {
        consultationsVisible: reqs.length,
        documentsVisible: docs.length,
        driver: this.ctx.androidDriver.kind,
      },
    })

    return {
      channel: 'android',
      consultationIds: reqs,
      documentIds: docs.map((d) => d.id),
      documentStatuses: statuses,
    }
  }

  async teardown(): Promise<void> {
    await this.ctx.androidDriver.teardown()
  }
}
