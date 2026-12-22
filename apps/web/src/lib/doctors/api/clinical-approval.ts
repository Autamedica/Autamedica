import type { SupabaseClient } from '@supabase/supabase-js';
import type { AuthedRequest } from '@/lib/api-auth';
import type { createAstroAdminClient } from '@/lib/supabase';

type DocumentKind = 'prescription' | 'certificate' | 'medical_order';
type Admin = ReturnType<typeof createAstroAdminClient>;

export const OFFICIAL_LICENSE_REQUIRED = 'No se pudo confirmar una verificación oficial vigente de tu matrícula y jurisdicción. Pedí a administración que la verifique en ReFePS.';

function allowsArgentineIssuance(status: unknown): boolean {
  return status === 'verified' || status === 'legacy_transition';
}

/** Existing AR issuer entry point. This verdict permits issuance, not an official verification badge. */
export async function hasOfficialLicenseEvidence(admin: SupabaseClient, doctorId: string): Promise<boolean> {
  try {
    const { data, error } = await admin.rpc('license_evidence_status', { p_doctor_id: doctorId });
    return !error && allowsArgentineIssuance(data);
  } catch {
    return false;
  }
}

/** Check the actual session before service-role code can create or issue a document. */
export async function canIssueDocument(auth: AuthedRequest, kind: DocumentKind, doctorId?: string) {
  try {
    const { data, error } = await auth.supabase.rpc('can_issue_doctor_document', {
      p_kind: kind,
      ...(doctorId ? { p_doctor_id: doctorId } : {}),
    });
    if (error || data !== true) return false;
    if (kind === 'medical_order') return true;
    // An older database can still answer true based on the internal status.
    // Require an explicit verdict from the evidence-aware migration as well.
    const evidence = await auth.supabase.rpc('license_evidence_status',
      doctorId ? { p_doctor_id: doctorId } : {});
    return !evidence.error && (allowsArgentineIssuance(evidence.data) || evidence.data === 'br');
  } catch {
    return false;
  }
}

// Called only on denial. Failure to fetch an explanation never grants access.
export async function documentDenialMessage(auth: AuthedRequest, kind?: DocumentKind): Promise<string> {
  try {
    const { data, error } = await auth.supabase.rpc('refeps_issue_blocked', {});
    if (!error && data === true) {
      return 'Tu matrícula no está habilitada en ReFePS. Regularizala y pedí una nueva verificación a administración.';
    }
    if (kind === 'certificate' || kind === 'prescription') {
      const evidence = await auth.supabase.rpc('license_evidence_status', {});
      if (!evidence.error && (allowsArgentineIssuance(evidence.data) || evidence.data === 'br')) {
        return 'doctor_credentials_required';
      }
      return OFFICIAL_LICENSE_REQUIRED;
    }
  } catch {
    if (kind === 'certificate' || kind === 'prescription') return OFFICIAL_LICENSE_REQUIRED;
  }
  return 'doctor_credentials_required';
}

export async function canScheduleAppointment(admin: Admin, doctorId: string) {
  try {
    const { data, error } = await admin.rpc('admin_is_dispatch_doctor_approved', { p_doctor_id: doctorId });
    if (error || data !== true) return false;
    const slots = await admin.from('doctor_availability')
      .select('day_of_week, start_time, end_time, slot_duration')
      .eq('doctor_id', doctorId).eq('is_active', true);
    if (slots.error || !slots.data?.length) return false;
    // The automatic seven-day template is not a schedule saved by the doctor.
    if (slots.data.length >= 7 && slots.data.every((slot) =>
      slot.start_time.startsWith('00:00') && slot.end_time.startsWith('23:59'))) return false;
    return slots.data.some((slot) => slot.day_of_week >= 0 && slot.day_of_week <= 6
      && slot.start_time < slot.end_time && slot.slot_duration > 0);
  } catch {
    return false;
  }
}
