import type { SupabaseClient } from '@supabase/supabase-js';

export interface ClinicalFailureAuditInput {
  actorUserId: string;
  action: 'doctor_onboarding_failed' | 'prescription_issuance_failed' | 'certificate_issuance_failed';
  resourceType: 'doctor_profile' | 'prescription' | 'medical_certificate';
  resourceId?: string;
  surface: string;
  errorCode: string;
  provider?: 'farmalink' | 'memed' | 'supabase';
}

/** Store a minimal, append-only failure record without clinical payloads or raw exception text. */
export async function recordClinicalFailureAudit(
  admin: SupabaseClient,
  input: ClinicalFailureAuditInput,
): Promise<boolean> {
  try {
    const { error } = await admin.from('audit_logs').insert({
      user_id: input.actorUserId,
      action: input.action,
      resource_type: input.resourceType,
      resource_id: input.resourceId ?? null,
      metadata: {
        surface: input.surface,
        error_code: input.errorCode,
        ...(input.provider ? { provider: input.provider } : {}),
      },
    });
    return !error;
  } catch {
    return false;
  }
}
