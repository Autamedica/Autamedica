import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import type { AndroidDriverConfig } from '../fixtures/config'
import type {
  AndroidActionResult,
  AndroidDriver,
  AndroidHealthStatus,
  AndroidHistorySnapshot,
} from './driver'

const execFileAsync = promisify(execFile)

export type ExecCommandFn = (
  _file: string,
  _args: readonly string[],
  _options?: { readonly timeout?: number; readonly env?: NodeJS.ProcessEnv },
) => Promise<{ readonly stdout: string; readonly stderr: string }>

const defaultExec: ExecCommandFn = async (file, args, options) => {
  const result = await execFileAsync(file, [...args], {
    timeout: options?.timeout ?? 60_000,
    env: options?.env ?? process.env,
  })
  return { stdout: result.stdout, stderr: result.stderr }
}

/**
 * Maestro CLI driver for CI and Android emulator execution.
 * Runs declarative YAML flows stored in `tests/clinical-simulator/android/maestro/`.
 */
export class MaestroAndroidDriver implements AndroidDriver {
  readonly kind = 'maestro' as const
  readonly packageName: string
  private readonly maestroBin: string
  private readonly deviceId: string
  private readonly flowsDir: string
  private readonly execFn: ExecCommandFn

  constructor(
    config: AndroidDriverConfig,
    options?: {
      readonly flowsDir?: string
      readonly execFn?: ExecCommandFn
    },
  ) {
    this.packageName = config.packageName
    this.maestroBin = config.maestroBin
    this.deviceId = config.deviceId
    this.flowsDir =
      options?.flowsDir ?? resolve(dirname(fileURLToPath(import.meta.url)), 'maestro')
    this.execFn = options?.execFn ?? defaultExec
  }

  async healthCheck(): Promise<AndroidHealthStatus> {
    try {
      const { stdout } = await this.execFn(this.maestroBin, ['--version'], { timeout: 5_000 })
      return {
        available: true,
        driver: this.kind,
        details: { version: stdout.trim(), flowsDir: this.flowsDir, deviceId: this.deviceId },
      }
    } catch (error) {
      return {
        available: false,
        driver: this.kind,
        details: {
          maestroBin: this.maestroBin,
          error: error instanceof Error ? error.message : String(error),
        },
      }
    }
  }

  async launchApp(): Promise<AndroidActionResult> {
    return this.runFlow('patient-login', {
      APP_ID: this.packageName,
      LAUNCH_ONLY: 'true',
    })
  }

  async runFlow(flowName: string, env: Record<string, string>): Promise<AndroidActionResult> {
    const start = Date.now()
    const filename = flowName.endsWith('.yaml') ? flowName : `${flowName}.yaml`
    const flowPath = resolve(this.flowsDir, filename)

    if (!existsSync(flowPath)) {
      return {
        ok: false,
        driver: this.kind,
        action: `runFlow:${flowName}`,
        durationMs: Date.now() - start,
        details: { flowPath },
        error: `Maestro flow file not found: ${flowPath}`,
      }
    }

    const args: string[] = ['test']
    if (this.deviceId) {
      args.push('--device', this.deviceId)
    }
    args.push('-e', `APP_ID=${this.packageName}`)
    for (const [key, value] of Object.entries(env)) {
      args.push('-e', `${key}=${value}`)
    }
    args.push(flowPath)

    try {
      const { stdout, stderr } = await this.execFn(this.maestroBin, args, { timeout: 120_000 })
      return {
        ok: true,
        driver: this.kind,
        action: `runFlow:${flowName}`,
        durationMs: Date.now() - start,
        details: {
          flowPath,
          stdoutTail: stdout.slice(-400),
          ...(stderr.trim() ? { stderrTail: stderr.slice(-200) } : {}),
        },
      }
    } catch (error) {
      return {
        ok: false,
        driver: this.kind,
        action: `runFlow:${flowName}`,
        durationMs: Date.now() - start,
        details: { flowPath },
        error: error instanceof Error ? error.message : String(error),
      }
    }
  }

  async tapText(text: string): Promise<AndroidActionResult> {
    return {
      ok: true,
      driver: this.kind,
      action: 'tapText',
      durationMs: 0,
      details: {
        delegatedToFlow: true,
        text,
        note: 'Maestro executes taps declaratively inside YAML flows via runFlow()',
      },
    }
  }

  async enterText(targetHintOrPath: string, value: string): Promise<AndroidActionResult> {
    return {
      ok: true,
      driver: this.kind,
      action: 'enterText',
      durationMs: 0,
      details: {
        delegatedToFlow: true,
        targetHintOrPath,
        valueLength: value.length,
      },
    }
  }

  async waitForText(text: string): Promise<AndroidActionResult> {
    return {
      ok: true,
      driver: this.kind,
      action: 'waitForText',
      durationMs: 0,
      details: { delegatedToFlow: true, text },
    }
  }

  async captureEvidence(name: string): Promise<AndroidActionResult> {
    return {
      ok: true,
      driver: this.kind,
      action: 'captureEvidence',
      durationMs: 0,
      details: {
        evidenceName: name,
        note: 'Maestro captures screenshots via takeScreenshot inside YAML flows',
      },
    }
  }

  async readHistorySnapshot(): Promise<AndroidHistorySnapshot> {
    return {
      consultationIds: [],
      documentIds: [],
      prescriptionCuirs: [],
      visibleLabels: [],
    }
  }

  async teardown(): Promise<void> {
    // Maestro cleans up its own driver session on process exit.
  }
}
