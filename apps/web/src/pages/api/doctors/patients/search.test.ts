import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './search';

const DOCTOR_USER_ID = '11111111-1111-4111-8111-111111111111';
const DOCTOR_ID = '22222222-2222-4222-8222-222222222222';
const PATIENT_ID_1 = '33333333-3333-4333-8333-333333333333';
const PATIENT_ID_2 = '44444444-4444-4444-8444-444444444444';

const mocks = vi.hoisted(() => ({
  authResult: null as unknown,
  rpc: vi.fn(),
  queriedTables: [] as string[],
  doctor: {
    id: '22222222-2222-4222-8222-222222222222',
    active: true,
    license_type: 'CRM',
    care_country: 'BR',
    uf_brazil: 'RS',
  },
  privateRows: [] as Array<Record<string, unknown>>,
}));

function queryBuilder(table: string) {
  const chain: Record<string, any> = {};
  chain.select = vi.fn(() => chain);
  chain.eq = vi.fn(() => chain);
  chain.ilike = vi.fn(() => chain);
  chain.not = vi.fn(() => chain);
  chain.limit = vi.fn(() => chain);
  chain.order = vi.fn(() => chain);
  chain.in = vi.fn(() => chain);
  chain.maybeSingle = vi.fn(async () => ({ data: mocks.doctor, error: null }));
  chain.then = (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => {
    const result = { data: table === 'patient_private_identities' ? mocks.privateRows : [], error: null };
    return Promise.resolve(result).then(resolve, reject);
  };
  return chain;
}

vi.mock('@/lib/api-auth', () => ({
  DOCTOR_ROLES: ['doctor'],
  withAuthRole: vi.fn(async () => mocks.authResult),
  isAuthed: (value: unknown) => !(value instanceof Response),
}));

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: vi.fn(() => ({
    from: (table: string) => {
      mocks.queriedTables.push(table);
      return queryBuilder(table);
    },
  })),
}));

describe('GET /api/doctors/patients/search', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.queriedTables = [];
    mocks.doctor = {
      id: DOCTOR_ID,
      active: true,
      license_type: 'CRM',
      care_country: 'BR',
      uf_brazil: 'RS',
    };
    mocks.privateRows = [
      {
        patient_id: PATIENT_ID_1,
        full_name: 'João Eventual',
        document_number: '12345678909',
        birth_date: '1985-02-03',
        phone: '54999990000',
        email: null,
      },
    ];
    mocks.authResult = {
      user: { id: DOCTOR_USER_ID },
      supabase: { rpc: mocks.rpc },
    };
  });

  it('returns a bounded page, a continuation cursor, and doctor-scoped identity enrichment', async () => {
    mocks.rpc.mockResolvedValue({
      data: [
        {
          patient_id: PATIENT_ID_1,
          full_name: 'Paciente',
          dni: null,
          birth_date: null,
          avatar_url: null,
          contact: null,
          coverage_name: null,
          care_country: 'BR',
        },
        {
          patient_id: PATIENT_ID_2,
          full_name: 'Maria Silva',
          dni: '98765432100',
          birth_date: '1990-01-01',
          avatar_url: null,
          contact: null,
          coverage_name: null,
          care_country: 'BR',
        },
      ],
      error: null,
    });

    const response = await GET({
      request: new Request('https://doctor.autamedica.com/api/doctors/patients/search?pageSize=1'),
      locals: {},
    } as unknown as Parameters<typeof GET>[0]);

    expect(response.status).toBe(200);
    const json = await response.json() as {
      success: boolean;
      data: { patients: Array<Record<string, unknown>>; nextCursor: string | null; hasMore: boolean };
    };
    expect(json.success).toBe(true);
    expect(json.data.patients).toHaveLength(1);
    expect(json.data.patients[0]).toMatchObject({
      patientId: PATIENT_ID_1,
      fullName: 'João Eventual',
      dni: '12345678909',
      birthDate: '1985-02-03',
      contact: '54999990000',
    });
    expect(json.data.nextCursor).toBe(PATIENT_ID_1);
    expect(json.data.hasMore).toBe(true);
    expect(mocks.rpc).toHaveBeenCalledWith('search_doctor_eligible_patients', {
      p_query: null,
      p_after_id: null,
      p_limit: 2,
      p_private_patient_ids: [],
      p_patient_id: null,
    });
    expect(mocks.queriedTables).toEqual(['doctors', 'patient_private_identities']);
  });

  it('does not execute unindexable short substring searches', async () => {
    const response = await GET({
      request: new Request('https://doctor.autamedica.com/api/doctors/patients/search?q=Jo'),
      locals: {},
    } as unknown as Parameters<typeof GET>[0]);

    expect(response.status).toBe(200);
    const json = await response.json() as { data: { patients: unknown[]; minQueryLength: number } };
    expect(json.data.patients).toEqual([]);
    expect(json.data.minQueryLength).toBe(3);
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.queriedTables).toEqual([]);
  });

  it('rejects malformed cursors before querying patient data', async () => {
    const response = await GET({
      request: new Request('https://doctor.autamedica.com/api/doctors/patients/search?cursor=not-a-uuid'),
      locals: {},
    } as unknown as Parameters<typeof GET>[0]);

    expect(response.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.queriedTables).toEqual([]);
  });
});
