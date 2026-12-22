import { beforeEach, describe, expect, it, vi } from 'vitest';

const qa = vi.hoisted(() => ({
  rpc: vi.fn(), validate: vi.fn(), config: vi.fn(), createAdmin: vi.fn(),
}));
vi.mock('@/lib/supabase', () => ({ createAstroAdminClient: qa.createAdmin }));
vi.mock('@/lib/runtime-env', () => ({
  resolveBusDomainUrl: () => 'https://test.invalid', resolveBusTokenSecret: () => undefined,
}));
vi.mock('@autamedica/prescriptions', () => ({
  RefepsApiValidator: class {
    constructor(config: unknown) { qa.config(config); }
    validateMatricula = qa.validate;
  },
}));

import { POST } from './process-refeps-checks';

const candidate = {
  doctor_id: 'qa-1', first_name: 'Prueba', last_name: 'Sintética',
  license_number: '000001', license_type: 'MN', enrollment_jurisdiction: 'CABA',
  revision: 'qa-revision', refeps_id: '000000000001',
};
const counts = { reviewed: 4, valid: 1, irregular: 1, errors: 2, attempts: 5 };
const invoke = (key = 'synthetic', configured = true) => POST({
  request: new Request('https://qa.invalid/api/admin/process-refeps-checks', {
    method: 'POST', headers: { 'x-trigger-key': key },
  }),
  locals: { runtime: { env: configured ? { TRIGGER_KEY: 'synthetic' } : {} } },
} as never);

describe('monthly ReFePS batch', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    qa.createAdmin.mockReturnValue({ rpc: qa.rpc });
    qa.rpc.mockImplementation(async (method: string) => {
      if (method === 'due_refeps_checks') return { data: [candidate] };
      if (method === 'refeps_monthly_report') return { data: [counts] };
      if (method === 'record_refeps_check') return { data: true };
      throw new Error('unexpected operation');
    });
  });

  it('rejects unconfigured and unauthorized requests before privileged access', async () => {
    expect((await invoke('wrong')).status).toBe(401);
    expect((await invoke('', false)).status).toBe(401);
    expect(qa.createAdmin).not.toHaveBeenCalled();
  });

  it('persists official outcomes and safe retry reasons, returning only committed aggregates', async () => {
    qa.rpc.mockResolvedValueOnce({ data: [1, 2, 3, 4].map(n => ({ ...candidate, doctor_id: 'qa-' + n })) });
    qa.validate.mockResolvedValueOnce({
      source: 'national_refeps_api', isValid: true, registrationStatus: 'active',
      practitionerId: candidate.refeps_id, licenseUntil: '2027-01-01T03:00:00Z',
    }).mockResolvedValueOnce({
      source: 'national_refeps_api', isValid: false, registrationStatus: 'revoked',
    }).mockRejectedValueOnce(Object.assign(new Error('private upstream payload'), { code: 'REFEPS_TIMEOUT' }))
      .mockResolvedValueOnce({ source: 'local_database_fallback', isValid: true, registrationStatus: 'active' });

    const response = await invoke();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, data: { recorded: 4, month: counts } });
    expect(qa.config).toHaveBeenCalledWith(expect.objectContaining({
      expectedName: 'Prueba Sintética', refepsId: candidate.refeps_id,
    }));
    expect(qa.validate).toHaveBeenCalledWith('000001', 'MN', 'CABA');
    for (const [i, reason] of ['active', 'revoked', 'timeout', 'invalid_response'].entries()) {
      expect(qa.rpc).toHaveBeenCalledWith('record_refeps_check', {
        p_doctor_id: 'qa-' + (i + 1), p_reason: reason, p_origin: 'monthly', p_revision: 'qa-revision',
        p_license_until: i === 0 ? '2027-01-01T03:00:00Z' : undefined,
      });
    }
    expect(JSON.stringify(qa.rpc.mock.calls)).not.toMatch(/private upstream|Sintética|000001/);
  });

  it('records identity mismatch when an official active response returns another federal id', async () => {
    qa.validate.mockResolvedValueOnce({
      source: 'national_refeps_api', isValid: true, registrationStatus: 'active',
      practitionerId: '000000000002', licenseUntil: '2027-01-01T03:00:00Z',
    });

    const response = await invoke();
    expect(response.status).toBe(200);
    expect(qa.rpc).toHaveBeenCalledWith('record_refeps_check', {
      p_doctor_id: 'qa-1', p_reason: 'identity', p_origin: 'monthly', p_revision: 'qa-revision',
      p_license_until: undefined,
    });
  });

  it('does not claim a successful batch after a history failure', async () => {
    qa.rpc.mockResolvedValueOnce({ data: [candidate] }).mockResolvedValueOnce({ error: { code: '42501' } });
    qa.validate.mockRejectedValue(new Error('private upstream payload'));
    const response = await invoke();
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain('private upstream');
  });

  it('does not count a stale concurrent response as another check', async () => {
    qa.rpc.mockResolvedValueOnce({ data: [candidate] }).mockResolvedValueOnce({ data: false });
    qa.validate.mockRejectedValue(new Error('offline'));
    const response = await invoke();
    expect((await response.json()).data.recorded).toBe(0);
  });
});
