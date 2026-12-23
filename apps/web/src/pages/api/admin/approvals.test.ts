import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  admin: vi.fn(),
  rpc: vi.fn(),
  decisionRow: null as null | Record<string, unknown>,
  listRows: [] as Array<Record<string, unknown>>,
  updatedPayload: null as null | Record<string, unknown>,
  auditInsert: vi.fn(),
  notificationInsert: vi.fn(),
}))

vi.mock('@/lib/api-auth', () => ({
  withAuthRole: mocks.auth,
  isAuthed: (value: unknown) => !(value instanceof Response),
}))
vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: mocks.admin,
}))
vi.mock('@/lib/pharmacy/payments/refunds', () => ({
  refundPharmacyDispatchPayment: vi.fn(async () => ({ success: true })),
}))

import { GET, POST } from './approvals'

const adminA = 'b617d594-7a4e-4090-ae35-20451787ca23'
const adminB = 'd918c201-5f3b-4c11-9e12-112233445566'
const approvalId = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d'
const paymentId = 'b5efb198-70ee-48f2-a8c1-1499e5dded06'

function makeDb() {
  return {
    rpc: mocks.rpc,
    from(table: string) {
      const chain: Record<string, unknown> = {
        select: vi.fn(() => chain),
        eq: vi.fn(() => chain),
        in: vi.fn(async () => ({ data: [], error: null })),
        order: vi.fn(() => chain),
        limit: vi.fn(async () => ({ data: mocks.listRows, error: null })),
        maybeSingle: vi.fn(async () => {
          if (table === 'admin_approval_decisions') {
            return { data: mocks.decisionRow, error: null }
          }
          return { data: { id: 'ledger-1' }, error: null }
        }),
        update: vi.fn((patch: Record<string, unknown>) => {
          if (table === 'admin_approval_decisions') {
            mocks.updatedPayload = patch
          }
          return {
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                select: vi.fn(() => ({
                  maybeSingle: vi.fn(async () => ({
                    data: { ...(mocks.decisionRow ?? {}), ...patch },
                    error: null,
                  })),
                })),
              })),
            })),
          }
        }),
        insert: vi.fn((payload: Record<string, unknown>) => {
          if (table === 'audit_logs') {
            mocks.auditInsert(payload)
            return Promise.resolve({ error: null })
          }
          if (table === 'notifications') {
            mocks.notificationInsert(payload)
            return Promise.resolve({ error: null })
          }
          return {
            select: vi.fn(() => ({
              maybeSingle: vi.fn(async () => ({ data: { id: 'ledger-1' }, error: null })),
            })),
          }
        }),
      }
      return chain
    },
  }
}

describe('/api/admin/approvals work queue, expiry, rejection notification, and dual-approval', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.auth.mockResolvedValue({ user: { id: adminA } })
    mocks.admin.mockReturnValue(makeDb())
    mocks.rpc.mockResolvedValue({
      data: { success: true, status: 'approved', provider_payment_id: `MANUAL_OVERRIDE_${paymentId}` },
      error: null,
    })
    mocks.updatedPayload = null
    mocks.listRows = [
      {
        id: '11111111-1111-4111-8111-111111111111',
        status: 'PENDING_HUMAN_APPROVAL',
        domain: 'money',
        proposed_by: `admin:${adminA}`,
        summary: 'Override BRL 250',
        risk_reason: 'Webhook timeout',
        impact_scope: 'pharmacy_dispatch_payments',
        country_code: 'BR',
        created_at: '2026-12-23T10:00:00Z',
        payload: {},
      },
      {
        id: '22222222-2222-4222-8222-222222222222',
        status: 'PENDING_HUMAN_APPROVAL',
        domain: 'money',
        proposed_by: 'qa_test',
        summary: 'QA approval',
        risk_reason: 'Test',
        impact_scope: 'qa',
        is_test_data: true,
        created_at: '2026-12-23T11:00:00Z',
        payload: {},
      },
    ]
    mocks.decisionRow = {
      id: approvalId,
      status: 'PENDING_HUMAN_APPROVAL',
      domain: 'money',
      proposed_by: `admin:${adminA}`,
      summary: 'Dual approval override',
      risk_reason: 'PIX receipt verified',
      impact_scope: `pharmacy_dispatch_payments:${paymentId}`,
      created_at: '2026-12-23T10:00:00Z',
      expires_at: '2099-12-24T10:00:00Z',
      payload: {
        action: 'manual_override_approval',
        payment_id: paymentId,
        requested_by: adminA,
        reason: 'Comprobante PIX validado manualmente',
        evidence_reference: 'E2E-PIX-9988',
        amount_minor: 25_000,
        currency: 'BRL',
      },
    }
  })

  it('returns queue with exact counts and excludes QA rows in production mode', async () => {
    const res = await GET({
      request: new Request('https://autamedica.test/api/admin/approvals?format=queue&dataScope=production'),
      locals: { runtime: { env: {} } },
    } as Parameters<typeof GET>[0])

    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.data.counts.total).toBe(1)
    expect(body.data.counts.pending).toBe(1)
    expect(body.data.counts.qaExcluded).toBe(1)
    expect(body.data.items).toHaveLength(1)
  })

  it('blocks expired authorizations with 409 and executes zero downstream effects', async () => {
    mocks.decisionRow = {
      ...mocks.decisionRow!,
      expires_at: '2020-01-01T00:00:00Z',
    }

    const res = await POST({
      request: new Request('https://autamedica.test/api/admin/approvals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: approvalId,
          decision: 'APPROVED',
          notes: 'Intentando aprobar vencida',
        }),
      }),
      locals: { runtime: { env: {} } },
    } as Parameters<typeof POST>[0])

    expect(res.status).toBe(409)
    expect(mocks.rpc).not.toHaveBeenCalled()
    expect(mocks.updatedPayload?.status).toBe('EXPIRED')
    expect(mocks.updatedPayload?.effect_status).toBe('expired_no_effect')
  })

  it('rejects self-approval on dual-approval manual override with 403', async () => {
    const res = await POST({
      request: new Request('https://autamedica.test/api/admin/approvals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: approvalId,
          decision: 'APPROVED',
          notes: 'Auto aprobación prohibida',
        }),
      }),
      locals: { runtime: { env: {} } },
    } as Parameters<typeof POST>[0])

    expect(res.status).toBe(403)
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('allows a second distinct admin to approve dual-approval override and records verifiable effect', async () => {
    mocks.auth.mockResolvedValue({ user: { id: adminB } })

    const res = await POST({
      request: new Request('https://autamedica.test/api/admin/approvals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: approvalId,
          decision: 'APPROVED',
          notes: 'Segunda verificación bancaria conforme',
        }),
      }),
      locals: { runtime: { env: {} } },
    } as Parameters<typeof POST>[0])

    expect(res.status).toBe(200)
    expect(mocks.rpc).toHaveBeenCalledWith(
      'admin_manual_approve_pharmacy_payment',
      expect.objectContaining({
        p_payment_id: paymentId,
        p_actor_id: adminB,
        p_evidence_reference: 'E2E-PIX-9988',
      }),
    )
    expect(mocks.updatedPayload?.effect_status).toBe('executed')
    expect(mocks.auditInsert).toHaveBeenCalledTimes(1)
  })

  it('requires reason on rejection and notifies the requester', async () => {
    mocks.auth.mockResolvedValue({ user: { id: adminB } })

    const res = await POST({
      request: new Request('https://autamedica.test/api/admin/approvals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: approvalId,
          decision: 'REJECTED',
          notes: 'Comprobante bancario ilegible',
        }),
      }),
      locals: { runtime: { env: {} } },
    } as Parameters<typeof POST>[0])

    expect(res.status).toBe(200)
    expect(mocks.notificationInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: adminA,
        type: 'admin_approval_rejected',
      }),
    )
    expect(mocks.updatedPayload?.requester_notified_at).toBeTruthy()
  })
})
