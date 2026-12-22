import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  reserve: vi.fn(),
  auth: vi.fn(), load: vi.fn(), issue: vi.fn(), access: vi.fn(),
  auditInsert: vi.fn(), capture: vi.fn(),
}));
vi.mock('@/lib/api-auth', () => ({ withAuthRole: mocks.auth, isAuthed: (value: unknown) => !(value instanceof Response) }));
vi.mock('@/lib/api-helpers', () => {
  const reply = (message: string, status: number) => new Response(JSON.stringify({ message }), { status });
  return { badRequest: (s: string) => reply(s, 400), forbidden: (s: string) => reply(s, 403),
    notFound: () => reply('missing', 404), conflict: (s: string) => reply(s, 409),
    internalError: (s: string) => reply(s, 500), jsonOk: (data: unknown) => new Response(JSON.stringify({ success: true, data })) };
});
vi.mock('@/lib/supabase', () => ({ createAstroAdminClient: () => ({ rpc: mocks.reserve, from: () => ({ insert: mocks.auditInsert }) }) }));
vi.mock('@/lib/doctors/lib/resolve-room', () => ({ doctorHasPatientAccess: mocks.access }));
vi.mock('@/lib/observability/sentry', () => ({ captureSentryException: mocks.capture }));
vi.mock('@autamedica/shared', () => ({ logger: { error: vi.fn() } }));
vi.mock('@/lib/doctors/services/certificate-electronic-issuance.service', () => ({
  loadElectronicCertificateSource: mocks.load, issueElectronicCertificate: mocks.issue,
  assertElectronicCertificateEligible: () => {}, ELECTRONIC_CONFIRMATION: 'Explicit confirmation',
}));

import { POST } from './issue';

const id = '00000000-0000-4000-8000-000000000001';
const request = (body: unknown, origin: string | null = 'https://www.autamedica.com') => new Request(
  `https://www.autamedica.com/api/doctors/certificates/${id}/issue`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-issuance-proof': '10000000-0000-4000-8000-000000000012', ...(origin ? { Origin: origin } : {}) },
    body: JSON.stringify(body),
  });
const run = (req: Request) => POST({ request: req, params: { id }, locals: {} } as never);

describe('electronic certificate issuance consent and authorization', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.reserve.mockResolvedValue({ data: { reservation: '10000000-0000-4000-8000-000000000013' }, error: null });
    mocks.auth.mockResolvedValue({
      user: { id: 'doctor-user' },
      supabase: { rpc: async (fn: string) => ({
        data: fn === 'mfa_verified_session' ? '10000000-0000-4000-8000-000000000011'
          : fn === 'license_evidence_status' ? 'verified' : fn === 'can_issue_doctor_document',
        error: null,
      }) },
    });
    mocks.load.mockResolvedValue({ snapshotHash: 'a'.repeat(64), doctor: { id: 'doctor' },
      certificate: { status: 'draft', patient_id: 'patient' } });
    mocks.access.mockResolvedValue(true);
    mocks.issue.mockResolvedValue({ id, status: 'signed' });
    mocks.auditInsert.mockResolvedValue({ error: null });
  });
  it('requires a fresh passkey for the reviewed certificate snapshot even in a verified session', async () => {
    mocks.reserve.mockResolvedValueOnce({ data: { error: 'denied' } });
    const response = await run(request({ confirmed: true, snapshotHash: 'a'.repeat(64) }));
    expect(response.status).toBe(403);
    expect(mocks.reserve).toHaveBeenCalledWith('mfa_action', expect.objectContaining({
      p_data: expect.objectContaining({ document: id, scope: 'certificate:' + id + ':' + 'a'.repeat(64) }),
    }));
    expect(mocks.issue).not.toHaveBeenCalled();
  });

  it('blocks a credentialed doctor without a verified session before signing', async () => {
    const rpc = vi.fn(async (fn: string) => ({ data: fn === 'license_evidence_status' ? 'verified' : fn === 'can_issue_doctor_document' ? true : null, error: null }));
    mocks.auth.mockResolvedValue({ user: { id: 'doctor-user', user_metadata: { aal: 'aal2' } }, supabase: { rpc } });
    const response = await run(request({ confirmed: true, snapshotHash: 'a'.repeat(64) }));
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: 'MFA_REQUIRED', error: {
      message: expect.stringContaining('Confirmá tu'),
    } });
    expect(rpc).toHaveBeenCalledWith('mfa_verified_session');
    expect(mocks.issue).not.toHaveBeenCalled();
  });

  it('explains missing official evidence before reserving a proof or signing', async () => {
    const rpc = vi.fn(async (fn: string) => ({
      data: fn === 'license_evidence_status' ? 'missing' : fn === 'can_issue_doctor_document', error: null,
    }));
    mocks.auth.mockResolvedValue({ user: { id: 'doctor-user' }, supabase: { rpc } });
    const response = await run(request({ confirmed: true, snapshotHash: 'a'.repeat(64) }));
    expect(response.status).toBe(403);
    expect(await response.text()).toMatch(/verificación oficial vigente.*ReFePS/);
    expect(mocks.reserve).not.toHaveBeenCalled();
    expect(mocks.issue).not.toHaveBeenCalled();
  });

  it('refuses a ReFePS block before signing and explains how to regularize', async () => {
    const rpc = vi.fn().mockResolvedValueOnce({ data: false, error: null })
      .mockResolvedValueOnce({ data: true, error: null });
    mocks.auth.mockResolvedValue({ user: { id: 'synthetic-doctor' }, supabase: { rpc } });
    const response = await run(request({ confirmed: true, snapshotHash: 'a'.repeat(64) }));
    expect(response.status).toBe(403);
    expect(rpc).toHaveBeenCalledWith('refeps_issue_blocked', {});
    expect(await response.text()).toMatch(/ReFePS.*administración/);
    expect(mocks.issue).not.toHaveBeenCalled();
  });

  it('rejects a direct issue request before signing when the credential check fails', async () => {
    mocks.auth.mockResolvedValue({
      user: { id: 'doctor-user' },
      supabase: { rpc: async () => ({ data: null, error: { code: '42501' } }) },
    });
    expect((await run(request({ confirmed: true, snapshotHash: 'a'.repeat(64) }))).status).toBe(403);
    expect(mocks.issue).not.toHaveBeenCalled();
  });

  it('rejects unauthenticated requests before reading a clinical source', async () => {
    mocks.auth.mockResolvedValue(new Response(null, { status: 401 }));
    expect((await run(request({}))).status).toBe(401);
    expect(mocks.load).not.toHaveBeenCalled();
  });
  it('rejects missing explicit physician confirmation', async () => {
    expect((await run(request({ snapshotHash: 'a'.repeat(64) }))).status).toBe(400);
    expect(mocks.issue).not.toHaveBeenCalled();
  });
  it('rejects cross-site confirmation', async () => {
    expect((await run(request({ confirmed: true, snapshotHash: 'a'.repeat(64) }, 'https://evil.invalid'))).status).toBe(403);
    expect(mocks.issue).not.toHaveBeenCalled();
  });
  it('rejects cookie-only requests without an origin', async () => {
    expect((await run(request({ confirmed: true, snapshotHash: 'a'.repeat(64) }, null))).status).toBe(403);
  });
  it('rejects a changed snapshot without applying the signature', async () => {
    expect((await run(request({ confirmed: true, snapshotHash: 'b'.repeat(64) }))).status).toBe(409);
    expect(mocks.issue).not.toHaveBeenCalled();
  });
  it('rejects a doctor without patient access', async () => {
    mocks.access.mockResolvedValue(false);
    expect((await run(request({ confirmed: true, snapshotHash: 'a'.repeat(64) }))).status).toBe(403);
    expect(mocks.issue).not.toHaveBeenCalled();
  });
  it('issues only after matching explicit confirmation by the authenticated physician', async () => {
    expect((await run(request({ confirmed: true, snapshotHash: 'a'.repeat(64) }))).status).toBe(200);
    expect(mocks.issue).toHaveBeenCalledWith(expect.objectContaining({ from: expect.any(Function) }), expect.anything(), 'doctor-user', '');
  });
  it('shows a recoverable failure and records a sanitized Sentry event and audit row', async () => {
    mocks.issue.mockRejectedValue(new Error('synthetic provider transport detail'));

    const response = await run(request({ confirmed: true, snapshotHash: 'a'.repeat(64) }));
    const responseText = await response.text();

    expect(response.status).toBe(409);
    expect(responseText).toContain('El borrador se conserva');
    expect(mocks.capture).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({
      surface: 'api/doctors/certificates/:id/issue',
      context: { errorCode: 'certificate_issue_failed' },
    }));
    expect(mocks.auditInsert).toHaveBeenCalledWith(expect.objectContaining({
      action: 'certificate_issuance_failed',
      resource_type: 'medical_certificate',
      resource_id: id,
      metadata: expect.objectContaining({
        surface: 'api/doctors/certificates/:id/issue',
        error_code: 'certificate_issue_failed',
      }),
    }));
    expect(responseText).not.toContain('synthetic provider transport detail');
  });
});
