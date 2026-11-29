import { describe, expect, it } from 'vitest'
import {
  assertOperationAllowed,
  evaluateScenarioSafety,
  ProductionSafetyError,
  REQUIRED_PROD_CANARY_CONFIRM_TOKEN,
  type ScenarioExecutionPlan,
} from '../engine/safety-guard'
import {
  classifyTargetEnvironment,
  isProductionUrl,
  loadSimulatorConfig,
  PRODUCTION_SUPABASE_PROJECT_REF,
} from '../fixtures/config'

function makePlan(overrides: Partial<ScenarioExecutionPlan> = {}): ScenarioExecutionPlan {
  return {
    scenarioName: 'jordan-circuit',
    family: 'jordan-circuit',
    consultationCount: 1,
    actorEmails: ['canary.patient@autamedica.com', 'canary.doctor@autamedica.com'],
    createsSyntheticAccounts: false,
    injectsFaults: false,
    usesK6Load: false,
    touchesLiveProviders: [],
    requiresWriteAccess: true,
    ...overrides,
  }
}

describe('Fail-Closed Production Safety Guardrails', () => {
  it('classifies production URLs and Supabase project ref as production even when SIM_TARGET_ENV=local', () => {
    expect(isProductionUrl('https://www.autamedica.com')).toBe(true)
    expect(isProductionUrl('https://paciente.autamedica.com')).toBe(true)
    expect(isProductionUrl(`https://${PRODUCTION_SUPABASE_PROJECT_REF}.supabase.co`)).toBe(true)
    expect(isProductionUrl('https://unknown-external-host.example.org')).toBe(true) // fail-closed
    expect(isProductionUrl('http://127.0.0.1:4321')).toBe(false)
    expect(isProductionUrl('https://staging.autamedica.com')).toBe(false)

    const env = classifyTargetEnvironment('local', {
      webUrl: 'http://127.0.0.1:4321',
      patientsUrl: 'http://127.0.0.1:4321',
      doctorsUrl: 'http://127.0.0.1:4321',
      pharmacyUrl: 'http://127.0.0.1:4321',
      adminUrl: 'http://127.0.0.1:4321',
      supabaseUrl: `https://${PRODUCTION_SUPABASE_PROJECT_REF}.supabase.co`,
    })
    expect(env).toBe('production')
  })

  it('defaults production targets to prod-readonly and blocks all writes', () => {
    const config = loadSimulatorConfig({
      SIM_TARGET_ENV: 'production',
      SIM_EXECUTION_MODE: '',
    })

    expect(config.effectiveTargetEnv).toBe('production')
    expect(config.executionMode).toBe('prod-readonly')

    const writeEval = evaluateScenarioSafety(config, makePlan({ requiresWriteAccess: true }))
    expect(writeEval.allowed).toBe(false)
    expect(writeEval.violations.some((v) => v.code === 'PROD_READONLY_WRITE_BLOCKED')).toBe(true)

    const readEval = evaluateScenarioSafety(config, makePlan({ requiresWriteAccess: false }))
    expect(readEval.allowed).toBe(true)
  })

  it('hard-blocks local-full and staging-full modes when target resolves to production', () => {
    const config = loadSimulatorConfig({
      SIM_TARGET_ENV: 'local',
      SIM_EXECUTION_MODE: 'local-full',
      SIM_WEB_URL: 'https://www.autamedica.com',
    })

    expect(config.effectiveTargetEnv).toBe('production')
    const evaluation = evaluateScenarioSafety(config, makePlan())
    expect(evaluation.allowed).toBe(false)
    expect(evaluation.violations.some((v) => v.code === 'PROD_FULL_MODE_FORBIDDEN')).toBe(true)
  })

  it('permanently blocks concurrency/k6, fault injection, synthetic accounts, and live provider issuance in prod-canary', () => {
    const canaryConfig = loadSimulatorConfig({
      SIM_TARGET_ENV: 'production',
      SIM_EXECUTION_MODE: 'prod-canary',
      SIM_PROD_CANARY_CONFIRM: REQUIRED_PROD_CANARY_CONFIRM_TOKEN,
      SIM_CANARY_ALLOWLIST_EMAILS: 'canary.patient@autamedica.com,canary.doctor@autamedica.com',
      SIM_CANARY_MAX_CONSULTATIONS: '1',
      SIM_PROVIDER_MODE: 'live',
    })

    const concurrencyEval = evaluateScenarioSafety(
      canaryConfig,
      makePlan({ family: 'concurrency', usesK6Load: true, consultationCount: 100 }),
    )
    expect(concurrencyEval.allowed).toBe(false)
    expect(concurrencyEval.violations.some((v) => v.code === 'PROD_CONCURRENCY_BLOCKED')).toBe(true)
    expect(
      concurrencyEval.violations.some((v) => v.code === 'PROD_CANARY_CONSULTATION_LIMIT_EXCEEDED'),
    ).toBe(true)

    const faultEval = evaluateScenarioSafety(
      canaryConfig,
      makePlan({ family: 'failures', injectsFaults: true }),
    )
    expect(faultEval.allowed).toBe(false)
    expect(faultEval.violations.some((v) => v.code === 'PROD_FAULT_INJECTION_BLOCKED')).toBe(true)

    const synthEval = evaluateScenarioSafety(
      canaryConfig,
      makePlan({ createsSyntheticAccounts: true }),
    )
    expect(synthEval.allowed).toBe(false)
    expect(synthEval.violations.some((v) => v.code === 'PROD_SYNTHETIC_ACCOUNTS_BLOCKED')).toBe(true)

    const liveProvEval = evaluateScenarioSafety(
      canaryConfig,
      makePlan({ touchesLiveProviders: ['farmalink', 'mercadopago'] }),
    )
    expect(liveProvEval.allowed).toBe(false)
    expect(
      liveProvEval.violations.some((v) => v.code === 'PROD_LIVE_PROVIDER_ISSUANCE_BLOCKED'),
    ).toBe(true)
  })

  it('requires confirm token, allowlist membership, and consultationCount <= 1 for prod-canary', () => {
    const missingConfirm = loadSimulatorConfig({
      SIM_TARGET_ENV: 'production',
      SIM_EXECUTION_MODE: 'prod-canary',
      SIM_PROD_CANARY_CONFIRM: 'wrong',
      SIM_CANARY_ALLOWLIST_EMAILS: 'canary.patient@autamedica.com',
      SIM_PROVIDER_MODE: 'readonly',
    })
    const eval1 = evaluateScenarioSafety(missingConfirm, makePlan())
    expect(eval1.allowed).toBe(false)
    expect(eval1.violations.some((v) => v.code === 'PROD_CANARY_CONFIRM_MISSING')).toBe(true)
    expect(eval1.violations.some((v) => v.code === 'PROD_CANARY_ACTOR_NOT_ALLOWLISTED')).toBe(true)

    const validCanary = loadSimulatorConfig({
      SIM_TARGET_ENV: 'production',
      SIM_EXECUTION_MODE: 'prod-canary',
      SIM_PROD_CANARY_CONFIRM: REQUIRED_PROD_CANARY_CONFIRM_TOKEN,
      SIM_CANARY_ALLOWLIST_EMAILS: 'canary.patient@autamedica.com,canary.doctor@autamedica.com',
      SIM_CANARY_MAX_CONSULTATIONS: '1',
      SIM_PROVIDER_MODE: 'readonly',
    })
    const eval2 = evaluateScenarioSafety(validCanary, makePlan({ consultationCount: 1 }))
    expect(eval2.allowed).toBe(true)
    expect(eval2.violations).toHaveLength(0)
  })

  it('enforces defense-in-depth runtime operation blocks in production', () => {
    const prodCanary = loadSimulatorConfig({
      SIM_TARGET_ENV: 'production',
      SIM_EXECUTION_MODE: 'prod-canary',
      SIM_PROD_CANARY_CONFIRM: REQUIRED_PROD_CANARY_CONFIRM_TOKEN,
      SIM_CANARY_ALLOWLIST_EMAILS: 'canary.patient@autamedica.com',
      SIM_PROVIDER_MODE: 'readonly',
    })

    expect(() => assertOperationAllowed(prodCanary, 'read_only_probe')).not.toThrow()
    expect(() =>
      assertOperationAllowed(prodCanary, 'enqueue_consultation', {
        actorEmail: 'canary.patient@autamedica.com',
      }),
    ).not.toThrow()

    expect(() =>
      assertOperationAllowed(prodCanary, 'enqueue_consultation', {
        actorEmail: 'random.real.patient@gmail.com',
      }),
    ).toThrow(ProductionSafetyError)

    for (const blockedOp of [
      'create_synthetic_account',
      'inject_fault',
      'run_k6_load',
      'issue_prescription_farmalink',
      'issue_prescription_memed',
      'sign_document_vidaas',
      'process_payment',
      'emit_webhook',
    ] as const) {
      expect(() => assertOperationAllowed(prodCanary, blockedOp)).toThrow(ProductionSafetyError)
    }
  })

  it('permits full staging/local execution when endpoints are strictly non-production', () => {
    const stagingConfig = loadSimulatorConfig({
      SIM_TARGET_ENV: 'staging',
      SIM_EXECUTION_MODE: 'staging-full',
      SIM_WEB_URL: 'https://staging.autamedica.com',
      SIM_PATIENTS_URL: 'https://staging.autamedica.com',
      SIM_DOCTORS_URL: 'https://staging.autamedica.com',
      SIM_PHARMACY_URL: 'https://staging.autamedica.com',
      SIM_ADMIN_URL: 'https://staging.autamedica.com',
      SIM_SUPABASE_URL: 'https://staging-supabase.local',
      SIM_PROVIDER_MODE: 'wiremock',
    })

    expect(stagingConfig.effectiveTargetEnv).toBe('staging')
    const fullEval = evaluateScenarioSafety(
      stagingConfig,
      makePlan({
        family: 'concurrency',
        usesK6Load: true,
        createsSyntheticAccounts: true,
        injectsFaults: true,
        consultationCount: 100,
      }),
    )
    expect(fullEval.allowed).toBe(true)
  })
})
