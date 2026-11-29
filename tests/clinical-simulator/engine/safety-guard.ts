import type { ExecutionMode, SimulatorConfig } from '../fixtures/config'

export type ScenarioFamily =
  | 'normal-operation'
  | 'argentina'
  | 'brazil'
  | 'jordan-circuit'
  | 'recovery'
  | 'failures'
  | 'concurrency'

export type SideEffectOperation =
  | 'read_only_probe'
  | 'create_synthetic_account'
  | 'enqueue_consultation'
  | 'claim_consultation'
  | 'process_payment'
  | 'emit_webhook'
  | 'issue_prescription_farmalink'
  | 'issue_prescription_memed'
  | 'sign_document_vidaas'
  | 'issue_certificate'
  | 'inject_fault'
  | 'run_k6_load'

export interface ScenarioExecutionPlan {
  readonly scenarioName: string
  readonly family: ScenarioFamily
  readonly consultationCount: number
  readonly actorEmails: readonly string[]
  readonly createsSyntheticAccounts: boolean
  readonly injectsFaults: boolean
  readonly usesK6Load: boolean
  readonly touchesLiveProviders: readonly ('farmalink' | 'memed' | 'vidaas' | 'mercadopago')[]
  readonly requiresWriteAccess: boolean
}

export interface SafetyViolation {
  readonly code: string
  readonly severity: 'fatal'
  readonly message: string
}

export interface SafetyEvaluation {
  readonly allowed: boolean
  readonly effectiveTargetEnv: SimulatorConfig['effectiveTargetEnv']
  readonly executionMode: ExecutionMode
  readonly violations: readonly SafetyViolation[]
  readonly warnings: readonly string[]
}

export const REQUIRED_PROD_CANARY_CONFIRM_TOKEN = 'I_UNDERSTAND_PROD_CANARY_LIMITS'
export const HARD_PROD_CANARY_MAX_CONSULTATIONS = 1

export class ProductionSafetyError extends Error {
  readonly violations: readonly SafetyViolation[]

  constructor(violations: readonly SafetyViolation[]) {
    const summary = violations.map((v) => `[${v.code}] ${v.message}`).join('; ')
    super(`Fail-closed safety guard blocked execution: ${summary}`)
    this.name = 'ProductionSafetyError'
    this.violations = violations
  }
}

/**
 * Evaluates whether a planned scenario run is safe to execute against
 * the configured target environment and execution mode.
 *
 * Fail-closed rules:
 * 1. If target is production (declared OR inferred from URLs/Supabase ref):
 *    - `staging-full` and `local-full` are ALWAYS forbidden.
 *    - `prod-readonly` blocks EVERY write, synthetic account, fault, k6 load, or live provider call.
 *    - `prod-canary` requires explicit confirmation token, non-empty email allowlist,
 *      every participating actor email in the allowlist, consultationCount <= 1,
 *      and STILL hard-blocks concurrency/k6, fault injection, synthetic account creation,
 *      and live regulatory/financial provider issuance.
 * 2. `dry-run` is always safe (must never execute network mutations).
 * 3. `local-full` / `staging-full` are allowed ONLY when effectiveTargetEnv is 'local' or 'staging'.
 */
export function evaluateScenarioSafety(
  config: SimulatorConfig,
  plan: ScenarioExecutionPlan,
): SafetyEvaluation {
  const violations: SafetyViolation[] = []
  const warnings: string[] = []

  if (config.executionMode === 'dry-run') {
    if (config.effectiveTargetEnv === 'production') {
      warnings.push(
        'Target resolves to production, running in dry-run mode (zero live network mutations).',
      )
    }
    return {
      allowed: true,
      effectiveTargetEnv: config.effectiveTargetEnv,
      executionMode: config.executionMode,
      violations,
      warnings,
    }
  }

  const isProd = config.effectiveTargetEnv === 'production'

  if (isProd) {
    if (config.executionMode === 'local-full' || config.executionMode === 'staging-full') {
      violations.push({
        code: 'PROD_FULL_MODE_FORBIDDEN',
        severity: 'fatal',
        message: `Execution mode '${config.executionMode}' is strictly forbidden against production endpoints or Supabase project.`,
      })
    }

    if (plan.family === 'concurrency' || plan.usesK6Load) {
      violations.push({
        code: 'PROD_CONCURRENCY_BLOCKED',
        severity: 'fatal',
        message: 'Concurrency and k6 load tests are permanently hard-blocked against production.',
      })
    }

    if (plan.family === 'failures' || plan.injectsFaults) {
      violations.push({
        code: 'PROD_FAULT_INJECTION_BLOCKED',
        severity: 'fatal',
        message: 'Fault injection scenarios are permanently hard-blocked against production.',
      })
    }

    if (plan.createsSyntheticAccounts) {
      violations.push({
        code: 'PROD_SYNTHETIC_ACCOUNTS_BLOCKED',
        severity: 'fatal',
        message:
          'Creating synthetic patient/doctor/pharmacy accounts is hard-blocked against production.',
      })
    }

    if (plan.touchesLiveProviders.length > 0 && config.providerMode === 'live') {
      violations.push({
        code: 'PROD_LIVE_PROVIDER_ISSUANCE_BLOCKED',
        severity: 'fatal',
        message: `Live regulatory/payment provider issuance (${plan.touchesLiveProviders.join(', ')}) is hard-blocked in simulator runs against production.`,
      })
    }

    if (config.executionMode === 'prod-readonly') {
      if (plan.requiresWriteAccess) {
        violations.push({
          code: 'PROD_READONLY_WRITE_BLOCKED',
          severity: 'fatal',
          message: `Scenario '${plan.scenarioName}' requires write access, which is blocked in default 'prod-readonly' mode.`,
        })
      }
    } else if (config.executionMode === 'prod-canary') {
      if (config.prodCanary.confirmToken !== REQUIRED_PROD_CANARY_CONFIRM_TOKEN) {
        violations.push({
          code: 'PROD_CANARY_CONFIRM_MISSING',
          severity: 'fatal',
          message: `Mode 'prod-canary' requires SIM_PROD_CANARY_CONFIRM=${REQUIRED_PROD_CANARY_CONFIRM_TOKEN}.`,
        })
      }

      if (config.prodCanary.allowlistEmails.length === 0) {
        violations.push({
          code: 'PROD_CANARY_ALLOWLIST_EMPTY',
          severity: 'fatal',
          message:
            'Mode "prod-canary" requires a non-empty SIM_CANARY_ALLOWLIST_EMAILS list of dedicated canary accounts.',
        })
      }

      if (plan.consultationCount > HARD_PROD_CANARY_MAX_CONSULTATIONS) {
        violations.push({
          code: 'PROD_CANARY_CONSULTATION_LIMIT_EXCEEDED',
          severity: 'fatal',
          message: `Mode 'prod-canary' is hard-capped at ${HARD_PROD_CANARY_MAX_CONSULTATIONS} consultation per run (requested ${plan.consultationCount}).`,
        })
      }

      if (config.prodCanary.maxConsultations > HARD_PROD_CANARY_MAX_CONSULTATIONS) {
        violations.push({
          code: 'PROD_CANARY_CONFIG_LIMIT_EXCEEDED',
          severity: 'fatal',
          message: `SIM_CANARY_MAX_CONSULTATIONS cannot exceed ${HARD_PROD_CANARY_MAX_CONSULTATIONS} in production.`,
        })
      }

      const allowlistSet = new Set(config.prodCanary.allowlistEmails.map((e) => e.toLowerCase()))
      if (plan.requiresWriteAccess && plan.actorEmails.length === 0) {
        violations.push({
          code: 'PROD_CANARY_ACTORS_MISSING',
          severity: 'fatal',
          message:
            'Mode "prod-canary" requires explicit allowlisted actor emails for every write scenario.',
        })
      }

      const unauthorizedActors = plan.actorEmails.filter(
        (email) => !allowlistSet.has(email.toLowerCase()),
      )
      if (unauthorizedActors.length > 0) {
        violations.push({
          code: 'PROD_CANARY_ACTOR_NOT_ALLOWLISTED',
          severity: 'fatal',
          message: `Actors not in SIM_CANARY_ALLOWLIST_EMAILS: ${unauthorizedActors.join(', ')}`,
        })
      }

      if (plan.touchesLiveProviders.length > 0 && config.providerMode !== 'readonly') {
        violations.push({
          code: 'PROD_CANARY_PROVIDER_MUTATION_BLOCKED',
          severity: 'fatal',
          message: `Production canary runs cannot execute mutating provider calls (${plan.touchesLiveProviders.join(', ')}); use SIM_PROVIDER_MODE=readonly or run against staging/local.`,
        })
      }

      if (violations.length === 0) {
        warnings.push(
          `Running isolated prod-canary consultation (max ${HARD_PROD_CANARY_MAX_CONSULTATIONS}) with allowlisted accounts only.`,
        )
      }
    }
  } else {
    // Local or staging
    if (config.executionMode === 'prod-readonly' || config.executionMode === 'prod-canary') {
      warnings.push(
        `Using production safety mode '${config.executionMode}' against '${config.effectiveTargetEnv}' target.`,
      )
      if (config.executionMode === 'prod-readonly' && plan.requiresWriteAccess) {
        violations.push({
          code: 'READONLY_WRITE_BLOCKED',
          severity: 'fatal',
          message: `Scenario '${plan.scenarioName}' requires write access, blocked under 'prod-readonly'.`,
        })
      }
    }
  }

  return {
    allowed: violations.length === 0,
    effectiveTargetEnv: config.effectiveTargetEnv,
    executionMode: config.executionMode,
    violations,
    warnings,
  }
}

/**
 * Runtime operation-level guard called by actors, provider adapters, and Supabase verifier
 * right before any side-effectful step (defense-in-depth).
 */
export function assertOperationAllowed(
  config: SimulatorConfig,
  operation: SideEffectOperation,
  context?: { readonly actorEmail?: string },
): void {
  if (operation === 'read_only_probe') return
  if (config.executionMode === 'dry-run') return

  const isProd = config.effectiveTargetEnv === 'production'
  if (config.executionMode === 'prod-readonly') {
    throw new ProductionSafetyError([
      {
        code: 'OPERATION_BLOCKED_IN_READONLY',
        severity: 'fatal',
        message: `Operation '${operation}' is blocked in 'prod-readonly' mode.`,
      },
    ])
  }

  if (!isProd) return

  // Defense-in-depth for production even if an actor is called directly outside ScenarioRunner
  const alwaysBlockedInProd: ReadonlySet<SideEffectOperation> = new Set([
    'create_synthetic_account',
    'inject_fault',
    'run_k6_load',
    'issue_prescription_farmalink',
    'issue_prescription_memed',
    'sign_document_vidaas',
    'issue_certificate',
    'process_payment',
    'emit_webhook',
  ])

  if (alwaysBlockedInProd.has(operation)) {
    throw new ProductionSafetyError([
      {
        code: 'PROD_OPERATION_HARD_BLOCKED',
        severity: 'fatal',
        message: `Operation '${operation}' is permanently hard-blocked against production.`,
      },
    ])
  }

  if (config.executionMode !== 'prod-canary') {
    throw new ProductionSafetyError([
      {
        code: 'PROD_MODE_REQUIRED',
        severity: 'fatal',
        message: `Operation '${operation}' against production requires explicit 'prod-canary' mode.`,
      },
    ])
  }

  if (config.prodCanary.confirmToken !== REQUIRED_PROD_CANARY_CONFIRM_TOKEN) {
    throw new ProductionSafetyError([
      {
        code: 'PROD_CANARY_CONFIRM_MISSING',
        severity: 'fatal',
        message: `Operation '${operation}' blocked: missing SIM_PROD_CANARY_CONFIRM.`,
      },
    ])
  }

  const actorEmail = context?.actorEmail?.trim().toLowerCase() ?? ''
  if (!actorEmail) {
    throw new ProductionSafetyError([
      {
        code: 'PROD_CANARY_ACTOR_REQUIRED',
        severity: 'fatal',
        message: `Operation '${operation}' in 'prod-canary' requires an explicit allowlisted actorEmail.`,
      },
    ])
  }

  const allowed = config.prodCanary.allowlistEmails.includes(actorEmail)
  if (!allowed) {
    throw new ProductionSafetyError([
      {
        code: 'PROD_CANARY_ACTOR_NOT_ALLOWLISTED',
        severity: 'fatal',
        message: `Actor '${context?.actorEmail ?? ''}' is not in SIM_CANARY_ALLOWLIST_EMAILS.`,
      },
    ])
  }
}
