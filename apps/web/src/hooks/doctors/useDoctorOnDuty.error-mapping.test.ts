import { describe, it, expect } from 'vitest'
import { mapDoctorOnDutyError } from './useDoctorOnDuty'

const FALLBACK = {
  br: 'Nao foi possivel atualizar o radar de plantao',
  ar: 'No se pudo actualizar el radar de guardia',
}

describe('mapDoctorOnDutyError', () => {
  it('maps doctor_pending_clinical_approval to localized BR message and blocks toggle', () => {
    const mapped = mapDoctorOnDutyError(
      new Error('doctor_pending_clinical_approval'),
      'BR',
      FALLBACK,
    )

    expect(mapped.blockedReason).toBe('pending_approval')
    expect(mapped.message).toContain('verificação')
    expect(mapped.message).not.toContain('doctor_pending_clinical_approval')
  })

  it('maps doctor_duty_change_not_authorized to localized AR message and blocks toggle', () => {
    const mapped = mapDoctorOnDutyError(
      new Error('doctor_duty_change_not_authorized'),
      'AR',
      FALLBACK,
    )

    expect(mapped.blockedReason).toBe('not_authorized')
    expect(mapped.message).toContain('habilitada')
    expect(mapped.message).not.toContain('doctor_duty_change_not_authorized')
  })

  it('maps care_country_credential_required to localized BR message and blocks toggle', () => {
    const mapped = mapDoctorOnDutyError(
      new Error('care_country_credential_required'),
      'BR',
      FALLBACK,
    )

    expect(mapped.blockedReason).toBe('country_required')
    expect(mapped.message).toContain('CRM')
  })

  it('never leaks arbitrary snake_case backend codes to clinicians', () => {
    const mapped = mapDoctorOnDutyError(new Error('unexpected_rls_failure'), 'AR', FALLBACK)

    expect(mapped.blockedReason).toBeNull()
    expect(mapped.message).toBe(FALLBACK.ar)
  })
})
