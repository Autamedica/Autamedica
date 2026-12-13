import type { SupabaseClient } from '@supabase/supabase-js';

export interface CertificateAuthorizationSubject {
  id: string;
  doctor_id: string;
  patient_id: string;
  status: string;
  revoked_at?: string | null;
  expires_at?: string | null;
}

export type CertificateReadAuthorization =
  | { authorized: true; actor: 'patient'; doctorId: null }
  | { authorized: true; actor: 'doctor'; doctorId: string }
  | { authorized: false; reason: string };

/**
 * Checks whether an active, non-ended doctor_patient relationship exists between
 * the given active doctor and patient.
 */
export async function hasActiveDoctorPatientLink(
  admin: SupabaseClient,
  doctorId: string,
  patientId: string,
): Promise<boolean> {
  if (!doctorId || !patientId) return false;

  const { data: doctor, error: doctorError } = await admin
    .from('doctors')
    .select('id, active')
    .eq('id', doctorId)
    .maybeSingle();

  if (doctorError) throw doctorError;
  if (!doctor?.id || doctor.active !== true) return false;

  const { data: link, error: linkError } = await admin
    .from('doctor_patient')
    .select('patient_id')
    .eq('doctor_id', doctorId)
    .eq('patient_id', patientId)
    .eq('status', 'active')
    .is('ended_at', null)
    .limit(1)
    .maybeSingle();

  if (linkError) throw linkError;
  return Boolean((link as { patient_id?: string | null } | null)?.patient_id);
}

/**
 * Filters a list of patient IDs down to those with an active doctor_patient link.
 */
export async function filterDoctorLinkedPatientIds(
  admin: SupabaseClient,
  doctorId: string,
  patientIds: string[],
): Promise<Set<string>> {
  const uniqueIds = Array.from(new Set(patientIds.filter(Boolean)));
  if (!doctorId || uniqueIds.length === 0) return new Set();

  const { data, error } = await admin
    .from('doctor_patient')
    .select('patient_id')
    .eq('doctor_id', doctorId)
    .in('patient_id', uniqueIds)
    .eq('status', 'active')
    .is('ended_at', null);

  if (error) throw error;
  return new Set(
    ((data ?? []) as Array<{ patient_id?: string | null }>)
      .map((row) => row.patient_id)
      .filter((id): id is string => Boolean(id)),
  );
}

/**
 * Central read/download authorization for certificates and private storage objects:
 * - Patient owner may read signed, non-revoked certificates belonging to them.
 * - Active doctor may read signed (or their own draft) certificates ONLY while an active
 *   doctor_patient link exists with that patient.
 * Callers must treat unauthorized reads as opaque (404) without leaking existence.
 */
export async function authorizeCertificateRead(
  admin: SupabaseClient,
  certificate: CertificateAuthorizationSubject,
  authenticatedUserId: string,
): Promise<CertificateReadAuthorization> {
  if (!authenticatedUserId) {
    return { authorized: false, reason: 'unauthenticated' };
  }

  const { data: patient, error: patientError } = await admin
    .from('patients')
    .select('user_id')
    .eq('id', certificate.patient_id)
    .maybeSingle();

  if (patientError) throw patientError;

  const isPatientOwner = Boolean(patient?.user_id && patient.user_id === authenticatedUserId);
  const nowMs = Date.now();
  const isExpired = Boolean(certificate.expires_at && Date.parse(certificate.expires_at) <= nowMs);
  const isRevoked = Boolean(certificate.revoked_at);

  if (isPatientOwner) {
    if (certificate.status !== 'signed' || isRevoked) {
      return { authorized: false, reason: 'certificate_unavailable_for_patient' };
    }
    return { authorized: true, actor: 'patient', doctorId: null };
  }

  const { data: callerDoctor, error: doctorError } = await admin
    .from('doctors')
    .select('id, user_id, active')
    .eq('user_id', authenticatedUserId)
    .maybeSingle();

  if (doctorError) throw doctorError;
  if (
    !callerDoctor?.id ||
    callerDoctor.user_id !== authenticatedUserId ||
    callerDoctor.active !== true
  ) {
    return { authorized: false, reason: 'not_authorized_actor' };
  }

  const linked = await hasActiveDoctorPatientLink(
    admin,
    String(callerDoctor.id),
    certificate.patient_id,
  );
  if (!linked) {
    return { authorized: false, reason: 'doctor_patient_link_inactive' };
  }

  if (isRevoked || isExpired) {
    return { authorized: false, reason: 'certificate_revoked_or_expired' };
  }

  if (certificate.status === 'draft' && String(callerDoctor.id) !== certificate.doctor_id) {
    return { authorized: false, reason: 'draft_owned_by_another_doctor' };
  }

  if (certificate.status !== 'draft' && certificate.status !== 'signed') {
    return { authorized: false, reason: 'certificate_status_not_readable' };
  }

  return { authorized: true, actor: 'doctor', doctorId: String(callerDoctor.id) };
}

export interface CertificateAccessAuditInput {
  actorUserId: string;
  certificateId: string;
  actorRole: 'patient' | 'doctor' | 'unknown';
  mode: 'pdf_stream' | 'signed_url';
  outcome: 'granted' | 'denied';
  reason?: string;
}

/**
 * Records an immutable, zero-PII certificate access event in audit_logs.
 */
export async function recordCertificateAccessAudit(
  admin: SupabaseClient,
  input: CertificateAccessAuditInput,
): Promise<boolean> {
  try {
    const query = admin.from('audit_logs') as unknown as {
      insert?: (payload: Record<string, unknown>) => Promise<{ error: unknown }>;
    };
    if (typeof query?.insert !== 'function') return false;
    const { error } = await query.insert({
      user_id: input.actorUserId,
      action:
        input.outcome === 'granted'
          ? input.mode === 'signed_url'
            ? 'certificate_signed_url_issued'
            : 'certificate_pdf_downloaded'
          : 'certificate_access_denied',
      resource_type: 'medical_certificate',
      resource_id: input.certificateId,
      metadata: {
        actor_role: input.actorRole,
        mode: input.mode,
        outcome: input.outcome,
        ...(input.reason ? { reason: input.reason } : {}),
      },
    });
    return !error;
  } catch {
    return false;
  }
}
