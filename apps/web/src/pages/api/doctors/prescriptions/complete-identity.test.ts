import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  withAuthRole: vi.fn(),
  createAstroAdminClient: vi.fn(),
  resolveCurrentDoctor: vi.fn(),
  doctorHasPatientAccess: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  DOCTOR_ROLES: ['doctor'],
  isAuthed: (val: unknown) => !(val instanceof Response),
  withAuthRole: mocks.withAuthRole,
}));

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: mocks.createAstroAdminClient,
}));

vi.mock('@/lib/doctors/api/current-doctor-resolver', () => ({
  resolveCurrentDoctor: mocks.resolveCurrentDoctor,
  buildDoctorLinkErrorResponse: () => new Response(JSON.stringify({ code: 'doctor_profile_required' }), { status: 403 }),
}));

vi.mock('@/lib/doctors/lib/resolve-room', () => ({
  doctorHasPatientAccess: mocks.doctorHasPatientAccess,
}));

vi.mock('@/lib/api-helpers', () => {
  const reply = (message: string, status: number, details?: unknown) =>
    new Response(JSON.stringify({ success: false, error: { message, ...(details ? { details } : {}) } }), { status });
  return {
    badRequest: (message: string, details?: unknown) => reply(message, 400, details),
    conflict: (message: string, details?: unknown) => reply(message, 409, details),
    forbidden: (message: string, details?: unknown) => reply(message, 403, details),
    internalError: (message = 'internal_error') => reply(message, 500),
    notFound: (message: string) => reply(message, 404),
    jsonOk: (data: unknown) => new Response(JSON.stringify({ success: true, data }), { status: 200 }),
  };
});

vi.mock('@autamedica/shared', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { POST } from './complete-identity';

const PATIENT_ID = '11111111-1111-4111-8111-111111111111';
const DOCTOR_ID = '22222222-2222-4222-8222-222222222222';
const USER_ID = '33333333-3333-4333-8333-333333333333';

function makeRequest(body: Record<string, unknown>) {
  return POST({
    request: new Request('https://www.autamedica.com/api/doctors/prescriptions/complete-identity', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    locals: { runtime: { env: {} } },
  } as never);
}

function buildAdminStub(options: {
  doctorRow?: Record<string, unknown> | null;
  patientRow?: Record<string, unknown> | null;
  privateIdentityRow?: Record<string, unknown> | null;
}) {
  const updates: Array<{ table: string; payload: Record<string, unknown> }> = [];
  const from = vi.fn((table: string) => ({
    select: () => ({
      eq: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: table === 'patient_private_identities' ? (options.privateIdentityRow ?? null) : null,
            error: null,
          }),
        }),
        maybeSingle: async () => ({
          data:
            table === 'doctors'
              ? (options.doctorRow ?? { id: DOCTOR_ID, identity_status: 'unverified' })
              : table === 'patients'
                ? (options.patientRow ?? null)
                : null,
          error: null,
        }),
      }),
    }),
    update: (payload: Record<string, unknown>) => {
      updates.push({ table, payload });
      const chain = {
        eq: () => chain,
        then: (resolve: (val: { error: null }) => void) => Promise.resolve({ error: null }).then(resolve),
      };
      return chain;
    },
  }));
  return { admin: { from }, updates };
}

describe('POST /api/doctors/prescriptions/complete-identity (#1530)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.withAuthRole.mockResolvedValue({ user: { id: USER_ID }, supabase: {} });
    mocks.resolveCurrentDoctor.mockResolvedValue({ ok: true, doctorId: DOCTOR_ID });
    mocks.doctorHasPatientAccess.mockResolvedValue(true);
  });

  it('persists missing doctor professional_address, dni, cuil, and birth_date for future emissions', async () => {
    const stub = buildAdminStub({
      doctorRow: { id: DOCTOR_ID, identity_status: 'unverified' },
    });
    mocks.createAstroAdminClient.mockReturnValue(stub.admin);

    const response = await makeRequest({
      target: 'doctor',
      fields: {
        professional_address: 'Av. Santa Fe 1500, CABA',
        dni: '22.333.444',
        cuil: '20-22333444-5',
        birth_date: '1980-03-15',
      },
    });

    expect(response.status).toBe(200);
    expect(stub.updates).toEqual([
      {
        table: 'doctors',
        payload: {
          professional_address: 'Av. Santa Fe 1500, CABA',
          dni: '22333444',
          cuil: '20223334445',
          official_birth_date: '1980-03-15',
        },
      },
    ]);
  });

  it('rejects DEMO REFEPS credentials before writing', async () => {
    const stub = buildAdminStub({});
    mocks.createAstroAdminClient.mockReturnValue(stub.admin);

    const response = await makeRequest({
      target: 'doctor',
      fields: { refeps_id: 'DEMO-REFEPS-840033824' },
    });

    expect(response.status).toBe(400);
    expect(stub.updates).toHaveLength(0);
  });

  it('persists missing patient identity fields and syncs doctor-scoped private identity', async () => {
    const stub = buildAdminStub({
      patientRow: { id: PATIENT_ID, user_id: null, identity_status: 'unverified' },
      privateIdentityRow: { id: 'priv-1', document_type: 'DNI' },
    });
    mocks.createAstroAdminClient.mockReturnValue(stub.admin);

    const response = await makeRequest({
      target: 'patient',
      patientId: PATIENT_ID,
      fields: {
        dni: '30.123.456',
        cuil: '27-30123456-8',
        birth_date: '1990-06-14',
      },
    });

    expect(response.status).toBe(200);
    expect(stub.updates).toEqual([
      {
        table: 'patients',
        payload: {
          dni: '30123456',
          cuil: '27301234568',
          birth_date: '1990-06-14',
        },
      },
      {
        table: 'patient_private_identities',
        payload: {
          document_number: '30123456',
          birth_date: '1990-06-14',
        },
      },
    ]);
  });

  it('denies updating a patient without active doctor-patient access', async () => {
    mocks.doctorHasPatientAccess.mockResolvedValue(false);
    const stub = buildAdminStub({});
    mocks.createAstroAdminClient.mockReturnValue(stub.admin);

    const response = await makeRequest({
      target: 'patient',
      patientId: PATIENT_ID,
      fields: { dni: '30123456' },
    });

    expect(response.status).toBe(403);
    expect(stub.updates).toHaveLength(0);
  });

  it('protects verified RENAPER civil fields from overwrite while still allowing optional address update', async () => {
    const stub = buildAdminStub({
      patientRow: { id: PATIENT_ID, user_id: 'pat-user', identity_status: 'verified_renaper' },
    });
    mocks.createAstroAdminClient.mockReturnValue(stub.admin);

    const blockedResp = await makeRequest({
      target: 'patient',
      patientId: PATIENT_ID,
      fields: { dni: '30123456' },
    });
    expect(blockedResp.status).toBe(409);
    expect(stub.updates).toHaveLength(0);

    const addressResp = await makeRequest({
      target: 'patient',
      patientId: PATIENT_ID,
      fields: { address: 'Av. Corrientes 1234, CABA' },
    });
    expect(addressResp.status).toBe(200);
    expect(stub.updates).toEqual([
      {
        table: 'patients',
        payload: { address: 'Av. Corrientes 1234, CABA' },
      },
    ]);
  });
});
