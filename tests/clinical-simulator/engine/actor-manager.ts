import { AdminActor } from '../actors/admin'
import { DoctorAndroidActor, DoctorWebActor } from '../actors/doctor'
import { PatientAndroidActor, PatientWebActor } from '../actors/patient'
import { PharmacyActor } from '../actors/pharmacy'
import type { ActorRuntimeContext, ClinicalActor } from '../actors/types'
import type { CountryCode, SimulatorConfig } from '../fixtures/config'
import {
  createSyntheticAdmin,
  createSyntheticDoctor,
  createSyntheticPatient,
  createSyntheticPharmacy,
  type ActorRole,
  type SyntheticIdentity,
} from '../fixtures/synthetic-identities'
import { ProductionSafetyError } from './safety-guard'

export interface ActorProvisionOptions {
  readonly country: CountryCode
  readonly index?: number
  readonly canaryEmail?: string
  readonly existingIdentity?: SyntheticIdentity
}

/**
 * Resolves unique allowlisted canary emails per actor role.
 * Priority:
 *   1. Explicit per-role env vars (`SIM_CANARY_PATIENT_EMAIL`, etc.)
 *   2. Role-keyword matching inside `SIM_CANARY_ALLOWLIST_EMAILS`
 *   3. Non-overlapping positional fallback from remaining unused allowlist emails
 *
 * Guarantees the same email is NEVER assigned to two distinct roles.
 */
export function resolveCanaryRoleMap(config: SimulatorConfig): Partial<Record<ActorRole, string>> {
  const mapped: Partial<Record<ActorRole, string>> = {}
  const used = new Set<string>()
  const allowlist = config.prodCanary.allowlistEmails.map((e) => e.toLowerCase())
  const allowlistSet = new Set(allowlist)

  const assignIfAvailable = (role: ActorRole, email: string | undefined): void => {
    if (!email || mapped[role]) return
    const lower = email.toLowerCase()
    if (!allowlistSet.has(lower) || used.has(lower)) return
    mapped[role] = lower
    used.add(lower)
  }

  // 1. Explicit per-role overrides
  assignIfAvailable('patient', config.prodCanary.roleEmails.patient)
  assignIfAvailable('doctor', config.prodCanary.roleEmails.doctor)
  assignIfAvailable('pharmacy', config.prodCanary.roleEmails.pharmacy)
  assignIfAvailable('admin', config.prodCanary.roleEmails.admin)

  // 2. Keyword matching on remaining unused emails
  for (const lower of allowlist) {
    if (used.has(lower)) continue
    if (!mapped.patient && (lower.includes('patient') || lower.includes('paciente'))) {
      assignIfAvailable('patient', lower)
    } else if (!mapped.doctor && (lower.includes('doctor') || lower.includes('medico'))) {
      assignIfAvailable('doctor', lower)
    } else if (!mapped.pharmacy && (lower.includes('farmacia') || lower.includes('pharmacy'))) {
      assignIfAvailable('pharmacy', lower)
    } else if (!mapped.admin && lower.includes('admin')) {
      assignIfAvailable('admin', lower)
    }
  }

  // 3. Non-overlapping positional fallback using only remaining unassigned emails
  const remaining = allowlist.filter((e) => !used.has(e))
  const orderedRoles: readonly ActorRole[] = ['patient', 'doctor', 'pharmacy', 'admin']
  for (const role of orderedRoles) {
    if (mapped[role]) continue
    const next = remaining.shift()
    if (next) {
      assignIfAvailable(role, next)
    }
  }

  return mapped
}

/**
 * Computes the exact actor emails that a scenario will spawn in `prod-canary` mode.
 * If any required role lacks an allowlisted email, returns an explicit placeholder
 * that `evaluateScenarioSafety` will fail-closed reject as `PROD_CANARY_ACTOR_NOT_ALLOWLISTED`.
 */
export function resolvePlannedCanaryActorEmails(
  config: SimulatorConfig,
  requiredRoles: readonly ActorRole[],
): readonly string[] {
  const roleMap = resolveCanaryRoleMap(config)
  return requiredRoles.map((role) => roleMap[role] ?? `unassigned-canary-${role}@missing.invalid`)
}

/**
 * ActorManager instantiates independent clinical actors with separate sessions,
 * identities, and tools (Maestro / Companion Bridge / Playwright / API) so
 * multiple roles can operate concurrently without sharing credentials.
 */
export class ActorManager {
  private readonly ctx: ActorRuntimeContext
  private readonly activeActors: ClinicalActor[] = []
  private readonly allowlistByRole: Partial<Record<ActorRole, string>>

  constructor(ctx: ActorRuntimeContext) {
    this.ctx = ctx
    this.allowlistByRole = resolveCanaryRoleMap(ctx.config)
  }

  private resolveCanaryEmail(role: ActorRole, explicit?: string): string | undefined {
    if (explicit) return explicit
    if (this.ctx.config.executionMode === 'prod-canary') {
      const assigned = this.allowlistByRole[role]
      if (!assigned) {
        throw new ProductionSafetyError([
          {
            code: 'PROD_CANARY_ROLE_UNASSIGNED',
            severity: 'fatal',
            message: `No dedicated allowlisted canary email configured for role '${role}' in prod-canary mode.`,
          },
        ])
      }
      return assigned
    }
    return undefined
  }

  spawnPatientAndroid(options: ActorProvisionOptions): PatientAndroidActor {
    const canaryEmail = this.resolveCanaryEmail('patient', options.canaryEmail)
    const identity =
      options.existingIdentity !== undefined
        ? { ...options.existingIdentity, channel: 'android' as const }
        : createSyntheticPatient({
            scenarioId: this.ctx.coordinator.scenarioId,
            country: options.country,
            channel: 'android',
            ...(options.index !== undefined ? { index: options.index } : {}),
            ...(canaryEmail !== undefined ? { canaryEmail } : {}),
          })
    const actor = new PatientAndroidActor(identity, this.ctx)
    this.activeActors.push(actor)
    return actor
  }

  spawnPatientWeb(options: ActorProvisionOptions): PatientWebActor {
    const canaryEmail = this.resolveCanaryEmail('patient', options.canaryEmail)
    const identity =
      options.existingIdentity !== undefined
        ? { ...options.existingIdentity, channel: 'web' as const }
        : createSyntheticPatient({
            scenarioId: this.ctx.coordinator.scenarioId,
            country: options.country,
            channel: 'web',
            ...(options.index !== undefined ? { index: options.index } : {}),
            ...(canaryEmail !== undefined ? { canaryEmail } : {}),
          })
    const actor = new PatientWebActor(identity, this.ctx)
    this.activeActors.push(actor)
    return actor
  }

  spawnDoctorWeb(options: ActorProvisionOptions): DoctorWebActor {
    const canaryEmail = this.resolveCanaryEmail('doctor', options.canaryEmail)
    const identity =
      options.existingIdentity !== undefined
        ? { ...options.existingIdentity, channel: 'web' as const }
        : createSyntheticDoctor({
            scenarioId: this.ctx.coordinator.scenarioId,
            country: options.country,
            channel: 'web',
            ...(options.index !== undefined ? { index: options.index } : {}),
            ...(canaryEmail !== undefined ? { canaryEmail } : {}),
          })
    const actor = new DoctorWebActor(identity, this.ctx)
    this.activeActors.push(actor)
    return actor
  }

  spawnDoctorAndroid(options: ActorProvisionOptions): DoctorAndroidActor {
    const canaryEmail = this.resolveCanaryEmail('doctor', options.canaryEmail)
    const identity =
      options.existingIdentity !== undefined
        ? { ...options.existingIdentity, channel: 'android' as const }
        : createSyntheticDoctor({
            scenarioId: this.ctx.coordinator.scenarioId,
            country: options.country,
            channel: 'android',
            ...(options.index !== undefined ? { index: options.index } : {}),
            ...(canaryEmail !== undefined ? { canaryEmail } : {}),
          })
    const actor = new DoctorAndroidActor(identity, this.ctx)
    this.activeActors.push(actor)
    return actor
  }

  spawnPharmacy(options: ActorProvisionOptions): PharmacyActor {
    const canaryEmail = this.resolveCanaryEmail('pharmacy', options.canaryEmail)
    const identity = createSyntheticPharmacy({
      scenarioId: this.ctx.coordinator.scenarioId,
      country: options.country,
      ...(canaryEmail !== undefined ? { canaryEmail } : {}),
    })
    const actor = new PharmacyActor(identity, this.ctx)
    this.activeActors.push(actor)
    return actor
  }

  spawnAdmin(options: ActorProvisionOptions): AdminActor {
    const canaryEmail =
      this.ctx.config.executionMode === 'prod-canary'
        ? (options.canaryEmail ?? this.allowlistByRole.admin)
        : options.canaryEmail
    const identity = createSyntheticAdmin({
      scenarioId: this.ctx.coordinator.scenarioId,
      country: options.country,
      ...(canaryEmail !== undefined ? { canaryEmail } : {}),
    })
    const actor = new AdminActor(identity, this.ctx)
    this.activeActors.push(actor)
    return actor
  }

  getActiveActors(): readonly ClinicalActor[] {
    return [...this.activeActors]
  }

  async teardownAll(): Promise<void> {
    for (const actor of [...this.activeActors].reverse()) {
      try {
        await actor.teardown()
      } catch {
        // Guarantee remaining actors still tear down cleanly
      }
    }
    this.activeActors.length = 0
  }
}
