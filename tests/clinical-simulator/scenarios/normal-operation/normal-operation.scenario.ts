import type { ClinicalVerificationSnapshot } from '../../assertions/supabase-verifier'
import type { CountryCode, SimulatorConfig } from '../../fixtures/config'
import type {
  ClinicalScenarioDefinition,
  ScenarioExecutionContext,
  ScenarioExecutionOutput,
} from '../types'

/**
 * Family A — Operación normal:
 * Paciente → pago → cola → médico → teleconsulta → documento → historial.
 */
export const normalOperationScenario: ClinicalScenarioDefinition = {
  name: 'normal-operation',
  title: 'Operación Normal E2E (Paciente → Pago → Cola → Médico → Teleconsulta → Documento → Historial)',
  family: 'normal-operation',
  supportedCountries: ['AR', 'BR'],
  description:
    'Valida el circuito clínico estándar completo con paciente web, médico web, teleconsulta, emisión de documento y persistencia en historial.',

  buildExecutionPlan(config: SimulatorConfig, country: CountryCode, consultationCount: number) {
    const isCanary = config.executionMode === 'prod-canary'
    const actorEmails = isCanary
      ? config.prodCanary.allowlistEmails.slice(0, 2)
      : [
          `sim.patient.normal.${country.toLowerCase()}@simulator.autamedica.local`,
          `sim.doctor.normal.${country.toLowerCase()}@simulator.autamedica.local`,
        ]

    return {
      scenarioName: 'normal-operation',
      family: 'normal-operation',
      consultationCount,
      actorEmails,
      createsSyntheticAccounts: !isCanary,
      injectsFaults: false,
      usesK6Load: false,
      touchesLiveProviders:
        country === 'BR' ? ['mercadopago', 'memed', 'vidaas'] : ['mercadopago', 'farmalink'],
      requiresWriteAccess: true,
    }
  },

  async execute(ctx: ScenarioExecutionContext): Promise<ScenarioExecutionOutput> {
    const patientWeb = ctx.actors.spawnPatientWeb({ country: ctx.country, index: 1 })
    const doctorWeb = ctx.actors.spawnDoctorWeb({ country: ctx.country, index: 1 })

    const { request, paymentStatus } = await patientWeb.registerAndOpenQrFlow({
      referralCode: 'STANDARD',
      amount: ctx.country === 'BR' ? 95 : 16_500,
    })

    const claim = await doctorWeb.claimConsultation(request.id)
    const teleconsult = claim.claimed
      ? await doctorWeb.conductTeleconsultation(request.id)
      : { completed: false }

    const providersUsed: Array<'farmalink' | 'memed' | 'vidaas' | 'mercadopago'> = ['mercadopago']
    if (ctx.country === 'AR') {
      providersUsed.push('farmalink')
      await doctorWeb.issueArgentinaFarmalinkPrescription({
        patientId: patientWeb.identity.id,
        patientDni: patientWeb.identity.dni ?? '90111222',
        medicationName: 'Paracetamol 500mg',
        dosage: '1 comprimido cada 8h según dolor',
      })
    } else {
      providersUsed.push('memed', 'vidaas')
      await doctorWeb.issueBrazilMemedDocumentWithVidaas({
        patientId: patientWeb.identity.id,
        patientCpf: patientWeb.identity.cpf ?? '',
        category: 'prescription',
        title: 'Paracetamol 500mg — 1 cp a cada 8 horas',
      })
    }

    const webHistory = await patientWeb.inspectWebHistory()
    const docs = ctx.store.getDocumentsByPatient(patientWeb.identity.id)
    const finalRequest = ctx.store.getDispatchRequest(request.id)

    const snapshot: ClinicalVerificationSnapshot = {
      scenarioId: ctx.coordinator.scenarioId,
      correlationId: ctx.coordinator.correlationId,
      country: ctx.country,
      expectedPatientId: patientWeb.identity.id,
      dispatchRequest: finalRequest,
      payments: ctx.store.getPayments(request.id),
      documents: docs,
      webHistory,
      androidHistory: null,
      pharmacyValidation: null,
      providersUsed,
      doctorLicenseTypesUsed: [doctorWeb.identity.licenseType ?? (ctx.country === 'BR' ? 'CRM' : 'MN')],
      patientDocumentTypesUsed: [ctx.country === 'BR' ? 'CPF' : 'DNI'],
      sessionLostAndRecovered: false,
    }

    return {
      completedConsultations: teleconsult.completed ? 1 : 0,
      milestones: [
        { label: 'Paciente registrado y autenticado (Web)', achieved: true },
        { label: 'Pago confirmado', achieved: paymentStatus === 'approved' },
        { label: 'Médico asignado de forma única', achieved: claim.claimed },
        { label: 'Teleconsulta completada', achieved: teleconsult.completed },
        { label: 'Documento clínico emitido', achieved: docs.length > 0 },
        { label: 'Historial Web actualizado', achieved: webHistory.documentIds.length > 0 },
      ],
      snapshot,
    }
  },
}
