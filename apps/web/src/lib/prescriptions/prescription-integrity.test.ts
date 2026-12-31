import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetRuntimeEnvCache } from '@/lib/runtime-env';
import { buildCanonicalVerifyUrl } from '../doctors/services/clinical-pdf-pipeline';
import { issuePrescription } from './issue-prescription.service';
import { finalizePrescriptionPdf, prescriptionPdfResponse, prescriptionPdfUrl, verifyPrescriptionPdf } from './prescription-integrity';
import { generateBrazilPrescriptionPdf } from './brazil/brazil-pdf-prescription.service';

const id = '11111111-1111-4111-8111-111111111121';
const doctorId = 'synthetic-doctor';
const actor = 'synthetic-user';
const license = 'CI-RX';
const patientId = 'synthetic-patient';
const cuir = '02680042020102000000000000000000000010101';
const issuedAt = '2026-12-19T13:00:00Z';
const clinicalData = { items: [{ generic_name: 'Fixture', quantity: 1 }] };
const digest = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

// Synthetic image used by the clinical PDF pipeline tests.
const signatureBytes = new Uint8Array(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAHgAAAAeCAIAAABoq03CAAAC4klEQVR4nO2Yz0syQRjHxzdB9FIXzfQf6Ba4BC0ruutuewk6BNUtIgi6FB36A7qFCN28aOwShHiQwkuoRWBkduqYgbc2guygF7OG8umwtLy4uhL0Tsk7n9PM+J3nGT7sD1YbACDKv+fPTx/gf4GKJgQVTQgqmhBUNCGoaEJ0ET0yMtKxoqoqwzAsyzIMs7+/ry8mk8lAIBAOh2dmZjRNM8J7e3sOh+Px8bFXNYTQ0dERz/M8z9vtdn2QyWRcLhf/ye7uLkLo+vpalmVBEKanpzVN67rrGxyQAUwMDw//Pc3lchzH1et1AKjX6xzHnZycFAoFQRCen58B4Pj4OBKJGPnZ2dmtrS1FUbpWs+hlTk5MTGiaBgCZTGZhYcEi+fvpL1oUxcvLS2NaKpUkSZJluVwuG4urq6sYYwBoNpuiKN7e3s7NzXWtZtHLnBwbG6tWqwCAMT4/P7dI/n76i/b5fK1Wy5i2Wi2fz+f3+19eXsx7Dw8PY7EYAAQCgdfXV3M1i17mpKqqXq93ZWXl7OzM4oQDwZdfhgBgs9ne39+7/prNZg8ODqamph4eHorF4pcqY4yNZ3S5XEYILS8v39zcBIPBzc3N7e3trx71d2F233G9SJJUKpWM6cXFhSzLoVDo6upKX2m320tLSwDw9vbGsqy+mMvlNjY2zNUsenUka7Wa0bdWq42OjvZKDgT9RefzeY7jGo0GfL4MT09P0+m0JEn60yOVSi0uLgJAsVhcW1vTdzWbzfHxcXM1i14dyaenJ7/ff3d3BwCVSmVycrJXciCwm69xjHEwGNTHHMdFo9H7+3tBEBwOB8Z4fX1dFEWEULVaZRjG7XZ7PJ54PI4QymazkUhE3+hyuTweT6VSMVfrdW/pjw59zLLszs5OIpGYn593Op1DQ0OKonzbXfwT2ID+TUoE+mVICCqaEFQ0IahoQlDRhKCiCUFFE4KKJgQVTQgqmhBUNCGoaEJQ0YSgognxAe6iy0k3B59dAAAAAElFTkSuQmCC',
    'base64',
  ),
);
const stampBytes = signatureBytes.slice();

function storageFixture() {
  let saved = new Uint8Array();
  const upload = vi.fn(async (_path: string, bytes: Uint8Array) => {
    saved = Uint8Array.from(bytes);
    return { error: null };
  });
  const download = vi.fn(async () => ({ data: new Blob([saved.buffer]), error: null }));
  const assets = { download: async (path: string) => ({
    data: new Blob([path.endsWith('stamp.png') ? stampBytes.buffer : signatureBytes.buffer]), error: null,
  }) };
  const storage = { from: vi.fn((bucket: string) => bucket === 'medical-documents' ? assets : { upload, download }) };
  const rpc = vi.fn(async (_name: string, args: { p_artifact: { path: string } }) => ({
    data: _name === 'license_evidence_status' ? 'verified' : args.p_artifact.path, error: null,
  }));
  return { storage, upload, download, rpc, bytes: () => saved };
}

describe('issued prescription originals', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    resetRuntimeEnvCache();
  });

  it('renders the AR document with owned signature and stamp, and commits the read-back digest', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })));
    const archive = storageFixture();
    const rows: Record<string, unknown> = {
      doctors: {
        id: doctorId, license_type: 'MN', license_number: license, care_country: 'AR',
        professional_address: 'Fixture', refeps_id: 'CI-REFEPS',
        signature_image_url: `${actor}/signatures/${doctorId}/signature.png`,
        stamp_image_url: `${actor}/signatures/${doctorId}/stamp.png`,
      },
      profiles: { first_name: 'Fixture', sss_validation_status: 'valid' },
      patients: { care_country: 'AR', dni: 'synthetic', address: 'Fixture' },
      prescriptions: { id, patient_id: patientId, doctor_id: doctorId, country_code: 'AR',
        status: 'draft', clinical_data: clinicalData, cuir: null },
    };
    const from = (table: string) => {
      const row = async () => ({ data: rows[table] ?? null, error: null });
      const q = {
        select: () => q, eq: () => q, not: () => q, order: () => q, limit: () => q,
        single: row, maybeSingle: row,
      };
      return q;
    };
    const db = { ...archive, from } as unknown as SupabaseClient;
    archive.rpc.mockResolvedValueOnce({ data: 'expired', error: null });
    expect(await issuePrescription(db, id, actor, {
      PUBLIC_SUPABASE_URL: 'https://synthetic.invalid', FARMALINK_ENABLED: 'false',
    })).toMatchObject({ ok: false, error: { code: 'OFFICIAL_LICENSE_VERIFICATION_REQUIRED' } });
    expect(archive.upload).not.toHaveBeenCalled();
    const result = await issuePrescription(db, id, actor, {
      PUBLIC_SUPABASE_URL: 'https://synthetic.invalid', FARMALINK_ENABLED: 'false',
    });
    expect(result).toMatchObject({ ok: true, data: { status: 'active', signedPdfUrl: prescriptionPdfUrl(id) } });
    const bytes = archive.bytes();
    const pdf = Buffer.from(bytes).toString('latin1');
    expect(pdf).toMatch(/^%PDF-/);
    expect(pdf).not.toContain('SELLO PROFESIONAL');
    expect(pdf.match(/\/I\d+ Do/g)?.length).toBeGreaterThanOrEqual(2);
    expect(archive.storage.from).toHaveBeenCalledWith('prescription-originals');
    expect(archive.upload).toHaveBeenCalledWith(expect.stringMatching(/^AR\//), bytes,
      { contentType: 'application/pdf', upsert: false });
    const path = archive.upload.mock.calls[0][0];
    expect(archive.download).toHaveBeenCalledWith(path);
    expect(archive.rpc).toHaveBeenCalledWith('finalize_prescription_pdf', expect.objectContaining({
      p_id: id, p_actor: actor, p_clinical_data: clinicalData,
      p_artifact: expect.objectContaining({
        doctorId, license, patientId, country: 'AR', path, hash: digest(bytes), byteLength: bytes.length,
        issuedAt: expect.stringMatching(/^\d{4}-/), signatureMethod: 'electronic_verified',
        signature: expect.objectContaining({
          signature_image_sha256: digest(signatureBytes), stamp_image_sha256: digest(stampBytes),
        }),
      }),
    }));

    if (!result.ok) throw new Error('fixture_not_issued');
    const { cuir: code, issuedAt: time } = result.data;
    const hash = digest(bytes);
    const rx = {
      id, cuir: code, status: 'active', country_code: 'AR', signature_method: 'electronic_verified',
      is_controlled_substance: false, pdf_format_version: '1', pdf_sha256: hash,
      pdf_storage_path: path, pdf_integrity_captured_at: time, pdf_integrity_effective_at: time,
      pdf_byte_length: bytes.length, pdf_issued_at: time, pdf_author_license: license, pdf_author_user_id: actor,
    };
    rows.prescription_audit_events = {
      user_id: actor, signature_hash: hash, timestamp: time,
      metadata: {
        method: 'ELECTRONIC_ATTRIBUTABLE', document_hash: hash, signature_hash: hash, pdfPath: path,
        license_number: license, country: 'AR', byte_length: bytes.length, issued_at: time, effective_at: time,
        cuir: code, signature_method: rx.signature_method, pdf_format_version: '1',
        signature_image_sha256: digest(signatureBytes), stamp_image_sha256: digest(stampBytes),
      },
    };
    const request = new Request(prescriptionPdfUrl(id));
    const response = await prescriptionPdfResponse(db, rx, request);
    expect(response.headers.get('X-Content-SHA256')).toBe(hash);
    expect(response.headers.get('X-PDF-Integrity')).toBe('verified');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
    const altered = bytes.slice();
    altered[altered.length - 1] ^= 1;
    archive.download.mockResolvedValueOnce({ data: new Blob([altered.buffer]), error: null });
    expect((await prescriptionPdfResponse(db, rx, request)).status).toBe(403);
  });

  it('refuses to publish altered read-back bytes, including an equal-length substitution', async () => {
    const archive = storageFixture();
    const bytes = new TextEncoder().encode('%PDF-final-signed');
    archive.download.mockResolvedValueOnce({ data: new Blob(['%PDF-final-tamper']), error: null });
    const result = await finalizePrescriptionPdf(archive as unknown as SupabaseClient, bytes, {
      id, actor, doctorId, patientId, license, country: 'AR', clinicalData, cuir,
      registrationId: null, issuedAt, expiresAt: '2026-12-20T13:00:00Z',
      vendorName: 'autamedica_renapdis', vendorId: cuir, operation: 'initial',
      signatureMethod: 'electronic_verified', signatureMetadata: {}, order: {},
      assets: { signatureBytes, stampBytes, signatureSha256: digest(signatureBytes), stampSha256: digest(stampBytes) },
    });
    expect(result).toBe('pdf_upload_failed');
    expect(archive.rpc).not.toHaveBeenCalled();
  });

  it('does not request a historical or cross-country file for public verification', async () => {
    const row = {
      id, cuir, status: 'active', country_code: 'AR', signature_method: 'electronic_verified',
      is_controlled_substance: false, pdf_format_version: null, pdf_sha256: null,
      pdf_storage_path: null, pdf_integrity_captured_at: null, pdf_integrity_effective_at: null,
      pdf_byte_length: null, pdf_issued_at: null, pdf_author_license: null, pdf_author_user_id: null,
    };
    const db = storageFixture();
    const client = db as unknown as SupabaseClient;
    expect(await verifyPrescriptionPdf(client, row)).toEqual({ state: 'missing' });
    expect(await verifyPrescriptionPdf(client, { ...row, country_code: 'BR' })).toEqual({ state: 'unavailable' });
    expect(db.storage.from).not.toHaveBeenCalled();
  });

  it('embeds both visuals in a Brazilian internal PDF and rejects a missing stamp', () => {
    const input = {
      model: 'simples' as const, prescriptionId: id, issuedAt, expiresAt: '2026-12-20T13:00:00Z',
      prescriber: { name: 'Fixture', crm: license, cpf: 'synthetic', uf: 'RS', signatureBytes, stampBytes },
      patient: { name: 'Fixture', cpf: 'synthetic' }, medications: [],
      verificationUrl: buildCanonicalVerifyUrl('BR-AUTA-FIXTURE-00000001'),
    };
    const pdf = Buffer.from(generateBrazilPrescriptionPdf(input)).toString('latin1');
    expect(pdf).toContain('CRM/RS');
    expect(pdf).not.toContain('REFEPS');
    expect(pdf.match(/\/I\d+ Do/g)?.length).toBeGreaterThanOrEqual(2);
    expect(() => generateBrazilPrescriptionPdf({
      ...input, prescriber: { ...input.prescriber, stampBytes: undefined },
    })).toThrow('doctor_stamp_asset_unavailable');
  });
});
