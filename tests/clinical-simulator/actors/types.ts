import type { AndroidDriver } from '../android/driver'
import type {
  InMemoryClinicalStateStore,
  SupabaseClinicalVerifier,
} from '../assertions/supabase-verifier'
import type { EventCoordinator } from '../engine/event-coordinator'
import type { SimulatorConfig } from '../fixtures/config'
import type { SyntheticIdentity } from '../fixtures/synthetic-identities'
import type { FarmalinkProviderAdapter } from '../providers/farmalink/farmalink.adapter'
import type { MemedProviderAdapter } from '../providers/memed/memed.adapter'
import type { MercadoPagoProviderAdapter } from '../providers/mercadopago/mercadopago.adapter'
import type { VidaasProviderAdapter } from '../providers/vidaas/vidaas.adapter'
import type { WireMockControlClient } from '../providers/wiremock-client'
import type { ClinicalHttpTransport } from './clinical-http-transport'

export interface ProviderBundle {
  readonly wiremock: WireMockControlClient
  readonly farmalink: FarmalinkProviderAdapter
  readonly memed: MemedProviderAdapter
  readonly vidaas: VidaasProviderAdapter
  readonly mercadopago: MercadoPagoProviderAdapter
}

export interface ActorRuntimeContext {
  readonly config: SimulatorConfig
  readonly coordinator: EventCoordinator
  readonly store: InMemoryClinicalStateStore
  readonly supabaseVerifier: SupabaseClinicalVerifier
  readonly providers: ProviderBundle
  readonly androidDriver: AndroidDriver
  readonly httpTransport: ClinicalHttpTransport
}

export interface ClinicalActor {
  readonly identity: SyntheticIdentity
  readonly tool: 'maestro' | 'companion-bridge' | 'playwright' | 'api'
  teardown(): Promise<void>
}
