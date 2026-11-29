import { ClinicalHttpTransport } from '../actors/clinical-http-transport'
import type { ActorRuntimeContext, ProviderBundle } from '../actors/types'
import { createAndroidDriver, type AndroidDriver } from '../android'
import {
  evaluateClinicalAssertions,
  InMemoryClinicalStateStore,
  SupabaseClinicalVerifier,
} from '../assertions'
import type { SimulatorConfig } from '../fixtures/config'
import { FarmalinkProviderAdapter } from '../providers/farmalink/farmalink.adapter'
import { MemedProviderAdapter } from '../providers/memed/memed.adapter'
import { MercadoPagoProviderAdapter } from '../providers/mercadopago/mercadopago.adapter'
import { VidaasProviderAdapter } from '../providers/vidaas/vidaas.adapter'
import { WireMockControlClient } from '../providers/wiremock-client'
import {
  writeSimulationReportArtifacts,
  type SimulationReport,
  type WrittenReportArtifacts,
} from '../reports/report-generator'
import { getScenarioByName } from '../scenarios/registry'
import type { ClinicalScenarioDefinition, ScenarioRunOptions } from '../scenarios/types'
import { ActorManager } from './actor-manager'
import { EventCoordinator } from './event-coordinator'
import { LifecycleManager } from './lifecycle-manager'
import { evaluateScenarioSafety, ProductionSafetyError } from './safety-guard'

export interface ScenarioRunnerDependencies {
  readonly androidDriver?: AndroidDriver
  readonly supabaseVerifier?: SupabaseClinicalVerifier
}

export interface ScenarioRunResult {
  readonly report: SimulationReport
  readonly artifacts?: WrittenReportArtifacts
}

/**
 * ScenarioRunner — DIRECTOR DE SIMULACIÓN.
 *
 * Orchestrates scenario selection, fail-closed production safety verification,
 * synthetic/canary actors, correlated events, Supabase/provider checks,
 * all 10 clinical integrity controls, guaranteed teardown, and consultation reports.
 */
export class ScenarioRunner {
  private readonly config: SimulatorConfig
  private readonly deps: ScenarioRunnerDependencies

  constructor(config: SimulatorConfig, deps: ScenarioRunnerDependencies = {}) {
    this.config = config
    this.deps = deps
  }

  async runByName(
    scenarioName: string,
    options: ScenarioRunOptions = {},
  ): Promise<ScenarioRunResult> {
    const scenario = getScenarioByName(scenarioName)
    if (!scenario) {
      throw new Error(`Unknown clinical simulator scenario '${scenarioName}'`)
    }
    return this.run(scenario, options)
  }

  async run(
    scenario: ClinicalScenarioDefinition,
    options: ScenarioRunOptions = {},
  ): Promise<ScenarioRunResult> {
    const startedAtDate = new Date()
    const startedAt = startedAtDate.toISOString()
    const country = options.country ?? this.config.country
    const consultationCount = options.consultationCount ?? 1
    const coordinator = new EventCoordinator(options.scenarioId)

    if (!scenario.supportedCountries.includes(country)) {
      throw new Error(
        `Scenario '${scenario.name}' does not support country '${country}' (supported: ${scenario.supportedCountries.join(', ')})`,
      )
    }

    const plan = scenario.buildExecutionPlan(this.config, country, consultationCount)
    const safety = evaluateScenarioSafety(this.config, plan)

    coordinator.emit({
      actorId: 'simulation-director',
      role: 'director',
      channel: 'system',
      phase: 'preflight',
      action: safety.allowed ? 'safety_preflight_passed' : 'safety_preflight_blocked',
      status: safety.allowed ? 'completed' : 'failed',
      details: {
        scenarioName: scenario.name,
        family: scenario.family,
        country,
        effectiveTargetEnv: safety.effectiveTargetEnv,
        executionMode: safety.executionMode,
        violations: safety.violations.map((v) => v.code),
      },
    })

    if (!safety.allowed) {
      const finishedAtDate = new Date()
      const blockedReport: SimulationReport = {
        scenarioId: coordinator.scenarioId,
        correlationId: coordinator.correlationId,
        scenarioName: scenario.name,
        scenarioTitle: scenario.title,
        family: scenario.family,
        country,
        targetEnvironment: safety.effectiveTargetEnv,
        executionMode: safety.executionMode,
        startedAt,
        finishedAt: finishedAtDate.toISOString(),
        durationMs: Math.max(0, finishedAtDate.getTime() - startedAtDate.getTime()),
        status: 'BLOCKED_BY_SAFETY',
        criticalFailures: safety.violations.length,
        completedConsultations: 0,
        milestones: [],
        safety,
        assertions: [],
        timeline: coordinator.getTimeline(),
        metadata: {
          blockedReason: safety.violations.map((v) => `${v.code}: ${v.message}`),
        },
      }

      const artifacts = options.writeArtifacts
        ? writeSimulationReportArtifacts(blockedReport, this.config.reportDir)
        : undefined

      return artifacts ? { report: blockedReport, artifacts } : { report: blockedReport }
    }

    const store = new InMemoryClinicalStateStore()
    const wiremock = new WireMockControlClient(this.config)
    const providers: ProviderBundle = {
      wiremock,
      farmalink: new FarmalinkProviderAdapter(this.config, wiremock),
      memed: new MemedProviderAdapter(this.config, wiremock),
      vidaas: new VidaasProviderAdapter(this.config, wiremock),
      mercadopago: new MercadoPagoProviderAdapter(this.config, wiremock),
    }

    const androidDriver = this.deps.androidDriver ?? createAndroidDriver(this.config.android)
    const supabaseVerifier =
      this.deps.supabaseVerifier ?? new SupabaseClinicalVerifier(this.config)

    const actorRuntime: ActorRuntimeContext = {
      config: this.config,
      coordinator,
      store,
      supabaseVerifier,
      providers,
      androidDriver,
      httpTransport: new ClinicalHttpTransport(this.config, coordinator.getCorrelationHeaders()),
    }

    const actorManager = new ActorManager(actorRuntime)
    const lifecycle = new LifecycleManager(coordinator)

    let report: SimulationReport
    try {
      const output = await scenario.execute({
        config: this.config,
        country,
        consultationCount,
        coordinator,
        actors: actorManager,
        lifecycle,
        store,
        supabaseVerifier,
        providers,
      })

      const assertions = evaluateClinicalAssertions(output.snapshot, coordinator.getTimeline())
      const failedAssertions = assertions.filter((a) => !a.skipped && !a.passed)
      const criticalFailures = failedAssertions.filter((a) => a.severity === 'critical').length
      const unachievedMilestones = output.milestones.filter((m) => !m.achieved)

      const passed = criticalFailures === 0 && unachievedMilestones.length === 0
      const finishedAtDate = new Date()

      report = {
        scenarioId: coordinator.scenarioId,
        correlationId: coordinator.correlationId,
        scenarioName: scenario.name,
        scenarioTitle: scenario.title,
        family: scenario.family,
        country,
        targetEnvironment: safety.effectiveTargetEnv,
        executionMode: safety.executionMode,
        startedAt,
        finishedAt: finishedAtDate.toISOString(),
        durationMs: Math.max(0, finishedAtDate.getTime() - startedAtDate.getTime()),
        status: passed ? 'PASSED' : 'FAILED',
        criticalFailures: criticalFailures + (unachievedMilestones.length > 0 && criticalFailures === 0 ? 1 : 0),
        completedConsultations: output.completedConsultations,
        milestones: output.milestones,
        safety,
        assertions,
        timeline: coordinator.getTimeline(),
        metadata: {
          ...(output.metadata ?? {}),
          activeActorCount: actorManager.getActiveActors().length,
        },
      }
    } catch (error) {
      const finishedAtDate = new Date()
      const isSafetyError = error instanceof ProductionSafetyError

      coordinator.emit({
        actorId: 'simulation-director',
        role: 'director',
        channel: 'system',
        phase: 'execution',
        action: isSafetyError ? 'runtime_safety_guard_triggered' : 'scenario_execution_error',
        status: 'failed',
        details: {
          error: error instanceof Error ? error.message : String(error),
        },
      })

      report = {
        scenarioId: coordinator.scenarioId,
        correlationId: coordinator.correlationId,
        scenarioName: scenario.name,
        scenarioTitle: scenario.title,
        family: scenario.family,
        country,
        targetEnvironment: safety.effectiveTargetEnv,
        executionMode: safety.executionMode,
        startedAt,
        finishedAt: finishedAtDate.toISOString(),
        durationMs: Math.max(0, finishedAtDate.getTime() - startedAtDate.getTime()),
        status: isSafetyError ? 'BLOCKED_BY_SAFETY' : 'FAILED',
        criticalFailures: isSafetyError ? error.violations.length : 1,
        completedConsultations: 0,
        milestones: [],
        safety: isSafetyError
          ? {
              ...safety,
              allowed: false,
              violations: [...safety.violations, ...error.violations],
            }
          : safety,
        assertions: [],
        timeline: coordinator.getTimeline(),
        metadata: {
          error: error instanceof Error ? error.message : String(error),
        },
      }
    } finally {
      await lifecycle.teardown(actorManager)
    }

    const artifacts = options.writeArtifacts
      ? writeSimulationReportArtifacts(report, this.config.reportDir)
      : undefined

    return artifacts ? { report, artifacts } : { report }
  }
}
