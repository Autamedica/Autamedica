import { beforeEach, describe, expect, it, vi } from 'vitest';
import { jsPDF } from 'jspdf';
import { generateSelfSignedCertificate } from '@/lib/doctors/services/certificate.service';
import { signPdfWithP12 } from '@/lib/prescriptions/pdf-signer.service';
import { isProductionFarmalinkBaseUrl } from '@/lib/prescriptions/public-prescription-verification';
import { GET } from './[cuir]';

vi.mock('@autamedica/shared', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

const { adminMock } = vi.hoisted(() => ({
  adminMock: {
    from: vi.fn(),
    rpc: vi.fn(),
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

  describe('public prescription evidence', () => {
    const cuir = '02680042020102000000000000000000000010101';
    const brCode = 'BR-AUTA-EXAMPLE-00000000';
    const negative = { valid: false, prescription: null, certificate: null, medicalOrder: null };
    const document = new jsPDF();
    document.text('Fixture', 20, 20);
    const original = new Uint8Array(document.output('arraybuffer'));

    async function prepare(options: {
      bytes?: Uint8Array;
      row?: Record<string, unknown>;
      receipt?: Record<string, unknown>;
      signature?: Record<string, unknown>;
      fingerprint?: string;
      cert?: Record<string, unknown>;
      farmalinkAttempt?: Record<string, unknown> | null;
    } = {}) {
      const bytes = options.bytes ?? original;
      const hash = await shaHex(bytes);
      const issued = new Date().toISOString();
      const path = 'AR/rx-1/00000000-0000-4000-8000-000000000001.pdf';
      const row = {
        id: 'rx-1', doctor_id: 'doctor-1', status: 'active', country_code: 'AR', cuir,
        vendor_name: 'autamedica_renapdis', vendor_id: cuir,
        signature_method: options.fingerprint ? 'ac_external' : 'electronic_verified',
        pdf_storage_path: path, pdf_sha256: hash, pdf_byte_length: bytes.length,
        pdf_integrity_captured_at: issued, pdf_issued_at: issued, pdf_integrity_effective_at: issued,
        pdf_author_license: 'synthetic-license', pdf_author_user_id: 'synthetic-user', pdf_format_version: '1',
        ...options.row,
      };
      const receipt = {
        pdfPath: row.pdf_storage_path, signature_hash: hash, country: row.country_code,
        doctor_id: row.doctor_id, license_number: row.pdf_author_license, cuir: row.cuir,
        signature_method: row.signature_method, pdf_format_version: '1', byte_length: bytes.length,
        issued_at: issued, effective_at: issued, expires_at: new Date(Date.now() + 86400000).toISOString(),
        provider: row.vendor_name, vendor_id: row.vendor_id, operation: 'initial', attempt_id: null,
        ...options.receipt,
      };
      const signature = {
        ...receipt, document_hash: hash,
        method: options.fingerprint ? 'PAdES_AC_EXTERNAL' : 'ELECTRONIC_ATTRIBUTABLE',
        signature_image_sha256: 'a'.repeat(64), stamp_image_sha256: 'b'.repeat(64),
        cert_fingerprint: options.fingerprint ?? null, refeps_id: 'CI-REFEPS',
        certificate_policy: options.fingerprint ? 'external_ac_required' : 'electronic_attributable_refeps_sss',
        emission_mode: row.vendor_name === 'farmalink' ? 'farmalink_provider_live' : row.vendor_name,
        ...options.signature,
      };
      const event = { timestamp: issued, signature_hash: hash, user_id: row.pdf_author_user_id };
      const query = chainOf(row);
      adminMock.from.mockImplementation((table: string) => {
        if (table === 'prescriptions') return query;
        if (table === 'farmalink_issue_attempts') return chainOf(
          options.farmalinkAttempt !== undefined
            ? options.farmalinkAttempt
            : {
                state: 'confirmed', response_code: '00', vendor_id: row.vendor_id,
                issue_snapshot: { providerBaseUrl: 'https://test-servicios.farmalink.com.ar' },
              },
        );
        if (table === 'memed_prescriptions') return chainOf({
          status: 'verified_at_provider', pdf_signature_verified: false,
          provider_data: { provider_reported_signed: true },
        });
        if (table === 'prescription_audit_events') {
          const audit = chainOf(null);
          audit.eq = vi.fn((field: string, type: string) => {
            if (field !== 'event_type') return audit;
            if (type === 'issued') return chainOf({ ...event, metadata: receipt });
            if (type === (options.fingerprint ? 'ACT_DIGITAL_SIGNATURE' : 'ACT_ELECTRONIC_SIGNATURE')) {
              return chainOf({ ...event, metadata: signature });
            }
            return chainOf(null);
          });
          return audit;
        }
        if (table === 'signature_certificates') return chainOf({
          cert_status: 'active', ac_provider: 'encode', signature_method: 'ac_external',
          cert_valid_from: new Date(Date.now() - 86400000).toISOString(),
          cert_valid_until: new Date(Date.now() + 86400000).toISOString(), ...options.cert,
        });
        return chainOf(null);
      });
      adminMock.rpc.mockResolvedValue({ data: true, error: null });
      const download = vi.fn().mockResolvedValue({ data: new Blob([bytes.slice().buffer]), error: null });
      adminMock.storage.from.mockReturnValue({ download });
      const verify = async () => {
        const response = await GET(makeCtx(row.cuir));
        expect(response.status).toBe(200);
        expect(response.headers.get('Cache-Control')).toContain('no-store');
        return (await response.json()).data;
      };
      return { verify, query, download, hash, row };
    }

    it('returns only verified issuance, signature method and professional license', async () => {
      const { verify, query, download, hash, row } = await prepare();
      expect(await verify()).toEqual({
        valid: true, documentType: 'prescription',
        prescription: { integrity: 'verified', countryCode: 'AR', signatureMethod: 'electronic_verified',
          prescriberLicense: row.pdf_author_license },
      });
      expect(query.select).toHaveBeenCalledWith(expect.not.stringMatching(/patient|diagnosis|clinical|url/i));
      expect(adminMock.storage.from).toHaveBeenCalledWith('prescription-originals');
      expect(download).toHaveBeenCalledWith(row.pdf_storage_path);
      expect(adminMock.rpc).toHaveBeenCalledWith('has_prescription_issuance_proof', { p_id: row.id, p_sha256: hash });
      expect(adminMock.from).not.toHaveBeenCalledWith('profiles');
      expect(adminMock.from).not.toHaveBeenCalledWith('patients');
    });

    it.each(['draft', 'cancelled', 'revoked', 'expired', 'superseded', 'dispensed_total'])(
      'never validates %s even with complete evidence', async status => {
        const { verify, download } = await prepare({ row: { status } });
        expect(await verify()).toEqual(negative);
        expect(download).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['BR signed without an original', { country_code: 'BR', cuir: brCode, status: 'signed',
        vendor_name: 'autamedica_br_pades', signature_method: 'ac_external', signed_pdf_url: '', pdf_storage_path: null }],
      ['BR original without ICP evidence', { country_code: 'BR', cuir: brCode, vendor_id: brCode,
        vendor_name: 'autamedica_br_pades', signature_method: 'ac_external' }],
      ['AR internal without signature', { status: 'sent', vendor_name: 'autamedica_internal', signature_method: null }],
      ['AR simple PDF with a local CUIR', { status: 'sent', signature_method: 'electronic_simple' }],
      ['Farmalink TEST', { vendor_name: 'farmalink', vendor_id: '123' }],
      ['Memed reported signed only', { country_code: 'BR', cuir: brCode, vendor_name: 'memed' }],
      ['URL without evidence', { signed_pdf_url: 'https://example.invalid/file.pdf', pdf_format_version: null }],
      ['country mismatch', { country_code: 'BR' }],
      ['unknown vendor', { vendor_name: 'unknown' }],
      ['another CUIR', { vendor_id: '0'.repeat(41) }],
      ['missing author', { pdf_author_user_id: null }],
      ['missing hash', { pdf_sha256: null }],
    ] satisfies [string, Record<string, unknown>][])('rejects %s without consulting private files', async (_name, row) => {
      const { verify, download } = await prepare({ row });
      expect(await verify()).toEqual(negative);
      expect(download).not.toHaveBeenCalled();
    });

    it.each([
      ['missing expiry', { receipt: { expires_at: null } }],
      ['malformed expiry', { receipt: { expires_at: 'unknown' } }],
      ['ambiguous expiry', { receipt: { expires_at: '2999' } }],
      ['elapsed expiry despite active status', { receipt: { expires_at: '2000-01-01T00:00:00Z' } }],
      ['different doctor', { receipt: { doctor_id: 'other' } }],
      ['different provider', { signature: { provider: 'farmalink' } }],
      ['test registration', { signature: { emission_mode: 'TEST' } }],
      ['demo credential', { signature: { refeps_id: 'DEMO' } }],
      ['missing stamp', { signature: { stamp_image_sha256: null } }],
      ['missing visual signature', { signature: { signature_image_sha256: null } }],
      ['COMPLIANT event alone', { signature: { method: 'COMPLIANT' } }],
      ['simple signature policy', { signature: { certificate_policy: 'electronic_simple' } }],
    ] satisfies [string, Parameters<typeof prepare>[0]][])('rejects %s', async (_name, options) => {
      const { verify } = await prepare(options);
      expect(await verify()).toEqual(negative);
    });

    it.each([
      ['unconfirmed professional or revoked issuance', { data: false, error: null }],
      ['unavailable proof RPC', { data: null, error: { code: 'PGRST202' } }],
    ] satisfies [string, unknown][])('fails closed for %s', async (_name, proof) => {
      const { verify } = await prepare();
      adminMock.rpc.mockResolvedValueOnce(proof);
      expect(await verify()).toEqual(negative);
    });

    it('rejects changed archive bytes with the same public response as a miss', async () => {
      const { verify, download } = await prepare();
      const changed = original.slice();
      changed[7] ^= 1;
      download.mockResolvedValue({ data: new Blob([changed.buffer]), error: null });
      expect(await verify()).toEqual(negative);
      adminMock.from.mockReturnValue(chainOf(null));
      expect(await verify()).toEqual(negative);
    });

    it('does not trust digital signature metadata over a plain PDF', async () => {
      const { verify } = await prepare({ fingerprint: 'c'.repeat(64) });
      expect(await verify()).toEqual(negative);
    });

    it('rejects 41-digit CUIRs with non-0268 platform ID or invalid INDEC jurisdiction', async () => {
      const non0268 = '99990042020102000000000000000000000010101';
      const invalidProvince = '02680042990102000000000000000000000010101';
      expect(await (await prepare({ row: { cuir: non0268, vendor_id: non0268 } })).verify()).toEqual(negative);
      expect(await (await prepare({ row: { cuir: invalidProvince, vendor_id: invalidProvince } })).verify()).toEqual(negative);
    });

    it('keeps historical legacy AR CUIRs verifiable on read when backed by full immutable evidence', async () => {
      const legacyCuir = 'AR-20250401-A1B2C3D4';
      const { verify, download } = await prepare({
        row: { cuir: legacyCuir, vendor_id: legacyCuir },
      });
      expect(await verify()).toEqual({
        valid: true,
        documentType: 'prescription',
        prescription: {
          integrity: 'verified',
          countryCode: 'AR',
          signatureMethod: 'electronic_verified',
          prescriberLicense: 'synthetic-license',
        },
      });
      // Tampered bytes on a historical legacy CUIR must still fail closed.
      const changed = original.slice();
      changed[7] ^= 1;
      download.mockResolvedValue({ data: new Blob([changed.buffer]), error: null });
      expect(await verify()).toEqual(negative);
    });

    it('verifies a real PDF signature only with a matching trusted, active professional certificate', async () => {
      // Ephemeral signing material. Only registration/trust and the database are simulated.
      const password = crypto.randomUUID();
      const { fingerprint, p12Buffer } = await generateSelfSignedCertificate({
        doctorId: 'doctor-1', fullName: 'Fixture', licenseNumber: 'synthetic-license',
      }, password);
      const { signedPdfBuffer: bytes } = await signPdfWithP12({
        pdfBuffer: original, p12Buffer, password,
      });
      const signed = await prepare({ bytes, fingerprint });
      expect(await signed.verify()).toEqual({
        valid: true, documentType: 'prescription',
        prescription: { integrity: 'verified', countryCode: 'AR', signatureMethod: 'ac_external',
          prescriberLicense: 'synthetic-license' },
      });
      for (const cert of [{ cert_status: 'revoked' }, { ac_provider: 'self_signed' },
        { cert_valid_until: '2000-01-01T00:00:00Z' }]) {
        expect(await (await prepare({ bytes, fingerprint, cert })).verify()).toEqual(negative);
      }
      expect(await (await prepare({ bytes, fingerprint: 'f'.repeat(64) })).verify()).toEqual(negative);
      // Recompute the entire storage/audit receipt for the changed bytes.
      const altered = bytes.slice();
      altered[7] ^= 1;
      expect(await (await prepare({ bytes: altered, fingerprint })).verify()).toEqual(negative);
      // Change the RSA signature inside Contents without touching either signed range.
      const corrupted = Buffer.from(bytes);
      const slot = corrupted.indexOf('/Contents <', corrupted.indexOf('/ByteRange')) + '/Contents <'.length;
      const signatureHex = corrupted.toString('latin1', slot, corrupted.indexOf('>', slot)).replace(/0+$/, '');
      const offset = slot + signatureHex.length - 2;
      corrupted[offset] = corrupted[offset] === 0x30 ? 0x31 : 0x30;
      expect(await (await prepare({ bytes: corrupted, fingerprint })).verify()).toEqual(negative);
    }, 15000);

    describe('production Farmalink public verification', () => {
      const farmalinkVendorId = '9600000002762';
      const farmalinkAttemptId = '00000000-0000-4000-8000-0000000000f1';
      const defaultPath = 'AR/rx-1/00000000-0000-4000-8000-000000000001.pdf';

      async function prepareFarmalink(options: {
        bytes?: Uint8Array;
        row?: Record<string, unknown>;
        receipt?: Record<string, unknown>;
        signature?: Record<string, unknown>;
        fingerprint?: string;
        cert?: Record<string, unknown>;
        attempt?: Record<string, unknown> | null;
      } = {}) {
        const bytes = options.bytes ?? original;
        const hash = await shaHex(bytes);
        const path = typeof options.row?.pdf_storage_path === 'string'
          ? options.row.pdf_storage_path
          : defaultPath;
        const vendorId = typeof options.row?.vendor_id === 'string'
          ? options.row.vendor_id
          : farmalinkVendorId;

        return prepare({
          bytes,
          fingerprint: options.fingerprint,
          cert: options.cert,
          row: {
            vendor_name: 'farmalink',
            vendor_id: vendorId,
            ...options.row,
          },
          receipt: {
            operation: 'initial',
            attempt_id: farmalinkAttemptId,
            ...options.receipt,
          },
          signature: {
            emission_mode: 'farmalink_provider_live',
            farmalink_dispatch_status: 'farmalink_confirmed',
            ...options.signature,
          },
          farmalinkAttempt: options.attempt === null
            ? null
            : {
                attempt_id: farmalinkAttemptId,
                state: 'confirmed',
                response_code: '00',
                vendor_id: vendorId,
                artifact_path: path,
                artifact_sha256: hash,
                issue_snapshot: { providerBaseUrl: 'https://servicios.farmalink.com.ar' },
                ...options.attempt,
              },
        });
      }

      it('validates isProductionFarmalinkBaseUrl strictly against production HTTPS farmalink.com.ar hosts', () => {
        expect(isProductionFarmalinkBaseUrl('https://servicios.farmalink.com.ar')).toBe(true);
        expect(isProductionFarmalinkBaseUrl('  https://servicios.farmalink.com.ar  ')).toBe(true);
        expect(isProductionFarmalinkBaseUrl('https://farmalink.com.ar')).toBe(true);

        for (const invalid of [
          'https://test-servicios.farmalink.com.ar',
          'https://sandbox.farmalink.com.ar',
          'https://homo.farmalink.com.ar',
          'https://homolog.farmalink.com.ar',
          'https://qa.farmalink.com.ar',
          'https://staging.farmalink.com.ar',
          'https://dev.farmalink.com.ar',
          'http://servicios.farmalink.com.ar',
          'https://user:pass@servicios.farmalink.com.ar',
          'https://servicios.farmalink.com.ar.evil.example',
          'https://evilfarmalink.com.ar',
          '',
          '   ',
          null,
          undefined,
          123,
        ]) {
          expect(isProductionFarmalinkBaseUrl(invalid)).toBe(false);
        }
      });

      it('verifies confirmed production Farmalink prescriptions across initial, recovery, active, sent and code 0 without exposing PHI', async () => {
        const initial = await prepareFarmalink();
        expect(await initial.verify()).toEqual({
          valid: true,
          documentType: 'prescription',
          prescription: {
            integrity: 'verified',
            countryCode: 'AR',
            signatureMethod: 'electronic_verified',
            prescriberLicense: 'synthetic-license',
            vendorName: 'farmalink',
            verificationState: 'vigente',
          },
        });
        expect(adminMock.from).not.toHaveBeenCalledWith('profiles');
        expect(adminMock.from).not.toHaveBeenCalledWith('patients');

        const recovery = await prepareFarmalink({
          row: { status: 'sent' },
          receipt: { operation: 'recovery' },
          attempt: { response_code: '0' },
        });
        expect(await recovery.verify()).toEqual({
          valid: true,
          documentType: 'prescription',
          prescription: {
            integrity: 'verified',
            countryCode: 'AR',
            signatureMethod: 'electronic_verified',
            prescriberLicense: 'synthetic-license',
            vendorName: 'farmalink',
            verificationState: 'vigente',
          },
        });

        const withExternalCuir = await prepareFarmalink({
          signature: { farmalink_cuir: '0182-2026-000096000002762' },
        });
        expect(await withExternalCuir.verify()).toEqual({
          valid: true,
          documentType: 'prescription',
          prescription: {
            integrity: 'verified',
            countryCode: 'AR',
            signatureMethod: 'electronic_verified',
            prescriberLicense: 'synthetic-license',
            vendorName: 'farmalink',
            verificationState: 'vigente',
            farmalinkCuir: '0182-2026-000096000002762',
          },
        });
      });

      it('verifies a confirmed production Farmalink prescription signed with an eligible PAdES ac_external certificate', async () => {
        const password = crypto.randomUUID();
        const { fingerprint, p12Buffer } = await generateSelfSignedCertificate({
          doctorId: 'doctor-1', fullName: 'Fixture', licenseNumber: 'synthetic-license',
        }, password);
        const { signedPdfBuffer: bytes } = await signPdfWithP12({
          pdfBuffer: original, p12Buffer, password,
        });

        const signed = await prepareFarmalink({ bytes, fingerprint });
        expect(await signed.verify()).toEqual({
          valid: true,
          documentType: 'prescription',
          prescription: {
            integrity: 'verified',
            countryCode: 'AR',
            signatureMethod: 'ac_external',
            prescriberLicense: 'synthetic-license',
            vendorName: 'farmalink',
            verificationState: 'vigente',
          },
        });
      }, 15000);

      it.each([
        ['TEST providerBaseUrl', { attempt: { issue_snapshot: { providerBaseUrl: 'https://test-servicios.farmalink.com.ar' } } }],
        ['sandbox providerBaseUrl', { attempt: { issue_snapshot: { providerBaseUrl: 'https://sandbox.farmalink.com.ar' } } }],
        ['HTTP providerBaseUrl', { attempt: { issue_snapshot: { providerBaseUrl: 'http://servicios.farmalink.com.ar' } } }],
        ['spoofed domain providerBaseUrl', { attempt: { issue_snapshot: { providerBaseUrl: 'https://servicios.farmalink.com.ar.evil.example' } } }],
        ['missing issue_snapshot', { attempt: { issue_snapshot: null } }],
        ['missing farmalink_issue_attempts row', { attempt: null }],
        ['reserved attempt state', { attempt: { state: 'reserved' } }],
        ['unknown attempt state', { attempt: { state: 'unknown' } }],
        ['rejected attempt state', { attempt: { state: 'rejected' } }],
        ['non-approved response_code', { attempt: { response_code: '33' } }],
        ['mismatched attempt vendor_id', { attempt: { vendor_id: '9600000009999' } }],
        ['mismatched attempt artifact_path', { attempt: { artifact_path: 'AR/rx-1/other.pdf' } }],
        ['mismatched attempt artifact_sha256', { attempt: { artifact_sha256: '0'.repeat(64) } }],
        ['invalid attempt_id UUID', { attempt: { attempt_id: 'not-a-uuid' } }],
        ['historical legacy AR CUIR on Farmalink row', { row: { cuir: 'AR-20250401-A1B2C3D4' } }],
        ['non-numeric Farmalink vendor_id', { row: { vendor_id: 'FL-ABC' } }],
        ['dispensed_partial status', { row: { status: 'dispensed_partial' } }],
        ['dispensed_total status', { row: { status: 'dispensed_total' } }],
        ['cancelled status', { row: { status: 'cancelled' } }],
        ['expired status', { row: { status: 'expired' } }],
      ] satisfies [string, Parameters<typeof prepareFarmalink>[0]][])(
        'rejects Farmalink %s without consulting private files',
        async (_name, overrides) => {
          const { verify, download } = await prepareFarmalink(overrides);
          expect(await verify()).toEqual(negative);
          expect(download).not.toHaveBeenCalled();
        },
      );

      it.each([
        ['attempt_id mismatch between receipt and attempt', { receipt: { attempt_id: '00000000-0000-4000-8000-0000000000ff' } }],
        ['unsupported operation in receipt', { receipt: { operation: 'manual' } }],
        ['wrong emission_mode for Farmalink', { signature: { emission_mode: 'autamedica_renapdis' } }],
        ['non-confirmed farmalink_dispatch_status', { signature: { farmalink_dispatch_status: 'farmalink_pending' } }],
        ['missing farmalink_dispatch_status', { signature: { farmalink_dispatch_status: undefined } }],
      ] satisfies [string, Parameters<typeof prepareFarmalink>[0]][])(
        'fails closed for Farmalink %s',
        async (_name, overrides) => {
          const { verify } = await prepareFarmalink(overrides);
          expect(await verify()).toEqual(negative);
        },
      );

      it('fails closed for Farmalink when issuance proof RPC returns false (e.g. ACT_FARMALINK_BAJA)', async () => {
        const { verify } = await prepareFarmalink();
        adminMock.rpc.mockResolvedValueOnce({ data: false, error: null });
        expect(await verify()).toEqual(negative);
      });
    });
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
