import type { ActorManager } from './actor-manager'
import type { EventCoordinator } from './event-coordinator'

export type CleanupHook = () => Promise<void> | void

/**
 * LifecycleManager guarantees deterministic setup and fail-safe teardown of
 * actors, WireMock fault mappings, Android device focus (return to Termux),
 * and synthetic staging records in LIFO order.
 */
export class LifecycleManager {
  private readonly coordinator: EventCoordinator
  private readonly cleanups: Array<{ readonly label: string; readonly fn: CleanupHook }> = []
  private tornDown = false

  constructor(coordinator: EventCoordinator) {
    this.coordinator = coordinator
  }

  registerCleanup(label: string, fn: CleanupHook): void {
    this.cleanups.push({ label, fn })
  }

  async teardown(actorManager: ActorManager): Promise<{ readonly errors: readonly string[] }> {
    if (this.tornDown) return { errors: [] }
    this.tornDown = true

    const errors: string[] = []

    try {
      await actorManager.teardownAll()
    } catch (error) {
      errors.push(`actorManager.teardownAll: ${error instanceof Error ? error.message : String(error)}`)
    }

    for (const hook of [...this.cleanups].reverse()) {
      try {
        await hook.fn()
      } catch (error) {
        errors.push(`${hook.label}: ${error instanceof Error ? error.message : String(error)}`)
      }
    }

    this.coordinator.emit({
      actorId: 'lifecycle-manager',
      role: 'director',
      channel: 'system',
      phase: 'teardown',
      action: 'simulation_lifecycle_cleaned_up',
      status: errors.length === 0 ? 'completed' : 'warning',
      details: {
        hooksExecuted: this.cleanups.length,
        cleanupErrors: errors,
      },
    })

    return { errors }
  }
}
