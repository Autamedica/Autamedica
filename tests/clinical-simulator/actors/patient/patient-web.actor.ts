import { randomUUID } from 'node:crypto'
import type { ClientHistoryView, DispatchRequestState } from '../../assertions/supabase-verifier'
import { assertOperationAllowed } from '../../engine/safety-guard'
import type { SyntheticIdentity } from '../../fixtures/synthetic-identities'
import type { ActorRuntimeContext, ClinicalActor } from '../types'

export class PatientWebActor implements ClinicalActor {
  readonly identity: SyntheticIdentity
  readonly tool = 'playwright' as const
  private readonly ctx: ActorRuntimeContext

  constructor(identity: SyntheticIdentity, ctx: ActorRuntimeContext) {
    this.identity = identity
    this.ctx = ctx
  }

  async registerAndOpenQrFlow(options: {
    readonly referralCode?: string
    readonly qrSourceCode?: string
    readonly amount: number
  }): Promise<{ readonly request: DispatchRequestState; readonly paymentStatus: string }> {
    assertOperationAllowed(this.ctx.config, 'enqueue_consultation', {
      actorEmail: this.identity.email,
    })

    const requestId = randomUUID()
    const patientDoc = this.identity.country === 'BR' ? this.identity.cpf ?? '' : this.identity.dni ?? ''

    const request = this.ctx.store.createDispatchRequest({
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
      channel: 'web',
      phase: 'intake',
      action: 'patient_web_qr_registered',
      status: 'completed',
      details: {
        requestId,
        portalUrl: this.ctx.config.endpoints.patientsUrl,
        referralCode: options.referralCode ?? 'JORDAN',
        careCountry: this.identity.country,
      },
    })

    const payment = await this.ctx.providers.mercadopago.createAndConfirmPayment({
      scenarioId: this.ctx.coordinator.scenarioId,
      dispatchRequestId: requestId,
      country: this.identity.country,
      amount: options.amount,
      payerEmail: this.identity.email,
    })

    this.ctx.store.recordPaymentIdempotent({
      id: payment.data.paymentId,
      dispatchRequestId: requestId,
      providerPaymentId: payment.data.providerPaymentId,
      status: payment.data.status,
      amount: payment.data.amount,
      currency: payment.data.currency,
      webhookDeliveries: 1,
    })

    const updated =
      this.ctx.store.updateDispatchStatus(
        requestId,
        payment.data.status === 'approved' ? 'searching' : 'pending_payment',
      ) ?? request

    this.ctx.coordinator.emit({
      actorId: this.identity.id,
      role: 'patient',
      channel: 'web',
      phase: 'payment',
      action: 'patient_web_payment_processed',
      status: 'completed',
      details: {
        requestId,
        paymentStatus: payment.data.status,
        currency: payment.data.currency,
      },
    })

    return { request: updated, paymentStatus: payment.data.status }
  }

  async recoverSessionViaQueueApi(requestId: string): Promise<DispatchRequestState | null> {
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
      channel: 'web',
      phase: 'recovery',
      action: 'patient_web_queue_recovered',
      status: recovered ? 'completed' : 'failed',
      details: {
        endpoint: '/api/pharmacy/dispatch/recover-queue',
        requestId,
        recovered: Boolean(recovered),
      },
    })

    return recovered
  }

  async inspectWebHistory(): Promise<ClientHistoryView> {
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
      channel: 'web',
      phase: 'verification',
      action: 'web_history_verified',
      status: 'completed',
      details: {
        portalUrl: this.ctx.config.endpoints.patientsUrl,
        consultationsVisible: reqs.length,
        documentsVisible: docs.length,
      },
    })

    return {
      channel: 'web',
      consultationIds: reqs,
      documentIds: docs.map((d) => d.id),
      documentStatuses: statuses,
    }
  }

  async teardown(): Promise<void> {
    // Playwright browser contexts are closed by lifecycle cleanup when live browser is used.
  }
}
