import { describe, expect, it } from 'vitest'
import {
  buildProviderWebhookEventId,
  canTransitionPaymentStatus,
  canTransitionSettlementStatus,
  computeCurrencyLedgerBalances,
  evaluatePaymentWebhookTransition,
  evaluateSettlementStep,
  minimizeWebhookPayload,
  type LedgerEntryLike,
} from '../reconciliation-state-machine'

describe('Payment & Settlement Reconciliation State Machines (Ref #1049)', () => {
  describe('Payment lifecycle state machine', () => {
    it('allows valid forward transitions and blocks regressions or exits from terminal states', () => {
      expect(canTransitionPaymentStatus('pending', 'approved')).toBe(true)
      expect(canTransitionPaymentStatus('pending', 'rejected')).toBe(true)
      expect(canTransitionPaymentStatus('pending', 'cancelled')).toBe(true)
      expect(canTransitionPaymentStatus('approved', 'partially_refunded')).toBe(true)
      expect(canTransitionPaymentStatus('approved', 'refunded')).toBe(true)
      expect(canTransitionPaymentStatus('approved', 'charged_back')).toBe(true)
      expect(canTransitionPaymentStatus('partially_refunded', 'refunded')).toBe(true)

      // Regressions and terminal exits must be rejected
      expect(canTransitionPaymentStatus('approved', 'pending')).toBe(false)
      expect(canTransitionPaymentStatus('approved', 'cancelled')).toBe(false)
      expect(canTransitionPaymentStatus('approved', 'rejected')).toBe(false)
      expect(canTransitionPaymentStatus('partially_refunded', 'approved')).toBe(false)
      expect(canTransitionPaymentStatus('refunded', 'approved')).toBe(false)
      expect(canTransitionPaymentStatus('charged_back', 'approved')).toBe(false)
      expect(canTransitionPaymentStatus('refunded', 'pending')).toBe(false)
    })

    it('handles repeated, out-of-order, and conflicting provider webhooks deterministically', () => {
      // Duplicate webhook with same status -> noop_idempotent
      expect(
        evaluatePaymentWebhookTransition({
          currentStatus: 'approved',
          incomingStatus: 'approved',
          currentProviderPaymentId: '991234',
          incomingProviderPaymentId: '991234',
        }),
      ).toEqual({ action: 'noop_idempotent', reason: 'already_in_target_status' })

      // Out-of-order pending arriving after approved -> ignore_out_of_order
      expect(
        evaluatePaymentWebhookTransition({
          currentStatus: 'approved',
          incomingStatus: 'pending',
          currentProviderPaymentId: '991234',
          incomingProviderPaymentId: '991234',
        }),
      ).toEqual({ action: 'ignore_out_of_order', reason: 'disallowed_regression_approved_to_pending' })

      // Out-of-order approved arriving after refunded -> ignore_out_of_order
      expect(
        evaluatePaymentWebhookTransition({
          currentStatus: 'refunded',
          incomingStatus: 'approved',
          currentProviderPaymentId: '991234',
          incomingProviderPaymentId: '991234',
        }),
      ).toEqual({ action: 'ignore_out_of_order', reason: 'terminal_state_refunded' })

      // Different provider payment ID on already confirmed payment -> reject_conflict
      expect(
        evaluatePaymentWebhookTransition({
          currentStatus: 'approved',
          incomingStatus: 'approved',
          currentProviderPaymentId: '991234',
          incomingProviderPaymentId: '999999',
        }),
      ).toEqual({ action: 'reject_conflict', reason: 'provider_payment_id_conflict' })

      // Incremental partial refund -> apply
      expect(
        evaluatePaymentWebhookTransition({
          currentStatus: 'partially_refunded',
          incomingStatus: 'partially_refunded',
          currentProviderPaymentId: '991234',
          incomingProviderPaymentId: '991234',
          currentRefundedCents: 3000,
          incomingRefundedCents: 6000,
        }),
      ).toEqual({ action: 'apply', reason: 'incremental_partial_refund' })
    })
  })

  describe('Settlement lifecycle state machine (resumable without double payout)', () => {
    it('allows pending -> processing -> failed -> processing -> settled and blocks double payouts', () => {
      expect(canTransitionSettlementStatus('pending', 'processing')).toBe(true)
      expect(canTransitionSettlementStatus('processing', 'failed')).toBe(true)
      expect(canTransitionSettlementStatus('failed', 'processing')).toBe(true)
      expect(canTransitionSettlementStatus('processing', 'settled')).toBe(true)
      expect(canTransitionSettlementStatus('settled', 'reversed')).toBe(true)
      expect(canTransitionSettlementStatus('settled', 'processing')).toBe(false)
      expect(canTransitionSettlementStatus('reversed', 'settled')).toBe(false)

      // Mid-settlement failure -> resumable retry -> complete -> idempotent replay -> block 2nd payout
      const start = evaluateSettlementStep({ currentStatus: 'pending', action: 'begin', attemptCount: 0 })
      expect(start).toMatchObject({ allowed: true, nextStatus: 'processing', idempotent: false, resumed: false })

      const failed = evaluateSettlementStep({ currentStatus: 'processing', action: 'fail', attemptCount: 1 })
      expect(failed).toMatchObject({ allowed: true, nextStatus: 'failed' })

      const retry = evaluateSettlementStep({ currentStatus: 'failed', action: 'begin', attemptCount: 1 })
      expect(retry).toMatchObject({ allowed: true, nextStatus: 'processing', resumed: true })

      const settled = evaluateSettlementStep({
        currentStatus: 'processing',
        action: 'complete',
        incomingPayoutReference: 'BANK-REF-01',
        attemptCount: 2,
      })
      expect(settled).toMatchObject({ allowed: true, nextStatus: 'settled', idempotent: false, resumed: true })

      // Idempotent replay with same reference succeeds without paying twice
      const replay = evaluateSettlementStep({
        currentStatus: 'settled',
        action: 'complete',
        currentPayoutReference: 'BANK-REF-01',
        incomingPayoutReference: 'BANK-REF-01',
      })
      expect(replay).toMatchObject({ allowed: true, nextStatus: 'settled', idempotent: true })

      // Attempt to begin again or complete with a different reference is rejected
      expect(evaluateSettlementStep({ currentStatus: 'settled', action: 'begin' })).toEqual({
        allowed: false,
        reason: 'settlement_already_settled',
      })
      expect(
        evaluateSettlementStep({
          currentStatus: 'settled',
          action: 'complete',
          currentPayoutReference: 'BANK-REF-01',
          incomingPayoutReference: 'BANK-REF-02',
        }),
      ).toEqual({
        allowed: false,
        reason: 'settlement_already_settled_with_different_reference',
      })
    })
  })

  describe('Webhook payload minimization & deduplication key', () => {
    it('strips card numbers, emails, CPFs, DNIs, and nested PII while keeping minimal audit fields', () => {
      const sanitized = minimizeWebhookPayload(
        {
          id: '991234',
          type: 'payment',
          action: 'payment.updated',
          status: 'approved',
          currency_id: 'BRL',
          transaction_amount: 150,
          card: { last_four_digits: '4242' },
          email: 'patient@synthetic.invalid',
          cpf: '12345678901',
          dni: '30123456',
          phone: '+5511999999999',
        },
        { dataId: '991234', requestId: 'req-abc-123', paymentType: 'appointment' },
      )

      expect(sanitized).toEqual({
        id: '991234',
        type: 'payment',
        action: 'payment.updated',
        status: 'approved',
        currency_id: 'BRL',
        transaction_amount: 150,
        data_id: '991234',
        request_id: 'req-abc-123',
        payment_type: 'appointment',
      })
      expect(sanitized).not.toHaveProperty('card')
      expect(sanitized).not.toHaveProperty('email')
      expect(sanitized).not.toHaveProperty('cpf')
      expect(sanitized).not.toHaveProperty('dni')
      expect(sanitized).not.toHaveProperty('phone')
    })

    it('builds deterministic deduplication IDs preferring x-request-id', () => {
      expect(
        buildProviderWebhookEventId({
          provider: 'mercadopago',
          requestId: 'req-xyz-1',
          eventType: 'payment',
          dataId: '991234',
        }),
      ).toBe('mercadopago:req-xyz-1:991234')

      expect(
        buildProviderWebhookEventId({
          provider: 'mercadopago',
          requestId: null,
          eventType: 'payment',
          action: 'payment.updated',
          dataId: '991234',
        }),
      ).toBe('mercadopago:payment.updated:991234')
    })
  })

  describe('Integer-cent multi-currency ledger balance', () => {
    it('closes gross - fees - refunds = net independently per currency (ARS and BRL)', () => {
      const entries: LedgerEntryLike[] = [
        // ARS confirmed payment: 25,000.00 ARS = 2500000 cents, 18% fee = 450000, net = 2050000
        { payment_id: 'p-ar-1', currency: 'ARS', entry_type: 'payment_gross', amount_cents: 2500000 },
        { payment_id: 'p-ar-1', currency: 'ARS', entry_type: 'platform_fee', amount_cents: 450000 },
        { payment_id: 'p-ar-1', currency: 'ARS', entry_type: 'settlement_accrual', amount_cents: 2050000 },
        { payment_id: 'p-ar-1', currency: 'ARS', entry_type: 'settlement_payout', amount_cents: 2050000 },

        // BRL confirmed payment: 150.00 BRL = 15000 cents, 18% fee = 2700, processor fee = 300, net = 12000
        { payment_id: 'p-br-1', currency: 'BRL', entry_type: 'payment_gross', amount_cents: 15000 },
        { payment_id: 'p-br-1', currency: 'BRL', entry_type: 'platform_fee', amount_cents: 2700 },
        { payment_id: 'p-br-1', currency: 'BRL', entry_type: 'processor_fee', amount_cents: 300 },
        { payment_id: 'p-br-1', currency: 'BRL', entry_type: 'settlement_accrual', amount_cents: 12000 },

        // BRL refunded payment: 100.00 BRL = 10000 cents, fee = 1800, accrual = 8200, all compensated
        { payment_id: 'p-br-2', currency: 'BRL', entry_type: 'payment_gross', amount_cents: 10000 },
        { payment_id: 'p-br-2', currency: 'BRL', entry_type: 'platform_fee', amount_cents: 1800 },
        { payment_id: 'p-br-2', currency: 'BRL', entry_type: 'settlement_accrual', amount_cents: 8200 },
        { payment_id: 'p-br-2', currency: 'BRL', entry_type: 'refund_gross', amount_cents: 10000 },
        { payment_id: 'p-br-2', currency: 'BRL', entry_type: 'refund_fee_reversal', amount_cents: 1800 },
        {
          payment_id: 'p-br-2',
          currency: 'BRL',
          entry_type: 'adjustment_compensating',
          amount_cents: 8200,
          metadata: { reason: 'full_refund_settlement_reversal' },
        },
      ]

      const balances = computeCurrencyLedgerBalances(entries)

      expect(balances.ARS).toEqual({
        currency: 'ARS',
        grossCents: 2500000,
        platformFeeCents: 450000,
        processorFeeCents: 0,
        partnerCommissionCents: 0,
        totalFeesCents: 450000,
        refundedCents: 0,
        chargebackCents: 0,
        netCents: 2050000,
        accruedNetCents: 2050000,
        paidOutCents: 2050000,
        reconciliationDeltaCents: 0,
        balanced: true,
      })

      expect(balances.BRL).toEqual({
        currency: 'BRL',
        grossCents: 25000,
        platformFeeCents: 2700,
        processorFeeCents: 300,
        partnerCommissionCents: 0,
        totalFeesCents: 3000,
        refundedCents: 10000,
        chargebackCents: 0,
        netCents: 12000,
        accruedNetCents: 12000,
        paidOutCents: 0,
        reconciliationDeltaCents: 0,
        balanced: true,
      })
    })

    it('rejects non-integer (float) monetary amounts fail-closed', () => {
      expect(() =>
        computeCurrencyLedgerBalances([
          { payment_id: 'p-float', currency: 'BRL', entry_type: 'payment_gross', amount_cents: 150.5 },
        ]),
      ).toThrow('invalid_ledger_entry_amount_cents')
    })
  })
})
