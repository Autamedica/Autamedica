import { describe, expect, it, vi, beforeEach } from 'vitest';
import { withAuth, isAuthed } from './api-auth';

const mockBearerGetUser = vi.fn();
const mockCookieGetUser = vi.fn();
const mockCreateAstroBearerClient = vi.fn();
const mockCreateAstroServerClientFromRequest = vi.fn();

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: vi.fn(),
  createAstroBearerClient: (...args: unknown[]) => mockCreateAstroBearerClient(...args),
  createAstroServerClientFromRequest: (...args: unknown[]) => mockCreateAstroServerClientFromRequest(...args),
}));

describe('withAuth', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCreateAstroBearerClient.mockReturnValue({
      auth: { getUser: mockBearerGetUser },
    });
    mockCreateAstroServerClientFromRequest.mockReturnValue({
      auth: { getUser: mockCookieGetUser },
    });
  });

  it('authenticates valid Authorization: Bearer tokens via Supabase Auth without cookies', async () => {
    const fakeUser = { id: 'doctor-user-1', email: 'doctor@autamedica.test' };
    mockBearerGetUser.mockResolvedValue({ data: { user: fakeUser }, error: null });

    const request = new Request('https://www.autamedica.com/api/doctors/patients/eventual', {
      method: 'POST',
      headers: { Authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig' },
    });

    const result = await withAuth(request);
    expect(isAuthed(result)).toBe(true);
    if (isAuthed(result)) {
      expect(result.user.id).toBe('doctor-user-1');
    }
    expect(mockCreateAstroBearerClient).toHaveBeenCalledWith(
      'eyJhbGciOiJIUzI1NiJ9.payload.sig',
      undefined,
    );
    expect(mockBearerGetUser).toHaveBeenCalledWith('eyJhbGciOiJIUzI1NiJ9.payload.sig');
    expect(mockCreateAstroServerClientFromRequest).not.toHaveBeenCalled();
  });

  it('fails closed with 401 when Authorization header is malformed instead of falling back to cookies', async () => {
    const request = new Request('https://www.autamedica.com/api/doctors/patients/eventual', {
      method: 'POST',
      headers: { Authorization: 'Basic dXNlcjpwYXNz' },
    });

    const result = await withAuth(request);
    expect(result instanceof Response).toBe(true);
    if (result instanceof Response) {
      expect(result.status).toBe(401);
    }
    expect(mockCreateAstroBearerClient).not.toHaveBeenCalled();
    expect(mockCreateAstroServerClientFromRequest).not.toHaveBeenCalled();
  });

  it('returns 401 when Supabase Auth rejects the Bearer token', async () => {
    mockBearerGetUser.mockResolvedValue({ data: { user: null }, error: { message: 'invalid jwt' } });

    const request = new Request('https://www.autamedica.com/api/doctors/patients/eventual', {
      method: 'POST',
      headers: { Authorization: 'Bearer expired.jwt.token' },
    });

    const result = await withAuth(request);
    expect(result instanceof Response).toBe(true);
    if (result instanceof Response) {
      expect(result.status).toBe(401);
    }
  });

  it('preserves cookie-based authentication when no Authorization header is sent', async () => {
    const fakeUser = { id: 'web-doctor-2', email: 'web@autamedica.test' };
    mockCookieGetUser.mockResolvedValue({ data: { user: fakeUser }, error: null });

    const request = new Request('https://www.autamedica.com/api/doctors/patients/eventual', {
      method: 'GET',
      headers: { cookie: 'sb-access-token=cookie-val' },
    });

    const result = await withAuth(request);
    expect(isAuthed(result)).toBe(true);
    if (isAuthed(result)) {
      expect(result.user.id).toBe('web-doctor-2');
    }
    expect(mockCreateAstroServerClientFromRequest).toHaveBeenCalledTimes(1);
    expect(mockCreateAstroBearerClient).not.toHaveBeenCalled();
  });

  it.each([
    ['/api/doctors/patients', 'GET'],
    ['/api/patients/prescriptions', 'GET'],
    ['/api/admin/finance', 'GET'],
    ['/api/pharmacy/orders', 'POST'],
    ['/api/payments', 'POST'],
    ['/api/export', 'GET'],
    ['/api/settings', 'PATCH'],
    ['/farmalink-auditor', 'POST'],
  ])('isolates the audit account from %s with both cookie and Bearer authentication', async (path, method) => {
    const user = { id: 'audit-qa', app_metadata: { role: 'farmalink_auditor' }, user_metadata: { role: 'admin' } };
    mockBearerGetUser.mockResolvedValue({ data: { user }, error: null });
    mockCookieGetUser.mockResolvedValue({ data: { user }, error: null });
    for (const headers of [new Headers(), new Headers({ Authorization: 'Bearer synthetic' })]) {
      const result = await withAuth(new Request('https://example.test' + path, { method, headers }));
      expect(result).toBeInstanceOf(Response);
      expect((result as Response).status).toBe(403);
    }
  });

  it('keeps the auditor second-factor ceremony available', async () => {
    const user = { id: 'audit-qa', app_metadata: { role: 'farmalink_auditor' } };
    mockCookieGetUser.mockResolvedValue({ data: { user }, error: null });
    const result = await withAuth(new Request('https://example.test/api/auth/2fa', { method: 'POST' }));
    expect(isAuthed(result)).toBe(true);
  });
});
