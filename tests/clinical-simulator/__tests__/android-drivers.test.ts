import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  CompanionBridgeAndroidDriver,
  type BridgeFetchLike,
} from '../android/companion-bridge-driver'
import { MaestroAndroidDriver, type ExecCommandFn } from '../android/maestro-driver'
import type { AndroidDriverConfig } from '../fixtures/config'

const baseAndroidConfig: AndroidDriverConfig = {
  driver: 'companion-bridge',
  packageName: 'com.autamedica.android',
  deviceId: 'emulator-5554',
  maestroBin: 'maestro',
  companionBridgeUrl: 'http://127.0.0.1:18775',
  companionBridgeTokenFile: '/nonexistent/token',
  companionReturnToTermux: true,
}

describe('Android Drivers (Companion Bridge & Maestro)', () => {
  it('CompanionBridge enforces focus guard, resolves editable nodes via /v1/ui/compact, and returns to Termux on teardown', async () => {
    const calls: Array<{ url: string; method: string; body?: string }> = []
    let foreground = 'com.whatsapp'

    const mockFetch: BridgeFetchLike = async (url, init) => {
      calls.push({
        url,
        method: init?.method ?? 'GET',
        ...(init?.body !== undefined ? { body: init.body } : {}),
      })

      if (url.endsWith('/v1/health')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ accessibility: true, cdpProxyListening: true }),
          arrayBuffer: async () => new ArrayBuffer(0),
          text: async () => '',
        }
      }
      if (url.endsWith('/v1/ui')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ packageName: foreground }),
          arrayBuffer: async () => new ArrayBuffer(0),
          text: async () => '',
        }
      }
      if (url.endsWith('/v1/ui/compact')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            elements: [
              { path: '0.1.2', hint: 'Email', editable: true, text: '' },
              { path: '0.2.1', text: 'Receta CUIR-AR-000123 activa', editable: false },
            ],
          }),
          arrayBuffer: async () => new ArrayBuffer(0),
          text: async () => '',
        }
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ ok: true }),
        arrayBuffer: async () => new Uint8Array([137, 80, 78, 71]).buffer,
        text: async () => 'ok',
      }
    }

    const driver = new CompanionBridgeAndroidDriver(baseAndroidConfig, {
      fetchImpl: mockFetch,
      token: 'test-bridge-token',
    })

    const health = await driver.healthCheck()
    expect(health.available).toBe(true)

    // Focus guard MUST block tap when foreground is WhatsApp
    const blockedTap = await driver.tapText('Consulta Express')
    expect(blockedTap.ok).toBe(false)
    expect(blockedTap.error).toContain('Focus guard')

    // Switch foreground to AutaMedica and verify semantic actions work
    foreground = 'com.autamedica.android'
    const enterRes = await driver.enterText('email', 'patient@example.com')
    expect(enterRes.ok).toBe(true)
    expect(calls.some((c) => c.url.endsWith('/v1/set_text') && c.body?.includes('"0.1.2"'))).toBe(
      true,
    )

    const history = await driver.readHistorySnapshot()
    expect(history.prescriptionCuirs).toContain('CUIR-AR-000123')

    await driver.teardown()
    expect(
      calls.some((c) => c.url.endsWith('/v1/open') && c.body?.includes('com.termux')),
    ).toBe(true)
  })

  it('MaestroAndroidDriver invokes YAML flows with APP_ID and env vars, and validates flow existence', async () => {
    const flowsDir = resolve(dirname(fileURLToPath(import.meta.url)), '../android/maestro')
    for (const expectedFlow of [
      'patient-login.yaml',
      'patient-pharmacy-qr-intake.yaml',
      'patient-verify-history.yaml',
      'doctor-on-duty-claim.yaml',
      'doctor-teleconsult-close.yaml',
    ]) {
      expect(existsSync(resolve(flowsDir, expectedFlow))).toBe(true)
    }

    const invocations: Array<{ file: string; args: readonly string[] }> = []
    const mockExec: ExecCommandFn = async (file, args) => {
      invocations.push({ file, args })
      if (args.includes('--version')) return { stdout: '1.39.0', stderr: '' }
      return { stdout: 'Flow passed', stderr: '' }
    }

    const driver = new MaestroAndroidDriver(
      { ...baseAndroidConfig, driver: 'maestro' },
      { flowsDir, execFn: mockExec },
    )

    const health = await driver.healthCheck()
    expect(health.available).toBe(true)
    expect(health.details.version).toBe('1.39.0')

    const res = await driver.runFlow('patient-pharmacy-qr-intake', {
      SCENARIO_ID: 'SIM-2026-000123',
      CARE_COUNTRY: 'AR',
    })
    expect(res.ok).toBe(true)
    const runCall = invocations.find((inv) => inv.args[0] === 'test')
    expect(runCall?.args).toContain('APP_ID=com.autamedica.android')
    expect(runCall?.args).toContain('SCENARIO_ID=SIM-2026-000123')
    expect(runCall?.args).toContain('--device')
    expect(runCall?.args).toContain('emulator-5554')

    const missing = await driver.runFlow('does-not-exist', {})
    expect(missing.ok).toBe(false)
    expect(missing.error).toContain('not found')
  })
})
