/**
 * Repository: reproductive health specialists (country-scoped & dispatch-approved).
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type {
  Database,
  ReproductiveHealthSpecialtyType,
  SpecialistAvailabilityStatus,
} from '@autamedica/types'

type AdminClient = SupabaseClient<Database>

const SPECIALIST_SELECT = '*, doctor:doctors(id, user_id, care_country, official_first_name, official_last_name)' as const

export interface SpecialistFilters {
  specialty?: ReproductiveHealthSpecialtyType
  availableOnly?: boolean
  certifiedIveIle?: boolean
  allowedDoctorIds?: string[]
}

export const reproductiveHealthRepo = {
  async listApprovedDoctorIds(admin: AdminClient, careCountry: 'AR' | 'BR'): Promise<string[]> {
    const { data, error } = await (admin as unknown as {
      rpc: (fn: string, args: { p_country: string }) => Promise<{ data: string[] | null; error: unknown }>
    }).rpc('admin_approved_market_doctors', { p_country: careCountry })

    if (error || !Array.isArray(data)) {
      return []
    }
    return data
  },

  async listSpecialists(admin: AdminClient, filters?: SpecialistFilters) {
    if (filters?.allowedDoctorIds?.length === 0) {
      return []
    }

    let query = admin
      .from('reproductive_health_specialists')
      .select(SPECIALIST_SELECT)

    if (filters?.allowedDoctorIds) {
      query = query.in('doctor_id', filters.allowedDoctorIds)
    }
    if (filters?.specialty) {
      query = query.eq('specialty', filters.specialty)
    }
    if (filters?.availableOnly) {
      query = query.eq('availability_status', 'available')
    }
    if (filters?.certifiedIveIle) {
      query = query.eq('is_certified_ive_ile', true)
    }

    const { data, error } = await query
      .order('rating', { ascending: false })
      .order('total_consultations', { ascending: false })

    if (error) {
      throw new Error('reproductive_specialists_unavailable')
    }
    return data ?? []
  },

  async findSpecialistById(admin: AdminClient, id: string, allowedDoctorIds?: string[]) {
    if (allowedDoctorIds?.length === 0) {
      return null
    }

    let query = admin
      .from('reproductive_health_specialists')
      .select(SPECIALIST_SELECT)
      .eq('id', id)

    if (allowedDoctorIds) {
      query = query.in('doctor_id', allowedDoctorIds)
    }

    const { data, error } = await query.maybeSingle()

    if (error) {
      throw new Error('reproductive_specialist_unavailable')
    }
    return data
  },

  async listDoctorPublicNames(
    admin: AdminClient,
    userIds: string[],
  ): Promise<Map<string, { first_name: string | null; last_name: string | null; avatar_url: string | null }>> {
    const unique = Array.from(new Set(userIds.filter(Boolean)))
    if (unique.length === 0) return new Map()

    const { data, error } = await admin
      .from('profiles')
      .select('user_id, first_name, last_name, avatar_url')
      .in('user_id', unique)

    if (error || !data) return new Map()
    return new Map(
      data.map((row): [string, { first_name: string | null; last_name: string | null; avatar_url: string | null }] => [
        row.user_id,
        {
          first_name: row.first_name ?? null,
          last_name: row.last_name ?? null,
          avatar_url: row.avatar_url ?? null,
        },
      ]),
    )
  },

  async updateAvailability(
    admin: AdminClient,
    id: string,
    status: SpecialistAvailabilityStatus,
  ) {
    const { data, error } = await admin
      .from('reproductive_health_specialists')
      .update({ availability_status: status } as never)
      .eq('id', id)
      .select('*')
      .single()

    if (error) {
      throw new Error('reproductive_availability_update_failed')
    }
    return data
  },
}
