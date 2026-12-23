import type { APIRoute } from 'astro'
import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import { badRequest, internalError, jsonOk } from '@/lib/api-helpers'
import { withAuthRole, DOCTOR_ROLES, isAuthed } from '@/lib/api-auth'
import { createAstroAdminClient } from '@/lib/supabase'


interface NamesRequestBody {
  patientIds?: string[]
}

export const POST: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, DOCTOR_ROLES)
  if (!isAuthed(auth)) return auth

  try {
    const body = (await request.json()) as NamesRequestBody
    const patientIds = Array.from(
      new Set((body.patientIds ?? []).map((value) => value.trim()).filter(Boolean)),
    )

    if (patientIds.length === 0) {
      return jsonOk<Record<string, string>>({})
    }

    if (patientIds.length > 100) {
      return badRequest('too_many_patient_ids')
    }

    const admin = createAstroAdminClient(locals.runtime?.env)
    const { data, error } = await admin
      .from('patients')
      .select(`
        id,
        profile:profiles(
          first_name,
          last_name,
          email
        )
      `)
      .in('id', patientIds)

    if (error) {
      logger.error('[api/doctors/patients/names] query failed', error)
      return internalError()
    }

    type PatientNameRow = {
      id: string
      profile: { first_name: string | null; last_name: string | null; email: string | null } | null
    }
    const nameMap = ((data ?? []) as PatientNameRow[]).reduce<Record<string, string>>((acc, row) => {
      const first = row.profile?.first_name?.trim()
      const last = row.profile?.last_name?.trim()
      const fullName = [first, last].filter(Boolean).join(' ').trim()

      if (fullName) {
        acc[row.id] = fullName
      } else if (row.profile?.email) {
        const email = row.profile.email
        const [user, domain] = email.split('@')
        const masked = !domain || user.length <= 2 
          ? '***@' + (domain || 'unknown') 
          : `${user.slice(0, 2)}***${user.slice(-2)}@${domain}`
        acc[row.id] = masked
      } else {
        acc[row.id] = 'Paciente'
      }
      return acc
    }, {})

    const unresolvedIds = patientIds.filter((id) => !nameMap[id] || nameMap[id] === 'Paciente')
    if (unresolvedIds.length > 0) {
      const { data: doctorRow } = await admin
        .from('doctors')
        .select('id')
        .eq('user_id', auth.user.id)
        .maybeSingle()

      if (doctorRow?.id) {
        const untypedAdmin = admin as unknown as SupabaseClient
        const { data: privateRows } = await untypedAdmin
          .from('patient_private_identities')
          .select('patient_id, full_name')
          .eq('doctor_id', doctorRow.id)
          .in('patient_id', unresolvedIds)
        for (const row of (privateRows ?? []) as Array<{ patient_id?: string | null; full_name?: string | null }>) {
          if (row.patient_id && row.full_name?.trim()) {
            nameMap[row.patient_id] = row.full_name.trim()
          }
        }
      }
    }

    return jsonOk(nameMap)
  } catch (error) {
    logger.error('[api/doctors/patients/names] POST error', error)
    return internalError()
  }
}
