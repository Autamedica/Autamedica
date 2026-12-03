import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  admin: vi.fn(),
}))

vi.mock('@/lib/api-auth', () => ({
  withAuthRole: mocks.auth,
  isAuthed: (value: unknown) => !(value instanceof Response),
}))

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: mocks.admin,
}))

import { GET } from './jordan-reconciliation'

describe('GET /api/admin/finance/jordan-reconciliation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.auth.mockResolvedValue({ user: { id: 'admin-1' } })
  })

  it('rejects unsupported country filters', async () => {
    const res = await GET({
      request: new Request('https://autamedica.test/api/admin/finance/jordan-reconciliation?country=UY'),
      locals: {},
    } as any)
    expect(res.status).toBe(400)
  })

  it('returns only rows when include_destinations is omitted', async () => {
    const statusRows = [{ allocation_id: 'alloc-1', care_country: 'BR', reconciliation_status: 'pending' }]
    const statusChain = {
      select: vi.fn(() => statusChain),
      order: vi.fn(() => statusChain),
      limit: vi.fn(async () => ({ data: statusRows, error: null })),
      eq: vi.fn(() => statusChain),
    }
    const from = vi.fn(() => statusChain)
    mocks.admin.mockReturnValueOnce({ from })

    const res = await GET({
      request: new Request('https://autamedica.test/api/admin/finance/jordan-reconciliation'),
      locals: {},
    } as any)

    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.data).toEqual({ rows: statusRows })
    expect(from).toHaveBeenCalledTimes(1)
  })

  it('returns masked payout destinations alongside rows when include_destinations=1', async () => {
    const statusRows = [{ allocation_id: 'alloc-1', care_country: 'BR', reconciliation_status: 'reconciled' }]
    const destRows = [{
      id: 'dest-1',
      referral_partner_id: 'partner-1',
      care_country: 'BR',
      currency: 'BRL',
      payout_rail: 'pix',
      destination_reference: 'pix-secret-key-9876',
      account_holder_name: 'Cantina Jordan LTDA',
      tax_id: '12345678000199',
      active: true,
      verified_at: '2026-12-02T04:00:00Z',
      verification_method: 'provider_account_readback',
      created_at: '2026-12-02T04:00:00Z',
      updated_at: '2026-12-02T04:00:00Z',
    }]
    const partners = [{ id: 'partner-1', code: 'JORDAN', display_name: 'Cantina Jordan' }]

    const makeChain = (rows: unknown[]) => {
      const chain: any = {
        select: vi.fn(() => chain),
        order: vi.fn(() => chain),
        eq: vi.fn(() => chain),
        in: vi.fn(async () => ({ data: rows, error: null })),
        limit: vi.fn(() => chain),
        then: (resolve: (val: unknown) => void) => resolve({ data: rows, error: null }),
      }
      return chain
    }

    mocks.admin.mockReturnValueOnce({
      from: vi.fn((table: string) => {
        if (table === 'jordan_reconciliation_status') return makeChain(statusRows)
        if (table === 'commercial_referral_partner_payout_destinations') return makeChain(destRows)
        return makeChain(partners)
      }),
    })

    const res = await GET({
      request: new Request('https://autamedica.test/api/admin/finance/jordan-reconciliation?include_destinations=1&country=BR'),
      locals: {},
    } as any)

    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    const body = await res.json()
    expect(body.data.rows).toEqual(statusRows)
    expect(body.data.destinations).toHaveLength(1)
    expect(body.data.destinations[0]).toMatchObject({
      id: 'dest-1',
      partner_code: 'JORDAN',
      partner_name: 'Cantina Jordan',
      care_country: 'BR',
      currency: 'BRL',
      payout_rail: 'pix',
      destination_reference_masked: '••••9876',
      tax_id_masked: '••••199',
      active: true,
    })
    expect(JSON.stringify(body)).not.toContain('pix-secret-key-9876')
    expect(JSON.stringify(body)).not.toContain('12345678000199')
  })
})
