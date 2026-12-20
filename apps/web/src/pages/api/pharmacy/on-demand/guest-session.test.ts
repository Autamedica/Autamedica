import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createContext } from 'astro/middleware'
import { POST } from './request'
import { GET } from './status/[id]'
import { POST as cancel } from './cancel'
import { resolveGuestSecret } from '@/lib/runtime-env'

const { rpc, from } = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ createAstroAdminClient: () => ({ rpc, from }) }))
vi.mock('@/lib/runtime-env', () => ({ resolveGuestSecret: vi.fn() }))
vi.mock('@autamedica/shared', () => ({
  logger: { error: vi.fn() },
  BASE_URL_BY_ROLE: { patient: 'https://example.invalid' },
}))

const base = 'https://example.invalid/api/pharmacy/on-demand/'

function createRequest() {
  return new Request(base + 'request', {
    method: 'POST',
    body: JSON.stringify({
      pharmacyName: 'fixture', patientDni: 'fixture', patientName: 'fixture',
      patientPhone: '550000', reason: 'fixture',
    }),
  })
}

function context(request: Request, params = {}) {
  return createContext({ request, params, defaultLocale: 'es', locals: {} as App.Locals })
}

function cancelRequest(requestId: string, cookie = '') {
  return cancel(context(new Request(base + 'cancel', {
    method: 'POST',
    headers: { cookie },
    body: JSON.stringify({ requestId }),
  })))
}

async function startSession() {
  const session = crypto.randomUUID()
  const ctx = context(createRequest())
  rpc.mockResolvedValueOnce({
    data: { id: session, status: 'pending', created_at: 'now', queue_position: 1 },
    error: null,
  })
  const receipt = await POST(ctx)
  const body = await receipt.json() as { data: { request: { id: string } } }
  const handle = body.data.request.id
  expect(JSON.stringify(body)).not.toContain(session)
  const [header] = ctx.cookies.headers()
  const [cookie, ...attributes] = header.split('; ')
  expect(cookie.startsWith(`pharmacy_session_${handle}=`)).toBe(true)
  expect(attributes.sort()).toEqual(['HttpOnly', 'Path=/api/pharmacy/on-demand/', 'SameSite=Strict', 'Secure'])
  return { session, handle, cookie }
}

describe('guest pharmacy session', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(resolveGuestSecret).mockReturnValue(crypto.randomUUID())
  })

  it('requires the issued cookie for status and cancels with the public handle', async () => {
    const { session, handle, cookie } = await startSession()
    const url = base + 'status/' + handle
    expect((await GET(context(new Request(url), { id: handle }))).status).toBe(404)
    expect(rpc).toHaveBeenCalledTimes(1)

    rpc.mockResolvedValueOnce({ data: { id: session, status: 'pending', found: true }, error: null })
    const response = await GET(context(new Request(url, { headers: { cookie } }), { id: handle }))
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toContain('no-store')
    const status = await response.json()
    expect(status.data.id).toBe(handle)
    expect(JSON.stringify(status)).not.toContain(session)
    expect(rpc).toHaveBeenLastCalledWith('get_pharmacy_consultation_request_status', {
      p_request_id: session,
    })

    rpc.mockResolvedValueOnce({ data: { success: true, request_id: session }, error: null })
    const result = await cancelRequest(handle, cookie)
    expect(result.status).toBe(200)
    expect(await result.json()).toEqual({ success: true, data: { cancelled: true } })
    expect(rpc).toHaveBeenLastCalledWith('cancel_pharmacy_consultation_request', { p_request_id: session })
    expect(from).not.toHaveBeenCalled()
  })

  it('rejects missing, forged and swapped cookies before any cancellation or dispatch lookup', async () => {
    const { handle, session, cookie } = await startSession()
    expect((await cancelRequest(handle)).status).toBe(401)
    expect((await cancelRequest(handle, `pharmacy_session_${handle}=${session}`)).status).toBe(401)
    expect((await cancelRequest(handle, cookie.replace(session, crypto.randomUUID()))).status).toBe(401)
    const other = crypto.randomUUID()
    expect((await cancelRequest(other, cookie.replace(handle, other))).status).toBe(401)
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(from).not.toHaveBeenCalled()
  })

  it('does not create a request if the session cannot be signed', async () => {
    vi.mocked(resolveGuestSecret).mockReturnValueOnce(undefined)
    expect((await POST(context(createRequest()))).status).toBe(503)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('honors the guest RPC rate limit without retrying against dispatch', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: 'PT429' } })
    expect((await POST(context(createRequest()))).status).toBe(429)

    const { handle, cookie } = await startSession()
    rpc.mockResolvedValueOnce({ data: null, error: { code: 'PT429' } })
    expect((await GET(context(new Request(base + 'status/' + handle, { headers: { cookie } }), { id: handle }))).status).toBe(429)

    rpc.mockResolvedValueOnce({ data: null, error: { code: 'PT429' } })
    expect((await cancelRequest(handle, cookie)).status).toBe(429)
    expect(rpc).toHaveBeenCalledTimes(4)
    expect(from).not.toHaveBeenCalled()
  })
})
