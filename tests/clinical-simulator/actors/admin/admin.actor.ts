import type { SupabaseReadProbeResult } from '../../assertions/supabase-verifier'
import type { SyntheticIdentity } from '../../fixtures/synthetic-identities'
import type { ActorRuntimeContext, ClinicalActor } from '../types'

export class AdminActor implements ClinicalActor {
  readonly identity: SyntheticIdentity
  readonly tool = 'playwright' as const
  private readonly ctx: ActorRuntimeContext

  constructor(identity: SyntheticIdentity, ctx: ActorRuntimeContext) {
    this.identity = identity
    this.ctx = ctx
  }

  async inspectQueueAndExceptions(requestId?: string): Promise<{
    readonly supabaseHealth: SupabaseReadProbeResult
    readonly queueStatus: string | null
    readonly pendingExceptions: number
  }> {
    const supabaseHealth = await this.ctx.supabaseVerifier.verifyReadOnlyHealth()
    const request = requestId ? this.ctx.store.getDispatchRequest(requestId) : null
    const failedEvents = this.ctx.coordinator
      .getTimeline()
      .filter((event) => event.status === 'failed')

    this.ctx.coordinator.emit({
      actorId: this.identity.id,
      role: 'admin',
      channel: 'web',
      phase: 'supervision',
      action: 'admin_inspected_queues_and_exceptions',
      status: supabaseHealth.connected ? 'completed' : 'warning',
      details: {
        adminUrl: this.ctx.config.endpoints.adminUrl,
        supabaseConnected: supabaseHealth.connected,
        supabaseMode: supabaseHealth.mode,
        requestId: requestId ?? null,
        queueStatus: request?.status ?? null,
        pendingExceptions: failedEvents.length,
      },
    })

    return {
      supabaseHealth,
      queueStatus: request?.status ?? null,
      pendingExceptions: failedEvents.length,
    }
  }

  async teardown(): Promise<void> {
    // No persistent browser session in dry-run/API mode
  }
}
