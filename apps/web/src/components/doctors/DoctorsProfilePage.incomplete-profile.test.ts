// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

const mockUseAuthenticatedUser = vi.fn()
const mockUseCurrentDoctor = vi.fn()
const signaturePadState = { shouldThrow: false }
const mocks = vi.hoisted(() => ({ capture: vi.fn() }))

vi.mock('@/hooks/doctors/useAuthenticatedUser', () => ({
  useAuthenticatedUser: () => mockUseAuthenticatedUser(),
}))
vi.mock('@/hooks/doctors/useRealDoctors', () => ({
  useCurrentDoctor: (userId?: string) => mockUseCurrentDoctor(userId),
}))
vi.mock('@/lib/api-client', () => ({ fetchApi: vi.fn() }))
vi.mock('@/lib/supabase-browser', () => ({ getBrowserSupabaseClient: vi.fn() }))
vi.mock('@/lib/observability/sentry', () => ({ captureSentryException: mocks.capture }))
vi.mock('./DoctorsPortalFrame', () => ({
  DoctorsPortalFrame: ({ children }: { children?: React.ReactNode }) =>
    React.createElement('div', { 'data-testid': 'portal-frame' }, children),
}))
vi.mock('./SignaturePad', () => ({
  SignaturePad: () => {
    if (signaturePadState.shouldThrow) throw new Error('signature pad render failure')
    return null
  },
}))

import { DoctorsProfilePage } from './DoctorsProfilePage'

// Shape of a newly registered doctor: no country, license or specialty yet.
const INCOMPLETE_DOCTOR = {
  id: 'doc-incomplete-1',
  userId: 'user-incomplete-1',
  specialty: null,
  licenseNumber: null,
  licenseType: null,
  ufBrazil: null,
  careCountry: null,
  profile: { firstName: 'QA', lastName: 'Doctor', sssValidationStatus: 'pending' },
}

// Mirrors GET /api/doctors/public-profile; doctors.care_country is a generated column
// that is NULL until a license is saved.
function publicProfilePayload(overrides: Record<string, unknown> = {}) {
  return {
    data: {
      id: 'doc-incomplete-1',
      care_country: null,
      first_name: 'QA',
      last_name: 'Doctor',
      avatar_url: null,
      specialty: null,
      subspecialty: null,
      bio: null,
      years_experience: null,
      education: [],
      certifications: [],
      clinical_focus_areas: [],
      professional_experience: [],
      academic_activity: [],
      public_profile_enabled: false,
      public_profile_accepts_consultations: true,
      public_profile_headline: null,
      public_profile_published_at: null,
      public_profile_updated_at: null,
      ...overrides,
    },
  }
}

function jsonResponse(body: unknown, ok = true, status = 200) {
  return { ok, status, json: async () => body }
}

async function flush() {
  for (let i = 0; i < 3; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
}

describe('DoctorsProfilePage with an incomplete doctor profile', () => {
  let container: HTMLDivElement
  let root: Root
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.clearAllMocks()
    signaturePadState.shouldThrow = false
    mockUseAuthenticatedUser.mockReturnValue({
      user: { id: 'user-incomplete-1' },
      loading: false,
      error: null,
      refreshUser: vi.fn(),
    })
    mockUseCurrentDoctor.mockReturnValue({
      doctor: INCOMPLETE_DOCTOR,
      loading: false,
      error: null,
      refetch: vi.fn(),
    })
    fetchMock = vi.fn(async () => jsonResponse(publicProfilePayload()))
    vi.stubGlobal('fetch', fetchMock)
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => {
      root.unmount()
    })
    document.body.removeChild(container)
    vi.unstubAllGlobals()
  })

  it('renders the form for a doctor without country/license (care_country null)', async () => {
    await act(async () => {
      root.render(React.createElement(DoctorsProfilePage))
    })
    await flush()

    expect(fetchMock).toHaveBeenCalledWith('/api/doctors/public-profile', expect.anything())
    const firstName = container.querySelector<HTMLInputElement>('#firstName')
    expect(firstName).not.toBeNull()
    expect(firstName?.value).toBe('QA')
    expect(container.querySelector<HTMLSelectElement>('#country')?.value).toBe('argentina')
    expect(container.querySelector<HTMLInputElement>('#license')?.value).toBe('')
    expect(container.textContent).toContain('Completar perfil')
    expect(container.textContent).toContain('Guardar cambios')
    expect(container.querySelector('a[href*="/medicos/"]')).toBeNull()
    expect(container.querySelector('[data-testid="profile-section-error"]')).toBeNull()
  })

  it('builds the clean public preview link once the credential country exists', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        publicProfilePayload({ id: 'doc-br-1', care_country: 'BR', public_profile_enabled: true }),
      ),
    )
    await act(async () => {
      root.render(React.createElement(DoctorsProfilePage))
    })
    await flush()

    expect(container.querySelector('a[href="/br/medicos/qa-doctor"]')).not.toBeNull()
    expect(container.querySelector('a[href*="doc-br-1"]')).toBeNull()

    await act(async () => {
      root.unmount()
    })
    root = createRoot(container)
    fetchMock.mockResolvedValue(
      jsonResponse(
        publicProfilePayload({
          id: 'doc-br-2',
          care_country: 'BR',
          public_profile_enabled: true,
          public_profile_slug: 'qa-doctor-2',
        }),
      ),
    )
    await act(async () => {
      root.render(React.createElement(DoctorsProfilePage))
    })
    await flush()

    expect(container.querySelector('a[href="/br/medicos/qa-doctor-2"]')).not.toBeNull()
  })

  it('shows a visible error with retry when the doctor profile fails to load', async () => {
    const refetch = vi.fn(async () => {})
    mockUseCurrentDoctor.mockReturnValue({
      doctor: null,
      loading: false,
      error: 'Error al cargar doctor',
      refetch,
    })
    await act(async () => {
      root.render(React.createElement(DoctorsProfilePage))
    })
    await flush()

    const errorBox = container.querySelector('[data-testid="profile-load-error"]')
    expect(errorBox).not.toBeNull()
    expect(container.querySelector('#firstName')).toBeNull()
    const button = errorBox?.querySelector('button')
    expect(button).not.toBeNull()
    await act(async () => {
      button?.click()
    })
    expect(refetch).toHaveBeenCalledTimes(1)
  })

  it('public profile editor shows retry when its load fails and recovers', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: 'internal_error' }, false, 500))
    await act(async () => {
      root.render(React.createElement(DoctorsProfilePage))
    })
    await flush()

    const errorBox = container.querySelector('[data-testid="public-profile-load-error"]')
    expect(errorBox).not.toBeNull()
    const button = errorBox?.querySelector('button')
    expect(button).not.toBeNull()
    await act(async () => {
      button?.click()
    })
    await flush()

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(container.querySelector('[data-testid="public-profile-load-error"]')).toBeNull()
    expect(container.textContent).toContain('Guardar cambios')
  })

  it('unexpected render errors show a visible fallback instead of a blank page', async () => {
    signaturePadState.shouldThrow = true
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      await act(async () => {
        root.render(React.createElement(DoctorsProfilePage))
      })
      await flush()

      const fallback = container.querySelector('[data-testid="profile-section-error"]')
      expect(fallback).not.toBeNull()
      expect(fallback?.textContent).toContain('Reintentar')
      expect(container.textContent).toContain('Guardar cambios')
      expect(mocks.capture).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({
        surface: 'components/ErrorBoundary',
      }))
    } finally {
      consoleSpy.mockRestore()
    }
  })
})
