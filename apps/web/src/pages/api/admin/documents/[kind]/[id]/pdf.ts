import type { APIRoute } from 'astro';
import type { SupabaseClient } from '@supabase/supabase-js';
import { logger } from '@autamedica/shared';
import { ADMIN_ROLES, isAuthed, withAuthRole } from '@/lib/api-auth';
import {
  badRequest,
  conflict,
  forbidden,
  internalError,
  notFound,
} from '@/lib/api-helpers';
import { certificateSha256 } from '@/lib/doctors/services/certificate-electronic-assets';
import { isMedicalCertificatePubliclyVerifiable } from '@/lib/doctors/services/medical-certificate-verification';
import {
  PDF_COLUMNS,
  prescriptionPdfResponse,
} from '@/lib/prescriptions/prescription-integrity';
import { createAstroAdminClient } from '@/lib/supabase';

export const prerender = false;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const VALID_KINDS = new Set(['certificate', 'prescription', 'medical_order', 'archive']);

function isPdfHeader(bytes: Uint8Array): boolean {
  return new TextDecoder().decode(bytes.subarray(0, 5)) === '%PDF-';
}

async function recordAdminPdfAudit(
  db: SupabaseClient,
  input: {
    actorUserId: string;
    actorRole: string;
    kind: string;
    resourceId: string;
    outcome: 'granted' | 'denied';
    reason?: string;
  },
): Promise<void> {
  try {
    await db.from('audit_logs').insert({
      user_id: input.actorUserId,
      action:
        input.outcome === 'granted'
          ? 'admin_document_pdf_previewed'
          : 'admin_document_pdf_denied',
      resource_type: 'clinical_document',
      resource_id: input.resourceId,
      metadata: {
        actor_role: input.actorRole,
        document_kind: input.kind,
        outcome: input.outcome,
        ...(input.reason ? { reason: input.reason } : {}),
      },
    });
  } catch {
    // Non-fatal in mocked environments
  }
}

function pdfStreamResponse(bytes: Uint8Array, filename: string): Response {
  return new Response(Uint8Array.from(bytes).buffer, {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${filename}"`,
      'Cache-Control': 'private, no-store, max-age=0',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export const GET: APIRoute = async ({ request, params, locals }) => {
  const auth = await withAuthRole(request, ADMIN_ROLES, locals);
  if (!isAuthed(auth)) return auth;

  const kind = params.kind?.trim() ?? '';
  const id = params.id?.trim() ?? '';
  if (!VALID_KINDS.has(kind)) return badRequest('invalid_document_kind');
  if (!UUID_RE.test(id)) return badRequest('invalid_document_id');

  const actorRole = typeof auth.user.app_metadata?.role === 'string'
    ? auth.user.app_metadata.role
    : 'admin';

  try {
    const admin = createAstroAdminClient(locals.runtime?.env);
    const db = admin as unknown as SupabaseClient;

    if (kind === 'certificate') {
      const { data: cert, error } = await db
        .from('medical_certificates')
        .select('id,status,signed_pdf_url,signature_verified_at,signature_hash,signature_method,revoked_at,storage_bucket')
        .eq('id', id)
        .maybeSingle();

      if (error) throw error;
      if (!cert) {
        await recordAdminPdfAudit(db, {
          actorUserId: auth.user.id,
          actorRole,
          kind,
          resourceId: id,
          outcome: 'denied',
          reason: 'certificate_not_found',
        });
        return notFound('certificate_not_found');
      }

      if (
        cert.status !== 'signed' ||
        !isMedicalCertificatePubliclyVerifiable(cert)
      ) {
        await recordAdminPdfAudit(db, {
          actorUserId: auth.user.id,
          actorRole,
          kind,
          resourceId: id,
          outcome: 'denied',
          reason: 'certificate_pdf_not_verified',
        });
        return conflict('certificate_pdf_not_verified');
      }

      const bucket = cert.storage_bucket ?? 'medical-documents';
      if (bucket !== 'medical-documents') {
        await recordAdminPdfAudit(db, {
          actorUserId: auth.user.id,
          actorRole,
          kind,
          resourceId: id,
          outcome: 'denied',
          reason: 'certificate_storage_bucket_invalid',
        });
        return forbidden('certificate_storage_bucket_invalid');
      }

      const hash = String(cert.signature_hash ?? '');
      const expectedPath =
        cert.signature_method === 'electronic_verified'
          ? `certificates/electronic/${id}/${hash}.pdf`
          : `certificates/signed/${id}.pdf`;

      if (!hash || cert.signed_pdf_url !== expectedPath) {
        await recordAdminPdfAudit(db, {
          actorUserId: auth.user.id,
          actorRole,
          kind,
          resourceId: id,
          outcome: 'denied',
          reason: 'certificate_pdf_path_invalid',
        });
        return forbidden('certificate_pdf_path_invalid');
      }

      const { data: blob, error: downloadError } = await admin.storage
        .from('medical-documents')
        .download(expectedPath);
      if (downloadError || !blob) {
        await recordAdminPdfAudit(db, {
          actorUserId: auth.user.id,
          actorRole,
          kind,
          resourceId: id,
          outcome: 'denied',
          reason: 'signed_pdf_missing',
        });
        return notFound('signed_pdf_missing');
      }

      const bytes = new Uint8Array(await blob.arrayBuffer());
      if (!isPdfHeader(bytes) || (await certificateSha256(bytes)) !== hash) {
        await recordAdminPdfAudit(db, {
          actorUserId: auth.user.id,
          actorRole,
          kind,
          resourceId: id,
          outcome: 'denied',
          reason: 'signed_document_integrity_mismatch',
        });
        return forbidden('signed_document_integrity_mismatch');
      }

      await recordAdminPdfAudit(db, {
        actorUserId: auth.user.id,
        actorRole,
        kind,
        resourceId: id,
        outcome: 'granted',
      });
      return pdfStreamResponse(bytes, `autamedica-admin-certificate-${id}.pdf`);
    }

    if (kind === 'prescription') {
      const { data: rx, error } = await db
        .from('prescriptions')
        .select(PDF_COLUMNS)
        .eq('id', id)
        .maybeSingle();

      if (error) throw error;
      if (!rx) {
        await recordAdminPdfAudit(db, {
          actorUserId: auth.user.id,
          actorRole,
          kind,
          resourceId: id,
          outcome: 'denied',
          reason: 'prescription_not_found',
        });
        return notFound('prescription_not_found');
      }

      const response = await prescriptionPdfResponse(db, rx as never, request, true);
      await recordAdminPdfAudit(db, {
        actorUserId: auth.user.id,
        actorRole,
        kind,
        resourceId: id,
        outcome: response.status === 200 ? 'granted' : 'denied',
        reason: response.status === 200 ? undefined : `prescription_pdf_http_${response.status}`,
      });
      return response;
    }

    if (kind === 'medical_order') {
      const { data: order, error } = await db
        .from('medical_orders')
        .select('id,status,pdf_storage_path,pdf_sha256')
        .eq('id', id)
        .maybeSingle();

      if (error) throw error;
      if (!order) {
        await recordAdminPdfAudit(db, {
          actorUserId: auth.user.id,
          actorRole,
          kind,
          resourceId: id,
          outcome: 'denied',
          reason: 'medical_order_not_found',
        });
        return notFound('medical_order_not_found');
      }

      if (order.status !== 'signed') {
        await recordAdminPdfAudit(db, {
          actorUserId: auth.user.id,
          actorRole,
          kind,
          resourceId: id,
          outcome: 'denied',
          reason: 'medical_order_not_signed',
        });
        return conflict('medical_order_not_signed');
      }

      const objectPath =
        typeof order.pdf_storage_path === 'string' && order.pdf_storage_path.trim()
          ? order.pdf_storage_path.trim()
          : `medical-orders/${order.id}.pdf`;

      const { data: blob, error: downloadError } = await admin.storage
        .from('medical-documents')
        .download(objectPath);
      if (downloadError || !blob) {
        await recordAdminPdfAudit(db, {
          actorUserId: auth.user.id,
          actorRole,
          kind,
          resourceId: id,
          outcome: 'denied',
          reason: 'medical_order_pdf_missing',
        });
        return notFound('medical_order_pdf_missing');
      }

      const bytes = new Uint8Array(await blob.arrayBuffer());
      if (
        !isPdfHeader(bytes) ||
        (order.pdf_sha256 && (await certificateSha256(bytes)) !== order.pdf_sha256)
      ) {
        await recordAdminPdfAudit(db, {
          actorUserId: auth.user.id,
          actorRole,
          kind,
          resourceId: id,
          outcome: 'denied',
          reason: 'medical_order_integrity_mismatch',
        });
        return forbidden('medical_order_integrity_mismatch');
      }

      await recordAdminPdfAudit(db, {
        actorUserId: auth.user.id,
        actorRole,
        kind,
        resourceId: id,
        outcome: 'granted',
      });
      return pdfStreamResponse(bytes, `autamedica-admin-order-${id}.pdf`);
    }

    const { data: archive, error } = await db
      .from('medical_document_archives')
      .select('id,reference,status,pdf_sha256')
      .eq('id', id)
      .maybeSingle();

    if (error) throw error;
    if (!archive) {
      await recordAdminPdfAudit(db, {
        actorUserId: auth.user.id,
        actorRole,
        kind,
        resourceId: id,
        outcome: 'denied',
        reason: 'archive_not_found',
      });
      return notFound('archive_not_found');
    }

    if (archive.status !== 'registered') {
      await recordAdminPdfAudit(db, {
        actorUserId: auth.user.id,
        actorRole,
        kind,
        resourceId: id,
        outcome: 'denied',
        reason: 'archive_not_registered',
      });
      return conflict('archive_not_registered');
    }

    const archivePath = `document-archives/${archive.reference}/${archive.pdf_sha256}.pdf`;
    const { data: blob, error: downloadError } = await admin.storage
      .from('medical-documents')
      .download(archivePath);
    if (downloadError || !blob) {
      await recordAdminPdfAudit(db, {
        actorUserId: auth.user.id,
        actorRole,
        kind,
        resourceId: id,
        outcome: 'denied',
        reason: 'archive_pdf_missing',
      });
      return notFound('archive_pdf_missing');
    }

    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (!isPdfHeader(bytes) || (await certificateSha256(bytes)) !== archive.pdf_sha256) {
      await recordAdminPdfAudit(db, {
        actorUserId: auth.user.id,
        actorRole,
        kind,
        resourceId: id,
        outcome: 'denied',
        reason: 'archive_integrity_mismatch',
      });
      return forbidden('archive_integrity_mismatch');
    }

    await recordAdminPdfAudit(db, {
      actorUserId: auth.user.id,
      actorRole,
      kind,
      resourceId: id,
      outcome: 'granted',
    });
    return pdfStreamResponse(bytes, `autamedica-admin-archive-${archive.reference}.pdf`);
  } catch (error) {
    const details = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    logger.error('[api/admin/documents/pdf] preview failed', { kind, id, details });
    return internalError('admin_document_pdf_failed', details);
  }
};
