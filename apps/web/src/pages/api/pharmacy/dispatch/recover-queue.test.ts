import { beforeEach, describe, expect, it, vi } from 'vitest'
import { POST } from './recover-queue'
import { verifyGuestToken } from '@/lib/calls/lib/guest-token'

vi.mock('@autamedica/shared', () => {
  const logger = { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn(), child: vi.fn() }
  logger.child.mockReturnValue(logger)
  return { logger }
})

const { supabaseMock } = vi.hoisted(() => ({ supabaseMock: { from: vi.fn(), rpc: vi.fn(async (_functionName: string, _args?: Record<string, unknown>) => ({ data: [{ allowed: true, retry_after_seconds: 1, attempts: 1 }], error: null })) } }))
vi.mock('@/lib/supabase', () => ({ createAstroAdminClient: vi.fn(() => supabaseMock) }))
vi.mock('@/lib/pharmacy/guest-queue-recovery', () => ({
  createGuestQueueRecoveryToken: vi.fn(() => 'a'.repeat(64)),
  hashGuestQueueRecoveryToken: vi.fn(async () => 'b'.repeat(64)),
}))

const REQUEST_ID = '11111111-1111-4111-8111-111111111111'
const SECRET = 'ab'.repeat(32)
const row = (overrides: Record<string, unknown> = {}) => ({
  id: REQUEST_ID, status: 'searching', created_at: new Date().toISOString(),
  patient_dni: null, patient_cpf: '12345678909', patient_phone: '+55 (51) 99999-8888',
  patient_name: 'Paciente de prueba', cloudflare_room_id: 'guest-room-test',
  care_country: 'BR', search_started_at: new Date().toISOString(), ...overrides,
})

function chain(data: unknown, error: unknown = null) {
  const result = { data, error }
  const query: Record<string, any> = { then: (resolve: (value: unknown) => unknown) => Promise.resolve(resolve(result)) }
  for (const method of ['select', 'gte', 'in', 'or', 'order', 'eq', 'update', 'insert', 'maybeSingle']) query[method] = vi.fn(() => query)
  return query
}

function setup(
  candidate: unknown,
  payment: unknown = { status: 'approved' },
  session: unknown = { request_id: REQUEST_ID, token_sha256: 'c'.repeat(64) },
  sessionUpdateResult: unknown = { request_id: REQUEST_ID },
  sessionInsertResult: unknown = { request_id: REQUEST_ID },
  sessionInsertError: unknown = null,
) {
  const requests = chain(candidate)
  const payments = chain(payment)
  const sessionRead = chain(session)
  const sessionUpdate = chain(sessionUpdateResult)
  const sessionInsert = chain(sessionInsertResult, sessionInsertError)
  supabaseMock.from.mockImplementation((table: string) => {
    if (table === 'pharmacy_dispatch_requests') return requests
    if (table === 'pharmacy_dispatch_payments') return payments
    if (table === 'pharmacy_guest_dispatch_sessions') {
      sessionRead.update.mockImplementation(() => sessionUpdate)
      sessionRead.insert.mockImplementation(() => sessionInsert)
      return sessionRead
    }
    return chain(null)
  })
  return { requests, payments, sessionRead, sessionUpdate, sessionInsert }
}

function context(document = '123.456.789-09', phone = '+55 51 99999-8888', careCountry: string | null = 'BR') {
  return {
    request: new Request('https://example.invalid/api/pharmacy/dispatch/recover-queue', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...(careCountry === null ? {} : { careCountry }), document, phone }),
    }),
    locals: { runtime: { env: { GUEST_TOKEN_SECRET: SECRET } } },
  } as unknown as Parameters<typeof POST>[0]
}

describe('POST /api/pharmacy/dispatch/recover-queue', () => {
  beforeEach(() => vi.clearAllMocks())

  it('does not look up a queue or issue a token without a signing key', async () => {
    const ctx = context()
    ctx.locals.runtime = { env: {} }
    expect((await POST(ctx)).status).toBe(503)
    expect(supabaseMock.rpc).not.toHaveBeenCalled()
    expect(supabaseMock.from).not.toHaveBeenCalled()
  })

  it('fails closed when the distributed limiter is unavailable', async () => {
    supabaseMock.rpc.mockRejectedValueOnce(new Error('database unavailable'))
    const response = await POST(context())
    expect(response.status).toBe(503)
    expect(supabaseMock.from).not.toHaveBeenCalled()
  })

  it('returns a generic 429 when the distributed IP bucket is exhausted', async () => {
    supabaseMock.rpc.mockResolvedValueOnce({
      data: [{ allowed: false, retry_after_seconds: 240, attempts: 13 }], error: null,
    })
    const response = await POST(context())
    expect(response.status).toBe(429)
    expect(response.headers.get('retry-after')).toBe('240')
    expect(supabaseMock.from).not.toHaveBeenCalled()
  })

  it('keeps identity throttling indistinguishable from a missing patient', async () => {
    supabaseMock.rpc
      .mockResolvedValueOnce({ data: [{ allowed: true, retry_after_seconds: 1, attempts: 1 }], error: null })
      .mockResolvedValueOnce({ data: [{ allowed: false, retry_after_seconds: 600, attempts: 6 }], error: null })
    const response = await POST(context())
    expect(response.status).toBe(404)
    expect(supabaseMock.from).not.toHaveBeenCalled()
  })

  it('keeps identical document and phone identifiers isolated between AR and BR rate-limit buckets', async () => {
    supabaseMock.rpc.mockResolvedValue({
      data: [{ allowed: true, retry_after_seconds: 1, attempts: 1 }], error: null,
    })
    setup([])
    await POST(context('12345678909', '+55 51 99999-8888', 'BR'))
    const brIdentityHash = supabaseMock.rpc.mock.calls[1]?.[1]?.p_scope_hash

    supabaseMock.rpc.mockClear()
    setup([])
    await POST(context('12345678909', '+55 51 99999-8888', 'AR'))
    const arIdentityHash = supabaseMock.rpc.mock.calls[1]?.[1]?.p_scope_hash

    expect(brIdentityHash).toMatch(/^[0-9a-f]{64}$/)
    expect(arIdentityHash).toMatch(/^[0-9a-f]{64}$/)
    expect(arIdentityHash).not.toBe(brIdentityHash)
  })

  it('rejects recovery when the selected care country is missing or invalid', async () => {
    const missingCountry = await POST(context('12345678909', '+55 51 99999-8888', null))
    expect(missingCountry.status).toBe(404)
    const invalidCountry = await POST(context('12345678909', '+55 51 99999-8888', 'XX'))
    expect(invalidCountry.status).toBe(404)
    expect(supabaseMock.from).not.toHaveBeenCalled()
  })

  it('recovers an exact CPF + WhatsApp match in an active paid BR queue', async () => {
    setup([row()])
    const response = await POST(context())
    expect(response.status).toBe(200)
    const payload = await response.json()
    expect(payload.data).toEqual(expect.objectContaining({
      requestId: REQUEST_ID, status: 'searching', guestToken: expect.any(String), recoveryToken: 'a'.repeat(64),
    }))
    const token = await verifyGuestToken(payload.data.guestToken, SECRET)
    expect(token?.callId).toBe(REQUEST_ID)
    expect(token?.roomId).toBe('guest-room-test')
  })

  it.each([
    ['BR', '12345678', 'patient_dni'],
    ['AR', '12345678909', 'patient_cpf'],
  ])('recovers a foreign document only within %s', async (country, digits, field) => {
    const { requests } = setup([row({
      care_country: country, patient_cpf: null, patient_dni: null, [field]: digits, patient_phone: '0000000000',
    })])
    const response = await POST(context(digits, '0000000000', country))
    expect(response.status).toBe(200)
    expect(requests.eq).toHaveBeenCalledWith('care_country', country)
    expect(requests.eq).toHaveBeenCalledWith(field, digits)
  })

  it('recovers an exact DNI + phone match only inside Argentina', async () => {
    const arRequest = row({
      care_country: 'AR',
      patient_dni: '38123456',
      patient_cpf: null,
      patient_phone: '+54 9 11 2233-4455',
    })
    const { requests } = setup([arRequest])
    const response = await POST(context('38123456', '+54 9 11 2233-4455', 'AR'))
    expect(response.status).toBe(200)
    expect(requests.eq).toHaveBeenCalledWith('care_country', 'AR')
    expect(requests.eq).toHaveBeenCalledWith('patient_dni', '38123456')
  })

  it('does not recover a Brazilian CPF from an Argentine DNI field', async () => {
    const foreign = row({
      care_country: 'AR',
      patient_dni: '12345678909',
      patient_cpf: null,
    })
    const { requests } = setup([foreign])
    const response = await POST(context('12345678909', '+55 51 99999-8888', 'BR'))
    expect(response.status).toBe(404)
    expect(requests.eq).toHaveBeenCalledWith('care_country', 'BR')
    expect(requests.eq).toHaveBeenCalledWith('patient_cpf', '12345678909')
  })

  it('creates a missing guest session for valid CPF + WhatsApp and approved searching dispatch', async () => {
    const { sessionRead } = setup([row()], { status: 'approved' }, null)
    const response = await POST(context())
    expect(response.status).toBe(200)
    const payload = await response.json()
    expect(payload.data).toEqual(expect.objectContaining({
      requestId: REQUEST_ID, status: 'searching', guestToken: expect.any(String), recoveryToken: 'a'.repeat(64),
    }))
    expect(payload.data.recoveryToken).toMatch(/^[0-9a-f]{64}$/)
    const token = await verifyGuestToken(payload.data.guestToken, SECRET)
    expect(token?.callId).toBe(REQUEST_ID)
    expect(token?.roomId).toBe('guest-room-test')
    expect(sessionRead.insert).toHaveBeenCalledWith(expect.objectContaining({
      request_id: REQUEST_ID, token_sha256: 'b'.repeat(64), expires_at: expect.any(String), revoked_at: null,
    }))
  })

  it('does not overwrite the winning token when a concurrent session insert wins the unique key', async () => {
    const { sessionUpdate } = setup(
      [row()], { status: 'approved' }, null, { request_id: REQUEST_ID }, null, { code: '23505' },
    )
    const response = await POST(context())
    expect(response.status).toBe(404)
    expect(sessionUpdate.update).not.toHaveBeenCalled()
  })

  it('does not return a token when another recovery wins the compare-and-swap update', async () => {
    setup([row()], { status: 'approved' }, {
      request_id: REQUEST_ID, token_sha256: 'c'.repeat(64),
    }, null)
    const response = await POST(context())
    expect(response.status).toBe(404)
  })

  it('recovers pending_payment only when its payment row is approved', async () => {
    setup([row({ status: 'pending_payment' })], { status: 'approved' })
    const response = await POST(context())
    expect(response.status).toBe(200)
    const payload = await response.json()
    expect(payload.data).toEqual(expect.objectContaining({
      requestId: REQUEST_ID, status: 'pending_payment', guestToken: expect.any(String), recoveryToken: 'a'.repeat(64),
    }))
  })

  it('returns 404 when the WhatsApp differs even if the document matches', async () => {
    setup([row()])
    const response = await POST(context('12345678909', '5551999999999'))
    expect(response.status).toBe(404)
  })

  it.each([
    ['cancelled request', [row({ status: 'cancelled' })]],
    ['request older than 24 hours', [row({ created_at: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString() })]],
  ])('returns 404 for a %s', async (_label, candidates) => {
    setup(candidates)
    const response = await POST(context())
    expect(response.status).toBe(404)
  })
})
