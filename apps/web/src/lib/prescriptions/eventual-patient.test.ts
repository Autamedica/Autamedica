import { describe, expect, it, vi } from 'vitest';
import { validateEventualPatientDetails } from './eventual-patient';
import { GET, POST } from '@/pages/api/doctors/patients/eventual';

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  DOCTOR_ROLES: ['doctor'],
  withAuthRole: vi.fn(),
  isAuthed: (val: unknown) => Boolean(val && typeof val === 'object' && 'user' in val),
}));

vi.mock('@/lib/api-helpers', () => ({
  badRequest: (code: string) => new Response(JSON.stringify({ code }), { status: 400 }),
  forbidden: (code: string) => new Response(JSON.stringify({ code }), { status: 403 }),
  internalError: (code = 'internal_error') => new Response(JSON.stringify({ code }), { status: 500 }),
  jsonOk: (data: unknown, status = 200) =>
    new Response(JSON.stringify({ success: true, data }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
}));

vi.mock('@/lib/interoperability/non-fhir.service', () => ({
  fetchOfficialIdentity: vi.fn(),
}));

import { createAstroAdminClient } from '@/lib/supabase';
import { withAuthRole } from '@/lib/api-auth';

const base = {
  fullName: 'María Demo Paciente',
  documentNumber: '12345678',
  birthDate: '1990-04-12',
  consentAccepted: true,
};

describe('eventual patient identity validation', () => {
  it('accepts valid Argentine DNI and date of birth', () => {
    expect(validateEventualPatientDetails(base, 'AR')).toBeNull();
  });

  it('rejects Argentine documents outside the DNI format', () => {
    expect(validateEventualPatientDetails({ ...base, documentNumber: '123456' }, 'AR'))
      .toBe('eventual_patient_dni_invalid');
  });

  it('accepts a checksum-valid Brazilian CPF and required sex', () => {
    expect(validateEventualPatientDetails({
      ...base, documentNumber: '529.982.247-25', gender: 'female',
    }, 'BR')).toBeNull();
  });

  it.each(['52998224724', '00000000000', '11111111111'])('rejects invalid CPF %s', (documentNumber) => {
    expect(validateEventualPatientDetails({
      ...base, documentNumber, gender: 'male',
    }, 'BR')).toBe('eventual_patient_cpf_invalid');
  });

  it('requires sex for Brazilian Memed patients', () => {
    expect(validateEventualPatientDetails({
      ...base, documentNumber: '52998224725',
    }, 'BR')).toBe('eventual_patient_gender_required');
  });

  it('requires an explicit consent declaration', () => {
    expect(validateEventualPatientDetails({
      ...base, consentAccepted: false,
    }, 'AR')).toBe('eventual_patient_consent_required');
  });

  it('rejects impossible and future birth dates', () => {
    expect(validateEventualPatientDetails({ ...base, birthDate: '2001-02-29' }, 'AR'))
      .toBe('eventual_patient_birth_date_invalid');
    expect(validateEventualPatientDetails({ ...base, birthDate: '2099-01-01' }, 'AR'))
      .toBe('eventual_patient_birth_date_invalid');
  });

  it('validates optional contact without requiring it', () => {
    expect(validateEventualPatientDetails(base, 'AR')).toBeNull();
    expect(validateEventualPatientDetails({ ...base, contact: 'invalid-contact' }, 'AR'))
      .toBe('eventual_patient_contact_invalid');
  });
});

describe('/api/doctors/patients/eventual RBAC gate', () => {
  const buildAdminMock = (options: {
    doctorRow: { id: string; active: boolean; care_country?: string } | null;
    approved?: boolean;
    approvalRpcError?: { message: string } | null;
    privateRows?: Array<Record<string, unknown>>;
    createdPatientId?: string;
  }) => {
    const rpc = vi.fn().mockImplementation((fnName: string) => {
      if (fnName === 'admin_is_dispatch_doctor_approved') {
        return Promise.resolve({
          data: options.approved ?? false,
          error: options.approvalRpcError ?? null,
        });
      }
      if (fnName === 'create_doctor_eventual_patient') {
        return Promise.resolve({
          data: {
            patient_id: options.createdPatientId ?? '11111111-1111-4111-8111-111111111111',
            reused: false,
          },
          error: null,
        });
      }
      return Promise.resolve({ data: null, error: null });
    });

    const from = vi.fn().mockImplementation((table: string) => {
      if (table === 'doctors') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({ data: options.doctorRow, error: null }),
            }),
          }),
        };
      }
      if (table === 'patient_private_identities') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              order: vi.fn().mockReturnValue({
                limit: vi.fn().mockResolvedValue({ data: options.privateRows ?? [], error: null }),
              }),
            }),
          }),
        };
      }
      if (table === 'patients') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                limit: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
                }),
              }),
            }),
          }),
        };
      }
      return {};
    });

    return { from, rpc };
  };

  it('rejects pending or inactive doctors on GET and POST with 403', async () => {
    // 1. Pending doctor on GET
    const pendingGetAdmin = buildAdminMock({
      doctorRow: { id: 'doc-pending-1', active: true, care_country: 'AR' },
      approved: false,
    });
    vi.mocked(createAstroAdminClient).mockReturnValueOnce(pendingGetAdmin as never);
    vi.mocked(withAuthRole).mockResolvedValueOnce({
      user: { id: 'pending-user-1' },
      supabase: {},
    } as never);
    const pendingGetResp = await GET({
      request: new Request('https://portal.localhost/api/doctors/patients/eventual'),
      locals: {},
    } as never);
    expect(pendingGetResp.status).toBe(403);
    expect(await pendingGetResp.json()).toEqual({ code: 'doctor_verification_pending' });

    // 2. Pending doctor on POST (RPC returns false)
    const pendingPostAdmin = buildAdminMock({
      doctorRow: { id: 'doc-pending-1', active: true, care_country: 'BR' },
      approved: false,
    });
    vi.mocked(createAstroAdminClient).mockReturnValueOnce(pendingPostAdmin as never);
    vi.mocked(withAuthRole).mockResolvedValueOnce({
      user: { id: 'pending-user-1' },
      supabase: {},
    } as never);
    const pendingPostResp = await POST({
      request: new Request('https://portal.localhost/api/doctors/patients/eventual', {
        method: 'POST',
        body: JSON.stringify({
          fullName: 'Maria Silva',
          documentNumber: '52998224725',
          gender: 'female',
          consentAccepted: true,
          careCountryConfirmed: true,
        }),
      }),
      locals: {},
    } as never);
    expect(pendingPostResp.status).toBe(403);
    expect(await pendingPostResp.json()).toEqual({ code: 'doctor_verification_pending' });
    expect(pendingPostAdmin.rpc).not.toHaveBeenCalledWith(
      'create_doctor_eventual_patient',
      expect.anything(),
    );

    // 3. Approval RPC failure fails closed on POST
    const rpcErrAdmin = buildAdminMock({
      doctorRow: { id: 'doc-pending-2', active: true, care_country: 'BR' },
      approved: true,
      approvalRpcError: { message: 'rpc_timeout' },
    });
    vi.mocked(createAstroAdminClient).mockReturnValueOnce(rpcErrAdmin as never);
    vi.mocked(withAuthRole).mockResolvedValueOnce({
      user: { id: 'pending-user-2' },
      supabase: {},
    } as never);
    const rpcErrResp = await POST({
      request: new Request('https://portal.localhost/api/doctors/patients/eventual', {
        method: 'POST',
        body: JSON.stringify({
          fullName: 'Maria Silva',
          documentNumber: '52998224725',
          gender: 'female',
          consentAccepted: true,
          careCountryConfirmed: true,
        }),
      }),
      locals: {},
    } as never);
    expect(rpcErrResp.status).toBe(403);
    expect(await rpcErrResp.json()).toEqual({ code: 'doctor_verification_pending' });

    // 4. Inactive doctor on GET
    const inactiveAdmin = buildAdminMock({
      doctorRow: { id: 'doc-inactive-1', active: false, care_country: 'AR' },
      approved: true,
    });
    vi.mocked(createAstroAdminClient).mockReturnValueOnce(inactiveAdmin as never);
    vi.mocked(withAuthRole).mockResolvedValueOnce({
      user: { id: 'inactive-user-1' },
      supabase: {},
    } as never);
    const inactiveResp = await GET({
      request: new Request('https://portal.localhost/api/doctors/patients/eventual'),
      locals: {},
    } as never);
    expect(inactiveResp.status).toBe(403);
    expect(await inactiveResp.json()).toEqual({ code: 'doctor_profile_required' });
  });

  it('allows approved active doctors to list and register eventual patients', async () => {
    const getAdmin = buildAdminMock({
      doctorRow: { id: 'doc-approved-1', active: true, care_country: 'BR' },
      approved: true,
      privateRows: [
        {
          patient_id: '22222222-2222-4222-8222-222222222222',
          full_name: 'Maria Silva',
          document_type: 'CPF',
          document_number: '52998224725',
          birth_date: '1990-01-01',
          gender: 'female',
          phone: '+5551987654321',
          email: null,
        },
      ],
    });
    vi.mocked(createAstroAdminClient).mockReturnValueOnce(getAdmin as never);
    vi.mocked(withAuthRole).mockResolvedValueOnce({
      user: { id: 'approved-user-1' },
      supabase: {},
    } as never);
    const getResp = await GET({
      request: new Request('https://portal.localhost/api/doctors/patients/eventual'),
      locals: {},
    } as never);
    expect(getResp.status).toBe(200);
    const getJson = (await getResp.json()) as { data: Array<{ patientId: string }> };
    expect(getJson.data).toHaveLength(1);
    expect(getJson.data[0].patientId).toBe('22222222-2222-4222-8222-222222222222');

    const postAdmin = buildAdminMock({
      doctorRow: { id: 'doc-approved-1', active: true, care_country: 'BR' },
      approved: true,
      createdPatientId: '33333333-3333-4333-8333-333333333333',
    });
    vi.mocked(createAstroAdminClient).mockReturnValueOnce(postAdmin as never);
    vi.mocked(withAuthRole).mockResolvedValueOnce({
      user: { id: 'approved-user-1' },
      supabase: {},
    } as never);
    const postResp = await POST({
      request: new Request('https://portal.localhost/api/doctors/patients/eventual', {
        method: 'POST',
        body: JSON.stringify({
          fullName: 'Maria Silva',
          documentNumber: '529.982.247-25',
          birthDate: '1990-01-01',
          gender: 'female',
          contact: '+5551987654321',
          consentAccepted: true,
          careCountryConfirmed: true,
        }),
      }),
      locals: {},
    } as never);
    expect(postResp.status).toBe(201);
    const postJson = (await postResp.json()) as { data: { patientId: string } };
    expect(postJson.data.patientId).toBe('33333333-3333-4333-8333-333333333333');
    expect(postAdmin.rpc).toHaveBeenCalledWith('admin_is_dispatch_doctor_approved', {
      p_doctor_id: 'doc-approved-1',
    });
    expect(postAdmin.rpc).toHaveBeenCalledWith(
      'create_doctor_eventual_patient',
      expect.objectContaining({
        p_doctor_id: 'doc-approved-1',
        p_care_country: 'BR',
        p_document_type: 'CPF',
        p_document_number: '52998224725',
      }),
    );
  });
});
