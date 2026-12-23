import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { APIRoute } from 'astro';

const state = vi.hoisted(() => ({
  role: 'platform_admin' as string | null,
  updateCalls: [] as Array<{ userId: string; payload: unknown }>,
  auditInserts: [] as Array<Record<string, unknown>>,
  updateError: null as { name?: string; message: string } | null,
}));

vi.mock('@autamedica/shared', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

vi.mock('@/lib/admin/auth', () => ({
  resolveAdminRole: async () => state.role,
}));

vi.mock('@/lib/supabase', () => ({
  createAstroAdminClient: () => ({
    auth: {
      admin: {
        updateUserById: async (userId: string, payload: unknown) => {
          state.updateCalls.push({ userId, payload });
          return { error: state.updateError };
        },
      },
    },
    from: (table: string) => ({
      insert: async (row: Record<string, unknown>) => {
        if (table === 'audit_logs') {
          state.auditInserts.push(row);
        }
        return { error: null };
      },
    }),
  }),
}));

import { GET, PUT } from './preferences';

function makeContext(
  method: 'GET' | 'PUT',
  options: {
    body?: unknown;
    headers?: Record<string, string>;
    session?: unknown;
    locale?: 'es' | 'pt';
  } = {},
) {
  const req = new Request('https://www.autamedica.com/api/admin/preferences', {
    method,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers ?? {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  return {
    request: req,
    locals: {
      locale: options.locale ?? 'es',
      session:
        options.session !== undefined
          ? options.session
          : {
              user: {
                id: 'admin-user-1',
                user_metadata: {
                  role: 'platform_admin',
                },
              },
            },
      supabase: {},
    },
  } as unknown as Parameters<APIRoute>[0];
}

beforeEach(() => {
  state.role = 'platform_admin';
  state.updateCalls = [];
  state.auditInserts = [];
  state.updateError = null;
});

describe('/api/admin/preferences (Ref #1072)', () => {
  it('blocks unauthenticated and non-admin callers clearly', async () => {
    const unauthed = await GET(makeContext('GET', { session: null }));
    expect(unauthed.status).toBe(401);

    state.role = null;
    const forbiddenRes = await PUT(
      makeContext('PUT', { body: { locale: 'pt', timeZone: 'America/Sao_Paulo' } }),
    );
    expect(forbiddenRes.status).toBe(403);
  });

  it('reads persisted operator preferences from user_metadata', async () => {
    const res = await GET(
      makeContext('GET', {
        session: {
          user: {
            id: 'admin-user-1',
            user_metadata: {
              admin_preferences: {
                locale: 'pt',
                timeZone: 'America/Sao_Paulo',
                defaultCountry: 'BR',
              },
            },
          },
        },
      }),
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data).toMatchObject({
      locale: 'pt',
      timeZone: 'America/Sao_Paulo',
      defaultCountry: 'BR',
    });
  });

  it('rejects invalid IANA timezones, locales, or countries with 400', async () => {
    const badTz = await PUT(
      makeContext('PUT', { body: { timeZone: 'Mars/Olympus_Mons' } }),
    );
    expect(badTz.status).toBe(400);

    const badLocale = await PUT(
      makeContext('PUT', { body: { locale: 'fr' } }),
    );
    expect(badLocale.status).toBe(400);

    const badCountry = await PUT(
      makeContext('PUT', { body: { defaultCountry: 'UY' } }),
    );
    expect(badCountry.status).toBe(400);
  });

  it('persists preferences to user_metadata, sets cookies, and writes UTC audit log with correlation ID', async () => {
    const res = await PUT(
      makeContext('PUT', {
        headers: {
          'X-Admin-Timezone': 'America/Sao_Paulo',
          'X-Admin-Locale': 'pt',
          'X-Correlation-Id': 'corr-1072-test-001',
        },
        body: {
          locale: 'pt',
          timeZone: 'America/Sao_Paulo',
          defaultCountry: 'BR',
        },
      }),
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data).toMatchObject({
      locale: 'pt',
      timeZone: 'America/Sao_Paulo',
      defaultCountry: 'BR',
    });

    expect(state.updateCalls).toHaveLength(1);
    expect(state.updateCalls[0].userId).toBe('admin-user-1');

    const cookies = res.headers.get('set-cookie') ?? '';
    expect(cookies).toContain('au-locale=pt');
    expect(cookies).toContain('au-admin-tz=America%2FSao_Paulo');
    expect(cookies).toContain('au-admin-country=BR');

    expect(state.auditInserts).toHaveLength(1);
    expect(state.auditInserts[0]).toMatchObject({
      user_id: 'admin-user-1',
      action: 'admin_operator_preferences_updated',
      resource_type: 'admin_operator_preferences',
      resource_id: 'admin-user-1',
    });
    const metadata = state.auditInserts[0].metadata as Record<string, unknown>;
    expect(metadata.operator_timezone).toBe('America/Sao_Paulo');
    expect(metadata.operator_locale).toBe('pt');
    expect(metadata.correlation_id).toBe('corr-1072-test-001');
    expect(typeof metadata.occurred_at_utc).toBe('string');
  });
});
