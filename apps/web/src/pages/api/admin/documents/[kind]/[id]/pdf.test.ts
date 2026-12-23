import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { APIRoute } from 'astro';
import { certificateSha256 } from '@/lib/doctors/services/certificate-electronic-assets';

const ADMIN_USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const DOC_UUID = '11111111-1111-4111-8111-111111111111';
const PDF_BYTES = new TextEncoder().encode('%PDF-1.4\n%autamedica-test\n');
const TAMPERED_BYTES = new TextEncoder().encode('%PDF-1.4\n%tampered-payload\n');

const mocks = vi.hoisted(() => ({
  authorized: true,
  certRow: null as Record<string, unknown> | null,
  rxRow: null as Record<string, unknown> | null,
  orderRow: null as Record<string, unknown> | null,
  archiveRow: null as Record<string, unknown> | null,
  storageBytes: new Map<string, Uint8Array>(),
  auditInserts: [] as Array<Record<string, unknown>>,
}));

vi.mock('@autamedica/shared', async (importOriginal) => {
  const original = await importOriginal<typeof import('@autamedica/shared')>();
  return {
    ...original,
    logger: {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      debug: vi.fn(),
    },
  };
});

vi.mock('@/lib/api-auth', () => ({
  ADMIN_ROLES: ['admin', 'platform_admin'],
  withAuthRole: vi.fn(async () => {
    if (!mocks.authorized) {
      return new Response(JSON.stringify({ success: false, error: { code: 'FORBIDDEN' } }), {
        status: 403,
      });
    }
    return {
      user: {
        id: ADMIN_USER_ID,
        app_metadata: { role: 'platform_admin' },
      },
      supabase: {},
    };
  }),
  isAuthed: (val: unknown) => !(val instanceof Response),
}));

vi.mock('@/lib/prescriptions/prescription-integrity', () => ({
  PDF_COLUMNS: 'id,status',
  prescriptionPdfResponse: vi.fn(async () =>
    new Response(Uint8Array.from(PDF_BYTES).buffer, {
      status: 200,
      headers: { 'Content-Type': 'application/pdf' },
    }),
  ),
}));

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: () => ({
    from(table: string) {
      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: () => chain,
        maybeSingle: async () => {
          if (table === 'medical_certificates') return { data: mocks.certRow, error: null };
          if (table === 'prescriptions') return { data: mocks.rxRow, error: null };
          if (table === 'medical_orders') return { data: mocks.orderRow, error: null };
          if (table === 'medical_document_archives') return { data: mocks.archiveRow, error: null };
          return { data: null, error: null };
        },
        insert: async (payload: Record<string, unknown>) => {
          mocks.auditInserts.push(payload);
          return { data: null, error: null };
        },
      };
      return chain;
    },
    storage: {
      from: (_bucket: string) => ({
        download: async (path: string) => {
          const bytes = mocks.storageBytes.get(path);
          if (!bytes) {
            return { data: null, error: { message: 'Object not found' } };
          }
          return {
            data: new Blob([Uint8Array.from(bytes).buffer], { type: 'application/pdf' }),
            error: null,
          };
        },
      }),
    },
  }),
}));

import { GET } from './pdf';

function makeContext(kind: string, id: string) {
  return {
    request: new Request(`https://admin.autamedica.com/api/admin/documents/${kind}/${id}/pdf`),
    params: { kind, id },
    locals: { runtime: { env: {} } },
  } as unknown as Parameters<APIRoute>[0];
}

beforeEach(() => {
  mocks.authorized = true;
  mocks.certRow = null;
  mocks.rxRow = null;
  mocks.orderRow = null;
  mocks.archiveRow = null;
  mocks.storageBytes = new Map();
  mocks.auditInserts = [];
});

describe('GET /api/admin/documents/[kind]/[id]/pdf', () => {
  it('blocks non-admin callers before inspecting storage or DB', async () => {
    mocks.authorized = false;
    const response = await GET(makeContext('certificate', DOC_UUID));
    expect(response.status).toBe(403);
    expect(mocks.auditInserts).toHaveLength(0);
  });

  it('rejects unsupported kinds and malformed UUIDs with 400', async () => {
    expect((await GET(makeContext('unknown', DOC_UUID))).status).toBe(400);
    expect((await GET(makeContext('certificate', 'not-a-uuid'))).status).toBe(400);
  });

  it('refuses to fabricate or stream a draft certificate PDF and logs a denied audit event', async () => {
    mocks.certRow = {
      id: DOC_UUID,
      status: 'draft',
      signed_pdf_url: null,
      signature_verified_at: null,
      signature_hash: null,
      signature_method: null,
      revoked_at: null,
      storage_bucket: 'medical-documents',
    };

    const response = await GET(makeContext('certificate', DOC_UUID));
    expect(response.status).toBe(409);
    expect(mocks.auditInserts).toHaveLength(1);
    expect(mocks.auditInserts[0]).toMatchObject({
      user_id: ADMIN_USER_ID,
      action: 'admin_document_pdf_denied',
      resource_id: DOC_UUID,
      metadata: expect.objectContaining({
        document_kind: 'certificate',
        outcome: 'denied',
        reason: 'certificate_pdf_not_verified',
      }),
    });
  });

  it('streams a verified certificate PDF after SHA-256 verification and writes a granted audit event', async () => {
    const validHash = await certificateSha256(PDF_BYTES);
    const objectPath = `certificates/electronic/${DOC_UUID}/${validHash}.pdf`;
    mocks.certRow = {
      id: DOC_UUID,
      status: 'signed',
      signed_pdf_url: objectPath,
      signature_verified_at: '2026-12-23T11:30:00.000Z',
      signature_hash: validHash,
      signature_method: 'electronic_verified',
      revoked_at: null,
      storage_bucket: 'medical-documents',
    };
    mocks.storageBytes.set(objectPath, PDF_BYTES);

    const response = await GET(makeContext('certificate', DOC_UUID));
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('application/pdf');
    expect(response.headers.get('Cache-Control')).toBe('private, no-store, max-age=0');
    const bodyText = await response.text();
    expect(bodyText.startsWith('%PDF-')).toBe(true);

    expect(mocks.auditInserts).toHaveLength(1);
    expect(mocks.auditInserts[0]).toMatchObject({
      user_id: ADMIN_USER_ID,
      action: 'admin_document_pdf_previewed',
      resource_id: DOC_UUID,
      metadata: expect.objectContaining({
        document_kind: 'certificate',
        outcome: 'granted',
      }),
    });
  });

  it('blocks streaming when storage PDF bytes fail SHA-256 integrity verification', async () => {
    const expectedHash = await certificateSha256(PDF_BYTES);
    const objectPath = `certificates/electronic/${DOC_UUID}/${expectedHash}.pdf`;
    mocks.certRow = {
      id: DOC_UUID,
      status: 'signed',
      signed_pdf_url: objectPath,
      signature_verified_at: '2026-12-23T11:30:00.000Z',
      signature_hash: expectedHash,
      signature_method: 'electronic_verified',
      revoked_at: null,
      storage_bucket: 'medical-documents',
    };
    mocks.storageBytes.set(objectPath, TAMPERED_BYTES);

    const response = await GET(makeContext('certificate', DOC_UUID));
    expect(response.status).toBe(403);
    expect(mocks.auditInserts).toHaveLength(1);
    expect(mocks.auditInserts[0]).toMatchObject({
      action: 'admin_document_pdf_denied',
      metadata: expect.objectContaining({
        reason: 'signed_document_integrity_mismatch',
      }),
    });
  });

  it('streams a registered archived document PDF with hash verification', async () => {
    const archiveHash = await certificateSha256(PDF_BYTES);
    mocks.archiveRow = {
      id: DOC_UUID,
      reference: 'ARC-REF-1',
      status: 'registered',
      pdf_sha256: archiveHash,
    };
    mocks.storageBytes.set(`document-archives/ARC-REF-1/${archiveHash}.pdf`, PDF_BYTES);

    const response = await GET(makeContext('archive', DOC_UUID));
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('application/pdf');
    expect(mocks.auditInserts[0]).toMatchObject({
      action: 'admin_document_pdf_previewed',
      metadata: expect.objectContaining({
        document_kind: 'archive',
        outcome: 'granted',
      }),
    });
  });
});
