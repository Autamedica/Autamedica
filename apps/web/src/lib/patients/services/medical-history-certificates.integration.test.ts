import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { medicalHistoryService } from './medical-history.service';
import { isMedicalCertificatePubliclyVerifiable } from '@/lib/doctors/services/medical-certificate-verification';

function createQueryChain(result: { data: unknown; error: unknown }) {
  const chain: Record<string, unknown> = {};
  const methods = ['select', 'eq', 'neq', 'in', 'is', 'not', 'order', 'limit', 'maybeSingle', 'single'];
  for (const method of methods) {
    chain[method] = vi.fn(() => chain);
  }
  chain.then = (resolve: (value: unknown) => void) => resolve(result);
  return chain;
}

describe('medicalHistoryService ↔ Memed prescription history compatibility', () => {
  it('keeps an existing signed Memed prescription visible while excluding only draft mirrors', async () => {
    const signedMemed = {
      id: 'signed-memed-rx', created_at: '2026-11-20T10:00:00.000Z',
      updated_at: '2026-11-20T10:00:00.000Z', doctor_id: 'doc-1', patient_id: 'pat-1',
      cuir: null, status: 'signed', clinical_data: { medication_name: 'Dipirona' },
      vendor_name: 'memed', vendor_id: 'provider-rx-1', qr_code_content: null,
      signed_pdf_url: null, signature_method: null,
    };
    const draftMemed = { ...signedMemed, id: 'draft-memed-rx', status: 'draft', vendor_id: 'provider-rx-2' };
    const supabase = {
      from: vi.fn((table: string) => {
        if (table === 'prescriptions') return createQueryChain({ data: [signedMemed, draftMemed], error: null });
        if (table === 'doctors') return createQueryChain({ data: [{ id: 'doc-1', specialty: null, profile: { first_name: 'Test', last_name: 'Doctor' } }], error: null });
        return createQueryChain({ data: [], error: null });
      }),
      rpc: vi.fn(async () => ({ data: [], error: null })),
    } as unknown as SupabaseClient;
    const snapshot = await medicalHistoryService.getFullHistory(supabase as never, 'pat-1', supabase);
    expect(snapshot.prescriptions.map((item) => item.id)).toContain('signed-memed-rx');
    expect(snapshot.prescriptions.map((item) => item.id)).not.toContain('draft-memed-rx');
  });
});

describe('medicalHistoryService ↔ certificate PDF verification contract', () => {
  it('only exposes patient certificates that pass the same verification gate as /api/doctors/certificates/[id]/pdf', async () => {
    const validHash = 'a'.repeat(64);
    const verifiableCert = {
      id: '11111111-1111-4111-8111-111111111111',
      doctor_id: 'doc-1',
      patient_id: 'pat-1',
      cuir: 'CUIR-VALID-1',
      status: 'signed',
      certificate_type: 'reposo_laboral',
      days_of_rest: 2,
      start_date: '2026-11-19',
      end_date: '2026-11-21',
      diagnosis: 'Cuadro viral',
      observations: null,
      qr_code_content: 'https://autamedica.com/verify/CUIR-VALID-1',
      signed_pdf_url: 'certificates/electronic/11111111-1111-4111-8111-111111111111/' + validHash + '.pdf',
      country_code: 'AR',
      created_at: '2026-11-19T08:00:00.000Z',
      updated_at: '2026-11-19T08:00:00.000Z',
      signature_hash: validHash,
      signature_method: 'electronic_verified',
      signature_verified_at: '2026-11-19T08:00:00.000Z',
    };

    const legacyUnverifiedCert = {
      id: '22222222-2222-4222-8222-222222222222',
      doctor_id: 'doc-1',
      patient_id: 'pat-1',
      cuir: 'CUIR-LEGACY-2',
      status: 'signed',
      certificate_type: 'reposo_laboral',
      days_of_rest: 1,
      start_date: '2026-10-01',
      end_date: '2026-10-02',
      diagnosis: 'Legacy unverified certificate',
      observations: null,
      qr_code_content: null,
      signed_pdf_url: 'certificates/signed/22222222-2222-4222-8222-222222222222.pdf',
      country_code: 'AR',
      created_at: '2026-10-01T08:00:00.000Z',
      updated_at: '2026-10-01T08:00:00.000Z',
      signature_hash: null,
      signature_method: null,
      signature_verified_at: null,
    };

    const revokedCert = {
      ...verifiableCert,
      id: '33333333-3333-4333-8333-333333333333',
      cuir: 'CUIR-REVOKED-3',
      revoked_at: '2026-12-20T09:00:00.000Z',
    };

    const supabase = {
      from: vi.fn((table: string) => {
        if (table === 'medical_certificates') {
          return createQueryChain({ data: [verifiableCert, legacyUnverifiedCert, revokedCert], error: null });
        }
        return createQueryChain({ data: [], error: null });
      }),
      rpc: vi.fn(async () => ({ data: [], error: null })),
    } as unknown as SupabaseClient;

    const snapshot = await medicalHistoryService.getFullHistory(supabase as never, 'pat-1', supabase);
    const returned = (snapshot as unknown as { certificates?: Array<Record<string, unknown>> }).certificates ?? [];

    expect(returned.map((cert) => cert.id)).toEqual([verifiableCert.id]);
    for (const cert of returned) {
      expect(
        isMedicalCertificatePubliclyVerifiable(
          cert as unknown as Parameters<typeof isMedicalCertificatePubliclyVerifiable>[0],
        ),
      ).toBe(true);
    }
  });

  it('enriches verified patient certificates with issuing doctor name and license while keeping unverified rows excluded', async () => {
    const validHash = 'b'.repeat(64);
    const verifiedCert = {
      id: '44444444-4444-4444-8444-444444444444',
      doctor_id: 'doc-verified',
      patient_id: 'pat-1',
      cuir: 'CUIR-VALID-4',
      status: 'signed',
      certificate_type: 'constancia_atencion',
      days_of_rest: 0,
      rest_hours: 0,
      start_date: '2026-12-20',
      end_date: null,
      diagnosis: null,
      observations: null,
      qr_code_content: 'https://autamedica.com/verify/CUIR-VALID-4',
      signed_pdf_url: `certificates/electronic/44444444-4444-4444-8444-444444444444/${validHash}.pdf`,
      country_code: 'AR',
      created_at: '2026-12-20T10:00:00.000Z',
      updated_at: '2026-12-20T10:00:00.000Z',
      signature_hash: validHash,
      signature_method: 'electronic_verified',
      signature_verified_at: '2026-12-20T10:00:00.000Z',
    };
    const draftCert = {
      ...verifiedCert,
      id: '55555555-5555-4555-8555-555555555555',
      status: 'draft',
      signed_pdf_url: null,
      signature_hash: null,
      signature_method: null,
      signature_verified_at: null,
    };

    const supabase = {
      from: vi.fn((table: string) => {
        if (table === 'medical_certificates') {
          return createQueryChain({ data: [verifiedCert, draftCert], error: null });
        }
        if (table === 'doctors') {
          return createQueryChain({
            data: [
              {
                id: 'doc-verified',
                specialty: 'Clínica Médica',
                license_type: 'MN',
                license_number: '154321',
                uf_brazil: null,
                profile: { first_name: 'María', last_name: 'Gómez' },
              },
            ],
            error: null,
          });
        }
        return createQueryChain({ data: [], error: null });
      }),
      rpc: vi.fn(async () => ({ data: [], error: null })),
    } as unknown as SupabaseClient;

    const snapshot = await medicalHistoryService.getFullHistory(supabase as never, 'pat-1', supabase);
    expect(snapshot.certificates).toHaveLength(1);
    expect(snapshot.certificates[0]).toMatchObject({
      id: verifiedCert.id,
      doctor_name: 'María Gómez',
      doctor_license: 'MN 154321',
      doctor_specialty: 'Clínica Médica',
    });
  });
});
