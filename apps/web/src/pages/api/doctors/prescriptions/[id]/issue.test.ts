import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  auth: vi.fn(),
  issue: vi.fn(),
  auditInsert: vi.fn(),
  capture: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  DOCTOR_ROLES: ['doctor'],
  isAuthed: (value: unknown) => !(value instanceof Response),
  withAuthRole: mocks.auth,
}));
vi.mock('@/lib/api-helpers', () => {
  const reply = (message: string, status: number, details?: unknown) =>
    new Response(JSON.stringify({ error: { message, ...(details ? { details } : {}) } }), { status });
  return {
    badRequest: (message: string, details?: unknown) => reply(message, 400, details),
    conflict: (message: string, details?: unknown) => reply(message, 409, details),
    forbidden: (message: string, details?: unknown) => reply(message, 403, details),
    internalError: (message: string, details?: unknown) => reply(message, 500, details),
    jsonOk: (data: unknown) => new Response(JSON.stringify({ success: true, data }), { status: 200 }),
  };
});
vi.mock('@/lib/prescriptions/issue-prescription.service', () => ({ issuePrescription: mocks.issue }));
vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: () => ({ from: () => ({ insert: mocks.auditInsert }) }),
}));
vi.mock('@/lib/observability/sentry', () => ({ captureSentryException: mocks.capture }));
vi.mock('@autamedica/shared', () => ({ logger: { error: vi.fn() } }));

import { POST } from './issue';

const prescriptionId = '00000000-0000-4000-8000-000000000001';
const run = (acceptLanguage = 'es-AR', id = prescriptionId) => POST({
  request: new Request(`https://autamedica.test/api/doctors/prescriptions/${id}/issue`, {
    method: 'POST', headers: { 'Accept-Language': acceptLanguage },
  }),
  params: { id },
  locals: { runtime: { env: {} } },
} as never);

describe('Farmalink ambiguous issuance failure contract', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.rpc.mockImplementation(async (fn: string) => ({
      data: fn === 'license_evidence_status' ? 'verified' : fn === 'can_issue_doctor_document',
      error: null,
    }));
    mocks.auth.mockResolvedValue({
      user: { id: 'synthetic-doctor-user' },
      supabase: { rpc: mocks.rpc },
    });
    mocks.issue.mockResolvedValue({ ok: false, error: { code: 'farmalink_pending_reconciliation' } });
    mocks.auditInsert.mockResolvedValue({ error: null });
  });

  it('issues with doctor auth and license evidence without a verified MFA session or proof', async () => {
    mocks.issue.mockResolvedValue({ ok: true, data: { status: 'active' } });
    const response = await run();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ success: true, data: { status: 'active' } });
    expect(mocks.issue).toHaveBeenCalledOnce();
    expect(mocks.rpc.mock.calls.map(([fn]) => fn)).toEqual(['can_issue_doctor_document', 'license_evidence_status']);
    expect(mocks.issue).toHaveBeenCalledWith(expect.anything(), prescriptionId, 'synthetic-doctor-user', {});
  });

  it('rejects a request without doctor authentication before signing', async () => {
    mocks.auth.mockResolvedValue(new Response(null, { status: 401 }));
    expect((await run()).status).toBe(401);
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.issue).not.toHaveBeenCalled();
  });

  it('rejects malformed document identifiers before signing', async () => {
    expect((await run('es-AR', 'invalid')).status).toBe(400);
    expect(mocks.issue).not.toHaveBeenCalled();
  });

  it('explains missing official evidence before signing', async () => {
    const rpc = vi.fn(async (fn: string) => ({
      data: fn === 'license_evidence_status' ? 'missing' : fn === 'can_issue_doctor_document', error: null,
    }));
    mocks.auth.mockResolvedValue({ user: { id: 'doctor-user' }, supabase: { rpc } });
    const response = await run();
    expect(response.status).toBe(403);
    expect(await response.text()).toMatch(/verificación oficial vigente.*ReFePS/);
    expect(mocks.issue).not.toHaveBeenCalled();
  });

  it('refuses a ReFePS block before signing and explains how to regularize', async () => {
    const rpc = vi.fn().mockResolvedValueOnce({ data: false, error: null })
      .mockResolvedValueOnce({ data: true, error: null });
    mocks.auth.mockResolvedValue({ user: { id: 'synthetic-doctor' }, supabase: { rpc } });
    const response = await run();
    expect(response.status).toBe(403);
    expect(rpc).toHaveBeenCalledWith('refeps_issue_blocked', {});
    expect(await response.text()).toMatch(/ReFePS.*administración/);
    expect(mocks.issue).not.toHaveBeenCalled();
  });

  it('rejects a direct issue request before signing when the credential check fails', async () => {
    mocks.auth.mockResolvedValue({
      user: { id: 'synthetic-doctor-user' },
      supabase: { rpc: async () => ({ data: null, error: { code: '42501' } }) },
    });
    expect((await run()).status).toBe(403);
    expect(mocks.issue).not.toHaveBeenCalled();
  });

  it.each([
    ['farmalink_missing_config', 409, 'configuración'],
    ['farmalink_codes_missing', 400, 'codProducto y codDroga'],
    ['farmalink_mapping_failed', 400, 'datos de la receta'],
    ['farmalink_rejected', 409, 'rechazó'],
    ['farmalink_registration_required', 409, 'no confirmó'],
    ['farmalink_idempotency_unavailable', 409, 'No vuelvas a emitirla'],
  ] as const)('makes %s visible without provider payloads', async (code, status, message) => {
    mocks.issue.mockResolvedValue({ ok: false, error: {
      code, responseCode: 'synthetic-provider-detail',
      ...(code === 'farmalink_mapping_failed' ? { details: 'affiliate.cuil' } : {}),
    } });
    const response = await run();
    const body = await response.json();
    expect(response.status).toBe(status);
    expect(body.error.message).toContain('Farmalink');
    expect(body.error.message).toContain(message);
    expect(body.error.details).toEqual({
      errorCode: code, ...(code === 'farmalink_mapping_failed' ? { detail: 'affiliate.cuil' } : {}),
    });
    expect(mocks.auditInsert).toHaveBeenCalledWith(expect.objectContaining({
      metadata: expect.objectContaining({ error_code: code, provider: 'farmalink' }),
    }));
    expect(JSON.stringify([body, mocks.auditInsert.mock.calls, mocks.capture.mock.calls]))
      .not.toContain('synthetic-provider-detail');
  });

  it('returns an actionable message and records Sentry plus a sanitized audit event', async () => {
    const response = await run();

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      error: {
        message: expect.stringContaining('No vuelvas a emitirla'),
        details: { errorCode: 'farmalink_pending_reconciliation' },
      },
    });
    expect(mocks.capture).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({
      surface: 'api/doctors/prescriptions/:id/issue',
      context: { errorCode: 'farmalink_pending_reconciliation', provider: 'farmalink' },
    }));
    expect(mocks.auditInsert).toHaveBeenCalledWith(expect.objectContaining({
      action: 'prescription_issuance_failed',
      resource_type: 'prescription',
      resource_id: prescriptionId,
      metadata: {
        surface: 'api/doctors/prescriptions/:id/issue',
        error_code: 'farmalink_pending_reconciliation',
        provider: 'farmalink',
      },
    }));
    expect(JSON.stringify(mocks.auditInsert.mock.calls)).not.toContain('clinicalData');
  });

  it('reports failure to persist the audit without exposing provider data to the response', async () => {
    mocks.auditInsert.mockResolvedValue({ error: { message: 'synthetic database transport detail' } });
    const response = await run();

    expect(response.status).toBe(409);
    expect(mocks.capture).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({
      surface: 'api/doctors/prescriptions/:id/issue/audit',
      context: { errorCode: 'clinical_failure_audit_write_failed', provider: 'farmalink' },
    }));
    expect(await response.text()).not.toContain('synthetic database transport detail');
  });

  it('shows an unexpected provider error in Brazilian Portuguese and captures it', async () => {
    mocks.issue.mockRejectedValue(new Error('synthetic provider transport detail'));
    const response = await run('pt-BR');
    const body = await response.text();

    expect(response.status).toBe(500);
    expect(body).toContain('O rascunho foi mantido');
    expect(body).not.toContain('synthetic provider transport detail');
    expect(mocks.capture).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({
      surface: 'api/doctors/prescriptions/:id/issue',
      context: { errorCode: 'prescription_issue_unexpected_error' },
    }));
  });

  it('returns structured 400 details when Farmalink particular mapping fails', async () => {
    mocks.issue.mockResolvedValue({
      ok: false,
      error: {
        code: 'farmalink_mapping_failed',
        message: 'Falta codEntidad y pan (affiliate.credential.codEntidad)',
        details: 'Falta codEntidad y pan (affiliate.credential.codEntidad)',
        missingFields: ['affiliate.credential.codEntidad', 'affiliate.credential.pan'],
      },
    });

    const response = await run();
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: {
        message: 'Falta codEntidad y pan (affiliate.credential.codEntidad)',
        details: {
          errorCode: 'farmalink_mapping_failed',
          detail: 'Falta codEntidad y pan (affiliate.credential.codEntidad)',
          missingFields: ['affiliate.credential.codEntidad', 'affiliate.credential.pan'],
        },
      },
    });
  });

  it('returns structured 409 details when explicit Farmalink config is missing', async () => {
    mocks.issue.mockResolvedValue({
      ok: false,
      error: {
        code: 'farmalink_missing_config',
        details: 'Faltan variables de configuración de Farmalink: FARMALINK_BASE_URL',
        missing: ['FARMALINK_BASE_URL'],
      },
    });

    const response = await run();
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error: {
        message: 'Faltan variables de configuración de Farmalink: FARMALINK_BASE_URL',
        details: {
          errorCode: 'farmalink_missing_config',
          detail: 'Faltan variables de configuración de Farmalink: FARMALINK_BASE_URL',
          missing: ['FARMALINK_BASE_URL'],
        },
      },
    });
  });

  it('returns structured 409 details when Farmalink returns an invalid CUIR format without leaking raw values', async () => {
    mocks.issue.mockResolvedValue({
      ok: false,
      error: {
        code: 'farmalink_cuir_format_invalid',
        details: 'el CUIR devuelto por Farmalink contiene caracteres o espacios no permitidos',
      },
    });

    const response = await run();
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error: {
        message:
          'Farmalink devolvió un CUIR con formato inesperado. No se generó el PDF para evitar una receta incompleta; verifica el estado antes de reintentar. Detalle: el CUIR devuelto por Farmalink contiene caracteres o espacios no permitidos.',
        details: {
          errorCode: 'farmalink_cuir_format_invalid',
          detail: 'el CUIR devuelto por Farmalink contiene caracteres o espacios no permitidos',
        },
      },
    });
    expect(mocks.auditInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: expect.objectContaining({
          error_code: 'farmalink_cuir_format_invalid',
          provider: 'farmalink',
        }),
      }),
    );
  });

  it('returns structured 409 details when Farmalink rejects the prescription', async () => {
    mocks.issue.mockResolvedValue({
      ok: false,
      error: {
        code: 'farmalink_rejected',
        responseCode: '52',
        responseDescription: 'Credencial invalida',
        details: '52 - Credencial invalida',
      },
    });

    const response = await run();
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error: {
        message: 'Farmalink rechazó la receta (52 - Credencial invalida).',
        details: {
          errorCode: 'farmalink_rejected',
          responseCode: '52',
          detail: '52 - Credencial invalida',
        },
      },
    });
  });
});
