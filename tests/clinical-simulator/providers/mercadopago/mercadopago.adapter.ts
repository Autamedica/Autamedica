import { randomUUID } from 'node:crypto'
import { assertOperationAllowed } from '../../engine/safety-guard'
import type { CountryCode, SimulatorConfig } from '../../fixtures/config'
import type { ProviderCallOutcome } from '../types'
import type { WireMockControlClient } from '../wiremock-client'

export interface MercadoPagoCheckoutInput {
  readonly scenarioId: string
  readonly dispatchRequestId: string
  readonly country: CountryCode
  readonly amount: number
  readonly payerEmail: string
}

export interface MercadoPagoPaymentRecord {
  readonly paymentId: string
  readonly providerPaymentId: string
  readonly dispatchRequestId: string
  readonly currency: 'ARS' | 'BRL'
  readonly amount: number
  readonly status: 'approved' | 'pending' | 'rejected'
  readonly idempotentReplayCount: number
}

export class MercadoPagoProviderAdapter {
  private readonly config: SimulatorConfig
  private readonly wiremock: WireMockControlClient
  private readonly processedWebhookKeys = new Map<string, MercadoPagoPaymentRecord>()

  constructor(config: SimulatorConfig, wiremock: WireMockControlClient) {
    this.config = config
    this.wiremock = wiremock
  }

  async createAndConfirmPayment(
    input: MercadoPagoCheckoutInput,
  ): Promise<ProviderCallOutcome<MercadoPagoPaymentRecord>> {
    assertOperationAllowed(this.config, 'process_payment', { actorEmail: input.payerEmail })

    const currency: 'ARS' | 'BRL' = input.country === 'BR' ? 'BRL' : 'ARS'
    const isPending = this.wiremock.hasFault('mercadopago', 'payment_pending')
    const reqSuffix = input.dispatchRequestId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12)
    const providerPaymentId = `mp_sim_${input.scenarioId.replace(/[^a-zA-Z0-9]/g, '')}_${reqSuffix}`

    const record: MercadoPagoPaymentRecord = {
      paymentId: randomUUID(),
      providerPaymentId,
      dispatchRequestId: input.dispatchRequestId,
      currency,
      amount: input.amount,
      status: isPending ? 'pending' : 'approved',
      idempotentReplayCount: 0,
    }

    this.processedWebhookKeys.set(providerPaymentId, record)

    return {
      ok: true,
      provider: 'mercadopago',
      jurisdiction: input.country,
      mode: this.config.executionMode === 'dry-run' ? 'dry-run' : 'sandbox',
      statusCode: 200,
      data: record,
    }
  }

  /**
   * Replays an identical webhook notification to validate idempotency:
   * must NOT create a second charge or duplicate approved payment record.
   */
  async deliverWebhook(input: {
    readonly providerPaymentId: string
    readonly country: CountryCode
    readonly eventType: 'payment'
    readonly targetStatus?: 'approved' | 'rejected'
  }): Promise<
    ProviderCallOutcome<{
      readonly received: boolean
      readonly ignoredDuplicate: boolean
      readonly payment: MercadoPagoPaymentRecord | null
    }>
  > {
    assertOperationAllowed(this.config, 'emit_webhook')

    const existing = this.processedWebhookKeys.get(input.providerPaymentId)
    if (!existing) {
      return {
        ok: false,
        provider: 'mercadopago',
        jurisdiction: input.country,
        mode: this.config.executionMode === 'dry-run' ? 'dry-run' : 'sandbox',
        statusCode: 404,
        data: { received: false, ignoredDuplicate: false, payment: null },
        error: `Unknown providerPaymentId '${input.providerPaymentId}'`,
      }
    }

    const wasAlreadyApproved = existing.status === 'approved'
    const nextStatus =
      wasAlreadyApproved
        ? 'approved'
        : (input.targetStatus ?? existing.status)
    const updated: MercadoPagoPaymentRecord = {
      ...existing,
      status: nextStatus,
      idempotentReplayCount: existing.idempotentReplayCount + 1,
    }
    this.processedWebhookKeys.set(input.providerPaymentId, updated)

    return {
      ok: true,
      provider: 'mercadopago',
      jurisdiction: input.country,
      mode: this.config.executionMode === 'dry-run' ? 'dry-run' : 'sandbox',
      statusCode: 200,
      data: {
        received: true,
        ignoredDuplicate: wasAlreadyApproved && updated.idempotentReplayCount >= 1,
        payment: updated,
      },
    }
  }
}
