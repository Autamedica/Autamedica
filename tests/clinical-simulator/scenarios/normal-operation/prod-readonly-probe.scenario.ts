import type { ClinicalVerificationSnapshot } from '../../assertions/supabase-verifier'
import type { CountryCode, SimulatorConfig } from '../../fixtures/config'
import type {
  ClinicalScenarioDefinition,
  ScenarioExecutionContext,
  ScenarioExecutionOutput,
} from '../types'

/**
 * Production Read-Only Probe:
 * Safely inspects production health, public CUIR verification behavior (fail-closed
 * on nonexistent codes), and read-only Supabase schema connectivity with ZERO writes.
 */
export const prodReadonlyProbeScenario: ClinicalScenarioDefinition = {
  name: 'prod-readonly-probe',
  title: 'Auditoría Read-Only de Producción (Cero Escrituras)',
  family: 'normal-operation',
  supportedCountries: ['AR', 'BR'],
  description:
    'Verifica salud de tablas clínicas en Supabase (sólo SELECT) y respuesta fail-closed de /api/verify sin crear usuarios, pagos ni registros clínicos.',

  buildExecutionPlan(_config: SimulatorConfig, _country: CountryCode, _consultationCount: number) {
    return {
      scenarioName: 'prod-readonly-probe',
      family: 'normal-operation',
      consultationCount: 0,
      actorEmails: [],
      createsSyntheticAccounts: false,
      injectsFaults: false,
      usesK6Load: false,
      touchesLiveProviders: [],
      requiresWriteAccess: false,
    }
  },

  async execute(ctx: ScenarioExecutionContext): Promise<ScenarioExecutionOutput> {
    const admin = ctx.actors.spawnAdmin({ country: ctx.country })
    const adminInspection = await admin.inspectQueueAndExceptions()

    // Probe fail-closed public verification with a guaranteed non-existent code
    const probeCuir = `SIM-NONEXISTENT-${ctx.coordinator.scenarioId}`
    const verifyProbe = await ctx.providers.farmalink.verifyCuirPublic(probeCuir)
    const failClosedOk = verifyProbe.ok && verifyProbe.data.valid === false

    ctx.coordinator.emit({
      actorId: 'verifier',
      role: 'verifier',
      channel: 'api',
      phase: 'readonly_probe',
      action: 'public_cuir_fail_closed_verified',
      status: failClosedOk ? 'completed' : 'failed',
      details: {
        probeCuir,
        statusCode: verifyProbe.statusCode,
        returnedValid: verifyProbe.data.valid,
      },
    })

    const snapshot: ClinicalVerificationSnapshot = {
      scenarioId: ctx.coordinator.scenarioId,
      correlationId: ctx.coordinator.correlationId,
      country: ctx.country,
      expectedPatientId: 'readonly-probe',
      dispatchRequest: null,
      payments: [],
      documents: [],
      webHistory: null,
      androidHistory: null,
      pharmacyValidation: null,
      providersUsed: [],
      doctorLicenseTypesUsed: [],
      patientDocumentTypesUsed: [],
      sessionLostAndRecovered: false,
    }

    return {
      completedConsultations: 0,
      milestones: [
        {
          label: 'Sondeo read-only de Supabase completado',
          achieved: adminInspection.supabaseHealth.connected,
        },
        {
          label: 'Verificación pública /api/verify fail-closed confirmada',
          achieved: failClosedOk,
        },
      ],
      snapshot,
      metadata: {
        supabaseHealth: adminInspection.supabaseHealth,
        verifyProbeStatus: verifyProbe.statusCode,
      },
    }
  },
}
