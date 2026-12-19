import type { AuthedRequest } from '@/lib/api-auth';
import type { createAstroAdminClient } from '@/lib/supabase';

type DocumentKind = 'prescription' | 'certificate' | 'medical_order';
type Admin = ReturnType<typeof createAstroAdminClient>;

/** Check the actual session before service-role code can create or issue a document. */
export async function canIssueDocument(auth: AuthedRequest, kind: DocumentKind, doctorId?: string) {
  try {
    const { data, error } = await auth.supabase.rpc('can_issue_doctor_document', {
      p_kind: kind,
      ...(doctorId ? { p_doctor_id: doctorId } : {}),
    });
    return !error && data === true;
  } catch {
    return false;
  }
}

// Called only on denial. Failure to fetch an explanation never grants access.
export async function documentDenialMessage(auth: AuthedRequest): Promise<string> {
  try {
    const { data, error } = await auth.supabase.rpc('refeps_issue_blocked', {});
    if (!error && data === true) {
      return 'Tu matrícula no está habilitada en ReFePS. Regularizala y pedí una nueva verificación a administración.';
    }
  } catch {
    // Keep the original denial if the reason is unavailable.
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
