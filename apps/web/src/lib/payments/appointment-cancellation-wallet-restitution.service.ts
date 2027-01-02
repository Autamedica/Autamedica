import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import { APPOINTMENT_CANCELLATION_POLICY_HOURS } from '@/i18n/patient-localization'
import { mixedWalletService } from '@/lib/payments/mixed-wallet.service'

/**
 * Issue #1570 (P0 billing): cancelling a wallet-paid appointment inside the
 * free-cancellation window (24h before start, same policy the UI promises)
 * must return the exact wallet amount to the patient's available balance,
 * exactly once. Every path below is idempotent (stable ledger refs /
 * reservation lifecycle), so retrying the DELETE after a partial failure
 * completes the restitution instead of duplicating it.
 *
 * Scope: wallet legs only. An external Mercado Pago leg already captured is
 * not refunded by provider API here; support handles that leg explicitly,
 * which the API response/UI surface as an actionable path.
 */

export type AppointmentCancellationRestitutionStatus =
  | 'restored'
  | 'outside_free_window'
  | 'not_applicable'

export interface AppointmentCancellationRestitutionResult {
  status: AppointmentCancellationRestitutionStatus
  restoredCents: number
  currency: string | null
  via: 'wallet_credit_grant' | 'reservation_refund' | 'reservation_release' | null
  ledgerId: string | null
  paymentCancelled: boolean
}

interface CancellationPaymentRow {
  id: string
  status: string
  provider: string
  provider_payment_id: string | null
  gross_amount: number
  wallet_credit_cents: number | null
  external_amount_cents: number | null
  wallet_reservation_id: string | null
  currency: string
  patient_id: string
  metadata: Record<string, unknown> | null
}

interface CancellationReservationRow {
  id: string
  status: string
  wallet_amount_cents: number
}

const NOT_APPLICABLE: AppointmentCancellationRestitutionResult = {
  status: 'not_applicable',
  restoredCents: 0,
  currency: null,
  via: null,
  ledgerId: null,
  paymentCancelled: false,
}

function isWithinFreeCancellationWindow(startTimeIso: string | null | undefined): boolean {
  if (!startTimeIso) return false
  const startMs = Date.parse(startTimeIso)
  if (!Number.isFinite(startMs)) return false
  return Date.now() < startMs - APPOINTMENT_CANCELLATION_POLICY_HOURS * 60 * 60 * 1000
}

export async function restituteWalletOnAppointmentCancellation(
  admin: SupabaseClient,
  input: {
    appointmentId: string
    patientId: string
    startTime?: string | null
  },
): Promise<AppointmentCancellationRestitutionResult> {
  const untyped = admin as unknown as SupabaseClient

  const { data: paymentData, error: paymentError } = await untyped
    .from('appointment_payments')
    .select(
      'id, status, provider, provider_payment_id, gross_amount, wallet_credit_cents, external_amount_cents, wallet_reservation_id, currency, patient_id, metadata',
    )
    .eq('appointment_id', input.appointmentId)
    .maybeSingle<CancellationPaymentRow>()

  if (paymentError) {
    throw paymentError
  }
  const payment = paymentData as CancellationPaymentRow | null
  if (!payment) return NOT_APPLICABLE

  if (payment.patient_id !== input.patientId) {
    throw new Error('appointment_payment_patient_mismatch')
  }

  const currency = payment.currency ?? null
  const withinFreeWindow = isWithinFreeCancellationWindow(input.startTime)

  const markPaymentCancelled = async (): Promise<boolean> => {
    if (payment.status !== 'pending') return false
    const { error } = await untyped
      .from('appointment_payments')
      .update({ status: 'cancelled', updated_at: new Date().toISOString() } as never)
      .eq('id', payment.id)
    if (error) throw error
    return true
  }

  // --- Mixed wallet + external (reservation-backed) payments -------------
  if (payment.wallet_reservation_id) {
    const { data: reservationData, error: reservationError } = await untyped
      .from('patient_wallet_reservations')
      .select('id, status, wallet_amount_cents')
      .eq('id', payment.wallet_reservation_id)
      .maybeSingle<CancellationReservationRow>()
    if (reservationError) throw reservationError
    const reservation = reservationData as CancellationReservationRow | null
    const walletLegCents =
      Number(payment.wallet_credit_cents ?? 0) > 0
        ? Number(payment.wallet_credit_cents)
        : Number(reservation?.wallet_amount_cents ?? 0)

    // External leg never captured: the locked wallet amount was never spent,
    // so releasing the reservation returns it (also outside the free window).
    if (payment.status === 'pending' || payment.status === 'rejected') {
      if (reservation && reservation.status === 'reserved') {
        const released = await mixedWalletService.releaseReservation(
          admin,
          reservation.id,
          'appointment_cancelled_by_patient',
        )
        if (!released.released) {
          throw new Error(released.code ?? 'wallet_reservation_release_failed')
        }
      }
      const paymentCancelled = await markPaymentCancelled()
      return {
        status: 'restored',
        restoredCents: walletLegCents,
        currency,
        via: walletLegCents > 0 ? 'reservation_release' : null,
        ledgerId: null,
        paymentCancelled,
      }
    }

    if (payment.status === 'approved') {
      if (!withinFreeWindow) {
        return {
          status: 'outside_free_window',
          restoredCents: 0,
          currency,
          via: null,
          ledgerId: null,
          paymentCancelled: false,
        }
      }
      if (!reservation) {
        throw new Error('wallet_reservation_not_found')
      }
      const refunded = await mixedWalletService.refundReservation(admin, {
        reservationId: reservation.id,
        reason: 'appointment_cancelled_by_patient',
        providerPaymentId: payment.provider_payment_id ?? null,
      })
      if (!refunded.refunded) {
        throw new Error(refunded.code ?? 'wallet_reservation_refund_failed')
      }
      return {
        status: 'restored',
        restoredCents: walletLegCents,
        currency,
        via: 'reservation_refund',
        ledgerId: refunded.ledgerId,
        paymentCancelled: false,
      }
    }

    // refunded / charged_back: provider-refund triggers already settled the
    // wallet leg; an already-refunded reservation means funds are back.
    if (reservation?.status === 'refunded') {
      return {
        status: 'restored',
        restoredCents: walletLegCents,
        currency,
        via: 'reservation_refund',
        ledgerId: null,
        paymentCancelled: false,
      }
    }
    return { ...NOT_APPLICABLE, currency }
  }

  // --- Full prepaid-wallet payment (no reservation) -----------------------
  if (payment.provider === 'autamedica_wallet' && payment.status === 'approved') {
    if (!withinFreeWindow) {
      return {
        status: 'outside_free_window',
        restoredCents: 0,
        currency,
        via: null,
        ledgerId: null,
        paymentCancelled: false,
      }
    }

    const grossCents = Number(payment.gross_amount ?? 0)
    if (!Number.isSafeInteger(grossCents) || grossCents <= 0) {
      return { ...NOT_APPLICABLE, currency }
    }

    // Stable ref: grant_patient_wallet_credit deduplicates by ledger ref, so
    // a retried cancellation can never credit the balance twice. The
    // `wallet_refund:` prefix also classifies the movement as a refund
    // (receipt email + `refund_credit` source) on existing infrastructure.
    const { data: grantData, error: grantError } = await untyped.rpc(
      'grant_patient_wallet_credit' as never,
      {
        p_patient_id: input.patientId,
        p_amount_cents: grossCents,
        p_reason: 'Reintegro por cancelación de turno pagado con saldo',
        p_appointment_id: input.appointmentId,
        p_created_by: null,
        p_idempotency_key: `wallet_refund:appointment_cancellation:${input.appointmentId}`,
        p_expires_at: null,
      } as never,
    )
    if (grantError) throw grantError

    const grantRow = (
      Array.isArray(grantData) ? grantData[0] : grantData
    ) as { success?: boolean; ledger_id?: string | null } | null
    if (!grantRow || grantRow.success !== true) {
      throw new Error('wallet_restitution_grant_failed')
    }

    const { error: paymentUpdateError } = await untyped
      .from('appointment_payments')
      .update({
        status: 'refunded',
        refunded_amount_cents: grossCents,
        metadata: {
          ...(payment.metadata ?? {}),
          patient_cancellation_restitution: {
            at: new Date().toISOString(),
            restored_cents: grossCents,
            ledger_id: grantRow.ledger_id ?? null,
          },
        },
        updated_at: new Date().toISOString(),
      } as never)
      .eq('id', payment.id)
    if (paymentUpdateError) {
      // Money is already back; a retried DELETE re-runs this idempotent path.
      logger.error('[appointment-cancellation-restitution] payment status update failed', {
        appointmentId: input.appointmentId,
        paymentId: payment.id,
        error: paymentUpdateError,
      })
      throw paymentUpdateError
    }

    return {
      status: 'restored',
      restoredCents: grossCents,
      currency,
      via: 'wallet_credit_grant',
      ledgerId: grantRow.ledger_id ?? null,
      paymentCancelled: false,
    }
  }

  // --- External-only payments ---------------------------------------------
  if (payment.status === 'pending') {
    const paymentCancelled = await markPaymentCancelled()
    return { ...NOT_APPLICABLE, currency, paymentCancelled }
  }

  return { ...NOT_APPLICABLE, currency }
}
