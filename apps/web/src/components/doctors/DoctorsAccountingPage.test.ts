// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

const mockUseAuthenticatedUser = vi.fn()
const mockUseCurrentDoctor = vi.fn()
const mockFetchApi = vi.fn()

vi.mock('@/hooks/doctors/useAuthenticatedUser', () => ({
  useAuthenticatedUser: () => mockUseAuthenticatedUser(),
}))

vi.mock('@/hooks/doctors/useRealDoctors', () => ({
  useCurrentDoctor: (userId?: string) => mockUseCurrentDoctor(userId),
}))

vi.mock('@/lib/api-client', () => ({
  fetchApi: (...args: unknown[]) => mockFetchApi(...args),
}))

vi.mock('./DoctorsPortalFrame', () => ({
  DoctorsPortalFrame: ({
    title,
    description,
    children,
  }: {
    title?: string
    description?: string
    children?: React.ReactNode
  }) =>
    React.createElement(
      'div',
      { 'data-testid': 'portal-frame', 'data-title': title, 'data-description': description },
      children,
    ),
}))

vi.mock('@autamedica/ui', () => ({
  Card: ({ children, className }: { children?: React.ReactNode; className?: string }) =>
    React.createElement('div', { className }, children),
  Button: ({
    children,
    onClick,
    className,
  }: {
    children?: React.ReactNode
    onClick?: () => void
    className?: string
  }) => React.createElement('button', { type: 'button', onClick, className }, children),
  Badge: ({ children }: { children?: React.ReactNode }) =>
    React.createElement('span', null, children),
}))

import { DoctorsAccountingPage, resolveIsBrazilDoctor } from './DoctorsAccountingPage'

const EMPTY_EARNINGS = {
  earnings: [],
  summary: {
    BRL: { pending: 0, paid: 0, cancelled: 0, refunded: 0, accrued: 0 },
    ARS: { pending: 0, paid: 0, cancelled: 0, refunded: 0, accrued: 0 },
  },
  completedDispatchCount: 0,
  totalCount: 0,
  historyTruncated: false,
}

async function flushEffects() {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

describe('resolveIsBrazilDoctor', () => {
  it('detects Brazilian doctors from camelCase or snake_case careCountry', () => {
    expect(resolveIsBrazilDoctor({ careCountry: 'BR' })).toBe(true)
    expect(resolveIsBrazilDoctor({ care_country: 'br' })).toBe(true)
  })

  it('detects Brazilian doctors from CRM / ufBrazil fallback when careCountry is absent', () => {
    expect(resolveIsBrazilDoctor({ licenseType: 'CRM', ufBrazil: 'SP' })).toBe(true)
    expect(resolveIsBrazilDoctor({ licenseNumber: 'CRM-SP 965432' })).toBe(true)
  })

  it('returns false for Argentine doctors and null', () => {
    expect(resolveIsBrazilDoctor({ careCountry: 'AR', licenseType: 'MN' })).toBe(false)
    expect(resolveIsBrazilDoctor({ care_country: 'AR', uf_brazil: 'SP' })).toBe(false)
    expect(resolveIsBrazilDoctor(null)).toBe(false)
  })
})

describe('DoctorsAccountingPage jurisdiction isolation (QA2 C12)', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    vi.clearAllMocks()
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

  it('renders PT-BR earnings view for BR doctors with zero AFIP Monotributo/CUIT copy or requests', async () => {
    mockUseAuthenticatedUser.mockReturnValue({
      user: { id: 'user-br-1' },
      loading: false,
      error: null,
      refreshUser: vi.fn(),
    })
    mockUseCurrentDoctor.mockReturnValue({
      doctor: {
        id: 'doc-br-1',
        userId: 'user-br-1',
        careCountry: 'BR',
        licenseType: 'CRM',
        ufBrazil: 'SP',
        licenseNumber: '965432',
      },
      loading: false,
      error: null,
      refetch: vi.fn(),
    })
    mockFetchApi.mockImplementation(async (url: string) => {
      if (url === '/api/doctors/accounting/earnings') return EMPTY_EARNINGS
      throw new Error(`Unexpected API call for BR doctor: ${url}`)
    })

    await act(async () => {
      root.render(React.createElement(DoctorsAccountingPage, { locale: 'pt' }))
    })
    await flushEffects()

    const text = container.textContent ?? ''
    expect(text).toContain('Contabilidade')
    expect(text).toContain('Honorários e repasses · Brasil')
    expect(text).not.toContain('Monotributo')
    expect(text).not.toContain('Responsable Inscripto')
    expect(text).not.toContain('CUIT')
    expect(text).not.toContain('Perfil fiscal no configurado')

    const calledUrls = mockFetchApi.mock.calls.map((call) => String(call[0]))
    expect(calledUrls).toContain('/api/doctors/accounting/earnings')
    expect(calledUrls.some((url) => url.includes('/api/doctors/accounting/dashboard'))).toBe(false)
    expect(calledUrls.some((url) => url.includes('/api/doctors/accounting/overview'))).toBe(false)
  })

  it('does not flash Monotributo or call AFIP endpoints while doctor profile is still loading', async () => {
    mockUseAuthenticatedUser.mockReturnValue({
      user: { id: 'user-br-1' },
      loading: false,
      error: null,
      refreshUser: vi.fn(),
    })
    mockUseCurrentDoctor.mockReturnValue({
      doctor: null,
      loading: true,
      error: null,
      refetch: vi.fn(),
    })
    mockFetchApi.mockResolvedValue(EMPTY_EARNINGS)

    await act(async () => {
      root.render(React.createElement(DoctorsAccountingPage, { locale: 'pt' }))
    })
    await flushEffects()

    const text = container.textContent ?? ''
    expect(text).not.toContain('Monotributo')
    expect(text).not.toContain('CUIT')
    const calledUrls = mockFetchApi.mock.calls.map((call) => String(call[0]))
    expect(calledUrls.some((url) => url.includes('/api/doctors/accounting/dashboard'))).toBe(false)
    expect(calledUrls.some((url) => url.includes('/api/doctors/accounting/overview'))).toBe(false)
  })

  it('preserves Argentine AFIP fiscal setup prompt for AR doctors', async () => {
    mockUseAuthenticatedUser.mockReturnValue({
      user: { id: 'user-ar-1' },
      loading: false,
      error: null,
      refreshUser: vi.fn(),
    })
    mockUseCurrentDoctor.mockReturnValue({
      doctor: {
        id: 'doc-ar-1',
        userId: 'user-ar-1',
        careCountry: 'AR',
        licenseType: 'MN',
        licenseNumber: '123456',
      },
      loading: false,
      error: null,
      refetch: vi.fn(),
    })
    mockFetchApi.mockImplementation(async (url: string) => {
      if (url === '/api/doctors/accounting/earnings') return EMPTY_EARNINGS
      if (url.startsWith('/api/doctors/accounting/dashboard')) {
        return { profile: null, income: [], expenses: [], obligations: [], summary: null }
      }
      if (url.startsWith('/api/doctors/accounting/overview')) {
        return {
          totalIncome: 0,
          totalExpenses: 0,
          netResult: 0,
          totalObligationsPaid: 0,
          totalObligationsPending: 0,
          overdueCount: 0,
          regimeComparison: {
            monotributo: { category: 'A', annualCost: 0, feasible: true },
            responsableInscripto: { iva: 0, ganancias: 0, iibb: 0, autonomos: 0, annualCost: 0 },
            recommendation: 'monotributo',
            savings: 0,
          },
        }
      }
      return null
    })

    await act(async () => {
      root.render(React.createElement(DoctorsAccountingPage, { locale: 'es' }))
    })
    await flushEffects()

    const text = container.textContent ?? ''
    expect(text).toContain('Perfil fiscal no configurado')
    expect(text).toContain('Monotributo')
    expect(text).toContain('CUIT')
    const calledUrls = mockFetchApi.mock.calls.map((call) => String(call[0]))
    expect(calledUrls.some((url) => url.includes('/api/doctors/accounting/dashboard'))).toBe(true)
    expect(calledUrls.some((url) => url.includes('/api/doctors/accounting/overview'))).toBe(true)
  })
})
