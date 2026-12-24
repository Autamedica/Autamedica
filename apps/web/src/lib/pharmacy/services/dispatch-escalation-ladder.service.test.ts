import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  buildEduardoOpenClawAlert,
  buildQueueInviteMessage,
  isRequestStillActiveForEscalation,
  resolveDueEscalationSteps,
  runFundedDispatchEscalationSweep,
  type EscalationDoctorCandidate,
  type FundedSearchingDispatch,
  type OpenClawQueuePayload,
} from './dispatch-escalation-ladder.service'

interface MockLedgerRow {
  id: string
  dispatch_request_id: string
  escalation_step: string
  doctor_id: string | null
  channel: string
  status: string
  provider_status?: string | null
  provider_error_code?: string | null
  metadata?: Record<string, unknown>
}

function createMockSupabase(options: {
  fundedRequests: FundedSearchingDispatch[]
  liveStatusById: Record<string, { status: string; assigned_doctor_id: string | null; search_timeout_at: string | null }>
  candidatesByChannel?: Partial<Record<'push' | 'whatsapp' | 'email', EscalationDoctorCandidate[]>>
}) {
  const ledger: MockLedgerRow[] = []
  let seq = 0

  const dedupeKey = (r: {
    dispatch_request_id: string
    escalation_step: string
    doctor_id: string | null
    channel: string
  }) => `${r.dispatch_request_id}|${r.escalation_step}|${r.doctor_id ?? 'OPS'}|${r.channel}`

  const seen = new Set<string>()

  const admin = {
    rpc: vi.fn(async (fn: string, args?: Record<string, unknown>) => {
      if (fn === 'advance_expired_dispatch_offers') return { data: null, error: null }
      if (fn === 'list_funded_searching_dispatches_for_escalation') {
        return { data: options.fundedRequests, error: null }
      }
      if (fn === 'match_dispatch_doctors') {
        return { data: { success: true, code: 'NO_ELIGIBLE_DOCTORS' }, error: null }
      }
      if (fn === 'list_dispatch_escalation_candidates') {
        const channel = String(args?.p_channel ?? 'push') as 'push' | 'whatsapp' | 'email'
        return { data: options.candidatesByChannel?.[channel] ?? [], error: null }
      }
      return { data: null, error: null }
    }),
    from: vi.fn((table: string) => {
      if (table === 'pharmacy_dispatch_requests') {
        return {
          select: () => ({
            eq: (_col: string, id: string) => ({
              maybeSingle: async () => ({
                data: options.liveStatusById[id] ?? null,
                error: null,
              }),
            }),
          }),
        }
      }
      if (table === 'dispatch_escalation_notifications') {
        return {
          insert: (payload: Omit<MockLedgerRow, 'id'>) => ({
            select: () => ({
              maybeSingle: async () => {
                const key = dedupeKey(payload)
                if (seen.has(key)) {
                  return { data: null, error: { code: '23505', message: 'duplicate key' } }
                }
                seen.add(key)
                seq += 1
                const row: MockLedgerRow = { ...payload, id: `esc-${seq}` }
                ledger.push(row)
                return { data: { id: row.id }, error: null }
              },
            }),
          }),
          update: (patch: Partial<MockLedgerRow>) => ({
            eq: (_col: string, id: string) => {
              const target = ledger.find((r) => r.id === id)
              if (target) Object.assign(target, patch)
              return Promise.resolve({ data: null, error: null })
            },
          }),
        }
      }
      throw new Error(`Unexpected table ${table}`)
    }),
  } as unknown as SupabaseClient

  return { admin, ledger }
}

describe('dispatch-escalation-ladder.service', () => {
  it('resolves exact minute 0 / 2 / 5 (activatable) / 10 thresholds', () => {
    expect(resolveDueEscalationSteps(30, { whatsappEnabled: false, emailEnabled: false })).toEqual([
      'min_0_fresh_duty',
    ])
    expect(resolveDueEscalationSteps(120, { whatsappEnabled: false, emailEnabled: false })).toEqual([
      'min_0_fresh_duty',
      'min_2_push_broadcast',
    ])
    expect(resolveDueEscalationSteps(300, { whatsappEnabled: false, emailEnabled: false })).toEqual([
      'min_0_fresh_duty',
      'min_2_push_broadcast',
    ])
    expect(resolveDueEscalationSteps(300, { whatsappEnabled: true, emailEnabled: true })).toEqual([
      'min_0_fresh_duty',
      'min_2_push_broadcast',
      'min_5_whatsapp',
      'min_5_email',
    ])
    expect(resolveDueEscalationSteps(600, { whatsappEnabled: true, emailEnabled: false })).toEqual([
      'min_0_fresh_duty',
      'min_2_push_broadcast',
      'min_5_whatsapp',
      'min_10_ops_whatsapp',
    ])
  })

  it('produces strictly non-clinical copy for AR/BR queue invites and Eduardo OpenClaw alert', () => {
    const ar = buildQueueInviteMessage('AR')
    const br = buildQueueInviteMessage('BR')
    expect(ar.text).toContain('AutaMedica (AR)')
    expect(br.text).toContain('AutaMedica (BR)')
    expect(ar.text.toLowerCase()).not.toContain('síntoma')
    expect(ar.text.toLowerCase()).not.toContain('dni')

    const opsAlert = buildEduardoOpenClawAlert({
      requestId: '11111111-2222-3333-4444-555555555555',
      country: 'AR',
      waitingMinutes: 10,
      fundingSource: 'consultation_credit',
      freshOnDutyCount: 0,
      pushSentCount: 2,
      whatsappQueuedCount: 1,
      emailSentCount: 0,
      timestampIso: '2026-12-24T15:40:00.000Z',
    })
    expect(opsAlert).toContain('[AutaMedica Guardia AR]')
    expect(opsAlert).toContain('11111111')
    expect(opsAlert).toContain('crédito acreditado')
    expect(opsAlert).toContain('Guardia fresca en país: 0')
    expect(opsAlert).toContain('push=2, whatsapp_openclaw=1, email=0')
  })

  it('cuts off inactive, assigned, cancelled, or expired requests', () => {
    const now = Date.parse('2026-12-24T15:40:00.000Z')
    expect(
      isRequestStillActiveForEscalation(
        { status: 'searching', assigned_doctor_id: null, search_timeout_at: '2026-12-24T15:50:00.000Z' },
        now,
      ),
    ).toBe(true)
    expect(
      isRequestStillActiveForEscalation(
        { status: 'matched', assigned_doctor_id: 'doc-1', search_timeout_at: '2026-12-24T15:50:00.000Z' },
        now,
      ),
    ).toBe(false)
    expect(
      isRequestStillActiveForEscalation(
        { status: 'cancelled', assigned_doctor_id: null, search_timeout_at: '2026-12-24T15:50:00.000Z' },
        now,
      ),
    ).toBe(false)
    expect(
      isRequestStillActiveForEscalation(
        { status: 'searching', assigned_doctor_id: null, search_timeout_at: '2026-12-24T15:39:00.000Z' },
        now,
      ),
    ).toBe(false)
  })

  it('executes full 0/2/5/10 ladder via phone OpenClaw queue without server WhatsApp credentials, enforces idempotency, and cleans invalid FCM tokens', async () => {
    const reqId = '11111111-2222-3333-4444-555555555555'
    const nowIso = '2026-12-24T15:40:00.000Z'
    const mock = createMockSupabase({
      fundedRequests: [
        {
          dispatch_request_id: reqId,
          care_country: 'AR',
          funding_source: 'direct_payment',
          search_started_at: '2026-12-24T15:29:00.000Z',
          search_timeout_at: '2026-12-24T15:50:00.000Z',
          waiting_seconds: 660,
          fresh_on_duty_count: 0,
        },
      ],
      liveStatusById: {
        [reqId]: {
          status: 'searching',
          assigned_doctor_id: null,
          search_timeout_at: '2026-12-24T15:50:00.000Z',
        },
      },
      candidatesByChannel: {
        push: [
          { doctor_id: 'doc-1', user_id: 'user-1', care_country: 'AR', phone: null, email: null, cooldown_minutes: 15 },
          { doctor_id: 'doc-2', user_id: 'user-2', care_country: 'AR', phone: null, email: null, cooldown_minutes: 15 },
        ],
        whatsapp: [
          { doctor_id: 'doc-1', user_id: 'user-1', care_country: 'AR', phone: '+5491111111111', email: null, cooldown_minutes: 15 },
        ],
        email: [
          { doctor_id: 'doc-1', user_id: 'user-1', care_country: 'AR', phone: null, email: 'doc1@example.test', cooldown_minutes: 15 },
        ],
      },
    })

    const clearedTokens: string[] = []
    const openClawQueued: OpenClawQueuePayload[] = []
    const sendPush = vi.fn(async ({ userId }: { userId: string }) =>
      userId === 'user-2'
        ? { status: 'token_invalid' as const, errorCode: 'UNREGISTERED' }
        : { status: 'accepted_by_fcm' as const },
    )
    const enqueueOpenClawWhatsApp = vi.fn(async (payload: OpenClawQueuePayload) => {
      openClawQueued.push(payload)
      return { ok: true, providerStatus: 'pending_phone_openclaw' }
    })
    const sendEmail = vi.fn(async () => ({ ok: true, providerStatus: 'accepted_by_brevo' }))

    const first = await runFundedDispatchEscalationSweep(mock.admin, {
      whatsappEnabled: true,
      emailEnabled: true,
      now: () => new Date(nowIso),
      adapters: {
        sendPush,
        enqueueOpenClawWhatsApp,
        sendEmail,
        clearInvalidFcmToken: async (userId) => {
          clearedTokens.push(userId)
        },
      },
    })

    expect(first).toMatchObject({
      evaluated: 1,
      step0Triggered: 1,
      step2PushSent: 1,
      step2TokensInvalidated: 1,
      step5WhatsappQueuedOpenClaw: 1,
      step5EmailSent: 1,
      step10OpsQueuedOpenClaw: 1,
      skippedDuplicate: 0,
      skippedCutoff: 0,
      failed: 0,
    })
    expect(clearedTokens).toEqual(['user-2'])
    expect(openClawQueued.map((item) => [item.step, item.targetRole, item.doctorId])).toEqual([
      ['min_5_whatsapp', 'doctor', 'doc-1'],
      ['min_10_ops_whatsapp', 'ops_eduardo', null],
    ])
    expect(
      mock.ledger.filter((r) => r.status === 'queued_for_openclaw').map((r) => r.escalation_step),
    ).toEqual(['min_5_whatsapp', 'min_10_ops_whatsapp'])

    // Replay the exact same sweep: idempotency must block all duplicate sends/enqueues.
    const replay = await runFundedDispatchEscalationSweep(mock.admin, {
      whatsappEnabled: true,
      emailEnabled: true,
      now: () => new Date(nowIso),
      adapters: { sendPush, enqueueOpenClawWhatsApp, sendEmail },
    })

    expect(replay.step0Triggered).toBe(0)
    expect(replay.step2PushSent).toBe(0)
    expect(replay.step5WhatsappQueuedOpenClaw).toBe(0)
    expect(replay.step5EmailSent).toBe(0)
    expect(replay.step10OpsQueuedOpenClaw).toBe(0)
    expect(replay.skippedDuplicate).toBe(6)
    expect(sendPush).toHaveBeenCalledTimes(2)
    expect(enqueueOpenClawWhatsApp).toHaveBeenCalledTimes(2)
    expect(sendEmail).toHaveBeenCalledTimes(1)
  })

  it('keeps minute-5 WhatsApp/Email disabled by default and queues minute-10 Eduardo alert in OpenClaw DB queue without server credentials', async () => {
    const reqId = '22222222-2222-3333-4444-555555555555'
    const mock = createMockSupabase({
      fundedRequests: [
        {
          dispatch_request_id: reqId,
          care_country: 'BR',
          funding_source: 'consultation_credit',
          search_started_at: '2026-12-24T15:25:00.000Z',
          search_timeout_at: '2026-12-24T15:50:00.000Z',
          waiting_seconds: 900,
          fresh_on_duty_count: 0,
        },
      ],
      liveStatusById: {
        [reqId]: {
          status: 'searching',
          assigned_doctor_id: null,
          search_timeout_at: '2026-12-24T15:50:00.000Z',
        },
      },
      candidatesByChannel: { push: [] },
    })

    const summary = await runFundedDispatchEscalationSweep(mock.admin, {
      now: () => new Date('2026-12-24T15:40:00.000Z'),
    })

    expect(summary.step5WhatsappQueuedOpenClaw).toBe(0)
    expect(summary.step5EmailSent).toBe(0)
    expect(summary.skippedDisabled).toBe(2)
    expect(summary.step10OpsQueuedOpenClaw).toBe(1)
    expect(
      mock.ledger.some(
        (r) =>
          r.escalation_step === 'min_10_ops_whatsapp' &&
          r.channel === 'whatsapp' &&
          r.status === 'queued_for_openclaw' &&
          r.provider_status === 'pending_phone_openclaw',
      ),
    ).toBe(true)
  })

  it('halts immediately mid-sweep if the request is claimed, cancelled, or expired', async () => {
    const reqId = '33333333-2222-3333-4444-555555555555'
    const mock = createMockSupabase({
      fundedRequests: [
        {
          dispatch_request_id: reqId,
          care_country: 'AR',
          funding_source: 'direct_payment',
          search_started_at: '2026-12-24T15:25:00.000Z',
          search_timeout_at: '2026-12-24T15:50:00.000Z',
          waiting_seconds: 900,
          fresh_on_duty_count: 0,
        },
      ],
      liveStatusById: {
        [reqId]: {
          status: 'matched',
          assigned_doctor_id: 'doc-claimed',
          search_timeout_at: '2026-12-24T15:50:00.000Z',
        },
      },
    })

    const sendPush = vi.fn()
    const enqueueOpenClawWhatsApp = vi.fn()

    const summary = await runFundedDispatchEscalationSweep(mock.admin, {
      now: () => new Date('2026-12-24T15:40:00.000Z'),
      adapters: { sendPush, enqueueOpenClawWhatsApp },
    })

    expect(summary.skippedCutoff).toBe(1)
    expect(summary.step0Triggered).toBe(0)
    expect(summary.step2PushSent).toBe(0)
    expect(summary.step10OpsQueuedOpenClaw).toBe(0)
    expect(sendPush).not.toHaveBeenCalled()
    expect(enqueueOpenClawWhatsApp).not.toHaveBeenCalled()
  })
})
