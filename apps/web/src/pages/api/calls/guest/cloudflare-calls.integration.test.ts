import { describe, expect, it, vi, beforeEach } from 'vitest'
import { signGuestToken } from '@/lib/calls/lib/guest-token'
import { POST } from './cloudflare-calls'

const guest = { roomId: 'room-jordan-1', callId: 'call-1', guestName: 'Synthetic' }
const env = {
  GUEST_TOKEN_SECRET: 'ab'.repeat(32),
  CLOUDFLARE_CALLS_APP_ID: 'cf-app',
  CLOUDFLARE_CALLS_APP_SECRET: 'cf-secret',
}
let mediaAccessResult: 'allowed' | 'payment_required' = 'allowed'

const sfuProxyMock = vi.fn(async () => ({
  status: 200,
  headers: { 'Content-Type': 'application/json' },
  body: { sessionId: 'cf-session-1' },
}))

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: () => ({}),
}))

vi.mock('@/lib/calls/lib/guest-dispatch-access', () => ({
  verifyGuestDispatchAccess: vi.fn(async () => ({ kind: 'ok', dispatchRequestId: guest.callId })),
}))

vi.mock('@/lib/pharmacy/payments/jordan-media-access', () => ({
  checkJordanMediaAccess: vi.fn(async () => mediaAccessResult),
}))

vi.mock('@/lib/calls/sfu-room-binding', () => ({
  handleRoomBoundCloudflareProxy: () => sfuProxyMock(),
}))

async function callProxy(roomId: string, bindings: Record<string, unknown> = env) {
  const token = await signGuestToken(guest, env.GUEST_TOKEN_SECRET)
  return POST({
    request: new Request(`https://example.invalid/api/calls/guest/cloudflare-calls?token=${token}`, {
      method: 'POST',
      body: JSON.stringify({ roomId }),
    }),
    locals: { runtime: { env: bindings } },
  } as never)
}

describe('POST /api/calls/guest/cloudflare-calls Jordan media gate integration', () => {
  beforeEach(() => {
    mediaAccessResult = 'allowed'
    sfuProxyMock.mockClear()
  })

  it('stops before forwarding when the guest signing key is unavailable', async () => {
    const res = await callProxy(guest.roomId, {})
    expect(res.status).toBe(503)
    expect(sfuProxyMock).not.toHaveBeenCalled()
  })

  it('blocks forged roomId with 403 before touching Cloudflare SFU', async () => {
    const res = await callProxy('room-other-forged')

    expect(res.status).toBe(403)
    expect(sfuProxyMock).not.toHaveBeenCalled()
  })

  it('blocks unpaid Brazil Jordan guest calls with 402 before touching Cloudflare SFU', async () => {
    mediaAccessResult = 'payment_required'
    const res = await callProxy(guest.roomId)

    expect(res.status).toBe(402)
    expect(sfuProxyMock).not.toHaveBeenCalled()
  })

  it('forwards to Cloudflare SFU only when guest token, dispatch access, and Jordan payment gate all pass', async () => {
    const res = await callProxy(guest.roomId)

    expect(res.status).toBe(200)
    expect(sfuProxyMock).toHaveBeenCalledTimes(1)
  })
})
