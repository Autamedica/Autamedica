import { createHash } from 'node:crypto'
import type { ClinicalDocumentState } from '../../assertions/supabase-verifier'
import { assertOperationAllowed } from '../../engine/safety-guard'
import type { SyntheticIdentity } from '../../fixtures/synthetic-identities'
import type { MemedDocumentCategory } from '../../providers/memed/memed.adapter'
import type { ActorRuntimeContext, ClinicalActor } from '../types'

export class DoctorWebActor implements ClinicalActor {
  readonly identity: SyntheticIdentity
  readonly tool = 'playwright' as const
  private readonly ctx: ActorRuntimeContext

  constructor(identity: SyntheticIdentity, ctx: ActorRuntimeContext) {
    this.identity = identity
    this.ctx = ctx
  }

  async claimConsultation(requestId: string): Promise<{
    readonly claimed: boolean
    readonly code: 'CLAIMED' | 'CONFLICT' | 'NOT_FOUND'
    readonly roomId: string | null
  }> {
    assertOperationAllowed(this.ctx.config, 'claim_consultation', {
      actorEmail: this.identity.email,
    })

    const result = this.ctx.store.claimDispatchRequest(requestId, this.identity.id)

    this.ctx.coordinator.emit({
      actorId: this.identity.id,
      role: 'doctor',
      channel: 'web',
      phase: 'assignment',
      action: result.ok ? 'doctor_web_claimed_consultation' : 'doctor_web_claim_conflict',
      status: result.ok ? 'completed' : 'warning',
      details: {
        endpoint: '/api/pharmacy/dispatch/claim',
        requestId,
        code: result.code,
        roomId: result.request?.cloudflareRoomId ?? null,
        doctorLicense: `${this.identity.licenseType ?? 'MN'}:${this.identity.licenseNumber ?? 'N/A'}`,
      },
    })

    return {
      claimed: result.ok,
      code: result.code,
      roomId: result.request?.cloudflareRoomId ?? null,
    }
  }

  async conductTeleconsultation(requestId: string): Promise<{ readonly completed: boolean }> {
    const started = this.ctx.store.updateDispatchStatus(requestId, 'in_call')
    this.ctx.coordinator.emit({
      actorId: this.identity.id,
      role: 'doctor',
      channel: 'web',
      phase: 'teleconsultation',
      action: 'teleconsultation_started',
      status: started ? 'completed' : 'failed',
      details: {
        requestId,
        roomId: started?.cloudflareRoomId ?? null,
        portalUrl: this.ctx.config.endpoints.doctorsUrl,
      },
    })

    const finished = this.ctx.store.updateDispatchStatus(requestId, 'completed')
    this.ctx.coordinator.emit({
      actorId: this.identity.id,
      role: 'doctor',
      channel: 'web',
      phase: 'teleconsultation',
      action: 'teleconsultation_persisted',
      status: finished ? 'completed' : 'failed',
      details: {
        requestId,
        finalStatus: finished?.status ?? 'missing',
      },
    })

    return { completed: Boolean(finished) }
  }

  async issueArgentinaFarmalinkPrescription(input: {
    readonly patientId: string
    readonly patientDni: string
    readonly medicationName: string
    readonly dosage: string
  }): Promise<{ readonly ok: boolean; readonly document: ClinicalDocumentState | null }> {
    const outcome = await this.ctx.providers.farmalink.issuePrescription({
      scenarioId: this.ctx.coordinator.scenarioId,
      correlationId: this.ctx.coordinator.correlationId,
      patientId: input.patientId,
      patientDni: input.patientDni,
      doctorId: this.identity.id,
      doctorLicense: `${this.identity.licenseType ?? 'MN'}-${this.identity.licenseNumber ?? '0'}`,
      medicationName: input.medicationName,
      dosage: input.dosage,
    })

    const doc: ClinicalDocumentState = {
      id: outcome.data.prescriptionId,
      patientId: input.patientId,
      doctorId: this.identity.id,
      careCountry: 'AR',
      documentKind: 'prescription',
      storedTable: 'prescriptions',
      provider: 'farmalink',
      ...(outcome.data.cuir ? { cuir: outcome.data.cuir } : {}),
      rawCategory: 'receta',
      signatureStatus: outcome.ok ? 'signed' : 'failed',
      registeredAsSigned: outcome.ok,
      publiclyVerifiable: outcome.ok,
    }

    this.ctx.store.addDocument(doc)

    this.ctx.coordinator.emit({
      actorId: this.identity.id,
      role: 'doctor',
      channel: 'web',
      phase: 'documentation',
      action: outcome.ok ? 'ar_farmalink_prescription_issued' : 'ar_farmalink_issue_failed',
      status: outcome.ok ? 'completed' : 'failed',
      details: {
        prescriptionId: doc.id,
        cuir: doc.cuir ?? null,
        statusCode: outcome.statusCode,
        provider: 'farmalink',
      },
    })

    return { ok: outcome.ok, document: doc }
  }

  async issueBrazilMemedDocumentWithVidaas(input: {
    readonly patientId: string
    readonly patientCpf: string
    readonly category: MemedDocumentCategory
    readonly title: string
  }): Promise<{ readonly ok: boolean; readonly document: ClinicalDocumentState }> {
    const memedOutcome = await this.ctx.providers.memed.createDocument({
      scenarioId: this.ctx.coordinator.scenarioId,
      correlationId: this.ctx.coordinator.correlationId,
      patientId: input.patientId,
      patientCpf: input.patientCpf,
      doctorId: this.identity.id,
      doctorCrm: this.identity.licenseNumber ?? '000000',
      ufBrazil: this.identity.ufBrazil ?? 'SP',
      category: input.category,
      title: input.title,
    })

    if (!memedOutcome.ok) {
      const failedDoc: ClinicalDocumentState = {
        id: memedOutcome.data.memedPrescriptionId,
        patientId: input.patientId,
        doctorId: this.identity.id,
        careCountry: 'BR',
        documentKind: input.category === 'atestado' ? 'certificate' : 'prescription',
        storedTable: memedOutcome.data.storedTable,
        provider: 'memed',
        externalRef: memedOutcome.data.externalUuid,
        rawCategory: memedOutcome.data.rawMemedType,
        signatureStatus: 'failed',
        registeredAsSigned: false,
        publiclyVerifiable: false,
      }
      this.ctx.store.addDocument(failedDoc)
      this.ctx.coordinator.emit({
        actorId: this.identity.id,
        role: 'doctor',
        channel: 'web',
        phase: 'documentation',
        action: 'br_memed_creation_failed',
        status: 'failed',
        details: {
          documentId: failedDoc.id,
          category: input.category,
          statusCode: memedOutcome.statusCode,
        },
      })
      return { ok: false, document: failedDoc }
    }

    const docHash = createHash('sha256')
      .update(`${memedOutcome.data.externalUuid}:${input.patientId}:${input.title}`)
      .digest('hex')

    const vidaasOutcome = await this.ctx.providers.vidaas.signDocument({
      documentId: memedOutcome.data.memedPrescriptionId,
      doctorId: this.identity.id,
      doctorCrm: this.identity.licenseNumber ?? '000000',
      documentHash: docHash,
    })

    const doc: ClinicalDocumentState = {
      id: memedOutcome.data.memedPrescriptionId,
      patientId: input.patientId,
      doctorId: this.identity.id,
      careCountry: 'BR',
      documentKind: input.category === 'atestado' ? 'certificate' : 'prescription',
      storedTable: memedOutcome.data.storedTable,
      provider: 'memed',
      externalRef: memedOutcome.data.externalUuid,
      rawCategory: memedOutcome.data.rawMemedType,
      signatureStatus: vidaasOutcome.data.status,
      registeredAsSigned: vidaasOutcome.data.signed,
      publiclyVerifiable: vidaasOutcome.data.publiclyVerifiable,
    }

    this.ctx.store.addDocument(doc)

    this.ctx.coordinator.emit({
      actorId: this.identity.id,
      role: 'doctor',
      channel: 'web',
      phase: 'signature',
      action: vidaasOutcome.ok
        ? 'br_vidaas_document_signed'
        : 'br_vidaas_signature_rejected_or_failed',
      status: vidaasOutcome.ok ? 'completed' : 'warning',
      details: {
        documentId: doc.id,
        category: input.category,
        storedTable: doc.storedTable,
        signatureStatus: doc.signatureStatus,
        registeredAsSigned: doc.registeredAsSigned,
      },
    })

    return { ok: vidaasOutcome.ok, document: doc }
  }

  async teardown(): Promise<void> {
    // Playwright browser context cleanup hook
  }
}
