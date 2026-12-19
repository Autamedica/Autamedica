import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as mobileOrDoctor, supportsSignedPrescriptionDownload } from './pdf';
import { GET as patientOnly } from '@/pages/api/patients/prescriptions/[id]/pdf';

describe('private prescription PDF policy', () => {
  it('supports PAdES governance policy only for Argentina', () => {
    expect(supportsSignedPrescriptionDownload('AR', 'electronic_simple')).toBe(true);
    expect(supportsSignedPrescriptionDownload('AR', 'electronic_verified')).toBe(true);
    expect(supportsSignedPrescriptionDownload('BR', 'electronic_simple')).toBe(false);
    expect(supportsSignedPrescriptionDownload('BR', 'electronic_verified')).toBe(false);
    expect(supportsSignedPrescriptionDownload('AR', 'ac_external')).toBe(true);
  });
});

const mocks = vi.hoisted(() => ({
  patient: vi.fn(), auth: vi.fn(), from: vi.fn(), storage: vi.fn(),
}));
vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: () => ({ from: mocks.from, storage: { from: mocks.storage } }),
}));
vi.mock('@/lib/api-auth', () => ({
  withAuthRole: mocks.auth, DOCTOR_ROLES: ['doctor'], isAuthed: (value: unknown) => !(value instanceof Response),
}));
vi.mock('@/lib/patients/api/patient-context', () => ({ resolvePatientContext: mocks.patient }));

const id = '00000000-0000-4000-8000-000000001121';
const owner = { userId: 'patient-user', patientId: 'patient', careCountry: 'AR' };
const context = {
  request: new Request(`https://synthetic.invalid/api/doctors/prescriptions/${id}/pdf`),
  params: { id }, locals: {},
} as unknown as Parameters<typeof mobileOrDoctor>[0];

describe('PDF authorization before storage access', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.patient.mockResolvedValue(null);
    mocks.auth.mockResolvedValue(new Response(null, { status: 401 }));
    mocks.from.mockImplementation((table: string) => {
      const rows: Record<string, Record<string, unknown>> = {
        prescriptions: {
          id, doctor_id: 'doctor', patient_id: 'patient', country_code: 'AR', status: 'active',
          cuir: 'synthetic', signature_method: 'electronic_verified',
        },
        doctors: { user_id: 'other-doctor', id: 'other', active: true, care_country: 'AR' },
      };
      const row = rows[table];
      let matches = Boolean(row);
      const q = {
        select: () => q, limit: () => q, order: () => q,
        eq(key: string, value: unknown) {
          matches = matches && row[key] === value;
          return q;
        },
        maybeSingle: async () => ({ data: matches ? row : null, error: null }),
      };
      return q;
    });
  });

  it.each([{ route: patientOnly }, { route: mobileOrDoctor }])('denies anonymous, unrelated and other-market patients', async ({ route }) => {
    expect((await route(context)).status).toBe(401);
    expect(mocks.from).not.toHaveBeenCalled();
    mocks.patient.mockResolvedValue({ ...owner, patientId: 'other' });
    expect((await route(context)).status).toBe(404);
    mocks.patient.mockResolvedValue({ ...owner, careCountry: 'BR' });
    expect((await route(context)).status).toBe(404);
    expect(mocks.storage).not.toHaveBeenCalled();
  });

  it('returns the same miss for another prescriber', async () => {
    mocks.auth.mockResolvedValue({ user: { id: 'other-doctor' } });
    expect((await mobileOrDoctor(context)).status).toBe(404);
    expect(mocks.storage).not.toHaveBeenCalled();
  });

  it('reports missing historical evidence only to its owner', async () => {
    mocks.patient.mockResolvedValue(owner);
    const response = await mobileOrDoctor(context);
    expect(response.status).toBe(409);
    expect(response.headers.has('X-PDF-Integrity')).toBe(false);
    expect((await response.json()).error.message).toBe('prescription_integrity_evidence_missing');
    expect(mocks.storage).not.toHaveBeenCalled();
  });
});
