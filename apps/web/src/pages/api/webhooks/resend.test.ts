import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  emailEvents: [] as Array<Record<string, unknown>>,
  emailEventsLog: [] as Array<Record<string, unknown>>,
  jobUpdates: [] as Array<{ patch: Record<string, unknown>; ids: string[] }>,
  profileUpdates: [] as Array<{ patch: Record<string, unknown>; email: string }>,
}));

vi.mock('@autamedica/shared', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('@/lib/supabase', () => {
  const growth = {
    from(table: string) {
      if (table === 'email_events') {
        return {
          select() {
            const filters: Record<string, unknown> = {};
            const chain = {
              eq(col: string, val: unknown) {
                filters[col] = val;
                return chain;
              },
              async maybeSingle() {
                const match = state.emailEvents.find(
                  (row) =>
                    row.provider === filters.provider &&
                    row.provider_event_id === filters.provider_event_id,
                );
                return { data: match ? { id: 1 } : null, error: null };
              },
            };
            return chain;
          },
          async upsert(row: Record<string, unknown>) {
            const exists = state.emailEvents.some(
              (item) =>
                item.provider === row.provider &&
                item.provider_event_id === row.provider_event_id,
            );
            if (!exists) state.emailEvents.push(row);
            return { error: null };
          },
        };
      }
      if (table === 'email_jobs') {
        return {
          update(patch: Record<string, unknown>) {
            return {
              async in(_col: string, ids: string[]) {
                state.jobUpdates.push({ patch, ids });
                return { error: null };
              },
            };
          },
        };
      }
      throw new Error(`Unexpected table ${table}`);
    },
  };

  return {
    createAstroAdminClient: () => ({
      schema: () => growth,
      from(table: string) {
        if (table === 'email_events_log') {
          return {
            async insert(row: Record<string, unknown>) {
              state.emailEventsLog.push(row);
              return { error: null };
            },
          };
        }
        if (table === 'profiles') {
          return {
            update(patch: Record<string, unknown>) {
              return {
                async ilike(_col: string, email: string) {
                  state.profileUpdates.push({ patch, email });
                  return { error: null };
                },
              };
            },
          };
        }
        throw new Error(`Unexpected public table ${table}`);
      },
    }),
  };
});

import { POST } from './resend';

const TEST_SECRET_RAW = btoa('resend-svix-unit-test-secret-32b');
const TEST_SECRET = `whsec_${TEST_SECRET_RAW}`;

async function signSvix(svixId: string, timestamp: string, rawBody: string): Promise<string> {
  const binary = atob(TEST_SECRET_RAW);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey(
    'raw',
    bytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(`${svixId}.${timestamp}.${rawBody}`),
  );
  let out = '';
  for (const byte of new Uint8Array(sig)) out += String.fromCharCode(byte);
  return `v1,${btoa(out)}`;
}

function invokeResend(rawBody: string, headers: Record<string, string>, secret?: string) {
  return POST({
    request: new Request('https://www.autamedica.com/api/webhooks/resend', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: rawBody,
    }),
    locals: {
      runtime: {
        env: secret !== undefined ? { RESEND_WEBHOOK_SECRET: secret } : {},
      },
    },
  } as unknown as Parameters<typeof POST>[0]);
}

beforeEach(() => {
  state.emailEvents = [];
  state.emailEventsLog = [];
  state.jobUpdates = [];
  state.profileUpdates = [];
});

describe('POST /api/webhooks/resend (Ref #1071)', () => {
  it('rejects invalid Svix signatures and stale timestamps', async () => {
    const body = JSON.stringify({ type: 'email.delivered', data: { to: ['a@autamedica.test'] } });
    const nowSec = String(Math.floor(Date.now() / 1000));

    const badSig = await invokeResend(
      body,
      { 'svix-id': 'msg_1', 'svix-timestamp': nowSec, 'svix-signature': 'v1,invalid' },
      TEST_SECRET,
    );
    expect(badSig.status).toBe(401);

    const staleTs = String(Math.floor(Date.now() / 1000) - 600);
    const staleSig = await signSvix('msg_stale', staleTs, body);
    const staleRes = await invokeResend(
      body,
      { 'svix-id': 'msg_stale', 'svix-timestamp': staleTs, 'svix-signature': staleSig },
      TEST_SECRET,
    );
    expect(staleRes.status).toBe(401);
  });

  it('stores signed events idempotently, mirrors to email_events_log once, and reconciles bounces/complaints', async () => {
    const nowSec = String(Math.floor(Date.now() / 1000));
    const body = JSON.stringify({
      type: 'email.complained',
      created_at: '2026-12-23T10:00:00.000Z',
      data: {
        email_id: 're_msg_99',
        to: ['queja@autamedica.test'],
        subject: 'Newsletter Salud Digital',
      },
    });
    const sig = await signSvix('svix_evt_99', nowSec, body);
    const headers = {
      'svix-id': 'svix_evt_99',
      'svix-timestamp': nowSec,
      'svix-signature': sig,
    };

    const first = await invokeResend(body, headers, TEST_SECRET);
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ received: true, duplicated: false });
    expect(state.emailEvents).toHaveLength(1);
    expect(state.emailEventsLog).toHaveLength(1);
    expect(state.jobUpdates).toHaveLength(1);
    expect(state.profileUpdates).toEqual([
      { patch: { newsletter_subscribed: false }, email: 'queja@autamedica.test' },
    ]);

    // Replay duplicate Svix ID -> does not duplicate email_events_log or mutate twice
    const second = await invokeResend(body, headers, TEST_SECRET);
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual({ received: true, duplicated: true });
    expect(state.emailEventsLog).toHaveLength(1);
  });
});
