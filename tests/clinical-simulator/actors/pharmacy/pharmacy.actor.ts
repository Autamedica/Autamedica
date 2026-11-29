import type {
  ClinicalDocumentState,
  PharmacyValidationState,
} from '../../assertions/supabase-verifier'
import type { SyntheticIdentity } from '../../fixtures/synthetic-identities'
import type { ActorRuntimeContext, ClinicalActor } from '../types'

export class PharmacyActor implements ClinicalActor {
  readonly identity: SyntheticIdentity
  readonly tool = 'api' as const
  private readonly ctx: ActorRuntimeContext

  constructor(identity: SyntheticIdentity, ctx: ActorRuntimeContext) {
    this.identity = identity
    this.ctx = ctx
  }

  async validatePrescription(document: ClinicalDocumentState): Promise<PharmacyValidationState> {
    let verificationValid = false

    if (document.careCountry === 'AR' && document.cuir) {
      const outcome = await this.ctx.providers.farmalink.verifyCuirPublic(document.cuir, {
        expectedPatientId: document.patientId,
        simulatedRecord: {
          prescriptionId: document.id,
          cuir: document.cuir,
          status: document.registeredAsSigned ? 'active' : 'failed',
          provider: 'farmalink',
          jurisdiction: 'AR',
          patientId: document.patientId,
          doctorId: document.doctorId,
          medicationName: 'Amoxicilina 500mg',
          qrCodeContent: `${this.ctx.config.endpoints.webUrl}/verify/${document.cuir}`,
        },
      })
      verificationValid = outcome.ok && outcome.data.valid
    } else if (document.careCountry === 'BR') {
      verificationValid =
        document.registeredAsSigned &&
        document.publiclyVerifiable &&
        document.signatureStatus === 'signed'
    }

    const state: PharmacyValidationState = {
      pharmacyCode: this.identity.pharmacyCode ?? 'FARM-SIM-01',
      receivedDocumentId: document.id,
      receivedCuir: document.cuir ?? null,
      receivedPatientId: document.patientId,
      verificationValid,
      country: this.identity.country,
    }

    this.ctx.coordinator.emit({
      actorId: this.identity.id,
      role: 'pharmacy',
      channel: 'api',
      phase: 'pharmacy_validation',
      action: verificationValid ? 'pharmacy_validated_prescription' : 'pharmacy_rejected_document',
      status: verificationValid ? 'completed' : 'warning',
      details: {
        pharmacyCode: state.pharmacyCode,
        documentId: document.id,
        cuir: state.receivedCuir,
        verificationValid,
      },
    })

    return state
  }

  async teardown(): Promise<void> {
    // No persistent session to close
  }
}
