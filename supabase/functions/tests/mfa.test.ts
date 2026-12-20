import { assertEquals, assertMatch } from 'jsr:@std/assert';
import type { SupabaseClient } from '@supabase/supabase-js';
import { requireSecondFactor } from '../_shared/mfa.ts';

const proof = '10000000-0000-4000-8000-000000000012';
const client = { rpc: () => Promise.resolve({ data: proof, error: null }) } as unknown as SupabaseClient;

Deno.test('Edge refuses verified sessions without a matching fresh proof for both kinds of document', async () => {
  for (const kind of ['edge_prescription', 'edge_order'] as const) {
    for (const token of ['', proof]) {
      let attempts = 0;
      const db = {
        rpc: (_: string, payload: Record<string, unknown>) => {
          attempts++;
          assertEquals(payload.p_action, kind === 'edge_order' ? 'reserve' : 'bind_draft');
          return Promise.resolve({ data: { error: 'denied' } });
        },
      } as unknown as SupabaseClient;
      const req = new Request('https://example.invalid', {
        headers: { 'x-issuer-grant': proof, 'x-issuance-proof': token },
      });
      const result = await requireSecondFactor(req, client, db, 'synthetic', {}, kind, '{}', proof, 'BR');
      if (!(result instanceof Response)) throw new Error('granted without proof');
      assertEquals(result.status, 403);
      assertMatch((await result.json()).error, /Criar chave de acesso/);
      assertEquals(attempts, token ? 1 : 0);
    }
  }
});
