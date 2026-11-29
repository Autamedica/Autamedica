import { randomUUID } from 'node:crypto'
import { assertOperationAllowed } from '../../engine/safety-guard'
import type { SimulatorConfig } from '../../fixtures/config'
import type { ProviderCallOutcome } from '../types'
import type { WireMockControlClient } from '../wiremock-client'

export interface FarmalinkPrescriptionIssueInput {
  readonly scenarioId: string
  readonly correlationId: string
  readonly patientId: string
  readonly patientDni: string
  readonly doctorId: string
  readonly doctorLicense: string
  readonly medicationName: string
  readonly dosage: string
}

export interface FarmalinkPrescriptionRecord {
  readonly prescriptionId: string
  readonly cuir: string
  readonly status: 'active' | 'pending_retry' | 'failed'
  readonly provider: 'farmalink'
  readonly jurisdiction: 'AR'
  readonly patientId: string
  readonly doctorId: string
  readonly medicationName: string
  readonly qrCodeContent: string
}

export interface CuirVerificationResult {
  readonly valid: boolean
  readonly cuir: string
  readonly documentType: 'prescription' | 'certificate' | 'unknown'
  readonly status: string
  readonly patientId?: string
}

export class FarmalinkProviderAdapter {
  private readonly config: SimulatorConfig
  private readonly wiremock: WireMockControlClient

  constructor(config: SimulatorConfig, wiremock: WireMockControlClient) {
    this.config = config
    this.wiremock = wiremock
  }

  async issuePrescription(
    input: FarmalinkPrescriptionIssueInput,
  ): Promise<ProviderCallOutcome<FarmalinkPrescriptionRecord>> {
    assertOperationAllowed(this.config, 'issue_prescription_farmalink')

    if (this.wiremock.hasFault('farmalink', 'provider_unavailable_503')) {
      return {
        ok: false,
        provider: 'farmalink',
        jurisdiction: 'AR',
        mode: this.config.executionMode === 'dry-run' ? 'dry-run' : 'wiremock',
        statusCode: 503,
        data: {
          prescriptionId: randomUUID(),
          cuir: '',
          status: 'pending_retry',
          provider: 'farmalink',
          jurisdiction: 'AR',
          patientId: input.patientId,
          doctorId: input.doctorId,
          medicationName: input.medicationName,
          qrCodeContent: '',
        },
        error: 'Farmalink provider returned 503 Service Unavailable (fault injected)',
      }
    }

    const suffix = input.scenarioId.replace(/[^0-9]/g, '').slice(-6) || '000001'
    const cuir = `CUIR-AR-${suffix}-${randomUUID().slice(0, 6).toUpperCase()}`
    const prescriptionId = randomUUID()

    return {
      ok: true,
      provider: 'farmalink',
      jurisdiction: 'AR',
      mode: this.config.executionMode === 'dry-run' ? 'dry-run' : 'sandbox',
      statusCode: 201,
      data: {
        prescriptionId,
        cuir,
        status: 'active',
        provider: 'farmalink',
        jurisdiction: 'AR',
        patientId: input.patientId,
        doctorId: input.doctorId,
        medicationName: input.medicationName,
        qrCodeContent: `${this.config.endpoints.webUrl}/verify/${cuir}`,
      },
    }
  }

  /**
   * Read-only public CUIR verification against `/api/verify/:cuir`.
   * Safe in all environments including `prod-readonly`.
   */
  async verifyCuirPublic(
    cuir: string,
    options?: { readonly expectedPatientId?: string; readonly simulatedRecord?: FarmalinkPrescriptionRecord },
  ): Promise<ProviderCallOutcome<CuirVerificationResult>> {
    assertOperationAllowed(this.config, 'read_only_probe')

    if (this.config.executionMode === 'dry-run') {
      const valid = Boolean(
        cuir &&
          options?.simulatedRecord?.cuir === cuir &&
          options.simulatedRecord.status === 'active',
      )
      return {
        ok: true,
        provider: 'farmalink',
        jurisdiction: 'AR',
        mode: 'dry-run',
        statusCode: 200,
        data: {
          valid,
          cuir,
          documentType: valid ? 'prescription' : 'unknown',
          status: valid ? 'active' : 'not_found',
          ...(options?.expectedPatientId ? { patientId: options.expectedPatientId } : {}),
        },
      }
    }

    const url = `${this.config.endpoints.webUrl.replace(/\/+$/, '')}/api/verify/${encodeURIComponent(cuir)}`
    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    })

    const body = (await response.json().catch(() => ({}))) as {
      data?: {
        valid?: boolean
        documentType?: string
        prescription?: { status?: string } | null
        certificate?: { status?: string } | null
      }
      valid?: boolean
      documentType?: string
    }

    const payload = body.data ?? body
    const docType =
      payload.documentType === 'certificate'
        ? 'certificate'
        : payload.valid
          ? 'prescription'
          : 'unknown'

    return {
      ok: response.ok,
      provider: 'farmalink',
      jurisdiction: 'AR',
      mode: 'readonly',
      statusCode: response.status,
      data: {
        valid: Boolean(payload.valid),
        cuir,
        documentType: docType,
        status: payload.valid ? 'verified' : 'invalid',
      },
    }
  }
}
