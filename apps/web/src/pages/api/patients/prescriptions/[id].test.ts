import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './[id]';

vi.mock('@autamedica/shared', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

const { adminMock, resolvePatientContextMock } = vi.hoisted(() => ({
  adminMock: { from: vi.fn() },
  resolvePatientContextMock: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: vi.fn(() => adminMock),
}));

vi.mock('@/lib/patients/api/patient-context', () => ({
  resolvePatientContext: resolvePatientContextMock,
}));

function buildChain(data: unknown, error: unknown = null) {
  const chain = {
    select: vi.fn(),
    eq: vi.fn(),
    maybeSingle: vi.fn().mockResolvedValue({ data, error }),
  };
  chain.select.mockReturnValue(chain);
  chain.eq.mockReturnValue(chain);
  return chain;
}

const VALID_UUID = '11111111-1111-4111-8111-111111111111';

function makeContext(id: string): Parameters<typeof GET>[0] {
  return {
    params: { id },
    request: new Request(`http://localhost/api/patients/prescriptions/${id}`),
    locals: { runtime: { env: {} } },
  } as unknown as Parameters<typeof GET>[0];
}

describe('GET /api/patients/prescriptions/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolvePatientContextMock.mockResolvedValue({
      patientId: 'patient-1',
      userId: 'user-1',
      careCountry: 'BR',
    });
  });

  it('returns 400 for malformed core or memed IDs instead of hitting Postgres with invalid UUID', async () => {
    const res1 = await GET(makeContext('not-a-uuid'));
    expect(res1.status).toBe(400);
    const res2 = await GET(makeContext('memed-not-a-uuid'));
    expect(res2.status).toBe(400);
    expect(adminMock.from).not.toHaveBeenCalled();
  });

  it('resolves memed-<uuid> prescriptions scoped to the authenticated patient', async () => {
    adminMock.from.mockImplementation((table: string) => {
      if (table === 'memed_prescriptions') {
        return buildChain({
          id: VALID_UUID,
          doctor_id: 'doc-1',
          patient_id: 'patient-1',
          memed_id: '987654',
          status: 'verified_at_provider',
          pdf_signature_verified: false,
          provider_data: {
            medication_name: 'Dipirona 500mg',
            dosage: '1 comprimido',
            provider_reported_signed: true,
            patient_delivery_eligible: true,
          },
          digital_link_data: {
            pdf_url: 'https://documentos.memed.com.br/987654.pdf',
          },
          created_at: '2026-11-28T10:00:00.000Z',
        });
      }
      if (table === 'doctors') {
        return buildChain({ id: 'doc-1', user_id: 'doc-user-1' });
      }
      if (table === 'profiles') {
        return buildChain({ first_name: 'Ana', last_name: 'Costa' });
      }
      return buildChain(null);
    });

    const response = await GET(makeContext(`memed-${VALID_UUID}`));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.success).toBe(true);
    expect(body.data).toMatchObject({
      id: `memed-${VALID_UUID}`,
      medicationName: 'Dipirona 500mg',
      dosage: '1 comprimido',
      doctorName: 'Dr. Ana Costa',
      signedPdfUrl: `/api/patients/prescriptions/memed-${VALID_UUID}/pdf`,
      isDigitalReady: true,
    });
  });

  it('returns 403 when a memed-<uuid> prescription belongs to another patient', async () => {
    adminMock.from.mockImplementation(() =>
      buildChain({
        id: VALID_UUID,
        doctor_id: 'doc-1',
        patient_id: 'other-patient',
        memed_id: '987654',
        status: 'verified_at_provider',
        pdf_signature_verified: true,
        provider_data: {},
        digital_link_data: {},
        created_at: '2026-11-28T10:00:00.000Z',
      }),
    );

    const response = await GET(makeContext(`memed-${VALID_UUID}`));
    expect(response.status).toBe(403);
  });

  it('denies another market even for the same patient', async () => {
    adminMock.from.mockImplementation(() => buildChain({ id: VALID_UUID, patient_id: 'patient-1', country_code: 'AR' }));
    expect((await GET(makeContext(VALID_UUID))).status).toBe(403);
    resolvePatientContextMock.mockResolvedValueOnce({ patientId: 'patient-1', userId: 'user-1', careCountry: 'AR' });
    expect((await GET(makeContext(`memed-${VALID_UUID}`))).status).toBe(403);
  });

  it('resolves generic_name when commercial_name is an empty string on core prescriptions', async () => {
    resolvePatientContextMock.mockResolvedValueOnce({ patientId: 'patient-1', userId: 'user-1', careCountry: 'AR' });
    adminMock.from.mockImplementation((table: string) => {
      if (table === 'prescriptions') {
        return buildChain({
          id: VALID_UUID,
          status: 'active',
          country_code: 'AR',
          signature_method: 'electronic_simple',
          vendor_name: null,
          cuir: 'CUIR-AR-99',
          signed_pdf_url: 'prescriptions/CUIR-AR-99/signed.pdf',
          qr_code_content: 'https://autamedica.com/verify/CUIR-AR-99',
          clinical_data: {
            items: [{ commercial_name: '', generic_name: 'Enalapril 10mg', dosage: '10mg' }],
          },
          doctor_id: 'doc-1',
          patient_id: 'patient-1',
          created_at: '2026-11-28T10:00:00.000Z',
        });
      }
      if (table === 'doctors') {
        return buildChain({ id: 'doc-1', user_id: 'doc-user-1' });
      }
      if (table === 'profiles') {
        return buildChain({ first_name: 'Juan', last_name: 'Pérez' });
      }
      return buildChain(null);
    });

    const response = await GET(makeContext(VALID_UUID));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.success).toBe(true);
    expect(body.data).toMatchObject({
      id: VALID_UUID,
      medicationName: 'Enalapril 10mg',
      dosage: '10mg',
      doctorName: 'Dr. Juan Pérez',
    });
  });
});
