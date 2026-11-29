import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  classifyVerifiedPharmacyPayment, reconcilePharmacyProviderPayment, GENERAL_PHARMACY_BR_PRICE_CENTS,
  JORDAN_REFERRAL_CENTS, JORDAN_DOCTOR_FEE_CENTS, JORDAN_PRE_COST_MARGIN_CENTS,
  type LocalPharmacyPayment, type VerifiedPharmacyProviderPayment,
} from './referral-finance'

const REQUEST = '11111111-1111-4111-8111-111111111111'
const local: LocalPharmacyPayment = {
  id: '22222222-2222-4222-8222-222222222222',
  dispatch_request_id: REQUEST,
  provider_payment_id: null,
  amount_minor: GENERAL_PHARMACY_BR_PRICE_CENTS,
  currency: 'BRL',
  provider: 'mercadopago',
  status: 'pending',
}
const approved: VerifiedPharmacyProviderPayment = {
  id: '123456789012',
  status: 'approved',
  transaction_amount: 79,
  currency_id: 'BRL',
  external_reference: `pharm:${REQUEST}`,
  date_approved: '2026-11-04T12:00:00Z',
  metadata: { payment_type: 'pharmacy_consultation', dispatch_id: REQUEST },
}

describe('Jordan commercial payment proof', () => {
  it('fixes the proposed accounting amount at R$10 and checkout at R$79', () => {
    expect(GENERAL_PHARMACY_BR_PRICE_CENTS).toBe(7900)
    expect(JORDAN_REFERRAL_CENTS).toBe(1000)
    expect(JORDAN_DOCTOR_FEE_CENTS).toBe(4000)
    expect(JORDAN_PRE_COST_MARGIN_CENTS).toBe(2900)
  })
  it('accepts only PSP-approved payments with a date and exact dispatch ID', () => {
    expect(classifyVerifiedPharmacyPayment(local, approved)).toBe('approved')
    expect(classifyVerifiedPharmacyPayment(local, { ...approved, date_approved: null })).toBeNull()
    expect(classifyVerifiedPharmacyPayment(local, { ...approved, status: 'pending' })).toBe('pending')
  })
  it('rejects wrong currency, amount, metadata, reference and provider ID', () => {
    expect(classifyVerifiedPharmacyPayment(local, { ...approved, currency_id: 'ARS' })).toBeNull()
    expect(classifyVerifiedPharmacyPayment(local, { ...approved, transaction_amount: 78 })).toBeNull()
    expect(classifyVerifiedPharmacyPayment(local, { ...approved, external_reference: 'pharm:someone-else' })).toBeNull()
    expect(classifyVerifiedPharmacyPayment(local, { ...approved, metadata: { payment_type: 'pharmacy_consultation', dispatch_id: 'another' } })).toBeNull()
    expect(classifyVerifiedPharmacyPayment({ ...local, provider_payment_id: 'different' }, approved)).toBeNull()
    expect(classifyVerifiedPharmacyPayment(local, { ...approved, id: 'fake-non-numeric-id' })).toBeNull()
  })
  it('accepts a verified Argentina checkout in ARS without applying the Brazil tariff', () => {
    const argentinaLocal = { ...local, amount_minor: 1500000, currency: 'ARS' }
    const argentinaPayment = { ...approved, transaction_amount: 15000, currency_id: 'ARS' }
    expect(classifyVerifiedPharmacyPayment(argentinaLocal, argentinaPayment)).toBe('approved')
    expect(classifyVerifiedPharmacyPayment(argentinaLocal, { ...argentinaPayment, currency_id: 'BRL' })).toBeNull()
    expect(classifyVerifiedPharmacyPayment(argentinaLocal, { ...argentinaPayment, transaction_amount: 79 })).toBeNull()
  })
  it('reconciles a late approved Mercado Pago event after a local failed checkout', async () => {
    let updatePayload: Record<string, unknown> | null = null
    let allowedStatuses: string[] = []
    type ReconcileQuery = {
      select: () => ReconcileQuery
      eq: (_column: string, _value: string) => ReconcileQuery
      maybeSingle: () => Promise<{ data: LocalPharmacyPayment; error: null }>
      update: (payload: Record<string, unknown>) => ReconcileQuery
      in: (_column: string, values: string[]) => Promise<{ error: null }>
    }
    const query = {} as ReconcileQuery
    query.select = () => query
    query.eq = () => query
    query.maybeSingle = async () => ({
      data: { ...local, status: 'failed' },
      error: null,
    })
    query.update = (payload: Record<string, unknown>) => {
      updatePayload = payload
      return query
    }
    query.in = async (_column: string, values: string[]) => {
      allowedStatuses = values
      return { error: null }
    }
    const admin = { from: () => query } as unknown as SupabaseClient

    const result = await reconcilePharmacyProviderPayment(admin, approved)

    expect(result.handled).toBe(true)
    expect(updatePayload).toEqual(expect.objectContaining({ status: 'approved' }))
    expect(allowedStatuses).toContain('failed')
  })
  it('keeps full refund, partial refund and chargeback as separate financial states', () => {
    expect(classifyVerifiedPharmacyPayment(local, { ...approved, status: 'refunded', transaction_amount_refunded: 79 })).toBe('refunded')
    expect(classifyVerifiedPharmacyPayment(local, { ...approved, transaction_amount_refunded: 10 })).toBe('partially_refunded')
    expect(classifyVerifiedPharmacyPayment(local, { ...approved, status_detail: 'partially_refunded' })).toBe('partially_refunded')
    expect(classifyVerifiedPharmacyPayment(local, { ...approved, status: 'charged_back' })).toBe('charged_back')
  })
  it('does not award pending, rejected or cancelled payments', () => {
    expect(classifyVerifiedPharmacyPayment(local, { ...approved, status: 'pending' })).toBe('pending')
    expect(classifyVerifiedPharmacyPayment(local, { ...approved, status: 'rejected' })).toBe('rejected')
    expect(classifyVerifiedPharmacyPayment(local, { ...approved, status: 'cancelled' })).toBe('cancelled')
    expect(classifyVerifiedPharmacyPayment(local, { ...approved, status: 'whatever' })).toBeNull()
  })
})
