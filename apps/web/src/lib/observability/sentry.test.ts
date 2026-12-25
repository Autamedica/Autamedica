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
  installClientErrorListeners,
  isFacebookIabNoiseEvent,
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
  delete g[Symbol.for('autamedica.sentry.dispatchedErrors')];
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
        url: 'https://api.example.test/patient/12345678?access_token=synthetic-secret&patient_name=Jane',
        headers: { Authorization: 'Bearer synthetic-token', 'X-Issuance-Proof': 'synthetic-proof', 'x-issuer-grant': 'synthetic-grant', 'X-Api-Key': 'synthetic-api-key' },
        data: { cpf: '52998224725', email: 'test@example.com' },
      },
      user: { id: 'patient-123', email: 'test@example.com', ip_address: '203.0.113.10', cpf: '52998224725' },
      message: 'Patient 52998224725 test@example.com failed with token=inline-secret',
      extra: {
        patientName: 'Synthetic Person',
        accessToken: 'camel-secret-token',
        clinicalData: 'sensitive diagnosis note',
        birthDate: '1990-01-01',
        secret: 'top-secret-value',
      },
      tags: { patient_id: 'patient-123', patientName: 'Synthetic Person', runtime: 'web' },
      exception: { values: [{ type: 'Error', value: 'DNI 12345678 test@example.com' }] },
    });

    const json = JSON.stringify(event);
    expect(json).not.toContain('synthetic-proof');
    expect(json).not.toContain('synthetic-grant');
    for (const secret of [
      '12345678', '52998224725', 'synthetic-secret', 'synthetic-token',
      'synthetic-api-key', 'test@example.com', 'patient-123', '203.0.113.10',
      'inline-secret', 'Synthetic Person', 'camel-secret-token',
      'sensitive diagnosis note', '1990-01-01', 'top-secret-value', 'Jane',
    ]) expect(json).not.toContain(secret);
    expect(event.request.data).toBeUndefined();
    expect(event.user).toBeUndefined();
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
    expect(resolveGenericRole({ role: 'farmalink_auditor' })).toBe('auditor');
    expect(resolveGenericRole({ pathname: '/farmalink-auditor' })).toBe('auditor');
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

  it('deduplicates events in beforeSend across GlobalHandlers and listeners and attaches route/release/environment', () => {
    const listeners = new Map<string, Array<(event: any) => void>>();
    const appendedNodes: Array<{ id?: string; attrs: Record<string, string>; text: string }> = [];

    const createFakeElement = (tag: string) => {
      const attrs: Record<string, string> = {};
      const children: any[] = [];
      return {
        tagName: tag.toUpperCase(),
        id: '',
        hidden: false,
        type: '',
        href: '',
        textContent: '',
        style: { cssText: '' },
        setAttribute: (k: string, v: string) => {
          attrs[k] = v;
        },
        getAttribute: (k: string) => attrs[k],
        addEventListener: vi.fn(),
        remove: vi.fn(),
        append: (...nodes: any[]) => {
          children.push(...nodes);
        },
        _attrs: attrs,
        _children: children,
      };
    };

    vi.stubGlobal('document', {
      documentElement: { lang: 'pt-BR' },
      getElementById: vi.fn(() => null),
      createElement: vi.fn((tag: string) => createFakeElement(tag)),
      body: {
        append: vi.fn((node: any) => {
          appendedNodes.push({ id: node.id, attrs: node._attrs, text: JSON.stringify(node) });
        }),
      },
    });

    vi.stubGlobal('window', {
      location: { pathname: '/verify/documentos/DOC-0123456789ABCDEF0123456789ABCDEF', reload: vi.fn() },
      sessionStorage: { removeItem: vi.fn(), getItem: vi.fn(), setItem: vi.fn() },
      addEventListener: vi.fn((type: string, cb: (event: any) => void) => {
        const list = listeners.get(type) ?? [];
        list.push(cb);
        listeners.set(type, list);
      }),
      __ENV: {
        PUBLIC_SENTRY_DSN: 'https://key@o1.ingest.sentry.io/1',
        PUBLIC_SENTRY_ENVIRONMENT: 'test',
        PUBLIC_SENTRY_RELEASE: 'sha-test-1050',
      },
      __SENTRY_CONTEXT: {
        route: '/verify/documentos/:id',
        role: 'anonymous',
        environment: 'test',
        release: 'sha-test-1050',
        layout: 'standalone',
      },
    });

    initClientSentry(window.__ENV, window.__SENTRY_CONTEXT);
    installClientErrorListeners(window.__SENTRY_CONTEXT);

    expect(mocks.sentryInit).toHaveBeenCalledTimes(1);
    const initOptions = mocks.sentryInit.mock.calls[0]?.[0];
    expect(initOptions.environment).toBe('client-test');
    expect(initOptions.release).toBe('sha-test-1050');

    const forcedError = new Error('Standalone page crash for test@example.com');
    const errorListeners = listeners.get('error') ?? [];
    expect(errorListeners.length).toBe(1);

    // 1. Trigger window.error on standalone page -> captured once + renders friendly fallback
    errorListeners[0]?.({ error: forcedError, message: forcedError.message });
    expect(mocks.sentryCaptureException).toHaveBeenCalledTimes(1);
    expect(appendedNodes.length).toBe(1);
    expect(appendedNodes[0]?.id).toBe('autamedica-standalone-error-fallback');
    expect(appendedNodes[0]?.attrs.role).toBe('alert');

    // 2. Simulate beforeSend receiving the event once (kept & sanitized with route/role/layout)
    // and then receiving a second dispatch of the same error from Sentry GlobalHandlers (discarded)
    const firstPayload = initOptions.beforeSend(
      {
        message: 'Crash for test@example.com',
        request: { url: 'https://www.autamedica.com/verify/documentos/DOC-0123456789ABCDEF0123456789ABCDEF?sha256=deadbeef' },
      },
      { originalException: forcedError },
    );
    expect(firstPayload).not.toBeNull();
    expect(firstPayload.tags).toEqual(
      expect.objectContaining({
        route: '/verify/documentos/:id',
        role: 'anonymous',
        layout: 'standalone',
      }),
    );
    expect(JSON.stringify(firstPayload)).not.toContain('test@example.com');
    expect(JSON.stringify(firstPayload)).not.toContain('deadbeef');

    const duplicatePayload = initOptions.beforeSend(
      { message: 'Duplicate from GlobalHandlers' },
      { originalException: forcedError },
    );
    expect(duplicatePayload).toBeNull();
  });

  it('uses live window.__SENTRY_CONTEXT after navigation and does not mount standalone fallback on layout pages', () => {
    const listeners = new Map<string, Array<(event: any) => void>>();
    const bodyAppend = vi.fn();

    vi.stubGlobal('document', {
      documentElement: { lang: 'es-AR' },
      getElementById: vi.fn(() => null),
      createElement: vi.fn(),
      body: { append: bodyAppend },
    });

    const win: any = {
      location: { pathname: '/contato', reload: vi.fn() },
      sessionStorage: { removeItem: vi.fn(), getItem: vi.fn(), setItem: vi.fn() },
      addEventListener: vi.fn((type: string, cb: (event: any) => void) => {
        const list = listeners.get(type) ?? [];
        list.push(cb);
        listeners.set(type, list);
      }),
      __ENV: {
        PUBLIC_SENTRY_DSN: 'https://key@o1.ingest.sentry.io/1',
        PUBLIC_SENTRY_ENVIRONMENT: 'test',
        PUBLIC_SENTRY_RELEASE: 'sha-layout-1050',
      },
      __SENTRY_CONTEXT: {
        route: '/contato',
        role: 'anonymous',
        layout: 'standalone',
      },
    };
    vi.stubGlobal('window', win);

    initClientSentry(win.__ENV, win.__SENTRY_CONTEXT);
    installClientErrorListeners(win.__SENTRY_CONTEXT);

    // Navigate to a main-layout page (updating window.__SENTRY_CONTEXT)
    win.location.pathname = '/patients/dashboard';
    win.__SENTRY_CONTEXT = {
      route: '/patients/dashboard',
      role: 'patient',
      layout: 'main',
    };
    initClientSentry(win.__ENV, win.__SENTRY_CONTEXT);
    installClientErrorListeners(win.__SENTRY_CONTEXT);

    const layoutError = new Error('Layout page runtime error');
    listeners.get('error')?.[0]?.({ error: layoutError, message: layoutError.message });

    expect(mocks.sentryInit).toHaveBeenCalledTimes(1);
    expect(mocks.sentryCaptureException).toHaveBeenCalledTimes(1);
    expect(bodyAppend).not.toHaveBeenCalled();

    const initOptions = mocks.sentryInit.mock.calls[0]?.[0];
    const emitted = initOptions.beforeSend({ tags: {} }, { originalException: layoutError });
    expect(emitted.tags).toEqual(
      expect.objectContaining({
        route: '/patients/dashboard',
        role: 'patient',
        layout: 'main',
      }),
    );
    expect(initOptions.beforeSend({ tags: {} }, { originalException: layoutError })).toBeNull();
  });
});

describe('Facebook in-app browser (iabjs://) noise filter', () => {
  afterEach(() => {
    clearSentryGlobals();
  });

  const iabFrame = {
    filename: 'iabjs://navigation_performance_logger_android',
    function: 'postMessage',
  };
  const ownFrame = { filename: 'https://autamedica.com/_astro/MemedMobileRoute.abc123.js', function: 'send' };
  const eventWith = (frames: Array<Record<string, string>>) => ({
    exception: {
      values: [{ type: 'Error', value: 'Error invoking postMessage: Java object is gone', stacktrace: { frames } }],
    },
  });

  it('detects events whose stack or culprit is only iabjs://', () => {
    expect(isFacebookIabNoiseEvent(eventWith([iabFrame]))).toBe(true);
    expect(isFacebookIabNoiseEvent(eventWith([iabFrame, { abs_path: 'iabjs://other', filename: '' }]))).toBe(true);
    expect(isFacebookIabNoiseEvent({ culprit: 'iabjs://navigation_performance_logger_android' })).toBe(true);
    const rawStack = new Error('Error invoking postMessage: Java object is gone');
    rawStack.stack = 'Error: x\n    at logger (iabjs://navigation_performance_logger_android:1:10)';
    expect(isFacebookIabNoiseEvent({}, rawStack)).toBe(true);
  });

  it('keeps own errors, mixed stacks and events without location evidence', () => {
    expect(isFacebookIabNoiseEvent(eventWith([ownFrame]))).toBe(false);
    expect(isFacebookIabNoiseEvent(eventWith([iabFrame, ownFrame]))).toBe(false);
    expect(isFacebookIabNoiseEvent({ culprit: 'https://autamedica.com/_astro/MemedMobileRoute.abc123.js' })).toBe(false);
    expect(isFacebookIabNoiseEvent({ message: 'Error invoking postMessage: Java object is gone' })).toBe(false);
    const ownStack = new Error('Error invoking postMessage: Java object is gone');
    ownStack.stack = 'Error: x\n    at send (https://autamedica.com/_astro/MemedMobileRoute.abc123.js:1:10)';
    expect(isFacebookIabNoiseEvent({}, ownStack)).toBe(false);
  });

  it('drops iabjs:// events in beforeSend but still sends own postMessage failures', () => {
    initServerSentry({ PUBLIC_SENTRY_DSN: 'https://key@o1.ingest.sentry.io/1', PUBLIC_SENTRY_ENVIRONMENT: 'test' });
    const initOptions = mocks.sentryInit.mock.calls[0]?.[0];

    expect(initOptions.beforeSend(eventWith([iabFrame]), { originalException: new Error('Java object is gone') })).toBeNull();

    const own = initOptions.beforeSend(eventWith([ownFrame]), { originalException: new Error('Java object is gone') });
    expect(own).not.toBeNull();
    expect(own.exception.values[0].stacktrace.frames[0].filename).toContain('MemedMobileRoute');
  });
});
