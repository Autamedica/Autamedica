#!/usr/bin/env tsx
import { ScenarioRunner } from './engine/scenario-runner'
import { loadSimulatorConfig, type CountryCode } from './fixtures/config'
import { renderMarkdownReport } from './reports/report-generator'
import { SCENARIO_REGISTRY } from './scenarios/registry'

interface ParsedCliArgs {
  readonly list: boolean
  readonly scenario: string
  readonly country?: CountryCode
  readonly targetEnv?: string
  readonly mode?: string
  readonly androidDriver?: string
  readonly writeReports: boolean
  readonly json: boolean
}

function parseArgs(argv: readonly string[]): ParsedCliArgs {
  let list = false
  let scenario = 'jordan-circuit'
  let country: CountryCode | undefined
  let targetEnv: string | undefined
  let mode: string | undefined
  let androidDriver: string | undefined
  let writeReports = true
  let json = false

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    const next = argv[i + 1]
    if (arg === '--list' || arg === '-l') {
      list = true
    } else if ((arg === '--scenario' || arg === '-s') && next) {
      scenario = next
      i += 1
    } else if ((arg === '--country' || arg === '-c') && next) {
      country = next.toUpperCase() === 'BR' ? 'BR' : 'AR'
      i += 1
    } else if (arg === '--env' && next) {
      targetEnv = next
      i += 1
    } else if (arg === '--mode' && next) {
      mode = next
      i += 1
    } else if (arg === '--android-driver' && next) {
      androidDriver = next
      i += 1
    } else if (arg === '--no-reports') {
      writeReports = false
    } else if (arg === '--json') {
      json = true
    }
  }

  return {
    list,
    scenario,
    ...(country !== undefined ? { country } : {}),
    ...(targetEnv !== undefined ? { targetEnv } : {}),
    ...(mode !== undefined ? { mode } : {}),
    ...(androidDriver !== undefined ? { androidDriver } : {}),
    writeReports,
    json,
  }
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2))

  if (args.list) {
    console.log('AutaMedica — Clinical Operations Simulator Scenarios:\n')
    for (const item of SCENARIO_REGISTRY) {
      console.log(
        `  - ${item.name.padEnd(30)} [${item.family}] (${item.supportedCountries.join('/')}) — ${item.title}`,
      )
    }
    return
  }

  const overrides: Record<string, string> = {}
  if (args.targetEnv) overrides.SIM_TARGET_ENV = args.targetEnv
  if (args.mode) overrides.SIM_EXECUTION_MODE = args.mode
  if (args.country) overrides.SIM_COUNTRY = args.country
  if (args.androidDriver) overrides.SIM_ANDROID_DRIVER = args.androidDriver

  const config = loadSimulatorConfig(overrides)
  const runner = new ScenarioRunner(config)
  const { report, artifacts } = await runner.runByName(args.scenario, {
    ...(args.country ? { country: args.country } : {}),
    writeArtifacts: args.writeReports,
  })

  if (args.json) {
    console.log(JSON.stringify({ report, artifacts }, null, 2))
  } else {
    console.log(renderMarkdownReport(report))
    if (artifacts) {
      console.log(`Report artifacts written:`)
      console.log(`  JSON: ${artifacts.jsonPath}`)
      console.log(`  MD:   ${artifacts.markdownPath}`)
      console.log(`  HTML: ${artifacts.htmlPath}`)
    }
  }

  if (report.status !== 'PASSED') {
    process.exitCode = 1
  }
}

void main().catch((error: unknown) => {
  console.error('[clinical-simulator] Fatal error:', error instanceof Error ? error.message : error)
  process.exitCode = 1
})
