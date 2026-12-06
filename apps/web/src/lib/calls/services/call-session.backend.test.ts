import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@autamedica/shared', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  getServerEnvOrDefault: (name: string, defaultValue?: string) =>
    process.env[name] ?? defaultValue,
}))

vi.mock('@autamedica/telemedicine', () => ({
  getIceServersConfig: () => [{ urls: 'stun:stun.l.google.com:19302' }],
  hasTurnIceServer: () => false,
}))

vi.mock('@autamedica/telemedicine/server', () => ({
  handleTurnCredentials: vi.fn(),
}))

vi.mock('@/lib/calls/repos/call-session.repo', () => ({
  callSessionRepo: {},
}))

vi.mock('@/lib/payments/services/appointment-payments.service', () => ({
  appointmentPaymentsService: {
    hasApprovedPayment: vi.fn(),
  },
}))

function stubProd(value: boolean) {
  // import.meta.env.PROD is a boolean in Vite but vi.stubEnv only accepts string.
  // Bypass the type mismatch since vitest handles it correctly at runtime.
  ;(vi.stubEnv as (k: string, v: unknown) => void)('PROD', value)
}

describe('resolveRuntime', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv('PUBLIC_FORCE_WEBRTC_P2P', '')
    vi.stubEnv('CLOUDFLARE_CALLS_APP_ID', '')
    vi.stubEnv('CLOUDFLARE_CALLS_APP_SECRET', '')
    stubProd(false)
  })

  async function loadResolveRuntime() {
    vi.resetModules()
    const mod = await import('./call-session.backend')
    return mod.resolveRuntime
  }

  it('returns cloudflare-calls when credentials are present', async () => {
    vi.stubEnv('CLOUDFLARE_CALLS_APP_ID', 'app-123')
    vi.stubEnv('CLOUDFLARE_CALLS_APP_SECRET', 'secret-456')
    const resolveRuntime = await loadResolveRuntime()
    expect(resolveRuntime()).toBe('cloudflare-calls')
  })

  it('returns webrtc-p2p when PUBLIC_FORCE_WEBRTC_P2P is true', async () => {
    vi.stubEnv('PUBLIC_FORCE_WEBRTC_P2P', 'true')
    vi.stubEnv('CLOUDFLARE_CALLS_APP_ID', 'app-123')
    vi.stubEnv('CLOUDFLARE_CALLS_APP_SECRET', 'secret-456')
    const resolveRuntime = await loadResolveRuntime()
    expect(resolveRuntime()).toBe('webrtc-p2p')
  })

  it('returns webrtc-p2p in dev when credentials are missing', async () => {
    const resolveRuntime = await loadResolveRuntime()
    expect(resolveRuntime()).toBe('webrtc-p2p')
  })

  it('throws in production when credentials are missing', async () => {
    stubProd(true)
    const resolveRuntime = await loadResolveRuntime()
    expect(() => resolveRuntime()).toThrow('Cloudflare Calls credentials are required in production')
  })

  it('force P2P takes precedence over production check', async () => {
    vi.stubEnv('PUBLIC_FORCE_WEBRTC_P2P', 'true')
    stubProd(true)
    const resolveRuntime = await loadResolveRuntime()
    expect(resolveRuntime()).toBe('webrtc-p2p')
  })
}, 15000)

describe('callSessionBackendService.getGuestBootstrap (QA2 C04)', () => {
  const sampleCall = {
    id: 'call_qa_1',
    room_id: 'cf-room-general-qa-1',
    doctor_id: 'doc_qa_1',
    patient_id: 'pat_qa_1',
    status: 'accepted',
    created_at: '2026-12-06T09:00:00.000Z',
    accepted_at: '2026-12-06T09:00:05.000Z',
    ended_at: null,
    reason: null,
    appointment_id: null,
  }

  beforeEach(async () => {
    vi.clearAllMocks()
    vi.stubEnv('PUBLIC_FORCE_WEBRTC_P2P', '')
    vi.stubEnv('CLOUDFLARE_CALLS_APP_ID', '')
    vi.stubEnv('CLOUDFLARE_CALLS_APP_SECRET', '')
    vi.stubEnv('CLOUDFLARE_CALLS_TURN_KEY_ID', '')
    vi.stubEnv('CLOUDFLARE_CALLS_TURN_TOKEN', '')
    stubProd(true)
    const { resetRuntimeEnvCache } = await import('@/lib/runtime-env')
    resetRuntimeEnvCache()
  })

  async function setupService() {
    vi.resetModules()
    const repoMod = await import('@/lib/calls/repos/call-session.repo')
    Object.assign(repoMod.callSessionRepo, {
      findLatestByRoomId: vi.fn().mockResolvedValue(sampleCall),
      resolveDoctorUserId: vi.fn().mockResolvedValue('user_doc_1'),
      resolveDisplayNameByUserId: vi.fn().mockResolvedValue('Dr. QA BR'),
    })
    const { resetRuntimeEnvCache } = await import('@/lib/runtime-env')
    resetRuntimeEnvCache()
    const mod = await import('./call-session.backend')
    return mod.callSessionBackendService
  }

  it('returns explicit guest_calls_unavailable conflict instead of throwing 500 when Cloudflare Calls secrets are missing in prod', async () => {
    const service = await setupService()
    const result = await service.getGuestBootstrap(
      {} as never,
      sampleCall.room_id,
      { callId: 'dispatch_qa_1', roomId: sampleCall.room_id, guestName: 'Paciente QA Web BR' },
      'guest-jwt',
      'dispatch_qa_1',
      {},
    )
    expect(result).toEqual({ kind: 'conflict', message: 'guest_calls_unavailable' })
  })

  it('resolves cloudflare-calls from runtimeEnv and falls back cleanly to default ICE servers if TURN fetch throws', async () => {
    const service = await setupService()
    const { handleTurnCredentials } = await import('@autamedica/telemedicine/server')
    vi.mocked(handleTurnCredentials).mockRejectedValueOnce(new Error('turn_network_timeout'))

    const result = await service.getGuestBootstrap(
      {} as never,
      sampleCall.room_id,
      { callId: 'dispatch_qa_1', roomId: sampleCall.room_id, guestName: 'Paciente QA Web BR' },
      'guest-jwt',
      'dispatch_qa_1',
      {
        CLOUDFLARE_CALLS_APP_ID: 'cf-app-runtime',
        CLOUDFLARE_CALLS_APP_SECRET: 'cf-secret-runtime',
        CLOUDFLARE_CALLS_TURN_KEY_ID: 'turn-key',
        CLOUDFLARE_CALLS_TURN_TOKEN: 'turn-tok',
      },
    )

    expect(result.kind).toBe('ok')
    if (result.kind === 'ok') {
      expect(result.data.runtime).toBe('cloudflare-calls')
      expect(result.data.callId).toBe(sampleCall.id)
      expect(result.data.transport.iceServers).toEqual([{ urls: 'stun:stun.l.google.com:19302' }])
    }
  })
}, 15000)
