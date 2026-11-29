import { createHash, randomUUID } from 'node:crypto'
import { assertOperationAllowed } from '../../engine/safety-guard'
import type { SimulatorConfig } from '../../fixtures/config'
import type { ProviderCallOutcome } from '../types'
import type { WireMockControlClient } from '../wiremock-client'

export interface VidaasSignatureRequest {
  readonly documentId: string
  readonly doctorId: string
  readonly doctorCrm: string
  readonly documentHash: string
}

export interface VidaasSignatureResult {
  readonly signatureId: string
  readonly documentId: string
  readonly status: 'signed' | 'rejected' | 'failed'
  readonly signed: boolean
  readonly publiclyVerifiable: boolean
  readonly signatureHash: string | null
  readonly verifiedAt: string | null
  readonly provider: 'vidaas'
  readonly jurisdiction: 'BR'
}

export class VidaasProviderAdapter {
  private readonly config: SimulatorConfig
  private readonly wiremock: WireMockControlClient

  constructor(config: SimulatorConfig, wiremock: WireMockControlClient) {
    this.config = config
    this.wiremock = wiremock
  }

  async signDocument(
    input: VidaasSignatureRequest,
  ): Promise<ProviderCallOutcome<VidaasSignatureResult>> {
    assertOperationAllowed(this.config, 'sign_document_vidaas')

    if (this.wiremock.hasFault('vidaas', 'signature_rejected')) {
      return {
        ok: false,
        provider: 'vidaas',
        jurisdiction: 'BR',
        mode: this.config.executionMode === 'dry-run' ? 'dry-run' : 'wiremock',
        statusCode: 422,
        data: {
          signatureId: randomUUID(),
          documentId: input.documentId,
          status: 'rejected',
          signed: false,
          publiclyVerifiable: false,
          signatureHash: null,
          verifiedAt: null,
          provider: 'vidaas',
          jurisdiction: 'BR',
        },
        error: 'VIDaaS signature rejected by prescriber (fail-closed: document remains unsigned)',
      }
    }

    if (this.wiremock.hasFault('vidaas', 'provider_unavailable_503')) {
      return {
        ok: false,
        provider: 'vidaas',
        jurisdiction: 'BR',
        mode: this.config.executionMode === 'dry-run' ? 'dry-run' : 'wiremock',
        statusCode: 503,
        data: {
          signatureId: randomUUID(),
          documentId: input.documentId,
          status: 'failed',
          signed: false,
          publiclyVerifiable: false,
          signatureHash: null,
          verifiedAt: null,
          provider: 'vidaas',
          jurisdiction: 'BR',
        },
        error: 'VIDaaS provider unavailable (503)',
      }
    }

    const signatureHash = createHash('sha256')
      .update(`${input.documentId}:${input.doctorCrm}:${input.documentHash}`)
      .digest('hex')

    return {
      ok: true,
      provider: 'vidaas',
      jurisdiction: 'BR',
      mode: this.config.executionMode === 'dry-run' ? 'dry-run' : 'sandbox',
      statusCode: 200,
      data: {
        signatureId: randomUUID(),
        documentId: input.documentId,
        status: 'signed',
        signed: true,
        publiclyVerifiable: true,
        signatureHash,
        verifiedAt: new Date().toISOString(),
        provider: 'vidaas',
        jurisdiction: 'BR',
      },
    }
  }
}
