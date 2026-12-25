import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import {
  ARGENTINA_MERCADOPAGO_BROKER_BASE_URL,
  ARGENTINA_MERCADOPAGO_BROKER_PATH,
  ARGENTINA_MERCADOPAGO_BROKER_URL,
  getBrazilWebMercadoPagoToken,
  getMercadoPagoMarketToken,
  normalizeWalletTopupReturnOrigin,
  resolveBillingCurrency,
  resolveMercadoPagoMarketExecution,
  resolveWalletTopupBoundary,
} from './billing-currency'

describe('resolveBillingCurrency', () => {
  it('selects the persisted market even with a foreign document', () => {
    expect(resolveBillingCurrency({ patientCareCountry: 'br', patientDni: '12345678' })).toEqual({ ok: true, currency: 'BRL' })
    expect(resolveBillingCurrency({ patientCareCountry: 'AR', patientCpf: '12345678909' })).toEqual({ ok: true, currency: 'ARS' })
  })

  it('never derives the market from identity or ledger', () => {
    for (const evidence of [{ patientDni: '12345678' }, { patientCpf: '12345678909' }, { walletCurrency: 'ARS' }, {}]) {
      expect(resolveBillingCurrency(evidence)).toEqual({ ok: false, error: 'billing_currency_unresolved' })
    }
  })

  it.each([['AR', 'BRL'], ['BR', 'ARS']])('rejects %s funding from a %s wallet', (patientCareCountry, walletCurrency) => {
    expect(resolveBillingCurrency({ patientCareCountry, walletCurrency })).toEqual({ ok: false, error: 'billing_currency_conflict' })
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

describe('resolveMercadoPagoMarketExecution (unified immediate attention, appointments & wallet)', () => {
  it('resolves AR and ARS identically to the autamedica-companies MLA broker using GUEST_TOKEN_SECRET', () => {
    const arByCountry = resolveMercadoPagoMarketExecution('AR')
    const arByCurrency = resolveMercadoPagoMarketExecution('ars')
    const expected = {
      ok: true,
      market: 'AR',
      currency: 'ARS',
      boundary: 'argentina_company_broker_mla',
      credentialOwner: 'autamedica-companies',
      secretName: 'GUEST_TOKEN_SECRET',
      brokerBaseUrl: ARGENTINA_MERCADOPAGO_BROKER_BASE_URL,
      brokerPath: ARGENTINA_MERCADOPAGO_BROKER_PATH,
      brokerUrl: ARGENTINA_MERCADOPAGO_BROKER_URL,
    }

    expect(arByCountry).toEqual(expected)
    expect(arByCurrency).toEqual(expected)
    expect(arByCountry).toEqual(arByCurrency)
  })

  it('resolves BR and BRL identically to the autamedica-web MLB token path', () => {
    const brByCountry = resolveMercadoPagoMarketExecution('BR')
    const brByCurrency = resolveMercadoPagoMarketExecution('brl')
    const expected = {
      ok: true,
      market: 'BR',
      currency: 'BRL',
      boundary: 'brazil_web_mlb',
      credentialOwner: 'autamedica-web',
      secretName: 'MERCADOPAGO_ACCESS_TOKEN',
      tokenSecretCandidates: ['MERCADOPAGO_ACCESS_TOKEN_BR', 'MERCADOPAGO_ACCESS_TOKEN'],
    }

    expect(brByCountry).toEqual(expected)
    expect(brByCurrency).toEqual(expected)
    expect(brByCountry).toEqual(brByCurrency)
  })

  it.each(['UY', 'USD', 'CLP', '', '   ', null, undefined])(
    'fails closed with actionable error for unknown market %s',
    (unknownMarket) => {
      expect(resolveMercadoPagoMarketExecution(unknownMarket)).toEqual({
        ok: false,
        error: 'mercadopago_market_unsupported',
      })
    },
  )

  it('keeps immediate attention, web appointments, and Edge appointments/wallet aligned on the same AR/BR mapping', () => {
    const immediateAttentionCreate = readFileSync(
      path.resolve(__dirname, '../../pages/api/pharmacy/dispatch/payment/create.ts'),
      'utf8',
    )
    const immediateAttentionStatus = readFileSync(
      path.resolve(__dirname, '../../pages/api/pharmacy/dispatch/payment/status.ts'),
      'utf8',
    )
    const webAppointmentsService = readFileSync(
      path.resolve(__dirname, './services/appointment-payments.service.ts'),
      'utf8',
    )
    const edgeSharedResolver = readFileSync(
      path.resolve(__dirname, '../../../../../supabase/functions/_shared/mercadopago-market-token.ts'),
      'utf8',
    )
    const edgeAppointmentPayment = readFileSync(
      path.resolve(__dirname, '../../../../../supabase/functions/create-appointment-payment/index.ts'),
      'utf8',
    )
    const edgeWalletTopup = readFileSync(
      path.resolve(__dirname, '../../../../../supabase/functions/patients-wallet-topup/index.ts'),
      'utf8',
    )

    for (const source of [
      immediateAttentionCreate,
      immediateAttentionStatus,
      webAppointmentsService,
      edgeAppointmentPayment,
      edgeWalletTopup,
    ]) {
      expect(source).toContain('resolveMercadoPagoMarketExecution')
      expect(source).toContain('argentina_company_broker_mla')
    }

    // Both Web and Edge shared resolvers point AR to the exact same companies broker + signing secret.
    expect(edgeSharedResolver).toContain("ARGENTINA_MERCADOPAGO_BROKER_BASE_URL = 'https://empresa.autamedica.com'")
    expect(edgeSharedResolver).toContain("ARGENTINA_MERCADOPAGO_BROKER_PATH = '/api/ops/mercadopago/argentina-broker'")
    expect(edgeSharedResolver).toContain("secretName: 'GUEST_TOKEN_SECRET'")
    expect(edgeSharedResolver).toContain("error: 'mercadopago_market_unsupported'")

    // Edge appointment and wallet checkouts route AR through the companies broker, never direct AR Edge token.
    expect(edgeAppointmentPayment).toContain("action: 'create_appointment_preference'")
    expect(edgeWalletTopup).toContain("action: 'create_wallet_topup_preference'")
  })
})
