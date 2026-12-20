import { describe, expect, it, vi } from 'vitest'
import { POST } from './request'
import { GET } from './status/[id]'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('@/lib/supabase', () => ({ createAstroAdminClient: () => ({ rpc }) }))
vi.mock('@autamedica/shared', () => ({
  logger: { error: vi.fn() },
  BASE_URL_BY_ROLE: { patient: 'https://example.invalid' },
}))

describe('guest pharmacy session', () => {
  it('keeps the capability out of URLs and requires the matching request cookie', async () => {
    const session = crypto.randomUUID()
    const cookies = { set: vi.fn(), get: vi.fn() }
    const request = new Request('https://example.invalid/api/pharmacy/on-demand/request', {
      method: 'POST',
      body: JSON.stringify({
        pharmacyName: 'fixture', patientDni: 'fixture', patientName: 'fixture',
        patientPhone: '550000', reason: 'fixture',
      }),
    })
    rpc.mockResolvedValueOnce({
      data: { id: session, status: 'pending', created_at: 'now', queue_position: 1 },
      error: null,
    })
    const receipt = await POST({ request, cookies, locals: {} } as never)
    const body = await receipt.json() as { data: { request: { id: string } } }
    const handle = body.data.request.id
    expect(JSON.stringify(body)).not.toContain(session)
    const path = `/api/pharmacy/on-demand/status/${handle}`
    expect(cookies.set).toHaveBeenCalledWith(`pharmacy_session_${handle}`, session, {
      path, httpOnly: true, secure: true, sameSite: 'strict',
    })
    const context = {
      request: new Request(`https://example.invalid${path}`),
      params: { id: handle }, cookies, locals: {},
    }
    expect((await GET(context as never)).status).toBe(404)
    expect(cookies.get).toHaveBeenCalledWith(`pharmacy_session_${handle}`)
    expect(rpc).toHaveBeenCalledTimes(1)

    cookies.get.mockReturnValue({ value: session })
    rpc.mockResolvedValueOnce({ data: { id: session, status: 'pending', found: true }, error: null })
    const response = await GET(context as never)
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toContain('no-store')
    expect(await response.text()).not.toContain(session)
    expect(rpc).toHaveBeenLastCalledWith('get_pharmacy_consultation_request_status', {
      p_request_id: session,
    })
  })
})
