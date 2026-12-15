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

import { GET, POST } from './[interactionId]'

describe('/api/doctors/vademecum/interactions/[interactionId] (#1092)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('rejects malformed interaction ids on GET and POST', async () => {
    const rpc = vi.fn()
    mockWithAuthRole.mockResolvedValue({ user: { id: 'u1' }, supabase: { rpc } })

    const getRes = await GET({
      params: { interactionId: 'BAD_ID' },
      request: new Request('https://doctor.autamedica.com/api/doctors/vademecum/interactions/BAD_ID'),
      locals: {},
    } as never)
    expect(getRes.status).toBe(400)

    const postRes = await POST({
      params: { interactionId: 'BAD_ID' },
      request: new Request('https://doctor.autamedica.com/api/doctors/vademecum/interactions/BAD_ID', {
        method: 'POST',
        body: JSON.stringify({ verdict: 'correct' }),
      }),
      locals: {},
    } as never)
    expect(postRes.status).toBe(400)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('calls upsert_vademecum_interaction_validation with caller supabase client', async () => {
    const rpc = vi.fn(async () => ({
      data: {
        validation: { id: 'v1', interaction_id: 'INT-CH27-ETANOL-METOPROLOL', verdict: 'correct_with_nuance', revision_number: 1, status: 'active', abuse_flag_active: false },
        consensus: { total_validations: 1 },
        featured_validators: [],
        abuse_flagged: false,
      },
      error: null,
    }))
    mockWithAuthRole.mockResolvedValue({ user: { id: 'u1' }, supabase: { rpc } })

    const res = await POST({
      params: { interactionId: 'INT-CH27-ETANOL-METOPROLOL' },
      request: new Request('https://doctor.autamedica.com/api/doctors/vademecum/interactions/INT-CH27-ETANOL-METOPROLOL', {
        method: 'POST',
        body: JSON.stringify({
          verdict: 'correct_with_nuance',
          nuanceComment: 'Advertir sobre hipotensión ortostática.',
          reviewDurationMs: 11000,
        }),
      }),
      locals: {},
    } as never)

    expect(res.status).toBe(200)
    expect(rpc).toHaveBeenCalledWith('upsert_vademecum_interaction_validation', {
      p_interaction_id: 'INT-CH27-ETANOL-METOPROLOL',
      p_verdict: 'correct_with_nuance',
      p_nuance_comment: 'Advertir sobre hipotensión ortostática.',
      p_review_duration_ms: 11000,
    })
  })

  it('returns 400 when interaction is not published', async () => {
    const rpc = vi.fn(async () => ({
      data: null,
      error: { code: '22023', message: 'interaction_not_published' },
    }))
    mockWithAuthRole.mockResolvedValue({ user: { id: 'u1' }, supabase: { rpc } })

    const res = await POST({
      params: { interactionId: 'INT-APP02-001' },
      request: new Request('https://doctor.autamedica.com/api/doctors/vademecum/interactions/INT-APP02-001', {
        method: 'POST',
        body: JSON.stringify({ verdict: 'correct' }),
      }),
      locals: {},
    } as never)

    expect(res.status).toBe(400)
    expect(mockLogger.error).not.toHaveBeenCalled()
  })

  it('returns 503 SERVICE_UNAVAILABLE and logs technical error on GET/POST when RPC is missing (#1104)', async () => {
    const rpc = vi.fn(async () => ({
      data: null,
      error: {
        code: 'PGRST202',
        message: 'Could not find the function public.get_vademecum_interaction_consensus in the schema cache',
      },
    }))
    mockWithAuthRole.mockResolvedValue({ user: { id: 'u1' }, supabase: { rpc } })

    const getRes = await GET({
      params: { interactionId: 'INT-CH27-ETANOL-METOPROLOL' },
      request: new Request('https://doctor.autamedica.com/api/doctors/vademecum/interactions/INT-CH27-ETANOL-METOPROLOL'),
      locals: {},
    } as never)
    const getBody = (await getRes.json()) as { error: { code: string; message: string } }
    expect(getRes.status).toBe(503)
    expect(getBody.error.code).toBe('SERVICE_UNAVAILABLE')
    expect(getBody.error.message).toBe('vademecum_validation_unavailable')
    expect(mockLogger.error).toHaveBeenCalledWith(
      '[api/doctors/vademecum/interactions] GET RPC error',
      expect.objectContaining({ rpcCode: 'PGRST202', mappedStatus: 503 }),
    )

    const postRes = await POST({
      params: { interactionId: 'INT-CH27-ETANOL-METOPROLOL' },
      request: new Request('https://doctor.autamedica.com/api/doctors/vademecum/interactions/INT-CH27-ETANOL-METOPROLOL', {
        method: 'POST',
        body: JSON.stringify({ verdict: 'correct' }),
      }),
      locals: {},
    } as never)
    const postBody = (await postRes.json()) as { error: { code: string; message: string } }
    expect(postRes.status).toBe(503)
    expect(postBody.error.code).toBe('SERVICE_UNAVAILABLE')
    expect(postBody.error.message).toBe('vademecum_validation_unavailable')
    expect(mockLogger.error).toHaveBeenCalledWith(
      '[api/doctors/vademecum/interactions] POST RPC error',
      expect.objectContaining({ rpcCode: 'PGRST202', mappedStatus: 503 }),
    )
  })
})
