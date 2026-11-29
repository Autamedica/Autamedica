import type { AndroidDriverConfig, AndroidDriverKind } from '../fixtures/config'

export interface AndroidActionResult {
  readonly ok: boolean
  readonly driver: AndroidDriverKind
  readonly action: string
  readonly durationMs: number
  readonly details: Readonly<Record<string, unknown>>
  readonly error?: string
}

export interface AndroidHealthStatus {
  readonly available: boolean
  readonly driver: AndroidDriverKind
  readonly details: Readonly<Record<string, unknown>>
}

export interface AndroidHistorySnapshot {
  readonly consultationIds: readonly string[]
  readonly documentIds: readonly string[]
  readonly prescriptionCuirs: readonly string[]
  readonly visibleLabels: readonly string[]
}

export interface AndroidDriver {
  readonly kind: AndroidDriverKind
  readonly packageName: string
  healthCheck(): Promise<AndroidHealthStatus>
  launchApp(): Promise<AndroidActionResult>
  runFlow(_flowName: string, _env: Record<string, string>): Promise<AndroidActionResult>
  tapText(_text: string, _timeoutMs?: number): Promise<AndroidActionResult>
  enterText(_targetHintOrPath: string, _value: string): Promise<AndroidActionResult>
  waitForText(_text: string, _timeoutMs?: number): Promise<AndroidActionResult>
  captureEvidence(_name: string): Promise<AndroidActionResult>
  readHistorySnapshot(): Promise<AndroidHistorySnapshot>
  teardown(): Promise<void>
}

export class DryRunAndroidDriver implements AndroidDriver {
  readonly kind: AndroidDriverKind = 'dry-run'
  readonly packageName: string
  private readonly executedSteps: Array<{ action: string; params: Record<string, unknown> }> = []
  private historySnapshot: AndroidHistorySnapshot = {
    consultationIds: [],
    documentIds: [],
    prescriptionCuirs: [],
    visibleLabels: ['AutaMedica', 'Histórico', 'Historial clínico'],
  }

  constructor(packageName = 'com.autamedica.android') {
    this.packageName = packageName
  }

  seedHistorySnapshot(snapshot: AndroidHistorySnapshot): void {
    this.historySnapshot = snapshot
  }

  getExecutedSteps(): readonly { action: string; params: Record<string, unknown> }[] {
    return [...this.executedSteps]
  }

  async healthCheck(): Promise<AndroidHealthStatus> {
    return {
      available: true,
      driver: this.kind,
      details: { mode: 'dry-run', packageName: this.packageName },
    }
  }

  async launchApp(): Promise<AndroidActionResult> {
    this.executedSteps.push({ action: 'launchApp', params: { packageName: this.packageName } })
    return {
      ok: true,
      driver: this.kind,
      action: 'launchApp',
      durationMs: 1,
      details: { packageName: this.packageName, simulated: true },
    }
  }

  async runFlow(flowName: string, env: Record<string, string>): Promise<AndroidActionResult> {
    this.executedSteps.push({ action: 'runFlow', params: { flowName, envKeys: Object.keys(env) } })
    return {
      ok: true,
      driver: this.kind,
      action: `runFlow:${flowName}`,
      durationMs: 2,
      details: { flowName, envKeys: Object.keys(env), simulated: true },
    }
  }

  async tapText(text: string, timeoutMs = 5000): Promise<AndroidActionResult> {
    this.executedSteps.push({ action: 'tapText', params: { text, timeoutMs } })
    return {
      ok: true,
      driver: this.kind,
      action: 'tapText',
      durationMs: 1,
      details: { text, simulated: true },
    }
  }

  async enterText(targetHintOrPath: string, value: string): Promise<AndroidActionResult> {
    this.executedSteps.push({
      action: 'enterText',
      params: { targetHintOrPath, valueLength: value.length },
    })
    return {
      ok: true,
      driver: this.kind,
      action: 'enterText',
      durationMs: 1,
      details: { targetHintOrPath, valueLength: value.length, simulated: true },
    }
  }

  async waitForText(text: string, timeoutMs = 5000): Promise<AndroidActionResult> {
    this.executedSteps.push({ action: 'waitForText', params: { text, timeoutMs } })
    return {
      ok: true,
      driver: this.kind,
      action: 'waitForText',
      durationMs: 1,
      details: { text, simulated: true },
    }
  }

  async captureEvidence(name: string): Promise<AndroidActionResult> {
    this.executedSteps.push({ action: 'captureEvidence', params: { name } })
    return {
      ok: true,
      driver: this.kind,
      action: 'captureEvidence',
      durationMs: 1,
      details: { evidenceName: name, simulated: true },
    }
  }

  async readHistorySnapshot(): Promise<AndroidHistorySnapshot> {
    return this.historySnapshot
  }

  async teardown(): Promise<void> {
    this.executedSteps.push({ action: 'teardown', params: {} })
  }
}

export type AndroidDriverFactory = (_config: AndroidDriverConfig) => AndroidDriver
