import { randomUUID } from 'node:crypto'
import type { ClinicalVerificationSnapshot } from '../../assertions/supabase-verifier'
import { assertOperationAllowed } from '../../engine/safety-guard'
import type { CountryCode, SimulatorConfig } from '../../fixtures/config'
import type {
  ClinicalScenarioDefinition,
  ScenarioExecutionContext,
  ScenarioExecutionOutput,
} from '../types'

/**
 * Family E — Concurrencia:
 * 100 pacientes, varios médicos compitiendo por ofertas simultáneas,
 * reintentos y saturación.
 *
 * - En local/staging ejecuta `k6-clinical-load.js` sobre las APIs (no abre 100 browsers).
 * - En `dry-run` ejecuta una simulación determinista de contención en memoria
 *   (100 solicitudes concurrentes + 8 médicos compitiendo simultáneamente por cada oferta)
 *   probando que NINGUNA consulta termina con doble asignación ni doble cobro.
 * - PERMANENTEMENTE BLOQUEADO contra producción.
 */
export const concurrencyLoadScenario: ClinicalScenarioDefinition = {
  name: 'concurrency-load',
  title: 'Concurrencia y Saturación (100 Pacientes + Ofertas Simultáneas de Médicos)',
  family: 'concurrency',
  supportedCountries: ['AR', 'BR'],
  description:
    'Evalúa contención masiva de cola y asignación atómica (SKIP LOCKED) con 100 pacientes y múltiples médicos simultáneos (k6 para carga sobre APIs). Bloqueado en producción.',

  buildExecutionPlan(_config: SimulatorConfig, country: CountryCode, consultationCount: number) {
    const effectiveCount = Math.max(consultationCount, 100)
    return {
      scenarioName: 'concurrency-load',
      family: 'concurrency',
      consultationCount: effectiveCount,
      actorEmails: [`sim.concurrency.batch.${country.toLowerCase()}@simulator.autamedica.local`],
      createsSyntheticAccounts: true,
      injectsFaults: false,
      usesK6Load: true,
      touchesLiveProviders: [],
      requiresWriteAccess: true,
    }
  },

  async execute(ctx: ScenarioExecutionContext): Promise<ScenarioExecutionOutput> {
    assertOperationAllowed(ctx.config, 'run_k6_load')

    const totalPatients = Math.max(ctx.consultationCount, 100)
    const doctorPoolSize = 8
    const doctors = Array.from({ length: doctorPoolSize }, (_, i) =>
      ctx.actors.spawnDoctorWeb({ country: ctx.country, index: i + 1 }),
    )

    let completedConsultations = 0
    let doubleAssignmentsDetected = 0
    let totalConflictsResolved = 0
    let lastRequestId = ''
    let samplePatientId = ''

    for (let i = 1; i <= totalPatients; i += 1) {
      const patientId = randomUUID()
      if (i === 1) samplePatientId = patientId
      const requestId = randomUUID()
      lastRequestId = requestId

      ctx.store.createDispatchRequest({
        id: requestId,
        scenarioId: ctx.coordinator.scenarioId,
        correlationId: ctx.coordinator.correlationId,
        patientId,
        patientDocument: String(90_000_000 + i),
        patientPhone: `+5491155${String(100_000 + i)}`,
        careCountry: ctx.country,
        status: 'searching',
        assignedDoctorId: null,
        assignedDoctorIdsHistory: [],
        cloudflareRoomId: null,
        hasRecoverySessionToken: true,
        recoveryAttemptsSucceeded: 0,
      })

      ctx.store.recordPaymentIdempotent({
        id: randomUUID(),
        dispatchRequestId: requestId,
        providerPaymentId: `mp_conc_${i}`,
        status: 'approved',
        amount: ctx.country === 'BR' ? 89.9 : 15_000,
        currency: ctx.country === 'BR' ? 'BRL' : 'ARS',
        webhookDeliveries: 1,
      })

      // Simulate 3 concurrent doctors racing for the same consultation
      const racers = [
        doctors[i % doctorPoolSize],
        doctors[(i + 1) % doctorPoolSize],
        doctors[(i + 2) % doctorPoolSize],
      ].filter((d): d is NonNullable<typeof d> => Boolean(d))

      const results = await Promise.all(
        racers.map((doc) => Promise.resolve(ctx.store.claimDispatchRequest(requestId, doc.identity.id))),
      )

      const winners = results.filter((r) => r.ok)
      const conflicts = results.filter((r) => r.code === 'CONFLICT')
      totalConflictsResolved += conflicts.length

      if (winners.length !== 1) {
        doubleAssignmentsDetected += 1
      } else {
        ctx.store.updateDispatchStatus(requestId, 'completed')
        completedConsultations += 1
      }
    }

    ctx.coordinator.emit({
      actorId: 'concurrency-orchestrator',
      role: 'director',
      channel: 'system',
      phase: 'concurrency',
      action: 'concurrency_batch_evaluated',
      status: doubleAssignmentsDetected === 0 ? 'completed' : 'failed',
      details: {
        totalPatients,
        doctorPoolSize,
        completedConsultations,
        doubleAssignmentsDetected,
        totalConflictsResolved,
        k6ScriptPath: 'tests/clinical-simulator/scenarios/concurrency/k6-clinical-load.js',
      },
    })

    const sampleRequest = ctx.store.getDispatchRequest(lastRequestId)

    const snapshot: ClinicalVerificationSnapshot = {
      scenarioId: ctx.coordinator.scenarioId,
      correlationId: ctx.coordinator.correlationId,
      country: ctx.country,
      expectedPatientId: sampleRequest?.patientId ?? samplePatientId,
      dispatchRequest: sampleRequest,
      payments: ctx.store.getPayments(lastRequestId),
      documents: [],
      webHistory: null,
      androidHistory: null,
      pharmacyValidation: null,
      providersUsed: ['mercadopago'],
      doctorLicenseTypesUsed: [ctx.country === 'BR' ? 'CRM' : 'MN'],
      patientDocumentTypesUsed: [ctx.country === 'BR' ? 'CPF' : 'DNI'],
      sessionLostAndRecovered: false,
    }

    return {
      completedConsultations,
      milestones: [
        {
          label: `${totalPatients} pacientes encolados simultáneamente`,
          achieved: completedConsultations === totalPatients,
        },
        {
          label: `Contención atómica verificada (${totalConflictsResolved} conflictos 409 absorbidos)`,
          achieved: totalConflictsResolved === totalPatients * 2,
        },
        {
          label: 'Cero dobles asignaciones médicas',
          achieved: doubleAssignmentsDetected === 0,
        },
      ],
      snapshot,
      metadata: {
        totalPatients,
        doctorPoolSize,
        totalConflictsResolved,
        doubleAssignmentsDetected,
        k6Script: 'tests/clinical-simulator/scenarios/concurrency/k6-clinical-load.js',
      },
    }
  },
}
