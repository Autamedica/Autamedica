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

import { GET } from './queue'

describe('GET /api/doctors/vademecum/queue (#1092)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('rejects unauthenticated requests with 401', async () => {
    mockWithAuthRole.mockResolvedValue(
      new Response(JSON.stringify({ success: false, error: { code: 'UNAUTHENTICATED', message: 'unauthorized' } }), {
        status: 401,
      }),
    )

    const res = await GET({
      request: new Request('https://doctor.autamedica.com/api/doctors/vademecum/queue'),
      locals: {},
    } as never)

    expect(res.status).toBe(401)
  })

  it('rejects invalid severity filter with 400 before calling RPC', async () => {
    const rpc = vi.fn()
    mockWithAuthRole.mockResolvedValue({ user: { id: 'u1' }, supabase: { rpc } })

    const res = await GET({
      request: new Request('https://doctor.autamedica.com/api/doctors/vademecum/queue?severity=invalid'),
      locals: {},
    } as never)

    expect(res.status).toBe(400)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('returns queue and coverage from authenticated caller RPCs', async () => {
    const rpc = vi.fn(async (fn: string) => {
      if (fn === 'get_vademecum_validation_queue') {
        return { data: { items: [], total: 0, limit: 10, offset: 0, featured_validators_limit: 20, caller_is_verified_doctor: true, is_admin: false }, error: null }
      }
      if (fn === 'get_vademecum_validation_coverage') {
        return { data: { total_published_interactions: 489, validated_interactions_count: 1, interactions_with_disagreement_count: 0, total_active_validations: 1, active_validators_count: 1, featured_validators_limit: 20, last_activity_at: null, by_severity: {} }, error: null }
      }
      return { data: null, error: null }
    })
    mockWithAuthRole.mockResolvedValue({ user: { id: 'u1' }, supabase: { rpc } })

    const res = await GET({
      request: new Request('https://doctor.autamedica.com/api/doctors/vademecum/queue?severity=contraindicated&limit=10'),
      locals: {},
    } as never)
    const body = (await res.json()) as { success: boolean; data: { coverage: { total_published_interactions: number } } }

    expect(res.status).toBe(200)
    expect(body.success).toBe(true)
    expect(body.data.coverage.total_published_interactions).toBe(489)
    expect(rpc).toHaveBeenCalledWith('get_vademecum_validation_queue', {
      p_severity: 'contraindicated',
      p_target_type: null,
      p_only_unvalidated_by_me: false,
      p_search: null,
      p_limit: 10,
      p_offset: 0,
    })
  })

  it('maps unverified doctor RPC error to 403', async () => {
    const rpc = vi.fn(async () => ({
      data: null,
      error: { code: '42501', message: 'doctor_verification_required' },
    }))
    mockWithAuthRole.mockResolvedValue({ user: { id: 'u1' }, supabase: { rpc } })

    const res = await GET({
      request: new Request('https://doctor.autamedica.com/api/doctors/vademecum/queue'),
      locals: {},
    } as never)

    expect(res.status).toBe(403)
    expect(mockLogger.error).not.toHaveBeenCalled()
  })

  it('returns 503 SERVICE_UNAVAILABLE and logs technical error without PII when RPC is missing (#1104)', async () => {
    const rpc = vi.fn(async () => ({
      data: null,
      error: {
        code: 'PGRST202',
        message: 'Could not find the function public.get_vademecum_validation_queue in the schema cache',
      },
    }))
    mockWithAuthRole.mockResolvedValue({ user: { id: 'u1' }, supabase: { rpc } })

    const res = await GET({
      request: new Request('https://doctor.autamedica.com/api/doctors/vademecum/queue'),
      locals: {},
    } as never)
    const body = (await res.json()) as {
      success: boolean
      error: { code: string; message: string }
    }

    expect(res.status).toBe(503)
    expect(body.success).toBe(false)
    expect(body.error.code).toBe('SERVICE_UNAVAILABLE')
    expect(body.error.message).toBe('vademecum_validation_unavailable')
    expect(mockLogger.error).toHaveBeenCalledWith(
      '[api/doctors/vademecum/queue] GET RPC error',
      expect.objectContaining({
        rpcCode: 'PGRST202',
        mappedCode: 'SERVICE_UNAVAILABLE',
        mappedStatus: 503,
      }),
    )
  })
})
