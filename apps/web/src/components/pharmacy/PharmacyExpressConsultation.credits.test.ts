// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { PharmacyExpressConsultation } from './PharmacyExpressConsultation'
import type { PatientPharmacySessionCreditState } from '@/lib/pharmacy/patient-credit-recognition'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const mockFetchApi = vi.fn()
const mockRpc = vi.fn()
const mockGetUser = vi.fn()

vi.mock('@/lib/api-client', () => ({
  fetchApi: (...args: unknown[]) => mockFetchApi(...args),
}))

vi.mock('@/lib/supabase-browser', () => ({
  getBrowserSupabaseClient: () => ({
    rpc: (...args: unknown[]) => mockRpc(...args),
    auth: {
      getUser: () => mockGetUser(),
    },
  }),
}))

vi.mock('@/components/calls/GuestCallPage', () => ({
  default: () => React.createElement('div', { 'data-testid': 'guest-call-page' }),
}))

vi.mock('./JordanPaymentWidget', () => ({
  JordanPaymentWidget: () => React.createElement('div', { 'data-testid': 'jordan-payment-widget' }),
}))

vi.mock('./LiveMedicalPresenceRadar', () => ({
  LiveMedicalPresenceRadar: () => React.createElement('div', { 'data-testid': 'presence-radar' }),
}))

const PRICING_AR = {
  AR: {
    currency: 'ARS' as const,
    consultation_price_minor: 3_800_000,
    doctor_fee_minor: 1_500_000,
    partner_commission_minor: 200_000,
    require_payment_before_dispatch: true,
  },
}

function makeCreditState(
  overrides: Partial<PatientPharmacySessionCreditState> = {},
): PatientPharmacySessionCreditState {
  return {
    authenticated: true,
    careCountry: 'AR',
    currency: 'ARS',
    consultationPriceMinor: 3_800_000,
    coverage: 'wallet_full',
    coveredAmountMinor: 3_800_000,
    remainingToPayMinor: 0,
    remainingWalletMinor: 1_200_000,
    walletAvailableMinor: 5_000_000,
    walletLockedMinor: 0,
    availableConsultationCredits: 0,
    activeRequest: null,
    prefill: {
      dni: '38123456',
      name: 'Paciente QA',
      phone: '+5491122334455',
      genderCode: 'F',
    },
    ...overrides,
  }
}

async function flushMicrotasks() {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  })
}

describe('PharmacyExpressConsultation authenticated credit recognition (Issue #1572)', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    vi.clearAllMocks()
    window.sessionStorage.clear()
    window.localStorage.clear()
    mockRpc.mockResolvedValue({ data: 2, error: null })
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-ar-1' } } })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => {
      root.unmount()
    })
    document.body.removeChild(container)
  })

  it('recognizes full ARS 38.000 credit for logged-in patient, hides Ya pagué and DNI/WhatsApp, and enters queue idempotently on double-click', async () => {
    let resolveDispatch!: (value: unknown) => void
    const dispatchPromise = new Promise((resolve) => {
      resolveDispatch = resolve
    })

    mockFetchApi.mockImplementation((url: string) => {
      if (url === '/api/pharmacy/dispatch/session-state') {
        return Promise.resolve(makeCreditState())
      }
      if (url === '/api/pharmacy/dispatch/request') {
        return dispatchPromise
      }
      if (url.startsWith('/api/pharmacy/dispatch/req-wallet-1')) {
        return Promise.resolve({
          request: {
            id: 'req-wallet-1',
            status: 'searching',
            care_country: 'AR',
            cloudflare_room_id: 'cf-room-wallet-1',
            search_started_at: '2027-01-02T03:05:00.000Z',
            payment_funding_source: 'patient_wallet',
            patient_name: 'Paciente QA',
          },
          doctor: null,
        })
      }
      return Promise.resolve({})
    })

    await act(async () => {
      root.render(
        React.createElement(PharmacyExpressConsultation, {
          initialCareCountry: 'AR',
          uiLocale: 'es',
          pharmacyPaymentsEnabled: true,
          pricingByCountry: PRICING_AR,
          availableCountries: ['AR'],
        }),
      )
    })
    await flushMicrotasks()

    expect(container.querySelector('[data-testid="pharmacy-accredited-credit-banner"]')).not.toBeNull()
    expect(container.textContent).toContain('Crédito aplicado')
    expect(container.textContent).toContain('Ya tenés tu consulta cubierta')
    expect(container.textContent).toContain('38.000')
    expect(container.textContent).toContain('12.000')
    expect(container.textContent).not.toContain('Ya pagué · Entrar a la fila')
    expect(container.querySelector('input[inputmode="numeric"]')).toBeNull()
    expect(container.querySelector('input[type="tel"]')).toBeNull()

    const submitButton = container.querySelector<HTMLButtonElement>('button[type="submit"]')
    expect(submitButton).not.toBeNull()
    expect(submitButton?.disabled).toBe(false)
    expect(submitButton?.textContent).toContain('Entrar a la fila')

    // Double-click submit: must fire only 1 POST request with useSessionIdentity: true
    await act(async () => {
      container.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      container.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })

    const requestCalls = mockFetchApi.mock.calls.filter(([url]) => url === '/api/pharmacy/dispatch/request')
    expect(requestCalls).toHaveLength(1)
    expect(requestCalls[0]?.[1]).toMatchObject({
      method: 'POST',
      body: expect.objectContaining({
        careCountry: 'AR',
        currency: 'ARS',
        useSessionIdentity: true,
      }),
    })

    await act(async () => {
      resolveDispatch({
        request: {
          id: 'req-wallet-1',
          status: 'searching',
          care_country: 'AR',
          cloudflare_room_id: 'cf-room-wallet-1',
          search_started_at: '2027-01-02T03:05:00.000Z',
          payment_funding_source: 'patient_wallet',
          patient_name: 'Paciente QA',
        },
        cloudflare_room_id: 'cf-room-wallet-1',
        accessToken: 'guest-jwt-wallet-1',
        recoveryToken: 'a'.repeat(64),
        fundedByCredit: true,
        fundingSource: 'patient_wallet',
      })
      await Promise.resolve()
    })
    await flushMicrotasks()

    expect(container.querySelector('[data-testid="pharmacy-waiting-accredited-badge"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="jordan-payment-widget"]')).toBeNull()
    expect(container.innerHTML).not.toMatch(/\b(amber|cyan|emerald|teal|navy)-/i)
  })

  it('recognizes partial ARS credit (20.000 of 38.000), hides Ya pagué, and shows exact 18.000 difference', async () => {
    mockFetchApi.mockImplementation((url: string) => {
      if (url === '/api/pharmacy/dispatch/session-state') {
        return Promise.resolve(
          makeCreditState({
            coverage: 'wallet_partial',
            coveredAmountMinor: 2_000_000,
            remainingToPayMinor: 1_800_000,
            remainingWalletMinor: 0,
            walletAvailableMinor: 2_000_000,
          }),
        )
      }
      return Promise.resolve({})
    })

    await act(async () => {
      root.render(
        React.createElement(PharmacyExpressConsultation, {
          initialCareCountry: 'AR',
          uiLocale: 'es',
          pharmacyPaymentsEnabled: true,
          pricingByCountry: PRICING_AR,
          availableCountries: ['AR'],
        }),
      )
    })
    await flushMicrotasks()

    const partialBanner = container.querySelector('[data-testid="pharmacy-partial-credit-banner"]')
    expect(partialBanner).not.toBeNull()
    expect(partialBanner?.textContent).toContain('20.000')
    expect(partialBanner?.textContent).toContain('18.000')
    expect(container.textContent).not.toContain('Ya pagué · Entrar a la fila')
    const submitButton = container.querySelector<HTMLButtonElement>('button[type="submit"]')
    expect(submitButton?.textContent).toContain('Pagar diferencia')
    expect(submitButton?.textContent).toContain('18.000')
  })

  it('recognizes full credit even with 0 on-duty doctors, offers waiting queue and appointment agenda without losing credit', async () => {
    mockRpc.mockResolvedValue({ data: 0, error: null })
    mockFetchApi.mockImplementation((url: string) => {
      if (url === '/api/pharmacy/dispatch/session-state') {
        return Promise.resolve(makeCreditState())
      }
      if (url === '/api/pharmacy/dispatch/request') {
        return Promise.resolve({
          request: {
            id: 'req-wait-nodoc-1',
            status: 'searching',
            care_country: 'AR',
            cloudflare_room_id: 'cf-room-wait-1',
            search_started_at: '2027-01-02T03:06:00.000Z',
            payment_funding_source: 'patient_wallet',
            patient_name: 'Paciente QA',
          },
          cloudflare_room_id: 'cf-room-wait-1',
          accessToken: 'guest-jwt-wait-1',
          recoveryToken: 'b'.repeat(64),
          fundedByCredit: true,
          fundingSource: 'patient_wallet',
        })
      }
      if (url.startsWith('/api/pharmacy/dispatch/req-wait-nodoc-1')) {
        return Promise.resolve({
          request: {
            id: 'req-wait-nodoc-1',
            status: 'searching',
            care_country: 'AR',
            cloudflare_room_id: 'cf-room-wait-1',
            search_started_at: '2027-01-02T03:06:00.000Z',
            payment_funding_source: 'patient_wallet',
            patient_name: 'Paciente QA',
          },
          doctor: null,
        })
      }
      return Promise.resolve({})
    })

    await act(async () => {
      root.render(
        React.createElement(PharmacyExpressConsultation, {
          initialCareCountry: 'AR',
          uiLocale: 'es',
          pharmacyPaymentsEnabled: true,
          pricingByCountry: PRICING_AR,
          availableCountries: ['AR'],
        }),
      )
    })
    await flushMicrotasks()

    expect(container.querySelector('[data-testid="pharmacy-accredited-credit-banner"]')).not.toBeNull()
    expect(container.textContent).not.toContain('Ya pagué · Entrar a la fila')
    const agendaLink = container.querySelector<HTMLAnchorElement>('a[href="/patients/appointments?type=telemedicine"]')
    expect(agendaLink).not.toBeNull()
    const submitButton = container.querySelector<HTMLButtonElement>('button[type="submit"]')
    expect(submitButton?.disabled).toBe(false)
    expect(submitButton?.textContent).toContain('Quedar en espera con mi crédito')

    await act(async () => {
      container.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    await flushMicrotasks()

    expect(container.querySelector('[data-testid="pharmacy-waiting-accredited-badge"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="jordan-payment-widget"]')).toBeNull()
  })

  it('keeps normal payment flow for logged-in patient with 0 credit and hides manual Ya pagué', async () => {
    mockFetchApi.mockImplementation((url: string) => {
      if (url === '/api/pharmacy/dispatch/session-state') {
        return Promise.resolve(
          makeCreditState({
            coverage: 'none',
            coveredAmountMinor: 0,
            remainingToPayMinor: 3_800_000,
            remainingWalletMinor: 0,
            walletAvailableMinor: 0,
          }),
        )
      }
      return Promise.resolve({})
    })

    await act(async () => {
      root.render(
        React.createElement(PharmacyExpressConsultation, {
          initialCareCountry: 'AR',
          uiLocale: 'es',
          pharmacyPaymentsEnabled: true,
          pricingByCountry: PRICING_AR,
          availableCountries: ['AR'],
        }),
      )
    })
    await flushMicrotasks()

    expect(container.querySelector('[data-testid="pharmacy-accredited-credit-banner"]')).toBeNull()
    expect(container.querySelector('[data-testid="pharmacy-partial-credit-banner"]')).toBeNull()
    expect(container.textContent).not.toContain('Ya pagué · Entrar a la fila')
    expect(container.textContent).toContain('Precio de la consulta')
    expect(container.textContent).toContain('38.000')
    expect(container.querySelector<HTMLButtonElement>('button[type="submit"]')?.textContent).toContain('Continuar')
  })

  it('preserves Ya pagué · Entrar a la fila by DNI + WhatsApp for anonymous external payment flow', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } })
    mockFetchApi.mockImplementation((url: string) => {
      if (url === '/api/pharmacy/dispatch/session-state') {
        return Promise.resolve({ authenticated: false })
      }
      return Promise.resolve({})
    })

    await act(async () => {
      root.render(
        React.createElement(PharmacyExpressConsultation, {
          initialCareCountry: 'AR',
          uiLocale: 'es',
          pharmacyPaymentsEnabled: true,
          pricingByCountry: PRICING_AR,
          availableCountries: ['AR'],
        }),
      )
    })
    await flushMicrotasks()

    const recoveryBtn = Array.from(container.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Ya pagué · Entrar a la fila'),
    )
    expect(recoveryBtn).not.toBeUndefined()
    await act(async () => {
      recoveryBtn?.click()
    })
    const dialog = container.querySelector('[role="dialog"]')
    expect(dialog).not.toBeNull()
    expect(dialog?.textContent).toContain('DNI / CPF')
    expect(dialog?.textContent).toContain('WhatsApp')
  })

  it('resumes an active accredited request on reload without creating a duplicate request', async () => {
    mockFetchApi.mockImplementation((url: string) => {
      if (url.startsWith('/api/pharmacy/dispatch/req-active-1')) {
        return Promise.resolve({
          request: {
            id: 'req-active-1',
            status: 'searching',
            care_country: 'AR',
            cloudflare_room_id: 'cf-room-active-1',
            search_started_at: '2027-01-02T03:00:00.000Z',
            payment_funding_source: 'patient_wallet',
            patient_name: 'Paciente QA',
          },
          doctor: null,
        })
      }
      return Promise.resolve({})
    })

    await act(async () => {
      root.render(
        React.createElement(PharmacyExpressConsultation, {
          initialCareCountry: 'AR',
          uiLocale: 'es',
          pharmacyPaymentsEnabled: true,
          pricingByCountry: PRICING_AR,
          availableCountries: ['AR'],
          isAuthenticatedPatient: true,
          initialSessionCreditState: makeCreditState({
            coverage: 'active_paid_request',
            activeRequest: {
              requestId: 'req-active-1',
              status: 'searching',
              careCountry: 'AR',
              cloudflareRoomId: 'cf-room-active-1',
              searchStartedAt: '2027-01-02T03:00:00.000Z',
              fundedByCredit: true,
              fundingSource: 'patient_wallet',
              paymentApproved: true,
              accessToken: 'signed-active-jwt-1',
              walletAppliedMinor: 3_800_000,
              externalAmountMinor: 0,
            },
          }),
        }),
      )
    })
    await flushMicrotasks()

    expect(container.querySelector('[data-testid="pharmacy-waiting-accredited-badge"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="jordan-payment-widget"]')).toBeNull()
    expect(mockFetchApi).not.toHaveBeenCalledWith('/api/pharmacy/dispatch/request', expect.anything())
  })
})
