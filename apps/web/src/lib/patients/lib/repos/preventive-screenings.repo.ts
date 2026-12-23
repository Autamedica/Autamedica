/**
 * Repository: preventive screenings CRUD.
 * Manages patient_screenings and the preventive_screenings catalog.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@autamedica/types'
import type { ScreeningStatusType } from '@autamedica/types'
import { logger } from '@autamedica/shared'

type AdminClient = SupabaseClient<Database>

interface PatientScreeningFilters {
  status?: ScreeningStatusType
}

interface UpsertScreeningData {
  screening_id: string
  status: ScreeningStatusType
  scheduled_date?: string | null
  completed_date?: string | null
  next_due_date?: string | null
  result_summary?: string | null
  notes?: string | null
}

interface UpdateStatusFields {
  status: ScreeningStatusType
  scheduled_date?: string | null
  completed_date?: string | null
  next_due_date?: string | null
  result_summary?: string | null
  notes?: string | null
}

export const preventiveScreeningsRepo = {
  async listByPatient(
    admin: AdminClient,
    patientId: string,
    filters?: PatientScreeningFilters,
  ) {
    let query = admin
      .from('patient_screenings')
      .select('*, screening:preventive_screenings(*)')
      .eq('patient_id', patientId)

    if (filters?.status) {
      query = query.eq('status', filters.status)
    }

    const { data, error } = await query

    if (error) {
      logger.error('[preventiveScreeningsRepo] listByPatient failed')
      throw error
    }
    return data ?? []
  },

  async findByIdForPatient(admin: AdminClient, patientId: string, id: string) {
    const { data, error } = await admin
      .from('patient_screenings')
      .select('id, screening_id, status')
      .eq('id', id)
      .eq('patient_id', patientId)
      .maybeSingle()

    if (error) {
      logger.error('[preventiveScreeningsRepo] findByIdForPatient failed')
      throw error
    }
    return data
  },

  async listCatalog(admin: AdminClient) {
    const { data, error } = await admin
      .from('preventive_screenings')
      .select('*')
      .order('category', { ascending: true })
      .order('name', { ascending: true })

    if (error) {
      logger.error('[preventiveScreeningsRepo] listCatalog failed')
      throw error
    }
    return data ?? []
  },

  async findPatientData(admin: AdminClient, patientId: string) {
    const { data, error } = await admin
      .from('patients')
      .select('birth_date, gender, care_country')
      .eq('id', patientId)
      .single()

    if (error) {
      logger.error('[preventiveScreeningsRepo] findPatientData failed')
      throw error
    }
    return data
  },

  async upsertPatientScreening(
    admin: AdminClient,
    patientId: string,
    input: UpsertScreeningData,
  ) {
    const { data: existing } = await admin
      .from('patient_screenings')
      .select('id')
      .eq('patient_id', patientId)
      .eq('screening_id', input.screening_id)
      .maybeSingle()

    if (existing) {
      const { data, error } = await admin
        .from('patient_screenings')
        .update({
          status: input.status,
          scheduled_date: input.scheduled_date ?? null,
          completed_date: input.completed_date ?? null,
          next_due_date: input.next_due_date ?? null,
          result_summary: input.result_summary ?? null,
          notes: input.notes ?? null,
        } as never)
        .eq('id', existing.id)
        .eq('patient_id', patientId)
        .select('*')
        .single()

      if (error) {
        logger.error('[preventiveScreeningsRepo] upsertPatientScreening update failed')
        throw error
      }
      return data
    }

    const { data, error } = await admin
      .from('patient_screenings')
      .insert({
        patient_id: patientId,
        screening_id: input.screening_id,
        status: input.status,
        scheduled_date: input.scheduled_date ?? null,
        completed_date: input.completed_date ?? null,
        next_due_date: input.next_due_date ?? null,
        result_summary: input.result_summary ?? null,
        notes: input.notes ?? null,
      } as never)
      .select('*')
      .single()

    if (error) {
      logger.error('[preventiveScreeningsRepo] upsertPatientScreening insert failed')
      throw error
    }
    return data
  },

  async updateStatus(admin: AdminClient, patientId: string, id: string, fields: UpdateStatusFields) {
    const updatePayload: Record<string, unknown> = {
      status: fields.status,
      completed_date: fields.completed_date ?? null,
      next_due_date: fields.next_due_date ?? null,
      result_summary: fields.result_summary ?? null,
    }
    if (fields.scheduled_date !== undefined) {
      updatePayload.scheduled_date = fields.scheduled_date
    }
    if (fields.notes !== undefined) {
      updatePayload.notes = fields.notes
    }

    const { data, error } = await admin
      .from('patient_screenings')
      .update(updatePayload as never)
      .eq('id', id)
      .eq('patient_id', patientId)
      .select('*')
      .maybeSingle()

    if (error) {
      logger.error('[preventiveScreeningsRepo] updateStatus failed')
      throw error
    }
    return data
  },

  async getScreeningById(admin: AdminClient, screeningId: string) {
    const { data, error } = await admin
      .from('preventive_screenings')
      .select('recommended_frequency')
      .eq('id', screeningId)
      .single()

    if (error) {
      logger.error('[preventiveScreeningsRepo] getScreeningById failed')
      throw error
    }
    return data
  },
}
