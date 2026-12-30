/**
 * POST /api/patients/appointments/smart-suggest
 *
 * Given a patient's latest anamnesis extraction, recommends specialty + urgency
 * and returns the next 3 available slots across all matching doctors.
 *
 * Body: { anamnesisId?: string } — optional; when omitted, resolves from patient context.
 */
import type { APIRoute } from 'astro'
import { z } from 'zod'
import { logger } from '@autamedica/shared'
import { getOpenSlots } from '@autamedica/scheduling'
import type { UUID, ScheduleSlot } from '@autamedica/types'
import { approvedDoctorIds } from '@/lib/patients/care-country'
import { fetchDoctorsAgendaPresenceMap } from '@/lib/doctors/services/doctor-agenda-presence.service'
import { resolvePatientContext } from '@/lib/patients/api/patient-context'
import { createAstroAdminClient } from '@/lib/supabase'
import { resolveTriageFromExtraction, getSpecialtyDisplayName } from '@/lib/patients/server/symptom-specialty-map'
import type { AnamnesisExtractionResult } from '@/lib/patients/types/anamnesis-extraction'
import { validateBody } from '@/lib/validation'
import { jsonOk, unauthorized, badRequest, notFound, internalError } from '@/lib/api-helpers'
import { captureSentryException } from '@/lib/observability/sentry'
import {
  CURRENCY_BY_COUNTRY,
  DEFAULT_TIMEZONE_BY_COUNTRY,
  getDateKeyInTimeZone,
  isValidIanaTimeZone,
} from '@/i18n/patient-localization'

const SmartSuggestSchema = z.object({
  anamnesisId: z.string().uuid('anamnesisId must be a valid UUID').optional(),
})

interface SlotSuggestion {
  doctorId: string
  doctorName: string
  specialty: string
  date: string
  startTime: string
  endTime: string
  durationMinutes: number
  location: string | null
  doctorTimeZone: string | null
  consultationFeeCents: number | null
  currency: 'ARS' | 'BRL'
}

interface SmartSuggestResponse {
  specialty: string
  specialtyDisplay: string
  urgency: string
  urgencyLabel: string
  suggestions: SlotSuggestion[]
}

/** How many days ahead to search for slots */
const SEARCH_DAYS = 14
/** Max suggestions to return */
const MAX_SUGGESTIONS = 3

export const POST: APIRoute = async ({ request, locals }) => {
  const context = await resolvePatientContext(request, locals)
  if (!context) return unauthorized()
  if (!context.careCountry) return badRequest('care_country_required')

  const raw = await request.json().catch(() => ({}))
  const parsed = validateBody(SmartSuggestSchema, raw)
  if (parsed.success === false) return parsed.error

  const { anamnesisId: providedAnamnesisId } = parsed.data

  try {
    const admin = createAstroAdminClient(locals.runtime?.env)

    // 1a. Resolve anamnesis ID — use provided or look up from patient
    let anamnesisId = providedAnamnesisId
    if (!anamnesisId) {
      const { data: anamnesis, error: aErr } = await admin
        .from('anamnesis')
        .select('id')
        .eq('patient_id', context.patientId)
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle()

      if (aErr || !anamnesis) {
        return notFound('No se encontró anamnesis para este paciente')
      }
      anamnesisId = (anamnesis as unknown as { id: string }).id
    }

    // 1b. Fetch latest extraction for this anamnesis
    const { data: extraction, error: extErr } = await admin
      .from('anamnesis_extractions' as never)
      .select('extraction_result, checkpoint')
      .eq('anamnesis_id', anamnesisId)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (extErr) {
      captureSentryException(extErr, {
        runtimeEnv: locals.runtime?.env,
        layer: 'controller',
        surface: 'api/patients/appointments/smart-suggest:extraction',
        owner: 'Clinical Web',
        context: {
          patientId: context.patientId,
          anamnesisId,
        },
        tags: {
          route: '/api/patients/appointments/smart-suggest',
        },
      })
      logger.error('[smart-suggest] Error fetching extraction', extErr)
      return internalError()
    }

    if (!extraction) {
      return notFound('No se encontró una extracción para esta anamnesis')
    }

    const result = (extraction as unknown as { extraction_result: Record<string, unknown> }).extraction_result as unknown as AnamnesisExtractionResult
    const normalized = result?.normalizedOpenFields
    if (!normalized) {
      return badRequest('La extracción no contiene datos normalizados')
    }

    // 2. Resolve triage
    const triage = resolveTriageFromExtraction(
      normalized.chiefComplaintCode,
      normalized.redFlagCodes ?? [],
      locals.locale,
    )

    // 3. Find doctors matching any of the recommended specialties
    const { data: doctors, error: docErr } = await admin
      .from('doctors')
      .select('id, specialty, consultation_fee, care_country, timezone, user_id, profile:profiles!doctors_user_id_fkey(first_name, last_name)')
      .eq('active', true)
      .eq('care_country', context.careCountry)
      .in('specialty', triage.specialties)

    if (docErr) {
      captureSentryException(docErr, {
        runtimeEnv: locals.runtime?.env,
        layer: 'controller',
        surface: 'api/patients/appointments/smart-suggest:doctors',
        owner: 'Clinical Web',
        context: {
          patientId: context.patientId,
          specialties: triage.specialties,
        },
        tags: {
          route: '/api/patients/appointments/smart-suggest',
        },
      })
      logger.error('[smart-suggest] Error fetching doctors', docErr)
      return internalError()
    }

    if (!doctors || doctors.length === 0) {
      const response: SmartSuggestResponse = {
        specialty: triage.specialties[0] ?? 'clínica médica',
        specialtyDisplay: getSpecialtyDisplayName(triage.specialties[0] ?? 'clínica médica', locals.locale),
        urgency: triage.urgency,
        urgencyLabel: triage.urgencyLabel,
        suggestions: [],
      }
      return jsonOk(response)
    }

    // 4. Get open slots for each doctor in the next SEARCH_DAYS days
    const patientTimeZone = isValidIanaTimeZone(context.timezone)
      ? context.timezone
      : DEFAULT_TIMEZONE_BY_COUNTRY[context.careCountry]
    const today = new Date()
    const dateFrom = getDateKeyInTimeZone(today, patientTimeZone)
    const futureDate = new Date(today.getTime() + SEARCH_DAYS * 86_400_000)
    const dateTo = getDateKeyInTimeZone(futureDate, patientTimeZone)

    type DoctorRow = {
      id: string
      specialty: string | null
      consultation_fee: number | null
      care_country: string | null
      timezone: string | null
      user_id: string
      profile: { first_name: string | null; last_name: string | null } | null
    }

    const allSlots: Array<
      ScheduleSlot & {
        doctorName: string
        specialty: string
        doctorTimeZone: string
        consultationFeeCents: number | null
        currency: 'ARS' | 'BRL'
      }
    > = []

    const approved = await approvedDoctorIds(admin, context.careCountry)
    const approvedDoctors = (doctors as unknown as DoctorRow[]).filter((doc) => approved.has(doc.id))
    const presenceMap = await fetchDoctorsAgendaPresenceMap(
      admin,
      approvedDoctors.map((doc) => doc.id),
      { failClosed: true },
    )
    for (const doc of approvedDoctors) {
      if (!presenceMap.get(doc.id)?.hasRecentPresence) continue
      const firstName = doc.profile?.first_name ?? ''
      const lastName = doc.profile?.last_name ?? ''
      const doctorName = [firstName, lastName].filter(Boolean).join(' ')
      const label = doctorName || (context.careCountry === 'BR' ? 'Profissional disponível' : 'Profesional disponible')
      const doctorCountry = doc.care_country === 'BR' ? 'BR' : 'AR'
      const doctorTimeZone = isValidIanaTimeZone(doc.timezone)
        ? doc.timezone.trim()
        : DEFAULT_TIMEZONE_BY_COUNTRY[doctorCountry]

      const slots = await getOpenSlots(admin, {
        doctor_id: doc.id as UUID,
        date_from: dateFrom,
        date_to: dateTo,
        timezone: doctorTimeZone,
      })

      // Take only the first few from each doctor to limit total work
      for (const slot of slots.slice(0, MAX_SUGGESTIONS)) {
        allSlots.push({
          ...slot,
          doctorName: label,
          specialty: doc.specialty ?? 'clínica médica',
          doctorTimeZone,
          consultationFeeCents: doc.consultation_fee ?? null,
          currency: CURRENCY_BY_COUNTRY[doctorCountry],
        })
      }
    }

    // 5. Sort by date/time ascending and pick top MAX_SUGGESTIONS
    allSlots.sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime())

    const suggestions: SlotSuggestion[] = allSlots
      .slice(0, MAX_SUGGESTIONS)
      .map((s) => ({
        doctorId: s.doctor_id,
        doctorName: s.doctorName,
        specialty: s.specialty,
        date: s.date,
        startTime: s.start_time,
        endTime: s.end_time,
        durationMinutes: s.duration_minutes,
        location: s.location,
        doctorTimeZone: s.doctorTimeZone,
        consultationFeeCents: s.consultationFeeCents,
        currency: s.currency,
      }))

    const primarySpecialty = triage.specialties[0] ?? 'clínica médica'
    const response: SmartSuggestResponse = {
      specialty: primarySpecialty,
      specialtyDisplay: getSpecialtyDisplayName(primarySpecialty, locals.locale),
      urgency: triage.urgency,
      urgencyLabel: triage.urgencyLabel,
      suggestions,
    }

    return jsonOk(response)
  } catch (err) {
    captureSentryException(err, {
      runtimeEnv: locals.runtime?.env,
      layer: 'controller',
      surface: 'api/patients/appointments/smart-suggest:unexpected',
      owner: 'Clinical Web',
      context: {
        patientId: context.patientId,
      },
      tags: {
        route: '/api/patients/appointments/smart-suggest',
      },
    })
    logger.error('[smart-suggest] Unexpected error', err)
    return internalError()
  }
}
