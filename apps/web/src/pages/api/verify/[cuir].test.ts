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

  it('returns only integrity and country, with identical negative responses for tampering, history and misses', async () => {
    const { bytes } = shaBytes('%PDF-1.4-valid-ar-rx');
    const hash = await shaHex(bytes);
    const cuir = '02680042020102000000000000000000000010101';
    const path = 'AR/rx-1/00000000-0000-4000-8000-000000000001.pdf';
    const issued = '2026-12-19T10:00:00.000Z';
    const row = {
      id: 'rx-1', status: 'active', country_code: 'AR', cuir, signature_method: 'electronic_verified',
      pdf_storage_path: path, pdf_sha256: hash, pdf_byte_length: bytes.length,
      pdf_integrity_captured_at: issued, pdf_issued_at: issued, pdf_integrity_effective_at: issued,
      pdf_author_license: 'synthetic-license', pdf_author_user_id: 'synthetic-user', pdf_format_version: '1',
    };
    const metadata = {
      pdfPath: path, signature_hash: hash, method: 'ELECTRONIC_ATTRIBUTABLE', document_hash: hash,
      country: 'AR', issued_at: issued, effective_at: issued, byte_length: bytes.length,
      license_number: row.pdf_author_license, cuir, signature_method: row.signature_method,
      signature_image_sha256: 'a'.repeat(64), stamp_image_sha256: 'b'.repeat(64), pdf_format_version: '1',
    };
    let record: unknown = row;
    adminMock.from.mockImplementation((table: string) => {
      if (table === 'prescriptions') return chainOf(record);
      if (table === 'prescription_audit_events') {
        return chainOf({ timestamp: issued, signature_hash: hash, user_id: row.pdf_author_user_id, metadata });
      }
      return chainOf(null);
    });
    const download = vi.fn().mockResolvedValue({ data: new Blob([bytes.slice().buffer]), error: null });
    adminMock.storage.from.mockReturnValue({ download });
    const verify = async () => (await (await GET(makeCtx(cuir))).json()).data;
    expect(await verify()).toEqual({
      valid: true, documentType: 'prescription', prescription: { integrity: 'verified', countryCode: 'AR' },
    });
    expect(adminMock.storage.from).toHaveBeenCalledWith('prescription-originals');
    expect(download).toHaveBeenCalledWith(path);
    const altered = bytes.slice();
    altered[altered.length - 1] ^= 1;
    expect(await shaHex(altered)).not.toBe(hash);
    download.mockResolvedValue({ data: new Blob([altered.buffer]), error: null });
    const invalid = await verify();
    expect(invalid.valid).toBe(false);
    for (const value of [
      { ...row, pdf_sha256: null }, { ...row, pdf_storage_path: null, pdf_format_version: null },
      { ...row, status: 'cancelled' }, { ...row, country_code: 'BR' }, null,
    ]) {
      record = value;
      expect(await verify()).toEqual(invalid);
    }
    expect(download).toHaveBeenCalledTimes(2);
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

  it('verifies a signed electronic certificate without exposing diagnosis or patient PII and records a zero-PII audit event', async () => {
    const auditInsert = vi.fn(async () => ({ error: null }));
    const hash = 'b'.repeat(64);
    const cuir = 'AR-CERT-19A8B2-0123456789ABCDEF';
    adminMock.from.mockImplementation((table: string) => {
      if (table === 'prescriptions') return chainOf(null);
      if (table === 'medical_certificates') {
        return chainOf({
          id: 'cert-1',
          doctor_id: 'doc-1',
          cuir,
          status: 'signed',
          country_code: 'AR',
          certificate_type: 'reposo_laboral',
          days_of_rest: 2,
          rest_hours: 0,
          start_date: '2026-12-20',
          end_date: '2026-12-21',
          timezone: 'America/Argentina/Buenos_Aires',
          diagnosis: 'SENSITIVE_DIAGNOSIS_MUST_NOT_LEAK',
          observations: 'SENSITIVE_OBS_MUST_NOT_LEAK',
          signed_pdf_url: `certificates/electronic/cert-1/${hash}.pdf`,
          signature_verified_at: '2026-12-20T10:00:00Z',
          signature_hash: hash,
          signature_method: 'electronic_verified',
          revoked_at: null,
          qr_code_content: `https://www.autamedica.com/verify/${cuir}`,
        });
      }
      if (table === 'medical_certificate_electronic_issuances') {
        return chainOf({
          pdf_hash: hash,
          doctor_identity: { name: 'Dra. Demo', license: '12345', license_type: 'MN' },
        });
      }
      if (table === 'doctors') {
        return chainOf({ user_id: 'doc-u-1', license_number: '12345', license_type: 'MN' });
      }
      if (table === 'profiles') {
        return chainOf({ first_name: 'Demo', last_name: 'Medica' });
      }
      if (table === 'medical_certificate_verification_events') {
        return { insert: auditInsert };
      }
      return chainOf(null);
    });

    const response = await GET(makeCtx(cuir));
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toContain('no-store');
    const text = await response.text();
    expect(text).not.toContain('SENSITIVE_DIAGNOSIS_MUST_NOT_LEAK');
    expect(text).not.toContain('SENSITIVE_OBS_MUST_NOT_LEAK');
    const body = JSON.parse(text);
    expect(body.data.valid).toBe(true);
    expect(body.data.certificate).toMatchObject({
      cuir,
      status: 'signed',
      certificateType: 'reposo_laboral',
      daysOfRest: 2,
      startDate: '2026-12-20',
      endDate: '2026-12-21',
      timezone: 'America/Argentina/Buenos_Aires',
      prescriberName: 'Dra. Demo',
      prescriberLicense: 'MN: 12345',
      patientName: 'Datos reservados',
    });
    expect(auditInsert).toHaveBeenCalledWith(expect.objectContaining({
      certificate_id: 'cert-1',
      outcome: 'valid',
      status_returned: 'signed',
      reference_sha256: expect.stringMatching(/^[a-f0-9]{64}$/),
    }));
  });

  it('reports cancelled/superseded issued certificates as invalid without leaking clinical reason', async () => {
    const hash = 'c'.repeat(64);
    const cuir = 'AR-CERT-19A8B2-FEDCBA9876543210';
    adminMock.from.mockImplementation((table: string) => {
      if (table === 'prescriptions') return chainOf(null);
      if (table === 'medical_certificates') {
        return chainOf({
          id: 'cert-rev',
          doctor_id: 'doc-1',
          cuir,
          status: 'cancelled',
          country_code: 'AR',
          certificate_type: 'reposo_laboral',
          revoked_at: '2026-12-20T11:00:00Z',
          revocation_reason: 'PRIVATE_REVOCATION_REASON_DO_NOT_LEAK',
          signed_pdf_url: `certificates/electronic/cert-rev/${hash}.pdf`,
          signature_verified_at: '2026-12-20T10:00:00Z',
          signature_hash: hash,
          signature_method: 'electronic_verified',
        });
      }
      return chainOf(null);
    });

    const response = await GET(makeCtx(cuir));
    const text = await response.text();
    expect(text).not.toContain('PRIVATE_REVOCATION_REASON_DO_NOT_LEAK');
    const body = JSON.parse(text);
    expect(body.data.valid).toBe(false);
    expect(body.data.reason).toBe('certificate_revoked');
    expect(body.data.certificate).toMatchObject({
      cuir,
      status: 'cancelled',
      verificationStatus: 'cancelled',
      revokedAt: '2026-12-20T11:00:00Z',
    });
  });

  it('returns the exact same anti-enumeration negative response for draft certificates and missing codes', async () => {
    adminMock.from.mockImplementation(() => chainOf(null));
    const missingBody = await (await GET(makeCtx('AR-CERT-000000-0000000000000000'))).json();

    adminMock.from.mockImplementation((table: string) => {
      if (table === 'prescriptions') return chainOf(null);
      if (table === 'medical_certificates') {
        return chainOf({
          id: 'cert-draft',
          cuir: 'AR-CERT-19A8B2-DRAFT00000000000',
          status: 'draft',
          signed_pdf_url: null,
          signature_verified_at: null,
          signature_hash: null,
          signature_method: null,
        });
      }
      return chainOf(null);
    });
    const draftBody = await (await GET(makeCtx('AR-CERT-19A8B2-DRAFT00000000000'))).json();

    expect(draftBody.data).toEqual(missingBody.data);
  });
});
