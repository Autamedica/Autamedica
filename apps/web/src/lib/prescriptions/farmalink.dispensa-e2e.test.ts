/**
 * Offline-only E2E supervised matrix for Farmalink (6/6):
 * emisión -> consulta -> verificador público -> dispatch farmacia adherida
 * -> validación y dispensa local fail-closed -> gates supervisados de producción.
 *
 * REGLAS:
 * - SIN red real (globalThis.fetch queda bloqueado en cada test).
 * - SIN credenciales reales, SIN PII real, SIN emisión ni dispensa real.
 * - Reutiliza los módulos reales del repo: farmalink.mapper, farmalink.issue-gate,
 *   FarmalinkClient, farmalink.reconciliation.service, GET /api/verify/[cuir],
 *   GET /api/pharmacy/dispatch/[id], guest-token, dispensationService y dispensationRepo.
 * - Todo paso que requiere producción o farmacia adherida real figura como
 *   NO_DEMOSTRADO / GATE_SUPERVISADO y hace fallar cerrado el APTO de producción.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { signGuestToken } from '@/lib/calls/lib/guest-token';
import { dispensationService } from '@/lib/pharmacy/services/dispensation.service';
import { primeRuntimeEnv, resetRuntimeEnvCache } from '@/lib/runtime-env';
import {
  FARMALINK_PRODUCTION_BASE_URL,
  FarmalinkClient,
} from './farmalink.client';
import { claimFarmalinkIssue, recordFarmalinkIssue } from './farmalink.issue-gate';
import {
  buildFarmalinkAltaRecetaRequest,
  buildFarmalinkBajaRecetaRequest,
  buildFarmalinkConsultaRecetaRequest,
} from './farmalink.mapper';
import {
  matchesFarmalinkConsulta,
  reconcileFarmalinkPrescription,
} from './farmalink.reconciliation.service';
import { sha256FarmalinkEvidence } from './farmalink.recovery.service';
import type {
  FarmalinkClientConfig,
  FarmalinkPrescriptionMapInput,
} from './farmalink.types';
import { GET as verifyGET } from '@/pages/api/verify/[cuir]';
import { GET as dispatchGET } from '@/pages/api/pharmacy/dispatch/[id]';

vi.mock('@autamedica/shared', () => {
  const logMock = {
    warn: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
    child: vi.fn(),
  };
  logMock.child.mockReturnValue(logMock);
  return {
    logger: logMock,
    getServerEnvOrDefault: vi.fn(() => undefined),
  };
});

const { adminMock, patientContextMock } = vi.hoisted(() => ({
  adminMock: {
    from: vi.fn(),
    rpc: vi.fn(),
    storage: { from: vi.fn() },
  },
  patientContextMock: { resolve: vi.fn() },
}));

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: vi.fn(() => adminMock),
}));

vi.mock('@/lib/patients/api/patient-context', () => ({
  resolvePatientContext: patientContextMock.resolve,
}));

type Row = Record<string, unknown>;

type E2EStepStatus = 'MOCK_VERIFICADO' | 'NO_DEMOSTRADO_GATE_SUPERVISADO';

interface E2EMatrixStep {
  id: string;
  stage: string;
  status: E2EStepStatus;
  realModulesExercised: string[];
  expectedEvidence: string;
  supervisedGate?: string;
}

const E2E_MATRIX: readonly E2EMatrixStep[] = [
  {
    id: 'E2E-01',
    stage: 'Emisión Farmalink (reserva once-only + altaReceta)',
    status: 'MOCK_VERIFICADO',
    realModulesExercised: [
      'buildFarmalinkAltaRecetaRequest',
      'claimFarmalinkIssue',
      'FarmalinkClient.altaReceta',
      'recordFarmalinkIssue',
    ],
    expectedEvidence:
      'Reserva previa en DB (SHA-256 del payload), idOrganizacion=182 sin puntoEmisor, redirect:manual, vendor_id numérico persistido y bloqueo ante timeout/504 o doble intento.',
    supervisedGate:
      'gate:alta_produccion_real — requiere FARMALINK_ENABLED=true, secretos runtime, homologación/conciliación y autorización explícita de Eduardo.',
  },
  {
    id: 'E2E-02',
    stage: 'Consulta Farmalink y conciliación conservadora',
    status: 'MOCK_VERIFICADO',
    realModulesExercised: [
      'buildFarmalinkConsultaRecetaRequest',
      'FarmalinkClient.consultaRecetaResult',
      'matchesFarmalinkConsulta',
      'reconcileFarmalinkPrescription',
    ],
    expectedEvidence:
      'Normalización de estado (vigente/dispensada_parcial/dispensada/anulada/vencida/no_encontrada), rechazo de campos no revisados y gate farmalink_consulta_contract_unverified.',
    supervisedGate:
      'gate:consulta_produccion_real — requiere respuesta real del switch para confirmar el esquema exacto de consultaReceta.',
  },
  {
    id: 'E2E-03',
    stage: 'Verificador público QR / CUIR',
    status: 'MOCK_VERIFICADO',
    realModulesExercised: [
      'GET /api/verify/[cuir]',
      'verifyPublicPrescription',
      'verifyPrescriptionPdf',
    ],
    expectedEvidence:
      'Solo verifica recetas AR Farmalink confirmadas en producción con CUIR 0268, integridad PDF SHA-256 y sin filtrar PII; falla cerrado ante TEST, adulteración o estados post-dispensa.',
  },
  {
    id: 'E2E-04',
    stage: 'Dispatch de farmacia adherida (entrega de documento)',
    status: 'MOCK_VERIFICADO',
    realModulesExercised: [
      'GET /api/pharmacy/dispatch/[id]',
      'signGuestToken',
      'verifyGuestToken',
    ],
    expectedEvidence:
      'Invitado con token acotado al request recibe código de verificación CUIR sin login; token ausente/ajeno o médico de país extranjero recibe 401.',
  },
  {
    id: 'E2E-05',
    stage: 'Validación farmacéutica y dispensa local fail-closed',
    status: 'MOCK_VERIFICADO',
    realModulesExercised: [
      'dispensationService.claimOrder',
      'dispensationService.validate',
      'dispensationService.dispense',
      'dispensationRepo',
    ],
    expectedEvidence:
      'Checklist obligatorio completo (y controlled_substance cuando aplica), bloqueo ante fallo, idempotencia UUID v4, verificación de commit en DB y cierre del verificador público post-dispensa.',
  },
  {
    id: 'E2E-06',
    stage: 'Dispensa real en red Farmalink adherida',
    status: 'NO_DEMOSTRADO_GATE_SUPERVISADO',
    realModulesExercised: ['FarmalinkClient (sin método de dispensa remota)'],
    expectedEvidence:
      'Acuse de dispensa real del switch/farmacia adherida con número de receta, fecha, matrícula farmacéutica y contraste posterior vía consultaReceta.',
    supervisedGate:
      'gate:dispensa_farmacia_adherida_real — AutaMedica no ejecuta dispensa remota en Farmalink; requiere farmacia adherida real, receta productiva autorizada y aprobación explícita de Eduardo.',
  },
  {
    id: 'E2E-07',
    stage: 'Baja controlada (bajaReceta)',
    status: 'MOCK_VERIFICADO',
    realModulesExercised: ['buildFarmalinkBajaRecetaRequest', 'FarmalinkClient.bajaReceta'],
    expectedEvidence:
      'Request armado y validado sin red; prohibido cancelar en vivo sin nroRecElectronica confirmado y autorización explícita.',
    supervisedGate:
      'gate:baja_supervisada_real — solo ejecutable sobre receta confirmada con autorización expresa.',
  },
] as const;

type ProductionGateKey =
  | 'eduardo_approval'
  | 'prod_alta_evidence'
  | 'prod_consulta_schema_verified'
  | 'prod_pharmacy_dispense_evidence'
  | 'previous_attempts_reconciled';

type ProductionGateState = Record<ProductionGateKey, boolean>;

interface ReadinessVerdict {
  aptoTecnicoOffline: boolean;
  mergeAutorizado: boolean;
  aptoProduccion: boolean;
  unprovenSteps: string[];
  missingGates: ProductionGateKey[];
  errors: string[];
}

function evaluateSupervisedReadiness(input: {
  offlineMatrixPassed: boolean;
  mergeExplicitlyApproved: boolean;
  gates: ProductionGateState;
}): ReadinessVerdict {
  const unprovenSteps = E2E_MATRIX
    .filter((step) => step.status === 'NO_DEMOSTRADO_GATE_SUPERVISADO')
    .map((step) => step.id);

  const missingGates = (Object.keys(input.gates) as ProductionGateKey[])
    .filter((gate) => !input.gates[gate]);

  const errors: string[] = [];
  if (!input.offlineMatrixPassed) errors.push('offline_e2e_matrix_failed');
  for (const stepId of unprovenSteps) {
    errors.push(`step_not_proven_without_production:${stepId}`);
  }
  for (const gate of missingGates) {
    errors.push(`missing_supervised_gate:${gate}`);
  }

  return {
    aptoTecnicoOffline: input.offlineMatrixPassed,
    mergeAutorizado: input.mergeExplicitlyApproved,
    aptoProduccion: input.offlineMatrixPassed && missingGates.length === 0,
    unprovenSteps,
    missingGates,
    errors,
  };
}

// Synthetic fixtures ONLY — no real patient, doctor, pharmacy, secret or prescription data.
const GUEST_SECRET = 'ab'.repeat(32);
const DISPATCH_ID = '00000000-0000-4000-8000-000000000d01';
const ROOM_ID = 'cf-room-general-synthetic-001';
const PRESCRIPTION_ID = '00000000-0000-4000-8000-000000000e01';
const ORDER_ID = '00000000-0000-4000-8000-000000000b01';
const ATTEMPT_ID = '00000000-0000-4000-8000-000000000a01';
const PDF_FILE_ID = '00000000-0000-4000-8000-000000000f01';
const DOCTOR_ID = '00000000-0000-4000-8000-000000000101';
const DOCTOR_USER_ID = '00000000-0000-4000-8000-000000000102';
const BR_DOCTOR_USER_ID = '00000000-0000-4000-8000-000000000103';
const PATIENT_ID = '00000000-0000-4000-8000-000000000201';
const PHARMACY_ID = '00000000-0000-4000-8000-000000000301';
const PHARMACIST_ID = '00000000-0000-4000-8000-000000000302';
const PHARMACIST_USER_ID = '00000000-0000-4000-8000-000000000303';
const BR_PHARMACIST_USER_ID = '00000000-0000-4000-8000-000000000304';
const DELIVERY_ID_PARTIAL = '11111111-1111-4111-8111-111111111111';
const DELIVERY_ID_FINAL = '22222222-2222-4222-8222-222222222222';

const CANONICAL_CUIR = '02680042020102000000000000000000000010101';
const SYNTHETIC_VENDOR_ID = '9600000002762';
const SYNTHETIC_DOCTOR_LICENSE = 'SYN-MN-100001';
const SYNTHETIC_REFEPS_ID = 'SYN-REFEPS-100001';
const PDF_PATH = `AR/${PRESCRIPTION_ID}/${PDF_FILE_ID}.pdf`;
const PDF_BYTES = new TextEncoder().encode(
  '%PDF-1.4\n% synthetic offline fixture - NOT a real prescription\n%%EOF\n',
);

const SYNTHETIC_FARMALINK_CONFIG: FarmalinkClientConfig = {
  baseUrl: FARMALINK_PRODUCTION_BASE_URL,
  tokenPath: '/api/oauth/token/generate',
  recetaBasePath: '/api/recetaElect/v3',
  oauthUsername: 'synthetic-oid-user',
  oauthPassword: 'synthetic-oid-password',
  basicUser: 'synthetic-oauth-client',
  basicPassword: 'synthetic-oauth-client-secret',
  scope: 'Switch.RecetaElectRest',
  grantType: 'PASSWORD',
};

const REQUIRED_STANDARD_VALIDATIONS = [
  'patient_identity',
  'prescriber_identity',
  'medication_match',
  'formulation_match',
  'quantity_check',
  'validity_check',
] as const;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function buildSyntheticMapInput(overrides?: {
  organizationId?: string;
  genericText?: string;
  validFrom?: string;
  validTo?: string;
}): FarmalinkPrescriptionMapInput {
  return {
    organization: {
      id: overrides?.organizationId ?? '182',
      type: 'NMD',
      ipOrigin: '198.51.100.10',
      browserInfo: 'AutaMedica-Offline-E2E',
    },
    validity: {
      from: overrides?.validFrom ?? '2026-12-29',
      to: overrides?.validTo ?? '2027-01-28',
    },
    treatmentType: 'N',
    diagnosisText: 'Control clínico sintético offline',
    affiliate: {
      firstName: 'Paciente',
      lastName: 'Sintético',
      sex: 'F',
      birthDate: '1990-06-15',
      documentType: 'DN',
      documentNumber: '30000000',
      credential: {
        codEntidad: 7110,
        pan: '20123456786',
        plan: 'NO POSEE',
      },
    },
    prescriber: {
      firstName: 'Médico',
      lastName: 'Sintético',
      sex: 'M',
      birthDate: '1980-01-10',
      documentType: 'DN',
      documentNumber: '20000000',
      address: 'Dirección Sintética 100, CABA',
      refeps: '54122333444',
      license: {
        tipo: 'MN',
        provincia: 'C',
        numero: '100001',
        especialidad: 'Clínica Médica',
      },
    },
    items: [
      {
        quantity: 2,
        productCode: '56800',
        drugCode: '01033',
        genericText: overrides?.genericText ?? 'GLICOLICOAC.ASOC.',
        generic: true,
        brandRecommended: false,
      },
    ],
  };
}

interface FilterSpec {
  op: 'eq' | 'in' | 'is' | 'gte';
  column: string;
  value: unknown;
}

interface MemoryStore {
  prescriptions: Row[];
  farmalinkAttempts: Row[];
  prescriptionAuditEvents: Row[];
  dispatchRequests: Row[];
  doctors: Row[];
  profiles: Row[];
  pharmacies: Row[];
  pharmacists: Row[];
  dispensationOrders: Row[];
  dispensationValidations: Row[];
  dispensationEvents: Row[];
  pharmacyAuditEvents: Row[];
  storageObjects: Map<string, Uint8Array>;
  pdfHash: string;
  issuedAt: string;
  expiresAt: string;
  proofRpcResult: { data: boolean | null; error: unknown };
  forceCommitMismatch: boolean;
}

function matchesFilters(row: Row, filters: FilterSpec[]): boolean {
  return filters.every((filter) => {
    const value = row[filter.column];
    if (filter.op === 'eq') return value === filter.value;
    if (filter.op === 'is') return filter.value === null ? value == null : value === filter.value;
    if (filter.op === 'in') return Array.isArray(filter.value) && filter.value.includes(value);
    if (filter.op === 'gte') return String(value ?? '') >= String(filter.value ?? '');
    return false;
  });
}

function createInMemorySupabase(store: MemoryStore): SupabaseClient {
  const tables: Record<string, Row[]> = {
    prescriptions: store.prescriptions,
    farmalink_issue_attempts: store.farmalinkAttempts,
    prescription_audit_events: store.prescriptionAuditEvents,
    pharmacy_dispatch_requests: store.dispatchRequests,
    doctors: store.doctors,
    profiles: store.profiles,
    pharmacies: store.pharmacies,
    pharmacists: store.pharmacists,
    dispensation_orders: store.dispensationOrders,
    dispensation_validations: store.dispensationValidations,
    dispensation_events: store.dispensationEvents,
    pharmacy_audit_events: store.pharmacyAuditEvents,
  };

  function makeQuery(table: string) {
    const filters: FilterSpec[] = [];
    let pendingUpdate: Row | null = null;
    let sortColumn: string | null = null;
    let sortAscending = true;
    let maxRows: number | null = null;

    const executeRows = (): Row[] => {
      const source = tables[table] ?? [];
      let rows = source.filter((row) => matchesFilters(row, filters));
      if (pendingUpdate) {
        for (const row of rows) {
          Object.assign(row, pendingUpdate);
        }
      }
      if (sortColumn) {
        const col = sortColumn;
        rows = [...rows].sort((a, b) => {
          const left = String(a[col] ?? '');
          const right = String(b[col] ?? '');
          return sortAscending ? left.localeCompare(right) : right.localeCompare(left);
        });
      }
      if (maxRows !== null) {
        rows = rows.slice(0, maxRows);
      }
      return rows;
    };

    const chain = {
      select(_columns?: string) {
        return chain;
      },
      eq(column: string, value: unknown) {
        filters.push({ op: 'eq', column, value });
        return chain;
      },
      in(column: string, value: unknown[]) {
        filters.push({ op: 'in', column, value });
        return chain;
      },
      is(column: string, value: unknown) {
        filters.push({ op: 'is', column, value });
        return chain;
      },
      gte(column: string, value: unknown) {
        filters.push({ op: 'gte', column, value });
        return chain;
      },
      order(column: string, options?: { ascending?: boolean }) {
        sortColumn = column;
        sortAscending = options?.ascending !== false;
        return chain;
      },
      limit(count: number) {
        maxRows = count;
        return chain;
      },
      update(patch: Row) {
        pendingUpdate = patch;
        return chain;
      },
      insert(payload: Row) {
        const target = tables[table];
        if (!target) {
          return Promise.resolve({ data: null, error: { code: '42P01', message: `unknown_table:${table}` } });
        }
        if (table === 'dispensation_events') {
          const duplicate = target.find((row) => row.id === payload.id);
          if (duplicate) {
            return Promise.resolve({ data: null, error: { code: '23505', message: 'duplicate_key' } });
          }
          const order = store.dispensationOrders.find((row) => row.id === payload.order_id);
          if (!order) {
            return Promise.resolve({ data: null, error: { code: '23503', message: 'order_not_found' } });
          }
          const qty = Number(payload.dispensed_quantity ?? 0);
          const already = target
            .filter((row) => row.order_id === payload.order_id)
            .reduce((sum, row) => sum + Number(row.dispensed_quantity ?? 0), 0);
          const targetQty = Number(order.quantity_units ?? 0);
          if (!Number.isSafeInteger(qty) || qty <= 0 || already + qty > targetQty) {
            return Promise.resolve({ data: null, error: { code: '23514', message: 'dispense_quantity_exceeds_remaining' } });
          }
          target.push({ ...payload });
          if (!store.forceCommitMismatch) {
            const newTotal = already + qty;
            const nextOrderStatus = newTotal >= targetQty ? 'dispensed' : 'partially_dispensed';
            const nextRxStatus = newTotal >= targetQty ? 'dispensed_total' : 'dispensed_partial';
            order.status = nextOrderStatus;
            const rx = store.prescriptions.find((row) => row.id === order.prescription_id);
            if (rx) rx.status = nextRxStatus;
          }
          return Promise.resolve({ data: { ...payload }, error: null });
        }
        target.push({ ...payload });
        return Promise.resolve({ data: { ...payload }, error: null });
      },
      maybeSingle() {
        const rows = executeRows();
        return Promise.resolve({ data: rows[0] ? { ...rows[0] } : null, error: null });
      },
      single() {
        const rows = executeRows();
        if (!rows[0]) {
          return Promise.resolve({ data: null, error: { code: 'PGRST116', message: 'not_found' } });
        }
        return Promise.resolve({ data: { ...rows[0] }, error: null });
      },
      then<TResult1 = { data: Row[]; error: null }>(
        onfulfilled?: ((value: { data: Row[]; error: null }) => TResult1 | PromiseLike<TResult1>) | null,
      ) {
        const rows = executeRows().map((row) => ({ ...row }));
        return Promise.resolve({ data: rows, error: null }).then(onfulfilled);
      },
    };
    return chain;
  }

  return {
    from: (table: string) => makeQuery(table),
    rpc: (fn: string, args: Record<string, unknown>) => {
      if (fn === 'claim_farmalink_issue') {
        const existing = store.farmalinkAttempts.find(
          (row) => row.prescription_id === args.p_prescription_id,
        );
        if (existing) {
          return Promise.resolve({
            data: {
              claimed: false,
              attempt_id: existing.attempt_id,
              state: existing.state,
            },
            error: null,
          });
        }
        const created: Row = {
          prescription_id: args.p_prescription_id,
          attempt_id: ATTEMPT_ID,
          state: 'reserved',
          request_sha256: args.p_request_sha256,
          vendor_id: null,
          response_code: null,
          artifact_path: null,
          artifact_sha256: null,
          issue_snapshot: args.p_issue_snapshot ?? null,
        };
        store.farmalinkAttempts.push(created);
        return Promise.resolve({
          data: {
            claimed: true,
            attempt_id: ATTEMPT_ID,
            state: 'reserved',
          },
          error: null,
        });
      }
      if (fn === 'record_farmalink_issue') {
        const attempt = store.farmalinkAttempts.find(
          (row) => row.prescription_id === args.p_prescription_id && row.attempt_id === args.p_attempt_id,
        );
        if (!attempt || attempt.state !== 'reserved') {
          return Promise.resolve({ data: false, error: null });
        }
        attempt.state = args.p_state;
        attempt.vendor_id = args.p_state === 'confirmed' ? args.p_vendor_id : null;
        attempt.response_code = args.p_response_code ?? null;
        return Promise.resolve({ data: true, error: null });
      }
      if (fn === 'has_prescription_issuance_proof') {
        const rx = store.prescriptions.find((row) => row.id === args.p_id);
        if (store.proofRpcResult.error) return Promise.resolve(store.proofRpcResult);
        const isEligible = Boolean(
          store.proofRpcResult.data === true
          && rx
          && (rx.status === 'active' || rx.status === 'sent')
          && rx.pdf_sha256 === args.p_sha256,
        );
        return Promise.resolve({ data: isEligible, error: null });
      }
      return Promise.resolve({ data: null, error: { code: 'PGRST202', message: `unknown_rpc:${fn}` } });
    },
    storage: {
      from: (bucket: string) => ({
        download: (path: string) => {
          const bytes = store.storageObjects.get(`${bucket}:${path}`);
          if (!bytes) {
            return Promise.resolve({ data: null, error: { message: 'not_found' } });
          }
          return Promise.resolve({ data: new Blob([bytes.slice().buffer]), error: null });
        },
      }),
    },
  } as unknown as SupabaseClient;
}

async function createSeededStore(): Promise<MemoryStore> {
  const now = Date.now();
  const callStartedAt = new Date(now - 120_000).toISOString();
  const issuedAt = new Date(now - 60_000).toISOString();
  const callEndedAt = new Date(now + 60_000).toISOString();
  const expiresAt = new Date(now + 30 * 86_400_000).toISOString();
  const pdfHash = await sha256FarmalinkEvidence(PDF_BYTES);

  const receipt = {
    pdfPath: PDF_PATH,
    signature_hash: pdfHash,
    country: 'AR',
    doctor_id: DOCTOR_ID,
    license_number: SYNTHETIC_DOCTOR_LICENSE,
    cuir: CANONICAL_CUIR,
    signature_method: 'electronic_verified',
    pdf_format_version: '1',
    byte_length: PDF_BYTES.byteLength,
    issued_at: issuedAt,
    effective_at: issuedAt,
    expires_at: expiresAt,
    provider: 'farmalink',
    vendor_id: SYNTHETIC_VENDOR_ID,
    operation: 'initial',
    attempt_id: ATTEMPT_ID,
  };

  const signature = {
    ...receipt,
    document_hash: pdfHash,
    method: 'ELECTRONIC_ATTRIBUTABLE',
    signature_image_sha256: 'a'.repeat(64),
    stamp_image_sha256: 'b'.repeat(64),
    cert_fingerprint: null,
    refeps_id: SYNTHETIC_REFEPS_ID,
    certificate_policy: 'electronic_attributable_refeps_sss',
    emission_mode: 'farmalink_provider_live',
    farmalink_dispatch_status: 'farmalink_confirmed',
  };

  const storageObjects = new Map<string, Uint8Array>();
  storageObjects.set(`prescription-originals:${PDF_PATH}`, PDF_BYTES);

  return {
    prescriptions: [
      {
        id: PRESCRIPTION_ID,
        doctor_id: DOCTOR_ID,
        patient_id: PATIENT_ID,
        status: 'active',
        country_code: 'AR',
        cuir: CANONICAL_CUIR,
        vendor_name: 'farmalink',
        vendor_id: SYNTHETIC_VENDOR_ID,
        signature_method: 'electronic_verified',
        is_controlled_substance: false,
        pdf_storage_path: PDF_PATH,
        pdf_sha256: pdfHash,
        pdf_byte_length: PDF_BYTES.byteLength,
        pdf_integrity_captured_at: issuedAt,
        pdf_issued_at: issuedAt,
        pdf_integrity_effective_at: issuedAt,
        pdf_author_license: SYNTHETIC_DOCTOR_LICENSE,
        pdf_author_user_id: DOCTOR_USER_ID,
        pdf_format_version: '1',
        pdf_dispatch_id: DISPATCH_ID,
        created_at: issuedAt,
        clinical_data: {
          items: [
            {
              generic_name: 'GLICOLICOAC.ASOC.',
              dosage: '20 g',
              presentation: 'Crema sintética',
            },
          ],
        },
      },
    ],
    farmalinkAttempts: [],
    prescriptionAuditEvents: [
      {
        prescription_id: PRESCRIPTION_ID,
        event_type: 'issued',
        timestamp: issuedAt,
        signature_hash: pdfHash,
        user_id: DOCTOR_USER_ID,
        metadata: receipt,
      },
      {
        prescription_id: PRESCRIPTION_ID,
        event_type: 'ACT_ELECTRONIC_SIGNATURE',
        timestamp: issuedAt,
        signature_hash: pdfHash,
        user_id: DOCTOR_USER_ID,
        metadata: signature,
      },
    ],
    dispatchRequests: [
      {
        id: DISPATCH_ID,
        requested_by_user_id: null,
        assigned_doctor_id: DOCTOR_ID,
        patient_id: PATIENT_ID,
        status: 'completed',
        care_country: 'AR',
        cloudflare_room_id: ROOM_ID,
        created_at: callStartedAt,
        call_started_at: callStartedAt,
        call_ended_at: callEndedAt,
        patient_dni: '30000000',
        patient_name: 'Paciente Sintético',
      },
    ],
    doctors: [
      {
        id: DOCTOR_ID,
        user_id: DOCTOR_USER_ID,
        active: true,
        care_country: 'AR',
        license_type: 'MN',
        uf_brazil: null,
        license_number: SYNTHETIC_DOCTOR_LICENSE,
        specialty: 'Clínica Médica',
      },
      {
        id: '00000000-0000-4000-8000-000000000199',
        user_id: BR_DOCTOR_USER_ID,
        active: true,
        care_country: 'BR',
        license_type: 'CRM',
        uf_brazil: 'SP',
        license_number: 'SYN-CRM-100001',
        specialty: 'Clínica Médica',
      },
    ],
    profiles: [
      {
        user_id: DOCTOR_USER_ID,
        first_name: 'Médico',
        last_name: 'Sintético',
      },
    ],
    pharmacies: [
      {
        id: PHARMACY_ID,
        care_country: 'AR',
        active: true,
        deleted_at: null,
      },
    ],
    pharmacists: [
      {
        id: PHARMACIST_ID,
        user_id: PHARMACIST_USER_ID,
        pharmacy_id: PHARMACY_ID,
        care_country: 'AR',
        license_number: 'SYN-FARM-001',
        active: true,
        role: 'pharmacist',
      },
      {
        id: '00000000-0000-4000-8000-000000000399',
        user_id: BR_PHARMACIST_USER_ID,
        pharmacy_id: PHARMACY_ID,
        care_country: 'BR',
        license_number: 'SYN-CRF-001',
        active: true,
        role: 'pharmacist',
      },
    ],
    dispensationOrders: [
      {
        id: ORDER_ID,
        prescription_id: PRESCRIPTION_ID,
        patient_id: PATIENT_ID,
        doctor_id: DOCTOR_ID,
        pharmacy_id: null,
        care_country: 'AR',
        medication: 'GLICOLICOAC.ASOC.',
        formulation: 'Crema sintética',
        dose_mg_per_day: null,
        quantity_units: 2,
        duration_days: 30,
        prescription_type: 'standard',
        status: 'pending',
        clinical_semaphore: 'green',
        semaphore_reasons: null,
        extraordinary_dose_flag: false,
        requires_clarification: false,
        dispense_window_start: issuedAt,
        dispense_window_end: expiresAt,
        created_at: issuedAt,
        updated_at: issuedAt,
      },
    ],
    dispensationValidations: [],
    dispensationEvents: [],
    pharmacyAuditEvents: [],
    storageObjects,
    pdfHash,
    issuedAt,
    expiresAt,
    proofRpcResult: { data: true, error: null },
    forceCommitMismatch: false,
  };
}

function bindAdminMock(db: SupabaseClient) {
  const untyped = db as unknown as {
    from: (table: string) => unknown;
    rpc: (fn: string, args: Record<string, unknown>) => Promise<unknown>;
    storage: { from: (bucket: string) => unknown };
  };
  adminMock.from.mockImplementation((table: string) => untyped.from(table));
  adminMock.rpc.mockImplementation((fn: string, args: Record<string, unknown>) => untyped.rpc(fn, args));
  adminMock.storage.from.mockImplementation((bucket: string) => untyped.storage.from(bucket));
}

function makeVerifyCtx(cuir: string): Parameters<typeof verifyGET>[0] {
  return {
    params: { cuir },
    request: new Request(`https://example.invalid/api/verify/${cuir}`),
    locals: { runtime: { env: {} } },
  } as unknown as Parameters<typeof verifyGET>[0];
}

function makeDispatchCtx(options?: {
  token?: string;
  sessionUserId?: string;
}): Parameters<typeof dispatchGET>[0] {
  const url = options?.token
    ? `https://example.invalid/api/pharmacy/dispatch/${DISPATCH_ID}?token=${encodeURIComponent(options.token)}`
    : `https://example.invalid/api/pharmacy/dispatch/${DISPATCH_ID}`;
  return {
    params: { id: DISPATCH_ID },
    request: new Request(url),
    locals: {
      runtime: { env: { GUEST_TOKEN_SECRET: GUEST_SECRET } },
      ...(options?.sessionUserId ? { session: { user: { id: options.sessionUserId } } } : {}),
    },
  } as unknown as Parameters<typeof dispatchGET>[0];
}

describe('Farmalink 6/6: E2E emisión-consulta-dispensa supervisado (offline, mocks/fixtures)', () => {
  let store: MemoryStore;
  let db: SupabaseClient;

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', vi.fn(() => {
      throw new Error('network_forbidden_in_offline_e2e');
    }));
    patientContextMock.resolve.mockResolvedValue(null);
    store = await createSeededStore();
    db = createInMemorySupabase(store);
    bindAdminMock(db);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    resetRuntimeEnvCache();
  });

  it('runs the full offline lifecycle: emisión -> consulta -> verify -> dispatch -> dispensa parcial/total -> cierre verificador', async () => {
    // E2E-01: Emisión (reserva once-only + altaReceta con fetch interceptado)
    const altaRequest = buildFarmalinkAltaRecetaRequest(buildSyntheticMapInput());
    expect(altaRequest.altaRecetaElectRq.infoCabeceraRq.idOrganizacion).toBe('182');
    expect(Object.prototype.hasOwnProperty.call(altaRequest.altaRecetaElectRq, 'puntoEmisor')).toBe(false);

    const requestHash = await sha256FarmalinkEvidence(
      new TextEncoder().encode(JSON.stringify(altaRequest)),
    );
    const claim = await claimFarmalinkIssue(
      db,
      PRESCRIPTION_ID,
      requestHash,
      DOCTOR_USER_ID,
      store.prescriptions[0].clinical_data,
      { providerBaseUrl: FARMALINK_PRODUCTION_BASE_URL, request: altaRequest },
    );
    expect(claim).toEqual({
      ok: true,
      value: { claimed: true, attempt_id: ATTEMPT_ID, state: 'reserved' },
    });

    // Segunda reserva sobre la misma receta debe fallar cerrada (once-only).
    const duplicateClaim = await claimFarmalinkIssue(
      db,
      PRESCRIPTION_ID,
      requestHash,
      DOCTOR_USER_ID,
    );
    expect(duplicateClaim).toEqual({
      ok: true,
      value: { claimed: false, attempt_id: ATTEMPT_ID, state: 'reserved' },
    });

    const mockedFetch = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ access_token: 'synthetic-token', expires_in: 3600 }))
      .mockResolvedValueOnce(jsonResponse({
        altaRecetaElectRs: {
          respuesta: { codigo: '00', descripcion: 'OK', referencia: 'SYN-REF-001' },
          recElectronica: { nroRecElectronica: SYNTHETIC_VENDOR_ID },
        },
      }))
      .mockResolvedValueOnce(jsonResponse({
        consultaRecetaElectRs: {
          respuesta: { codigo: '00', descripcion: 'OK', referencia: 'SYN-CON-001' },
          recElectronica: {
            ...structuredClone(altaRequest.altaRecetaElectRq.recElectronica),
            nroRecElectronica: SYNTHETIC_VENDOR_ID,
            estado: 'VIGENTE',
          },
        },
      }));

    const client = new FarmalinkClient({ ...SYNTHETIC_FARMALINK_CONFIG, fetch: mockedFetch });
    const altaResult = await client.altaReceta(altaRequest);
    expect(altaResult).toMatchObject({
      approved: true,
      responseCode: '00',
      nroRecElectronica: SYNTHETIC_VENDOR_ID,
    });

    const recorded = await recordFarmalinkIssue(
      db,
      PRESCRIPTION_ID,
      ATTEMPT_ID,
      DOCTOR_USER_ID,
      'confirmed',
      SYNTHETIC_VENDOR_ID,
      altaResult.responseCode,
    );
    expect(recorded).toBe(true);
    // Simula el commit de artifact_path/artifact_sha256 que realiza finalize_prescription_pdf.
    store.farmalinkAttempts[0].artifact_path = PDF_PATH;
    store.farmalinkAttempts[0].artifact_sha256 = store.pdfHash;

    // E2E-02: Consulta del número confirmado y coincidencia conservadora con la emisión
    const consultaRequest = buildFarmalinkConsultaRecetaRequest({
      idOrganizacion: '182',
      tipoOrganizacion: 'NMD',
      codEntidad: 7110,
      pan: '20123456786',
      nroRecElectronica: SYNTHETIC_VENDOR_ID,
    });
    const consultaResult = await client.consultaRecetaResult(consultaRequest);
    expect(consultaResult).toMatchObject({
      found: true,
      ok: true,
      state: 'vigente',
      nroRecElectronica: SYNTHETIC_VENDOR_ID,
    });
    expect(matchesFarmalinkConsulta(consultaResult.raw, altaRequest, SYNTHETIC_VENDOR_ID)).toBe(true);

    // E2E-03: Verificador público QR / CUIR antes de dispensar (vigente, sin PII)
    const verifyRes = await verifyGET(makeVerifyCtx(CANONICAL_CUIR));
    expect(verifyRes.status).toBe(200);
    const verifyBody = await verifyRes.json();
    expect(verifyBody.data).toEqual({
      valid: true,
      documentType: 'prescription',
      prescription: {
        integrity: 'verified',
        countryCode: 'AR',
        signatureMethod: 'electronic_verified',
        prescriberLicense: SYNTHETIC_DOCTOR_LICENSE,
        vendorName: 'farmalink',
        verificationState: 'vigente',
      },
    });
    expect(JSON.stringify(verifyBody)).not.toContain('Paciente Sintético');
    expect(JSON.stringify(verifyBody)).not.toContain('30000000');

    // E2E-04: Dispatch de farmacia adherida para paciente invitado con token scoped
    const guestToken = await signGuestToken(
      { callId: DISPATCH_ID, roomId: ROOM_ID, guestName: 'Paciente Sintético' },
      GUEST_SECRET,
    );
    const dispatchRes = await dispatchGET(makeDispatchCtx({ token: guestToken }));
    expect(dispatchRes.status).toBe(200);
    const dispatchBody = await dispatchRes.json();
    expect(dispatchBody.data.documents).toHaveLength(1);
    expect(dispatchBody.data.documents[0]).toMatchObject({
      kind: 'core',
      status: 'active',
      verificationCode: CANONICAL_CUIR,
      provider: 'RCTA / Core AR',
    });

    // E2E-05: Farmacia adherida — claim -> checklist obligatorio -> dispensa parcial -> dispensa total
    const claimOrder = await dispensationService.claimOrder(db, PHARMACIST_USER_ID, ORDER_ID);
    expect(claimOrder).toEqual({ ok: true, data: { status: 'assigned' } });

    for (let i = 0; i < REQUIRED_STANDARD_VALIDATIONS.length; i += 1) {
      const validationType = REQUIRED_STANDARD_VALIDATIONS[i];
      const validation = await dispensationService.validate(db, PHARMACIST_USER_ID, ORDER_ID, {
        validation_type: validationType,
        result: 'pass',
        details: 'Verificación sintética offline',
      });
      const isLast = i === REQUIRED_STANDARD_VALIDATIONS.length - 1;
      expect(validation).toMatchObject({
        ok: true,
        data: {
          status: isLast ? 'approved_for_dispensation' : 'under_review',
          all_passed: isLast,
        },
      });
    }

    const partial = await dispensationService.dispense(db, PHARMACIST_USER_ID, ORDER_ID, {
      idempotency_key: DELIVERY_ID_PARTIAL,
      dispensed_medication: 'GLICOLICOAC.ASOC.',
      dispensed_formulation: 'Crema sintética',
      dispensed_quantity: 1,
      batch_number: 'SYN-BATCH-1',
    });
    expect(partial).toEqual({
      ok: true,
      data: {
        status: 'partially_dispensed',
        total_dispensed: 1,
        target_quantity: 2,
        prescription_status_updated: 'dispensed_partial',
      },
    });

    // Reintento idempotente con la misma clave no duplica el evento físico
    const partialRetry = await dispensationService.dispense(db, PHARMACIST_USER_ID, ORDER_ID, {
      idempotency_key: DELIVERY_ID_PARTIAL,
      dispensed_medication: 'GLICOLICOAC.ASOC.',
      dispensed_formulation: 'Crema sintética',
      dispensed_quantity: 1,
      batch_number: 'SYN-BATCH-1',
    });
    expect(partialRetry.ok).toBe(true);
    expect(store.dispensationEvents).toHaveLength(1);

    // Post-dispensa parcial: el verificador público ya no reporta vigente
    const verifyAfterPartial = await (await verifyGET(makeVerifyCtx(CANONICAL_CUIR))).json();
    expect(verifyAfterPartial.data).toEqual({
      valid: false,
      prescription: null,
      certificate: null,
      medicalOrder: null,
    });

    const finalDispense = await dispensationService.dispense(db, PHARMACIST_USER_ID, ORDER_ID, {
      idempotency_key: DELIVERY_ID_FINAL,
      dispensed_medication: 'GLICOLICOAC.ASOC.',
      dispensed_formulation: 'Crema sintética',
      dispensed_quantity: 1,
      batch_number: 'SYN-BATCH-2',
    });
    expect(finalDispense).toEqual({
      ok: true,
      data: {
        status: 'dispensed',
        total_dispensed: 2,
        target_quantity: 2,
        prescription_status_updated: 'dispensed_total',
      },
    });
    expect(store.prescriptions[0].status).toBe('dispensed_total');
    expect(store.dispensationEvents).toHaveLength(2);
    expect(store.pharmacyAuditEvents.length).toBeGreaterThanOrEqual(8);

    // Post-dispensa total: el verificador público falla cerrado (anti-enumeración)
    const verifyAfterTotal = await (await verifyGET(makeVerifyCtx(CANONICAL_CUIR))).json();
    const verifyMissing = await (await verifyGET(makeVerifyCtx('02680042020102000000000000000000000099999'))).json();
    expect(verifyAfterTotal.data).toEqual(verifyMissing.data);
  });

  it('fails closed on ambiguous emission timeout/504 without retrying altaReceta', async () => {
    const altaRequest = buildFarmalinkAltaRecetaRequest(buildSyntheticMapInput());
    const requestHash = await sha256FarmalinkEvidence(
      new TextEncoder().encode(JSON.stringify(altaRequest)),
    );
    await claimFarmalinkIssue(db, PRESCRIPTION_ID, requestHash, DOCTOR_USER_ID, null, {
      providerBaseUrl: FARMALINK_PRODUCTION_BASE_URL,
      request: altaRequest,
    });

    const mockedFetch = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ access_token: 'synthetic-token', expires_in: 3600 }))
      .mockResolvedValueOnce(jsonResponse({ error: 'gateway_timeout' }, 504));
    const client = new FarmalinkClient({ ...SYNTHETIC_FARMALINK_CONFIG, fetch: mockedFetch });

    await expect(client.altaReceta(altaRequest)).rejects.toMatchObject({
      name: 'FarmalinkHttpError',
      status: 504,
    });
    // Nunca reintenta altaReceta ante un 504
    expect(mockedFetch).toHaveBeenCalledTimes(2);

    await recordFarmalinkIssue(db, PRESCRIPTION_ID, ATTEMPT_ID, DOCTOR_USER_ID, 'unknown');
    const secondClaim = await claimFarmalinkIssue(db, PRESCRIPTION_ID, requestHash, DOCTOR_USER_ID);
    expect(secondClaim).toEqual({
      ok: true,
      value: { claimed: false, attempt_id: ATTEMPT_ID, state: 'unknown' },
    });

    // Verificador público nunca valida un intento en estado unknown
    const verifyRes = await (await verifyGET(makeVerifyCtx(CANONICAL_CUIR))).json();
    expect(verifyRes.data.valid).toBe(false);
  });

  it('keeps reconciliation disabled until Farmalink consulta schema revision is formally verified', async () => {
    primeRuntimeEnv({
      FARMALINK_OAUTH_USERNAME: 'synthetic-oid-user',
      FARMALINK_OAUTH_PASSWORD: 'synthetic-oid-password',
      FARMALINK_BASIC_USER: 'synthetic-oauth-client',
      FARMALINK_BASIC_PASSWORD: 'synthetic-oauth-client-secret',
    });
    const altaRequest = buildFarmalinkAltaRecetaRequest(buildSyntheticMapInput());
    const reconcileDb = {
      rpc: vi.fn().mockResolvedValueOnce({
        data: {
          attempt_id: ATTEMPT_ID,
          request_sha256: 'a'.repeat(64),
          snapshot: {
            providerBaseUrl: FARMALINK_PRODUCTION_BASE_URL,
            request: altaRequest,
          },
        },
        error: null,
      }),
    } as unknown as SupabaseClient;

    const querySpy = vi.spyOn(FarmalinkClient.prototype, 'consultaReceta');
    const result = await reconcileFarmalinkPrescription(reconcileDb, 'synthetic-admin', {
      prescriptionId: PRESCRIPTION_ID,
      vendorId: SYNTHETIC_VENDOR_ID,
      evidenceSha256: 'b'.repeat(64),
      providerReference: 'SYN-TICKET-001',
    });
    expect(result).toEqual({ ok: false, error: 'farmalink_consulta_contract_unverified' });
    expect(querySpy).not.toHaveBeenCalled();
  });

  it('fails closed in public verifier for TEST environment attempts and altered archive bytes', async () => {
    // Intento TEST no debe validarse como receta pública verificada
    store.farmalinkAttempts.push({
      prescription_id: PRESCRIPTION_ID,
      attempt_id: ATTEMPT_ID,
      state: 'confirmed',
      response_code: '00',
      vendor_id: SYNTHETIC_VENDOR_ID,
      artifact_path: PDF_PATH,
      artifact_sha256: store.pdfHash,
      issue_snapshot: { providerBaseUrl: 'https://test-servicios.farmalink.com.ar' },
    });
    const testVerify = await (await verifyGET(makeVerifyCtx(CANONICAL_CUIR))).json();
    expect(testVerify.data.valid).toBe(false);

    // Intento productivo con bytes alterados en storage también falla cerrado
    store.farmalinkAttempts[0].issue_snapshot = { providerBaseUrl: FARMALINK_PRODUCTION_BASE_URL };
    const tampered = PDF_BYTES.slice();
    tampered[6] ^= 1;
    store.storageObjects.set(`prescription-originals:${PDF_PATH}`, tampered);
    const tamperedVerify = await (await verifyGET(makeVerifyCtx(CANONICAL_CUIR))).json();
    expect(tamperedVerify.data.valid).toBe(false);
  });

  it('denies pharmacy dispatch access without valid scoped guest token or for foreign-country doctor', async () => {
    const noTokenRes = await dispatchGET(makeDispatchCtx());
    expect(noTokenRes.status).toBe(401);

    const wrongRoomToken = await signGuestToken(
      { callId: DISPATCH_ID, roomId: 'other-room', guestName: 'Paciente Sintético' },
      GUEST_SECRET,
    );
    const wrongTokenRes = await dispatchGET(makeDispatchCtx({ token: wrongRoomToken }));
    expect(wrongTokenRes.status).toBe(401);

    const foreignDoctorRes = await dispatchGET(makeDispatchCtx({ sessionUserId: BR_DOCTOR_USER_ID }));
    expect(foreignDoctorRes.status).toBe(401);
  });

  it('blocks pharmacy dispensation on failed validation, missing controlled check, foreign pharmacist or unverified commit', async () => {
    // Farmacéutico extranjero (BR) en farmacia AR es rechazado primero como not_pharmacist (fail-closed)
    const foreignClaim = await dispensationService.claimOrder(db, BR_PHARMACIST_USER_ID, ORDER_ID);
    expect(foreignClaim).toEqual({ ok: false, error: { code: 'not_pharmacist' } });

    // Medicación controlada exige validación adicional controlled_substance
    store.dispensationOrders[0].medication = 'ALPRAZOLAM 0.5 MG';
    expect(await dispensationService.claimOrder(db, PHARMACIST_USER_ID, ORDER_ID)).toEqual({
      ok: true,
      data: { status: 'assigned' },
    });
    for (const validationType of REQUIRED_STANDARD_VALIDATIONS) {
      const res = await dispensationService.validate(db, PHARMACIST_USER_ID, ORDER_ID, {
        validation_type: validationType,
        result: 'pass',
      });
      expect(res.ok).toBe(true);
    }
    const stillPendingControlled = await dispensationService.dispense(db, PHARMACIST_USER_ID, ORDER_ID, {
      idempotency_key: DELIVERY_ID_PARTIAL,
      dispensed_medication: 'ALPRAZOLAM',
      dispensed_formulation: 'Comprimidos',
      dispensed_quantity: 1,
    });
    expect(stillPendingControlled).toEqual({
      ok: false,
      error: { code: 'invalid_status', status: 'under_review' },
    });

    // Fallo de validación bloquea la orden y corta cualquier dispensa posterior
    const blocked = await dispensationService.validate(db, PHARMACIST_USER_ID, ORDER_ID, {
      validation_type: 'controlled_substance',
      result: 'fail',
      details: 'Condición de expendio no verificada (fixture sintético)',
    });
    expect(blocked).toEqual({
      ok: true,
      data: { status: 'blocked', all_passed: false, completed: [], remaining: [] },
    });

    // Si PostgreSQL no confirma el estado comprometido, nunca devuelve éxito
    store.dispensationOrders[0].status = 'approved_for_dispensation';
    store.forceCommitMismatch = true;
    await expect(
      dispensationService.dispense(db, PHARMACIST_USER_ID, ORDER_ID, {
        idempotency_key: DELIVERY_ID_FINAL,
        dispensed_medication: 'ALPRAZOLAM',
        dispensed_formulation: 'Comprimidos',
        dispensed_quantity: 1,
      }),
    ).rejects.toThrow('dispensation_commit_not_verified');
  });

  it('rejects reusing an idempotency key with a different dispensation payload', async () => {
    store.dispensationOrders[0].status = 'approved_for_dispensation';
    store.dispensationOrders[0].pharmacy_id = PHARMACY_ID;
    const first = await dispensationService.dispense(db, PHARMACIST_USER_ID, ORDER_ID, {
      idempotency_key: DELIVERY_ID_PARTIAL,
      dispensed_medication: 'GLICOLICOAC.ASOC.',
      dispensed_formulation: 'Crema sintética',
      dispensed_quantity: 1,
    });
    expect(first.ok).toBe(true);

    const conflict = await dispensationService.dispense(db, PHARMACIST_USER_ID, ORDER_ID, {
      idempotency_key: DELIVERY_ID_PARTIAL,
      dispensed_medication: 'GLICOLICOAC.ASOC.',
      dispensed_formulation: 'Crema sintética',
      dispensed_quantity: 2,
    });
    expect(conflict).toEqual({ ok: false, error: { code: 'idempotency_conflict' } });
    expect(store.dispensationEvents).toHaveLength(1);
  });

  it('builds bajaReceta strictly as an offline mock without executing any real cancellation', async () => {
    const mockedFetch = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ access_token: 'synthetic-token', expires_in: 3600 }))
      .mockResolvedValueOnce(jsonResponse({
        bajaRecetaElectRs: { respuesta: { codigo: '00', descripcion: 'OK' } },
      }));
    const client = new FarmalinkClient({ ...SYNTHETIC_FARMALINK_CONFIG, fetch: mockedFetch });
    const bajaRequest = buildFarmalinkBajaRecetaRequest({
      idOrganizacion: '182',
      tipoOrganizacion: 'NMD',
      codEntidad: 7110,
      pan: '20123456786',
      nroRecElectronica: SYNTHETIC_VENDOR_ID,
    });
    await client.bajaReceta(bajaRequest);
    expect(mockedFetch).toHaveBeenCalledTimes(2);
    expect(mockedFetch.mock.calls[1][0]).toBe(
      `${FARMALINK_PRODUCTION_BASE_URL}/api/recetaElect/v3/bajaReceta`,
    );
  });

  it('keeps remote Farmalink dispensa explicitly unproven and separates offline APTO, merge and production APTO', () => {
    // El cliente de Farmalink no implementa dispensa remota; nunca se simula como éxito.
    expect('dispensarReceta' in FarmalinkClient.prototype).toBe(false);

    const verdict = evaluateSupervisedReadiness({
      offlineMatrixPassed: true,
      mergeExplicitlyApproved: false,
      gates: {
        eduardo_approval: false,
        prod_alta_evidence: false,
        prod_consulta_schema_verified: false,
        prod_pharmacy_dispense_evidence: false,
        previous_attempts_reconciled: false,
      },
    });

    expect(verdict.aptoTecnicoOffline).toBe(true);
    expect(verdict.mergeAutorizado).toBe(false);
    expect(verdict.aptoProduccion).toBe(false);
    expect(verdict.unprovenSteps).toEqual(['E2E-06']);
    expect(verdict.missingGates).toEqual([
      'eduardo_approval',
      'prod_alta_evidence',
      'prod_consulta_schema_verified',
      'prod_pharmacy_dispense_evidence',
      'previous_attempts_reconciled',
    ]);
    expect(verdict.errors).toContain('step_not_proven_without_production:E2E-06');
    expect(verdict.errors).toContain('missing_supervised_gate:eduardo_approval');
    expect(verdict.errors).toContain('missing_supervised_gate:prod_pharmacy_dispense_evidence');
  });
});
