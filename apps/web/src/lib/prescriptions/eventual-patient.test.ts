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
  jsonFail: (code: string, message: string, status = 400) =>
    new Response(JSON.stringify({ success: false, error: { code, message } }), { status }),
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
import { fetchOfficialIdentity } from '@/lib/interoperability/non-fhir.service';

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

describe('/api/doctors/patients/eventual AR RENAPER persistence, deduplication, redaction & fallback', () => {
  const syntheticPerson = {
    idtramiteprincipal: 123456,
    idtramitetarjetareimpresa: null,
    ejemplar: 'A',
    vencimiento: '2035-01-01',
    emision: '2020-01-01',
    apellido: 'TEST PACIENTE',
    nombres: 'SOFIA SYNTHETIC',
    fechaNacimiento: '1992-08-20',
    cuil: '27312345679',
    calle: 'CALLE PRIVADA SECRETA',
    numero: '4321',
    piso: '2',
    departamento: 'C',
    cpostal: '1425',
    barrio: 'PALERMO',
    monoblock: null,
    ciudad: 'CABA',
    municipio: 'COMUNA 14',
    provincia: 'CIUDAD AUTONOMA DE BUENOS AIRES',
    pais: 'ARGENTINA',
    mensaf: null,
    origenf: null,
    fechaf: null,
    foto: 'SYNTHETIC_BASE64_PHOTO_DO_NOT_LEAK',
    sexo: 'F',
    numeroDocumento: '31234567',
    fechaConsulta: '2026-12-30',
    idciudadano: 'SYN-AR-1',
    descripcionError: null,
    codigoError: null,
  };

  function buildArAdminMock(options?: {
    doctorId?: string;
    existingPatient?: Record<string, unknown> | null;
    rpcPatientId?: string;
    rpcReused?: boolean;
    failOfficialAddressColumn?: boolean;
  }) {
    const doctorId = options?.doctorId ?? 'doc-ar-1531';
    const patientId = options?.rpcPatientId ?? '44444444-4444-4444-8444-444444444444';
    const patientUpdates: Array<Record<string, unknown>> = [];
    const careTeamUpserts: Array<Record<string, unknown>> = [];
    const auditInserts: Array<Record<string, unknown>> = [];

    const rpc = vi.fn().mockImplementation((fnName: string) => {
      if (fnName === 'admin_is_dispatch_doctor_approved') {
        return Promise.resolve({ data: true, error: null });
      }
      if (fnName === 'create_doctor_eventual_patient') {
        return Promise.resolve({
          data: { patient_id: patientId, reused: options?.rpcReused ?? false },
          error: null,
        });
      }
      if (fnName === 'persist_renaper_identity_result') {
        return Promise.resolve({ data: true, error: null });
      }
      return Promise.resolve({ data: null, error: null });
    });

    const from = vi.fn().mockImplementation((table: string) => {
      if (table === 'doctors') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { id: doctorId, user_id: `u-${doctorId}`, active: true, care_country: 'AR' },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'patient_private_identities') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  eq: vi.fn().mockReturnValue({
                    maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
                  }),
                }),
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
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: options?.existingPatient ?? null,
                    error: null,
                  }),
                }),
              }),
            }),
          }),
          update: vi.fn().mockImplementation((values: Record<string, unknown>) => {
            patientUpdates.push(values);
            return {
              eq: vi.fn().mockImplementation(() => {
                if (options?.failOfficialAddressColumn && 'official_address' in values) {
                  return Promise.resolve({
                    error: { code: '42703', message: 'column "official_address" does not exist' },
                  });
                }
                return Promise.resolve({ error: null });
              }),
            };
          }),
        };
      }
      if (table === 'patient_care_team') {
        return {
          upsert: vi.fn().mockImplementation((values: Record<string, unknown>) => {
            careTeamUpserts.push(values);
            return Promise.resolve({ error: null });
          }),
        };
      }
      if (table === 'audit_logs') {
        return {
          insert: vi.fn().mockImplementation((values: Record<string, unknown>) => {
            auditInserts.push(values);
            return Promise.resolve({ error: null });
          }),
        };
      }
      return {};
    });

    return { admin: { from, rpc }, patientUpdates, careTeamUpserts, auditInserts };
  }

  it('persists verified_renaper official name, CUIL, birthDate, structured address, and hides raw PII from client response and audit logs', async () => {
    const { admin, patientUpdates, auditInserts } = buildArAdminMock({
      doctorId: 'doc-ar-persist-1',
    });
    vi.mocked(createAstroAdminClient).mockReturnValueOnce(admin as never);
    vi.mocked(withAuthRole).mockResolvedValueOnce({ user: { id: 'u-doc-ar-persist-1' }, supabase: {} } as never);
    vi.mocked(fetchOfficialIdentity).mockResolvedValueOnce({
      person: syntheticPerson,
      coverages: [{ cobertura: 'SWISS MEDICAL', rnos: '123456', servicio: 'PUCO', fechaConsulta: '2026-12-30' }],
    });

    const resp = await POST({
      request: new Request('https://portal.localhost/api/doctors/patients/eventual', {
        method: 'POST',
        body: JSON.stringify({
          documentNumber: '31234567',
          gender: 'female',
          contact: 'paciente.synthetic@example.invalid',
          consentAccepted: true,
          careCountryConfirmed: true,
        }),
      }),
      locals: {},
    } as never);

    expect(resp.status).toBe(201);
    const rawText = await resp.text();
    const json = JSON.parse(rawText) as {
      data: {
        patientId: string;
        fullName: string;
        identityStatus: string;
        identitySource: string;
        maskedCuil: string;
        maskedAddress: string;
        contact: string;
        photoAvailable: boolean;
      };
    };

    expect(json.data.fullName).toBe('SOFIA SYNTHETIC TEST PACIENTE');
    expect(json.data.identityStatus).toBe('verified_renaper');
    expect(json.data.identitySource).toBe('msal_bus_renaper');
    expect(json.data.maskedCuil).toBe('27-******-9');
    expect(json.data.maskedAddress).toContain('CABA');
    expect(json.data.contact).toBe('paciente.synthetic@example.invalid');
    expect(json.data.photoAvailable).toBe(true);

    // Client response MUST NEVER contain raw CUIL, raw street/number, or raw photo bytes.
    expect(rawText).not.toContain('27312345679');
    expect(rawText).not.toContain('CALLE PRIVADA SECRETA');
    expect(rawText).not.toContain('4321');
    expect(rawText).not.toContain('SYNTHETIC_BASE64_PHOTO');

    // Server persisted official identity + structured address.
    expect(admin.rpc).toHaveBeenCalledWith(
      'persist_renaper_identity_result',
      expect.objectContaining({
        p_patient_id: '44444444-4444-4444-8444-444444444444',
        p_identity_status: 'verified_renaper',
        p_official_full_name: 'SOFIA SYNTHETIC TEST PACIENTE',
        p_official_cuil: '27312345679',
        p_official_birth_date: '1992-08-20',
        p_official_gender: 'F',
      }),
    );
    expect(patientUpdates).toHaveLength(1);
    expect(patientUpdates[0].address).toContain('CALLE PRIVADA SECRETA 4321');
    expect(patientUpdates[0].official_address).toMatchObject({
      street: 'CALLE PRIVADA SECRETA',
      number: '4321',
      city: 'CABA',
    });

    // Audit log is zero-PII.
    expect(auditInserts).toHaveLength(1);
    const auditSerialized = JSON.stringify(auditInserts[0]);
    expect(auditSerialized).not.toContain('27312345679');
    expect(auditSerialized).not.toContain('CALLE PRIVADA SECRETA');
    expect(auditSerialized).not.toContain('4321');
    expect(auditSerialized).not.toContain('31234567');
  });

  it('degrades gracefully when official_address column is not yet migrated (42703) and still persists address', async () => {
    const { admin, patientUpdates } = buildArAdminMock({
      doctorId: 'doc-ar-pre-mig',
      failOfficialAddressColumn: true,
    });
    vi.mocked(createAstroAdminClient).mockReturnValueOnce(admin as never);
    vi.mocked(withAuthRole).mockResolvedValueOnce({ user: { id: 'u-doc-ar-pre-mig' }, supabase: {} } as never);
    vi.mocked(fetchOfficialIdentity).mockResolvedValueOnce({
      person: syntheticPerson,
      coverages: [],
    });

    const resp = await POST({
      request: new Request('https://portal.localhost/api/doctors/patients/eventual', {
        method: 'POST',
        body: JSON.stringify({
          documentNumber: '31234567',
          gender: 'female',
          contact: '+5491155550000',
          consentAccepted: true,
          careCountryConfirmed: true,
        }),
      }),
      locals: {},
    } as never);

    expect(resp.status).toBe(201);
    expect(patientUpdates).toHaveLength(2);
    expect(patientUpdates[1]).toEqual({ address: expect.stringContaining('CALLE PRIVADA SECRETA 4321') });
  });

  it('reuses existing active patient by DNI without duplicating rows', async () => {
    const existingPatientId = '55555555-5555-4555-8555-555555555555';
    const { admin, careTeamUpserts } = buildArAdminMock({
      doctorId: 'doc-ar-reuse-1',
      existingPatient: {
        id: existingPatientId,
        user_id: null,
        care_country: 'AR',
        birth_date: '1992-08-20',
        gender: 'female',
        official_full_name: 'SOFIA SYNTHETIC TEST PACIENTE',
        official_cuil: '27312345679',
        puco_coverage_name: 'OSDE',
        address: 'CALLE PRIVADA SECRETA 4321, CABA',
        identity_status: 'verified_renaper',
        identity_verified_at: '2026-12-30T10:00:00Z',
        identity_source: 'msal_bus_renaper',
      },
      rpcPatientId: existingPatientId,
      rpcReused: true,
    });
    vi.mocked(createAstroAdminClient).mockReturnValueOnce(admin as never);
    vi.mocked(withAuthRole).mockResolvedValueOnce({ user: { id: 'u-doc-ar-reuse-1' }, supabase: {} } as never);

    const resp = await POST({
      request: new Request('https://portal.localhost/api/doctors/patients/eventual', {
        method: 'POST',
        body: JSON.stringify({
          documentNumber: '31234567',
          gender: 'female',
          contact: 'contacto.nuevo@example.invalid',
          consentAccepted: true,
          careCountryConfirmed: true,
        }),
      }),
      locals: {},
    } as never);

    expect(resp.status).toBe(200);
    const json = (await resp.json()) as { data: { patientId: string; reused: boolean; identityStatus: string } };
    expect(json.data.patientId).toBe(existingPatientId);
    expect(json.data.reused).toBe(true);
    expect(json.data.identityStatus).toBe('verified_renaper');
    expect(careTeamUpserts).toHaveLength(1);
    expect(careTeamUpserts[0].patient_id).toBe(existingPatientId);
  });

  it('supports manual fallback with unverified status and optional empty address when RENAPER is unavailable', async () => {
    const { admin } = buildArAdminMock({
      doctorId: 'doc-ar-fallback-1',
      rpcPatientId: '66666666-6666-4666-8666-666666666666',
    });
    vi.mocked(createAstroAdminClient).mockReturnValueOnce(admin as never);
    vi.mocked(withAuthRole).mockResolvedValueOnce({ user: { id: 'u-doc-ar-fallback-1' }, supabase: {} } as never);
    vi.mocked(fetchOfficialIdentity).mockRejectedValueOnce(new Error('renaper_down'));

    const resp = await POST({
      request: new Request('https://portal.localhost/api/doctors/patients/eventual', {
        method: 'POST',
        body: JSON.stringify({
          fullName: 'Carlos Manual Demo',
          documentNumber: '32444555',
          birthDate: '1988-03-10',
          gender: 'male',
          contact: '+5491144443333',
          manualFallback: true,
          consentAccepted: true,
          careCountryConfirmed: true,
        }),
      }),
      locals: {},
    } as never);

    expect(resp.status).toBe(201);
    const json = (await resp.json()) as {
      data: {
        patientId: string;
        fullName: string;
        identityStatus: string;
        identitySource: string;
        hasAddress: boolean;
      };
    };
    expect(json.data.patientId).toBe('66666666-6666-4666-8666-666666666666');
    expect(json.data.fullName).toBe('Carlos Manual Demo');
    expect(json.data.identityStatus).toBe('unverified');
    expect(json.data.identitySource).toBe('manual_declared');
    expect(json.data.hasAddress).toBe(false);
    expect(admin.rpc).not.toHaveBeenCalledWith('persist_renaper_identity_result', expect.anything());
  });
});
