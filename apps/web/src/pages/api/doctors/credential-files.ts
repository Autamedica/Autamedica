import type { APIRoute } from 'astro';
import { isAuthed, withAuthRole } from '@/lib/api-auth';
import { badRequest, conflict, forbidden, internalError, jsonOk } from '@/lib/api-helpers';
import { credentialPath, EVIDENCE_BUCKET, isTrustedCredentialWrite, readCredential } from '@/lib/doctors/credential-files';
import { createAstroAdminClient } from '@/lib/supabase';

// The patient-facing directory is public. An identity document must never use
// its storage, be placed in a public profile column, or appear in an API URL.
export const POST: APIRoute = async ({ request, locals }) => {
  if (!isTrustedCredentialWrite(request)) return forbidden('cross_origin_request');
  const auth = await withAuthRole(request, ['doctor'], locals);
  if (!isAuthed(auth)) return auth;

  try {
    const admin = createAstroAdminClient(locals.runtime?.env);
    const { data: doctor, error: lookupError } = await admin.from('doctors')
      .select('id').eq('user_id', auth.user.id).maybeSingle();
    if (lookupError) return internalError('doctor_profile_lookup_failed');
    // A pending doctor needs this endpoint before activation. Never accept a
    // client-provided doctor ID, reviewer, approval, filename or storage path.
    if (!doctor) return forbidden('doctor_profile_required');
    const file = await readCredential(request);
    if (!file) return badRequest('invalid_credential_file');
    const { data: previous, error: previousError } = await admin.from('doctor_credential_files')
      .select('doctor_id, id, kind, extension, review_status')
      .eq('doctor_id', doctor.id).eq('kind', file.kind).maybeSingle();
    if (previousError) return internalError('credential_lookup_failed');

    const row = {
      id: crypto.randomUUID(),
      doctor_id: doctor.id,
      kind: file.kind,
      extension: file.extension,
      submitted_at: new Date().toISOString(),
      review_status: 'pending_review',
      reviewed_at: null,
      reviewed_by: null,
      correction_reason: null,
    };
    const storage = admin.storage.from(EVIDENCE_BUCKET);
    const path = credentialPath(row);
    const upload = await storage.upload(path, file.bytes, {
      contentType: file.mime, cacheControl: '0', upsert: false,
    });
    if (upload.error) return internalError('credential_upload_failed');

    // New immutable object and review ID on every submission. A reviewer with
    // the old file open cannot accidentally accept its replacement.
    const table = admin.from('doctor_credential_files');
    const write = previous
      ? table.update(row).eq('doctor_id', doctor.id).eq('id', previous.id).eq('review_status', previous.review_status)
      : table.insert(row);
    const { data, error } = await write.select('id').maybeSingle();
    if (error || !data) {
      // A transport failure may hide a committed write. Delete only an object
      // that we know is unreferenced.
      const check = await admin.from('doctor_credential_files').select('id').eq('id', row.id).maybeSingle();
      if (!check.error && !check.data) await storage.remove([path]);
      return error && error.code !== '23505' ? internalError('credential_write_failed') : conflict('credential_changed');
    }
    if (previous) await storage.remove([credentialPath(previous)]);
    return jsonOk({ kind: row.kind, status: row.review_status, submitted_at: row.submitted_at }, 201);
  } catch {
    return internalError('credential_upload_failed');
  }
};
