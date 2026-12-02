import { describe, expect, it, vi } from 'vitest'
import {
  getBrazilWebMercadoPagoToken,
  getMercadoPagoMarketToken,
  normalizeWalletTopupReturnOrigin,
  resolveBillingCurrency,
  resolveWalletTopupBoundary,
} from './billing-currency'

describe('resolveBillingCurrency', () => {
  it('resolves BRL from CPF or BR care_country', () => {
    expect(resolveBillingCurrency({ patientCpf: '12345678901' })).toEqual({
      ok: true,
      currency: 'BRL',
    })
    expect(resolveBillingCurrency({ patientCareCountry: 'br' })).toEqual({
      ok: true,
      currency: 'BRL',
    })
  })

  it('resolves ARS from DNI or AR care_country', () => {
    expect(resolveBillingCurrency({ patientDni: '35123456' })).toEqual({
      ok: true,
      currency: 'ARS',
    })
    expect(resolveBillingCurrency({ patientCareCountry: 'AR' })).toEqual({
      ok: true,
      currency: 'ARS',
    })
  })

  it('gives precedence to stored walletCurrency', () => {
    expect(
      resolveBillingCurrency({
        walletCurrency: 'BRL',
        patientCareCountry: 'AR',
      }),
    ).toEqual({
      ok: true,
      currency: 'BRL',
    })
  })

  it('returns billing_currency_conflict on contradictory BR/AR evidence', () => {
    expect(
      resolveBillingCurrency({
        patientCpf: '12345678901',
        patientDni: '35123456',
      }),
    ).toEqual({
      ok: false,
      error: 'billing_currency_conflict',
    })
    expect(
      resolveBillingCurrency({
        patientCareCountry: 'BR',
        patientDni: '35123456',
      }),
    ).toEqual({
      ok: false,
      error: 'billing_currency_conflict',
    })
  })

  it('returns billing_currency_unresolved when no country or document evidence exists', () => {
    expect(resolveBillingCurrency({})).toEqual({
      ok: false,
      error: 'billing_currency_unresolved',
    })
  })
})

describe('resolveWalletTopupBoundary', () => {
  it('routes BRL to Web MLB and ARS to the Companies MLA broker', () => {
    expect(resolveWalletTopupBoundary('BRL')).toBe('brazil_web_mlb')
    expect(resolveWalletTopupBoundary('ARS')).toBe('argentina_company_broker_mla')
  })
})

describe('normalizeWalletTopupReturnOrigin', () => {
  it('allows only AutaMedica patient/web origins and falls back to paciente.autamedica.com', () => {
    expect(normalizeWalletTopupReturnOrigin('https://paciente.autamedica.com/api/patients/wallet/topup')).toBe(
      'https://paciente.autamedica.com',
    )
    expect(normalizeWalletTopupReturnOrigin('https://www.autamedica.com')).toBe(
      'https://www.autamedica.com',
    )
    expect(normalizeWalletTopupReturnOrigin('https://evil.example.com')).toBe(
      'https://paciente.autamedica.com',
    )
    expect(normalizeWalletTopupReturnOrigin(undefined)).toBe('https://paciente.autamedica.com')
  })
})

describe('getBrazilWebMercadoPagoToken & getMercadoPagoMarketToken', () => {
  it('uses MERCADOPAGO_ACCESS_TOKEN (MLB) in Web/Patients for BRL without requiring _BR suffix', () => {
    const prodWebEnv = {
      MERCADOPAGO_ACCESS_TOKEN: 'mlb-prod-token',
    } as Record<string, string>

    expect(getBrazilWebMercadoPagoToken((name) => prodWebEnv[name])).toBe('mlb-prod-token')
    expect(getMercadoPagoMarketToken('BRL', (name) => prodWebEnv[name])).toBe('mlb-prod-token')

    const explicitBrEnv = {
      MERCADOPAGO_ACCESS_TOKEN: 'mlb-prod-token',
      MERCADOPAGO_ACCESS_TOKEN_BR: 'mlb-explicit-br-token',
    } as Record<string, string>
    expect(getMercadoPagoMarketToken('BRL', (name) => explicitBrEnv[name])).toBe('mlb-explicit-br-token')
  })

  it('never reads any Argentine credential from Web/Patients environment for ARS', () => {
    const readSecret = vi.fn((name: string) => {
      const env: Record<string, string> = {
        MERCADOPAGO_ACCESS_TOKEN: 'mlb-prod-token',
        MERCADOPAGO_ACCESS_TOKEN_AR: 'should-never-exist-on-web',
      }
      return env[name]
    })

    expect(getMercadoPagoMarketToken('ARS', readSecret)).toBeNull()
    expect(readSecret).not.toHaveBeenCalled()
  })
})
