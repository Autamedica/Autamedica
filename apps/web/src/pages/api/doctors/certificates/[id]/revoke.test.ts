import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  rpc: vi.fn(),
  loggerInfo: vi.fn(),
  loggerWarn: vi.fn(),
  loggerError: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  DOCTOR_ROLES: ['doctor'],
  withAuthRole: mocks.auth,
  isAuthed: (val: unknown) => !(val instanceof Response),
}));

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: () => ({ rpc: mocks.rpc }),
}));

vi.mock('@autamedica/shared', () => ({
  logger: {
    info: mocks.loggerInfo,
    warn: mocks.loggerWarn,
    error: mocks.loggerError,
  },
}));

import { POST } from './revoke';

const CERT_ID = '11111111-1111-4111-8111-111111111111';
const REPLACEMENT_ID = '22222222-2222-4222-8222-222222222222';
const DOCTOR_USER_ID = '33333333-3333-4333-8333-333333333333';

function makeRequest(body: unknown, origin: string | null = 'https://www.autamedica.com') {
  return new Request(`https://www.autamedica.com/api/doctors/certificates/${CERT_ID}/revoke`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(origin ? { Origin: origin } : {}),
    },
    body: JSON.stringify(body),
  });
}

describe('POST /api/doctors/certificates/[id]/revoke', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ user: { id: DOCTOR_USER_ID } });
    mocks.rpc.mockResolvedValue({
      data: { id: CERT_ID, status: 'cancelled', revoked_at: '2026-12-20T10:00:00Z' },
      error: null,
    });
  });

  it('rejects missing or short revocation reasons', async () => {
    const res = await POST({
      request: makeRequest({ reason: 'no', targetStatus: 'cancelled' }),
      params: { id: CERT_ID },
      locals: {},
    } as never);
    expect(res.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('rejects cross-origin requests before calling RPC', async () => {
    const res = await POST({
      request: makeRequest({ reason: 'Error en fecha indicada' }, 'https://evil.invalid'),
      params: { id: CERT_ID },
      locals: {},
    } as never);
    expect(res.status).toBe(403);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('requires supersededById when targetStatus is superseded', async () => {
    const res = await POST({
      request: makeRequest({ reason: 'Se reemplaza por corrección', targetStatus: 'superseded' }),
      params: { id: CERT_ID },
      locals: {},
    } as never);
    expect(res.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('cancels certificate via revoke_medical_certificate RPC with reason and actor', async () => {
    const res = await POST({
      request: makeRequest({ reason: 'Error en las fechas de reposo', targetStatus: 'cancelled' }),
      params: { id: CERT_ID },
      locals: {},
    } as never);
    expect(res.status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith('revoke_medical_certificate', {
      p_certificate_id: CERT_ID,
      p_actor_user_id: DOCTOR_USER_ID,
      p_reason: 'Error en las fechas de reposo',
      p_target_status: 'cancelled',
      p_superseded_by_id: null,
    });
  });

  it('supersedes certificate with replacement ID', async () => {
    mocks.rpc.mockResolvedValueOnce({
      data: { id: CERT_ID, status: 'superseded', superseded_by_id: REPLACEMENT_ID },
      error: null,
    });
    const res = await POST({
      request: makeRequest({
        reason: 'Sustituido tras nueva evaluación',
        targetStatus: 'superseded',
        supersededById: REPLACEMENT_ID,
      }),
      params: { id: CERT_ID },
      locals: {},
    } as never);
    expect(res.status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith('revoke_medical_certificate', {
      p_certificate_id: CERT_ID,
      p_actor_user_id: DOCTOR_USER_ID,
      p_reason: 'Sustituido tras nueva evaluación',
      p_target_status: 'superseded',
      p_superseded_by_id: REPLACEMENT_ID,
    });
  });

  it('returns clear 409 when DB migration for revoke RPC is not applied yet', async () => {
    mocks.rpc.mockResolvedValueOnce({
      data: null,
      error: { code: 'PGRST202', message: 'Could not find the function public.revoke_medical_certificate' },
    });
    const res = await POST({
      request: makeRequest({ reason: 'Error en fecha indicada', targetStatus: 'cancelled' }),
      params: { id: CERT_ID },
      locals: {},
    } as never);
    expect(res.status).toBe(409);
    const body = (await res.json()) as { error?: { message?: string } };
    expect(body.error?.message).toBe('certificate_revocation_migration_pending');
  });
});
