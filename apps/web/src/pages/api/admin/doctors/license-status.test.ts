import { beforeEach, describe, expect, it, vi } from 'vitest';

interface DoctorFixture {
  id: string;
  user_id: string;
  active: boolean;
  care_country: string | null;
  license_type: string | null;
  license_number: string | null;
  enrollment_jurisdiction: string | null;
  enrollment_entity: string | null;
}

interface LicenseFixture {
  id: string;
  license_number: string;
  license_type: string;
  status: string;
}

const state = vi.hoisted(() => ({
  role: 'admin' as string | null,
  doctor: null as DoctorFixture | null,
  existingLicenses: [] as LicenseFixture[],
  licenseUpdateError: null as Error | null,
  licenseInsertError: null as Error | null,
  auditInsertError: null as { code?: string; message: string } | null,
  calls: [] as string[],
  licenseUpdates: [] as Array<{ payload: Record<string, unknown>; ids: string[] }>,
  licenseInserts: [] as Array<Record<string, unknown>>,
  doctorUpdates: [] as Array<{ payload: Record<string, unknown>; id: string }>,
  profileUpdates: [] as Array<{ payload: Record<string, unknown>; userId: string }>,
  auditInserts: [] as Array<Record<string, unknown>>,
  previousValidationStatus: 'pending_review' as string | null,
  createAdmin: vi.fn(),
  loggerWarn: vi.fn(),
}));

vi.mock('@autamedica/shared', () => ({
  logger: { info: vi.fn(), warn: state.loggerWarn, error: vi.fn() },
}));
vi.mock('@/lib/supabase', () => ({ createAstroAdminClient: state.createAdmin }));

import { POST } from './license-status';

function makeRequest(body: Record<string, unknown>, token = 'test-admin-token') {
  return new Request('https://autamedica.test/api/admin/doctors/license-status', {
    method: 'POST',
    headers: {
      authorization: token ? `Bearer ${token}` : '',
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

async function invoke(request: Request) {
  return POST({
    request,
    locals: { runtime: { env: {} } },
  } as unknown as Parameters<typeof POST>[0]);
}

beforeEach(() => {
  state.role = 'admin';
  state.doctor = {
    id: 'doc-ar-1',
    user_id: 'user-ar-1',
    active: true,
    care_country: 'AR',
    license_type: 'MN',
    license_number: '142589',
    enrollment_jurisdiction: 'CABA',
    enrollment_entity: 'Ministerio de Salud',
  };
  state.existingLicenses = [
    {
      id: 'lic-ar-1',
      license_number: '142589',
      license_type: 'MN',
      status: 'inactive',
    },
  ];
  state.licenseUpdateError = null;
  state.licenseInsertError = null;
  state.auditInsertError = null;
  state.loggerWarn.mockReset();
  state.calls = [];
  state.licenseUpdates = [];
  state.licenseInserts = [];
  state.doctorUpdates = [];
  state.profileUpdates = [];
  state.auditInserts = [];
  state.previousValidationStatus = 'pending_review';

  state.createAdmin.mockReset().mockReturnValue({
    auth: {
      getUser: vi.fn().mockResolvedValue({
        data: { user: { id: 'admin-user-1' } },
        error: null,
      }),
    },
    from: (table: string) => {
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: state.role
                  ? { role: state.role, sss_validation_status: state.previousValidationStatus }
                  : null,
                error: null,
              }),
            }),
          }),
          update: (payload: Record<string, unknown>) => ({
            eq: async (_column: string, userId: string) => {
              state.calls.push('profiles.update');
              state.profileUpdates.push({ payload, userId });
              return { error: null };
            },
          }),
        };
      }

      if (table === 'doctors') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: state.doctor,
                error: null,
              }),
            }),
          }),
          update: (payload: Record<string, unknown>) => ({
            eq: async (_column: string, id: string) => {
              state.calls.push('doctors.update');
              state.doctorUpdates.push({ payload, id });
              return { error: null };
            },
          }),
        };
      }

      if (table === 'doctor_licenses') {
        return {
          select: () => ({
            eq: () => ({
              in: async () => {
                state.calls.push('doctor_licenses.select');
                return { data: state.existingLicenses, error: null };
              },
            }),
          }),
          update: (payload: Record<string, unknown>) => ({
            in: async (_column: string, ids: string[]) => {
              state.calls.push('doctor_licenses.update');
              state.licenseUpdates.push({ payload, ids });
              return { error: state.licenseUpdateError };
            },
          }),
          insert: async (payload: Record<string, unknown>) => {
            state.calls.push('doctor_licenses.insert');
            state.licenseInserts.push(payload);
            return { error: state.licenseInsertError };
          },
        };
      }

      if (table === 'audit_logs') {
        return {
          insert: async (payload: Record<string, unknown>) => {
            state.auditInserts.push(payload);
            return { error: state.auditInsertError };
          },
        };
      }

      throw new Error(`Unexpected table: ${table}`);
    },
  });
});

describe('POST /api/admin/doctors/license-status', () => {
  it('rejects non-admin callers before touching doctor licenses or profiles', async () => {
    state.role = 'doctor';

    const response = await invoke(makeRequest({ doctorId: 'doc-ar-1', status: 'valid' }));

    expect(response.status).toBe(401);
    expect(state.calls).toEqual([]);
  });

  it('activates existing inactive AR MN/MP doctor_licenses before marking profile valid', async () => {
    const response = await invoke(
      makeRequest({
        doctorId: 'doc-ar-1',
        status: 'valid',
        evidence: 'QA_ADMIN REFEPS check passed',
      }),
    );
    const body = (await response.json()) as {
      success?: boolean;
      data?: { doctorId?: string; userId?: string; status?: string; licenseStatusSynced?: string };
    };

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data).toMatchObject({
      doctorId: 'doc-ar-1',
      userId: 'user-ar-1',
      status: 'valid',
      licenseStatusSynced: 'active',
    });
    expect(state.calls).toEqual([
      'doctor_licenses.select',
      'doctor_licenses.update',
      'profiles.update',
    ]);
    expect(state.licenseUpdates).toEqual([
      {
        ids: ['lic-ar-1'],
        payload: expect.objectContaining({ status: 'active' }),
      },
    ]);
    expect(state.profileUpdates).toEqual([
      {
        userId: 'user-ar-1',
        payload: expect.objectContaining({ sss_validation_status: 'valid' }),
      },
    ]);
  });

  it('inserts an active MP doctor_licenses row when an approved AR doctor has none yet', async () => {
    state.doctor = {
      id: 'doc-ar-2',
      user_id: 'user-ar-2',
      active: true,
      care_country: 'AR',
      license_type: null,
      license_number: '98765',
      enrollment_jurisdiction: 'Buenos Aires',
      enrollment_entity: 'Colegio Medico PBA',
    };
    state.existingLicenses = [];

    const response = await invoke(makeRequest({ userId: 'user-ar-2', status: 'valid' }));
    const body = (await response.json()) as {
      data?: { licenseStatusSynced?: string };
    };

    expect(response.status).toBe(200);
    expect(body.data?.licenseStatusSynced).toBe('active');
    expect(state.licenseInserts).toEqual([
      {
        doctor_id: 'doc-ar-2',
        license_number: '98765',
        license_type: 'MP',
        province: 'Buenos Aires',
        status: 'active',
        issued_by: 'Colegio Medico PBA',
      },
    ]);
    expect(state.doctorUpdates).toEqual([
      {
        id: 'doc-ar-2',
        payload: { license_type: 'MP' },
      },
    ]);
    expect(state.calls).toEqual([
      'doctor_licenses.select',
      'doctor_licenses.insert',
      'doctors.update',
      'profiles.update',
    ]);
  });

  it('suspends existing AR licenses on rejection and marks them inactive on pending_review', async () => {
    state.existingLicenses = [
      { id: 'lic-ar-1', license_number: '142589', license_type: 'MN', status: 'active' },
    ];

    const rejectResponse = await invoke(
      makeRequest({
        doctorId: 'doc-ar-1',
        status: 'rejected',
        evidence: 'REFEPS reports suspended license',
      }),
    );

    expect(rejectResponse.status).toBe(200);
    expect(state.licenseUpdates[0]).toEqual({
      ids: ['lic-ar-1'],
      payload: expect.objectContaining({ status: 'suspended' }),
    });

    state.licenseUpdates = [];
    const pendingResponse = await invoke(
      makeRequest({
        doctorId: 'doc-ar-1',
        status: 'pending_review',
      }),
    );

    expect(pendingResponse.status).toBe(200);
    expect(state.licenseUpdates[0]).toEqual({
      ids: ['lic-ar-1'],
      payload: expect.objectContaining({ status: 'inactive' }),
    });
  });

  it('fails closed if an AR doctor has only a PENDING placeholder license number', async () => {
    state.doctor = {
      ...state.doctor!,
      license_number: 'PENDING-1234',
    };
    state.existingLicenses = [];

    const response = await invoke(makeRequest({ doctorId: 'doc-ar-1', status: 'valid' }));

    expect(response.status).toBe(400);
    expect(state.licenseInserts).toEqual([]);
    expect(state.profileUpdates).toEqual([]);
  });

  it('never activates or modifies CRM doctor_licenses for Brazil doctors', async () => {
    state.doctor = {
      id: 'doc-br-1',
      user_id: 'user-br-1',
      active: true,
      care_country: 'BR',
      license_type: 'CRM',
      license_number: '965432',
      enrollment_jurisdiction: 'SP',
      enrollment_entity: 'CREMESP',
    };

    const response = await invoke(makeRequest({ doctorId: 'doc-br-1', status: 'valid' }));
    const body = (await response.json()) as {
      data?: { licenseStatusSynced?: string | null };
    };

    expect(response.status).toBe(200);
    expect(body.data?.licenseStatusSynced).toBeNull();
    expect(state.calls).toEqual(['profiles.update']);
    expect(state.licenseUpdates).toEqual([]);
    expect(state.licenseInserts).toEqual([]);
  });

  it('does not update profiles.sss_validation_status when doctor_licenses activation fails', async () => {
    state.licenseUpdateError = new Error('db write failed');

    const response = await invoke(makeRequest({ doctorId: 'doc-ar-1', status: 'valid' }));

    expect(response.status).toBe(500);
    expect(state.profileUpdates).toEqual([]);
  });

  it('records a zero-PII manual decision audit entry with admin, previous/new status, and reason', async () => {
    state.previousValidationStatus = 'pending_review';
    const response = await invoke(
      makeRequest({
        doctorId: 'doc-ar-1',
        status: 'valid',
        evidence: 'Verificacion manual SISA/REFEPS tras timeout externo',
      }),
    );

    expect(response.status).toBe(200);
    expect(state.auditInserts).toContainEqual({
      user_id: 'admin-user-1',
      action: 'doctor_license_manual_decision',
      resource_type: 'doctor',
      resource_id: 'doc-ar-1',
      metadata: {
        decision_origin: 'manual',
        admin_user_id: 'admin-user-1',
        target_user_id: 'user-ar-1',
        previous_status: 'pending_review',
        new_status: 'valid',
        reason: 'Verificacion manual SISA/REFEPS tras timeout externo',
        license_status_synced: 'active',
      },
    });
  });

  it('activates newly onboarded inactive AR doctors during manual approval', async () => {
    state.doctor = {
      ...state.doctor!,
      id: 'doc-ar-inactive',
      user_id: 'user-ar-inactive',
      active: false,
    };

    const response = await invoke(
      makeRequest({
        doctorId: 'doc-ar-inactive',
        status: 'valid',
        evidence: 'Aprobacion manual post fallback',
      }),
    );

    expect(response.status).toBe(200);
    expect(state.licenseUpdates).toEqual([
      {
        ids: ['lic-ar-1'],
        payload: expect.objectContaining({ status: 'active' }),
      },
    ]);
    expect(state.doctorUpdates).toEqual([
      {
        id: 'doc-ar-inactive',
        payload: { active: true },
      },
    ]);
    expect(state.profileUpdates).toEqual([
      {
        userId: 'user-ar-inactive',
        payload: expect.objectContaining({ sss_validation_status: 'valid' }),
      },
    ]);
  });

  it('logs a warning when audit_logs insert returns a Supabase error without failing the decision', async () => {
    state.auditInsertError = { code: '42501', message: 'denied' };

    const response = await invoke(
      makeRequest({
        doctorId: 'doc-ar-1',
        status: 'valid',
      }),
    );

    expect(response.status).toBe(200);
    expect(state.loggerWarn).toHaveBeenCalledWith(
      '[admin/doctors/license-status] audit log insert failed',
      expect.objectContaining({ doctorId: 'doc-ar-1', code: '42501' }),
    );
  });
});
