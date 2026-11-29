import { randomUUID } from 'node:crypto'
import { assertOperationAllowed } from '../../engine/safety-guard'
import type { SimulatorConfig } from '../../fixtures/config'
import type { ProviderCallOutcome } from '../types'
import type { WireMockControlClient } from '../wiremock-client'

export type MemedDocumentCategory = 'prescription' | 'atestado'

export interface MemedDocumentIssueInput {
  readonly scenarioId: string
  readonly correlationId: string
  readonly patientId: string
  readonly patientCpf: string
  readonly doctorId: string
  readonly doctorCrm: string
  readonly ufBrazil: string
  readonly category: MemedDocumentCategory
  readonly title: string
}

export interface MemedDocumentRecord {
  readonly memedPrescriptionId: string
  readonly externalUuid: string
  readonly category: MemedDocumentCategory
  readonly rawMemedType: 'receita' | 'atestado'
  readonly storedTable: 'memed_prescriptions' | 'medical_certificates'
  readonly status: 'draft' | 'signed' | 'rejected' | 'provider_unavailable'
  readonly signed: boolean
  readonly provider: 'memed'
  readonly jurisdiction: 'BR'
  readonly patientId: string
  readonly doctorId: string
  readonly digitalLinkUrl: string | null
}

export class MemedProviderAdapter {
  private readonly config: SimulatorConfig
  private readonly wiremock: WireMockControlClient

  constructor(config: SimulatorConfig, wiremock: WireMockControlClient) {
    this.config = config
    this.wiremock = wiremock
  }

  /**
   * Classifies Memed payload category ensuring an `atestado` (medical certificate)
   * is NEVER stored as a prescription (`memed_prescriptions`), mirroring
   * `apps/web/src/pages/api/doctors/prescriptions/memed-event.ts`.
   */
  classifyStorageTarget(rawType: string): {
    readonly category: MemedDocumentCategory
    readonly storedTable: 'memed_prescriptions' | 'medical_certificates'
  } {
    const normalized = rawType.trim().toLowerCase()
    if (
      normalized.includes('atestado') ||
      normalized.includes('certificado') ||
      normalized.includes('afastamento')
    ) {
      return {
        category: 'atestado',
        storedTable: 'medical_certificates',
      }
    }
    return {
      category: 'prescription',
      storedTable: 'memed_prescriptions',
    }
  }

  async createDocument(
    input: MemedDocumentIssueInput,
  ): Promise<ProviderCallOutcome<MemedDocumentRecord>> {
    assertOperationAllowed(
      this.config,
      input.category === 'atestado' ? 'issue_certificate' : 'issue_prescription_memed',
    )

    if (this.wiremock.hasFault('memed', 'provider_unavailable_503')) {
      return {
        ok: false,
        provider: 'memed',
        jurisdiction: 'BR',
        mode: this.config.executionMode === 'dry-run' ? 'dry-run' : 'wiremock',
        statusCode: 503,
        data: {
          memedPrescriptionId: randomUUID(),
          externalUuid: randomUUID(),
          category: input.category,
          rawMemedType: input.category === 'atestado' ? 'atestado' : 'receita',
          storedTable:
            input.category === 'atestado' ? 'medical_certificates' : 'memed_prescriptions',
          status: 'provider_unavailable',
          signed: false,
          provider: 'memed',
          jurisdiction: 'BR',
          patientId: input.patientId,
          doctorId: input.doctorId,
          digitalLinkUrl: null,
        },
        error: 'Memed API unavailable (503 fault injected)',
      }
    }

    const rawMemedType = input.category === 'atestado' ? 'atestado' : 'receita'
    const classification = this.classifyStorageTarget(rawMemedType)
    const externalUuid = randomUUID()

    return {
      ok: true,
      provider: 'memed',
      jurisdiction: 'BR',
      mode: this.config.executionMode === 'dry-run' ? 'dry-run' : 'sandbox',
      statusCode: 201,
      data: {
        memedPrescriptionId: randomUUID(),
        externalUuid,
        category: classification.category,
        rawMemedType,
        storedTable: classification.storedTable,
        status: 'draft',
        signed: false,
        provider: 'memed',
        jurisdiction: 'BR',
        patientId: input.patientId,
        doctorId: input.doctorId,
        digitalLinkUrl: `https://sandbox.memed.com.br/documentos/${externalUuid}`,
      },
    }
  }
}
