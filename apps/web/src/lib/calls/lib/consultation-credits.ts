import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@autamedica/types'
import { logger } from '@autamedica/shared'
import {
  consultationCreditsService,
  resolveDispatchFundingDecision,
  resolveDoctorQueueBillingState,
  summarizeConsultationCredits,
} from '@/lib/payments/consultation-credits.service'

type Db = SupabaseClient<Database>

export {
  consultationCreditsService,
  resolveDispatchFundingDecision,
  resolveDoctorQueueBillingState,
  summarizeConsultationCredits,
}

/**
 * Unified single-source consultation credit consumption for completed calls.
 *
 * 1. If a dispatchRequestId backed by a reserved paid consultation credit is
 *    supplied, consumes that ledger credit atomically via `patient_consultation_credits`.
 * 2. Otherwise, atomically decrements legacy `patients.free_consultations_remaining`
 *    using a conditional `gt(0)` update so parallel counters never diverge.
 */
export async function decrementFreeConsultation(
  supabase: Db,
  patientId: string,
  options?: { dispatchRequestId?: string | null },
): Promise<boolean> {
  if (options?.dispatchRequestId) {
    try {
      const ledgerResult = await consultationCreditsService.consumeForDispatch(
        supabase as unknown as SupabaseClient,
        options.dispatchRequestId,
      )
      if (ledgerResult.consumed) {
        logger.info('[consultation-credits] Consumed paid consultation credit from ledger', {
          patientId,
          dispatchRequestId: options.dispatchRequestId,
          creditId: ledgerResult.creditId,
          idempotent: ledgerResult.idempotent,
        })
        return true
      }
    } catch (error) {
      logger.error('[consultation-credits] Failed to consume ledger credit', {
        patientId,
        dispatchRequestId: options.dispatchRequestId,
        error,
      })
    }
  }

  const { data: patient, error: fetchError } = await supabase
    .from('patients')
    .select('free_consultations_remaining')
    .eq('id', patientId)
    .maybeSingle()

  if (fetchError) {
    logger.error('[consultation-credits] Failed to fetch patient credits', { patientId, error: fetchError })
    return false
  }

  const remaining = (patient as { free_consultations_remaining: number | null } | null)
    ?.free_consultations_remaining ?? 0

  if (remaining <= 0) {
    return false
  }

  const { error: updateError } = await supabase
    .from('patients')
    .update({ free_consultations_remaining: remaining - 1 } as never)
    .eq('id', patientId)
    .eq('free_consultations_remaining', remaining)

  if (updateError) {
    logger.error('[consultation-credits] Failed to decrement credits', { patientId, error: updateError })
    return false
  }

  logger.info('[consultation-credits] Decremented free consultation', {
    patientId,
    from: remaining,
    to: remaining - 1,
  })

  return true
}
