import { describe, expect, it } from 'vitest'
import { assertPharmacyDispatchRefundCountrySupported, isPharmacyDispatchRefundEligible } from './refunds'

const cancelledUnassigned = {
  status: 'cancelled',
  assigned_doctor_id: null,
  call_id: null,
  call_started_at: null,
}

describe('pharmacy dispatch refund country governance', () => {
  it('allows Brazil and rejects Argentina until its broker has separate authorization', () => {
    expect(() => assertPharmacyDispatchRefundCountrySupported('BR')).not.toThrow()
    expect(() => assertPharmacyDispatchRefundCountrySupported('AR'))
      .toThrow('pharmacy_refund_argentina_requires_separate_authorization')
  })

  it('rejects countries outside the supported payment rails', () => {
    expect(() => assertPharmacyDispatchRefundCountrySupported('UY'))
      .toThrow('pharmacy_refund_country_unsupported')
  })
})

describe('pharmacy dispatch refund eligibility', () => {
  it('allows only cancelled/expired requests that never had an assignment or call', () => {
    expect(isPharmacyDispatchRefundEligible(cancelledUnassigned)).toBe(true)
    expect(isPharmacyDispatchRefundEligible({ ...cancelledUnassigned, status: 'expired' })).toBe(true)
  })

  it('rejects requests outside the terminal pre-assignment cancellation states', () => {
    for (const status of ['searching', 'matched', 'in_call', 'completed', 'rejected']) {
      expect(isPharmacyDispatchRefundEligible({ ...cancelledUnassigned, status })).toBe(false)
    }
  })

  it('rejects cancellation after a doctor assignment even if the call has not started', () => {
    expect(isPharmacyDispatchRefundEligible({
      ...cancelledUnassigned,
      assigned_doctor_id: '11111111-1111-4111-8111-111111111111',
    })).toBe(false)
  })

  it('rejects cancellation after a call was created or started', () => {
    expect(isPharmacyDispatchRefundEligible({ ...cancelledUnassigned, call_id: 'call-123' })).toBe(false)
    expect(isPharmacyDispatchRefundEligible({
      ...cancelledUnassigned,
      call_started_at: '2026-11-29T12:00:00.000Z',
    })).toBe(false)
  })
})
