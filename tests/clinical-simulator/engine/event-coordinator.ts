import { randomUUID } from 'node:crypto'
import type { ActorChannel, ActorRole } from '../fixtures/synthetic-identities'

export type EventStatus = 'started' | 'completed' | 'failed' | 'skipped' | 'warning'

export interface SimulationEvent {
  readonly eventId: string
  readonly scenarioId: string
  readonly correlationId: string
  readonly timestamp: string
  readonly actorId: string
  readonly role: ActorRole | 'director' | 'verifier' | 'provider'
  readonly channel: ActorChannel | 'system'
  readonly phase: string
  readonly action: string
  readonly status: EventStatus
  readonly durationMs?: number
  readonly details: Readonly<Record<string, unknown>>
}

const SENSITIVE_KEY_PATTERN = /(token|password|secret|authorization|cookie|apikey|api_key|service.?role)/i
const INLINE_BEARER_PATTERN = /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}\b/gi

function sanitizeValue(value: unknown): unknown {
  if (typeof value === 'string') {
    return value.replace(INLINE_BEARER_PATTERN, 'Bearer [REDACTED]')
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item))
  }
  if (value !== null && typeof value === 'object') {
    return sanitizeDetails(value as Record<string, unknown>)
  }
  return value
}

function sanitizeDetails(details: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(details)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      clean[key] = '[REDACTED]'
      continue
    }
    clean[key] = sanitizeValue(value)
  }
  return clean
}

let sequenceCounter = 0

/**
 * Generates a human-traceable scenario ID matching the format:
 *   SIM-2026-000123
 */
export function generateScenarioId(now = new Date(), customSequence?: number): string {
  const year = now.getUTCFullYear()
  sequenceCounter += 1
  const seq = customSequence ?? ((Math.floor(now.getTime() / 1000) % 900_000) + sequenceCounter)
  return `SIM-${year}-${String(seq).padStart(6, '0')}`
}

type EventListener = (_event: SimulationEvent) => void

/**
 * EventCoordinator correlates every actor step, provider response, and DB check
 * under a shared (scenarioId, correlationId) pair and allows deterministic
 * cross-actor synchronization (e.g., Doctor Web waiting for Patient Android queue entry).
 */
export class EventCoordinator {
  readonly scenarioId: string
  readonly correlationId: string
  private readonly events: SimulationEvent[] = []
  private readonly listeners = new Set<EventListener>()

  constructor(scenarioId?: string, correlationId?: string) {
    this.scenarioId = scenarioId ?? generateScenarioId()
    this.correlationId = correlationId ?? randomUUID()
  }

  emit(input: {
    readonly actorId: string
    readonly role: SimulationEvent['role']
    readonly channel: SimulationEvent['channel']
    readonly phase: string
    readonly action: string
    readonly status: EventStatus
    readonly durationMs?: number
    readonly details?: Record<string, unknown>
  }): SimulationEvent {
    const event: SimulationEvent = {
      eventId: randomUUID(),
      scenarioId: this.scenarioId,
      correlationId: this.correlationId,
      timestamp: new Date().toISOString(),
      actorId: input.actorId,
      role: input.role,
      channel: input.channel,
      phase: input.phase,
      action: input.action,
      status: input.status,
      ...(input.durationMs !== undefined ? { durationMs: input.durationMs } : {}),
      details: sanitizeDetails(input.details ?? {}),
    }

    this.events.push(event)
    for (const listener of this.listeners) {
      listener(event)
    }
    return event
  }

  subscribe(listener: EventListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /**
   * Waits until an event matching `predicate` has been emitted (either already
   * in the ledger or emitted before `timeoutMs`).
   */
  waitForEvent(
    predicate: (_event: SimulationEvent) => boolean,
    timeoutMs = 15_000,
  ): Promise<SimulationEvent> {
    const existing = this.events.find(predicate)
    if (existing) {
      return Promise.resolve(existing)
    }

    return new Promise<SimulationEvent>((resolve, reject) => {
      const timer = setTimeout(() => {
        unsubscribe()
        reject(
          new Error(
            `Timed out waiting for simulation event after ${timeoutMs}ms (scenario=${this.scenarioId})`,
          ),
        )
      }, timeoutMs)

      const unsubscribe = this.subscribe((event) => {
        if (predicate(event)) {
          clearTimeout(timer)
          unsubscribe()
          resolve(event)
        }
      })
    })
  }

  getTimeline(): readonly SimulationEvent[] {
    return [...this.events]
  }

  getCorrelationHeaders(): Record<string, string> {
    return {
      'x-autamedica-scenario-id': this.scenarioId,
      'x-autamedica-correlation-id': this.correlationId,
    }
  }
}
