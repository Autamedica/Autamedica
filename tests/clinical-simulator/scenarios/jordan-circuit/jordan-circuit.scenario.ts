import type { ClinicalVerificationSnapshot } from '../../assertions/supabase-verifier'
import type { CountryCode, SimulatorConfig } from '../../fixtures/config'
import type {
  ClinicalScenarioDefinition,
  ScenarioExecutionContext,
  ScenarioExecutionOutput,
} from '../types'

/**
 * Phase 1 Flagship Circuit:
 * QR / Farmacia Express (AR / BR configurable)
 * Patient Android (Maestro or Companion Bridge) <-> Doctor Web (Playwright)
 * + Pharmacy validation + Admin / Supabase verification + Web/Android history parity.
 */
export const jordanCircuitScenario: ClinicalScenarioDefinition = {
  name: 'jordan-circuit',
  title: 'Circuito QR / Farmacia Express (Paciente Android ↔ Médico Web)',
  family: 'jordan-circuit',
  supportedCountries: ['AR', 'BR'],
  description:
    'Ejecuta una consulta completa entre Paciente Android y Médico Web verificando cola, asignación única, pago, documentación regulatoria (AR/BR) e historial en ambos clientes.',

  buildExecutionPlan(config: SimulatorConfig, country: CountryCode, consultationCount: number) {
    const isCanary = config.executionMode === 'prod-canary'
    const allowlist = config.prodCanary.allowlistEmails
    const actorEmails = isCanary
      ? allowlist.slice(0, 3)
      : [
          `sim.patient.jordan.${country.toLowerCase()}@simulator.autamedica.local`,
          `sim.doctor.jordan.${country.toLowerCase()}@simulator.autamedica.local`,
          `sim.pharmacy.jordan.${country.toLowerCase()}@simulator.autamedica.local`,
        ]

    return {
      scenarioName: 'jordan-circuit',
      family: 'jordan-circuit',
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
    const patientAndroid = ctx.actors.spawnPatientAndroid({ country: ctx.country, index: 1 })
    const patientWebMirror = ctx.actors.spawnPatientWeb({ country: ctx.country, index: 1 })
    const doctorWeb = ctx.actors.spawnDoctorWeb({ country: ctx.country, index: 1 })
    const pharmacy = ctx.actors.spawnPharmacy({ country: ctx.country })
    const admin = ctx.actors.spawnAdmin({ country: ctx.country })

    // Keep patientWebMirror aligned with the same patient identity to verify Web/Android parity
    Object.defineProperty(patientWebMirror, 'identity', {
      value: { ...patientAndroid.identity, channel: 'web' as const },
      writable: false,
    })

    const auth = await patientAndroid.authenticate()
    const amount = ctx.country === 'BR' ? 89.9 : 15_000

    const { request, paymentStatus } = await patientAndroid.submitPharmacyQrDispatch({
      referralCode: 'JORDAN',
      qrSourceCode: ctx.country === 'BR' ? 'QR-FARMACIA-BR-01' : 'QR-FARMACIA-AR-01',
      symptomSummary: 'Odinofagia y fiebre leve de 24h (simulación)',
      amount,
    })

    // Doctor Web waits for queue admission event via EventCoordinator
    await ctx.coordinator.waitForEvent(
      (ev) => ev.action === 'test_payment_confirmed_and_enqueued' && ev.status === 'completed',
      5_000,
    )

    const claim = await doctorWeb.claimConsultation(request.id)
    const teleconsult = claim.claimed
      ? await doctorWeb.conductTeleconsultation(request.id)
      : { completed: false }

    const providersUsed: Array<'farmalink' | 'memed' | 'vidaas' | 'mercadopago'> = ['mercadopago']
    let docRef: string | undefined

    if (ctx.country === 'AR') {
      providersUsed.push('farmalink')
      const rx = await doctorWeb.issueArgentinaFarmalinkPrescription({
        patientId: patientAndroid.identity.id,
        patientDni: patientAndroid.identity.dni ?? '90123456',
        medicationName: 'Ibuprofeno 400mg',
        dosage: '1 comprimido cada 8 horas por 3 días',
      })
      docRef = rx.document?.cuir
    } else {
      providersUsed.push('memed', 'vidaas')
      const rx = await doctorWeb.issueBrazilMemedDocumentWithVidaas({
        patientId: patientAndroid.identity.id,
        patientCpf: patientAndroid.identity.cpf ?? '',
        category: 'prescription',
        title: 'Dipirona 500mg — 1 comprimido a cada 6 horas',
      })
      docRef = rx.document.externalRef
    }

    const issuedDocs = ctx.store.getDocumentsByPatient(patientAndroid.identity.id)
    const primaryDoc = issuedDocs[0]
    const pharmacyValidation = primaryDoc ? await pharmacy.validatePrescription(primaryDoc) : null

    const [androidHistory, webHistory] = await Promise.all([
      patientAndroid.inspectClinicalHistory(docRef),
      patientWebMirror.inspectWebHistory(),
    ])

    const adminCheck = await admin.inspectQueueAndExceptions(request.id)
    const finalRequest = ctx.store.getDispatchRequest(request.id)

    const snapshot: ClinicalVerificationSnapshot = {
      scenarioId: ctx.coordinator.scenarioId,
      correlationId: ctx.coordinator.correlationId,
      country: ctx.country,
      expectedPatientId: patientAndroid.identity.id,
      dispatchRequest: finalRequest,
      payments: ctx.store.getPayments(request.id),
      documents: issuedDocs,
      webHistory,
      androidHistory,
      pharmacyValidation,
      providersUsed,
      doctorLicenseTypesUsed: [doctorWeb.identity.licenseType ?? (ctx.country === 'BR' ? 'CRM' : 'MN')],
      patientDocumentTypesUsed: [ctx.country === 'BR' ? 'CPF' : 'DNI'],
      sessionLostAndRecovered: false,
    }

    const milestones = [
      { label: 'Paciente creado y autenticado (Android)', achieved: auth.ok },
      { label: 'Pago de prueba confirmado', achieved: paymentStatus === 'approved' },
      { label: 'Solicitud ingresada a la cola', achieved: Boolean(finalRequest) },
      { label: 'Médico acepta la consulta (Web)', achieved: claim.claimed },
      { label: 'Consulta persistida', achieved: teleconsult.completed },
      { label: 'Documento emitido y visible', achieved: issuedDocs.length > 0 },
      {
        label: 'Historial verificado en ambos clientes (Web + Android)',
        achieved:
          androidHistory.documentIds.length > 0 &&
          webHistory.documentIds.length === androidHistory.documentIds.length,
      },
      {
        label: 'Farmacia validó el documento',
        achieved: Boolean(pharmacyValidation?.verificationValid),
      },
    ]

    return {
      completedConsultations: teleconsult.completed ? 1 : 0,
      milestones,
      snapshot,
      metadata: {
        androidDriver: auth.driver,
        supabaseConnected: adminCheck.supabaseHealth.connected,
        roomId: claim.roomId,
      },
    }
  },
}
