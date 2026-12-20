import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { jsonResponse } from './auth-helpers.ts';

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

export async function requireSecondFactor(
  req: Request, client: SupabaseClient, service: SupabaseClient, user: string,
  cors: Record<string, string>, kind: 'edge_order' | 'edge_prescription',
  raw: string, document: string, country?: string,
): Promise<string | Response> {
  const proof = req.headers.get('x-issuance-proof');
  if (proof && uuid.test(proof)) {
    try {
      const session = await client.rpc('mfa_verified_session');
      if (!session.error && typeof session.data === 'string' && uuid.test(session.data)) {
        const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
        const hash = Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
        const bind = kind === 'edge_prescription';
        const { data, error } = await service.rpc('mfa_action', {
          p_user: user, p_session: session.data, p_action: bind ? 'bind_draft' : 'reserve',
          p_data: { proof, scope: kind + ':' + hash, document },
        });
        const result = bind ? data?.proof : data?.reservation;
        if (!error && typeof result === 'string' && uuid.test(result)) return result;
      }
    } catch {
      // Do not log the proof, input, credential or RPC response.
    }
  }
  const pt = country === 'BR' || req.headers.get('accept-language')?.toLowerCase().startsWith('pt');
  return jsonResponse({
    success: false, code: 'MFA_REQUIRED', verificationUrl: '/auth/2fa',
    error: pt ? 'Em /auth/2fa, selecione “Criar chave de acesso”. Confirme cada emissão com a chave.'
      : 'En /auth/2fa, elegí “Crear llave de acceso”. Confirmá cada emisión con la llave.',
  }, 403, cors);
}

export function issuerClient(grant: string) {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    global: { headers: { 'x-issuer-grant': grant } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
