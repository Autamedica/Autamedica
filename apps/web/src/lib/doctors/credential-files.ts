import type { Database } from '@autamedica/types';
import { evidenceExtension, isValidCfmEvidenceSignature, MAX_CFM_EVIDENCE_BYTES } from '@/lib/admin/cfm-manual-review';

export const EVIDENCE_BUCKET = 'doctor-credential-evidence';
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type CredentialFile = Database['public']['Tables']['doctor_credential_files']['Row'];

export function credentialPath(file: Pick<CredentialFile, 'doctor_id' | 'id' | 'kind' | 'extension'>): string {
  // All path components originate from the database or a server-generated UUID.
  if (!UUID_PATTERN.test(file.doctor_id) || !UUID_PATTERN.test(file.id)
    || !['identity', 'degree'].includes(file.kind) || !['jpg', 'pdf', 'png'].includes(file.extension)) {
    throw new Error('invalid_credential_reference');
  }
  return `${file.doctor_id}/submissions/${file.kind}/${file.id}.${file.extension}`;
}

export function isTrustedCredentialWrite(request: Request): boolean {
  const origin = request.headers.get('origin');
  return origin ? origin === new URL(request.url).origin
    : /^Bearer\s+\S+$/i.test(request.headers.get('authorization') ?? '');
}

/** Bound the stream even when an intermediary strips or rewrites Content-Length. */
export async function readCredential(request: Request) {
  const kind = new URL(request.url).searchParams.get('kind');
  const mime = request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() ?? '';
  const extension = evidenceExtension(mime);
  const size = Number(request.headers.get('content-length') ?? MAX_CFM_EVIDENCE_BYTES);
  if ((kind !== 'identity' && kind !== 'degree') || !extension
    || !Number.isSafeInteger(size) || size <= 0 || size > MAX_CFM_EVIDENCE_BYTES || !request.body) return null;

  const reader = request.body.getReader();
  const buffer = new Uint8Array(size);
  let offset = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (offset + value.byteLength > size) {
        await reader.cancel();
        return null;
      }
      buffer.set(value, offset);
      offset += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = offset === size ? buffer : buffer.slice(0, offset);
  if (request.headers.has('content-length') && size !== offset) return null;
  if (!isValidCfmEvidenceSignature(mime, bytes)) return null;
  return { kind, extension, mime, bytes };
}
