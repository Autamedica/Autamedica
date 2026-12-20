// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

const mockFetchApi = vi.hoisted(() => vi.fn())
const mockLogger = vi.hoisted(() => ({
  warn: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  debug: vi.fn(),
}))

vi.mock('@/lib/api-client', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api-client')>('@/lib/api-client')
  return {
    ...actual,
    fetchApi: (...args: unknown[]) => mockFetchApi(...args),
  }
})

vi.mock('@autamedica/shared', () => ({
  logger: mockLogger,
}))

vi.mock('@/components/doctors/DoctorsPortalFrame', () => ({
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

vi.mock('@/components/ErrorBoundary', () => ({
  ErrorBoundary: ({ children }: { children?: React.ReactNode }) =>
    React.createElement(React.Fragment, null, children),
}))

import { ApiError } from '@/lib/api-client'
import { VademecumValidationPage } from '@/components/doctors/VademecumValidationPage'
import { VademecumInteractionDrawer } from '@/components/doctors/VademecumInteractionDrawer'

async function flush() {
  for (let i = 0; i < 4; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
}

describe('Vademecum validation UI rendering (#1104)', () => {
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

  it.each([
    {
      locale: 'es' as const,
      expectedTitle: 'Validación no disponible ahora',
      expectedButton: 'Reintentar',
      forbiddenMixedWord: 'Tentar novamente',
    },
    {
      locale: 'pt' as const,
      expectedTitle: 'Validação indisponível agora',
      expectedButton: 'Tentar novamente',
      forbiddenMixedWord: 'Reintentar',
    },
  ])(
    'renders calm unavailable state without raw codes and retries in $locale when 503 SERVICE_UNAVAILABLE occurs',
    async ({ locale, expectedTitle, expectedButton, forbiddenMixedWord }) => {
      mockFetchApi.mockImplementation(async (url: string) => {
        if (url.startsWith('/api/doctors/vademecum/metrics')) {
          return { available: false, metrics: null }
        }
        throw new ApiError('vademecum_validation_unavailable', 503, 'SERVICE_UNAVAILABLE')
      })

      await act(async () => {
        root.render(React.createElement(VademecumValidationPage, { locale }))
      })
      await flush()

      const text = container.textContent ?? ''
      expect(text).toContain(expectedTitle)
      expect(text).toContain(expectedButton)
      expect(text).not.toContain('vademecum_validation_error')
      expect(text).not.toContain('vademecum_validation_unavailable')
      expect(text).not.toContain('PGRST202')
      expect(text).not.toContain(forbiddenMixedWord)

      const queueCallsBefore = mockFetchApi.mock.calls.filter(
        ([url]) => typeof url === 'string' && url.startsWith('/api/doctors/vademecum/queue'),
      ).length
      const retryButton = Array.from(container.querySelectorAll('button')).find((btn) =>
        btn.textContent?.includes(expectedButton),
      )
      expect(retryButton).toBeTruthy()

      await act(async () => {
        retryButton?.click()
      })
      await flush()

      const queueCallsAfter = mockFetchApi.mock.calls.filter(
        ([url]) => typeof url === 'string' && url.startsWith('/api/doctors/vademecum/queue'),
      ).length
      expect(queueCallsAfter).toBe(queueCallsBefore + 1)
    },
  )

  it.each([
    {
      locale: 'es' as const,
      expectedFragment: 'Error inesperado en vademécum. Reintentá en unos minutos.',
    },
    {
      locale: 'pt' as const,
      expectedFragment: 'Erro inesperado no vademécum. Tente em alguns minutos.',
    },
  ])(
    'never renders raw vademecum_validation_error on 500 INTERNAL in $locale',
    async ({ locale, expectedFragment }) => {
      mockFetchApi.mockImplementation(async (url: string) => {
        if (url.startsWith('/api/doctors/vademecum/metrics')) {
          return { available: false, metrics: null }
        }
        throw new ApiError('vademecum_validation_error', 500, 'INTERNAL')
      })

      await act(async () => {
        root.render(React.createElement(VademecumValidationPage, { locale }))
      })
      await flush()

      const text = container.textContent ?? ''
      expect(text).toContain(expectedFragment)
      expect(text).not.toContain('vademecum_validation_error')
    },
  )

  it('blocks unverified doctors cleanly and leaks zero validation items (negative case)', async () => {
    mockFetchApi.mockImplementation(async (url: string) => {
      if (url.startsWith('/api/doctors/vademecum/metrics')) {
        return { available: false, metrics: null }
      }
      throw new ApiError('doctor_verification_required', 403, 'FORBIDDEN')
    })

    await act(async () => {
      root.render(React.createElement(VademecumValidationPage, { locale: 'pt' }))
    })
    await flush()

    const text = container.textContent ?? ''
    expect(text).toContain('Registro verificado obrigatório')
    expect(text).not.toContain('doctor_verification_required')
    expect(text).not.toContain('vademecum_validation_error')
    expect(text).not.toContain('INT-')
  })

  it('renders localized session-expired message on 401 UNAUTHENTICATED without leaking raw tokens', async () => {
    mockFetchApi.mockImplementation(async (url: string) => {
      if (url.startsWith('/api/doctors/vademecum/metrics')) {
        return { available: false, metrics: null }
      }
      throw new ApiError('unauthorized', 401, 'UNAUTHENTICATED')
    })

    await act(async () => {
      root.render(React.createElement(VademecumValidationPage, { locale: 'es' }))
    })
    await flush()

    const text = container.textContent ?? ''
    expect(text).toContain('Sesión vencida. Iniciá sesión para continuar.')
    expect(text).not.toContain('vademecum_validation_error')
  })

  it.each([
    {
      locale: 'es' as const,
      status: 503,
      code: 'SERVICE_UNAVAILABLE',
      rawMessage: 'vademecum_validation_unavailable',
      expectedFragment: 'Validación temporalmente no disponible. Reintentá más tarde.',
    },
    {
      locale: 'pt' as const,
      status: 500,
      code: 'INTERNAL',
      rawMessage: 'vademecum_validation_error',
      expectedFragment: 'Erro inesperado no vademécum. Tente em alguns minutos.',
    },
  ])(
    'hides raw codes inside VademecumInteractionDrawer on $status failure in $locale',
    async ({ locale, status, code, rawMessage, expectedFragment }) => {
      mockFetchApi.mockRejectedValue(new ApiError(rawMessage, status, code))

      await act(async () => {
        root.render(
          React.createElement(VademecumInteractionDrawer, {
            interactionId: 'INT-CH27-ETANOL-METOPROLOL',
            locale,
            onClose: vi.fn(),
            onUpdated: vi.fn(),
          }),
        )
      })
      await flush()

      const text = container.textContent ?? ''
      expect(text).toContain(expectedFragment)
      expect(text).not.toContain('vademecum_validation_error')
      expect(text).not.toContain('vademecum_validation_unavailable')
    },
  )

  it.each([
    {
      locale: 'es' as const,
      expectedWords: ['nombre', 'matrícula', 'foto', 'perfil'],
      expectedLinkLabel: 'tu perfil profesional',
    },
    {
      locale: 'pt' as const,
      expectedWords: ['nome', 'CRM', 'foto', 'perfil'],
      expectedLinkLabel: 'seu perfil profissional',
    },
  ])(
    'shows direct pre-confirmation public-attribution notice with profile link in $locale',
    async ({ locale, expectedWords, expectedLinkLabel }) => {
      mockFetchApi.mockResolvedValue({
        interaction: {
          id: 'INT-CH27-ETANOL-METOPROLOL',
          source_chapter_id: 'CH-27',
          source_pages: 'pp. 961-983',
          source_section: 'Interacciones',
          drug_a_id: 'DRG-ETANOL',
          drug_a_name_es: 'Etanol',
          drug_a_monograph_status: 'interaction_trigger',
          drug_a_priority: 'high',
          target_type: 'drug',
          target_drug_id: 'DRG-METOPROLOL',
          target_drug_name_es: 'Metoprolol',
          target_drug_monograph_status: 'validated_monograph',
          target_family_id: null,
          target_family_name_es: null,
          interaction_type: 'pharmacodynamic',
          severity_tier: 'moderate_monitor',
          clinical_consequence: 'Mayor riesgo de hipotensión ortostática.',
          onset_window: 'hours',
          action_now: 'Evitar alcohol en exceso.',
          monitoring_required: 'Presión arterial.',
          patient_risk_modifiers: [],
          mechanism: 'Efecto aditivo.',
          aucr_or_magnitude: null,
          evidence_level: 'clinical',
          bibliographic_ref: 'Goodman & Gilman 14e',
        },
        consensus: {
          total_validations: 0,
          correct_count: 0,
          correct_with_nuance_count: 0,
          incorrect_count: 0,
          last_validated_at: null,
          featured_validators_limit: 20,
          featured_count: 0,
          featured_slots_remaining: 20,
        },
        featured_validators: [],
        my_validation: null,
        all_peer_validations: [],
        peer_events: [],
        history: [],
        is_admin: false,
      })

      await act(async () => {
        root.render(
          React.createElement(VademecumInteractionDrawer, {
            interactionId: 'INT-CH27-ETANOL-METOPROLOL',
            locale,
            onClose: vi.fn(),
            onUpdated: vi.fn(),
          }),
        )
      })
      await flush()

      const notice = container.querySelector('[data-testid="vademecum-public-attribution-notice"]')
      expect(notice).not.toBeNull()
      const noticeText = notice?.textContent ?? ''
      for (const word of expectedWords) {
        expect(noticeText).toContain(word)
      }
      const profileLink = notice?.querySelector<HTMLAnchorElement>('a[href="/doctors/perfil"]')
      expect(profileLink).not.toBeNull()
      expect(profileLink?.textContent).toContain(expectedLinkLabel)
    },
  )
})
