import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@autamedica/shared'
import type { PatientContext } from '@/lib/patients/api/patient-context'
import type { PharmacyPricing } from '@/lib/pharmacy/intake-config'
import { consultationCreditsService, type CareCountry, type CreditCurrency } from '@/lib/payments/consultation-credits.service'
import { mixedWalletService, type MixedWalletQuote } from '@/lib/payments/mixed-wallet.service'
import { computeMixedPaymentQuote } from '@/lib/payments/mixed-wallet-quote'
import { signGuestToken } from '@/lib/calls/lib/guest-token'
import { resolveGuestSecret } from '@/lib/runtime-env'

export type PatientPharmacyCreditCoverage =
  | 'active_paid_request'
  | 'consultation_credit_full'
  | 'wallet_full'
  | 'wallet_partial'
  | 'none'

export interface PatientPharmacyPrefill {
  dni: string
  name: string
  phone: string
  genderCode: '' | 'F' | 'M' | 'X'
}

export interface PatientActiveDispatchResume {
  requestId: string
  status: string
  careCountry: CareCountry
  cloudflareRoomId: string | null
  searchStartedAt: string | null
  fundedByCredit: boolean
  fundingSource: string | null
  paymentApproved: boolean
  accessToken: string | null
  walletAppliedMinor: number
  externalAmountMinor: number
}

export interface PatientPharmacySessionCreditState {
  authenticated: true
  careCountry: CareCountry
  currency: CreditCurrency
  consultationPriceMinor: number
  coverage: PatientPharmacyCreditCoverage
  coveredAmountMinor: number
  remainingToPayMinor: number
  remainingWalletMinor: number
  walletAvailableMinor: number
  walletLockedMinor: number
  availableConsultationCredits: number
  activeRequest: PatientActiveDispatchResume | null
  prefill: PatientPharmacyPrefill
}

interface ActiveDispatchRow {
  id: string
  status: string
  care_country: string | null
  cloudflare_room_id: string | null
  search_started_at: string | null
  payment_funding_source?: string | null
  credit_id?: string | null
  patient_name?: string | null
  patient_dni?: string | null
  patient_cpf?: string | null
  patient_phone?: string | null
  created_at?: string | null
}

interface ActiveDispatchPaymentRow {
  id: string
  status: string
  provider: string
  amount_minor: number
  wallet_credit_cents?: number | null
  external_amount_minor?: number | null
}

interface PatientProfileRow {
  first_name?: string | null
  last_name?: string | null
  phone?: string | null
}

interface PatientIdentityRow {
  dni?: string | null
  gender?: string | null
  official_full_name?: string | null
  official_first_name?: string | null
  official_last_name?: string | null
}

function mapGenderToCode(raw: string | null | undefined): '' | 'F' | 'M' | 'X' {
  const normalized = raw?.trim().toLowerCase()
  if (normalized === 'female' || normalized === 'f') return 'F'
  if (normalized === 'male' || normalized === 'm') return 'M'
  if (normalized === 'other' || normalized === 'x') return 'X'
  return ''
}

function cleanDigits(value: string | null | undefined): string {
  return typeof value === 'string' ? value.replace(/\D/g, '') : ''
}

export function computePatientPharmacyCoverage(input: {
  careCountry: CareCountry
  currency: CreditCurrency
  consultationPriceMinor: number
  activeRequest: PatientActiveDispatchResume | null
  availableFullCreditsCount: number
  availablePartialCreditsMinor: number
  walletQuote: MixedWalletQuote | null
}): Pick<
  PatientPharmacySessionCreditState,
  | 'coverage'
  | 'coveredAmountMinor'
  | 'remainingToPayMinor'
  | 'remainingWalletMinor'
  | 'walletAvailableMinor'
  | 'walletLockedMinor'
  | 'availableConsultationCredits'
> {
  const price = Math.max(0, Math.trunc(input.consultationPriceMinor))
  const walletAvailableMinor = Math.max(0, Math.trunc(input.walletQuote?.walletAvailableCents ?? 0))
  const walletLockedMinor = Math.max(0, Math.trunc(input.walletQuote?.walletLockedCents ?? 0))
  const fullCredits = Math.max(0, Math.trunc(input.availableFullCreditsCount))

  if (input.activeRequest && (input.activeRequest.paymentApproved || input.activeRequest.fundedByCredit)) {
    return {
      coverage: 'active_paid_request',
      coveredAmountMinor: price,
      remainingToPayMinor: 0,
      remainingWalletMinor: walletAvailableMinor,
      walletAvailableMinor,
      walletLockedMinor,
      availableConsultationCredits: fullCredits,
    }
  }

  if (fullCredits > 0 && price > 0) {
    return {
      coverage: 'consultation_credit_full',
      coveredAmountMinor: price,
      remainingToPayMinor: 0,
      remainingWalletMinor: walletAvailableMinor,
      walletAvailableMinor,
      walletLockedMinor,
      availableConsultationCredits: fullCredits,
    }
  }

  if (input.walletQuote?.ok && price > 0) {
    if (input.walletQuote.mode === 'wallet_full' && input.walletQuote.walletAppliedCents >= price) {
      return {
        coverage: 'wallet_full',
        coveredAmountMinor: input.walletQuote.walletAppliedCents,
        remainingToPayMinor: 0,
        remainingWalletMinor: Math.max(0, input.walletQuote.remainingWalletCents),
        walletAvailableMinor,
        walletLockedMinor,
        availableConsultationCredits: 0,
      }
    }
    if (input.walletQuote.mode === 'mixed' && input.walletQuote.walletAppliedCents > 0) {
      return {
        coverage: 'wallet_partial',
        coveredAmountMinor: input.walletQuote.walletAppliedCents,
        remainingToPayMinor: Math.max(0, input.walletQuote.externalAmountCents),
        remainingWalletMinor: Math.max(0, input.walletQuote.remainingWalletCents),
        walletAvailableMinor,
        walletLockedMinor,
        availableConsultationCredits: 0,
      }
    }
  }

  // Fallback for legacy unconverted consultation credits worth less than the active tariff.
  const partialCreditsMinor = Math.max(0, Math.trunc(input.availablePartialCreditsMinor))
  if (partialCreditsMinor > 0 && price > 0 && walletAvailableMinor === 0) {
    const computed = computeMixedPaymentQuote({
      totalAmountCents: price,
      availableCreditCents: partialCreditsMinor,
      currency: input.currency,
    })
    if (computed.ok && computed.mode === 'wallet_full') {
      return {
        coverage: 'wallet_full',
        coveredAmountMinor: computed.walletAppliedCents,
        remainingToPayMinor: 0,
        remainingWalletMinor: computed.remainingWalletCents,
        walletAvailableMinor: partialCreditsMinor,
        walletLockedMinor,
        availableConsultationCredits: 0,
      }
    }
    if (computed.ok && computed.mode === 'mixed' && computed.walletAppliedCents > 0) {
      return {
        coverage: 'wallet_partial',
        coveredAmountMinor: computed.walletAppliedCents,
        remainingToPayMinor: computed.externalAmountCents,
        remainingWalletMinor: computed.remainingWalletCents,
        walletAvailableMinor: partialCreditsMinor,
        walletLockedMinor,
        availableConsultationCredits: 0,
      }
    }
  }

  return {
    coverage: 'none',
    coveredAmountMinor: 0,
    remainingToPayMinor: price,
    remainingWalletMinor: walletAvailableMinor,
    walletAvailableMinor,
    walletLockedMinor,
    availableConsultationCredits: 0,
  }
}

export async function resolveAuthenticatedPharmacyCreditState(
  admin: SupabaseClient,
  input: {
    context: PatientContext
    careCountry: CareCountry
    pricing?: PharmacyPricing[CareCountry]
    runtimeEnv?: Record<string, unknown> | null
  },
): Promise<PatientPharmacySessionCreditState> {
  const currency: CreditCurrency = input.careCountry === 'BR' ? 'BRL' : 'ARS'
  const consultationPriceMinor =
    input.pricing?.currency === currency && Number(input.pricing.consultation_price_minor) > 0
      ? Number(input.pricing.consultation_price_minor)
      : 0

  const emptyPrefill: PatientPharmacyPrefill = {
    dni: '',
    name: '',
    phone: '',
    genderCode: '',
  }

  try {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()

    const [
      activeDispatchRes,
      creditListing,
      walletQuote,
      patientRes,
      profileRes,
      latestDispatchRes,
    ] = await Promise.all([
      admin
        .from('pharmacy_dispatch_requests')
        .select('id,status,care_country,cloudflare_room_id,search_started_at,payment_funding_source,credit_id,patient_name,patient_dni,patient_cpf,patient_phone,created_at')
        .eq('requested_by_user_id', input.context.userId)
        .eq('patient_id', input.context.patientId)
        .eq('care_country', input.careCountry)
        .in('status', ['pending_payment', 'searching', 'matched', 'in_call'])
        .gte('created_at', since)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      consultationCreditsService.listPatientCredits(admin, input.context.patientId, input.careCountry),
      consultationPriceMinor > 0
        ? mixedWalletService
            .quotePayment(admin, {
              patientId: input.context.patientId,
              totalAmountCents: consultationPriceMinor,
              currency,
            })
            .catch(() => null)
        : Promise.resolve(null),
      admin
        .from('patients')
        .select('dni,gender,official_full_name,official_first_name,official_last_name')
        .eq('id', input.context.patientId)
        .maybeSingle(),
      admin
        .from('profiles')
        .select('first_name,last_name,phone')
        .eq('user_id', input.context.userId)
        .maybeSingle(),
      admin
        .from('pharmacy_dispatch_requests')
        .select('patient_dni,patient_cpf,patient_phone,patient_name')
        .eq('patient_id', input.context.patientId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ])

    const activeRow = (activeDispatchRes?.data ?? null) as ActiveDispatchRow | null
    const patientRow = (patientRes?.data ?? null) as PatientIdentityRow | null
    const profileRow = (profileRes?.data ?? null) as PatientProfileRow | null
    const latestRow = (latestDispatchRes?.data ?? null) as Pick<
      ActiveDispatchRow,
      'patient_dni' | 'patient_cpf' | 'patient_phone' | 'patient_name'
    > | null

    const profileFullName = [profileRow?.first_name, profileRow?.last_name]
      .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
      .join(' ')
      .trim()
    const officialFullName =
      patientRow?.official_full_name?.trim() ||
      [patientRow?.official_first_name, patientRow?.official_last_name]
        .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
        .join(' ')
        .trim()

    const prefill: PatientPharmacyPrefill = {
      dni:
        cleanDigits(patientRow?.dni) ||
        cleanDigits(activeRow?.patient_cpf) ||
        cleanDigits(activeRow?.patient_dni) ||
        cleanDigits(latestRow?.patient_cpf) ||
        cleanDigits(latestRow?.patient_dni),
      name:
        profileFullName ||
        officialFullName ||
        activeRow?.patient_name?.trim() ||
        latestRow?.patient_name?.trim() ||
        '',
      phone:
        profileRow?.phone?.trim() ||
        activeRow?.patient_phone?.trim() ||
        latestRow?.patient_phone?.trim() ||
        '',
      genderCode: mapGenderToCode(patientRow?.gender),
    }

    let activeRequest: PatientActiveDispatchResume | null = null
    let effectiveWalletQuote = walletQuote

    if (activeRow?.id) {
      const [{ data: activePayRaw }, activeQuote] = await Promise.all([
        admin
          .from('pharmacy_dispatch_payments')
          .select('id,status,provider,amount_minor,wallet_credit_cents,external_amount_minor')
          .eq('dispatch_request_id', activeRow.id)
          .maybeSingle(),
        consultationPriceMinor > 0
          ? mixedWalletService
              .quotePayment(admin, {
                patientId: input.context.patientId,
                totalAmountCents: consultationPriceMinor,
                currency,
                paymentDomain: 'pharmacy_dispatch',
                targetId: activeRow.id,
              })
              .catch(() => walletQuote)
          : Promise.resolve(walletQuote),
      ])

      if (activeQuote?.ok) {
        effectiveWalletQuote = activeQuote
      }

      const activePay = (activePayRaw ?? null) as ActiveDispatchPaymentRow | null
      const fundedByCredit =
        activeRow.payment_funding_source === 'consultation_credit' ||
        activeRow.payment_funding_source === 'patient_wallet' ||
        Boolean(activeRow.credit_id) ||
        (activePay?.status === 'approved' && activePay?.provider === 'autamedica_wallet')
      const paymentApproved =
        fundedByCredit ||
        activePay?.status === 'approved' ||
        ['searching', 'matched', 'in_call'].includes(String(activeRow.status))

      let accessToken: string | null = null
      const secret = resolveGuestSecret(input.runtimeEnv)
      if (secret && activeRow.cloudflare_room_id) {
        accessToken = await signGuestToken(
          {
            callId: activeRow.id,
            roomId: activeRow.cloudflare_room_id,
            guestName: prefill.name || activeRow.patient_name?.trim() || 'Paciente AutaMedica',
          },
          secret,
        )
      }

      const walletAppliedMinor =
        typeof activePay?.wallet_credit_cents === 'number' && activePay.wallet_credit_cents > 0
          ? activePay.wallet_credit_cents
          : effectiveWalletQuote?.ok
            ? effectiveWalletQuote.walletAppliedCents
            : 0
      const externalAmountMinor =
        paymentApproved
          ? 0
          : typeof activePay?.external_amount_minor === 'number'
            ? activePay.external_amount_minor
            : effectiveWalletQuote?.ok
              ? effectiveWalletQuote.externalAmountCents
              : Math.max(0, consultationPriceMinor - walletAppliedMinor)

      activeRequest = {
        requestId: activeRow.id,
        status: String(activeRow.status),
        careCountry: input.careCountry,
        cloudflareRoomId: activeRow.cloudflare_room_id,
        searchStartedAt: activeRow.search_started_at,
        fundedByCredit,
        fundingSource: activeRow.payment_funding_source ?? null,
        paymentApproved,
        accessToken,
        walletAppliedMinor,
        externalAmountMinor,
      }
    }

    const availableCredits = creditListing.credits.filter(
      (credit) =>
        credit.status === 'available' &&
        credit.care_country === input.careCountry &&
        credit.currency === currency,
    )
    const availableFullCreditsCount =
      consultationPriceMinor > 0
        ? availableCredits.filter((credit) => Number(credit.amount_minor) >= consultationPriceMinor).length
        : availableCredits.length
    const availablePartialCreditsMinor =
      consultationPriceMinor > 0
        ? availableCredits
            .filter((credit) => Number(credit.amount_minor) > 0 && Number(credit.amount_minor) < consultationPriceMinor)
            .reduce((sum, credit) => sum + Number(credit.amount_minor), 0)
        : 0

    const coverage = computePatientPharmacyCoverage({
      careCountry: input.careCountry,
      currency,
      consultationPriceMinor,
      activeRequest,
      availableFullCreditsCount,
      availablePartialCreditsMinor,
      walletQuote: effectiveWalletQuote,
    })

    return {
      authenticated: true,
      careCountry: input.careCountry,
      currency,
      consultationPriceMinor,
      ...coverage,
      activeRequest,
      prefill,
    }
  } catch (error) {
    logger.warn('[pharmacy/patient-credit-recognition] Failed to resolve authenticated credit state', {
      reason: error instanceof Error ? error.message : 'unknown',
    })
    return {
      authenticated: true,
      careCountry: input.careCountry,
      currency,
      consultationPriceMinor,
      coverage: 'none',
      coveredAmountMinor: 0,
      remainingToPayMinor: consultationPriceMinor,
      remainingWalletMinor: 0,
      walletAvailableMinor: 0,
      walletLockedMinor: 0,
      availableConsultationCredits: 0,
      activeRequest: null,
      prefill: emptyPrefill,
    }
  }
}
