// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { PharmacyExpressConsultation } from './PharmacyExpressConsultation'

// React 19 requires this flag when act() runs in a non-browser test environment.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const mockFetchApi = vi.fn()
const mockRpc = vi.fn()

vi.mock('@/lib/api-client', () => ({
  fetchApi: (...args: unknown[]) => mockFetchApi(...args),
}))

vi.mock('@/lib/supabase-browser', () => ({
  getBrowserSupabaseClient: () => ({
    rpc: (...args: unknown[]) => mockRpc(...args),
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

const SESSION_KEY = 'autamedica:pharmacy-express:active-session'

const PRICING = {
  BR: {
    currency: 'BRL' as const,
    consultation_price_minor: 7900,
    doctor_fee_minor: 4000,
    partner_commission_minor: 1000,
    require_payment_before_dispatch: true,
  },
  AR: {
    currency: 'ARS' as const,
    consultation_price_minor: 1500000,
    doctor_fee_minor: 800000,
    partner_commission_minor: 200000,
    require_payment_before_dispatch: true,
  },
}

describe('PharmacyExpressConsultation paid return recovery coordination', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    vi.clearAllMocks()
    window.sessionStorage.clear()
    window.localStorage.clear()
    mockRpc.mockResolvedValue({ data: 1, error: null })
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

  it('opens manual recovery modal without approving payment when recoverPaidReturn is true and no local session exists', async () => {
    await act(async () => {
      root.render(
        React.createElement(PharmacyExpressConsultation, {
          initialCareCountry: 'BR',
          recoverPaidReturn: true,
          pharmacyPaymentsEnabled: true,
          pricingByCountry: PRICING,
        }),
      )
    })

    const dialog = container.querySelector('[role="dialog"]')
    expect(dialog).not.toBeNull()
    expect(dialog?.textContent).toContain('Entrar na fila')
    expect(container.querySelector('[data-testid="presence-radar"]')).toBeNull()
    expect(mockFetchApi).not.toHaveBeenCalled()
  })

  it('restores valid local session and does NOT open manual recovery modal prematurely or afterwards', async () => {
    window.localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        requestId: 'req-123',
        recoveryToken: 'rec-token-abc',
        careCountry: 'BR',
        paymentApproved: false,
      }),
    )

    let resolveResume!: (value: unknown) => void
    const resumePromise = new Promise((resolve) => {
      resolveResume = resolve
    })

    mockFetchApi.mockImplementation((url: string) => {
      if (url === '/api/pharmacy/dispatch/resume') return resumePromise
      if (url.startsWith('/api/pharmacy/dispatch/req-123')) {
        return Promise.resolve({
          request: {
            id: 'req-123',
            status: 'pending_payment',
            care_country: 'BR',
            cloudflare_room_id: null,
            search_started_at: null,
          },
          doctor: null,
        })
      }
      return Promise.resolve({})
    })

    await act(async () => {
      root.render(
        React.createElement(PharmacyExpressConsultation, {
          initialCareCountry: 'BR',
          recoverPaidReturn: true,
          pharmacyPaymentsEnabled: true,
          pricingByCountry: PRICING,
        }),
      )
    })

    // While local session restore is still in flight, the manual recovery modal must NOT open.
    expect(container.querySelector('[role="dialog"]')).toBeNull()

    await act(async () => {
      resolveResume({
        request: {
          id: 'req-123',
          status: 'pending_payment',
          care_country: 'BR',
          cloudflare_room_id: null,
          search_started_at: null,
        },
        accessToken: 'guest-jwt-1',
      })
      await Promise.resolve()
    })

    expect(mockFetchApi).toHaveBeenCalledWith('/api/pharmacy/dispatch/resume', {
      method: 'POST',
      body: { requestId: 'req-123', recoveryToken: 'rec-token-abc' },
    })
    // Session restored into WAITING; modal stays closed and payment is NOT assumed approved.
    expect(container.querySelector('[role="dialog"]')).toBeNull()
    expect(container.querySelector('[data-testid="jordan-payment-widget"]')).not.toBeNull()
  })

  it('keeps manual recovery modal closed when recoverPaidReturn is false', async () => {
    await act(async () => {
      root.render(
        React.createElement(PharmacyExpressConsultation, {
          initialCareCountry: 'AR',
          recoverPaidReturn: false,
          pharmacyPaymentsEnabled: true,
          pricingByCountry: PRICING,
        }),
      )
    })

    expect(container.querySelector('[role="dialog"]')).toBeNull()
  })
})
