import type { AndroidDriverConfig } from '../fixtures/config'
import { CompanionBridgeAndroidDriver } from './companion-bridge-driver'
import { DryRunAndroidDriver, type AndroidDriver } from './driver'
import { MaestroAndroidDriver } from './maestro-driver'

export { CompanionBridgeAndroidDriver } from './companion-bridge-driver'
export {
  DryRunAndroidDriver,
  type AndroidActionResult,
  type AndroidDriver,
  type AndroidDriverFactory,
  type AndroidHealthStatus,
  type AndroidHistorySnapshot,
} from './driver'
export { MaestroAndroidDriver, type ExecCommandFn } from './maestro-driver'

export function createAndroidDriver(config: AndroidDriverConfig): AndroidDriver {
  if (config.driver === 'companion-bridge') {
    return new CompanionBridgeAndroidDriver(config)
  }
  if (config.driver === 'maestro') {
    return new MaestroAndroidDriver(config)
  }
  return new DryRunAndroidDriver(config.packageName)
}
