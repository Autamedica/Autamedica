import { afterEach, describe, expect, it, vi } from 'vitest'
import { issueFetch } from './issue-client'

const authenticate = vi.hoisted(() => vi.fn())
vi.mock('@simplewebauthn/browser', () => ({ startAuthentication: authenticate }))
const id = '10000000-0000-4000-8000-000000000001'
const url = '/api/doctors/medical-orders/' + id + '/issue'
const post = { method: 'POST' }

describe('document confirmation', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it.each([
    [id + '/issue', undefined],
    ['memed-token', { patientId: id }],
    ['memed-event', { patientId: id, prescriptionId: 'external', action: 'issued' }],
  ] as const)('submits prescriptions directly to %s without prompting or adding a proof', async (path, payload) => {
    const requests = vi.fn().mockResolvedValue(Response.json({ success: true }))
    vi.stubGlobal('fetch', requests)
    const endpoint = '/api/doctors/prescriptions/' + path
    const init = { ...post, credentials: 'include' as const, body: JSON.stringify(payload) }
    await issueFetch(endpoint, init)
    expect(requests).toHaveBeenCalledExactlyOnceWith(endpoint, init)
    expect(authenticate).not.toHaveBeenCalled()
  })

  it.each(['certificateId', 'medicalOrderId'])('keeps Memed confirmation for %s', async key => {
    vi.stubGlobal('document', { documentElement: { lang: 'es' } })
    vi.stubGlobal('window', { dispatchEvent: vi.fn() })
    const requests = vi.fn().mockImplementation(async () => Response.json({}, { status: 403 }))
    vi.stubGlobal('fetch', requests)
    for (const action of ['memed-token', 'memed-event']) {
      const body = JSON.stringify({ patientId: id, [key]: id, action: 'issued', prescriptionId: 'external' })
      await expect(issueFetch('/api/doctors/prescriptions/' + action, { ...post, body })).rejects.toThrow('/auth/2fa')
    }
    expect(requests.mock.calls.map(call => call[0])).toEqual(['/api/auth/2fa', '/api/auth/2fa'])
  })

  it('requests a separate signed challenge for every submission and sends only its one-use proof', async () => {
    vi.stubGlobal('document', { documentElement: { lang: 'es' } })
    authenticate.mockResolvedValue({ id: 'key' })
    const requests = vi.fn()
    vi.stubGlobal('fetch', requests)
    for (const proof of ['first', 'second']) {
      requests.mockResolvedValueOnce(Response.json({ id, options: { challenge: proof } }))
        .mockResolvedValueOnce(Response.json({ proof }))
        .mockResolvedValueOnce(Response.json({ success: true }))
      await issueFetch(url, post)
      const [begin, verify, issue] = requests.mock.calls.slice(-3)
      expect(begin[0]).toBe('/api/auth/2fa')
      expect(JSON.parse(begin[1].body)).toEqual({ action: 'begin', op: 'passkey', scope: 'order:' + id })
      expect(JSON.parse(verify[1].body)).toEqual({ action: 'verify', id, credential: { id: 'key' } })
      expect(issue[0]).toBe(url)
      expect(issue[1].headers.get('x-issuance-proof')).toBe(proof)
    }
    expect(authenticate).toHaveBeenCalledTimes(2)
  })

  it('never submits after cancellation or missing enrollment and leaves care and drafts alone', async () => {
    vi.stubGlobal('document', { documentElement: { lang: 'pt-BR' } })
    vi.stubGlobal('window', { dispatchEvent: vi.fn() })
    const requests = vi.fn().mockResolvedValueOnce(Response.json({ error: 'denied' }, { status: 403 }))
      .mockResolvedValueOnce(Response.json({ id, options: {} }))
    authenticate.mockRejectedValueOnce(new Error('cancelled'))
    vi.stubGlobal('fetch', requests)
    await expect(issueFetch(url, post)).rejects.toThrow('/auth/2fa')
    await expect(issueFetch(url, post)).rejects.toThrow('chave de acesso')
    expect(requests.mock.calls.map(call => call[0])).toEqual(['/api/auth/2fa', '/api/auth/2fa'])
    await issueFetch('/api/patients/appointments', post)
    await issueFetch('/api/doctors/medical-orders', { ...post, body: '{"status":"draft"}' })
    expect(requests).toHaveBeenCalledTimes(4)
  })
})
