import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockWithAuthRole = vi.fn()
const mockCreateAstroAdminClient = vi.fn()

vi.mock('@/lib/api-auth', () => ({
  DOCTOR_ROLES: ['doctor'],
  withAuthRole: (...args: unknown[]) => mockWithAuthRole(...args),
  isAuthed: (val: unknown) => Boolean(val && typeof val === 'object' && 'user' in val),
}))

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: (...args: unknown[]) => mockCreateAstroAdminClient(...args),
}))

vi.mock('@autamedica/shared', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

import { GET, PATCH } from './alert-preferences'

describe('/api/doctors/on-duty/alert-preferences', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockWithAuthRole.mockResolvedValue({
      user: { id: 'user-doc-1' },
      role: 'doctor',
    })
  })

  it('returns default opt-in false for all channels when no preference row exists', async () => {
    mockCreateAstroAdminClient.mockReturnValue({
      from: (table: string) => {
        if (table === 'doctors') {
          return {
            select: () => ({
              eq: () => ({ maybeSingle: async () => ({ data: { id: 'doc-1' }, error: null }) }),
            }),
          }
        }
        return {
          select: () => ({
            eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
          }),
        }
      },
    })

    const res = await GET({
      request: new Request('http://localhost/api/doctors/on-duty/alert-preferences'),
      locals: { runtime: { env: {} } },
    } as never)

    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      success: boolean
      data: {
        queueInvitePushEnabled: boolean
        queueInviteWhatsappEnabled: boolean
        queueInviteEmailEnabled: boolean
        cooldownMinutes: number
      }
    }
    expect(body.success).toBe(true)
    expect(body.data).toEqual({
      queueInvitePushEnabled: false,
      queueInviteWhatsappEnabled: false,
      queueInviteEmailEnabled: false,
      cooldownMinutes: 15,
    })
  })

  it('persists explicit doctor opt-in via PATCH while keeping untouched channels false', async () => {
    let upserted: Record<string, unknown> | null = null
    mockCreateAstroAdminClient.mockReturnValue({
      from: (table: string) => {
        if (table === 'doctors') {
          return {
            select: () => ({
              eq: () => ({ maybeSingle: async () => ({ data: { id: 'doc-1' }, error: null }) }),
            }),
          }
        }
        return {
          select: () => ({
            eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
          }),
          upsert: (payload: Record<string, unknown>) => {
            upserted = payload
            return {
              select: () => ({
                single: async () => ({ data: payload, error: null }),
              }),
            }
          },
        }
      },
    })

    const res = await PATCH({
      request: new Request('http://localhost/api/doctors/on-duty/alert-preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ queueInvitePushEnabled: true, cooldownMinutes: 20 }),
      }),
      locals: { runtime: { env: {} } },
    } as never)

    expect(res.status).toBe(200)
    expect(upserted).toMatchObject({
      doctor_id: 'doc-1',
      user_id: 'user-doc-1',
      queue_invite_push_enabled: true,
      queue_invite_whatsapp_enabled: false,
      queue_invite_email_enabled: false,
      cooldown_minutes: 20,
    })
  })

  it('rejects empty or out-of-range PATCH payloads with 400', async () => {
    const res = await PATCH({
      request: new Request('http://localhost/api/doctors/on-duty/alert-preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cooldownMinutes: 2 }),
      }),
      locals: { runtime: { env: {} } },
    } as never)

    expect(res.status).toBe(400)
  })
})
