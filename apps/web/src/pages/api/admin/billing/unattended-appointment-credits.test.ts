import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  sweepCalls: [] as Array<Record<string, unknown>>,
}))

vi.mock('@autamedica/shared', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  getServerEnvOrDefault: vi.fn(() => undefined),
}))

vi.mock('@/lib/api-auth', () => ({
  ADMIN_ROLES: ['organization_admin', 'platform_admin', 'admin'],
  withAuthRole: vi.fn(async () => new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 })),
  isAuthed: (res: unknown) => !(res instanceof Response),
}))

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: vi.fn(() => ({})),
}))

vi.mock('@/lib/payments/unattended-appointment-credit.service', () => ({
  unattendedAppointmentCreditService: {
    runOperationalSweep: vi.fn(async (_admin: unknown, options: Record<string, unknown>) => {
      state.sweepCalls.push(options)
      const autoEnabled =
        (options.runtimeEnv as Record<string, unknown> | undefined)?.UNATTENDED_APPOINTMENT_CREDIT_AUTO_ENABLED === 'true'
      const dryRun = options.dryRun !== false
      return {
        dryRun,
        effectiveDryRun: dryRun || !autoEnabled,
        autoEnabled,
        providerAvailable: true,
        providerSource: 'attendance_backend_1430',
        schemaAvailable: true,
        window: {
          fromIso: '2026-12-28T18:00:00.000Z',
          toIso: '2026-12-29T18:00:00.000Z',
          lookbackHours: options.lookbackHours ?? 24,
          graceMinutes: options.graceMinutes ?? 60,
        },
        counts: {
          evaluated: 0,
          eligible: 0,
          credited: 0,
          alreadyCredited: 0,
          deferredGraceWindow: 0,
          manualReview: 0,
          ineligible: 0,
          errors: 0,
        },
        totalsCentsByCurrency: {
          eligible: { ARS: 0, BRL: 0 },
          credited: { ARS: 0, BRL: 0 },
          manualReview: { ARS: 0, BRL: 0 },
        },
        items: [],
        manualReviewCandidates: [],
      }
    }),
  },
}))

import { GET, POST } from './unattended-appointment-credits'

beforeEach(() => {
  state.sweepCalls = []
})

const TEST_CRON_FIXTURE = 'test-cron-fixture-value'

describe('/api/admin/billing/unattended-appointment-credits (Ref #1428)', () => {
  it('rejects unauthenticated requests with 401', async () => {
    const res = await GET({
      request: new Request('https://www.autamedica.com/api/admin/billing/unattended-appointment-credits'),
      locals: { runtime: { env: { CRON_SECRET: TEST_CRON_FIXTURE } } },
    } as unknown as Parameters<typeof GET>[0])

    expect(res.status).toBe(401)
    expect(state.sweepCalls).toHaveLength(0)
  })

  it('GET always forces dryRun=true and rejects lookback beyond 72h (no historical backfill)', async () => {
    const okRes = await GET({
      request: new Request('https://www.autamedica.com/api/admin/billing/unattended-appointment-credits?lookback_hours=12&grace_minutes=45', {
        headers: { Authorization: `Bearer ${TEST_CRON_FIXTURE}` },
      }),
      locals: { runtime: { env: { CRON_SECRET: TEST_CRON_FIXTURE } } },
    } as unknown as Parameters<typeof GET>[0])

    expect(okRes.status).toBe(200)
    expect(state.sweepCalls[0]).toMatchObject({
      dryRun: true,
      lookbackHours: 12,
      graceMinutes: 45,
    })

    const backfillRes = await GET({
      request: new Request('https://www.autamedica.com/api/admin/billing/unattended-appointment-credits?lookback_hours=500', {
        headers: { Authorization: `Bearer ${TEST_CRON_FIXTURE}` },
      }),
      locals: { runtime: { env: { CRON_SECRET: TEST_CRON_FIXTURE } } },
    } as unknown as Parameters<typeof GET>[0])

    expect(backfillRes.status).toBe(400)
  })

  it('POST defaults to dryRun=true and requires UNATTENDED_APPOINTMENT_CREDIT_AUTO_ENABLED=true for live runs', async () => {
    const defaultPost = await POST({
      request: new Request('https://www.autamedica.com/api/admin/billing/unattended-appointment-credits', {
        method: 'POST',
        headers: { 'x-trigger-key': TEST_CRON_FIXTURE, 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }),
      locals: { runtime: { env: { TRIGGER_KEY: TEST_CRON_FIXTURE } } },
    } as unknown as Parameters<typeof POST>[0])

    expect(defaultPost.status).toBe(200)
    const defaultJson = await defaultPost.json()
    expect(defaultJson.data.dryRun).toBe(true)
    expect(defaultJson.data.effectiveDryRun).toBe(true)

    const livePost = await POST({
      request: new Request('https://www.autamedica.com/api/admin/billing/unattended-appointment-credits', {
        method: 'POST',
        headers: { 'x-reconciliation-cron-secret': TEST_CRON_FIXTURE, 'Content-Type': 'application/json' },
        body: JSON.stringify({ dryRun: false, graceMinutes: 60 }),
      }),
      locals: {
        runtime: {
          env: {
            RECONCILIATION_CRON_SECRET: TEST_CRON_FIXTURE,
            UNATTENDED_APPOINTMENT_CREDIT_AUTO_ENABLED: 'true',
          },
        },
      },
    } as unknown as Parameters<typeof POST>[0])

    expect(livePost.status).toBe(200)
    const liveJson = await livePost.json()
    expect(liveJson.data.dryRun).toBe(false)
    expect(liveJson.data.effectiveDryRun).toBe(false)
  })
})
