import type { ClinicalVerificationSnapshot } from '../../assertions/supabase-verifier'
import type { CountryCode, SimulatorConfig } from '../../fixtures/config'
import type {
  ClinicalScenarioDefinition,
  ScenarioExecutionContext,
  ScenarioExecutionOutput,
} from '../types'

/**
 * Family B — Argentina:
 * Farmalink → CUIR → validación pública → farmacia.
 * Verifica aislamiento estricto de jurisdicción AR (DNI, ARS, MN/MP, Farmalink).
 */
export const argentinaFarmalinkScenario: ClinicalScenarioDefinition = {
  name: 'argentina-farmalink',
  title: 'Argentina: Farmalink → CUIR → Validación → Farmacia',
  family: 'argentina',
  supportedCountries: ['AR'],
  description:
    'Simula el circuito regulatorio argentino con DNI, matrícula MN, pago en ARS, emisión de receta con CUIR en Farmalink y validación farmacéutica.',

  buildExecutionPlan(config: SimulatorConfig, _country: CountryCode, consultationCount: number) {
    const isCanary = config.executionMode === 'prod-canary'
    const actorEmails = isCanary
      ? config.prodCanary.allowlistEmails.slice(0, 3)
      : [
          'sim.patient.ar@simulator.autamedica.local',
          'sim.doctor.ar@simulator.autamedica.local',
          'sim.pharmacy.ar@simulator.autamedica.local',
        ]

    return {
      scenarioName: 'argentina-farmalink',
      family: 'argentina',
      consultationCount,
      actorEmails,
      createsSyntheticAccounts: !isCanary,
      injectsFaults: false,
      usesK6Load: false,
      touchesLiveProviders: ['mercadopago', 'farmalink'],
      requiresWriteAccess: true,
    }
  },

  async execute(ctx: ScenarioExecutionContext): Promise<ScenarioExecutionOutput> {
    const patient = ctx.actors.spawnPatientAndroid({ country: 'AR', index: 1 })
    const doctor = ctx.actors.spawnDoctorWeb({ country: 'AR', index: 1 })
    const pharmacy = ctx.actors.spawnPharmacy({ country: 'AR' })

    const auth = await patient.authenticate()
    const { request, paymentStatus } = await patient.submitPharmacyQrDispatch({
      referralCode: 'JORDAN',
      qrSourceCode: 'QR-FARMACIA-CABA-01',
      symptomSummary: 'Faringitis aguda sin alergias conocidas',
      amount: 14_500,
    })

    const claim = await doctor.claimConsultation(request.id)
    const teleconsult = claim.claimed
      ? await doctor.conductTeleconsultation(request.id)
      : { completed: false }

    const rx = await doctor.issueArgentinaFarmalinkPrescription({
      patientId: patient.identity.id,
      patientDni: patient.identity.dni ?? '90123456',
      medicationName: 'Amoxicilina 500mg',
      dosage: '1 comprimido cada 8 horas por 7 días',
    })

    const pharmacyValidation = rx.document ? await pharmacy.validatePrescription(rx.document) : null
    const androidHistory = await patient.inspectClinicalHistory(rx.document?.cuir)
    const finalRequest = ctx.store.getDispatchRequest(request.id)

    const snapshot: ClinicalVerificationSnapshot = {
      scenarioId: ctx.coordinator.scenarioId,
      correlationId: ctx.coordinator.correlationId,
      country: 'AR',
      expectedPatientId: patient.identity.id,
      dispatchRequest: finalRequest,
      payments: ctx.store.getPayments(request.id),
      documents: ctx.store.getDocumentsByPatient(patient.identity.id),
      webHistory: null,
      androidHistory,
      pharmacyValidation,
      providersUsed: ['mercadopago', 'farmalink'],
      doctorLicenseTypesUsed: [doctor.identity.licenseType ?? 'MN'],
      patientDocumentTypesUsed: ['DNI'],
      sessionLostAndRecovered: false,
    }

    return {
      completedConsultations: teleconsult.completed ? 1 : 0,
      milestones: [
        { label: 'Paciente AR autenticado con DNI', achieved: auth.ok },
        { label: 'Pago ARS confirmado', achieved: paymentStatus === 'approved' },
        { label: 'Médico MN asignado y teleconsulta completada', achieved: teleconsult.completed },
        { label: 'Receta Farmalink emitida con CUIR', achieved: Boolean(rx.document?.cuir) },
        {
          label: 'Farmacia AR validó CUIR correctamente',
          achieved: Boolean(pharmacyValidation?.verificationValid),
        },
      ],
      snapshot,
      metadata: {
        cuir: rx.document?.cuir ?? null,
      },
    }
  },
}
