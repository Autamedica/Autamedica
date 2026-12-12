import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  complete: vi.fn(),
  auditInsert: vi.fn(),
  capture: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  DOCTOR_ROLES: ['doctor'],
  isAuthed: (value: unknown) => !(value instanceof Response),
  withAuthRole: mocks.auth,
}));
vi.mock('@/lib/api-helpers', () => ({
  internalError: (message: string) => new Response(JSON.stringify({ message }), { status: 500 }),
  jsonOk: (data: unknown) => new Response(JSON.stringify({ success: true, data }), { status: 200 }),
}));
vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: () => ({ from: () => ({ insert: mocks.auditInsert }) }),
}));
vi.mock('@/lib/doctors/adapters/supabase-doctors.repo', () => ({ createSupabaseDoctorsRepo: vi.fn() }));
vi.mock('@/lib/doctors/usecases/complete-onboarding.usecase', () => ({ completeOnboardingUseCase: mocks.complete }));
vi.mock('@/lib/observability/sentry', () => ({ captureSentryException: mocks.capture }));
vi.mock('@autamedica/shared', () => ({ logger: { error: vi.fn() } }));

import { POST } from './onboarding-complete';

const request = (acceptLanguage = 'es-AR') => new Request('https://autamedica.test/api/doctors/onboarding-complete', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'Accept-Language': acceptLanguage },
  body: JSON.stringify({ first_name: 'QA', last_name: 'Doctor' }),
});

describe('doctor onboarding failure observability', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ user: { id: 'synthetic-doctor-user' } });
    mocks.complete.mockResolvedValue({ kind: 'error', message: 'profile_update_failed' });
    mocks.auditInsert.mockResolvedValue({ error: null });
  });

  it('shows a recoverable message and records a sanitized Sentry event and audit row for a fresh account', async () => {
    const response = await POST({
      request: request(),
      locals: { runtime: { env: {} } },
    } as never);

    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({
      message: 'No se pudo guardar el perfil. Mantén el formulario abierto y vuelve a intentarlo.',
    });
    expect(mocks.capture).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({
      surface: 'api/doctors/onboarding-complete',
      context: { errorCode: 'profile_update_failed' },
    }));
    expect(mocks.auditInsert).toHaveBeenCalledWith(expect.objectContaining({
      action: 'doctor_onboarding_failed',
      resource_type: 'doctor_profile',
      metadata: expect.objectContaining({
        surface: 'api/doctors/onboarding-complete',
        error_code: 'profile_update_failed',
      }),
    }));
    expect(JSON.stringify(mocks.auditInsert.mock.calls)).not.toContain('QA Doctor');
  });

  it('returns the recoverable error in Brazilian Portuguese when requested', async () => {
    const response = await POST({
      request: request('pt-BR,pt;q=0.9'),
      locals: { runtime: { env: {} } },
    } as never);

    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({
      message: 'Não foi possível salvar o perfil. Mantenha o formulário aberto e tente novamente.',
    });
  });
});
