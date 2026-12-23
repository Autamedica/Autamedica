import type { Database } from '@autamedica/types'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Locale } from '@/i18n'
import type { PatientContext } from '../api/patient-context'
import { auditPatientAccess } from '../api/private-access'
import {
  hasPermission, permissionText, privacyScopes, PRIVACY_VERSION,
  type AccessSession, type ConsentReceipt, type DataRequest, type PrivacyScope, type PrivacySnapshot, type RequestKind,
} from '../data/portal-privacy'

type Db = SupabaseClient<Database>
const requestColumns = 'id, kind, status, created_at, updated_at, due_at' as const

type PatientDataRequestRow = {
  id: string
  patient_id: string
  kind: RequestKind
  status: DataRequest['status']
  created_at: string
  updated_at: string
  due_at: string | null
}

/** New request table and RPC are local to this feature until types are regenerated. */
type PortalDatabase = Database & {
  public: Database['public'] & {
    Tables: Database['public']['Tables'] & {
      patient_data_requests: {
        Row: PatientDataRequestRow
        Insert: { patient_id: string; kind: RequestKind; status?: DataRequest['status'] }
        Update: { status?: DataRequest['status']; due_at?: string | null }
        Relationships: []
      }
    }
    Functions: Database['public']['Functions'] & {
      patient_access_activity: {
        Args: { p_user_id: string }
        Returns: AccessSession[]
      }
      set_patient_portal_consent: {
        Args: {
          p_user_id: string; p_scope: PrivacyScope; p_granted: boolean
          p_locale: Locale; p_version: string; p_text: string
        }
        Returns: undefined
      }
    }
  }
}

type PortalDb = SupabaseClient<PortalDatabase>

function portal(db: Db): PortalDb {
  return db as unknown as PortalDb
}

async function listReceipts(db: Db, patientId: string, scope?: PrivacyScope): Promise<ConsentReceipt[]> {
  const { data, error } = await db.from('informed_consents')
    .select('consent_type, template_version, accepted_sections, signed_at, revoked_at, expires_at')
    .eq('patient_id', patientId)
    .in('consent_type', (scope ? [scope] : privacyScopes).map(key => 'portal_' + key))
    .order('signed_at', { ascending: false })
  if (error) throw new Error('consents_unavailable')
  return (data ?? []).flatMap(row => {
    const key = privacyScopes.find(option => 'portal_' + option === row.consent_type)
    const locale = Array.isArray(row.accepted_sections) ? row.accepted_sections[0] : null
    if (!key || (locale !== 'pt' && locale !== 'es')) return []
    return [{
      scope: key, version: row.template_version, locale,
      signedAt: row.signed_at, revokedAt: row.revoked_at, expiresAt: row.expires_at,
    }]
  })
}

export async function patientPermitted(db: Db, patientId: string, scope: PrivacyScope) {
  return hasPermission(await listReceipts(db, patientId, scope), scope)
}

export async function privacySnapshot(db: Db, context: PatientContext): Promise<PrivacySnapshot> {
  const [receipts, result] = await Promise.all([
    listReceipts(db, context.patientId),
    portal(db).from('patient_data_requests').select(requestColumns)
      .eq('patient_id', context.patientId).order('created_at', { ascending: false }).limit(50),
  ])
  if (result.error) throw new Error('requests_unavailable')
  return { receipts, requests: result.data ?? [] }
}

export async function changeConsent(
  db: Db, context: PatientContext, scope: PrivacyScope, granted: boolean, locale: Locale,
) {
  const { error } = await portal(db).rpc('set_patient_portal_consent', {
    p_user_id: context.userId, p_scope: scope, p_granted: granted,
    p_locale: locale, p_version: PRIVACY_VERSION, p_text: permissionText[locale][scope],
  })
  if (error) throw new Error('consent_not_saved')
  return listReceipts(db, context.patientId)
}

export async function requestDataAction(db: Db, context: PatientContext, kind: RequestKind) {
  const { patientId, userId } = context
  await auditPatientAccess(db, context, 'privacy', kind === 'export' ? 'export' : 'request')

  // Self-service copy of these five modules. Never include tokens, private notes
  // about other users, signed URLs, admin flags or other members' contributions.
  const copy = kind === 'export' ? await exportPatientModules(db, patientId, userId) : null
  const { data, error } = await portal(db).from('patient_data_requests')
    .insert({ patient_id: patientId, kind, status: copy ? 'completed' : 'received' })
    .select(requestColumns).single()
  if (error || !data) throw new Error('request_not_saved')
  return { request: data, copy }
}

async function exportPatientModules(db: Db, patientId: string, userId: string) {
  const [profile, patient, screenings, intake, reproductive, posts, comments, receipts] = await Promise.all([
    db.from('profiles').select('first_name,last_name,email,phone,nationality_country_code,residence_country_code')
      .eq('user_id', userId).single(),
    db.from('patients').select('birth_date,gender,care_country,timezone').eq('id', patientId).eq('user_id', userId).single(),
    db.from('patient_screenings').select('screening_id,status,scheduled_date,completed_date,next_due_date,notes,result_summary')
      .eq('patient_id', patientId),
    db.from('psychiatry_intakes').select('status,updated_at,psychiatry_intake_sections(section,data)')
      .eq('patient_id', patientId),
    db.from('reproductive_health_appointments').select('scheduled_at,status,consultation_type')
      .eq('patient_id', patientId),
    db.from('community_posts').select('title,content,created_at,is_anonymous').eq('author_id', patientId).is('deleted_at', null),
    db.from('community_post_comments').select('content,created_at,is_anonymous').eq('author_id', patientId).is('deleted_at', null),
    listReceipts(db, patientId),
  ])
  if ([profile, patient, screenings, intake, reproductive, posts, comments].some(result => result.error)) {
    throw new Error('export_unavailable')
  }
  return {
    exportedAt: new Date().toISOString(), profile: profile.data, patient: patient.data,
    screenings: screenings.data, intake: intake.data, reproductive: reproductive.data,
    posts: posts.data, comments: comments.data, receipts,
  }
}

export async function patientAccessActivity(db: Db, context: PatientContext): Promise<AccessSession[]> {
  const { data, error } = await portal(db).rpc('patient_access_activity', { p_user_id: context.userId })
  if (error) throw new Error('sessions_unavailable')
  return data ?? []
}
