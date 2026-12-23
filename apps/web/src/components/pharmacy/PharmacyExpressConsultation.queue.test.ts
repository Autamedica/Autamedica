// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { PharmacyExpressConsultation } from './PharmacyExpressConsultation'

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

const SESSION_KEY = 'autamedica:pharmacy-express:active-session'

const PRICING_NO_PAY_FIRST = {
  BR: {
    currency: 'BRL' as const,
    consultation_price_minor: 7900,
    doctor_fee_minor: 4000,
    partner_commission_minor: 1000,
    require_payment_before_dispatch: false,
  },
  AR: {
    currency: 'ARS' as const,
    consultation_price_minor: 1500000,
    doctor_fee_minor: 800000,
    partner_commission_minor: 200000,
    require_payment_before_dispatch: false,
  },
}

const PRICING_PAY_FIRST = {
  BR: {
    ...PRICING_NO_PAY_FIRST.BR,
    require_payment_before_dispatch: true,
  },
  AR: {
    ...PRICING_NO_PAY_FIRST.AR,
    require_payment_before_dispatch: true,
  },
}

async function flushMicrotasks() {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  })
}

describe('PharmacyExpressConsultation real queue status and sky branding (Ref #697)', () => {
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

  it('renders server-backed queue position, wait estimate, declared basis, and sky-only styling when searching', async () => {
    window.localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        requestId: 'req-queue-1',
        recoveryToken: 'rec-token-1',
        careCountry: 'BR',
        paymentApproved: true,
      }),
    )

    mockFetchApi.mockImplementation((url: string) => {
      if (url === '/api/pharmacy/dispatch/resume') {
        return Promise.resolve({
          request: {
            id: 'req-queue-1',
            status: 'searching',
            care_country: 'BR',
            cloudflare_room_id: 'cf-room-1',
            search_started_at: new Date().toISOString(),
          },
          accessToken: 'guest-jwt-1',
        })
      }
      if (url.startsWith('/api/pharmacy/dispatch/req-queue-1')) {
        return Promise.resolve({
          request: {
            id: 'req-queue-1',
            status: 'searching',
            care_country: 'BR',
            cloudflare_room_id: 'cf-room-1',
            search_started_at: new Date().toISOString(),
          },
          doctor: null,
          queueStatus: {
            found: true,
            request_id: 'req-queue-1',
            status: 'searching',
            care_country: 'BR',
            tier_requested: 'general',
            queue_position: 2,
            requests_ahead: 1,
            position_basis: 'searching_fifo',
            present_doctors_count: 1,
            attending_doctors_count: 1,
            free_doctors_count: 0,
            assumed_avg_minutes: 8,
            estimated_minutes: 16,
            estimate_basis: 'present_doctors_formula',
            computed_at: '2026-12-23T03:00:00.000Z',
          },
        })
      }
      return Promise.resolve({})
    })

    await act(async () => {
      root.render(
        React.createElement(PharmacyExpressConsultation, {
          initialCareCountry: 'BR',
          pharmacyPaymentsEnabled: true,
          pricingByCountry: PRICING_NO_PAY_FIRST,
        }),
      )
    })
    await flushMicrotasks()

    const card = container.querySelector('[data-testid="pharmacy-queue-status"]')
    expect(card).not.toBeNull()
    expect(card?.getAttribute('data-queue-state')).toBe('searching')
    expect(container.querySelector('[data-testid="pharmacy-queue-position"]')?.textContent).toBe('#2')
    expect(container.querySelector('[data-testid="pharmacy-queue-estimate"]')?.textContent).toBe('~16 min')
    expect(container.querySelector('[data-testid="pharmacy-queue-position-basis"]')?.textContent).toContain('Fila real · Brasil')
    expect(container.querySelector('[data-testid="pharmacy-queue-estimate-basis"]')?.textContent).toContain('Base: #2 · 1 em plantão (1 atend.) · ~8 min')
    expect(container.textContent).toContain('Buscando médico')
    expect(container.textContent).not.toContain('A confirmar')
    expect(container.textContent).not.toContain('Sem estimativa')
    expect(container.innerHTML).not.toMatch(/\b(amber|cyan|emerald|teal|navy)-/i)
  })

  it('differentiates zero doctors present while still showing real baseline estimate', async () => {
    window.localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        requestId: 'req-zero-doc',
        recoveryToken: 'rec-token-2',
        careCountry: 'AR',
        paymentApproved: true,
      }),
    )

    mockFetchApi.mockImplementation((url: string) => {
      if (url === '/api/pharmacy/dispatch/resume') {
        return Promise.resolve({
          request: {
            id: 'req-zero-doc',
            status: 'searching',
            care_country: 'AR',
            cloudflare_room_id: 'cf-room-2',
            search_started_at: new Date().toISOString(),
          },
          accessToken: 'guest-jwt-2',
        })
      }
      if (url.startsWith('/api/pharmacy/dispatch/req-zero-doc')) {
        return Promise.resolve({
          request: {
            id: 'req-zero-doc',
            status: 'searching',
            care_country: 'AR',
            cloudflare_room_id: 'cf-room-2',
            search_started_at: new Date().toISOString(),
          },
          doctor: null,
          queueStatus: {
            found: true,
            request_id: 'req-zero-doc',
            status: 'searching',
            care_country: 'AR',
            tier_requested: 'general',
            queue_position: 1,
            requests_ahead: 0,
            position_basis: 'searching_fifo',
            present_doctors_count: 0,
            attending_doctors_count: 0,
            free_doctors_count: 0,
            assumed_avg_minutes: 8,
            estimated_minutes: 8,
            estimate_basis: 'no_present_doctors_baseline',
            computed_at: '2026-12-23T03:00:00.000Z',
          },
        })
      }
      return Promise.resolve({})
    })

    await act(async () => {
      root.render(
        React.createElement(PharmacyExpressConsultation, {
          initialCareCountry: 'AR',
          pharmacyPaymentsEnabled: true,
          pricingByCountry: PRICING_NO_PAY_FIRST,
        }),
      )
    })
    await flushMicrotasks()

    const card = container.querySelector('[data-testid="pharmacy-queue-status"]')
    expect(card?.getAttribute('data-queue-state')).toBe('no_doctors')
    expect(card?.textContent).toContain('Sin médicos en guardia ahora')
    expect(container.querySelector('[data-testid="pharmacy-queue-position"]')?.textContent).toBe('#1')
    expect(container.querySelector('[data-testid="pharmacy-queue-estimate"]')?.textContent).toBe('~8 min')
    expect(container.querySelector('[data-testid="pharmacy-queue-estimate-basis"]')?.textContent).toContain('Base: sin médico en guardia · #1 × 8 min')
  })

  it('shows honest unavailable state without fake A confirmar or Sem estimativa when server omits queueStatus', async () => {
    window.localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        requestId: 'req-unavail',
        recoveryToken: 'rec-token-3',
        careCountry: 'BR',
        paymentApproved: true,
      }),
    )

    mockFetchApi.mockImplementation((url: string) => {
      if (url === '/api/pharmacy/dispatch/resume') {
        return Promise.resolve({
          request: {
            id: 'req-unavail',
            status: 'searching',
            care_country: 'BR',
            cloudflare_room_id: 'cf-room-3',
            search_started_at: new Date().toISOString(),
          },
          accessToken: 'guest-jwt-3',
        })
      }
      if (url.startsWith('/api/pharmacy/dispatch/req-unavail')) {
        return Promise.resolve({
          request: {
            id: 'req-unavail',
            status: 'searching',
            care_country: 'BR',
            cloudflare_room_id: 'cf-room-3',
            search_started_at: new Date().toISOString(),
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
          pharmacyPaymentsEnabled: true,
          pricingByCountry: PRICING_NO_PAY_FIRST,
        }),
      )
    })
    await flushMicrotasks()

    const card = container.querySelector('[data-testid="pharmacy-queue-status"]')
    expect(card?.getAttribute('data-queue-state')).toBe('error')
    expect(container.querySelector('[data-testid="pharmacy-queue-position"]')?.textContent).toBe('Indisponível')
    expect(container.querySelector('[data-testid="pharmacy-queue-estimate"]')?.textContent).toBe('Indisponível')
    expect(container.textContent).not.toContain('A confirmar')
    expect(container.textContent).not.toContain('Sem estimativa')
    expect(container.querySelector('[data-testid="pharmacy-queue-position"]')?.textContent).not.toBe('#1')
  })

  it('shows projected queue status alongside payment widget when pending_payment returns queueStatus', async () => {
    window.localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        requestId: 'req-pay-1',
        recoveryToken: 'rec-token-4',
        careCountry: 'BR',
        paymentApproved: false,
      }),
    )

    mockFetchApi.mockImplementation((url: string) => {
      if (url === '/api/pharmacy/dispatch/resume') {
        return Promise.resolve({
          request: {
            id: 'req-pay-1',
            status: 'pending_payment',
            care_country: 'BR',
            cloudflare_room_id: 'cf-room-4',
            search_started_at: null,
          },
          accessToken: 'guest-jwt-4',
        })
      }
      if (url.startsWith('/api/pharmacy/dispatch/req-pay-1')) {
        return Promise.resolve({
          request: {
            id: 'req-pay-1',
            status: 'pending_payment',
            care_country: 'BR',
            cloudflare_room_id: 'cf-room-4',
            search_started_at: null,
          },
          doctor: null,
          queueStatus: {
            found: true,
            request_id: 'req-pay-1',
            status: 'pending_payment',
            care_country: 'BR',
            tier_requested: 'general',
            queue_position: 3,
            requests_ahead: 2,
            position_basis: 'pending_payment_projected',
            present_doctors_count: 1,
            attending_doctors_count: 1,
            free_doctors_count: 0,
            assumed_avg_minutes: 8,
            estimated_minutes: 24,
            estimate_basis: 'present_doctors_formula',
            computed_at: '2026-12-23T03:00:00.000Z',
          },
        })
      }
      return Promise.resolve({})
    })

    await act(async () => {
      root.render(
        React.createElement(PharmacyExpressConsultation, {
          initialCareCountry: 'BR',
          pharmacyPaymentsEnabled: true,
          pricingByCountry: PRICING_PAY_FIRST,
        }),
      )
    })
    await flushMicrotasks()

    const card = container.querySelector('[data-testid="pharmacy-queue-status"]')
    expect(card?.getAttribute('data-queue-state')).toBe('pending_payment')
    expect(container.querySelector('[data-testid="pharmacy-queue-position"]')?.textContent).toBe('#3')
    expect(container.querySelector('[data-testid="pharmacy-queue-position-basis"]')?.textContent).toBe('Prevista após pagamento · Brasil')
    expect(container.querySelector('[data-testid="jordan-payment-widget"]')).not.toBeNull()
  })
})
