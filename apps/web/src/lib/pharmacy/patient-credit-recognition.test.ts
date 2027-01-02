import { describe, expect, it } from 'vitest'
import { computePatientPharmacyCoverage } from './patient-credit-recognition'

describe('computePatientPharmacyCoverage (Issue #1572)', () => {
  it('recognizes active paid/credit dispatch first without double-charging', () => {
    const result = computePatientPharmacyCoverage({
      careCountry: 'AR',
      currency: 'ARS',
      consultationPriceMinor: 3_800_000,
      activeRequest: {
        requestId: 'req-1',
        status: 'searching',
        careCountry: 'AR',
        cloudflareRoomId: 'cf-room-1',
        searchStartedAt: '2027-01-02T03:00:00.000Z',
        fundedByCredit: true,
        fundingSource: 'patient_wallet',
        paymentApproved: true,
        accessToken: 'jwt-1',
        walletAppliedMinor: 3_800_000,
        externalAmountMinor: 0,
      },
      availableFullCreditsCount: 0,
      availablePartialCreditsMinor: 0,
      walletQuote: {
        ok: true,
        mode: 'external_only',
        currency: 'ARS',
        totalAmountCents: 3_800_000,
        walletAvailableCents: 1_200_000,
        walletLockedCents: 0,
        walletAppliedCents: 0,
        externalAmountCents: 3_800_000,
        remainingWalletCents: 1_200_000,
        reservationId: null,
        reservationStatus: null,
        schemaAvailable: true,
      },
    })

    expect(result).toMatchObject({
      coverage: 'active_paid_request',
      coveredAmountMinor: 3_800_000,
      remainingToPayMinor: 0,
      remainingWalletMinor: 1_200_000,
    })
  })

  it('recognizes full consultation credit when balance covers ARS 38.000', () => {
    const result = computePatientPharmacyCoverage({
      careCountry: 'AR',
      currency: 'ARS',
      consultationPriceMinor: 3_800_000,
      activeRequest: null,
      availableFullCreditsCount: 1,
      availablePartialCreditsMinor: 0,
      walletQuote: null,
    })

    expect(result).toMatchObject({
      coverage: 'consultation_credit_full',
      coveredAmountMinor: 3_800_000,
      remainingToPayMinor: 0,
      availableConsultationCredits: 1,
    })
  })

  it('recognizes full wallet coverage and reports exact remaining balance', () => {
    const result = computePatientPharmacyCoverage({
      careCountry: 'AR',
      currency: 'ARS',
      consultationPriceMinor: 3_800_000,
      activeRequest: null,
      availableFullCreditsCount: 0,
      availablePartialCreditsMinor: 0,
      walletQuote: {
        ok: true,
        mode: 'wallet_full',
        currency: 'ARS',
        totalAmountCents: 3_800_000,
        walletAvailableCents: 5_000_000,
        walletLockedCents: 0,
        walletAppliedCents: 3_800_000,
        externalAmountCents: 0,
        remainingWalletCents: 1_200_000,
        reservationId: null,
        reservationStatus: null,
        schemaAvailable: true,
      },
    })

    expect(result).toMatchObject({
      coverage: 'wallet_full',
      coveredAmountMinor: 3_800_000,
      remainingToPayMinor: 0,
      remainingWalletMinor: 1_200_000,
      walletAvailableMinor: 5_000_000,
    })
  })

  it('recognizes partial wallet coverage and exposes exact remaining difference to pay', () => {
    const result = computePatientPharmacyCoverage({
      careCountry: 'AR',
      currency: 'ARS',
      consultationPriceMinor: 3_800_000,
      activeRequest: null,
      availableFullCreditsCount: 0,
      availablePartialCreditsMinor: 0,
      walletQuote: {
        ok: true,
        mode: 'mixed',
        currency: 'ARS',
        totalAmountCents: 3_800_000,
        walletAvailableCents: 2_000_000,
        walletLockedCents: 0,
        walletAppliedCents: 2_000_000,
        externalAmountCents: 1_800_000,
        remainingWalletCents: 0,
        reservationId: null,
        reservationStatus: null,
        schemaAvailable: true,
      },
    })

    expect(result).toMatchObject({
      coverage: 'wallet_partial',
      coveredAmountMinor: 2_000_000,
      remainingToPayMinor: 1_800_000,
      remainingWalletMinor: 0,
    })
  })

  it('falls back to legacy unconverted partial credits without granting full coverage', () => {
    const result = computePatientPharmacyCoverage({
      careCountry: 'AR',
      currency: 'ARS',
      consultationPriceMinor: 3_800_000,
      activeRequest: null,
      availableFullCreditsCount: 0,
      availablePartialCreditsMinor: 1_500_000,
      walletQuote: null,
    })

    expect(result).toMatchObject({
      coverage: 'wallet_partial',
      coveredAmountMinor: 1_500_000,
      remainingToPayMinor: 2_300_000,
      remainingWalletMinor: 0,
    })
  })

  it('returns none with full tariff when patient has 0 credit and 0 wallet balance', () => {
    const result = computePatientPharmacyCoverage({
      careCountry: 'AR',
      currency: 'ARS',
      consultationPriceMinor: 3_800_000,
      activeRequest: null,
      availableFullCreditsCount: 0,
      availablePartialCreditsMinor: 0,
      walletQuote: {
        ok: true,
        mode: 'external_only',
        currency: 'ARS',
        totalAmountCents: 3_800_000,
        walletAvailableCents: 0,
        walletLockedCents: 0,
        walletAppliedCents: 0,
        externalAmountCents: 3_800_000,
        remainingWalletCents: 0,
        reservationId: null,
        reservationStatus: null,
        schemaAvailable: true,
      },
    })

    expect(result).toMatchObject({
      coverage: 'none',
      coveredAmountMinor: 0,
      remainingToPayMinor: 3_800_000,
      remainingWalletMinor: 0,
    })
  })
})
