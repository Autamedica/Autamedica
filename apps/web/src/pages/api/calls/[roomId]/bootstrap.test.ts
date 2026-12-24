import { beforeEach, describe, expect, it, vi } from 'vitest'
import { signGuestToken } from '@/lib/calls/lib/guest-token'
import { GET } from './bootstrap'

const { from, getGuestBootstrap } = vi.hoisted(() => ({
  from: vi.fn(),
  getGuestBootstrap: vi.fn(),
}))
vi.mock('@/lib/supabase', () => ({ createAstroAdminClient: () => ({ from }) }))
vi.mock('@/lib/api-auth', () => ({ withAuth: vi.fn(), isAuthed: vi.fn() }))
vi.mock('@/lib/calls/services/call-session.backend', () => ({
  callSessionBackendService: { getGuestBootstrap },
}))
vi.mock('@/lib/pharmacy/payments/jordan-media-access', () => ({
  checkJordanMediaAccess: vi.fn(async () => 'allowed'),
}))

const env = { GUEST_TOKEN_SECRET: 'ab'.repeat(32) }

function bootstrap(roomId: string, token: string, bindings: Record<string, unknown>) {
  return GET({
    params: { roomId },
    request: new Request('https://example.invalid/bootstrap', {
      headers: { authorization: `Bearer ${token}` },
    }),
    locals: { runtime: { env: bindings } },
  } as unknown as Parameters<typeof GET>[0])
}

describe('guest call bootstrap', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getGuestBootstrap.mockResolvedValue({ kind: 'ok', data: { ready: true } })
  })

  it.each(['AR', 'BR'])('restricts %s guests to their signed room and dispatch', async country => {
    const roomId = `room-${country}`
    const callId = `dispatch-${country}`
    const other = country === 'AR' ? 'BR' : 'AR'
    const guestName = 'Synthetic'
    const token = await signGuestToken({ callId, roomId, guestName }, env.GUEST_TOKEN_SECRET)
    const dispatch = {
      id: callId, cloudflare_room_id: roomId, care_country: country, status: 'matched',
      assigned_doctor_id: 'doctor', call_id: 'call',
    }
    from.mockReturnValue({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: dispatch, error: null }),
    })
    expect((await bootstrap(roomId, token, env)).status).toBe(200)
    expect((await bootstrap(`room-${other}`, token, env)).status).toBe(403)
    const otherToken = await signGuestToken(
      { callId: `dispatch-${other}`, roomId, guestName }, env.GUEST_TOKEN_SECRET,
    )
    expect((await bootstrap(roomId, otherToken, env)).status).toBe(403)
    expect(getGuestBootstrap).toHaveBeenCalledTimes(1)
  })

  it('distinguishes missing configuration from invalid credentials before lookup', async () => {
    const token = await signGuestToken(
      { callId: 'dispatch', roomId: 'room', guestName: 'Synthetic' }, env.GUEST_TOKEN_SECRET,
    )
    const response = await bootstrap('room', token, {})
    expect(response.status).toBe(503)
    expect(await response.json()).toMatchObject({ error: { message: 'guest_token_not_configured' } })
    expect((await bootstrap('room', token, { GUEST_TOKEN_SECRET: 'cd'.repeat(32) })).status).toBe(401)
    expect(from).not.toHaveBeenCalled()
    expect(getGuestBootstrap).not.toHaveBeenCalled()
  })
})
