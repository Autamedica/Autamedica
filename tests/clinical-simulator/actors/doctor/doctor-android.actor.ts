import { assertOperationAllowed } from '../../engine/safety-guard'
import type { SyntheticIdentity } from '../../fixtures/synthetic-identities'
import type { ActorRuntimeContext, ClinicalActor } from '../types'

export class DoctorAndroidActor implements ClinicalActor {
  readonly identity: SyntheticIdentity
  readonly tool: 'maestro' | 'companion-bridge'
  private readonly ctx: ActorRuntimeContext

  constructor(identity: SyntheticIdentity, ctx: ActorRuntimeContext) {
    this.identity = identity
    this.tool = ctx.androidDriver.kind === 'companion-bridge' ? 'companion-bridge' : 'maestro'
    this.ctx = ctx
  }

  async claimOnDutyConsultation(requestId: string): Promise<{
    readonly claimed: boolean
    readonly code: 'CLAIMED' | 'CONFLICT' | 'NOT_FOUND'
  }> {
    assertOperationAllowed(this.ctx.config, 'claim_consultation', {
      actorEmail: this.identity.email,
    })

    await this.ctx.androidDriver.runFlow('doctor-on-duty-claim', {
      SCENARIO_ID: this.ctx.coordinator.scenarioId,
      REQUEST_ID: requestId,
    })

    const result = this.ctx.store.claimDispatchRequest(requestId, this.identity.id)

    this.ctx.coordinator.emit({
      actorId: this.identity.id,
      role: 'doctor',
      channel: 'android',
      phase: 'assignment',
      action: result.ok ? 'doctor_android_claimed_consultation' : 'doctor_android_claim_conflict',
      status: result.ok ? 'completed' : 'warning',
      details: {
        requestId,
        code: result.code,
        driver: this.ctx.androidDriver.kind,
      },
    })

    return { claimed: result.ok, code: result.code }
  }

  async closeTeleconsultation(requestId: string): Promise<{ readonly closed: boolean }> {
    await this.ctx.androidDriver.runFlow('doctor-teleconsult-close', {
      SCENARIO_ID: this.ctx.coordinator.scenarioId,
      REQUEST_ID: requestId,
    })

    const updated = this.ctx.store.updateDispatchStatus(requestId, 'completed')

    this.ctx.coordinator.emit({
      actorId: this.identity.id,
      role: 'doctor',
      channel: 'android',
      phase: 'teleconsultation',
      action: 'doctor_android_closed_consultation',
      status: updated ? 'completed' : 'failed',
      details: {
        requestId,
        finalStatus: updated?.status ?? 'missing',
      },
    })

    return { closed: Boolean(updated) }
  }

  async teardown(): Promise<void> {
    await this.ctx.androidDriver.teardown()
  }
}
