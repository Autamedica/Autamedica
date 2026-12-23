/**
 * Service: Preventive Screenings orchestration.
 * Manages screening recommendations, scheduling, and completion.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database, ScreeningRecommendation, ScreeningFrequencyType, PreventiveScreening, ISODateString } from '@autamedica/types'
import { isScreeningApplicable, calculateNextDueDate, calculateAge } from '@autamedica/types'
import type { Locale } from '@/i18n'
import { preventiveScreeningsRepo } from '@/lib/patients/lib/repos/preventive-screenings.repo'

type AdminClient = SupabaseClient<Database>

const MAX_RECOMMENDATIONS = 8

function computeNextDueIso(completedAt: Date, frequency: ScreeningFrequencyType): string | null {
  const nextDue = calculateNextDueDate(completedAt, frequency)
  return nextDue.getTime() === 0 ? null : nextDue.toISOString()
}

export const preventiveScreeningsService = {
  async getOverview(admin: AdminClient, patientId: string, locale: Locale = 'es') {
    const [screenings, recommendations] = await Promise.all([
      preventiveScreeningsRepo.listByPatient(admin, patientId),
      preventiveScreeningsService.getRecommendations(admin, patientId, locale),
    ])

    return { screenings, recommendations }
  },

  async getRecommendations(
    admin: AdminClient,
    patientId: string,
    locale: Locale = 'es',
  ): Promise<ScreeningRecommendation[]> {
    const [catalog, patientData, existing] = await Promise.all([
      preventiveScreeningsRepo.listCatalog(admin),
      preventiveScreeningsRepo.findPatientData(admin, patientId),
      preventiveScreeningsRepo.listByPatient(admin, patientId),
    ])

    if (!patientData.birth_date || !patientData.gender) {
      return []
    }

    const isPt = locale === 'pt'
    const age = calculateAge(patientData.birth_date as ISODateString)
    const gender = patientData.gender as 'male' | 'female'
    const assignedIds = new Set(existing.map((s: { screening_id: string }) => s.screening_id))

    const recommendations: ScreeningRecommendation[] = []

    for (const row of catalog) {
      if (assignedIds.has(row.id)) continue
      const screening = row as unknown as PreventiveScreening
      if (!isScreeningApplicable(screening, age, gender)) continue

      recommendations.push({
        screening,
        is_due: true,
        urgency: screening.is_mandatory ? 'high' : 'medium',
        reason: isPt
          ? screening.is_mandatory
            ? `Recomendação geral prioritária para ${gender === 'female' ? 'mulheres' : 'homens'} de ${age} anos (confirmar com profissional).`
            : 'Recomendação geral conforme diretrizes de prevenção (não substitui indicação médica individual).'
          : screening.is_mandatory
            ? `Recomendación general prioritaria para ${gender === 'female' ? 'mujeres' : 'hombres'} de ${age} años (confirmar con profesional).`
            : 'Recomendación general según guías de prevención (no reemplaza una orden médica individual).',
        next_due_date: null,
      })

      if (recommendations.length >= MAX_RECOMMENDATIONS) break
    }

    return recommendations
  },

  async scheduleScreening(
    admin: AdminClient,
    patientId: string,
    screeningId: string,
    scheduledDate: string,
    notes?: string,
  ) {
    return preventiveScreeningsRepo.upsertPatientScreening(admin, patientId, {
      screening_id: screeningId,
      status: 'scheduled',
      scheduled_date: scheduledDate,
      notes: notes?.trim() || null,
    })
  },

  async recordCompletedCatalogScreening(
    admin: AdminClient,
    patientId: string,
    screeningId: string,
    options?: { completedDate?: string; notes?: string; resultSummary?: string },
  ) {
    const screeningDef = await preventiveScreeningsRepo.getScreeningById(admin, screeningId)
    const frequency = screeningDef.recommended_frequency as ScreeningFrequencyType
    const completedAt = options?.completedDate ? new Date(options.completedDate) : new Date()
    const validCompletedAt = Number.isNaN(completedAt.getTime()) ? new Date() : completedAt

    return preventiveScreeningsRepo.upsertPatientScreening(admin, patientId, {
      screening_id: screeningId,
      status: 'completed',
      scheduled_date: null,
      completed_date: validCompletedAt.toISOString(),
      next_due_date: computeNextDueIso(validCompletedAt, frequency),
      notes: options?.notes?.trim() || null,
      result_summary: options?.resultSummary?.trim() || null,
    })
  },

  async dismissCatalogScreening(
    admin: AdminClient,
    patientId: string,
    screeningId: string,
    reason: string,
  ) {
    return preventiveScreeningsRepo.upsertPatientScreening(admin, patientId, {
      screening_id: screeningId,
      status: 'not_applicable',
      scheduled_date: null,
      completed_date: null,
      next_due_date: null,
      result_summary: null,
      notes: reason.trim(),
    })
  },

  async completeScreening(
    admin: AdminClient,
    patientId: string,
    patientScreeningId: string,
    options?: { completedDate?: string; notes?: string; resultSummary?: string },
  ) {
    const existing = await preventiveScreeningsRepo.findByIdForPatient(admin, patientId, patientScreeningId)
    if (!existing) return null

    const screeningDef = await preventiveScreeningsRepo.getScreeningById(admin, existing.screening_id)
    const frequency = screeningDef.recommended_frequency as ScreeningFrequencyType
    const completedAt = options?.completedDate ? new Date(options.completedDate) : new Date()
    const validCompletedAt = Number.isNaN(completedAt.getTime()) ? new Date() : completedAt

    return preventiveScreeningsRepo.updateStatus(admin, patientId, patientScreeningId, {
      status: 'completed',
      completed_date: validCompletedAt.toISOString(),
      next_due_date: computeNextDueIso(validCompletedAt, frequency),
      result_summary: options?.resultSummary?.trim() || null,
      notes: options?.notes !== undefined ? (options.notes.trim() || null) : undefined,
    })
  },

  async markNotApplicable(
    admin: AdminClient,
    patientId: string,
    patientScreeningId: string,
    reason: string,
  ) {
    const existing = await preventiveScreeningsRepo.findByIdForPatient(admin, patientId, patientScreeningId)
    if (!existing) return null

    return preventiveScreeningsRepo.updateStatus(admin, patientId, patientScreeningId, {
      status: 'not_applicable',
      scheduled_date: null,
      completed_date: null,
      next_due_date: null,
      result_summary: null,
      notes: reason.trim(),
    })
  },

  async cancelScreening(admin: AdminClient, patientId: string, patientScreeningId: string) {
    const existing = await preventiveScreeningsRepo.findByIdForPatient(admin, patientId, patientScreeningId)
    if (!existing) return null

    return preventiveScreeningsRepo.updateStatus(admin, patientId, patientScreeningId, {
      status: 'not_started',
      scheduled_date: null,
      completed_date: null,
      next_due_date: null,
      result_summary: null,
      notes: null,
    })
  },
}
