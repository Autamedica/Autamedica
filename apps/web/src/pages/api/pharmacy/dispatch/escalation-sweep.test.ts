import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockCreateAstroAdminClient = vi.fn()
const mockRunSweep = vi.fn()

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: (...args: unknown[]) => mockCreateAstroAdminClient(...args),
}))

vi.mock('@/lib/pharmacy/services/dispatch-escalation-ladder.service', () => ({
  DEFAULT_ESCALATION_COOLDOWN_MINUTES: 15,
  runFundedDispatchEscalationSweep: (...args: unknown[]) => mockRunSweep(...args),
}))

vi.mock('@autamedica/shared', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

import { GET, POST } from './escalation-sweep'

describe('/api/pharmacy/dispatch/escalation-sweep', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockCreateAstroAdminClient.mockReturnValue({})
    mockRunSweep.mockResolvedValue({
      dryRun: false,
      evaluated: 1,
      step0Triggered: 1,
      step2PushSent: 0,
      step2TokensInvalidated: 0,
      step5WhatsappQueuedOpenClaw: 0,
      step5EmailSent: 0,
      step10OpsQueuedOpenClaw: 0,
      skippedDuplicate: 0,
      skippedCutoff: 0,
      skippedDisabled: 0,
      failed: 0,
      errors: [],
    })
  })

  it('rejects unauthenticated requests with 401', async () => {
    const res = await POST({
      request: new Request('http://localhost/api/pharmacy/dispatch/escalation-sweep', { method: 'POST' }),
      locals: { runtime: { env: { CRON_SECRET: 'expected-secret' } } },
    } as never)

    expect(res.status).toBe(401)
    expect(mockRunSweep).not.toHaveBeenCalled()
  })

  it('executes sweep on authorized POST without passing any server WhatsApp credentials', async () => {
    const res = await POST({
      request: new Request('http://localhost/api/pharmacy/dispatch/escalation-sweep?limit=20', {
        method: 'POST',
        headers: { Authorization: 'Bearer expected-secret' },
      }),
      locals: {
        runtime: {
          env: {
            CRON_SECRET: 'expected-secret',
            DISPATCH_ESCALATION_WHATSAPP_ENABLED: 'true',
            DISPATCH_ESCALATION_EMAIL_ENABLED: 'false',
          },
        },
      },
    } as never)

    expect(res.status).toBe(200)
    expect(mockRunSweep).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        dryRun: false,
        requestLimit: 20,
        whatsappEnabled: true,
        emailEnabled: false,
      }),
    )
    const passedConfig = mockRunSweep.mock.calls[0]?.[1] as Record<string, unknown>
    expect('openclawUrl' in passedConfig).toBe(false)
    expect('openclawToken' in passedConfig).toBe(false)
  })

  it('defaults GET to dryRun unless run=true is explicitly passed', async () => {
    const res = await GET({
      request: new Request('http://localhost/api/pharmacy/dispatch/escalation-sweep', {
        method: 'GET',
        headers: { 'x-trigger-key': 'expected-secret' },
      }),
      locals: { runtime: { env: { CRON_SECRET: 'expected-secret' } } },
    } as never)

    expect(res.status).toBe(200)
    expect(mockRunSweep).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ dryRun: true }),
    )
  })
})
