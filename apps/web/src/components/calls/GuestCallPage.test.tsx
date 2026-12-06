// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

vi.mock('@autamedica/telemedicine', () => ({
  UnifiedVideoCall: () => null,
  createCallProvider: vi.fn(),
}))

vi.mock('@/components/calls/PatientWaitingRoom', () => ({
  default: () => null,
}))

vi.mock('@/lib/supabase-browser', () => ({
  getBrowserSupabaseClient: vi.fn(),
}))

import { ErrorScreen } from './GuestCallPage'

describe('GuestCallPage ErrorScreen (QA2 C04)', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => {
      root.unmount()
    })
    container.remove()
  })

  it('renders PT-BR retry and back-to-queue actions and wires callbacks', () => {
    const onRetry = vi.fn()
    const onBackToQueue = vi.fn()

    act(() => {
      root.render(
        React.createElement(ErrorScreen, {
          language: 'pt',
          errorMessage: 'A videochamada não está disponível no momento. Tente novamente em alguns segundos.',
          onRetry,
          onBackToQueue,
        }),
      )
    })

    expect(container.textContent).toContain('Não foi possível conectar')
    expect(container.textContent).toContain('A videochamada não está disponível no momento.')

    const buttons = Array.from(container.querySelectorAll('button'))
    const retryBtn = buttons.find((b) => b.textContent?.includes('Tentar novamente'))
    const backBtn = buttons.find((b) => b.textContent?.includes('Voltar para a fila'))
    expect(retryBtn).toBeTruthy()
    expect(backBtn).toBeTruthy()

    act(() => {
      retryBtn?.click()
      backBtn?.click()
    })

    expect(onRetry).toHaveBeenCalledTimes(1)
    expect(onBackToQueue).toHaveBeenCalledTimes(1)
  })

  it('renders ES fallback link to /farmacia/solicitar when onBackToQueue is omitted and disables retry while retrying', () => {
    const onRetry = vi.fn()

    act(() => {
      root.render(
        React.createElement(ErrorScreen, {
          language: 'es',
          retrying: true,
          onRetry,
        }),
      )
    })

    expect(container.textContent).toContain('No pudimos conectar')
    const retryBtn = container.querySelector('button')
    expect(retryBtn?.disabled).toBe(true)
    expect(retryBtn?.textContent).toContain('Reconectando...')

    const backLink = container.querySelector('a')
    expect(backLink?.getAttribute('href')).toBe('/farmacia/solicitar')
    expect(backLink?.textContent).toContain('Volver a la fila')
  })
})
