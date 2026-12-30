import { beforeEach, describe, expect, it, vi } from 'vitest'
import { guardAccess } from './access'
import { guardExternalIssuance } from './session'

const auth = vi.hoisted(() => vi.fn())
vi.mock('@/lib/api-auth', () => ({ withAuth: auth }))
const proof = '10000000-0000-4000-8000-000000000011'
const request = (path: string) => new Request('https://www.autamedica.com' + path, {
  headers: { Authorization: 'Bearer synthetic', 'x-issuer-session': proof },
})
const locals = {} as App.Locals

describe('sensitive access', () => {
  beforeEach(() => {
    auth.mockReset().mockResolvedValue({ user: { id: 'actor' }, supabase: {
      rpc: vi.fn(async () => ({ data: null, error: null })),
    } })
  })

  it.each(['/api/admin/approvals','/api/admin/finance/refunds','/api/admin/doctors/abc.def','/api/auditor'])(
    'denies %s without a verified session even with a forged header', async path => {
      expect((await guardAccess(request(path), locals))?.status).toBe(403)
    })
  it('takes a browser to verification and preserves the destination', async () => {
    const response = await guardAccess(request('/admin/finance'), locals)
    expect(response?.status).toBe(303)
    expect(response?.headers.get('location')).toBe('/auth/2fa?returnTo=%2Fadmin%2Ffinance')
  })
  it('checks the live admin role in addition to the verified session', async () => {
    const rpc = vi.fn().mockResolvedValueOnce({ data: proof }).mockResolvedValueOnce({ data: false })
    auth.mockResolvedValue({ user: { id: 'actor' }, supabase: { rpc } })
    expect((await guardAccess(request('/api/admin/approvals'), locals))?.status).toBe(403)
    rpc.mockResolvedValueOnce({ data: proof }).mockResolvedValueOnce({ data: true })
    expect(await guardAccess(request('/api/admin/approvals'), locals)).toBeNull()
  })
  it('never transfers Bearer verification to a different cookie session', async () => {
    auth.mockResolvedValue({ user: { id: 'actor' }, supabase: { rpc: async () => ({ data: proof }) } })
    const mixed = { session: { user: { id: 'actor' } }, supabase: { rpc: async () => ({ data: null }) } }
    expect((await guardAccess(request('/api/admin/approvals'), mixed as unknown as App.Locals))?.status).toBe(403)
  })
  it('allows a prescription token and issued event with ordinary doctor auth, including the second token check', async () => {
    const doctor = await auth()
    const token = request('/api/doctors/prescriptions/memed-token?patientId=' + proof)
    expect(await guardExternalIssuance(doctor, token, undefined, false)).toBeNull()
    for (const event of [false, true]) {
      const body = JSON.stringify({ patientId: proof, ...(event ? { action: 'issued', prescriptionId: 'rx' } : {}) })
      const req = new Request('https://www.autamedica.com/api/doctors/prescriptions/memed-' + (event ? 'event' : 'token'),
        { method: 'POST', body })
      expect(await guardExternalIssuance(doctor, req, undefined, event)).toBeNull()
      expect(await req.text()).toBe(body)
      if (!event) expect(await guardExternalIssuance(doctor, req, undefined, false)).toBeNull()
    }
    expect(doctor.supabase.rpc).not.toHaveBeenCalled()
  })

  it('keeps the verified session check for deletion', async () => {
    const req = new Request('https://www.autamedica.com/api/doctors/prescriptions/memed-event', {
      method: 'POST', body: JSON.stringify({ patientId: proof, action: 'deleted', prescriptionId: 'rx' }),
    })
    expect((await guardExternalIssuance(await auth(), req, undefined, true))?.status).toBe(403)
  })

  it.each(['certificateId', 'medicalOrderId'])('keeps MFA for external documents linked to %s', async key => {
    const doctor = await auth()
    for (const event of [false, true]) {
      const body = JSON.stringify({ patientId: proof, [key]: proof, action: 'issued', prescriptionId: 'external' })
      const req = new Request('https://www.autamedica.com/api/doctors/prescriptions/memed-' + (event ? 'event' : 'token'),
        { method: 'POST', body })
      expect((await guardExternalIssuance(doctor, req, undefined, event))?.status).toBe(403)
    }
  })

  it('does not challenge patient care or guests', async () => {
    for (const path of ['/patients/appointments','/api/patients/prescriptions','/j/sample','/api/calls']) {
      expect(await guardAccess(request(path), locals)).toBeNull()
    }
    expect(auth).not.toHaveBeenCalled()
  })
  it('requires the auditor to use a passkey before entering the audit surface', async () => {
    const rpc = vi.fn().mockResolvedValueOnce({ data: null }).mockResolvedValueOnce({ data: proof })
    auth.mockResolvedValue({ user: { app_metadata: { role: 'farmalink_auditor' } }, supabase: { rpc } })
    expect((await guardAccess(request('/farmalink-auditor'), locals))?.status).toBe(303)
    expect(await guardAccess(request('/farmalink-auditor'), locals)).toBeNull()
    expect(rpc).toHaveBeenCalledWith('mfa_verified_session')
  })
  it('does not give a verified auditor admin privileges', async () => {
    auth.mockResolvedValue({ user: { app_metadata: { role: 'farmalink_auditor' } },
      supabase: { rpc: async () => ({ data: proof }) } })
    expect((await guardAccess(request('/api/admin/finance'), locals))?.status).toBe(403)
  })

  it.each(['doctor', 'patient', 'admin', 'platform_admin', undefined])(
    'does not allow %s to claim the sandbox via user metadata or query params', async role => {
      auth.mockResolvedValue({
        user: { app_metadata: { role }, user_metadata: { role: 'farmalink_auditor' } },
        supabase: { rpc: async () => ({ data: proof }) },
      })
      const response = await guardAccess(request('/farmalink-auditor?role=farmalink_auditor'), locals)
      expect(response?.status).toBe(403)
    })

  it('restricts browser audit sessions to the read-only view, verification and sign-out', async () => {
    const user = { id: 'audit-qa', app_metadata: { role: 'farmalink_auditor' } }
    const supabase = { rpc: async () => ({ data: proof }) }
    const browser = { session: { user }, supabase } as unknown as App.Locals
    auth.mockResolvedValue({ user, supabase })
    for (const path of ['/farmalink-auditor', '/auth/2fa', '/auth/logout']) {
      expect(await guardAccess(request(path), browser)).toBeNull()
    }
    for (const path of ['/profile', '/settings', '/admin', '/doctors/prescriptions', '/api/export', '/api/payments']) {
      expect((await guardAccess(request(path), browser))?.status).toBe(403)
    }
    const write = new Request('https://example.test/farmalink-auditor', { method: 'POST' })
    expect((await guardAccess(write, browser))?.status).toBe(403)
  })
})
