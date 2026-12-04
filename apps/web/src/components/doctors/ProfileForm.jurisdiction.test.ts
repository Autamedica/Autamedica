import { describe, it, expect } from 'vitest'
import {
  buildDoctorSpecialtyOptions,
  resolveDoctorProfileJurisdiction,
} from './ProfileForm'

describe('ProfileForm jurisdiction and specialty resolution', () => {
  it('resolves a Brazilian doctor with care_country=BR and CRM-BA license to brasil/BA', () => {
    const resolved = resolveDoctorProfileJurisdiction({
      care_country: 'BR',
      license_number: 'CRM-BA 123456',
      enrollment_jurisdiction: null,
    })

    expect(resolved.country).toBe('brasil')
    expect(resolved.ufBrazil).toBe('BA')
    expect(resolved.province).toBe('')
  })

  it('resolves a Brazilian doctor from explicit uf_brazil even without enrollment_jurisdiction', () => {
    const resolved = resolveDoctorProfileJurisdiction({
      careCountry: 'BR',
      ufBrazil: 'SP',
      licenseType: 'CRM',
    })

    expect(resolved.country).toBe('brasil')
    expect(resolved.ufBrazil).toBe('SP')
  })

  it('resolves an Argentine doctor with Buenos Aires jurisdiction to argentina', () => {
    const resolved = resolveDoctorProfileJurisdiction({
      care_country: 'AR',
      enrollment_jurisdiction: 'Buenos Aires',
    })

    expect(resolved.country).toBe('argentina')
    expect(resolved.province).toBe('Buenos Aires')
    expect(resolved.ufBrazil).toBe('')
  })

  it('includes Clínica Médica and preserves any saved custom specialty', () => {
    const baseOptions = buildDoctorSpecialtyOptions('Clínica Médica')
    expect(baseOptions).toContain('Clínica Médica')

    const customOptions = buildDoctorSpecialtyOptions('Medicina de Família e Comunidade')
    expect(customOptions[0]).toBe('Medicina de Família e Comunidade')
    expect(customOptions).toContain('Clínica Médica')
  })
})
