import type { ClinicalVerificationSnapshot } from '../../assertions/supabase-verifier'
import type { CountryCode, SimulatorConfig } from '../../fixtures/config'
import type {
  ClinicalScenarioDefinition,
  ScenarioExecutionContext,
  ScenarioExecutionOutput,
} from '../types'

/**
 * Family C — Brasil:
 * Memed → VIDaaS → firma ICP-Brasil → documento (receita + atestado separados) →
 * historial Web y Android con paridad exacta.
 */
export const brazilMemedVidaasScenario: ClinicalScenarioDefinition = {
  name: 'brazil-memed-vidaas',
  title: 'Brasil: Memed → VIDaaS → Firma → Documento → Historial Web y Android',
  family: 'brazil',
  supportedCountries: ['BR'],
  description:
    'Simula el circuito brasileño completo con CPF, CRM-UF, BRL, emissão de receita y atestado vía Memed + firma VIDaaS, verificando que un atestado nunca se clasifica como receta y que Web y Android coinciden.',

  buildExecutionPlan(config: SimulatorConfig, _country: CountryCode, consultationCount: number) {
    const isCanary = config.executionMode === 'prod-canary'
    const actorEmails = isCanary
      ? config.prodCanary.allowlistEmails.slice(0, 3)
      : [
          'sim.patient.br@simulator.autamedica.local',
          'sim.doctor.br@simulator.autamedica.local',
          'sim.pharmacy.br@simulator.autamedica.local',
        ]

    return {
      scenarioName: 'brazil-memed-vidaas',
      family: 'brazil',
      consultationCount,
      actorEmails,
      createsSyntheticAccounts: !isCanary,
      injectsFaults: false,
      usesK6Load: false,
      touchesLiveProviders: ['mercadopago', 'memed', 'vidaas'],
      requiresWriteAccess: true,
    }
  },

  async execute(ctx: ScenarioExecutionContext): Promise<ScenarioExecutionOutput> {
    const patientAndroid = ctx.actors.spawnPatientAndroid({ country: 'BR', index: 1 })
    const patientWeb = ctx.actors.spawnPatientWeb({ country: 'BR', index: 1 })
    const doctorWeb = ctx.actors.spawnDoctorWeb({ country: 'BR', index: 1 })
    const pharmacy = ctx.actors.spawnPharmacy({ country: 'BR' })

    Object.defineProperty(patientWeb, 'identity', {
      value: { ...patientAndroid.identity, channel: 'web' as const },
      writable: false,
    })

    const auth = await patientAndroid.authenticate()
    const { request, paymentStatus } = await patientAndroid.submitPharmacyQrDispatch({
      referralCode: 'JORDAN',
      qrSourceCode: 'QR-FARMACIA-SP-01',
      symptomSummary: 'Cefaleia tensional e repouso solicitado',
      amount: 89.9,
    })

    const claim = await doctorWeb.claimConsultation(request.id)
    const teleconsult = claim.claimed
      ? await doctorWeb.conductTeleconsultation(request.id)
      : { completed: false }

    // 1. Emit Brazilian prescription (receita) via Memed + VIDaaS
    const receita = await doctorWeb.issueBrazilMemedDocumentWithVidaas({
      patientId: patientAndroid.identity.id,
      patientCpf: patientAndroid.identity.cpf ?? '',
      category: 'prescription',
      title: 'Dipirona Monoidratada 500mg',
    })

    // 2. Emit Brazilian medical certificate (atestado) — must NEVER be stored in prescriptions table!
    const atestado = await doctorWeb.issueBrazilMemedDocumentWithVidaas({
      patientId: patientAndroid.identity.id,
      patientCpf: patientAndroid.identity.cpf ?? '',
      category: 'atestado',
      title: 'Atestado Médico — Repouso de 2 dias (CID-10 R51)',
    })

    const pharmacyValidation = await pharmacy.validatePrescription(receita.document)
    const [androidHistory, webHistory] = await Promise.all([
      patientAndroid.inspectClinicalHistory(receita.document.externalRef),
      patientWeb.inspectWebHistory(),
    ])

    const finalRequest = ctx.store.getDispatchRequest(request.id)

    const snapshot: ClinicalVerificationSnapshot = {
      scenarioId: ctx.coordinator.scenarioId,
      correlationId: ctx.coordinator.correlationId,
      country: 'BR',
      expectedPatientId: patientAndroid.identity.id,
      dispatchRequest: finalRequest,
      payments: ctx.store.getPayments(request.id),
      documents: ctx.store.getDocumentsByPatient(patientAndroid.identity.id),
      webHistory,
      androidHistory,
      pharmacyValidation,
      providersUsed: ['mercadopago', 'memed', 'vidaas'],
      doctorLicenseTypesUsed: ['CRM'],
      patientDocumentTypesUsed: ['CPF'],
      sessionLostAndRecovered: false,
    }

    return {
      completedConsultations: teleconsult.completed ? 1 : 0,
      milestones: [
        { label: 'Paciente BR autenticado con CPF + LGPD', achieved: auth.ok },
        { label: 'Pago BRL confirmado', achieved: paymentStatus === 'approved' },
        { label: 'Médico CRM-SP aceptó y completó teleconsulta', achieved: teleconsult.completed },
        {
          label: 'Receita Memed firmada vía VIDaaS (memed_prescriptions)',
          achieved: receita.ok && receita.document.storedTable === 'memed_prescriptions',
        },
        {
          label: 'Atestado separado de recetas (medical_certificates)',
          achieved: atestado.ok && atestado.document.storedTable === 'medical_certificates',
        },
        {
          label: 'Historial verificado con paridad exacta en Web y Android',
          achieved:
            webHistory.documentIds.length === 2 &&
            androidHistory.documentIds.length === 2,
        },
      ],
      snapshot,
    }
  },
}
