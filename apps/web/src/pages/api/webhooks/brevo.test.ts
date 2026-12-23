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
      throw new Error(`Unexpected growth_os table ${table}`);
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

import { POST } from './brevo';

async function hmacHex(secret: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function invokeBrevo(body: string, headers: Record<string, string>, secret?: string) {
  return POST({
    request: new Request('https://www.autamedica.com/api/webhooks/brevo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body,
    }),
    locals: {
      runtime: {
        env: secret !== undefined ? { BREVO_WEBHOOK_SECRET: secret } : {},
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

describe('POST /api/webhooks/brevo (Ref #1071)', () => {
  it('fails closed when BREVO_WEBHOOK_SECRET is missing and rejects invalid signatures', async () => {
    const body = JSON.stringify({ event: 'delivered', email: 'demo@autamedica.test' });
    const unconfigured = await invokeBrevo(body, {});
    expect(unconfigured.status).toBe(500);

    const invalid = await invokeBrevo(body, { 'x-brevo-signature': 'bad-sig' }, 'super-secret');
    expect(invalid.status).toBe(401);
  });

  it('verifies HMAC signature, stores idempotently without duplicating replays, and handles unknown events safely', async () => {
    const secret = 'brevo-test-secret';
    const payload = JSON.stringify([
      {
        event: 'delivered',
        email: 'paciente@autamedica.test',
        'message-id': '<msg-100@smtp-relay.mailin.fr>',
        subject: 'Consulta confirmada',
        ts_event: 1766400000,
      },
      {
        event: 'custom_unknown_event',
        email: 'paciente@autamedica.test',
        'message-id': '<msg-100@smtp-relay.mailin.fr>',
        ts_event: 1766400005,
      },
    ]);
    const signature = await hmacHex(secret, payload);

    const first = await invokeBrevo(payload, { 'x-brevo-signature': `sha256=${signature}` }, secret);
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ received: true, processed: 2, duplicated: 0 });
    expect(state.emailEvents).toHaveLength(2);
    expect(state.emailEventsLog).toHaveLength(2);

    // Replay same webhook payload -> zero duplicates inserted
    const replay = await invokeBrevo(payload, { 'x-brevo-signature': signature }, secret);
    expect(replay.status).toBe(200);
    expect(await replay.json()).toEqual({ received: true, processed: 0, duplicated: 2 });
    expect(state.emailEvents).toHaveLength(2);
    expect(state.emailEventsLog).toHaveLength(2);
  });

  it('reconciles hard_bounce with email_jobs and disables marketing newsletter on spam/unsubscribed', async () => {
    const secret = 'brevo-bearer-secret';
    const payload = JSON.stringify([
      {
        event: 'hard_bounce',
        email: 'rebote@autamedica.test',
        'message-id': '<msg-bounce-1@mailin.fr>',
        reason: 'Mailbox does not exist',
        ts_event: 1766400100,
      },
      {
        event: 'unsubscribed',
        email: 'optout@autamedica.test',
        'message-id': '<msg-unsub-1@mailin.fr>',
        ts_event: 1766400101,
      },
    ]);

    const res = await invokeBrevo(payload, { Authorization: `Bearer ${secret}` }, secret);
    expect(res.status).toBe(200);
    expect(state.jobUpdates).toHaveLength(1);
    expect(state.jobUpdates[0].ids).toContain('msg-bounce-1@mailin.fr');
    expect(state.jobUpdates[0].ids).toContain('<msg-bounce-1@mailin.fr>');
    expect(state.profileUpdates).toEqual([
      { patch: { newsletter_subscribed: false }, email: 'optout@autamedica.test' },
    ]);
  });
});
