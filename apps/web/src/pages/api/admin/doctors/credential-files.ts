import type { APIRoute } from 'astro';
import { isAuthed, withAuthRole } from '@/lib/api-auth';
import { badRequest, conflict, forbidden, internalError, jsonOk, notFound } from '@/lib/api-helpers';
import { credentialPath, EVIDENCE_BUCKET, isTrustedCredentialWrite, UUID_PATTERN } from '@/lib/doctors/credential-files';
import { createAstroAdminClient } from '@/lib/supabase';

export const GET: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, ['admin', 'platform_admin'], locals);
  if (!isAuthed(auth)) return auth;
  const params = new URL(request.url).searchParams;
  const doctorId = params.get('doctorId');
  const fileId = params.get('fileId');
  if (!doctorId || !UUID_PATTERN.test(doctorId) || (fileId !== null && !UUID_PATTERN.test(fileId))) {
    return badRequest('invalid_reference');
  }

  try {
    const admin = createAstroAdminClient(locals.runtime?.env);
    if (fileId) {
      const { data, error } = await admin.from('doctor_credential_files')
        .select('doctor_id, id, extension, kind').eq('doctor_id', doctorId).eq('id', fileId).maybeSingle();
      if (error) return internalError('credential_lookup_failed');
      if (!data) return notFound('credential_not_found');
      const download = await admin.storage.from(EVIDENCE_BUCKET).download(credentialPath(data));
      if (download.error || !download.data) return internalError('credential_download_failed');
      // No reusable signed links, inline rendering or user-supplied names.
      return new Response(download.data, { headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${data.kind}.${data.extension}"`,
        'Cache-Control': 'private, no-store',
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
      } });
    }
    const files = await admin.from('doctor_credential_files')
      .select('id, kind, submitted_at, review_status, reviewed_at, correction_reason').eq('doctor_id', doctorId);
    if (files.error) return internalError('credential_lookup_failed');
    return jsonOk(files.data ?? []);
  } catch {
    return internalError('credential_lookup_failed');
  }
};

// File review is separate from clinical approval. It cannot activate a doctor,
// change a license, certify a signature, or replace CFM/SSS verification.
export const PATCH: APIRoute = async ({ request, locals }) => {
  if (!isTrustedCredentialWrite(request)) return forbidden('cross_origin_request');
  const auth = await withAuthRole(request, ['admin', 'platform_admin'], locals);
  if (!isAuthed(auth)) return auth;
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return badRequest('invalid_review');
  const { doctorId, fileId, status, reason } = body as Record<string, unknown>;
  if (typeof doctorId !== 'string' || !UUID_PATTERN.test(doctorId)
    || typeof fileId !== 'string' || !UUID_PATTERN.test(fileId)
    || (status !== 'accepted' && status !== 'rejected')) return badRequest('invalid_review');
  const correction = status === 'rejected' && typeof reason === 'string' ? reason.trim() : null;
  if (status === 'rejected' && (!correction || correction.length > 500)) return badRequest('correction_reason_required');

  try {
    const admin = createAstroAdminClient(locals.runtime?.env);
    const { data: doctor, error: lookupError } = await admin.from('doctors')
      .select('user_id').eq('id', doctorId).maybeSingle();
    if (lookupError) return internalError('doctor_profile_lookup_failed');
    if (!doctor?.user_id || doctor.user_id === auth.user.id) return forbidden('independent_review_required');

    const { data, error } = await admin.from('doctor_credential_files').update({
      review_status: status,
      reviewed_at: new Date().toISOString(),
      reviewed_by: auth.user.id,
      correction_reason: correction,
    }).eq('doctor_id', doctorId).eq('id', fileId).eq('review_status', 'pending_review')
      .select('id').maybeSingle();
    if (error) return internalError('credential_review_failed');
    if (!data) return conflict('credential_changed');
    return jsonOk({ id: data.id });
  } catch {
    return internalError('credential_review_failed');
  }
};
