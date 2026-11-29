import type { ClinicalVerificationSnapshot } from '../assertions/supabase-verifier'
import type { ActorManager } from '../engine/actor-manager'
import type { EventCoordinator } from '../engine/event-coordinator'
import type { LifecycleManager } from '../engine/lifecycle-manager'
import type { ScenarioExecutionPlan, ScenarioFamily } from '../engine/safety-guard'
import type { CountryCode, SimulatorConfig } from '../fixtures/config'
import type { ProviderBundle } from '../actors/types'
import type { InMemoryClinicalStateStore, SupabaseClinicalVerifier } from '../assertions/supabase-verifier'
import type { ConsultationMilestone } from '../reports/report-generator'

export interface ScenarioRunOptions {
  readonly country?: CountryCode
  readonly consultationCount?: number
  readonly scenarioId?: string
  readonly writeArtifacts?: boolean
}

export interface ScenarioExecutionContext {
  readonly config: SimulatorConfig
  readonly country: CountryCode
  readonly consultationCount: number
  readonly coordinator: EventCoordinator
  readonly actors: ActorManager
  readonly lifecycle: LifecycleManager
  readonly store: InMemoryClinicalStateStore
  readonly supabaseVerifier: SupabaseClinicalVerifier
  readonly providers: ProviderBundle
}

export interface ScenarioExecutionOutput {
  readonly completedConsultations: number
  readonly milestones: readonly ConsultationMilestone[]
  readonly snapshot: ClinicalVerificationSnapshot
  readonly metadata?: Readonly<Record<string, unknown>>
}

export interface ClinicalScenarioDefinition {
  readonly name: string
  readonly title: string
  readonly family: ScenarioFamily
  readonly supportedCountries: readonly CountryCode[]
  readonly description: string
  buildExecutionPlan(
    _config: SimulatorConfig,
    _country: CountryCode,
    _consultationCount: number,
  ): ScenarioExecutionPlan
  execute(_ctx: ScenarioExecutionContext): Promise<ScenarioExecutionOutput>
}
