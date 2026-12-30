/**
 * Adapter: doctors table access for patient-facing queries.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@autamedica/types'
import { approvedDoctorIds } from '@/lib/patients/care-country'
import { logger } from '@autamedica/shared'
import {
  type VademecumBoostRpcClient,
  computeEffectiveVisibilityScore,
  fetchDoctorsVademecumBoostMap,
} from '@/lib/doctors/lib/vademecum-boost'
import type { IDoctorsRepository } from '@/lib/patients/ports/doctors.port'
import type { DoctorLicensePill } from '@/components/patients/appointments/appointment-modal.types'

import {
  CURRENCY_BY_COUNTRY,
  DEFAULT_TIMEZONE_BY_COUNTRY,
  isValidIanaTimeZone,
} from '@/i18n/patient-localization'
import { classifyAccountQa } from '@/lib/admin/country-qa-governance'
import { fetchDoctorsAgendaPresenceMap } from '@/lib/doctors/services/doctor-agenda-presence.service'

type Db = SupabaseClient<Database>

export interface DoctorSummary {
  id: string
  specialty: string | null
  consultation_fee: number | null
  care_country: 'AR' | 'BR'
  currency: 'ARS' | 'BRL'
  timezone: string
  first_name: string | null
  last_name: string | null
  has_availability: boolean
  active_plan: string | null
  label: string
  license_number: string | null
  avatar_url: string | null
  overall_score: number
  base_overall_score?: number
  rank_position: number | null
  vademecum_validations_count: number
  vademecum_visibility_boost: number
  is_vademecum_validator: boolean
  has_prescription_digital: boolean
  license_pills: DoctorLicensePill[]
  last_seen_at?: string | null
  has_recent_presence?: boolean
  agenda_paused?: boolean
}

interface DoctorRow {
  id: string
  specialty: string | null
  consultation_fee: number | null
  care_country?: string | null
  timezone?: string | null
  license_number: string | null
  license_type: string | null
  enrollment_jurisdiction: string | null
  uf_brazil: string | null
  signature_image_url: string | null
  stamp_image_url: string | null
  profile: {
    first_name: string | null
    last_name: string | null
    avatar_url: string | null
    email?: string | null
    is_qa?: boolean | null
    qa_marked_at?: string | null
  } | null
  refeps_id?: string | null
  doctor_ranking_metrics: {
    overall_score: number | null
    rank_position: number | null
  } | {
    overall_score: number | null
    rank_position: number | null
  }[] | null
  doctor_licenses?: Array<{
    license_number: string
    license_type: string
    province?: string | null
    uf_brazil?: string | null
    status?: string | null
  }> | null
}

export function buildDoctorLicensePills(row: Pick<DoctorRow,
  'license_number' | 'license_type' | 'uf_brazil' | 'enrollment_jurisdiction' | 'doctor_licenses'
>, country: 'AR' | 'BR'): DoctorLicensePill[] {
  const pills: DoctorLicensePill[] = []
  const seen = new Set<string>()
  const add = (type: string | null, number: string | null, jurisdiction?: string | null) => {
    if (!number?.trim() || /^PENDING/i.test(number.trim())) return
    if (country === 'BR' && (type !== 'CRM' || !/^(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$/.test(jurisdiction ?? ''))) return
    if (country === 'AR' && type !== 'MN' && type !== 'MP') return
    const key = `${type}:${jurisdiction ?? ''}:${number}`
    if (seen.has(key)) return
    seen.add(key)
    const suffix = jurisdiction ? ` · ${jurisdiction}` : ''
    pills.push({ country, label: `${country === 'BR' ? '🇧🇷' : '🇦🇷'} ${type} ${number}${suffix}`, jurisdiction })
  }
  add(row.license_type, row.license_number,
    country === 'BR' ? row.uf_brazil : row.enrollment_jurisdiction)
  for (const license of row.doctor_licenses ?? []) {
    if (license.status !== 'active') continue
    add(license.license_type, license.license_number,
      country === 'BR' ? license.uf_brazil : license.province)
  }
  return pills
}

export function createDoctorsAdapter(supabase: Db): IDoctorsRepository {
  return {
    async listActive(country: 'AR' | 'BR'): Promise<DoctorSummary[]> {
      const { data, error } = await supabase
        .from('doctors')
        .select(`
          id, 
          specialty, 
          consultation_fee,
          care_country,
          timezone,
          license_number, 
          license_type,
          enrollment_jurisdiction,
          uf_brazil,
          signature_image_url, 
          stamp_image_url, 
          refeps_id,
          profile:profiles!doctors_user_id_fkey(first_name, last_name, avatar_url, email), 
          doctor_ranking_metrics(overall_score, rank_position),
          doctor_licenses(license_number, license_type, province, uf_brazil, status)
        `)
        .eq('active', true)
        .eq('care_country', country)

      if (error) {
        logger.error('[doctorsRepo] listActive failed', error)
        throw error
      }

      const approved = await approvedDoctorIds(supabase, country)
      const doctorRows = ((data ?? []) as unknown as DoctorRow[]).filter((row) => {
        if (!approved.has(row.id)) return false
        const qa = classifyAccountQa({
          isQaFlag: row.profile?.is_qa,
          qaMarkedAt: row.profile?.qa_marked_at,
          email: row.profile?.email,
          refepsId: row.refeps_id,
          licenseNumber: row.license_number,
        })
        return !qa.isQa
      })
      const doctorIds = doctorRows.map((doctor) => doctor.id)

      let doctorsWithAvailability = new Set<string>()
      const availabilityUpdatedAtByDoctor = new Map<string, string | null>()
      if (doctorIds.length > 0) {
        const { data: availabilityRows, error: availabilityError } = await supabase
          .from('doctor_availability')
          .select('doctor_id, start_time, end_time, updated_at, created_at')
          .in('doctor_id', doctorIds)
          .eq('is_active', true)

        if (availabilityError) {
          logger.error('[doctorsRepo] listActive availability lookup failed', availabilityError)
          throw availabilityError
        }

        // Group availability by doctor and exclude fake 24/7 defaults
        const availByDoctor = new Map<string, Array<{ start_time: string; end_time: string }>>()
        for (const row of (availabilityRows ?? []) as Array<{
          doctor_id: string
          start_time: string
          end_time: string
          updated_at?: string | null
          created_at?: string | null
        }>) {
          const list = availByDoctor.get(row.doctor_id) ?? []
          list.push({ start_time: row.start_time, end_time: row.end_time })
          availByDoctor.set(row.doctor_id, list)

          const candidateTs = row.updated_at ?? row.created_at ?? null
          const existingTs = availabilityUpdatedAtByDoctor.get(row.doctor_id)
          if (candidateTs && (!existingTs || Date.parse(candidateTs) > Date.parse(existingTs))) {
            availabilityUpdatedAtByDoctor.set(row.doctor_id, candidateTs)
          }
        }

        availByDoctor.forEach((slots, doctorId) => {
          // Detect fake 24/7 preset: all slots are 00:00-23:59
          const isFakePreset = slots.length >= 7 && slots.every(
            (s) => s.start_time === '00:00:00' && s.end_time === '23:59:00',
          )
          if (!isFakePreset && slots.length > 0) {
            doctorsWithAvailability.add(doctorId)
          }
        })
      }

      // Enforce 14-day recent-presence policy (#1429) for new bookings without deleting
      // stored doctor availability, profiles, or already-confirmed appointments.
      const presenceMap = await fetchDoctorsAgendaPresenceMap(supabase, doctorIds, {
        failClosed: true,
        preloadedAvailabilityUpdatedAt: availabilityUpdatedAtByDoctor,
      })
      const reachableDoctorRows = doctorRows.filter(
        (row) => presenceMap.get(row.id)?.hasRecentPresence === true,
      )
      const reachableDoctorIds = reachableDoctorRows.map((doctor) => doctor.id)

      // Query active subscriptions to highlight premium plans (including trial subscriptions)
      const doctorPlans = new Map<string, string>()
      if (reachableDoctorIds.length > 0) {
        const { data: subscriptionRows, error: subscriptionError } = await supabase
          .from('doctor_subscriptions')
          .select('doctor_id, plan:subscription_plans(slug)')
          .in('doctor_id', reachableDoctorIds)
          .in('status', ['active', 'trialing'])

        if (subscriptionError) {
          logger.warn('[doctorsRepo] listActive subscription lookup failed', subscriptionError)
        } else {
          for (const row of subscriptionRows ?? []) {
            const planSlug = Array.isArray(row.plan)
              ? row.plan[0]?.slug
              : row.plan?.slug;
            if (planSlug) {
              doctorPlans.set(row.doctor_id, planSlug)
            }
          }
        }
      }

      const boostMap = await fetchDoctorsVademecumBoostMap(
        supabase as unknown as VademecumBoostRpcClient,
        reachableDoctorIds,
      )

      const doctors = reachableDoctorRows
        .map((row) => {
          const presence = presenceMap.get(row.id)
          const firstName = row.profile?.first_name ?? ''
          const lastName = row.profile?.last_name ?? ''
          const fullName = [firstName, lastName].filter(Boolean).join(' ')
          const hasAvailability = doctorsWithAvailability.has(row.id)
          const activePlan = doctorPlans.get(row.id) ?? null
          const hasPrescriptionDigital = !!(row.signature_image_url && row.stamp_image_url)
          const licensePills = buildDoctorLicensePills(row, country)

          const metrics = Array.isArray(row.doctor_ranking_metrics)
            ? row.doctor_ranking_metrics[0]
            : row.doctor_ranking_metrics

          const baseOverallScore = metrics?.overall_score ? Number(metrics.overall_score) : 0
          const rankPosition = metrics?.rank_position ? Number(metrics.rank_position) : null
          const vademecumBoost = boostMap.get(row.id)
          const activeValidationsCount = vademecumBoost?.active_validations_count ?? 0
          const visibilityBoost = vademecumBoost?.visibility_boost ?? 0
          const effectiveOverallScore = computeEffectiveVisibilityScore(baseOverallScore, visibilityBoost)

          const doctorTimezone = isValidIanaTimeZone(row.timezone)
            ? row.timezone.trim()
            : DEFAULT_TIMEZONE_BY_COUNTRY[country]

          return {
            id: row.id,
            specialty: row.specialty,
            consultation_fee: row.consultation_fee ?? null,
            care_country: country,
            currency: CURRENCY_BY_COUNTRY[country],
            timezone: doctorTimezone,
            first_name: row.profile?.first_name ?? null,
            last_name: row.profile?.last_name ?? null,
            has_availability: hasAvailability,
            active_plan: activePlan,
            label: fullName ? `Dr. ${fullName}` : (country === 'BR' ? 'Profissional disponível' : 'Profesional disponible'),
            license_number: row.license_number ?? null,
            avatar_url: row.profile?.avatar_url ?? null,
            overall_score: effectiveOverallScore,
            base_overall_score: baseOverallScore,
            rank_position: rankPosition,
            vademecum_validations_count: activeValidationsCount,
            vademecum_visibility_boost: visibilityBoost,
            is_vademecum_validator: activeValidationsCount > 0,
            has_prescription_digital: hasPrescriptionDigital,
            license_pills: licensePills,
            last_seen_at: presence?.lastActivityAt ?? null,
            has_recent_presence: presence?.hasRecentPresence ?? false,
            agenda_paused: presence?.agendaPaused ?? true,
          }
        })

      return doctors
        .sort((a, b) => {
          if (a.has_availability !== b.has_availability) {
            return a.has_availability ? -1 : 1
          }
          if (b.overall_score !== a.overall_score) {
            return b.overall_score - a.overall_score
          }
          return a.label.localeCompare(b.label, 'es')
        })
    },
  }
}

