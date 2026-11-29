import type { ClinicalVerificationSnapshot } from '../../assertions/supabase-verifier'
import type { CountryCode, SimulatorConfig } from '../../fixtures/config'
import type {
  ClinicalScenarioDefinition,
  ScenarioExecutionContext,
  ScenarioExecutionOutput,
} from '../types'

/**
 * Family D (Failures) — Inyección de fallos y fail-closed verification:
 * - Proveedor caído (Farmalink 503 en AR / VIDaaS firma rechazada en BR)
 * - Webhook duplicado de MercadoPago (sin doble cobro)
 * - Verifica que un documento rechazado o con proveedor caído NUNCA se registra
 *   como firmado ni públicamente verificable.
 *
 * HARD-BLOCKED against production by SafetyGuard!
 */
export const faultInjectionResilienceScenario: ClinicalScenarioDefinition = {
  name: 'fault-injection-resilience',
  title: 'Inyección de Fallos (Proveedor Caído, Webhook Duplicado y Firma Rechazada)',
  family: 'failures',
  supportedCountries: ['AR', 'BR'],
  description:
    'Inyecta fallos controlados vía WireMock/Sandbox y comprueba comportamiento fail-closed: sin doble cobro, sin documentos rechazados marcados como firmados y trazabilidad completa.',

  buildExecutionPlan(_config: SimulatorConfig, country: CountryCode, consultationCount: number) {
    return {
      scenarioName: 'fault-injection-resilience',
      family: 'failures',
      consultationCount,
      actorEmails: [
        `sim.patient.fault.${country.toLowerCase()}@simulator.autamedica.local`,
        `sim.doctor.fault.${country.toLowerCase()}@simulator.autamedica.local`,
      ],
      createsSyntheticAccounts: true,
      injectsFaults: true,
      usesK6Load: false,
      touchesLiveProviders:
        country === 'BR' ? ['mercadopago', 'memed', 'vidaas'] : ['mercadopago', 'farmalink'],
      requiresWriteAccess: true,
    }
  },

  async execute(ctx: ScenarioExecutionContext): Promise<ScenarioExecutionOutput> {
    const patient = ctx.actors.spawnPatientWeb({ country: ctx.country, index: 1 })
    const doctor = ctx.actors.spawnDoctorWeb({ country: ctx.country, index: 1 })
    const doctorCompetitor = ctx.actors.spawnDoctorWeb({ country: ctx.country, index: 2 })

    // Register WireMock cleanup in LifecycleManager
    ctx.lifecycle.registerCleanup('wiremock-reset', async () => {
      await ctx.providers.wiremock.resetAll()
    })

    if (ctx.country === 'BR') {
      await ctx.providers.wiremock.injectFault({
        provider: 'vidaas',
        kind: 'signature_rejected',
        description: 'Doctor rejects VIDaaS push notification signature',
      })
    } else {
      await ctx.providers.wiremock.injectFault({
        provider: 'farmalink',
        kind: 'provider_unavailable_503',
        description: 'Farmalink upstream returns HTTP 503',
      })
    }

    const { request } = await patient.registerAndOpenQrFlow({
      referralCode: 'JORDAN',
      amount: ctx.country === 'BR' ? 89.9 : 15_000,
    })

    // Deliver 3 duplicate webhooks for the same payment — must result in strictly 1 approved payment
    const payment = ctx.store.getPayments(request.id)[0]
    if (payment) {
      for (let i = 0; i < 3; i += 1) {
        await ctx.providers.mercadopago.deliverWebhook({
          providerPaymentId: payment.providerPaymentId,
          country: ctx.country,
          eventType: 'payment',
        })
        ctx.store.recordPaymentIdempotent(payment)
      }
    }

    // Two doctors compete simultaneously to claim the same consultation (must produce 1 winner + 1 conflict)
    const [claim1, claim2] = await Promise.all([
      doctor.claimConsultation(request.id),
      doctorCompetitor.claimConsultation(request.id),
    ])
    const winningDoctor = claim1.claimed ? doctor : doctorCompetitor
    const singleWinner = Number(claim1.claimed) + Number(claim2.claimed) === 1

    await winningDoctor.conductTeleconsultation(request.id)

    let failedGracefully = false
    if (ctx.country === 'BR') {
      const outcome = await winningDoctor.issueBrazilMemedDocumentWithVidaas({
        patientId: patient.identity.id,
        patientCpf: patient.identity.cpf ?? '',
        category: 'prescription',
        title: 'Receita com assinatura VIDaaS rejeitada (teste fail-closed)',
      })
      failedGracefully = !outcome.ok && !outcome.document.registeredAsSigned
    } else {
      const outcome = await winningDoctor.issueArgentinaFarmalinkPrescription({
        patientId: patient.identity.id,
        patientDni: patient.identity.dni ?? '90999888',
        medicationName: 'Amoxicilina 500mg',
        dosage: '1 cada 8h',
      })
      failedGracefully = !outcome.ok && Boolean(outcome.document && !outcome.document.registeredAsSigned)
    }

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
      providersUsed: ctx.country === 'BR' ? ['mercadopago', 'memed', 'vidaas'] : ['mercadopago', 'farmalink'],
      doctorLicenseTypesUsed: [winningDoctor.identity.licenseType ?? (ctx.country === 'BR' ? 'CRM' : 'MN')],
      patientDocumentTypesUsed: [ctx.country === 'BR' ? 'CPF' : 'DNI'],
      sessionLostAndRecovered: false,
    }

    return {
      completedConsultations: 1,
      milestones: [
        { label: 'Fallo inyectado vía WireMock/Sandbox', achieved: true },
        { label: 'Webhooks duplicados absorbidos sin doble cobro', achieved: ctx.store.getPayments(request.id).length === 1 },
        { label: 'Carrera de 2 médicos resuelta con 1 único ganador', achieved: singleWinner },
        {
          label: 'Documento fallido/rechazado NO registrado como firmado (fail-closed)',
          achieved: failedGracefully,
        },
      ],
      snapshot,
    }
  },
}
