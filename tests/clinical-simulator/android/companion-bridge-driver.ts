import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { AndroidDriverConfig } from '../fixtures/config'
import type {
  AndroidActionResult,
  AndroidDriver,
  AndroidHealthStatus,
  AndroidHistorySnapshot,
} from './driver'

export interface BridgeFetchResponse {
  readonly ok: boolean
  readonly status: number
  json(): Promise<unknown>
  arrayBuffer(): Promise<ArrayBuffer>
  text(): Promise<string>
}

export type BridgeFetchLike = (
  _url: string,
  _init?: {
    method?: string
    headers?: Record<string, string>
    body?: string
    signal?: AbortSignal
  },
) => Promise<BridgeFetchResponse>

interface CompactUiNode {
  readonly ref?: string
  readonly path?: string
  readonly text?: string
  readonly contentDescription?: string
  readonly hint?: string
  readonly editable?: boolean
}

const TERMUX_PACKAGE = 'com.termux'

/**
 * TypeScript adapter for the AutaMedica Companion Bridge HTTP API
 * (http://127.0.0.1:18775).
 *
 * Implements the Tiered Automation Strategy:
 * - Fast Focus Guard via GET /v1/ui before mutating taps
 * - Semantic Accessibility Tree (/v1/ui/compact, /v1/click_text, /v1/set_text)
 * - Clean teardown returning focus to Termux (com.termux)
 */
export class CompanionBridgeAndroidDriver implements AndroidDriver {
  readonly kind = 'companion-bridge' as const
  readonly packageName: string
  private readonly baseUrl: string
  private readonly tokenFile: string
  private readonly returnToTermuxOnTeardown: boolean
  private readonly fetchImpl: BridgeFetchLike
  private readonly evidenceDir: string
  private cachedToken: string | null = null

  constructor(
    config: AndroidDriverConfig,
    options?: {
      readonly fetchImpl?: BridgeFetchLike
      readonly evidenceDir?: string
      readonly token?: string
    },
  ) {
    this.packageName = config.packageName
    this.baseUrl = config.companionBridgeUrl.replace(/\/+$/, '')
    this.tokenFile = config.companionBridgeTokenFile
    this.returnToTermuxOnTeardown = config.companionReturnToTermux
    this.fetchImpl = options?.fetchImpl ?? (globalThis.fetch as unknown as BridgeFetchLike)
    this.evidenceDir =
      options?.evidenceDir ??
      resolve(dirname(fileURLToPath(import.meta.url)), '../reports/screenshots')
    if (options?.token) {
      this.cachedToken = options.token
    }
  }

  private resolveBearerToken(): string {
    if (this.cachedToken !== null) return this.cachedToken
    if (existsSync(this.tokenFile)) {
      this.cachedToken = readFileSync(this.tokenFile, 'utf8').trim()
      return this.cachedToken
    }
    this.cachedToken = ''
    return ''
  }

  private headers(): Record<string, string> {
    const token = this.resolveBearerToken()
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    }
  }

  private async requestJson(
    method: 'GET' | 'POST',
    path: string,
    body?: Record<string, unknown>,
    timeoutMs = 10_000,
  ): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method,
        headers: this.headers(),
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        signal: controller.signal,
      })
      const raw = await response.json().catch(() => ({}))
      const data =
        raw !== null && typeof raw === 'object' && !Array.isArray(raw)
          ? (raw as Record<string, unknown>)
          : { value: raw }
      return { ok: response.ok, status: response.status, data }
    } finally {
      clearTimeout(timer)
    }
  }

  async foregroundPackage(): Promise<string | null> {
    const res = await this.requestJson('GET', '/v1/ui', undefined, 5_000)
    if (!res.ok) return null
    const pkg = res.data.packageName ?? res.data.package ?? res.data.foregroundPackage
    return typeof pkg === 'string' && pkg.trim() ? pkg.trim() : null
  }

  private async ensureTargetFocus(): Promise<{ focused: boolean; currentPackage: string | null }> {
    const current = await this.foregroundPackage()
    if (current === this.packageName) {
      return { focused: true, currentPackage: current }
    }
    // Never tap blindly if user is in another unrelated app
    return { focused: false, currentPackage: current }
  }

  async healthCheck(): Promise<AndroidHealthStatus> {
    try {
      const res = await this.requestJson('GET', '/v1/health', undefined, 4_000)
      return {
        available: res.ok && Boolean(res.data.accessibility ?? res.data.ok ?? true),
        driver: this.kind,
        details: {
          status: res.status,
          baseUrl: this.baseUrl,
          ...res.data,
        },
      }
    } catch (error) {
      return {
        available: false,
        driver: this.kind,
        details: {
          baseUrl: this.baseUrl,
          error: error instanceof Error ? error.message : String(error),
        },
      }
    }
  }

  async launchApp(): Promise<AndroidActionResult> {
    const start = Date.now()
    const res = await this.requestJson('POST', '/v1/open', { package: this.packageName })
    return {
      ok: res.ok,
      driver: this.kind,
      action: 'launchApp',
      durationMs: Date.now() - start,
      details: { packageName: this.packageName, status: res.status },
      ...(res.ok ? {} : { error: `Bridge /v1/open returned HTTP ${res.status}` }),
    }
  }

  /**
   * Executes named high-level flows via semantic Accessibility Tree commands
   * so the same scenario logic runs seamlessly on Companion Bridge or Maestro.
   */
  async runFlow(flowName: string, env: Record<string, string>): Promise<AndroidActionResult> {
    const start = Date.now()
    const launch = await this.launchApp()
    if (!launch.ok) return launch

    const focus = await this.ensureTargetFocus()
    if (!focus.focused) {
      return {
        ok: false,
        driver: this.kind,
        action: `runFlow:${flowName}`,
        durationMs: Date.now() - start,
        details: { flowName, foregroundPackage: focus.currentPackage },
        error: `Focus guard aborted '${flowName}': foreground package is '${focus.currentPackage ?? 'locked/unknown'}', expected '${this.packageName}'`,
      }
    }

    const steps: string[] = []
    if (flowName === 'patient-login' && env.PATIENT_EMAIL && env.PATIENT_PASSWORD) {
      const emailRes = await this.enterText('email', env.PATIENT_EMAIL)
      steps.push(`enterEmail:${emailRes.ok}`)
      const passRes = await this.enterText('password', env.PATIENT_PASSWORD)
      steps.push(`enterPassword:${passRes.ok}`)
      const tapRes = await this.tapText(env.LOGIN_BUTTON_TEXT || 'Iniciar sesión')
      steps.push(`tapLogin:${tapRes.ok}`)
      if (!emailRes.ok || !passRes.ok || !tapRes.ok) {
        return {
          ok: false,
          driver: this.kind,
          action: `runFlow:${flowName}`,
          durationMs: Date.now() - start,
          details: { flowName, steps },
          error: 'One or more Companion Bridge login steps failed',
        }
      }
    } else if (flowName === 'patient-pharmacy-qr-intake') {
      const ctaText = env.QR_CTA_TEXT || 'Consulta Express'
      const tapRes = await this.tapText(ctaText)
      steps.push(`tapCta:${tapRes.ok}`)
      if (!tapRes.ok) {
        return {
          ok: false,
          driver: this.kind,
          action: `runFlow:${flowName}`,
          durationMs: Date.now() - start,
          details: { flowName, steps },
          error: tapRes.error ?? 'Failed to open QR pharmacy intake flow',
        }
      }
    } else if (flowName === 'patient-verify-history') {
      const tabText = env.HISTORY_TAB_TEXT || 'Historial'
      const waitRes = await this.waitForText(tabText, 8_000)
      steps.push(`waitHistory:${waitRes.ok}`)
      if (!waitRes.ok) {
        return {
          ok: false,
          driver: this.kind,
          action: `runFlow:${flowName}`,
          durationMs: Date.now() - start,
          details: { flowName, steps },
          error: waitRes.error ?? 'History screen not visible',
        }
      }
    } else {
      steps.push('foregroundVerified')
    }

    return {
      ok: true,
      driver: this.kind,
      action: `runFlow:${flowName}`,
      durationMs: Date.now() - start,
      details: { flowName, steps, foregroundPackage: focus.currentPackage },
    }
  }

  async tapText(text: string, timeoutMs = 8_000): Promise<AndroidActionResult> {
    const start = Date.now()
    const focus = await this.ensureTargetFocus()
    if (!focus.focused) {
      return {
        ok: false,
        driver: this.kind,
        action: 'tapText',
        durationMs: Date.now() - start,
        details: { text, foregroundPackage: focus.currentPackage },
        error: `Focus guard blocked tapText('${text}'): foreground is '${focus.currentPackage ?? 'unknown'}'`,
      }
    }

    const res = await this.requestJson('POST', '/v1/click_text', {
      text,
      timeout_ms: timeoutMs,
    })

    return {
      ok: res.ok,
      driver: this.kind,
      action: 'tapText',
      durationMs: Date.now() - start,
      details: { text, status: res.status },
      ...(res.ok ? {} : { error: `click_text('${text}') failed with HTTP ${res.status}` }),
    }
  }

  async enterText(targetHintOrPath: string, value: string): Promise<AndroidActionResult> {
    const start = Date.now()
    const focus = await this.ensureTargetFocus()
    if (!focus.focused) {
      return {
        ok: false,
        driver: this.kind,
        action: 'enterText',
        durationMs: Date.now() - start,
        details: { targetHintOrPath, foregroundPackage: focus.currentPackage },
        error: `Focus guard blocked enterText: foreground is '${focus.currentPackage ?? 'unknown'}'`,
      }
    }

    let targetPath = targetHintOrPath
    if (!/^\d+(?:\.\d+)*$/.test(targetHintOrPath)) {
      const compact = await this.requestJson('GET', '/v1/ui/compact')
      const elements = Array.isArray(compact.data.elements)
        ? (compact.data.elements as CompactUiNode[])
        : []
      const needle = targetHintOrPath.toLowerCase()
      const matched = elements.find(
        (node) =>
          node.editable &&
          ((node.hint ?? '').toLowerCase().includes(needle) ||
            (node.text ?? '').toLowerCase().includes(needle) ||
            (node.contentDescription ?? '').toLowerCase().includes(needle)),
      )
      if (!matched?.path) {
        return {
          ok: false,
          driver: this.kind,
          action: 'enterText',
          durationMs: Date.now() - start,
          details: { targetHintOrPath, editableNodesChecked: elements.length },
          error: `No editable accessibility node matching '${targetHintOrPath}'`,
        }
      }
      targetPath = matched.path
    }

    const res = await this.requestJson('POST', '/v1/set_text', {
      path: targetPath,
      text: value,
    })
    return {
      ok: res.ok,
      driver: this.kind,
      action: 'enterText',
      durationMs: Date.now() - start,
      details: { targetPath, valueLength: value.length, status: res.status },
      ...(res.ok ? {} : { error: `set_text failed with HTTP ${res.status}` }),
    }
  }

  async waitForText(text: string, timeoutMs = 8_000): Promise<AndroidActionResult> {
    const start = Date.now()
    const deadline = start + timeoutMs
    const needle = text.toLowerCase()

    while (Date.now() <= deadline) {
      const compact = await this.requestJson('GET', '/v1/ui/compact', undefined, 4_000)
      if (compact.ok) {
        const elements = Array.isArray(compact.data.elements)
          ? (compact.data.elements as CompactUiNode[])
          : []
        const found = elements.some(
          (node) =>
            (node.text ?? '').toLowerCase().includes(needle) ||
            (node.contentDescription ?? '').toLowerCase().includes(needle),
        )
        if (found) {
          return {
            ok: true,
            driver: this.kind,
            action: 'waitForText',
            durationMs: Date.now() - start,
            details: { text },
          }
        }
      }
      if (Date.now() + 250 > deadline) break
      await new Promise((r) => setTimeout(r, 250))
    }

    return {
      ok: false,
      driver: this.kind,
      action: 'waitForText',
      durationMs: Date.now() - start,
      details: { text, timeoutMs },
      error: `Timed out waiting for text '${text}' on Android UI`,
    }
  }

  async captureEvidence(name: string): Promise<AndroidActionResult> {
    const start = Date.now()
    const safeName = name.replace(/[^a-zA-Z0-9._-]/g, '_')
    const outputPath = resolve(this.evidenceDir, `${safeName}.png`)
    const response = await this.fetchImpl(`${this.baseUrl}/v1/screenshot`, {
      method: 'GET',
      headers: this.headers(),
    })

    if (!response.ok) {
      return {
        ok: false,
        driver: this.kind,
        action: 'captureEvidence',
        durationMs: Date.now() - start,
        details: { status: response.status },
        error: `Screenshot endpoint returned HTTP ${response.status}`,
      }
    }

    mkdirSync(dirname(outputPath), { recursive: true })
    const bytes = new Uint8Array(await response.arrayBuffer())
    writeFileSync(outputPath, bytes)

    return {
      ok: true,
      driver: this.kind,
      action: 'captureEvidence',
      durationMs: Date.now() - start,
      details: { outputPath, bytes: bytes.byteLength },
    }
  }

  async readHistorySnapshot(): Promise<AndroidHistorySnapshot> {
    const compact = await this.requestJson('GET', '/v1/ui/compact', undefined, 5_000)
    const elements = Array.isArray(compact.data.elements)
      ? (compact.data.elements as CompactUiNode[])
      : []

    const labels = elements
      .map((node) => node.text ?? node.contentDescription ?? '')
      .filter((label) => label.trim().length > 0)

    const cuirMatches = labels.flatMap((label) => label.match(/\bCUIR-[A-Z0-9-]+\b/gi) ?? [])
    const uuidMatches = labels.flatMap(
      (label) =>
        label.match(/\b[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/gi) ??
        [],
    )

    return {
      consultationIds: [...new Set(uuidMatches)],
      documentIds: [...new Set(uuidMatches)],
      prescriptionCuirs: [...new Set(cuirMatches)],
      visibleLabels: labels,
    }
  }

  async teardown(): Promise<void> {
    if (!this.returnToTermuxOnTeardown) return
    try {
      await this.requestJson('POST', '/v1/open', { package: TERMUX_PACKAGE }, 3_000)
    } catch {
      // Best-effort return to Termux during teardown
    }
  }
}
