import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './[cuir]';

vi.mock('@autamedica/shared', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

const { adminMock } = vi.hoisted(() => ({
  adminMock: {
    from: vi.fn(),
    storage: { from: vi.fn() },
  },
}));

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: vi.fn(() => adminMock),
}));

function shaBytes(content: string): { bytes: Uint8Array } {
  return { bytes: new TextEncoder().encode(content) };
}

async function shaHex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', Uint8Array.from(bytes).buffer);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function chainOf(result: unknown) {
  const chain: Record<string, unknown> = {
    select: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    in: vi.fn(() => chain),
    order: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    maybeSingle: vi.fn(async () => ({ data: result, error: null })),
  };
  return chain;
}

function makeCtx(cuir: string): Parameters<typeof GET>[0] {
  return {
    params: { cuir },
    request: new Request(`http://localhost/api/verify/${cuir}`),
    locals: { runtime: { env: {} } },
  } as unknown as Parameters<typeof GET>[0];
}

describe('GET /api/verify/[cuir]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('verifies AR electronic_verified prescriptions issued via autamedica_renapdis and checks stored PDF integrity', async () => {
    const { bytes } = shaBytes('%PDF-1.4-valid-ar-rx');
    const hash = await shaHex(bytes);
    const cuir = '02680042020102000000000000000000000010101';

    let rxCalls = 0;
    let auditCalls = 0;
    adminMock.from.mockImplementation((table: string) => {
      if (table === 'prescriptions') {
        rxCalls += 1;
        if (rxCalls === 1) return chainOf({ id: 'rx-1' });
        return chainOf({
          id: 'rx-1',
          doctor_id: 'doc-1',
          patient_id: 'pat-1',
          status: 'active',
          country_code: 'AR',
          cuir,
          signed_pdf_url: 'https://storage.invalid/signed.pdf',
          signature_method: 'electronic_verified',
          vendor_name: 'autamedica_renapdis',
          vendor_id: cuir,
          is_controlled_substance: false,
          created_at: '2026-12-13T10:00:00.000Z',
        });
      }
      if (table === 'prescription_audit_events') {
        auditCalls += 1;
        if (auditCalls === 1) {
          return chainOf({
            signature_hash: hash,
            timestamp: '2026-12-13T10:00:05.000Z',
            metadata: { method: 'ELECTRONIC_ATTRIBUTABLE', document_hash: hash },
          });
        }
        return chainOf({
          signature_hash: hash,
          metadata: { pdfPath: `prescriptions/${cuir}/receta-ar-${cuir}.pdf`, signature_hash: hash },
        });
      }
      if (table === 'doctors') {
        return chainOf({
          user_id: 'doc-u-1',
          license_number: '123456',
          specialty: 'Clínica Médica',
          license_type: 'MN',
          uf_brazil: null,
        });
      }
      if (table === 'profiles') {
        return chainOf({ first_name: 'Ana', last_name: 'Gomez' });
      }
      return chainOf(null);
    });

    adminMock.storage.from.mockReturnValue({
      download: vi.fn().mockResolvedValue({
        data: { arrayBuffer: async () => bytes.buffer },
        error: null,
      }),
    });

    const response = await GET(makeCtx(cuir));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.success).toBe(true);
    expect(body.data.valid).toBe(true);
    expect(body.data.documentType).toBe('prescription');
    expect(body.data.prescription.signatureMethod).toBe('electronic_verified');
    expect(body.data.prescription.patientName).toBe('Datos reservados');
  });

  it('verifies signed medical_orders by CUIR and fails closed if stored PDF hash mismatches', async () => {
    const { bytes } = shaBytes('%PDF-1.4-valid-order');
    const hash = await shaHex(bytes);

    adminMock.from.mockImplementation((table: string) => {
      if (table === 'prescriptions' || table === 'medical_certificates') return chainOf(null);
      if (table === 'medical_orders') {
        return chainOf({
          id: 'ord-1',
          doctor_id: 'doc-1',
          status: 'signed',
          study_type: 'laboratory',
          practices: [{ name: 'Hemograma' }],
          cuir: 'O-VALID123',
          signed_pdf_url: 'https://storage.invalid/order.pdf',
          pdf_storage_path: 'medical-orders/ord-1.pdf',
          pdf_sha256: hash,
          signature_method: 'electronic_verified',
          signature_verified_at: '2026-12-13T10:00:00.000Z',
        });
      }
      if (table === 'doctors') {
        return chainOf({ user_id: 'doc-u-1', license_number: '12345', license_type: 'MN' });
      }
      if (table === 'profiles') {
        return chainOf({ first_name: 'Carlos', last_name: 'Ruiz' });
      }
      return chainOf(null);
    });

    adminMock.storage.from.mockReturnValue({
      download: vi.fn().mockResolvedValue({
        data: { arrayBuffer: async () => bytes.buffer },
        error: null,
      }),
    });

    const okRes = await GET(makeCtx('O-VALID123'));
    const okBody = await okRes.json();
    expect(okBody.data.valid).toBe(true);
    expect(okBody.data.documentType).toBe('medical_order');
    expect(okBody.data.medicalOrder.practicesCount).toBe(1);

    // Tampered storage bytes must fail closed
    adminMock.storage.from.mockReturnValue({
      download: vi.fn().mockResolvedValue({
        data: { arrayBuffer: async () => new TextEncoder().encode('%PDF-1.4-tampered').buffer },
        error: null,
      }),
    });
    const tamperedRes = await GET(makeCtx('O-VALID123'));
    const tamperedBody = await tamperedRes.json();
    expect(tamperedBody.data.valid).toBe(false);
    expect(tamperedBody.data.reason).toBe('medical_order_pdf_integrity_mismatch');
  });

  it('fails closed when signed medical_orders lack PDF storage path or SHA-256 evidence', async () => {
    adminMock.from.mockImplementation((table: string) => {
      if (table === 'prescriptions' || table === 'medical_certificates') return chainOf(null);
      if (table === 'medical_orders') {
        return chainOf({
          id: 'ord-no-evidence',
          doctor_id: 'doc-1',
          status: 'signed',
          study_type: 'laboratory',
          practices: [{ name: 'Hemograma' }],
          cuir: 'O-NOHASH1',
          signed_pdf_url: 'https://storage.invalid/order.pdf',
          pdf_storage_path: null,
          pdf_sha256: null,
        });
      }
      return chainOf(null);
    });

    const response = await GET(makeCtx('O-NOHASH1'));
    const body = await response.json();
    expect(body.data.valid).toBe(false);
    expect(body.data.reason).toBe('medical_order_integrity_evidence_missing');
  });

  it('fails closed on unknown CUIR without throwing 500', async () => {
    adminMock.from.mockImplementation(() => chainOf(null));
    const response = await GET(makeCtx('NO-EXISTE-123'));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data.valid).toBe(false);
  });
});
