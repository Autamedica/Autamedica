import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  reporters: [] as Array<(entry: any) => void>,
  sentryInit: vi.fn(),
  sentryCaptureException: vi.fn(() => 'evt-test-1'),
  sentryCaptureMessage: vi.fn(() => 'msg-test-1'),
  sentrySetTag: vi.fn(),
  sentrySetContext: vi.fn(),
  sentryGetClient: vi.fn(() => undefined as unknown),
  sentryBrowserTracing: vi.fn(() => ({ name: 'BrowserTracing' })),
}));

vi.mock('@autamedica/shared', () => ({
  registerLogReporter: vi.fn((reporter: (entry: any) => void) => {
    mocks.reporters.push(reporter);
    return () => {};
  }),
}));

vi.mock('@sentry/astro', () => ({
  init: mocks.sentryInit,
  captureException: mocks.sentryCaptureException,
  captureMessage: mocks.sentryCaptureMessage,
  setTag: mocks.sentrySetTag,
  setContext: mocks.sentrySetContext,
  getClient: mocks.sentryGetClient,
  browserTracingIntegration: mocks.sentryBrowserTracing,
  withScope: (cb: (scope: any) => unknown) =>
    cb({
      setTag: vi.fn(),
      setContext: vi.fn(),
      setFingerprint: vi.fn(),
    }),
}));

import { getBaseSentryConfig, sanitizeSentryEvent } from '../../../sentry.shared.config.js';
import { resetRuntimeEnvCache } from '@/lib/runtime-env';
import {
  captureSentryException,
  initClientSentry,
  initServerSentry,
  normalizeSentryRoute,
  resolveGenericRole,
  sanitizeEvent as sanitizeRuntimeEvent,
} from './sentry';

function clearSentryGlobals() {
  resetRuntimeEnvCache();
  const g = globalThis as unknown as Record<string | symbol, unknown>;
  delete g.__autamedica_sentry_client_init__;
  delete g.__autamedica_sentry_server_init__;
  delete g.__AUTAMEDICA_SENTRY_LOGGER_BRIDGE__;
  delete g.__autamedica_sentry_client_listeners__;
  delete g[Symbol.for('autamedica.sentry.reportedErrors')];
  mocks.reporters.length = 0;
  mocks.sentryInit.mockReset();
  mocks.sentryCaptureException.mockReset().mockReturnValue('evt-test-1');
  mocks.sentryCaptureMessage.mockReset().mockReturnValue('msg-test-1');
  mocks.sentrySetTag.mockReset();
  mocks.sentrySetContext.mockReset();
  mocks.sentryGetClient.mockReset().mockReturnValue(undefined);
}

describe('Sentry telemetry sanitization', () => {
  afterEach(() => {
    clearSentryGlobals();
    vi.unstubAllGlobals();
  });

  it('removes personal identifiers, credentials, request bodies and user identity', () => {
    const event = sanitizeSentryEvent({
      request: {
        url: 'https://api.example.test/patient/12345678?access_token=synthetic-secret',
        headers: {
          Authorization: 'Bearer synthetic-token',
          'X-Issuance-Proof': 'synthetic-proof', 'x-issuer-grant': 'synthetic-grant', 'X-Api-Key': 'synthetic-api-key',
          'Content-Type': 'application/json',
        },
        data: { email: 'test@example.com', clinical_data: 'synthetic clinical text' },
      },
      user: { id: 'patient-123', email: 'test@example.com', username: 'test-user' },
      message: 'Failure for CPF 52998224725 and DNI 12345678; contact test@example.com',
      transaction: '/patient/12345678/checkout',
      tags: { patientId: 'patient-123', runtime: 'web' },
      breadcrumbs: [{ data: { cpf: '52998224725', access_token: 'synthetic-secret' } }],
      spans: [{ description: 'GET https://api.example.test/?token=synthetic-secret' }],
      exception: {
        values: [{
          type: 'Error',
          value: 'Request failed for 52998224725 test@example.com',
          stacktrace: { frames: [{ filename: 'app.js', lineno: 10 }] },
        }],
      },
    });

    const json = JSON.stringify(event);
    expect(json).not.toContain('synthetic-proof');
    expect(json).not.toContain('synthetic-grant');
    for (const secret of [
      '52998224725',
      '12345678',
      'synthetic-secret',
      'synthetic-token',
      'synthetic-api-key',
      'test@example.com',
      'patient-123',
      'synthetic clinical text',
    ]) {
      expect(json).not.toContain(secret);
    }

    expect(event.user).toBeUndefined();
    expect(event.request.data).toBeUndefined();
    expect(event.request.headers.Authorization).toBeUndefined();
    expect(event.request.headers['X-Api-Key']).toBeUndefined();
    expect(event.request.headers['Content-Type']).toBe('application/json');
    expect(event.exception.values[0].stacktrace.frames).toEqual([
      { filename: 'app.js', lineno: 10 },
    ]);
    expect(event.tags.runtime).toBe('web');
  });

  it('sanitizes the event path used by the Astro client/server runtime', () => {
    const event = sanitizeRuntimeEvent({
      request: {
        url: 'https://api.example.test/patient/12345678?access_token=synthetic-secret',
        headers: { Authorization: 'Bearer synthetic-token', 'X-Issuance-Proof': 'synthetic-proof', 'x-issuer-grant': 'synthetic-grant', 'X-Api-Key': 'synthetic-api-key' },
        data: { cpf: '52998224725', email: 'test@example.com' },
      },
      user: { id: 'patient-123', email: 'test@example.com', ip_address: '203.0.113.10' },
      message: 'Patient 52998224725 test@example.com failed',
      tags: { patient_id: 'patient-123', runtime: 'web' },
      exception: { values: [{ type: 'Error', value: 'DNI 12345678 test@example.com' }] },
    });

    const json = JSON.stringify(event);
    expect(json).not.toContain('synthetic-proof');
    expect(json).not.toContain('synthetic-grant');
    for (const secret of [
      '12345678', '52998224725', 'synthetic-secret', 'synthetic-token',
      'synthetic-api-key', 'test@example.com', 'patient-123', '203.0.113.10',
    ]) expect(json).not.toContain(secret);
    expect(event.request.data).toBeUndefined();
    expect(event.user.id).toBeUndefined();
    expect(event.tags.runtime).toBe('web');
  });

  it('disables default PII and sanitizes breadcrumbs, spans and logs', () => {
    const config = getBaseSentryConfig('server');
    expect(config.sendDefaultPii).toBe(false);

    const breadcrumb = config.beforeBreadcrumb({
      message: 'Request from test@example.com',
      data: { patientId: 'patient-123', outcome: 'failed' },
    });
    expect(JSON.stringify(breadcrumb)).not.toContain('test@example.com');
    expect(JSON.stringify(breadcrumb)).not.toContain('patient-123');

    const span = config.beforeSendSpan({
      description: 'GET /payments?token=synthetic-secret',
    });
    expect(JSON.stringify(span)).not.toContain('synthetic-secret');

    const log = config.beforeSendLog({
      message: 'CPF 52998224725',
    });
    expect(JSON.stringify(log)).not.toContain('52998224725');
  });

  it('returns undefined dsn when env vars are absent', () => {
    const prevPublic = process.env.PUBLIC_SENTRY_DSN;
    const prevServer = process.env.SENTRY_DSN;
    delete process.env.PUBLIC_SENTRY_DSN;
    delete process.env.SENTRY_DSN;

    try {
      const config = getBaseSentryConfig('server');
      expect(config.dsn).toBeUndefined();
    } finally {
      if (prevPublic !== undefined) process.env.PUBLIC_SENTRY_DSN = prevPublic;
      if (prevServer !== undefined) process.env.SENTRY_DSN = prevServer;
    }
  });
});

describe('Sentry route/role context, idempotency and single-report guarantees', () => {
  afterEach(() => {
    clearSentryGlobals();
    vi.unstubAllGlobals();
  });

  it('normalizes routes by stripping patient IDs, document refs and query strings', () => {
    expect(normalizeSentryRoute('/patients/call/550e8400-e29b-41d4-a716-446655440000?token=secret')).toBe('/patients/call/:id');
    expect(normalizeSentryRoute('/call/join/room-abc-99?guest=1')).toBe('/call/join/:roomId');
    expect(normalizeSentryRoute('/doctors/patients/12345678')).toBe('/doctors/patients/:id');
    expect(normalizeSentryRoute('/verify/documentos/DOC-0123456789ABCDEF0123456789ABCDEF?sha256=deadbeef')).toBe('/verify/documentos/:id');
    expect(normalizeSentryRoute('/auth/2fa?returnTo=%2Fadmin')).toBe('/auth/2fa');
    expect(normalizeSentryRoute('/contato/')).toBe('/contato');
  });

  it('maps generic roles without exposing identifiers or arbitrary strings', () => {
    expect(resolveGenericRole({ role: 'organization_admin' })).toBe('admin');
    expect(resolveGenericRole({ session: { user: { app_metadata: { role: 'doctor' } } } })).toBe('doctor');
    expect(resolveGenericRole({ role: 'test@example.com', pathname: '/patients/test-camera' })).toBe('patient');
    expect(resolveGenericRole({ pathname: '/verify/documentos' })).toBe('anonymous');
  });

  it('initializes client and server Sentry idempotently without duplicating init', () => {
    vi.stubGlobal('window', {
      location: { pathname: '/auth/2fa' },
      __ENV: { PUBLIC_SENTRY_DSN: 'https://key@o1.ingest.sentry.io/1', PUBLIC_SENTRY_ENVIRONMENT: 'test' },
      __SENTRY_CONTEXT: { route: '/auth/2fa', role: 'anonymous', layout: 'standalone' },
    });

    initClientSentry(undefined, { route: '/auth/2fa', layout: 'standalone' });
    initClientSentry(undefined, { route: '/auth/2fa', layout: 'standalone' });

    expect(mocks.sentryInit).toHaveBeenCalledTimes(1);
    expect(mocks.sentryInit).toHaveBeenCalledWith(
      expect.objectContaining({
        dsn: 'https://key@o1.ingest.sentry.io/1',
        environment: 'client-test',
        sendDefaultPii: false,
        replaysSessionSampleRate: 0,
        replaysOnErrorSampleRate: 0,
      }),
    );

    vi.unstubAllGlobals();
    mocks.sentryInit.mockClear();

    initServerSentry({ PUBLIC_SENTRY_DSN: 'https://key@o1.ingest.sentry.io/1', PUBLIC_SENTRY_ENVIRONMENT: 'test' }, { route: '/contato' });
    initServerSentry({ PUBLIC_SENTRY_DSN: 'https://key@o1.ingest.sentry.io/1' }, { route: '/contato' });
    expect(mocks.sentryInit).toHaveBeenCalledTimes(1);
  });

  it('respects PUBLIC_SENTRY_ENABLED=false and never breaks when Sentry throws', () => {
    initServerSentry({ PUBLIC_SENTRY_ENABLED: 'false', PUBLIC_SENTRY_DSN: 'https://key@o1.ingest.sentry.io/1' });
    expect(mocks.sentryInit).not.toHaveBeenCalled();

    clearSentryGlobals();
    mocks.sentryInit.mockImplementation(() => {
      throw new Error('Blocked by extension or network');
    });
    expect(() =>
      initServerSentry({ PUBLIC_SENTRY_DSN: 'https://key@o1.ingest.sentry.io/1' }),
    ).not.toThrow();

    mocks.sentryInit.mockReset();
    mocks.sentryCaptureException.mockImplementation(() => {
      throw new Error('Sentry transport unavailable');
    });
    expect(() =>
      captureSentryException(new Error('App error'), {
        surface: 'standalone',
        runtimeEnv: { PUBLIC_SENTRY_DSN: 'https://key@o1.ingest.sentry.io/1' },
      }),
    ).not.toThrow();
  });

  it('reports each Error instance at most once across ErrorBoundary and logger bridge', () => {
    const err = new Error('Standalone boundary failure');
    const runtimeEnv = { PUBLIC_SENTRY_DSN: 'https://key@o1.ingest.sentry.io/1' };

    const firstId = captureSentryException(err, { surface: 'auth/2fa', runtimeEnv });
    const duplicateId = captureSentryException(err, { surface: 'window.error', runtimeEnv });

    expect(firstId).toBe('evt-test-1');
    expect(duplicateId).toBeUndefined();
    expect(mocks.sentryCaptureException).toHaveBeenCalledTimes(1);

    // Simulate ErrorBoundary calling logger.error(..., err) right after captureSentryException(err)
    expect(mocks.reporters.length).toBe(1);
    mocks.reporters[0]?.({
      level: 'error',
      message: 'Error capturado por ErrorBoundary:',
      extraArgs: [err],
    });
    expect(mocks.sentryCaptureException).toHaveBeenCalledTimes(1);
  });
});
