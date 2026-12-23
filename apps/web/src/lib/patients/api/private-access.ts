import type { Database } from '@autamedica/types'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { PatientContext } from './patient-context'

type Resource = 'intake' | 'clinical_state' | 'screenings' | 'profile' | 'privacy' | 'reproductive' | 'community'
type Purpose = 'self_access' | 'self_update' | 'download' | 'export' | 'review' | 'request' | 'escalation'

/** The server owns actor, subject and reason. Never include form data or filenames. */
export async function auditPatientAccess(
  db: SupabaseClient<Database>,
  context: Pick<PatientContext, 'userId' | 'patientId'>,
  resource: Resource,
  purpose: Purpose,
) {
  const { error } = await db.from('audit_logs').insert({
    user_id: context.userId,
    resource_id: context.patientId,
    resource_type: 'patient_' + resource,
    action: purpose,
    metadata: { source: 'patient_portal' },
  })
  if (error) throw new Error('access_audit_failed')
}
