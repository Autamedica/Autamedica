/**
 * Service: Reproductive Health specialists (country-isolated, dispatch-approved).
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type {
  Database,
  ReproductiveHealthSpecialistWithProfile,
  ReproductiveHealthSpecialtyType,
  SpecialistAvailabilityStatus,
} from '@autamedica/types'
import { reproductiveHealthRepo } from '@/lib/patients/lib/repos/reproductive-health.repo'

type AdminClient = SupabaseClient<Database>

interface SpecialistFilters {
  specialty?: ReproductiveHealthSpecialtyType
  availableOnly?: boolean
  certifiedIveIle?: boolean
  careCountry?: 'AR' | 'BR' | null
}

interface RawSpecialistRow {
  id: string
  doctor_id: string
  specialty: string
  is_certified_ive_ile: boolean
  availability_status: string
  accepts_emergency_consultations: boolean
  rating: number
  total_consultations: number
  years_of_experience: number
  languages: string[]
  bio: string
  created_at: string
  updated_at: string
  doctor: {
    id: string
    user_id: string | null
    care_country: string | null
    official_first_name: string | null
    official_last_name: string | null
  } | null
}

function toSpecialistWithProfile(
  row: RawSpecialistRow,
  profileByUserId: Map<string, { first_name: string | null; last_name: string | null; avatar_url: string | null }>,
): ReproductiveHealthSpecialistWithProfile {
  const doctor = row.doctor
  const profile = doctor?.user_id ? profileByUserId.get(doctor.user_id) : undefined
  return {
    id: row.id,
    doctor_id: row.doctor_id,
    specialty: row.specialty,
    is_certified_ive_ile: row.is_certified_ive_ile,
    availability_status: row.availability_status,
    accepts_emergency_consultations: row.accepts_emergency_consultations,
    rating: row.rating,
    total_consultations: row.total_consultations,
    years_of_experience: row.years_of_experience,
    languages: row.languages,
    bio: row.bio,
    created_at: row.created_at,
    updated_at: row.updated_at,
    first_name: profile?.first_name ?? doctor?.official_first_name ?? '',
    last_name: profile?.last_name ?? doctor?.official_last_name ?? '',
    // Never expose private doctor email or phone in patient directory responses.
    email: '',
    phone: undefined,
    profile_image_url: profile?.avatar_url ?? undefined,
  } as ReproductiveHealthSpecialistWithProfile
}

export const reproductiveHealthService = {
  async listSpecialists(
    admin: AdminClient,
    filters?: SpecialistFilters,
  ): Promise<ReproductiveHealthSpecialistWithProfile[]> {
    // Fail-closed: require a confirmed care country so specialists from another jurisdiction are never listed.
    if (!filters?.careCountry) {
      return []
    }
    const allowedDoctorIds = await reproductiveHealthRepo.listApprovedDoctorIds(admin, filters.careCountry)
    if (allowedDoctorIds.length === 0) {
      return []
    }
    const rows = (await reproductiveHealthRepo.listSpecialists(admin, {
      specialty: filters.specialty,
      availableOnly: filters.availableOnly,
      certifiedIveIle: filters.certifiedIveIle,
      allowedDoctorIds,
    })) as unknown as RawSpecialistRow[]

    const userIds = rows.map((row) => row.doctor?.user_id ?? '').filter(Boolean)
    const profiles = await reproductiveHealthRepo.listDoctorPublicNames(admin, userIds)
    return rows.map((row) => toSpecialistWithProfile(row, profiles))
  },

  async getSpecialistById(
    admin: AdminClient,
    id: string,
    careCountry?: 'AR' | 'BR' | null,
  ): Promise<ReproductiveHealthSpecialistWithProfile | null> {
    if (!careCountry) return null
    const allowedDoctorIds = await reproductiveHealthRepo.listApprovedDoctorIds(admin, careCountry)
    if (allowedDoctorIds.length === 0) return null

    const row = (await reproductiveHealthRepo.findSpecialistById(
      admin,
      id,
      allowedDoctorIds,
    )) as unknown as RawSpecialistRow | null
    if (!row) return null

    const profiles = row.doctor?.user_id
      ? await reproductiveHealthRepo.listDoctorPublicNames(admin, [row.doctor.user_id])
      : new Map<string, { first_name: string | null; last_name: string | null; avatar_url: string | null }>()
    return toSpecialistWithProfile(row, profiles)
  },

  async updateAvailability(
    admin: AdminClient,
    id: string,
    status: SpecialistAvailabilityStatus,
  ) {
    return reproductiveHealthRepo.updateAvailability(admin, id, status)
  },
}
