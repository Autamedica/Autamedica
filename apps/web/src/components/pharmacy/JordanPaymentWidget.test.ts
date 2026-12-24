import { describe, expect, it } from 'vitest'
import { ApiError } from '@/lib/api-client'
import { formatPaymentError, safePaymentErrorCode } from './JordanPaymentWidget'

describe('safePaymentErrorCode', () => {
  it('passes through distinguishable API codes', () => {
    expect(safePaymentErrorCode(
      new ApiError('no_doctors_available_now', 409),
      'checkout_create_failed',
    )).toBe('no_doctors_available_now')
    expect(safePaymentErrorCode(
      new ApiError('Conflict', 409, 'no_doctors_available_now'),
      'checkout_create_failed',
    )).toBe('no_doctors_available_now')
  })

  it('collapses raw provider text to a safe fallback', () => {
    expect(safePaymentErrorCode(
      new Error('card declined for sensitive reason'),
      'bricks_submit_failed',
    )).toBe('bricks_submit_failed')
    expect(safePaymentErrorCode(
      new ApiError('Gateway exploded', 502),
      'checkout_create_failed',
    )).toBe('checkout_http_502')
  })

  it('formats the visible code', () => {
    expect(formatPaymentError('No pudimos abrir Mercado Pago.', 'bricks_public_key_missing'))
      .toBe('No pudimos abrir Mercado Pago. (Código: bricks_public_key_missing)')
  })
})
