import type { APIRoute } from 'astro';
import { badRequest, forbidden, internalError, notFound, unauthorized, jsonOk } from '@/lib/api-helpers';
import { isAuthed, withAuth } from '@/lib/api-auth';
import { createAstroAdminClient } from '@/lib/supabase';
import { loadMedicalCertificateForDoctor } from '@/lib/doctors/services/medical-certificate-pdf-context.service';
import { generateMedicalCertificatePdf } from '@/lib/doctors/services/pdf-medical-certificate.service';
import { isMedicalCertificatePubliclyVerifiable } from '@/lib/doctors/services/medical-certificate-verification';
import { certificateSha256 } from '@/lib/doctors/services/certificate-electronic-assets';
import { authorizeCertificateRead, recordCertificateAccessAudit } from '@/lib/doctors/services/certificate-access.service';
import { logger } from '@autamedica/shared';

/** Private download for the issuing doctor or the patient; never a public PDF. */
export const GET: APIRoute = async ({ request, params, locals }) => {
  const id = params.id;
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return badRequest('invalid_certificate_id');
  const auth = await withAuth(request, locals);
  let authenticatedUserId = isAuthed(auth) ? auth.user.id : null;

  // Native clients send their Supabase session as a bearer token; SSR cookie
  // authentication remains the first choice for browser requests.
  if (!authenticatedUserId) {
    const bearerToken = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1];
    if (bearerToken) {
      try {
        const authAdmin = createAstroAdminClient(locals.runtime?.env);
        const { data: userData, error: userError } = await authAdmin.auth.getUser(bearerToken);
        if (!userError && userData.user) authenticatedUserId = userData.user.id;
      } catch {
        authenticatedUserId = null;
      }
    }
  }
  if (!authenticatedUserId) return auth instanceof Response ? auth : unauthorized();

  const wantsSignedUrl = new URL(request.url).searchParams.get('downloadUrl') === 'true';
  const mode = wantsSignedUrl ? 'signed_url' : 'pdf_stream';

  try {
    const admin = createAstroAdminClient(locals.runtime?.env);
    const { data: cert, error } = await admin.from('medical_certificates').select('*').eq('id', id).maybeSingle();
    if (error) throw error;
    if (!cert) return notFound();
    const authz = await authorizeCertificateRead(admin as never, cert, authenticatedUserId);
    if (!authz.authorized) {
      const deniedActorRole =
        authz.reason === 'certificate_unavailable_for_patient'
          ? 'patient'
          : authz.reason === 'doctor_patient_link_inactive' || authz.reason === 'draft_owned_by_another_doctor'
            ? 'doctor'
            : 'unknown';
      await recordCertificateAccessAudit(admin as never, {
        actorUserId: authenticatedUserId,
        certificateId: id,
        actorRole: deniedActorRole,
        mode,
        outcome: 'denied',
        reason: authz.reason ?? 'not_authorized_actor',
      });
      return notFound();
    }
    const grantedActorRole = authz.actor ?? 'unknown';
    let pdf: Uint8Array;
    if (cert.status === 'draft') {
      if (authz.actor !== 'doctor') return notFound();
      const record = await loadMedicalCertificateForDoctor(admin, id, authenticatedUserId);
      if (!record) return notFound();
      pdf = generateMedicalCertificatePdf(record.pdfInput, 'draft');
    } else if (cert.status === 'signed') {
      if (!isMedicalCertificatePubliclyVerifiable(cert as unknown as Parameters<typeof isMedicalCertificatePubliclyVerifiable>[0])) {
        return forbidden('certificate_signature_unverified');
      }
      const evidence = cert as typeof cert & {
        signature_hash?: string | null;
        signature_method?: string | null;
        storage_bucket?: string | null;
      };
      const storageBucket = evidence.storage_bucket ?? 'medical-documents';
      if (storageBucket !== 'medical-documents') return forbidden('certificate_storage_bucket_invalid');
      const hash = evidence.signature_hash;
      const path = evidence.signature_method === 'electronic_verified'
        ? `certificates/electronic/${id}/${hash}.pdf` : `certificates/signed/${id}.pdf`;
      if (!hash || cert.signed_pdf_url !== path) return forbidden('certificate_pdf_path_invalid');
      const { data, error: downloadError } = await admin.storage.from('medical-documents').download(path);
      if (downloadError || !data) return notFound('signed_pdf_missing');
      pdf = new Uint8Array(await data.arrayBuffer());
      if (await certificateSha256(pdf) !== hash) return forbidden('signed_document_integrity_mismatch');
      if (wantsSignedUrl) {
        const { data: signed, error: signedError } = await admin.storage.from('medical-documents').createSignedUrl(path, 120);
        if (signedError || !signed) throw signedError;
        await recordCertificateAccessAudit(admin as never, {
          actorUserId: authenticatedUserId,
          certificateId: id,
          actorRole: grantedActorRole,
          mode: 'signed_url',
          outcome: 'granted',
        });
        const response = jsonOk({ url: signed.signedUrl });
        response.headers.set('Cache-Control', 'private, no-store, max-age=0');
        response.headers.set('X-Content-Type-Options', 'nosniff');
        return response;
      }
    } else return forbidden('certificate_not_available');
    await recordCertificateAccessAudit(admin as never, {
      actorUserId: authenticatedUserId,
      certificateId: id,
      actorRole: grantedActorRole,
      mode: 'pdf_stream',
      outcome: 'granted',
    });
    return new Response(Uint8Array.from(pdf).buffer, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="autamedica-${id}-${cert.status}.pdf"`,
        'Cache-Control': 'private, no-store, max-age=0',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    logger.error('[certificates/pdf] download failed', { certificateId: id });
    return internalError('certificate_pdf_failed');
  }
};
