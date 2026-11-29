import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { EventCoordinator } from '../engine/event-coordinator'
import { ScenarioRunner } from '../engine/scenario-runner'
import { loadSimulatorConfig } from '../fixtures/config'
import { SCENARIO_REGISTRY } from '../scenarios/registry'

describe('Clinical Operations Simulator — End-to-End Scenario Contracts', () => {
  it('runs Phase 1 Jordan Circuit (Android Patient <-> Web Doctor) for AR and BR with zero critical failures', async () => {
    for (const country of ['AR', 'BR'] as const) {
      const config = loadSimulatorConfig({
        SIM_TARGET_ENV: 'local',
        SIM_EXECUTION_MODE: 'dry-run',
        SIM_COUNTRY: country,
      })
      const runner = new ScenarioRunner(config)
      const { report } = await runner.runByName('jordan-circuit', {
        country,
        scenarioId: `SIM-2026-00010${country === 'AR' ? '1' : '2'}`,
      })

      expect(report.status).toBe('PASSED')
      expect(report.criticalFailures).toBe(0)
      expect(report.completedConsultations).toBe(1)
      expect(report.assertions.filter((a) => !a.skipped && !a.passed)).toHaveLength(0)
      expect(report.assertions.find((a) => a.control === 'history_parity')?.passed).toBe(true)
      expect(report.assertions.find((a) => a.control === 'jurisdiction')?.passed).toBe(true)
      expect(report.assertions.find((a) => a.control === 'pharmacy')?.passed).toBe(true)
    }
  })

  it('runs Argentina Farmalink and Brazil Memed+VIDaaS scenarios with strict regulatory separation', async () => {
    const config = loadSimulatorConfig({ SIM_EXECUTION_MODE: 'dry-run' })
    const runner = new ScenarioRunner(config)

    const ar = await runner.runByName('argentina-farmalink', { country: 'AR' })
    expect(ar.report.status).toBe('PASSED')
    expect(ar.report.criticalFailures).toBe(0)
    expect(String(ar.report.metadata.cuir)).toMatch(/^CUIR-AR-/)

    // Rejects unsupported country for jurisdiction-specific scenario
    await expect(runner.runByName('argentina-farmalink', { country: 'BR' })).rejects.toThrow(
      /does not support country/,
    )

    const br = await runner.runByName('brazil-memed-vidaas', { country: 'BR' })
    expect(br.report.status).toBe('PASSED')
    expect(br.report.criticalFailures).toBe(0)
    expect(br.report.assertions.find((a) => a.control === 'prescriptions')?.passed).toBe(true)
    expect(br.report.assertions.find((a) => a.control === 'history_parity')?.passed).toBe(true)
  })

  it('runs Recovery, Fault Injection Resilience, and 100-Patient Concurrency scenarios in dry-run', async () => {
    const config = loadSimulatorConfig({ SIM_EXECUTION_MODE: 'dry-run' })
    const runner = new ScenarioRunner(config)

    const recovery = await runner.runByName('session-and-payment-recovery', { country: 'AR' })
    expect(recovery.report.status).toBe('PASSED')
    expect(recovery.report.assertions.find((a) => a.control === 'queue')?.passed).toBe(true)
    expect(recovery.report.assertions.find((a) => a.control === 'payments')?.passed).toBe(true)

    const faultAr = await runner.runByName('fault-injection-resilience', { country: 'AR' })
    expect(faultAr.report.status).toBe('PASSED')
    expect(faultAr.report.assertions.find((a) => a.control === 'signature')?.passed).toBe(true)

    const faultBr = await runner.runByName('fault-injection-resilience', { country: 'BR' })
    expect(faultBr.report.status).toBe('PASSED')
    expect(faultBr.report.assertions.find((a) => a.control === 'signature')?.passed).toBe(true)

    const concurrency = await runner.runByName('concurrency-load', {
      country: 'AR',
      consultationCount: 100,
    })
    expect(concurrency.report.status).toBe('PASSED')
    expect(concurrency.report.completedConsultations).toBe(100)
    expect(concurrency.report.metadata.doubleAssignmentsDetected).toBe(0)
    expect(concurrency.report.metadata.totalConflictsResolved).toBe(200)
  })

  it('blocks write/fault/concurrency scenarios against production in default prod-readonly mode and returns BLOCKED_BY_SAFETY report', async () => {
    const prodConfig = loadSimulatorConfig({
      SIM_TARGET_ENV: 'production',
      SIM_EXECUTION_MODE: 'prod-readonly',
      SIM_WEB_URL: 'https://www.autamedica.com',
    })
    const runner = new ScenarioRunner(prodConfig)

    for (const blockedScenario of [
      'jordan-circuit',
      'fault-injection-resilience',
      'concurrency-load',
    ]) {
      const { report } = await runner.runByName(blockedScenario, { country: 'AR' })
      expect(report.status).toBe('BLOCKED_BY_SAFETY')
      expect(report.completedConsultations).toBe(0)
      expect(report.safety.allowed).toBe(false)
      expect(report.safety.violations.length).toBeGreaterThan(0)
    }
  })

  it('writes JSON, Markdown, and HTML consultation reports and redacts secrets in event timeline', async () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'autamedica-sim-reports-'))
    try {
      const coord = new EventCoordinator('SIM-2026-000123')
      const ev = coord.emit({
        actorId: 'test',
        role: 'director',
        channel: 'system',
        phase: 'auth',
        action: 'token_check',
        status: 'completed',
        details: {
          accessToken: 'super-secret-jwt',
          nested: { password: 'plain-password', safeKey: 'visible' },
        },
      })
      expect(ev.details.accessToken).toBe('[REDACTED]')
      expect((ev.details.nested as Record<string, unknown>).password).toBe('[REDACTED]')
      expect((ev.details.nested as Record<string, unknown>).safeKey).toBe('visible')

      const config = loadSimulatorConfig({
        SIM_EXECUTION_MODE: 'dry-run',
        SIM_REPORT_DIR: tempDir,
      })
      const runner = new ScenarioRunner(config)
      const { report, artifacts } = await runner.runByName('normal-operation', {
        country: 'AR',
        scenarioId: 'SIM-2026-000123',
        writeArtifacts: true,
      })

      expect(report.status).toBe('PASSED')
      expect(artifacts).toBeDefined()
      if (!artifacts) throw new Error('Expected report artifacts to be written')
      expect(existsSync(artifacts.jsonPath)).toBe(true)
      expect(existsSync(artifacts.markdownPath)).toBe(true)
      expect(existsSync(artifacts.htmlPath)).toBe(true)

      const md = readFileSync(artifacts.markdownPath, 'utf8')
      expect(md).toContain('# SIM-2026-000123')
      expect(md).toContain('APROBADO')
      expect(md).toContain('Controles Clínicos Automáticos')
    } finally {
      rmSync(tempDir, { recursive: true, force: true })
    }
  })

  it('registers all 8 core clinical scenarios in SCENARIO_REGISTRY', () => {
    expect(SCENARIO_REGISTRY.length).toBe(8)
  })
})
