import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  admin: vi.fn(),
}))

vi.mock('@/lib/api-auth', () => ({
  ADMIN_ROLES: ['admin', 'platform_admin', 'organization_admin'],
  withAuthRole: mocks.auth,
  isAuthed: (value: unknown) => !(value instanceof Response),
}))

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: mocks.admin,
}))

import { GET } from './pharmacies'

describe('GET /api/admin/pharmacy/pharmacies', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('propagates auth failure response when caller lacks admin role', async () => {
    mocks.auth.mockResolvedValueOnce(new Response(JSON.stringify({ success: false }), { status: 403 }))

    const res = await GET({
      request: new Request('https://autamedica.test/api/admin/pharmacy/pharmacies'),
      locals: {},
    } as any)

    expect(res.status).toBe(403)
    expect(mocks.admin).not.toHaveBeenCalled()
  })

  it('returns active and inactive non-deleted pharmacies with no-store header', async () => {
    mocks.auth.mockResolvedValueOnce({ user: { id: 'admin-1' } })
    const rows = [
      { id: 'pharm-1', name: 'Farmacia Central', license_number: 'MN-100', care_country: 'AR', active: true, created_at: '2026-11-01T00:00:00Z' },
    ]
    const chain = {
      select: vi.fn(() => chain),
      is: vi.fn(() => chain),
      order: vi.fn(() => chain),
      limit: vi.fn(async () => ({ data: rows, error: null })),
    }
    mocks.admin.mockReturnValueOnce({ from: vi.fn(() => chain) })

    const res = await GET({
      request: new Request('https://autamedica.test/api/admin/pharmacy/pharmacies'),
      locals: {},
    } as any)

    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    const json = await res.json()
    expect(json.success).toBe(true)
    expect(json.data).toEqual(rows)
  })
})
