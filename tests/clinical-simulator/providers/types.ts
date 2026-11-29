import type { CountryCode } from '../fixtures/config'

export type ClinicalProviderName = 'farmalink' | 'memed' | 'vidaas' | 'mercadopago'

export type FaultKind =
  | 'provider_unavailable_503'
  | 'network_timeout'
  | 'duplicate_webhook'
  | 'signature_rejected'
  | 'payment_pending'
  | 'session_expired'

export interface InjectedFault {
  readonly provider: ClinicalProviderName | 'session'
  readonly kind: FaultKind
  readonly description: string
}

export interface ProviderCallOutcome<TData = Record<string, unknown>> {
  readonly ok: boolean
  readonly provider: ClinicalProviderName
  readonly jurisdiction: CountryCode
  readonly mode: 'dry-run' | 'sandbox' | 'wiremock' | 'readonly'
  readonly statusCode: number
  readonly data: TData
  readonly error?: string
}
