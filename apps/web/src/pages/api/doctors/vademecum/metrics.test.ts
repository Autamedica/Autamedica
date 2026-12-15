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

import { GET } from './metrics'

describe('GET /api/doctors/vademecum/metrics (#1094)', () => {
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
      request: new Request('https://doctor.autamedica.com/api/doctors/vademecum/metrics'),
      locals: {},
    } as never)

    expect(res.status).toBe(401)
  })

  it('maps unverified doctor RPC error to 403', async () => {
    const rpc = vi.fn(async () => ({
      data: null,
      error: { code: '42501', message: 'doctor_verification_required' },
    }))
    mockWithAuthRole.mockResolvedValue({ user: { id: 'u1' }, supabase: { rpc } })

    const res = await GET({
      request: new Request('https://doctor.autamedica.com/api/doctors/vademecum/metrics'),
      locals: {},
    } as never)

    expect(res.status).toBe(403)
    expect(mockLogger.error).not.toHaveBeenCalled()
  })

  it('returns policy, caller metrics, and telemetry from caller RPC', async () => {
    const payload = {
      policy: {
        dispatch_boost_max_bps: 1000,
        dispatch_boost_cap: 0.1,
        visibility_boost_max_points: 10,
        recency_window_days: 30,
        base_weight_per_validation: 10,
        critical_bonus_weight: 10,
        recency_bonus_weight: 5,
        full_cap_weight_points: 250,
        live_presence_mandatory: true,
      },
      my_metrics: null,
      telemetry: {
        total_published_interactions: 489,
        validated_interactions_count: 10,
        dense_consensus_interactions_count: 2,
        active_validators_count: 3,
        avg_review_duration_ms: 14500,
        open_abuse_signals_count: 1,
        peer_reverted_count: 0,
        peer_disputed_events_count: 1,
      },
    }
    const rpc = vi.fn(async () => ({ data: payload, error: null }))
    mockWithAuthRole.mockResolvedValue({ user: { id: 'u1' }, supabase: { rpc } })

    const res = await GET({
      request: new Request('https://doctor.autamedica.com/api/doctors/vademecum/metrics'),
      locals: {},
    } as never)
    const body = (await res.json()) as { success: boolean; data: { available: boolean; metrics: typeof payload } }

    expect(res.status).toBe(200)
    expect(body.success).toBe(true)
    expect(body.data.available).toBe(true)
    expect(body.data.metrics.policy.dispatch_boost_max_bps).toBe(1000)
    expect(rpc).toHaveBeenCalledWith('get_vademecum_validator_metrics')
  })

  it('returns available=false gracefully when RPC is missing pre-migration', async () => {
    const rpc = vi.fn(async () => ({
      data: null,
      error: { code: 'PGRST202', message: 'Could not find the function public.get_vademecum_validator_metrics' },
    }))
    mockWithAuthRole.mockResolvedValue({ user: { id: 'u1' }, supabase: { rpc } })

    const res = await GET({
      request: new Request('https://doctor.autamedica.com/api/doctors/vademecum/metrics'),
      locals: {},
    } as never)
    const body = (await res.json()) as { success: boolean; data: { available: boolean; metrics: null } }

    expect(res.status).toBe(200)
    expect(body.success).toBe(true)
    expect(body.data.available).toBe(false)
    expect(body.data.metrics).toBeNull()
    expect(mockLogger.warn).toHaveBeenCalledWith(
      '[api/doctors/vademecum/metrics] RPC unavailable',
      expect.objectContaining({ rpcCode: 'PGRST202' }),
    )
    expect(mockLogger.error).not.toHaveBeenCalled()
  })

  it('returns 500 and logs technical error on unexpected RPC failure (#1104)', async () => {
    const rpc = vi.fn(async () => ({
      data: null,
      error: { code: 'XX000', message: 'unexpected db error' },
    }))
    mockWithAuthRole.mockResolvedValue({ user: { id: 'u1' }, supabase: { rpc } })

    const res = await GET({
      request: new Request('https://doctor.autamedica.com/api/doctors/vademecum/metrics'),
      locals: {},
    } as never)

    expect(res.status).toBe(500)
    expect(mockLogger.error).toHaveBeenCalledWith(
      '[api/doctors/vademecum/metrics] GET RPC error',
      expect.objectContaining({ rpcCode: 'XX000', mappedStatus: 500 }),
    )
  })
})
