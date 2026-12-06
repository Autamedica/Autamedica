import { describe, it, expect } from 'vitest'
import {
  resolveDoctorCareCountry,
  isBrazilianDoctorProfile,
  getDoctorPortalLocale,
  getDoctorUfBrazil,
  getDoctorLicenseNumber,
} from './doctor-jurisdiction'

describe('doctor-jurisdiction helpers (QA2 C13)', () => {
  it('resolves BR from camelCase toCamel() output returned by doctorsRepo', () => {
    const doctor = {
      careCountry: 'BR',
      licenseType: 'CRM',
      ufBrazil: 'SP',
      licenseNumber: '965432',
    }

    expect(resolveDoctorCareCountry(doctor)).toBe('BR')
    expect(isBrazilianDoctorProfile(doctor)).toBe(true)
    expect(getDoctorPortalLocale(doctor)).toBe('pt-BR')
    expect(getDoctorUfBrazil(doctor)).toBe('SP')
    expect(getDoctorLicenseNumber(doctor)).toBe('965432')
  })

  it('resolves BR from snake_case raw database rows', () => {
    const doctor = {
      care_country: 'br',
      uf_brazil: 'rj',
      license_number: '112233',
    }

    expect(resolveDoctorCareCountry(doctor)).toBe('BR')
    expect(isBrazilianDoctorProfile(doctor)).toBe(true)
    expect(getDoctorPortalLocale(doctor)).toBe('pt-BR')
    expect(getDoctorUfBrazil(doctor)).toBe('RJ')
    expect(getDoctorLicenseNumber(doctor)).toBe('112233')
  })

  it('infers BR from CRM/UF when careCountry is omitted', () => {
    expect(resolveDoctorCareCountry({ licenseType: 'CRM' })).toBe('BR')
    expect(resolveDoctorCareCountry({ ufBrazil: 'BA' })).toBe('BR')
    expect(resolveDoctorCareCountry({ licenseNumber: 'CRM-SP 965432' })).toBe('BR')
  })

  it('resolves AR and defaults portal locale to es-AR for Argentine doctors', () => {
    const doctor = {
      careCountry: 'AR',
      licenseType: 'MN',
      licenseNumber: '123456',
    }

    expect(resolveDoctorCareCountry(doctor)).toBe('AR')
    expect(isBrazilianDoctorProfile(doctor)).toBe(false)
    expect(getDoctorPortalLocale(doctor)).toBe('es-AR')
    expect(getDoctorUfBrazil(doctor)).toBeNull()
  })

  it('handles null and empty objects safely', () => {
    expect(resolveDoctorCareCountry(null)).toBeNull()
    expect(isBrazilianDoctorProfile(undefined)).toBe(false)
    expect(getDoctorPortalLocale(null)).toBe('es-AR')
  })
})
