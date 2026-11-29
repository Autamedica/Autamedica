import { argentinaFarmalinkScenario } from './argentina/argentina-farmalink.scenario'
import { brazilMemedVidaasScenario } from './brazil/brazil-memed-vidaas.scenario'
import { concurrencyLoadScenario } from './concurrency/concurrency.scenario'
import { faultInjectionResilienceScenario } from './failures/fault-injection-resilience.scenario'
import { jordanCircuitScenario } from './jordan-circuit/jordan-circuit.scenario'
import { normalOperationScenario } from './normal-operation/normal-operation.scenario'
import { prodReadonlyProbeScenario } from './normal-operation/prod-readonly-probe.scenario'
import { sessionAndPaymentRecoveryScenario } from './recovery/session-and-payment-recovery.scenario'
import type { ClinicalScenarioDefinition } from './types'

export const SCENARIO_REGISTRY: readonly ClinicalScenarioDefinition[] = [
  jordanCircuitScenario,
  normalOperationScenario,
  prodReadonlyProbeScenario,
  argentinaFarmalinkScenario,
  brazilMemedVidaasScenario,
  sessionAndPaymentRecoveryScenario,
  faultInjectionResilienceScenario,
  concurrencyLoadScenario,
]

export function getScenarioByName(name: string): ClinicalScenarioDefinition | undefined {
  return SCENARIO_REGISTRY.find((scenario) => scenario.name === name)
}

export function listScenarioNames(): readonly string[] {
  return SCENARIO_REGISTRY.map((scenario) => scenario.name)
}
