import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadGuestCallBootstrap, normalizeGuestCallError } from './useGuestCallSession'

describe('loadGuestCallBootstrap', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('unwraps the standard API envelope for guest bootstrap', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          callId: 'call_123',
          roomId: 'room_123',
          user: { id: 'guest:call_123', role: 'guest', displayName: 'Paciente externo' },
          permissions: { canJoin: true },
          mediaPolicy: { requireMicrophone: true },
          transport: { cloudflareCallsApiUrl: '/api/calls/guest/cloudflare-calls?token=abc', iceServers: [] },
          waitingRoom: { enabled: false },
        },
      }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const result = await loadGuestCallBootstrap('room_123', 'guest-token')

    expect(result.callId).toBe('call_123')
    expect(result.user.role).toBe('guest')
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/calls/room_123/bootstrap',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer guest-token',
        }),
      }),
    )
  })

  it('throws invalid_call_session when the payload shape is invalid', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          roomId: 'room_123',
          user: { id: 'guest:call_123', role: 'guest' },
        },
      }),
    }))

    await expect(loadGuestCallBootstrap('room_123', 'guest-token')).rejects.toThrow('invalid_call_session')
  })
})

describe('normalizeGuestCallError', () => {
  it('localizes guest call errors in PT-BR', () => {
    expect(normalizeGuestCallError('guest_calls_unavailable', 'pt')).toContain('videochamada não está disponível')
    expect(normalizeGuestCallError('dispatch_not_ready', 'pt')).toContain('sala médica ainda está sendo preparada')
    expect(normalizeGuestCallError('internal_error', 'pt')).toContain('Tente novamente')
  })

  it('localizes guest call errors in ES', () => {
    expect(normalizeGuestCallError('guest_calls_unavailable', 'es')).toContain('llamadas de invitado no están disponibles')
    expect(normalizeGuestCallError('dispatch_not_ready', 'es')).toContain('sala médica todavía se está preparando')
    expect(normalizeGuestCallError('internal_error', 'es')).toContain('No se pudo conectar')
  })
})
