import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GET } from './[docId]'
import { signGuestToken } from '@/lib/calls/lib/guest-token'

vi.mock('@autamedica/shared', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

const { supabaseMock, patientContextMock } = vi.hoisted(() => ({
  supabaseMock: { from: vi.fn(), storage: { from: vi.fn() } },
  patientContextMock: { resolve: vi.fn() },
}))

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: vi.fn(() => supabaseMock),
}))

vi.mock('@/lib/patients/api/patient-context', () => ({
  resolvePatientContext: patientContextMock.resolve,
}))

const TEST_SECRET = 'test-guest-secret-super-secure-at-least-32-chars!'

vi.mock('@/lib/runtime-env', () => ({
  resolveGuestSecret: vi.fn(() => TEST_SECRET),
}))

const DISPATCH_ID = '11111111-1111-4111-8111-111111111111'
const RECORD_ID = '22222222-2222-4222-8222-222222222222'

function buildChain(data: unknown, error: unknown = null) {
  const chain = {
    select: vi.fn(),
    eq: vi.fn(),
    maybeSingle: vi.fn().mockResolvedValue({ data, error }),
  }
  chain.select.mockReturnValue(chain)
  chain.eq.mockReturnValue(chain)
  return chain
}

describe('GET /api/pharmacy/dispatch/[id]/documents/[docId] Memed PDF proxy', () => {
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    vi.clearAllMocks()
    patientContextMock.resolve.mockResolvedValue(null)
    supabaseMock.from.mockImplementation((table: string) => {
      if (table === 'pharmacy_dispatch_requests') {
        return buildChain({
          id: DISPATCH_ID,
          patient_id: 'patient-1',
          care_country: 'BR',
          assigned_doctor_id: 'doc-1',
          requested_by_user_id: null,
          cloudflare_room_id: 'room-1',
          status: 'completed',
          call_started_at: '2026-11-28T10:00:00.000Z',
          call_ended_at: '2026-11-28T10:20:00.000Z',
          created_at: '2026-11-28T10:00:00.000Z',
        })
      }
      if (table === 'memed_prescriptions') {
        return buildChain({
          id: RECORD_ID,
          patient_id: 'patient-1',
          doctor_id: 'doc-1',
          memed_id: '555',
          status: 'verified_at_provider',
          pdf_signature_verified: false,
          provider_data: {
            provider_reported_signed: true,
            patient_delivery_eligible: true,
          },
          digital_link_data: {
            pdf_url: 'https://documentos.memed.com.br/555.pdf',
            url: 'https://receita.memed.com.br/555',
          },
          created_at: '2026-11-28T10:05:00.000Z',
        })
      }
      return buildChain(null)
    })
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it('does not deliver a core original linked to a different encounter for the same patient and doctor', async () => {
    supabaseMock.from.mockReturnValueOnce(buildChain({
      id: DISPATCH_ID, patient_id: 'patient', assigned_doctor_id: 'doctor', care_country: 'AR',
      status: 'completed', cloudflare_room_id: 'room-1', created_at: '2026-12-19T12:00:00Z',
    })).mockReturnValueOnce(buildChain({
      id: RECORD_ID, patient_id: 'patient', doctor_id: 'doctor', country_code: 'AR', status: 'active',
      pdf_format_version: '1', pdf_dispatch_id: 'another-request',
    }))
    const guest = await signGuestToken({ callId: DISPATCH_ID, roomId: 'room-1', guestName: 'Fixture' }, TEST_SECRET)
    const response = await GET({
      params: { id: DISPATCH_ID, docId: `core-${RECORD_ID}` },
      request: new Request('https://synthetic.invalid', { headers: { 'x-guest-token': guest } }),
      locals: { runtime: { env: {} } },
    } as never)
    expect(response.status).toBe(404)
    expect(supabaseMock.storage.from).not.toHaveBeenCalled()
    expect(patientContextMock.resolve).not.toHaveBeenCalled()
  })

  it('uses workerd-safe redirect: manual and streams PDF across an allowlisted S3 redirect', async () => {
    const pdfBytes = new TextEncoder().encode('%PDF-1.7\nMemed signed document')
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(
        new Response(null, {
          status: 302,
          headers: { location: 'https://memed-docs.s3.amazonaws.com/555.pdf' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(pdfBytes, {
          status: 200,
          headers: { 'Content-Type': 'application/pdf' },
        }),
      )
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const guestToken = await signGuestToken(
      { callId: DISPATCH_ID, roomId: 'room-1', guestName: 'Guest' },
      TEST_SECRET,
    )

    const response = await GET({
      params: { id: DISPATCH_ID, docId: `memed-${RECORD_ID}` },
      request: new Request(
        `http://localhost/api/pharmacy/dispatch/${DISPATCH_ID}/documents/memed-${RECORD_ID}?token=${guestToken}`,
      ),
      locals: { runtime: { env: { GUEST_TOKEN_SECRET: TEST_SECRET } } },
    } as unknown as Parameters<typeof GET>[0])

    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Type')).toBe('application/pdf')
    expect(response.headers.get('X-Content-SHA256')).toMatch(/^[0-9a-f]{64}$/)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ redirect: 'manual' })
    expect(fetchMock.mock.calls[1]?.[0]).toBe('https://memed-docs.s3.amazonaws.com/555.pdf')
  })

  it('blocks redirects to untrusted hosts and falls back to the verified Memed link', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { location: 'https://evil.example.com/phish.pdf' },
      }),
    )
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const guestToken = await signGuestToken(
      { callId: DISPATCH_ID, roomId: 'room-1', guestName: 'Guest' },
      TEST_SECRET,
    )

    const response = await GET({
      params: { id: DISPATCH_ID, docId: `memed-${RECORD_ID}` },
      request: new Request(
        `http://localhost/api/pharmacy/dispatch/${DISPATCH_ID}/documents/memed-${RECORD_ID}?token=${guestToken}`,
      ),
      locals: { runtime: { env: { GUEST_TOKEN_SECRET: TEST_SECRET } } },
    } as unknown as Parameters<typeof GET>[0])

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(response.status).toBe(302)
    expect(response.headers.get('Location')).toBe('https://documentos.memed.com.br/555.pdf')
  })

  it('resolves nested digital_link_data.pdf.data.attributes.url and streams PDF bytes', async () => {
    supabaseMock.from.mockImplementation((table: string) => {
      if (table === 'pharmacy_dispatch_requests') {
        return buildChain({
          id: DISPATCH_ID,
          patient_id: 'patient-1',
          care_country: 'BR',
          assigned_doctor_id: 'doc-1',
          requested_by_user_id: null,
          cloudflare_room_id: 'room-1',
          status: 'completed',
          call_started_at: '2026-11-28T10:00:00.000Z',
          call_ended_at: '2026-11-28T10:20:00.000Z',
          created_at: '2026-11-28T10:00:00.000Z',
        })
      }
      if (table === 'memed_prescriptions') {
        return buildChain({
          id: RECORD_ID,
          patient_id: 'patient-1',
          doctor_id: 'doc-1',
          memed_id: '555',
          status: 'verified_at_provider',
          pdf_signature_verified: false,
          provider_data: {
            provider_reported_signed: true,
            patient_delivery_eligible: true,
          },
          digital_link_data: {
            pdf: {
              data: {
                attributes: {
                  url: 'https://documentos.memed.com.br/nested-555.pdf',
                },
              },
            },
          },
          created_at: '2026-11-28T10:05:00.000Z',
        })
      }
      return buildChain(null)
    })

    const pdfBytes = new TextEncoder().encode('%PDF-1.7\nNested Memed PDF')
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(pdfBytes, { status: 200, headers: { 'Content-Type': 'application/pdf' } }),
    )
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const guestToken = await signGuestToken(
      { callId: DISPATCH_ID, roomId: 'room-1', guestName: 'Guest' },
      TEST_SECRET,
    )

    const response = await GET({
      params: { id: DISPATCH_ID, docId: `memed-${RECORD_ID}` },
      request: new Request(
        `http://localhost/api/pharmacy/dispatch/${DISPATCH_ID}/documents/memed-${RECORD_ID}?token=${guestToken}`,
      ),
      locals: { runtime: { env: { GUEST_TOKEN_SECRET: TEST_SECRET } } },
    } as unknown as Parameters<typeof GET>[0])

    expect(response.status).toBe(200)
    expect(fetchMock).toHaveBeenCalledWith(
      'https://documentos.memed.com.br/nested-555.pdf',
      expect.objectContaining({ redirect: 'manual' }),
    )
  })
})
