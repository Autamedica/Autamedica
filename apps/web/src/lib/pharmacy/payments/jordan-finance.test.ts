import { describe, expect, it } from 'vitest'
import {
  getJordanProviderFeeMinor,
  normalizeJordanProviderStatus,
  type JordanMercadoPagoPayment,
} from './jordan-finance'

describe('Jordan provider payment normalization', () => {
  it.each([
    ['approved', 'approved'],
    ['pending', 'pending'],
    ['in_process', 'pending'],
    ['authorized', 'pending'],
    ['pending_contingency', 'pending'],
    ['rejected', 'rejected'],
    ['cancelled', 'cancelled'],
    ['canceled', 'cancelled'],
    ['expired', 'expired'],
    ['refunded', 'under_review'],
    ['charged_back', 'under_review'],
    ['in_mediation', 'under_review'],
    ['unknown_provider_status', 'under_review'],
  ])('maps %s to %s', (providerStatus, expected) => {
    expect(normalizeJordanProviderStatus(providerStatus)).toBe(expected)
  })
})

describe('Jordan provider processing fee', () => {
  it('sums the provider fee details in minor units', () => {
    const payment: JordanMercadoPagoPayment = {
      id: '123', status: 'approved', transaction_amount: 79, currency_id: 'BRL',
      fee_details: [{ amount: 2.1 }, { amount: 0.4 }],
    }
    expect(getJordanProviderFeeMinor(payment)).toBe(250)
  })

  it('uses gross minus net received when fee details are absent', () => {
    const payment: JordanMercadoPagoPayment = {
      id: '123', status: 'approved', transaction_amount: 79, currency_id: 'BRL',
      transaction_details: { net_received_amount: 76.5 },
    }
    expect(getJordanProviderFeeMinor(payment)).toBe(250)
  })

  it('does not invent a fee when Mercado Pago does not expose it', () => {
    const payment: JordanMercadoPagoPayment = {
      id: '123', status: 'pending', transaction_amount: 79, currency_id: 'BRL',
    }
    expect(getJordanProviderFeeMinor(payment)).toBeNull()
  })

  it('rejects malformed or negative fee details', () => {
    const payment: JordanMercadoPagoPayment = {
      id: '123', status: 'approved', transaction_amount: 79, currency_id: 'BRL',
      fee_details: [{ amount: -1 }],
    }
    expect(getJordanProviderFeeMinor(payment)).toBeNull()
  })
})
