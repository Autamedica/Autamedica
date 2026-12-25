import { describe, it, expect } from 'vitest'
import { patientErrorMessage } from './patient-errors'
import { getI18n } from './index'

describe('patientErrorMessage', () => {
  it.each(['es', 'pt'] as const)('shows a readable reason for cancellation rules (%s)', (locale) => {
    for (const reason of [
      'appointment_not_cancellable',
      'appointment_already_started',
      'appointment_cancellation_forbidden',
    ]) {
      const message = patientErrorMessage(new Error(reason), locale, 'fallback')
      expect(message).not.toBe('fallback')
      expect(message).not.toContain('_')
    }
  })

  it.each(['es', 'pt'] as const)('uses the rate-limit copy for HTTP 429 (%s)', (locale) => {
    const error = Object.assign(new Error('Too many requests'), { status: 429 })

    expect(patientErrorMessage(error, locale, 'fallback')).toBe(getI18n(locale).dict.patientPortal.errors.limited)
  })

  it('keeps the fallback for unrecognised reasons', () => {
    expect(patientErrorMessage(new Error('boom'), 'es', 'fallback')).toBe('fallback')
  })
})
