import { assertOperationAllowed } from '../engine/safety-guard'
import type { SimulatorConfig } from '../fixtures/config'
import type { ClinicalProviderName, FaultKind, InjectedFault } from './types'

export interface WireMockStubMapping {
  readonly id: string
  readonly provider: ClinicalProviderName
  readonly urlPathPattern: string
  readonly status: number
  readonly fixedDelayMilliseconds?: number
  readonly body: Record<string, unknown>
}

export class WireMockControlClient {
  private readonly config: SimulatorConfig
  private readonly activeFaults: InjectedFault[] = []
  private readonly stubs: WireMockStubMapping[] = []

  constructor(config: SimulatorConfig) {
    this.config = config
  }

  async injectFault(fault: InjectedFault): Promise<WireMockStubMapping> {
    assertOperationAllowed(this.config, 'inject_fault')

    const mapping = this.buildStubMapping(fault)
    this.activeFaults.push(fault)
    this.stubs.push(mapping)

    if (this.config.executionMode !== 'dry-run' && this.config.providerMode === 'wiremock') {
      const response = await fetch(`${this.config.endpoints.wiremockUrl}/__admin/mappings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          request: {
            urlPathPattern: mapping.urlPathPattern,
          },
          response: {
            status: mapping.status,
            ...(mapping.fixedDelayMilliseconds !== undefined
              ? { fixedDelayMilliseconds: mapping.fixedDelayMilliseconds }
              : {}),
            headers: { 'Content-Type': 'application/json' },
            jsonBody: mapping.body,
          },
        }),
      })

      if (!response.ok) {
        throw new Error(`WireMock mapping registration failed with HTTP ${response.status}`)
      }
    }

    return mapping
  }

  hasFault(provider: ClinicalProviderName | 'session', kind: FaultKind): boolean {
    return this.activeFaults.some((f) => f.provider === provider && f.kind === kind)
  }

  getActiveFaults(): readonly InjectedFault[] {
    return [...this.activeFaults]
  }

  async resetAll(): Promise<void> {
    this.activeFaults.length = 0
    this.stubs.length = 0
    if (this.config.executionMode !== 'dry-run' && this.config.providerMode === 'wiremock') {
      await fetch(`${this.config.endpoints.wiremockUrl}/__admin/reset`, {
        method: 'POST',
      }).catch(() => undefined)
    }
  }

  private buildStubMapping(fault: InjectedFault): WireMockStubMapping {
    const provider: ClinicalProviderName =
      fault.provider === 'session' ? 'mercadopago' : fault.provider
    const pathMap: Record<ClinicalProviderName, string> = {
      farmalink: '/farmalink/.*',
      memed: '/memed/.*',
      vidaas: '/vidaas/.*',
      mercadopago: '/mercadopago/.*',
    }

    if (fault.kind === 'provider_unavailable_503') {
      return {
        id: `stub-${provider}-503`,
        provider,
        urlPathPattern: pathMap[provider],
        status: 503,
        body: { error: 'provider_unavailable', injectedBy: 'clinical-simulator' },
      }
    }

    if (fault.kind === 'network_timeout') {
      return {
        id: `stub-${provider}-timeout`,
        provider,
        urlPathPattern: pathMap[provider],
        status: 504,
        fixedDelayMilliseconds: 15_000,
        body: { error: 'upstream_timeout', injectedBy: 'clinical-simulator' },
      }
    }

    if (fault.kind === 'signature_rejected') {
      return {
        id: `stub-${provider}-sig-rejected`,
        provider,
        urlPathPattern: pathMap[provider],
        status: 422,
        body: { status: 'rejected', signed: false, reason: 'doctor_rejected_vidaas_prompt' },
      }
    }

    return {
      id: `stub-${provider}-${fault.kind}`,
      provider,
      urlPathPattern: pathMap[provider],
      status: 200,
      body: { fault: fault.kind, injectedBy: 'clinical-simulator' },
    }
  }
}
