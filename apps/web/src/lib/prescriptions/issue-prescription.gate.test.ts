import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { issuePrescription, regenerateIssuedPrescriptionPdf } from './issue-prescription.service';

function fakeDb(country: 'AR' | 'BR', patientCountry: 'AR' | 'BR' | null = country) {
  const doctor = {
    id: 'doctor-demo', care_country: country, license_type: country === 'BR' ? 'CRM' : 'MN',
    uf_brazil: country === 'BR' ? 'RS' : null, license_number: 'MN-99001',
    professional_address: 'Test address', refeps_id: country === 'BR' ? null : '54123456789',
    signature_image_url: null, stamp_image_url: null,
  };
  const prescription = {
    id: 'rx-demo', doctor_id: 'doctor-demo', patient_id: 'patient-demo',
    status: 'activa', clinical_data: { items: [{ generic_name: 'DEMO MEDICINE' }] },
    cuir: null, country_code: country,
  };
  const profile = { sss_validation_status: 'valid' };
  const patient = { user_id: null, care_country: patientCountry, dni: '12345678' };
  const responses: Record<string, unknown> = {
    doctors: doctor, prescriptions: prescription, profiles: profile, patients: patient,
    patient_private_identities: null,
  };
  const writes = { insert: vi.fn(), update: vi.fn(), upload: vi.fn(), rpc: vi.fn() };

  const from = vi.fn((table: string) => {
    const chain = {
      select: vi.fn(),
      eq: vi.fn(),
      single: vi.fn(async () => ({ data: responses[table] ?? null, error: null })),
      maybeSingle: vi.fn(async () => ({ data: responses[table] ?? null, error: null })),
      insert: writes.insert,
      update: writes.update,
    };
    chain.select.mockReturnValue(chain);
    chain.eq.mockReturnValue(chain);
    return chain;
  });
  const client = { from, rpc: writes.rpc, storage: { from: writes.upload } } as unknown as SupabaseClient;
  return { client, from, writes };
}

describe('official prescription issue denies unverified issuance before any writes', () => {
  it('AR rejects missing doctor visual signature/stamp assets before any prescription or Farmalink writes', async () => {
    const { client, from, writes } = fakeDb('AR');
    const result = await issuePrescription(client, 'rx-demo', 'user-doctor', {});
    expect(result).toEqual({ ok: false, error: { code: 'missing_doctor_signature' } });
    expect(from.mock.calls.map((x: string[]) => x[0])).toEqual([
      'doctors', 'prescriptions', 'profiles', 'patients', 'patient_private_identities',
    ]);
    expect(writes.insert).not.toHaveBeenCalled();
    expect(writes.update).not.toHaveBeenCalled();
    expect(writes.upload).not.toHaveBeenCalled();
    expect(writes.rpc).not.toHaveBeenCalled();
  });

  it('AR rejects DEMO REFEPS credentials in doctor profile before any downstream writes', async () => {
    const { writes } = fakeDb('AR');
    const demoDoctor = {
      id: 'doctor-demo', care_country: 'AR', license_type: 'MN',
      uf_brazil: null, license_number: '12345',
      professional_address: 'Av. Santa Fe 1500, CABA', refeps_id: 'DEMO-REFEPS-AR-840033824',
    };
    const fromMock = vi.fn((table: string) => {
      const rows: Record<string, unknown> = {
        doctors: demoDoctor,
        prescriptions: {
          id: 'rx-demo', doctor_id: 'doctor-demo', patient_id: 'patient-demo',
          status: 'draft', clinical_data: { items: [{ generic_name: 'Ibuprofeno 400mg' }] },
          cuir: null, country_code: 'AR',
        },
        profiles: { sss_validation_status: 'valid' },
      };
      const chain = {
        select: vi.fn(), eq: vi.fn(),
        single: vi.fn(async () => ({ data: rows[table] ?? null, error: null })),
        maybeSingle: vi.fn(async () => ({ data: rows[table] ?? null, error: null })),
        insert: writes.insert, update: writes.update,
      };
      chain.select.mockReturnValue(chain);
      chain.eq.mockReturnValue(chain);
      return chain;
    });
    const client = { from: fromMock, rpc: writes.rpc, storage: { from: writes.upload } } as unknown as SupabaseClient;
    const result = await issuePrescription(client, 'rx-demo', 'user-doctor', {});
    expect(result).toEqual({ ok: false, error: { code: 'invalid_demo_refeps' } });
    expect(writes.insert).not.toHaveBeenCalled();
    expect(writes.update).not.toHaveBeenCalled();
    expect(writes.rpc).not.toHaveBeenCalled();
  });

  it('BR requires a valid CFM/CRM professional CPF before PDF issuance', async () => {
    const { client, writes } = fakeDb('BR');
    const result = await issuePrescription(client, 'rx-demo', 'user-doctor',
      { FARMALINK_ENABLED: 'true' });
    expect(result).toEqual({ ok: false, error: { code: 'br_doctor_cpf_required' } });
    expect(writes.insert).not.toHaveBeenCalled();
    expect(writes.update).not.toHaveBeenCalled();
    expect(writes.rpc).not.toHaveBeenCalled();
  });

  it('never overwrites an issued signed PDF with an unsigned regenerated PDF', async () => {
    const { client, from, writes } = fakeDb('AR');
    const result = await regenerateIssuedPrescriptionPdf(client, 'rx-demo', 'user-doctor');
    expect(result).toEqual({
      ok: false, error: { code: 'reissue_requires_verified_signature' },
    });
    expect(from).not.toHaveBeenCalled();
    expect(writes.update).not.toHaveBeenCalled();
    expect(writes.upload).not.toHaveBeenCalled();
  });

  it('BR with valid CFM/CRM credentials rejects direct PAdES issuance by default in favor of Memed', async () => {
    const { writes } = fakeDb('BR');
    const doctorWithCfm = {
      id: 'doctor-demo', care_country: 'BR', license_type: 'CRM',
      uf_brazil: 'RS', license_number: '12345', cpf: '52998224725',
      professional_address: 'Av. Paulista 1000, SP', refeps_id: null,
    };
    const cfmLicense = {
      license_number: '12345', uf_brazil: 'RS', status: 'active',
      cfm_validation_status: 'valid', cfm_evidence_path: 'cfm/evidence.pdf',
      cfm_review_notes: 'Verified CRM registration in CFM portal',
      cfm_reviewed_by: 'admin-1', cfm_reviewed_at: '2026-11-01T00:00:00Z',
      cfm_last_checked_at: '2026-11-01T00:00:00Z',
    };
    const patientWithCpf = { user_id: null, care_country: 'BR', cpf: '52998224725' };
    const tableData: Record<string, unknown> = {
      doctors: doctorWithCfm,
      doctor_licenses: [cfmLicense],
      prescriptions: {
        id: 'rx-demo', doctor_id: 'doctor-demo', patient_id: 'patient-demo',
        status: 'draft', clinical_data: { items: [{ generic_name: 'DIPIRONA 500 MG' }] },
        cuir: null, country_code: 'BR',
      },
      profiles: { sss_validation_status: null },
      patients: patientWithCpf,
      patient_private_identities: null,
    };
    const fromMock = vi.fn((table: string) => {
      const chain = {
        select: vi.fn(),
        eq: vi.fn(),
        limit: vi.fn(async () => ({ data: tableData[table] ?? [], error: null })),
        single: vi.fn(async () => ({ data: tableData[table] ?? null, error: null })),
        maybeSingle: vi.fn(async () => ({ data: tableData[table] ?? null, error: null })),
        insert: writes.insert,
        update: writes.update,
      };
      chain.select.mockReturnValue(chain);
      chain.eq.mockReturnValue(chain);
      return chain;
    });
    const brClient = {
      from: fromMock,
      rpc: writes.rpc,
      storage: { from: writes.upload },
    } as unknown as SupabaseClient;

    const result = await issuePrescription(brClient, 'rx-demo', 'user-doctor', {});
    expect(result).toEqual({ ok: false, error: { code: 'br_requires_memed_provider' } });
    expect(writes.insert).not.toHaveBeenCalled();
    expect(writes.update).not.toHaveBeenCalled();
    expect(writes.upload).not.toHaveBeenCalled();
    expect(writes.rpc).not.toHaveBeenCalled();
  });

  it('mismatched patient country fails even if production flag were enabled', async () => {
    const { client, writes } = fakeDb('AR', 'BR');
    const result = await issuePrescription(client, 'rx-demo', 'user-doctor',
      { FARMALINK_ENABLED: 'true' });
    expect(result).toEqual({ ok: false, error: { code: 'patient_country_required_or_mismatched' } });
    expect(writes.insert).not.toHaveBeenCalled();
    expect(writes.update).not.toHaveBeenCalled();
  });

  it('rejects contradictory AR care_country with BR CRM license before any downstream calls', async () => {
    const { writes } = fakeDb('AR');
    const fromMock = vi.fn((table: string) => {
      const doctor = {
        id: 'doctor-demo', care_country: 'AR', license_type: 'CRM',
        uf_brazil: 'SP', license_number: '12345',
        professional_address: 'Av. Santa Fe 1500, CABA', refeps_id: '54123456789',
      };
      const chain = {
        select: vi.fn(),
        eq: vi.fn(),
        single: vi.fn(async () => ({ data: table === 'doctors' ? doctor : null, error: null })),
        maybeSingle: vi.fn(async () => ({ data: table === 'doctors' ? doctor : null, error: null })),
        insert: writes.insert,
        update: writes.update,
      };
      chain.select.mockReturnValue(chain);
      chain.eq.mockReturnValue(chain);
      return chain;
    });
    const client = { from: fromMock, rpc: writes.rpc, storage: { from: writes.upload } } as unknown as SupabaseClient;

    const result = await issuePrescription(client, 'rx-demo', 'user-doctor', { FARMALINK_ENABLED: 'true' });
    expect(result).toEqual({ ok: false, error: { code: 'doctor_country_mismatch' } });
    expect(fromMock.mock.calls.map((x: string[]) => x[0])).toEqual(['doctors']);
    expect(writes.insert).not.toHaveBeenCalled();
    expect(writes.update).not.toHaveBeenCalled();
    expect(writes.rpc).not.toHaveBeenCalled();
  });

  it('rejects contradictory BR care_country with AR MN license before any downstream calls', async () => {
    const { writes } = fakeDb('BR');
    const fromMock = vi.fn((table: string) => {
      const doctor = {
        id: 'doctor-demo', care_country: 'BR', license_type: 'MN',
        uf_brazil: null, license_number: '12345',
        professional_address: 'Av. Paulista 1000, SP', refeps_id: null,
      };
      const chain = {
        select: vi.fn(),
        eq: vi.fn(),
        single: vi.fn(async () => ({ data: table === 'doctors' ? doctor : null, error: null })),
        maybeSingle: vi.fn(async () => ({ data: table === 'doctors' ? doctor : null, error: null })),
        insert: writes.insert,
        update: writes.update,
      };
      chain.select.mockReturnValue(chain);
      chain.eq.mockReturnValue(chain);
      return chain;
    });
    const client = { from: fromMock, rpc: writes.rpc, storage: { from: writes.upload } } as unknown as SupabaseClient;

    const result = await issuePrescription(client, 'rx-demo', 'user-doctor', { FARMALINK_ENABLED: 'true' });
    expect(result).toEqual({ ok: false, error: { code: 'doctor_country_mismatch' } });
    expect(fromMock.mock.calls.map((x: string[]) => x[0])).toEqual(['doctors']);
    expect(writes.insert).not.toHaveBeenCalled();
    expect(writes.update).not.toHaveBeenCalled();
    expect(writes.rpc).not.toHaveBeenCalled();
  });
});
