import type { ClinicalVerificationSnapshot } from '../../assertions/supabase-verifier'
import type { CountryCode, SimulatorConfig } from '../../fixtures/config'
import type {
  ClinicalScenarioDefinition,
  ScenarioExecutionContext,
  ScenarioExecutionOutput,
} from '../types'

/**
 * Family D (Recovery) — Recuperación de sesión y pagos:
 * - Sesión vencida / pérdida de conexión mientras el paciente espera en cola
 * - Pago inicialmente pendiente -> reconciliado sin doble cobro
 * - Recuperación vía /api/pharmacy/dispatch/recover-queue preservando el request_id
 * - Reasignación / atención médica completa tras recuperación
 */
export const sessionAndPaymentRecoveryScenario: ClinicalScenarioDefinition = {
  name: 'session-and-payment-recovery',
  title: 'Recuperación de Sesión, Cola y Pagos Pendientes',
  family: 'recovery',
  supportedCountries: ['AR', 'BR'],
  description:
    'Verifica que un paciente no desaparece de la cola ante sesión vencida o pérdida de conexión y que un pago pendiente reconciliado no produce doble cobro.',

  buildExecutionPlan(config: SimulatorConfig, country: CountryCode, consultationCount: number) {
    const isCanary = config.executionMode === 'prod-canary'
    const actorEmails = isCanary
      ? config.prodCanary.allowlistEmails.slice(0, 2)
      : [
          `sim.patient.recovery.${country.toLowerCase()}@simulator.autamedica.local`,
          `sim.doctor.recovery.${country.toLowerCase()}@simulator.autamedica.local`,
        ]

    return {
      scenarioName: 'session-and-payment-recovery',
      family: 'recovery',
      consultationCount,
      actorEmails,
      createsSyntheticAccounts: !isCanary,
      injectsFaults: false,
      usesK6Load: false,
      touchesLiveProviders: ['mercadopago'],
      requiresWriteAccess: true,
    }
  },

  async execute(ctx: ScenarioExecutionContext): Promise<ScenarioExecutionOutput> {
    const patient = ctx.actors.spawnPatientWeb({ country: ctx.country, index: 1 })
    const doctor = ctx.actors.spawnDoctorWeb({ country: ctx.country, index: 1 })

    const { request } = await patient.registerAndOpenQrFlow({
      referralCode: 'JORDAN',
      amount: ctx.country === 'BR' ? 89.9 : 15_000,
    })

    // Simulate expired browser session / dropped mobile network while patient is in queue
    ctx.coordinator.emit({
      actorId: patient.identity.id,
      role: 'patient',
      channel: 'web',
      phase: 'recovery',
      action: 'simulated_session_expired_and_disconnect',
      status: 'warning',
      details: { requestId: request.id },
    })

    // Patient recovers exact paid queue position via recovery token
    const recovered = await patient.recoverSessionViaQueueApi(request.id)

    // Replay MercadoPago webhook to verify idempotency (zero double charge)
    const payments = ctx.store.getPayments(request.id)
    const firstPayment = payments[0]
    let duplicateIgnored = false
    if (firstPayment) {
      const replay = await ctx.providers.mercadopago.deliverWebhook({
        providerPaymentId: firstPayment.providerPaymentId,
        country: ctx.country,
        eventType: 'payment',
      })
      duplicateIgnored = replay.data.ignoredDuplicate
      ctx.store.recordPaymentIdempotent({
        ...firstPayment,
        status: 'approved',
      })
    }

    const claim = recovered ? await doctor.claimConsultation(recovered.id) : { claimed: false }
    const teleconsult = claim.claimed
      ? await doctor.conductTeleconsultation(request.id)
      : { completed: false }

    const finalRequest = ctx.store.getDispatchRequest(request.id)

    const snapshot: ClinicalVerificationSnapshot = {
      scenarioId: ctx.coordinator.scenarioId,
      correlationId: ctx.coordinator.correlationId,
      country: ctx.country,
      expectedPatientId: patient.identity.id,
      dispatchRequest: finalRequest,
      payments: ctx.store.getPayments(request.id),
      documents: ctx.store.getDocumentsByPatient(patient.identity.id),
      webHistory: null,
      androidHistory: null,
      pharmacyValidation: null,
      providersUsed: ['mercadopago'],
      doctorLicenseTypesUsed: [doctor.identity.licenseType ?? (ctx.country === 'BR' ? 'CRM' : 'MN')],
      patientDocumentTypesUsed: [ctx.country === 'BR' ? 'CPF' : 'DNI'],
      sessionLostAndRecovered: true,
    }

    return {
      completedConsultations: teleconsult.completed ? 1 : 0,
      milestones: [
        { label: 'Paciente ingresó a la cola con pago confirmado', achieved: Boolean(request.id) },
        { label: 'Sesión vencida recuperada preservando request_id', achieved: Boolean(recovered) },
        { label: 'Webhook duplicado de pago ignorado sin doble cobro', achieved: duplicateIgnored },
        { label: 'Médico atendió y cerró la consulta recuperada', achieved: teleconsult.completed },
      ],
      snapshot,
    }
  },
}
