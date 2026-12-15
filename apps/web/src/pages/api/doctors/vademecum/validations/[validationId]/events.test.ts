import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockWithAuthRole = vi.fn()
const mockLogger = vi.hoisted(() => ({
  warn: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  debug: vi.fn(),
}))

vi.mock('@/lib/api-auth', () => ({
  DOCTOR_ROLES: ['doctor', 'organization_admin', 'platform_admin', 'admin'],
  withAuthRole: (...args: unknown[]) => mockWithAuthRole(...args),
  isAuthed: (val: unknown) => Boolean(val && typeof val === 'object' && 'user' in val),
}))

vi.mock('@autamedica/shared', () => ({
  logger: mockLogger,
}))

import { POST } from './events'

const VALID_ID = '550e8400-e29b-41d4-a716-446655440000'

describe('POST /api/doctors/vademecum/validations/[validationId]/events (#1092)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('rejects invalid validation UUID and short reason', async () => {
    const rpc = vi.fn()
    mockWithAuthRole.mockResolvedValue({ user: { id: 'u1' }, supabase: { rpc } })

    const badUuid = await POST({
      params: { validationId: 'invalid' },
      request: new Request('https://doctor.autamedica.com/api/doctors/vademecum/validations/invalid/events', {
        method: 'POST',
        body: JSON.stringify({ eventType: 'peer_revert', reason: 'Motivo clínico válido para revisión.' }),
      }),
      locals: {},
    } as never)
    expect(badUuid.status).toBe(400)

    const shortReason = await POST({
      params: { validationId: VALID_ID },
      request: new Request(`https://doctor.autamedica.com/api/doctors/vademecum/validations/${VALID_ID}/events`, {
        method: 'POST',
        body: JSON.stringify({ eventType: 'peer_revert', reason: 'corto' }),
      }),
      locals: {},
    } as never)
    expect(shortReason.status).toBe(400)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('records peer event via authenticated RPC', async () => {
    const rpc = vi.fn(async () => ({
      data: {
        event_id: 'evt-1',
        validation_id: VALID_ID,
        interaction_id: 'INT-CH27-ETANOL-METOPROLOL',
        event_type: 'peer_dispute',
        history_action: 'peer_disputed',
        state_changed: false,
        status: 'active',
        abuse_flag_active: false,
        quorum_count: 0,
        quorum_required: 0,
      },
      error: null,
    }))
    mockWithAuthRole.mockResolvedValue({ user: { id: 'u1' }, supabase: { rpc } })

    const res = await POST({
      params: { validationId: VALID_ID },
      request: new Request(`https://doctor.autamedica.com/api/doctors/vademecum/validations/${VALID_ID}/events`, {
        method: 'POST',
        body: JSON.stringify({
          eventType: 'peer_dispute',
          reason: 'Solicito revisar la ventana de inicio con fuente primaria.',
        }),
      }),
      locals: {},
    } as never)

    expect(res.status).toBe(200)
    expect(rpc).toHaveBeenCalledWith('record_vademecum_validation_peer_event', {
      p_validation_id: VALID_ID,
      p_event_type: 'peer_dispute',
      p_reason: 'Solicito revisar la ventana de inicio con fuente primaria.',
    })
  })

  it('returns 403 when caller tries to moderate own validation', async () => {
    const rpc = vi.fn(async () => ({
      data: null,
      error: { code: '42501', message: 'cannot_moderate_own_validation' },
    }))
    mockWithAuthRole.mockResolvedValue({ user: { id: 'u1' }, supabase: { rpc } })

    const res = await POST({
      params: { validationId: VALID_ID },
      request: new Request(`https://doctor.autamedica.com/api/doctors/vademecum/validations/${VALID_ID}/events`, {
        method: 'POST',
        body: JSON.stringify({
          eventType: 'peer_revert',
          reason: 'Intento de moderar mi propia validación.',
        }),
      }),
      locals: {},
    } as never)

    expect(res.status).toBe(403)
    expect(mockLogger.error).not.toHaveBeenCalled()
  })

  it('returns 503 SERVICE_UNAVAILABLE and logs technical error when RPC is missing (#1104)', async () => {
    const rpc = vi.fn(async () => ({
      data: null,
      error: {
        code: 'PGRST202',
        message: 'Could not find the function public.record_vademecum_validation_peer_event in the schema cache',
      },
    }))
    mockWithAuthRole.mockResolvedValue({ user: { id: 'u1' }, supabase: { rpc } })

    const res = await POST({
      params: { validationId: VALID_ID },
      request: new Request(`https://doctor.autamedica.com/api/doctors/vademecum/validations/${VALID_ID}/events`, {
        method: 'POST',
        body: JSON.stringify({
          eventType: 'peer_dispute',
          reason: 'Solicito revisar la interacción con fuente primaria.',
        }),
      }),
      locals: {},
    } as never)
    const body = (await res.json()) as { error: { code: string; message: string } }

    expect(res.status).toBe(503)
    expect(body.error.code).toBe('SERVICE_UNAVAILABLE')
    expect(body.error.message).toBe('vademecum_validation_unavailable')
    expect(mockLogger.error).toHaveBeenCalledWith(
      '[api/doctors/vademecum/validations/events] POST RPC error',
      expect.objectContaining({ rpcCode: 'PGRST202', mappedStatus: 503 }),
    )
  })
})
